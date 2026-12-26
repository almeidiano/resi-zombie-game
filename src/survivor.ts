import * as THREE from 'three';
import { Rig } from './characters.ts';
import { makeKnife, poseArm, type Swing } from './knife.ts';
import { box, merge, sharedMaterial } from './lowpoly.ts';
import { clamp, type Point } from './sim/util.ts';

const WALK = 4.7;
/** How tall a player is, as Brazilians are on average, and how tall the parts of the body are together. */
export const TALL = 1.73;
const BUILT = 1.94;

let vestGeo: THREE.BufferGeometry | undefined;
function makeVest() {
  const cloth = '#2c3a55', plate = '#3d4f72';
  vestGeo ??= merge([
    box(0.5, 0.38, 0.33, cloth, { p: [0, 0.31, 0.015], tx: 0.96 }), box(0.3, 0.24, 0.03, plate, { p: [0, 0.35, 0.19] }),
    ...[-0.13, 0, 0.13].map((x) => box(0.11, 0.09, 0.05, plate, { p: [x, 0.18, 0.2] })),
    ...[-0.15, 0.15].map((x) => box(0.09, 0.12, 0.31, cloth, { p: [x, 0.54, 0.01] })),
  ]);
  const vest = new THREE.Mesh(vestGeo, sharedMaterial);
  vest.castShadow = true;
  vest.visible = false;
  return vest;
}

/** A player's body with an empty mount for guns, and a knife and a vest to be shown while they are used. */
export function makeSurvivor(look = 0) {
  const rig = new Rig('survivor', { ownMaterial: false, scale: TALL / BUILT, look });
  const gunMount = new THREE.Group();
  gunMount.position.set(-0.3, 0.4, 0.42);
  gunMount.rotation.y = Math.PI;
  const vest = makeVest();
  rig.torso.add(gunMount, vest);
  const knife = makeKnife();
  knife.position.set(0, -0.28, 0);
  knife.rotation.set(-2.2, 0, Math.PI); // out of the fist, forward and up when the forearm is level
  knife.visible = false;
  rig.foreR.add(knife);
  return { rig, gunMount, vest, knife };
}

export interface SurvivorPose {
  pos: Point;
  /** Smoothed height of the feet. */
  camY: number;
  yaw: number;
  pitch: number;
  phase: number;
  gait: number;
  onGround: boolean;
  /** Seconds off the ground. */
  air: number;
  sprinting: boolean;
  recoil: number;
  /** In the right hand, if visible; the left one has nothing to hold then. */
  knife: THREE.Object3D;
  swing: Swing | null;
  alive: boolean;
  /** Seconds since death. */
  deadT: number;
}

export function poseSurvivor(r: Rig, gunMount: THREE.Object3D, s: SurvivorPose) {
  const sw = Math.sin(s.phase), cw = Math.cos(s.phase), amt = clamp(s.gait / WALK, 0, 1.3);
  r.root.position.set(s.pos.x, s.camY, s.pos.z);
  r.root.rotation.set(0, s.yaw + Math.PI, 0);
  const air = s.onGround || s.air < 0.1 ? 0 : 1;
  r.legL.rotation.x = -sw * 0.75 * amt - air * 0.8; r.legR.rotation.x = sw * 0.75 * amt - air * 0.2;
  r.shinL.rotation.x = Math.max(0, cw) * amt + air * 1.2; r.shinR.rotation.x = Math.max(0, -cw) * amt + air * 0.7;
  r.hips.position.y = r.dims.hip - Math.abs(cw) * 0.04 * amt;
  r.torso.rotation.set(0.08 + (s.sprinting ? 0.22 : 0) - s.pitch * 0.45, 0, 0);
  r.head.rotation.set(-s.pitch * 0.45 - (s.sprinting ? 0.15 : 0), 0, 0);
  gunMount.rotation.x = s.pitch * 0.55 + (s.sprinting ? -0.55 : 0) + s.recoil * 0.12;
  const low = s.sprinting ? 0.45 : 0;
  r.armR.rotation.set(-0.55 + low, 0, -0.05); r.foreR.rotation.set(-1.1, 0, 0);
  r.armL.rotation.set(-1.2 + low, 0, -0.75); r.foreL.rotation.set(-0.35, 0, -0.5);
  if (s.knife.visible) {
    poseArm(r.armR, r.foreR, s.swing);
    r.armR.rotation.x += low - s.pitch * 0.5;
    r.armL.rotation.set(-0.45 + low, 0, 0.12); r.foreL.rotation.set(-1.5, 0, -0.35);
  }
  if (!s.alive) {
    const k = clamp(s.deadT / 0.7, 0, 1);
    r.root.rotation.x = -k * k * 1.5;
    r.root.position.y += 0.15 * k;
    r.armL.rotation.set(-0.4, 0, 0.9); r.armR.rotation.set(-0.3, 0, -0.9);
  }
}
