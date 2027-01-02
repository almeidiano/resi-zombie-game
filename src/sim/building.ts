import { ALCOVE, CELLS, DOOR, FAR_V, FLATS, INNERS, NOTCH, NOTCH_V, PARTY_WALL, PER_STOREY, SIDE, buildingOf, doorAt, doorOf, doorway, flatAt, flatOpen, homeOf, inFlat, innerAt, innerDoor, isFront, isInner, planOf, shellOf, sideOf, storeyOf, windowsOf, type Slab, gateOf, isGate } from './flats.ts';
import { seeded, type Triple } from './util.ts';

// The blocks of flats of the condo, which are all the same building and can all be entered. Only what is solid and
// where one can walk is here; src/facade.ts and src/hall.ts draw it from the same numbers.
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

/** In a row each building stands behind the one before, and this far to the side, so that neither stands in front of the slot of the other. */
const BEHIND = 17.41, BESIDE = 10.81;
export interface Rect { u0: number; u1: number; v0: number; v1: number }

interface Block {
  /** The building next to the car park, or to the road up the hill, which its front looks at. */
  x: number; y: number; z: number; turn: number;
  /** The letters of the buildings joined in a row, from the car park on, and on which side the next one stands out: 1 is the right. */
  names: string; side: 1 | -1;
}
/** From scans of the condo: where the roofs of the blocks were. First those on the terrace east of the car park, from north to south. */
const BLOCKS: Block[] = [
  { x: 31.73, y: 2.1, z: -73.65, turn: -1.4067, names: 'L', side: 1 },
  { x: 36.25, y: 2.1, z: -45.75, turn: -1.3667, names: 'MGD', side: 1 },
  { x: 41.75, y: 2.1, z: -15.50, turn: -1.3867, names: 'NHE', side: 1 },
  { x: 47.12, y: 2.1, z: 15.75, turn: -1.3717, names: 'OIF', side: 1 },
  { x: 52.75, y: 2.1, z: 46.00, turn: -1.4067, names: 'PJ', side: 1 },
  { x: 58.00, y: 2.1, z: 77.37, turn: -1.3891, names: 'Q', side: 1 },
  // West of it, from north to south.
  { x: -35.38, y: -0.2, z: -52.88, turn: 1.7277, names: 'RUZ', side: -1 },
  { x: -49.00, y: -0.2, z: -8.00, turn: 1.7349, names: 'VW', side: -1 },
  { x: -19.75, y: -0.2, z: 35.25, turn: 1.7749, names: 'SX', side: 1 },
  { x: -14.00, y: -0.2, z: 67.75, turn: 1.7573, names: 'TY', side: 1 },
  // Up the hill behind those on the terrace. They come last, as all that is drawn by lot for a building follows from its number.
  { x: 122.46, y: 8, z: -5.62, turn: -1.3938, names: 'B', side: 1 },
  { x: 127.68, y: 8, z: 26.97, turn: -1.3938, names: 'CA', side: -1 },
];
const inRow = ({ side }: Block, k: number): [u: number, v: number] => [k * side * BESIDE, k * -BEHIND];
/** `name` is the letter the block has in the real condo. */
export const SITES: (Site & { name: string })[] = BLOCKS.flatMap((b) => {
  const first = site(b.x, b.y, b.z, b.turn);
  return Array.from(b.names, (name, k) => { const [x, , z] = first.toWorld(inRow(b, k)[0], 0, inRow(b, k)[1]); return { ...site(x, b.y, z, b.turn), name }; });
});

/** From this one on the buildings stand up the hill: see src/sim/upper.ts. */
export const UPPER = SITES.findIndex((s) => s.y > 5);

/** The ground of the entrance and, as `court`, that of the sports court and the end of the road beside it. The axes begin in the middle of the gate; see src/sim/entrance.ts. Whole metres only. */
export const GATE: { site: Site; rects: Rect[]; court: Rect[] } = { site: site(-61, 0, 66, 0.177), rects: [
  { u0: -7, u1: 19, v0: -51, v1: -6 }, { u0: -12, u1: -2, v0: -84, v1: -35 }, { u0: -2, u1: 15, v0: -84, v1: -71 }, // the road, and behind its wall
  { u0: 17, u1: 39, v0: -61, v1: -42 }, { u0: 39, u1: 54, v0: -48, v1: -32 }, { u0: 19, u1: 54, v0: -23, v1: -10 }, // between the buildings
  { u0: -31, u1: 19, v0: -6, v1: 34 }, { u0: 19, u1: 54, v0: 10, v1: 44 }, // the street outside
], court: [{ u0: 39, u1: 57, v0: -92, v1: -48 }, { u0: 33, u1: 39, v0: -92, v1: -61 }, { u0: 54, u1: 57, v0: -48, v1: -30 }] };
const PLOTS = [...GATE.rects, ...GATE.court];
/** Is this point, in the axes of the entrance, on its ground? */
export const covers = (u: number, v: number) => PLOTS.some((r) => u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1);

/** The stairs: 16 steps lead from one floor to the next, so higher steps make for thicker floors and a taller building. */
const STEPS = 8, RISER = 0.18, TREAD = 0.27, LANDING = 1.2;
/** The approved outside was drawn for storeys of 2.72 m. How much higher everything over the k-th storey is than there. */
export const lift = (k: number) => k * (2 * STEPS * RISER - 2.72);

/** The outside, as in the approved model: half the width and length, the slots at front and back, the recesses at the sides. */
export const SHELL = { hw: 9.3, hl: 8.7, slot: 1.5, slotDepth: 3.75, recess: 2.32, recessDepth: 2.2, wall: 0.25, roof: 11.95 + lift(4), height: 12.6 + lift(4), plinth: 0.1 };

// ---------- the hall and the stairs: change these to make them wider, longer or taller

/** How much wider than in real life the hall and the stairs are, so that a Bloater fits and nobody feels locked in. HALL in src/sim/flats.ts goes with it. */
const WIDER = 1.3;
/** Measured in the real building: the width of the hall and of a flight of stairs, and from the floor to the ceiling. */
const HALL = 2.5 * WIDER, FLIGHT = 1.16 * WIDER, ROOM = 2.64;
/** From the front wall to the stairs, on the ground floor and upstairs. The roof of what is longer below is a balcony. */
const GROUND_LENGTH = 6.06, LENGTH = 3.4;
/** How many storeys there are, the ground floor included. */
const STOREYS = 4;

const GROUND = 0.4, end = SHELL.hl - SHELL.slotDepth, inside = end - SHELL.wall; // the outer and the inner face of the wall with the gate
const stairs = inside - GROUND_LENGTH, front = stairs + LENGTH, landing = stairs - (STEPS - 1) * TREAD;
export const PLAN = {
  storeys: STOREYS, steps: STEPS, riser: RISER, tread: TREAD,
  /** Half the width of the hall, and of the wall between the two flights. */
  half: HALL / 2, mid: HALL / 2 - FLIGHT,
  /** From the floor to the ceiling, and to the next floor. */
  room: ROOM, storey: 2 * STEPS * RISER,
  /** Height of the ground floor: from outside the windows of kitchen and bathroom are over 2 m up. */
  ground: GROUND,
  /** The step before the gate: where the floor ends and where the step does, and the paving from there on. */
  porch: { v0: end + 0.3, v1: end + 0.6, low: 0.06 },
  /** Along v: the wall with the gate, the front wall upstairs from inside and outside, the first step, the landing and its far wall. */
  gateWall: inside, front, outer: front + 0.2, stairs, landing, back: landing - LANDING,
  gate: { half: 1.27, height: 2.1, /** how far the leaves stand open, and how wide they are */ open: 1.8, leaf: 1.24, /** where along v they are when shut */ at: inside + 0.05 },
  window: { half: 1.02 * WIDER, sill: 1.66, top: 2.16 },
  /** On the top storey, where no stairs lead on: it closes the right half of the hall and follows the stairs down to the landing. */
  parapet: { height: 1, thick: 0.12 },
  /** Under the window of the first floor, open to the slot and to the sky: the only roof over the entrance. Its floor, and the top of its kerb. */
  balcony: { floor: GROUND + 2 * STEPS * RISER, kerb: GROUND + 2 * STEPS * RISER + 0.26 },
};
/** How far the cap on the parapet of the roof reaches inwards. */
const CAP = 0.33;
const { half, mid, room, storey, outer, back, gate, window: win, parapet, balcony } = PLAN;
const last = STOREYS - 1, attic = STOREYS;
/** Height of the floor of a storey. The one after the last is the roof, which the stairs reach in the tower on it. */
export const floorOf = (k: number) => (k < STOREYS ? PLAN.ground + k * storey : SHELL.roof);
/** How far each of the two flights goes up that lead from a storey to the next. The last ones are steeper. */
export const riseOf = (k: number) => (floorOf(k + 1) - floorOf(k)) / 2;
const slopeOf = (k: number) => riseOf(k) / (STEPS * TREAD);
/** Height of the parapet along the last flight. */
export const parapetAt = (v: number) => floorOf(attic) + parapet.height + Math.min(0, v - stairs) * (riseOf(last) / (stairs - landing));
/** The tower on the roof, over the stairs, with the door that leads out: half its width, its ends along v, the inner face of the wall with the door, its ceiling and its top. */
export const TOWER = { half: 1.95, back: back - 0.25, front: stairs + 1.96, inner: stairs + 1.71, ceiling: SHELL.roof + 2.4, top: SHELL.roof + 2.65, door: { half: 0.8, height: gate.height } };
/** Water tanks on the roof. */
export const TANKS = [{ u: -5.7, v: 4.5, r: 0.85, h: 1.95 }, { u: -3.9, v: 5.1, r: 0.7, h: 1.9 }, { u: 5.4, v: -5.6, r: 0.85, h: 1.95 }];

// ---------- the way down outside

/**
 * What one can land on while coming down a wall: a box of concrete for air conditioning, machines on a steel frame, a slab
 * or an awning of sheet metal over a window. s: on which side of the building; v: its middle; y: its top, at the edge; w, d, h:
 * how wide, deep and high it is; row: the storey it is on.
 */
export interface Ledge { s: number; v: number; y: number; w: number; d: number; h: number; row: number; kind: 'box' | 'rack' | 'slab' | 'sheet' }
/** How much higher sheet metal is at the wall, and how many seconds something holds a person: less than the server waits before it hurts whoever is out of reach. */
export const LEDGE = { slope: 0.12, holds: 4.5 };
/** Along each half of a side: over one window, between the two, and over the other. */
const COLUMNS = [3.765, 5.78, 7.7];
/** Falls between them cost nothing, and yet nobody can jump back up. */
const DROPS = { least: 2, most: 3 };
/** Halves of a side where the ground is not level or something stands in the way: building, side, half. */
const UNEVEN = ['0 1 1', '0 -1 1', '0 -1 -1', '1 -1 1', '2 -1 -1', '20 -1 1', '20 -1 -1'];
/** Those of each building: one or two ways from the roof to the ground, on different walls and never alike. From the top down. */
export const LEDGES: Ledge[][] = SITES.map((_, home) => {
  const random = seeded(8100 + home * 53), out: Ledge[] = [];
  for (const s of [1, -1]) {
    const halves = [1, -1].filter((t) => !UNEVEN.includes(`${home} ${s} ${t}`));
    if (random() < 0.5) halves.reverse();
    const n = random() < 0.25 ? 2 : 1;
    for (const t of halves.slice(0, n)) {
      let at = Math.floor(random() * 3), above = SHELL.height;
      for (let row = STOREYS - 1; row >= 0; row--) {
        const over = at !== 1, lot = random(), kind = over ? (lot < 0.5 ? 'slab' : 'sheet') : lot < 0.45 ? 'box' : lot < 0.85 ? 'rack' : 'slab';
        const y = Math.min(above - DROPS.least, Math.max(above - DROPS.most, floorOf(row) + 2.42 + random() * (over ? 0.12 : 0.3)));
        out.push({ s, v: t * (COLUMNS[at] + (over ? 0 : (random() - 0.5) * 0.3)), y, w: (over ? 1.7 : 1.75) + random() * 0.2, d: 0.95 + random() * 0.25, h: { box: 0.62, rack: 0.5, slab: 0.11, sheet: 0.05 }[kind], row, kind });
        above = y;
        at = over ? 1 : random() < 0.5 ? 0 : 2;
      }
    }
  }
  return out;
});
/** The one somebody stands on, with the way it looks in the world. */
export function ledgeAt({ x, y, z }: { x: number; y: number; z: number }): [ledge: Ledge, nx: number, nz: number] | undefined {
  for (let k = 0; k < SITES.length; k++) {
    const S = SITES[k];
    if (Math.abs(x - S.x) > 15 || Math.abs(z - S.z) > 15) continue;
    const [u, v] = S.toLocal(x, z), out = Math.abs(u) - SHELL.hw, on = LEDGES[k].find((l) => u * l.s > 0 && out > 0 && out < l.d + 0.35 && Math.abs(v - l.v) < l.w / 2 + 0.35 && Math.abs(y - S.y - l.y) < 0.25);
    if (on) return [on, Math.cos(S.turn) * on.s, -Math.sin(S.turn) * on.s];
  }
}
/** Under the feet the steps are a slope through the middle of each. It begins half a step early and ends half a step late. */
const foot = stairs + TREAD / 2, head = landing - TREAD / 2;

/** The same for the step before the gate. */
const PORCH = { v0: PLAN.porch.v0 - 0.15, v1: PLAN.porch.v1 + 0.15 };
/** The blocks beside the entrance. */
export const BLOCK = { u: SHELL.slot + 0.31, half: 0.49, high: 0.3 };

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
/** The outline of the roof: there the front slot goes on over the balcony, to the wall with the windows of the hall. */
export const ROOFLINE: P2[] = [...OUTLINE.slice(0, DOOR_WALL), [-SHELL.slot, inside], [-half, inside], [-half, outer], [half, outer], [half, inside], [SHELL.slot, inside]];
const normalsOf = (line: P2[]) => line.map(([u, v], i): P2 => { const [p, q] = line[(i + 1) % line.length], l = Math.hypot(p - u, q - v); return [-(q - v) / l, (p - u) / l]; });
const NORMALS = normalsOf(OUTLINE);
/** An outline, moved outwards by this much. */
export const grown = (o: number, line = OUTLINE) => { const normals = normalsOf(line); return line.map(([u, v], i): P2 => { const p = normals[(i + normals.length - 1) % normals.length], n = normals[i]; return [u + o * (p[0] + n[0]), v + o * (p[1] + n[1])]; }); };
/** A rectangle less another one, in up to four pieces. */
export function without(a: Rect, b: Rect): Rect[] {
  const u0 = Math.max(a.u0, b.u0), u1 = Math.min(a.u1, b.u1), v0 = Math.max(a.v0, b.v0), v1 = Math.min(a.v1, b.v1);
  if (u0 >= u1 || v0 >= v1) return [a];
  return [{ ...a, v1: v0 }, { ...a, v0: v1 }, { u0: a.u0, u1: u0, v0, v1 }, { u0: u1, u1: a.u1, v0, v1 }].filter((r) => r.u1 - r.u0 > 1e-6 && r.v1 - r.v0 > 1e-6);
}
/** The walls of the slots stand back at the windows of kitchen and bathroom, up to here; only a tip is left at the end. */
export const BAND = 11.4 + lift(4);
/** Is this a side of a slot? */
export const slotWall = (i: number) => Math.abs(OUTLINE[i][0]) === SHELL.slot && OUTLINE[i][0] === OUTLINE[(i + 1) % OUTLINE.length][0];
/** The transformer under those windows, on the right of whoever walks in: how far its front is from the middle, its top there and at the wall behind it, and its doors. edge: where the slope that is solid begins. */
export const TRANSFORMER = { u: ALCOVE.out - 0.33, top: 1.74, edge: 1.5, back: 2.05, doors: { y0: 0.36, y1: 1.56 } };

type Hole = { half: number; y0: number; y1: number };
/** Openings in that wall: the gate, and the balcony over it. */
export const OPENINGS: Hole[] = [{ half: gate.half, y0: 0, y1: floorOf(0) + gate.height }, { half: SHELL.slot, y0: balcony.kerb, y1: SHELL.height }];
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

/** Is this one of the walls with the windows of the flats? They look to the sides. */
export const sideWall = (i: number) => Math.abs(OUTLINE[i][0]) > SHELL.slot && OUTLINE[i][0] === OUTLINE[(i + 1) % OUTLINE.length][0];

/** Rectangles of two triangles each, in the axes of the building. */
function shapes(out: number[]) {
  const quad = (a: Triple, b: Triple, c: Triple, d: Triple) => { out.push(...a, ...b, ...c, ...a, ...c, ...d); };
  /** Level or sloping along v. */
  const deck = (u0: number, u1: number, v0: number, y0: number, v1: number, y1 = y0) => quad([u0, y0, v0], [u0, y1, v1], [u1, y1, v1], [u1, y0, v0]);
  const across = (v: number, u0: number, u1: number, y0: number, y1: number) => quad([u0, y0, v], [u1, y0, v], [u1, y1, v], [u0, y1, v]);
  const along = (u: number, v0: number, v1: number, y0: number, y1: number) => quad([u, y0, v0], [u, y0, v1], [u, y1, v1], [u, y1, v0]);
  const block = (u0: number, u1: number, y0: number, y1: number, v0: number, v1: number) => { across(v0, u0, u1, y0, y1); across(v1, u0, u1, y0, y1); along(u0, v0, v1, y0, y1); along(u1, v0, v1, y0, y1); deck(u0, u1, v0, y1, v1); };
  return { quad, deck, across, along, block };
}

/** The solid parts as triangles in the building's own axes, much simpler than what is drawn: what all buildings have in common. */
function solids() {
  const out: number[] = [], { quad, deck, across, along, block } = shapes(out);

  // Outside: walls, roof, the tower on it, the blocks beside the entrance and the floor of the slot.
  const { hw, hl, slot, recess, recessDepth, roof, height } = SHELL;
  OUTLINE.forEach(([u, v], i) => {
    const [p, q] = OUTLINE[(i + 1) % OUTLINE.length];
    if (i !== DOOR_WALL && !sideWall(i) && !slotWall(i)) quad([u, 0, v], [p, 0, q], [p, height, q], [u, height, v]);
  });
  for (const r of around(slot, 0, height, OPENINGS)) across(end, r.u0, r.u1, r.y0, r.y1);
  for (const s of [-1, 1]) {
    block(s * BLOCK.u - BLOCK.half, s * BLOCK.u + BLOCK.half, 0, BLOCK.high, hl + 0.02, hl + 0.75);
  }
  { // the transformer: what is over it is too steep to stand on
    const { u, edge, back: high } = TRANSFORMER, { out: wall, v0, v1 } = ALCOVE;
    along(u, v0, v1, 0, edge); quad([u, edge, v0], [u, edge, v1], [wall, high, v1], [wall, high, v0]);
    for (const v of [v0, v1]) across(v, u, wall, 0, edge);
  }
  const ix = hw - recessDepth, well: Rect = { u0: -half, u1: half, v0: back, v1: foot }, open: Rect = { u0: -half, u1: half, v0: outer, v1: inside }; // where the stairs come up, and over the balcony
  for (const r of [{ u0: -slot, u1: slot, v0: -end, v1: outer }, ...[-1, 1].flatMap((s) => [{ u0: s * slot, u1: s * ix, v0: -recess, v1: recess }, ...[-1, 1].map((t) => ({ u0: s * slot, u1: s * hw, v0: t * recess, v1: t * hl }))])]) {
    const level: Rect = { u0: Math.min(r.u0, r.u1), u1: Math.max(r.u0, r.u1), v0: Math.min(r.v0, r.v1), v1: Math.max(r.v0, r.v1) };
    for (const p of without(level, well).flatMap((q) => without(q, open))) deck(p.u0, p.u1, p.v0, roof, p.v1);
  }
  // The parapet around the roof is thick enough to stand on.
  const inwards = grown(-CAP, ROOFLINE);
  ROOFLINE.forEach(([u, v], i) => {
    const j = (i + 1) % ROOFLINE.length, [p, q] = ROOFLINE[j], [a, b] = inwards[i], [c, d] = inwards[j];
    quad([u, height, v], [p, height, q], [c, height, d], [a, height, b]);
    quad([a, roof, b], [c, roof, d], [c, height, d], [a, height, b]);
  });
  { // the tower with its door
    const { half: w, back: v0, front: v1, inner, ceiling, top, door } = TOWER, hole = [{ half: door.half, y0: roof, y1: roof + door.height }];
    across(v0, -w, w, roof, top); deck(-w, w, v0, top, v1); deck(-half, half, back, ceiling, inner);
    for (const s of [-1, 1]) { along(s * w, v0, v1, roof, top); along(s * half, back, inner, roof - 1.4, ceiling); along(s * door.half, inner, v1, roof, roof + door.height); }
    for (const r of around(w, roof, top, hole)) across(v1, r.u0, r.u1, r.y0, r.y1);
    for (const r of around(half, roof, ceiling, hole)) across(inner, r.u0, r.u1, r.y0, r.y1);
    deck(-door.half, door.half, inner, roof + door.height, v1);
  }
  for (const { u, v, r, h } of TANKS) for (let i = 0; i < 8; i++) {
    const [a, b] = [i, i + 1].map((k): P2 => [u + Math.cos(k * Math.PI / 4) * r, v + Math.sin(k * Math.PI / 4) * r]);
    quad([a[0], roof, a[1]], [b[0], roof, b[1]], [b[0], roof + h, b[1]], [a[0], roof + h, a[1]]);
    out.push(u, roof + h, v, a[0], roof + h, a[1], b[0], roof + h, b[1]);
  }
  deck(-slot, slot, inside, PLAN.ground, PORCH.v0);
  deck(-slot, slot, PORCH.v0, PLAN.ground, PORCH.v1, PLAN.porch.low);
  deck(-slot, slot, PORCH.v1, PLAN.porch.low, hl + 0.45);

  // The balcony: as wide as the hall below it, behind an opening as wide as the slot.
  const { floor, kerb } = balcony;
  deck(-half, half, outer, floor, inside);
  deck(-slot, slot, inside, kerb, end);
  across(inside, -half, half, floor, kerb);
  for (const r of around(half, floor, height, WINDOWS)) across(outer, r.u0, r.u1, r.y0, r.y1);
  for (const s of [-1, 1]) { along(s * half, outer, inside, floor, height); across(inside, s * slot, s * half, kerb, height); along(s * slot, inside, end, kerb, height); }

  // Inside.
  const top = floorOf(last) + room;
  for (const s of [-1, 1]) {
    along(s * half, front, inside, 0, floorOf(0) + room);
    quad([s * mid, 0, landing], [s * mid, 0, stairs], [s * mid, parapetAt(stairs), stairs], [s * mid, parapetAt(landing), landing]); // between the flights
  }
  across(back, -half, half, 0, TOWER.ceiling);
  across(landing, -mid, mid, 0, parapetAt(landing));
  across(stairs, -mid, mid, 0, floorOf(attic));
  deck(-mid, mid, landing, parapetAt(landing), stairs, parapetAt(stairs));
  { // the parapet across the tower
    const y = floorOf(attic), h = y + parapet.height, v = stairs + parapet.thick;
    across(v, -mid, half, y, h);
    across(stairs, mid, half, top, h);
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
    }
    const rise = riseOf(k), next = floorOf(k + 1);
    deck(mid, half, foot, y, head, y + rise);
    deck(-half, half, back, y + rise, head);
    deck(-half, -mid, head, y + rise, foot, next);
    // The edge of the floor above, and the underside of the stairs, over the heads of those on the stairs below.
    const thick = k < last ? 0.14 : 0.2, d = (head - stairs) * -slopeOf(k);
    for (const s of [-1, 1]) across(stairs, s * mid, s * half, y + room, next - thick);
    if (!k) continue;
    deck(mid, half, stairs, y - thick, landing, y + rise - thick);
    deck(-half, half, back, y + rise - thick, landing);
    deck(-half, -mid, landing, y + rise - thick, stairs, y + rise - thick + d);
  }
  return out;
}

/** The walls of a flat that have windows. */
const glazed = (w: Slab) => w.a1 - w.a0 < 0.06;

/** What differs from one building to the next: the walls of its hall, with a hole for each door, and the flats behind those. */
function dwellings(building: number) {
  const out: number[] = [], { quad, deck, across, along, block } = shapes(out), top = floorOf(last) + room, list = Array.from({ length: FLATS }, (_, f) => doorOf(building, f));
  for (const s of [-1, 1]) for (let k = 0; k <= last; k++) {
    const [y0, y1] = [k ? floorOf(k) : 0, k < last ? floorOf(k + 1) : top];
    let at = back;
    for (const d of list.filter((f) => storeyOf(f) === k && sideOf(f) === s).sort((p, q) => doorAt(p) - doorAt(q))) {
      along(s * half, at, doorAt(d) - DOOR.half, y0, y1); along(s * half, doorAt(d) - DOOR.half, doorAt(d) + DOOR.half, floorOf(k) + DOOR.height, y1);
      at = doorAt(d) + DOOR.half;
    }
    along(s * half, at, front, y0, y1);
  }
  /** Something upright from the floor of a storey, or part of the way up. */
  const slab = (s: number, y: number, { a0, a1, v0, v1, y0 = 0, y1 = room }: Slab) => {
    block(Math.min(s * a0, s * a1), Math.max(s * a0, s * a1), y + y0, y + y1, v0, v1);
    if (y0) deck(Math.min(s * a0, s * a1), Math.max(s * a0, s * a1), v0, y + y0, v1);
  };
  // Whoever is in a flat can look and shoot out of its windows, but they are too low to climb through.
  const holes = list.flatMap((d) => windowsOf(d).map((o) => ({ ...o, u: o.s * o.out, v0: o.v - o.w / 2, v1: o.v + o.w / 2, y0: floorOf(storeyOf(d)) + o.sill, y1: floorOf(storeyOf(d)) + o.sill + o.tall })));
  /** A wall along v, the outer or the inner face, with the holes that go through it. */
  const pierced = (u: number, a: number, b: number, y0: number, y1: number) => {
    const mine = holes.filter((o) => (Math.abs(o.u - u) < 0.01 || Math.abs(o.s * o.in - u) < 0.01) && o.v > a && o.v < b && o.y0 >= y0 && o.y1 <= y1);
    let at = a;
    for (const v0 of [...new Set(mine.map((o) => o.v0))].sort((p, q) => p - q)) {
      const column = mine.filter((o) => o.v0 === v0).sort((p, q) => p.y0 - q.y0), { v1 } = column[0];
      along(u, at, v0, y0, y1);
      let y = y0;
      for (const o of column) { along(u, v0, v1, y, o.y0); y = o.y1; }
      along(u, v0, v1, y, y1);
      at = v1;
    }
    along(u, at, b, y0, y1);
  };
  OUTLINE.forEach(([u, v], i) => { const w = OUTLINE[(i + 1) % OUTLINE.length][1]; if (sideWall(i)) pierced(u, Math.min(v, w), Math.max(v, w), 0, SHELL.height); });
  for (const s of [-1, 1]) for (const t of [-1, 1]) { // the sides of the slots, which stand back at the large windows
    const { v0, v1, out: a } = ALCOVE, { slot, hl, height } = SHELL, [p, q] = [Math.min(s * slot, s * a), Math.max(s * slot, s * a)], wall = (u: number, c: number, d: number, y0: number, y1: number) => pierced(s * u, Math.min(t * c, t * d), Math.max(t * c, t * d), y0, y1);
    wall(slot, end, v0, 0, BAND); wall(a, v0, v1, 0, BAND); wall(slot, v1, hl, 0, BAND); wall(slot, end, hl, BAND, height);
    for (const v of [v0, v1]) across(t * v, p, q, 0, BAND);
    deck(p, q, Math.min(t * v0, t * v1), BAND, Math.max(t * v0, t * v1));
  }
  for (const { s, u, in: b, v0, v1, y0, y1 } of holes) { // through the thickness of the wall
    const [p, q] = [Math.min(u, s * b), Math.max(u, s * b)];
    for (const y of [y0, y1]) deck(p, q, v0, y, v1);
    for (const v of [v0, v1]) across(v, p, q, y0, y1);
  }
  for (const { s, v, y, w, d, h, kind } of LEDGES[building]) {
    const { hw } = SHELL, p = s * hw, q = s * (hw + d), a = v - w / 2, b = v + w / 2, up = kind === 'sheet' ? LEDGE.slope : 0;
    quad([p, y + up, a], [q, y, a], [q, y, b], [p, y + up, b]);
    deck(Math.min(p, q), Math.max(p, q), a, y - h, b);
    along(q, a, b, y - h, y);
    for (const e of [a, b]) across(e, Math.min(p, q), Math.max(p, q), y - h, y);
  }
  for (const d of list) {
    const s = sideOf(d), y = floorOf(storeyOf(d)), { walls, pieces, spots } = planOf(d), to = isFront(d) ? 1 : -1, party = isFront(d) ? PARTY_WALL.v1 : PARTY_WALL.v0;
    for (const h of [y, y + room]) { deck(s * half, s * NOTCH, to * NOTCH_V, h, party); deck(s * half, s * SIDE, to * NOTCH_V, h, to * ALCOVE.v0); deck(s * ALCOVE.out, s * SIDE, to * ALCOVE.v0, h, to * FAR_V); }
    for (const p of [...walls, ...shellOf(isFront(d)).filter((w) => !glazed(w)), PARTY_WALL, ...pieces, ...spots]) slab(s, y, p);
    for (const w of shellOf(isFront(d)).filter(glazed)) pierced(s * (w.a1 < NOTCH ? w.a1 : w.a0), w.v0, w.v1, y, y + room);
  }
  return out;
}

/** Everything solid of the buildings, as triangles in the world. */
export function buildingTriangles(): Float32Array {
  const same = solids(), own = SITES.map((_, k) => dwellings(k)), out = new Float32Array(own.reduce((n, t) => n + t.length, SITES.length * same.length));
  let o = 0;
  SITES.forEach((s, k) => { for (const t of [same, own[k]]) for (let i = 0; i < t.length; i += 3) { [out[o], out[o + 1], out[o + 2]] = s.toWorld(t[i], t[i + 1], t[i + 2]); o += 3; } });
  return out;
}

// ---------- where one can walk

const BODY = 0.3; // how far from a wall the middle of a zombie stays
const CELL = CELLS.size;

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
  /** Where the way goes on that ends here, if one does: how far across and along to the grid that follows. */
  exit(k: number, u: number, v: number): readonly [du: number, dv: number] | undefined;
  /** The building it belongs to, counted as in SITES. */
  home: number;
  /** Not the storeys inside but what is over them. */
  part?: 'roof';
  /** Where its walls can be climbed: points on them, and which way they look. */
  walls?: readonly Climb[];
  /** The number of the door that has to be open for someone to be here, or -1. Only where there are flats. */
  door?(k: number, u: number, v: number): number;
  /** The number of the flat a point is in, its doorway included, or -1. */
  flat?(k: number, u: number, v: number): number;
}

const OUT = SHELL.hl + BODY, AISLE = TRANSFORMER.u - BODY; // where the outdoor cells begin, and half the width one can walk on in the slot
const SILL = TOWER.front + BODY + CELL; // those of the roof are larger, and without one more here there was a gap before them

const HALLS: House[] = SITES.map(({ x, y: ground, z, turn, toLocal, toWorld }, home) => ({
  x, z, home, axis: [Math.cos(turn), -Math.sin(turn)], reach: 15, top: ground + TOWER.top - 0.3, cell: CELL,
  u0: -half - 0.02, v0: back, w: Math.ceil((2 * half + 0.04) / CELL), h: Math.ceil((OUT - back) / CELL), storeys: STOREYS + 1,
  toLocal, toWorld,
  level(k, u, v) {
    const y = ground + floorOf(k), slope = slopeOf(k), rise = riseOf(k);
    if (v > foot) {
      if (k === attic) return v <= SILL && Math.abs(u) <= (v <= TOWER.inner ? half : TOWER.door.half) ? y : NaN;
      if (k) return v <= front && Math.abs(u) <= half ? y : NaN;
      if (v <= inside) return Math.abs(u) <= half ? y : NaN;
      if (Math.abs(u) > SHELL.slot || v > OUT) return NaN;
      return y - (PLAN.ground - PLAN.porch.low) * Math.min(1, Math.max(0, (v - PORCH.v0) / (PORCH.v1 - PORCH.v0)));
    }
    if (k === attic || Math.abs(u) > half || v < back) return NaN;
    if (v < head) return y + rise;
    return y + (u > 0 ? (foot - v) * slope : rise + (v - head) * slope);
  },
  open(k, u, v) {
    const a = Math.abs(u);
    if (v > inside - gate.leaf && !k) return a <= (v > end + BODY ? AISLE : gate.half - BODY); // the leaves of the gate, the gate, and the slot in front of it
    if (k === attic && v > TOWER.inner - BODY) return a <= TOWER.door.half - BODY;
    if (a > half - BODY || (k && v > front - BODY) || v < back + BODY) return false;
    const flight = a >= mid + BODY;
    if (v > foot) return v > stairs + BODY + (k === attic && u > 0 ? parapet.thick : 0) || (flight && (u < 0 ? k > 0 : k < attic)); // only where stairs lead on
    return flight || v < landing - BODY;
  },
  within(u, v) {
    const { hw, hl, recess, recessDepth } = SHELL, a = Math.abs(u), b = Math.abs(v), m = BODY;
    if (a <= SHELL.slot - m && v < -end - m) return false; // the slot at the back is open, or it would be a refuge
    if (a <= AISLE && v > hl) return false; // at the entrance both grids overlap, or there would be a gap between them
    return a < hw - recessDepth + m && b < hl + m || (a < hw + m && b < hl + m && b > recess - m);
  },
  near: (u, v, slack) => Math.abs(u) < SHELL.hw + BODY + slack && Math.abs(v) < SHELL.hl + BODY + slack,
  exit: (k, _u, v) => (k === attic ? (v > SILL - CELL ? [0, CELL * 1.5] : undefined) : v > OUT - CELL ? [0, CELL * 1.5] : undefined),
}));

/** A place where a wall can be climbed: a point on it, and which way it looks. In the axes of the building. */
export interface Climb { u: number; v: number; nu: number; nv: number }
const CLIMBS: Climb[] = [0, 1, 3, 5, 6, 10, 11, 13, 15, 16].flatMap((i) => { // not in the slots
  const [u, v] = OUTLINE[i], [p, q] = OUTLINE[(i + 1) % OUTLINE.length], [nu, nv] = NORMALS[i], long = Math.hypot(p - u, q - v), n = Math.floor((long - 1) / 1.1);
  return Array.from({ length: n + 1 }, (_, k) => { const t = (0.5 + ((long - 1) * k) / n) / long; return { u: u + (p - u) * t, v: v + (q - v) * t, nu, nv }; });
});
/** The roof, in larger cells: there is little in the way up there. */
const ROOFS: House[] = HALLS.map((hall) => {
  const { hw, hl, slot, slotDepth, recess, recessDepth, roof } = SHELL, ix = hw - recessDepth, iz = hl - slotDepth, ground = hall.toWorld(0, 0, 0)[1];
  const inside = (u: number, v: number, m: number) => Math.abs(u) < hw - m && Math.abs(v) < hl - m && !(Math.abs(u) < slot + m && v < m - iz) && !(Math.abs(u) < half + m && v > outer - m) && !(Math.abs(u) > ix - m && Math.abs(v) < recess + m);
  return {
    ...hall, part: 'roof', cell: 2 * CELL, u0: -9.5, v0: -8.75, w: 38, h: 35, storeys: 1, walls: CLIMBS.filter((c) => !LEDGES[hall.home].some((l) => c.nu === l.s && Math.abs(c.v - l.v) < l.w / 2 + 0.55)), // not through what sticks out
    level(_k, u, v) {
      if (Math.abs(u) < TOWER.half && v > TOWER.back && v < TOWER.front) return NaN; // or it would hide the last steps from whoever comes from above
      return inside(u, v, 0) ? ground + roof : NaN;
    },
    open(_k, u, v) {
      if (Math.abs(u) < TOWER.half + BODY && v > TOWER.back - BODY && v < TOWER.front + BODY) return false;
      return inside(u, v, CAP + BODY) && TANKS.every((t) => Math.hypot(u - t.u, v - t.v) > t.r + BODY);
    },
    exit: () => undefined,
  };
});

/** The hall and the flats of a building are one grid. */
function withFlats(hall: House): House {
  const { u0, v0 } = CELLS, ground = hall.toWorld(0, 0, 0)[1];
  /** The flat a point is in, or -1. */
  const flat = (k: number, u: number, v: number) => (k >= attic || Math.abs(u) <= half || !inFlat(u, v) ? -1 : k * PER_STOREY + flatAt(u, v));
  const way = (k: number, u: number, v: number) => (k < attic ? doorway(k, u, v) : -1);
  return {
    ...hall, u0, v0, w: Math.ceil((-2 * u0) / CELL), h: Math.ceil((OUT - v0) / CELL),
    level: (k, u, v) => (flat(k, u, v) >= 0 ? ground + floorOf(k) : hall.level(k, u, v)),
    open(k, u, v) {
      const d = way(k, u, v), f = flat(k, u, v);
      if (d >= 0 && Math.abs(v - doorAt(d)) < DOOR.half - 0.28) return true;
      return f >= 0 ? flatOpen(doorOf(hall.home, f), u, v) : hall.open(k, u, v);
    },
    door(k, u, v) {
      const d = way(k, u, v), f = flat(k, u, v), n = f < 0 ? -1 : innerAt(Math.abs(u), v, CELL);
      if (!k && Math.abs(u) < gate.half && v >= gate.at - CELL / 2 && v < gate.at + CELL / 2) return gateOf(hall.home);
      return d >= 0 ? doorOf(hall.home, d) : n >= 0 ? innerDoor(doorOf(hall.home, f), n) : -1;
    },
    flat: (k, u, v) => { const f = Math.max(way(k, u, v), flat(k, u, v)); return f < 0 ? -1 : doorOf(hall.home, f); },
  };
}
/** First the inside of every building, in the order of SITES, then the roofs. */
export const HOUSES: House[] = [...HALLS.map(withFlats), ...ROOFS];

/** All front doors. Which of them are locked is drawn by lot for every game: see src/sim/doors.ts. */
export const DOORWAYS = Array.from({ length: SITES.length * FLATS }, (_, d) => d);
/** The front door of a flat, in the world: its middle on the wall of the hall, `off` metres into the hall. */
export function frontDoor(door: number, off = 0): Triple {
  return SITES[buildingOf(door)].toWorld(sideOf(door) * (half - off), floorOf(storeyOf(door)), doorAt(door));
}
/** The wall a door is in, in the axes of its building: one where v is always the same (`across`) or u, and the middle of the door. */
export function placeOf(door: number): { u: number; v: number; across: boolean } {
  if (isGate(door)) return { u: 0, v: gate.at, across: true };
  const flat = homeOf(door), s = sideOf(flat);
  if (!isInner(door)) return { u: s * half, v: doorAt(flat), across: false };
  const { a, v, across } = INNERS[door - innerDoor(flat, 0)];
  return { u: s * a, v: isFront(flat) ? v : -v, across };
}
/** Is someone on the balcony over the entrance? One gets there only by falling off the roof, and the horde not at all. */
export function onBalcony({ x, y, z }: { x: number; y: number; z: number }) {
  return SITES.some((S) => { if (Math.abs(x - S.x) > 6 || Math.abs(z - S.z) > 6) return false; const [u, v] = S.toLocal(x, z); return Math.abs(u) < half && v > outer && v < end + 0.2 && Math.abs(y - S.y - balcony.floor) < 0.6; });
}
