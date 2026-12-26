import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { HOUSES, clearLots, lotTriangles, measureEdges, type Edge } from './building.ts';
import { NavGrid } from './nav.ts';
import type { Triple } from './util.ts';

// The scan's nodes carry a non-uniform scale (12.86 / 14.71 / 12.86) and are about 1.7x
// smaller than life (cars ~2.4 units long). These factors restore true proportions in
// metres, so people, cars and doorways have believable sizes.
const SCALE_XZ = 2;
const SCALE_Y = SCALE_XZ * (12.858 / 14.71);
const ORIGIN = [-33.3, 6.9, 14.7]; // centre of the car park, at ground level

export const MAP_SCALE: Triple = [SCALE_XZ, SCALE_Y, SCALE_XZ];
export const MAP_OFFSET = ORIGIN.map((v, i) => -v * MAP_SCALE[i]) as Triple;

const _ray = new THREE.Ray(), _los = new THREE.Vector3();

/** What the map is to the game rules: solid triangles and a walkable grid. No rendering. */
export class Collision {
  // All set by build(), which comes before anything else.
  bounds!: THREE.Box3;
  bvh!: MeshBVH;
  nav!: NavGrid;
  /** Where the scan and the lots of the buildings meet. */
  edges!: Edge[];
  /** Cell of the car park where players start. */
  home!: number;

  /** @param scan triangle soup in metres, nine numbers per triangle */
  build(scan: Float32Array) {
    scan = clearLots(scan);
    this.edges = measureEdges(scan);
    const lot = lotTriangles(this.edges), positions = new Float32Array(scan.length + lot.length);
    positions.set(scan);
    positions.set(lot, scan.length);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.computeBoundingBox();
    this.bounds = geo.boundingBox!;
    this.bvh = new MeshBVH(geo);
    // MeshBVH reorders an index, never the positions, so the nav grid can share them.
    this.nav = new NavGrid(positions, this.bounds, HOUSES);
    this.home = this.nav.nearestOpen(-3, 16);
    this.nav.setHome(this.nav.cellX(this.home), this.nav.cellZ(this.home));
  }

  /** The same map with a flow field of its own. */
  fork(): Collision { return Object.create(this, { nav: { value: this.nav.fork() } }); }

  /** Nearest hit of a ray with the map, or null. `dir` must be normalised. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, far = 300): THREE.Intersection | null {
    _ray.origin.copy(origin);
    _ray.direction.copy(dir);
    return this.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, far);
  }

  hasLineOfSight(a: THREE.Vector3, b: THREE.Vector3) {
    const d = _los.subVectors(b, a);
    const len = d.length();
    if (len < 0.01) return true;
    return !this.raycast(a, d.multiplyScalar(1 / len), len);
  }
}
