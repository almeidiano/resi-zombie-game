// What travels between browser and server. Movement and snapshots are sent many times a second
// and are binary; everything else is JSON with a `t` field that names it.

import type { DoorList } from './doors.ts';
import type { GameEvent } from './host.ts';
import type { FogEvent } from './fog.ts';
import type { RainEvent } from './rain.ts';
import { LAPS, STATES, TYPE_NAMES, traits, type ZombieState } from './types.ts';
import type { Point, Triple } from './util.ts';
import type { StoryState } from './story.ts';
import type { WaveStatus } from './waves.ts';
import { FIRST, ORDER, type Blow, type GunKind, type PickupKind, type SupplyKind, type WeaponKind } from './weapons.ts';

export const PROTOCOL = 29;           // raise when old pages can no longer talk to the server
export const MAX_PLAYERS = 16;
export const TICK = 1 / 20;           // server step, and time between snapshots
export const VIEW_DELAY = 0.1;        // how far behind the server the zombies are drawn
export const NAME_LENGTH = 16;
export const CODE_LENGTH = 5;
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L

const SNAPSHOT = 1, MOVE = 2;
const HEAD = 22, PLAYER = 19, ZOMBIE = 16, MOVE_SIZE = 17;
const POS = 128;                      // steps per metre: +-256 m fits in 16 bits
const ANGLE = 65536 / (Math.PI * 2), ROUND = ANGLE / LAPS;
const BLINK = 5;                      // steps per second of a knockout
const CELL = 25;                      // steps per cell of the battery, so that whole ones arrive whole
const PHASES: WaveStatus['phase'][] = ['break', 'fight', 'over'];

export interface PlayerFlags { alive: boolean; onGround: boolean; sprinting: boolean; aiming: boolean; reloading: boolean; vest: boolean; /** The flashlight is on. */ torch: boolean; /** A button turns the barrels of the gun in hand. */ spinning: boolean; weapon: WeaponKind }
interface Placement { pos: Point; yaw: number; pitch: number; roll: number; rollYaw: number; rollFacing: number }
export interface PlayerState extends PlayerFlags, Placement {
  id: number;
  hp: number;
  /** Seconds left of being knocked out, or 0. */
  down: number;
  /** How far a friend has got with helping them up, from 0 to 1. */
  saved: number;
  /** The friend they are helping up, or 0. */
  helps: number;
}
/** What a player reports about themselves. */
export interface Move extends PlayerFlags, Placement { seq: number; /** Cells left for the flashlight. */ battery: number }

export interface Snapshot {
  /** Seconds on the server's clock. */
  time: number;
  wave: number;
  phase: WaveStatus['phase'];
  timer: number;
  remaining: number;
  players: PlayerState[];
  zombies: ZombieState[];
  /** The one football. */
  balls: { id: number; pos: Point; yaw: number }[];
}

export interface RoomSummary { code: string; players: number; wave: number }
export interface Score { id: number; name: string; score: number; kills: number; heads: number; downs: number; /** Accuracy in percent. */ acc: number; ping?: number }
export type PlaceReason = 'join' | 'fix' | 'revive' | 'restart';
export type Refusal = 'version' | 'name' | 'busy' | 'missing' | 'full';
export type KickReason = 'idle' | 'crash';

export interface ShotMessage {
  t: 'shot';
  w: GunKind;
  /** From where, in which direction, and with how much spread. */
  o: Triple;
  d: Triple;
  s: number;
  seed: number;
  /** Two shells at once. */
  two?: boolean;
  /** The moment that was on the shooter's screen. */
  at: number;
}

/** A blow with the knife that lands now; the rest as in a shot. */
export interface CutMessage { t: 'cut'; b: Blow; o: Triple; d: Triple; at: number }

/** A grenade, from where and in which direction. */
export interface TossMessage { t: 'toss'; o: Triple; d: Triple }

/** The second trigger of this gun, from where and in which direction. */
export interface SecondMessage { t: 'second'; w: GunKind; o: Triple; d: Triple }

/** E was pressed, for this drawer if it was for one, or for this door. */
export interface UseMessage { t: 'use'; n?: number; door?: number }

/** E is held to help this friend up, or no longer held (0). */
export interface HelpMessage { t: 'help'; id: number }

export type ClientMessage =
  | { t: 'hello'; v: number; name: string }
  | { t: 'rooms' | 'leave' | 'create' }
  | { t: 'join'; code: string }
  | ShotMessage
  | CutMessage
  | TossMessage
  | SecondMessage
  | UseMessage
  | HelpMessage;

export type ServerMessage =
  | { t: 'rooms'; list: RoomSummary[] }
  | { t: 'joined'; code: string; you: number; pickups: ({ id: number; k: PickupKind; t: number; stays?: boolean } & Point)[] }
  | { t: 'error'; why: Refusal }
  | { t: 'kicked'; why: KickReason }
  | { t: 'place'; why: PlaceReason; seq: number; p: Triple }
  | { t: 'hurt'; n: number; hp: number; armor: number; from: Triple | null; knock: number; lift: number; /** Knocked out by it, for so many seconds. */ down: number }
  /** A friend has helped them up. */
  | { t: 'up'; hp: number; by: string }
  | { t: 'daze'; /** For how many seconds. */ s: number }
  | { t: 'mark'; head: boolean; kill: boolean; knife?: boolean }
  | { t: 'story'; s: StoryState }
  /** What the locks of this game were drawn from, and every door that is not shut or was unlocked. */
  | { t: 'doors'; lots: number; list: DoorList }
  | { t: 'got'; k: PickupKind | SupplyKind }
  | { t: 'ev'; at: number; ev: GameEvent[] }
  | { t: 'roster'; list: Score[]; /** ms the server's slowest step came too late. */ late: number; /** When this game began, on the server's clock: it gives the time of day. */ began: number; fog: FogEvent | null; rain: RainEvent | null };

/** One of the server's messages by its name. */
export type Message<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;

const putPos = (v: DataView, o: number, p: Point) => { for (const k of ['x', 'y', 'z'] as const) { v.setInt16(o, Math.max(-32768, Math.min(32767, Math.round(p[k] * POS))), true); o += 2; } };
const getPos = (v: DataView, o: number): Point => ({ x: v.getInt16(o, true) / POS, y: v.getInt16(o + 2, true) / POS, z: v.getInt16(o + 4, true) / POS });
const byte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));

// Two bytes: the weapon has the second one to itself.
const putFlags = (p: Partial<PlayerFlags> & { weapon: WeaponKind }) => (p.alive ? 1 : 0) | (p.onGround ? 2 : 0) | (p.sprinting ? 4 : 0) | (p.aiming ? 8 : 0) | (p.reloading ? 16 : 0) | (p.vest ? 32 : 0) | (p.torch ? 64 : 0) | (p.spinning ? 128 : 0) | (ORDER.indexOf(p.weapon) << 8);
const getFlags = (f: number): PlayerFlags => ({ alive: !!(f & 1), onGround: !!(f & 2), sprinting: !!(f & 4), aiming: !!(f & 8), reloading: !!(f & 16), vest: !!(f & 32), torch: !!(f & 64), spinning: !!(f & 128), weapon: ORDER[f >> 8] ?? FIRST });

export function encodeSnapshot({ time, phase, wave, timer, remaining, players, zombies, balls }: Snapshot) {
  const v = new DataView(new ArrayBuffer(HEAD + players.length * PLAYER + zombies.length * ZOMBIE));
  v.setUint8(0, SNAPSHOT);
  v.setUint8(1, players.length);
  v.setUint16(2, zombies.length, true);
  v.setUint32(4, Math.round(time * 1000), true);
  v.setUint8(8, PHASES.indexOf(phase));
  v.setUint16(10, wave, true);
  v.setUint16(12, Math.max(0, Math.round(timer * 100)), true);
  v.setUint16(14, remaining, true);
  putPos(v, 16, balls[0].pos);
  let o = HEAD;
  for (const p of players) {
    v.setUint8(o, p.id);
    v.setUint16(o + 1, putFlags(p), true);
    v.setUint8(o + 3, byte(Math.ceil(p.hp)));
    putPos(v, o + 4, p.pos);
    v.setUint16(o + 10, Math.round(p.yaw * ANGLE) & 0xffff, true);
    v.setInt8(o + 12, Math.round(p.pitch * 80));
    v.setUint8(o + 13, byte(p.roll * 255));
    v.setUint8(o + 14, Math.round(p.rollYaw * (256 / (Math.PI * 2))) & 0xff);
    v.setUint8(o + 15, Math.round(p.rollFacing * (256 / (Math.PI * 2))) & 0xff);
    v.setUint8(o + 16, byte(Math.ceil(p.down * BLINK)));
    v.setUint8(o + 17, byte(Math.ceil(p.saved * 255)));
    v.setUint8(o + 18, p.helps);
    o += PLAYER;
  }
  for (const z of zombies) {
    v.setUint16(o, z.id, true);
    v.setUint8(o + 2, TYPE_NAMES.indexOf(z.type) | (STATES.indexOf(z.state) << 3));
    v.setUint8(o + 3, byte(z.t * 50));
    putPos(v, o + 4, z.pos);
    v.setUint16(o + 10, Math.round(z.yaw * ANGLE) & 0xffff, true);
    v.setUint8(o + 12, byte(z.gait * 30));
    v.setUint16(o + 13, Math.round(z.phase * ROUND) & 0xffff, true);
    v.setUint8(o + 15, Math.ceil(Math.max(0, Math.min(1, z.health)) * 63) | (z.climb ? 64 : 0) | (z.fall < 0 ? 128 : 0));
    o += ZOMBIE;
  }
  return v.buffer;
}

export function decodeSnapshot(buffer: ArrayBuffer): Snapshot | null {
  const v = new DataView(buffer);
  if (v.byteLength < HEAD || v.getUint8(0) !== SNAPSHOT) return null;
  const snap: Snapshot = {
    time: v.getUint32(4, true) / 1000, phase: PHASES[v.getUint8(8)], wave: v.getUint16(10, true),
    timer: v.getUint16(12, true) / 100, remaining: v.getUint16(14, true), players: [], zombies: [], balls: [{ id: 0, pos: getPos(v, 16), yaw: 0 }],
  };
  let o = HEAD;
  for (let i = v.getUint8(1); i > 0; i--, o += PLAYER) {
    snap.players.push({ id: v.getUint8(o), ...getFlags(v.getUint16(o + 1, true)), hp: v.getUint8(o + 3), pos: getPos(v, o + 4), yaw: v.getUint16(o + 10, true) / ANGLE, pitch: v.getInt8(o + 12) / 80, roll: v.getUint8(o + 13) / 255, rollYaw: v.getUint8(o + 14) * (Math.PI * 2 / 256), rollFacing: v.getUint8(o + 15) * (Math.PI * 2 / 256), down: v.getUint8(o + 16) / BLINK, saved: v.getUint8(o + 17) / 255, helps: v.getUint8(o + 18) });
  }
  for (let i = v.getUint16(2, true); i > 0; i--, o += ZOMBIE) {
    const id = v.getUint16(o, true), k = v.getUint8(o + 2), f = v.getUint8(o + 15), type = TYPE_NAMES[k & 7];
    snap.zombies.push({
      id, type, state: STATES[k >> 3], climb: !!(f & 64), fall: f & 128 ? -1 : 1, health: (f & 63) / 63, t: v.getUint8(o + 3) / 50, pos: getPos(v, o + 4),
      yaw: v.getUint16(o + 10, true) / ANGLE, gait: v.getUint8(o + 12) / 30, phase: v.getUint16(o + 13, true) / ROUND, ...traits(id, type),
    });
  }
  return snap;
}

/** `seq` echoes the last teleport, so the server can tell stale positions from new ones. */
export function encodeMove(seq: number, p: Partial<PlayerFlags> & { weapon: WeaponKind; battery: number } & Placement) {
  const v = new DataView(new ArrayBuffer(MOVE_SIZE));
  v.setUint8(0, MOVE);
  v.setUint8(1, seq);
  v.setUint16(2, putFlags(p), true);
  putPos(v, 4, p.pos);
  v.setUint16(10, Math.round(p.yaw * ANGLE) & 0xffff, true);
  v.setInt8(12, Math.round(p.pitch * 80));
  v.setUint8(13, byte(p.roll * 255));
  v.setUint8(14, Math.round(p.rollYaw * (256 / (Math.PI * 2))) & 0xff);
  v.setUint8(15, Math.round(p.rollFacing * (256 / (Math.PI * 2))) & 0xff);
  v.setUint8(16, byte(p.battery * CELL));
  return v.buffer;
}

/** @param data a Node Buffer or Uint8Array; returns null for anything that is not a move */
export function decodeMove(data: Uint8Array): Move | null {
  if (data.byteLength !== MOVE_SIZE || data[0] !== MOVE) return null;
  const v = new DataView(data.buffer, data.byteOffset, MOVE_SIZE);
  return { seq: v.getUint8(1), ...getFlags(v.getUint16(2, true)), pos: getPos(v, 4), yaw: v.getUint16(10, true) / ANGLE, pitch: v.getInt8(12) / 80, roll: v.getUint8(13) / 255, rollYaw: v.getUint8(14) * (Math.PI * 2 / 256), rollFacing: v.getUint8(15) * (Math.PI * 2 / 256), battery: v.getUint8(16) / CELL };
}
