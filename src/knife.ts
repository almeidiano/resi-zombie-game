import * as THREE from 'three';
import { makeArm } from './guns.ts';
import { box, merge, sharedMaterial } from './lowpoly.ts';
import { around, type Track } from './reload.ts';
import type { Triple } from './sim/util.ts';
import { KNIFE, type Blow } from './sim/weapons.ts';

// How the knife looks and moves. When a blow lands and what it does is up to `KNIFE` in src/sim/weapons.ts.

/** A blow under way, and the seconds since it began. */
export interface Swing { blow: Blow; t: number }

const STEEL = '#8d969f', EDGE = '#d5dbe0', DARK = '#1e2126', GRIP = '#4a3324';
const LYING: Triple = [-Math.PI / 2, 0, 0]; // what was up points forward
let geo: THREE.BufferGeometry | undefined;
/** Points down -Z with the edge below, and the fist around the origin. */
export function makeKnife() {
  geo ??= merge([
    box(0.03, 0.038, 0.13, GRIP, { p: [0, 0, 0.01] }), ...[-0.025, 0.01, 0.045].map((z) => box(0.033, 0.041, 0.01, DARK, { p: [0, 0, z] })),
    box(0.034, 0.044, 0.018, STEEL, { p: [0, 0, 0.083] }), box(0.03, 0.078, 0.014, DARK, { p: [0, -0.004, -0.062] }),
    box(0.012, 0.15, 0.04, STEEL, { p: [0, 0.01, -0.144], r: LYING }), box(0.012, 0.075, 0.04, STEEL, { p: [0, 0.01, -0.256], r: LYING, tz: 0.15, tx: 0.4 }),
    box(0.006, 0.15, 0.018, EDGE, { p: [0, -0.018, -0.144], r: LYING }), box(0.006, 0.06, 0.018, EDGE, { p: [0, -0.009, -0.248], r: [-Math.PI / 2 + 0.3, 0, 0], tz: 0.3 }),
  ]);
  const knife = new THREE.Mesh(geo, sharedMaterial);
  knife.castShadow = true;
  return knife;
}

/** The knife in a fist, as seen in first person. */
export function makeFist() {
  const fist = new THREE.Group(), knife = makeKnife(), arm = makeArm();
  knife.rotation.set(0.7, 0.3, 0.9); // its flat side towards the eye
  arm.rotation.set(0.42, 0.2, 0);
  fist.add(knife, arm);
  return fist;
}

// Moments of a blow: from 0 to 1 until it lands, from 1 to 2 back to where it began. So they follow the times in `KNIFE`.
const moment = ({ blow, t }: Swing) => { const { lands, rate } = KNIFE[blow]; return t < lands ? t / lands : 1 + Math.min(1, (t - lands) / (rate - lands)); };

const HOME: Triple = [0, 0, 0];
/** In first person: how far the fist is from its place, and how it is turned. */
const FIST: Record<Blow, { p: Track<Triple>; r: Track<Triple> }> = {
  slash: { // from right to left
    p: [[0, HOME], [0.5, [0.06, 0.07, 0.02]], [1, [-0.16, 0.06, -0.16]], [1.25, [-0.34, -0.03, -0.12]], [2, HOME]],
    r: [[0, HOME], [0.5, [0.1, -0.5, -0.4]], [1, [-0.05, 0.35, 0.4]], [1.25, [-0.1, 0.75, 0.6]], [2, HOME]],
  },
  stab: { // drawn back, then thrust forward
    p: [[0, HOME], [0.6, [0.05, 0.05, 0.16]], [0.75, [0.05, 0.05, 0.17]], [1, [-0.16, 0.05, -0.36]], [1.2, [-0.16, 0.045, -0.35]], [2, HOME]],
    r: [[0, HOME], [0.6, [0.2, -0.15, -0.2]], [0.75, [0.2, -0.15, -0.2]], [1, [-0.2, 0, 0.25]], [1.2, [-0.18, 0, 0.25]], [2, HOME]],
  },
};

const REST: Triple = [-0.4, 0, -0.12], BENT: Triple = [-1.45, 0, 0];
/** On a character: how the right arm and forearm are turned. */
const ARM: Record<Blow, { arm: Track<Triple>; fore: Track<Triple> }> = {
  slash: {
    arm: [[0, REST], [0.6, [-1.2, 0, -0.95]], [1, [-1.4, 0, 0.15]], [1.25, [-1.3, 0, 0.75]], [2, REST]],
    fore: [[0, BENT], [0.6, [-0.9, 0, 0]], [1, [-0.3, 0, 0]], [1.25, [-0.5, 0, 0]], [2, BENT]],
  },
  stab: {
    arm: [[0, REST], [0.7, [0.55, 0, -0.2]], [1, [-1.4, 0, 0.3]], [1.2, [-1.4, 0, 0.3]], [2, REST]],
    fore: [[0, BENT], [0.7, [-1.9, 0, 0]], [1, [-0.1, 0, 0]], [1.2, [-0.1, 0, 0]], [2, BENT]],
  },
};

const turnTo = (part: THREE.Object3D, track: Track<Triple>, t: number) => {
  const [a, b, k] = around(track, t);
  part.rotation.set(THREE.MathUtils.lerp(a[0], b[0], k), THREE.MathUtils.lerp(a[1], b[1], k), THREE.MathUtils.lerp(a[2], b[2], k));
};
const _to = new THREE.Vector3();

export function poseFist(fist: THREE.Object3D, swing: Swing | null) {
  if (!swing) { fist.position.set(0, 0, 0); fist.rotation.set(0, 0, 0); return; }
  const { p, r } = FIST[swing.blow], t = moment(swing), [a, b, k] = around(p, t);
  fist.position.set(...a).lerp(_to.set(...b), k);
  turnTo(fist, r, t);
}

export function poseArm(arm: THREE.Object3D, fore: THREE.Object3D, swing: Swing | null) {
  if (!swing) { arm.rotation.set(...REST); fore.rotation.set(...BENT); return; }
  const m = ARM[swing.blow], t = moment(swing);
  turnTo(arm, m.arm, t);
  turnTo(fore, m.fore, t);
}
