import * as THREE from 'three';
import type { Rig, RigKind } from './characters.ts';
import { bent, box, madeOf, merge, painted, tube } from './lowpoly.ts';
import { HAT_KINDS, type HatKind } from './sim/hats.ts';
import type { Triple } from './sim/util.ts';

// All hats are built around the crown of a walker: y is 0 at the top of the head, which looks towards +z.

const STEEL = '#b4b8bd', SOOT = '#2c2a29', GRIP = '#1d1d20', ORANGE = '#f2590f', BAND = '#f0ede4', RED = '#c4141c', PAD = '#232326', CAGE = '#d3d6da';

/** A saucepan, upside down, with its handle to the side and the bottom black from the stove. */
function pan() {
  const turn = 2.2, out = (far: number, y: number): Triple => [Math.sin(turn) * far, y, Math.cos(turn) * far];
  return [
    tube(0.205, 0.228, 0.16, STEEL, { p: [0, -0.03, 0], seg: 12 }), tube(0.242, 0.242, 0.018, STEEL, { p: [0, -0.108, 0], seg: 12 }), tube(0.17, 0.19, 0.014, SOOT, { p: [0, 0.056, 0], seg: 12 }),
    box(0.05, 0.028, 0.1, STEEL, { p: out(0.26, -0.06), r: [0, turn, 0] }), box(0.046, 0.034, 0.26, GRIP, { p: out(0.42, -0.06), r: [0, turn, 0], tx: 0.8 }),
  ];
}

function trafficCone() {
  const foot = 0.01, tall = 0.52, r = (y: number) => 0.165 - 0.132 * (y / tall);
  /** The part of it between two heights. */
  const ring = (y0: number, y1: number, color: string, wider = 0) => tube(r(y1) + wider, r(y0) + wider, y1 - y0, color, { p: [0, foot + (y0 + y1) / 2, 0], seg: 12, jitter: 0.04 });
  return [box(0.44, 0.045, 0.44, ORANGE, { p: [0, -0.0125, 0], tx: 0.94, tz: 0.94 }), ring(0, tall, ORANGE), ring(0.13, 0.24, BAND, 0.004), ring(0.32, 0.4, BAND, 0.004)];
}

const DEG = Math.PI / 180;
/** Half the width, height and depth of the helmet, its middle below the crown, and how boxy it is: 2 would be an ellipsoid. */
const SHELL = { size: [0.225, 0.24, 0.255] as Triple, y: -0.19, boxy: 2.7 };
/** The face is open from side to side by this many degrees, and up to the third of the rows. */
const OPEN = 52, BROW = 3, ROWS = [90, 62, 38, 17, -3, -23, -42];
const TURNS = [...[-2, -1, 0, 1].map((i) => i * (OPEN / 2)), ...Array.from({ length: 11 }, (_, i) => OPEN + i * ((360 - 2 * OPEN) / 10))];

/** Where the helmet is in a direction from its middle, in degrees; `k` makes it larger or smaller. */
function onShell(turn: number, up: number, k = 1): Triple {
  const { size, y, boxy } = SHELL, d = [Math.sin(turn * DEG) * Math.cos(up * DEG), Math.sin(up * DEG), Math.cos(turn * DEG) * Math.cos(up * DEG)];
  const far = k * d.reduce((sum, v, i) => sum + Math.abs(v / size[i]) ** boxy, 0) ** (-1 / boxy);
  return [d[0] * far, y + d[1] * far, d[2] * far];
}
/** Four corners each, anticlockwise from where they are seen. */
function quads(list: Triple[][], color: string) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([a, b, c, d]) => [...a, ...b, ...c, ...a, ...c, ...d]), 3));
  g.computeVertexNormals();
  return painted(g, color);
}

function helmet() {
  const outside: Triple[][] = [], inside: Triple[][] = [], rim: Triple[][] = [], IN = 0.9;
  const solid = (col: number, row: number) => row >= 0 && row < ROWS.length - 1 && (row < BROW || col >= 4);
  const at = (col: number, row: number, k = 1) => onShell(TURNS[col], ROWS[row], k), cols = TURNS.length - 1;
  for (let c = 0; c < cols; c++) for (let r = 0; r < ROWS.length - 1; r++) {
    if (!solid(c, r)) continue;
    outside.push([at(c, r + 1), at(c + 1, r + 1), at(c + 1, r), at(c, r)]);
    inside.push([at(c, r, IN), at(c + 1, r, IN), at(c + 1, r + 1, IN), at(c, r + 1, IN)]);
    if (!solid(c, r + 1)) rim.push([at(c, r + 1, IN), at(c + 1, r + 1, IN), at(c + 1, r + 1), at(c, r + 1)]);
    if (!solid((c + cols - 1) % cols, r)) rim.push([at(c, r, IN), at(c, r + 1, IN), at(c, r + 1), at(c, r)]);
    if (!solid((c + 1) % cols, r)) rim.push([at(c + 1, r), at(c + 1, r + 1), at(c + 1, r + 1, IN), at(c + 1, r, IN)]);
  }
  // From the brow over the top to the neck. Beyond 90 degrees it is the back.
  const over = [17, 38, 62, 90, 118, 142, 163, 183, 203, 222], line = (up: number, x: number): Triple => { const [, y, z] = onShell(0, up, 1.012); return [x, y, z]; };
  const stripe = over.slice(1).map((up, i) => [line(over[i], -0.032), line(over[i], 0.032), line(up, 0.032), line(up, -0.032)]);
  const bar = (y: number, out: number) => bent([-1, -0.62, -0.22, 0.22, 0.62, 1].map((k): [number, number, number, number] => {
    const [x, , z] = onShell(OPEN, -20, 0.99);
    return [k * x * (Math.abs(k) < 1 ? 0.98 : 1), y, Math.abs(k) === 1 ? z : out - k * k * 0.1, 0.0105];
  }), CAGE, { seg: 4 });
  const post = (x: number) => bent([[x, -0.238, 0.336, 0.0095], [x, -0.305, 0.345, 0.0095], [x, -0.365, 0.33, 0.0095]], CAGE, { seg: 4 });
  return [quads(outside, RED), quads(inside, PAD), quads(rim, PAD), quads(stripe, BAND), ...bar(-0.238, 0.34), ...bar(-0.305, 0.35), ...bar(-0.365, 0.335), ...post(-0.05), ...post(0.05)];
}

let shapes: Record<HatKind, THREE.BufferGeometry> | undefined;
/** The shape of a hat, shared by everyone who wears one. */
export const hatShape = (kind: HatKind) => (shapes ??= madeOf('paint', { metal: [STEEL], rubber: [GRIP, PAD], concrete: [SOOT] }, () => ({ pan: merge(pan()), cone: merge(trafficCone()), helmet: merge(helmet()) })))[kind];
/** The same for one on the ground, around its middle and as large as other drops. */
export function hatDrop(kind: HatKind) {
  const g = hatShape(kind).clone().scale(1.35, 1.35, 1.35);
  g.computeBoundingBox();
  return g.translate(0, -(g.boundingBox!.min.y + g.boundingBox!.max.y) / 2, 0);
}

/** Where the crown of each head is, and its size next to that of a walker. A bull wears none, see `hatless` in sim/types.ts. */
const FIT: Record<RigKind, { y: number; z: number; size: number } | null> = {
  walker: { y: 0.36, z: -0.01, size: 1 }, runner: { y: 0.3, z: 0.01, size: 0.78 }, bloater: { y: 0.26, z: 0, size: 0.87 }, flyer: { y: 0.29, z: 0, size: 0.8 },
  brute: { y: 0.255, z: 0.01, size: 0.9 }, bull: null, survivor: { y: 0.305, z: 0, size: 0.82 },
};

/** Puts a hat on someone's head, in place of what is there, or takes it off. */
export function wear(rig: Rig, hat: HatKind | null) {
  const fit = FIT[rig.kind];
  if (hat === rig.wears || !fit) return;
  rig.wears = hat;
  if (rig.cap) rig.cap.visible = !hat;
  if (!rig.hat) {
    rig.hat = new THREE.Mesh(hatShape(hat ?? HAT_KINDS[0]), rig.material);
    rig.hat.castShadow = true;
    rig.hat.position.set(0, fit.y, fit.z);
    rig.hat.scale.setScalar(fit.size);
    rig.head.add(rig.hat);
  }
  rig.hat.visible = !!hat;
  if (hat) rig.hat.geometry = hatShape(hat);
}
