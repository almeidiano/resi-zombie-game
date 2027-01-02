import * as THREE from 'three';
import { box, ball, rock, cone, sheet, hull, bent, madeOf, merge, makeMaterial, sharedMaterial } from './lowpoly.ts';
import type { SurfaceMaterial } from './surfaces.ts';
import type { ZombieType } from './sim/types.ts';
import type { Triple } from './sim/util.ts';

// Rig convention: feet at y=0, facing +Z. Limbs hang down -Y from their pivot, so a negative
// rotation.x swings a limb forward, and a positive one leans the torso forward.

export type RigKind = ZombieType | 'survivor';
type Part = 'torso' | 'hips' | 'head' | 'armL' | 'armR' | 'fore' | 'thigh' | 'shin';
type ExtraPart = 'glow' | 'rock' | 'neck' | 'limb' | 'claw' | 'tail';
/** Joints that can be somewhere else than in a body that walks upright; x is for the left one of a pair. */
type JointName = 'hips' | 'torso' | 'head' | 'arm' | 'fore' | 'leg' | 'shin' | 'neck' | 'limb' | 'claw' | 'tail';
/** Which way the lower half of an arm or a leg folds in a ragdoll: from and to, in radians. */
interface Folds { fore: [number, number]; shin: [number, number] }
/** Lengths of the limbs, and how far to the side they are attached. */
interface Dims { hip: number; thigh: number; torso: number; shoulder: number; legX: number; arm: number; joints?: Partial<Record<JointName, Triple>>; folds?: Folds }
interface Eyes { color: string; x: number; y: number; z: number; s: number }
type Parts = Record<Part, THREE.BufferGeometry[]> & Partial<Record<ExtraPart, THREE.BufferGeometry[]>> & { dims: Dims; eyes?: Eyes };
type Geometry = Record<Part, THREE.BufferGeometry> & Partial<Record<ExtraPart, THREE.BufferGeometry>>;
interface Template { geo: Geometry; dims: Dims; eyes?: Eyes }
const PARTS: (Part | ExtraPart)[] = ['torso', 'hips', 'head', 'armL', 'armR', 'fore', 'thigh', 'shin', 'glow', 'rock', 'neck', 'limb', 'claw', 'tail'];

const pick = <T>(a: T[], i: number) => a[i % a.length];

function walkerParts(v: number): Parts {
  const skin = pick(['#7d9468', '#8a9a78', '#6f8a70'], v), dark = '#4d5c40', blood = '#6e1512';
  const shirt = pick(['#3f5f86', '#9a8f7a', '#7c3b3b', '#4a6b4c'], v), pants = pick(['#2f3646', '#4b4034', '#35383b'], v);
  return {
    dims: { hip: 0.9, thigh: 0.45, torso: 0.62, shoulder: 0.27, legX: 0.12, arm: 0.33 },
    eyes: { color: '#5c5126', x: 0.065, y: 0.17, z: 0.142, s: 0.034 },
    torso: [
      box(0.42, 0.34, 0.25, shirt, { p: [0, 0.42, 0], tx: 1.12 }),
      box(0.37, 0.27, 0.22, shirt, { p: [0, 0.13, 0] }),
      box(0.2, 0.17, 0.04, blood, { p: [0.07, 0.24, 0.115], r: [0, 0, 0.3] }),
      box(0.13, 0.02, 0.05, '#d9cfb4', { p: [0.07, 0.27, 0.125], r: [0, 0, 0.2] }),
      box(0.12, 0.02, 0.05, '#d9cfb4', { p: [0.07, 0.22, 0.125], r: [0, 0, 0.2] }),
      box(0.14, 0.1, 0.14, skin, { p: [0, 0.62, 0.01] }),
    ],
    hips: [box(0.36, 0.18, 0.23, pants, { p: [0, 0, 0] })],
    head: [
      box(0.25, 0.27, 0.26, skin, { p: [0, 0.17, 0], tx: 1.08 }),
      box(0.17, 0.08, 0.2, dark, { p: [0.015, 0.0, 0.05], r: [0.25, 0, 0.1] }),
      box(0.18, 0.035, 0.03, '#2a0b09', { p: [0, 0.065, 0.13] }),
      box(0.03, 0.03, 0.02, '#e6dfc6', { p: [-0.04, 0.075, 0.143] }),
      box(0.03, 0.03, 0.02, '#e6dfc6', { p: [0.03, 0.06, 0.143] }),
      box(0.29, 0.08, 0.3, pick(['#2b221c', '#5b4a35', '#1f1f22'], v), { p: [0, 0.32, -0.02], tx: 0.8 }),
      box(0.27, 0.16, 0.05, pick(['#2b221c', '#5b4a35', '#1f1f22'], v), { p: [0, 0.23, -0.14] }),
      box(0.1, 0.08, 0.1, blood, { p: [0.09, 0.3, 0.06] }),
    ],
    armL: [box(0.13, 0.2, 0.14, shirt, { p: [0, -0.07, 0] }), box(0.09, 0.2, 0.1, skin, { p: [0, -0.24, 0] })],
    armR: [box(0.13, 0.26, 0.14, shirt, { p: [0, -0.1, 0] }), box(0.09, 0.14, 0.1, skin, { p: [0, -0.26, 0] })],
    fore: [
      box(0.085, 0.28, 0.09, skin, { p: [0, -0.14, 0] }), box(0.1, 0.09, 0.11, dark, { p: [0, -0.32, 0] }),
      cone(0.022, 0.1, '#30382a', { p: [-0.03, -0.4, 0.03], r: [Math.PI, 0, 0] }),
      cone(0.022, 0.1, '#30382a', { p: [0.03, -0.4, 0.03], r: [Math.PI, 0, 0] }),
    ],
    thigh: [box(0.16, 0.46, 0.18, pants, { p: [0, -0.21, 0], tx: 1.1 })],
    shin: [box(0.13, 0.3, 0.14, pants, { p: [0, -0.13, 0] }), box(0.09, 0.14, 0.1, skin, { p: [0, -0.32, 0] }), box(0.12, 0.08, 0.25, '#2a2522', { p: [0, -0.41, 0.05] })],
  };
}

function runnerParts(v: number): Parts {
  const skin = pick(['#b98a86', '#a87f8a', '#c09a88'], v), raw = '#8c2f2c', bone = '#e3d8bd';
  const shorts = pick(['#1f2a3d', '#5b2230', '#2c3a2a'], v);
  const ribs = [];
  for (let i = 0; i < 4; i++) ribs.push(box(0.29 - i * 0.02, 0.022, 0.2, bone, { p: [0, 0.46 - i * 0.075, 0.015] }));
  const spine = [];
  for (let i = 0; i < 5; i++) spine.push(cone(0.035, 0.12, bone, { p: [0, 0.08 + i * 0.12, -0.13], r: [-1.9, 0, 0] }));
  return {
    dims: { hip: 0.88, thigh: 0.46, torso: 0.62, shoulder: 0.2, legX: 0.1, arm: 0.4 },
    eyes: { color: '#5e2412', x: 0.055, y: 0.16, z: 0.15, s: 0.04 },
    torso: [
      box(0.27, 0.34, 0.18, raw, { p: [0, 0.4, 0], tx: 1.2 }), box(0.17, 0.26, 0.13, skin, { p: [0, 0.12, 0] }),
      box(0.36, 0.09, 0.17, skin, { p: [0, 0.56, -0.01] }), box(0.09, 0.14, 0.1, skin, { p: [0, 0.64, 0.02], r: [0.4, 0, 0] }),
      ...ribs, ...spine,
    ],
    hips: [box(0.25, 0.2, 0.18, shorts)],
    head: [
      box(0.19, 0.22, 0.27, skin, { p: [0, 0.16, 0.01], tx: 1.12, tz: 0.85 }),
      box(0.15, 0.05, 0.22, raw, { p: [0, -0.02, 0.09], r: [0.45, 0, 0] }),
      ...[-0.055, -0.018, 0.018, 0.055].map((x) => cone(0.016, 0.07, bone, { p: [x, 0.035, 0.14], r: [Math.PI, 0, 0] })),
      ...[-0.05, 0, 0.05].map((x) => cone(0.016, 0.06, bone, { p: [x, 0.0, 0.18], r: [0.3, 0, 0] })),
      box(0.05, 0.06, 0.2, raw, { p: [0.05, 0.27, -0.02] }),
    ],
    armL: [box(0.075, 0.4, 0.08, skin, { p: [0, -0.18, 0] }), box(0.08, 0.12, 0.085, raw, { p: [0, -0.2, 0] })],
    armR: [box(0.075, 0.4, 0.08, skin, { p: [0, -0.18, 0] })],
    fore: [
      box(0.065, 0.36, 0.07, skin, { p: [0, -0.17, 0] }), box(0.09, 0.08, 0.06, raw, { p: [0, -0.38, 0] }),
      ...[-0.035, 0, 0.035].map((x) => cone(0.018, 0.24, '#1d1714', { p: [x, -0.52, 0.02], r: [Math.PI - 0.15, 0, 0] })),
    ],
    thigh: [box(0.12, 0.24, 0.14, shorts, { p: [0, -0.1, 0] }), box(0.09, 0.26, 0.1, skin, { p: [0, -0.33, 0] })],
    shin: [box(0.075, 0.4, 0.08, skin, { p: [0, -0.19, 0] }), box(0.08, 0.06, 0.24, raw, { p: [0, -0.39, 0.06] })],
  };
}

function bloaterParts(v: number): Parts {
  const skin = pick(['#6d7a55', '#7a6f7d'], v), belly = pick(['#97a35c', '#9c8a7a'], v), dark = '#474d38';
  const vest = '#c96a1e', pants = '#33302f', goo = '#b7f23c';
  return {
    dims: { hip: 0.86, thigh: 0.42, torso: 0.95, shoulder: 0.52, legX: 0.24, arm: 0.46 },
    eyes: { color: '#485a1c', x: 0.07, y: 0.14, z: 0.15, s: 0.036 },
    glow: [
      ball(0.1, goo, { p: [0.2, 0.52, 0.5], detail: 0 }), ball(0.075, goo, { p: [-0.24, 0.36, 0.49], detail: 0 }),
      ball(0.06, goo, { p: [-0.05, 0.65, 0.5], detail: 0 }), ball(0.09, goo, { p: [-0.4, 0.8, 0.12], detail: 0 }),
      ball(0.11, goo, { p: [0.24, 0.85, -0.36], detail: 0 }), ball(0.08, goo, { p: [-0.15, 0.6, -0.5], detail: 0 }),
    ],
    torso: [
      ball(0.56, belly, { p: [0, 0.36, 0.08], s: [1, 0.86, 0.94] }),
      ball(0.46, skin, { p: [0, 0.78, -0.03], s: [1.12, 0.72, 0.88] }),
      // the remains of a high-visibility vest, split over the belly
      box(0.1, 0.62, 0.05, vest, { p: [0.34, 0.68, 0.36], r: [-0.45, 0.5, 0.12] }),
      box(0.1, 0.62, 0.05, vest, { p: [-0.34, 0.68, 0.36], r: [-0.45, -0.5, -0.12] }),
      box(0.86, 0.5, 0.07, vest, { p: [0, 0.78, -0.42], r: [0.2, 0, 0], tx: 0.8 }),
      box(0.8, 0.07, 0.08, '#e9e2c0', { p: [0, 0.74, -0.45], r: [0.2, 0, 0] }),
      rock(0.12, dark, { p: [0.3, 0.1, 0.42] }), rock(0.1, dark, { p: [-0.38, 0.2, 0.3] }),
    ],
    hips: [box(0.7, 0.28, 0.52, pants, { p: [0, 0, 0.02], tx: 1.1 })],
    head: [
      box(0.26, 0.25, 0.27, skin, { p: [0, 0.13, 0], tx: 0.82, tz: 0.85 }),
      box(0.33, 0.13, 0.3, belly, { p: [0, 0.01, 0.03] }),
      box(0.17, 0.08, 0.05, '#1c2410', { p: [0, 0.05, 0.165] }),
      box(0.05, 0.16, 0.03, goo, { p: [0.04, -0.03, 0.19] }),
    ],
    armL: [box(0.25, 0.48, 0.26, skin, { p: [0, -0.2, 0], tx: 1.2 })],
    armR: [box(0.25, 0.48, 0.26, skin, { p: [0, -0.2, 0], tx: 1.2 }), rock(0.13, dark, { p: [-0.06, 0.03, 0] })],
    fore: [box(0.26, 0.38, 0.27, skin, { p: [0, -0.17, 0], tx: 0.75, tz: 0.75 }), box(0.3, 0.22, 0.3, dark, { p: [0, -0.43, 0] })],
    thigh: [box(0.3, 0.44, 0.34, pants, { p: [0, -0.19, 0], tx: 1.15 })],
    shin: [box(0.24, 0.32, 0.26, pants, { p: [0, -0.14, 0] }), box(0.26, 0.14, 0.42, '#231f1d', { p: [0, -0.37, 0.05] })],
  };
}

function flyerParts(v: number): Parts {
  const skin = pick(['#8f8ba6', '#a3929c', '#7f929c'], v), raw = '#7d2742', bone = '#ddd2ba', claw = '#1d1714';
  const web = pick(['#6b3350', '#5d3a62', '#74403f'], v), rags = pick(['#3a3547', '#4a3a34', '#2f3d42'], v);
  const ribs = [], spine = [];
  for (let i = 0; i < 4; i++) ribs.push(box(0.27 - i * 0.025, 0.022, 0.19, bone, { p: [0, 0.42 - i * 0.07, 0.015] }));
  for (let i = 0; i < 4; i++) spine.push(cone(0.03, 0.13, bone, { p: [0, 0.12 + i * 0.13, -0.13], r: [-1.9, 0, 0] }));
  // Wings hang along -Y like any arm, with the skin stretched towards the back (-Z).
  const finger = (len: number, angle: number) => box(0.024, len, 0.024, skin, { p: [0, -Math.cos(angle) * len / 2, -Math.sin(angle) * len / 2], r: [angle, 0, 0], tx: 1.4 });
  const upper = () => [
    box(0.08, 0.56, 0.09, skin, { p: [0, -0.26, 0] }), box(0.09, 0.14, 0.1, raw, { p: [0, -0.2, 0] }),
    sheet([[0, 0.02, 0], [0, -0.55, 0], [0, -0.57, -0.56], [0, -0.3, -0.42], [0, -0.04, -0.5]], web),
  ];
  return {
    dims: { hip: 0.86, thigh: 0.36, torso: 0.56, shoulder: 0.17, legX: 0.09, arm: 0.55 },
    eyes: { color: '#53385c', x: 0.06, y: 0.16, z: 0.15, s: 0.045 },
    torso: [
      box(0.27, 0.32, 0.19, raw, { p: [0, 0.36, 0], tx: 1.25 }), box(0.16, 0.24, 0.13, skin, { p: [0, 0.1, 0] }),
      box(0.38, 0.1, 0.18, skin, { p: [0, 0.5, -0.01] }), box(0.09, 0.14, 0.1, skin, { p: [0, 0.58, 0.02], r: [0.4, 0, 0] }),
      ...ribs, ...spine,
    ],
    hips: [box(0.22, 0.16, 0.17, rags), box(0.16, 0.28, 0.03, rags, { p: [0.02, -0.16, -0.09], r: [0.15, 0, 0.1], tx: 1.3 })],
    head: [
      box(0.2, 0.22, 0.26, skin, { p: [0, 0.16, 0.01], tx: 1.12, tz: 0.85 }),
      box(0.15, 0.05, 0.2, raw, { p: [0, -0.01, 0.08], r: [0.5, 0, 0] }),
      ...[-0.055, 0.055].map((x) => cone(0.018, 0.1, bone, { p: [x, 0.02, 0.14], r: [Math.PI, 0, 0] })),
      ...[-1, 1].map((s) => cone(0.055, 0.3, skin, { p: [s * 0.12, 0.33, -0.05], r: [-0.35, 0, -s * 0.45] })),
      box(0.05, 0.05, 0.2, raw, { p: [-0.04, 0.27, -0.01] }),
    ],
    armL: upper(),
    armR: upper(),
    fore: [
      finger(1.02, 0.05), finger(0.82, 0.82), cone(0.025, 0.14, claw, { p: [0, 0.05, 0.06], r: [1.1, 0, 0] }),
      sheet([[0, 0, 0], [0, -1.0, -0.05], [0, -0.66, -0.26], [0, -0.56, -0.6], [0, -0.26, -0.4], [0, -0.02, -0.56]], web),
    ],
    thigh: [box(0.1, 0.36, 0.12, skin, { p: [0, -0.17, 0], tx: 1.2 })],
    shin: [
      box(0.065, 0.32, 0.07, skin, { p: [0, -0.15, 0] }), box(0.1, 0.05, 0.14, raw, { p: [0, -0.32, 0.03] }),
      ...[-0.04, 0, 0.04].map((x) => cone(0.02, 0.17, claw, { p: [x, -0.39, 0.1], r: [Math.PI - 0.5, 0, 0] })),
      cone(0.02, 0.12, claw, { p: [0, -0.38, -0.05], r: [Math.PI + 0.5, 0, 0] }),
    ],
  };
}

function bruteParts(v: number): Parts {
  const skin = pick(['#a08478', '#8b8a7c'], v), dark = pick(['#6f4f49', '#5c5d4e'], v), raw = '#8f2f2b', vein = '#5d3247', pants = pick(['#39404d', '#4a4034'], v), bone = '#ddd2ba';
  const spine = [];
  for (let i = 0; i < 5; i++) spine.push(cone(0.05, 0.17, bone, { p: [0, 0.12 + i * 0.16, -0.27 - Math.sin(i * 0.8) * 0.06], r: [-1.8, 0, 0] }));
  const upper = (s: number) => [
    ball(0.3, skin, { p: [s * 0.04, 0.0, 0], s: [1, 0.95, 1] }), box(0.29, 0.5, 0.31, skin, { p: [0, -0.3, 0], tx: 1.15 }),
    box(0.05, 0.34, 0.04, vein, { p: [s * 0.11, -0.25, 0.15], r: [0, 0, s * 0.2] }),
  ];
  return {
    dims: { hip: 0.78, thigh: 0.36, torso: 0.82, shoulder: 0.58, legX: 0.2, arm: 0.56 },
    eyes: { color: '#591a10', x: 0.06, y: 0.13, z: 0.145, s: 0.036 },
    torso: [
      box(0.56, 0.4, 0.42, skin, { p: [0, 0.16, 0], tx: 1.3 }), box(0.98, 0.42, 0.56, skin, { p: [0, 0.56, 0], tx: 0.9 }),
      ball(0.27, skin, { p: [0.24, 0.55, 0.22], s: [1.05, 0.85, 0.6] }), ball(0.27, skin, { p: [-0.24, 0.55, 0.22], s: [1.05, 0.85, 0.6] }),
      ball(0.33, dark, { p: [0.27, 0.74, -0.15], s: [1.1, 0.7, 0.9] }), ball(0.33, dark, { p: [-0.27, 0.74, -0.15], s: [1.1, 0.7, 0.9] }),
      box(0.3, 0.24, 0.05, raw, { p: [-0.2, 0.28, 0.23], r: [0, 0, 0.3] }), box(0.24, 0.025, 0.05, bone, { p: [-0.2, 0.32, 0.245], r: [0, 0, 0.2] }),
      box(0.22, 0.025, 0.05, bone, { p: [-0.2, 0.25, 0.245], r: [0, 0, 0.2] }), rock(0.13, raw, { p: [0.4, 0.86, -0.08] }), ...spine,
    ],
    hips: [box(0.52, 0.26, 0.38, pants, { p: [0, 0, 0], tx: 1.1 }), box(0.54, 0.06, 0.4, '#241f1c', { p: [0, 0.12, 0] })],
    head: [
      box(0.23, 0.22, 0.26, skin, { p: [0, 0.12, 0], tx: 0.85, tz: 0.85 }), box(0.27, 0.13, 0.25, dark, { p: [0, 0.0, 0.05] }),
      box(0.2, 0.05, 0.05, '#260b09', { p: [0, 0.035, 0.165] }), box(0.24, 0.05, 0.08, dark, { p: [0, 0.18, 0.12], r: [0.2, 0, 0] }),
      ...[-0.07, -0.025, 0.025, 0.07].map((x) => box(0.028, 0.04, 0.02, bone, { p: [x, 0.02, 0.19] })), box(0.12, 0.05, 0.16, raw, { p: [0.05, 0.23, -0.02] }),
    ],
    armL: upper(1),
    armR: upper(-1),
    fore: [
      box(0.25, 0.46, 0.27, skin, { p: [0, -0.2, 0], tx: 0.85, tz: 0.85 }), box(0.3, 0.14, 0.32, dark, { p: [0, -0.4, 0] }),
      box(0.34, 0.27, 0.34, skin, { p: [0, -0.57, 0.02] }), ...[-0.12, -0.04, 0.04, 0.12].map((x) => box(0.068, 0.1, 0.1, raw, { p: [x, -0.68, 0.13] })),
      box(0.04, 0.34, 0.03, vein, { p: [0.05, -0.2, 0.135], r: [0, 0, 0.15] }),
    ],
    thigh: [box(0.27, 0.4, 0.31, pants, { p: [0, -0.17, 0], tx: 1.15 })],
    shin: [box(0.22, 0.2, 0.24, pants, { p: [0, -0.08, 0], tx: 1.1 }), box(0.18, 0.2, 0.2, skin, { p: [0, -0.24, 0] }), box(0.24, 0.12, 0.38, dark, { p: [0, -0.34, 0.06] })],
    rock: [rock(0.34, '#77716a', { jitter: 0.16 }), rock(0.19, '#5f5a55', { p: [0.2, 0.14, 0.08], jitter: 0.16 }), box(0.3, 0.09, 0.26, '#6b4f38', { p: [-0.05, -0.27, 0], r: [0.2, 0.3, 0.1] })],
  };
}

/**
 * The head of a bull, half skull: built the right way up, as one would draw it, and then turned over, as it hangs from the
 * neck by its chin. What drips or droops therefore goes up here.
 */
function bullHead(skin: string, moss: string) {
  const fur = ['#8a2a12', '#a2421c', '#5e1c0e'], bone = '#d3c29a', worn = '#b29d72', crack = '#4a3a2a', tooth = '#c9ad66', horn = ['#b9a47c', '#8f7a58', '#2e231d'];
  const gum = '#6e2b2a', sinew = ['#8a4a40', '#a8705c', '#5f2522'], nose = '#6d3f3a', void_ = '#070102';
  const both = <T>(f: (s: number) => T[]) => [-1, 1].flatMap(f), many = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
  /** Any number from 0 to 1, the same each time. */
  const any = (i: number) => { const h = Math.sin(i * 91.7 + 3.1) * 43758.5453; return h - Math.floor(h); };
  /** A hull that goes up: [height, how far forward, half width, half depth] of its cross-sections. */
  const up = (rings: [number, number, number, number][], color: string) => hull(rings.map(([y, z, w, d]) => [-z, y, w, d]), color, { r: [-Math.PI / 2, 0, 0] });
  /** A string of flesh, thin in the middle. */
  const strand = ([x0, y0, z0]: Triple, [x1, y1, z1]: Triple, r: number, color = sinew[0]) => bent([[x0, y0, z0, r], [(x0 + x1) / 2 + r, (y0 + y1) / 2 + r, (z0 + z1) / 2 - r, r * 0.35], [x1, y1, z1, r * 0.75]], color, { seg: 4 });
  const drip = ([x, y, z]: Triple, length: number, color = sinew[1]) => [...bent([[x, y, z, 0.007], [x + 0.004, y + length * 0.6, z, 0.0025], [x, y + length, z, 0.004]], color, { seg: 4 }), ball(0.007, color, { p: [x, y + length, z], s: [1, 1.5, 1], detail: 0 })];
  /** The empty socket of an eye: a rim of bone, what is left of the lid, and nothing inside. */
  const socket = (s: number) => {
    const c = [s * 0.087, 0.36, 0.124], turned = s * 0.67, side = [Math.cos(turned), 0, -Math.sin(turned)], out = [Math.sin(turned), 0, Math.cos(turned)];
    const ring = (R: number, r: number, d: number, color: string) => bent(many(10, (i) => {
      const n = (i % 9) + (s + 1) * 5, a = ((i % 9) / 9) * Math.PI * 2, wide = R * (0.78 + any(n + 13) * 0.44);
      return [0, 1, 2].map((k) => c[k] + side[k] * Math.cos(a) * wide * 1.08 + (k === 1 ? Math.sin(a) * wide * 0.92 : 0) + out[k] * (d + any(n) * 0.006)).concat(r * (0.4 + any(n + 31) * 1.1)) as [number, number, number, number];
    }), color, { seg: 5 });
    return [...ring(0.05, 0.015, 0, bone), ...ring(0.033, 0.012, 0.01, '#3a1012'), ball(0.035, void_, { p: [c[0], c[1], c[2]], r: [0, turned, 0], s: [1, 1, 0.45] })];
  };
  /** Teeth in a row from the back to the front of a jaw; `lean` turns them into the mouth. */
  const teeth = (s: number, [x0, y0, z0]: Triple, [x1, y1, z1]: Triple, lean: number, first: number) => many(6, (i) => {
    const t = i / 5, long = 0.028 + any(first + i) * 0.018;
    return box(0.017, long, 0.021, tooth, { p: [s * (x0 + (x1 - x0) * t), y0 + (y1 - y0) * t + Math.cos(lean) * long / 2, z0 + (z1 - z0) * t + Math.sin(lean) * long / 2], r: [lean, 0, s * (any(i + first + 7) - 0.5) * 0.3], tx: 0.55, tz: 0.6 });
  });
  /** A torn web between two edges: strings across it and from one to the next, with holes between them. */
  const web = (a: [Triple, Triple], b: [Triple, Triple], count: number, first: number) => {
    const on = ([p, q]: [Triple, Triple], t: number): Triple => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
    return many(count, (i) => {
      const t = (i + any(first + i) * 0.6) / count, u = Math.min(1, Math.max(0, t + (any(first + i + 50) - 0.5) * 0.5)), from = on(a, t), to = on(b, u), mid = on([from, to], 0.35 + any(first + i + 20) * 0.3), thick = 0.004 + any(first + i + 9) * 0.005;
      return [...strand(from, to, thick, sinew[i % 3]), ...strand(mid, on(b, Math.min(1, u + 1.3 / count)), 0.004, sinew[(i + 1) % 3]), ball(0.006 + any(i + first) * 0.006, sinew[(i + 2) % 3], { p: mid, detail: 0, s: [0.6, 1.4, 1] })];
    }).flat();
  };
  const parts = [
    // the back of the skull, still with its hide, and the bare face in front of it
    up([[0.25, -0.035, 0.075, 0.055], [0.35, -0.025, 0.115, 0.082], [0.46, -0.005, 0.132, 0.095], [0.54, -0.005, 0.115, 0.082], [0.58, -0.015, 0.055, 0.045]], skin),
    up([[0.12, 0.205, 0.042, 0.035], [0.17, 0.18, 0.05, 0.048], [0.25, 0.13, 0.062, 0.065], [0.33, 0.08, 0.1, 0.085], [0.41, 0.055, 0.12, 0.09], [0.49, 0.02, 0.1, 0.08]], bone),
    up([[0.425, 0.11, 0.07, 0.03], [0.47, 0.085, 0.112, 0.045], [0.545, 0.045, 0.095, 0.048], [0.59, 0.01, 0.045, 0.03]], fur[1]), // forehead
    ...both(socket),
    ...both((s) => [
      ...bent([[s * 0.025, 0.42, 0.148, 0.012], [s * 0.095, 0.428, 0.132, 0.023], [s * 0.142, 0.39, 0.065, 0.016]], bone, { seg: 5 }), // brow
      ...bent([[s * 0.1, 0.31, 0.11, 0.022], [s * 0.125, 0.272, 0.045, 0.017], [s * 0.105, 0.28, -0.025, 0.024]], worn, { seg: 5 }), // cheekbone
      ...bent([[s * 0.08, 0.31, 0.13, 0.016], [s * 0.05, 0.22, 0.17, 0.012], [s * 0.042, 0.135, 0.222, 0.011]], bone, { seg: 5 }),
      ball(0.026, void_, { p: [s * 0.078, 0.25, 0.085], r: [0, s * 1.2, -s * 0.5], s: [0.65, 1.4, 0.4], detail: 0 }), // the hole below the eye
      ball(0.017, void_, { p: [s * 0.021, 0.163, 0.224], r: [-0.35, 0, -s * 0.35], s: [0.65, 1.7, 0.5], detail: 0 }), // the bare opening of the nose
      cone(0.009, 0.045, bone, { p: [s * 0.038, 0.19, 0.22], r: [-0.25, 0, s * 0.5] }),
      ...bent([[s * 0.012, 0.44, 0.142, 0.0028], [s * 0.028, 0.36, 0.165, 0.0025], [s * 0.012, 0.31, 0.172, 0.0028], [s * 0.024, 0.23, 0.205, 0.0012]], crack, { seg: 4 }),
      ...bent([[s * 0.028, 0.36, 0.164, 0.0022], [s * 0.052, 0.31, 0.152, 0.001]], crack, { seg: 4 }),
      // upper jaw
      ...bent([[s * 0.083, 0.275, 0.02, 0.022], [s * 0.066, 0.19, 0.115, 0.022], [s * 0.046, 0.1, 0.212, 0.019]], worn, { seg: 5 }),
      ...bent([[s * 0.078, 0.238, 0.046, 0.013], [s * 0.05, 0.09, 0.205, 0.012]], gum, { seg: 5 }),
      ...teeth(s, [0.076, 0.232, 0.05], [0.049, 0.096, 0.196], -2.37, s + 2),
      ...bent([[s * 0.046, 0.085, 0.235, 0.017], [s * 0.052, 0.035, 0.244, 0.011], [s * 0.048, -0.008, 0.226, 0.001]], tooth, { seg: 5 }), // fang
      // lower jaw, dropped open
      ...bent([[s * 0.096, 0.285, -0.03, 0.02], [s * 0.092, 0.15, -0.046, 0.032], [s * 0.074, 0.055, 0.025, 0.028], [s * 0.052, -0.04, 0.11, 0.023], [s * 0.016, -0.052, 0.15, 0.022]], worn, { seg: 6 }),
      ...bent([[s * 0.075, 0.148, -0.018, 0.012], [s * 0.044, -0.012, 0.13, 0.012]], gum, { seg: 5 }),
      ...teeth(s, [0.071, 0.14, -0.008], [0.043, -0.008, 0.13], 0.77, s + 20),
      cone(0.012, 0.062, tooth, { p: [s * 0.036, 0.018, 0.145], r: [0.3, 0, -s * 0.2] }),
      ...bent([[s * 0.089, 0.2, -0.062, 0.003], [s * 0.1, 0.13, -0.07, 0.003], [s * 0.084, 0.07, -0.008, 0.002]], crack, { seg: 4 }),
      // what still holds the two jaws together
      ...strand([s * 0.1, 0.3, 0.01], [s * 0.095, 0.1, -0.03], 0.016, sinew[2]), ...strand([s * 0.105, 0.28, 0.045], [s * 0.088, 0.075, 0.005], 0.012),
      ...strand([s * 0.09, 0.27, 0.03], [s * 0.094, 0.15, -0.04], 0.01, sinew[1]), ...strand([s * 0.08, 0.235, 0.065], [s * 0.066, 0.05, 0.05], 0.009),
      ...strand([s * 0.072, 0.195, 0.108], [s * 0.076, 0.055, 0.02], 0.006, sinew[1]), ...strand([s * 0.062, 0.16, 0.14], [s * 0.052, 0.01, 0.105], 0.005, sinew[2]),
      ...strand([s * 0.052, 0.12, 0.185], [s * 0.056, 0.015, 0.1], 0.004, sinew[1]), ...strand([s * 0.082, 0.22, 0.07], [s * 0.085, 0.1, -0.035], 0.005, sinew[2]),
      ...strand([s * 0.096, 0.235, 0.03], [s * 0.078, 0.11, 0.015], 0.004), ...strand([s * 0.118, 0.27, 0.035], [s * 0.096, 0.13, -0.05], 0.007),
      sheet([[s * 0.104, 0.29, 0.005], [s * 0.096, 0.2, -0.015], [s * 0.092, 0.13, -0.045], [s * 0.1, 0.22, -0.055]], sinew[2]),
      sheet([[s * 0.1, 0.24, 0.035], [s * 0.084, 0.09, 0.012], [s * 0.088, 0.15, 0.01]], gum),
      sheet([[s * 0.09, 0.07, 0.0], [s * 0.094, 0.185, -0.02], [s * 0.075, 0.09, 0.03]], sinew[0]),
      ...web([[s * 0.132, 0.278, -0.035], [s * 0.112, 0.225, 0.095]], [[s * 0.128, 0.11, -0.06], [s * 0.094, 0.028, 0.07]], 9, s + 100), // over the corner of the mouth
      ...web([[s * 0.122, 0.2, -0.062], [s * 0.102, 0.08, 0.025]], [[s * 0.108, 0.255, -0.045], [s * 0.102, 0.17, 0.075]], 6, s + 140),
      ...web([[s * 0.132, 0.285, -0.035], [s * 0.136, 0.285, 0.055]], [[s * 0.14, 0.43, -0.06], [s * 0.136, 0.405, 0.035]], 6, s + 170), // from cheek to skull
      // rags of hide left on the bone
      sheet([[s * 0.122, 0.4, 0.06], [s * 0.128, 0.31, 0.04], [s * 0.118, 0.34, 0.01], [s * 0.132, 0.27, -0.01], [s * 0.125, 0.36, -0.045], [s * 0.132, 0.44, -0.02]], fur[s < 0 ? 0 : 1]),
      sheet([[s * 0.104, 0.205, -0.05], [s * 0.102, 0.12, -0.06], [s * 0.096, 0.135, -0.025], [s * 0.094, 0.07, -0.01], [s * 0.1, 0.11, -0.065]], fur[2]),
      ...many(7, (i) => cone(0.011, 0.055 + any(i + s * 3) * 0.03, fur[i % 3], { p: [s * (0.07 - i * 0.004 + any(i + 2) * 0.008), 0.305 - i * 0.017, 0.135 + i * 0.012], r: [Math.PI - 0.7, 0, s * (0.5 + any(i + 14) * 0.5)] })),
      sheet([[s * 0.066, 0.29, 0.158], [s * 0.094, 0.3, 0.125], [s * 0.09, 0.24, 0.105], [s * 0.07, 0.258, 0.14], [s * 0.058, 0.2, 0.17], [s * 0.05, 0.265, 0.172]], fur[s < 0 ? 1 : 2]),
      // strings of slime and rags of skin, which hang towards the horns
      ...drip([s * 0.125, 0.27, 0.045], 0.1 + s * 0.02), ...drip([s * 0.096, 0.15, -0.048], 0.085, sinew[0]), ...drip([s * 0.05, -0.032, 0.12], 0.075 - s * 0.02),
      ...drip([s * 0.13, 0.405, 0.075], 0.085), ...drip([s * 0.062, 0.2, 0.125], 0.055, sinew[0]),
      sheet([[s * 0.13, 0.41, 0.06], [s * 0.11, 0.42, 0.1], [s * 0.125, 0.5, 0.085], [s * 0.138, 0.47, 0.06], [s * 0.132, 0.54, 0.035]], fur[2]),
      // ears, torn
      sheet([[s * 0.105, 0.42, -0.035], [s * 0.2, 0.405, -0.04], [s * 0.285, 0.47, -0.045], [s * 0.215, 0.47, -0.035], [s * 0.235, 0.525, -0.04], [s * 0.17, 0.49, -0.035], [s * 0.115, 0.49, -0.035]], fur[0]),
      sheet([[s * 0.12, 0.435, -0.025], [s * 0.195, 0.425, -0.028], [s * 0.245, 0.465, -0.033], [s * 0.13, 0.47, -0.026]], gum),
      // horns: pale and ringed where they grow, cracked, dark at the tips
      ...bent([[s * 0.08, 0.49, -0.012, 0.056], [s * 0.18, 0.52, -0.006, 0.049], [s * 0.272, 0.57, 0.028, 0.04]], horn[0], { jitter: 0.12 }),
      ...bent([[s * 0.272, 0.57, 0.028, 0.04], [s * 0.328, 0.65, 0.082, 0.029]], horn[1], { jitter: 0.12 }),
      ...bent([[s * 0.328, 0.65, 0.082, 0.029], [s * 0.332, 0.735, 0.145, 0.016], [s * 0.296, 0.815, 0.2, 0.001]], horn[2]),
      ...bent([[s * 0.105, 0.498, -0.01, 0.061], [s * 0.125, 0.504, -0.009, 0.055]], horn[1], { jitter: 0.12 }), ...bent([[s * 0.15, 0.511, -0.008, 0.056], [s * 0.166, 0.516, -0.007, 0.05]], worn),
      ...bent([[s * 0.14, 0.52, 0.044, 0.0028], [s * 0.2, 0.527, 0.04, 0.003], [s * 0.232, 0.558, 0.05, 0.0025], [s * 0.3, 0.605, 0.085, 0.0015]], crack, { seg: 4 }),
      ...bent([[s * 0.2, 0.527, 0.04, 0.0025], [s * 0.225, 0.515, 0.04, 0.001]], crack, { seg: 4 }),
    ]),
    // the roof and the floor of the mouth, and its dark throat
    up([[0.07, -0.005, 0.042, 0.025], [0.18, -0.01, 0.07, 0.045], [0.3, -0.005, 0.078, 0.05]], '#1c0607'),
    box(0.085, 0.02, 0.2, gum, { p: [0, 0.165, 0.128], r: [0.8, 0, 0], tx: 0.9 }),
    box(0.055, 0.02, 0.17, '#5a2021', { p: [0, 0.052, 0.045], r: [0.75, 0, 0] }), // tongue
    ...[-0.027, -0.009, 0.009, 0.027].map((x) => box(0.014, 0.03, 0.013, tooth, { p: [x, 0.066, 0.228], r: [0.35, 0, x * 3], tx: 1.2 })),
    ...[-0.024, -0.008, 0.008, 0.024].map((x) => box(0.012, 0.028, 0.012, tooth, { p: [x, -0.024, 0.157], r: [-0.2, 0, x * 3], tx: 0.75 })),
    ball(0.03, worn, { p: [0, -0.052, 0.148], s: [1.3, 0.8, 0.9], detail: 0 }),
    // all that is left of the muzzle, with its nostrils
    up([[0.062, 0.232, 0.035, 0.028], [0.085, 0.244, 0.066, 0.048], [0.125, 0.246, 0.07, 0.05], [0.152, 0.228, 0.042, 0.03]], nose),
    ...both((s) => [
      ball(0.02, void_, { p: [s * 0.036, 0.108, 0.29], r: [0, s * 0.5, s * 0.5], s: [0.75, 1.15, 0.5] }),
      ...bent([[s * 0.017, 0.092, 0.296, 0.008], [s * 0.03, 0.133, 0.291, 0.011], [s * 0.058, 0.128, 0.276, 0.01], [s * 0.062, 0.095, 0.275, 0.008]], nose, { seg: 5 }),
    ]),
    ...[-0.048, -0.016, 0.022, 0.05].map((x, i) => cone(0.017, 0.05 + any(i + 40) * 0.03, i % 2 ? fur[2] : nose, { p: [x, 0.16, 0.236 - Math.abs(x) * 0.4], r: [0.35, 0, x * 5] })), // its ragged edge
    ...drip([0.028, 0.15, 0.272], 0.09), ...drip([-0.05, 0.13, 0.28], 0.05, sinew[0]), ...drip([0.008, -0.052, 0.17], 0.065), ...drip([-0.022, 0.58, 0.03], 0.085, sinew[0]), ...drip([0.055, 0.56, 0.05], 0.06),
    // the strip of hide that runs down the face, and tufts of it on the forehead and behind the jaws
    sheet([[-0.055, 0.438, 0.146], [0.062, 0.445, 0.143], [0.034, 0.37, 0.16], [0.046, 0.335, 0.165], [0.01, 0.34, 0.171], [0.018, 0.255, 0.196], [-0.012, 0.31, 0.178], [-0.028, 0.355, 0.166]], fur[0]),
    sheet([[-0.012, 0.31, 0.179], [0.013, 0.31, 0.179], [0.004, 0.215, 0.217]], fur[1]),
    ...many(40, (i) => {
      const x = (any(i) - 0.5) * 0.22, y = 0.44 + any(i + 60) * 0.13;
      return cone(0.012 + any(i + 90) * 0.01, 0.05 + any(i + 30) * 0.035, fur[i % 3], { p: [x, y, 0.15 - (y - 0.43) * 0.6 - x * x * 2.4], r: [Math.PI - 0.55, 0, x * 3 + (any(i + 5) - 0.5)] });
    }),
    ...both((s) => many(9, (i) => cone(0.024, 0.09 + any(i + 11) * 0.05, fur[(i + s + 1) % 3], { p: [s * (0.105 + any(i + s * 9) * 0.03), 0.27 + i * 0.03, -0.045 - any(i + 70) * 0.04], r: [-0.5, 0, s * (0.2 + any(i) * 0.4)] }))),
    rock(0.04, moss, { p: [0.07, 0.52, 0.065], s: [1, 1, 0.55], jitter: 0.2 }),
  ];
  return parts.map((g) => g.rotateZ(Math.PI).translate(0, 0, 0.035)); // forward of where the neck ends, which would swallow its jaw
}

/**
 * A starved bull on four legs, as large as a real one: `scale` makes it three times that. The hips are its hind end, the torso
 * reaches forward from them, the arms are its front legs. An arm grows out of its back, and its head hangs upside down.
 */
function bullParts(v: number): Parts {
  const skin = pick(['#7c4240', '#754a40'], v), pale = pick(['#9d6059', '#94685c'], v), raw = '#7c2426', dark = '#3a1012', moss = '#66703a', bone = '#d8c7a0', hoof = '#241c1a', gut = ['#c25c5c', '#a8434a', '#cf7a6e'];
  const both = <T>(f: (s: number) => T[]) => [-1, 1].flatMap(f);
  const guts = Array.from({ length: 11 }, (_, i) => ball(0.052 + (i % 3) * 0.012, gut[i % 3], { p: [Math.sin(i * 2.4) * 0.1, -0.1 - (i % 4) * 0.045, 0.36 + (i / 11) * 0.3], detail: 0, jitter: 0.12 }));
  const spine = Array.from({ length: 13 }, (_, i) => { const z = -0.2 + i * 0.12; return cone(0.034, 0.1, i % 3 ? skin : bone, { p: [0, 0.31 + Math.max(0, 0.1 - Math.abs(z - 1) * 0.16), z], r: [-0.5, 0, 0] }); });
  const hooves = (y: number, z: number) => [-0.034, 0.034].map((x) => box(0.058, 0.1, 0.13, hoof, { p: [x, y + 0.05, z], tx: 0.75, tz: 0.6 }));
  return {
    dims: {
      hip: 1.05, thigh: 0.5, torso: 1.2, shoulder: 0.17, legX: 0.15, arm: 0.5, folds: { fore: [0, 2.2], shin: [-1.6, 0.4] },
      joints: { hips: [0, 1.05, -0.55], arm: [0.17, -0.04, 1.1], fore: [0, -0.5, 0], leg: [0.15, -0.02, 0], shin: [0, -0.5, -0.12], neck: [0, 0.14, 1.3], head: [0, 0, 0.8], limb: [0.04, 0.3, 0.98], claw: [0, 0.52, 0], tail: [0, 0.16, -0.27] },
    },
    torso: [
      hull([[0.02, -0.26, 0.1, 0.14], [0.05, -0.1, 0.19, 0.24], [0.1, 0.1, 0.19, 0.2], [0.15, 0.28, 0.13, 0.14], [0.17, 0.42, 0.09, 0.1]], skin),
      hull([[0.19, 0.3, 0.1, 0.1], [0.2, 0.75, 0.11, 0.11]], pale), // all that holds the two halves together
      hull([[0.1, 0.62, 0.11, 0.18], [0.03, 0.72, 0.18, 0.3], [0.03, 0.92, 0.2, 0.34], [0.07, 1.08, 0.19, 0.34], [0.08, 1.26, 0.15, 0.27], [0.08, 1.42, 0.09, 0.16]], skin),
      ball(0.17, dark, { p: [0, 0.03, 0.5], s: [0.7, 0.95, 1.35] }), ...guts,
      ...bent([[0.03, -0.2, 0.42, 0.034], [0.09, -0.36, 0.45, 0.032], [0.02, -0.44, 0.54, 0.03], [-0.07, -0.33, 0.6, 0.032], [-0.03, -0.16, 0.62, 0.034]], gut[0]), // a loop that hangs out
      ...bent([[-0.05, -0.18, 0.38, 0.026], [-0.08, -0.37, 0.36, 0.022], [-0.06, -0.5, 0.39, 0.016]], gut[1]),
      ...both((s) => [0.42, 0.52, 0.62].flatMap((z, i) => bent([[s * 0.04, 0.25, z, 0.02], [s * 0.17, 0.16, z + 0.01, 0.02], [s * 0.2, -0.02, z + 0.03, 0.018], [s * (0.15 - i * 0.01), -0.17 - i * 0.03, z + 0.05, 0.012]], bone, { seg: 5 }))),
      ...both((s) => [0.76, 0.86, 0.96].flatMap((z) => bent([[s * 0.13, 0.25, z, 0.018], [s * 0.2, 0.08, z, 0.022], [s * 0.185, -0.12, z, 0.018]], pale, { seg: 5 }))), // those still under the skin
      ...both((s) => [
        sheet([[s * 0.12, 0.05, 0.36], [s * 0.15, -0.12, 0.4], [s * 0.1, -0.24, 0.34], [s * 0.13, -0.06, 0.24]], raw), sheet([[s * 0.17, -0.16, 0.7], [s * 0.15, -0.36, 0.66], [s * 0.1, -0.3, 0.8]], raw),
        ball(0.15, skin, { p: [s * 0.13, 0.03, 1.1], s: [0.75, 1.5, 0.95] }), rock(0.07, moss, { p: [s * 0.18, 0.12, 0.93], s: [0.4, 1, 1.2], jitter: 0.2 }),
        rock(0.055, moss, { p: [s * 0.16, 0.16, 0.06], s: [0.5, 1, 1.3], jitter: 0.2 }), rock(0.05, raw, { p: [s * 0.19, -0.03, 1.2], s: [0.4, 1.2, 0.8] }), rock(0.045, dark, { p: [s * 0.185, 0.0, -0.06], s: [0.4, 1.3, 0.8] }),
      ]),
      ball(0.17, skin, { p: [0, 0.27, 0.98], s: [0.75, 0.75, 1.3] }), rock(0.08, moss, { p: [-0.06, 0.36, 1.08], s: [1, 0.5, 1.2], jitter: 0.2 }), rock(0.09, raw, { p: [0.04, 0.33, 0.97], s: [1.1, 0.5, 1.1] }), ...spine,
    ],
    hips: [ball(0.19, skin, { p: [0, 0.08, -0.04], s: [0.95, 0.95, 1] }), ...both((s) => [ball(0.075, pale, { p: [s * 0.14, 0.24, 0.08], s: [0.8, 0.9, 1.3], detail: 0 }), ball(0.05, pale, { p: [s * 0.08, 0.16, -0.23], detail: 0 })])],
    neck: [
      hull([[0.0, -0.1, 0.12, 0.2], [0.03, 0.12, 0.115, 0.155], [0.05, 0.35, 0.095, 0.12], [0.04, 0.58, 0.085, 0.105], [0.0, 0.84, 0.08, 0.09]], skin),
      ...Array.from({ length: 7 }, (_, i) => cone(0.03, 0.085, i % 2 ? skin : bone, { p: [0, 0.19 - i * 0.016, 0.02 + i * 0.11], r: [-0.4, 0, 0] })),
      ...both((s) => [...bent([[s * 0.08, -0.08, 0, 0.026], [s * 0.075, -0.05, 0.4, 0.022], [s * 0.05, -0.05, 0.78, 0.018]], raw, { seg: 5 }), rock(0.055, moss, { p: [s * 0.095, 0.08, 0.16 + (s + 1) * 0.12], s: [0.4, 0.9, 1.3], jitter: 0.2 })]),
    ],
    head: bullHead(skin, moss),
    ...Object.fromEntries((['armL', 'armR'] as const).map((k, i) => [k, [
      ...bent([[0, 0.06, 0, 0.095], [0, -0.2, 0.02, 0.07], [0, -0.48, 0, 0.045]], skin), ball(0.062, pale, { p: [0, -0.5, 0.01], detail: 0 }), rock(0.045, i ? raw : moss, { p: [i ? -0.05 : 0.05, -0.18, 0.03], s: [0.5, 1.4, 0.9], jitter: 0.15 }),
    ]])) as Pick<Parts, 'armL' | 'armR'>,
    fore: [...bent([[0, 0, 0, 0.05], [0, -0.22, 0, 0.034], [0, -0.42, 0, 0.036]], skin), ball(0.046, pale, { p: [0, -0.43, 0], detail: 0 }), ...bent([[0, -0.43, 0, 0.036], [0, -0.5, 0.03, 0.04]], raw), ...hooves(-0.57, 0.05)],
    thigh: [...bent([[0, 0.08, 0, 0.13], [0, -0.2, 0.07, 0.1], [0, -0.48, -0.1, 0.045]], skin), ball(0.055, pale, { p: [0, -0.5, -0.12], detail: 0 }), rock(0.05, dark, { p: [0.07, -0.12, 0.03], s: [0.5, 1.4, 1] })],
    shin: [...bent([[0, 0, 0, 0.046], [0, -0.22, 0.03, 0.034], [0, -0.4, 0.05, 0.036]], skin), ball(0.045, pale, { p: [0, -0.4, 0.05], detail: 0 }), ...bent([[0, -0.4, 0.05, 0.036], [0, -0.46, 0.08, 0.04]], raw), ...hooves(-0.53, 0.1)],
    limb: [...bent([[0, -0.06, 0, 0.1], [0, 0.22, 0, 0.066], [0, 0.5, 0, 0.05]], skin), ball(0.064, pale, { p: [0, 0.52, 0], detail: 0 }), ...bent([[0.045, 0.02, 0.03, 0.02], [0.04, 0.45, 0.02, 0.014]], raw, { seg: 4 }), rock(0.035, dark, { p: [-0.05, 0.3, 0.02], s: [0.5, 1.4, 1] })],
    claw: [...bent([[0, 0, 0, 0.052], [0.01, -0.24, 0, 0.036], [0, -0.42, 0, 0.044]], skin), ball(0.055, pale, { p: [0, -0.44, 0], detail: 0 }), ...[-0.035, 0.035].flatMap((x) => bent([[x, -0.46, 0, 0.032], [x * 1.3, -0.56, 0.02, 0.026], [x, -0.65, 0.05, 0.004]], hoof)), ...bent([[0, -0.42, -0.03, 0.02], [0, -0.52, -0.06, 0.004]], hoof)],
    tail: [...bent([[0, 0.02, 0.03, 0.036], [0, -0.1, -0.09, 0.028], [0, -0.36, -0.15, 0.018], [0, -0.6, -0.16, 0.016]], skin), ...[-0.02, 0.0, 0.02].map((x, i) => cone(0.034, 0.26, '#2c1a17', { p: [x, -0.7 - i * 0.02, -0.16 + x], r: [Math.PI + x * 6, 0, x * 5] }))],
  };
}

/** One jacket per player; the first is the single-player look. */
export const JACKETS = ['#b5452f', '#2f6fb5', '#d19a2a', '#4f8f4a', '#7d4fa3', '#2f9a94', '#c2608c', '#8a8f98'];

function survivorParts(v: number): Parts {
  const jacket = JACKETS[v], dark = '#26292e', skin = '#c08a62', pants = '#3b4150';
  return {
    dims: { hip: 0.9, thigh: 0.45, torso: 0.6, shoulder: 0.26, legX: 0.12, arm: 0.3 },
    torso: [
      box(0.42, 0.34, 0.26, jacket, { p: [0, 0.4, 0], tx: 1.1 }), box(0.38, 0.26, 0.24, jacket, { p: [0, 0.13, 0] }),
      box(0.4, 0.06, 0.26, dark, { p: [0, 0.02, 0] }), box(0.13, 0.1, 0.13, skin, { p: [0, 0.6, 0] }),
      box(0.34, 0.42, 0.17, '#4d5a43', { p: [0, 0.34, -0.2], tx: 0.9 }), box(0.26, 0.17, 0.07, '#3c4735', { p: [0, 0.25, -0.31] }),
      box(0.06, 0.4, 0.28, '#3c4735', { p: [0.14, 0.4, 0.01] }), box(0.06, 0.4, 0.28, '#3c4735', { p: [-0.14, 0.4, 0.01] }),
    ],
    hips: [box(0.36, 0.17, 0.24, pants)],
    head: [
      box(0.23, 0.26, 0.25, skin, { p: [0, 0.16, 0], tx: 1.05 }), box(0.25, 0.1, 0.27, dark, { p: [0, 0.29, -0.005], tx: 0.85, tz: 0.85 }),
      box(0.21, 0.025, 0.14, dark, { p: [0, 0.25, 0.18], r: [0.12, 0, 0] }), box(0.24, 0.12, 0.06, '#2b1d15', { p: [0, 0.18, -0.12] }),
      box(0.03, 0.03, 0.02, '#15120f', { p: [0.055, 0.17, 0.125] }), box(0.03, 0.03, 0.02, '#15120f', { p: [-0.055, 0.17, 0.125] }),
    ],
    armL: [box(0.13, 0.32, 0.14, jacket, { p: [0, -0.13, 0] })],
    armR: [box(0.13, 0.32, 0.14, jacket, { p: [0, -0.13, 0] })],
    fore: [box(0.11, 0.24, 0.12, jacket, { p: [0, -0.11, 0] }), box(0.09, 0.1, 0.1, dark, { p: [0, -0.27, 0] })],
    thigh: [box(0.16, 0.46, 0.18, pants, { p: [0, -0.21, 0] })],
    shin: [box(0.13, 0.36, 0.15, pants, { p: [0, -0.16, 0] }), box(0.14, 0.11, 0.27, dark, { p: [0, -0.39, 0.04] })],
  };
}

/** What the colours above stand for; all the others are skin. */
const MADE = {
  cloth: ['#3f5f86', '#9a8f7a', '#7c3b3b', '#4a6b4c', '#2f3646', '#4b4034', '#35383b', '#2b221c', '#5b4a35', '#1f1f22', '#1f2a3d', '#5b2230', '#2c3a2a', '#c96a1e', '#33302f', '#e9e2c0',
    '#3a3547', '#4a3a34', '#2f3d42', '#39404d', '#4a4034', '#241f1c', '#4d5a43', '#3c4735', '#3b4150', '#2b1d15', ...JACKETS],
  rubber: ['#2a2522', '#231f1d', '#26292e', '#070102'],
  raw: ['#6e1512', '#8c2f2c', '#7d2742', '#8f2f2b', '#7c2426', '#3a1012', '#2a0b09', '#260b09', '#c25c5c', '#a8434a', '#cf7a6e', '#140405', '#1c0607', '#6e2b2a', '#8a4a40', '#a8705c', '#5f2522', '#5a2021', '#6d3f3a'],
  bone: ['#d9cfb4', '#e6dfc6', '#e3d8bd', '#ddd2ba', '#d8c7a0', '#8f7a58', '#241c1a', '#1d1714', '#30382a', '#4a3a2a', '#d3c29a', '#b29d72', '#c9ad66', '#b9a47c', '#2e231d'],
  earth: ['#66703a', '#6b4f38'], concrete: ['#77716a', '#5f5a55'],
} as const;

const BUILDERS: Record<RigKind, (v: number) => Parts> = { walker: walkerParts, runner: runnerParts, bloater: bloaterParts, flyer: flyerParts, brute: bruteParts, bull: bullParts, survivor: survivorParts };
export const VARIANTS: Record<RigKind, number> = { walker: 12, runner: 3, bloater: 2, flyer: 3, brute: 2, bull: 2, survivor: JACKETS.length };
const cache = new Map<string, Template>();
const eyeGeo = new THREE.BoxGeometry(1, 1, 1);
/** Eyes do not glow: in the dark only a light finds a zombie. */
const eyeMats = new Map<string, THREE.MeshLambertMaterial>();
const eyeMat = (color: string) => {
  let m = eyeMats.get(color);
  if (!m) eyeMats.set(color, (m = new THREE.MeshLambertMaterial({ color })));
  return m;
};
const glowMats = new Map<string, THREE.MeshBasicMaterial>();
const glowMat = (color: string) => {
  let m = glowMats.get(color);
  if (!m) glowMats.set(color, (m = new THREE.MeshBasicMaterial({ color })));
  return m;
};

export function template(kind: RigKind, v: number) {
  const key = `${kind}:${v}`;
  let t = cache.get(key);
  if (!t) {
    const p = madeOf('flesh', MADE, () => BUILDERS[kind](v));
    const geo = {} as Geometry;
    for (const k of PARTS) { const part = p[k]; if (part) geo[k] = merge(part); }
    cache.set(key, (t = { geo, dims: p.dims, eyes: p.eyes }));
  }
  return t;
}

/** Where the hands begin, below the elbow. */
export const WRIST = { walker: 0.28, runner: 0.34, bloater: 0.32, brute: 0.42 };

export type LimbMesh = THREE.Mesh<THREE.BufferGeometry, SurfaceMaterial>;

export class Rig {
  dims: Dims;
  material: SurfaceMaterial;
  root = new THREE.Group();
  hips: LimbMesh;
  torso: LimbMesh;
  head: LimbMesh;
  armL: LimbMesh;
  armR: LimbMesh;
  foreL: LimbMesh;
  foreR: LimbMesh;
  legL: LimbMesh;
  legR: LimbMesh;
  shinL: LimbMesh;
  shinR: LimbMesh;
  /** What a brute holds over its head before throwing it. */
  rock?: LimbMesh;
  // Only a bull has these: the arm on its back is a limb, which ends in a claw.
  neck?: LimbMesh;
  limb?: LimbMesh;
  claw?: LimbMesh;
  tail?: LimbMesh;
  glow?: THREE.Mesh;
  // Where the body of a zombie bends besides: see `#joints`. Those with wings, and people, do without.
  mid?: THREE.Object3D;
  chest?: THREE.Object3D;
  belly?: THREE.Object3D;
  nape?: THREE.Object3D;
  jaw?: THREE.Object3D;
  claviL?: THREE.Object3D;
  claviR?: THREE.Object3D;
  handL?: THREE.Object3D;
  handR?: THREE.Object3D;
  footL?: THREE.Object3D;
  footR?: THREE.Object3D;
  neck2?: THREE.Object3D;
  neck3?: THREE.Object3D;
  tail2?: THREE.Object3D;
  tail3?: THREE.Object3D;
  /** How far above its lower end the torso starts to bend. */
  waist = 0;

  /** @param look any whole number; picks one of the kind's variants  @param bare only its limbs, for `src/horde.ts`, which draws eyes and glow itself */
  constructor(kind: RigKind, { ownMaterial = true, scale = 1, look = 0, bare = false } = {}) {
    const { geo, dims, eyes } = template(kind, look % VARIANTS[kind]);
    this.dims = dims;
    this.material = ownMaterial ? makeMaterial() : sharedMaterial;
    const mesh = (g: THREE.BufferGeometry, parent: THREE.Object3D, x = 0, y = 0, z = 0): LimbMesh => {
      const m = new THREE.Mesh(g, this.material);
      m.castShadow = true;
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    this.root.scale.setScalar(scale);
    /** Attaches a part at its joint: a special one if there is any, or else where people have it. */
    const joint = (g: THREE.BufferGeometry, parent: THREE.Object3D, name: JointName, side: number, usual: Triple) => { const [x, y, z] = dims.joints?.[name] ?? usual; return mesh(g, parent, x * side, y, z); };
    this.hips = joint(geo.hips, this.root, 'hips', 1, [0, dims.hip, 0]);
    this.torso = joint(geo.torso, this.hips, 'torso', 1, [0, 0.06, 0]);
    if (geo.neck) this.neck = joint(geo.neck, this.torso, 'neck', 1, [0, 0, 0]);
    this.head = joint(geo.head, this.neck ?? this.torso, 'head', 1, [0, dims.torso + 0.04, 0.02]);
    const arm = (g: THREE.BufferGeometry, side: number) => joint(g, this.torso, 'arm', side, [dims.shoulder, dims.torso - 0.08, 0]), fore = (of: LimbMesh) => joint(geo.fore, of, 'fore', 1, [0, -dims.arm, 0]);
    this.armL = arm(geo.armL, 1); this.armR = arm(geo.armR, -1);
    this.foreL = fore(this.armL); this.foreR = fore(this.armR);
    const leg = (side: number) => joint(geo.thigh, this.hips, 'leg', side, [dims.legX, -0.02, 0]), shin = (of: LimbMesh) => joint(geo.shin, of, 'shin', 1, [0, -dims.thigh + 0.02, 0]);
    this.legL = leg(1); this.legR = leg(-1);
    this.shinL = shin(this.legL); this.shinR = shin(this.legR);
    if (geo.limb) this.limb = joint(geo.limb, this.torso, 'limb', 1, [0, 0, 0]);
    if (geo.claw && this.limb) this.claw = joint(geo.claw, this.limb, 'claw', 1, [0, 0, 0]);
    if (geo.tail) this.tail = joint(geo.tail, this.hips, 'tail', 1, [0, 0, 0]);
    if (eyes && !bare) for (const s of [-1, 1]) {
      const e = new THREE.Mesh(eyeGeo, eyeMat(eyes.color));
      e.scale.set(eyes.s, eyes.s, 0.03);
      e.position.set(s * eyes.x, eyes.y, eyes.z);
      this.head.add(e);
    }
    if (geo.rock) { this.rock = mesh(geo.rock, this.torso); this.rock.visible = false; }
    if (geo.glow && !bare) {
      this.glow = new THREE.Mesh(geo.glow, glowMat('#b7f23c'));
      this.torso.add(this.glow);
    }
    if (kind !== 'survivor' && kind !== 'flyer') this.#joints(kind);
  }

  /** Joints between those above, which only `src/horde.ts` draws. While they are straight, everything is where it would be without them. */
  #joints(kind: Exclude<RigKind, 'survivor' | 'flyer'>) {
    const { torso, head, neck, dims: d } = this;
    const add = (parent: THREE.Object3D, x: number, y: number, z: number) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); o.userData.home = [x, y, z]; return o; };
    /** Hangs a part from another joint. Both are straight, so that only the way there counts. */
    const hang = (part: THREE.Object3D, from: THREE.Object3D) => {
      const at = part.position.clone();
      for (let o = part.parent; o && o !== torso; o = o.parent) at.add(o.position);
      for (let o: THREE.Object3D | null = from; o && o !== torso; o = o.parent) at.sub(o.position);
      from.add(part);
      part.position.copy(at);
    };
    if (kind === 'bull') {
      this.mid = add(torso, 0, 0.08, 0.42); this.chest = add(this.mid, 0, 0, 0.36); this.belly = add(this.mid, 0, -0.05, 0.08);
      this.neck2 = add(neck!, 0, 0, 0.28); this.neck3 = add(this.neck2, 0, 0, 0.27);
      this.tail2 = add(this.tail!, 0, -0.25, -0.1); this.tail3 = add(this.tail2, 0, -0.25, -0.05);
      const chin = head.position.clone();
      this.neck3.add(head); head.position.set(chin.x, chin.y, chin.z - 0.55);
      for (const part of [neck!, this.limb!, this.armL, this.armR]) hang(part, this.chest);
      return;
    }
    const t = d.torso, wrist = WRIST[kind];
    this.waist = t * 0.08;
    this.mid = add(torso, 0, t * 0.32, 0); this.chest = add(this.mid, 0, t * 0.24, 0); this.belly = add(torso, 0, 0.36, 0.08);
    this.nape = add(this.chest, 0, t * 0.44 - 0.03, 0);
    hang(head, this.nape);
    this.jaw = add(head, 0, 0.02, kind === 'brute' ? -0.04 : -0.03);
    const shoulder = (s: number, arm: THREE.Object3D) => { const c = add(this.chest!, s * d.shoulder * 0.3, t * 0.44 - 0.08, 0); hang(arm, c); return c; };
    this.claviL = shoulder(1, this.armL); this.claviR = shoulder(-1, this.armR);
    this.handL = add(this.foreL, 0, -wrist, 0); this.handR = add(this.foreR, 0, -wrist, 0);
    const ankle = d.thigh + 0.1 - d.hip;
    this.footL = add(this.shinL, 0, ankle, 0); this.footR = add(this.shinR, 0, ankle, 0);
  }
  /** Geometry of the boulder brutes throw, for the one in flight. */
  static rock() { return template('brute', 0).geo.rock!; }
  dispose() {
    this.root.removeFromParent();
    if (this.material !== sharedMaterial) this.material.dispose();
  }
}
