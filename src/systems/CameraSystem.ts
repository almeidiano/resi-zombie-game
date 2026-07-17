import * as THREE from 'three';
import type { Player } from '../entities/Player';
import { CHARACTER_SCALE } from '../core/scale';

/**
 * Broadcast / third-person camera: behind and slightly above the player.
 */
export class CameraSystem {
  readonly camera: THREE.PerspectiveCamera;

  private distance = 4.2 * CHARACTER_SCALE + 1.8;
  private height = 1.85 * CHARACTER_SCALE + 0.65;
  private lookAhead = 1.2 * CHARACTER_SCALE + 0.4;
  private lookHeight = 1.4 * CHARACTER_SCALE;
  private shake = 0;
  private shakeIntensity = 0;
  private currentPos = new THREE.Vector3();
  private currentLook = new THREE.Vector3();

  constructor() {
    this.camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.05,
      800,
    );
    this.camera.position.set(0, 3, 6);
    window.addEventListener('resize', this.onResize);
  }

  /** Keep far plane beyond fog so the map is never hard-clipped. */
  setFar(far: number): void {
    this.camera.far = Math.max(far * 1.2, 200);
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
  }

  addShake(intensity: number, duration = 0.15): void {
    this.shake = Math.max(this.shake, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  update(dt: number, player: Player): void {
    const yaw = player.yaw;
    const pitch = player.pitch * 0.35;

    const back = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const targetPos = player.position
      .clone()
      .add(new THREE.Vector3(0, this.height, 0))
      .add(back.clone().multiplyScalar(this.distance))
      .add(new THREE.Vector3(0, pitch * 1.5, 0));

    const lookTarget = player.position
      .clone()
      .add(new THREE.Vector3(0, this.lookHeight, 0))
      .add(back.clone().multiplyScalar(-this.lookAhead));

    this.currentPos.lerp(targetPos, 1 - Math.exp(-10 * dt));
    this.currentLook.lerp(lookTarget, 1 - Math.exp(-12 * dt));

    let shakeOffset = new THREE.Vector3();
    if (this.shake > 0) {
      this.shake -= dt;
      const t = this.shakeIntensity * (this.shake / 0.15);
      shakeOffset.set(
        (Math.random() - 0.5) * t,
        (Math.random() - 0.5) * t,
        (Math.random() - 0.5) * t,
      );
      if (this.shake <= 0) this.shakeIntensity = 0;
    }

    this.camera.position.copy(this.currentPos).add(shakeOffset);
    this.camera.lookAt(this.currentLook);
  }

  private onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  };
}
