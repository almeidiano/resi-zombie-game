import * as THREE from 'three';
import { VARIANTS, template, type Rig } from './characters.ts';
import { hatShape } from './hats.ts';
import { merge, painted } from './lowpoly.ts';
import { look, surfaceMaterial, weave } from './surfaces.ts';
import { HAT_KINDS, type HatKind } from './sim/hats.ts';
import type { ZombieType } from './sim/types.ts';

// Draws all zombies of one look with a single call. Their rigs are only a skeleton: where each limb is goes into a
// texture, one row per zombie, from which the graphics card puts the vertices in place. The same row says what makes
// that zombie different from the next: colours, dirt, and where it was shot.

export const BONES = ['hips', 'torso', 'head', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR', 'neck', 'limb', 'claw', 'tail', 'rock', 'hat'] as const;
export type Bone = (typeof BONES)[number];
/** Which part of a template each bone carries. Hats are drawn apart from the zombies, as any of them may wear any hat. */
const PART = { hips: 'hips', torso: 'torso', head: 'head', armL: 'armL', armR: 'armR', foreL: 'fore', foreR: 'fore', legL: 'thigh', legR: 'thigh', shinL: 'shin', shinR: 'shin', neck: 'neck', limb: 'limb', claw: 'claw', tail: 'tail', rock: 'rock' } as const;
const WIDE = 64, ROWS = 192, PER_LOOK = 96, GLOWS = 32; // texels of a row, zombies at most, those of one look, and what is added to the bone of something that glows
const SKIN = 51, CLOTH = 52, STATE = 53, WOUNDS = 54, BLOOD = 58; // after three texels for each bone
export const MOST_WOUNDS = 4;

export interface Look {
  skin: THREE.Color; cloth: THREE.Color; blood: THREE.Color;
  /** Where its patterns begin, how dirty it is, and how broad compared to others. */
  offset: number; dirt: number; bulk: number;
}
/** Where a shot landed, seen from the bone it hit. */
export interface Scar { bone: number; at: THREE.Vector3 }
export interface Drawn { rig: Rig; type: ZombieType; variant: number; look: Look; heat: number; scars: Scar[]; dead: number }

const data = new Float32Array(WIDE * ROWS * 4), table = new THREE.DataTexture(data, WIDE, ROWS, THREE.RGBAFormat, THREE.FloatType);
table.needsUpdate = true;
const uniforms = { hordeData: { value: table } };

const PARS = /* glsl */`
  uniform highp sampler2D hordeData;
  attribute float bone, who;
  /** A line of the matrix that puts a bone in its place. */
  vec4 boneLine(int i) { return texelFetch(hordeData, ivec2(int(mod(bone, 32.0) + 0.5) * 3 + i, int(who + 0.5)), 0); }
`;
const PLACE = /* glsl */`
  vec3 transformed;
  {
    vec4 p = vec4(position, 1.0);
    p.xz *= texelFetch(hordeData, ivec2(${STATE}, int(who + 0.5)), 0).z;
    transformed = vec3(dot(boneLine(0), p), dot(boneLine(1), p), dot(boneLine(2), p));
  }
`;
/** For shadows only where the shape is matters. */
const place = (s: THREE.WebGLProgramParametersWithUniforms) => {
  Object.assign(s.uniforms, uniforms);
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${PARS}`).replace('#include <begin_vertex>', PLACE);
};

const TINT = /* glsl */`
  vec4 skinTint = texelFetch(hordeData, ivec2(${SKIN}, vRow), 0), clothTint = texelFetch(hordeData, ivec2(${CLOTH}, vRow), 0);
  vec4 state = texelFetch(hordeData, ivec2(${STATE}, vRow), 0), gore = texelFetch(hordeData, ivec2(${BLOOD}, vRow), 0);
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
      vec4 wound = texelFetch(hordeData, ivec2(${WOUNDS} + i, vRow), 0);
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
/** All that the plain look needs of the above: eyes that shine, and the flash of being hit. */
const PLAIN = /* glsl */`
  if (vGlow > 0.5) { totalEmissiveRadiance = vColor.rgb; diffuseColor.rgb = vec3(0.0); }
  totalEmissiveRadiance += vec3(0.7, 0.22, 0.16) * texelFetch(hordeData, ivec2(${STATE}, vRow), 0).x;
`;

function hordeMaterial() {
  const m = surfaceMaterial({ detail: 1.6 });
  m.onBeforeCompile = (s) => {
    weave(s);
    Object.assign(s.uniforms, uniforms);
    const shared = 'flat varying float vGlow, vBone;\nflat varying int vRow;\nvarying vec3 vLocal;\n';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${PARS}\n${shared}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(dot(boneLine(0).xyz, normal), dot(boneLine(1).xyz, normal), dot(boneLine(2).xyz, normal));')
      .replace('#include <begin_vertex>', PLACE)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\nvGlow = step(31.5, bone); vBone = mod(bone, 32.0); vRow = int(who + 0.5); vLocal = position;${look.plain ? '' : `\nvWear.z = texelFetch(hordeData, ivec2(${SKIN}, vRow), 0).w;`}`);
    s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\nuniform highp sampler2D hordeData;\n${shared}`);
    if (look.plain) { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', PLAIN); return; }
    s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${TINT}`).replace('#include <alphamap_fragment>', WEAR).replace('#include <emissivemap_fragment>', SHINE);
  };
  return m;
}

/** A copy of a shape that goes where this bone is. */
function onBone(g: THREE.BufferGeometry, bone: Bone, glows = 0) {
  const c = g.clone();
  return c.setAttribute('bone', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count).fill(BONES.indexOf(bone) + glows), 1));
}
/** All limbs of a template in one shape. @param rough without the parts too small to see from afar */
function shapeOf(type: ZombieType, variant: number, rough: boolean) {
  const { geo, eyes } = template(type, variant), parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, bone: Bone, glows = 0) => { parts.push(onBone(rough && !glows ? coarse(g) : g, bone, glows)); };
  for (const b of BONES) { const g = b !== 'hat' && geo[PART[b]]; if (g) add(g, b); }
  if (eyes) for (const side of [-1, 1]) add(painted(new THREE.BoxGeometry(eyes.s, eyes.s, 0.03).translate(side * eyes.x, eyes.y, eyes.z), eyes.color), 'head', GLOWS);
  if (geo.glow) add(geo.glow, 'torso', GLOWS);
  return merge(parts);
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

const _ball = new THREE.Sphere(), _frustum = new THREE.Frustum(), _m = new THREE.Matrix4(), _none = new Float32Array(12);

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

  #batch(key: string, shape: (rough: boolean) => THREE.BufferGeometry) {
    let b = this.#batches.get(key);
    if (!b) {
      const make = (rough: boolean) => new Batch(shape(rough), this.#material, this.#depth, this.#distance);
      this.#batches.set(key, (b = [make(false), make(true)]));
      this.group.add(b[0].mesh, b[1].mesh);
    }
    return b;
  }
  #look(type: ZombieType, variant: number) { return this.#batch(`${type}${variant}`, (rough) => shapeOf(type, variant, rough)); }
  #hat(kind: HatKind) { return this.#batch(`hat-${kind}`, (rough) => onBone(rough ? coarse(hatShape(kind)) : hatShape(kind), 'hat')); }
  /** Builds every look and hat, so that nothing has to be built in the middle of a fight. */
  prepare() {
    for (const [k, n] of Object.entries(VARIANTS)) if (k !== 'survivor') for (let v = 0; v < n; v++) this.#look(k as ZombieType, v);
    for (const k of HAT_KINDS) this.#hat(k);
  }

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
      if (!seen && away > this.shade) continue;
      const rough = away > this.far ? 1 : 0, batch = this.#look(d.type, d.variant)[rough], { wears } = d.rig;
      if (batch.all >= PER_LOOK) continue;
      this.#write(row, d);
      for (const b of wears ? [batch, this.#hat(wears)[rough]] : [batch]) {
        if (b.all >= PER_LOOK) continue; // as many hats of a kind as there is room for
        b.all++;
        if (seen) b.who.array[b.seen++] = row; else later.push([b, row]);
      }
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
    for (let r = 0; r < row; r++) table.addUpdateRange(r * WIDE * 4, WIDE * 4); // it takes them row by row
    table.needsUpdate = true;
  }

  #write(row: number, { rig, look: own, heat, scars, dead }: Drawn) {
    const o = row * WIDE * 4;
    rig.root.updateMatrixWorld(true);
    BONES.forEach((name, i) => {
      const part = rig[name], k = o + i * 12;
      if (!part || !part.visible) { data.set(_none, k); return; }
      const e = part.matrixWorld.elements;
      for (let r = 0; r < 3; r++) { data[k + r * 4] = e[r]; data[k + r * 4 + 1] = e[4 + r]; data[k + r * 4 + 2] = e[8 + r]; data[k + r * 4 + 3] = e[12 + r]; }
    });
    const put = (texel: number, x: number, y: number, z: number, w: number) => { const k = o + texel * 4; data[k] = x; data[k + 1] = y; data[k + 2] = z; data[k + 3] = w; };
    const { skin, cloth, blood } = own;
    put(SKIN, skin.r, skin.g, skin.b, own.offset);
    put(CLOTH, cloth.r, cloth.g, cloth.b, own.dirt);
    put(STATE, heat, dead ? Math.max(0, 1 - dead * 0.8) * 1.6 : 1.6, look.plain ? 1 : own.bulk, scars.length);
    scars.forEach((s, i) => put(WOUNDS + i, s.at.x, s.at.y, s.at.z, s.bone));
    put(BLOOD, blood.r, blood.g, blood.b, Math.min(1, own.dirt * 0.8));
  }
}
