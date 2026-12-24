import * as THREE from 'three';
import type { Collision } from './collision.ts';
import type { Host, HostPlayer } from './host.ts';
import { clamp, xyz } from './util.ts';
import { GRENADE, type Wound } from './weapons.ts';

/** A grenade in the air or on the ground; `t` is its age in seconds. */
export interface Grenade { id: number; pos: THREE.Vector3; v: THREE.Vector3; t: number }

const _dir = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3(), _mid = new THREE.Vector3();

/** Moves a grenade one step, bouncing off the map. The page uses it as well, to draw what the server throws. */
export function flyGrenade(g: Grenade, dt: number, world: Pick<Collision, 'raycast'>) {
  g.t += dt;
  g.v.y -= GRENADE.gravity * dt;
  const step = g.v.length() * dt;
  if (step < 1e-5) return;
  _dir.copy(g.v).normalize();
  const hit = world.raycast(g.pos, _dir, step + 0.08);
  if (!hit?.face) { g.pos.addScaledVector(g.v, dt); return; }
  _n.copy(hit.face.normal);
  if (_n.dot(_dir) > 0) _n.negate();
  g.pos.copy(hit.point).addScaledVector(_n, 0.09);
  const into = g.v.dot(_n);
  g.v.addScaledVector(_n, -into).multiplyScalar(0.7).addScaledVector(_n, -into * 0.38);
}

/** Grenades that were thrown, and what they do when they go off. */
export class Grenades {
  host: Host;
  list: (Grenade & { by: HostPlayer })[] = [];
  nextId = 0;

  constructor(host: Host) { this.host = host; }

  /** @param dir normalised */
  toss(by: HostPlayer, origin: THREE.Vector3, dir: THREE.Vector3) {
    const v = dir.clone().multiplyScalar(GRENADE.speed);
    v.y += GRENADE.lift;
    const g = { id: ++this.nextId, by, pos: origin.clone(), v, t: 0 };
    this.list.push(g);
    this.host.emit({ e: 'toss', id: g.id, p: xyz(g.pos), v: xyz(g.v) });
  }

  update(dt: number) {
    const due: typeof this.list = [];
    this.list = this.list.filter((g) => {
      flyGrenade(g, dt, this.host.world);
      if (g.t < GRENADE.fuse) return true;
      due.push(g);
      return false;
    });
    for (const g of due) this.#explode(g);
  }

  #explode({ id, by, pos }: (typeof this.list)[number]) {
    const { world, horde, players } = this.host, kills: Wound[] = [];
    this.host.emit({ e: 'boom', id, p: xyz(pos) });
    _c.copy(pos).setY(pos.y + 0.25);
    let hits = 0;
    for (const zombie of [...horde.list]) {
      if (!zombie.alive) continue;
      _mid.copy(zombie.pos).setY(zombie.pos.y + 0.9);
      const d = _c.distanceTo(_mid);
      if (d >= GRENADE.reach || (d > 1 && !world.hasLineOfSight(_c, _mid))) continue; // walls and cars give cover
      const away = _mid.clone().sub(_c).setY(0);
      if (away.lengthSq() < 1e-4) away.set(1, 0, 0);
      const power = clamp(1.2 - d / GRENADE.reach, 0, 1);
      hits++;
      if (zombie.damage(GRENADE.damage * power, false, away.normalize(), 9 * power, _mid)) kills.push({ zombie, head: false, killed: true });
    }
    // Only the thrower can hurt themselves, unless they have left the room by now.
    const own = _c.distanceTo(_mid.copy(by.pos).setY(by.pos.y + 0.9));
    if (own < GRENADE.danger && by.alive && players.includes(by) && world.hasLineOfSight(_c, _mid)) by.damage(Math.round(GRENADE.own * (1 - own / GRENADE.danger)) + 5, _c.clone(), 7);
    if (hits) this.host.onBlast(by, kills);
  }

  clear() { this.list = []; }
}
