import * as THREE from 'three';
import type { ZombieAction } from './types.ts';
import { lerp, lerpAngle, type Point } from './util.ts';

const KEEP = 24; // snapshots, a bit over a second

type Key = 'zombies' | 'players';
interface Entity { id: number; pos: Point; yaw: number }
/** What tells the two kinds of entity apart, and has to be interpolated too. */
interface Aim { pitch: number }
interface Motion { state: ZombieAction; t: number; gait: number; phase: number }
type Known = Entity & Partial<Aim & Motion>;
type EntityOf<S, K extends Key> = S extends Record<K, (infer E extends Entity)[]> ? E : never;
/** An entity at a moment between two snapshots. */
export type Drawn<E extends Entity> = Omit<E, 'pos'> & { pos: THREE.Vector3 };

const aims = (e: Known): e is Entity & Aim => e.pitch !== undefined;
const moves = (e: Known): e is Entity & Motion => e.state !== undefined;

function between(a: Known, b: Known, k: number, dt: number) {
  const out: Drawn<Known> = { ...b, pos: new THREE.Vector3().copy(b.pos), yaw: lerpAngle(a.yaw, b.yaw, k) };
  if (Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z) < 4) out.pos.lerpVectors(a.pos, b.pos, k); // else it teleported
  if (aims(a) && aims(b)) out.pitch = lerp(a.pitch, b.pitch, k);
  if (!moves(a) || !moves(b)) return out;
  out.gait = lerp(a.gait, b.gait, k);
  out.phase = lerpAngle(a.phase, b.phase, k);
  out.t = b.t - (1 - k) * dt;
  if (a.state !== b.state && out.t < 0) { out.state = a.state; out.t = a.t + k * dt; }
  out.t = Math.max(0, out.t);
  return out;
}

/**
 * The recent past, and any moment in between. Browser and server both read the zombies through
 * this, which is what makes a shot land on what the player saw rather than on where the zombie
 * has got to since.
 */
export class Snapshots<S extends { time: number }> {
  list: S[] = [];
  get last() { return this.list.at(-1); }
  push(snap: S) { this.list.push(snap); if (this.list.length > KEEP) this.list.shift(); }
  clear() { this.list = []; }

  /** Everything in `key` as it was at `time`. */
  at<K extends Key>(time: number, key: K): Drawn<EntityOf<S, K>>[] {
    const L = this.list;
    if (!L.length) return [];
    let i = L.length - 1;
    while (i > 0 && L[i - 1].time > time) i--;
    const b = L[i], a = L[Math.max(0, i - 1)], dt = b.time - a.time;
    const k = dt > 0 ? Math.min(1, Math.max(0, (time - a.time) / dt)) : 1;
    const entities = (snap: S) => (snap as unknown as Record<K, Known[]>)[key];
    const before = new Map(entities(a).map((e) => [e.id, e]));
    return entities(b).map((e) => between(before.get(e.id) ?? e, e, k, dt)) as unknown as Drawn<EntityOf<S, K>>[];
  }
}
