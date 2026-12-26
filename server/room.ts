import * as THREE from 'three';
import { Horde } from '../src/sim/zombies.ts';
import { Waves } from '../src/sim/waves.ts';
import { Pickups } from '../src/sim/pickups.ts';
import { Acid } from '../src/sim/acid.ts';
import { Rocks } from '../src/sim/rocks.ts';
import { Grenades } from '../src/sim/grenades.ts';
import { Snapshots } from '../src/sim/snapshots.ts';
import type { Collision } from '../src/sim/collision.ts';
import type { GameEvent, Host, HostPlayer } from '../src/sim/host.ts';
import { hitTestStates } from '../src/sim/pose.ts';
import type { ZombiePose } from '../src/sim/types.ts';
import { fireShot, landCut, type HitTest, type KillerKind, type Wound } from '../src/sim/weapons.ts';
import { clamp, xyz, type Triple } from '../src/sim/util.ts';
import { MAX_PLAYERS, TICK, encodeSnapshot, type CutMessage, type RoomSummary, type Score, type ServerMessage, type ShotMessage, type TossMessage } from '../src/sim/protocol.ts';
import { ServerPlayer, type Send, type Untrusted } from './player.ts';

const FIRST_BREAK = 20;    // seconds for friends to join before the first wave
const OVER = 12;           // seconds the final scores stay up before a new game
const FIELD_EVERY = 0.5;   // seconds between path updates, the costliest thing a room does
const FIELD_REACH = 90;    // metres; zombies further out are moved closer anyway
const REWIND = 0.6;        // furthest a shot may look into the past, in seconds
const IDLE_LIMIT = 180;    // seconds without touching the mouse

/** One game: up to 16 players against the same horde. Runs whether or not anyone is ready. */
export class Room implements Host {
  code: string;
  open: boolean;
  world: Collision;
  time = 0;
  began = 0;               // the `time` at which the current game began
  players: ServerPlayer[] = [];
  events: GameEvent[] = [];
  past = new Snapshots<{ time: number; zombies: ZombiePose[] }>();
  strikeDelay = 0.12;      // players see a blow about this much after it happens here
  over = false;
  overT = 0;
  fieldT = 0;
  rosterT = 0;
  late = 0;                // ms the slowest recent step came too late, set by the loop in app.ts
  timer?: NodeJS.Timeout;  // the next step, also set there
  horde: Horde;
  waves: Waves;
  pickups: Pickups;
  acid: Acid;
  rocks: Rocks;
  grenades: Grenades;

  constructor({ code, open, map }: { code: string; open: boolean; map: Collision }) {
    this.code = code;
    this.open = open;
    this.world = map.fork();
    this.horde = new Horde(this);
    this.waves = new Waves(this, { firstBreak: FIRST_BREAK });
    this.pickups = new Pickups(this);
    this.acid = new Acid(this);
    this.rocks = new Rocks(this);
    this.grenades = new Grenades(this);
  }

  get full() { return this.players.length >= MAX_PLAYERS; }
  get summary(): RoomSummary { return { code: this.code, players: this.players.length, wave: Math.max(1, this.waves.n) }; }
  get #roster(): Score[] { return this.players.map((p) => ({ id: p.id, name: p.name, score: p.score, kills: p.kills, heads: p.heads, downs: p.downs, acc: p.shots ? Math.round((p.hits / p.shots) * 100) : 0, ping: p.connection?.latency })); }

  emit(event: GameEvent) { this.events.push(event); }
  #all(data: string | ArrayBuffer) { for (const p of this.players) p.send(data); }

  /** Written out once, however many players there are. */
  #say(message: ServerMessage) { this.#all(JSON.stringify(message)); }

  join(name: string, send: Send) {
    let id = 1;
    while (this.players.some((p) => p.id === id)) id++;
    name = this.#unique(name);
    const player = new ServerPlayer(this, id, name, send);
    const at = this.#startFor(player);
    this.players.push(player);
    send({ t: 'joined', code: this.code, open: this.open, you: id, pickups: this.pickups.list.map(({ kind, ...p }) => ({ ...p, k: kind })) });
    player.place(at, 'join');
    this.emit({ e: 'joined', name });
    this.rosterT = 0;
    return player;
  }

  leave(player: ServerPlayer) {
    this.players = this.players.filter((p) => p !== player);
    for (const z of this.horde.list) if (z.target === player) z.target = null;
    this.emit({ e: 'left', name: player.name });
    this.rosterT = 0;
    if (this.players.length && !this.over && !this.players.some((p) => p.alive)) this.#end();
  }

  /** Two people may pick the same nickname; the kill feed still has to tell them apart. */
  #unique(name: string) {
    const taken = (n: string) => this.players.some((p) => p.name.toLowerCase() === n.toLowerCase());
    let n = name;
    for (let i = 2; taken(n); i++) n = `${name} (${i})`;
    return n;
  }

  /** Next to someone who is still fighting, or at the car park. */
  #startFor(player: ServerPlayer) {
    const { nav, home } = this.world;
    const friend = this.players.find((p) => p !== player && p.alive);
    const cx = friend ? friend.pos.x : nav.cellX(home), cz = friend ? friend.pos.z : nav.cellZ(home);
    const angle = player.id * 2.4, r = friend ? 2 : 1 + player.id * 0.3;
    let c = nav.nearestOpen(cx + Math.cos(angle) * r, cz + Math.sin(angle) * r, 30, false, friend?.pos.y);
    if (c < 0) c = home;
    const x = nav.cellX(c), z = nav.cellZ(c);
    return new THREE.Vector3(x, nav.heightAt(x, z, nav.ground[c]) + 0.05, z);
  }

  /** Judges an attack by where the zombies were on that player's screen. */
  #asSeen(then: number): HitTest {
    const at = clamp(then, this.time - REWIND, this.time), states = this.past.at(at, 'zombies');
    return (o, d, far) => hitTestStates(states.filter((z) => this.horde.get(z.id)?.alive), at, o, d, far);
  }

  shoot(player: ServerPlayer, m: Untrusted<ShotMessage>) {
    const shot = player.takeShot(m);
    if (!shot || this.over) return;
    const to: Triple[] = [];
    const result = fireShot(shot, this.world, this.#asSeen(shot.at), this.horde, player, (p) => { if (p.i % 2 === 0) to.push(xyz(p.end)); });
    this.emit({ e: 'shot', by: player.id, w: shot.weapon, to });
    if (!result) return;
    player.hits++;
    this.#credit(player, shot.weapon, result.kills);
    player.send({ t: 'mark', head: result.head, kill: result.kills.length > 0 });
  }

  cut(player: ServerPlayer, m: Untrusted<CutMessage>) {
    const cut = player.takeCut(m);
    if (!cut || this.over) return;
    this.emit({ e: 'cut', by: player.id, b: cut.blow });
    const result = landCut(cut, this.world, this.#asSeen(cut.at), this.horde, player);
    if (!result) return;
    this.#credit(player, 'knife', result.kills);
    player.send({ t: 'mark', head: result.head, kill: result.kills.length > 0 });
  }

  toss(player: ServerPlayer, m: Untrusted<TossMessage>) {
    const thrown = !this.over && player.takeToss(m);
    if (thrown) this.grenades.toss(player, thrown.origin, thrown.dir);
  }

  onBlast(by: HostPlayer, kills: Wound[]) {
    const player = this.players.find((p) => p === by);
    if (!player) return; // left while it was in the air
    this.#credit(player, 'grenade', kills);
    player.send({ t: 'mark', head: false, kill: kills.length > 0 });
  }

  #credit(player: ServerPlayer, w: KillerKind, kills: Wound[]) {
    for (const { zombie, head } of kills) {
      player.kills++;
      if (head) player.heads++;
      player.score += Math.round(zombie.def.score * (head ? 1.5 : 1));
      this.emit({ e: 'kill', by: player.id, name: player.name, w, h: head ? 1 : 0, k: zombie.type });
      this.pickups.lootFrom(zombie, player);
    }
  }

  onDown(player: ServerPlayer) {
    player.downs++;
    this.emit({ e: 'down', id: player.id, name: player.name });
    if (!this.players.some((p) => p.alive)) this.#end();
  }

  onWaveCleared(n: number) {
    for (const p of this.players) {
      p.score += n * 250;
      if (p.alive) p.heal(25);
      else { p.restock(); p.place(this.#startFor(p), 'revive'); }
      p.collect('wave');
    }
  }

  #end() {
    this.over = true;
    this.overT = OVER;
    this.rosterT = 0;
    this.emit({ e: 'over', n: this.waves.n });
  }

  #restart() {
    this.over = false;
    this.began = this.time;
    this.horde.clear(); this.acid.clear(); this.rocks.clear(); this.grenades.clear(); this.pickups.clear(); this.past.clear();
    this.waves.reset();
    this.events = [];
    for (const p of this.players) { p.newGame(); p.hp = 0; }
    for (const p of this.players) p.place(this.#startFor(p), 'restart');
    this.rosterT = 0;
  }

  /** One step of the game, always TICK long. */
  tick() {
    this.time += TICK;
    for (const p of this.players) p.update();
    for (const p of this.players.filter((q) => q.idle > IDLE_LIMIT)) p.kick('idle');
    if (!this.players.length) return;

    this.fieldT -= TICK;
    if (this.fieldT <= 0) {
      this.fieldT = FIELD_EVERY;
      const alive = this.players.filter((p) => p.alive);
      if (alive.length) this.world.nav.updateField(alive.map((p) => p.pos), FIELD_REACH);
    }
    if (this.over) { this.overT -= TICK; if (this.overT <= 0) this.#restart(); }
    else this.waves.update(TICK);
    this.horde.update(TICK);
    this.pickups.update(TICK);
    this.acid.update(TICK);
    this.rocks.update(TICK);
    this.grenades.update(TICK);

    const { waves, horde, players, time } = this;
    this.past.push({ time, zombies: horde.list.map((z) => ({
      id: z.id, type: z.type, state: z.state, t: z.t, pos: z.pos.clone(), yaw: z.yaw, gait: z.gait, phase: z.phase, climb: z.climb, fall: z.fall, size: z.size, speed: z.speed,
    })) });
    if (this.events.length) { this.#say({ t: 'ev', at: time, ev: this.events }); this.events = []; }
    this.rosterT -= TICK;
    if (this.rosterT <= 0) { this.rosterT = 1; this.#say({ t: 'roster', list: this.#roster, late: Math.round(this.late), began: this.began }); this.late = 0; }
    this.#all(encodeSnapshot({
      time, wave: waves.n, phase: this.over ? 'over' : waves.phase, timer: this.over ? this.overT : waves.timer, remaining: waves.remaining, players, zombies: horde.list,
    }));
  }
}
