import * as THREE from 'three';
import { $, TOUCH } from './dom.ts';
import type { Glow } from './hall.ts';
import type { Game } from './main.ts';
import { makeSurvivor } from './survivor.ts';
import { LINES, PAIN, SPEECH, Speech, THANKS } from './speech.ts';
import { ball, box, madeOf, merge, pipe, sharedMaterial, tube } from './lowpoly.ts';
import { GATE, SITES } from './sim/building.ts';
import { COURT } from './sim/court.ts';
import { doorFor, lockedFor } from './sim/doors.ts';
import { FLAT_SITE, PER_STOREY, homeOf, innerDoor, isGate, isInner, numberOf, spotOf, type SpotKind } from './sim/flats.ts';
import { GENERATOR_AT, SPOT_AT, STORY, carries, inGloom, offerFor, onMission, powered, watching, type Offer, type Phase, type StoryState } from './sim/story.ts';
import { BOLT as STRIKE } from './sim/storm.ts';
import { angleTo, clamp, type Point, type Triple } from './sim/util.ts';

// The mission as it is seen and heard: Diógenes, the generator, the lightning, the fuses, what he says and what there is to do.
// All of it follows from the state that src/sim/story.ts keeps, here or on the server, and from how that changes.

const BLOCK = `Bloco ${SITES[FLAT_SITE].name}`;
const COLORS = ['#d8362b', '#2f7fd6', '#e3b322'];
const STAGES = ['É isso! Agora preciso de um minuto e meio. Segurem eles!', 'Estou quase na metade! Tem coisa inchada vindo aí!', 'Está tudo escuro! Fiquem perto, já estou terminando!'];
const DOWN = 'Ai! Caí! Alguém me levanta!', WAIT = 'Ei! Me espera! Sozinho eu não vou nesse escuro.';
const HURT = 0.8; // seconds he writhes after a blow
const NTH = ['térreo', 'primeiro andar', 'segundo andar', 'terceiro andar'];
/** What E does, as the prompt says it. */
const SEARCH: Record<SpotKind, string> = { rack: 'Abrir a gaveta do rack', shelf: 'Abrir a estante', drawers: 'Abrir a gaveta da cozinha', fridge: 'Abrir a geladeira', nightstand: 'Abrir o criado-mudo', wardrobe: 'Abrir o guarda-roupa', dresser: 'Abrir a cômoda', sink: 'Abrir o armário do banheiro', closet: 'Abrir o armário' };
const PLACE: Record<SpotKind, string> = { rack: 'na gaveta do rack', shelf: 'na estante', drawers: 'na gaveta da cozinha', fridge: 'na geladeira', nightstand: 'no criado-mudo', wardrobe: 'no guarda-roupa', dresser: 'na cômoda', sink: 'no armário do banheiro', closet: 'no armário' };
const describe = (o: Offer) => (o.do === 'talk' ? 'Falar com o Diógenes' : o.do === 'lift' ? 'Levantar o Diógenes' : o.do === 'give' ? 'Entregar o fusível' : o.do === 'restart' ? 'Reiniciar o gerador' : o.do === 'search' ? SEARCH[spotOf(o.n).kind] : 'Pegar o fusível');
/** The doors inside a flat, in the order of INNERS. */
const INNER_NAMES = ['quarto', 'quarto', 'banheiro'];
const listOf = (words: string[]) => words.join(', ').replace(/, ([^,]*)$/, ' e $1');

const made = (what: Parameters<typeof madeOf>[0], build: () => THREE.BufferGeometry[]) => { const m = new THREE.Mesh(madeOf(what, {}, () => merge(build())), sharedMaterial); m.castShadow = m.receiveShadow = true; return m; };
const glowing = (g: THREE.BufferGeometry, color: string, k: number) => new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }));

/** An old cartridge fuse with a band in its colour. */
function makeFuse(color: string) {
  const g = new THREE.Group();
  g.add(made('metal', () => [-1, 1].flatMap((s) => [tube(0.105, 0.105, 0.12, '#c9a34a', { p: [0, s * 0.24, 0], seg: 12 }), box(0.05, 0.12, 0.02, '#c9a34a', { p: [0, s * 0.34, 0] })])),
    made('tile', () => [tube(0.088, 0.088, 0.38, '#e6dfcf', { seg: 12 })]), glowing(new THREE.CylinderGeometry(0.093, 0.093, 0.16, 12), color, 1.6));
  return g;
}

/** The generator, long side along x and its panel towards z, around the middle of its foot. */
function makeGenerator() {
  const g = new THREE.Group(), slots = COLORS.map((c, i) => { const f = makeFuse(c); f.scale.setScalar(0.5); f.position.set(-0.82 + i * 0.28, 1.12, 0.67); f.visible = false; return f; });
  g.add(
    made('paint', () => [box(2.5, 1.25, 1.1, '#d59a1c', { p: [0, 1, 0] }), box(2.56, 0.12, 1.16, '#b98313', { p: [0, 1.66, 0] }), box(1.02, 0.86, 0.1, '#5c6268', { p: [-0.55, 1.05, 0.56] }), box(0.4, 0.3, 0.02, '#e8c21d', { p: [0.4, 1.35, 0.56] }), box(0.05, 0.16, 0.025, '#1b1b1b', { p: [0.4, 1.37, 0.565], r: [0, 0, 0.35] }), box(0.1, 0.03, 0.025, '#1b1b1b', { p: [0.4, 1.26, 0.565] })]),
    made('metal', () => [box(2.7, 0.14, 1.2, '#3a3e42', { p: [0, 0.34, 0] }), ...Array.from({ length: 9 }, (_, i) => box(0.04, 0.6, 1.13, '#2c2f33', { p: [0.62 + i * 0.065, 0.95, 0] })), tube(0.07, 0.07, 0.6, '#54595e', { p: [0.85, 1.98, -0.3], seg: 9 }), tube(0.1, 0.1, 0.03, '#3a3e42', { p: [0.87, 2.31, -0.3], r: [0, 0, 0.5], seg: 9 }), ...COLORS.map((_, i) => box(0.2, 0.46, 0.02, '#23272b', { p: [-0.82 + i * 0.28, 1.12, 0.615] }))]),
    made('rubber', () => [-0.75, 0.75].flatMap((x) => [-0.56, 0.56].map((z) => tube(0.3, 0.3, 0.16, '#1c1d1f', { p: [x, 0.3, z], r: [Math.PI / 2, 0, 0], seg: 12 })))),
    ...slots,
  );
  // Scorched where the lightning hit.
  const burnt = made('metal', () => [box(0.7, 0.012, 0.5, '#17150f', { p: [-0.6, 1.727, -0.1], r: [0, 0.5, 0] }), box(0.4, 0.014, 0.7, '#201c14', { p: [-0.35, 1.728, 0.05], r: [0, -0.3, 0] }), box(0.35, 0.4, 0.012, '#1c1912', { p: [-1.02, 1.45, 0.555], r: [0, 0, 0.3] })]);
  const button = glowing(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12), '#ff3a22', 1);
  button.rotation.x = Math.PI / 2; button.position.set(-0.12, 1.36, 0.62);
  burnt.visible = false;
  g.add(burnt, button);
  return { g, slots, burnt, button };
}

/** Diógenes: helmet, orange vest, grey moustache, a bandage around the bad leg and a lantern in his hand. */
function makeMan() {
  const { rig } = makeSurvivor(0), skin = '#8a5a3c', shirt = '#3d5a7d', hair = '#b9b4ad';
  rig.head.geometry = madeOf('flesh', { cloth: ['#15120f', hair], paint: ['#e8b41f', '#d9a516'] }, () => merge([
    box(0.23, 0.27, 0.25, skin, { p: [0, 0.165, 0], tx: 1.05 }), box(0.05, 0.05, 0.05, skin, { p: [0, 0.14, 0.14] }), ...[-0.055, 0.055].map((x) => box(0.032, 0.034, 0.02, '#15120f', { p: [x, 0.18, 0.125] })), box(0.17, 0.05, 0.05, hair, { p: [0, 0.095, 0.135] }), ...[-0.055, 0.055].map((x) => box(0.05, 0.015, 0.02, hair, { p: [x, 0.215, 0.13] })),
    ...[-1, 1].map((s) => box(0.03, 0.11, 0.16, hair, { p: [s * 0.115, 0.19, -0.03] })), box(0.29, 0.12, 0.31, '#e8b41f', { p: [0, 0.33, 0], tx: 0.7, tz: 0.7 }), box(0.31, 0.03, 0.38, '#d9a516', { p: [0, 0.275, 0.03] }),
  ]));
  rig.torso.geometry = madeOf('cloth', { flesh: [skin] }, () => merge([
    box(0.42, 0.34, 0.26, shirt, { p: [0, 0.4, 0], tx: 1.1 }), box(0.39, 0.27, 0.25, shirt, { p: [0, 0.13, 0] }), box(0.13, 0.1, 0.13, skin, { p: [0, 0.6, 0] }), box(0.45, 0.46, 0.285, '#e0621f', { p: [0, 0.31, 0] }),
    ...[-0.12, 0.12].map((x) => box(0.05, 0.45, 0.3, '#e9ecc0', { p: [x, 0.31, 0] })), box(0.46, 0.05, 0.3, '#e9ecc0', { p: [0, 0.2, 0] }),
  ]));
  rig.armL.geometry = rig.armR.geometry = madeOf('cloth', {}, () => box(0.135, 0.32, 0.145, shirt, { p: [0, -0.13, 0] }));
  rig.foreL.geometry = rig.foreR.geometry = madeOf('flesh', {}, () => merge([box(0.1, 0.24, 0.11, skin, { p: [0, -0.11, 0] }), box(0.09, 0.1, 0.1, skin, { p: [0, -0.27, 0] })]));
  rig.shinR.add(made('cloth', () => [box(0.155, 0.17, 0.175, '#e9e3d4', { p: [0, -0.08, 0] }), box(0.08, 0.06, 0.18, '#7a2a20', { p: [0.02, -0.07, 0] })]));
  const lantern = new THREE.Group();
  lantern.add(made('metal', () => [tube(0.07, 0.09, 0.05, '#4a4f54', { p: [0, -0.18, 0], seg: 8 }), tube(0.08, 0.045, 0.05, '#4a4f54', { p: [0, 0.03, 0], seg: 8 }), ...[0, 1, 2, 3].map((i) => box(0.012, 0.18, 0.012, '#4a4f54', { p: [Math.cos(i * 1.57) * 0.068, -0.07, Math.sin(i * 1.57) * 0.068] })), pipe(0.07, 0.058, 0.012, '#8a9096', { p: [0, 0.1, 0], r: [Math.PI / 2, 0, 0], seg: 12 })]), glowing(ball(0.045, '#ffffff', { p: [0, -0.08, 0], jitter: 0 }), '#ffb054', 4));
  lantern.position.set(0, -0.36, 0.02);
  rig.foreL.add(lantern);
  rig.root.visible = false;
  return { rig, lantern };
}

/** Lightning from the clouds to a point, crooked and with branches, different every time. */
function makeBolt(to: Point) {
  const g: THREE.BufferGeometry[] = [], UP = new THREE.Vector3(0, 1, 0), r = () => Math.random() - 0.5;
  const line = (a: THREE.Vector3, b: THREE.Vector3, n: number, thick: number, loose: number, branches: boolean) => {
    const at = Array.from({ length: n + 1 }, (_, i) => { const k = i / n, p = a.clone().lerp(b, k); return i && i < n ? p.add(new THREE.Vector3(r(), r() * 0.4, r()).multiplyScalar(loose * Math.min(1, (1 - k) * 4))) : p; });
    for (let i = 0; i < n; i++) {
      const c = at[i], d = at[i + 1], way = d.clone().sub(c), m = new THREE.Matrix4().compose(c.clone().lerp(d, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, way.clone().normalize()), new THREE.Vector3(1, 1, 1));
      g.push(new THREE.CylinderGeometry(thick, thick, way.length() * 1.03, 5).applyMatrix4(m));
      if (branches && i > 1 && i < n - 2 && Math.random() < 0.45) line(c, c.clone().add(new THREE.Vector3(r() * 14, -5 - Math.random() * 5, r() * 14)), 5, thick * 0.4, 1.5, false);
    }
  };
  line(new THREE.Vector3(to.x + r() * 26, to.y + 75, to.z + r() * 26), new THREE.Vector3(to.x, to.y, to.z), 14, 0.13, 6, true);
  return g;
}

/** Where everyone watches the lightning from: across the court, with the whole generator and the sky over it. */
const [CAM_X, CAM_Y, CAM_Z] = GATE.site.toWorld(48.6, COURT.y + 1.9, -77.6);
const BOLT_WARN = STRIKE.warn, BOLT = 0.55; // seconds that lightning is seen

const _lamp = new THREE.Vector3();

export class StoryView {
  game: Game;
  group = new THREE.Group();
  /** How much power there is for all lamps, from 0 to 1. It flickers as it comes back. */
  power = 1;
  offer: Offer | null = null;
  #man = makeMan();
  #generator = makeGenerator();
  #lying = COLORS.map((c) => makeFuse(c));
  #bolt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color('#cfe2ff').multiplyScalar(7), fog: false }));
  #boltT = 9;
  #charged = { at: { x: 0, y: 0, z: 0 }, left: 0 };
  #on = 9;           // seconds since the power came back
  #seen: { phase: Phase; placed: number; mine: number; searched: number; hint: number; down: boolean; hp: number; prize: boolean; stage: number } | null = null;
  #speech = new Speech();
  #nag = 0;         // until he may ask again to be waited for
  #pain = '';       // his last complaint
  #hurt = 0;        // how much of the last blow he still feels, from 1 to 0
  #dead = 0;
  #phase = 0;        // of his steps
  #down = 0;
  #sparkT = 1;
  #smokeT = 0;
  #near = 0;         // how far he has got up from his hiding place
  #workT = 1;
  /** The front door that E is for, or -1. */
  #door = -1;
  #locked = false;
  #texts: Record<string, string> = {};

  constructor(game: Game) {
    this.game = game;
    const { g } = this.#generator, scale = 0.88;
    g.position.set(GENERATOR_AT.x, GENERATOR_AT.y, GENERATOR_AT.z);
    g.rotation.y = GATE.site.turn + Math.PI / 2;
    g.scale.setScalar(scale);
    this.#bolt.visible = false;
    this.#bolt.frustumCulled = false;
    for (const f of this.#lying) { f.scale.setScalar(0.55); f.visible = false; }
    this.group.add(g, this.#man.rig.root, this.#bolt, ...this.#lying);
    game.scene.add(this.group);
  }

  get state(): StoryState { return this.game.live.story.state; }
  /** Where to go now, if anywhere. */
  get goal(): Point | null {
    const { state: s, game } = this, { online } = game, at = ([x, y, z]: Triple) => ({ x, y, z });
    if (s.phase === 'failed') return null;
    if (s.man.down || s.phase === 'call' || s.phase === 'walk' || s.phase === 'talk') return at(s.man.p);
    if (s.phase === 'look' || s.phase === 'repair' || s.phase === 'outage') return GENERATOR_AT;
    if (s.phase !== 'search') return null;
    if (carries(s, online?.id ?? 0)) return GENERATOR_AT;
    const lying = s.fuses.find((f) => f.is === 'lies');
    if (lying?.p) return at(lying.p);
    const { x, y, z } = SITES[FLAT_SITE];
    return { x, y, z };
  }

  /** A new game: nothing that was seen before counts. */
  reset() { this.#seen = null; this.#speech = new Speech(); this.#hurt = this.#dead = this.#nag = 0; this.power = 1; this.#on = 9; this.#boltT = 9; this.#door = -1; this.offer = null; this.#charged.left = 0; }

  /** Lightning at a point, with its thunder at once. */
  strike(at: Point) {
    const g = merge(makeBolt(at));
    this.#bolt.geometry.dispose();
    this.#bolt.geometry = g;
    this.#boltT = 0;
    this.game.rainView.crack();
    this.game.fx.burst(at, { n: 40, color: '#dcebff', shine: 6, speed: 9, size: 0.08, life: 0.8 });
    this.game.fx.burst(at, { n: 14, color: '#3a3733', speed: 1.4, size: 0.4, life: 2.2, gravity: -1 });
  }

  /** The air crackles where lightning is about to strike: whoever stands there has a moment to get away. */
  crackle(at: Point) {
    const { game } = this, { pos } = game.player, here = Math.hypot(pos.x - at.x, pos.z - at.z) < 4 && Math.abs(pos.y - at.y) < 4;
    this.#charged = { at: { x: at.x, y: at.y, z: at.z }, left: BOLT_WARN };
    if (here) game.hud.toast('O ar está carregado: vai cair um raio aqui!');
  }

  /** The key or the button that does what the prompt says. */
  use() {
    const { game, offer } = this;
    if (!game.player.alive || game.player.helpless) return;
    if (game.online?.help()) return; // a friend on the ground comes first
    if (!offer) {
      if (this.#door < 0) return;
      if (this.#locked) game.audio.door('locked', game.player.pos);
      else if (game.online) game.online.use(undefined, this.#door); else game.doors.use(game.player, 1, this.#door);
      return;
    }
    if (game.online) game.online.use(offer.do === 'search' ? offer.n : undefined);
    else game.story.use(game.player);
  }

  /** What changed since the last frame, as sights, sounds and words. */
  #changes(s: StoryState, id: number) {
    const { game } = this, { hud, audio } = game, was = this.#seen, stage = Math.floor(s.work / STORY.stage), speech = this.#speech;
    const now = { phase: s.phase, placed: s.fuses.filter((f) => f.is === 'placed').length, mine: s.fuses.filter((f) => f.is === 'held' && f.by === id).length, searched: s.searched.length, hint: s.hint?.times ?? 0, down: s.man.down, hp: s.man.hp, prize: s.prize, stage };
    this.#seen = now;
    const script = () => { for (const text of LINES[now.phase] ?? []) speech.say(text); };
    if (!was) { if (game.live.clock - s.since < 5) script(); return; } // whoever comes later has missed it
    if (now.phase !== was.phase) {
      speech.hush();
      script();
      if (now.phase === 'strike') {
        const at = { ...GENERATOR_AT, y: GENERATOR_AT.y + 1.5 };
        this.strike(at);
        game.fx.explosion(at, 5);
        game.fx.burst(at, { n: 60, color: '#ffb357', shine: 5, speed: 11, size: 0.07, life: 1.4, gravity: 9 });
        for (let i = 0; i < 10; i++) game.air.puff(at, { dark: 0.85, thick: 0.5, size: 1.1, grow: 1.7, life: 3.2, up: 1.6, spread: 1.4 });
        audio.boom(at);
        hud.banner('Apagão', 'Um raio acertou o gerador da quadra');
        audio.power(false);
      }
      if (now.phase === 'outage') { audio.power(false); speech.say('A luz caiu de novo! Corre no gerador e aperta o botão, ou espera, que ela volta sozinha.'); }
      if (now.phase === 'walk') audio.radio();
      if (now.phase === 'repair') speech.say(STAGES[0]);
      if (now.phase === 'idle') { this.#on = 0; audio.power(true); if (was.phase === 'outage') speech.say('Voltou! Valeu!'); }
      if (now.phase === 'failed') { hud.banner('Missão fracassada', 'O Diógenes morreu. A luz não volta mais, e há menos pilhas pelo chão', true); audio.title('fallen'); }
    }
    if (now.prize && !was.prize) { hud.banner('A luz voltou', `+${STORY.points} pontos, pente de 64 na submetralhadora e um presente do Diógenes`); audio.title('won'); for (const text of THANKS) speech.say(text); }
    if (now.phase === 'repair' && now.stage > was.stage && STAGES[now.stage]) speech.say(STAGES[now.stage], true);
    if (now.placed > was.placed && now.phase === 'search') { audio.fuse(); const left = STORY.fuses - now.placed; speech.say(left === 1 ? 'Boa! Agora só falta um.' : 'Boa! Ainda faltam dois.'); }
    if (now.mine > was.mine) { audio.fuse(); hud.toast('Fusível com você: leve ao Diógenes, na quadra'); }
    if (now.mine < was.mine && now.placed === was.placed) hud.toast('Você largou o fusível');
    if (now.searched > was.searched) for (const n of s.searched.slice(was.searched)) audio.drawer(spotOf(n).kind, SPOT_AT[n]);
    if (now.hint && now.hint !== was.hint) {
      audio.radio();
      const { storey, flat, spot } = s.hint!;
      speech.say(flat === undefined ? `Lembrei! Tem fusível no ${NTH[storey]}, em algum apartamento de ${numberOf(storey * PER_STOREY)} a ${numberOf(storey * PER_STOREY + PER_STOREY - 1)}.`
        : spot === undefined ? `Agora veio: é no apartamento ${numberOf(flat)}! Tenho quase certeza.` : `Já sei! No ${numberOf(flat)}, ${PLACE[spotOf(spot).kind]}!`);
    }
    if (now.down && !was.down) { audio.radio(); speech.say(DOWN, true); }
    if (!now.down && was.down && now.phase !== 'idle') { speech.unsay(DOWN); speech.say('Obrigado! Vamos, vamos!', true); }
    if (now.hp < was.hp && !now.down) {
      this.#hurt = 1;
      if (speech.free) speech.say(this.#pain = PAIN.filter((text) => text !== this.#pain)[Math.floor(Math.random() * (PAIN.length - 1))]); // what he is saying comes first
    }
  }

  /** What there is to do, in few words. */
  #task(s: StoryState, id: number, far: string): string {
    const placed = s.fuses.filter((f) => f.is === 'placed').length;
    if (s.man.down) return `O Diógenes caiu: levante-o em ${s.man.left} s${far}`;
    switch (s.phase) {
      case 'call': if (s.foes) return `Acabe com os infectados para falar com o Diógenes: ${s.foes}`;
        return `Vá até a entrada do residencial${far}`;
      case 'talk': return 'Diógenes explica o que aconteceu';
      case 'walk': if (s.foes && !s.man.walks) return `Acabe com os infectados na quadra: ${s.foes}`;
        return s.man.walks ? 'Escolte o Diógenes até o gerador da quadra' : `O Diógenes espera por você${far}`;
      case 'look': return 'O Diógenes olha o gerador';
      case 'search': return carries(s, id) ? `Leve o fusível ao gerador${far}. Só dá para usar a pistola` : `Procure os fusíveis no ${BLOCK} (${placed} de ${STORY.fuses}). Apartamentos: ${listOf(s.flats.map(numberOf).sort())}`;
      case 'repair': return `Defenda o Diógenes: ${Math.ceil(STORY.repair - s.work)} s`;
      case 'outage': return `Sem luz: aperte o botão do gerador${far}`;
      default: return '';
    }
  }

  #typed = 0;
  /** Shows what is said letter by letter. All of it is on the page from the start, so that the lines do not jump and a screen reader reads it once. */
  #type(said: string, dt: number) {
    const before = Math.floor(this.#typed), now = Math.floor((this.#typed = Math.min(said.length, this.#typed + dt * SPEECH.typing)));
    if (now === before) return;
    if (said.slice(before, now).trim()) this.game.audio.key();
    const words = $('speechText').firstChild;
    if (!words || !('highlights' in CSS)) return; // an older browser shows it all at once
    const rest = new Range();
    rest.setStart(words, now); rest.setEnd(words, said.length);
    CSS.highlights.set('unsaid', new Highlight(rest));
  }

  #text(id: string, text: string) { if (this.#texts[id] !== text) { this.#texts[id] = text; $(id).textContent = text; } }

  update(dt: number) {
    const { game, state: s } = this, { player, online, world, weapons } = game, id = online?.id ?? 0, clock = game.live.clock, age = clock - s.since;
    this.#changes(s, id);

    // The lights: gone at once, back with a flicker.
    this.#on += dt;
    this.power = !powered(s) ? 0 : this.#on > 1.6 ? 1 : Math.sin(this.#on * 41) + Math.sin(this.#on * 23) > 0.9 - this.#on * 1.6 ? 1 : 0;
    this.#boltT += dt;
    if (this.#charged.left > 0) {
      const { at, left } = this.#charged, a = Math.random() * Math.PI * 2, r = 0.4 + Math.random() * 1.8;
      this.#charged.left -= dt;
      if (Math.random() < dt * 40) game.fx.burst({ x: at.x + Math.cos(a) * r, y: at.y + 0.1 + Math.random() * 0.5, z: at.z + Math.sin(a) * r }, { n: 3, color: '#bfe0ff', shine: 6, speed: 1.6 + (BOLT_WARN - left) * 2, size: 0.03, life: 0.5, gravity: -6 });
      game.audio.spark(at);
    }
    this.#bolt.visible = this.#boltT < BOLT && (this.#boltT < 0.16 || Math.sin(this.#boltT * 70) > 0);

    const friend = online?.friend ?? null; // comes before everything else
    this.offer = player.alive && !player.helpless && !friend ? offerFor(s, player.pos, id) : null;
    this.#door = player.alive && !player.helpless && !this.offer && !friend ? doorFor(world, player.pos, player.yaw) : -1;
    this.#locked = this.#door >= 0 && lockedFor(world, this.#door, player.pos);
    weapons.burdened = carries(s, id);
    weapons.extended = s.prize;
    if (weapons.burdened && weapons.gun && weapons.gun !== 'pistol') weapons.select('pistol');

    this.#drawMan(s, dt);
    this.#drawGenerator(s, dt, player.pos);
    s.fuses.forEach((f, i) => {
      const m = this.#lying[i];
      m.visible = f.is === 'lies';
      if (f.p) m.position.set(f.p[0], f.p[1] + 0.5 + Math.sin(clock * 2 + i) * 0.06, f.p[2]);
      m.rotation.set(0.5, clock * 1.4 + i, 0);
    });
    if (!s.fuses.length) for (const m of this.#lying) m.visible = false;

    // Words.
    const waits = s.phase === 'walk' && !s.foes && !s.man.walks && !s.man.down && age > 2;
    this.#nag -= dt;
    if (waits && this.#nag <= 0 && this.#speech.free) { this.#speech.say(WAIT); this.#nag = 10; }
    const said = this.#speech.update(dt);
    this.speaks = !!said;
    if (this.#texts.speechText !== said) this.#typed = 0;
    this.#text('speechText', said);
    $('speech').hidden = !said;
    this.#type(said, dt);
    const { goal, offer } = this, meters = goal ? Math.round(Math.hypot(goal.x - player.pos.x, goal.z - player.pos.z)) : 0, mission = (onMission(s) && !watching(s)) || s.phase === 'outage';
    const brewing = s.phase === 'off' && !!s.dusk && game.live.waves.phase === 'break';
    this.task = mission ? this.#task(s, id, meters > 4 ? ` (${meters} m)` : '') : brewing ? 'A tempestade está chegando' : '';
    $('prompt').hidden = !offer && this.#door < 0 && (!friend || (!!online?.helping && !TOUCH)); // it would cover the two, but a finger is on it
    if (friend) this.#text('promptText', `Segure para levantar ${friend.name}`);
    else if (offer) this.#text('promptText', describe(offer));
    else if (this.#locked) this.#text('promptText', `O ${numberOf(this.#door)} está trancado`);
    else if (this.#door >= 0) this.#text('promptText', `${world.doors[this.#door] ? 'Fechar' : 'Abrir'} ${isGate(this.#door) ? 'o portão' : `a porta do ${isInner(this.#door) ? INNER_NAMES[this.#door - innerDoor(homeOf(this.#door), 0)] : numberOf(this.#door)}`}`);
    $('fuses').hidden = s.phase !== 'search';
    if (s.phase === 'search') s.fuses.forEach((f, i) => { const el = $('fuses').children[i] as HTMLElement; el.dataset.is = f.is; });
    $('work').hidden = s.phase !== 'repair';
    if (s.phase === 'repair') ($('work').firstElementChild as HTMLElement).style.transform = `scaleX(${clamp(s.work / STORY.repair, 0, 1)})`;
  }
  /** For the line under the number of the wave. */
  task = '';
  /** Whether Diógenes is saying something: then the music makes room. */
  speaks = false;

  /** Everyone watches the lightning strike. */
  get filming() { return watching(this.state); }
  /** The picture while they do, slowly closer. Comes after the player's own camera. */
  film(camera: THREE.PerspectiveCamera) {
    const { state: s, game } = this, t = clamp(game.live.clock - s.since + (s.phase === 'strike' ? STORY.omen : 0), 0, 9), jolt = s.phase === 'strike' ? Math.max(0, 1 - (t - STORY.omen) / 0.9) * 0.05 : 0, k = t * 0.035;
    camera.position.set(CAM_X + (GENERATOR_AT.x - CAM_X) * k, CAM_Y, CAM_Z + (GENERATOR_AT.z - CAM_Z) * k);
    camera.fov = 62;
    camera.updateProjectionMatrix();
    camera.lookAt(GENERATOR_AT.x, GENERATOR_AT.y + 3.1, GENERATOR_AT.z);
    camera.rotateX(Math.sin(t * 61) * jolt); camera.rotateZ(Math.sin(t * 47) * jolt);
    camera.updateMatrixWorld();
  }

  /** What gives light outside while the power is gone: his lantern, or the generator while it burns. */
  get glow(): Glow | null {
    const { state: s } = this, { rig, lantern } = this.#man;
    if (s.phase === 'strike') return { at: { x: GENERATOR_AT.x, y: GENERATOR_AT.y + 2.1, z: GENERATOR_AT.z }, strength: 14, reach: 20 };
    if (!lantern.visible || !rig.root.visible) return null;
    lantern.getWorldPosition(_lamp);
    const { yaw } = s.man; // a little ahead of him, or he would stand in his own light
    return { at: { x: _lamp.x + Math.sin(yaw) * 0.35, y: _lamp.y + 0.35, z: _lamp.z + Math.cos(yaw) * 0.35 }, strength: 8, reach: 15 };
  }

  #drawMan(s: StoryState, dt: number) {
    const { rig, lantern } = this.#man, { root } = rig, shown = s.phase !== 'off' && !watching(s), [x, y, z] = s.man.p, k = 1 - Math.exp(-dt * 9);
    if (shown && !root.visible) { root.position.set(x, y, z); root.rotation.y = s.man.yaw; }
    root.visible = shown;
    // Hidden, until someone brings him a fuse.
    const { player, online } = this.game, called = s.phase !== 'search' || (Math.hypot(player.pos.x - x, player.pos.z - z) < 7 && carries(s, online?.id ?? 0));
    this.#near += ((called ? 1 : 0) - this.#near) * (1 - Math.exp(-dt * 4));
    lantern.visible = !powered(s) && !watching(s) && this.#near > 0.5 && s.phase !== 'failed';
    if (!shown) return;
    if (Math.hypot(root.position.x - x, root.position.z - z) > 6) root.position.set(x, y, z);
    root.position.x += (x - root.position.x) * k; root.position.y += (y - root.position.y) * k; root.position.z += (z - root.position.z) * k;
    root.rotation.y += angleTo(root.rotation.y, s.man.yaw) * k;
    this.#down += ((s.man.down ? 1 : 0) - this.#down) * (1 - Math.exp(-dt * 6));
    const t = this.game.time, walks = s.man.walks ? 1 : 0, breath = Math.sin(t * 1.7) * 0.02, down = Math.max(this.#down, 1 - this.#near);
    if (walks) this.#phase += dt * 6.4;
    const sw = Math.sin(this.#phase) * walks, limp = Math.max(0, Math.sin(this.#phase + 0.5)) * walks; // the right leg hardly bends, and he drops onto it
    const talks = ['talk', 'look'].includes(s.phase) || (s.prize && s.phase === 'idle' && this.speaks), busy = s.phase === 'repair' && !s.man.down;
    rig.hips.position.y = rig.dims.hip - limp * 0.055;
    rig.hips.rotation.set(0, 0, limp * 0.07);
    rig.legL.rotation.set(sw * 0.55, 0, 0.03); rig.shinL.rotation.x = Math.max(0, -Math.cos(this.#phase)) * 0.7 * walks;
    rig.legR.rotation.set(-sw * 0.3, 0, -0.08); rig.shinR.rotation.x = 0.06;
    rig.torso.rotation.set(0.05 + breath + limp * 0.09 + (busy ? 0.32 : 0), 0, -limp * 0.1);
    rig.head.rotation.set((busy ? 0.15 : 0) + (talks ? Math.sin(t * 5.3) * 0.05 + Math.sin(t * 3.1) * 0.04 : breath), Math.sin(t * 0.7) * 0.22 * (busy ? 0.2 : 1), Math.sin(t * 1.3) * 0.04);
    // The lantern hangs from his left hand; the right one explains, holds the bad leg or works.
    rig.armL.rotation.set(-0.35 - sw * 0.15, 0, 0.16); rig.foreL.rotation.set(-0.7, 0, 0);
    lantern.rotation.x = 1.05 + Math.sin(this.#phase) * 0.12 * walks;
    if (busy) { rig.armR.rotation.set(-1.15 + Math.sin(t * 9) * 0.14, 0, -0.1); rig.foreR.rotation.set(-0.6 + Math.sin(t * 9 + 1) * 0.25, 0, 0); rig.armL.rotation.x = -1.1; }
    else if (talks) { const wave = Math.max(0, Math.sin(t * 1.1)); rig.armR.rotation.set(-0.5 - wave * 0.8, 0, -0.15 - Math.sin(t * 2.3) * 0.18); rig.foreR.rotation.set(-1 + wave * 0.7 + Math.sin(t * 4.1) * 0.15, 0, 0.2); }
    else { rig.armR.rotation.set(-0.12 + sw * 0.2, 0, -0.1); rig.foreR.rotation.set(-0.35, 0, 0); }
    // On the ground: sitting, with the bad leg stretched out.
    rig.hips.position.y -= down * (rig.dims.hip - 0.14);
    rig.legL.rotation.x += (-1.75 - rig.legL.rotation.x) * down; rig.shinL.rotation.x += (1.5 - rig.shinL.rotation.x) * down; rig.legR.rotation.x += (-1.5 - rig.legR.rotation.x) * down;
    rig.torso.rotation.x += (-0.25 - rig.torso.rotation.x) * down; rig.armR.rotation.x += (-1.9 + Math.sin(t * 6) * 0.3 - rig.armR.rotation.x) * this.#down;
    // A blow: he doubles up, clutches at himself and throws his head about.
    this.#hurt = Math.max(0, this.#hurt - dt / HURT);
    const ache = Math.min(1, this.#hurt * 2.5) * (1 - this.#down), twist = Math.sin(t * 24) * ache;
    rig.hips.position.y -= ache * 0.11;
    rig.torso.rotation.x += ache * 0.55; rig.torso.rotation.y = twist * 0.35; rig.torso.rotation.z += twist * 0.18;
    rig.head.rotation.x -= ache * 0.6; rig.head.rotation.z += twist * 0.3;
    rig.armR.rotation.x += (-0.9 - rig.armR.rotation.x) * ache; rig.foreR.rotation.x += (-1.8 - rig.foreR.rotation.x) * ache; rig.armR.rotation.z += ache * 0.45;
    rig.armL.rotation.z += ache * 0.5 + twist * 0.2; rig.shinL.rotation.x += ache * 0.5;
    // Dead: flat on his back.
    this.#dead += ((s.phase === 'failed' ? 1 : 0) - this.#dead) * (1 - Math.exp(-dt * 3));
    const d = this.#dead, lay = (part: THREE.Object3D, x: number, z = 0) => { part.rotation.x += (x - part.rotation.x) * d; part.rotation.z += (z - part.rotation.z) * d; };
    rig.hips.position.y += (0.2 - rig.hips.position.y) * d;
    lay(rig.hips, -1.5); lay(rig.torso, 0); lay(rig.head, 0.1, 0.5); lay(rig.armL, 0, 0.7); lay(rig.armR, 0, -0.9); lay(rig.foreL, -0.2); lay(rig.foreR, -0.4);
    lay(rig.legL, 0.05, 0.08); lay(rig.legR, 0, -0.14); lay(rig.shinL, 0); lay(rig.shinR, 0.1);
    if (busy && (this.#workT -= dt) < 0) { this.#workT = 0.5 + Math.random() * 0.9; this.game.audio.wrench(root.position); }
  }

  #drawGenerator(s: StoryState, dt: number, from: Point) {
    const { slots, burnt, button } = this.#generator, broken = onMission(s) && s.phase !== 'omen', far = Math.hypot(from.x - GENERATOR_AT.x, from.z - GENERATOR_AT.z) > 60 && !watching(s);
    slots.forEach((m, i) => { m.visible = s.phase === 'off' || s.prize || s.fuses[i]?.is === 'placed'; });
    burnt.visible = s.phase !== 'off' && s.phase !== 'omen';
    (button.material as THREE.MeshBasicMaterial).color.set(powered(s) ? '#2fdc6a' : '#ff3a22').multiplyScalar(s.phase === 'outage' ? 2 + Math.sin(this.game.time * 7) * 1.8 : 1.4);
    // It burns until the rain has put it out, and smokes for a good while.
    const burns = s.phase === 'strike' || s.phase === 'call', smokes = burns || s.phase === 'talk' || s.phase === 'walk';
    if (smokes && !far && (this.#smokeT -= dt) < 0) {
      this.#smokeT = burns ? 0.09 : 0.3;
      const r = () => Math.random() - 0.5, at = { x: GENERATOR_AT.x + r() * 0.8, y: GENERATOR_AT.y + 1.55, z: GENERATOR_AT.z + r() * 0.8 };
      if (burns) this.game.fx.burst(at, { n: 3, color: Math.random() < 0.5 ? '#ff8a2c' : '#ffc14a', shine: 4, speed: 1, size: 0.13, life: 0.55, gravity: -5 });
      if (Math.random() < 0.5) this.game.air.puff(at, { dark: 0.8, thick: 0.35, size: 0.5, grow: 1.1, life: 3, up: 1.4, spread: 0.3 });
    }
    if (!broken || (this.#sparkT -= dt) > 0) return;
    this.#sparkT = 0.4 + Math.random() * 2.2;
    if (far) return;
    const at = { x: GENERATOR_AT.x + Math.random() - 0.5, y: GENERATOR_AT.y + 1.1 + Math.random() * 0.5, z: GENERATOR_AT.z + Math.random() * 1.6 - 0.8 };
    this.game.fx.burst(at, { n: 5 + Math.floor(Math.random() * 9), color: '#bfe0ff', shine: 5, speed: 3.5, size: 0.035, life: 0.5 });
    this.game.audio.spark(at);
  }

  /** The torch fails with everything else for a moment, as the last part of the repair begins. */
  get torch() { return inGloom(this.state) ? (Math.sin(this.game.time * 33) > 0.8 ? 0.4 : 0) : 1; }
}
