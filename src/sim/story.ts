import { Vector3 } from 'three';
import { GATE, SITES, floorOf } from './building.ts';
import { COURT, GENERATOR } from './court.ts';
import { dayPart, MINUTES } from './daytime.ts';
import { LODGE } from './entrance.ts';
import { FLATS, FLAT_SITE, SPOTS, doorOf, flatOf, planOf, sideOf, spotOf, standAt, storeyOf } from './flats.ts';
import { FOG, type Fog } from './fog.ts';
import type { Host, HostPlayer } from './host.ts';
import type { NavGrid } from './nav.ts';
import { RAIN, type Rain } from './rain.ts';
import type { ZombieType } from './types.ts';
import { clamp, xyz, type Point, type Triple } from './util.ts';
import { noRounds, type PickupKind } from './weapons.ts';

// The mission of the first night, in the place of a wave. Lightning strikes the generator at the sports court. Diógenes, the caretaker, limps there from
// the gate, and needs three fuses out of the flats and somebody to keep the horde off him while he works. Afterwards the power
// fails now and then at night, until someone presses the button of the generator or it comes back by itself.
// All that players may know is in `state`, which is sent to them as it is. Where the fuses are is not in it.

export type Phase = 'off' | 'omen' | 'strike' | 'call' | 'talk' | 'walk' | 'look' | 'search' | 'repair' | 'idle' | 'outage' | 'failed';
/** wave: the number of the wave the mission takes the place of; omen, strike: seconds everyone watches the generator, before and after the lightning; talk, look: seconds he speaks; repair: seconds of work; stage: length of each part of it; gloom: how long the last part is dark; hint: seconds of searching until he remembers more; bleed: seconds he can lie there before he dies. */
export const STORY = { wave: 4, omen: 1.5, strike: 3.4, talk: 27, look: 29, repair: 90, stage: 30, gloom: 5, fuses: 3, hint: 60, bleed: 30, follow: 15, pace: 1.75, rest: 15, points: 500, press: 150 };
/**
 * How the first night comes, from the start of the wave before the mission: the evening hurries by and the rain gets heavy within `rise`,
 * until it has been dark for `dark`. Lightning strikes after that, `pause` into the break at the earliest.
 */
export const DUSK = { rise: 40, dark: 5, pause: 3 };
/** How many zombies the mission has at once, for one player, and the seconds between two. */
export const HORDE = { call: { most: 2, every: 8 }, walk: { most: 6, every: 3.5 }, search: { most: 6, every: 4.5 }, repair: { most: 8, every: 2.5, max: 24 } };
/** He speaks only when nobody of the horde is left: none come from `near` metres on, and after `patience` seconds the last ones are gone. */
const CLEAR = { near: 26, patience: 45 };
/** What happens to the power after the mission, much like fog and rain. Seconds. */
export const OUTAGE = { cooldown: 200, meanWait: 150, lasts: 75 };
/** Diógenes. guard: seconds in which nobody can hurt him once he is back on his feet. */
export const MAN = { hp: 130, guard: 5 };
/** How close one has to be to what E is pressed for. */
const REACH = { man: 2.4, spot: 1.35, fuse: 1.9, generator: 3 };

export interface Fuse { is: 'lost' | 'held' | 'lies' | 'placed'; /** Who carries it; 0 in single player. */ by?: number; /** Where it lies. */ p?: Triple }
export interface StoryState {
  phase: Phase;
  /** When it began, in seconds of the game. */
  since: number;
  man: { p: Triple; yaw: number; down: boolean; walks: boolean; /** His health, from 0 to 1. */ hp: number; /** While he is down: seconds until he dies. */ left: number };
  /** The flats in which the fuses may be, and the drawers and doors in them that have been searched. */
  flats: number[];
  searched: number[];
  fuses: Fuse[];
  /** How many of the horde have to go before he speaks. */
  foes: number;
  /** Seconds of work done on the generator. */
  work: number;
  /** What he says over the radio about a fuse: on which storey it is, then in which flat, then in which drawer or cupboard. */
  hint: { times: number; storey: number; flat?: number; spot?: number } | null;
  /** The sky is this many seconds behind the game, and does not go beyond `stop`. */
  held: number;
  stop: number | null;
  /** Since when the evening before the mission hurries by, and what time the sky had then. */
  dusk: { at: number; from: number } | null;
  /** The mission is over: the submachine gun has a larger magazine from now on. */
  prize: boolean;
}

const minutes = (...parts: (keyof typeof MINUTES)[]) => parts.reduce((s, p) => s + MINUTES[p], 0) * 60;
export const NIGHT_FROM = minutes('day', 'sunset'), NIGHT_TO = minutes('day', 'sunset', 'night');
/** What time it is for the sky after so many seconds of a game. The night of the mission lasts as long as the mission. */
export const skyAt = ({ held, stop, dusk }: Pick<StoryState, 'held' | 'stop' | 'dusk'>, clock: number) => {
  let sky = clock - held;
  if (dusk) { const k = clamp((clock - dusk.at) / DUSK.rise, 0, 1); sky = Math.max(sky, dusk.from * (1 - k) + (NIGHT_FROM + DUSK.dark) * k); }
  return Math.min(sky, stop ?? Infinity);
};
/** Whether the lights are on. */
export const powered = ({ phase }: StoryState) => phase === 'off' || phase === 'omen' || phase === 'idle';
/** Whether everyone is watching the lightning strike. */
export const watching = ({ phase }: StoryState) => phase === 'omen' || phase === 'strike';
/** The start of the last part of the repair, when even the emergency lights fail. */
export const inGloom = ({ phase, work }: StoryState) => phase === 'repair' && work >= STORY.stage * 2 && work < STORY.stage * 2 + STORY.gloom;
/** Whether the mission is under way: then no wave begins. */
export const onMission = ({ phase }: StoryState) => phase !== 'off' && phase !== 'idle' && phase !== 'outage' && phase !== 'failed';
export const carries = ({ fuses }: StoryState, id = 0) => fuses.some((f) => f.is === 'held' && f.by === id);

const world = (u: number, v: number) => { const [x, y, z] = GATE.site.toWorld(u, COURT.y, v); return { x, y, z }; };
export const GENERATOR_AT: Point = world((GENERATOR.u0 + GENERATOR.u1) / 2, (GENERATOR.v0 + GENERATOR.v1) / 2);
/** Where he works, and where he waits. */
const WORKPLACE = world(GENERATOR.u1 + 0.75, (GENERATOR.v0 + GENERATOR.v1) / 2), POST = world((LODGE.u0 + LODGE.u1) / 2 - 0.4, LODGE.v1 + 1.3);

const HOME = SITES[FLAT_SITE];
/** Its flats. Some are locked: see #hide(). */
const MISSION_FLATS = Array.from({ length: FLATS }, (_, f) => f);
/** Which room of a flat a point is in, or -1. */
const roomOf = (flat: number, u: number, v: number) => (Math.sign(u) === sideOf(flat) ? planOf(flat).rooms.findIndex((r) => Math.abs(u) > r.u0 && Math.abs(u) < r.u1 && v > r.v0 && v < r.v1) : -1);
/** Where one stands to search each drawer and cupboard. */
export const SPOT_AT = Array.from({ length: FLATS * SPOTS }, (_, n) => {
  const flat = flatOf(n), [u, v] = standAt(flat, spotOf(n)), [x, y, z] = HOME.toWorld(u, floorOf(storeyOf(flat)), v);
  return { x, y, z, room: roomOf(flat, u, v) };
});

/** What E does for a player right now. */
export type Offer = { do: 'talk' | 'lift' | 'give' | 'restart' } | { do: 'take'; n: number } | { do: 'search'; n: number };
/**
 * Used by the page, to say so, and by whoever runs the rules, to check it.
 * @param slack how much further away it may be  @param wanted the drawer that is meant, if there are several
 */
export function offerFor(s: StoryState, p: Point, id = 0, slack = 1, wanted = -1): Offer | null {
  const near = (q: Point, far: number) => Math.hypot(q.x - p.x, q.z - p.z) < far * slack && Math.abs(q.y - p.y) < 1.7, at = (t: Triple) => ({ x: t[0], y: t[1], z: t[2] });
  if (s.man.down && s.phase !== 'failed' && near(at(s.man.p), REACH.man)) return { do: 'lift' };
  if (s.phase === 'call' && !s.foes && near(at(s.man.p), REACH.man + 0.6)) return { do: 'talk' };
  if (s.phase === 'outage' && near(GENERATOR_AT, REACH.generator)) return { do: 'restart' };
  if (s.phase !== 'search') return null;
  if (carries(s, id) && (near(GENERATOR_AT, REACH.generator) || near(at(s.man.p), REACH.man))) return { do: 'give' };
  const lying = s.fuses.findIndex((f) => f.is === 'lies' && f.p && near(at(f.p), REACH.fuse));
  if (lying >= 0) return { do: 'take', n: lying };
  const [u, v] = HOME.toLocal(p.x, p.z);
  let best = -1, bd = REACH.spot * slack;
  for (const flat of s.flats) {
    if (Math.abs(HOME.y + floorOf(storeyOf(flat)) - p.y) > 1.2) continue;
    const room = roomOf(flat, u, v);
    if (room < 0) continue;
    for (let n = flat * SPOTS; n < (flat + 1) * SPOTS; n++) {
      if (s.searched.includes(n) || SPOT_AT[n].room !== room) continue; // not through a wall
      const d = n === wanted ? 0 : Math.hypot(SPOT_AT[n].x - p.x, SPOT_AT[n].z - p.z);
      if (d < bd && near(SPOT_AT[n], REACH.spot)) { bd = d; best = n; }
    }
  }
  return best < 0 ? null : { do: 'search', n: best };
}

/** What can be in a drawer or a cupboard. */
type Content = 'fuse' | 'zombie' | PickupKind;

/** Diógenes, as the horde sees him: one more person to go for. */
class Man implements HostPlayer {
  readonly maxHp = MAN.hp;
  hp = MAN.hp;
  armor = 0;
  pos = new Vector3();
  eye = new Vector3();
  vel = new Vector3();
  onGround = true;
  grenades = 0;
  secondary = noRounds();
  battery = 0;
  guns = [];
  held = -1;
  yaw = 0;
  safe = 0;
  goal: Point | null = null;
  get alive() { return this.hp > 0; }
  damage(amount: number) { if (this.safe <= 0) this.hp = Math.max(0, this.hp - amount); }
  seize() {}
  release() {}
  daze() {}
  collect() {}
}

export class Story {
  host: Host;
  fog: Fog;
  rain: Rain;
  state!: StoryState;
  man!: Man;
  /** What is where in those flats. */
  hidden = new Map<number, Content>();
  /** Changed in a way that everyone has to hear of at once. */
  dirty = true;
  #dir = new Vector3();
  #way?: NavGrid;
  #spawnT = 0;
  #hintT = 0;
  #bled = 0; // seconds he has been lying there
  #stage = 0;
  #calm = 0;
  #brewed = Infinity; // when the rain of the first night set in
  #closeT = 0;

  constructor(host: Host, { fog, rain }: { fog: Fog; rain: Rain }) { this.host = host; this.fog = fog; this.rain = rain; this.clear(); }

  clear() {
    this.state = { phase: 'off', since: 0, man: { p: [0, 0, 0], yaw: 0, down: false, walks: false, hp: 1, left: 0 }, flats: [], searched: [], fuses: [], foes: 0, work: 0, hint: null, held: 0, stop: NIGHT_TO - 4, dusk: null, prize: false };
    this.man = new Man();
    this.hidden.clear();
    this.#calm = 0;
    this.#bled = 0;
    this.#brewed = Infinity;
    this.#place(POST);
    this.#show();
    this.host.waves.held = false;
    this.dirty = true;
  }

  /** Whoever the horde may go for besides the players. While they look for fuses he hides beside the generator, with his lantern out. */
  get bait(): HostPlayer | null { const { phase } = this.state; return (phase === 'walk' || phase === 'repair') && this.man.alive ? this.man : null; }
  /** He walks, or works: something changes all the time. */
  get lively() { return this.state.man.walks || this.state.phase === 'repair' || this.state.phase === 'talk'; }

  #place(p: Point) {
    const { nav } = this.host.world, c = nav.nearestOpen(p.x, p.z, 12, true), at = c < 0 ? p : { x: nav.cellX(c), z: nav.cellZ(c) };
    this.man.pos.set(at.x, nav.heightAt(at.x, at.z), at.z);
  }
  #show() {
    const { man } = this;
    man.eye.copy(man.pos).setY(man.pos.y + 1.55);
    this.state.man = { p: xyz(man.pos), yaw: man.yaw, down: !man.alive, walks: !!man.goal && man.vel.lengthSq() > 0.01, hp: man.hp / man.maxHp, left: man.alive ? 0 : Math.max(0, Math.ceil(STORY.bleed - this.#bled)) };
  }
  #enter(phase: Phase) {
    this.state.phase = phase;
    this.state.since = this.host.clock;
    this.#spawnT = 2;
    this.#closeT = 0;
    this.state.foes = 0;
    this.dirty = true;
  }

  /** The rain of the first night sets in, bit by bit, during the wave before it. */
  #brew() {
    const { rain, fog } = this, now = this.host.clock, { event } = rain;
    this.#brewed = now;
    this.state.dusk = { at: now, from: now - this.state.held };
    this.dirty = true;
    rain.event = event && now < event.start + event.duration - RAIN.fade ? { ...event, duration: 1e6 } : { start: now, duration: 1e6, rise: DUSK.rise }; // until the mission is over
    if (fog.event && now < fog.event.start + fog.event.duration) fog.event = { ...fog.event, duration: Math.min(fog.event.duration, now - fog.event.start + FOG.fade) }; // or nobody would see it
  }

  /** Skips to the evening before the mission, to try it. */
  hasten() { this.host.waves.n = STORY.wave - 1; }

  /** Lightning is about to strike. @param late begins in the middle of the night, to try the mission */
  begin(late = false) {
    const { state, host, rain } = this, now = host.clock;
    if (late) state.held = now - NIGHT_FROM - 15;
    if (this.#brewed === Infinity) { this.#brew(); rain.event = { start: now - RAIN.rise * 0.6, duration: 1e6 }; }
    host.waves.held = true;
    host.waves.n = Math.max(host.waves.n, STORY.wave);
    this.man.hp = MAN.hp;
    this.#place(POST);
    this.#enter('omen');
  }

  /** The evening before the mission: rain first, then darkness, and lightning in the first break after both. */
  #await(dt: number) {
    const { state, host: { waves, clock: now } } = this;
    if (waves.n < STORY.wave - 1) return;
    if (this.#brewed === Infinity) this.#brew();
    this.fog.last = now;
    if (waves.phase !== 'break') { this.#closeT = 0; return; }
    waves.held = true;
    this.#closeT += dt;
    if (skyAt(state, now) - NIGHT_FROM >= DUSK.dark && now - this.#brewed >= DUSK.rise && this.#closeT >= DUSK.pause) this.begin();
  }

  /** Counts who has to go before he speaks. @returns whether nobody is left */
  #quiet(dt: number, close: boolean) {
    const { state, host: { horde } } = this;
    this.#closeT = close ? this.#closeT + dt : 0;
    if (this.#closeT > CLEAR.patience) for (const z of horde.list) if (z.alive) horde.dismiss(z); // somewhere out of the way
    const foes = close ? horde.aliveCount : 0;
    if (foes !== state.foes) { state.foes = foes; this.dirty = true; }
    return !foes;
  }
  /** Whether a player is with him, or he is where he is going. Then no more of the horde come until he has spoken. */
  #company() {
    const { state, man, host } = this;
    if (state.phase === 'walk') return Math.hypot(WORKPLACE.x - man.pos.x, WORKPLACE.z - man.pos.z) < 9;
    return state.phase === 'call' && host.players.some((p) => p.alive && p.pos.distanceTo(man.pos) < CLEAR.near);
  }

  /** Sets off for a place. His way there is worked out once. */
  #send(to: Point) {
    if (!this.#way) { this.#way = this.host.world.nav.fork(); this.#way.hops = false; } // with his leg he goes through the gaps in the wall
    const { nav } = this.host.world, c = nav.nearestOpen(to.x, to.z, 8, true);
    this.man.goal = c < 0 ? to : { x: nav.cellX(c), y: nav.ground[c], z: nav.cellZ(c) };
    this.#way.updateField([this.man.goal]);
  }

  /** What E did, if anything. @param wanted the drawer the player meant */
  use(p: HostPlayer, slack = 1, wanted = -1): Offer | null {
    const { state, man, host } = this, id = p.id ?? 0, offer = p.alive ? offerFor(state, p.pos, id, slack, wanted) : null;
    if (!offer) return null;
    this.dirty = true;
    switch (offer.do) {
      case 'talk': this.#enter('talk'); break;
      case 'lift': man.hp = man.maxHp; man.safe = MAN.guard; break;
      case 'take': state.fuses[offer.n] = { is: 'held', by: id }; break;
      case 'give': {
        state.fuses = state.fuses.map((f) => (f.is === 'held' && f.by === id ? { is: 'placed' } : f));
        if (state.fuses.every((f) => f.is === 'placed')) { host.onWaveCleared(0); state.work = 0; this.#stage = 0; man.hp = man.maxHp; state.hint = null; this.#enter('repair'); }
        break;
      }
      case 'restart': host.reward(p, STORY.press); this.#powerBack(); break;
      case 'search': this.#search(offer.n, id); break;
    }
    return offer;
  }

  #search(n: number, id: number) {
    const { state, host } = this, content = this.hidden.get(n), at = SPOT_AT[n];
    state.searched.push(n);
    if (!content) return;
    if (content === 'fuse') {
      state.fuses[state.fuses.findIndex((f) => f.is === 'lost')] = { is: 'held', by: id };
      this.hidden.delete(n);
      state.hint = null;
      this.#hintT = STORY.hint;
    } else if (content === 'zombie') {
      const z = host.horde.spawn('walker', at.x, at.z, host.waves.hpScale, at.y + 0.2);
      z.set('chase'); // it was standing in there
      z.cooldown = 0.7;
      host.emit({ e: 'groan', k: 'walker', p: xyz(z.pos) });
    } else host.pickups.drop(content === 'pistol' ? host.pickups.anyAmmo() : content, at.x, at.z, at.y + 0.2);
  }

  /** Hides the fuses in three of the flats that are not locked in this game. */
  #hide() {
    const { state, hidden } = this, shuffled = <T>(list: T[]) => list.map((v) => [Math.random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
    state.flats = shuffled(MISSION_FLATS.filter((f) => !this.host.world.locked[doorOf(FLAT_SITE, f)]));
    hidden.clear();
    const spots = (flat: number) => Array.from({ length: SPOTS }, (_, i) => flat * SPOTS + i), pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
    for (const f of state.flats.slice(0, STORY.fuses)) hidden.set(pick(spots(f)), 'fuse');
    for (const n of shuffled(state.flats.flatMap(spots).filter((n) => !hidden.has(n) && ['wardrobe', 'closet'].includes(spotOf(n).kind))).slice(0, 2)) hidden.set(n, 'zombie');
    for (const n of state.flats.flatMap(spots)) if (!hidden.has(n) && Math.random() < 0.45) hidden.set(n, pick<PickupKind>(['pistol', 'pistol', 'pistol', 'battery', 'battery', 'med', 'med', 'vest', 'grenade']));
    state.fuses = Array.from({ length: STORY.fuses }, () => ({ is: 'lost' }));
    state.flats = shuffled(state.flats); // or the order would tell
  }

  #powerBack() { this.#calm = 0; this.#enter('idle'); }

  /** The night and its rain are let go. */
  #release() {
    const { state, host: { clock: now }, rain } = this;
    state.held = now - skyAt(state, now);
    state.stop = null;
    state.dusk = null;
    if (rain.event) rain.event = { ...rain.event, duration: now - rain.event.start + RAIN.fade };
  }

  /** He has died: the power stays off for good, and the waves go on. */
  #fail() {
    const { state, host } = this;
    state.hint = null;
    this.#release();
    host.onWaveCleared(0);
    host.waves.held = false;
    host.waves.timer = STORY.rest;
    this.#enter('failed');
  }

  /** A gun someone lacks, or ammunition when nobody lacks one, beside him on the side away from the generator. */
  #gift() {
    const { host, man } = this, { nav } = host.world, dx = man.pos.x - GENERATOR_AT.x, dz = man.pos.z - GENERATOR_AT.z, k = 1.3 / (Math.hypot(dx, dz) || 1);
    const c = nav.nearestOpen(man.pos.x + dx * k, man.pos.z + dz * k, 8, true);
    if (c >= 0) host.pickups.drop(host.pickups.anyGun() ?? host.pickups.anyAmmo(), nav.cellX(c), nav.cellZ(c), nav.ground[c]);
  }

  #finish() {
    const { state, host } = this;
    this.#release();
    host.onWaveCleared(0);
    state.prize = true;
    for (const p of host.players) { host.reward(p, STORY.points); p.collect(p.guns.includes('smg') ? 'smg' : 'gun-smg'); }
    this.#gift();
    host.waves.held = false;
    host.waves.timer = STORY.rest;
    this.man.hp = this.man.maxHp;
    this.#powerBack();
  }

  /** How many zombies there may be, how often another one comes, and of which kinds. */
  #horde(): { most: number; every: number; kinds: ZombieType[] } | null {
    const { phase, work } = this.state, party = this.host.players.length, more = party - 1, faster = party ** 0.7;
    const few = ({ most, every }: { most: number; every: number }, kinds: ZombieType[]) => ({ most: most + more, every: every / faster, kinds });
    switch (phase) {
      case 'call': return few(HORDE.call, ['walker']);
      case 'walk': return few(HORDE.walk, ['walker', 'walker', 'walker', 'runner']);
      case 'search': return few(HORDE.search, ['walker', 'walker', 'walker', 'walker', 'runner', 'runner', 'bloater']);
      case 'repair': {
        const late = Math.floor(work / STORY.stage), { most, every, max } = HORDE.repair;
        return { most: Math.min(max, most + late * 2 + more * 3), every: every / faster, kinds: late === 1 ? ['walker', 'walker', 'runner', 'bloater'] : ['walker', 'walker', 'walker', 'runner'] };
      }
      default: return null;
    }
  }

  #spawn(dt: number) {
    const { horde, waves } = this.host, plan = this.#horde();
    this.#spawnT -= dt;
    if (!plan || this.#spawnT > 0 || this.#company() || horde.aliveCount >= plan.most) return;
    this.#spawnT = plan.every;
    const at = waves.findSpawn();
    if (at) horde.spawn(plan.kinds[Math.floor(Math.random() * plan.kinds.length)], at.x, at.z, waves.hpScale);
  }

  #walk(dt: number) {
    const { man, host, state } = this, { goal } = man, way = this.#way, on = host.players.filter((p) => p.alive);
    man.vel.set(0, 0, 0);
    if (!goal || !way || !man.alive) return;
    if (Math.hypot(goal.x - man.pos.x, goal.z - man.pos.z) < 0.5) { man.goal = null; return; }
    // Alone he waits, on the way to the generator.
    if (state.phase === 'walk' && !on.some((p) => p.pos.distanceTo(man.pos) < STORY.follow)) return;
    if (!way.steer(man.pos.x, man.pos.z, this.#dir, man.pos.y)) { man.pos.set(goal.x, goal.y, goal.z); return; }
    man.vel.copy(this.#dir).multiplyScalar(STORY.pace);
    if (!way.slide(man.pos, man.vel.x * dt, man.vel.z * dt)) { const c = way.nearestOpen(man.pos.x, man.pos.z, 4, true, man.pos.y); if (c >= 0) { man.pos.x += (way.cellX(c) - man.pos.x) * Math.min(1, dt * 4); man.pos.z += (way.cellZ(c) - man.pos.z) * Math.min(1, dt * 4); } }
    man.pos.y = way.heightAt(man.pos.x, man.pos.z, man.pos.y);
    this.#face(this.#dir.x, this.#dir.z, dt);
  }
  #face(x: number, z: number, dt: number) { const { man } = this, to = Math.atan2(x, z), by = Math.atan2(Math.sin(to - man.yaw), Math.cos(to - man.yaw)); man.yaw += clamp(by, -dt * 5, dt * 5); }

  /** Whoever carried a fuse and fell or left has dropped it. */
  #carry() {
    const { state, host } = this, { nav } = host.world;
    state.fuses.forEach((f, i) => {
      if (f.is !== 'held') return;
      const p = host.players.find((q) => (q.id ?? 0) === f.by);
      if (p?.alive) { if (nav.playable(nav.index(p.pos.x, p.pos.z, p.pos.y))) f.p = xyz(p.pos); return; }
      state.fuses[i] = { is: 'lies', p: f.p ?? xyz(GENERATOR_AT) };
      this.dirty = true;
    });
  }

  /** @returns whether rain or fog changed, so that a room can tell */
  update(dt: number) {
    const { state, host, man, fog, rain } = this, now = host.clock, age = now - state.since, before = rain.event;
    if (onMission(state)) fog.last = rain.last = now; // the weather belongs to the mission
    man.safe -= dt;
    const was = state.man;
    this.#walk(dt);
    const near = host.players.filter((p) => p.alive).sort((a, b) => a.pos.distanceTo(man.pos) - b.pos.distanceTo(man.pos))[0];
    const to = state.phase === 'look' || state.phase === 'repair' ? GENERATOR_AT : near?.pos;
    if (!man.goal && to && man.alive) this.#face(to.x - man.pos.x, to.z - man.pos.z, dt);
    switch (state.phase) {
      case 'off': this.#await(dt); break;
      case 'omen': if (age > STORY.omen) this.#enter('strike'); break;
      case 'strike': if (age > STORY.strike) this.#enter('call'); break;
      case 'call': this.#quiet(dt, this.#company()); break;
      case 'talk': if (age > STORY.talk) { this.#send(WORKPLACE); this.#enter('walk'); } break;
      case 'walk': if (this.#quiet(dt, this.#company()) && !man.goal && man.alive) this.#enter('look'); break;
      case 'look': if (age > STORY.look) { this.#hide(); host.onWaveCleared(0); this.#hintT = STORY.hint; this.#enter('search'); } break;
      case 'search': {
        this.#carry();
        this.#hintT -= dt;
        const spot = [...this.hidden].find(([, what]) => what === 'fuse')?.[0];
        if (spot === undefined || this.#hintT > 0) break;
        const flat = flatOf(spot), times = (state.hint?.times ?? 0) + 1;
        this.#hintT = STORY.hint;
        state.hint = { times, storey: storeyOf(flat), ...(times > 1 && { flat }), ...(times > 2 && { spot }) };
        this.dirty = true;
        break;
      }
      case 'repair': {
        if (man.alive) state.work += dt;
        const stage = Math.floor(state.work / STORY.stage);
        if (stage !== this.#stage) { this.#stage = stage; this.dirty = true; }
        if (state.work >= STORY.repair) this.#finish();
        break;
      }
      case 'idle': {
        if (!man.goal && age > 12 && Math.hypot(man.pos.x - POST.x, man.pos.z - POST.z) > 4) this.#send(POST);
        const night = dayPart(skyAt(state, now)).part === 'night';
        if (night && (this.#calm += dt) > 0 && age > OUTAGE.cooldown && Math.random() < 1 - Math.exp(-dt / OUTAGE.meanWait)) this.#enter('outage');
        break;
      }
      case 'outage': if (age > OUTAGE.lasts) this.#powerBack(); break;
    }
    if (man.alive) this.#bled = 0;
    else if (onMission(state) && (this.#bled += dt) >= STORY.bleed) this.#fail();
    this.#spawn(dt);
    this.#show();
    if (was.down !== state.man.down || was.hp !== state.man.hp || was.left !== state.man.left) this.dirty = true;
    return rain.event !== before;
  }
}
