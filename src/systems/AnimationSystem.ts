import * as THREE from 'three';
import { getBone } from '../entities/HumanoidMesh';

export type AnimState = 'idle' | 'walk' | 'run' | 'sprint' | 'attack' | 'death';

interface AnimTarget {
  root: THREE.Object3D;
  state: AnimState;
  prevState: AnimState;
  blend: number;
  time: number;
  speed: number;
  facingYaw: number;
  frozen: boolean;
}

/**
 * Lightweight procedural skeletal blend system.
 * When GLTF animations arrive, swap clip sampling here while keeping the same API.
 */
export class AnimationSystem {
  private targets = new Map<string, AnimTarget>();

  register(id: string, root: THREE.Object3D): void {
    this.targets.set(id, {
      root,
      state: 'idle',
      prevState: 'idle',
      blend: 1,
      time: Math.random() * 10,
      speed: 0,
      facingYaw: 0,
      frozen: false,
    });
  }

  unregister(id: string): void {
    this.targets.delete(id);
  }

  setState(id: string, state: AnimState, speed = 0): void {
    const t = this.targets.get(id);
    if (!t) return;
    if (t.state !== state) {
      t.prevState = t.state;
      t.state = state;
      t.blend = 0;
    }
    t.speed = speed;
  }

  setFrozen(id: string, frozen: boolean): void {
    const t = this.targets.get(id);
    if (t) t.frozen = frozen;
  }

  update(dt: number, visibleIds: Set<string>, maxDistanceIds: Set<string>): void {
    for (const [id, t] of this.targets) {
      if (t.frozen || !visibleIds.has(id)) continue;
      // Distant non-critical: freeze pose updates
      if (!maxDistanceIds.has(id) && t.state !== 'death' && t.state !== 'attack') continue;

      t.time += dt;
      t.blend = Math.min(1, t.blend + dt * 6);
      this.applyPose(t);
    }
  }

  private applyPose(t: AnimTarget): void {
    const hips = getBone(t.root, 'hips');
    const leftArm = getBone(t.root, 'leftArm');
    const rightArm = getBone(t.root, 'rightArm');
    const leftLeg = getBone(t.root, 'leftLeg');
    const rightLeg = getBone(t.root, 'rightLeg');
    const head = getBone(t.root, 'head');
    if (!hips || !leftArm || !rightArm || !leftLeg || !rightLeg) return;

    const idle = this.sampleIdle(t.time);
    const locom = this.sampleLocomotion(t.time, t.speed);
    const attack = this.sampleAttack(t.time);
    const death = this.sampleDeath(t.time);

    let pose = idle;
    if (t.state === 'walk' || t.state === 'run' || t.state === 'sprint') pose = locom;
    else if (t.state === 'attack') pose = attack;
    else if (t.state === 'death') pose = death;

    hips.position.y = 0.95 + pose.bob;
    hips.rotation.x = pose.torsoPitch;
    hips.rotation.z = pose.torsoRoll;

    leftArm.rotation.x = pose.armSwing;
    rightArm.rotation.x = -pose.armSwing + pose.rightArmExtra;
    leftArm.rotation.z = 0.15 + pose.armOut;
    rightArm.rotation.z = -0.15 - pose.armOut;

    leftLeg.rotation.x = -pose.legSwing;
    rightLeg.rotation.x = pose.legSwing;
    leftLeg.position.y = 0.45 + Math.max(0, -pose.legSwing) * 0.04;
    rightLeg.position.y = 0.45 + Math.max(0, pose.legSwing) * 0.04;

    if (head) {
      head.rotation.y = Math.sin(t.time * 0.6) * 0.08;
      head.rotation.x = pose.headPitch;
    }
  }

  private sampleIdle(time: number) {
    return {
      bob: Math.sin(time * 1.5) * 0.012,
      armSwing: Math.sin(time * 1.2) * 0.05,
      legSwing: 0,
      torsoPitch: 0,
      torsoRoll: Math.sin(time * 0.8) * 0.02,
      armOut: 0,
      rightArmExtra: 0,
      headPitch: Math.sin(time * 0.4) * 0.05,
    };
  }

  private sampleLocomotion(time: number, speed: number) {
    const freq = 6 + speed * 4;
    const amp = 0.35 + speed * 0.35;
    const swing = Math.sin(time * freq) * amp;
    return {
      bob: Math.abs(Math.sin(time * freq)) * (0.03 + speed * 0.03),
      armSwing: swing,
      legSwing: swing,
      torsoPitch: -0.05 - speed * 0.08,
      torsoRoll: Math.sin(time * freq) * 0.04,
      armOut: speed * 0.1,
      rightArmExtra: 0,
      headPitch: 0,
    };
  }

  private sampleAttack(time: number) {
    const p = (time * 4) % 1;
    const swing = p < 0.4 ? THREE.MathUtils.lerp(0, -1.2, p / 0.4) : THREE.MathUtils.lerp(-1.2, 0, (p - 0.4) / 0.6);
    return {
      bob: 0,
      armSwing: 0.2,
      legSwing: 0,
      torsoPitch: -0.15,
      torsoRoll: 0,
      armOut: 0.2,
      rightArmExtra: swing,
      headPitch: -0.1,
    };
  }

  private sampleDeath(time: number) {
    const p = Math.min(1, time);
    return {
      bob: -p * 0.7,
      armSwing: p * 0.5,
      legSwing: 0,
      torsoPitch: p * 1.2,
      torsoRoll: p * 0.4,
      armOut: p * 0.3,
      rightArmExtra: 0,
      headPitch: p * 0.3,
    };
  }
}
