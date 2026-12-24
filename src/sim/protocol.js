// What travels between browser and server. Movement and snapshots are sent many times a second
// and are binary; everything else is JSON with a `t` field that names it.

import { ORDER } from './weapons.js';
import { STATES, TYPE_NAMES, traits } from './types.js';

export const PROTOCOL = 4;            // raise when old pages can no longer talk to the server
export const MAX_PLAYERS = 16;
export const TICK = 1 / 20;           // server step, and time between snapshots
export const VIEW_DELAY = 0.1;        // how far behind the server the zombies are drawn
export const NAME_LENGTH = 16;
export const CODE_LENGTH = 5;
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L

const SNAPSHOT = 1, MOVE = 2;
const HEAD = 16, PLAYER = 12, ZOMBIE = 15, MOVE_SIZE = 12;
const POS = 256;                      // steps per metre: +-128 m fits in 16 bits
const ANGLE = 65536 / (Math.PI * 2);
const PHASES = ['break', 'fight', 'over'];

const putPos = (v, o, p) => { for (const k of ['x', 'y', 'z']) { v.setInt16(o, Math.max(-32768, Math.min(32767, Math.round(p[k] * POS))), true); o += 2; } };
const getPos = (v, o) => ({ x: v.getInt16(o, true) / POS, y: v.getInt16(o + 2, true) / POS, z: v.getInt16(o + 4, true) / POS });
const byte = (n) => Math.max(0, Math.min(255, Math.round(n)));

const putFlags = (p) => (p.alive ? 1 : 0) | (p.onGround ? 2 : 0) | (p.sprinting ? 4 : 0) | (p.aiming ? 8 : 0) | (p.reloading ? 16 : 0) | (ORDER.indexOf(p.weapon) << 5);
const getFlags = (f) => ({ alive: !!(f & 1), onGround: !!(f & 2), sprinting: !!(f & 4), aiming: !!(f & 8), reloading: !!(f & 16), weapon: ORDER[(f >> 5) & 3] ?? ORDER[0] });

export function encodeSnapshot({ time, phase, wave, timer, remaining, players, zombies }) {
  const v = new DataView(new ArrayBuffer(HEAD + players.length * PLAYER + zombies.length * ZOMBIE));
  v.setUint8(0, SNAPSHOT);
  v.setUint8(1, players.length);
  v.setUint16(2, zombies.length, true);
  v.setUint32(4, Math.round(time * 1000), true);
  v.setUint8(8, PHASES.indexOf(phase));
  v.setUint16(10, wave, true);
  v.setUint16(12, Math.max(0, Math.round(timer * 100)), true);
  v.setUint16(14, remaining, true);
  let o = HEAD;
  for (const p of players) {
    v.setUint8(o, p.id);
    v.setUint8(o + 1, putFlags(p));
    v.setUint8(o + 2, byte(Math.ceil(p.hp)));
    putPos(v, o + 3, p.pos);
    v.setUint16(o + 9, Math.round(p.yaw * ANGLE) & 0xffff, true);
    v.setInt8(o + 11, Math.round(p.pitch * 80));
    o += PLAYER;
  }
  for (const z of zombies) {
    v.setUint16(o, z.id, true);
    v.setUint8(o + 2, TYPE_NAMES.indexOf(z.type) | (STATES.indexOf(z.state) << 3));
    v.setUint8(o + 3, byte(z.t * 50));
    putPos(v, o + 4, z.pos);
    v.setUint16(o + 10, Math.round(z.yaw * ANGLE) & 0xffff, true);
    v.setUint8(o + 12, byte(z.gait * 30));
    v.setUint8(o + 13, Math.round(z.phase * (256 / (Math.PI * 2))) & 0xff);
    v.setUint8(o + 14, Math.ceil(Math.max(0, Math.min(1, z.health)) * 63) | (z.climb ? 64 : 0) | (z.fall < 0 ? 128 : 0));
    o += ZOMBIE;
  }
  return v.buffer;
}

export function decodeSnapshot(buffer) {
  const v = new DataView(buffer);
  if (v.byteLength < HEAD || v.getUint8(0) !== SNAPSHOT) return null;
  const snap = {
    time: v.getUint32(4, true) / 1000, phase: PHASES[v.getUint8(8)], wave: v.getUint16(10, true),
    timer: v.getUint16(12, true) / 100, remaining: v.getUint16(14, true), players: [], zombies: [],
  };
  let o = HEAD;
  for (let i = v.getUint8(1); i > 0; i--, o += PLAYER) {
    snap.players.push({ id: v.getUint8(o), ...getFlags(v.getUint8(o + 1)), hp: v.getUint8(o + 2), pos: getPos(v, o + 3), yaw: v.getUint16(o + 9, true) / ANGLE, pitch: v.getInt8(o + 11) / 80 });
  }
  for (let i = v.getUint16(2, true); i > 0; i--, o += ZOMBIE) {
    const id = v.getUint16(o, true), k = v.getUint8(o + 2), f = v.getUint8(o + 14), type = TYPE_NAMES[k & 7];
    snap.zombies.push({
      id, type, state: STATES[k >> 3], climb: !!(f & 64), fall: f & 128 ? -1 : 1, health: (f & 63) / 63, t: v.getUint8(o + 3) / 50, pos: getPos(v, o + 4),
      yaw: v.getUint16(o + 10, true) / ANGLE, gait: v.getUint8(o + 12) / 30, phase: v.getUint8(o + 13) * ((Math.PI * 2) / 256), ...traits(id, type),
    });
  }
  return snap;
}

/** `seq` echoes the last teleport, so the server can tell stale positions from new ones. */
export function encodeMove(seq, p) {
  const v = new DataView(new ArrayBuffer(MOVE_SIZE));
  v.setUint8(0, MOVE);
  v.setUint8(1, seq);
  v.setUint8(2, putFlags(p));
  putPos(v, 3, p.pos);
  v.setUint16(9, Math.round(p.yaw * ANGLE) & 0xffff, true);
  v.setInt8(11, Math.round(p.pitch * 80));
  return v.buffer;
}

/** @param data a Node Buffer or Uint8Array; returns null for anything that is not a move */
export function decodeMove(data) {
  if (data.byteLength !== MOVE_SIZE || data[0] !== MOVE) return null;
  const v = new DataView(data.buffer, data.byteOffset, MOVE_SIZE);
  return { seq: v.getUint8(1), ...getFlags(v.getUint8(2)), pos: getPos(v, 3), yaw: v.getUint16(9, true) / ANGLE, pitch: v.getInt8(11) / 80 };
}
