import * as THREE from 'three';
import { Faces, type Space } from './lowpoly.ts';
import { DOOR_WALL, OPENINGS, OUTLINE, PLAN, SHELL, WINDOWS, around, innerRim, level, lift, type Edge, type Rect, type Rim } from './sim/building.ts';
import type { Triple } from './sim/util.ts';

// The outside of the building one can enter, as in the approved model, and the ground of its lot. What is
// solid about it is in src/sim/building.ts, the inside in src/hall.ts.

const { hw, hl, slot, slotDepth, recess, recessDepth, roof, height: H, wall: THICK } = SHELL;
const ix = hw - recessDepth, iz = hl - slotDepth;

const PINK = '#c4647a', DARK = '#7d8085', CAP = '#b9b7b3', ROOF = '#a39d98', TAN = '#b8a894', SIDE = '#c6c8cb', FRAME = '#e8e8e6';
const GLASS = '#2b2e31', GREY = '#74787c', BROWN = '#8d7a5f', CREAM = '#b9b19b'; // what can be seen in the windows
const WALL = { f: '#d3d5d8', s: SIDE, b: '#a7a9ab', bs: '#999b9d', bp: PINK, fs: '#8b8e92', fw: '#5b5e62' };
type Kind = keyof typeof WALL;
/** What kind of wall begins at each corner of the outline: front, side, back, and the slots in the front and the back. */
const KINDS: Kind[] = ['f', 's', 's', 's', 's', 's', 'b', 'bs', 'bp', 'bs', 'b', 's', 's', 's', 's', 's', 'f', 'fs', 'fw', 'fs'];

const ROWS = [2.34, 5.07, 7.76, 10.44].map((y, k) => y + lift(k)), BAND = 11.4 + lift(4), TALL = 1.28; // middle of the windows at the sides, and their height

const normals = OUTLINE.map(([u, v], i) => {
  const [p, q] = OUTLINE[(i + 1) % OUTLINE.length], du = p - u, dv = q - v, l = Math.hypot(du, dv);
  return [-dv / l, du / l];
});
/** The outline, moved outwards by this much. */
const grown = (o: number) => OUTLINE.map(([u, v], i) => {
  const p = normals[(i + normals.length - 1) % normals.length], n = normals[i];
  return [u + o * (p[0] + n[0]), v + o * (p[1] + n[1])];
});

const plain: Space = (u, y, v) => [u, y, v];
/** A wall across the building, looking in and looking out. */
const facing = (v: number): Space => (u, y, d) => [u, y, v + d], behind = (v: number): Space => (u, y, d) => [-u, y, v - d];
/** The wall at the end of the front slot, from outside. */
const doorWall = facing(iz);
/** The sides are alike: s is 1 on the right, -1 on the left. */
const side = (s: number, u: number): Space => (a, y, d) => [s * (u + d), y, -s * a];

/** A band around the building, from `o` to `i` metres outside the outline. */
function ring(out: Faces, o: number, i: number, y0: number, y1: number, color: (k: Kind) => string, { inner = false, bottom = false, doors = false } = {}) {
  const O = grown(o), I = grown(i), n = O.length;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n, [a, b, r, s] = [O[k], O[j], I[k], I[j]], c = color(KINDS[k]);
    if (doors && k === DOOR_WALL) for (const h of around(b[0], y0, y1, OPENINGS)) out.plate(doorWall, h.u0, h.u1, h.y0, h.y1, o, c);
    else out.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], c);
    // On top, unless the gate goes through it.
    if (!(doors && k === DOOR_WALL && OPENINGS.some((h) => y1 > h.y0 && y1 < h.y1))) out.quad([a[0], y1, a[1]], [b[0], y1, b[1]], [s[0], y1, s[1]], [r[0], y1, r[1]], c);
    else for (const h of around(b[0], y1 - 0.01, y1, OPENINGS)) out.quad([h.u0, y1, iz + o], [h.u1, y1, iz + o], [h.u1, y1, iz + i], [h.u0, y1, iz + i], c);
    if (inner) out.quad([s[0], y0, s[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [s[0], y1, s[1]], c);
    if (bottom) out.quad([r[0], y0, r[1]], [s[0], y0, s[1]], [b[0], y0, b[1]], [a[0], y0, a[1]], c);
  }
}

function window(out: Faces, m: Space, a: number, y: number, w: number, panes: string[]) {
  const l = a - w / 2, b = y - TALL / 2, n = panes.length, gap = 0.07, pw = (w - gap * (n + 1)) / n;
  out.box(m, l, l + w, b, b + TALL, 0, 0.08, FRAME);
  panes.forEach((c, i) => { const x = l + gap + i * (pw + gap); out.plate(m, x, x + pw, b + gap, b + TALL - gap, 0.1, c); });
  if (n === 3) out.box(m, l, l + w, b + TALL - 0.24, b + TALL - 0.19, 0.09, 0.12, FRAME);
  out.box(m, l - 0.06, l + w + 0.06, b - 0.1, b, 0, 0.16, CAP); // sill
}

/** Above the gate the slot goes on to the windows of the hall, over the roof of the ground floor. */
function balcony(out: Faces) {
  const { half, outer, gateWall, balcony: { floor, kerb, top } } = PLAN, wall = facing(outer), inner = behind(gateWall);
  for (const r of around(half, floor, top, WINDOWS)) out.plate(wall, r.u0, r.u1, r.y0, r.y1, 0, WALL.fw);
  for (const h of WINDOWS) out.box(wall, -h.half - 0.05, h.half + 0.05, h.y0 - 0.07, h.y0, 0, 0.06, CAP);
  out.box(wall, -half, half, 6.36 + lift(2), 6.42 + lift(2), 0, 0.03, '#45484b'); // a joint between the panels
  out.quad([-half, floor, gateWall], [half, floor, gateWall], [half, floor, outer], [-half, floor, outer], ROOF);
  out.quad([-half, top, outer], [half, top, outer], [half, top, iz], [-half, top, iz], DARK);
  out.plate(inner, -half, half, floor, kerb, 0, WALL.fs);
  out.box(plain, -slot, slot, kerb, kerb + 0.05, gateWall - 0.04, iz + 0.05, CAP, true);
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-gateWall, -outer] : [outer, gateWall], [c, d] = s < 0 ? [-half, -slot] : [slot, half], [e, f] = s < 0 ? [-iz, -gateWall] : [gateWall, iz];
    out.plate(side(-s, -half), a, b, floor, top, 0, WALL.fs);
    out.plate(side(-s, -slot), e, f, kerb, top, 0, WALL.fs);
    out.plate(inner, c, d, kerb, top, 0, WALL.fs);
  }
}

export function facadeShape() {
  const out = new Faces();
  // Walls, parapet, cap, plinth and paving.
  ring(out, 0, -THICK, 0.6, H - 0.15, (k) => WALL[k], { doors: true });
  const I = grown(-THICK);
  I.forEach((r, k) => { const s = I[(k + 1) % I.length]; out.quad([s[0], roof, s[1]], [r[0], roof, r[1]], [r[0], H - 0.15, r[1]], [s[0], H - 0.15, s[1]], '#a9a6a2'); });
  ring(out, 0.16, -0.33, H - 0.15, H, (k) => (k === 'bp' ? PINK : CAP), { inner: true, bottom: true });
  ring(out, SHELL.plinth, 0, 0, 0.6, (k) => (k === 'fw' ? '#4d5054' : '#8a8a87'), { doors: true });
  ring(out, 0.45, 0, 0, 0.12, () => TAN);

  const R = grown(-0.2).map(([u, v]) => new THREE.Vector2(u, v));
  for (const f of THREE.ShapeUtils.triangulateShape(R, [])) {
    let [a, b, c] = f.map((i) => R[i]);
    if ((b.y - a.y) * (c.x - a.x) < (b.x - a.x) * (c.y - a.y)) [b, c] = [c, b];
    out.tri([a.x, roof, a.y], [b.x, roof, b.y], [c.x, roof, c.y], ROOF);
  }
  // The tower on the roof, and the low walls that divide it.
  out.box(plain, -1.95, 1.95, roof, H + 1.4, -1.95, 1.95, { s: DARK, b: PINK, t: ROOF }, true);
  out.box(plain, -2.05, 2.05, H + 1.4, H + 1.55, -2.05, 2.05, { s: CAP, t: ROOF }, true);
  out.box(plain, -0.14, 0.14, roof, H + 0.4, -iz + 0.34, iz - 0.34, { s: '#86888a', t: CAP }, true);
  out.box(plain, -ix + 0.34, ix - 0.34, roof, H + 0.22, -0.14, 0.14, { s: '#86888a', t: CAP }, true);

  // The slot with the entrance: lintel, joint, floor, and a block on either side.
  out.box(plain, -slot, slot, PLAN.balcony.top, H - 0.15, iz, iz + 0.4, DARK, true);
  out.box(plain, -slot, slot, 0, 0.06, iz, hl + 0.45, TAN, true);
  for (const s of [-1, 1]) out.box(plain, s * 1.21 - 0.49, s * 1.21 + 0.49, 0, 0.3, hl + 0.02, hl + 0.75, TAN, true);

  balcony(out);

  for (const s of [1, -1]) {
    const w = side(s, hw), c = side(s, ix), D = GLASS, G = GREY, T = BROWN, C = CREAM;
    for (const [a, b] of [[-hl, -recess], [recess, hl]]) out.box(w, a, b, BAND, H - 0.15, 0, 0.12, SIDE);
    for (const a of [-5.43, 5.41]) out.box(w, a - 1.575, a + 1.575, 0.6, BAND, 0, 0.06, PINK);
    ROWS.forEach((y, r) => {
      const top = r === 3;
      window(out, w, -7.64, y, 1.27, top ? [D, T] : [G, D]);
      window(out, w, -3.29, y, 1.13, top ? [G, G] : [C, C]);
      window(out, c, -1.14, y, 1.85, [D, D, D]);
      window(out, c, 1.46, y, 1.36, [D, D]);
      window(out, w, 3.27, y, 1.09, [D, D]);
      window(out, w, 7.63, y, 1.28, top ? [T, T] : [D, G]);
    });
    // The barred window with washing hung out below it.
    for (let i = 0; i < 6; i++) { const y = ROWS[1] - 0.52 + i * 0.19; out.box(c, -2.03, -0.25, y, y + 0.05, 0.16, 0.2, FRAME); }
    const hung = lift(1);
    out.box(c, -2.1, -0.18, 4.3 + hung, 4.36 + hung, 0.16, 0.26, FRAME);
    const folds = 8, da = 1.83 / folds;
    for (let i = 0; i < folds; i++) {
      const a = -2.05 + i * da, [d0, d1] = i % 2 ? [0.28, 0.18] : [0.18, 0.28];
      out.quad(c(a, 3.2 + hung, d0), c(a + da, 3.2 + hung, d1), c(a + da, 4.32 + hung, d1), c(a, 4.32 + hung, d0), '#e4e3f0');
    }
  }
  return out.geometry();
}

const EARTH = '#a08a6e', GREENS = ['#4c5a30', '#57663a', '#434f2b'];

/** The ground of the lots, up to where the scan goes on. Where that has only treetops, a hedge closes the gap below them. */
export function groundShape(edges: Edge[]) {
  const out = new Faces(), noise = (i: number) => 0.93 + 0.14 * Math.abs(Math.sin(i * 12.9898) % 1);
  for (const { lot, rect, rim } of edges) {
    const at = (u: number, y: number, v: number) => lot.site.toWorld(u, y, v), { u0, u1, v0, v1 } = level(rect);
    // Under it all, for the gaps where the scan had a tree but no ground. Only to be seen: it would lower the ground of the navigation.
    out.quad(at(rect.u0 - 1.3, -0.35, rect.v1 + 1.3), at(rect.u1 + 1.3, -0.35, rect.v1 + 1.3), at(rect.u1 + 1.3, -0.35, rect.v0 - 1.3), at(rect.u0 - 1.3, -0.35, rect.v0 - 1.3), '#87735a');
    // In squares, as one large flat face would stand out against the scan. Never twice in the same place, or it would flicker.
    const nu = Math.max(1, Math.round((u1 - u0) / 2.3)), nv = Math.max(1, Math.round((v1 - v0) / 2.3)), before = lot.rects.slice(0, lot.rects.indexOf(rect)).map(level);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const square: Rect = { u0: u0 + ((u1 - u0) * i) / nu, u1: u0 + ((u1 - u0) * (i + 1)) / nu, v0: v0 + ((v1 - v0) * j) / nv, v1: v0 + ((v1 - v0) * (j + 1)) / nv };
      for (const r of before.reduce((left, b) => left.flatMap((l) => without(l, b)), [square])) {
        const a = at(r.u0, 0, r.v1), b = at(r.u1, 0, r.v1), c = at(r.u1, 0, r.v0), d = at(r.u0, 0, r.v0);
        out.tri(a, b, c, EARTH, noise(i * 31 + j * 7));
        out.tri(a, c, d, EARTH, noise(i * 17 + j * 13 + 5));
      }
    }
    rim.forEach((p, i) => {
      const n = (i + 1) % rim.length, q = rim[n], [pu, pv] = innerRim(p, rect), [qu, qv] = innerRim(q, rect), flat = !p.low && !q.low ? -0.01 : 0; // under the squares
      out.quad(at(p.u, p.low + flat, p.v), at(pu, flat, pv), at(qu, flat, qv), at(q.u, q.low + flat, q.v), EARTH, noise(i));
      if (p.high === p.low && q.high === q.low) return;
      // Rough like foliage: every corner juts out by another bit, but the lowest and the highest.
      const rows = 6, leaf = (r: Rim, m: number, j: number): Triple => {
        const [iu, iv] = innerRim(r, rect), k = j % rows ? 0.75 * Math.abs(Math.sin(m * 7.3 + j * 4.1)) : 0;
        return at(r.u + (iu - r.u) * k, r.low + ((r.high - r.low) * j) / rows, r.v + (iv - r.v) * k);
      };
      for (let j = 0; j < rows; j++) {
        const a = leaf(p, i, j), b = leaf(q, n, j), c = leaf(q, n, j + 1), d = leaf(p, i, j + 1);
        out.tri(a, b, c, GREENS[(i + j) % 3], noise(i * 3 + j));
        out.tri(a, c, d, GREENS[(i + j * 2 + 1) % 3], noise(i * 5 + j));
      }
    });
  }
  return out.geometry();
}

/** A rectangle less another one, in up to four pieces. */
function without(a: Rect, b: Rect): Rect[] {
  const u0 = Math.max(a.u0, b.u0), u1 = Math.min(a.u1, b.u1), v0 = Math.max(a.v0, b.v0), v1 = Math.min(a.v1, b.v1);
  if (u0 >= u1 || v0 >= v1) return [a];
  return [{ ...a, v1: v0 }, { ...a, v0: v1 }, { u0: a.u0, u1: u0, v0, v1 }, { u0: u1, u1: a.u1, v0, v1 }].filter((r) => r.u1 - r.u0 > 1e-6 && r.v1 - r.v0 > 1e-6);
}

/** What closes the gate and the windows of the hall while nobody is close enough to look in. */
export function shutShape() {
  const out = new Faces(), dark = '#1c2126', g = OPENINGS[0];
  out.plate(facing(iz - 0.12), -g.half, g.half, 0, g.y1, 0, dark);
  for (const h of WINDOWS) out.plate(facing(PLAN.outer - 0.06), -h.half, h.half, h.y0, h.y1, 0, dark);
  return out.geometry();
}
