import * as THREE from 'three';
import { version } from '../package.json';
import './style.css';
import { $ } from './dom.ts';
import { World } from './world.ts';
import { Player } from './player.ts';
import { Weapons } from './weapons.ts';
import { Ragdolls } from './ragdoll.ts';
import { ZombieView } from './zombies.ts';
import { GrenadeView } from './grenades.ts';
import { PickupView } from './pickups.ts';
import { playEvent } from './events.ts';
import { Lobby } from './lobby.ts';
import { ORDER, type Wound } from './sim/weapons.ts';
import type { GameEvent, Host, HostPlayer } from './sim/host.ts';
import { TYPE_NAMES, type ZombieState } from './sim/types.ts';
import { Horde, type Zombie } from './sim/zombies.ts';
import { Waves, type WaveStatus } from './sim/waves.ts';
import { Pickups, type Drop } from './sim/pickups.ts';
import type { Online } from './online.ts';
import { SITE, toLocal } from './sim/building.ts';
import { dayPart } from './sim/daytime.ts';
import { Acid } from './sim/acid.ts';
import { Rocks } from './sim/rocks.ts';
import { Grenades, type Grenade } from './sim/grenades.ts';
import { Daylight } from './daylight.ts';
import { Effects } from './effects.ts';
import { Audio } from './audio.ts';
import { Hud } from './hud.ts';

const STAGE = 'Alpha'; // Beta once the main features are done, nothing from 1.0 on

const store = {
  /** What was saved under a name, or `d`. */
  get<T>(k: string, d: T): T { try { return JSON.parse(localStorage.getItem(`resi.${k}`) ?? 'null') ?? d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(`resi.${k}`, JSON.stringify(v)); } catch { /* private mode */ } },
};

export type Store = typeof store;

/** `fov` is the field of view from top to bottom, in degrees. */
interface Settings { sens: number; fov: number; volume: number; music: number; quality: 'high' | 'low' }
/** Also written to the page's data-state, which decides what style.css shows. */
type GameState = 'loading' | 'menu' | 'lobby' | 'playing' | 'paused' | 'dying' | 'over';

/** What the player wants to do right now. x is to the right, z backwards. */
export interface Input { x: number; z: number; jump: boolean; sprint: boolean; fire: boolean; aim: boolean }

/** A game as it is drawn, wherever its rules run. */
interface LiveView {
  readonly zombies: ZombieState[];
  readonly pickups: { list: Drop[] };
  readonly grenades: { list: Grenade[] };
  readonly waves: WaveStatus;
  /** Seconds since the game began, for the time of day. */
  readonly clock: number;
}

/**
 * The page. In single player it also runs the simulation (it is the `host` that src/sim expects);
 * in multiplayer `online` stands in for that and the rules run on the server.
 */
export class Game implements Host, LiveView {
  settings: Settings = { sens: 1, fov: 75, volume: 0.7, music: 0.7, quality: 'high', ...store.get<Partial<Settings>>('settings', {}) };
  best = store.get('best', { score: 0, wave: 0 });
  state: GameState = 'loading';
  time = 0;
  began = 0; // the `time` at which this game began
  lastT?: number;
  score = 0;
  stats = { shots: 0, hits: 0, kills: 0, heads: 0 };
  input = { keys: new Set<string>(), fire: false, aim: false };
  fieldT = 0;
  strikeDelay = 0;

  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  daylight!: Daylight;
  torch!: THREE.SpotLight;

  // Everything below is made by load(), once the map is there.
  world!: World;
  audio!: Audio;
  fx!: Effects;
  player!: Player;
  players!: Player[];
  weapons!: Weapons;
  ragdolls!: Ragdolls;
  zombieView!: ZombieView;
  pickupView!: PickupView;
  grenadeView!: GrenadeView;
  horde!: Horde;
  waves!: Waves;
  pickups!: Pickups;
  acid!: Acid;
  rocks!: Rocks;
  grenades!: Grenades;
  hud!: Hud;
  lobby!: Lobby;
  /** The game on the server this page takes part in, if any. */
  online: Online | null = null;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    $('stage').append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 340);
    this.scene.add(this.camera);
    this.#light();
    addEventListener('resize', () => this.resize());
    this.applyQuality();
  }

  #light() {
    this.daylight = new Daylight(this.scene);
    // No inverse-square decay: it would white-out the gun in the player's hands.
    const torch = (this.torch = new THREE.SpotLight('#ffe2b0', 5, 46, 0.47, 0.65, 0.25));
    torch.position.set(0.15, -0.1, 0.1);
    torch.target.position.set(0, 0, -10);
    this.camera.add(torch, torch.target);
  }

  applyQuality() {
    const high = this.settings.quality === 'high';
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, high ? 1.75 : 1));
    if (this.renderer.shadowMap.enabled !== high) {
      this.renderer.shadowMap.enabled = high;
      this.daylight.light.castShadow = high;
      this.scene.traverse((o) => { const { material } = o as Partial<THREE.Mesh>; if (material) for (const m of [material].flat()) m.needsUpdate = true; });
    }
    this.resize();
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  async load() {
    this.world = new World(this.scene);
    await this.world.load(this.renderer, (p) => { $('loadBar').style.transform = `scaleX(${p})`; });
    this.resize();
    const { nav } = this.world;

    this.audio = new Audio();
    this.audio.volume = this.settings.volume;
    this.audio.musicVolume = this.settings.music;
    this.fx = new Effects(this.scene, nav);
    this.ragdolls = new Ragdolls(this.world);
    this.player = new Player(this);
    this.player.thirdPerson = store.get('third', false);
    this.weapons = new Weapons(this);
    this.zombieView = new ZombieView(this.scene, this.ragdolls, nav);
    this.pickupView = new PickupView(this.scene);
    this.grenadeView = new GrenadeView(this.scene);
    this.players = [this.player];
    this.horde = new Horde(this);
    this.waves = new Waves(this);
    this.pickups = new Pickups(this);
    this.acid = new Acid(this);
    this.rocks = new Rocks(this);
    this.grenades = new Grenades(this);
    this.hud = new Hud(this);
    this.reset();

    // Draw one of everything now, so nothing stutters when it first appears.
    for (const t of TYPE_NAMES) this.horde.spawn(t, this.player.pos.x, this.player.pos.z - 6, 1);
    this.zombieView.sync(this.horde.list, 0, 0);
    // With the flashlight on and off, since the number of lights is part of the shaders.
    for (const on of [true, false]) { this.torch.visible = on; await this.renderer.compileAsync(this.scene, this.camera); }
    this.reset();

    this.lobby = new Lobby(this, store);
    this.#bind();
    if (Lobby.invited) this.lobby.show(Lobby.invited);
    else this.setState('menu');
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  reset() {
    const { nav, home } = this.world;
    this.began = this.time;
    this.score = 0;
    this.stats = { shots: 0, hits: 0, kills: 0, heads: 0 };
    this.horde.clear();
    this.fx.clear();
    this.pickups.clear();
    this.acid.clear();
    this.rocks.clear();
    this.grenades.clear();
    this.zombieView.clear();
    this.pickupView.clear();
    this.grenadeView.clear();
    this.waves.reset();
    this.weapons.reset();
    this.torch.visible = false; // F turns it on
    this.player.reset(nav.cellX(home), nav.cellZ(home));
    this.fieldT = 0;
    this.hud.reset();
    this.input.keys.clear();
    this.input.fire = this.input.aim = false;
  }

  setState(s: GameState) {
    this.state = s;
    document.body.dataset.state = s;
    this.hud.show(s === 'playing' || s === 'paused' || s === 'dying');
    $('best').textContent = this.best.score ? `Best: ${this.best.score.toLocaleString('en-US')} points, wave ${this.best.wave}` : '';
    if (s !== 'playing') { this.input.keys.clear(); this.input.fire = this.input.aim = false; }
    this.audio.scene(['playing', 'paused', 'dying'].includes(s));
    this.audio.pause(s === 'paused' && !this.online);
  }

  /** What is on screen: this page's own game, or the server's. */
  get live(): LiveView { return this.online ?? this; }
  get zombies() { return this.horde.list; }
  get clock() { return this.time - this.began; }
  /** `npm run map`: a single player game without zombies, to look at the map. Never in a build. */
  get mapOnly() { return import.meta.env.DEV && import.meta.env.MODE === 'map' && !this.online; }

  enterOnline(online: Online) {
    this.online?.dispose();
    this.reset();
    this.online = online;
    document.body.dataset.online = '';
    $('pauseCode').textContent = online.code;
    $('quit').textContent = 'Leave room';
    this.play(false);
    this.hud.feed.note(`Room ${online.code}`);
  }

  exitOnline() {
    if (!this.online) return;
    this.online.dispose();
    this.online = null;
    delete document.body.dataset.online;
    $('quit').textContent = 'Quit to menu';
    this.reset();
    document.exitPointerLock();
    this.setState('lobby');
  }

  play(fresh: boolean) {
    this.audio.unlock();
    if (fresh) this.reset();
    this.setState('playing');
    this.lock();
  }

  /** Browsers refuse to re-lock the pointer for about a second after Esc, so try again. */
  async lock(tries = 3) {
    try { await this.renderer.domElement.requestPointerLock(); }
    catch { if (tries > 0 && this.state === 'playing') setTimeout(() => this.lock(tries - 1), 600); }
  }
  get locked() { return document.pointerLockElement === this.renderer.domElement; }

  // ---- what the simulation asks of its host

  emit(ev: GameEvent) { playEvent(this, ev); }

  onWaveCleared(n: number) {
    this.player.heal(25);
    this.player.collect('wave');
    this.score += n * 250;
  }

  onKill(z: Zombie, head: boolean) {
    this.stats.kills++;
    if (head) this.stats.heads++;
    this.score += Math.round(z.def.score * (head ? 1.5 : 1));
    this.pickups.lootFrom(z, this.player);
  }

  onBlast(_by: HostPlayer, kills: Wound[]) {
    for (const { zombie, head } of kills) this.onKill(zombie, head);
    this.weapons.landed(false, kills.length > 0);
  }

  onPlayerDeath() {
    this.setState('dying');
    const newBest = this.score > this.best.score;
    if (newBest) { this.best = { score: this.score, wave: this.waves.n }; store.set('best', this.best); }
    const s = this.stats;
    $('overWave').textContent = `You reached wave ${this.waves.n}`;
    $('overStats').innerHTML = [
      ['Score', this.score.toLocaleString('en-US') + (newBest ? ' (new best)' : '')], ['Kills', s.kills], ['Headshots', s.heads],
      ['Accuracy', `${s.shots ? Math.round((s.hits / s.shots) * 100) : 0}%`],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    setTimeout(() => {
      if (this.state !== 'dying') return;
      this.setState('over');
      document.exitPointerLock();
      $('again').focus();
    }, 2600);
  }

  #bind() {
    const { input } = this;
    addEventListener('keydown', (e) => {
      if (this.state !== 'playing') return;
      if (['Space', 'Tab', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Quote', 'Slash'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      input.keys.add(e.code);
      const digit = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
      if (digit) this.weapons.select(ORDER[Number(digit[1]) - 1]);
      else if (e.code === 'KeyG') this.weapons.toss();
      else if (e.code === 'KeyR') this.weapons.reload();
      else if (e.code === 'KeyV') this.toggleView();
      else if (e.code === 'KeyF') this.torch.visible = !this.torch.visible;
      else if (e.code === 'Enter' && !this.online) this.waves.skip(); // online, the countdown belongs to the server
    });
    addEventListener('keyup', (e) => input.keys.delete(e.code));
    addEventListener('blur', () => { if (this.state === 'playing') { this.setState('paused'); document.exitPointerLock(); } });

    const el = this.renderer.domElement;
    el.addEventListener('mousedown', (e) => {
      if (this.state !== 'playing') return;
      if (!this.locked) { this.lock(0); return; }
      if (e.button === 0 && this.online && !this.player.alive) { this.online.watchNext(); return; }
      if (e.button === 0) input.fire = true;
      if (e.button === 2) input.aim = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) input.fire = false; if (e.button === 2) input.aim = false; });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (this.state !== 'playing' || !this.locked) return;
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; // spurious jumps on Windows
      this.player.look(e.movementX, e.movementY, 0.0021 * this.settings.sens);
      this.weapons.sway(e.movementX, e.movementY);
    });
    addEventListener('wheel', (e) => { if (this.state === 'playing' && e.deltaY) this.weapons.cycle(Math.sign(e.deltaY)); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { if (!this.locked && this.state === 'playing') this.setState('paused'); });

    addEventListener('pointerdown', () => this.audio.unlock(), { once: true }); // menu music starts with the first click
    $('play').onclick = $('again').onclick = () => this.play(true);
    $('resume').onclick = () => this.play(false);
    $('multi').onclick = () => this.lobby.show();
    $('quit').textContent = 'Quit to menu';
    $('quit').onclick = $('toMenu').onclick = () => {
      if (this.online) { this.online.leave(); this.exitOnline(); return; }
      this.reset(); this.setState('menu');
    };

    const s = this.settings;
    for (const root of document.querySelectorAll('.settings')) {
      const [sens, fov, vol, music, qual] = ['sens', 'fov', 'volume', 'music', 'quality'].map((n) => root.querySelector<HTMLInputElement | HTMLSelectElement>(`[name=${n}]`)!);
      const degrees = root.querySelector<HTMLOutputElement>('[name=degrees]')!;
      const sync = () => { sens.value = String(s.sens); fov.value = String(s.fov); degrees.value = `${s.fov}°`; vol.value = String(s.volume); music.value = String(s.music); qual.value = s.quality; };
      sync();
      root.addEventListener('input', () => {
        s.sens = +sens.value; s.fov = +fov.value; this.#preview(); s.volume = +vol.value; this.audio.setVolume(s.volume);
        s.music = +music.value; this.audio.setMusicVolume(s.music);
        if (qual.value !== s.quality) { s.quality = qual.value as Settings['quality']; this.applyQuality(); }
        store.set('settings', s);
        document.dispatchEvent(new Event('settings'));
      });
      document.addEventListener('settings', sync);
    }
  }

  /** Shows a new field of view behind the pause menu, where the camera otherwise stands still. */
  #preview() {
    if (this.state !== 'paused' || this.online) return;
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
  }

  toggleView() {
    this.player.thirdPerson = !this.player.thirdPerson;
    store.set('third', this.player.thirdPerson);
    this.hud.toast(this.player.thirdPerson ? 'Third person' : 'First person');
  }

  readInput(): Input {
    const k = this.input.keys, on = (...c: string[]) => c.some((x) => k.has(x));
    return {
      x: (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0),
      z: (on('KeyS', 'ArrowDown') ? 1 : 0) - (on('KeyW', 'ArrowUp') ? 1 : 0),
      jump: on('Space'), sprint: on('ShiftLeft', 'ShiftRight'), fire: this.input.fire, aim: this.input.aim,
    };
  }

  step(dt: number) {
    const input = this.readInput(), p = this.player, { online } = this;
    this.time += dt;
    this.ragdolls.update(dt);
    if (online) online.update(dt);
    else {
      this.fieldT -= dt;
      if (this.fieldT <= 0) { this.fieldT = 0.25; this.world.nav.updateField([p.pos]); }
    }
    p.update(dt, input);
    p.updateCamera(this.camera, dt);
    if (online) {
      online.report(dt);
      if (!p.alive) online.spectate(this.camera);
    }
    this.audio.setListener(p.alive ? p.pos : this.camera.position, p.yaw);
    this.weapons.update(dt, input);
    if (!online) {
      if (!this.mapOnly) this.waves.update(dt);
      this.horde.update(dt);
      this.pickups.update(dt);
      this.grenades.update(dt);
      this.zombieView.sync(this.horde.list, this.time, dt);
    }
    this.pickupView.sync(this.live.pickups.list);
    this.grenadeView.sync(this.live.grenades.list, dt);
    this.fx.update(dt, this.world);
    if (!online) { this.acid.update(dt); this.rocks.update(dt); }
    if (online) this.score = online.roster.find((r) => r.id === online.id)?.score ?? 0;
    this.hud.update(dt);
  }

  frame(now: number) {
    const dt = Math.min(0.05, (now - (this.lastT ?? now)) / 1000);
    this.lastT = now;
    if (this.online || this.state === 'playing' || this.state === 'dying') { if (dt > 0) this.step(dt); }
    else if (this.state !== 'paused') { // slow flight around the condo behind the menus
      this.time += dt;
      const a = this.time * 0.045 + 0.6;
      this.camera.position.set(Math.cos(a) * 44, 24, Math.sin(a) * 52);
      this.camera.fov = 58;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(0, 3, 0);
      this.weapons.view.visible = false;
      this.player.rig.root.visible = false;
    }
    const f = ['menu', 'lobby', 'over'].includes(this.state) ? this.camera.position.clone().multiplyScalar(0.3).setY(0) : this.player.pos;
    this.daylight.update(dayPart(this.live.clock), f);
    this.torch.intensity = this.daylight.torch;
    const { x, y, z } = this.state === 'menu' ? this.camera.position : this.player.pos, [u, v] = toLocal(x, z);
    this.world.hall.update(dt, [u, y - SITE.y, v], this.daylight.uniforms.stars.value);
    this.renderer.render(this.scene, this.camera);
  }
}

$('version').textContent = `${STAGE} ${version}`; // first, so that it also shows when loading fails
const game = new Game();
if (import.meta.env.DEV) window.__game = game;
game.load().catch((err) => {
  console.error(err);
  document.body.dataset.state = 'error';
  $('loadMsg').textContent = location.protocol === 'file:'
    ? 'The game has to run from a local server. Use "npm run dev" in the project folder.'
    : `The condo model could not be loaded: ${err.message}`;
});
