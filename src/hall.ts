import * as THREE from 'three';
import { Faces, ball, box, merge, tube, type Space } from './lowpoly.ts';
import { LEAVES, PLAN, SHELL, WINDOWS, around, floorOf } from './sim/building.ts';
import type { Triple } from './sim/util.ts';

// The hall and the stairs inside the building, put together from a few pieces: wall, door, steps, lamp.
// It is drawn from the numbers in src/sim/building.ts, which also decide what is solid, so that changing the
// width of the hall or of the stairs there moves everything here along.

const { half, mid, room, riser, tread, steps, stairs, landing, back, front, outer, gateWall, gate, window: win } = PLAN;
const last = PLAN.storeys - 1, rise = steps * riser, end = SHELL.hl - SHELL.slotDepth;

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
/** Plaster in one colour, or tiles. */
type Finish = { color: string; tiles?: boolean };
const TILES: Finish = { color: TILE, tiles: true };
const TILE_W = 0.49, TILE_H = 0.4, SEAM = 0.005;
const shadeOf = (i: number, j: number) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return 0.95 + 0.08 * (n - Math.floor(n)); };

/** A wall, with holes in its middle one above the other. */
function wall(out: Faces, m: Space, a0: number, a1: number, y0: number, y1: number, { color, tiles }: Finish, holes: Hole[] = []) {
  const c = (a0 + a1) / 2;
  for (const r of around((a1 - a0) / 2, y0, y1, holes)) {
    const [l, h] = [c + r.u0, c + r.u1];
    if (!tiles) { out.plate(m, l, h, r.y0, r.y1, 0, color); continue; }
    out.plate(m, l, h, r.y0, r.y1, 0, GROUT);
    // Every tile keeps its place, however the wall is cut up.
    for (let i = Math.floor((l - a0) / TILE_W); a0 + i * TILE_W < h - 1e-6; i++) for (let j = Math.floor((r.y0 - y0) / TILE_H); y0 + j * TILE_H < r.y1 - 1e-6; j++) {
      const [x0, x1] = [Math.max(l, a0 + i * TILE_W + SEAM), Math.min(h, a0 + (i + 1) * TILE_W - SEAM)], [z0, z1] = [Math.max(r.y0, y0 + j * TILE_H + SEAM), Math.min(r.y1, y0 + (j + 1) * TILE_H - SEAM)];
      if (x1 > x0 && z1 > z0) out.plate(m, x0, x1, z0, z1, 0.004, color, shadeOf(i, j));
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
    out.plate((c, d, e) => (to < 0 ? facingIn(w) : facingOut(w))(c, d, e), ...(to < 0 ? [-u1, -u0] as const : [u0, u1] as const), low, low + riser, 0, CEILING);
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

/** The same on the wall over a landing. */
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

const socket = (out: Faces, m: Space, a: number, y: number) => { out.box(m, a - 0.04, a + 0.04, y - 0.06, y + 0.06, 0, 0.012, WHITE); out.plate(m, a - 0.012, a + 0.012, y - 0.02, y + 0.02, 0.014, '#8d8f8f'); };

// ---------- storeys

interface Storey {
  walls: Finish;
  /** Front to back, on the left and on the right. */
  doors: Record<'left' | 'right', [Door, Door]>;
  /** The walls beside the flight that leads up from here. */
  flight: Finish;
}
const PLASTER: Finish = { color: '#cfbc93' };
const WOOD = '#6d3627', CRIMSON = '#5a1f1b';
const STOREYS: Storey[] = [
  {
    walls: PLASTER, flight: { color: GREY },
    doors: {
      left: [{ leaf: WOOD, frame: WHITE, look: 'glass' }, { leaf: '#e3dccb', frame: WHITE, look: 'panels' }],
      right: [{ leaf: '#e6e0d0', frame: WHITE, look: 'panels' }, { leaf: '#ded6c2', frame: WHITE, look: 'panels' }],
    },
  },
  {
    walls: TILES, flight: TILES,
    doors: {
      left: [{ leaf: CRIMSON, frame: '#4a1c19' }, { leaf: CRIMSON, frame: '#e2ddd2', look: 'glass' }],
      right: [{ leaf: '#8d918f', frame: '#3a2724', look: 'panels' }, { leaf: '#a77f27', frame: '#8f6c22', look: 'panels', grille: '#d8c078' }],
    },
  },
];

/** The hall of a storey and the stairs that lead up from it. */
function storey(k: number, faces: Faces, solid: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], lamps: Triple[]) {
  const y = floorOf(k), top = y + room, { walls, doors, flight: beside } = STOREYS[k], wallV = k ? front : gateWall;

  floor(faces, -half, half, stairs, wallV, y);
  ceiling(faces, stairs, wallV, top);
  for (const s of [-1, 1]) {
    const m = wallOf(s), [a0, a1] = along(s, stairs, wallV), list = s < 0 ? doors.left : doors.right;
    wall(faces, m, a0, a1, y, top, walls);
    const at = DOORS.map((v) => (s < 0 ? -v : v)), edges = [a0, ...at.flatMap((a) => [a - DOOR.w / 2, a + DOOR.w / 2]).sort((a, b) => a - b), a1];
    for (let i = 0; i < edges.length; i += 2) skirting(faces, m, edges[i], edges[i + 1], y);
    at.forEach((a, i) => door(faces, m, a, y, list[i]));
  }
  lamp(solid, glow, lamps, 0, top, (stairs + wallV) / 2);

  // The front wall, with the gate or a window.
  const inner = facingIn(wallV);
  if (k) {
    const hole = WINDOWS[k - 1], { half: w, y0, y1 } = hole;
    wall(faces, inner, -half, half, y, top, walls, [hole]);
    skirting(faces, inner, -half, half, y);
    // The way through the wall, plastered white, and the bars at its far end.
    faces.quad([-w, y0, outer], [w, y0, outer], [w, y0, wallV], [-w, y0, wallV], '#dcdfdf');
    faces.quad([-w, y1, wallV], [w, y1, wallV], [w, y1, outer], [-w, y1, outer], '#c9cccc');
    faces.quad([-w, y0, outer], [-w, y0, wallV], [-w, y1, wallV], [-w, y1, outer], '#d3d6d6');
    faces.quad([w, y0, wallV], [w, y0, outer], [w, y1, outer], [w, y1, wallV], '#d3d6d6');
    for (let i = 1; i < 16; i++) { const u = -w + (2 * w * i) / 16; faces.box(plain, u - 0.009, u + 0.009, y0, y1, outer - 0.05, outer - 0.032, WHITE, true); }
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

  // The wall between the flights, seen from the hall: under the stairs it goes on to the left, with the store room behind it.
  const hallSide = facingOut(stairs);
  if (k) wall(faces, hallSide, -mid, mid, y, top, walls);
  else {
    wall(faces, hallSide, -half, mid, y, top, walls);
    skirting(faces, hallSide, -half + 0.86, mid, y);
  }

  if (k === last) { // nothing leads on from here, for now
    wall(faces, hallSide, mid, half, y, top, walls);
    skirting(faces, hallSide, mid, half, y);
    ceiling(faces, back, stairs, top);
    return;
  }

  // Up on the right, across the landing, and back on the left.
  const rest = y + rise, next = y + PLAN.storey, above = (k + 1 === last ? next + room : next + rise), inward = facingOut(back);
  flight(faces, mid, half, stairs, -1, y, k > 0);
  flight(faces, -half, -mid, landing, 1, rest, k > 0);
  floor(faces, -half, half, back, landing, rest);
  if (k) faces.quad([-half, rest - 0.12, back], [half, rest - 0.12, back], [half, rest - 0.12, landing], [-half, rest - 0.12, landing], CEILING);
  const right = along(1, landing, stairs), left = along(-1, landing, stairs), turn = [along(1, back, landing), along(-1, back, landing)];
  // Beside the first flight as below it, from the landing on as upstairs.
  wall(faces, rightWall, ...right, y, next, beside);
  if (k + 1 === last) wall(faces, rightWall, ...right, next, above, TILES);
  wall(faces, leftWall, ...left, rest, above, TILES);
  wall(faces, rightWall, ...turn[0], rest, above, TILES);
  wall(faces, leftWall, ...turn[1], rest, above, TILES);
  wall(faces, inward, -half, half, rest, above, TILES);
  skirting(faces, inward, -half, half, rest);
  for (const s of [-1, 1]) skirting(faces, wallOf(s), ...turn[s < 0 ? 1 : 0], rest);
  // Both sides and the end of the wall in the middle.
  const midLeft: Space = (a, h, d) => [-mid - d, h, a], midRight: Space = (a, h, d) => [mid + d, h, -a];
  wall(faces, midRight, -stairs, -landing, y, next, beside);
  if (k + 1 === last) wall(faces, midRight, -stairs, -landing, next, above, TILES);
  wall(faces, midLeft, landing, stairs, rest, above, TILES);
  wall(faces, facingIn(landing), -mid, mid, rest, above, TILES);
  if (k + 1 === last) wall(faces, facingIn(stairs), -half, -mid, top, above, TILES); // over the first step
  wallLamp(solid, glow, lamps, (half + mid) / 2, rest + 2.05, back);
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
  const [eu, ev] = [half - 0.1, red];
  solid.push(
    tube(0.075, 0.075, 0.46, '#a3191c', { p: [eu, y + 1.18, ev], seg: 8 }), tube(0.03, 0.07, 0.06, '#a3191c', { p: [eu, y + 1.44, ev], seg: 8 }),
    box(0.05, 0.05, 0.12, '#1d1e20', { p: [eu, y + 1.5, ev] }), box(0.155, 0.16, 0.1, '#e6e2d6', { p: [eu, y + 1.2, ev] }), tube(0.015, 0.012, 0.4, '#1d1e20', { p: [eu - 0.05, y + 1.28, ev + 0.09], r: [0.12, 0, 0], seg: 5 }),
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
  if (last < 1) return;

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
}

const REACH = 7, WARM = '#ffe2b0';

/** The inside as it is seen, and its light. */
export class Hall {
  group = new THREE.Group();
  /** One light for all lamps, at the one nearest to the player: every light costs time in every pixel of the game. */
  light = new THREE.PointLight(WARM, 0, REACH, 1.2);
  lamps: Triple[] = [];
  bulbs = new THREE.MeshBasicMaterial({ color: WARM });
  at = 0;

  constructor(material: THREE.Material) {
    const faces = new Faces(), solid: THREE.BufferGeometry[] = [], glow: THREE.BufferGeometry[] = [];
    for (let k = 0; k <= last; k++) storey(k, faces, solid, glow, this.lamps);
    belongings(faces, solid);
    const hall = new THREE.Mesh(merge([faces.geometry(), ...solid]), material);
    hall.receiveShadow = true; // nothing here has to cast one: no sun gets in
    this.group.add(hall, new THREE.Mesh(merge(glow), this.bulbs), this.light);
  }

  /**
   * @param at the player, in the building's own axes
   * @param dark how dark it is outside, from 0 to 1
   */
  update(dt: number, at: Triple, dark: number) {
    const far = (l: Triple) => Math.hypot(l[0] - at[0], (l[1] - 1.2 - at[1]) * 2, l[2] - at[2]);
    let near = 0;
    this.lamps.forEach((l, i) => { if (far(l) < far(this.lamps[near])) near = i; });
    // It goes out before it moves, and stays out for whoever is far away.
    const full = far(this.lamps[near]) < 30 ? 2.2 + 3.3 * dark : 0, want = near === this.at ? full : 0;
    this.light.intensity += (want - this.light.intensity) * (1 - Math.exp(-dt * 14));
    if (near !== this.at && this.light.intensity < 0.3) this.at = near;
    this.light.position.fromArray(this.lamps[this.at]);
  }
}
