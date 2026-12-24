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

export const makeMaterial = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
export const sharedMaterial = makeMaterial();
