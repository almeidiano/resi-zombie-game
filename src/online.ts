import * as THREE from 'three';
import { playEvent } from './events.ts';
import { Teammate, textColorOf } from './teammate.ts';
import { Snapshots } from './sim/snapshots.ts';
import type { Game } from './main.ts';
import type { Net } from './net.ts';
import type { GameEvent } from './sim/host.ts';
import { flyGrenade, type Grenade } from './sim/grenades.ts';
import type { Drop } from './sim/pickups.ts';
import { TICK, VIEW_DELAY, decodeSnapshot, encodeMove, type Message, type Score, type Snapshot } from './sim/protocol.ts';
import type { ZombieState } from './sim/types.ts';
import type { Triple } from './sim/util.ts';
import type { WaveStatus } from './sim/waves.ts';
import type { Cut, Shot } from './sim/weapons.ts';

const RECENT = 30_000; // ms of connection history shown in the score table
const GRIEVE = 2.2; // seconds looking at one's own body before following a teammate
const _muzzle = new THREE.Vector3(), _to = new THREE.Vector3(), _eye = new THREE.Vector3(), _back = new THREE.Vector3();

const round = (v: THREE.Vector3) => v.toArray().map((n) => Math.round(n * 1e4) / 1e4) as Triple;

/** What can hold a game up: updates that take long, a slow server, or a slow browser. */
type Trouble = 'gap' | 'late' | 'frame';

/** A game running on the server: receives it, draws it, and reports what this player does. */
export class Online {
  game: Game;
  net: Net;
  code: string;
  open: boolean;
  id: number;
  past = new Snapshots<Snapshot>();
  queue: [number, GameEvent][] = []; // events waiting for the drawn moment to catch up with them
  zombies: ZombieState[] = [];
  pickups: { list: Drop[] };
  grenades: { list: Grenade[] } = { list: [] };
  waves: WaveStatus = { n: 0, phase: 'break', timer: 0, remaining: 0 };
  roster: Score[] = [];
  health: { now: number; kind: Trouble; ms: number }[] = []; // the last seconds of the connection, for the score table
  team = new Map<number, Teammate>();
  viewTime = 0;
  began = 0; // when this game began, on the server's clock
  seq = 0;
  sendT = 0;
  watching: Teammate | null = null;
  heard?: number; // when the last snapshot came, in ms
  ahead?: number; // how far the server's clock is ahead of this one, in seconds
  drawn?: number; // when the last frame was drawn, in seconds

  constructor(game: Game, net: Net, { code, open, you, pickups }: Message<'joined'>) {
    this.game = game;
    this.net = net;
    this.code = code;
    this.open = open;
    this.id = you;
    this.pickups = { list: pickups.map(({ k, ...p }) => ({ ...p, kind: k })) };
  }

  // ---- from the server

  snapshot(buffer: ArrayBuffer) {
    const snap = decodeSnapshot(buffer);
    if (!snap) return;
    this.#watch('gap', this.silence);
    this.heard = performance.now();
    const ahead = snap.time - performance.now() / 1000;
    // Follow the fastest arrivals, and forget them slowly in case the route gets longer.
    if (this.ahead === undefined || ahead > this.ahead || ahead < this.ahead - 0.3) this.ahead = ahead;
    else this.ahead += (ahead - this.ahead) * 0.01;
    if (this.past.last && snap.time < this.past.last.time) { this.past.clear(); this.viewTime = 0; }
    this.past.push(snap);
    const w = this.waves, me = snap.players.find((p) => p.id === this.id);
    w.n = snap.wave; w.phase = snap.phase; w.timer = snap.timer; w.remaining = snap.remaining;
    if (me?.alive && this.game.player.alive) this.game.player.hp = me.hp;
  }

  /** Once a second: scores and pings, when the game began, and how late the server's slowest step was. */
  scores({ list, late = 0, began = 0 }: Message<'roster'>) {
    this.roster = list;
    this.began = began;
    this.#watch('late', late);
  }

  /** ms since the server was last heard from. */
  get silence() { return this.heard ? performance.now() - this.heard : 0; }
  #watch(kind: Trouble, ms: number) {
    const now = performance.now();
    while (this.health.length && now - this.health[0].now > RECENT) this.health.shift();
    this.health.push({ now, kind, ms });
  }
  /** The worst of the last while, in ms: 'gap' between updates, server 'late', or 'frame' of this browser. */
  worst(kind: Trouble) { return this.health.reduce((m, h) => (h.kind === kind ? Math.max(m, h.ms) : m), kind === 'gap' ? this.silence : 0); }

  ev({ at, ev }: Message<'ev'>) { for (const e of ev) this.queue.push([at, e]); }

  place({ why, seq, p }: Message<'place'>) {
    const { game } = this, { player, weapons } = game;
    this.seq = seq;
    if (why === 'fix') { player.pos.fromArray(p); player.vel.set(0, 0, 0); player.vy = 0; return; }
    player.reset(p[0], p[2]);
    player.pos.fromArray(p);
    player.safe.copy(player.pos);
    this.watching = null;
    if (why === 'revive') { weapons.restock(); game.hud.toast('You are back in the fight'); return; }
    weapons.reset();
    if (why === 'restart') { this.queue = []; this.past.clear(); this.pickups.list = []; this.grenades.list = []; game.fx.clear(); }
  }

  hurt({ n, hp, armor, from, knock, lift }: Message<'hurt'>) {
    const { player, hud } = this.game;
    if (!player.alive) return;
    player.hp = hp;
    player.armor = armor;
    player.feel(n, from && { x: from[0], y: from[1], z: from[2] }, knock, lift);
    if (!player.alive) hud.banner('You are down', this.waves.phase === 'fight' ? 'You return when the wave is cleared' : '');
  }

  mark({ head, kill }: Message<'mark'>) { this.game.weapons.landed(head, kill); }
  got({ k }: Message<'got'>) { this.game.player.collect(k); }

  #play(ev: GameEvent) {
    const { game } = this, { fx, audio, hud } = game;
    switch (ev.e) {
      case 'shot': {
        const mate = this.team.get(ev.by);
        if (!mate) return; // this player's own shots are already on screen
        mate.fire(ev.w, _muzzle);
        for (const p of ev.to) fx.tracer(_muzzle, _to.fromArray(p));
        fx.muzzleFlash(_muzzle, ev.w === 'shotgun' || ev.w === 'sniper' ? 1.4 : 0.8);
        audio.shot(ev.w, mate.pos);
        break;
      }
      case 'cut': {
        const mate = this.team.get(ev.by);
        if (!mate) return;
        mate.cut(ev.b);
        audio.whoosh(ev.b, mate.pos);
        break;
      }
      case 'kill': hud.feed.kill(ev, { color: textColorOf(ev.by), mine: ev.by === this.id }); break;
      case 'down': hud.feed.note(ev.id === this.id ? 'You are down' : `${ev.name} is down`, 'bad'); break;
      case 'joined': hud.feed.note(`${ev.name} joined`); break;
      case 'left': hud.feed.note(`${ev.name} left`); break;
      case 'over': hud.banner('The condo has fallen', `Your team reached wave ${ev.n}`); break;
      case 'drop': this.pickups.list.push({ id: ev.id, kind: ev.k, x: ev.p[0], y: ev.p[1], z: ev.p[2], t: 0 }); break;
      case 'gone': this.pickups.list = this.pickups.list.filter((p) => p.id !== ev.id); break;
      case 'toss': this.grenades.list.push({ id: ev.id, pos: new THREE.Vector3(...ev.p), v: new THREE.Vector3(...ev.v), t: 0 }); break;
      case 'boom': this.grenades.list = this.grenades.list.filter((g) => g.id !== ev.id); playEvent(game, ev); break;
      default: playEvent(game, ev);
    }
  }

  // ---- each frame

  /** Seconds since the game began. The view is a little behind the server, also when a new game starts. */
  get clock() { return Math.max(0, this.viewTime - this.began); }

  update(dt: number) {
    const { game } = this, now = performance.now() / 1000;
    if (this.drawn) this.#watch('frame', (now - this.drawn) * 1000);
    this.drawn = now;
    const newest = this.past.last?.time ?? 0;
    this.viewTime = Math.max(this.viewTime, Math.min(newest, now + (this.ahead ?? 0) - VIEW_DELAY));
    while (this.queue.length && this.queue[0][0] <= this.viewTime + 1e-3) this.#play(this.queue.shift()![1]);
    this.zombies = this.past.at(this.viewTime, 'zombies');
    game.zombieView.sync(this.zombies, this.viewTime, dt);
    for (const p of this.pickups.list) p.t += dt;
    for (const g of this.grenades.list) flyGrenade(g, dt, game.world);

    const here = new Set();
    for (const s of this.past.at(this.viewTime, 'players')) {
      if (s.id === this.id) continue;
      here.add(s.id);
      const name = this.roster.find((r) => r.id === s.id)?.name ?? '';
      let mate = this.team.get(s.id);
      if (!mate) this.team.set(s.id, (mate = new Teammate(game, s.id, name)));
      else if (name) mate.rename(name);
      mate.update(s, dt, game.camera);
    }
    for (const [id, mate] of this.team) if (!here.has(id)) { mate.dispose(); this.team.delete(id); }
  }

  /** Reports the player's position, as often as the server steps. */
  report(dt: number) {
    this.sendT -= dt;
    if (this.sendT > 0) return;
    this.sendT = Math.max(this.sendT + TICK, 0);
    const { player: p, weapons } = this.game;
    if (p.alive) this.net.send(encodeMove(this.seq, { alive: true, onGround: p.onGround, sprinting: p.sprinting, aiming: weapons.aiming, reloading: weapons.reloading > 0, weapon: weapons.current, pos: p.pos, yaw: p.yaw, pitch: p.pitch }));
  }

  shoot({ weapon, origin, dir, spread, seed }: Shot) {
    this.net.send({ t: 'shot', w: weapon, o: round(origin), d: round(dir), s: spread, seed, at: this.viewTime });
  }

  cut({ blow, origin, dir }: Cut) { this.net.send({ t: 'cut', b: blow, o: round(origin), d: round(dir), at: this.viewTime }); }

  toss(origin: THREE.Vector3, dir: THREE.Vector3) { this.net.send({ t: 'toss', o: origin.toArray(), d: dir.toArray() }); }

  /** While down, look over the shoulder of someone who is not. */
  spectate(camera: THREE.Camera) {
    if (this.game.player.deadT < GRIEVE) return;
    const standing = [...this.team.values()].filter((m) => m.alive);
    if (!standing.length) return;
    const mate = standing.find((m) => m === this.watching) ?? (this.watching = standing[0]);
    _eye.set(mate.pos.x, mate.camY + 1.75, mate.pos.z);
    _back.set(0, 0, 1).applyQuaternion(camera.quaternion);
    const hit = this.game.world.raycast(_eye, _back, 3.8);
    camera.position.copy(_eye).addScaledVector(_back, hit ? Math.max(0.3, hit.distance - 0.3) : 3.5);
    camera.updateMatrixWorld();
  }
  watchNext() {
    const standing = [...this.team.values()].filter((m) => m.alive);
    const now = standing.findIndex((m) => m === this.watching);
    this.watching = standing[(now + 1) % standing.length] ?? null;
  }

  leave() {
    this.net.send({ t: 'leave' });
    this.dispose();
  }
  dispose() {
    for (const mate of this.team.values()) mate.dispose();
    this.team.clear();
  }
}
