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
import { playEvent } from './events.ts';
import { Lobby } from './lobby.ts';
import { showCredits } from './credits.ts';
import { ORDER, type Wound } from './sim/weapons.ts';
import type { GameEvent, Host, HostPlayer } from './sim/host.ts';
import { TYPE_NAMES, type ZombieState } from './sim/types.ts';
import { Horde, type Zombie } from './sim/zombies.ts';
import { Waves, type WaveStatus } from './sim/waves.ts';
import { Pickups, type Drop } from './sim/pickups.ts';
import type { Online } from './online.ts';
import type { Sandbox } from './sandbox.ts';
import { NIGHT, NOON, dayPart } from './sim/daytime.ts';
import { Fog, fogAt, type FogEvent } from './sim/fog.ts';
import { Rain, RAIN, cloudsAt, rainAt, type RainEvent } from './sim/rain.ts';
import { Acid } from './sim/acid.ts';
import { Rocks } from './sim/rocks.ts';
import { Ball } from './sim/ball.ts';
import { BallView } from './court.ts';
import { detail, sharedMaterial } from './lowpoly.ts';
import { Doors } from './sim/doors.ts';
import { Grenades, type Grenade } from './sim/grenades.ts';
import { Picture } from './post.ts';
import { look, shared } from './surfaces.ts';
import { bakeSurfaces } from './bake.ts';
import { setStar } from './guns.ts';
import { Air } from './air.ts';
import { RainView } from './rain.ts';
import { Stains } from './stains.ts';
import { Lamps, switchedOn } from './lamps.ts';
import { TORCH, Torches, setLens } from './torches.ts';
import { obstaclesOf, placeProps, type Obstacle, type Props } from './props.ts';
import { Daylight, type Storm } from './daylight.ts';
import { Effects } from './effects.ts';
import { Audio } from './audio.ts';
import { Hud } from './hud.ts';
import { StoryView } from './story.ts';
import { Storm as Lightning } from './sim/storm.ts';
import { Story, onMission, skyAt, type StoryState } from './sim/story.ts';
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

/** What the player wants to do right now. x is to the right, z backwards. The right button aims a gun, or is `second`: it fires two shells at once or turns the barrels of the minigun; X turns bursts on or off or pulls a second trigger, which is `xKey`; with the knife, the right button stabs. */
export interface Input { x: number; z: number; jump: boolean; roll: boolean; sprint: boolean; fire: boolean; aim: boolean; second: boolean; xKey: boolean; stab: boolean }

/** A button of the pause menu that only some games have. In the sandbox its key does the same while playing. */
export interface Tool { key: string; text(): string; press(): void }

const NOTHING: Readonly<Input> = { x: 0, z: 0, jump: false, roll: false, sprint: false, fire: false, aim: false, second: false, xKey: false, stab: false };

/** A game as it is drawn, wherever its rules run. */
interface LiveView {
  readonly zombies: ZombieState[];
  readonly pickups: { list: Drop[] };
  readonly grenades: { list: Grenade[] };
  readonly waves: WaveStatus;
  /** Seconds since the game began, for the time of day. */
  readonly clock: number;
  readonly fog: FogEvent | null;
  readonly rain: RainEvent | null;
  readonly story: { state: StoryState };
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
  /** The flashlights of the others in a room. */
  torches!: Torches;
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
  doors!: Doors;
  ball!: Ball;
  ballView!: BallView;
  story!: Story;
  storyView!: StoryView;
  lightning!: Lightning;
  fogSchedule = new Fog();
  rainSchedule = new Rain();
  rainView!: RainView;
  /** Only walking around: no horde, no waves, no weapons. */
  exploring = false;
  /** What `npm run sandbox` adds to a game, and only that. */
  sandbox?: Sandbox;
  /** Where the map is free to roam: the weather and the time of day chosen in the pause menu. */
  mapSky = { rain: false, fog: false, noon: true };
  tools: Tool[] = [];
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
    const torch = (this.torch = new THREE.SpotLight(TORCH.color, 5, TORCH.far, TORCH.angle, TORCH.soft, TORCH.decay));
    torch.position.set(0.15, -0.1, 0.1);
    torch.target.position.set(0, 0, -10);
    this.camera.add(torch, torch.target);
  }

  /** Sets everything that costs time to the level that was chosen, then has the shaders built before the next frame. */
  async applyQuality() {
    const { settings, renderer, daylight, picture } = this, level = Math.max(0, QUALITIES.indexOf(settings.quality) - 1), change = ++this.#change;
    look.plain = daylight.uniforms.plain.value = settings.quality === 'verylow';
    look.lean = !look.plain && level === 0;
    setStar(look.plain);
    setLens(look.plain);
    renderer.setPixelRatio((picture.ratio = Math.min(devicePixelRatio || 1, [1, 1.25, 1.75][level])));
    renderer.shadowMap.enabled = daylight.light.castShadow = level > 0;
    daylight.quality = picture.quality = shared.fine.value = level;
    picture.motion = settings.blur;
    picture.grain = settings.grain;
    this.resize();
    if (!this.world?.minimap) return; // load() calls this again
    const { lamps, air, stains, weapons, rainView } = this, extras = [lamps.group, air.group, stains.mesh, weapons.shells.mesh];
    if (look.plain) this.scene.remove(...extras); else this.scene.add(...extras);
    const baking = look.plain ? null : bakeSurfaces(renderer, level > 1);
    this.scene.add(rainView.group);
    rainView.plain = look.plain;
    this.obstacles = look.plain ? [] : obstaclesOf(this.#props); // nobody should bump into what is not shown
    // How far one sees into the buildings, and what is too small to be worth its time.
    const { halls } = this.world, [reach, sight, coarse, cast, leaves] = look.plain ? [9, 17, 2.4, 0.2, 9] : [[11, 20, 1.9, 0.2, 14], [16, 32, 1.3, 0.12, 26], [20, 45, 1, 0.07, 45]][level];
    halls.flats.reach = reach; halls.sight = sight; this.world.leaves = leaves;
    Object.assign(detail, { coarse, cast });
    this.world.rearrange();
    this.lamps.quality = this.torches.quality = this.air.quality = this.zombieView.view.quality = this.rainView.quality = level;
    this.fx.flash.castShadow = level > 1;
    this.scene.traverse((o) => { const { material } = o as Partial<THREE.Mesh>; if (material) for (const m of [material].flat()) m.needsUpdate = true; });
    renderer.setAnimationLoop(null);
    document.body.dataset.busy = '';
    await Promise.all([baking, picture.prepare()]);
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
    this.torches = new Torches(this.scene, this.world, this.air);
    this.rainView = new RainView(this.audio);
    this.rainView.ground = this.world.nav;
    this.stains = new Stains(this.scene, this.world, props.manholes);
    this.ragdolls = new Ragdolls(this.world);
    this.player = new Player(this);
    this.player.thirdPerson = store.get('third', false);
    this.weapons = new Weapons(this);
    this.zombieView = new ZombieView(this.scene, this.ragdolls, nav);
    this.zombieView.heard = (what, z) => this.audio.move(what, z.pos);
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
    this.doors = new Doors(this);
    this.story = new Story(this, { fog: this.fogSchedule, rain: this.rainSchedule });
    this.storyView = new StoryView(this);
    this.lightning = new Lightning(this, this.rainSchedule);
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
    if (import.meta.env.DEV && import.meta.env.MODE === 'sandbox') this.sandbox = new (await import('./sandbox.ts')).Sandbox(this);
    this.#toolPanel();
    if (this.sandbox) this.play(true); else this.setState('menu');
    this.#loaded = true;
    this.lastT = undefined;
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  reset() {
    const { nav, home } = this.world;
    this.began = this.time;
    this.fogSchedule.reset();
    this.rainSchedule.reset();
    this.rainView.reset();
    this.lamps.roll();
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
    this.doors.clear();
    this.story.clear();
    this.lightning.clear();
    this.storyView.reset();
    this.weapons.reset();
    this.player.torch = false; // F turns it on
    this.player.reset(nav.cellX(home), nav.cellZ(home));
    this.fieldT = 0;
    this.hud.reset();
    this.letGo();
    document.body.toggleAttribute('data-explore', this.exploring);
    $('tools').hidden = !this.roaming;
    if (this.roaming) this.#mapWeather();
  }

  setState(s: GameState) {
    this.state = s;
    document.body.dataset.state = s;
    this.hud.show(s === 'playing' || s === 'paused' || s === 'dying');
    $('best').textContent = this.best.score ? `Recorde: ${this.best.score.toLocaleString('pt-BR')} pontos, onda ${this.best.wave}` : '';
    if (s !== 'playing') this.letGo();
    if (s === 'paused') this.#showTools();
    this.audio.scene(['playing', 'paused', 'dying'].includes(s));
    this.audio.pause(s === 'paused' && !this.online);
  }

  /** No key or button is held any more, and no weapon waits for a click. */
  letGo() { this.input.keys.clear(); this.input.fire = this.input.aim = false; this.weapons.picked = null; this.touch?.release(); }

  /** Rain and fog that stay as long as the map is looked at. Rain is at full strength from the start. */
  #mapWeather() {
    const { rain, fog } = this.mapSky;
    this.rainSchedule.event = rain ? { start: this.clock - RAIN.rise, duration: Infinity } : null;
    this.fogSchedule.event = fog ? { start: this.clock, duration: Infinity, direction: 1 } : null;
  }

  /** Buttons in the pause menu for the time of day, the rain and the fog, and for all that the sandbox can do. */
  #toolPanel() {
    const { mapSky: sky, sandbox } = this, turn = (what: keyof typeof sky) => () => { sky[what] = !sky[what]; this.#mapWeather(); };
    const weather: Tool[] = [
      { key: 'KeyJ', text: () => `Hora: ${sky.noon ? 'dia' : 'noite'}`, press: turn('noon') },
      { key: 'KeyK', text: () => `Chuva: ${sky.rain ? 'sim' : 'não'}`, press: turn('rain') },
      { key: 'KeyL', text: () => `Névoa: ${sky.fog ? 'sim' : 'não'}`, press: turn('fog') },
    ], rows = [weather, ...(sandbox?.rows ?? [])];
    this.tools = rows.flat();
    const shows = rows.flatMap((tools) => {
      const row = document.createElement('div');
      row.className = 'row';
      $('tools').append(row);
      return tools.map(({ key, text, press }) => {
        const b = document.createElement('button'), label = document.createElement('span');
        b.type = 'button';
        b.append(label);
        if (sandbox && !TOUCH) { const k = document.createElement('kbd'); k.textContent = key.replace('Key', ''); b.append(k); }
        b.addEventListener('click', () => { press(); this.#showTools(); });
        row.append(b);
        return () => { label.textContent = text(); };
      });
    });
    this.#showTools = () => shows.forEach((show) => show());
    this.#showTools();
  }
  #showTools = () => {};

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
  get rain() { return this.rainSchedule.event; }
  /** How hard it rains now, from 0 to 1. */
  get rainAmount() { return rainAt(this.live.rain, this.live.clock); }
  /** The sky while it rains. Very low graphics have the clouds, but no lightning. */
  get storm(): Storm { return { rain: this.rainAmount, clouds: cloudsAt(this.live.rain, this.live.clock), flash: look.plain ? 0 : this.rainView.flash, clock: this.live.clock }; }
  /** No waves, no story, and nothing that keeps anyone from any place: the map is explored, or this is the sandbox. */
  get roaming() { return this.exploring || !!this.sandbox; }
  /** `npm run blackout`: the mission begins at once, in the middle of the night. */
  get blackoutOnly() { return import.meta.env.DEV && import.meta.env.MODE === 'blackout' && !this.online; }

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

  /** From the main menu: the condo by day, with nobody in it. */
  explore() {
    this.exploring = true;
    Object.assign(this.mapSky, { rain: false, fog: false, noon: true });
    this.play(true);
    this.hud.banner('Explorar o mapa', TOUCH ? 'Sem zumbis: ande à vontade' : 'Sem zumbis: ande à vontade. E abre as portas, F é a lanterna');
  }

  play(fresh: boolean) {
    this.audio.unlock();
    if (fresh) { this.reset(); this.sandbox?.begin(); }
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

  reward(_to: HostPlayer, points: number) { this.score += points; }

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
    const newBest = !this.sandbox && this.score > this.best.score;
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
      this.audio.title('fallen');
      this.unlock();
      $('again').focus();
    }, 2600);
  }

  /** A key, or the button on a touch screen that stands for it. */
  press(code: string) {
    this.input.keys.add(code);
    const tool = this.sandbox && this.tools.find((t) => t.key === code);
    if (tool) { tool.press(); return; }
    if (this.exploring && !/^Key[EFV]$/.test(code)) return;
    if (this.player.ghost && code !== 'KeyF') return;
    if (this.player.helpless && /^(?:Digit|Numpad|KeyG$|KeyR$)/.test(code)) return;
    const digit = Number(/^(?:Digit|Numpad)([1-7])$/.exec(code)?.[1]);
    if (digit && TOUCH) this.weapons.select(ORDER[digit - 1]); // each weapon has a button of its own
    else if (digit) this.weapons.reach(digit);
    else if (code === 'KeyG') this.weapons.toss();
    else if (code === 'KeyR') this.weapons.reload();
    else if (code === 'KeyV') this.toggleView();
    else if (code === 'KeyE') this.storyView.use();
    else if (code === 'KeyF') this.player.toggleTorch();
    else if (code === 'Enter' && !this.online) this.waves.skip(); // online, the countdown belongs to the server
  }

  #bind() {
    const { input } = this;
    addEventListener('keydown', (e) => {
      if (this.state !== 'playing') return;
      if (['Space', 'AltLeft', 'Tab', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Quote', 'Slash'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      if (this.sandbox && e.code === 'Escape' && !this.locked) { this.setState('paused'); return; } // it begins without a click, so nothing has the mouse yet that Esc could let go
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
    addEventListener('wheel', (e) => { if (this.state === 'playing' && e.deltaY && !this.player.helpless && !this.player.ghost && !this.exploring) this.weapons.cycle(Math.sign(e.deltaY)); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { if (!this.locked && this.state === 'playing') this.setState('paused'); });

    addEventListener('pointerdown', () => this.audio.unlock(), { once: true }); // menu music starts with the first click
    $('play').onclick = $('again').onclick = () => this.play(true);
    $('resume').onclick = () => this.play(false);
    $('multi').onclick = () => this.lobby.show();
    $('explore').onclick = () => this.explore();
    for (const b of document.querySelectorAll<HTMLElement>('[data-go]')) b.onclick = () => this.#go(b.dataset.go as GameState);
    $('quit').textContent = 'Voltar ao menu';
    $('quit').onclick = $('toMenu').onclick = () => {
      if (this.online) { this.online.leave(); this.exitOnline(); return; }
      this.exploring = false;
      this.reset(); this.setState('menu');
    };

    // The main menu spreads them over two screens and the pause menu has them all, so every form may have others.
    const s = this.settings, fields = document.querySelectorAll<HTMLInputElement>('.settings [name]');
    const sync = () => {
      for (const el of fields) {
        if (el.name === 'blur' || el.name === 'grain') el.disabled = s.quality === 'verylow' || (el.name === 'blur' && s.quality === 'low'); // filters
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
    if (this.player.helpless || this.storyView.filming) return NOTHING;
    const { keys: k, stick } = this.input, { down, saved } = this.player, armed = !this.exploring && !down, on = (...c: string[]) => c.some((x) => k.has(x));
    if (down && saved) return NOTHING;
    const input = {
      x: (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) + stick.x,
      z: (on('KeyS', 'ArrowDown') ? 1 : 0) - (on('KeyW', 'ArrowUp') ? 1 : 0) + stick.z,
      jump: on('Space'), roll: on('AltLeft'), sprint: on('ShiftLeft', 'ShiftRight'), fire: armed && this.input.fire,
      aim: armed && this.weapons.aiming, second: armed && this.input.aim && !!this.weapons.gun && !this.weapons.aims, xKey: on('KeyX'), stab: armed && this.input.aim && !this.weapons.gun,
    };
    return down ? { ...NOTHING, x: input.x, z: input.z } : input; // whoever is knocked out only crawls
  }

  step(dt: number) {
    const input = this.readInput(), p = this.player, { online } = this;
    this.time += dt;
    this.ragdolls.update(dt);
    if (online) online.update(dt);
    else {
      this.fieldT -= dt;
      if (this.fieldT <= 0) { this.fieldT = 0.25; const { bait } = this.story; this.doors.lead(bait ? [p.pos, bait.pos] : [p.pos]); }
    }
    p.update(dt, input);
    p.updateCamera(this.camera, dt);
    if (online) {
      online.report(dt);
      if (!p.alive) online.spectate(this.camera);
    }
    const { filming } = this.storyView;
    if (filming) { this.storyView.film(this.camera); p.rig.root.visible = false; }
    this.audio.setListener(p.alive && !filming ? p.pos : this.camera.position, p.yaw);
    this.audio.talk(this.storyView.speaks);
    document.body.classList.toggle('film', filming);
    this.weapons.update(dt, input);
    if (!online) {
      const weather = !this.roaming && !onMission(this.story.state); // there, buttons decide
      if (weather && this.fogSchedule.update(this.clock)) this.emit({ e: 'fog' });
      if (weather) this.rainSchedule.update(this.clock); // no message: the rain simply begins
      if (!this.roaming) {
        this.waves.update(dt);
        this.pickups.spread(dt);
        if (this.blackoutOnly && !this.waves.n) this.story.hasten();
        this.story.update(dt);
        this.lightning.update(dt);
      }
      this.horde.update(dt);
      this.pickups.update(dt);
      this.grenades.update(dt);
      this.ball.update(dt);
      this.zombieView.sync(this.horde.list, this.sandbox?.still ?? this.time, dt);
    }
    this.pickupView.sync(this.live.pickups.list);
    this.grenadeView.sync(this.live.grenades.list, dt);
    this.ballView.sync(online ? online.ball ?? this.ball.pos : this.ball.pos);
    this.fx.update(dt, this.world);
    if (!online) { this.acid.update(dt); this.rocks.update(dt); }
    if (online) this.score = online.roster.find((r) => r.id === online.id)?.score ?? 0;
    this.storyView.update(dt);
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
    const f = ['menu', 'options', 'controls', 'credits', 'lobby', 'over'].includes(this.state) ? this.camera.position.clone().multiplyScalar(0.3).setY(0) : this.player.focus;
    const pixels = this.renderer.domElement.height * (look.plain ? 1 : this.picture.scale) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / 2;
    const { nav } = this.world, seen = this.storyView.filming ? this.camera.position : this.player.focus, cell = nav.index(seen.x, seen.z, seen.y), indoors = nav.indoors(cell) && !nav.onTop(cell);
    const held = !this.online && (this.state === 'paused' || (this.state === 'playing' && !!this.touch?.upright));
    this.rainView.update(held ? 0 : dt, this.time, this.camera.position, this.rainAmount, this.daylight.bright, pixels, indoors); // before the sky: the lightning lights it
    this.daylight.update(this.roaming ? (this.mapSky.noon ? NOON : NIGHT) : dayPart(Math.max(0, skyAt(this.live.story.state, this.live.clock))), f, this.fogAmount, this.storm);
    this.audio.ambience(this.daylight.dark, this.rainAmount, indoors);
    const shine = this.daylight.torch * this.storyView.torch;
    this.torch.intensity = this.player.torch ? shine : 0; // never hidden: with another number of lights every shader would be built again
    this.torches.update(dt, this.online?.team.values() ?? [], this.camera.position, shine, switchedOn(this.daylight.dark));
    const { power } = this.storyView;
    this.world.halls.update(dt, this.camera.position, seen, this.daylight.dark, { doors: this.world.doors, locked: this.world.locked, searched: this.live.story.state.searched, power, outside: this.daylight.bright }, this.storyView.glow);
    this.world.windows.update(switchedOn(this.daylight.dark) * power);
    if (!look.plain) {
      this.lamps.update(dt, this.time, f, this.daylight.dark, power);
      this.air.update(dt, this.time, this.camera.position, this.daylight.dark, this.daylight.bright, pixels, this.fx);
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
