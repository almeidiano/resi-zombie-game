import * as THREE from 'three';
import { createHumanoid } from './HumanoidMesh';
import type { AnimationSystem } from '../systems/AnimationSystem';
import type { Player } from './Player';
import type { WorldCollision } from '../world/WorldCollision';
import {
  CHARACTER_HEIGHT,
  CHARACTER_RADIUS,
  CHARACTER_SCALE,
  MOVE_SPEED_SCALE,
} from '../core/scale';

let nextId = 1;

export class Zombie {
  readonly id: string;
  readonly mesh: THREE.Group;
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();

  health = 100;
  maxHealth = 100;
  alive = true;
  attackCooldown = 0;
  deathTimer = 0;

  readonly moveSpeed: number;
  readonly damage: number;
  readonly radius = CHARACTER_RADIUS * 1.1;
  readonly height = CHARACTER_HEIGHT;
  private attackRange = 1.35 * CHARACTER_SCALE;
  private detectRange = 55;

  constructor(anim: AnimationSystem, difficulty = 1) {
    this.id = `zombie_${nextId++}`;
    this.mesh = createHumanoid(false, Math.random());
    this.moveSpeed = (1.6 + Math.random() * 0.8 + difficulty * 0.15) * MOVE_SPEED_SCALE;
    this.damage = 8 + difficulty * 1.5;
    this.maxHealth = 80 + difficulty * 12;
    this.health = this.maxHealth;
    anim.register(this.id, this.mesh);
  }

  spawnAt(pos: THREE.Vector3): void {
    this.position.copy(pos);
    this.velocity.set(0, 0, 0);
    this.health = this.maxHealth;
    this.alive = true;
    this.attackCooldown = 0;
    this.deathTimer = 0;
    this.mesh.visible = true;
    this.mesh.position.copy(pos);
    this.mesh.rotation.set(0, 0, 0);
  }

  update(
    dt: number,
    player: Player,
    anim: AnimationSystem,
    speedMul: number,
    collision: WorldCollision,
  ): { hitPlayer: number } {
    if (!this.alive) {
      this.deathTimer += dt;
      anim.setState(this.id, 'death', 0);
      // Keep corpse on ground
      collision.snapToGround(this.position, this.height);
      this.mesh.position.copy(this.position);
      return { hitPlayer: 0 };
    }

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);

    const toPlayer = player.position.clone().sub(this.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    let hitPlayer = 0;

    if (dist < this.detectRange && player.alive) {
      const dir = toPlayer.normalize();
      const speed = this.moveSpeed * speedMul;

      if (dist > this.attackRange) {
        this.velocity.x = dir.x * speed;
        this.velocity.z = dir.z * speed;
        anim.setState(this.id, dist > 8 ? 'run' : 'walk', dist > 8 ? 0.8 : 0.4);
      } else {
        this.velocity.set(0, 0, 0);
        anim.setState(this.id, 'attack', 0);
        if (this.attackCooldown <= 0) {
          this.attackCooldown = 1.1;
          hitPlayer = this.damage;
        }
      }

      this.mesh.rotation.y = Math.atan2(dir.x, dir.z);
    } else {
      this.velocity.set(0, 0, 0);
      anim.setState(this.id, 'idle', 0);
    }

    const delta = new THREE.Vector3(this.velocity.x * dt, 0, this.velocity.z * dt);
    collision.moveWithCollision(this.position, delta, {
      radius: this.radius,
      height: this.height,
      stepHeight: this.height * 0.28,
    });

    this.mesh.position.copy(this.position);
    return { hitPlayer };
  }

  takeDamage(amount: number): boolean {
    if (!this.alive) return false;
    this.health -= amount;
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this.deathTimer = 0;
      return true;
    }
    return false;
  }

  shouldRemove(): boolean {
    return !this.alive && this.deathTimer > 2.2;
  }
}
