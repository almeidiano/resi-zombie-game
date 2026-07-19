import * as THREE from 'three';
import type { Player } from '../entities/Player';
import type { Zombie } from '../entities/Zombie';
import type { CameraSystem } from './CameraSystem';
import type { AudioSystem } from '../core/AudioSystem';
import type { WeaponDef } from '../weapons/WeaponDefs';

export interface CombatResult {
  kills: number;
  damageDealt: number;
}

/**
 * Hitscan combat using the active weapon (pellets, spread, falloff).
 */
export class CombatSystem {
  private smokePool: THREE.Mesh[] = [];
  private activeSmoke: { mesh: THREE.Mesh; life: number }[] = [];
  private readonly maxSmoke = 32;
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

    const weapon = player.weapon;
    audio.playGunshot(weapon.id);
    cameraSys.addShake(weapon.shake, 0.08 + weapon.shake * 0.4);
    this.spawnMuzzleSmoke(player, weapon);

    const origin = new THREE.Vector3();
    camera.getWorldPosition(origin);
    const baseDir = new THREE.Vector3();
    camera.getWorldDirection(baseDir);

    let kills = 0;
    let damageDealt = 0;
    const damaged = new Map<string, { z: Zombie; dmg: number }>();

    for (let p = 0; p < weapon.pellets; p++) {
      const dir = baseDir.clone();
      dir.x += (Math.random() - 0.5) * 2 * weapon.spread;
      dir.y += (Math.random() - 0.5) * 2 * weapon.spread;
      dir.z += (Math.random() - 0.5) * 2 * weapon.spread;
      dir.normalize();

      const hit = this.hitscanZombie(origin, dir, weapon.range, zombies);
      if (!hit) continue;

      let mult = 1;
      if (hit.dist > weapon.falloffStart) {
        const t = (hit.dist - weapon.falloffStart) / Math.max(0.01, weapon.falloffEnd - weapon.falloffStart);
        mult = THREE.MathUtils.lerp(1, weapon.falloffMin, THREE.MathUtils.clamp(t, 0, 1));
      }
      const dmg = weapon.damage * mult;
      const prev = damaged.get(hit.zombie.id);
      if (prev) prev.dmg += dmg;
      else damaged.set(hit.zombie.id, { z: hit.zombie, dmg });
    }

    for (const { z, dmg } of damaged.values()) {
      damageDealt += dmg;
      const killed = z.takeDamage(dmg);
      audio.playHit();
      if (killed) {
        kills += 1;
        audio.playZombieDeath();
      }
    }

    return { kills, damageDealt };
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

  private hitscanZombie(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    range: number,
    zombies: Zombie[],
  ): { zombie: Zombie; dist: number } | null {
    const ray = new THREE.Ray(origin, dir);
    let best: Zombie | null = null;
    let bestDist = Infinity;

    for (const z of zombies) {
      if (!z.alive) continue;
      const center = z.position.clone().add(new THREE.Vector3(0, z.height * 0.5, 0));
      const hit = new THREE.Vector3();
      const sphere = new THREE.Sphere(center, Math.max(0.3, z.radius * 1.6));
      if (ray.intersectSphere(sphere, hit)) {
        const d = origin.distanceTo(hit);
        if (d <= range && d < bestDist) {
          bestDist = d;
          best = z;
        }
      }
    }

    return best ? { zombie: best, dist: bestDist } : null;
  }

  private spawnMuzzleSmoke(player: Player, weapon: WeaponDef): void {
    const count = weapon.pellets > 1 ? 3 : 1;
    for (let i = 0; i < count; i++) {
      const mesh = this.smokePool.pop();
      if (!mesh) return;
      const forward = player.forward;
      const scale = (player.height / 1.8) * weapon.muzzleScale;
      mesh.position
        .copy(player.position)
        .add(new THREE.Vector3(0, player.height * 0.75, 0))
        .add(forward.multiplyScalar(0.55 * scale))
        .add(
          new THREE.Vector3(
            (Math.random() - 0.5) * 0.15,
            (Math.random() - 0.5) * 0.1,
            (Math.random() - 0.5) * 0.15,
          ),
        );
      mesh.scale.setScalar((0.35 + Math.random() * 0.35) * scale);
      mesh.visible = true;
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.55;
      this.activeSmoke.push({ mesh, life: 0.28 + Math.random() * 0.12 });
    }
  }
}
