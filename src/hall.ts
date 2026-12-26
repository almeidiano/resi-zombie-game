import * as THREE from 'three';
import { Faces, ball, box, merge, tube, type Space } from './lowpoly.ts';
import { LEAVES, PLAN, SHELL, SITES, WINDOWS, around, floorOf, parapetAt, type Site } from './sim/building.ts';
import type { Point, Triple } from './sim/util.ts';

// The hall and the stairs inside the building, put together from a few pieces: wall, door, steps, lamp.
// It is drawn from the numbers in src/sim/building.ts, which also decide what is solid, so that changing the
// width of the hall or of the stairs there moves everything here along.

const { half, mid, room, riser, tread, steps, stairs, landing, back, front, outer, gateWall, gate, window: win, parapet } = PLAN;
const last = PLAN.storeys - 1, sky = floorOf(last) + room, rise = steps * riser, end = SHELL.hl - SHELL.slotDepth;

const CEILING = '#d2d6d9', SLAB = '#7d8081', JOINT = '#626566', SKIRT = '#85878a', TREAD = '#54575a', RISER = '#b4b6b3';
const WHITE = '#ebe8df', GRILLE = '#efece4', GROUT = '#747b7e', TILE = '#dbe1e3', GREY = '#8f9294';

// ---------- planes to build on: a to the right for whoever looks at them

const plain: Space = (u, y, v) => [u, y, v];
const leftWall: Space = (a, y, d) => [-half + d, y, -a], rightWall: Space = (a, y, d) => [half - d, y, a];
/** Looking out, and looking in. */
const facingIn = (v: number): Space => (a, y, d) => [-a, y, v - d], facingOut = (v: number): Space => (a, y, d) => [a, y, v + d];
const wallOf = (s: number) => (s < 0 ? leftWall : rightWall);
/** From v to a on a side wall. */
const along = (s: number, v0: number, v1: number): [number, number] => (s < 0 ? [-Math.max(v0, v1), -Math.min(v0, v1)] : [Math.min(v0, v1), Math.max(v0, v1)]);

// ---------- pieces

type Hole = { half: number; y0: number; y1: number };
/** Plaster in one colour, or tiles, which may have a grain like wood. */
type Finish = { color: string; tile?: { w: number; h: number; grout: string; grain?: string } };
const TILES: Finish = { color: TILE, tile: { w: 0.49, h: 0.4, grout: GROUT } };
const SEAM = 0.005;
const shadeOf = (i: number, j: number) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return 0.95 + 0.08 * (n - Math.floor(n)); };

/** A wall, with holes in its middle one above the other. Tiles are laid from `o`, so that walls in several pieces match. */
function wall(out: Faces, m: Space, a0: number, a1: number, y0: number, y1: number, { color, tile }: Finish, holes: Hole[] = [], o: [a: number, y: number] = [a0, y0]) {
  const c = (a0 + a1) / 2;
  for (const r of around((a1 - a0) / 2, y0, y1, holes)) {
    const [l, h] = [c + r.u0, c + r.u1];
    if (!tile) { out.plate(m, l, h, r.y0, r.y1, 0, color); continue; }
    const { w: tw, h: th, grout, grain } = tile;
    out.plate(m, l, h, r.y0, r.y1, 0, grout);
    for (let i = Math.floor((l - o[0]) / tw + 1e-6); o[0] + i * tw < h - 1e-6; i++) for (let j = Math.floor((r.y0 - o[1]) / th + 1e-6); o[1] + j * th < r.y1 - 1e-6; j++) {
      const [x0, x1] = [Math.max(l, o[0] + i * tw + SEAM), Math.min(h, o[0] + (i + 1) * tw - SEAM)], [z0, z1] = [Math.max(r.y0, o[1] + j * th + SEAM), Math.min(r.y1, o[1] + (j + 1) * th - SEAM)];
      if (x1 <= x0 || z1 <= z0) continue;
      out.plate(m, x0, x1, z0, z1, 0.004, color, shadeOf(i, j));
      if (grain) for (const k of [0.3, 0.68]) { const z = o[1] + (j + k + 0.2 * shadeOf(i + 9, j) - 0.2) * th; if (z > z0 && z + 0.02 < z1) out.plate(m, x0, x1, z, z + 0.02, 0.006, grain); }
    }
  }
}
const skirting = (out: Faces, m: Space, a0: number, a1: number, y: number) => out.box(m, a0, a1, y, y + 0.09, 0, 0.015, SKIRT);
const ceiling = (out: Faces, v0: number, v1: number, y: number, u0 = -half, u1 = half) => out.quad([u0, y, v0], [u1, y, v0], [u1, y, v1], [u0, y, v1], CEILING);

/** Slabs of dark granite with joints between them. */
function floor(out: Faces, u0: number, u1: number, v0: number, v1: number, y: number) {
  const nu = Math.max(1, Math.round((u1 - u0) / 0.98)), nv = Math.max(1, Math.round((v1 - v0) / 0.98)), du = (u1 - u0) / nu, dv = (v1 - v0) / nv, s = 0.006;
  out.quad([u0, y, v1], [u1, y, v1], [u1, y, v0], [u0, y, v0], JOINT);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const [a, b, c, d] = [u0 + i * du + s, u0 + (i + 1) * du - s, v0 + j * dv + s, v0 + (j + 1) * dv - s], h = y + 0.004;
    out.quad([a, h, d], [b, h, d], [b, h, c], [a, h, c], SLAB, shadeOf(i + y * 7, j));
  }
}

interface Door { leaf: string; frame: string; /** Panels, a strip of glass, or nothing on it. */ look?: 'panels' | 'glass'; grille?: string }
const DOOR = { w: 0.86, h: 2.08 };
/** A door that never opens, with the barred gate most people here have in front of it. @param a its middle */
function door(out: Faces, m: Space, a: number, y: number, { leaf, frame, look, grille = GRILLE }: Door) {
  const w = DOOR.w / 2, h = DOOR.h, f = 0.055;
  out.plate(m, a - w + f, a + w - f, y, y + h - f, 0.012, leaf);
  if (look === 'panels') for (const [b, c] of [[0.14, 0.86], [1.02, 1.36], [1.5, 1.88]]) for (const s of [-1, 1]) out.box(m, a + s * 0.18 - 0.13, a + s * 0.18 + 0.13, y + b, y + c, 0.012, 0.024, leaf);
  if (look === 'glass') out.plate(m, a + 0.12, a + 0.2, y + 0.75, y + 1.65, 0.016, '#c9d3d6');
  for (const s of [-1, 1]) out.box(m, a + (s < 0 ? -w : w - f), a + (s < 0 ? -w + f : w), y, y + h, 0, 0.05, frame);
  out.box(m, a - w, a + w, y + h - f, y + h, 0, 0.05, frame);
  const n = 7, [l, r] = [a - w + 0.03, a + w - 0.03];
  for (let i = 0; i <= n; i++) { const x = l + ((r - l) * i) / n, t = i % n ? 0.008 : 0.016; out.box(m, x - t, x + t, y + 0.03, y + h - 0.03, 0.07, 0.085, grille); }
  for (const b of [0.03, 0.62, 1.2, 1.76, h - 0.05]) out.box(m, l, r, y + b, y + b + 0.022, 0.066, 0.09, grille);
  out.box(m, r - 0.13, r - 0.01, y + 0.93, y + 1.05, 0.06, 0.105, '#d8d3c4'); // the lock
}

/** Where the doors of a storey are on the side walls. */
const DOORS = [stairs + 2.01, stairs + 0.96];

/**
 * One flight of eight steps. @param v where the first step rises, @param to the direction it goes: -1 is away from the entrance
 * @param below whether one can see its underside
 */
function flight(out: Faces, u0: number, u1: number, v: number, to: 1 | -1, y: number, below: boolean) {
  const face = (w: number): Space => (to < 0 ? facingOut(w) : facingIn(w)), flip = (a: number, b: number): [number, number] => (to < 0 ? [a, b] : [-b, -a]);
  const deck = (a: number, b: number, h: number, color: string, shade: number) => { const [c, d] = [Math.min(a, b), Math.max(a, b)]; out.quad([u0, h, d], [u1, h, d], [u1, h, c], [u0, h, c], color, shade); };
  const lip = 0.025, thick = 0.11;
  for (let i = 0; i < steps; i++) {
    const w = v + to * i * tread, h = y + i * riser, next = w + to * tread;
    out.plate(face(w), ...flip(u0, u1), h, h + riser - 0.03, 0, RISER, shadeOf(i, y));
    out.box(face(w), ...flip(u0, u1), h + riser - 0.03, h + riser, 0, lip, TREAD); // the edge of the step juts out
    if (i < steps - 1) deck(w, next, h + riser, TREAD, shadeOf(i, y + 3));
    if (!below) continue;
    // Seen from the flight under it, the steps show on the underside as well.
    const low = h - thick, a = Math.min(w, next), b = Math.max(w, next);
    if (i < steps - 1) out.quad([u0, low + riser, a], [u1, low + riser, a], [u1, low + riser, b], [u0, low + riser, b], CEILING);
    if (to < 0 || i < steps - 1) out.plate(to < 0 ? facingIn(w) : facingOut(w), ...(to < 0 ? [-u1, -u0] as const : [u0, u1] as const), low, low + riser, 0, CEILING);
  }
  // A band along both walls, where the skirting follows the steps.
  const slope = riser / tread, far = v + to * (steps - 1) * tread, top = y + rise;
  for (const [u, s] of [[u0, 1], [u1, -1]]) {
    const x = u + s * 0.012, low = (w: number) => y + Math.abs(w - v) * slope + riser;
    const [a, b, c, d]: Triple[] = [[x, low(v) - riser, v], [x, top - 0.05, far], [x, top + 0.11, far], [x, low(v) + 0.09, v]];
    if (s * to < 0) out.quad(a, b, c, d, SKIRT); else out.quad(b, a, d, c, SKIRT);
  }
}

/** A bulb in a plain socket under the ceiling. `lamps` gets the place its light comes from. */
function lamp(out: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], lamps: Triple[], u: number, y: number, v: number) {
  lamps.push([u, y - 0.25, v]);
  out.push(tube(0.055, 0.07, 0.035, '#e9e7e0', { p: [u, y - 0.018, v], seg: 8 }), tube(0.03, 0.034, 0.07, '#d9d6cc', { p: [u, y - 0.065, v], seg: 7 }));
  glow.push(ball(0.052, '#ffffff', { p: [u, y - 0.145, v], s: [1, 1.2, 1], jitter: 0 }));
}

/** A flat round one. */
function plafond(out: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], lamps: Triple[], u: number, y: number, v: number) {
  lamps.push([u, y - 0.25, v]);
  out.push(tube(0.17, 0.15, 0.045, '#cfc8b4', { p: [u, y - 0.022, v], seg: 10 }));
  glow.push(tube(0.1, 0.07, 0.04, '#ffffff', { p: [u, y - 0.062, v], seg: 9, jitter: 0 }));
}

/** The same as a lamp, on the wall over a landing. */
function wallLamp(out: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], lamps: Triple[], u: number, y: number, v: number) {
  lamps.push([u, y, v + 0.25]);
  const r: Triple = [Math.PI / 2, 0, 0];
  out.push(tube(0.055, 0.07, 0.035, '#e9e7e0', { p: [u, y, v + 0.018], r, seg: 8 }), tube(0.03, 0.034, 0.07, '#d9d6cc', { p: [u, y, v + 0.065], r, seg: 7 }));
  glow.push(ball(0.052, '#ffffff', { p: [u, y, v + 0.145], jitter: 0 }));
}

function mat(out: Faces, u: number, v: number, y: number, w: number, d: number, color: string, letters?: string) {
  out.box((a, h, e) => [u + a, y + h, v + e], -w / 2, w / 2, 0, 0.018, -d / 2, d / 2, color);
  // Too small to read from any distance: a row of blocks stands for the words.
  if (letters) for (let i = 0; i < 8; i++) if (i !== 3) { const x = u - w * 0.36 + i * w * 0.095; out.quad([x, y + 0.02, v + 0.045], [x + w * 0.06, y + 0.02, v + 0.045], [x + w * 0.06, y + 0.02, v - 0.045], [x, y + 0.02, v - 0.045], letters); }
}

/** A pot with long pointed leaves. */
function plant(u: number, y: number, v: number, { pot = '#e6e3da', leaf = '#3f6b2f', size = 1, leaves = 13 } = {}) {
  const out = [tube(0.13 * size, 0.095 * size, 0.2 * size, pot, { p: [u, y + 0.1 * size, v], seg: 8 }), tube(0.115 * size, 0.115 * size, 0.01, '#3b2f26', { p: [u, y + 0.2 * size, v], seg: 8 })];
  for (let i = 0; i < leaves; i++) {
    const a = i * 2.4, tilt = 0.25 + (i % 4) * 0.24, long = (0.36 + (i % 3) * 0.07) * size;
    const g = box(0.055 * size, long, 0.012, leaf, { p: [0, long / 2, 0], tx: 0.15, jitter: 0.2 });
    out.push(g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(u, y + 0.2 * size, v), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, a, 0, 'YXZ')), new THREE.Vector3(1, 1, 1))));
  }
  return out;
}

/** A Christmas stocking on a door, or whatever else hangs there. */
function stocking(out: Faces, m: Space, a: number, y: number, color: string) {
  out.box(m, a - 0.055, a + 0.055, y - 0.26, y, 0.02, 0.055, color);
  out.box(m, a - 0.055, a + 0.12, y - 0.36, y - 0.26, 0.02, 0.055, color);
  out.box(m, a - 0.065, a + 0.065, y - 0.05, y + 0.02, 0.018, 0.06, '#e8dcc0');
}

function extinguisher(out: THREE.BufferGeometry[], u: number, y: number, v: number) {
  out.push(
    tube(0.075, 0.075, 0.46, '#a3191c', { p: [u, y, v], seg: 8 }), tube(0.03, 0.07, 0.06, '#a3191c', { p: [u, y + 0.26, v], seg: 8 }),
    box(0.05, 0.05, 0.12, '#1d1e20', { p: [u, y + 0.32, v] }), box(0.155, 0.16, 0.1, '#e6e2d6', { p: [u, y + 0.02, v] }), tube(0.015, 0.012, 0.4, '#1d1e20', { p: [u - 0.05, y + 0.1, v + 0.09], r: [0.12, 0, 0], seg: 5 }),
  );
}

/** A wreath with red berries on a door. */
function wreath(out: THREE.BufferGeometry[], m: Space, a: number, y: number) {
  for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2; out.push(ball(i % 3 ? 0.055 : 0.032, i % 3 ? '#23391f' : '#a01822', { p: m(a + Math.cos(t) * 0.14, y + Math.sin(t) * 0.14, i % 3 ? 0.11 : 0.15), detail: 0, jitter: 0.2 })); }
}

/** A patch of bare wall where the plaster came off: how far it reaches to the left and right at each height. */
function bare(out: Faces, m: Space, y: number, d: number, color: string, rows: [y: number, a0: number, a1: number][]) {
  const tall = (sky - y) / 4; // the shapes are drawn for a wall of 4 m
  rows.slice(1).forEach(([h1, a, b], i) => { const [g1, p, q] = rows[i], h = h1 * tall, g = g1 * tall; out.quad(m(p, y + g, d), m(q, y + g, d), m(b, y + h, d), m(a, y + h, d), color, shadeOf(i, 3)); });
}

/** A flat spot with a ragged edge, such as where paint came off. `r` are the distances from its middle, going round. */
function spot(out: Faces, m: Space, a: number, y: number, d: number, color: string, r: number[], tall = 1) {
  const at = (i: number) => { const t = ((i % r.length) / r.length) * Math.PI * 2; return m(a + Math.cos(t) * r[i % r.length], y + Math.sin(t) * r[i % r.length] * tall, d); };
  r.forEach((_, i) => out.tri(m(a, y, d), at(i), at(i + 1), color));
}

const socket = (out: Faces, m: Space, a: number, y: number) => { out.box(m, a - 0.04, a + 0.04, y - 0.06, y + 0.06, 0, 0.012, WHITE); out.plate(m, a - 0.012, a + 0.012, y - 0.02, y + 0.02, 0.014, '#8d8f8f'); };

// ---------- storeys

interface Storey {
  walls: Finish;
  /** The wall with the window, if it is another. */
  front?: Finish;
  /** Front to back, on the left and on the right. */
  doors: Record<'left' | 'right', [Door, Door]>;
}
const YELLOW = '#c9b684', OCHRE = '#ad8f58';
const WOOD = '#6d3627', CRIMSON = '#5a1f1b';
const PLAIN: Door = { leaf: '#e4ddcc', frame: WHITE, look: 'panels' };
const STOREYS: Storey[] = [
  {
    walls: { color: '#cfbc93' },
    doors: {
      left: [{ leaf: WOOD, frame: WHITE, look: 'glass' }, { leaf: '#e3dccb', frame: WHITE, look: 'panels' }],
      right: [{ leaf: '#e6e0d0', frame: WHITE, look: 'panels' }, { leaf: '#ded6c2', frame: WHITE, look: 'panels' }],
    },
  },
  {
    walls: TILES,
    doors: {
      left: [{ leaf: CRIMSON, frame: '#4a1c19' }, { leaf: CRIMSON, frame: '#e2ddd2', look: 'glass' }],
      right: [{ leaf: '#8d918f', frame: '#3a2724', look: 'panels' }, { leaf: '#a77f27', frame: '#8f6c22', look: 'panels', grille: '#d8c078' }],
    },
  },
  { walls: { color: YELLOW }, doors: { left: [PLAIN, PLAIN], right: [PLAIN, PLAIN] } },
  {
    walls: { color: YELLOW }, front: { color: '#a59c8b', tile: { w: 0.6, h: 0.36, grout: '#bdb4a1', grain: '#958b79' } },
    doors: { left: [PLAIN, PLAIN], right: [PLAIN, PLAIN] },
  },
];

/** The walls of the stairs that lead up from each storey: beside the first flight, given v, around the landing, and beside the second. */
const STAIRS: { first(v: number): Finish; turn: Finish; second: Finish }[] = [
  { first: () => ({ color: GREY }), turn: TILES, second: TILES },
  { first: (v) => (v > landing + 0.5 ? TILES : { color: OCHRE }), turn: { color: OCHRE }, second: { color: '#bba36e' } },
  { first: () => ({ color: YELLOW }), turn: { color: '#c6ad6a' }, second: { color: YELLOW } },
];

/** The hall of a storey. */
function hall(k: number, faces: Faces, solid: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], lamps: Triple[]) {
  const y = floorOf(k), top = y + room, { walls, front: frontWall = walls, doors } = STOREYS[k], wallV = k ? front : gateWall;

  floor(faces, -half, half, stairs, wallV, y);
  ceiling(faces, k === last ? back : stairs, wallV, top);
  for (const s of [-1, 1]) {
    const m = wallOf(s), [a0, a1] = along(s, stairs, wallV), list = s < 0 ? doors.left : doors.right;
    wall(faces, m, a0, a1, y, top, walls, [], [s * stairs, y]);
    const at = DOORS.map((v) => (s < 0 ? -v : v)), edges = [a0, ...at.flatMap((a) => [a - DOOR.w / 2, a + DOOR.w / 2]).sort((a, b) => a - b), a1];
    for (let i = 0; i < edges.length; i += 2) skirting(faces, m, edges[i], edges[i + 1], y);
    at.forEach((a, i) => door(faces, m, a, y, list[i]));
  }
  (k === last ? plafond : lamp)(solid, glow, lamps, 0, top, (stairs + wallV) / 2);

  // The front wall, with the gate or a window.
  const inner = facingIn(wallV);
  if (k) {
    const hole = WINDOWS[k - 1], { half: w, y0, y1 } = hole;
    wall(faces, inner, -half, half, y, top, frontWall, [hole]);
    skirting(faces, inner, -half, half, y);
    // The way through the wall, plastered white, and what is at its far end.
    faces.quad([-w, y0, outer], [w, y0, outer], [w, y0, wallV], [-w, y0, wallV], '#dcdfdf');
    faces.quad([-w, y1, wallV], [w, y1, wallV], [w, y1, outer], [-w, y1, outer], '#c9cccc');
    faces.quad([-w, y0, outer], [-w, y0, wallV], [-w, y1, wallV], [-w, y1, outer], '#d3d6d6');
    faces.quad([w, y0, wallV], [w, y0, outer], [w, y1, outer], [w, y1, wallV], '#d3d6d6');
    if (k === 1) for (let i = 1; i < 16; i++) { const u = -w + (2 * w * i) / 16; faces.box(plain, u - 0.009, u + 0.009, y0, y1, outer - 0.05, outer - 0.032, WHITE, true); }
    if (k === last) panes(faces, hole);
  } else {
    const g = gate.half, h = y + gate.height;
    wall(faces, inner, -half, half, y, top, walls, [{ half: g, y0: y, y1: h }]);
    for (const s of [-1, 1]) skirting(faces, inner, s < 0 ? -half : g, s < 0 ? -g : half, y);
    faces.quad([-g, y, end], [g, y, end], [g, y, wallV], [-g, y, wallV], SLAB);
    faces.quad([-g, h, wallV], [g, h, wallV], [g, h, end], [-g, h, end], CEILING);
    faces.quad([-g, y, end], [-g, y, wallV], [-g, h, wallV], [-g, h, end], '#b9ab8a');
    faces.quad([g, y, wallV], [g, y, end], [g, h, end], [g, h, wallV], '#b9ab8a');
    for (const l of LEAVES) leaf(faces, l, y);
    for (const s of [-1, 1]) { const [a0, a1] = along(s, front - 0.3, front); faces.box(wallOf(s), a0, a1, y, top, 0, 0.035, walls.color); faces.box(wallOf(s), a0, a1, y, y + 0.09, 0, 0.05, SKIRT); } // it carries the wall upstairs
  }

  // The end of the wall between the flights: under the stairs it goes on to the left, with the store room behind it.
  if (k === last) return;
  wall(faces, facingOut(stairs), k ? -mid : -half, mid, y, top, walls);
  if (!k) skirting(faces, facingOut(stairs), -half + 0.86, mid, y);
}

/** Two panes in a metal frame, hinged at the top and pushed open. */
function panes(out: Faces, { half: w, y0, y1 }: Hole) {
  const metal = '#8f9598', v = outer - 0.04;
  for (const [a, b] of [[-w, -w + 0.03], [-0.02, 0.02], [w - 0.03, w]]) out.box(plain, a, b, y0, y1, v - 0.02, v + 0.02, metal, true);
  for (const h of [y0, y1 - 0.03]) out.box(plain, -w, w, h, h + 0.03, v - 0.02, v + 0.02, metal, true);
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-w + 0.04, -0.03] : [0.03, w - 0.04], swing = (h: number): number => v + (y1 - 0.03 - h) * 0.75, low = y0 + 0.1;
    const p: Triple[] = [[a, low, swing(low)], [b, low, swing(low)], [b, y1 - 0.03, v], [a, y1 - 0.03, v]];
    out.quad(p[0], p[1], p[2], p[3], '#d5dddd'); out.quad(p[3], p[2], p[1], p[0], '#d5dddd');
    for (const h of [low, y1 - 0.06]) out.box((c, d, e) => [c, h + d, swing(h) + e], a, b, 0, 0.025, -0.012, 0.012, metal, true);
  }
}

const GAP = 0.06; // how far below the top of a step the walls over and under a flight meet: inside the flight
/** The stretches of the two flights: one for each step, from where to where, and how high it lies over the storey below. */
const UP = Array.from({ length: steps - 1 }, (_, i) => ({ v0: stairs - (i + 1) * tread, v1: stairs - i * tread, h: (i + 1) * riser }));
const BACK = Array.from({ length: steps - 1 }, (_, i) => ({ v0: landing + i * tread, v1: landing + (i + 1) * tread, h: rise + (i + 1) * riser }));

/** Up from a storey on the right, across the landing, and back on the left. */
function stairwell(k: number, faces: Faces, solid: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], lamps: Triple[]) {
  const y = floorOf(k), rest = y + rise, open = k + 1 === last, { first, turn, second } = STAIRS[k], over = open ? sky : rest + PLAN.storey - 0.12;
  flight(faces, mid, half, stairs, -1, y, k > 0);
  flight(faces, -half, -mid, landing, 1, rest, k > 0);
  floor(faces, -half, half, back, landing, rest);
  if (k) faces.quad([-half, rest - 0.12, back], [half, rest - 0.12, back], [half, rest - 0.12, landing], [-half, rest - 0.12, landing], CEILING);

  // The edge of the floor above, as seen from the stairs. On the right of the top storey the parapet has it.
  wall(faces, facingIn(stairs), mid, half, y + room, y + PLAN.storey - riser, second); // up to the last step
  if (!open) wall(faces, facingIn(stairs), -half, -mid, y + room, y + PLAN.storey, first(stairs));

  /** The wall beside a flight, from its steps to the same flight a storey higher. `s` is 1 where a plane runs along v, -1 where it runs back. */
  const beside = (m: Space, s: number, list: typeof UP, finish: (v: number) => Finish, parapetOnly = false) => {
    for (const { v0, v1, h } of list) {
      const e = 0.002, [a0, a1] = s > 0 ? [v0 - e, v1 + e] : [-v1 - e, -v0 + e], low = y + h - GAP, f = finish((v0 + v1) / 2);
      if (parapetOnly) faces.quad(m(a0, low, 0), m(a1, low, 0), m(a1, parapetAt(s * a1), 0), m(a0, parapetAt(s * a0), 0), f.color);
      else wall(faces, m, a0, a1, low, open ? sky : low + PLAN.storey, f, [], [s * stairs, y]);
    }
  };
  const midLeft: Space = (a, h, d) => [-mid - d, h, a], midRight: Space = (a, h, d) => [mid + d, h, -a];
  beside(rightWall, 1, UP, first);
  beside(leftWall, -1, BACK, () => second);
  beside(midRight, -1, UP, first, open);
  beside(midLeft, 1, BACK, () => second, open);
  wall(faces, facingIn(landing), -mid, mid, rest, open ? parapetAt(landing) : over, turn);
  const inward = facingOut(back);
  wall(faces, inward, -half, half, rest, over, turn);
  skirting(faces, inward, -half, half, rest);
  for (const s of [-1, 1]) { const [a0, a1] = along(s, back, landing); wall(faces, wallOf(s), a0, a1, rest, over, turn, [], [s * stairs, y]); skirting(faces, wallOf(s), a0, a1, rest); }
  wallLamp(solid, glow, lamps, open ? 0 : (half + mid) / 2, rest + 2.05, back);
  if (open) ledge(faces);
}

/** The parapet of the top storey: across the right half of the hall, and down along the last flight. */
function ledge(out: Faces) {
  const y = floorOf(last), h = y + parapet.height, v = stairs + parapet.thick, { color } = STOREYS[last].walls, cap = '#d2bd88';
  out.plate(facingOut(v), -mid, half, y, h, 0, '#d8c899');
  skirting(out, facingOut(v), -mid, half, y);
  out.plate(facingIn(stairs), -half, -mid, y - PLAN.storey + room, h, 0, color);
  out.plate((a, b, d) => [-mid - d, b, a], stairs, v, y, h, 0, color);
  out.quad([-mid, h, v], [half, h, v], [half, h, stairs], [-mid, h, stairs], cap);
  out.quad([-mid, h, stairs], [mid, h, stairs], [mid, parapetAt(landing), landing], [-mid, parapetAt(landing), landing], cap);
}

/** One leaf of the gate: bars in a frame. */
function leaf(out: Faces, { u0, v0, u1, v1 }: (typeof LEAVES)[number], y: number) {
  const long = Math.hypot(u1 - u0, v1 - v0), du = (u1 - u0) / long, dv = (v1 - v0) / long;
  const m: Space = (a, h, d) => [u0 + du * a - dv * d, y + h, v0 + dv * a + du * d];
  const t = 0.016, h = gate.height - 0.04;
  for (const a of [0, long - 0.035]) out.box(m, a, a + 0.035, 0.03, h, -t, t, GRILLE, true);
  for (const b of [0.03, 0.75, 1.02, h - 0.035]) out.box(m, 0.035, long - 0.035, b, b + 0.035, -t, t, GRILLE, true);
  for (let i = 1; i < 7; i++) { const a = (long * i) / 7; out.box(m, a - 0.008, a + 0.008, 0.06, h - 0.03, -0.008, 0.008, GRILLE, true); }
}

/** What people have put on the floors and walls. */
function belongings(faces: Faces, solid: THREE.BufferGeometry[]) {
  // Ground floor: the store room with the notice board over its door.
  const y = floorOf(0), store = facingOut(stairs), a = -half + 0.43;
  const w = 0.4, h = 1.55;
  faces.box(store, a - w - 0.03, a + w + 0.03, y, y + h + 0.03, 0, 0.02, WHITE);
  for (const [b, c] of [[0.12, 0.62], [0.72, 1.02], [1.1, 1.46]]) for (const s of [-1, 1]) faces.box(store, a + s * 0.19 - 0.14, a + s * 0.19 + 0.14, y + b, y + c, 0.02, 0.034, '#f4f2ec');
  faces.box(store, a + w - 0.09, a + w - 0.02, y + 0.78, y + 0.81, 0.02, 0.06, '#55585a');
  faces.box(store, a - w, a + w, y + 1.62, y + 2.2, 0, 0.03, '#d9d6cc');
  faces.plate(store, a - w + 0.03, a + w - 0.03, y + 1.65, y + 2.17, 0.032, '#17181a');
  faces.plate(store, a - 0.33, a - 0.07, y + 1.96, y + 2.12, 0.036, '#e3c63f');
  faces.plate(store, a - 0.33, a - 0.09, y + 1.72, y + 1.9, 0.036, '#e9e9e4');
  socket(faces, store, -mid - 0.22, y + 0.45);
  socket(faces, store, -mid - 0.22, y + 1.3);

  // Towards the gate: the meters on the left; pictures and the extinguisher on the right; a plant on either side.
  const meters = -(stairs + 4.15);
  faces.box(leftWall, meters - 0.32, meters + 0.32, y + 1.02, y + 1.62, 0, 0.05, '#dfe1df');
  faces.box(leftWall, meters - 0.27, meters + 0.27, y + 1.07, y + 1.57, 0.05, 0.062, '#eceeec');
  for (const s of [-1, 1]) for (const b of [1.2, 1.42]) faces.plate(leftWall, meters + s * 0.13 - 0.05, meters + s * 0.13 + 0.05, y + b, y + b + 0.015, 0.064, '#8a8d8d');
  const palm = stairs + 3.8, field = stairs + 4.55, red = stairs + 4.2;
  faces.box(rightWall, palm - 0.32, palm + 0.32, y + 1.55, y + 2.05, 0, 0.03, '#e8e8e4');
  for (let i = 0; i < 7; i++) { const t = (i / 6 - 0.5) * 2.2; faces.tri(rightWall(palm - 0.04, y + 1.64, 0.033), rightWall(palm + 0.04 + Math.sin(t) * 0.25, y + 1.67 + Math.cos(t) * 0.28, 0.033), rightWall(palm + Math.sin(t) * 0.28, y + 1.7 + Math.cos(t) * 0.31, 0.033), '#22272b'); }
  faces.box(rightWall, field - 0.29, field + 0.29, y + 1.36, y + 1.8, 0, 0.03, '#d8d6c8');
  faces.plate(rightWall, field - 0.26, field + 0.26, y + 1.39, y + 1.54, 0.032, '#8a9a45');
  faces.plate(rightWall, field - 0.26, field + 0.26, y + 1.54, y + 1.77, 0.032, '#cfdce0');
  faces.plate(rightWall, field - 0.02, field + 0.18, y + 1.5, y + 1.7, 0.034, '#4d6b2f');
  for (const s of [-1, 1]) socket(faces, wallOf(s), s * (front + 0.14), y + 1.1);
  extinguisher(solid, half - 0.1, y + 1.18, red);
  solid.push(
    ...plant(half - 0.26, y, gateWall - 0.95, { size: 1.5, leaves: 16 }), ...plant(-half + 0.24, y, stairs + 4.35, { size: 1.4, pot: '#2b3540', leaf: '#35602c', leaves: 16 }),
  );
  mat(faces, 0, gateWall - 0.42, y, 0.62, 0.38, '#a5232a', '#e9d9c9');
  DOORS.forEach((v, i) => {
    for (const s of [-1, 1]) mat(faces, s * (half - 0.28), v, y, 0.36, 0.62, i ? '#245a35' : '#1f5230');
    stocking(faces, leftWall, -v, y + 1.72, i ? '#a8763c' : '#c9a66b');
    stocking(faces, rightWall, v, y + 1.7, '#b57a45');
  });
  // The landing: a pot in the corner.
  solid.push(...plant(half - 0.24, y + rise, back + 0.24, { size: 1.5, pot: '#23262b', leaf: '#2c5127', leaves: 18 }));

  // First floor.
  const z = floorOf(1), inner = facingIn(front);
  mat(faces, half - 0.3, DOORS[0], z, 0.4, 0.62, '#1f5c62');
  mat(faces, -half + 0.3, DOORS[1], z, 0.4, 0.66, '#1a1b1d', '#d9d6cc');
  faces.box(inner, half - 0.48, half - 0.24, z + 0.3, z + 0.56, 0, 0.015, '#8d9396');
  faces.plate(inner, half - 0.46, half - 0.26, z + 0.32, z + 0.54, 0.017, '#1d2733');
  socket(faces, rightWall, stairs + 0.28, z + 1.25);
  const pot: Triple = [0.05, z + win.sill, front + 0.09];
  solid.push(tube(0.075, 0.055, 0.12, '#c9c6bd', { p: [pot[0], pot[1] + 0.06, pot[2]], seg: 7 }));
  for (let i = 0; i < 7; i++) solid.push(ball(0.04, i % 3 ? '#c4202c' : '#3f6b2f', { p: [pot[0] + Math.sin(i * 2.4) * 0.075, pot[1] + 0.17 + (i % 3) * 0.04, pot[2] + Math.cos(i * 2.4) * 0.06], detail: 0 }));
  // A thin pipe down the wall beside the stairs.
  const [p0, p1] = [-(stairs + 0.05), -(landing + 0.55)];
  faces.quad(leftWall(p0, z + 2.02, 0.012), leftWall(p1, z + 0.95, 0.012), leftWall(p1, z + 0.98, 0.012), leftWall(p0, z + 2.05, 0.012), '#e4e6e4');

  // Second floor.
  const x = floorOf(2), green = '#1f6a5e', maroon = '#6a2222';
  extinguisher(solid, 0.12, x + 1.08, front - 0.1);
  faces.plate(facingIn(front), 0.62, 0.8, x + 1.2, x + 1.45, 0.006, '#efeee8');
  socket(faces, facingIn(front), -0.75, x + 1.1);
  socket(faces, facingOut(stairs), 0, x + 1.2);
  socket(faces, facingOut(stairs), 0, x + 0.4);
  socket(faces, rightWall, stairs + 0.28, x + 1.2);
  mat(faces, half - 0.3, DOORS[0], x, 0.4, 0.62, '#b0201f');
  mat(faces, half - 0.3, DOORS[1], x, 0.44, 0.68, maroon);
  faces.box((a, h, e) => [half - 0.3 + a, x + h, DOORS[1] + e], -0.16, 0.16, 0.018, 0.021, -0.27, 0.27, green);
  wreath(solid, rightWall, DOORS[1], x + 1.55);
  for (let i = 0; i < 14; i++) solid.push(ball(0.035 + 0.012 * (i % 2), i % 5 === 4 ? '#c9a13a' : '#b3121f', { p: rightWall(DOORS[1] - DOOR.w / 2 - 0.01 + 0.02 * Math.sin(i * 2), x + 2.02 - i * 0.06, 0.1), detail: 0 }));

  // Third floor.
  const t = floorOf(last), wood = facingIn(front), low = floorOf(last - 1) + rise;
  for (const u of [-0.22, -0.5]) solid.push(...plant(u, t, front - 0.2, { size: 0.85, pot: '#1d1f22', leaf: '#33522b', leaves: 9 }));
  faces.box(wood, 0.92, 1.16, t + 0.28, t + 0.5, 0, 0.012, '#d9d6cc');
  socket(faces, wood, -half + 0.12, t + 1.15);
  mat(faces, half - 0.3, DOORS[1], t, 0.42, 0.7, '#a01a24');
  mat(faces, -half + 0.3, DOORS[1], t, 0.42, 0.66, '#c8641f', '#2a1c14');
  mat(faces, -half + 0.3, DOORS[0], t, 0.4, 0.62, '#3a2620');
  for (const e of [-0.2, 0, 0.2]) faces.box((a, h, d) => [-half + 0.3 + a, t + h, DOORS[0] + e + d], -0.19, 0.19, 0.018, 0.02, -0.035, 0.035, '#7a4a34');
  for (const v of DOORS) wreath(solid, leftWall, -v, t + 1.58);
  faces.box(rightWall, DOORS[0] - 0.1, DOORS[0] + 0.3, t + 0.72, t + 1.14, 0.09, 0.15, '#39434c');
  for (const s of [-1, 1]) socket(faces, wallOf(s), s * (stairs + 0.3), t + 1.2);
  const across = stairs + parapet.thick, h1 = t + parapet.height;
  socket(faces, facingOut(across), -mid + 0.12, t + 0.85);
  socket(faces, facingOut(across), -mid + 0.12, t + 0.32);
  faces.box(facingOut(across), half - 0.46, half - 0.08, h1 - 0.32, h1 + 0.012, 0, 0.015, '#1f4d9c'); // a towel
  faces.box(plain, half - 0.46, half - 0.08, h1, h1 + 0.014, stairs, across, '#1f4d9c');
  faces.box(facingIn(stairs), -half + 0.08, -half + 0.46, h1 - 0.24, h1 + 0.012, 0, 0.015, '#1f4d9c');
  // A hatch in the ceiling that has seen better days, and where the paint came off.
  const up: Space = (u, v, d) => [u, sky - d, v];
  spot(faces, up, half - 0.5, front - 0.42, 0.003, '#4a3a30', [0.5, 0.36, 0.44, 0.33, 0.42, 0.36, 0.4, 0.42, 0.52]);
  faces.box(up, half - 0.78, half - 0.24, front - 0.66, front - 0.16, 0.003, 0.012, '#dfe2e0');
  spot(faces, up, 0.25, front - 0.75, 0.004, '#b5a98f', [0.2, 0.13, 0.22, 0.12, 0.17, 0.11, 0.19]);
  spot(faces, up, 0.55, front - 1.05, 0.004, '#bdb298', [0.09, 0.05, 0.1, 0.06, 0.08]);
  const wallAt = facingOut(back);
  bare(faces, wallAt, low, 0.005, '#b7b6b4', [[0.22, -0.62, -0.1], [0.34, -0.7, 0.12], [0.6, -0.66, 0.06], [0.85, -0.78, 0.2], [1.1, -0.74, 0.16], [1.35, -0.8, 0.48], [1.6, -0.72, 0.52], [1.8, -0.84, 0.7], [2.2, -0.78, 0.66],
    [2.5, -0.9, 0.78], [2.8, -0.7, 0.6], [3.05, -0.82, 0.7], [3.3, -0.55, 0.42], [3.6, -0.66, 0.5], [3.98, -0.4, 0.3]]);
  bare(faces, wallAt, low, 0.008, '#938b7e', [[2.35, -0.12, 0.02], [2.55, -0.3, 0.12], [2.75, -0.2, 0.05], [2.95, -0.42, 0.22], [3.2, -0.3, 0.1], [3.4, -0.48, 0.3], [3.65, -0.34, 0.16], [3.98, -0.28, 0.2]]);
  bare(faces, wallAt, low, 0.008, '#9a9284', [[2.5, 0.42, 0.5], [2.65, 0.3, 0.72], [2.85, 0.44, 0.62], [3, 0.36, 0.68], [3.1, 0.5, 0.56]]);
  spot(faces, wallAt, -0.02, low + 2.02, 0.01, '#8b8375', [0.075, 0.075, 0.075, 0.075, 0.075, 0.075, 0.075, 0.075]);
  spot(faces, leftWall, -(landing + 0.9), low + 1.95, 0.005, '#a79c84', [0.07, 0.12, 0.06, 0.1, 0.08]);
}

const REACH = 7, WARM = '#ffe2b0', SIGHT = 45; // how far the light of a lamp reaches, and from where one can see into a hall

/** The inside of all buildings as it is seen, and its light. */
export class Halls {
  /** One light for all lamps, at the one nearest to the player: every light costs time in every pixel of the game. */
  light = new THREE.PointLight(WARM, 0, REACH, 1.2);
  lamps: Triple[] = [];
  bulbs = new THREE.MeshBasicMaterial({ color: WARM });
  /** The lamp that is on: of which building, and which of its lamps. */
  at: [building: number, lamp: number] = [0, 0];
  /** For each building what is seen from close by, and what closes its openings from further away. */
  views: { site: Site; open: THREE.Group; shut: THREE.Mesh }[];

  /** @param places a group for each building, in its own axes */
  constructor(material: THREE.Material, places: THREE.Group[], shutShape: THREE.BufferGeometry) {
    const faces = new Faces(), solid: THREE.BufferGeometry[] = [], glow: THREE.BufferGeometry[] = [];
    for (let k = 0; k <= last; k++) { hall(k, faces, solid, glow, this.lamps); if (k < last) stairwell(k, faces, solid, glow, this.lamps); }
    belongings(faces, solid);
    const shape = merge([faces.geometry(), ...solid]), bulbs = merge(glow);
    this.views = places.map((place, k) => {
      const open = new THREE.Group(), mesh = new THREE.Mesh(shape, material), shut = new THREE.Mesh(shutShape, material);
      mesh.receiveShadow = true; // nothing here has to cast one: no sun gets in
      open.add(mesh, new THREE.Mesh(bulbs, this.bulbs));
      place.add(open, shut);
      return { site: SITES[k], open, shut };
    });
  }

  /**
   * @param eye where one looks from
   * @param body where the player is
   * @param dark how dark it is outside, from 0 to 1
   */
  update(dt: number, eye: Point, body: Point, dark: number) {
    const away = ({ x, z }: Site, p: Point) => Math.hypot(p.x - x, p.z - z);
    let home = 0;
    this.views.forEach(({ site, open, shut }, k) => {
      open.visible = away(site, eye) < SIGHT;
      shut.visible = !open.visible;
      if (away(site, body) < away(SITES[home], body)) home = k;
    });
    const { y, toLocal } = SITES[home], [u, v] = toLocal(body.x, body.z), h = body.y - y;
    const far = (l: Triple) => Math.hypot(l[0] - u, (l[1] - 1.2 - h) * 2, l[2] - v);
    let near = 0;
    this.lamps.forEach((l, i) => { if (far(l) < far(this.lamps[near])) near = i; });
    // It goes out before it moves, and stays out for whoever is far away.
    const here = this.at[0] === home && this.at[1] === near, full = far(this.lamps[near]) < 30 ? 2.2 + 3.3 * dark : 0;
    this.light.intensity += ((here ? full : 0) - this.light.intensity) * (1 - Math.exp(-dt * 14));
    if (!here && this.light.intensity < 0.3) this.at = [home, near];
    this.light.position.fromArray(SITES[this.at[0]].toWorld(...this.lamps[this.at[1]]));
  }
}
