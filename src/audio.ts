import musicUrl from './sons/trilha.mp3?url';
import type { ZombieType } from './sim/types.ts';
import { CYCLE, RELOAD, type Click } from './reload.ts';
import { KNIFE, WEAPONS, type Blow, type GunKind } from './sim/weapons.ts';

// Gunshots are recordings, one file per shot; everything else is synthesised.
const files = import.meta.glob<string>('./sons/*.wav', { eager: true, query: '?url', import: 'default' });
const urls = (name: string) => Object.keys(files).filter((f) => f.startsWith(`./sons/${name}`)).map((f) => files[f]);
/** What there are recordings of. */
type Loud = GunKind | 'grenade';
const SHOTS: Record<Loud, string[]> = { pistol: urls('pistola'), shotgun: urls('shotgun'), smg: urls('sub'), sniper: urls('sniper'), grenade: urls('granada') };
const SHOT_VOLUME = { pistol: 0.6, shotgun: 0.95, smg: 0.42, sniper: 0.95, grenade: 1.1 };
const MUSIC = { menu: 0.4, game: 0.17 }; // quieter while playing, so that zombies can be heard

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
    this.#ambience();
    this.#music();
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
    this.trackGain.gain.setTargetAtTime((this.inGame ? MUSIC.game : MUSIC.menu) * this.musicVolume, this.ctx.currentTime, fade);
    if (this.stopped || document.hidden) this.track.pause();
    else this.track.play().catch(() => {}); // refused until the first click
  }
  setMusicVolume(v: number) { this.musicVolume = v; this.#playMusic(0.03); }
  /** Music level for the menus or for a game. */
  scene(inGame: boolean) { this.inGame = inGame; this.#playMusic(); }

  setVolume(v: number) { this.volume = v; if (this.ctx) this.master.gain.value = v; }
  setListener(pos: Spot, yaw: number) { this.lx = pos.x; this.lz = pos.z; this.yaw = yaw; }
  pause(p: boolean) { this.stopped = p; if (p) this.ctx?.suspend(); else this.ctx?.resume(); this.#playMusic(); }

  #ambience() {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = ctx.createGain(); g.gain.value = 0.05;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.09; lg.gain.value = 130;
    lfo.connect(lg).connect(f.frequency);
    src.connect(f).connect(g).connect(this.master);
    src.start(); lfo.start();
    for (const [hz, v] of [[41, 0.05], [61.7, 0.022]]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = hz; og.gain.value = v;
      o.connect(og).connect(this.master); o.start();
    }
  }

  /** Output node with distance attenuation and stereo placement. */
  #out(pos: Spot | null, vol: number, reach = 30) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    if (!pos) { g.gain.value = vol; g.connect(this.master); return g; }
    const dx = pos.x - this.lx, dz = pos.z - this.lz, d = Math.hypot(dx, dz);
    g.gain.value = vol * Math.max(0, 1 - d / reach) ** 1.6;
    const p = ctx.createStereoPanner();
    // Listener's right-hand side is (cos yaw, -sin yaw).
    p.pan.value = d < 0.5 ? 0 : Math.max(-0.85, Math.min(0.85, (dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw)) / d));
    g.connect(p).connect(this.master);
    return g;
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

  /** @param pos where a teammate fired; leave out for the player's own gun */
  shot(kind: GunKind, pos: Spot | null = null) {
    if (!this.#ready(pos ? 'theirs' : 'shot', pos ? 0.03 : 0)) return;
    const takes = this.shots[kind];
    if (takes?.length) {
      let i = Math.floor(Math.random() * takes.length); // never the same take twice in a row
      if (takes.length > 1 && i === this.lastTake) i = (i + 1) % takes.length;
      this.lastTake = i;
      const s = this.ctx!.createBufferSource();
      s.buffer = takes[i];
      s.playbackRate.value = 0.96 + Math.random() * 0.08;
      s.connect(this.#out(pos, SHOT_VOLUME[kind], 75));
      s.start();
      if (!pos) this.cycle(kind);
      return;
    }
    const o = this.#out(pos, { pistol: 0.5, shotgun: 0.8, smg: 0.36, sniper: 0.85 }[kind], 75);
    const k = { pistol: [0.16, 5200, 190], shotgun: [0.38, 3400, 120], smg: [0.1, 6200, 230], sniper: [0.45, 4600, 150] }[kind];
    this.#hiss(o, { dur: k[0], vol: 1, from: k[1], to: 260 });
    this.#hiss(o, { dur: k[0] * 3.2, vol: 0.16, from: 900, to: 120 }); // echo off the buildings
    this.#tone(o, { dur: k[0] * 0.8, vol: 0.9, from: k[2], to: 42 });
    if (!pos) this.cycle(kind);
  }
  /** The player's own pump or bolt after a shot, or from later on in the motion. */
  cycle(kind: GunKind, from = 0) { this.#clicks(CYCLE[kind]?.clicks ?? [], WEAPONS[kind].rate, from); }
  /** Noises of a motion that takes `dur` seconds. */
  #clicks(list: Click[], dur: number, from = 0) { for (const [at, hz, vol] of list) if (at >= from) this.click((at - from) * dur, hz, vol); }
  /** A blow with the knife through the air. The player's own stab is heard once the hand goes forward. */
  whoosh(blow: Blow, pos: Spot | null = null) {
    if (!this.#ready(pos ? 'their knife' : 'knife', 0.05)) return;
    const o = this.#out(pos, blow === 'stab' ? 0.34 : 0.24, 18), t = pos ? 0 : KNIFE[blow].lands * 0.6;
    if (blow === 'stab') this.#hiss(o, { t, dur: 0.24, type: 'bandpass', from: 600, to: 2200, q: 1.1 });
    else this.#hiss(o, { t, dur: 0.13, type: 'bandpass', from: 1500, to: 4200, q: 1.4 });
  }
  toss() { if (this.#ready('toss')) { this.click(0, 3200, 0.2); this.#hiss(this.#out(null, 0.2), { t: 0.06, dur: 0.22, type: 'bandpass', from: 500, to: 1700, q: 1.2 }); } }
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
    if (this.#ready('reload')) this.#clicks(RELOAD[kind].clicks, WEAPONS[kind].reload);
  }
  hit(head: boolean) {
    if (!this.#ready('hit', 0.03)) return;
    const o = this.#out(null, head ? 0.25 : 0.14);
    this.#hiss(o, { dur: 0.07, from: 1800, to: 300 });
    if (head) this.#tone(o, { dur: 0.09, type: 'triangle', from: 1500, to: 900, vol: 0.6 });
  }
  step(run: boolean) {
    if (!this.#ready('step', 0.12)) return;
    this.#hiss(this.#out(null, run ? 0.075 : 0.045), { dur: 0.09, from: 900 + Math.random() * 400, to: 180 });
  }
  hurt() {
    if (!this.#ready('hurt', 0.2)) return;
    const o = this.#out(null, 0.4);
    this.#tone(o, { dur: 0.24, type: 'sawtooth', from: 210, to: 95, vol: 0.4 });
    this.#hiss(o, { dur: 0.16, from: 1200, to: 200, vol: 0.7 });
  }
  groan(type: ZombieType, pos: Spot, dying = false) {
    if (!this.#ready('groan', dying ? 0.05 : 0.35)) return;
    const ctx = this.ctx!;
    const base = { walker: 95, runner: 210, bloater: 52, flyer: 330, brute: 42 }[type] * (0.85 + Math.random() * 0.3);
    const dur = dying ? 0.6 : 0.9 + Math.random() * 0.6;
    const out = this.#out(pos, type === 'brute' ? 0.9 : type === 'bloater' ? 0.65 : 0.4);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = type === 'flyer' ? 1700 : type === 'runner' ? 1100 : 480; f1.Q.value = 2.2;
    f1.connect(out);
    for (const det of [1, 1.017]) {
      const o = this.#tone(f1, { dur, type: 'sawtooth', from: base * det * (dying ? 1.5 : 1), to: base * det * 0.62, vol: 0.5, attack: dying ? 0.02 : 0.18 });
      const wob = ctx.createOscillator(), wg = ctx.createGain();
      wob.frequency.value = 17 + Math.random() * 12; wg.gain.value = base * 0.13;
      wob.connect(wg).connect(o.frequency); wob.start(); wob.stop(ctx.currentTime + dur);
    }
  }
  shriek(pos: Spot) {
    if (!this.#ready('shriek', 0.15)) return;
    const o = this.#out(pos, 0.3);
    this.#tone(o, { dur: 0.45, type: 'sawtooth', from: 1300, to: 420, vol: 0.4, attack: 0.03 });
    this.#hiss(o, { dur: 0.4, type: 'bandpass', from: 3200, to: 1200, q: 2, vol: 0.8 });
  }
  swipe(pos: Spot) { if (this.#ready('swipe', 0.08)) this.#hiss(this.#out(pos, 0.3, 14), { dur: 0.16, type: 'bandpass', from: 900, to: 2600, q: 1.2 }); }
  spit(pos: Spot) {
    if (!this.#ready('spit')) return;
    const o = this.#out(pos, 0.6);
    this.#hiss(o, { dur: 0.35, type: 'bandpass', from: 500, to: 1600, q: 2 });
    this.#tone(o, { dur: 0.35, type: 'sawtooth', from: 85, to: 45, vol: 0.4 });
  }
  splash(pos: Spot) { if (this.#ready('splash', 0.05)) this.#hiss(this.#out(pos, 0.5), { dur: 0.6, from: 2600, to: 350 }); }
  slam(pos: Spot) {
    if (!this.#ready('slam')) return;
    const o = this.#out(pos, 1);
    this.#tone(o, { dur: 0.6, from: 110, to: 26 });
    this.#hiss(o, { dur: 0.5, from: 1200, to: 90, vol: 0.8 });
  }
  /** A brute, heard across the whole map. */
  roar(pos: Spot) {
    if (!this.#ready('roar', 0.4)) return;
    const o = this.#out(pos, 1, 90);
    for (const [hz, v] of [[92, 0.7], [137, 0.45], [61, 0.7]]) this.#tone(o, { dur: 1.5, type: 'sawtooth', from: hz * 1.35, to: hz * 0.6, vol: v * 0.5, attack: 0.16 });
    this.#hiss(o, { dur: 1.4, type: 'bandpass', from: 900, to: 260, q: 1.4, vol: 1 });
  }
  crash(pos: Spot) {
    if (!this.#ready('crash', 0.05)) return;
    const o = this.#out(pos, 0.9, 45);
    this.#hiss(o, { dur: 0.45, from: 2400, to: 160 });
    this.#tone(o, { dur: 0.3, from: 130, to: 38, vol: 0.8 });
  }
  pickup() { if (this.#ready('pickup')) [520, 780].forEach((hz, i) => this.#tone(this.#out(null, 0.12), { t: i * 0.08, dur: 0.16, type: 'triangle', from: hz, to: hz })); }
  wave(start: boolean) {
    if (!this.#ready('wave')) return;
    const o = this.#out(null, 0.3);
    (start ? [98, 98, 73.4] : [196, 247, 294]).forEach((hz, i) => this.#tone(o, { t: i * (start ? 0.28 : 0.14), dur: start ? 0.7 : 0.5, type: start ? 'sawtooth' : 'triangle', from: hz, to: hz * 0.98, vol: 0.4, attack: 0.02 }));
  }
}
