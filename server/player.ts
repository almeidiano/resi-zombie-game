import * as THREE from 'three';
import type { HostPlayer } from '../src/sim/host.ts';
import { FIRST, GRENADE, KNIFE, START, WEAPONS, gunIn, isGunDrop, suppliesOf, type Blow, type Cut, type GunKind, type PickupKind, type Shot, type SupplyKind, type WeaponKind } from '../src/sim/weapons.ts';
import { VEST, soak } from '../src/sim/pickups.ts';
import { clamp, type Point, type Triple } from '../src/sim/util.ts';
import { TICK, type CutMessage, type KickReason, type Move, type PlaceReason, type PlayerState, type ServerMessage, type ShotMessage, type TossMessage } from '../src/sim/protocol.ts';
import type { Room } from './room.ts';

const EYE = 1.62;
const TOP_SPEED = 10, LEASH = 20;     // metres per second, and metres of slack after a network hiccup
const BURST = 0.25;                   // seconds of shots or blows that may arrive bunched together

/** Sends a message; text is JSON already, and binary data a snapshot. */
export type Send = (data: ServerMessage | string | ArrayBuffer) => void;
/** A message with the right name and anything at all in it: it comes from a stranger. */
export type Untrusted<T> = { [K in keyof T]?: unknown };

const isGun = (w: unknown): w is GunKind => typeof w === 'string' && Object.hasOwn(WEAPONS, w);
const isBlow = (b: unknown): b is Blow => typeof b === 'string' && Object.hasOwn(KNIFE, b);
const isNumber = (n: unknown): n is number => Number.isFinite(n);
const isTriple = (a: unknown): a is Triple => Array.isArray(a) && a.length === 3 && a.every(isNumber);

/** One person in a room. They move themselves; everything that happens to them is decided here. */
export class ServerPlayer implements HostPlayer, PlayerState {
  room: Room;
  id: number;
  name: string;
  send: Send;
  /** Removes the player from the room and tells them why. Set by whoever holds the connection. */
  kick!: (why: KickReason) => void;
  /** Its ping goes into the score table. */
  connection?: { latency?: number };

  pos = new THREE.Vector3();
  eye = new THREE.Vector3();
  vel = new THREE.Vector3();
  last = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  weapon: WeaponKind = FIRST;
  onGround = true;
  sprinting = false;
  aiming = false;
  reloading = false;

  hp = 0;
  maxHp = 100;
  armor = 0;    // what is left of the vest
  acidT = 0;
  outside = 0;  // seconds out of the horde's reach
  idle = 0;     // seconds without touching the mouse
  seq = 0;      // number of the last teleport
  slack = 0;    // metres the player may still move
  cool = 0;     // seconds of shooting still allowed

  score = 0;
  kills = 0;
  heads = 0;
  downs = 0;
  shots = 0;
  hits = 0;
  guns: GunKind[] = [];
  ammo: Record<GunKind, number> = { pistol: 0, shotgun: 0, smg: 0, sniper: 0 };

  grenades = 0;
  tossCool = 0; // seconds until the next throw
  cutAt = -Infinity; // the room's `time` from which the next blow with the knife may begin

  constructor(room: Room, id: number, name: string, send: Send) {
    this.room = room;
    this.id = id;
    this.name = name;
    this.send = send;
    this.newGame();
  }

  newGame() {
    this.score = 0; this.kills = 0; this.heads = 0; this.downs = 0; this.shots = 0; this.hits = 0;
    this.ammo = { pistol: 0, shotgun: 0, smg: 0, sniper: 0 };
    this.guns = [...START];
    this.grenades = 0;
    this.restock();
  }

  /** At least a starting load, so nobody comes back with nothing to shoot with. */
  restock() { for (const k of START) this.ammo[k] = Math.max(this.ammo[k], WEAPONS[k].loaded + WEAPONS[k].reserve); }

  get alive() { return this.hp > 0; }
  get vest() { return this.armor > 0; }

  /** Puts the player somewhere. Positions they sent before hearing of it are ignored. */
  place(pos: THREE.Vector3, why: PlaceReason) {
    this.pos.copy(pos);
    this.last.copy(pos);
    this.eye.copy(pos).setY(pos.y + EYE);
    this.vel.set(0, 0, 0);
    this.seq = (this.seq + 1) & 0xff;
    this.slack = 4;
    if (why !== 'fix') {
      this.hp = this.maxHp; this.armor = 0;
      this.yaw = Math.PI * 0.02; this.pitch = 0;
      this.weapon = FIRST;
      this.onGround = true;
      this.sprinting = this.aiming = this.reloading = false;
      this.outside = 0; this.acidT = 0; this.cool = BURST; this.tossCool = 0;
    }
    this.send({ t: 'place', why, seq: this.seq, p: pos.toArray() });
  }

  move(m: Move) {
    if (!this.alive || m.seq !== this.seq) return;
    if (m.yaw !== this.yaw || m.pitch !== this.pitch) this.idle = 0;
    this.yaw = m.yaw; this.pitch = m.pitch;
    this.weapon = m.weapon === 'knife' || this.guns.includes(m.weapon) ? m.weapon : FIRST;
    this.onGround = m.onGround; this.sprinting = m.sprinting; this.aiming = m.aiming; this.reloading = m.reloading;
    const step = Math.hypot(m.pos.x - this.pos.x, m.pos.z - this.pos.z);
    const { bounds } = this.room.world;
    if (step > this.slack || m.pos.y > bounds.max.y + 3 || m.pos.y < bounds.min.y - 9) { this.place(this.pos.clone(), 'fix'); return; }
    this.slack -= step;
    this.pos.copy(m.pos);
    this.eye.copy(m.pos).setY(m.pos.y + EYE);
  }

  /** Checks a shot against rate of fire, ammunition and position; null when it is not allowed. */
  takeShot({ w, o, d: towards, s, seed, at }: Untrusted<ShotMessage>): (Shot & { at: number }) | null {
    if (!this.alive || !isGun(w) || !isTriple(o) || !isTriple(towards) || !isNumber(s) || !isNumber(at) || !isNumber(seed) || !Number.isInteger(seed)) return null;
    if (this.cool < 0 || this.ammo[w] <= 0) return null;
    const d = WEAPONS[w], origin = new THREE.Vector3(...o), dir = new THREE.Vector3(...towards);
    if (origin.distanceTo(this.eye) > 3 || dir.lengthSq() < 0.5) return null;
    this.cool -= d.rate;
    this.ammo[w]--;
    this.shots++;
    this.idle = 0;
    return { weapon: w, origin, dir: dir.normalize(), spread: clamp(s, d.scope ? 0 : d.spread * 0.3, 0.2), seed, at };
  }

  /** Checks a blow with the knife, which began a moment before it lands; null when it is not allowed. */
  takeCut({ b, o, d, at }: Untrusted<CutMessage>): (Cut & { at: number }) | null {
    if (!this.alive || !isBlow(b) || !isTriple(o) || !isTriple(d) || !isNumber(at)) return null;
    const { lands, rate } = KNIFE[b], began = this.room.time - lands, origin = new THREE.Vector3(...o), dir = new THREE.Vector3(...d);
    if (began < this.cutAt - BURST || origin.distanceTo(this.eye) > 3 || dir.lengthSq() < 0.5) return null;
    this.cutAt = Math.max(began, this.cutAt) + rate;
    this.idle = 0;
    return { blow: b, origin, dir: dir.normalize(), at };
  }

  /** Checks a throw; null when it is not allowed. */
  takeToss({ o, d }: Untrusted<TossMessage>) {
    if (!this.alive || !isTriple(o) || !isTriple(d) || this.grenades <= 0 || this.tossCool > 0) return null;
    const origin = new THREE.Vector3(...o), dir = new THREE.Vector3(...d);
    if (origin.distanceTo(this.eye) > 3 || dir.lengthSq() < 0.5) return null;
    this.grenades--;
    this.tossCool = GRENADE.rate - BURST;
    this.idle = 0;
    return { origin, dir: dir.normalize() };
  }

  damage(amount: number, from: Point | null, knock = 0, lift = 0) {
    if (!this.alive || this.room.over) return;
    if (from) amount = soak(this, amount); // a vest does not help against acid underfoot
    this.hp = Math.max(0, this.hp - amount);
    this.slack += knock / 5 + lift; // being thrown is not cheating
    this.send({ t: 'hurt', n: amount, hp: this.hp, armor: this.armor, from: from && [from.x, from.y, from.z], knock, lift });
    if (!this.alive) this.room.onDown(this);
  }

  heal(n: number) { if (this.alive) this.hp = Math.min(this.maxHp, this.hp + n); }

  collect(kind: PickupKind | SupplyKind) {
    if (kind === 'med') this.heal(35);
    else if (kind === 'grenade') this.#addGrenades(GRENADE.drop);
    else if (kind === 'vest') this.armor = Math.min(VEST.max, this.armor + VEST.gain);
    else if (isGunDrop(kind)) this.#take(gunIn(kind));
    else for (const [k, n] of suppliesOf(kind, this.guns)) this.ammo[k] = Math.min(this.ammo[k] + n, WEAPONS[k].max + WEAPONS[k].mag);
    if (kind === 'wave') this.#addGrenades(GRENADE.wave);
    this.send({ t: 'got', k: kind });
  }
  #take(gun: GunKind) {
    if (this.guns.includes(gun)) return;
    this.guns.push(gun);
    this.ammo[gun] = WEAPONS[gun].loaded + WEAPONS[gun].reserve;
  }
  #addGrenades(n: number) { this.grenades = Math.min(GRENADE.max, this.grenades + n); }

  update() {
    this.slack = Math.min(LEASH, this.slack + TOP_SPEED * TICK);
    this.cool = Math.min(BURST, this.cool + TICK);
    this.tossCool -= TICK;
    this.vel.lerp(this.last.subVectors(this.pos, this.last).divideScalar(TICK).setY(0), 0.4);
    this.last.copy(this.pos);
    if (!this.alive) return;
    this.idle += TICK;

    // Rooftops and the woods cannot be reached by the horde, so they are not a refuge.
    const { nav } = this.room.world, c = nav.index(this.pos.x, this.pos.z, this.pos.y);
    const refuge = !nav.playable(c) && nav.nearestOpen(this.pos.x, this.pos.z, 5, true, this.pos.y) < 0;
    this.outside = refuge ? this.outside + TICK : 0;
    if (this.outside > 5) { this.outside -= 0.5; this.damage(6, null); }
  }
}
