import { ORDER, SECONDARY, WEAPONS, isGunDrop, secondaryOf, type FireMode, type SecondaryKind, type WeaponKind } from './sim/weapons.ts';
import { isHatDrop } from './sim/hats.ts';
import { BATTERY, cellsLeft } from './sim/pickups.ts';
import { $, TOUCH } from './dom.ts';
import { Feed, ICONS, icon } from './feed.ts';
import type { Game } from './main.ts';
import type { Online } from './online.ts';
import { TYPES, TYPE_NAMES, type ZombieState, type ZombieType } from './sim/types.ts';
import type { Point } from './sim/util.ts';
import { colorOf } from './teammate.ts';
import { SLOTS } from './weapons.ts';

const MAP_RADIUS = 42; // metres shown from the centre to the edge of the minimap
const nameOf = (k: WeaponKind) => (k === 'knife' ? 'Faca' : WEAPONS[k].name);
/** A weapon in the list, as its picture. */
const itemOf = (k: WeaponKind) => { const li = document.createElement('li'); li.dataset.k = k; li.append(icon(ICONS[k], nameOf(k))); return li; };
const START = TOUCH ? 'Toque aqui' : 'Aperte Enter';
const DOT: Record<ZombieType, string> = { walker: '#ff6a4d', runner: '#ffb02e', bloater: '#b7f23c', flyer: '#d79bff', brute: '#ff2e2e', bull: '#ff2e8a' };
const DOT_SIZE: Partial<Record<ZombieType, number>> = { bloater: 2.2, brute: 3, bull: 3.6 };
const IDS = ['hud', 'hp', 'armor', 'stamina', 'grenades', 'grenadesLeft', 'torch', 'cells', 'wave', 'waveNote', 'bosses', 'score', 'mag', 'reserve', 'ammo', 'second', 'rounds', 'slots', 'picker', 'cross', 'scope', 'marker', 'banner', 'bannerTitle', 'bannerNote', 'toast', 'warn', 'vignette', 'hurtDir', 'map', 'reloadBar', 'team', 'board', 'boardTitle', 'boardRows', 'boardNet', 'lag'] as const;
type Id = (typeof IDS)[number];
type Elements = Record<Id, HTMLElement> & { map: HTMLCanvasElement };

export class Hud {
  game: Game;
  el: Elements;
  slotEls: HTMLElement[];
  /** The second trigger or the way to fire that the plate beside the ammo is about, once there was one. */
  second?: SecondaryKind | FireMode;
  map: CanvasRenderingContext2D;
  mapSize = 184;
  feed: Feed;
  /** What each text says now, so that only changes touch the page. */
  cache: Partial<Record<Id, string>> = {};
  timers: Record<string, ReturnType<typeof setTimeout>> = {};
  vig = 0;
  mapT = 0;
  teamT = 0;

  constructor(game: Game) {
    this.game = game;
    this.el = Object.fromEntries(IDS.map((k) => [k, $(k)])) as Elements;
    if (TOUCH) this.el.slots.append(...ORDER.map((k, i) => { const li = itemOf(k); li.dataset.key = `Digit${i + 1}`; return li; }));
    else this.el.picker.append(...SLOTS.map((kinds, i) => {
      const column = document.createElement('li'), key = document.createElement('b'), list = document.createElement('ul');
      key.textContent = String(i + 1);
      list.append(...kinds.map(itemOf));
      column.append(key, list);
      return column;
    }));
    this.el.cells.replaceChildren(...Array.from({ length: BATTERY.cells }, () => document.createElement('i')));
    this.slotEls = [...this.el[TOUCH ? 'slots' : 'picker'].querySelectorAll<HTMLElement>('[data-k]')];
    this.el.grenades.prepend(icon(ICONS.grenade, 'Granadas'));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.map = this.el.map.getContext('2d')!;
    this.el.map.width = this.el.map.height = this.mapSize * dpr;
    this.map.scale(dpr, dpr);
    this.feed = new Feed($('feed'));
  }

  show(on: boolean) { this.el.hud.hidden = !on; }

  #text(k: Id, v: string) { if (this.cache[k] !== v) { this.cache[k] = v; this.el[k].textContent = v; } }
  #flash(el: HTMLElement, cls: string, ms: number) {
    el.classList.remove(cls);
    void el.offsetWidth; // restart the animation
    el.classList.add(cls);
    clearTimeout(this.timers[el.id]);
    this.timers[el.id] = setTimeout(() => el.classList.remove(cls), ms);
  }

  banner(title: string, note = '') { this.el.bannerTitle.textContent = title; this.el.bannerNote.textContent = note; this.#flash(this.el.banner, 'on', 3400); }
  toast(msg: string) { this.el.toast.textContent = msg; this.#flash(this.el.toast, 'on', 1700); }
  warn(msg: string) { this.#text('warn', msg); }
  hitmarker(head: boolean, kill: boolean) {
    this.el.marker.dataset.kind = kill ? 'kill' : head ? 'head' : 'hit';
    this.#flash(this.el.marker, 'on', kill ? 320 : 160);
  }
  hurt(from: Point | null, amount: number) {
    this.vig = Math.min(1, this.vig + 0.25 + amount / 40);
    if (!from) return;
    const p = this.game.player;
    const dx = from.x - p.pos.x, dz = from.z - p.pos.z;
    const right = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw), fwd = -dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw);
    this.el.hurtDir.style.transform = `rotate(${Math.atan2(right, fwd)}rad)`;
    this.#flash(this.el.hurtDir, 'on', 900);
  }
  reset() { this.vig = 0; this.feed.clear(); this.el.team.replaceChildren(); this.el.board.hidden = this.el.lag.hidden = true; this.warn(''); for (const k of ['banner', 'toast', 'marker', 'hurtDir'] as const) this.el[k].classList.remove('on'); }

  update(dt: number) {
    const { player, weapons, live: { waves, zombies }, score, online, mapOnly, bullOnly, gunsOnly } = this.game;
    const hp = Math.ceil(player.hp);
    this.#text('hp', String(hp));
    this.el.hud.classList.toggle('low', hp <= 30);
    this.#text('armor', String(Math.ceil(player.armor)));
    this.el.stamina.style.transform = `scaleX(${player.stamina})`;
    this.el.torch.hidden = !player.torch;
    const cells = cellsLeft(player);
    [...this.el.cells.children].forEach((c, i) => c.classList.toggle('on', i < cells));

    const fight = waves.phase === 'fight';
    const over = waves.phase === 'over';
    this.#text('wave', mapOnly ? 'Teste do mapa' : bullOnly ? 'Teste do Touro' : gunsOnly ? 'Teste das armas' : over ? `Novo jogo em ${Math.ceil(waves.timer)}` : fight ? `Onda ${waves.n}` : `Onda ${waves.n + 1} em ${Math.max(0, Math.ceil(waves.timer))}`);
    this.#text('waveNote', mapOnly ? 'Sem zumbis' : bullOnly ? (zombies.some((z) => z.state !== 'dead') ? 'Sem outros zumbis' : `${START} para chamar outro`) : gunsOnly ? `${START} para encher a munição` : fight ? waves.remaining === 1 ? 'Falta 1 infectado' : `Faltam ${waves.remaining} infectados` : online ? (over ? '' : 'Prepare-se') : `${START} para começar já`);
    this.el.wave.parentElement!.classList.toggle('tap', this.cache.waveNote!.startsWith(START));
    this.#drawBosses(zombies.filter((z) => TYPES[z.type].boss && z.state !== 'dead'));
    if (online) this.#drawTeam(online, over);
    this.#text('score', score.toLocaleString('pt-BR'));

    const { gun } = weapons;
    this.el.ammo.hidden = !gun;
    if (gun) {
      const a = weapons.ammo[gun];
      this.#text('mag', String(a.mag));
      this.#text('reserve', a.reserve === Infinity ? '∞' : String(a.reserve));
      this.el.mag.classList.toggle('empty', a.mag <= WEAPONS[gun].mag * 0.25);
    }
    this.el.picker.hidden = !weapons.picked;
    this.#drawSecond(secondaryOf(gun) ?? (weapons.bursts ? 'burst' : null));
    this.slotEls.forEach((s) => {
      const k = s.dataset.k as WeaponKind;
      s.hidden = !weapons.has(k);
      s.classList.toggle('on', k === (weapons.picked ?? weapons.current));
      s.classList.toggle('dry', k !== 'knife' && weapons.ammo[k].mag + weapons.ammo[k].reserve === 0);
    });
    this.#text('grenadesLeft', String(weapons.grenades));
    this.el.grenades.classList.toggle('dry', !weapons.grenades);
    const r = gun && weapons.reloading > 0 ? 1 - weapons.reloading / WEAPONS[gun].reload : 0;
    this.el.reloadBar.style.opacity = r > 0 ? '1' : '0';
    (this.el.reloadBar.firstElementChild as HTMLElement).style.transform = `scaleX(${r})`;

    // Crosshair gap is the true spread angle projected on screen.
    const fov = (this.game.camera.fov * Math.PI) / 360;
    const gap = Math.max(3, (weapons.spread / Math.tan(fov)) * (innerHeight / 2));
    this.el.cross.style.setProperty('--gap', `${gap.toFixed(1)}px`);
    this.el.cross.classList.toggle('dim', player.sprinting || !player.alive);

    const scoped = weapons.scoped && player.aim > 0.8;
    this.el.scope.hidden = !scoped;
    this.el.cross.hidden = scoped;

    document.body.classList.toggle('dazed', player.dazed > 0);
    this.vig = Math.max(0, this.vig - dt * 1.4);
    this.el.vignette.style.opacity = String(Math.max(this.vig, hp <= 30 ? 0.45 + Math.sin(this.game.time * 5) * 0.15 : 0));

    this.mapT -= dt;
    if (this.mapT <= 0) { this.mapT = 1 / 30; this.#drawMap(); }
  }

  /** Beside the ammo: rounds for the second trigger of a gun that has one, also when none are left, or that it fires bursts. */
  #drawSecond(kind: SecondaryKind | 'burst' | null) {
    const { second, rounds } = this.el;
    second.hidden = !kind;
    if (!kind) return;
    if (kind !== this.second) {
      this.second = kind;
      second.querySelector('svg')?.remove();
      second.prepend(icon(ICONS[kind], kind === 'burst' ? 'Rajada' : SECONDARY[kind].plural));
      rounds.hidden = kind === 'burst';
    }
    if (kind !== 'burst') this.#text('rounds', String(this.game.weapons.secondary[kind]));
  }

  /** One bar per boss, always in the same order. */
  #drawBosses(list: ZombieState[]) {
    const { bosses } = this.el;
    if (bosses.children.length !== list.length) {
      bosses.replaceChildren(...list.map(() => { const li = document.createElement('li'); li.className = 'bar'; li.append(document.createElement('i')); return li; }));
    }
    const kinds = TYPE_NAMES.map((k) => [k, list.filter((z) => z.type === k).length] as const).filter(([, n]) => n);
    bosses.dataset.label = kinds.map(([k, n]) => (n > 1 ? `${n} ${TYPES[k].plural}` : TYPES[k].name)).join(', ');
    list.forEach((z, i) => { (bosses.children[i].firstElementChild as HTMLElement).style.transform = `scaleX(${z.health})`; });
  }

  /** Health of the others at the left, and the score table while Tab is held or the game is over. */
  #drawTeam(online: Online, over: boolean) {
    const { el, game } = this;
    const board = over || (game.state === 'playing' && game.input.keys.has('Tab'));
    el.board.hidden = !board;
    el.lag.hidden = online.silence < 700; // the zombies stand still because of the connection, not the game
    if (performance.now() < this.teamT) return;
    this.teamT = performance.now() + 200;
    const cell = (tag: string, text: string | number) => { const c = document.createElement(tag); c.textContent = String(text); return c; };
    el.team.replaceChildren(...[...online.team.values()].map((m) => {
      const li = document.createElement('li'), bar = document.createElement('div'), fill = document.createElement('i');
      li.classList.toggle('down', !m.alive);
      bar.className = 'bar';
      fill.style.background = colorOf(m.id);
      fill.style.transform = `scaleX(${m.hp / 100})`;
      bar.append(fill);
      li.append(cell('span', m.name ?? ''), bar);
      return li;
    }));
    if (!board) return;
    el.boardTitle.textContent = over ? `O condomínio caiu. Onda ${online.waves.n}` : `Sala ${online.code}`;
    el.boardRows.replaceChildren(...[...online.roster].sort((a, b) => b.score - a.score).map((r) => {
      const tr = document.createElement('tr');
      tr.classList.toggle('mine', r.id === online.id);
      tr.append(...[r.name, r.score.toLocaleString('pt-BR'), r.kills, r.heads, `${r.acc}%`, r.downs, r.ping === undefined ? '…' : `${r.ping} ms`].map((v) => cell('td', v)));
      return tr;
    }));
    const [gap, late, frame] = (['gap', 'late', 'frame'] as const).map((k) => Math.round(online.worst(k)));
    el.boardNet.textContent = `Maior pausa em 30 s: atualizações ${gap} ms (perto de 50 é normal), servidor ${late} ms, este navegador ${frame} ms`;
  }

  #drawMap() {
    const g = this.map, S = this.mapSize, { player, live: { zombies, pickups }, online, world, daylight, camera } = this.game;
    const m = world.minimap, k = S / 2 / MAP_RADIUS, fog = this.game.fogAmount;
    const halfFov = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect);
    const start = -Math.PI / 2 - halfFov, end = -Math.PI / 2 + halfFov;
    g.save();
    g.clearRect(0, 0, S, S);
    g.beginPath();
    g.moveTo(S / 2, S / 2);
    g.arc(S / 2, S / 2, S / 2, start, end);
    g.closePath();
    g.clip();
    g.fillStyle = '#0b1018'; g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    g.rotate(player.yaw);
    g.scale(k, k);
    g.translate(-player.pos.x, -player.pos.z);
    g.globalAlpha = daylight.map;
    g.drawImage(m.canvas, m.x0, m.z0, m.span, m.span);
    g.globalAlpha = fog * 0.8;
    g.fillStyle = '#9ca7a9';
    g.fillRect(player.pos.x - MAP_RADIUS, player.pos.z - MAP_RADIUS, MAP_RADIUS * 2, MAP_RADIUS * 2);
    g.globalAlpha = 1;
    const dot = (x: number, z: number, r: number, color: string) => {
      // Threats beyond the edge are pinned to the rim.
      let dx = x - player.pos.x, dz = z - player.pos.z;
      const d = Math.hypot(dx, dz), max = MAP_RADIUS - 2;
      if (d > max) { dx *= max / d; dz *= max / d; r *= 0.7; }
      g.fillStyle = color; g.beginPath(); g.arc(player.pos.x + dx, player.pos.z + dz, r, 0, 7); g.fill();
      g.lineWidth = 0.35; g.strokeStyle = '#0b1018'; g.stroke();
    };
    const visibility = (x: number, z: number) => 1 - Math.min(1, fog * 1.25) * Math.min(1, Math.max(0, (Math.hypot(x - player.pos.x, z - player.pos.z) - 8) / 25));
    for (const p of pickups.list) { g.globalAlpha = visibility(p.x, p.z); dot(p.x, p.z, isGunDrop(p.kind) ? 1.9 : 1.1, isGunDrop(p.kind) ? '#3df5e6' : p.kind === 'med' ? '#ffffff' : p.kind === 'vest' ? '#5aa9ff' : p.kind === 'battery' ? '#3fd45f' : isHatDrop(p.kind) ? '#ff8fd0' : '#ffe08a'); }
    g.globalAlpha = 1;
    if (online) for (const m of online.team.values()) if (m.alive) dot(m.pos.x, m.pos.z, 1.8, colorOf(m.id));
    for (const z of zombies) if (z.state !== 'dead') { g.globalAlpha = visibility(z.pos.x, z.pos.z); dot(z.pos.x, z.pos.z, DOT_SIZE[z.type] ?? 1.5, DOT[z.type]); }
    g.restore();
    g.fillStyle = '#f2ecdc';
    g.beginPath(); g.moveTo(S / 2, S / 2 - 7); g.lineTo(S / 2 + 5, S / 2 + 5); g.lineTo(S / 2, S / 2 + 2); g.lineTo(S / 2 - 5, S / 2 + 5); g.fill();
  }
}
