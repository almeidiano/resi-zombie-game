import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VARIANTS, WRIST, template, type Rig } from './characters.ts';
import { box, finer, merge, painted, pieces } from './lowpoly.ts';
import { look, surfaceMaterial, weave } from './surfaces.ts';
import type { ZombieType } from './sim/types.ts';
import type { Triple } from './sim/util.ts';

// Draws all zombies of one look with a single call. Their rigs are only a skeleton: where each limb is goes into a
// texture, one row per zombie, from which the graphics card puts the vertices in place. The same row says what makes
// that zombie different from the next: colours, dirt, and where it was shot.

export const BONES = ['hips', 'torso', 'head', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR', 'neck', 'limb', 'claw', 'tail', 'rock',
  'mid', 'chest', 'belly', 'nape', 'jaw', 'handL', 'handR', 'footL', 'footR', 'neck2', 'neck3', 'tail2', 'tail3'] as const;
export type Bone = (typeof BONES)[number];
/** Which part of a template each bone carries. Those after `rock` carry a piece of it only: a shape stays as it was built, and `LENDER` says whose. */
const PART: Partial<Record<Bone, keyof ReturnType<typeof template>['geo']>> = { hips: 'hips', torso: 'torso', head: 'head', armL: 'armL', armR: 'armR', foreL: 'fore', foreR: 'fore', legL: 'thigh', legR: 'thigh', shinL: 'shin', shinR: 'shin', neck: 'neck', limb: 'limb', claw: 'claw', tail: 'tail', rock: 'rock' };
const LENDER: Partial<Record<Bone, Bone>> = { mid: 'torso', chest: 'torso', belly: 'torso', nape: 'torso', jaw: 'head', handL: 'foreL', handR: 'foreR', footL: 'shinL', footR: 'shinR', neck2: 'neck', neck3: 'neck', tail2: 'tail', tail3: 'tail' };
const WIDE = 96, ROWS = 192, PER_LOOK = 96, GLOWS = 32; // texels of a row, zombies at most, those of one look, and what is added to the bone of something that glows
const SKIN = 87, CLOTH = 88, STATE = 89, WOUNDS = 90, BLOOD = 94; // after three texels for each bone
const ACROSS = 8; // zombies side by side in the texture, as it is sent line by line
export const MOST_WOUNDS = 4;

export interface Look {
  skin: THREE.Color; cloth: THREE.Color; blood: THREE.Color;
  /** Where its patterns begin, how dirty it is, and how broad compared to others. */
  offset: number; dirt: number; bulk: number;
}
/** Where a shot landed, seen from the bone it hit, in the shape as it was built. */
export interface Scar { bone: number; at: THREE.Vector3 }
export interface Drawn { rig: Rig; type: ZombieType; variant: number; look: Look; heat: number; scars: Scar[]; dead: number
  /** When last drawn: 2 for all of it, 1 for only its shadow, 0 for nothing. */
  shows?: 0 | 1 | 2 }

const data = new Float32Array(WIDE * ROWS * 4), table = new THREE.DataTexture(data, WIDE * ACROSS, ROWS / ACROSS, THREE.RGBAFormat, THREE.FloatType);
table.needsUpdate = true;
const uniforms = { hordeData: { value: table } };

const OF = /* glsl */`uniform highp sampler2D hordeData;
  vec4 ofZombie(int texel, int row) { return texelFetch(hordeData, ivec2(texel + (row % ${ACROSS}) * ${WIDE}, row / ${ACROSS}), 0); }`;
const PARS = /* glsl */`
  ${OF}
  attribute float bone, who;
  attribute vec3 bend; // the two bones that move a corner, and how much of it the second one does
  /** The lines of the matrix that puts it in its place. */
  vec4 line0, line1, line2;
  void findPlace() {
    int row = int(who + 0.5), a = int(bend.x + 0.5) * 3;
    line0 = ofZombie(a, row); line1 = ofZombie(a + 1, row); line2 = ofZombie(a + 2, row);
    if (bend.z > 0.0) {
      int b = int(bend.y + 0.5) * 3;
      line0 = mix(line0, ofZombie(b, row), bend.z); line1 = mix(line1, ofZombie(b + 1, row), bend.z); line2 = mix(line2, ofZombie(b + 2, row), bend.z);
    }
  }
`;
const PLACE = /* glsl */`
  vec3 transformed;
  {
    vec4 p = vec4(position, 1.0);
    p.xz *= ofZombie(${STATE}, int(who + 0.5)).z;
    transformed = vec3(dot(line0, p), dot(line1, p), dot(line2, p));
  }
`;
/** For shadows only where the shape is matters. */
const place = (s: THREE.WebGLProgramParametersWithUniforms) => {
  Object.assign(s.uniforms, uniforms);
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <begin_vertex>', `findPlace();\n${PLACE}`);
};

const TINT = /* glsl */`
  vec4 skinTint = ofZombie(${SKIN}, vRow), clothTint = ofZombie(${CLOTH}, vRow);
  vec4 state = ofZombie(${STATE}, vRow), gore = ofZombie(${BLOOD}, vRow);
  bool isSkin = vSurf.x > 5.5 && vSurf.x < 6.5, isCloth = vSurf.x > 4.5 && vSurf.x < 5.5;
  if (vGlow < 0.5) diffuseColor.rgb *= isSkin ? skinTint.rgb : isCloth ? clothTint.rgb : vec3(1.0);
`;
const WEAR = /* glsl */`
  float bloody = 0.0;
  if (vGlow < 0.5) {
    float mud = smoothstep(0.75, 1.0, broad * 0.75 + over.a * 0.35 + clothTint.a * 0.35);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.042, 0.03), mud * 0.75);
    bloody = gore.a * smoothstep(0.66, 0.74, broad * 0.6 + over.a * 0.5);
    for (int i = 0; i < int(state.w + 0.5); i++) {
      vec4 wound = ofZombie(${WOUNDS} + i, vRow);
      if (abs(wound.w - vBone) > 0.5) continue;
      vec3 off = vLocal - wound.xyz;
      float ragged = (over.a - 0.5) * 0.09, hole = length(off) + ragged;
      float run = length(off.xz) + ragged * 0.5 + max(0.0, -off.y) * 0.1; // it runs down from there
      bloody = max(bloody, max(smoothstep(0.105, 0.06, hole), step(off.y, 0.0) * smoothstep(-0.34, -0.1, off.y) * smoothstep(0.05, 0.028, run)));
      diffuseColor.rgb *= 1.0 - 0.8 * smoothstep(0.035, 0.02, hole);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, gore.rgb * (0.55 + 0.6 * relief.a), bloody * 0.92);
  }
`;
const SHINE = /* glsl */`
  roughnessFactor = mix(roughnessFactor, 0.16, bloody);
  if (vGlow > 0.5) { totalEmissiveRadiance = vColor.rgb * state.y; diffuseColor.rgb *= 0.2; }
  totalEmissiveRadiance += vec3(0.7, 0.22, 0.16) * state.x;
`;
/** All that the plain look needs of the above: what glows, and the flash of being hit. */
const PLAIN = /* glsl */`
  if (vGlow > 0.5) { totalEmissiveRadiance = vColor.rgb; diffuseColor.rgb = vec3(0.0); }
  totalEmissiveRadiance += vec3(0.7, 0.22, 0.16) * ofZombie(${STATE}, vRow).x;
`;

function hordeMaterial() {
  const m = surfaceMaterial({ detail: 1.6 });
  m.onBeforeCompile = (s) => {
    weave(s);
    Object.assign(s.uniforms, uniforms);
    const shared = 'flat varying float vGlow, vBone;\nflat varying int vRow;\nvarying vec3 vLocal;\n';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${PARS}\n${shared}`)
      .replace('#include <beginnormal_vertex>', 'findPlace();\nvec3 objectNormal = vec3(dot(line0.xyz, normal), dot(line1.xyz, normal), dot(line2.xyz, normal));')
      .replace('#include <begin_vertex>', PLACE)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\nvGlow = step(31.5, bone); vBone = mod(bone, 32.0); vRow = int(who + 0.5); vLocal = position;${look.plain ? '' : `\nvWear.z = ofZombie(${SKIN}, vRow).w;`}`);
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${OF}\n${shared}`);
    if (look.plain) { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', PLAIN); return; }
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${TINT}`).replace('#include <alphamap_fragment>', WEAR).replace('#include <emissivemap_fragment>', SHINE);
  };
  return m;
}

/** All limbs of a template in one shape. @param rough without the parts too small to see from afar */
function shapeOf(type: ZombieType, variant: number, rough: boolean) {
  const { geo, dims, eyes } = template(type, variant), parts: THREE.BufferGeometry[] = [], n = (b: Bone) => BONES.indexOf(b);
  /** @param by the bones that move it: one, or two of a row for each corner */
  const add = (g: THREE.BufferGeometry, bone: Bone, by: Bone | Bender = bone, glows = 0) => {
    const c = typeof by === 'string' ? g.clone() : finer(g, by.fine * (rough ? 2 : 1)), p = c.attributes.position, bend = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) bend.set(typeof by === 'string' ? [n(by), 0, 0] : by.at(p.getY(i), p.getZ(i)), i * 3);
    c.setAttribute('bone', new THREE.BufferAttribute(new Float32Array(p.count).fill(n(bone) + glows), 1));
    c.setAttribute('bend', new THREE.BufferAttribute(bend, 3));
    parts.push(c);
  };
  const bull = type === 'bull', still = type === 'flyer', thin = type === 'walker' || type === 'runner', big = type === 'brute';
  const spine = bull ? bender(['torso', 'mid', 'chest'], (_, z) => z, 0.27, 0.57, 0.63, 0.93, 0.16) : bender(['torso', 'mid', 'chest'], (y) => y / dims.torso, 0.05, 0.3, 0.36, 0.6, 0.11);
  const nape = bender(['neck', 'neck2', 'neck3'], (_, z) => z, 0.16, 0.4, 0.43, 0.67, 0.16), whip = bender(['tail', 'tail2', 'tail3'], (y) => -y, 0.15, 0.35, 0.4, 0.6, 0.3);
  /** What moves a piece of a part, by where its middle is. */
  const mover = (b: Bone, { x, y, z }: THREE.Vector3): Bone | Bender => {
    if (bull) return b === 'torso' ? (y < -0.1 && z > 0.33 && z < 0.68 && Math.abs(x) < 0.13 ? 'belly' : spine) : b === 'neck' ? nape : b === 'tail' ? whip : b;
    if (b === 'torso') return thin && y > 0.58 ? 'nape' : type === 'bloater' && y < 0.5 ? 'belly' : y > dims.torso * 0.6 ? 'chest' : spine;
    if (b === 'head') return y < (big ? 0.05 : 0.03) ? 'jaw' : b;
    if (b === 'foreL' || b === 'foreR') return y < -WRIST[type as keyof typeof WRIST] - 0.02 ? (b === 'foreL' ? 'handL' : 'handR') : b;
    if (b === 'shinL' || b === 'shinR') return z > 0.03 ? (b === 'shinL' ? 'footL' : 'footR') : b;
    return b;
  };
  for (const b of BONES) {
    const whole = PART[b] && geo[PART[b]];
    if (!whole) continue;
    const g = rough ? coarse(whole) : whole;
    if (still || b === 'rock') add(g, b); else for (const p of pieces(g)) add(p, b, mover(b, middle(p)));
  }
  if (!bull && !still) add(plainly(box(big ? 0.2 : 0.15, 0.07, 0.17, '#260b09', { p: [0, big ? 0 : 0.02, big ? 0.07 : 0.045] })), 'head'); // the inside of the mouth
  if (eyes) for (const side of [-1, 1]) add(painted(new THREE.BoxGeometry(eyes.s, eyes.s, 0.03).translate(side * eyes.x, eyes.y, eyes.z), eyes.color), 'head');
  if (geo.glow) for (const p of pieces(geo.glow)) { const { y, z } = middle(p); add(p, 'torso', y < 0.7 && z > 0 ? 'belly' : 'chest', GLOWS); }
  return mergeVertices(merge(parts), 1e-5); // corners shared by two triangles are worked out once
}
const plainly = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);
const middle = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.getCenter(new THREE.Vector3()); };
/** Bones in a row that a shape bends along, cut into pieces no longer than `fine` for it. */
interface Bender { fine: number; at: (y: number, z: number) => [first: number, second: number, share: number] }
const bender = (row: [Bone, Bone, Bone], along: (y: number, z: number) => number, a0: number, a1: number, b0: number, b1: number, fine: number): Bender => {
  const [i, j, k] = row.map((b) => BONES.indexOf(b)), share = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (v - from) / (to - from)));
  return { fine, at: (y, z) => { const v = along(y, z); return v < b0 ? [i, j, share(v, a0, a1)] : [j, k, share(v, b0, b1)]; } };
};

/** What each bone moves, in the shape as it was built: only what it moves more than others do. */
const reaches = new Map<string, Map<number, THREE.Box3>>();
function reachOf(type: ZombieType, variant: number, shape: THREE.BufferGeometry) {
  const { position: p, bend, bone } = shape.attributes, out = new Map<number, THREE.Box3>(), at = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const b = bend.getZ(i) > 0.5 ? bend.getY(i) : bend.getX(i);
    if (bone.getX(i) >= GLOWS || BONES[b] === 'rock') continue;
    let on = out.get(b);
    if (!on) out.set(b, (on = new THREE.Box3()));
    on.expandByPoint(at.fromBufferAttribute(p, i));
  }
  reaches.set(type + variant, out);
}

const _size = new THREE.Vector3(), _from = new THREE.Vector3(), _on = new THREE.Vector3(), _back = new THREE.Matrix4();
/** Where a bone begins in the part that lends it its shape. */
function beginning(rig: Rig, name: Bone): Triple | null {
  const lender = LENDER[name], o = rig[name];
  if (!lender || !o) return null;
  if (!o.userData.from) {
    const from: Triple = [0, 0, 0];
    for (let p: THREE.Object3D | null = o; p && p !== rig[lender]; p = p.parent) (p.userData.home as Triple).forEach((v, i) => { from[i] += v; });
    o.userData.from = from;
  }
  return o.userData.from;
}
/** The point of a body nearest to where a shot landed; of two parts that are both there, on the smaller one. */
export function landed({ rig, type, variant }: Pick<Drawn, 'rig' | 'type' | 'variant'>, where: THREE.Vector3): Scar {
  const scar: Scar = { bone: 1, at: new THREE.Vector3() };
  let best = Infinity, small = Infinity;
  rig.root.updateMatrixWorld(true);
  reaches.get(type + variant)?.forEach((reach, b) => {
    const name = BONES[b], part = rig[name];
    if (!part) return;
    _from.copy(where).applyMatrix4(_back.copy(part.matrixWorld).invert());
    const from = beginning(rig, name);
    if (from) _from.add(_on.fromArray(from));
    const d = reach.clampPoint(_from, _on).distanceTo(_from), { x, y, z } = reach.getSize(_size), size = x * y * z;
    if (d < best - 1e-4 || (d < best + 1e-4 && size < small)) { best = d; small = size; scar.bone = BONES.indexOf(LENDER[name] ?? name); scar.at.copy(_on); }
  });
  return scar;
}
/** Leaves out triangles that would be smaller than a pixel. */
function coarse(g: THREE.BufferGeometry) {
  const p = g.attributes.position, keep: number[] = [], [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    if (b.cross(c).length() / 2 > 0.0011) keep.push(i, i + 1, i + 2);
  }
  if (!keep.length) return g;
  const out = new THREE.BufferGeometry();
  for (const [name, at] of Object.entries(g.attributes)) {
    const n = at.itemSize, v = new Float32Array(keep.length * n);
    keep.forEach((from, to) => { for (let k = 0; k < n; k++) v[to * n + k] = at.array[from * n + k]; });
    out.setAttribute(name, new THREE.BufferAttribute(v, n));
  }
  return out;
}

/** The zombies of one look, near or far. Those in view come first: the others only cast shadows. */
class Batch {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  who = new THREE.InstancedBufferAttribute(new Float32Array(PER_LOOK), 1).setUsage(THREE.DynamicDrawUsage);
  seen = 0;
  all = 0;
  constructor(shape: THREE.BufferGeometry, material: THREE.Material, depth: THREE.Material, distance: THREE.Material) {
    const g = new THREE.InstancedBufferGeometry();
    for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a);
    g.setIndex(shape.index);
    g.setAttribute('who', this.who);
    const m = (this.mesh = new THREE.Mesh(g, material));
    m.customDepthMaterial = depth;
    m.customDistanceMaterial = distance;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = m.matrixAutoUpdate = false;
    m.onBeforeRender = () => { g.instanceCount = this.seen; };
    m.onBeforeShadow = () => { g.instanceCount = this.all; };
  }
}

/** A joint of a rig, in an order in which each comes after the one it hangs from. `to` is where its bone is in a row, if it is one. */
interface Joint { part: THREE.Object3D; parent: number; to: number; from: Triple | null }
function jointsOf(rig: Rig) {
  const all: Joint[] = [], names = new Map(BONES.map((name, i) => [rig[name] as THREE.Object3D | undefined, i]));
  const add = (part: THREE.Object3D, parent: number) => {
    const i = names.get(part), me = all.push({ part, parent, to: i === undefined ? -1 : i * 12, from: i === undefined ? null : beginning(rig, BONES[i]) }) - 1;
    for (const c of part.children) add(c, me);
  };
  add(rig.root, -1);
  return all;
}
const world = new Float64Array(64 * 12);
/**
 * Puts the bones of a rig into its row. The matrices of three.js would come to the same, but that takes several times as long
 * for a whole horde, and nobody else needs them: whoever asks for the place of a joint has it worked out then.
 */
function placeBones(rig: Rig, row: number) {
  const joints: Joint[] = (rig.root.userData.bones ??= jointsOf(rig)), w = world;
  data.fill(0, row, row + BONES.length * 12);
  for (let i = 0, m = 0; i < joints.length; i++, m += 12) {
    const { part, parent, to, from } = joints[i], { position: p, scale: s, quaternion: { x, y, z, w: q } } = part;
    const xx = 2 * x * x, yy = 2 * y * y, zz = 2 * z * z, xy = 2 * x * y, xz = 2 * x * z, yz = 2 * y * z, qx = 2 * q * x, qy = 2 * q * y, qz = 2 * q * z;
    const a = (1 - yy - zz) * s.x, b = (xy - qz) * s.y, c = (xz + qy) * s.z, d = (xy + qz) * s.x, e = (1 - xx - zz) * s.y, f = (yz - qx) * s.z, g = (xz - qy) * s.x, h = (yz + qx) * s.y, k = (1 - xx - yy) * s.z;
    if (parent < 0) { w[m] = a; w[m + 1] = b; w[m + 2] = c; w[m + 3] = p.x; w[m + 4] = d; w[m + 5] = e; w[m + 6] = f; w[m + 7] = p.y; w[m + 8] = g; w[m + 9] = h; w[m + 10] = k; w[m + 11] = p.z; }
    else for (let l = 0, u = parent * 12; l < 12; l += 4, u += 4) {
      const r0 = w[u], r1 = w[u + 1], r2 = w[u + 2];
      w[m + l] = r0 * a + r1 * d + r2 * g; w[m + l + 1] = r0 * b + r1 * e + r2 * h; w[m + l + 2] = r0 * c + r1 * f + r2 * k; w[m + l + 3] = r0 * p.x + r1 * p.y + r2 * p.z + w[u + 3];
    }
    if (to < 0 || !part.visible) continue;
    for (let l = 0; l < 12; l += 4) {
      const r0 = w[m + l], r1 = w[m + l + 1], r2 = w[m + l + 2], o = row + to + l;
      data[o] = r0; data[o + 1] = r1; data[o + 2] = r2;
      data[o + 3] = w[m + l + 3] - (from ? r0 * from[0] + r1 * from[1] + r2 * from[2] : 0); // the shape has it further on, where the part that lends it begins
    }
  }
}
const _ball = new THREE.Sphere(), _frustum = new THREE.Frustum(), _m = new THREE.Matrix4();

export class HordeView {
  group = new THREE.Group();
  /** Metres from which the simpler shape does. */
  far = 26;
  /** From 0, fast, to 2. */
  set quality(level: number) { this.far = [11, 18, 26][level]; this.shade = [0, 24, 34][level]; }
  /** Metres from which nobody casts a shadow. */
  shade = 34;
  #material = hordeMaterial();
  #depth = new THREE.MeshDepthMaterial();
  #distance = new THREE.MeshDistanceMaterial();
  #batches = new Map<string, [near: Batch, far: Batch]>();

  constructor() {
    this.#depth.onBeforeCompile = this.#distance.onBeforeCompile = place;
    this.group.name = 'horde';
  }

  #batch(type: ZombieType, variant: number) {
    const key = `${type}${variant}`;
    let b = this.#batches.get(key);
    if (!b) {
      const make = (rough: boolean) => { const shape = shapeOf(type, variant, rough); if (!rough) reachOf(type, variant, shape); return new Batch(shape, this.#material, this.#depth, this.#distance); };
      this.#batches.set(key, (b = [make(false), make(true)]));
      this.group.add(b[0].mesh, b[1].mesh);
    }
    return b;
  }
  /** Builds every look, so that nothing has to be built in the middle of a fight. */
  prepare() { for (const [k, n] of Object.entries(VARIANTS)) if (k !== 'survivor') for (let v = 0; v < n; v++) this.#batch(k as ZombieType, v); }

  /** @param hidden whether something solid is in front of it */
  draw(list: Iterable<Drawn>, camera: THREE.Camera, hidden: (d: Drawn) => boolean) {
    for (const pair of this.#batches.values()) for (const b of pair) b.seen = b.all = 0;
    camera.updateMatrixWorld();
    _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const later: [Batch, number][] = [];
    let row = 0;
    for (const d of list) {
      if (row >= ROWS) break;
      const { root } = d.rig, s = root.scale.x;
      _ball.center.copy(root.position).y += s;
      _ball.radius = (d.type === 'bull' ? 2.4 : 1.7) * s;
      if (d.dead) d.rig.hips.getWorldPosition(_ball.center); // a body may lie elsewhere
      const away = _ball.center.distanceTo(camera.position), seen = _frustum.intersectsSphere(_ball) && !hidden(d);
      d.shows = seen ? 2 : away > this.shade ? 0 : 1;
      if (!d.shows) continue;
      const batch = this.#batch(d.type, d.variant)[away > this.far ? 1 : 0];
      if (batch.all >= PER_LOOK) continue;
      batch.all++;
      this.#write(row, d);
      if (seen) batch.who.array[batch.seen++] = row; else later.push([batch, row]);
      row++;
    }
    const at = new Map<Batch, number>();
    for (const [b, r] of later) { const k = at.get(b) ?? b.seen; b.who.array[k] = r; at.set(b, k + 1); }
    for (const pair of this.#batches.values()) for (const b of pair) {
      b.mesh.visible = b.all > 0;
      if (b.all) { b.who.clearUpdateRanges(); b.who.addUpdateRange(0, b.all); b.who.needsUpdate = true; }
    }
    if (!row) return;
    table.clearUpdateRanges();
    for (let r = 0; r < row; r += ACROSS) table.addUpdateRange(r * WIDE * 4, Math.min(ACROSS, row - r) * WIDE * 4);
    table.needsUpdate = true;
  }

  #write(row: number, { rig, look: own, heat, scars, dead }: Drawn) {
    const o = row * WIDE * 4;
    placeBones(rig, o);
    const put = (texel: number, x: number, y: number, z: number, w: number) => { const k = o + texel * 4; data[k] = x; data[k + 1] = y; data[k + 2] = z; data[k + 3] = w; };
    const { skin, cloth, blood } = own;
    put(SKIN, skin.r, skin.g, skin.b, own.offset);
    put(CLOTH, cloth.r, cloth.g, cloth.b, own.dirt);
    put(STATE, heat, dead ? Math.max(0, 1 - dead * 0.8) * 1.6 : 1.6, look.plain ? 1 : own.bulk, scars.length);
    scars.forEach((s, i) => put(WOUNDS + i, s.at.x, s.at.y, s.at.z, s.bone));
    put(BLOOD, blood.r, blood.g, blood.b, Math.min(1, own.dirt * 0.8));
  }
}
