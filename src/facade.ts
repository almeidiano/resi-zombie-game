import * as THREE from 'three';
import { Faces, type Space } from './lowpoly.ts';
import { DOOR_WALL, LOT, OPENINGS, OUTLINE, PLAN, SHELL, WINDOWS, around, floorOf, innerRim, type Rim } from './sim/building.ts';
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

const ROWS = [2.34, 5.07, 7.76, 10.44], TALL = 1.28; // middle of the windows at the sides, and their height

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

function window(out: Faces, m: Space, a: number, y: number, w: number, panes: string[], tall = TALL) {
  const l = a - w / 2, b = y - tall / 2, n = panes.length, gap = 0.07, pw = (w - gap * (n + 1)) / n;
  out.box(m, l, l + w, b, b + tall, 0, 0.08, FRAME);
  panes.forEach((c, i) => { const x = l + gap + i * (pw + gap); out.plate(m, x, x + pw, b + gap, b + tall - gap, 0.1, c); });
  if (n === 3) out.box(m, l, l + w, b + tall - 0.24, b + tall - 0.19, 0.09, 0.12, FRAME);
  out.box(m, l - 0.06, l + w + 0.06, b - 0.1, b, 0, 0.16, CAP); // sill
}

/** On either side of the slot each flat has a kitchen and a bathroom, with bars in front of the windows. */
function slotWindows(out: Faces) {
  for (const s of [1, -1]) ROWS.forEach((_, k) => {
    const m = side(-s, -slot), floor = floorOf(k);
    for (const [v, w, y, tall, panes] of [[7.78, 1.1, 1.6, 1, [GLASS, GREY]], [6.85, 0.55, 1.82, 0.56, [CREAM]]] as const) {
      const a = s * v, [l, r] = [a - w / 2, a + w / 2], [b, t] = [floor + y - tall / 2, floor + y + tall / 2], n = Math.round(w / 0.11);
      window(out, m, a, floor + y, w, [...panes], tall);
      for (let i = 0; i <= n; i++) { const x = l + 0.01 + ((w - 0.02) * i) / n; out.box(m, x - 0.008, x + 0.008, b, t, 0.13, 0.146, FRAME); }
      for (const h of [b, (b + t) / 2, t - 0.02]) out.box(m, l, r, h, h + 0.02, 0.128, 0.15, FRAME);
    }
  });
}

/** Above the gate the slot goes on to the windows of the hall, over the roof of the ground floor. */
function balcony(out: Faces) {
  const { half, outer, gateWall, balcony: { floor, kerb, top } } = PLAN, wall = facing(outer), inner = behind(gateWall);
  for (const r of around(half, floor, top, WINDOWS)) out.plate(wall, r.u0, r.u1, r.y0, r.y1, 0, WALL.fw);
  for (const h of WINDOWS) out.box(wall, -h.half - 0.05, h.half + 0.05, h.y0 - 0.07, h.y0, 0, 0.06, CAP);
  out.box(wall, -half, half, 6.36, 6.42, 0, 0.03, '#45484b'); // a joint between the panels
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
  out.box(plain, -slot, slot, 10.8, H - 0.15, iz, iz + 0.4, DARK, true);
  out.box(plain, -slot, slot, 0, 0.06, iz, hl + 0.45, TAN, true);
  for (const s of [-1, 1]) out.box(plain, s * 1.21 - 0.49, s * 1.21 + 0.49, 0, 0.3, hl + 0.02, hl + 0.75, TAN, true);

  balcony(out);
  slotWindows(out);

  for (const s of [1, -1]) {
    const w = side(s, hw), c = side(s, ix), D = GLASS, G = GREY, T = BROWN, C = CREAM;
    for (const [a, b] of [[-hl, -recess], [recess, hl]]) out.box(w, a, b, 11.4, H - 0.15, 0, 0.12, SIDE);
    for (const a of [-5.43, 5.41]) out.box(w, a - 1.575, a + 1.575, 0.6, 11.4, 0, 0.06, PINK);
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
    out.box(c, -2.1, -0.18, 4.3, 4.36, 0.16, 0.26, FRAME);
    const folds = 8, da = 1.83 / folds;
    for (let i = 0; i < folds; i++) {
      const a = -2.05 + i * da, [d0, d1] = i % 2 ? [0.28, 0.18] : [0.18, 0.28];
      out.quad(c(a, 3.2, d0), c(a + da, 3.2, d1), c(a + da, 4.32, d1), c(a, 4.32, d0), '#e4e3f0');
    }
  }
  return out.geometry();
}

const EARTH = '#a08a6e', GREENS = ['#4c5a30', '#57663a', '#434f2b'];

/** The ground of the lot, up to where the scan goes on. Where that has only treetops, a hedge closes the gap below them. */
export function groundShape(rim: Rim[]) {
  const out = new Faces(), { u0, u1, v0, v1, rim: w } = LOT, noise = (i: number) => 0.93 + 0.14 * Math.abs(Math.sin(i * 12.9898) % 1);
  // In squares, as one large flat face would stand out against the scan.
  const nu = 9, nv = 9, U = (i: number) => u0 + w + ((u1 - u0 - 2 * w) * i) / nu, V = (j: number) => v0 + w + ((v1 - v0 - 2 * w) * j) / nv;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a: Triple = [U(i), 0, V(j + 1)], b: Triple = [U(i + 1), 0, V(j + 1)], c: Triple = [U(i + 1), 0, V(j)], d: Triple = [U(i), 0, V(j)];
    out.tri(a, b, c, EARTH, noise(i * 31 + j * 7));
    out.tri(a, c, d, EARTH, noise(i * 17 + j * 13 + 5));
  }
  rim.forEach((p, i) => {
    const q = rim[(i + 1) % rim.length], [pu, pv] = innerRim(p), [qu, qv] = innerRim(q);
    out.quad([p.u, p.low, p.v], [pu, 0, pv], [qu, 0, qv], [q.u, q.low, q.v], EARTH, noise(i));
    if (p.high === p.low && q.high === q.low) return;
    // Rough like foliage: every corner juts out by another bit, but the lowest and the highest.
    const rows = 6, at = (r: typeof p, n: number, j: number): Triple => {
      const [iu, iv] = innerRim(r), k = j % rows ? 0.75 * Math.abs(Math.sin(n * 7.3 + j * 4.1)) : 0;
      return [r.u + (iu - r.u) * k, r.low + ((r.high - r.low) * j) / rows, r.v + (iv - r.v) * k];
    };
    for (let j = 0; j < rows; j++) {
      const a = at(p, i, j), b = at(q, (i + 1) % rim.length, j), c = at(q, (i + 1) % rim.length, j + 1), d = at(p, i, j + 1);
      out.tri(a, b, c, GREENS[(i + j) % 3], noise(i * 3 + j));
      out.tri(a, c, d, GREENS[(i + j * 2 + 1) % 3], noise(i * 5 + j));
    }
  });
  return out.geometry();
}
