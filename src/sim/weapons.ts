import * as THREE from 'three';
import type { Collision } from './collision.ts';
import type { HostPlayer } from './host.ts';
import type { ZombieType } from './types.ts';
import { clamp, seeded } from './util.ts';
import type { Horde, Zombie } from './zombies.ts';

export type GunKind = 'pistol' | 'shotgun' | 'smg' | 'sniper';
/** What a player can have in hand. */
export type WeaponKind = 'knife' | GunKind;
/** What can kill a zombie. */
export type KillerKind = WeaponKind | 'grenade';
/** The guns that have to be found, and one of them lying on the ground. The bare name of a gun is ammunition for it. */
export type FoundKind = Exclude<GunKind, 'pistol'>;
export type GunDrop = `gun-${FoundKind}`;
export type PickupKind = GunKind | GunDrop | 'med' | 'grenade' | 'vest';
export type SupplyKind = GunKind | 'wave';

export interface WeaponDef {
  name: string;
  damage: number;
  pellets: number;
  /** Rounds the magazine holds, and how many of them are in it when the gun is new to a player. */
  mag: number;
  loaded: number;
  /** Spare rounds that come with it, and the most that can be carried. */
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

export const WEAPONS: Record<GunKind, WeaponDef> = {
  pistol: { name: 'Pistol', damage: 36, pellets: 1, mag: 12, loaded: 12, reserve: 36, max: 120, rate: 0.17, auto: false, reload: 1.2, spread: 0.006, bloom: 0.012, kick: 0.5, push: 1.6, range: 120 },
  shotgun: { name: 'Shotgun', damage: 17, pellets: 9, mag: 6, loaded: 6, reserve: 6, max: 48, rate: 0.85, auto: false, reload: 0.48, shells: true, spread: 0.05, bloom: 0.0, kick: 1.9, push: 1.3, range: 45 },
  smg: { name: 'SMG', damage: 21, pellets: 1, mag: 32, loaded: 32, reserve: 32, max: 256, rate: 0.078, auto: true, reload: 1.8, spread: 0.029, bloom: 0.007, kick: 0.32, push: 0.7, range: 90 },
  sniper: { name: 'Sniper', damage: 260, pellets: 1, mag: 5, loaded: 5, reserve: 5, max: 30, rate: 1.3, auto: false, reload: 2.4, spread: 0.05, bloom: 0, kick: 2.2, push: 4, range: 200, scope: true },
};
/** Everything that takes ammunition. */
export const GUNS: GunKind[] = ['pistol', 'shotgun', 'smg', 'sniper'];
/** The guns everyone has from the start, besides the knife. */
export const START: GunKind[] = ['pistol'];
/** Those that zombies drop, see `arms` in types.ts. */
export const FOUND: FoundKind[] = ['shotgun', 'smg', 'sniper'];
export const isGunDrop = (kind: PickupKind | SupplyKind): kind is GunDrop => kind.startsWith('gun-');
export const gunIn = (kind: GunDrop) => kind.slice(4) as FoundKind;
/** The order of the keys, from 1. */
export const ORDER: WeaponKind[] = ['knife', ...GUNS];
/** In hand when a game starts. */
export const FIRST: WeaponKind = 'pistol';

/** The two ways to use the knife: quick with the left button, hard with the right one. */
export type Blow = 'slash' | 'stab';
export interface BlowDef {
  damage: number;
  /** Seconds until the next blow. */
  rate: number;
  /** Seconds from the click until it lands. */
  lands: number;
  /** Metres from the eye. */
  reach: number;
  /** How far to either side it still hits, in radians. */
  arc: number;
  push: number;
  kick: number;
}
export const KNIFE: Record<Blow, BlowDef> = {
  slash: { damage: 35, rate: 0.4, lands: 0.08, reach: 2.1, arc: 0.5, push: 1.2, kick: 0.25 },
  stab: { damage: 120, rate: 1.1, lands: 0.35, reach: 2.1, arc: 0.2, push: 3.5, kick: 0.9 },
};

/** Ammunition handed out: a drop on the ground is for one weapon, 'wave' is for clearing a wave. */
export const SUPPLIES: Record<SupplyKind, Partial<Record<GunKind, number>>> = {
  shotgun: { shotgun: 8 },
  smg: { smg: 32 },
  pistol: { pistol: 16 },
  sniper: { sniper: 4 },
  wave: { shotgun: 6, smg: 32, pistol: 16, sniper: 5 },
};
/** Only what fits the guns someone has. */
export const suppliesOf = (kind: SupplyKind, guns: readonly GunKind[]) => (Object.entries(SUPPLIES[kind]) as [GunKind, number][]).filter(([k]) => guns.includes(k));
const ROUNDS: Record<GunKind, string> = { shotgun: 'shells', smg: 'SMG rounds', pistol: 'pistol rounds', sniper: 'sniper rounds' };
/** '+8 shells, +32 SMG rounds, ...' */
export const describeSupply = (kind: SupplyKind, guns: readonly GunKind[]) => suppliesOf(kind, guns).map(([k, n]) => `+${n} ${ROUNDS[k]}`).join(', ');

/**
 * Thrown with its own key; a game starts without any. drop and wave: how many one drop and clearing a wave
 * give; max: the most that can be carried. rate: seconds between throws; speed and lift: of the throw;
 * reach: metres of the blast; danger and own: metres and damage for the thrower.
 */
export const GRENADE = { drop: 1, wave: 3, max: 6, rate: 0.9, fuse: 2, speed: 16, lift: 3, gravity: 16, reach: 7, damage: 300, danger: 4.5, own: 45 };
export const describeGrenades = (n: number) => `+${n} grenade${n === 1 ? '' : 's'}`;

export interface Shot { weapon: GunKind; origin: THREE.Vector3; dir: THREE.Vector3; spread: number; seed: number }
/** Where a ray meets a zombie. */
export interface Hit { id: number; type: ZombieType; dist: number; head: boolean }
/** The nearest zombie on a ray. */
export type HitTest = (origin: THREE.Vector3, dir: THREE.Vector3, far: number) => Hit | null;
export interface Pellet { i: number; dir: THREE.Vector3; dist: number; end: THREE.Vector3; hit: Hit | null; wall: THREE.Intersection | null }
type OnPellet = (pellet: Pellet) => void;
export interface Wound { zombie: Zombie; head: boolean; killed: boolean }
/** What an attack that hit has done. */
export interface Outcome { head: boolean; kills: Wound[] }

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
export function fireShot(shot: Shot, world: Pick<Collision, 'raycast'>, hitTest: HitTest, horde: Horde, by: HostPlayer, onPellet?: OnPellet): Outcome | null {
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

/** A blow with the knife at the moment it lands. */
export interface Cut { blow: Blow; origin: THREE.Vector3; dir: THREE.Vector3 }
const RAYS = 7; // close enough together that nobody stands between two of them

/** What a cut meets: the zombie nearest to the middle of it, or else a wall straight ahead. */
export function castCut({ blow, origin, dir: base }: Cut, world: Pick<Collision, 'raycast'>, hitTest: HitTest): Pellet | null {
  const { reach, arc } = KNIFE[blow];
  let ahead: Pellet | null = null;
  _u.set(0, 1, 0).cross(base).normalize();
  for (let i = 0; i < RAYS; i++) { // 0, then one to each side, further and further out
    const turn = Math.ceil(i / 2) / ((RAYS - 1) / 2) * arc * (i % 2 ? 1 : -1);
    const dir = base.clone().multiplyScalar(Math.cos(turn)).addScaledVector(_u, Math.sin(turn));
    const wall = world.raycast(origin, dir, reach), hit = hitTest(origin, dir, wall ? wall.distance : reach);
    const dist = hit ? hit.dist : wall ? wall.distance : reach;
    const touch: Pellet = { i, dir, dist, end: origin.clone().addScaledVector(dir, dist), hit, wall };
    if (hit) return { ...touch, hit: { ...hit, head: hit.head && i === 0 } }; // only a head that was aimed at counts
    if (i === 0 && wall) ahead = touch;
  }
  return ahead;
}

/** castCut that also deals the damage. Returns null for a miss. */
export function landCut(cut: Cut, world: Pick<Collision, 'raycast'>, hitTest: HitTest, horde: Horde, by: HostPlayer, onTouch?: OnPellet): Outcome | null {
  const d = KNIFE[cut.blow], touch = castCut(cut, world, hitTest);
  if (touch) onTouch?.(touch);
  const zombie = touch?.hit && horde.get(touch.hit.id);
  if (!touch?.hit || !zombie) return null;
  const { head } = touch.hit, killed = zombie.damage(d.damage, head, touch.dir, d.push, touch.end, by);
  return { head, kills: killed ? [{ zombie, head, killed }] : [] };
}
