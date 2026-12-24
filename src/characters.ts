import * as THREE from 'three';
import { box, ball, rock, cone, sheet, merge, makeMaterial, sharedMaterial } from './lowpoly.ts';
import type { ZombieType } from './sim/types.ts';

// Rig convention: feet at y=0, facing +Z. Limbs hang down -Y from their pivot, so a negative
// rotation.x swings a limb forward, and a positive one leans the torso forward.

export type RigKind = ZombieType | 'survivor';
type Part = 'torso' | 'hips' | 'head' | 'armL' | 'armR' | 'fore' | 'thigh' | 'shin';
type ExtraPart = 'glow' | 'rock';
/** Lengths of the limbs, and how far to the side they are attached. */
interface Dims { hip: number; thigh: number; torso: number; shoulder: number; legX: number; arm: number }
interface Eyes { color: string; x: number; y: number; z: number; s: number }
type Parts = Record<Part, THREE.BufferGeometry[]> & Partial<Record<ExtraPart, THREE.BufferGeometry[]>> & { dims: Dims; eyes?: Eyes };
type Geometry = Record<Part, THREE.BufferGeometry> & Partial<Record<ExtraPart, THREE.BufferGeometry>>;
interface Template { geo: Geometry; dims: Dims; eyes?: Eyes }
const PARTS: (Part | ExtraPart)[] = ['torso', 'hips', 'head', 'armL', 'armR', 'fore', 'thigh', 'shin', 'glow', 'rock'];

const pick = <T>(a: T[], i: number) => a[i % a.length];

function walkerParts(v: number): Parts {
  const skin = pick(['#7d9468', '#8a9a78', '#6f8a70'], v), dark = '#4d5c40', blood = '#6e1512';
  const shirt = pick(['#3f5f86', '#9a8f7a', '#7c3b3b', '#4a6b4c'], v), pants = pick(['#2f3646', '#4b4034', '#35383b'], v);
  return {
    dims: { hip: 0.9, thigh: 0.45, torso: 0.62, shoulder: 0.27, legX: 0.12, arm: 0.33 },
    eyes: { color: '#ffe26a', x: 0.065, y: 0.17, z: 0.142, s: 0.034 },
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
    eyes: { color: '#ff5a1f', x: 0.055, y: 0.16, z: 0.15, s: 0.04 },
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
    eyes: { color: '#c8ff3d', x: 0.07, y: 0.14, z: 0.15, s: 0.036 },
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
    eyes: { color: '#e79bff', x: 0.06, y: 0.16, z: 0.15, s: 0.045 },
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
    eyes: { color: '#ff3b1f', x: 0.06, y: 0.13, z: 0.145, s: 0.036 },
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

const BUILDERS: Record<RigKind, (v: number) => Parts> = { walker: walkerParts, runner: runnerParts, bloater: bloaterParts, flyer: flyerParts, brute: bruteParts, survivor: survivorParts };
const VARIANTS: Record<RigKind, number> = { walker: 12, runner: 3, bloater: 2, flyer: 3, brute: 2, survivor: JACKETS.length };
const cache = new Map<string, Template>();
const eyeGeo = new THREE.BoxGeometry(1, 1, 1);
const glowMats = new Map<string, THREE.MeshBasicMaterial>();
const glowMat = (color: string) => {
  let m = glowMats.get(color);
  if (!m) glowMats.set(color, (m = new THREE.MeshBasicMaterial({ color })));
  return m;
};

function template(kind: RigKind, v: number) {
  const key = `${kind}:${v}`;
  let t = cache.get(key);
  if (!t) {
    const p = BUILDERS[kind](v);
    const geo = {} as Geometry;
    for (const k of PARTS) { const part = p[k]; if (part) geo[k] = merge(part); }
    cache.set(key, (t = { geo, dims: p.dims, eyes: p.eyes }));
  }
  return t;
}

export type LimbMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;

export class Rig {
  dims: Dims;
  material: THREE.MeshLambertMaterial;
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
  glow?: THREE.Mesh;

  /** @param look any whole number; picks one of the kind's variants */
  constructor(kind: RigKind, { ownMaterial = true, scale = 1, look = 0 } = {}) {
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
    this.hips = mesh(geo.hips, this.root, 0, dims.hip);
    this.torso = mesh(geo.torso, this.hips, 0, 0.06);
    this.head = mesh(geo.head, this.torso, 0, dims.torso + 0.04, 0.02);
    this.armL = mesh(geo.armL, this.torso, dims.shoulder, dims.torso - 0.08);
    this.armR = mesh(geo.armR, this.torso, -dims.shoulder, dims.torso - 0.08);
    this.foreL = mesh(geo.fore, this.armL, 0, -dims.arm);
    this.foreR = mesh(geo.fore, this.armR, 0, -dims.arm);
    this.legL = mesh(geo.thigh, this.hips, dims.legX, -0.02);
    this.legR = mesh(geo.thigh, this.hips, -dims.legX, -0.02);
    this.shinL = mesh(geo.shin, this.legL, 0, -dims.thigh + 0.02);
    this.shinR = mesh(geo.shin, this.legR, 0, -dims.thigh + 0.02);
    if (eyes) for (const s of [-1, 1]) {
      const e = new THREE.Mesh(eyeGeo, glowMat(eyes.color));
      e.scale.set(eyes.s, eyes.s, 0.03);
      e.position.set(s * eyes.x, eyes.y, eyes.z);
      this.head.add(e);
    }
    if (geo.rock) { this.rock = mesh(geo.rock, this.torso); this.rock.visible = false; }
    if (geo.glow) {
      this.glow = new THREE.Mesh(geo.glow, glowMat('#b7f23c'));
      this.torso.add(this.glow);
    }
  }
  /** Geometry of the boulder brutes throw, for the one in flight. */
  static rock() { return template('brute', 0).geo.rock!; }
  dispose() {
    this.root.removeFromParent();
    if (this.material !== sharedMaterial) this.material.dispose();
  }
}
