import * as THREE from 'three';
import type { Zombie } from '../entities/Zombie';
import type { AnimationSystem } from './AnimationSystem';

/**
 * Frustum culling helpers + animation distance LOD.
 * Full mesh LOD (swap low-poly) can plug into setLODLevel when GLTF LODs exist.
 */
export class LODSystem {
  private frustum = new THREE.Frustum();
  private projScreen = new THREE.Matrix4();

  update(
    camera: THREE.Camera,
    zombies: Zombie[],
    anim: AnimationSystem,
    animationDistance: number,
  ): { visible: Set<string>; animated: Set<string> } {
    camera.updateMatrixWorld();
    this.projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);

    const visible = new Set<string>(['player']);
    const animated = new Set<string>(['player']);
    const camPos = new THREE.Vector3();
    camera.getWorldPosition(camPos);

    for (const z of zombies) {
      const center = z.position.clone().add(new THREE.Vector3(0, 0.9, 0));
      const inView = this.frustum.containsPoint(center);
      const dist = camPos.distanceTo(z.position);

      z.mesh.visible = inView || dist < 8;

      if (z.mesh.visible) {
        visible.add(z.id);
        // Simple geometric LOD: hide fine parts when far
        this.applyGeometricLOD(z.mesh, dist);
      }

      if (dist <= animationDistance && (inView || dist < 12)) {
        animated.add(z.id);
        anim.setFrozen(z.id, false);
      } else {
        anim.setFrozen(z.id, true);
      }
    }

    return { visible, animated };
  }

  private applyGeometricLOD(mesh: THREE.Object3D, dist: number): void {
    const hideAccessories = dist > 25;
    mesh.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      // Keep core body; accessories are smaller meshes without standard bone names
      const n = child.name;
      if (!n || n === 'face') {
        child.visible = !hideAccessories || n === '';
      }
      if (n === 'face') child.visible = dist < 30;
    });
  }
}
