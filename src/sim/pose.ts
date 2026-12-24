import * as THREE from 'three';
import { Rig } from '../characters.ts';
import { TYPES, type ZombiePose, type ZombieType } from './types.ts';
import { clamp, lerp } from './util.ts';
import type { Hit } from './weapons.ts';

// A zombie's pose is a pure function of its state, so the server can rebuild exactly what a
// player saw when they pulled the trigger.

const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), onRay = new THREE.Vector3(), ray = new THREE.Ray(), _q = new THREE.Quaternion();

/** Height of the middle of a body lying down, for those not as thin as a walker. */
const LYING: Partial<Record<ZombieType, number>> = { bloater: 0.5, brute: 0.6 };

export function poseZombie(rig: Rig, z: ZombiePose, time: number) {
  const r = rig, t = z.t, sw = Math.sin(z.phase), cw = Math.cos(z.phase);
  const amt = clamp(z.gait / z.speed, 0, 1);
  const root = r.root;
  root.position.copy(z.pos);
  root.rotation.set(0, z.yaw, 0);
  root.scale.setScalar(TYPES[z.type].scale * z.size);
  const idle = Math.sin(time * 1.7 + z.phase);
  const legs = (s: number, knee: number) => {
    r.legL.rotation.x = -sw * s * amt; r.legR.rotation.x = sw * s * amt;
    r.shinL.rotation.x = Math.max(0, cw) * knee * amt; r.shinR.rotation.x = Math.max(0, -cw) * knee * amt;
  };
  r.legL.rotation.z = r.legR.rotation.z = 0;
  r.hips.position.y = r.dims.hip;

  if (z.type === 'walker') {
    legs(0.5, 0.7);
    r.legR.rotation.x *= 0.6; r.shinR.rotation.x *= 0.4; // drags one foot
    r.hips.position.y -= Math.abs(cw) * 0.03 * amt;
    r.torso.rotation.set(0.16 + idle * 0.03, sw * 0.12, sw * 0.09);
    r.head.rotation.set(0.05, idle * 0.15, 0.22 + idle * 0.05);
    r.armL.rotation.set(-1.35 + sw * 0.12, 0, 0.08); r.armR.rotation.set(-1.1 - sw * 0.14, 0, -0.1);
    r.foreL.rotation.set(-0.2 + idle * 0.1, 0, 0); r.foreR.rotation.set(-0.35, 0, 0);
    if (z.state === 'claw') {
      const w = clamp(t / 0.45, 0, 1), s = clamp((t - 0.45) / 0.13, 0, 1), back = clamp((t - 0.65) / 0.3, 0, 1);
      const x = lerp(lerp(-1.3, -2.7, w), -0.5, s);
      r.armL.rotation.x = r.armR.rotation.x = lerp(x, -1.2, back);
      r.torso.rotation.x = lerp(lerp(0.16, -0.25, w), 0.6, s) * (1 - back) + 0.16 * back;
    }
  } else if (z.type === 'runner') {
    legs(1.05, 1.5);
    const hunch = 0.75;
    r.hips.position.y -= 0.1 + Math.abs(sw) * 0.08 * amt;
    r.torso.rotation.set(hunch + sw * 0.08, sw * 0.2, 0);
    r.head.rotation.set(-hunch + 0.05, -sw * 0.2, Math.sin(time * 9 + z.yaw) * 0.09);
    r.armL.rotation.set(-0.5 + sw * 1.1 * amt, 0, 0.35); r.armR.rotation.set(-0.5 - sw * 1.1 * amt, 0, -0.35);
    r.foreL.rotation.set(-0.7, 0, 0); r.foreR.rotation.set(-0.7, 0, 0);
    const crouch = (k: number) => {
      r.hips.position.y = r.dims.hip - 0.38 * k;
      r.legL.rotation.x = r.legR.rotation.x = -1.25 * k; r.shinL.rotation.x = r.shinR.rotation.x = 1.9 * k;
      r.torso.rotation.x = hunch + 0.3 * k; r.head.rotation.x = -hunch - 0.25 * k;
      r.armL.rotation.x = r.armR.rotation.x = 0.7 * k;
    };
    if (z.state === 'crouch') crouch(clamp(t / 0.25, 0, 1));
    else if (z.state === 'recover') crouch(1 - clamp((t - 0.25) / 0.4, 0, 1));
    else if (z.state === 'leap') {
      r.torso.rotation.x = 1.15; r.head.rotation.x = -1.05;
      r.armL.rotation.set(-2.5, 0, 0.25); r.armR.rotation.set(-2.5, 0, -0.25);
      r.foreL.rotation.x = r.foreR.rotation.x = -0.25;
      r.legL.rotation.x = 0.7; r.legR.rotation.x = 0.35; r.shinL.rotation.x = 0.5; r.shinR.rotation.x = 1;
    } else if (z.state === 'scratch') {
      const s = Math.sin(clamp(t / 0.5, 0, 1) * Math.PI);
      r.armR.rotation.x = -2.2 * s; r.armL.rotation.x = -1.2 * s; r.torso.rotation.y = 0.7 * s;
    }
  } else if (z.type === 'flyer') {
    poseFlyer(r, z, sw, cw, amt);
  } else if (z.type === 'brute') {
    legs(0.65, 0.8);
    poseBrute(r, z, sw, cw, amt, idle);
  } else {
    legs(0.35, 0.45);
    r.hips.position.y -= Math.abs(cw) * 0.03 * amt;
    r.torso.rotation.set(0.05, sw * 0.1, sw * 0.1 * amt);
    const breathe = 1 + Math.sin(time * 2.4 + z.speed) * 0.018;
    r.torso.scale.set(breathe, 1, breathe);
    r.head.rotation.set(0.05, 0, idle * 0.08);
    r.armL.rotation.set(-0.15 - sw * 0.25 * amt, 0, 0.42); r.armR.rotation.set(-0.15 + sw * 0.25 * amt, 0, -0.42);
    r.foreL.rotation.set(-0.35, 0, -0.25); r.foreR.rotation.set(-0.35, 0, 0.25);
    if (z.state === 'vomit') {
      const w = clamp(t / 0.8, 0, 1), s = clamp((t - 0.85) / 0.12, 0, 1), back = clamp((t - 1.1) / 0.4, 0, 1);
      const x = lerp(-0.35 * w, 0.45, s) * (1 - back);
      r.torso.rotation.x = x; r.head.rotation.x = x * 1.2;
      r.torso.scale.multiplyScalar(1 + 0.1 * w * (1 - s));
      r.armL.rotation.set(0.5 * w * (1 - back), 0, 0.7); r.armR.rotation.set(0.5 * w * (1 - back), 0, -0.7);
    } else if (z.state === 'slam') {
      const w = clamp(t / 0.75, 0, 1), s = clamp((t - 0.77) / 0.1, 0, 1), back = clamp((t - 1.15) / 0.45, 0, 1);
      const x = lerp(lerp(-0.2, -2.9, w), -0.75, s);
      r.armL.rotation.set(lerp(x, -0.15, back), 0, 0.15); r.armR.rotation.set(lerp(x, -0.15, back), 0, -0.15);
      r.torso.rotation.x = lerp(lerp(0, -0.25, w), 0.75, s) * (1 - back);
      r.hips.position.y -= 0.16 * s * (1 - back);
    }
  }

  if (z.climb && z.state === 'chase') { r.armL.rotation.x = -2.6 + sw * 0.4; r.armR.rotation.x = -2.6 - sw * 0.4; r.legL.rotation.x = -0.9; r.shinL.rotation.x = 1.2; }
  if (z.state === 'spawn') { // claws its way out of the ground
    const k = clamp(t / 1.05, 0, 1), e = 1 - (1 - k) ** 2;
    root.position.y -= (1 - e) * 1.9 * r.root.scale.x;
    if (z.type === 'flyer') { r.armL.rotation.z *= e; r.armR.rotation.z *= e; } // wings unfold as it gets up
    else { r.armL.rotation.x = lerp(-2.9, r.armL.rotation.x, e); r.armR.rotation.x = lerp(-2.7, r.armR.rotation.x, e); }
  } else if (z.state === 'dead') {
    const k = clamp(t / 0.55, 0, 1), e = k * k;
    root.rotation.x = z.fall * e * 1.5;
    root.position.y += Math.sin(k * Math.PI) * 0.08 + e * (LYING[z.type] ?? 0.14);
    r.armL.rotation.set(-0.6 * e, 0, 0.9 * e); r.armR.rotation.set(-1.4 * e, 0, -0.7 * e);
    r.legL.rotation.set(-0.3 * e, 0, 0.2 * e); r.legR.rotation.set(0.15 * e, 0, -0.15 * e);
    r.shinL.rotation.x = 0.6 * e;
    if (z.type === 'flyer') { // wings give way at once and end up spread on the ground
      r.hips.rotation.x *= 1 - e; r.torso.rotation.x *= 1 - e; r.head.rotation.x *= 1 - e;
      const flail = Math.sin(t * 26) * 0.35 * (1 - e);
      r.armL.rotation.set(0, 0, lerp(2.4, 1.35, e) + flail); r.armR.rotation.set(0, 0, -lerp(2.4, 1.6, e) + flail);
      r.foreL.rotation.set(0, 0, -0.5); r.foreR.rotation.set(0, 0, 0.2);
    }
  }
}

/** Walks on its knuckles: the arms hang straight down from a body that leans far forward. */
function poseBrute(r: Rig, z: ZombiePose, sw: number, cw: number, amt: number, idle: number) {
  const rock = r.rock!; // every brute has one
  const { t } = z, lean = 0.7 + idle * 0.02, hang = -lean;
  r.hips.position.y -= Math.abs(cw) * 0.05 * amt;
  r.torso.rotation.set(lean, sw * 0.14 * amt, sw * 0.05 * amt);
  r.head.rotation.set(-lean * 0.8, -sw * 0.14 * amt, idle * 0.06);
  r.armL.rotation.set(hang + sw * 0.6 * amt, 0, 0.16); r.armR.rotation.set(hang - sw * 0.6 * amt, 0, -0.16);
  r.foreL.rotation.set(-0.18, 0, -0.1); r.foreR.rotation.set(-0.18, 0, 0.1);
  rock.visible = false;
  if (z.state === 'punch') { // the whole body goes into it
    const w = clamp(t / 0.42, 0, 1), s = clamp((t - 0.42) / 0.12, 0, 1), back = clamp((t - 0.72) / 0.4, 0, 1);
    r.torso.rotation.y = lerp(lerp(0, -0.85, w), 0.8, s) * (1 - back);
    r.torso.rotation.x = lerp(lerp(lean, 0.35, w), 0.75, s);
    r.head.rotation.y = -r.torso.rotation.y * 0.8;
    r.armR.rotation.set(lerp(lerp(lerp(hang, 0.7, w), -1.95, s), hang, back), 0, lerp(-0.16, -0.5, w * (1 - s)));
    r.foreR.rotation.x = lerp(lerp(lerp(-0.18, -1.5, w), -0.05, s), -0.18, back);
    r.armL.rotation.x = lerp(hang, 0.1, s * (1 - back));
  } else if (z.state === 'throw') {
    const down = clamp(t / 0.3, 0, 1), up = clamp((t - 0.45) / 0.4, 0, 1), s = clamp((t - 0.95) / 0.13, 0, 1), back = clamp((t - 1.15) / 0.35, 0, 1);
    const e = up * up * (3 - 2 * up), mix = (...v: number[]) => v.reduce((x, y, i) => lerp(x, y, [down, e, s, back][i - 1]));
    const x = mix(hang, -1.15, -2.95, -1.3, hang);
    r.torso.rotation.set(mix(lean, 1.15, -0.05, 0.85, lean), 0, 0);
    r.head.rotation.set(-r.torso.rotation.x * 0.7, 0, 0);
    r.armL.rotation.set(x, 0, mix(0.16, -0.12, -0.12, 0.1, 0.16)); r.armR.rotation.set(x, 0, mix(-0.16, 0.12, 0.12, -0.1, -0.16));
    r.foreL.rotation.set(mix(-0.18, 0, 0, 0, -0.18), 0, 0); r.foreR.rotation.set(r.foreL.rotation.x, 0, 0);
    rock.visible = t > 0.3 && t < 1;
    const reach = r.dims.arm + 0.72;
    rock.position.set(0, r.dims.torso - 0.08 - Math.cos(x) * reach, -Math.sin(x) * reach);
    rock.rotation.set(x, 0.4, 0);
  }
}

/** The arms are wings: rotation.z spreads and beats them, rotation.x twists them. */
function poseFlyer(r: Rig, z: ZombiePose, sw: number, cw: number, amt: number) {
  const { t } = z;
  let pitch = 0.4 + 0.3 * amt, spread = 1.55 + sw * 0.75, fold = -0.35 + cw * 0.45, legs = 0.15 + sw * 0.08, shins = 0.7;
  if (z.state === 'poise') {
    const k = clamp(t / 0.3, 0, 1);
    pitch = lerp(pitch, 0.05, k); spread = lerp(spread, 2.45 + Math.sin(t * 40) * 0.05, k); fold = lerp(fold, 0.1, k);
    legs = lerp(legs, -1.1, k); shins = lerp(shins, 1.5, k);
  } else if (z.state === 'swoop') {
    const k = clamp(t / 0.15, 0, 1);
    pitch = lerp(0.05, 0.85, k); spread = lerp(2.45, 1.95, k); fold = lerp(0.1, -0.75, k);
    legs = lerp(-1.1, -1.75, k); shins = lerp(1.5, 0.45, k); // talons first
  }
  r.hips.position.y = r.dims.hip - sw * 0.07;
  r.hips.rotation.x = pitch;
  r.torso.rotation.set(0.1, 0, 0);
  r.head.rotation.set(-pitch * 0.75, 0, Math.sin(z.phase * 0.5) * 0.12);
  const twist = -pitch - 0.35;
  r.armL.rotation.set(twist, 0, spread); r.armR.rotation.set(twist, 0, -spread);
  r.foreL.rotation.set(0, 0, fold); r.foreR.rotation.set(0, 0, -fold);
  r.legL.rotation.set(legs, 0, 0.1); r.legR.rotation.set(legs + 0.15, 0, -0.1);
  r.shinL.rotation.x = shins; r.shinR.rotation.x = shins * 0.8;
}

/** Nearest hit of a ray on an already posed zombie. */
export function hitTestRig(rig: Rig, z: ZombiePose, origin: THREE.Vector3, dir: THREE.Vector3, far: number): Hit | null {
  const def = TYPES[z.type];
  ray.origin.copy(origin);
  ray.direction.copy(dir);
  const s = rig.root.scale.x;
  const capsule = (p0: THREE.Vector3, p1: THREE.Vector3, r: number) => {
    const d2 = ray.distanceSqToSegment(p0, p1, onRay);
    if (d2 > r * r) return Infinity;
    return Math.max(0, onRay.distanceTo(origin) - Math.sqrt(r * r - d2));
  };
  rig.head.getWorldPosition(b);
  // Broad phase around the middle of the body.
  a.copy(z.pos).lerp(b, 0.5);
  if (ray.distanceSqToPoint(a) > 3.2 * def.scale * def.scale) return null;

  const up = c.set(0, 0.14 * s, 0).applyQuaternion(rig.head.getWorldQuaternion(_q));
  const h0 = b.clone().add(up);
  const head = capsule(h0, h0.clone().add(up.multiplyScalar(0.5)), def.headR * s);
  rig.hips.getWorldPosition(a);
  const feet = def.flies ? rig.shinL.getWorldPosition(_feet) : _feet.copy(z.pos);
  let body = Math.min(capsule(a, b.clone(), def.bodyR * s), capsule(feet, a, def.bodyR * 0.8 * s));
  if (def.flies) for (const [arm, fore] of [[rig.armL, rig.foreL], [rig.armR, rig.foreR]]) { // the inner half of each wing counts too
    body = Math.min(body, capsule(arm.getWorldPosition(a), fore.getWorldPosition(_feet), 0.14 * s));
  }
  if (z.type === 'brute') for (const fore of [rig.foreL, rig.foreR]) { // arms like tree trunks are hard to miss
    fore.parent!.getWorldPosition(_feet);
    fore.getWorldPosition(a);
    body = Math.min(body, capsule(_feet, a, 0.2 * s), capsule(a, fore.localToWorld(_feet.set(0, -0.6, 0)), 0.18 * s));
  }
  const dist = Math.min(head, body);
  if (dist > far || dist === Infinity) return null;
  return { id: z.id, type: z.type, dist, head: head <= body + 0.08 };
}
const _feet = new THREE.Vector3();

// One unseen rig per type is enough to answer questions about any zombie.
const spare: Partial<Record<ZombieType, Rig>> = {};
function posed(z: ZombiePose, time: number) {
  const rig = (spare[z.type] ??= new Rig(z.type));
  poseZombie(rig, z, time);
  return rig;
}

export const headPosition = (z: ZombiePose, time: number, out: THREE.Vector3) => posed(z, time).head.getWorldPosition(out);

/** Nearest zombie of a list that a ray hits, posed as it stood at `time`. */
export function hitTestStates(list: ZombiePose[], time: number, origin: THREE.Vector3, dir: THREE.Vector3, far: number): Hit | null {
  let best: Hit | null = null;
  ray.origin.copy(origin);
  ray.direction.copy(dir);
  for (const z of list) {
    if (z.state === 'dead') continue;
    a.copy(z.pos).setY(z.pos.y + 0.9);
    ray.origin.copy(origin);
    ray.direction.copy(dir);
    if (ray.distanceSqToPoint(a) > 6 * TYPES[z.type].scale ** 2) continue; // not worth posing
    best = hitTestRig(posed(z, time), z, origin, dir, best ? best.dist : far) ?? best;
  }
  return best;
}
