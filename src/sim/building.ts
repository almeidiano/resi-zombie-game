import type { Triple } from './util.ts';

// The blocks of flats of the condo, which are all the same building and can all be entered. The scan of each block is
// cut out, and these shapes take its place. Only what is solid and where one can walk is here; src/facade.ts and
// src/hall.ts draw it from the same numbers.
//
// A building has its own axes: u across (to the right of someone who walks in), y up, v towards the front. Metres.

/** One place where the building stands: its middle, the ground there, and which way it is turned. */
export interface Site {
  x: number; y: number; z: number; turn: number;
  toWorld(u: number, y: number, v: number): Triple;
  toLocal(x: number, z: number): [u: number, v: number];
}
function site(x: number, y: number, z: number, turn: number): Site {
  const cos = Math.cos(turn), sin = Math.sin(turn);
  return {
    x, y, z, turn,
    toWorld: (u, h, v) => [x + u * cos + v * sin, y + h, z - u * sin + v * cos],
    toLocal: (px, pz) => { px -= x; pz -= z; return [px * cos - pz * sin, px * sin + pz * cos]; },
  };
}

/** In a row each building stands behind the one before, and this far to the side. */
const BEHIND = 17.41, BESIDE = 10.21;
/** What the scan loses around a building, and how wide the slope is that leads back up or down to it. */
const RIM = 0.4;
export interface Rect { u0: number; u1: number; v0: number; v1: number }
const AROUND: Rect = { u0: -10.6, u1: 10.6, v0: -10.2, v1: 10 };

interface Block {
  /** The building next to the car park, which its front looks at. */
  x: number; y: number; z: number; turn: number;
  /** How many are joined in a row, and on which side the next one stands out: 1 is the right. */
  count: number; side: 1 | -1;
  around?: Rect;
  /** More ground to clear, such as the way to a door, in the axes of the first building. */
  extra?: Rect[];
  /** The walls of the old block stick out at the front by this much, so what stands there goes as well. */
  bulge?: number;
}
/** From the scan: the roofs of the old blocks tell where they stand. First those east of the car park, from north to south. */
const BLOCKS: Block[] = [
  { x: 31.73, y: 2.15, z: -73.65, turn: -1.4067, count: 1, side: 1, around: { u0: -10.6, u1: 11.4, v0: -10.9, v1: 9.6 }, bulge: 1 },
  { x: 36.25, y: 2.3, z: -45.75, turn: -1.3667, count: 3, side: 1 },
  { x: 41.75, y: 2.25, z: -15.50, turn: -1.3867, count: 3, side: 1 },
  { x: 47.12, y: 2.25, z: 15.75, turn: -1.3717, count: 3, side: 1 },
  { x: 52.75, y: 2.15, z: 46.00, turn: -1.4067, count: 2, side: 1 },
  { x: 58.00, y: 2.05, z: 77.37, turn: -1.3891, count: 1, side: 1 },
  // West of it, from north to south.
  { x: -35.38, y: -0.28, z: -52.88, turn: 1.7277, count: 3, side: -1 },
  { x: -49.00, y: -0.25, z: -8.00, turn: 1.7349, count: 2, side: -1 },
  { x: -19.75, y: -0.14, z: 35.25, turn: 1.7749, count: 2, side: 1 },
  { x: -14.00, y: -0.12, z: 67.75, turn: 1.7573, count: 2, side: 1 },
];
const inRow = ({ side }: Block, k: number): [u: number, v: number] => [k * side * BESIDE, k * -BEHIND];
export const SITES: Site[] = BLOCKS.flatMap((b) => {
  const first = site(b.x, b.y, b.z, b.turn);
  return Array.from({ length: b.count }, (_, k) => { const [x, , z] = first.toWorld(inRow(b, k)[0], 0, inRow(b, k)[1]); return site(x, b.y, z, b.turn); });
});

/** The ground of a block: rectangles in the axes of its first building. */
export interface Lot { site: Site; rects: Rect[]; bulge: number }
export const LOTS: Lot[] = BLOCKS.map((b) => ({
  site: site(b.x, b.y, b.z, b.turn), bulge: b.bulge ?? 0,
  rects: [...Array.from({ length: b.count }, (_, k): Rect => { const [u, v] = inRow(b, k), a = b.around ?? AROUND; return { u0: a.u0 + u, u1: a.u1 + u, v0: a.v0 + v, v1: a.v1 + v }; }), ...(b.extra ?? [])],
}));

/** The stairs: 16 steps lead from one floor to the next, so higher steps make for thicker floors and a taller building. */
const STEPS = 8, RISER = 0.25, TREAD = 0.26, LANDING = 1.2;
/** The approved outside was drawn for storeys of 2.72 m. How much higher everything over the k-th storey is than there. */
export const lift = (k: number) => k * (2 * STEPS * RISER - 2.72);

/** The outside, as in the approved model: half the width and length, the slots at front and back, the recesses at the sides. */
export const SHELL = { hw: 9.3, hl: 8.7, slot: 0.9, slotDepth: 2.4, recess: 2.32, recessDepth: 2.2, wall: 0.25, roof: 11.95 + lift(4), height: 12.6 + lift(4), plinth: 0.1 };

// ---------- the hall and the stairs: change these to make them wider, longer or taller

/** How much wider than in real life the hall and the stairs are, so that a Bloater fits. */
const WIDER = 1.15;
/** Measured in the real building: the width of the hall and of a flight of stairs, and from the floor to the ceiling. */
const HALL = 2.5 * WIDER, FLIGHT = 1.16 * WIDER, ROOM = 2.64;
/** From the front wall to the stairs, on the ground floor and upstairs. The roof of what is longer below is a balcony. */
const GROUND_LENGTH = 6.06, LENGTH = 3;
/** How many storeys there are, the ground floor included. */
const STOREYS = 4;

const inside = SHELL.hl - SHELL.slotDepth - SHELL.wall; // the inner face of the wall with the gate
const stairs = inside - GROUND_LENGTH, front = stairs + LENGTH, landing = stairs - (STEPS - 1) * TREAD;
export const PLAN = {
  storeys: STOREYS, steps: STEPS, riser: RISER, tread: TREAD,
  /** Half the width of the hall, and of the wall between the two flights. */
  half: HALL / 2, mid: HALL / 2 - FLIGHT,
  /** From the floor to the ceiling, and to the next floor. */
  room: ROOM, storey: 2 * STEPS * RISER,
  /** Height of the ground floor. */
  ground: 0.12,
  /** Along v: the wall with the gate, the front wall upstairs from inside and outside, the first step, the landing and its far wall. */
  gateWall: inside, front, outer: front + 0.2, stairs, landing, back: landing - LANDING,
  gate: { half: 0.8, height: 2.1, /** how far the leaves stand open, and how wide they are */ open: 1.92, leaf: 0.78 },
  window: { half: 1.02 * WIDER, sill: 1.66, top: 2.16 },
  /** On the top storey, where no stairs lead on: it closes the right half of the hall and follows the stairs down to the landing. */
  parapet: { height: 1, thick: 0.12 },
  /** Under the window of the first floor and open to the slot: its floor, the top of its kerb, and where the lintel over it begins. */
  balcony: { floor: 0.12 + 2 * STEPS * RISER, kerb: 0.12 + 2 * STEPS * RISER + 0.26, top: 10.8 + lift(4) },
};
const { half, mid, room, storey, outer, back, gate, window: win, parapet, balcony } = PLAN;
/** Height of the floor of a storey. */
export const floorOf = (k: number) => PLAN.ground + k * storey;
const last = STOREYS - 1, rise = STEPS * RISER, slope = RISER / TREAD;
/** Height of the parapet along the last flight. */
export const parapetAt = (v: number) => floorOf(last) + parapet.height + Math.min(0, v - stairs) * (rise / (stairs - landing));
/** Under the feet the steps are a slope through the middle of each. It begins half a step early and ends half a step late. */
const foot = stairs + TREAD / 2, head = landing - TREAD / 2;

/** Hinge and end of each leaf of the open gate. */
export const LEAVES = [-1, 1].map((s) => ({ s, u0: s * gate.half, v0: inside, u1: s * (gate.half - Math.cos(gate.open) * gate.leaf), v1: inside - Math.sin(gate.open) * gate.leaf }));

// ---------- what is solid

type P2 = [number, number];
/** The outline from above, going round. The two slots are where the front and the back door are. */
export const OUTLINE: P2[] = (() => {
  const { hw, hl, slot: s, recess: r } = SHELL, ix = hw - SHELL.recessDepth, iz = hl - SHELL.slotDepth;
  return [[s, hl], [hw, hl], [hw, r], [ix, r], [ix, -r], [hw, -r], [hw, -hl], [s, -hl], [s, -iz], [-s, -iz], [-s, -hl],
    [-hw, -hl], [-hw, -r], [-ix, -r], [-ix, r], [-hw, r], [-hw, hl], [-s, hl], [-s, iz], [s, iz]];
})();
/** The corner after which the wall at the end of the front slot begins: the only one with openings. */
export const DOOR_WALL = 18;

type Hole = { half: number; y0: number; y1: number };
/** Openings in that wall: the gate, and the balcony over it. */
export const OPENINGS: Hole[] = [{ half: gate.half, y0: 0, y1: floorOf(0) + gate.height }, { half: SHELL.slot, y0: balcony.kerb, y1: balcony.top }];
/** Those in the wall at the back of the balcony: a window for each storey. */
export const WINDOWS: Hole[] = Array.from({ length: STOREYS - 1 }, (_, k) => ({ half: win.half, y0: floorOf(k + 1) + win.sill, y1: floorOf(k + 1) + win.top }));

/** A wall from -w to w with openings one above the other in the middle, as rectangles. */
export function around(w: number, y0: number, y1: number, holes: Hole[]) {
  const out: { u0: number; u1: number; y0: number; y1: number }[] = [];
  let y = y0;
  for (const h of holes) {
    const a = Math.max(h.y0, y0), b = Math.min(h.y1, y1);
    if (b <= a) continue;
    if (a > y) out.push({ u0: -w, u1: w, y0: y, y1: a });
    if (h.half < w) out.push({ u0: -w, u1: -h.half, y0: a, y1: b }, { u0: h.half, u1: w, y0: a, y1: b });
    y = b;
  }
  if (y < y1) out.push({ u0: -w, u1: w, y0: y, y1 });
  return out;
}

/** The solid parts as triangles in the building's own axes, much simpler than what is drawn. */
function solids() {
  const out: number[] = [];
  const quad = (a: Triple, b: Triple, c: Triple, d: Triple) => { out.push(...a, ...b, ...c, ...a, ...c, ...d); };
  /** Level or sloping along v. */
  const deck = (u0: number, u1: number, v0: number, y0: number, v1: number, y1 = y0) => quad([u0, y0, v0], [u0, y1, v1], [u1, y1, v1], [u1, y0, v0]);
  const across = (v: number, u0: number, u1: number, y0: number, y1: number) => quad([u0, y0, v], [u1, y0, v], [u1, y1, v], [u0, y1, v]);
  const along = (u: number, v0: number, v1: number, y0: number, y1: number) => quad([u, y0, v0], [u, y0, v1], [u, y1, v1], [u, y1, v0]);
  const block = (u0: number, u1: number, y0: number, y1: number, v0: number, v1: number) => { across(v0, u0, u1, y0, y1); across(v1, u0, u1, y0, y1); along(u0, v0, v1, y0, y1); along(u1, v0, v1, y0, y1); deck(u0, u1, v0, y1, v1); };

  // Outside: walls, roof, the tower on it, the blocks beside the entrance and the floor of the slot.
  const { hw, hl, slot, slotDepth, recess, recessDepth, roof, height } = SHELL, end = hl - slotDepth;
  OUTLINE.forEach(([u, v], i) => {
    const [p, q] = OUTLINE[(i + 1) % OUTLINE.length];
    if (i !== DOOR_WALL) quad([u, 0, v], [p, 0, q], [p, height, q], [u, height, v]);
  });
  for (const r of around(slot, 0, height, OPENINGS)) across(end, r.u0, r.u1, r.y0, r.y1);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) deck(s * slot, s * hw, t * recess, roof, t * hl);
    deck(s * slot, s * (hw - recessDepth), -recess, roof, recess);
    block(s * 1.21 - 0.49, s * 1.21 + 0.49, 0, 0.3, hl + 0.02, hl + 0.75);
  }
  deck(-slot, slot, -end, roof, end);
  block(-2.05, 2.05, roof, height + 1.55, -2.05, 2.05);
  deck(-slot, slot, inside, PLAN.ground, end + 0.45);
  deck(-slot, slot, end + 0.45, 0.06, hl + 0.45);

  // The balcony: as wide as the hall below it, behind an opening as wide as the slot.
  const { floor, kerb, top: lintel } = balcony;
  deck(-half, half, outer, floor, inside);
  deck(-slot, slot, inside, kerb, end);
  deck(-half, half, outer, lintel, end);
  across(inside, -half, half, floor, kerb);
  for (const r of around(half, floor, lintel, WINDOWS)) across(outer, r.u0, r.u1, r.y0, r.y1);
  for (const s of [-1, 1]) { along(s * half, outer, inside, floor, lintel); across(inside, s * slot, s * half, kerb, lintel); along(s * slot, inside, end, kerb, lintel); }

  // Inside.
  const top = floorOf(last) + room;
  for (const s of [-1, 1]) {
    along(s * half, back, front, 0, top);
    along(s * half, front, inside, 0, floorOf(0) + room);
    quad([s * mid, 0, landing], [s * mid, 0, stairs], [s * mid, parapetAt(stairs), stairs], [s * mid, parapetAt(landing), landing]); // between the flights
  }
  across(back, -half, half, 0, top);
  across(landing, -mid, mid, 0, parapetAt(landing));
  across(stairs, -mid, mid, 0, floorOf(last));
  deck(-mid, mid, landing, parapetAt(landing), stairs, parapetAt(stairs));
  deck(-half, half, back, top, stairs);
  { // the parapet across the hall
    const y = floorOf(last), h = y + parapet.height, v = stairs + parapet.thick;
    across(v, -mid, half, y, h);
    across(stairs, mid, half, y - storey + room, h);
    along(-mid, stairs, v, y, h);
    deck(-mid, half, stairs, h, v);
    deck(-mid, half, stairs, y, foot);
  }
  for (let k = 0; k <= last; k++) {
    const y = floorOf(k), v1 = k ? front : inside;
    deck(-half, half, foot, y, v1);
    deck(-half, half, stairs, y + room, v1);
    if (k) {
      for (const r of around(half, y, y + room, [{ half: win.half, y0: y + win.sill, y1: y + win.top }])) across(front, r.u0, r.u1, r.y0, r.y1);
      for (const s of [-1, 1]) along(s * win.half, front, outer, y + win.sill, y + win.top);
      for (const h of [win.sill, win.top]) deck(-win.half, win.half, front, y + h, outer);
    } else {
      for (const r of around(half, 0, y + room, [{ half: gate.half, y0: 0, y1: y + gate.height }])) across(inside, r.u0, r.u1, r.y0, r.y1);
      for (const s of [-1, 1]) along(s * gate.half, inside, end, 0, y + gate.height);
      deck(-gate.half, gate.half, inside, y + gate.height, end);
      across(stairs, -half, -mid, y, y + room); // the store room under the stairs
      for (const l of LEAVES) quad([l.u0, y, l.v0], [l.u1, y, l.v1], [l.u1, y + gate.height, l.v1], [l.u0, y + gate.height, l.v0]);
    }
    if (k === last) continue;
    deck(mid, half, foot, y, head, y + rise);
    deck(-half, half, back, y + rise, head);
    deck(-half, -mid, head, y + rise, foot, y + storey);
    // The edge of the floor above, and the underside of the stairs, over the heads of those on the stairs below.
    const thick = 0.14, d = (head - stairs) * -slope;
    for (const s of [-1, 1]) across(stairs, s * mid, s * half, y + room, y + storey - thick);
    if (!k) continue;
    deck(mid, half, stairs, y - thick, landing, y + rise - thick);
    deck(-half, half, back, y + rise - thick, landing);
    deck(-half, -mid, landing, y + rise - thick, stairs, y + rise - thick + d);
  }
  return out;
}

// ---------- the ground around it

/** Points around a rectangle of a lot, half a metre apart, with the height of the scan there: far above it where only treetops are. */
export interface Rim { u: number; v: number; low: number; high: number }
/** Where the scan and one rectangle meet. */
export interface Edge { lot: Lot; rect: Rect; rim: Rim[] }

const corners = ({ u0, u1, v0, v1 }: Rect): P2[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
const FAR = 75; // no lot reaches further from its first building
/** Does the box around a triangle touch one of the rectangles? It is a little larger than the triangle. */
const near = ({ site: s, rects, bulge }: Lot, soup: Float32Array, i: number, size: number) => {
  if (Math.abs(soup[i] - s.x) > FAR || Math.abs(soup[i + 2] - s.z) > FAR) return false;
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
  for (let k = 0; k < 3; k++) { const [u, v] = s.toLocal(soup[i + k * size], soup[i + k * size + 2]); a = Math.min(a, u); b = Math.max(b, u); c = Math.min(c, v); d = Math.max(d, v); }
  return rects.some((r) => b > r.u0 - 0.1 && a < r.u1 + 0.1 && d > r.v0 - 0.1 && c < r.v1 + 0.1 + bulge);
};
/** Bits of cut trees that would hang in the air next to the buildings: boxes in the world, from x, y, z to x, y, z. */
const LITTER = [
  [53.7, 3.4, -52.1, 56.6, 6.8, -49.6], [45.3, 4.2, -33.2, 46.8, 5.9, -31.9], [83.3, 4.5, -24.3, 85.4, 6.7, -22.9], [-58.7, 6.2, -17.9, -57.9, 9.4, -17],
  [-20.3, 2.1, 45.9, -19.55, 4.8, 48], [-7.7, 4.1, 43.5, -6.3, 11.2, 45], [-6.7, 3, 43.9, -6.5, 8.1, 44.2], [-19.7, 3.2, 21.9, -19.5, 5.3, 24.2],
];
const isLitter = (shape: number[][]) => LITTER.some(([a, b, c, d, e, f]) => shape.every(([x, y, z]) => x > a && x < d && y > b && y < e && z > c && z < f));
const corner = (soup: Float32Array, i: number, size: number) => [0, 1, 2].map((k) => Array.from(soup.subarray(i + k * size, i + (k + 1) * size)));
const litter = (soup: Float32Array, i: number, size: number) => soup[i + 1] > 2 && isLitter(corner(soup, i, size));
/** Does the triangle at place `i` of a list have to be cut or thrown away? */
export const onLot = (soup: Float32Array, i: number, size: number) => LOTS.some((l) => near(l, soup, i, size)) || litter(soup, i, size);

/** What is left of a flat shape outside a rectangle, in pieces. Every corner is a list of numbers that begins with its position. */
function outside(shape: number[][], { site: s }: Lot, rect: Rect): number[][][] {
  const pieces: number[][][] = [], c = corners(rect);
  // Take away what lies beyond each side in turn; what is left in the end is inside.
  let rest = shape;
  for (let e = 0; e < 4 && rest.length; e++) {
    const [a, b] = [c[e], c[(e + 1) % 4]], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const depth = (p: number[]) => { const [u, v] = s.toLocal(p[0], p[2]); return ((b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0])) / length; };
    const on: number[][] = [], off: number[][] = [];
    rest.forEach((p, k) => {
      const q = rest[(k + 1) % rest.length], d = depth(p), f = depth(q);
      if (d >= -1e-4) on.push(p);
      if (d <= 1e-4) off.push(p);
      if ((d > 1e-4 && f < -1e-4) || (d < -1e-4 && f > 1e-4)) { const m = p.map((x, j) => x + (q[j] - x) * (d / (d - f))); on.push(m); off.push(m); }
    });
    if (off.length > 2) pieces.push(off);
    rest = on.length > 2 ? on : [];
  }
  return pieces;
}

const SHREDS = 1; // what is left of a triangle that was cut is dropped if it is all this close to a lot, and this far off the ground

/**
 * Cuts everything on the lots out of a list of triangles.
 * @param size numbers per corner. They begin with the position; the rest, such as texture coordinates, is cut along with it.
 */
export function clearLots(soup: Float32Array, size = 3): Float32Array {
  const out: number[] = [], spans: [number, number][] = [];
  let kept = 0;
  for (let i = 0; i < soup.length; i += size * 3) {
    const lots = LOTS.filter((l) => near(l, soup, i, size)), thrown = litter(soup, i, size);
    if (!lots.length && !thrown) continue;
    if (i > kept) spans.push([kept, i]);
    kept = i + size * 3;
    if (thrown) continue;
    let pieces: number[][][] = [corner(soup, i, size)];
    for (const lot of lots) {
      for (const rect of lot.rects) pieces = pieces.flatMap((p) => outside(p, lot, rect));
      const { site: s, rects, rects: [{ v1 }], bulge } = lot;
      // Shreds of the old walls hang in the air close to the new ones.
      pieces = pieces.filter((p) => !(p.every(([, y]) => y > s.y + SHREDS) && p.every(([x, , z]) => { const [u, v] = s.toLocal(x, z); return rects.some((r) => u > r.u0 - SHREDS && u < r.u1 + SHREDS && v > r.v0 - SHREDS && v < r.v1 + SHREDS); })));
      if (bulge) pieces = pieces.filter((p) => !(p.every(([x, , z]) => { const v = s.toLocal(x, z)[1]; return v > v1 - 0.01 && v < v1 + bulge; }) && p.some(([, y]) => y > s.y + 1)));
    }
    for (const p of pieces) if (!isLitter(p)) for (let k = 1; k < p.length - 1; k++) out.push(...p[0], ...p[k], ...p[k + 1]);
  }
  if (!kept) return soup;
  if (kept < soup.length) spans.push([kept, soup.length]);
  const all = new Float32Array(spans.reduce((n, [a, b]) => n + b - a, out.length));
  let o = 0;
  for (const [a, b] of spans) { all.set(soup.subarray(a, b), o); o += b - a; }
  all.set(out, o);
  return all;
}

const TREES = 0.9; // whatever hangs higher than this over the edge of a lot is no ground to walk on

/** Follows the edges of the lots on what clearLots() left. */
export function measureEdges(soup: Float32Array): Edge[] {
  return LOTS.flatMap((lot) => {
    const { site: s, rects } = lot, tris: number[] = [];
    for (let i = 0; i < soup.length; i += 9) if (near(lot, soup, i, 3)) for (let k = 0; k < 9; k += 3) tris.push(...s.toLocal(soup[i + k], soup[i + k + 2]), soup[i + k + 1] - s.y);
    /** The lowest surface at a point. */
    const lowest = (x: number, z: number) => {
      let y = Infinity;
      for (let k = 0; k < tris.length; k += 9) {
        const au = tris[k], av = tris[k + 1], bu = tris[k + 3], bv = tris[k + 4], cu = tris[k + 6], cv = tris[k + 7];
        if ((au < x && bu < x && cu < x) || (au > x && bu > x && cu > x) || (av < z && bv < z && cv < z) || (av > z && bv > z && cv > z)) continue;
        const den = (bv - cv) * (au - cu) + (cu - bu) * (av - cv);
        if (Math.abs(den) < 1e-9) continue;
        const a = ((bv - cv) * (x - cu) + (cu - bu) * (z - cv)) / den, b = ((cv - av) * (x - cu) + (au - cu) * (z - cv)) / den;
        if (a >= -1e-3 && b >= -1e-3 && a + b <= 1.001) y = Math.min(y, a * tris[k + 2] + b * tris[k + 5] + (1 - a - b) * tris[k + 8]);
      }
      return y;
    };
    return rects.map((rect): Edge => {
      const rim: Rim[] = [], c = corners(rect);
      c.forEach(([u0, v0], e) => {
        const [u1, v1] = c[(e + 1) % 4], length = Math.hypot(u1 - u0, v1 - v0), n = Math.round(length / 0.5);
        for (let i = 0; i < n; i++) {
          const u = u0 + ((u1 - u0) * i) / n, v = v0 + ((v1 - v0) * i) / n;
          // Just outside; at a corner a little further along, where there is only one side to be outside of.
          const t = Math.max(i / n, 0.02 / length), x = u0 + (u1 - u0) * t + ((v1 - v0) / length) * 0.02, z = v0 + (v1 - v0) * t - ((u1 - u0) / length) * 0.02;
          let y = rects.some((r) => r !== rect && x > r.u0 && x < r.u1 && z > r.v0 && z < r.v1) ? 0 : lowest(x, z); // the next rectangle is level with this one
          if (!Number.isFinite(y)) y = 0;
          rim.push(y > TREES ? { u, v, low: 0, high: y + 0.25 } : { u, v, low: y, high: y });
        }
      });
      return { lot, rect, rim };
    });
  });
}

/** The inner edge of the slope that leads from the level lot to the rim. */
export const innerRim = (r: Rim, a: Rect): P2 => [Math.min(a.u1 - RIM, Math.max(a.u0 + RIM, r.u)), Math.min(a.v1 - RIM, Math.max(a.v0 + RIM, r.v))];
/** The level part of a rectangle. */
export const level = (r: Rect): Rect => ({ u0: r.u0 + RIM, u1: r.u1 - RIM, v0: r.v0 + RIM, v1: r.v1 - RIM });

/** Everything solid on the lots, as triangles in the world. */
export function lotTriangles(edges: Edge[]): Float32Array {
  const out: number[] = [], add = (t: number[], s: Site) => { for (let i = 0; i < t.length; i += 3) out.push(...s.toWorld(t[i], t[i + 1], t[i + 2])); };
  const building = solids();
  for (const s of SITES) add(building, s);
  for (const { lot, rect, rim } of edges) {
    const { u0: a, u1: b, v0: c, v1: d } = level(rect), t = [a, 0, c, a, 0, d, b, 0, d, a, 0, c, b, 0, d, b, 0, c];
    rim.forEach((p, i) => {
      const q = rim[(i + 1) % rim.length], [pu, pv] = innerRim(p, rect), [qu, qv] = innerRim(q, rect);
      t.push(pu, 0, pv, q.u, q.low, q.v, p.u, p.low, p.v, pu, 0, pv, qu, 0, qv, q.u, q.low, q.v);
      if (p.high > p.low || q.high > q.low) t.push(p.u, p.low, p.v, q.u, q.low, q.v, q.u, q.high, q.v, p.u, p.low, p.v, q.u, q.high, q.v, p.u, p.high, p.v);
    });
    add(t, lot.site);
  }
  return new Float32Array(out);
}

// ---------- where one can walk

const BODY = 0.3; // how far from a wall the middle of a zombie stays
const CELL = 0.25;

/** A building with storeys above one another, for the navigation grid. */
export interface House {
  /** Middle, and how far from it the building reaches. */
  x: number; z: number; reach: number;
  /** Which way u points in the world. */
  axis: readonly [x: number, z: number];
  /** Height of the roof: above it one is no longer inside. */
  top: number;
  cell: number;
  /** Cells across and along, and the corner they are counted from. The same for every storey. */
  w: number; h: number; u0: number; v0: number;
  storeys: number;
  toLocal(x: number, z: number): [u: number, v: number];
  toWorld(u: number, y: number, v: number): Triple;
  /** Height of the floor in a storey, whose stairs lead up to the next one; NaN where it has none. */
  level(k: number, u: number, v: number): number;
  /** Is there room for a body? */
  open(k: number, u: number, v: number): boolean;
  /** Is the point inside the walls, or so close that nobody can stand there? */
  within(u: number, v: number): boolean;
  /** Is the point less than this far from the box around the building? */
  near(u: number, v: number, slack: number): boolean;
  /** Does the way out of the building end here? */
  doorstep(u: number, v: number): boolean;
}

const end = SHELL.hl - SHELL.slotDepth, OUT = SHELL.hl + BODY; // where the outdoor cells begin

export const HOUSES: House[] = SITES.map(({ x, y: ground, z, turn, toLocal, toWorld }) => ({
  x, z, axis: [Math.cos(turn), -Math.sin(turn)], reach: 15, top: ground + SHELL.roof - 0.5, cell: CELL,
  u0: -half - 0.02, v0: back, w: Math.ceil((2 * half + 0.04) / CELL), h: Math.ceil((OUT - back) / CELL), storeys: STOREYS,
  toLocal, toWorld,
  level(k, u, v) {
    const y = ground + floorOf(k);
    if (v > foot) {
      if (k) return v <= front && Math.abs(u) <= half ? y : NaN;
      if (v <= inside) return Math.abs(u) <= half ? y : NaN;
      return Math.abs(u) > SHELL.slot || v > OUT ? NaN : v < end + 0.45 ? y : ground + 0.06;
    }
    if (k === last || Math.abs(u) > half || v < back) return NaN;
    if (v < head) return y + rise;
    return y + (u > 0 ? (foot - v) * slope : rise + (v - head) * slope);
  },
  open(k, u, v) {
    const a = Math.abs(u);
    if (v > inside - 1 && !k) return a <= gate.half - BODY; // the leaves of the gate, the gate, and the slot in front of it
    if (a > half - BODY || (k && v > front - BODY) || v < back + BODY) return false;
    const flight = a >= mid + BODY;
    if (v > foot) return v > stairs + BODY + (k === last && u > 0 ? parapet.thick : 0) || (flight && (u < 0 ? k > 0 : k < last)); // only where stairs lead on
    return flight || v < landing - BODY;
  },
  within(u, v) {
    const { hw, hl, recess, recessDepth } = SHELL, a = Math.abs(u), b = Math.abs(v), m = BODY;
    if (a <= gate.half - BODY && v > hl) return false; // at the entrance both grids overlap, or there would be a gap between them
    return a < hw - recessDepth + m && b < hl + m || (a < hw + m && b < hl + m && b > recess - m);
  },
  near: (u, v, slack) => Math.abs(u) < SHELL.hw + BODY + slack && Math.abs(v) < SHELL.hl + BODY + slack,
  doorstep: (_u, v) => v > OUT - CELL,
}));
