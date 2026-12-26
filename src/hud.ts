import { ORDER, WEAPONS, isGunDrop, type WeaponKind } from './sim/weapons.ts';
import { VEST } from './sim/pickups.ts';
import { $ } from './dom.ts';
import { Feed } from './feed.ts';
import type { Game } from './main.ts';
import type { Online } from './online.ts';
import type { ZombieState, ZombieType } from './sim/types.ts';
import type { Point } from './sim/util.ts';
import { colorOf } from './teammate.ts';

const MAP_RADIUS = 42; // metres shown from the centre to the edge of the minimap
const nameOf = (k: WeaponKind) => (k === 'knife' ? 'Knife' : WEAPONS[k].name);
const DOT: Record<ZombieType, string> = { walker: '#ff6a4d', runner: '#ffb02e', bloater: '#b7f23c', flyer: '#d79bff', brute: '#ff2e2e' };
const DOT_SIZE: Partial<Record<ZombieType, number>> = { bloater: 2.2, brute: 3 };
const IDS = ['hud', 'hp', 'hpBar', 'vest', 'armor', 'stamina', 'wave', 'waveNote', 'bosses', 'score', 'mag', 'reserve', 'slots', 'cross', 'scope', 'marker', 'banner', 'bannerTitle', 'bannerNote', 'toast', 'warn', 'vignette', 'hurtDir', 'map', 'reloadBar', 'team', 'board', 'boardTitle', 'boardRows', 'boardNet', 'lag'] as const;
type Id = (typeof IDS)[number];
type Elements = Record<Id, HTMLElement> & { map: HTMLCanvasElement };

export class Hud {
  game: Game;
  el: Elements;
  slotEls: HTMLElement[];
  grenades = document.createElement('li');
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
    this.el.slots.innerHTML = ORDER.map((k, i) => `<li data-k="${k}"><kbd>${i + 1}</kbd>${nameOf(k)}</li>`).join('');
    this.slotEls = [...this.el.slots.querySelectorAll('li')];
    this.grenades.innerHTML = '<kbd>G</kbd>Grenades <span></span>';
    this.el.slots.append(this.grenades);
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
    const { player, weapons, live: { waves, zombies }, score, online, mapOnly } = this.game;
    const hp = Math.ceil(player.hp);
    this.#text('hp', String(hp));
    this.el.hpBar.style.transform = `scaleX(${player.hp / player.maxHp})`;
    this.el.hud.classList.toggle('low', hp <= 30);
    this.el.vest.hidden = player.armor <= 0;
    this.el.armor.style.transform = `scaleX(${player.armor / VEST.max})`;
    this.el.stamina.style.transform = `scaleX(${player.stamina})`;

    const fight = waves.phase === 'fight';
    const over = waves.phase === 'over';
    this.#text('wave', mapOnly ? 'Map test' : over ? `New game in ${Math.ceil(waves.timer)}` : fight ? `Wave ${waves.n}` : `Wave ${waves.n + 1} in ${Math.max(0, Math.ceil(waves.timer))}`);
    this.#text('waveNote', mapOnly ? 'No zombies' : fight ? `${waves.remaining} infected left` : online ? (over ? '' : 'Get ready') : 'Press Enter to start now');
    this.#drawBosses(zombies.filter((z) => z.type === 'brute' && z.state !== 'dead'));
    if (online) this.#drawTeam(online, over);
    this.#text('score', score.toLocaleString('en-US'));

    const { gun } = weapons;
    this.el.mag.parentElement!.style.visibility = gun ? '' : 'hidden'; // hidden, so that the list above stays where it is
    if (gun) {
      const a = weapons.ammo[gun];
      this.#text('mag', String(a.mag));
      this.#text('reserve', a.reserve === Infinity ? '∞' : String(a.reserve));
      this.el.mag.classList.toggle('empty', a.mag <= WEAPONS[gun].mag * 0.25);
    }
    this.slotEls.forEach((s) => {
      const k = s.dataset.k as WeaponKind;
      s.hidden = !weapons.has(k);
      s.classList.toggle('on', k === weapons.current);
      s.classList.toggle('dry', k !== 'knife' && weapons.ammo[k].mag + weapons.ammo[k].reserve === 0);
    });
    this.grenades.lastElementChild!.textContent = String(weapons.grenades);
    this.grenades.classList.toggle('dry', !weapons.grenades);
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

    this.vig = Math.max(0, this.vig - dt * 1.4);
    this.el.vignette.style.opacity = String(Math.max(this.vig, hp <= 30 ? 0.45 + Math.sin(this.game.time * 5) * 0.15 : 0));

    this.mapT -= dt;
    if (this.mapT <= 0) { this.mapT = 1 / 30; this.#drawMap(); }
  }

  /** One bar per boss, always in the same order. */
  #drawBosses(list: ZombieState[]) {
    const { bosses } = this.el;
    if (bosses.children.length !== list.length) {
      bosses.replaceChildren(...list.map(() => { const li = document.createElement('li'); li.className = 'bar'; li.append(document.createElement('i')); return li; }));
      bosses.dataset.label = list.length > 1 ? `${list.length} Brutes` : 'Brute';
    }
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
    el.boardTitle.textContent = over ? `The condo has fallen. Wave ${online.waves.n}` : `Room ${online.code}`;
    el.boardRows.replaceChildren(...[...online.roster].sort((a, b) => b.score - a.score).map((r) => {
      const tr = document.createElement('tr');
      tr.classList.toggle('mine', r.id === online.id);
      tr.append(...[r.name, r.score.toLocaleString('en-US'), r.kills, r.heads, `${r.acc}%`, r.downs, r.ping === undefined ? '…' : `${r.ping} ms`].map((v) => cell('td', v)));
      return tr;
    }));
    const [gap, late, frame] = (['gap', 'late', 'frame'] as const).map((k) => Math.round(online.worst(k)));
    el.boardNet.textContent = `Longest pause in 30 s: updates ${gap} ms (about 50 is normal), server ${late} ms, this browser ${frame} ms`;
  }

  #drawMap() {
    const g = this.map, S = this.mapSize, { player, live: { zombies, pickups }, online, world, daylight } = this.game;
    const m = world.minimap, k = S / 2 / MAP_RADIUS;
    g.save();
    g.clearRect(0, 0, S, S);
    g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, 7); g.clip();
    g.fillStyle = '#0b1018'; g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    g.rotate(player.yaw);
    g.scale(k, k);
    g.translate(-player.pos.x, -player.pos.z);
    g.globalAlpha = daylight.map;
    g.drawImage(m.canvas, m.x0, m.z0, m.span, m.span);
    g.globalAlpha = 1;
    const dot = (x: number, z: number, r: number, color: string) => {
      // Threats beyond the edge are pinned to the rim.
      let dx = x - player.pos.x, dz = z - player.pos.z;
      const d = Math.hypot(dx, dz), max = MAP_RADIUS - 2;
      if (d > max) { dx *= max / d; dz *= max / d; r *= 0.7; }
      g.fillStyle = color; g.beginPath(); g.arc(player.pos.x + dx, player.pos.z + dz, r, 0, 7); g.fill();
      g.lineWidth = 0.35; g.strokeStyle = '#0b1018'; g.stroke();
    };
    for (const p of pickups.list) dot(p.x, p.z, isGunDrop(p.kind) ? 1.9 : 1.1, isGunDrop(p.kind) ? '#3df5e6' : p.kind === 'med' ? '#ffffff' : p.kind === 'vest' ? '#5aa9ff' : '#ffe08a');
    if (online) for (const m of online.team.values()) if (m.alive) dot(m.pos.x, m.pos.z, 1.8, colorOf(m.id));
    for (const z of zombies) if (z.state !== 'dead') dot(z.pos.x, z.pos.z, DOT_SIZE[z.type] ?? 1.5, DOT[z.type]);
    g.restore();
    g.fillStyle = '#f2ecdc';
    g.beginPath(); g.moveTo(S / 2, S / 2 - 7); g.lineTo(S / 2 + 5, S / 2 + 5); g.lineTo(S / 2, S / 2 + 2); g.lineTo(S / 2 - 5, S / 2 + 5); g.fill();
  }
}
