import { BATTERY, cellsLeft } from './sim/pickups.ts';
import { DOUBLE, rightOf, type WeaponKind } from './sim/weapons.ts';
import { $ } from './dom.ts';
import { ICONS, icon } from './feed.ts';
import type { Game } from './main.ts';

const TURN = 0.005;   // radians the view turns per pixel a finger moves, before the setting
const SWAY = 2.4;     // a finger moves fewer pixels than a mouse, so the gun follows it more
const DEAD = 0.16;    // share of the way in which the stick does nothing, for a thumb that only rests on it
const TRAVEL = 0.6;   // how far the knob goes, as a share of the radius of its base
const TAP = 250;      // ms after which a finger on the sprint button holds it, instead of tapping it
const SPRINT = 'ShiftLeft', AHEAD = 'KeyW', SCORES = 'Tab';

/** Where a stick points when the thumb is this far from its middle. `reach` is the way to full speed. */
export function tilt(dx: number, dy: number, reach: number) {
  const far = Math.hypot(dx, dy) / reach;
  if (far <= DEAD) return { x: 0, z: 0 };
  const k = Math.min(1, (far - DEAD) / (1 - DEAD)) / (far * reach);
  return { x: dx * k, z: dy * k };
}

/** One finger on the screen. It belongs to what it first touched, wherever it goes from there. */
interface Finger { x: number; y: number; el: HTMLElement | null; since: number; wasOn: boolean }

/**
 * The buttons of a touch screen. Each stands for a key (`data-key`) or a mouse button (`data-mouse`), so the game has
 * no second set of controls. A finger on anything else, or that moves away from the fire or aim button, looks around.
 */
export class Touch {
  game: Game;
  fingers = new Map<number, Finger>();
  weapon?: WeaponKind;
  stick = $('stick');
  knob = $('knob');
  run = $('run');
  aim = $('aim');
  scores = $('scores');
  torch = $('light');
  hat = $('hat');
  throw = $('throw');
  sideways = matchMedia('(orientation: landscape)');

  constructor(game: Game) {
    this.game = game;
    for (const b of [this.aim, $('fire')]) b.append(icon(ICONS.knife, 'knife')); // shown instead of the first one while it is in hand
    addEventListener('pointerdown', (e) => this.#down(e));
    addEventListener('pointermove', (e) => this.#move(e));
    for (const end of ['pointerup', 'pointercancel'] as const) addEventListener(end, (e) => this.#up(e.pointerId));
    // Without this, two quick taps select text or zoom, and a tap on Pause also clicks what the menu puts under it.
    addEventListener('touchstart', (e) => { if (e.cancelable && (game.state === 'playing' || (e.target as Element).closest('#hud'))) e.preventDefault(); }, { passive: false });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && game.state === 'playing') game.setState('paused'); }); // the back gesture
  }

  /** The phone is upright. There is no room for the controls, so a game that can wait does. */
  get upright() { return !this.sideways.matches; }

  #down(e: PointerEvent) {
    const { game, fingers } = this, { input } = game;
    if (game.state !== 'playing' || this.upright || e.button !== 0) return;
    const el = (e.target as Element).closest<HTMLElement>('#stick, [data-key], [data-mouse], [data-do]');
    if (el && [...fingers.values()].some((f) => f.el === el)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, el, since: performance.now(), wasOn: input.keys.has(SPRINT) });
    if (!el) return;
    el.classList.add('held');
    const { key, mouse } = el.dataset;
    if (el === this.stick) this.#push(e);
    else if (key === SPRINT) { // runs ahead by itself while held; see #up for a tap
      input.keys.add(SPRINT).add(AHEAD);
      input.aim = false; // nobody runs while aiming
    } else if (key === SCORES) { if (!input.keys.delete(SCORES)) input.keys.add(SCORES); } // until the next tap
    else if (key) game.press(key);
    else if (mouse === 'fire') { if (game.online && !game.player.alive) game.online.watchNext(); else input.fire = true; }
    else if (mouse === 'aim') { // the thumb is needed to look around, so a gun stays up; a stab, or whatever else a gun does, is a tap like any other
      input.aim = !game.weapons.aims || !input.aim;
      if (input.aim && rightOf(game.weapons.gun) !== 'burst') input.keys.delete(SPRINT);
    } else if (el.dataset.do === 'pause') game.setState('paused');
  }

  #move(e: PointerEvent) {
    const f = this.fingers.get(e.pointerId), { game } = this;
    if (!f) return;
    if (f.el === this.stick) { this.#push(e); return; }
    if (f.el && !f.el.dataset.mouse) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY;
    game.player.look(dx, dy, TURN * game.settings.sens);
    game.weapons.sway(dx * SWAY, dy * SWAY);
  }

  #up(id: number) {
    const f = this.fingers.get(id), { input, weapons } = this.game;
    if (!f) return;
    this.fingers.delete(id);
    if (!f.el) return;
    f.el.classList.remove('held');
    const { key, mouse } = f.el.dataset;
    if (f.el === this.stick) { this.#centre(); if (!this.run.classList.contains('held')) input.keys.delete(SPRINT); }
    else if (key === SPRINT) { // a tap keeps it on for the stick, until the next one
      input.keys.delete(AHEAD);
      if (f.wasOn || performance.now() - f.since > TAP) input.keys.delete(SPRINT);
    } else if (key && key !== SCORES) input.keys.delete(key);
    else if (mouse === 'fire') input.fire = false;
    else if (mouse === 'aim' && !weapons.aims) input.aim = false;
  }

  #push(e: PointerEvent) {
    const r = this.stick.getBoundingClientRect(), reach = (r.width / 2) * TRAVEL;
    const dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2, k = Math.min(1, reach / (Math.hypot(dx, dy) || 1));
    Object.assign(this.game.input.stick, tilt(dx, dy, reach));
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  }
  #centre() { Object.assign(this.game.input.stick, { x: 0, z: 0 }); this.knob.style.transform = ''; }

  /** Lets go of everything, such as when a menu opens. */
  release() {
    for (const f of this.fingers.values()) f.el?.classList.remove('held');
    this.fingers.clear();
    this.#centre();
  }

  update() {
    const { input, weapons, player } = this.game;
    const { gun } = weapons, right = rightOf(gun), other = right === 'aim' ? null : right; // what the aim button does instead
    if (weapons.current !== this.weapon || !player.alive) { // or the knife would go on stabbing
      this.weapon = weapons.current;
      input.aim = false;
      this.aim.querySelector('.round')?.remove();
      if (other) { const round = icon(ICONS[other], other); round.classList.add('round'); this.aim.append(round); }
    }
    $('touch').classList.toggle('knife', !weapons.gun);
    $('touch').classList.toggle('second', !!other);
    this.aim.classList.toggle('dry', other === 'launcher' ? !weapons.secondary[other] : other === 'double' && weapons.ammo[gun!].mag < DOUBLE.shells);
    this.run.classList.toggle('on', input.keys.has(SPRINT));
    this.aim.classList.toggle('on', right === 'burst' ? weapons.bursts : input.aim);
    this.scores.classList.toggle('on', input.keys.has(SCORES));
    this.torch.classList.toggle('on', player.torch);
    this.hat.hidden = !player.hats.length;
    this.hat.classList.toggle('on', !!player.hat);
    this.torch.style.setProperty('--left', String(cellsLeft(player) / BATTERY.cells));
    this.throw.classList.toggle('dry', !weapons.grenades);
    this.throw.dataset.n = String(weapons.grenades);
  }
}
