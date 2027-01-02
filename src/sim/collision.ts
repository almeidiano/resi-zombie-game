import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { BULL } from './bull.ts';
import { DOORWAYS, GATE, HOUSES, PLAN, SITES, buildingTriangles, floorOf, placeOf } from './building.ts';
import { FENCES, entranceTriangles, groundTriangles, measureGround, type Heights } from './entrance.ts';
import { DOOR, DOOR_NUMBERS, INNERS, INNER_TOP, PER_STOREY, doorOf, flatAt, gateOf, innerAt, innerDoor } from './flats.ts';
import { BORDER, SUMMIT, landTriangles, toBorder, within } from './land.ts';
import { NavGrid } from './nav.ts';
import { upperTriangles } from './upper.ts';
import { OPEN, SHUT } from './doors.ts';
import type { Point } from './util.ts';

const _ray = new THREE.Ray(), _los = new THREE.Vector3();
/** Which way u points in each building, and how far from its middle a ray has to pass to have nothing to do with the doors. */
const AXES = SITES.map(({ turn }) => [Math.cos(turn), -Math.sin(turn)] as const), CLOSE = 8.9;
/** The walls with doors: where u, or v if `across`, is always the same. */
const WALLS: [at: number, across: boolean][] = [-1, 1].flatMap((s) => [[s * PLAN.half, false], [s * INNERS[0].a, false], [s * INNERS[2].v, true]] as [number, boolean][]);
/** The door at a place, y over the ground of the building and at most this far from the middle of its wall; or -1. */
function doorIn(building: number, u: number, y: number, v: number, far = 0.01) {
  const k = Math.floor((y - PLAN.ground) / PLAN.storey), a = Math.abs(u), high = y - floorOf(k);
  if (k < 0 || k >= PLAN.storeys || high > INNER_TOP) return -1;
  const door = doorOf(building, k * PER_STOREY + flatAt(u, v));
  if (Math.abs(a - PLAN.half) < far) return high < DOOR.height && Math.abs(Math.abs(v) - DOOR.front) < DOOR.half ? door : -1;
  const n = innerAt(a, v, far);
  return n < 0 ? -1 : innerDoor(door, n);
}

function join(...parts: Float32Array[]): Float32Array<ArrayBuffer> {
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  return all;
}

/** What the map is to the game rules: solid triangles and a walkable grid. No rendering. */
export class Collision {
  // All set by build(), which comes before anything else.
  bounds!: THREE.Box3;
  bvh!: MeshBVH;
  nav!: NavGrid;
  /** The same for a bull, which is too large for the buildings and for narrow places. */
  wide!: NavGrid;
  /** Height of the ground, in the axes of the entrance. */
  heights!: Heights;
  /** Cell of the car park where players start. */
  home!: number;
  /** How each door is, as in src/sim/doors.ts: shut, open or broken. Every game has its own. */
  doors = new Uint8Array(DOOR_NUMBERS);
  /** 1 for each front door that is locked in this game. */
  locked = new Uint8Array(DOORWAYS.length);

  build() {
    this.heights = measureGround();
    const { ground, things, walls, tops } = landTriangles(this.heights), upper = upperTriangles(this.heights), solid = join(ground, groundTriangles(this.heights), things, upper.things, buildingTriangles(), entranceTriangles(this.heights));
    const positions = join(solid, walls), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.bounds = new THREE.Box3();
    for (const [u, v] of BORDER) this.bounds.expandByPoint(new THREE.Vector3(...GATE.site.toWorld(u, 0, v)));
    this.bounds.expandByVector(new THREE.Vector3(2, 25, 2));
    this.bounds.max.y += SUMMIT;
    this.bvh = new MeshBVH(geo);
    // MeshBVH reorders an index, never the positions, so the nav grid can share them.
    this.nav = new NavGrid(solid, this.bounds, HOUSES, FENCES, join(tops, upper.tops), (x, z) => within(...GATE.site.toLocal(x, z)));
    this.home = this.nav.nearestOpen(-3, 16);
    this.nav.setHome(this.nav.cellX(this.home), this.nav.cellZ(this.home));
    this.wide = this.nav.roomy(BULL.room);
    this.wide.setHome(this.nav.cellX(this.home), this.nav.cellZ(this.home));
    this.resetDoors();
  }

  setDoor(door: number, state: number) { this.doors[door] = state; this.nav.setDoor(door, !state); }
  /** Shuts them all, but for the gates of the entrances, which stand open. */
  resetDoors() {
    this.doors.fill(0); this.nav.shutDoors();
    SITES.forEach((_, k) => { this.doors[gateOf(k)] = OPEN; });
  }

  /** Is a shut gate between two points, given by where the feet are? One sees and shoots through it, but nobody strikes through it. */
  barred(a: Point, b: Point) {
    const { half, height, at } = PLAN.gate;
    for (let k = 0; k < SITES.length; k++) {
      if (this.doors[gateOf(k)] !== SHUT) continue;
      const S = SITES[k], [u0, v0] = S.toLocal(a.x, a.z), [u1, v1] = S.toLocal(b.x, b.z), t = (at - v0) / (v1 - v0);
      if (t > 0 && t < 1 && Math.abs(u0 + (u1 - u0) * t) < half && a.y + (b.y - a.y) * t - S.y < floorOf(0) + height) return true;
    }
    return false;
  }

  /** How far along a ray a shut door is, which one, and in which building; Infinity if there is none. */
  doorOnWay(o: THREE.Vector3, d: THREE.Vector3, far: number): [far: number, door: number, building: number] {
    const flat = Math.max(1e-6, d.x * d.x + d.z * d.z);
    let best = Infinity, which = -1, where = -1;
    for (let b = 0; b < SITES.length; b++) {
      const S = SITES[b], x = o.x - S.x, z = o.z - S.z, near = Math.max(0, Math.min(far, -(x * d.x + z * d.z) / flat)), p = x + d.x * near, q = z + d.z * near;
      if (p * p + q * q > CLOSE * CLOSE) continue;
      const [u, v] = S.toLocal(o.x, o.z), [ax, az] = AXES[b], du = d.x * ax + d.z * az, dv = d.z * ax - d.x * az, h = o.y - S.y;
      for (const [at, across] of WALLS) {
        const hit = across ? (at - v) / dv : (at - u) / du;
        if (!(hit > 0 && hit < Math.min(far, best))) continue;
        const door = doorIn(b, across ? u + du * hit : at, h + d.y * hit, across ? at : v + dv * hit);
        if (door >= 0 && !this.doors[door]) { best = hit; which = door; where = b; }
      }
    }
    return [best, which, where];
  }

  /** Nobody gets past the border, not even off a roof. */
  keepIn(p: THREE.Vector3) {
    const [u, v] = GATE.site.toLocal(p.x, p.z);
    if (within(u, v)) return;
    const [a, b] = toBorder(u, v).at;
    [p.x, , p.z] = GATE.site.toWorld(a, 0, b);
  }

  /** Keeps someone upright out of the shut doors, on whichever side of them they are. */
  keepOut(p: THREE.Vector3, radius: number) {
    const c = this.nav.indoorCell(p.x, p.z, p.y);
    if (c < 0) return;
    const b = this.nav.houseOf(c).home, S = SITES[b], [u, v] = S.toLocal(p.x, p.z), { half, height, at } = PLAN.gate;
    if (this.doors[gateOf(b)] === SHUT && Math.abs(u) < half && Math.abs(v - at) < radius && p.y - S.y < floorOf(0) + height) {
      const by = (v < at ? -radius : radius) - (v - at), [ax, az] = AXES[b];
      p.x -= az * by; p.z += ax * by;
      return;
    }
    const door = doorIn(b, u, p.y - S.y + 0.5, v, radius);
    if (door < 0 || this.doors[door]) return;
    const wall = placeOf(door), off = wall.across ? v - wall.v : u - wall.u, by = (off < 0 ? -radius : radius) - off, [ax, az] = AXES[b];
    if (wall.across) { p.x -= az * by; p.z += ax * by; } else { p.x += ax * by; p.z += az * by; }
  }

  /** The same map with flow fields of its own. */
  fork(): Collision { return Object.create(this, { nav: { value: this.nav.fork() }, wide: { value: this.wide.fork() }, doors: { value: this.doors.slice() }, locked: { value: this.locked.slice() } }); }

  /** Nearest hit of a ray with the map, or null. `dir` must be normalised. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, far = 300): THREE.Intersection | null {
    _ray.origin.copy(origin);
    _ray.direction.copy(dir);
    const hit = this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far), [near, door, b] = this.doorOnWay(origin, dir, hit ? hit.distance : far);
    if (door < 0) return hit;
    const [ax, az] = AXES[b], normal = placeOf(door).across ? new THREE.Vector3(-az, 0, ax) : new THREE.Vector3(ax, 0, az);
    if (normal.dot(dir) > 0) normal.negate();
    return { distance: near, point: origin.clone().addScaledVector(dir, near), face: { a: 0, b: 0, c: 0, normal, materialIndex: 0 } } as unknown as THREE.Intersection;
  }

  hasLineOfSight(a: THREE.Vector3, b: THREE.Vector3) {
    const d = _los.subVectors(b, a);
    const len = d.length();
    if (len < 0.01) return true;
    return !this.raycast(a, d.multiplyScalar(1 / len), len);
  }
}
