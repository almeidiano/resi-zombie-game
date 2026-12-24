import * as THREE from 'three';
import { clamp, seeded } from './util.js';

export const WEAPONS = {
  pistol: { name: 'Pistol', damage: 36, pellets: 1, mag: 12, reserve: 36, max: 120, rate: 0.17, auto: false, reload: 1.2, spread: 0.006, bloom: 0.012, kick: 0.5, push: 1.6, range: 120 },
  shotgun: { name: 'Shotgun', damage: 17, pellets: 9, mag: 6, reserve: 0, max: 48, rate: 0.85, auto: false, reload: 0.48, shells: true, spread: 0.05, bloom: 0.0, kick: 1.9, push: 1.3, range: 45 },
  smg: { name: 'SMG', damage: 21, pellets: 1, mag: 32, reserve: 0, max: 256, rate: 0.078, auto: true, reload: 1.8, spread: 0.029, bloom: 0.007, kick: 0.32, push: 0.7, range: 90 },
};
export const ORDER = ['pistol', 'shotgun', 'smg'];
/** Ammunition handed out: a drop on the ground is for one weapon, 'wave' is for clearing a wave. */
export const SUPPLIES = {
  shotgun: { shotgun: 8 },
  smg: { smg: 32 },
  pistol: { pistol: 16 },
  wave: { shotgun: 6, smg: 32, pistol: 16 },
};
const ROUNDS = { shotgun: 'shells', smg: 'SMG rounds', pistol: 'pistol rounds' };
/** '+8 shells, +32 SMG rounds, ...' */
export const describeSupply = (kind) => Object.entries(SUPPLIES[kind]).map(([k, n]) => `+${n} ${ROUNDS[k]}`).join(', ');

const _u = new THREE.Vector3(), _w = new THREE.Vector3();

/**
 * Traces every pellet of a shot and calls onPellet({ dir, dist, end, hit, wall }) for each.
 * The spread comes from the seed, so the shooter's screen and the server agree on it.
 * hitTest(origin, dir, far) returns the nearest zombie as { id, dist, head }, or null.
 */
export function castShot({ weapon, origin, dir: base, spread, seed }, world, hitTest, onPellet) {
  const d = WEAPONS[weapon], random = seeded(seed);
  _u.set(0, 1, 0).cross(base).normalize();
  _w.crossVectors(base, _u);
  for (let i = 0; i < d.pellets; i++) {
    const r = spread * Math.sqrt(random()), an = random() * Math.PI * 2;
    const dir = base.clone().addScaledVector(_u, Math.cos(an) * r).addScaledVector(_w, Math.sin(an) * r).normalize();
    const wall = world.raycast(origin, dir, d.range);
    const hit = hitTest(origin, dir, wall ? wall.distance : d.range);
    const dist = hit ? hit.dist : wall ? wall.distance : d.range;
    onPellet({ i, dir, dist, end: origin.clone().addScaledVector(dir, dist), hit, wall });
  }
}

/** castShot that also deals the damage. Returns null for a miss, or { head, kills }. */
export function fireShot(shot, world, hitTest, horde, by, onPellet) {
  const d = WEAPONS[shot.weapon], hits = new Map();
  castShot(shot, world, hitTest, (p) => {
    onPellet?.(p);
    const zombie = p.hit && horde.get(p.hit.id);
    if (!zombie) return;
    const falloff = d.pellets > 1 ? clamp(1.25 - p.dist / 26, 0.25, 1) : 1;
    const killed = zombie.damage(d.damage * falloff, p.hit.head, p.dir, d.push, p.end, by);
    const h = hits.get(zombie) ?? { zombie, head: false, killed: false };
    h.head ||= p.hit.head;
    h.killed ||= killed;
    hits.set(zombie, h);
  });
  if (!hits.size) return null;
  const all = [...hits.values()];
  return { head: all.some((h) => h.head), kills: all.filter((h) => h.killed) };
}
