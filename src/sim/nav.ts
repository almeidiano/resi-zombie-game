import type { Box3, Vector3 } from 'three';
import type { House } from './building.ts';

// Navigation grid derived from the raw triangles of the map, plus a flow field that
// leads every zombie to the nearest player. One field serves any number of zombies.
//
// Outdoors a point has one ground. Inside the buildings the storeys lie above one another, so each has cells of
// its own, building after building behind the outdoor ones, and joined to them at the gates. Wherever someone may be
// indoors, pass their height as well: it tells which storey is meant.

const CELL = 0.5;
const STEP = 0.45;        // height difference walked over without slowing down
const CLIMB = 1.75;       // ledges and cars up to this height are clambered over
const DROP = 4;           // zombies happily fall this far
const BODY_LO = CLIMB + 0.05, BODY_HI = 2.1; // anything solid in this band above ground is a wall
const DX = [1, 1, 0, -1, -1, -1, 0, 1];
const DZ = [0, 1, 1, 1, 0, -1, -1, -1];
const BUCKETS = 256;      // must exceed the largest single edge cost
const INF = 0x7fffffff;
const EAST = [1, 0] as const;
const BY_HOUSE = 2;       // no way through this cell because of the building; whether a point in it is free, atHouse() tells
const REACH = 0.9;        // a floor this far above the feet still counts as the one stood on
export const COST_PER_METRE = 20;

/** Writes the direction from (x,z) to the centre of cell c into out. */
function towards(nav: NavGrid, c: number, x: number, z: number, out: Vector3) {
  const dx = nav.cellX(c) - x, dz = nav.cellZ(c) - z, l = Math.hypot(dx, dz);
  if (l < 1e-3) return false;
  out.set(dx / l, 0, dz / l);
  return true;
}

export class NavGrid {
  x0: number;
  z0: number;
  /** Size in cells. */
  w: number;
  h: number;
  ground: Float32Array;
  ceiling: Float32Array;
  blocked: Uint8Array;
  cost: Uint8Array;
  dist: Int32Array;
  offsets: number[];
  buckets: number[][];
  /** 1 for every cell of the playable region, once setHome() has found it. */
  main: Uint8Array | null = null;
  spawnCells: number[] = [];
  houses: House[];
  /** How many cells are outdoors; those of the buildings come after them, `size` for each. */
  outdoors: number;
  size: number;
  /** For every outdoor cell: which building's hall may be in it, and which (two at most) have walls close by. Counted from 1. */
  hallIn: Uint8Array;
  wallsBy: Uint8Array;
  /** Steps to the eight neighbours of a cell in a building. */
  inner: number[] = [];
  /** Ways that lead from one part to another: the gate, and the top of each staircase. */
  joints = new Map<number, [cell: number, cost: number][]>();
  joined: Uint8Array;

  constructor(positions: Float32Array, bounds: Box3, houses: House[] = []) {
    this.x0 = bounds.min.x;
    this.z0 = bounds.min.z;
    this.w = Math.ceil((bounds.max.x - bounds.min.x) / CELL);
    this.h = Math.ceil((bounds.max.z - bounds.min.z) / CELL);
    this.houses = houses;
    this.outdoors = this.w * this.h;
    this.size = houses.length ? houses[0].w * houses[0].h * houses[0].storeys : 0; // they are all alike
    this.hallIn = new Uint8Array(this.outdoors);
    this.wallsBy = new Uint8Array(this.outdoors * 2);
    const n = this.outdoors + this.size * houses.length;
    this.joined = new Uint8Array(n);
    this.ground = new Float32Array(n).fill(NaN);
    this.ceiling = new Float32Array(n).fill(-Infinity); // highest surface above the cell
    this.blocked = new Uint8Array(n);
    this.cost = new Uint8Array(n * 8);  // cost of moving from cell i in direction d, 0 = impossible
    this.dist = new Int32Array(n).fill(INF);
    this.offsets = DX.map((dx, d) => dx + DZ[d] * this.w);
    this.buckets = Array.from({ length: BUCKETS }, () => []);

    this.#rasterise(positions);
    if (houses.length) this.#furnish();
    this.#buildEdges();
    houses.forEach((H, k) => this.#joinHouse(H, k));
  }

  /** A grid with its own flow field that shares the map data: one per game on the server. */
  fork(): NavGrid {
    const nav: NavGrid = Object.create(this);
    nav.dist = new Int32Array(this.dist.length).fill(INF);
    return nav;
  }

  /**
   * Fixes the playable region (everything that can walk to x,z) and the places in it where
   * zombies may appear: flat, low, away from walls and not under a roof or a tree.
   */
  setHome(x: number, z: number) {
    this.main = null;
    this.updateField([{ x, z }]);
    const { w, h, ground, blocked, dist, ceiling } = this;
    this.main = new Uint8Array(dist.length);
    for (let c = this.outdoors; c < dist.length; c++) if (dist[c] < INF) this.main[c] = 1;
    this.spawnCells = [];
    for (let j = 5; j < h - 5; j++) for (let i = 5; i < w - 5; i++) {
      const c = j * w + i;
      if (dist[c] === INF) continue;
      this.main[c] = 1;
      if (ceiling[c] - ground[c] > 2 || ground[c] > 5) continue;
      let ok = true;
      for (let b = -2; b <= 2 && ok; b++) for (let a = -2; a <= 2; a++) {
        const n = c + a + b * w;
        if (blocked[n] || Math.abs(ground[n] - ground[c]) > 0.5) { ok = false; break; }
      }
      if (ok) this.spawnCells.push(c);
    }
  }

  /** Is the cell part of the playable region? */
  playable(c: number) { return c >= 0 && !!this.main?.[c]; }

  /** Is the cell in a building? */
  indoors(c: number) { return c >= this.outdoors; }

  /** The outdoor cell at a point, or -1 outside the grid. */
  outdoorCell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL);
    return i < 1 || j < 1 || i >= this.w - 1 || j >= this.h - 1 ? -1 : j * this.w + i;
  }

  /** The building a point outdoors is in, or too close to the walls of. Those are not in line with the cells, so it is worked out for each point. */
  atHouse(x: number, z: number): House | undefined {
    const c = this.outdoorCell(x, z);
    if (c < 0) return;
    for (let s = 0; s < 2; s++) {
      const H = this.houses[this.wallsBy[c * 2 + s] - 1];
      if (H?.within(...H.toLocal(x, z))) return H;
    }
  }

  /** The cell of a building a point is in, on the highest storey that is not above the feet; -1 outside. */
  indoorCell(x: number, z: number, y: number) {
    const o = this.outdoorCell(x, z), H = this.houses[this.hallIn[o] - 1];
    if (!H || y > H.top) return -1;
    const [u, v] = H.toLocal(x, z), i = Math.floor((u - H.u0) / H.cell), j = Math.floor((v - H.v0) / H.cell);
    if (i < 0 || j < 0 || i >= H.w || j >= H.h) return -1;
    let c = -1;
    for (let k = 0; k < H.storeys; k++) {
      const n = this.outdoors + (this.hallIn[o] - 1) * this.size + (k * H.h + j) * H.w + i, g = this.ground[n];
      if (!Number.isNaN(g) && (c < 0 || g <= y + REACH)) c = n;
    }
    return c;
  }

  /** The cell a point is in, or -1 outside the grid. Without a height, the lowest storey. */
  index(x: number, z: number, y = -Infinity) {
    const c = this.indoorCell(x, z, y);
    return c >= 0 ? c : this.outdoorCell(x, z);
  }
  cellX(c: number) { return c < this.outdoors ? this.x0 + ((c % this.w) + 0.5) * CELL : this.indoorCentre(c)[0]; }
  cellZ(c: number) { return c < this.outdoors ? this.z0 + (Math.floor(c / this.w) + 0.5) * CELL : this.indoorCentre(c)[2]; }
  indoorCentre(c: number) { const [, u, v] = this.indoorPlace(c); return this.houseOf(c).toWorld(u, 0, v); }
  /** The building an indoor cell belongs to. */
  houseOf(c: number) { return this.houses[Math.floor((c - this.outdoors) / this.size)]; }
  /** Storey and centre of an indoor cell, in the axes of its building. */
  indoorPlace(c: number): [k: number, u: number, v: number] {
    const H = this.houses[0], n = (c - this.outdoors) % this.size, row = Math.floor(n / H.w);
    return [Math.floor(row / H.h), H.u0 + ((n % H.w) + 0.5) * H.cell, H.v0 + ((row % H.h) + 0.5) * H.cell];
  }

  #rasterise(P: Float32Array) {
    const { w, h, x0, z0, ground, ceiling, blocked } = this;

    // Visits each cell centre a triangle covers, seen from above, with its height there.
    const scan = (t: number, visit: (c: number, y: number) => void) => {
      const ax = P[t], ay = P[t + 1], az = P[t + 2], bx = P[t + 3], by = P[t + 4], bz = P[t + 5],
        cx = P[t + 6], cy = P[t + 7], cz = P[t + 8];
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(den) < 1e-9) return;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / CELL - 0.5));
      const i1 = Math.min(w - 1, Math.floor((Math.max(ax, bx, cx) - x0) / CELL - 0.5));
      const j0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / CELL - 0.5));
      const j1 = Math.min(h - 1, Math.floor((Math.max(az, bz, cz) - z0) / CELL - 0.5));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den;
        const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den;
        if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
        visit(j * w + i, u * ay + v * by + (1 - u - v) * cy);
      }
    };

    // Pass 1: the lowest surface is the ground (roofs and canopies are above it).
    for (let t = 0; t < P.length; t += 9) {
      scan(t, (c, y) => { if (!(ground[c] <= y)) ground[c] = y; if (y > ceiling[c]) ceiling[c] = y; });
    }
    // Fill pinholes in the scan from their neighbours.
    for (let c = w + 1; c < w * h - w - 1; c++) {
      if (!Number.isNaN(ground[c])) continue;
      let s = 0, k = 0;
      for (const o of this.offsets) if (!Number.isNaN(ground[c + o])) { s += ground[c + o]; k++; }
      if (k >= 5) ground[c] = s / k;
    }

    // Pass 2: anything solid at body height blocks. Walls are nearly vertical and can miss
    // every cell centre, so triangles are also sampled across their surface.
    const mark = (c: number, y: number) => { const d = y - ground[c]; if (d > BODY_LO && d < BODY_HI) blocked[c] = 1; };
    const at = (x: number, y: number, z: number) => {
      const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL);
      if (i >= 0 && j >= 0 && i < w && j < h) mark(j * w + i, y);
    };
    for (let t = 0; t < P.length; t += 9) {
      scan(t, mark);
      const e1x = P[t + 3] - P[t], e1y = P[t + 4] - P[t + 1], e1z = P[t + 5] - P[t + 2];
      const e2x = P[t + 6] - P[t], e2y = P[t + 7] - P[t + 1], e2z = P[t + 8] - P[t + 2];
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const len = Math.hypot(nx, ny, nz);
      if (!len || Math.abs(ny) / len > 0.75) continue;
      const nU = Math.ceil(Math.hypot(e1x, e1y, e1z) / 0.2), nV = Math.ceil(Math.hypot(e2x, e2y, e2z) / 0.2);
      for (let a = 0; a <= nU; a++) for (let b = 0; b <= nV; b++) {
        const u = a / nU, v = b / nV;
        if (u + v > 1) break;
        at(P[t] + e1x * u + e2x * v, P[t + 1] + e1y * u + e2y * v, P[t + 2] + e1z * u + e2z * v);
      }
    }
    for (let c = 0; c < w * h; c++) {
      const i = c % w, j = (c / w) | 0;
      if (Number.isNaN(ground[c]) || i < 3 || j < 3 || i >= w - 3 || j >= h - 3) blocked[c] = 1;
    }
  }

  /** Closes the outdoor cells under the buildings and close to their walls, and lays out the storeys instead. */
  #furnish() {
    const { ground, ceiling, blocked, outdoors, hallIn, wallsBy } = this, slack = CELL * 0.71; // from the middle of a cell to its corners
    for (let c = 0; c < outdoors; c++) {
      const x = this.cellX(c), z = this.cellZ(c);
      this.houses.forEach((H, k) => {
        if (Math.abs(x - H.x) > H.reach || Math.abs(z - H.z) > H.reach) return;
        const [u, v] = H.toLocal(x, z);
        if (H.near(u, v, slack)) wallsBy[c * 2 + (wallsBy[c * 2] ? 1 : 0)] = k + 1;
        if (u > H.u0 - slack && u < H.u0 + H.w * H.cell + slack && v > H.v0 - slack && v < H.v0 + H.h * H.cell + slack) hallIn[c] = k + 1;
      });
      if (this.atHouse(x, z)) blocked[c] = BY_HOUSE;
    }
    const H = this.houses[0];
    for (let c = outdoors; c < ground.length; c++) {
      const [k, u, v] = this.indoorPlace(c);
      ceiling[c] = ground[c] = this.houseOf(c).level(k, u, v);
      blocked[c] = Number.isNaN(ground[c]) || !H.open(k, u, v) ? 1 : 0;
    }
    this.inner = DX.map((dx, d) => dx + DZ[d] * H.w);
  }

  #joinHouse(H: House, nr: number) {
    const { ground, blocked, cost, outdoors, inner, size } = this, first = outdoors + nr * size, floor = H.w * H.h, step = H.cell * COST_PER_METRE;
    const join = (a: number, b: number, k: number) => {
      for (const [from, to] of [[a, b], [b, a]]) { this.joints.set(from, [...(this.joints.get(from) ?? []), [to, k]]); this.joined[from] = 1; }
    };
    for (let c = first; c < first + size; c++) {
      if (blocked[c]) continue;
      const n = c - first, i = n % H.w, j = Math.floor(n / H.w) % H.h;
      const free = (d: number) => i + DX[d] >= 0 && i + DX[d] < H.w && j + DZ[d] >= 0 && j + DZ[d] < H.h && !blocked[c + inner[d]] && Math.abs(ground[c + inner[d]] - ground[c]) <= STEP;
      for (let d = 0; d < 8; d++) {
        if (!free(d) || (d & 1 && !(free(d - 1) && free((d + 1) & 7)))) continue;
        let k = (d & 1 ? 1.414 : 1) * step;
        for (let e = 0; e < 8; e += 2) if (!free(e)) { k += 4; break; } // keep off the walls
        cost[c * 8 + d] = Math.round(k);
      }
      // The last step of a staircase belongs to the storey below, the floor it leads to is the next one's.
      const up = c + floor + H.w;
      if (j + 1 < H.h && up < first + size && !blocked[up] && Math.abs(ground[up] - ground[c]) <= STEP) join(c, up, Math.round(step));
      const [, u, v] = this.indoorPlace(c);
      if (!H.doorstep(u, v)) continue;
      const [x, , z] = H.toWorld(u, 0, v + H.cell * 1.5), out = this.index(x, z);
      if (out >= 0 && out < outdoors && !blocked[out] && Math.abs(ground[out] - ground[c]) <= STEP) join(c, out, Math.round(step * 1.5));
    }
  }

  #buildEdges() {
    const { w, h, ground, blocked, cost, offsets } = this;
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const c = j * w + i;
      if (blocked[c]) continue;
      for (let d = 0; d < 8; d++) {
        const n = c + offsets[d];
        if (blocked[n]) continue;
        // Never cut the corner of a wall.
        if (d & 1 && (blocked[c + offsets[d - 1]] || blocked[c + offsets[(d + 1) & 7]])) continue;
        const dy = ground[n] - ground[c];
        if (dy > CLIMB || dy < -DROP) continue;
        let k = (d & 1 ? 1.414 : 1) * CELL * COST_PER_METRE;
        if (dy > STEP) k += 40 + dy * 40;
        else if (dy < -STEP) k += 12;
        for (const o of offsets) if (blocked[n + o]) { k += 12; break; } // keep off the walls
        cost[c * 8 + d] = Math.min(BUCKETS - 1, Math.round(k));
      }
    }
  }

  /** Height of the ground under something in the air or on a wall, such as a hit. */
  floorBelow({ x, y, z }: Vector3) { return this.heightAt(x, z, y - REACH + 0.04); }

  /** Nearest open cell to a point, searching outwards; with a height, not on a storey below it. */
  nearestOpen(x: number, z: number, maxR = 12, needReachable = false, y?: number) {
    const ok = (c: number) => c >= 0 && !this.blocked[c] && (!this.main || this.main[c]) && (!needReachable || this.dist[c] < INF)
      && (y === undefined || !this.indoors(c) || this.ground[c] > y - 2);
    const c0 = this.index(x, z, y);
    if (ok(c0)) return c0;
    for (let r = 1; r <= maxR; r++) {
      let best = -1, bd = Infinity;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const c = this.index(x + i * CELL, z + j * CELL, y), d = i * i + j * j;
        if (d < bd && ok(c)) { bd = d; best = c; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  /**
   * Dijkstra from all targets at once with a circular bucket queue (integer costs), so every
   * cell leads to its nearest target. Cells further than `reach` metres may be left out.
   */
  updateField(targets: { x: number; y?: number; z: number }[], reach = Infinity) {
    const { dist, cost, buckets, outdoors, joined } = this;
    const starts = targets.map((p) => this.nearestOpen(p.x, p.z, 40, false, p.y)).filter((c) => c >= 0);
    if (!starts.length) return;
    dist.fill(INF);
    let pending = 0;
    for (const c of starts) if (dist[c]) { dist[c] = 0; buckets[0].push(c); pending++; }
    const limit = reach * COST_PER_METRE;
    for (let D = 0; pending > 0; D++) {
      if (D > limit) { for (const q of buckets) q.length = 0; break; }
      const q = buckets[D % BUCKETS];
      for (let k = 0; k < q.length; k++) {
        const c = q[k];
        pending--;
        if (dist[c] !== D) continue;
        const offsets = c < outdoors ? this.offsets : this.inner;
        for (let d = 0; d < 8; d++) {
          const n = c + offsets[d];
          const e = cost[n * 8 + ((d + 4) & 7)]; // moving n -> c
          if (e && D + e < dist[n]) {
            dist[n] = D + e;
            buckets[(D + e) % BUCKETS].push(n);
            pending++;
          }
        }
        if (joined[c]) for (const [n, e] of this.joints.get(c)!) if (D + e < dist[n]) {
          dist[n] = D + e;
          buckets[(D + e) % BUCKETS].push(n);
          pending++;
        }
      }
      q.length = 0;
    }
  }

  /** Walking distance to the target in (roughly) metres. */
  pathDistance(x: number, z: number, y?: number) {
    const c = this.index(x, z, y);
    return c < 0 || this.dist[c] === INF ? Infinity : this.dist[c] / COST_PER_METRE;
  }

  /** Writes the direction to walk from (x,z) into out; false when there is no path. */
  steer(x: number, z: number, out: Vector3, y?: number) {
    let c = this.index(x, z, y);
    if (c >= 0 && this.blocked[c] === BY_HOUSE) { // along a wall: on to whichever cell beside it is closest to the target
      let best = -1;
      for (const o of this.offsets) if (!this.blocked[c + o] && this.dist[c + o] < (best < 0 ? INF : this.dist[best])) best = c + o;
      if (best >= 0) return towards(this, best, x, z, out);
    }
    if (c < 0 || this.blocked[c] || this.dist[c] === INF) {
      c = this.nearestOpen(x, z, 8, true, y);
      if (c < 0) return false;
      return towards(this, c, x, z, out);
    }
    // Look a few cells ahead so motion is smooth instead of snapping to 45 degrees.
    let n = c;
    for (let s = 0; s < 3; s++) {
      let best = -1, bd = this.dist[n];
      const offsets = n < this.outdoors ? this.offsets : this.inner;
      for (let d = 0; d < 8; d++) {
        if (!this.cost[n * 8 + d]) continue;
        const m = n + offsets[d];
        if (this.dist[m] < bd) { bd = this.dist[m]; best = m; }
      }
      if (this.joined[n]) for (const [m] of this.joints.get(n)!) if (this.dist[m] < bd) { bd = this.dist[m]; best = m; }
      if (best < 0) break;
      n = best;
    }
    return n !== c && towards(this, n, x, z, out);
  }

  /** Can something standing at height y move onto this point? */
  canStand(x: number, z: number, y: number) {
    const c = this.index(x, z, y);
    if (c < 0 || this.ground[c] - y > CLIMB || (!this.indoors(c) && this.atHouse(x, z))) return false;
    return !this.blocked[c] || this.blocked[c] === BY_HOUSE;
  }

  /** The same for walking there. Indoors that never leads over an edge, such as the parapet of the top storey. */
  canWalk(x: number, z: number, y: number) {
    const c = this.index(x, z, y);
    return this.canStand(x, z, y) && !(this.indoors(c) && this.ground[c] < y - 2); // harpies fly well over steep stairs
  }

  /** Moves something standing on the ground, along the wall when there is one in the way. False when it cannot move. */
  slide(p: Vector3, dx: number, dz: number) {
    if (this.canWalk(p.x + dx, p.z + dz, p.y)) { p.x += dx; p.z += dz; return true; }
    // Walls and cells of the building are not in line with the outdoor ones.
    const c = this.index(p.x, p.z, p.y), H = this.indoors(c) ? this.houseOf(c) : this.atHouse(p.x + dx, p.z + dz), [ax, az] = H?.axis ?? EAST, s = dx * ax + dz * az, t = dz * ax - dx * az;
    if (this.canWalk(p.x + ax * s, p.z + az * s, p.y)) { p.x += ax * s; p.z += az * s; return true; }
    if (this.canWalk(p.x - az * t, p.z + ax * t, p.y)) { p.x -= az * t; p.z += ax * t; return true; }
    return false;
  }

  /** Height of the ground at a point; of the storey someone at height y is on, if it is indoors. */
  heightAt(x: number, z: number, y = -Infinity) {
    const inside = this.indoorCell(x, z, y);
    if (inside >= 0) {
      const H = this.houseOf(inside), h = H.level(this.indoorPlace(inside)[0], ...H.toLocal(x, z)), g = this.ground[inside];
      return Math.abs(h - g) < STEP ? h : g; // a cell can reach a little beyond the end of a staircase
    }
    const fx = (x - this.x0) / CELL - 0.5, fz = (z - this.z0) / CELL - 0.5;
    const i = Math.max(0, Math.min(this.w - 2, Math.floor(fx))), j = Math.max(0, Math.min(this.h - 2, Math.floor(fz)));
    const c = this.index(x, z, Infinity); // as the building has been ruled out
    const g = this.ground, a = j * this.w + i;
    const base = c >= 0 ? g[c] : g[a];
    // Interpolate, but not across ledges or up walls.
    const pick = (k: number) => (Math.abs(g[k] - base) < STEP * 1.5 ? g[k] : base);
    const u = fx - i, v = fz - j;
    return (pick(a) * (1 - u) + pick(a + 1) * u) * (1 - v) + (pick(a + this.w) * (1 - u) + pick(a + this.w + 1) * u) * v;
  }
}
