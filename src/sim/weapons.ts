import * as THREE from 'three';
import type { Collision } from './collision.ts';
import type { HostPlayer } from './host.ts';
import type { ZombieType } from './types.ts';
import { clamp, seeded } from './util.ts';
import type { Horde, Zombie } from './zombies.ts';

export type WeaponKind = 'pistol' | 'shotgun' | 'smg' | 'sniper';
/** What can kill a zombie. */
export type KillerKind = WeaponKind | 'grenade';
export type PickupKind = WeaponKind | 'med' | 'grenade' | 'vest' | 'battery';
export type SupplyKind = WeaponKind | 'wave';

export interface WeaponDef {
  name: string;
  damage: number;
  pellets: number;
  /** Rounds the magazine holds, and how many of them are in it at the start. */
  mag: number;
  loaded: number;
  /** Spare rounds at the start, and the most that can be carried. */
  reserve: number;
  max: number;
  /** Seconds between shots. */
  rate: number;
  auto: boolean;
  /** Seconds to reload; per shell for weapons loaded one shell at a time. */
  reload: number;
  shells?: boolean;
  spread: number;
  bloom: number;
  kick: number;
  push: number;
  range: number;
  /** Has a telescopic sight, and is only accurate through it. */
  scope?: boolean;
}

export const WEAPONS: Record<WeaponKind, WeaponDef> = {
  pistol: { name: 'Pistol', damage: 36, pellets: 1, mag: 12, loaded: 12, reserve: 36, max: 120, rate: 0.17, auto: false, reload: 1.2, spread: 0.006, bloom: 0.012, kick: 0.5, push: 1.6, range: 120 },
  shotgun: { name: 'Shotgun', damage: 17, pellets: 9, mag: 6, loaded: 0, reserve: 0, max: 48, rate: 0.85, auto: false, reload: 0.48, shells: true, spread: 0.05, bloom: 0.0, kick: 1.9, push: 1.3, range: 45 },
  smg: { name: 'SMG', damage: 21, pellets: 1, mag: 32, loaded: 0, reserve: 0, max: 256, rate: 0.078, auto: true, reload: 1.8, spread: 0.029, bloom: 0.007, kick: 0.32, push: 0.7, range: 90 },
  sniper: { name: 'Sniper', damage: 260, pellets: 1, mag: 5, loaded: 0, reserve: 0, max: 30, rate: 1.3, auto: false, reload: 2.4, spread: 0.05, bloom: 0, kick: 2.2, push: 4, range: 200, scope: true },
};
// Sent in 2 bits: a fifth weapon needs a wider field in protocol.ts.
export const ORDER: WeaponKind[] = ['pistol', 'shotgun', 'smg', 'sniper'];
/** Ammunition handed out: a drop on the ground is for one weapon, 'wave' is for clearing a wave. */
export const SUPPLIES: Record<SupplyKind, Partial<Record<WeaponKind, number>>> = {
  shotgun: { shotgun: 8 },
  smg: { smg: 32 },
  pistol: { pistol: 16 },
  sniper: { sniper: 4 },
  wave: { shotgun: 6, smg: 32, pistol: 16, sniper: 5 },
};
export const suppliesOf = (kind: SupplyKind) => Object.entries(SUPPLIES[kind]) as [WeaponKind, number][];
const ROUNDS: Record<WeaponKind, string> = { shotgun: 'shells', smg: 'SMG rounds', pistol: 'pistol rounds', sniper: 'sniper rounds' };
/** '+8 shells, +32 SMG rounds, ...' */
export const describeSupply = (kind: SupplyKind) => suppliesOf(kind).map(([k, n]) => `+${n} ${ROUNDS[k]}`).join(', ');

/**
 * Thrown with its own key; a game starts without any. drop and wave: how many one drop and clearing a wave
 * give; max: the most that can be carried. rate: seconds between throws; speed and lift: of the throw;
 * reach: metres of the blast; danger and own: metres and damage for the thrower.
 */
export const GRENADE = { drop: 1, wave: 3, max: 6, rate: 0.9, fuse: 2, speed: 16, lift: 3, gravity: 16, reach: 7, damage: 300, danger: 4.5, own: 45 };
export const describeGrenades = (n: number) => `+${n} grenade${n === 1 ? '' : 's'}`;

export interface Shot { weapon: WeaponKind; origin: THREE.Vector3; dir: THREE.Vector3; spread: number; seed: number }
/** Where a ray meets a zombie. */
export interface Hit { id: number; type: ZombieType; dist: number; head: boolean }
/** The nearest zombie on a ray. */
export type HitTest = (origin: THREE.Vector3, dir: THREE.Vector3, far: number) => Hit | null;
export interface Pellet { i: number; dir: THREE.Vector3; dist: number; end: THREE.Vector3; hit: Hit | null; wall: THREE.Intersection | null }
type OnPellet = (pellet: Pellet) => void;
export interface Wound { zombie: Zombie; head: boolean; killed: boolean }

const _u = new THREE.Vector3(), _w = new THREE.Vector3();

/**
 * Traces every pellet of a shot and calls onPellet for each.
 * The spread comes from the seed, so the shooter's screen and the server agree on it.
 */
export function castShot({ weapon, origin, dir: base, spread, seed }: Shot, world: Pick<Collision, 'raycast'>, hitTest: HitTest, onPellet: OnPellet) {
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

/** castShot that also deals the damage. Returns null for a miss. */
export function fireShot(shot: Shot, world: Pick<Collision, 'raycast'>, hitTest: HitTest, horde: Horde, by: HostPlayer, onPellet?: OnPellet): { head: boolean; kills: Wound[] } | null {
  const d = WEAPONS[shot.weapon], hits = new Map<Zombie, Wound>();
  castShot(shot, world, hitTest, (p) => {
    onPellet?.(p);
    const { hit } = p, zombie = hit && horde.get(hit.id);
    if (!hit || !zombie) return;
    const falloff = d.pellets > 1 ? clamp(1.25 - p.dist / 26, 0.25, 1) : 1;
    const killed = zombie.damage(d.damage * falloff, hit.head, p.dir, d.push, p.end, by);
    const h = hits.get(zombie) ?? { zombie, head: false, killed: false };
    h.head ||= hit.head;
    h.killed ||= killed;
    hits.set(zombie, h);
  });
  if (!hits.size) return null;
  const all = [...hits.values()];
  return { head: all.some((h) => h.head), kills: all.filter((h) => h.killed) };
}
