import * as THREE from 'three';
import type { Player } from '../entities/Player';
import type { Zombie } from '../entities/Zombie';
import type { CameraSystem } from './CameraSystem';
import type { AudioSystem } from '../core/AudioSystem';

export interface CombatResult {
  kills: number;
  damageDealt: number;
}

/**
 * Hitscan from camera center with small spread; muzzle smoke particle burst.
 */
export class CombatSystem {
  private smokePool: THREE.Mesh[] = [];
  private activeSmoke: { mesh: THREE.Mesh; life: number }[] = [];
  private readonly maxSmoke = 24;
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const geo = new THREE.SphereGeometry(0.08, 6, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xbbbbbb,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    for (let i = 0; i < this.maxSmoke; i++) {
      const m = new THREE.Mesh(geo, mat.clone());
      m.visible = false;
      this.scene.add(m);
      this.smokePool.push(m);
    }
  }

  tryFire(
    player: Player,
    zombies: Zombie[],
    camera: THREE.Camera,
    cameraSys: CameraSystem,
    audio: AudioSystem,
  ): CombatResult {
    if (!player.tryShoot()) return { kills: 0, damageDealt: 0 };

    audio.playGunshot();
    cameraSys.addShake(0.08, 0.1);
    this.spawnMuzzleSmoke(player);

    const origin = new THREE.Vector3();
    camera.getWorldPosition(origin);
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);

    // Slight spread
    dir.x += (Math.random() - 0.5) * 0.02;
    dir.y += (Math.random() - 0.5) * 0.02;
    dir.z += (Math.random() - 0.5) * 0.02;
    dir.normalize();

    const ray = new THREE.Raycaster(origin, dir, 0.2, 120);
    let best: Zombie | null = null;
    let bestDist = Infinity;

    for (const z of zombies) {
      if (!z.alive) continue;
      const center = z.position.clone().add(new THREE.Vector3(0, z.height * 0.5, 0));
      const hit = new THREE.Vector3();
      const sphere = new THREE.Sphere(center, Math.max(0.35, z.radius * 1.6));
      if (ray.ray.intersectSphere(sphere, hit)) {
        const d = origin.distanceTo(hit);
        if (d < bestDist) {
          bestDist = d;
          best = z;
        }
      }
    }

    if (!best) return { kills: 0, damageDealt: 0 };

    // Falloff
    const dmg = player.damage * (bestDist < 20 ? 1 : Math.max(0.45, 1 - (bestDist - 20) / 70));
    const killed = best.takeDamage(dmg);
    audio.playHit();
    if (killed) audio.playZombieDeath();
    return { kills: killed ? 1 : 0, damageDealt: dmg };
  }

  update(dt: number): void {
    for (let i = this.activeSmoke.length - 1; i >= 0; i--) {
      const s = this.activeSmoke[i];
      s.life -= dt;
      s.mesh.position.y += dt * 0.6;
      s.mesh.scale.multiplyScalar(1 + dt * 2);
      const mat = s.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, s.life * 1.5);
      if (s.life <= 0) {
        s.mesh.visible = false;
        this.smokePool.push(s.mesh);
        this.activeSmoke.splice(i, 1);
      }
    }
  }

  private spawnMuzzleSmoke(player: Player): void {
    const mesh = this.smokePool.pop();
    if (!mesh) return;
    const forward = player.forward;
    mesh.position
      .copy(player.position)
      .add(new THREE.Vector3(0, player.height * 0.75, 0))
      .add(forward.multiplyScalar(0.7 * (player.height / 1.8)));
    mesh.scale.setScalar((0.4 + Math.random() * 0.3) * (player.height / 1.8));
    mesh.visible = true;
    const mat = mesh.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.55;
    this.activeSmoke.push({ mesh, life: 0.35 });
  }
}
