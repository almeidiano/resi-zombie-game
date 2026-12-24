import * as THREE from 'three';
import { Rig } from './characters.ts';
import { clamp, type Point } from './sim/util.ts';

const WALK = 4.7;

/** A player's body with an empty mount for guns. */
export function makeSurvivor(look = 0) {
  const rig = new Rig('survivor', { ownMaterial: false, look });
  const gunMount = new THREE.Group();
  gunMount.position.set(-0.3, 0.4, 0.42);
  gunMount.rotation.y = Math.PI;
  rig.torso.add(gunMount);
  return { rig, gunMount };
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
  if (!s.alive) {
    const k = clamp(s.deadT / 0.7, 0, 1);
    r.root.rotation.x = -k * k * 1.5;
    r.root.position.y += 0.15 * k;
    r.armL.rotation.set(-0.4, 0, 0.9); r.armR.rotation.set(-0.3, 0, -0.9);
  }
}
