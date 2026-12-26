import * as THREE from 'three';
import type { Triple } from './sim/util.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Everything that moves is assembled from flat-shaded primitives, merged per limb with the
// colours baked into vertices, so a whole zombie is about a dozen draw calls.

const _c = new THREE.Color();

/** Position, rotation and scale of a part, and how much its triangles differ in brightness. */
export interface PartOptions { p?: Triple; r?: Triple; s?: Triple; jitter?: number }
/** tx and tz: how much wider the top is than the bottom. */
export interface BoxOptions extends PartOptions { tx?: number; tz?: number }

function finish(geo: THREE.BufferGeometry, color: string, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], jitter = 0.07 }: PartOptions = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(...p),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),
    new THREE.Vector3(...s),
  ));
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) {
    // One tint per triangle gives the faceted, hand-made look.
    const h = Math.sin((i + 1) * 91.7 + n * 3.1) * 43758.5453;
    _c.set(color).multiplyScalar(1 + ((h - Math.floor(h)) * 2 - 1) * jitter);
    for (let k = 0; k < 3; k++) _c.toArray(col, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Box whose top can be narrower or wider than its bottom. */
export function box(w: number, h: number, d: number, color: string, o: BoxOptions = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  const { tx = 1, tz = 1 } = o;
  if (tx !== 1 || tz !== 1) {
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) if (a.getY(i) > 0) { a.setX(i, a.getX(i) * tx); a.setZ(i, a.getZ(i) * tz); }
  }
  return finish(g, color, o);
}
export const ball = (r: number, color: string, o: PartOptions & { detail?: number } = {}) => finish(new THREE.IcosahedronGeometry(r, o.detail ?? 1), color, o);
export const rock = (r: number, color: string, o: PartOptions = {}) => finish(new THREE.DodecahedronGeometry(r, 0), color, o);
export const cone = (r: number, h: number, color: string, o: PartOptions & { seg?: number } = {}) => finish(new THREE.ConeGeometry(r, h, o.seg ?? 4), color, o);
export const tube = (r0: number, r1: number, h: number, color: string, o: PartOptions & { seg?: number } = {}) => finish(new THREE.CylinderGeometry(r0, r1, h, o.seg ?? 6), color, o);
/** Flat polygon seen from both sides; every corner must be visible from the first. */
export function sheet(points: Triple[], color: string, o: PartOptions = {}) {
  const v: number[] = [];
  for (let i = 1; i < points.length - 1; i++) v.push(...points[0], ...points[i], ...points[i + 1], ...points[0], ...points[i + 1], ...points[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return finish(g, color, o);
}
export const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts);

/** A plane to build on: a to the right, y up, d towards whoever looks at it. */
export type Space = (a: number, y: number, d: number) => Triple;
/** One colour, or one each for the front, back, sides and top of a box. */
export type Paint = string | { f?: string; b?: string; s: string; t?: string };

/** Collects flat faces, seen from one side only, for what does not move. Corners go round anticlockwise. */
export class Faces {
  pos: number[] = [];
  col: number[] = [];

  tri(a: Triple, b: Triple, c: Triple, color: string, shade = 1) {
    this.pos.push(...a, ...b, ...c);
    _c.set(color).multiplyScalar(shade);
    for (let i = 0; i < 3; i++) this.col.push(_c.r, _c.g, _c.b);
  }
  quad(a: Triple, b: Triple, c: Triple, d: Triple, color: string, shade = 1) { this.tri(a, b, c, color, shade); this.tri(a, c, d, color, shade); }
  /** Something flat on a plane. */
  plate(m: Space, a0: number, a1: number, y0: number, y1: number, d: number, color: string, shade = 1) { this.quad(m(a0, y0, d), m(a1, y0, d), m(a1, y1, d), m(a0, y1, d), color, shade); }

  /** @param back whether the side on the plane can be seen as well */
  box(m: Space, a0: number, a1: number, y0: number, y1: number, d0: number, d1: number, paint: Paint, back = false) {
    const p = typeof paint === 'string' ? { s: paint } : paint, { s, f = s, b = s, t = s } = p;
    this.quad(m(a0, y0, d1), m(a1, y0, d1), m(a1, y1, d1), m(a0, y1, d1), f);
    if (back) this.quad(m(a1, y0, d0), m(a0, y0, d0), m(a0, y1, d0), m(a1, y1, d0), b);
    this.quad(m(a0, y0, d0), m(a0, y0, d1), m(a0, y1, d1), m(a0, y1, d0), s);
    this.quad(m(a1, y0, d1), m(a1, y0, d0), m(a1, y1, d0), m(a1, y1, d1), s);
    this.quad(m(a0, y1, d1), m(a1, y1, d1), m(a1, y1, d0), m(a0, y1, d0), t);
    this.quad(m(a0, y0, d0), m(a1, y0, d0), m(a1, y0, d1), m(a0, y0, d1), s);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

export const makeMaterial = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
export const sharedMaterial = makeMaterial();
