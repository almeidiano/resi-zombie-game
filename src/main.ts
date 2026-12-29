import * as THREE from 'three';
import { version } from '../package.json';
import './style.css';
import { $, TOUCH } from './dom.ts';
import { World } from './world.ts';
import { Player } from './player.ts';
import { Weapons } from './weapons.ts';
import { Ragdolls } from './ragdoll.ts';
import { ZombieView } from './zombies.ts';
import { GrenadeView } from './grenades.ts';
import { PickupView } from './pickups.ts';
import { describeBosses, playEvent } from './events.ts';
import { Lobby } from './lobby.ts';
import { showCredits } from './credits.ts';
import { GUNS, ORDER, WEAPONS, type Wound } from './sim/weapons.ts';
import type { GameEvent, Host, HostPlayer } from './sim/host.ts';
import { TYPE_NAMES, type ZombieState } from './sim/types.ts';
import { Horde, type Zombie } from './sim/zombies.ts';
import { BULL } from './sim/bull.ts';
import { Waves, type WaveStatus } from './sim/waves.ts';
import { Pickups, type Drop } from './sim/pickups.ts';
import type { Online } from './online.ts';
import { dayPart } from './sim/daytime.ts';
import { Fog, fogAt, type FogEvent } from './sim/fog.ts';
import { Acid } from './sim/acid.ts';
import { Rocks } from './sim/rocks.ts';
import { Ball } from './sim/ball.ts';
import { BallView } from './court.ts';
import { sharedMaterial } from './lowpoly.ts';
import { Grenades, type Grenade } from './sim/grenades.ts';
import { Picture } from './post.ts';
import { look, shared } from './surfaces.ts';
import { bakeSurfaces } from './bake.ts';
import { setStar } from './guns.ts';
import { Air } from './air.ts';
import { Stains } from './stains.ts';
import { Lamps } from './lamps.ts';
import { obstaclesOf, placeProps, type Obstacle, type Props } from './props.ts';
import { Daylight } from './daylight.ts';
import { Effects } from './effects.ts';
import { Audio } from './audio.ts';
import { Hud } from './hud.ts';
import { Touch } from './touch.ts';

const STAGE = 'Alpha'; // Beta once the main features are done, nothing from 1.0 on

const store = {
  /** What was saved under a name, or `d`. */
  get<T>(k: string, d: T): T { try { return JSON.parse(localStorage.getItem(`resi.${k}`) ?? 'null') ?? d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(`resi.${k}`, JSON.stringify(v)); } catch { /* private mode */ } },
};

export type Store = typeof store;

/** The graphics card that the browser draws with, as short as a person would say it. */
function gpuName(r: THREE.WebGLRenderer) {
  const gl = r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), full = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return (/ANGLE \([^,]*, ([^,]+?)( \(0x| Direct3D| OpenGL|,|\)$)/.exec(full)?.[1] ?? full).replaceAll('(R)', '').replaceAll('(TM)', '');
}

/** `fov` is the field of view from top to bottom, in degrees. */
interface Settings { sens: number; fov: number; volume: number; music: number; quality: Quality; blur: boolean; grain: boolean; fullscreen: boolean }
const QUALITIES = ['verylow', 'low', 'medium', 'high'] as const;
export type Quality = (typeof QUALITIES)[number];
/** Also written to the page's data-state, which decides what style.css shows. */
type GameState = 'loading' | 'menu' | 'options' | 'controls' | 'credits' | 'lobby' | 'playing' | 'paused' | 'dying' | 'over';

/** What the player wants to do right now. x is to the right, z backwards. The right button aims a gun, fires it another way or pulls its second trigger, which is `second`, or stabs with the knife. */
export interface Input { x: number; z: number; jump: boolean; roll: boolean; sprint: boolean; fire: boolean; aim: boolean; second: boolean; stab: boolean }

/** A game as it is drawn, wherever its rules run. */
interface LiveView {
  readonly zombies: ZombieState[];
  readonly pickups: { list: Drop[] };
  readonly grenades: { list: Grenade[] };
  readonly waves: WaveStatus;
  /** Seconds since the game began, for the time of day. */
  readonly clock: number;
  readonly fog: FogEvent | null;
}

/**
 * The page. In single player it also runs the simulation (it is the `host` that src/sim expects);
 * in multiplayer `online` stands in for that and the rules run on the server.
 */
export class Game implements Host, LiveView {
  settings: Settings = { sens: 1, fov: 75, volume: 0.7, music: 0.7, quality: TOUCH ? 'medium' : 'high', blur: true, grain: true, fullscreen: TOUCH, ...store.get<Partial<Settings>>('settings', {}) };
  best = store.get('best', { score: 0, wave: 0 });
  state: GameState = 'loading';
  time = 0;
  began = 0; // the `time` at which this game began
  lastT?: number;
  score = 0;
  stats = { shots: 0, hits: 0, kills: 0, heads: 0 };
  input = { keys: new Set<string>(), fire: false, aim: false, stick: { x: 0, z: 0 } };
  fieldT = 0;
  bullCalled = false;
  strikeDelay = 0;

  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  daylight!: Daylight;
  torch!: THREE.SpotLight;
  picture: Picture;

  // Everything below is made by load(), once the map is there.
  world!: World;
  audio!: Audio;
  fx!: Effects;
  lamps!: Lamps;
  air!: Air;
  stains!: Stains;
  /** What stands about that the rules do not know of. */
  obstacles: Obstacle[] = [];
  #props!: Props;
  #loaded = false;
  #change = 0;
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
  ball!: Ball;
  ballView!: BallView;
  fogSchedule = new Fog();
  hud!: Hud;
  /** The buttons on the screen, where there is no mouse. */
  touch?: Touch;
  lobby!: Lobby;
  /** The game on the server this page takes part in, if any. */
  online: Online | null = null;

  constructor() {
    // Smooth edges come from the filters, which very low graphics do not have. This cannot be changed later on.
    this.renderer = new THREE.WebGLRenderer({ antialias: this.settings.quality === 'verylow', powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Laptops often run a browser on the slow graphics of the processor although there is a fast card, and only the owner can change that.
    const gpu = gpuName(this.renderer), slow = /Intel(?!.*Arc)|Radeon(\(TM\))? (Vega \d+ )?Graphics|SwiftShader|Basic Render/i.test(gpu);
    if (slow && !TOUCH) {
      if (!('quality' in store.get<Partial<Settings>>('settings', {}))) this.settings.quality = 'medium';
      $('gpu').textContent = `Placa em uso: ${gpu}. Se houver outra mais forte, escolha Alto desempenho para o navegador em Configurações do Windows > Tela > Elementos gráficos.`;
      $('gpu').hidden = false;
    }
    $('stage').append(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 340);
    this.scene.add(this.camera);
    this.#light();
    this.picture = new Picture(this.renderer, this.scene, this.camera);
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

  /** Sets everything that costs time to the level that was chosen, then has the shaders built before the next frame. */
  async applyQuality() {
    const { settings, renderer, daylight, picture } = this, level = Math.max(0, QUALITIES.indexOf(settings.quality) - 1), change = ++this.#change;
    look.plain = daylight.uniforms.plain.value = settings.quality === 'verylow';
    setStar(look.plain);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, [1, 1.25, 1.75][level]));
    renderer.shadowMap.enabled = daylight.light.castShadow = level > 0;
    daylight.quality = picture.quality = shared.fine.value = level;
    picture.motion = settings.blur;
    picture.grain = settings.grain;
    this.resize();
    if (!this.world?.root) return; // load() calls this again
    const { lamps, air, stains, weapons } = this, extras = [lamps.group, air.group, stains.mesh, weapons.shells.mesh];
    if (look.plain) this.scene.remove(...extras); else { this.scene.add(...extras); bakeSurfaces(renderer); }
    this.obstacles = look.plain ? [] : obstaclesOf(this.#props); // nobody should bump into what is not shown
    this.lamps.quality = this.air.quality = this.zombieView.view.quality = level;
    this.fx.flash.castShadow = level > 1;
    this.scene.traverse((o) => { const { material } = o as Partial<THREE.Mesh>; if (material) for (const m of [material].flat()) m.needsUpdate = true; });
    renderer.setAnimationLoop(null);
    document.body.dataset.busy = '';
    await picture.prepare();
    if (change !== this.#change) return; // chosen again meanwhile
    delete document.body.dataset.busy;
    this.lastT = undefined;
    if (this.#loaded) renderer.setAnimationLoop((t) => this.frame(t));
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight);
    this.picture.setSize(...this.renderer.getDrawingBufferSize(new THREE.Vector2()).toArray());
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
    const props = this.#props = placeProps(nav, { x: nav.cellX(this.world.home), z: nav.cellZ(this.world.home) });
    this.lamps = new Lamps(this.scene, props);
    this.air = new Air(this.scene, this.lamps, props.manholes, this.world.headlights());
    this.stains = new Stains(this.scene, this.world, props.manholes);
    this.ragdolls = new Ragdolls(this.world);
    this.player = new Player(this);
    this.player.thirdPerson = store.get('third', false);
    this.weapons = new Weapons(this);
    this.zombieView = new ZombieView(this.scene, this.ragdolls, nav);
    this.pickupView = new PickupView(this.scene);
    this.grenadeView = new GrenadeView(this.scene, (at) => this.air.puff(at, { dark: 0.3, thick: 0.6, size: 0.22, grow: 0.8, life: 1, up: 0.2, spread: 0.06 }));
    this.players = [this.player];
    this.horde = new Horde(this);
    this.waves = new Waves(this);
    this.pickups = new Pickups(this);
    this.acid = new Acid(this);
    this.rocks = new Rocks(this);
    this.grenades = new Grenades(this);
    this.ball = new Ball(this);
    this.ballView = new BallView(this.scene, sharedMaterial);
    this.hud = new Hud(this);
    if (TOUCH) this.touch = new Touch(this);
    this.reset();

    // Draw one of everything now, so nothing stutters when it first appears.
    for (const t of TYPE_NAMES) this.horde.spawn(t, this.player.pos.x, this.player.pos.z - 6, 1);
    this.zombieView.sync(this.horde.list, 0, 0);
    await this.applyQuality();
    this.frame(performance.now()); // the graphics card finishes some of its work only when it draws
    this.reset();

    this.lobby = new Lobby(this, store);
    this.#bind();
    this.setState('menu');
    this.#loaded = true;
    this.lastT = undefined;
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  reset() {
    const { nav, home } = this.world;
    this.began = this.time;
    this.fogSchedule.reset();
    this.score = 0;
    this.stats = { shots: 0, hits: 0, kills: 0, heads: 0 };
    this.horde.clear();
    this.fx.clear();
    this.stains.clear();
    this.pickups.clear();
    this.acid.clear();
    this.rocks.clear();
    this.grenades.clear();
    this.ball.clear();
    this.ballView.sync(this.ball.pos);
    this.zombieView.clear();
    this.pickupView.clear();
    this.grenadeView.clear();
    this.waves.reset();
    this.weapons.reset();
    this.player.hats = []; this.player.hat = null;
    this.player.torch = false; // F turns it on
    this.player.reset(nav.cellX(home), nav.cellZ(home));
    this.fieldT = 0;
    this.bullCalled = false;
    this.hud.reset();
    this.letGo();
  }

  setState(s: GameState) {
    this.state = s;
    document.body.dataset.state = s;
    this.hud.show(s === 'playing' || s === 'paused' || s === 'dying');
    $('best').textContent = this.best.score ? `Recorde: ${this.best.score.toLocaleString('pt-BR')} pontos, onda ${this.best.wave}` : '';
    if (s !== 'playing') this.letGo();
    this.audio.scene(['playing', 'paused', 'dying'].includes(s));
    this.audio.pause(s === 'paused' && !this.online);
  }

  /** No key or button is held any more, and no weapon waits for a click. */
  letGo() { this.input.keys.clear(); this.input.fire = this.input.aim = false; this.weapons.picked = null; this.touch?.release(); }

  /** What is on screen: this page's own game, or the server's. */
  get live(): LiveView { return this.online ?? this; }
  get zombies() { return this.horde.list; }
  get clock() { return this.time - this.began; }
  get fog() { return this.fogSchedule.event; }
  get fogAmount() {
    const { x0, span } = this.world.minimap;
    const { x, z } = this.camera.position;
    return fogAt(this.live.fog, this.live.clock, x, z, x0, span);
  }
  /** `npm run map`: a single player game without zombies, to look at the map. Never in a build. */
  get mapOnly() { return import.meta.env.DEV && import.meta.env.MODE === 'map' && !this.online; }
  /** `npm run bull`: the same with a bull and nothing else, to try that boss. */
  get bullOnly() { return import.meta.env.DEV && import.meta.env.MODE === 'bull' && !this.online; }
  /** `npm run guns`: no zombies, but every weapon with all the ammo it can hold, to try them. */
  get gunsOnly() { return import.meta.env.DEV && import.meta.env.MODE === 'guns' && !this.online; }

  /** Puts a bull in front of the player, in plain view if there is such a place. */
  callBull() {
    const { world, player: { pos, eye, yaw } } = this, { nav } = world, at = new THREE.Vector3();
    this.bullCalled = true;
    for (const k of GUNS) { this.weapons.take(k); this.weapons.addAmmo(k, WEAPONS[k].max); } // no horde to get any from
    for (const far of [20, 16, 24, 12]) for (let i = 0; i < 24; i++) {
      const way = yaw + Math.PI + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (Math.PI / 12), x = pos.x + Math.sin(way) * far, z = pos.z + Math.cos(way) * far;
      const room = [0, 1, 2, 3, 4, 5, 6, 7].every((k) => nav.canStand(x + Math.cos(k * Math.PI / 4) * BULL.room, z + Math.sin(k * Math.PI / 4) * BULL.room, pos.y));
      if (!room || !nav.playable(nav.index(x, z)) || !world.hasLineOfSight(eye, at.set(x, nav.heightAt(x, z) + 2, z))) continue;
      this.horde.spawn('bull', x, z, 1);
      this.hud.banner('Luta contra chefe', describeBosses(['bull']));
      return;
    }
    const spot = this.waves.findSpawn();
    if (spot) this.horde.spawn('bull', spot.x, spot.z, 1);
    else this.bullCalled = false; // next time, then
  }

  enterOnline(online: Online) {
    this.online?.dispose();
    this.reset();
    this.online = online;
    document.body.dataset.online = '';
    $('pauseCode').textContent = online.code;
    $('quit').textContent = 'Sair da sala';
    this.play(false);
    this.hud.feed.note(`Sala ${online.code}`);
  }

  exitOnline() {
    if (!this.online) return;
    this.online.dispose();
    this.online = null;
    delete document.body.dataset.online;
    $('quit').textContent = 'Voltar ao menu';
    this.reset();
    this.unlock();
    this.setState('lobby');
  }

  play(fresh: boolean) {
    this.audio.unlock();
    if (fresh) { this.reset(); if (this.gunsOnly) this.weapons.fill(); }
    this.setState('playing');
    this.lock();
  }

  /** Browsers refuse to re-lock the pointer for about a second after Esc, so try again. */
  async lock(tries = 3) {
    if (TOUCH) { // no pointer to lock
      if (this.settings.fullscreen) await this.fullscreen(true);
      try { await (screen.orientation as ScreenOrientation & { lock?(to: string): Promise<void> }).lock?.('landscape'); }
      catch { /* only some browsers can, and only in fullscreen: the others ask to turn the phone */ }
      return;
    }
    try { await this.renderer.domElement.requestPointerLock(); }
    catch { if (tries > 0 && this.state === 'playing') setTimeout(() => this.lock(tries - 1), 600); return; }
    if (this.settings.fullscreen && this.state === 'playing') this.fullscreen(true); // second, because it uses up the click that both need
  }
  /** The whole page and not just the canvas, which would leave out the HUD and the menus. */
  async fullscreen(on: boolean) {
    if (!document.fullscreenEnabled || on === !!document.fullscreenElement) return;
    try { await (on ? document.documentElement.requestFullscreen({ navigationUI: 'hide' }) : document.exitFullscreen()); }
    catch { /* refused, for example long after the last click: the game goes on in the window */ }
  }
  /** Phones may not have this at all. */
  unlock() { document.exitPointerLock?.(); }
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
    $('overWave').textContent = `Você chegou à onda ${this.waves.n}`;
    $('overStats').innerHTML = [
      ['Pontos', this.score.toLocaleString('pt-BR') + (newBest ? ' (novo recorde)' : '')], ['Abates', s.kills], ['Na cabeça', s.heads],
      ['Precisão', `${s.shots ? Math.round((s.hits / s.shots) * 100) : 0}%`],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    setTimeout(() => {
      if (this.state !== 'dying') return;
      this.setState('over');
      this.unlock();
      $('again').focus();
    }, 2600);
  }

  /** A key, or the button on a touch screen that stands for it. */
  press(code: string) {
    this.input.keys.add(code);
    if (this.player.helpless && /^(?:Digit|Numpad|KeyG$|KeyR$)/.test(code)) return;
    const digit = Number(/^(?:Digit|Numpad)([1-6])$/.exec(code)?.[1]);
    if (digit && TOUCH) this.weapons.select(ORDER[digit - 1]); // each weapon has a button of its own
    else if (digit) this.weapons.reach(digit);
    else if (code === 'KeyG') this.weapons.toss();
    else if (code === 'KeyR') this.weapons.reload();
    else if (code === 'KeyV') this.toggleView();
    else if (code === 'KeyF') this.player.toggleTorch();
    else if (code === 'KeyH') this.player.changeHat();
    else if (code === 'Enter' && this.bullOnly) { if (!this.horde.aliveCount) this.callBull(); }
    else if (code === 'Enter' && this.gunsOnly) this.weapons.fill();
    else if (code === 'Enter' && !this.online) this.waves.skip(); // online, the countdown belongs to the server
  }

  #bind() {
    const { input } = this;
    addEventListener('keydown', (e) => {
      if (this.state !== 'playing') return;
      if (['Space', 'AltLeft', 'Tab', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Quote', 'Slash'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.press(e.code);
    });
    addEventListener('keyup', (e) => input.keys.delete(e.code));
    addEventListener('blur', () => { if (this.state === 'playing') { this.setState('paused'); this.unlock(); } });

    const el = this.renderer.domElement;
    if (!TOUCH) el.addEventListener('mousedown', (e) => { // a tap also counts as a click
      if (this.state !== 'playing') return;
      if (!this.locked) { this.lock(0); return; }
      if (e.button === 0 && this.online && !this.player.alive) { this.online.watchNext(); return; }
      if (e.button === 0 && !this.weapons.confirm()) input.fire = true;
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
    addEventListener('wheel', (e) => { if (this.state === 'playing' && e.deltaY && !this.player.helpless) this.weapons[TOUCH ? 'cycle' : 'browse'](Math.sign(e.deltaY)); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { if (!this.locked && this.state === 'playing') this.setState('paused'); });

    addEventListener('pointerdown', () => this.audio.unlock(), { once: true }); // menu music starts with the first click
    $('play').onclick = $('again').onclick = () => this.play(true);
    $('resume').onclick = () => this.play(false);
    $('multi').onclick = () => this.lobby.show();
    for (const b of document.querySelectorAll<HTMLElement>('[data-go]')) b.onclick = () => this.#go(b.dataset.go as GameState);
    $('quit').textContent = 'Voltar ao menu';
    $('quit').onclick = $('toMenu').onclick = () => {
      if (this.online) { this.online.leave(); this.exitOnline(); return; }
      this.reset(); this.setState('menu');
    };

    // The main menu spreads them over two screens and the pause menu has them all, so every form may have others.
    const s = this.settings, fields = document.querySelectorAll<HTMLInputElement>('.settings [name]');
    const sync = () => {
      for (const el of fields) {
        if (el.name === 'blur' || el.name === 'grain') el.disabled = s.quality === 'verylow'; // filters
        if (el.type === 'radio') el.checked = el.value === s.quality;
        else if (el.type === 'checkbox') el.checked = !!s[el.name as 'blur' | 'grain' | 'fullscreen'];
        else el.value = el.name === 'degrees' ? `${s.fov}°` : String(s[el.name as keyof Settings]);
      }
    };
    sync();
    for (const el of fields) {
      if (el.name === 'fullscreen') el.parentElement!.hidden = !document.fullscreenEnabled; // such as on an iPhone
      el.oninput = () => {
        switch (el.name) {
          case 'sens': s.sens = +el.value; break;
          case 'fov': s.fov = +el.value; this.#preview(); break;
          case 'volume': s.volume = +el.value; this.audio.setVolume(s.volume); break;
          case 'music': s.music = +el.value; this.audio.setMusicVolume(s.music); break;
          case 'quality': s.quality = el.value as Settings['quality']; this.applyQuality(); break;
          case 'blur': s.blur = this.picture.motion = el.checked; break;
          case 'grain': s.grain = this.picture.grain = el.checked; break;
          case 'fullscreen': s.fullscreen = el.checked; this.fullscreen(s.fullscreen); break;
        }
        store.set('settings', s);
        sync();
      };
    }
  }

  /** From the main menu to one of its screens, or back. The keyboard goes along. */
  #go(to: GameState) {
    const from = this.state;
    this.setState(to);
    if (to === 'credits') showCredits(store);
    document.querySelector<HTMLElement>(to === 'menu' ? `#menu [data-go=${from}]` : `#${to} [data-go]`)?.focus({ preventScroll: true });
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
    this.hud.toast(this.player.thirdPerson ? 'Terceira pessoa' : 'Primeira pessoa');
  }

  readInput(): Input {
    if (this.player.helpless) return { x: 0, z: 0, jump: false, roll: false, sprint: false, fire: false, aim: false, second: false, stab: false };
    const { keys: k, stick } = this.input, on = (...c: string[]) => c.some((x) => k.has(x));
    return {
      x: (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) + stick.x,
      z: (on('KeyS', 'ArrowDown') ? 1 : 0) - (on('KeyW', 'ArrowUp') ? 1 : 0) + stick.z,
      jump: on('Space'), roll: on('AltLeft'), sprint: on('ShiftLeft', 'ShiftRight'), fire: this.input.fire,
      aim: this.weapons.aiming, second: this.input.aim && !!this.weapons.gun && !this.weapons.aims, stab: this.input.aim && !this.weapons.gun,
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
      const fog = this.mapOnly
        ? !this.fogSchedule.event && this.clock >= 10 ? this.fogSchedule.start(this.clock) : this.fogSchedule.update(this.clock)
        : this.fogSchedule.update(this.clock);
      if (fog) this.emit({ e: 'fog' });
      if (this.bullOnly) { if (!this.bullCalled) this.callBull(); }
      else if (!this.mapOnly && !this.gunsOnly) this.waves.update(dt);
      this.horde.update(dt);
      this.pickups.update(dt);
      this.grenades.update(dt);
      this.ball.update(dt);
      this.zombieView.sync(this.horde.list, this.time, dt);
    }
    this.pickupView.sync(this.live.pickups.list);
    this.grenadeView.sync(this.live.grenades.list, dt);
    this.ballView.sync(online ? online.ball ?? this.ball.pos : this.ball.pos);
    this.fx.update(dt, this.world);
    if (!online) { this.acid.update(dt); this.rocks.update(dt); }
    if (online) this.score = online.roster.find((r) => r.id === online.id)?.score ?? 0;
    this.hud.update(dt);
    this.touch?.update();
  }

  frame(now: number) {
    const dt = Math.min(0.05, (now - (this.lastT ?? now)) / 1000);
    this.picture.pace(now - (this.lastT ?? now));
    this.lastT = now;
    if (this.touch?.upright && !this.online && this.state === 'playing') { /* until the phone is turned */ }
    else if (this.online || this.state === 'playing' || this.state === 'dying') { if (dt > 0) this.step(dt); }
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
    const f = ['menu', 'options', 'controls', 'credits', 'lobby', 'over'].includes(this.state) ? this.camera.position.clone().multiplyScalar(0.3).setY(0) : this.player.pos;
    this.daylight.update(dayPart(this.live.clock), f, this.fogAmount);
    this.torch.intensity = this.player.torch ? this.daylight.torch : 0; // never hidden: with another number of lights every shader would be built again
    this.world.halls.update(dt, this.camera.position, this.player.pos, this.daylight.uniforms.stars.value);
    if (!look.plain) {
      this.lamps.update(dt, this.time, f, this.daylight.uniforms.stars.value);
      this.air.update(dt, this.time, this.camera.position, this.daylight.uniforms.stars.value, this.daylight.bright, this.renderer.domElement.height * this.picture.scale / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / 2, this.fx);
      this.stains.update(dt);
    }
    this.world.arrange(this.camera.position);
    this.zombieView.draw(this.camera, this.world);
    this.picture.own = this.player.tp > 0.3 ? this.player.rig.root.position : undefined;
    this.picture.render(dt, this.time);
  }
}

$('version').textContent = `${STAGE} ${version}`; // first, so that it also shows when loading fails
if (TOUCH) document.body.dataset.touch = ''; // style.css lays the HUD out for thumbs
const game = new Game();
if (import.meta.env.DEV) window.__game = game;
game.load().catch((err) => {
  console.error(err);
  document.body.dataset.state = 'error';
  $('loadMsg').textContent = location.protocol === 'file:'
    ? 'O jogo precisa rodar em um servidor local. Use "npm start" na pasta do projeto.'
    : `Não foi possível carregar o condomínio: ${err.message}`;
});
