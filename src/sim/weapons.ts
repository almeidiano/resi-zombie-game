import * as THREE from 'three';
import type { Collision } from './collision.ts';
import type { HatDrop } from './hats.ts';
import type { Host, HostPlayer } from './host.ts';
import type { ZombieType } from './types.ts';
import { clamp, seeded } from './util.ts';
import type { Horde, Zombie } from './zombies.ts';

export type GunKind = 'pistol' | 'shotgun' | 'smg' | 'sniper' | 'rifle';
/** What a player can have in hand. */
export type WeaponKind = 'knife' | GunKind;
/** A second trigger, under the right button of a gun, with rounds of its own. See SECONDARY. */
export type SecondaryKind = 'launcher';
/** Other ways for a gun to fire the rounds it has, also under the right button: 'burst' switches to several for one click and back, 'double' fires two at once. */
export type FireMode = 'burst' | 'double';
/** What goes off with a blast: thrown by hand, or fired from the launcher under a gun. */
export type BlastKind = 'grenade' | 'launcher';
/** What can kill a zombie. */
export type KillerKind = WeaponKind | BlastKind;
/** The guns that have to be found, and one of them lying on the ground. The bare name of a gun is ammunition for it. */
export type FoundKind = Exclude<GunKind, 'pistol'>;
export type GunDrop = `gun-${FoundKind}`;
export type PickupKind = GunKind | GunDrop | HatDrop | SecondaryKind | 'med' | 'grenade' | 'vest' | 'battery';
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
  /** What the right button does: aim along the sights, fire another way, or pull a second trigger. */
  secondary: 'aim' | FireMode | SecondaryKind;
  /** Has a telescopic sight, and is only accurate through it. */
  scope?: boolean;
}

export const WEAPONS: Record<GunKind, WeaponDef> = {
  pistol: { name: 'Pistola', damage: 36, pellets: 1, mag: 12, loaded: 12, reserve: 12, max: 120, rate: 0.17, auto: false, reload: 1.2, spread: 0.006, bloom: 0.012, kick: 0.5, push: 1.6, range: 120, secondary: 'burst' },
  shotgun: { name: 'Escopeta', damage: 17, pellets: 9, mag: 6, loaded: 6, reserve: 6, max: 48, rate: 0.85, auto: false, reload: 0.48, shells: true, spread: 0.05, bloom: 0.0, kick: 1.9, push: 1.3, range: 45, secondary: 'double' },
  smg: { name: 'Submetralhadora', damage: 21, pellets: 1, mag: 32, loaded: 32, reserve: 32, max: 256, rate: 0.078, auto: true, reload: 1.8, spread: 0.012, bloom: 0.007, kick: 0.32, push: 0.7, range: 90, secondary: 'launcher' },
  sniper: { name: 'Sniper', damage: 260, pellets: 1, mag: 5, loaded: 5, reserve: 5, max: 30, rate: 1.3, auto: false, reload: 2.4, spread: 0.05, bloom: 0, kick: 2.2, push: 4, range: 200, secondary: 'aim', scope: true },
  rifle: { name: 'Fuzil 7.62', damage: 48, pellets: 1, mag: 30, loaded: 20, reserve: 30, max: 90, rate: 0.12, auto: true, reload: 2.2, spread: 0.012, bloom: 0.018, kick: 0.85, push: 1.8, range: 150, secondary: 'aim' },
};
/** Seconds until a gun that was just taken in hand can fire. The one that was put away still has to wait for its own `rate`. */
export const CHANGE = 0.25;
/** One click in bursts: how many rounds, and seconds between them. All of it takes as long as that many single shots, so it is no faster in the long run. */
export const SALVO = { shots: 3, gap: 0.06 };
/** Two shells at once: each does what one alone would, so together twice as much. rate: seconds until the next shot. */
export const DOUBLE = { shells: 2, rate: 1.7, kick: 3.2 };
/** What a shot takes: rounds, seconds until the next one, and how hard it kicks. */
export const costOf = (gun: GunKind, two = false) => (two ? { rounds: DOUBLE.shells, rate: DOUBLE.rate, kick: DOUBLE.kick } : { rounds: 1, rate: WEAPONS[gun].rate, kick: WEAPONS[gun].kick });
/** Everything that takes ammunition. */
export const GUNS: GunKind[] = ['pistol', 'shotgun', 'smg', 'sniper', 'rifle'];
/** The guns everyone has from the start, besides the knife. */
export const START: GunKind[] = ['pistol'];
/** Those that zombies drop, see `arms` in types.ts. */
export const FOUND: FoundKind[] = ['shotgun', 'smg', 'sniper', 'rifle'];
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
  /** Share of the player's energy it takes, the same that sprinting uses up. Without enough of it there is no blow. */
  energy: number;
}
export const KNIFE: Record<Blow, BlowDef> = {
  slash: { damage: 35, rate: 0.4, lands: 0.14, reach: 2.1, arc: 0.5, push: 1.2, kick: 0.25, energy: 0.2 },
  stab: { damage: 120, rate: 1.1, lands: 0.35, reach: 2.1, arc: 0.2, push: 3.5, kick: 0.9, energy: 0.4 },
};

/** Ammunition handed out: a drop on the ground is for one weapon, 'wave' is for clearing a wave. */
export const SUPPLIES: Record<SupplyKind, Partial<Record<GunKind, number>>> = {
  shotgun: { shotgun: 8 },
  smg: { smg: 32 },
  pistol: { pistol: 16 },
  sniper: { sniper: 4 },
  rifle: { rifle: 30 },
  wave: { shotgun: 6, smg: 32, pistol: 16, sniper: 5, rifle: 30 },
};
/** Only what fits the guns someone has. */
export const suppliesOf = (kind: SupplyKind, guns: readonly GunKind[]) => (Object.entries(SUPPLIES[kind]) as [GunKind, number][]).filter(([k]) => guns.includes(k));
const ROUNDS: Record<GunKind, string> = { shotgun: 'cartuchos', smg: 'balas de submetralhadora', pistol: 'balas de pistola', sniper: 'balas de sniper', rifle: 'balas de fuzil' };
/** '+8 cartuchos, +32 balas de submetralhadora, ...' */
export const describeSupply = (kind: SupplyKind, guns: readonly GunKind[]) => suppliesOf(kind, guns).map(([k, n]) => `+${n} ${ROUNDS[k]}`).join(', ');

/**
 * Thrown with its own key; a game starts without any. drop and wave: how many one drop and clearing a wave
 * give; max: the most that can be carried. rate: seconds between throws; leaves: seconds from the key until it leaves
 * the hand, with its pin pulled by then; fuse: seconds from there to the blast; speed and lift: of the throw;
 * reach: metres of the blast; danger and own: metres and damage for the thrower.
 */
export const GRENADE = { drop: 1, wave: 3, max: 3, rate: 1.1, leaves: 0.65, fuse: 2, speed: 16, lift: 3, gravity: 16, reach: 10, damage: 300, danger: 4.5, own: 45 };
export const describeGrenades = (n: number) => `+${n} granada${n === 1 ? '' : 's'}`;

/**
 * A round from the launcher flies like a stone and goes off at the first thing it touches, with the blast of GRENADE.
 * speed, lift and gravity: of its flight; girth: metres from its middle to its edge; fuse: seconds after which it goes
 * off by itself, if it met nothing.
 */
export const LAUNCHER = { speed: 30, lift: 1.2, gravity: 10, girth: 0.1, fuse: 6 };

export interface SecondaryDef {
  /** Of one round. */
  name: string;
  plural: string;
  /** How many rounds a drop gives. There is no other way to get any: clearing a wave gives none. */
  drop: number;
  /** The most that can be carried. */
  max: number;
  /** Seconds between two pulls. */
  rate: number;
  kick: number;
  /** What it does, in the browser as on the server. `dir` is normalised. */
  pull(host: Host, by: HostPlayer, origin: THREE.Vector3, dir: THREE.Vector3): void;
}
export const SECONDARY: Record<SecondaryKind, SecondaryDef> = {
  launcher: { name: 'granada da submetralhadora', plural: 'granadas da submetralhadora', drop: 1, max: 3, rate: 1, kick: 2.2, pull: (host, by, origin, dir) => host.grenades.launch(by, origin, dir) },
};
export const isSecondary = (kind: PickupKind | SupplyKind): kind is SecondaryKind => Object.hasOwn(SECONDARY, kind);
/** What the right button does with a weapon. Null for the knife, which has its two blows. */
export const rightOf = (kind: WeaponKind | null) => (kind && kind !== 'knife' ? WEAPONS[kind].secondary : null);
/** The second trigger of a weapon, if it has one with rounds of its own. */
export function secondaryOf(kind: WeaponKind | null): SecondaryKind | null {
  const what = rightOf(kind);
  return what === 'aim' || what === 'burst' || what === 'double' ? null : what;
}
/** Rounds for every second trigger, as a game starts. */
export const noRounds = (): Record<SecondaryKind, number> => ({ launcher: 0 });
/** '+1 SMG grenade' */
export const describeSecondary = (kind: SecondaryKind) => { const { name, plural, drop } = SECONDARY[kind]; return `+${drop} ${drop === 1 ? name : plural}`; };

/** `two`: with DOUBLE, for guns that can. */
export interface Shot { weapon: GunKind; origin: THREE.Vector3; dir: THREE.Vector3; spread: number; seed: number; two?: boolean }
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
export function castShot({ weapon, origin, dir: base, spread, seed, two }: Shot, world: Pick<Collision, 'raycast'>, hitTest: HitTest, onPellet: OnPellet) {
  const d = WEAPONS[weapon], random = seeded(seed), pellets = d.pellets * costOf(weapon, two).rounds;
  _u.set(0, 1, 0).cross(base).normalize();
  _w.crossVectors(base, _u);
  for (let i = 0; i < pellets; i++) {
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
