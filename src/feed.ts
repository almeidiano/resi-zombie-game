import type { KillEvent } from './sim/host.ts';
import { TYPES } from './sim/types.ts';
import type { KillerKind } from './sim/weapons.ts';

const KEEP = 6, LIFE = 5500; // lines, and ms each stays
/** A viewBox and a path. */
type Icon = [string, string];
// Side views of the weapons, pointing right.
const ICONS: Record<KillerKind, Icon> = {
  knife: ['0 0 36 16', 'M0 6h11V4h3v2h15l7 3-6 2H14v1h-3v-2H0z'],
  pistol: ['0 0 26 16', 'M1 2h22v5H12l-1 3H8l-2 6H1l2-8H1z'],
  shotgun: ['0 0 52 16', 'M0 6l12-3h38v3H34v3H20l-6-1-4 3-9 4z'],
  smg: ['0 0 40 16', 'M0 2h2v2h8V2h15V0h3v2h7v2h5v2h-5v2H24l3 7-4 1-3-8h-4l-2 6h-4l2-7H2v5H0z'],
  sniper: ['0 0 64 16', 'M0 6l12-1h5V4h2V3h-3V0h20v3h-3v1h2v1h27v2H40v2H26l-1 3h-5l1-3h-5l-2 4h-4l1-4-9 1-2 3H0z'],
  grenade: ['0 0 14 16', 'M5 0h7v2l2 6-1 1-2-5H9v1a5.5 5.5 0 1 1-4 0z'],
};
const HEADSHOT: Icon = ['0 0 16 16', 'M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm0 2.2a5.8 5.8 0 1 1 0 11.6A5.8 5.8 0 0 1 8 2.2zM8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'];
const SVG = 'http://www.w3.org/2000/svg';

function icon([box, path]: Icon, label: string) {
  const svg = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
  svg.setAttribute('viewBox', box);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  p.setAttribute('d', path);
  svg.append(p);
  return svg;
}
function span(text: string, cls = '') {
  const s = document.createElement('span');
  s.textContent = text; // nicknames come from other people: never as HTML
  s.className = cls;
  return s;
}

/** Who killed what, newest at the bottom. */
export class Feed {
  el: HTMLElement;

  constructor(el: HTMLElement) { this.el = el; }

  #add(li: HTMLLIElement) {
    this.el.append(li);
    while (this.el.children.length > KEEP) this.el.firstElementChild!.remove();
    setTimeout(() => li.classList.add('old'), LIFE - 500);
    setTimeout(() => li.remove(), LIFE);
  }

  kill({ name, w, h, k }: KillEvent, { color, mine }: { color: string; mine: boolean }) {
    const li = document.createElement('li');
    li.classList.toggle('mine', mine);
    const who = span(name, 'who');
    who.style.color = color;
    li.append(who, icon(ICONS[w], w));
    if (h) li.append(icon(HEADSHOT, 'headshot'));
    li.append(span(TYPES[k].name, `prey ${k}`));
    this.#add(li);
  }

  note(text: string, cls = '') {
    const li = document.createElement('li');
    li.append(span(text, cls));
    this.#add(li);
  }

  clear() { this.el.replaceChildren(); }
}
