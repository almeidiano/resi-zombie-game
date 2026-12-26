import type { Vector3 } from 'three';
import type { Acid } from './acid.ts';
import type { Collision } from './collision.ts';
import type { Grenades } from './grenades.ts';
import type { Pickups } from './pickups.ts';
import type { Rocks } from './rocks.ts';
import type { ZombieType } from './types.ts';
import type { Point, Triple } from './util.ts';
import type { Waves } from './waves.ts';
import type { Blow, GunKind, KillerKind, PickupKind, SupplyKind, Wound } from './weapons.ts';
import type { Horde } from './zombies.ts';

/** A player as the rules see one, be it the person at this page or someone in a room. */
export interface HostPlayer {
  /** Only players in a room have one. */
  readonly id?: number;
  readonly alive: boolean;
  readonly maxHp: number;
  hp: number;
  /** What is left of the vest. */
  armor: number;
  pos: Vector3;
  eye: Vector3;
  vel: Vector3;
  onGround: boolean;
  /** How many they carry. */
  readonly grenades: number;
  /** The guns they have. */
  readonly guns: readonly GunKind[];
  /** Seconds until acid may burn again. */
  acidT?: number;
  damage(amount: number, from: Point | null, knock?: number, lift?: number): void;
  collect(kind: PickupKind | SupplyKind): void;
}

/** What the rules run in: the browser (single player) or a room on the server. */
export interface Host {
  readonly world: Collision;
  readonly time: number;
  readonly players: HostPlayer[];
  readonly horde: Horde;
  readonly waves: Waves;
  readonly pickups: Pickups;
  readonly acid: Acid;
  readonly rocks: Rocks;
  readonly grenades: Grenades;
  /** Seconds between a blow landing on screen and it hurting. */
  readonly strikeDelay: number;
  /** Tells whoever draws the game what just happened. */
  emit(event: GameEvent): void;
  onWaveCleared(n: number): void;
  /** A grenade hurt zombies, and killed these. */
  onBlast(by: HostPlayer, kills: Wound[]): void;
}

/** What happens in the simulation. `p` is where, `k` a kind and `h` 1 for a headshot. */
export type SimEvent =
  | { e: 'spawn' | 'roar' | 'shriek' | 'swipe' | 'slam' | 'punch'; p: Triple }
  | { e: 'groan'; k: ZombieType; p: Triple }
  | { e: 'hit'; z: number; k: ZombieType; h: 0 | 1; p: Triple; d: Triple; by?: number }
  | { e: 'die'; z: number; k: ZombieType; p: Triple; at: Triple }
  | { e: 'spit' | 'rock'; id: number; p: Triple; v: Triple; g: number }
  | { e: 'toss'; id: number; p: Triple; v: Triple }
  | { e: 'splat' | 'crash' | 'boom'; id: number; p: Triple }
  | { e: 'puddle'; p: Triple; r: number; life: number }
  | { e: 'drop'; id: number; k: PickupKind; p: Triple }
  | { e: 'gone'; id: number }
  | { e: 'wave'; n: number; count: number; bosses: number }
  | { e: 'clear'; n: number };

export interface KillEvent { e: 'kill'; by: number; name: string; w: KillerKind; h: 0 | 1; k: ZombieType }

/** What only happens among several players. */
export type RoomEvent =
  | KillEvent
  | { e: 'joined' | 'left'; name: string }
  | { e: 'shot'; by: number; w: GunKind; to: Triple[] }
  | { e: 'cut'; by: number; b: Blow }
  | { e: 'down'; id: number; name: string }
  | { e: 'over'; n: number };

export type GameEvent = SimEvent | RoomEvent;
