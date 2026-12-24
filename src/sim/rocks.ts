import * as THREE from 'three';
import type { Projectile } from './acid.ts';
import type { Host, HostPlayer } from './host.ts';
import { xyz } from './util.ts';

const SIZE = 0.45;                    // metres from the middle of a rock to its edge
const _dir = new THREE.Vector3(), _c = new THREE.Vector3(), _from = new THREE.Vector3();

/** Rocks in flight, and who they hit. */
export class Rocks {
  host: Host;
  list: Projectile[] = [];
  nextId = 0;

  constructor(host: Host) { this.host = host; }

  throw(from: THREE.Vector3, velocity: THREE.Vector3, gravity: number) {
    const r: Projectile = { id: ++this.nextId, pos: from.clone(), v: velocity.clone(), g: gravity, t: 0 };
    this.list.push(r);
    this.host.emit({ e: 'rock', id: r.id, p: xyz(from), v: xyz(velocity), g: gravity });
  }

  #touches(r: Projectile, p: HostPlayer) {
    return p.alive && Math.hypot(r.pos.x - p.pos.x, r.pos.z - p.pos.z) < SIZE + 0.45 && r.pos.y > p.pos.y - SIZE && r.pos.y < p.pos.y + 1.8 + SIZE;
  }

  #crash(r: Projectile) {
    this.host.emit({ e: 'crash', id: r.id, p: xyz(r.pos) });
    _from.copy(r.pos).addScaledVector(r.v, -0.1); // whoever is hit goes the way the rock was going
    for (const p of this.host.players) {
      if (this.#touches(r, p)) p.damage(28, _from, 9, 3.5);
      else if (p.alive && r.pos.distanceTo(_c.copy(p.pos).setY(p.pos.y + 0.9)) < 2) p.damage(10, r.pos, 4);
    }
  }

  update(dt: number) {
    const { world, players } = this.host;
    this.list = this.list.filter((r) => {
      const steps = Math.max(1, Math.ceil((r.v.length() * dt) / 0.3)), h = dt / steps;
      for (let i = 0; i < steps; i++) {
        r.t += h;
        const speed = r.v.length();
        if (players.some((p) => this.#touches(r, p)) || world.raycast(r.pos, _dir.copy(r.v).divideScalar(speed), speed * h + SIZE * 0.7)) { this.#crash(r); return false; }
        r.pos.addScaledVector(r.v, h);
        r.v.y -= r.g * h;
      }
      if (r.t > 5) this.host.emit({ e: 'crash', id: r.id, p: xyz(r.pos) });
      return r.t <= 5;
    });
  }

  clear() { this.list = []; }
}
