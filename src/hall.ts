import * as THREE from 'three';
import { Afar, HALL_PART } from './afar.ts';
import { ALONG, BESIDE, FIRST, NARROW, THINGS_MADE, UNDER, extinguisher, mat, picture, pot, socket, spot, type Thing } from './belongings.ts';
import { DOOR_MADE, DoorLeaves, doorFrame, doorPlate, doorSill, lookOf } from './doors.ts';
import { FlatView } from './flats.ts';
import { Faces, ball, lean, madeOf, merge, see, sparse, tube, type Space } from './lowpoly.ts';
import { DOOR, GATE_FROM, PER_STOREY, doorAt, doorOf, gateOf, sideOf } from './sim/flats.ts';
import { BROKEN, SHUT } from './sim/doors.ts';
import { PLAN, SHELL, SITES, TOWER, WINDOWS, around, floorOf, parapetAt, riseOf, type Site } from './sim/building.ts';
import { seeded, type Point, type Triple } from './sim/util.ts';
import { INDOORS, surfaceMaterial } from './surfaces.ts';

// The hall and the stairs inside each building, put together from a few pieces: wall, door, steps, lamp.
// They are drawn from the numbers in src/sim/building.ts, which also decide what is solid, so that changing the
// width of the hall or of the stairs there moves everything here along. All halls have the same shape. Their colours, tiles,
// doors and what stands in them are drawn by lot, always the same for the same building.

const { half, mid, room, tread, steps, stairs, landing, back, front, outer, gateWall, gate, window: win, parapet } = PLAN;
const last = PLAN.storeys - 1, attic = PLAN.storeys, sky = floorOf(last) + room, end = SHELL.hl - SHELL.slotDepth;

const CEILING = '#d2d6d9', SKIRT = '#85878a', WHITE = '#ebe8df', GRILLE = '#efece4', SLAB = '#7d8081';
/** Two kinds of stone for the floor, which may be the same, and what is between them. */
const FLOORS = [[SLAB, SLAB, '#626566'], ['#a2988a', '#a2988a', '#82796c'], ['#8d5a45', '#8d5a45', '#6a4738'], ['#b4b5b0', '#6f7476', '#8a8c8a'], ['#b9ad95', '#8c6a55', '#7a6a58'], ['#93a09c', '#93a09c', '#6d7875']];
/** Top and front of the steps. */
const STEPS = [['#54575a', '#b4b6b3'], ['#7a7062', '#c2b8a4'], ['#6b4436', '#c9b9a6'], ['#5f6a68', '#b9c0bc']];
const PAINTS = ['#cfbc93', '#c9b684', '#d9d3c3', '#b9c4b4', '#c3cdd2', '#d6bfae', '#c8c4bb', '#bfa98a', '#a9b7b0', '#d4c7a0'], LOWS = ['#8f9294', '#6f7f6b', '#7b5a4b', '#5f7487', '#a07a55', '#8a3f38', '#596b66', '#9a8f7d'];
const TILES = [['#dbe1e3', '#747b7e'], ['#c9d8cf', '#7d8a82'], ['#d8cdb4', '#8d8470'], ['#b9cbd8', '#6f7f8a'], ['#e3ddd0', '#8f8a80']];
const BARE = ['#a79c84', '#938b7e', '#b7b6b4', '#9a9284'], BLOOD = '#451411';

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
/** Plaster in one colour, or tiles. `low`: another colour up to where hands and bicycles reach, as people here like it. */
type Finish = { color: string; tile?: { w: number; h: number; grout: string }; low?: string };
const LOW = 1.15; // how high that goes
const SEAM = 0.005;
const shadeOf = (i: number, j: number) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return 0.95 + 0.08 * (n - Math.floor(n)); };

/** A wall, with holes in its middle one above the other. Tiles are laid from `o`, so that walls in several pieces match. */
function wall(out: Faces, m: Space, a0: number, a1: number, y0: number, y1: number, { color, tile }: Finish, holes: Hole[] = [], o: [a: number, y: number] = [a0, y0]) {
  const c = (a0 + a1) / 2;
  for (const r of around((a1 - a0) / 2, y0, y1, holes)) {
    const [l, h] = [c + r.u0, c + r.u1];
    if (!tile) { out.plate(m, l, h, r.y0, r.y1, 0, color); continue; }
    const { w: tw, h: th, grout } = tile;
    out.plate(m, l, h, r.y0, r.y1, 0, grout);
    for (let i = Math.floor((l - o[0]) / tw + 1e-6); o[0] + i * tw < h - 1e-6; i++) for (let j = Math.floor((r.y0 - o[1]) / th + 1e-6); o[1] + j * th < r.y1 - 1e-6; j++) {
      const [x0, x1] = [Math.max(l, o[0] + i * tw + SEAM), Math.min(h, o[0] + (i + 1) * tw - SEAM)], [z0, z1] = [Math.max(r.y0, o[1] + j * th + SEAM), Math.min(r.y1, o[1] + (j + 1) * th - SEAM)];
      if (x1 <= x0 || z1 <= z0) continue;
      out.plate(m, x0, x1, z0, z1, 0.004, color, shadeOf(i, j));
    }
  }
}
/** The lower part of a wall, in the other colour, with a thin line over it. */
function dado(out: Faces, m: Space, a0: number, a1: number, y: number, { low }: Finish) {
  if (!low || a1 - a0 < 0.01) return;
  out.plate(m, a0, a1, y, y + LOW, 0.004, low); out.plate(m, a0, a1, y + LOW, y + LOW + 0.03, 0.005, WHITE);
}
const skirting = (out: Faces, m: Space, a0: number, a1: number, y: number) => out.box(m, a0, a1, y, y + 0.09, 0, 0.015, SKIRT);
const ceiling = (out: Faces, v0: number, v1: number, y: number, u0 = -half, u1 = half) => out.quad([u0, y, v0], [u1, y, v0], [u1, y, v1], [u0, y, v1], CEILING);

/** Slabs of stone with joints between them. */
function floor(out: Faces, u0: number, u1: number, v0: number, v1: number, y: number, [stone, other, joint]: string[]) {
  const size = other === stone ? 0.98 : 0.5, nu = Math.max(1, Math.round((u1 - u0) / size)), nv = Math.max(1, Math.round((v1 - v0) / size)), du = (u1 - u0) / nu, dv = (v1 - v0) / nv, s = 0.006;
  out.quad([u0, y, v1], [u1, y, v1], [u1, y, v0], [u0, y, v0], joint);
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const [a, b, c, d] = [u0 + i * du + s, u0 + (i + 1) * du - s, v0 + j * dv + s, v0 + (j + 1) * dv - s], h = y + 0.004;
    out.quad([a, h, d], [b, h, d], [b, h, c], [a, h, c], (i + j) % 2 ? other : stone, shadeOf(i + y * 7, j));
  }
}

/**
 * One flight of eight steps. @param v where the first step rises, @param to the direction it goes: -1 is away from the entrance
 * @param below whether one can see its underside, @param riser how high a step is
 */
function flight(out: Faces, u0: number, u1: number, v: number, to: 1 | -1, y: number, below: boolean, riser: number, [TREAD, RISER]: string[]) {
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
  const slope = riser / tread, far = v + to * (steps - 1) * tread, top = y + steps * riser;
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

// ---------- how the hall of a building looks

interface Look {
  floor: string[]; steps: string[];
  /** For each storey its walls, and those of the stairs up from there: beside the first flight, and around the landing and the second. */
  walls: Finish[]; first: Finish[]; second: Finish[];
}
function lookOfHall(lot: () => number): Look {
  const pick = <T>(list: readonly T[]) => list[Math.floor(lot() * list.length)];
  const finish = (): Finish => { const kind = lot(); if (kind < 0.3) { const [color, grout] = pick(TILES); return { color, tile: { w: 0.49, h: 0.4, grout } }; } return { color: pick(PAINTS), low: kind < 0.75 ? pick(LOWS) : undefined }; };
  const same = lot() < 0.35 ? finish() : null, walls = Array.from({ length: PLAN.storeys }, () => (same && lot() < 0.85 ? same : finish())); // some were painted all at once, others whenever a storey had the money
  /** Without tiles, which end where the stairs begin. */
  const bare = ({ color, low, tile }: Finish): Finish => (tile && lot() < 0.6 ? { color: pick(PAINTS), low } : { color, low });
  const first = walls.map(bare);
  return { floor: pick(FLOORS), steps: pick(STEPS), walls, first, second: first.map((f, k) => (lot() < 0.6 ? f : first[Math.min(k + 1, last)])) };
}

// ---------- storeys

/** The hall of a storey, with a hole for each door. */
function hall(building: number, k: number, look: Look, faces: Faces, solid: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], lamps: Triple[]) {
  const y = floorOf(k), top = y + room, walls = look.walls[k], wallV = k ? front : gateWall;
  floor(faces, -half, half, stairs, wallV, y, look.floor);
  ceiling(faces, stairs, wallV, top);
  for (const s of [-1, 1]) {
    const m = wallOf(s), [a0, a1] = along(s, stairs, wallV), o: [number, number] = [s * stairs, y], w = DOOR.half;
    const doors = [0, 1, 2, 3].filter((f) => sideOf(f) === s).map((f) => ({ door: doorOf(building, k * PER_STOREY + f), a: s * doorAt(f) })).sort((p, q) => p.a - q.a);
    const piece = (l: number, r: number) => { wall(faces, m, l, r, y, top, walls, [], o); dado(faces, m, l, r, y, walls); skirting(faces, m, l, r, y); };
    let at = a0;
    for (const { door, a } of doors) {
      const { frame } = lookOf(door);
      piece(at, a - w);
      wall(faces, m, a - w, a + w, y + DOOR.height, top, walls, [], o);
      doorFrame(faces, m, a, y, frame, -0.13, true); doorSill(faces, m, a, y, frame); // it goes through the whole wall
      doorPlate(faces, m, a, y, door);
      at = a + w;
    }
    piece(at, a1);
  }
  (k === last ? plafond : lamp)(solid, glow, lamps, 0, top, (stairs + wallV) / 2);

  // The front wall, with the gate or a window.
  const inner = facingIn(wallV);
  if (k) {
    const hole = WINDOWS[k - 1], { half: w, y0, y1 } = hole;
    wall(faces, inner, -half, half, y, top, walls, [hole]);
    dado(faces, inner, -half, half, y, walls);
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
    for (const s of [-1, 1]) { const [l, r] = s < 0 ? [-half, -g] : [g, half]; dado(faces, inner, l, r, y, walls); skirting(faces, inner, l, r, y); }
    faces.quad([-g, y, end], [g, y, end], [g, y, wallV], [-g, y, wallV], look.floor[0]);
    faces.quad([-g, h, wallV], [g, h, wallV], [g, h, end], [-g, h, end], CEILING);
    faces.quad([-g, y, end], [-g, y, wallV], [-g, h, wallV], [-g, h, end], '#b9ab8a');
    faces.quad([g, y, wallV], [g, y, end], [g, h, end], [g, h, wallV], '#b9ab8a');
    for (const s of [-1, 1]) { const [l, r] = along(s, front - 0.27, front); faces.box(wallOf(s), l, r, y, top, 0, 0.035, walls.low ?? walls.color); faces.box(wallOf(s), l, r, y, y + 0.09, 0, 0.05, SKIRT); } // it carries the wall upstairs
  }

  // The end of the wall between the flights: under the stairs it goes on to the left, with the store room behind it.
  const core = facingOut(stairs), l = k ? -mid : -half;
  wall(faces, core, l, mid, y, top, walls);
  dado(faces, core, l, mid, y, walls);
  if (!k) skirting(faces, core, -half + 0.86, mid, y);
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
/** The stretches of the two flights: one for each step, from where to where, and how high it lies over the storey below, where 1 is the landing. */
const UP = Array.from({ length: steps - 1 }, (_, i) => ({ v0: stairs - (i + 1) * tread, v1: stairs - i * tread, h: (i + 1) / steps }));
const BACK = Array.from({ length: steps - 1 }, (_, i) => ({ v0: landing + i * tread, v1: landing + (i + 1) * tread, h: 1 + (i + 1) / steps }));

/** Up from a storey on the right, across the landing, and back on the left. */
function stairwell(k: number, { floor: stone, steps: step, first: firsts, second: seconds, walls }: Look, faces: Faces, solid: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], lamps: Triple[]) {
  const y = floorOf(k), rise = riseOf(k), rest = y + rise, open = k === last, next = floorOf(k + 1), first = firsts[k], second = seconds[k], over = open ? TOWER.ceiling : next + riseOf(k + 1) - 0.12;
  flight(faces, mid, half, stairs, -1, y, k > 0, rise / steps, step);
  flight(faces, -half, -mid, landing, 1, rest, k > 0, rise / steps, step);
  floor(faces, -half, half, back, landing, rest, stone);
  if (k) faces.quad([-half, rest - 0.12, back], [half, rest - 0.12, back], [half, rest - 0.12, landing], [-half, rest - 0.12, landing], CEILING);

  // The edge of the floor above, as seen from the stairs. On the right of the top storey the parapet has it.
  wall(faces, facingIn(stairs), mid, half, y + room, next - rise / steps, second); // up to the last step
  if (!open) wall(faces, facingIn(stairs), -half, -mid, y + room, next, first);

  /** The wall beside a flight, from its steps to the same flight a storey higher. `s` is 1 where a plane runs along v, -1 where it runs back. */
  const beside = (m: Space, s: number, list: typeof UP, finish: Finish, parapetOnly = false) => {
    for (const { v0, v1, h } of list) {
      const e = 0.002, [a0, a1] = s > 0 ? [v0 - e, v1 + e] : [-v1 - e, -v0 + e], low = y + h * rise - GAP;
      if (parapetOnly) faces.quad(m(a0, low, 0), m(a1, low, 0), m(a1, parapetAt(s * a1), 0), m(a0, parapetAt(s * a0), 0), finish.color);
      else wall(faces, m, a0, a1, low, open ? TOWER.ceiling : next + h * riseOf(k + 1) - GAP, finish, [], [s * stairs, y]);
    }
    if (!finish.low || parapetOnly) return;
    // The other colour follows the steps.
    const [p, q] = [list[0], list.at(-1)!], up = p.v1 > q.v1, va = up ? p.v1 : p.v0, vb = up ? q.v0 : q.v1, ya = y + (p.h - 1 / steps) * rise, yb = y + q.h * rise, c = (v: number, h: number, d: number) => m(s * v, h, d);
    const strip = (lo: number, hi: number, d: number, color: string) => { const f = [c(va, ya + lo, d), c(vb, yb + lo, d), c(vb, yb + hi, d), c(va, ya + hi, d)] as const; if (s * (vb - va) > 0) faces.quad(f[0], f[1], f[2], f[3], color); else faces.quad(f[1], f[0], f[3], f[2], color); };
    strip(-0.02, LOW, 0.004, finish.low); strip(LOW, LOW + 0.03, 0.005, WHITE);
  };
  const midLeft: Space = (a, h, d) => [-mid - d, h, a], midRight: Space = (a, h, d) => [mid + d, h, -a];
  beside(rightWall, 1, UP, first);
  beside(leftWall, -1, BACK, second);
  beside(midRight, -1, UP, first, open);
  beside(midLeft, 1, BACK, second, open);
  wall(faces, facingIn(landing), -mid, mid, rest, open ? parapetAt(landing) : over, second);
  const inward = facingOut(back);
  wall(faces, inward, -half, half, rest, over, second);
  dado(faces, inward, -half, half, rest, second);
  skirting(faces, inward, -half, half, rest);
  for (const s of [-1, 1]) { const [a0, a1] = along(s, back, landing); wall(faces, wallOf(s), a0, a1, rest, over, second, [], [s * stairs, y]); dado(faces, wallOf(s), a0, a1, rest, second); skirting(faces, wallOf(s), a0, a1, rest); }
  wallLamp(solid, glow, lamps, open ? 0 : (half + mid) / 2, rest + 2.05, back);
  if (open) ledge(faces, walls[last].color);
}

/** Where the stairs come up to the roof: bare walls, a lamp, and a doorway without a door. */
function tower({ floor: stone }: Look, faces: Faces, solid: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], lamps: Triple[], lot: () => number) {
  const y = floorOf(attic), { inner, front: out, ceiling: top, door: { half: g, height } } = TOWER, h = y + height, bare: Finish = { color: '#b9b3a4' }, iron = '#6f7a80';
  floor(faces, -half, half, stairs, inner, y, stone);
  ceiling(faces, back, inner, top);
  for (const s of [-1, 1]) { const [a0, a1] = along(s, stairs, inner); wall(faces, wallOf(s), a0, a1, y, top, bare); skirting(faces, wallOf(s), a0, a1, y); }
  wall(faces, facingIn(inner), -half, half, y, top, bare, [{ half: g, y0: y, y1: h }]);
  faces.quad([-g, y, out], [g, y, out], [g, y, inner], [-g, y, inner], stone[0]);
  faces.quad([-g, h, inner], [g, h, inner], [g, h, out], [-g, h, out], CEILING);
  faces.quad([-g, y, out], [-g, y, inner], [-g, h, inner], [-g, h, out], '#a7a194');
  faces.quad([g, y, inner], [g, y, out], [g, h, out], [g, h, inner], '#a7a194');
  // The iron door lies on the wall where it was kicked in.
  faces.box((a, b, d) => [half - 0.05 - d - (b - y) * 0.09, b, a], stairs + 0.25, stairs + 1.05, y + 0.005, y + 1.95, 0, 0.04, iron, true);
  spot(faces, facingOut(back), lot() - 0.5, top - 1, 0.006, BARE[1], 0.4, lot, 1.3);
  lamp(solid, glow, lamps, 0, top, stairs + 0.6);
}

/** The parapet of the tower: across its right half, and down along the last flight. */
function ledge(out: Faces, color: string) {
  const y = floorOf(attic), h = y + parapet.height, v = stairs + parapet.thick, cap = '#d2bd88';
  out.plate(facingOut(v), -mid, half, y, h, 0, '#d8c899');
  skirting(out, facingOut(v), -mid, half, y);
  out.plate(facingIn(stairs), -half, -mid, sky, h, 0, color);
  out.plate((a, b, d) => [-mid - d, b, a], stairs, v, y, h, 0, color);
  out.quad([-mid, h, v], [half, h, v], [half, h, stairs], [-mid, h, stairs], cap);
  out.quad([-mid, h, stairs], [mid, h, stairs], [mid, parapetAt(landing), landing], [-mid, parapetAt(landing), landing], cap);
}

/** One leaf of the gate, bars in a frame, from its hinge along x. `bend` is how far it is out of true at a point of it, once the horde is through. */
function leafShape(bend: (a: number, b: number) => number = () => 0) {
  return madeOf('metal', MADE, () => {
    const out = new Faces(), long = gate.leaf, t = 0.016, h = gate.height - 0.04, parts = 6;
    const m: Space = (a, b, d) => [a, b, d + bend(a / long, b / h)];
    /** In pieces, so that it can bend. */
    const bar = (a0: number, a1: number, b0: number, b1: number, d: number, along: boolean) => {
      for (let i = 0; i < parts; i++) {
        const at = (from: number, to: number, k: number) => from + ((to - from) * k) / parts;
        if (along) out.box(m, at(a0, a1, i), at(a0, a1, i + 1), b0, b1, -d, d, GRILLE, true); else out.box(m, a0, a1, at(b0, b1, i), at(b0, b1, i + 1), -d, d, GRILLE, true);
      }
    };
    for (const a of [0, long - 0.035]) bar(a, a + 0.035, 0.03, h, t, false);
    for (const b of [0.03, 0.75, 1.02, h - 0.035]) bar(0.035, long - 0.035, b, b + 0.035, t, true);
    const n = Math.round(long / 0.113);
    for (let i = 1; i < n; i++) { const a = (long * i) / n; bar(a - 0.008, a + 0.008, 0.06, h - 0.03, 0.008, false); }
    return out.geometry();
  });
}
/** Dented where it was beaten, and its free corner folded over. */
const dent = (way: number) => (a: number, b: number) => way * (0.17 * Math.sin(Math.PI * a) * Math.exp(-(((b - 0.5) / 0.22) ** 2)) + 0.12 * a * a * b * b - 0.06 * Math.sin(2 * Math.PI * b) * a);

const _m = new THREE.Matrix4(), _n = new THREE.Matrix4();

/** The gates of all entrances. Their leaves move, and are seen from afar as well. */
export class Gates {
  group = new THREE.Group();
  /** Whole ones, and the bent one of each side. */
  #meshes: THREE.InstancedMesh[];
  /** For each building: from 0 to 1 how far its gate is open, and broken, and what is left of the last blow. */
  #state = SITES.map(() => ({ open: 1, bent: 0, shake: 0 }));
  #time = 0;
  #drawn = false;

  /** @param material one made for things that move */
  constructor(material: THREE.Material) {
    this.#meshes = [leafShape(), leafShape(dent(1)), leafShape(dent(-1))].map((shape, k) => {
      const count = SITES.length * (k ? 1 : 2), mesh = new THREE.InstancedMesh(shape, material, count);
      mesh.geometry.setAttribute('spot', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count }, (_, i) => (i * 0.618) % 1), 1));
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      for (let i = 1; i < count; i++) mesh.setColorAt(i, new THREE.Color(1, 1, 1));
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      return mesh;
    });
    this.group.add(...this.#meshes);
  }

  bang(door: number) { const g = this.#state[door - GATE_FROM]; if (g) g.shake = 1; }

  /** @param states what each door is */
  update(dt: number, states: ArrayLike<number>) {
    this.#time += dt;
    let moved = !this.#drawn;
    this.#state.forEach((g, k) => {
      const state = states[gateOf(k)], open = state === SHUT ? 0 : 1, bent = state === BROKEN ? 1 : 0;
      if (g.open === open && g.bent === bent && !g.shake) return;
      moved = true;
      g.open = !this.#drawn || Math.abs(open - g.open) < 0.004 ? open : g.open + (open - g.open) * (1 - Math.exp(-dt * 7));
      g.bent = bent;
      g.shake = g.shake < 0.01 ? 0 : g.shake * Math.exp(-dt * 7);
    });
    if (!moved) return;
    this.#drawn = true;
    const counts = [0, 0, 0];
    SITES.forEach(({ turn, toWorld }, k) => {
      const g = this.#state[k];
      for (const s of [-1, 1]) {
        const kind = g.bent ? (s < 0 ? 1 : 2) : 0, jolt = g.shake * Math.sin(this.#time * 60 + k + s) * 0.035;
        // Bent ones hang at odd angles, one of them off its upper hinge.
        const swing = g.bent ? (s < 0 ? 1.28 : 1.62) : g.open * gate.open + Math.abs(jolt);
        _m.makeRotationY(turn + Math.atan2(Math.sin(swing), -s * Math.cos(swing))).setPosition(...toWorld(s * gate.half, floorOf(0), gate.at));
        if (g.bent) _m.multiply(_n.makeRotationZ(s < 0 ? -0.05 : -0.09)).multiply(_n.makeRotationX(s < 0 ? 0.04 : -0.07));
        this.#meshes[kind].setMatrixAt(counts[kind]++, _m);
      }
    });
    this.#meshes.forEach((m, i) => { m.count = counts[i]; m.instanceMatrix.needsUpdate = true; });
  }
}

/** What people have put on the floors and walls, and what time did to them. */
function belongings(faces: Faces, lot: () => number) {
  const shuffled = <T>(list: readonly T[]) => list.map((x) => [lot(), x] as const).sort((p, q) => p[0] - q[0]).map(([, x]) => x), chance = (p: number) => lot() < p;
  const put = (thing: Thing, m: Space, a: number, y: number) => thing(faces, m, a, y, lot);
  // Ground floor: the store room under the stairs, with a sign over its door.
  const y = floorOf(0), store = facingOut(stairs), a = -half + 0.46, w = 0.4, h = 1.55;
  faces.box(store, a - w - 0.03, a + w + 0.03, y, y + h + 0.03, 0, 0.02, WHITE);
  for (const [b, c] of [[0.12, 0.62], [0.72, 1.02], [1.1, 1.46]]) for (const s of [-1, 1]) faces.box(store, a + s * 0.19 - 0.14, a + s * 0.19 + 0.14, y + b, y + c, 0.02, 0.034, '#f4f2ec');
  faces.box(store, a + w - 0.09, a + w - 0.02, y + 0.78, y + 0.81, 0.02, 0.06, '#55585a');
  if (chance(0.6)) { faces.box(store, a - w, a + w, y + 1.62, y + 2.2, 0, 0.03, '#d9d6cc'); faces.plate(store, a - w + 0.03, a + w - 0.03, y + 1.65, y + 2.17, 0.032, '#17181a'); faces.plate(store, a - 0.33, a - 0.07, y + 1.96, y + 2.12, 0.036, '#e3c63f'); faces.plate(store, a - 0.33, a - 0.09, y + 1.72, y + 1.9, 0.036, '#e9e9e4'); }
  socket(faces, store, -mid - 0.24, y + 0.45);
  // Along the walls to the gate. What a building cannot do without comes first.
  const free = doorAt(0) + DOOR.half + 0.12, until = gateWall - gate.leaf, queue = [...shuffled(FIRST), ...shuffled(ALONG).slice(0, 5)], at = [free, free];
  for (const [i, [thing, wide]] of queue.entries()) {
    const s = at[0] + wide < until && (i % 2 === 0 || at[1] + wide >= until) ? 0 : 1;
    if (at[s] + wide >= until) continue;
    put(thing, wallOf(s ? 1 : -1), (s ? 1 : -1) * (at[s] + wide / 2), y);
    at[s] += wide + 0.08 + lot() * 0.25;
  }
  mat(faces, (lot() - 0.5) * 0.3, gateWall - 0.42, y, 1.2, 0.5, lot);
  for (let k = 0; k <= last; k++) {
    const z = floorOf(k), inner = facingIn(front), rest = z + riseOf(k);
    for (let f = 0; f < PER_STOREY; f++) {
      const s = sideOf(f);
      if (chance(0.7)) mat(faces, s * (half - 0.29), doorAt(f), z, 0.38, 0.62 + lot() * 0.1, lot);
    }
    for (const s of [-1, 1]) {
      const m = wallOf(s);
      // Between the doors is only the wall between the flats, so things stand where the hall goes on to the window.
      socket(faces, m, s * (doorAt(0) + doorAt(2)) / 2, z + 1.15);
      if (k && chance(0.62)) put(BESIDE[Math.floor(lot() * BESIDE.length)], m, s * (doorAt(0) + DOOR.half + front) / 2, z); else if (k && chance(0.6)) put(NARROW[Math.floor(lot() * NARROW.length)], m, s * (front - 0.16), z);
      if (chance(0.3)) put(picture, m, s * (back + 0.6), rest);
    }
    if (k) {
      const things = shuffled(UNDER).slice(0, 1 + Math.floor(lot() * 3)); let u = -half + 0.45 + lot() * 0.3;
      for (const thing of things) { put(thing, inner, u, z); u += 0.62 + lot() * 0.4; }
      if (chance(0.5)) pot(faces, plain, (lot() - 0.5) * 1.6, z + win.sill, front + 0.1, 0.55, lot);
    }
    if (chance(0.6)) pot(faces, plain, (chance(0.5) ? 1 : -1) * (half - 0.24), rest, back + 0.24, 1.1 + lot() * 0.7, lot);
    if (chance(0.25)) put(extinguisher, facingOut(back), (lot() - 0.5) * 1.2, rest);
    // Where the paint came off, and where someone did not get away.
    for (let i = 0; i < 3; i++) if (chance(0.55)) { const s = chance(0.5) ? 1 : -1; if (chance(0.5)) spot(faces, wallOf(s), s * (back + 0.2 + lot() * 0.9), rest + 0.4 + lot() * 1.7, 0.007, BARE[i], 0.1 + lot() * 0.22, lot, 1.2); else spot(faces, facingOut(back), (lot() - 0.5) * 2.2, rest + 0.5 + lot() * 1.7, 0.007, BARE[i], 0.1 + lot() * 0.25, lot, 1.2); }
    if (chance(0.3)) { const u = (lot() - 0.5) * 1.4, v = stairs + 0.6 + lot() * 2, lies: Space = (p, q, d) => [u + p, z + 0.006 + d, v - q]; spot(faces, lies, 0, 0, 0, BLOOD, 0.22 + lot() * 0.2, lot, 0.7); for (let i = 0; i < 4; i++) spot(faces, lies, (lot() - 0.5) * 0.9, (lot() - 0.5) * 0.9, 0.001, BLOOD, 0.03 + lot() * 0.06, lot); }
  }
  // A hatch in the ceiling that has seen better days.
  const up: Space = (u, v, d) => [u, sky - d, v];
  spot(faces, up, half - 0.55, front - 0.5, 0.003, '#4a3a30', 0.4, lot);
  faces.box(up, half - 0.8, half - 0.28, front - 0.72, front - 0.24, 0.003, 0.012, '#dfe2e0');
  for (let i = 0; i < 2; i++) spot(faces, up, (lot() - 0.6) * 1.8, stairs + 0.4 + lot() * 2, 0.004, BARE[0], 0.1 + lot() * 0.15, lot);
}

/** What the colours stand for; all the others are plaster. */
const MADE: Record<string, string[]> = {
  tile: [...FLOORS.flat(), ...STEPS.flat(), ...TILES.map((t) => t[0]), WHITE, '#cfc8b4', '#dfe1df', '#eceeec'], concrete: [...TILES.map((t) => t[1]), SKIRT, ...BARE],
  metal: [GRILLE, '#8f9598', '#55585a'], paint: [...LOWS, '#6f7a80', '#d9d6cc', '#e3c63f'], wood: ['#f4f2ec'], glass: ['#d5dddd', '#17181a'],
};
for (const more of [DOOR_MADE, THINGS_MADE]) for (const [surface, list] of Object.entries(more)) (MADE[surface] ??= []).push(...list);

/** The inside of a building, all in one piece. `glow` and `lamps` get where its light comes from, which is the same everywhere. */
export const hallShape = (building: number, glow: THREE.BufferGeometry[] = [], lamps: Triple[] = []) => madeOf('plaster', MADE, () => {
  const faces = new Faces(), solid: THREE.BufferGeometry[] = [], lot = seeded(building * 977 + 41), look = lookOfHall(lot);
  for (let k = 0; k <= last; k++) { hall(building, k, look, faces, solid, glow, lamps); stairwell(k, look, faces, solid, glow, lamps); }
  tower(look, faces, solid, glow, lamps, lot);
  belongings(faces, lot);
  return merge([faces.geometry(), ...solid]);
});

/** The same as one sees it from further away, through the gate and the windows: walls, doors and stairs in as few shapes as possible. What only shows from within is left out. */
export const hallAfar = (building: number) => madeOf('plaster', MADE, () => {
  const out = new Faces(), look = lookOfHall(seeded(building * 977 + 41)), stone = look.floor[0], bare = '#b9b3a4', plaster = '#d3d6d6';
  const level = (u0: number, u1: number, v0: number, v1: number, y: number, color: string, up = true) => { if (up) out.quad([u0, y, v1], [u1, y, v1], [u1, y, v0], [u0, y, v0], color); else out.quad([u0, y, v0], [u1, y, v0], [u1, y, v1], [u0, y, v1], color); };
  const wall = (m: Space, a0: number, a1: number, y0: number, y1: number, { color, low }: Finish) => { if (low) out.plate(m, a0, a1, y0, y0 + LOW, 0, low); out.plate(m, a0, a1, low ? y0 + LOW : y0, y1, 0, color); };
  /** The way through a wall, from inside to outside. */
  const through = (w: number, y0: number, y1: number, v0: number, v1: number, floor: string, sides: string) => { level(-w, w, v0, v1, y0, floor); level(-w, w, v0, v1, y1, CEILING, false); for (const s of [-1, 1]) out.plate((a, y, d) => [s * (w - d), y, s * a], ...(s < 0 ? [-v1, -v0] as const : [v0, v1] as const), y0, y1, 0, sides); };
  for (let k = 0; k <= last; k++) {
    const y = floorOf(k), top = y + room, next = floorOf(k + 1), rest = y + riseOf(k), wallV = k ? front : gateWall, walls = look.walls[k], right = look.first[k].color, left = look.second[k].color;
    level(-half, half, stairs, wallV, y, stone); level(-half, half, stairs, wallV, top, CEILING, false);
    for (const s of [-1, 1]) {
      const m = wallOf(s), [a0, a1] = along(s, stairs, wallV), w = DOOR.half;
      let at = a0;
      for (const { f, a } of [0, 1, 2, 3].filter((f) => sideOf(f) === s).map((f) => ({ f, a: s * doorAt(f) })).sort((p, q) => p.a - q.a)) {
        wall(m, at, a - w, y, top, walls);
        out.plate(m, a - w, a + w, y, y + DOOR.height, 0, lookOf(doorOf(building, k * PER_STOREY + f)).leaf); out.plate(m, a - w, a + w, y + DOOR.height, top, 0, walls.color);
        at = a + w;
      }
      wall(m, at, a1, y, top, walls);
      const [b0, b1] = along(s, back, stairs); // beside the stairs
      out.plate(m, b0, b1, y, next, 0, s < 0 ? left : right);
      out.plate((a, h, d) => [s * (mid + d), h, -s * a], ...along(-s, landing, stairs), y, next, 0, s < 0 ? left : right);
    }
    wall(facingOut(stairs), k ? -mid : -half, mid, y, top, walls);
    out.plate(facingOut(back), -half, half, y, next, 0, left);
    // Up on the right, across the landing, and back on the left, which one sees from below.
    out.quad([mid, y, stairs], [half, y, stairs], [half, rest, landing], [mid, rest, landing], look.steps[1], 0.85);
    level(-half, half, back, landing, rest, stone);
    out.quad([-half, rest - 0.12, landing], [-mid, rest - 0.12, landing], [-mid, next - 0.12, stairs], [-half, next - 0.12, stairs], CEILING, 0.95);
    if (k) { const { half: w, y0, y1 } = WINDOWS[k - 1]; through(w, y0, y1, wallV, outer, '#dcdfdf', plaster); } else through(gate.half, y, y + gate.height, wallV, end, stone, '#b9ab8a');
  }
  const y = floorOf(attic), { inner, front: edge, ceiling: top, door } = TOWER;
  level(-half, half, stairs, inner, y, stone); level(-half, half, back, inner, top, CEILING, false);
  for (const s of [-1, 1]) out.plate(wallOf(s), ...along(s, back, inner), y, top, 0, bare);
  out.plate(facingOut(back), -half, half, y, top, 0, bare);
  through(door.half, y, y + door.height, inner, edge, stone, '#a7a194');
  return out;
});

const REACH = 7, WARM = '#ffe2b0', SIGHT = 45, DOORS_SEEN = 26; // how far the light of a lamp reaches, and from where one can see into a hall and the doors in it

/** What the game knows that changes how the inside looks. */
export interface Indoors {
  /** For every door what it is, and which front doors are locked. */
  doors: ArrayLike<number>;
  locked: ArrayLike<number>;
  /** Numbers of the drawers and doors in the flats of the mission that stand open. */
  searched: readonly number[];
  /** 1 while there is power, 0 while there is none. */
  power: number;
  /** How bright it is outside the windows. */
  outside: THREE.Color;
}

/** A light that is carried around, in the world. */
export interface Glow { at: Point; strength: number; reach: number }

/** The inside of all buildings as it is seen, and its light. */
export class Halls {
  /** One light for all lamps, at the one nearest to the player: every light costs time in every pixel of the game. */
  light = new THREE.PointLight(WARM, 0, REACH, 1.2);
  lamps: Triple[] = [];
  bulbs = new THREE.MeshBasicMaterial({ color: WARM });
  /** The lamp that is on: in which building, where, and whether it is a candle. */
  at: { building: number; lamp: Triple; flame: boolean };
  /** For each building what is seen from close by, and whether that is hidden now, as it is from further away. */
  views: { site: Site; open: THREE.Group; mesh: THREE.Mesh; shut: boolean }[];
  /** From how far away a hall is drawn in full, and what is seen from further away. */
  sight = SIGHT;
  afar: Afar;
  #dim: (building: number, gone: boolean) => void;
  flats: FlatView;
  doors: DoorLeaves;
  gates: Gates;
  /** What all the other lamps of the halls give, which nobody stands close to. */
  #lamp = { value: new THREE.Color(0) };
  #time = 0;

  /** @param places a group for each building, in its own axes  @param dim takes away the light in them at night, or brings it back */
  constructor(places: THREE.Group[], dim: (building: number, gone: boolean) => void) {
    this.#dim = dim;
    this.afar = new Afar(places);
    const glow: THREE.BufferGeometry[] = [], material = surfaceMaterial({ fixed: true, reflect: 0.15, wear: INDOORS, lamp: this.#lamp }), shapes = places.map((_, k) => lean(k ? hallShape(k) : hallShape(k, glow, this.lamps))), bulbs = merge(glow);
    this.views = places.map((place, k) => {
      const open = new THREE.Group(), mesh = sparse(new THREE.Mesh(shapes[k], material));
      mesh.receiveShadow = true; // nothing here has to cast one: no sun gets in
      open.add(mesh, new THREE.Mesh(bulbs, this.bulbs));
      place.add(open);
      return { site: SITES[k], open, mesh, shut: true };
    });
    this.at = { building: 0, lamp: this.lamps[0], flame: false };
    this.flats = new FlatView(places, this.afar.behind, this.bulbs);
    const moving = surfaceMaterial({ moves: true, reflect: 0.15, wear: INDOORS, lamp: this.#lamp });
    this.doors = new DoorLeaves(moving);
    this.gates = new Gates(moving);
  }

  /** Its gate, its windows and the door on its roof all look to the front. From behind one sees into it through a flat at most. */
  #seen({ y, toLocal }: Site, building: number, eye: Point, doors: ArrayLike<number>) {
    const [u, v] = toLocal(eye.x, eye.z);
    if (v > outer || (Math.abs(u) < SHELL.hw && v > -SHELL.hl && eye.y > y - 1)) return true;
    for (let f = 0; f < PER_STOREY * PLAN.storeys; f++) if (doors[doorOf(building, f)]) return Math.hypot(u, v) < this.flats.reach + SHELL.hw;
    return false;
  }

  /**
   * @param eye where one looks from
   * @param body where the player is
   * @param dark how dark it is outside, from 0 to 1
   */
  update(dt: number, eye: Point, body: Point, dark: number, { doors, locked, searched, power, outside }: Indoors, lantern: Glow | null = null) {
    const away = ({ x, z }: Site, p: Point) => Math.hypot(p.x - x, p.z - z), out = power < 0.5, near: number[] = [];
    this.#time += dt;
    let home = 0;
    this.views.forEach((view, k) => {
      const { site, open, mesh } = view, far = away(site, eye), show = far < this.sight && this.#seen(site, k, eye, doors);
      open.visible = show;
      if (show) {
        const [u, v] = site.toLocal(eye.x, eye.z), inside = Math.abs(u) < SHELL.hw && Math.abs(v) < SHELL.hl && eye.y - site.y < TOWER.ceiling;
        open.renderOrder = inside ? -1 : 1; // from outside the front hides most of it, so that comes first
        see(mesh, inside ? 0 : Math.max(0, far - SHELL.hl));
        if (far < DOORS_SEEN) near.push(k);
      }
      if (view.shut === show) { view.shut = !show; this.afar.behind[k].out(HALL_PART, show); this.#dim(k, show); }
      if (away(site, body) < away(SITES[home], body)) home = k;
    });
    this.#lamp.value.set(WARM).multiplyScalar(power * (0.05 + 0.16 * dark));
    this.flats.update(dt, doors, locked, searched, eye, outside, power, dark);
    this.afar.update(eye, [this.flats.day.value, this.flats.lamp.value, this.#lamp.value]);
    this.doors.update(dt, doors, locked, near, this.flats.shown());
    this.gates.update(dt, doors);
    this.bulbs.color.set(out ? '#8fa6c4' : WARM).multiplyScalar(out ? 0.35 : 1);

    const { y, toLocal } = SITES[home], [u, v] = toLocal(body.x, body.z), h = body.y - y, a = Math.abs(u);
    const far = (l: Triple) => Math.hypot(l[0] - u, (l[1] - 1.2 - h) * 2, l[2] - v);
    let lamp1 = this.lamps[0], best = Infinity, flame = false;
    const inside = a > half + 0.06;
    for (const l of this.lamps) { const d = far(l) + (inside ? 9 : 0); if (d < best) { best = d; lamp1 = l; } }
    for (const { door, lit, lights } of this.flats.in(home)) if (lit || out) for (const { room: [a0, a1, v0, v1], bulb, candle } of lights) {
      const l = out ? candle : bulb, here = sideOf(door) === Math.sign(u) && a > a0 && a < a1 && v > v0 && v < v1; // through a wall it would light the wrong room
      const d = Math.hypot(l[0] - u, (bulb[1] - 1.2 - h) * 2, l[2] - v) + (here ? 0 : 9);
      if (d < best) { best = d; lamp1 = l; flame = out; }
    }
    // Someone's lantern outside, or something that burns, when no lamp is as close: the same light, or there would be one more for every pixel.
    if (lantern) {
      const d = Math.hypot(lantern.at.x - body.x, lantern.at.z - body.z);
      if (d < 40 && (best > 6 || d < best)) {
        const { light } = this, { at, strength, reach } = lantern, t = this.#time, here = this.at.building < 0;
        light.intensity += ((here ? strength * (1 + Math.sin(t * 11) * 0.05 + Math.sin(t * 17.3) * 0.05) : 0) - light.intensity) * (1 - Math.exp(-dt * 14));
        if (!here && light.intensity < 0.3) { this.at = { building: -1, lamp: lamp1, flame: true }; light.color.set('#ff9a4a'); light.distance = reach; }
        if (this.at.building < 0) { light.position.set(at.x, at.y, at.z); return; }
        light.position.fromArray(SITES[this.at.building].toWorld(...this.at.lamp));
        return;
      }
    }
    // It goes out before it moves, and stays out for whoever is far away.
    const { at, light } = this, here = at.building === home && at.lamp === lamp1 && at.flame === flame, t = this.#time;
    const strength = flame ? 2.5 + Math.sin(t * 11) * 0.22 + Math.sin(t * 17.3) * 0.18 + Math.sin(t * 5.1) * 0.25 : out ? 0.7 : 2.2 + 3.3 * dark, full = best < 30 ? strength : 0;
    light.intensity += ((here ? full : 0) - light.intensity) * (1 - Math.exp(-dt * 14));
    if (!here && light.intensity < 0.3) { this.at = { building: home, lamp: lamp1, flame }; light.distance = REACH; light.color.set(flame ? '#ff9a4a' : out ? '#9fb6d8' : WARM); }
    else if (here && !flame) light.color.set(out ? '#9fb6d8' : WARM);
    if (this.at.building >= 0) light.position.fromArray(SITES[this.at.building].toWorld(...this.at.lamp));
  }
}
