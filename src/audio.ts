import musicUrl from './sons/trilha.mp3?url';
import dayUrl from './sons/ambiente/dia.mp3?url';
import nightUrl from './sons/ambiente/noite.mp3?url';
import type { ZombieType } from './sim/types.ts';
import type { Moving } from './zombies.ts';
import { CYCLE, RELOAD, type Click } from './reload.ts';
import { KNIFE, WEAPONS, costOf, type Blow, type GunKind, type SecondaryKind } from './sim/weapons.ts';

// Gunshots are recordings, one file per shot; everything else is synthesised.
const files = import.meta.glob<string>('./sons/*.wav', { eager: true, query: '?url', import: 'default' });
/** Recorded voices and other noises, by the start of the file's name. What has no files stays synthesised. */
const cries = import.meta.glob<string>(['./sons/zumbis/*.mp3', './sons/efeitos/*.mp3'], { eager: true, query: '?url', import: 'default' });
const VOICES = {
  walker: 'andarilho', runner: 'saltador', bloater: 'inchado', flyer: 'harpia', brute: 'brutamontes', bull: 'touro',
  leap: 'pulo', swoop: 'mergulho', spit: 'acido', punch: 'soco', death: 'morte', bossDeath: 'morte-chefe',
  fists: 'punhos', claws: 'garras', wings: 'asas', chest: 'peito', huff: 'peito-voz', gorilla: 'rugido-gorila', beast: 'rugido-touro',
  gallop: 'galope', snort: 'bufo', crack: 'estalo', snarl: 'rosnado', tear: 'arranca', tread: 'pisada', retch: 'ansia', belly: 'barriga', joint: 'juntas', dig: 'levantar',
  fell: 'queda-leve', crashed: 'queda-feia', key: 'tecla',
  wave: 'titulo-onda', won: 'titulo-vencida', bossTitle: 'titulo-chefe', fallen: 'titulo-caiu', fog: 'titulo-nevoa', coward: 'titulo-covardia',
  splash: 'respingo', swipe: 'golpe', slam: 'pancada', pain: 'gemido', blow: 'dano', crash: 'pedra',
  thunder: 'trovao', farThunder: 'trovao-longe',
  ammo: 'municao', med: 'vida', gear: 'equipar', step: 'passo', hit: 'acerto', head: 'cabeca', knife: 'faca', stab: 'lamina',
  magOut: 'pente-tira', magIn: 'pente-poe', pull: 'ferrolho-puxa', release: 'ferrolho-solta', shell: 'cartucho', back: 'bomba-tras', forward: 'bomba-frente',
} as const;
type Voice = keyof typeof VOICES;
/** The noises of moving zombies: how far they are heard, and how long after the last one of the same kind. Never many at once: it is there to be noticed, not listened to. */
const MOVING: Record<Moving, readonly [reach: number, gap: number]> = {
  claws: [18, 0.045], wings: [16, 0.045], gallop: [48, 0.16], snort: [38, 1.4], tread: [36, 0.12], belly: [12, 0.2], joint: [10, 0.3],
  dig: [20, 0.35], chest: [50, 0.06], huff: [40, 0.5], crack: [40, 0.08], snarl: [40, 0.5], tear: [45, 0.3], retch: [24, 0.3],
};
/** What comes with the big titles on the screen. */
type Title = 'wave' | 'won' | 'bossTitle' | 'fallen' | 'fog' | 'coward';
/** All files are equally loud. These keep zombies below the guns, and those that are heard all the time lowest. */
const VOICE_VOLUME: Record<Voice, number> = {
  walker: 0.16, runner: 0.15, bloater: 0.2, flyer: 0.12, brute: 0.28, bull: 0.32,
  leap: 0.2, swoop: 0.2, spit: 0.24, punch: 0.34, death: 0.17, bossDeath: 0.38,
  fists: 0.5, claws: 0.12, wings: 0.13, chest: 0.32, huff: 0.2, gorilla: 0.42, beast: 0.4,
  gallop: 0.24, snort: 0.12, crack: 0.26, snarl: 0.16, tear: 0.32, tread: 0.17, retch: 0.26, belly: 0.08, joint: 0.08, dig: 0.14,
  fell: 0.5, crashed: 0.55, key: 0.3,
  wave: 0.3, won: 0.24, bossTitle: 0.42, fallen: 0.3, fog: 0.2, coward: 0.3,
  splash: 0.4, swipe: 0.32, slam: 0.8, pain: 0.26, blow: 0.13, crash: 0.6,
  thunder: 1, farThunder: 0.9,
  ammo: 0.3, med: 0.26, gear: 0.3, step: 0.13, hit: 0.2, head: 0.8, knife: 0.3, stab: 0.5,
  magOut: 0.24, magIn: 0.28, pull: 0.24, release: 0.28, shell: 0.26, back: 0.3, forward: 0.3,
};
const HEAVY: Partial<Record<GunKind, number>> = { rifle: 0.86, sniper: 0.82, minigun: 0.78 }; // how much deeper the parts of a big gun sound
const CROWD = 5; // voices at once, so that a horde does not add up to a roar
const urls = (name: string) => Object.keys(files).filter((f) => f.startsWith(`./sons/${name}`)).map((f) => files[f]);
/** What there are recordings of. */
type Loud = GunKind | 'grenade';
const SHOTS: Record<Loud, string[]> = { pistol: urls('pistola'), shotgun: urls('shotgun'), smg: urls('sub'), sniper: urls('sniper'), rifle: urls('fuzil'), minigun: urls('mg_fire'), grenade: urls('granada') };
const SHOT_VOLUME = { pistol: 0.6, shotgun: 0.95, smg: 0.42, sniper: 0.95, rifle: 0.62, minigun: 0.11, grenade: 1.1 }; // the minigun's recording is far louder than the others
/** Barrels that begin to turn and that run out, each heard once: how loud, and how many seconds of the sound go from standing still to full speed, or back. */
const WHIRL = { up: { url: urls('mg_spin_up'), vol: 0.45, lasts: 2 }, down: { url: urls('mg_spin_down'), vol: 0.45, lasts: 1.5 } };
type Whirl = keyof typeof WHIRL;
/** One recording under way, which can be faded out. */
interface Playing { s: AudioBufferSourceNode; g: GainNode; p: StereoPannerNode }
const MUSIC = { menu: 0.4, game: 0.17, speech: 0.18 }; // quieter while playing, so that zombies can be heard; speech: what is left of it while Diógenes speaks
/** How loud the condo itself is, always behind the horde; what is left of that indoors and while Diógenes speaks; and the length of the recordings. */
const AMBIENCE = { day: 0.02, night: 0.1, indoors: 0.45, speech: 0.4, lasts: 36 };

/** A place on the ground; sounds without one are the player's own. */
interface Spot { x: number; z: number }
/** Starts after `t` seconds, lasts `dur`, and slides between two frequencies. */
interface Sound { t?: number; dur?: number; vol?: number; from?: number; to?: number }
interface Hiss extends Sound { type?: BiquadFilterType; q?: number }
interface Tone extends Sound { type?: OscillatorType; attack?: number }

export class Audio {
  /** Missing until the first click: browsers do not allow sound before that. */
  ctx?: AudioContext;
  // Made together with ctx.
  master!: GainNode;
  comp!: DynamicsCompressorNode;
  noise!: AudioBuffer;
  track?: HTMLAudioElement;
  trackGain!: GainNode;

  volume = 0.7;
  musicVolume = 0.7;
  inGame = false;
  stopped = false;
  /** When each kind of sound was last played. */
  last: Record<string, number> = {};
  lastTake = -1;
  shots: Partial<Record<Loud, AudioBuffer[]>> = {};
  voices: Partial<Record<Voice, AudioBuffer[]>> = {};
  #last: Partial<Record<Voice, number>> = {};
  #speech = false;
  #whirls: Partial<Record<Whirl, AudioBuffer>> = {};
  /** Whose barrels turn, by the number of a teammate or null for the player: what they do, and its sound. */
  #turning = new Map<number | null, { phase: Whirl; now?: Playing }>();
  /** The last shot of a gun so quick that each one drowns the one before, the player's own and that of teammates. */
  #quick: Partial<Record<'mine' | 'theirs', GainNode>> = {};
  #talking = 0;
  #rainGain!: GainNode;
  /** By day and by night. */
  #places: GainNode[] = [];
  /** Thunder that has not died away yet. */
  #thunders: AudioBufferSourceNode[] = [];
  /** Noises of the gun in hand that may not have begun yet, and when they do. */
  #due: [AudioBufferSourceNode, number][] = [];
  // The listener's place and direction.
  lx = 0;
  lz = 0;
  yaw = 0;

  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    const comp = (this.comp = ctx.createDynamicsCompressor());
    this.master.connect(comp).connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.#ambienceLoops();
    this.#rainLoop();
    this.#music();
    for (const [voice, name] of Object.entries(VOICES) as [Voice, string][]) {
      const list = Object.keys(cries).filter((f) => new RegExp(`/${name}\\d+\\.mp3$`).test(f)).map((f) => cries[f]);
      Promise.all(list.map(async (u) => ctx.decodeAudioData(await (await fetch(u)).arrayBuffer())))
        .then((b) => { if (b.length) this.voices[voice] = b; }, (e) => console.warn(`No recording for ${voice}`, e));
    }
    for (const [kind, { url }] of Object.entries(WHIRL) as [Whirl, { url: string[] }][]) {
      fetch(url[0]).then(async (r) => ctx.decodeAudioData(await r.arrayBuffer())).then((b) => { this.#whirls[kind] = b; }, (e) => console.warn(`No recording for ${kind}`, e));
    }
    for (const [kind, list] of Object.entries(SHOTS) as [Loud, string[]][]) {
      Promise.all(list.map(async (u) => ctx.decodeAudioData(await (await fetch(u)).arrayBuffer())))
        .then((b) => { this.shots[kind] = b; }, (e) => console.warn(`No recording for ${kind}`, e)); // the synthesised shot stays
    }
  }

  #music() {
    const ctx = this.ctx!;
    const el = (this.track = document.createElement('audio'));
    el.src = musicUrl; el.loop = true;
    this.trackGain = ctx.createGain();
    this.trackGain.gain.value = 0;
    ctx.createMediaElementSource(el).connect(this.trackGain).connect(this.comp); // not through master: it has its own volume
    document.addEventListener('visibilitychange', () => this.#playMusic());
    this.#playMusic();
  }
  #playMusic(fade = 0.6) {
    if (!this.ctx || !this.track) return;
    this.trackGain.gain.setTargetAtTime((this.inGame ? MUSIC.game * (this.#speech ? MUSIC.speech : 1) : MUSIC.menu) * this.musicVolume, this.ctx.currentTime, fade);
    if (this.stopped || document.hidden) this.track.pause();
    else this.track.play().catch(() => {}); // refused until the first click
  }
  /** Someone speaks, in writing: the music makes room, and comes back slowly. */
  talk(on: boolean) { if (on !== this.#speech) { this.#speech = on; this.#playMusic(on ? 0.5 : 1.6); } }
  /** What is said appears letter by letter, to the keys of a typewriter. */
  key() { if (this.#ready('key', 0.075 + Math.random() * 0.06)) this.#play('key', null, 0.95 + Math.random() * 0.2, 30, 0, 0.6 + Math.random() * 0.4); }
  setMusicVolume(v: number) { this.musicVolume = v; this.#playMusic(0.03); }
  /** Music level for the menus or for a game. */
  scene(inGame: boolean) {
    this.inGame = inGame; this.#speech = false; this.#playMusic();
    if (!inGame) for (const who of [...this.#turning.keys()]) this.whirl(who, null, 0); // nobody is left to let go of the button
  }

  setVolume(v: number) { this.volume = v; if (this.ctx) this.master.gain.value = v; }
  setListener(pos: Spot, yaw: number) { this.lx = pos.x; this.lz = pos.z; this.yaw = yaw; }
  pause(p: boolean) { this.stopped = p; if (p) this.ctx?.suspend(); else this.ctx?.resume(); this.#playMusic(); }

  /** What the condo sounds like by day and by night: both run all the time, and `ambience` says how much of each is heard. */
  #ambienceLoops() {
    const ctx = this.ctx!;
    this.#places = [dayUrl, nightUrl].map((url) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(this.master);
      fetch(url).then(async (r) => ctx.decodeAudioData(await r.arrayBuffer())).then((buffer) => {
        const s = ctx.createBufferSource();
        s.buffer = buffer; s.loop = true;
        s.loopStart = 0.1; s.loopEnd = 0.1 + AMBIENCE.lasts; // the file goes on a little longer, as some browsers leave silence at its ends
        s.connect(g); s.start(0, 0.1);
      }).catch((e) => console.warn('No ambience', e));
      return g;
    });
  }
  /** Cicadas fall silent in the rain, the night is only drowned by it. @param dark from 0 by day to 1 at night @param rain from 0 to 1 */
  ambience(dark: number, rain: number, indoors: boolean) {
    if (!this.#ready('ambience')) return;
    const all = (indoors ? AMBIENCE.indoors : 1) * (this.#speech ? AMBIENCE.speech : 1), now = this.ctx!.currentTime;
    // Cosine and sine, so that it does not get quieter halfway.
    [AMBIENCE.day * Math.cos(dark * Math.PI / 2) * (1 - 0.9 * rain), AMBIENCE.night * Math.sin(dark * Math.PI / 2) * (1 - 0.35 * rain)].forEach((v, i) => this.#places[i].gain.setTargetAtTime(v * all, now, 0.7));
  }

  /** Rain on the roofs and the ground: a hiss that swells with it, and drops that tick now and then. */
  #rainLoop() {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const body = ctx.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 520;
    const hiss = ctx.createBiquadFilter(); hiss.type = 'highpass'; hiss.frequency.value = 1900;
    this.#rainGain = ctx.createGain(); this.#rainGain.gain.value = 0;
    src.connect(body).connect(this.#rainGain);
    src.connect(hiss).connect(this.#rainGain);
    this.#rainGain.connect(this.master);
    src.start();
  }
  /** How hard it rains now, from 0 to 1. Called at every frame; the drops come at random. */
  rain(level: number) {
    if (!this.#ready('rain')) return;
    this.#rainGain.gain.setTargetAtTime(level * 0.09, this.ctx!.currentTime, 0.6);
    if (Math.random() < level * 0.2) this.#hiss(this.#out(null, 0.04 + Math.random() * 0.06), { dur: 0.03 + Math.random() * 0.03, type: 'bandpass', from: 2500 + Math.random() * 4000, to: 1500, q: 3 });
    if (Math.random() < level * 0.03) this.#tone(this.#out(null, 0.05), { dur: 0.12, type: 'sine', from: 1400 + Math.random() * 1600, to: 700, vol: 0.5 });
  }
  /** Thunder, `after` seconds from the lightning. `far` from 0, a crack close by, to 1, a rumble from far away. */
  thunder(after: number, far: number) {
    if (!this.#ready('thunder', 1)) return;
    const s = this.#play(far < 0.55 ? 'thunder' : 'farThunder', null, 1, 30, after, 1 - 0.5 * far);
    if (!s) return;
    this.#thunders.push(s);
    s.onended = () => { this.#thunders = this.#thunders.filter((t) => t !== s); };
  }
  /** Thunder outlasts the game it was struck in: a pause holds it, and it must not go on in the menu. */
  hushThunder() {
    for (const s of this.#thunders) s.stop();
    this.#thunders = [];
  }

  /** Output node with distance attenuation and stereo placement. */
  #out(pos: Spot | null, vol: number, reach = 30) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    if (!pos) { g.gain.value = vol; g.connect(this.master); return g; }
    const { near, side } = this.#from(pos, reach), p = ctx.createStereoPanner();
    g.gain.value = vol * near;
    p.pan.value = side;
    g.connect(p).connect(this.master);
    return g;
  }
  /** How much is heard of what sounds there, and from which side. */
  #from(pos: Spot, reach: number) {
    const dx = pos.x - this.lx, dz = pos.z - this.lz, d = Math.hypot(dx, dz);
    // Listener's right-hand side is (cos yaw, -sin yaw).
    return { near: Math.max(0, 1 - d / reach) ** 1.6, side: d < 0.5 ? 0 : Math.max(-0.85, Math.min(0.85, (dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw)) / d)) };
  }

  /** A recording that is followed while it plays. It begins in silence, and after `from` seconds of it. */
  #start(buffer: AudioBuffer | undefined, from = 0): Playing | undefined {
    if (!buffer) return;
    const ctx = this.ctx!, s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
    s.buffer = buffer;
    g.gain.value = 0;
    s.connect(g).connect(p).connect(this.master);
    s.start(0, from);
    return { s, g, p };
  }
  #fade(one: Playing | undefined, over = 0.04) {
    if (!one) return;
    one.g.gain.setTargetAtTime(0, this.ctx!.currentTime, over);
    one.s.stop(this.ctx!.currentTime + over * 7);
  }
  /**
   * The barrels of a minigun, at every frame. Whoever lets go too early hears them run out from the speed they had, and the other way round.
   * Nothing is repeated: once they are fast enough, the sound of the start dies away.
   * @param who a teammate, or null for the player
   * @param phase null once they stand still, or the gun is put away
   * @param spin how fast they turn, from 0 to 1
   */
  whirl(who: number | null, phase: Whirl | null, spin: number, pos: Spot | null = null) {
    let t = this.#turning.get(who);
    if (!phase) {
      if (t) { this.#fade(t.now, 0.1); this.#turning.delete(who); }
      return;
    }
    if (!this.#ready('whirl')) return;
    if (t?.phase !== phase) {
      const { lasts } = WHIRL[phase];
      this.#fade(t?.now);
      t = { phase, now: this.#start(this.#whirls[phase], (phase === 'up' ? spin : 1 - spin) * lasts) };
      this.#turning.set(who, t);
    }
    if (!t.now) return;
    const { near, side } = pos ? this.#from(pos, 45) : { near: 1, side: 0 }, now = this.ctx!.currentTime;
    t.now.g.gain.setTargetAtTime(WHIRL[phase].vol * near, now, 0.03);
    t.now.p.pan.setTargetAtTime(side, now, 0.03);
  }

  #hiss(out: AudioNode, { t = 0, dur = 0.2, vol = 1, type = 'lowpass', from = 4000, to = 300, q = 0.7 }: Hiss) {
    const ctx = this.ctx!, now = ctx.currentTime + t;
    const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(from, now); f.frequency.exponentialRampToValueAtTime(to, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    s.connect(f).connect(g).connect(out);
    s.start(now, Math.random()); s.stop(now + dur + 0.02);
  }

  #tone(out: AudioNode, { t = 0, dur = 0.2, vol = 1, type = 'sine', from = 200, to = 60, attack = 0.003 }: Tone) {
    const ctx = this.ctx!, now = ctx.currentTime + t;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(from, now); o.frequency.exponentialRampToValueAtTime(to, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(vol, now + attack);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    o.connect(g).connect(out);
    o.start(now); o.stop(now + dur + 0.02);
    return o;
  }

  /** Whether a sound may play now. Everything that makes one asks this first, or for ctx itself. */
  #ready(key: string, gap = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    if (gap && this.ctx.currentTime - (this.last[key] ?? -9) < gap) return false;
    this.last[key] = this.ctx.currentTime;
    return true;
  }

  /**
   * @param pos where a teammate fired; null for the player's own gun
   * @param two shells at once: louder and deeper
   */
  shot(kind: GunKind, pos: Spot | null = null, two = false) {
    if (!this.#ready(pos ? 'theirs' : 'shot', pos ? 0.03 : 0)) return;
    const takes = this.shots[kind], loud = two ? 1.3 : 1, deep = two ? 0.8 : 1, { rate } = costOf(kind, two);
    if (takes?.length) {
      let i = Math.floor(Math.random() * takes.length); // never the same take twice in a row
      if (takes.length > 1 && i === this.lastTake) i = (i + 1) % takes.length;
      this.lastTake = i;
      const s = this.ctx!.createBufferSource();
      s.buffer = takes[i];
      s.playbackRate.value = (0.96 + Math.random() * 0.08) * deep;
      const g = this.#out(pos, SHOT_VOLUME[kind] * loud, 75);
      s.connect(g);
      s.start();
      if (WEAPONS[kind].spins) { // only the last one rings out, or twenty of them would sound at once
        const whose = pos ? 'theirs' : 'mine';
        this.#quick[whose]?.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.05);
        this.#quick[whose] = g;
      }
      if (!pos) this.cycle(kind, rate);
      return;
    }
    const o = this.#out(pos, { pistol: 0.5, shotgun: 0.8, smg: 0.36, sniper: 0.85, rifle: 0.55, minigun: 0.34 }[kind] * loud, 75);
    const k = { pistol: [0.16, 5200, 190], shotgun: [0.38, 3400, 120], smg: [0.1, 6200, 230], sniper: [0.45, 4600, 150], rifle: [0.2, 4400, 160], minigun: [0.1, 4400, 150] }[kind];
    this.#hiss(o, { dur: k[0], vol: 1, from: k[1], to: 260 });
    this.#hiss(o, { dur: k[0] * 3.2, vol: 0.16, from: 900, to: 120 }); // echo off the buildings
    this.#tone(o, { dur: k[0] * 0.8, vol: 0.9, from: k[2] * deep, to: 42 * deep });
    if (!pos) this.cycle(kind, rate);
  }
  /** The player's own pump or bolt after a shot, or from later on in the motion, which takes `dur` seconds as a whole. */
  cycle(kind: GunKind, dur: number, from = 0) { this.#clicks(kind, CYCLE[kind]?.clicks ?? [], dur, from); }
  /** Noises of a motion that takes `dur` seconds. */
  #clicks(kind: GunKind, list: Click[], dur: number, from = 0) {
    if (!this.ctx) return;
    this.hush();
    for (const [at, hz, vol, part] of list) {
      if (at < from) continue;
      const t = (at - from) * dur, s = part && this.#play(part, null, HEAVY[kind] ?? 1, 0, t);
      if (s) this.#due.push([s, this.ctx.currentTime + t]); else this.click(t, hz, vol);
    }
  }
  /** Calls off what is still to come of a reload that was broken off. What already sounds rings out. */
  hush() {
    for (const [s, t] of this.#due) if (t > this.ctx!.currentTime) s.stop();
    this.#due = [];
  }
  /** A blow with the knife through the air. The player's own stab is heard once the hand goes forward. */
  whoosh(blow: Blow, pos: Spot | null = null) {
    if (!this.#ready(pos ? 'their knife' : 'knife', 0.05)) return;
    const t = pos ? 0 : KNIFE[blow].lands * 0.6;
    if (this.#play('knife', pos, blow === 'stab' ? 0.84 : 1.05, 18, t)) return;
    const o = this.#out(pos, blow === 'stab' ? 0.34 : 0.24, 18);
    if (blow === 'stab') this.#hiss(o, { t, dur: 0.24, type: 'bandpass', from: 600, to: 2200, q: 1.1 });
    else this.#hiss(o, { t, dur: 0.13, type: 'bandpass', from: 1500, to: 4200, q: 1.4 });
  }
  /** The pin of a grenade comes out: a scrape, and the ring rings. */
  pin() {
    if (!this.#ready('pin')) return;
    this.click(0, 3200, 0.22);
    this.click(0.05, 4600, 0.16);
    this.#tone(this.#out(null, 0.05), { t: 0.04, dur: 0.22, type: 'triangle', from: 3900, to: 3600 });
  }
  /** It leaves the hand. */
  toss() { if (this.#ready('toss')) this.#hiss(this.#out(null, 0.24), { dur: 0.22, type: 'bandpass', from: 500, to: 1700, q: 1.2 }); }
  /** The second trigger of a gun. @param pos where a teammate pulled it; leave out for the player's own */
  second(kind: SecondaryKind, pos: Spot | null = null) {
    if (!this.#ready(pos ? 'their second' : 'second', pos ? 0.03 : 0)) return;
    const o = this.#out(pos, 0.7, 60);
    switch (kind) {
      case 'launcher': // a hollow thump, and the breech closing on the next round
        this.#tone(o, { dur: 0.22, from: 240, to: 58 });
        this.#hiss(o, { dur: 0.16, vol: 0.7, from: 1500, to: 180 });
        this.#hiss(o, { t: 0.03, dur: 0.4, vol: 0.12, type: 'bandpass', from: 700, to: 1900, q: 1.2 });
        if (!pos) { this.click(0.42, 1100, 0.2); this.click(0.56, 1800, 0.2); }
    }
  }
  boom(pos: Spot) {
    if (!this.#ready('boom', 0.04)) return;
    const take = this.shots.grenade?.[0], o = this.#out(pos, SHOT_VOLUME.grenade, 120);
    if (!take) { this.#tone(o, { dur: 0.9, from: 120, to: 24 }); this.#hiss(o, { dur: 1.1, from: 2600, to: 70 }); return; }
    const s = this.ctx!.createBufferSource();
    s.buffer = take;
    s.playbackRate.value = 0.94 + Math.random() * 0.12;
    s.connect(o);
    s.start();
  }
  click(t = 0, hz = 2200, vol = 0.16) {
    if (!this.ctx) return;
    this.#hiss(this.#out(null, vol), { t, dur: 0.05, type: 'bandpass', from: hz, to: hz * 0.6, q: 3 });
  }
  reload(kind: GunKind) {
    if (this.#ready('reload')) this.#clicks(kind, RELOAD[kind].clicks, WEAPONS[kind].reload);
  }
  hit(head: boolean, knife = false) {
    if (!this.#ready('hit', 0.03) || this.#play(knife ? 'stab' : head ? 'head' : 'hit', null, 1, 30, head && !knife ? 0.05 : 0)) return; // a moment later, or the shot would drown it
    const o = this.#out(null, head ? 0.25 : 0.14);
    this.#hiss(o, { dur: 0.07, from: 1800, to: 300 });
    if (head) this.#tone(o, { dur: 0.09, type: 'triangle', from: 1500, to: 900, vol: 0.6 });
  }
  step(run: boolean) {
    if (!this.#ready('step', 0.12) || this.#play('step', null, 0.94 + Math.random() * 0.12, 30, 0, run ? 1.5 : 1)) return;
    this.#hiss(this.#out(null, run ? 0.075 : 0.045), { dur: 0.09, from: 900 + Math.random() * 400, to: 180 });
  }
  hurt() {
    if (!this.#ready('hurt', 0.2)) return;
    if (this.#ready('pain', 1.1)) this.#play('pain'); // not at every blow, or a horde would make one long moan
    if (this.#play('blow')) return;
    const o = this.#out(null, 0.4);
    this.#tone(o, { dur: 0.24, type: 'sawtooth', from: 210, to: 95, vol: 0.4 });
    this.#hiss(o, { dur: 0.16, from: 1200, to: 200, vol: 0.7 });
  }
  /** Starts a recording after `t` seconds, never the same take twice in a row. Nothing if there is none. */
  #play(voice: Voice, pos: Spot | null = null, rate = 1, reach = 30, t = 0, vol = 1) {
    const takes = this.voices[voice];
    if (!takes) return;
    const s = this.ctx!.createBufferSource();
    const last = this.#last[voice] ?? 0, take = takes.length > 1 ? (last + 1 + Math.floor(Math.random() * (takes.length - 1))) % takes.length : 0;
    this.#last[voice] = take;
    s.buffer = takes[take];
    s.playbackRate.value = rate * (pos ? 0.92 + Math.random() * 0.16 : 0.97 + Math.random() * 0.06);
    s.connect(this.#out(pos, VOICE_VOLUME[voice] * vol, reach));
    s.start(this.ctx!.currentTime + t);
    return s;
  }
  /** One of the noises a zombie makes as it moves. */
  move(kind: Moving, pos: Spot) {
    const [reach, gap] = MOVING[kind];
    if (Math.hypot(pos.x - this.lx, pos.z - this.lz) > reach * 0.9 || !this.#ready(kind, gap)) return;
    this.#play(kind, pos, 1, reach, 0, 0.75 + Math.random() * 0.4);
  }
  /** Both fists of a brute on the ground. */
  fists(pos: Spot) { if (this.#ready('fists', 0.1) && !this.#play('fists', pos, 1, 45)) this.slam(pos); }
  /** Plays the voice of a zombie, or says that there is none. @param must be heard even when many others are */
  #cry(voice: Voice, pos: Spot, must = false, reach = 30) {
    if (!must && this.voices[voice] && this.#talking >= CROWD) return true;
    const s = this.#play(voice, pos, 1, reach);
    if (!s) return false;
    s.onended = () => { this.#talking--; };
    this.#talking++;
    return true;
  }
  groan(type: ZombieType, pos: Spot, dying = false) {
    if (!this.#ready('groan', dying ? 0.05 : 0.35)) return;
    const boss = type === 'brute' || type === 'bull';
    if (this.#cry(dying ? (boss ? 'bossDeath' : 'death') : type, pos, dying && boss, boss ? 45 : 30)) return;
    const ctx = this.ctx!;
    const base = { walker: 95, runner: 210, bloater: 52, flyer: 330, brute: 42, bull: 58 }[type] * (0.85 + Math.random() * 0.3);
    const dur = dying ? 0.6 : 0.9 + Math.random() * 0.6;
    const out = this.#out(pos, type === 'brute' || type === 'bull' ? 0.9 : type === 'bloater' ? 0.65 : 0.4);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = type === 'flyer' ? 1700 : type === 'runner' ? 1100 : 480; f1.Q.value = 2.2;
    f1.connect(out);
    for (const det of [1, 1.017]) {
      const o = this.#tone(f1, { dur, type: 'sawtooth', from: base * det * (dying ? 1.5 : 1), to: base * det * 0.62, vol: 0.5, attack: dying ? 0.02 : 0.18 });
      const wob = ctx.createOscillator(), wg = ctx.createGain();
      wob.frequency.value = 17 + Math.random() * 12; wg.gain.value = base * 0.13;
      wob.connect(wg).connect(o.frequency); wob.start(); wob.stop(ctx.currentTime + dur);
    }
  }
  shriek(pos: Spot, type?: ZombieType) {
    if (!this.#ready('shriek', 0.15)) return;
    if (this.#cry(type === 'flyer' ? 'swoop' : 'leap', pos, true)) return; // the warning to step aside
    const o = this.#out(pos, 0.3);
    this.#tone(o, { dur: 0.45, type: 'sawtooth', from: 1300, to: 420, vol: 0.4, attack: 0.03 });
    this.#hiss(o, { dur: 0.4, type: 'bandpass', from: 3200, to: 1200, q: 2, vol: 0.8 });
  }
  swipe(pos: Spot) { if (this.#ready('swipe', 0.08) && !this.#play('swipe', pos, 1, 14)) this.#hiss(this.#out(pos, 0.3, 14), { dur: 0.16, type: 'bandpass', from: 900, to: 2600, q: 1.2 }); }
  spit(pos: Spot) {
    if (!this.#ready('spit')) return;
    if (this.#cry('spit', pos, true)) return;
    const o = this.#out(pos, 0.6);
    this.#hiss(o, { dur: 0.35, type: 'bandpass', from: 500, to: 1600, q: 2 });
    this.#tone(o, { dur: 0.35, type: 'sawtooth', from: 85, to: 45, vol: 0.4 });
  }
  splash(pos: Spot) { if (this.#ready('splash', 0.05) && !this.#play('splash', pos)) this.#hiss(this.#out(pos, 0.5), { dur: 0.6, from: 2600, to: 350 }); }
  slam(pos: Spot) {
    if (!this.#ready('slam') || this.#play('slam', pos)) return;
    const o = this.#out(pos, 1);
    this.#tone(o, { dur: 0.6, from: 110, to: 26 });
    this.#hiss(o, { dur: 0.5, from: 1200, to: 90, vol: 0.8 });
  }
  /** A brute strains as it hits. */
  punch(pos: Spot) { if (this.#ready('punch', 0.2)) this.#cry('punch', pos, true, 40); }
  /** A boss, heard across the whole map. */
  roar(pos: Spot, type: ZombieType) {
    if (!this.#ready('roar', 0.4)) return;
    if (this.#cry(type === 'bull' ? 'beast' : 'gorilla', pos, true, 90)) return;
    const o = this.#out(pos, 1, 90);
    for (const [hz, v] of [[92, 0.7], [137, 0.45], [61, 0.7]]) this.#tone(o, { dur: 1.5, type: 'sawtooth', from: hz * 1.35, to: hz * 0.6, vol: v * 0.5, attack: 0.16 });
    this.#hiss(o, { dur: 1.4, type: 'bandpass', from: 900, to: 260, q: 1.4, vol: 1 });
  }
  /** A bull before it charges: a snort, then a bellow that rises for as long as it paws the ground. */
  bellow(pos: Spot) {
    if (!this.#ready('bellow', 0.4)) return;
    if (this.#cry('beast', pos, true, 70)) return;
    const o = this.#out(pos, 1, 70);
    for (const t of [0, 0.42]) this.#hiss(o, { t, dur: 0.3, type: 'bandpass', from: 1400, to: 380, q: 1.1, vol: 0.9 });
    for (const [hz, v] of [[58, 0.6], [87, 0.4], [118, 0.25]]) this.#tone(o, { t: 0.7, dur: 1.4, type: 'sawtooth', from: hz * 0.8, to: hz * 1.7, vol: v * 0.6, attack: 0.5 });
  }
  crash(pos: Spot) {
    if (!this.#ready('crash', 0.05) || this.#play('crash', pos, 1, 45)) return;
    const o = this.#out(pos, 0.9, 45);
    this.#hiss(o, { dur: 0.45, from: 2400, to: 160 });
    this.#tone(o, { dur: 0.3, from: 130, to: 38, vol: 0.8 });
  }
  /** A football that is kicked or bounces, at so many m/s. */
  ball(pos: Spot, speed: number) {
    if (!this.#ready('ball', 0.05)) return;
    const o = this.#out(pos, 0.12 + Math.min(speed, 16) * 0.03, 25);
    this.#tone(o, { dur: 0.13, from: 210, to: 78, vol: 0.9 });
    this.#hiss(o, { dur: 0.05, from: 1500, to: 300, vol: 0.45 });
  }
  /** The net, then a whistle. */
  goal(pos: Spot) {
    if (!this.#ready('goal', 0.5)) return;
    const o = this.#out(pos, 0.4, 40);
    this.#hiss(o, { dur: 0.3, type: 'bandpass', from: 2600, to: 900, q: 1, vol: 0.8 });
    for (const [t, dur] of [[0.25, 0.14], [0.46, 0.5]]) for (const hz of [2350, 2410]) this.#tone(o, { t, dur, type: 'triangle', from: hz, to: hz * 0.985, vol: 0.22, attack: 0.02 });
  }
  pickup(what: 'ammo' | 'med' | 'gear') { if (this.#ready('pickup') && !this.#play(what)) [520, 780].forEach((hz, i) => this.#tone(this.#out(null, 0.12), { t: i * 0.08, dur: 0.16, type: 'triangle', from: hz, to: hz })); }
  /** A squelch, as a radio opens. */
  radio() {
    if (!this.#ready('radio', 1)) return;
    const o = this.#out(null, 0.1), hz = 1500 + Math.random() * 500;
    this.#hiss(o, { dur: 0.22 + Math.random() * 0.12, type: 'bandpass', from: hz, to: hz * 1.2, q: 1.5 });
    this.#tone(o, { t: 0.2, dur: 0.07, type: 'square', from: 980, to: 940, vol: 0.25 });
  }
  /** All lamps go out, or come back. */
  power(on: boolean) {
    if (!this.#ready('power', 0.5)) return;
    const o = this.#out(null, 0.22);
    if (!on) { this.#tone(o, { dur: 1.6, type: 'sawtooth', from: 118, to: 24, vol: 0.5 }); this.#hiss(o, { dur: 0.12, from: 5000, to: 700, vol: 0.7 }); return; }
    for (const [t, vol] of [[0, 0.5], [0.24 + Math.random() * 0.1, 0.4], [0.7 + Math.random() * 0.2, 0.7]]) this.#hiss(o, { t, dur: 0.07, type: 'bandpass', from: 3200, to: 1400, q: 2, vol });
    this.#tone(o, { t: 0.7, dur: 1.6, type: 'triangle', from: 42, to: 119, vol: 0.7, attack: 0.3 });
  }
  /** A fuse taken up or pushed into its place. */
  fuse() {
    if (!this.#ready('fuse', 0.1)) return;
    const o = this.#out(null, 0.2);
    [0, 0.09].forEach((t) => this.#hiss(o, { t, dur: 0.05, type: 'bandpass', from: 2600 + Math.random() * 900, to: 1500, q: 4 }));
    this.#tone(o, { t: 0.05, dur: 0.5, type: 'triangle', from: 660, to: 655, vol: 0.4 });
    this.#tone(o, { t: 0.17, dur: 0.6, type: 'triangle', from: 990, to: 985, vol: 0.35 });
  }
  /** Something in a flat is opened: a drawer slides, a door creaks, a fridge comes off its seal. */
  drawer(kind: string, pos: Spot) {
    if (!this.#ready('drawer')) return;
    const o = this.#out(pos, 0.34, 14), k = 0.85 + Math.random() * 0.3;
    if (kind === 'fridge') { this.#hiss(o, { dur: 0.12, from: 900 * k, to: 200 }); [0.1, 0.17, 0.27].forEach((t) => this.#tone(o, { t: t + Math.random() * 0.03, dur: 0.09, type: 'triangle', from: 2300 * k + Math.random() * 700, to: 2200, vol: 0.1 })); return; }
    if (['rack', 'drawers', 'nightstand', 'dresser'].includes(kind)) { this.#hiss(o, { dur: 0.3, type: 'bandpass', from: 500 * k, to: 1100 * k, q: 1.2, vol: 0.8 }); this.#tone(o, { t: 0.27, dur: 0.1, from: 170 * k, to: 80, vol: 0.7 }); return; }
    this.#hiss(o, { dur: 0.05, type: 'bandpass', from: 1900, to: 900, q: 3 });
    this.#tone(o, { t: 0.05, dur: 0.42, type: 'sawtooth', from: 330 * k, to: 520 * k, vol: 0.07, attack: 0.1 });
    this.#hiss(o, { t: 0.05, dur: 0.4, type: 'bandpass', from: 700 * k, to: 1300 * k, q: 5, vol: 0.5 });
  }
  /** The door of a flat: it creaks open, falls into its lock, gives way for good, or rattles because it is locked. */
  door(what: 'shut' | 'open' | 'broken' | 'locked', pos: Spot) {
    if (!this.#ready(`door ${what}`, 0.08)) return;
    const k = 0.85 + Math.random() * 0.3, o = this.#out(pos, what === 'broken' ? 0.5 : 0.3, what === 'broken' ? 32 : 16);
    if (what === 'broken') { // wood splits, then the leaf lands
      for (let i = 0; i < 5; i++) this.#hiss(o, { t: i * 0.035 + Math.random() * 0.03, dur: 0.05 + Math.random() * 0.05, type: 'bandpass', from: (2400 - i * 280) * k, to: 600, q: 2.2, vol: 0.8 });
      this.#tone(o, { t: 0.02, dur: 0.16, from: 180 * k, to: 70, vol: 0.7 });
      this.#tone(o, { t: 0.42, dur: 0.26, from: 125 * k, to: 38 }); this.#hiss(o, { t: 0.42, dur: 0.22, from: 1500, to: 160, vol: 0.8 });
      return;
    }
    if (what === 'locked') { for (const t of [0, 0.09, 0.2]) { this.#hiss(o, { t, dur: 0.035, type: 'bandpass', from: 2500 * k, to: 1700, q: 4, vol: 0.7 }); this.#tone(o, { t, dur: 0.05, type: 'triangle', from: 420 * k, to: 240, vol: 0.25 }); } return; }
    const at = what === 'open' ? 0 : 0.2;
    if (what === 'open') { this.#hiss(o, { dur: 0.03, type: 'bandpass', from: 2600 * k, to: 1500, q: 4, vol: 0.8 }); this.#tone(o, { t: 0.02, dur: 0.05, type: 'triangle', from: 900 * k, to: 500, vol: 0.2 }); }
    this.#hiss(o, { t: 0.05, dur: 0.38, type: 'bandpass', from: 620 * k, to: 1150 * k, q: 6, vol: 0.45 });
    this.#tone(o, { t: 0.06, dur: 0.34, type: 'sawtooth', from: 260 * k, to: 410 * k, vol: 0.05, attack: 0.1 });
    if (at) { this.#tone(o, { t: at, dur: 0.12, from: 150 * k, to: 60, vol: 0.9 }); this.#hiss(o, { t: at, dur: 0.07, from: 1700, to: 300, vol: 0.7 }); this.#hiss(o, { t: at + 0.05, dur: 0.03, type: 'bandpass', from: 2800, to: 1900, q: 5, vol: 0.5 }); }
  }
  /** Someone beats on a door from the other side, or from this one. @param harm how near it is to giving way, from 0 to 1 */
  knock(pos: Spot, harm: number) {
    if (!this.#ready('knock', 0.09)) return;
    const k = 0.85 + Math.random() * 0.3, o = this.#out(pos, 0.36, 24);
    this.#tone(o, { dur: 0.13, from: 135 * k, to: 55, vol: 0.95 });
    this.#hiss(o, { dur: 0.06, from: 900 * k, to: 180, vol: 0.7 });
    this.#hiss(o, { t: 0.03, dur: 0.1, type: 'bandpass', from: 1500 * k, to: 1100, q: 7, vol: 0.2 + 0.3 * harm }); // hinges
    if (harm > 0.5) this.#hiss(o, { t: 0.01, dur: 0.05, type: 'bandpass', from: 2600 * k, to: 900, q: 2, vol: 0.6 * harm });
  }
  /** Struck steel: partials that are not in tune with each other, which ring on. */
  #metal(out: AudioNode, t: number, hz: number, dur: number, vol: number) {
    for (const [n, v] of [[1, 1], [2.76, 0.6], [5.4, 0.35], [8.9, 0.2]]) this.#tone(out, { t, dur: dur / Math.sqrt(n), type: 'triangle', from: hz * n, to: hz * n * 0.985, vol: vol * v });
    this.#hiss(out, { t, dur: 0.05, type: 'bandpass', from: 3200, to: 1800, q: 2, vol });
  }
  /** The gate of an entrance: it squeals open, clangs shut, or is wrenched off its lock. */
  gate(what: 'shut' | 'open' | 'broken', pos: Spot) {
    if (!this.#ready(`gate ${what}`, 0.08)) return;
    const k = 0.9 + Math.random() * 0.2, broken = what === 'broken', o = this.#out(pos, broken ? 0.6 : 0.32, broken ? 45 : 20);
    if (broken) {
      for (let i = 0; i < 5; i++) this.#metal(o, i * 0.07 + Math.random() * 0.04, (190 + Math.random() * 260) * k, 1.1, 0.5);
      this.#tone(o, { dur: 0.35, from: 130 * k, to: 35 });
      this.#hiss(o, { dur: 0.5, type: 'bandpass', from: 2600, to: 500, q: 3, vol: 0.8 });
      return;
    }
    this.#tone(o, { dur: 0.35, type: 'sawtooth', from: 620 * k, to: 880 * k, vol: 0.06, attack: 0.08 });
    if (what === 'shut') this.#metal(o, 0.3, 240 * k, 0.7, 0.55);
  }
  /** Something beats on the gate. @param harm how near it is to giving way, from 0 to 1 */
  clang(pos: Spot, harm: number) {
    if (!this.#ready('clang', 0.09)) return;
    const k = 0.85 + Math.random() * 0.3, o = this.#out(pos, 0.4, 35);
    this.#metal(o, 0, (230 - 60 * harm) * k, 0.55, 0.5);
    this.#tone(o, { dur: 0.12, from: 120 * k, to: 55, vol: 0.7 });
  }
  /** Landing hard, harder the more it hurts. */
  fell(hurt: number) {
    if (!this.#ready('fell', 0.2)) return;
    const k = Math.min(1, hurt / 80);
    if (this.#play(k > 0.4 ? 'crashed' : 'fell', null, 1, 30, 0, 0.8 + 0.3 * k)) { this.#ready('pain'); return; } // one groans in it already
    const o = this.#out(null, 0.25 + 0.2 * k);
    this.#tone(o, { dur: 0.28, from: 120 - 30 * k, to: 34 });
    this.#hiss(o, { dur: 0.16 + 0.1 * k, from: 1300 + Math.random() * 500, to: 180, vol: 0.8 });
    if (k > 0.35) this.#hiss(o, { t: 0.03, dur: 0.05, type: 'bandpass', from: 1700, to: 800, q: 4 });
  }
  /** Diógenes at work. */
  wrench(pos: Spot) {
    if (!this.#ready('wrench', 0.3)) return;
    const o = this.#out(pos, 0.2, 24), k = 0.8 + Math.random() * 0.5, n = 1 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) { this.#hiss(o, { t: i * 0.085, dur: 0.035, type: 'bandpass', from: 3000 * k, to: 1800, q: 5 }); this.#tone(o, { t: i * 0.085, dur: 0.12, type: 'triangle', from: 1250 * k, to: 1180 * k, vol: 0.14 }); }
  }
  spark(pos: Spot) { if (this.#ready('spark', 0.15)) this.#hiss(this.#out(pos, 0.16, 26), { dur: 0.08 + Math.random() * 0.14, type: 'highpass', from: 2600 + Math.random() * 2000, to: 5200, q: 2 }); }
  title(kind: Title) {
    if (!this.#ready(`title ${kind}`, 2) || this.#play(kind)) return;
    if (kind !== 'wave' && kind !== 'won' && kind !== 'bossTitle') return;
    const o = this.#out(null, 0.3), start = kind !== 'won';
    (start ? [98, 98, 73.4] : [196, 247, 294]).forEach((hz, i) => this.#tone(o, { t: i * (start ? 0.28 : 0.14), dur: start ? 0.7 : 0.5, type: start ? 'sawtooth' : 'triangle', from: hz, to: hz * 0.98, vol: 0.4, attack: 0.02 }));
  }
}
