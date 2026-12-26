import * as THREE from 'three';
import type { Host } from './host.ts';
import { xyz, type Point } from './util.ts';

const _step = new THREE.Vector3(), _dir = new THREE.Vector3(), _c = new THREE.Vector3();

/** Something thrown: where it is, its velocity, its gravity and its age. */
export interface Projectile { id: number; pos: THREE.Vector3; v: THREE.Vector3; g: number; t: number }
interface Puddle extends Point { r: number; /** Seconds left. */ t: number }

/** Acid in flight and on the ground, and who it burns. */
export class Acid {
  host: Host;
  globs: Projectile[] = [];
  puddles: Puddle[] = [];
  nextId = 0;

  constructor(host: Host) { this.host = host; }

  lob(from: THREE.Vector3, velocity: THREE.Vector3, gravity: number) {
    const g: Projectile = { id: ++this.nextId, pos: from.clone(), v: velocity.clone(), g: gravity, t: 0 };
    this.globs.push(g);
    this.host.emit({ e: 'spit', id: g.id, p: xyz(from), v: xyz(velocity), g: gravity });
  }

  puddle({ x, y, z }: Point, r: number, life: number) {
    y = this.host.world.nav.heightAt(x, z, y);
    this.puddles.push({ x, y, z, r, t: life });
    this.host.emit({ e: 'puddle', p: xyz({ x, y: y || 0, z }), r, life }); // NaN outside the map
  }

  /** True when the point is standing in acid. */
  covers(p: Point) {
    return this.puddles.some((a) => a.t > 0.4 && Math.hypot(p.x - a.x, p.z - a.z) < a.r * 0.9 && Math.abs(p.y - a.y) < 0.7);
  }

  #land(at: THREE.Vector3) {
    const { world, players } = this.host;
    const y = world.nav.floorBelow(at);
    if (Math.abs(at.y - y) < 2) this.puddle({ x: at.x, y, z: at.z }, 1.9, 5.5);
    for (const p of players) if (p.alive && at.distanceTo(_c.copy(p.pos).setY(p.pos.y + 0.9)) < 2) p.damage(16, at, 1);
  }

  update(dt: number) {
    const { world, players } = this.host;
    this.globs = this.globs.filter((g) => {
      g.t += dt;
      _step.copy(g.v).multiplyScalar(dt);
      const hit = world.raycast(g.pos, _dir.copy(_step).normalize(), _step.length() + 0.1);
      const body = players.some((p) => Math.hypot(g.pos.x - p.pos.x, g.pos.z - p.pos.z) < 0.65 && g.pos.y > p.pos.y - 0.2 && g.pos.y < p.pos.y + 1.9);
      if (hit || body || g.t > 5) {
        const at = hit ? hit.point.clone() : g.pos;
        this.host.emit({ e: 'splat', id: g.id, p: xyz(at) });
        if (g.t <= 5) this.#land(at);
        return false;
      }
      g.pos.add(_step);
      g.v.y -= g.g * dt;
      return true;
    });
    this.puddles = this.puddles.filter((a) => (a.t -= dt) > 0);
    for (const p of players) {
      p.acidT = (p.acidT ?? 0) - dt;
      if (p.acidT <= 0 && p.alive && this.covers(p.pos)) { p.acidT = 0.5; p.damage(5, null); }
    }
  }

  clear() { this.globs = []; this.puddles = []; }
}
