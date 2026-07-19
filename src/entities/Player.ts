import * as THREE from 'three';
import { createHumanoid } from './HumanoidMesh';
import type { Input } from '../core/Input';
import type { AnimationSystem } from '../systems/AnimationSystem';
import type { AudioSystem } from '../core/AudioSystem';
import type { WorldCollision } from '../world/WorldCollision';
import {
  CHARACTER_HEIGHT,
  CHARACTER_RADIUS,
  MOVE_SPEED_SCALE,
} from '../core/scale';
import {
  WEAPONS,
  WEAPON_ORDER,
  type WeaponDef,
  type WeaponId,
} from '../weapons/WeaponDefs';
import type { CameraViewMode } from '../systems/CameraSystem';

export class Player {
  readonly id = 'player';
  readonly mesh: THREE.Group;
  readonly position = new THREE.Vector3(0, 0, 0);
  readonly velocity = new THREE.Vector3();

  yaw = 0;
  pitch = 0;

  health = 100;
  maxHealth = 100;
  armor = 50;
  maxArmor = 100;

  readonly moveSpeed = 4.2 * MOVE_SPEED_SCALE;
  readonly runSpeed = 7.2 * MOVE_SPEED_SCALE;
  readonly sprintSpeed = 9.0 * MOVE_SPEED_SCALE;

  readonly radius = CHARACTER_RADIUS;
  readonly height = CHARACTER_HEIGHT;
  private footstepTimer = 0;
  private invuln = 0;
  alive = true;

  /** Active weapon loadout (infinite reserve, reloads mag instantly when empty). */
  private weaponId: WeaponId = 'pistol';
  private mags: Record<WeaponId, number> = {
    pistol: WEAPONS.pistol.magSize,
    shotgun: WEAPONS.shotgun.magSize,
    smg: WEAPONS.smg.magSize,
  };
  fireCooldown = 0;
  muzzleFlash = 0;
  /** Semi-auto: require mouse release between shots. */
  private fireReleased = true;

  constructor(anim: AnimationSystem) {
    this.mesh = createHumanoid(true);
    this.mesh.position.copy(this.position);
    anim.register(this.id, this.mesh);
  }

  get weapon(): WeaponDef {
    return WEAPONS[this.weaponId];
  }

  get weaponKey(): WeaponId {
    return this.weaponId;
  }

  get ammoInMag(): number {
    return this.mags[this.weaponId];
  }

  get magSize(): number {
    return this.weapon.magSize;
  }

  /** @deprecated use weapon.damage — kept for any external reads */
  get damage(): number {
    return this.weapon.damage;
  }

  setWeapon(id: WeaponId): void {
    if (this.weaponId === id) return;
    this.weaponId = id;
    this.fireCooldown = 0.12;
    this.fireReleased = true;
  }

  cycleWeapon(dir: 1 | -1): void {
    const i = WEAPON_ORDER.indexOf(this.weaponId);
    const next = (i + dir + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.setWeapon(WEAPON_ORDER[next]);
  }

  reset(spawn: THREE.Vector3): void {
    this.position.copy(spawn);
    this.velocity.set(0, 0, 0);
    this.health = this.maxHealth;
    this.armor = 50;
    this.alive = true;
    this.yaw = 0;
    this.pitch = 0;
    this.weaponId = 'pistol';
    this.mags = {
      pistol: WEAPONS.pistol.magSize,
      shotgun: WEAPONS.shotgun.magSize,
      smg: WEAPONS.smg.magSize,
    };
    this.fireCooldown = 0;
    this.muzzleFlash = 0;
    this.fireReleased = true;
    this.invuln = 0;
    this.mesh.visible = true;
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.position.copy(this.position);
  }

  update(
    dt: number,
    input: Input,
    anim: AnimationSystem,
    audio: AudioSystem,
    speedMul: number,
    collision: WorldCollision,
    viewMode: CameraViewMode,
  ): void {
    if (!this.alive) return;

    this.invuln = Math.max(0, this.invuln - dt);
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);

    if (!input.leftDown) this.fireReleased = true;

    const { dx, dy } = input.consumeMouseDelta();
    this.yaw -= dx;
    // First person: full look pitch; third person: limited
    const pitchLimit = viewMode === 'first' ? 1.35 : 0.55;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy, -pitchLimit, pitchLimit);

    let ix = 0;
    let iz = 0;
    if (input.isDown('KeyW') || input.isDown('ArrowUp')) iz -= 1;
    if (input.isDown('KeyS') || input.isDown('ArrowDown')) iz += 1;
    if (input.isDown('KeyA') || input.isDown('ArrowLeft')) ix -= 1;
    if (input.isDown('KeyD') || input.isDown('ArrowRight')) ix += 1;

    const len = Math.hypot(ix, iz);
    const sprinting = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
    const running = len > 0 && !sprinting;
    const speed = (sprinting ? this.sprintSpeed : running ? this.runSpeed : this.moveSpeed) * speedMul;

    if (len > 0) {
      ix /= len;
      iz /= len;
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      this.velocity.x = (ix * cos + iz * sin) * speed;
      this.velocity.z = (-ix * sin + iz * cos) * speed;

      const animState = sprinting ? 'sprint' : 'run';
      anim.setState(this.id, animState, sprinting ? 1 : 0.65);

      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        audio.playFootstep(sprinting);
        this.footstepTimer = sprinting ? 0.28 : 0.38;
      }
    } else {
      this.velocity.x *= 1 - Math.min(1, dt * 12);
      this.velocity.z *= 1 - Math.min(1, dt * 12);
      anim.setState(this.id, 'idle', 0);
      this.footstepTimer = 0;
    }

    const delta = new THREE.Vector3(this.velocity.x * dt, 0, this.velocity.z * dt);
    collision.moveWithCollision(this.position, delta, {
      radius: this.radius,
      height: this.height,
      stepHeight: this.height * 0.28,
    });

    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.yaw;
  }

  tryShoot(): boolean {
    if (!this.alive || this.fireCooldown > 0) return false;

    const w = this.weapon;
    if (!w.automatic && !this.fireReleased) return false;

    if (this.mags[this.weaponId] <= 0) {
      // Instant reload for arcade
      this.mags[this.weaponId] = w.magSize;
      this.fireCooldown = 0.45;
      return false;
    }

    this.fireCooldown = w.fireRate;
    this.muzzleFlash = 0.05;
    this.mags[this.weaponId] -= 1;
    this.fireReleased = false;
    return true;
  }

  takeDamage(amount: number): number {
    if (!this.alive || this.invuln > 0) return 0;
    let remaining = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, remaining * 0.65);
      this.armor -= absorbed;
      remaining -= absorbed;
    }
    this.health -= remaining;
    this.invuln = 0.35;
    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
    }
    return amount;
  }

  get eyePosition(): THREE.Vector3 {
    return this.position.clone().add(new THREE.Vector3(0, this.height * 0.92, 0));
  }

  get forward(): THREE.Vector3 {
    return new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
  }
}
