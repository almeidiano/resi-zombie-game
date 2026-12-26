import * as THREE from 'three';
import type { Rig } from './characters.ts';
import type { Game, Input } from './main.ts';
import type { Ragdoll } from './ragdoll.ts';
import { TALL, makeSurvivor, poseSurvivor, type SurvivorPose } from './survivor.ts';
import type { HostPlayer } from './sim/host.ts';
import { VEST, soak } from './sim/pickups.ts';
import type { Point } from './sim/util.ts';
import { GRENADE, ORDER, WEAPONS, describeGrenades, describeSupply, gunIn, isGunDrop, type PickupKind, type SupplyKind } from './sim/weapons.ts';

const RADIUS = 0.38, EYE = 1.62;
const WALK = 4.7, SPRINT = 7.4, AIM = 2.9;
const GRAVITY = 19, JUMP = 7.6; // clears about 1.5 m: enough for cars and the terrace wall
const HEADROOM = 0.15;          // what a jump in the building leaves between the head and the ceiling
const TP = { back: 3.0, right: 0.62, up: 0.18 };
const AIM_ZOOM = 0.69, SCOPE = 13; // share of the field of view that is left when aiming, and degrees through a scope

const _seg = new THREE.Line3(), _box = new THREE.Box3(), _tri = new THREE.Vector3(), _cap = new THREE.Vector3(), _d = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _wish = new THREE.Vector3(), _cam = new THREE.Vector3();
const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export class Player implements HostPlayer, SurvivorPose {
  game: Game;
  rig: Rig;
  gunMount: THREE.Group;
  vest: THREE.Mesh;
  knife: THREE.Mesh;
  doll?: Ragdoll;              // the body, once dead
  thirdPerson = false;

  pos = new THREE.Vector3();
  vel = new THREE.Vector3();   // actual horizontal velocity, read by zombies to lead their attacks
  knock = new THREE.Vector3();
  eye = new THREE.Vector3();
  safe = new THREE.Vector3();  // the last good place to stand, to return to after falling out of the map
  vy = 0;
  yaw = 0;
  pitch = 0;
  onGround = true;
  flung = false;               // knocked off the feet and still in the air
  air = 0;
  sprinting = false;
  moving = false;

  hp = 100;
  maxHp = 100;
  armor = 0;                   // what is left of the vest
  stamina = 1;
  acidT = 0;
  outside = 0;                 // seconds out of the horde's reach
  deadT = 0;

  phase = 0;
  gait = 0;
  camY = 0;
  tp = 0;                      // 0 in first person, 1 in third
  tpDist = TP.back;
  aim = 0;
  recoil = 0;
  shakeAmt = 0;

  constructor(game: Game) {
    this.game = game;
    ({ rig: this.rig, gunMount: this.gunMount, vest: this.vest, knife: this.knife } = makeSurvivor());
    game.scene.add(this.rig.root);
  }

  reset(x: number, z: number) {
    this.doll?.dispose();
    this.doll = undefined;
    const y = this.game.world.nav.heightAt(x, z);
    this.pos.set(x, y + 0.05, z);
    this.safe.copy(this.pos);
    this.vel.set(0, 0, 0);
    this.knock.set(0, 0, 0);
    this.flung = false;
    this.vy = 0;
    this.yaw = Math.PI * 0.02;
    this.pitch = 0;
    this.hp = this.maxHp;
    this.armor = 0;
    this.stamina = 1;
    this.onGround = true;
    this.air = 0;
    this.phase = 0;
    this.gait = 0;
    this.camY = this.pos.y;
    this.tp = this.thirdPerson ? 1 : 0;
    this.tpDist = TP.back;
    this.aim = 0;
    this.deadT = 0;
    this.outside = 0;
    this.recoil = 0;
    this.shakeAmt = 0;
    this.sprinting = false;
    this.moving = false;
  }

  get alive() { return this.hp > 0; }
  get grenades() { return this.game.weapons.grenades; }
  get guns() { return this.game.weapons.guns; }
  get swing() { return this.game.weapons.swing; }

  look(dx: number, dy: number, sens: number) {
    const k = sens * lerp(1, this.game.weapons.scoped ? 0.2 : 0.6, this.aim);
    this.yaw -= dx * k;
    this.pitch = clamp(this.pitch - dy * k, -1.45, 1.45);
  }

  damage(amount: number, from: Point | null, knock = 0, lift = 0) {
    if (!this.alive) return;
    if (from) amount = soak(this, amount); // a vest does not help against acid underfoot
    this.hp = Math.max(0, this.hp - amount);
    this.feel(amount, from, knock, lift);
    if (!this.alive) this.game.onPlayerDeath();
  }

  /** What a blow does besides costing health. */
  feel(amount: number, from: Point | null, knock: number, lift = 0) {
    if (lift) { this.knock.set(0, 0, 0); this.vy = lift; this.onGround = false; this.air = 1; this.flung = true; }
    if (from && knock) this.knock.add(_d.set(this.pos.x - from.x, 0, this.pos.z - from.z).normalize().multiplyScalar(knock));
    this.shakeAmt = Math.min(1, this.shakeAmt + amount / 45);
    this.game.audio.hurt();
    this.game.hud.hurt(from, amount);
  }

  heal(n: number) { this.hp = Math.min(this.maxHp, this.hp + n); }

  collect(kind: PickupKind | SupplyKind) {
    if (kind === 'med') this.heal(35);
    else if (kind === 'grenade') this.game.weapons.addGrenades(GRENADE.drop);
    else if (kind === 'vest') this.armor = Math.min(VEST.max, this.armor + VEST.gain);
    else if (isGunDrop(kind)) this.game.weapons.take(gunIn(kind));
    else this.game.weapons.resupply(kind);
    if (kind === 'wave') return; // the banner tells
    this.game.hud.toast(kind === 'med' ? '+35 health' : kind === 'grenade' ? describeGrenades(GRENADE.drop) : kind === 'vest' ? 'Ballistic vest'
      : isGunDrop(kind) ? `${WEAPONS[gunIn(kind)].name} found: press ${ORDER.indexOf(gunIn(kind)) + 1}` : describeSupply(kind, this.guns));
    this.game.audio.pickup();
  }

  /** Dead: the body falls by itself, and the camera stays with it. */
  #lie(dt: number) {
    if (!this.doll) {
      // What threw the player pushes the chest most, so the body goes over instead of sliding.
      const blow = this.knock.clone().multiplyScalar(0.5);
      this.doll = this.game.ragdolls.add(this.rig, { vel: _d.copy(this.vel).add(blow).setY(this.vy), blow }, this.gunMount);
      this.vel.set(0, 0, 0);
      this.knock.set(0, 0, 0);
      this.vy = 0;
      this.sprinting = this.moving = false;
    }
    this.deadT += dt;
    this.aim = lerp(this.aim, 0, damp(14, dt));
    this.gait = 0;
    const hips = lerp(this.rig.dims.hip * this.rig.root.scale.y, 0.12, clamp(this.deadT / 0.7, 0, 1)); // their height above the ground
    this.pos.copy(this.doll.pos).setY(this.doll.pos.y - hips);
    this.#stayInWorld(dt);
  }

  update(dt: number, ctl: Input) {
    if (!this.alive) { this.#lie(dt); return; }
    this.aim = lerp(this.aim, ctl.aim ? 1 : 0, damp(14, dt));

    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(-_fwd.z, 0, _fwd.x);
    _wish.set(0, 0, 0).addScaledVector(_fwd, -ctl.z).addScaledVector(_right, ctl.x);
    if (_wish.lengthSq() > 1) _wish.normalize();
    this.moving = _wish.lengthSq() > 0.01;

    const wantSprint = ctl.sprint && ctl.z < 0 && !ctl.aim && !ctl.fire && !ctl.stab;
    this.sprinting = wantSprint && this.moving && (this.sprinting ? this.stamina > 0 : this.stamina > 0.2);
    this.stamina = clamp(this.stamina + dt * (this.sprinting ? -0.17 : 0.22), 0, 1);

    const speed = this.sprinting ? SPRINT : ctl.aim ? AIM : WALK;
    const k = damp(this.onGround ? 13 : 3.5, dt);
    this.vel.x = lerp(this.vel.x, _wish.x * speed, k);
    this.vel.z = lerp(this.vel.z, _wish.z * speed, k);
    this.knock.multiplyScalar(Math.exp(-dt * (this.flung ? 0.4 : 6)));

    if (ctl.jump && this.air < 0.12 && this.vy <= 0.5) { this.vy = this.#spring(); this.air = 1; this.onGround = false; }

    const x0 = this.pos.x, z0 = this.pos.z;
    const steps = Math.max(2, Math.ceil(dt / 0.006));
    for (let i = 0; i < steps; i++) this.#step(dt / steps);
    this.air = this.onGround ? 0 : this.air + dt;
    if (this.onGround) this.flung = false;
    // Standing still on a slope should not creep downhill.
    if (this.onGround && !this.moving && this.knock.lengthSq() < 0.05 && this.vel.lengthSq() < 0.05
      && Math.hypot(this.pos.x - x0, this.pos.z - z0) < 0.03) { this.pos.x = x0; this.pos.z = z0; }

    this.#stayInWorld(dt);

    const moved = Math.hypot(this.pos.x - x0, this.pos.z - z0) / dt;
    this.gait = lerp(this.gait, this.onGround ? Math.min(moved, SPRINT) : 0, damp(10, dt));
    const before = Math.sin(this.phase);
    this.phase += dt * (2.6 + this.gait * 1.25) * Math.min(1, this.gait);
    if (before * Math.sin(this.phase) < 0 && this.gait > 1) this.game.audio.step(this.sprinting);

    this.vest.visible = this.armor > 0;
    poseSurvivor(this.rig, this.gunMount, this);
  }

  /** Speed of a jump. Nobody hits their head on the ceiling of a real hall, so in the building it is a lower one. */
  #spring() {
    const { nav } = this.game.world, p = this.pos;
    if (!nav.indoors(nav.index(p.x, p.z, p.y))) return JUMP;
    const hit = this.game.world.raycast(_d.set(p.x, p.y + 1, p.z), UP, 4);
    return hit ? Math.min(JUMP, Math.sqrt(2 * GRAVITY * Math.max(0, hit.distance + 1 - TALL - HEADROOM))) : JUMP;
  }

  #step(dt: number) {
    const p = this.pos;
    this.vy -= GRAVITY * dt;
    if (this.onGround && this.vy < -1.5) this.vy = -1.5;
    p.x += (this.vel.x + this.knock.x) * dt;
    p.z += (this.vel.z + this.knock.z) * dt;
    p.y += this.vy * dt;

    // Capsule against the scan's own triangles.
    _seg.start.set(p.x, p.y + RADIUS, p.z);
    _seg.end.set(p.x, p.y + TALL - RADIUS, p.z);
    const y0 = _seg.start.y, x0 = _seg.start.x, z0 = _seg.start.z;
    _box.makeEmpty().expandByPoint(_seg.start).expandByPoint(_seg.end);
    _box.min.addScalar(-RADIUS);
    _box.max.addScalar(RADIUS);
    let floor = false as boolean; // set by the callback below
    this.game.world.bvh.shapecast({
      intersectsBounds: (b) => b.intersectsBox(_box),
      intersectsTriangle: (tri) => {
        const dist = tri.closestPointToSegment(_seg, _tri, _cap);
        if (dist >= RADIUS) return;
        const depth = RADIUS - dist;
        _d.subVectors(_cap, _tri).normalize();
        if (_d.y > 0.55) floor = true;
        _seg.start.addScaledVector(_d, depth);
        _seg.end.addScaledVector(_d, depth);
      },
    });
    p.x = _seg.start.x; p.y = _seg.start.y - RADIUS; p.z = _seg.start.z;
    const lift = _seg.start.y - y0;
    if (lift < -0.002 && this.vy > 0) this.vy = 0;       // bumped the head
    this.onGround = floor && this.vy <= 0.01;
    if (this.onGround) this.vy = 0;
    // Bleed off speed pushed into a wall while airborne, so jumps do not stick to it.
    if (!floor && this.vy > 0) { this.vel.x += (p.x - x0) * 2; this.vel.z += (p.z - z0) * 2; }
  }

  #stayInWorld(dt: number) {
    const { world, hud } = this.game;
    const { nav, bounds } = world;
    const p = this.pos, m = 2.5;
    p.x = clamp(p.x, bounds.min.x + m, bounds.max.x - m);
    p.z = clamp(p.z, bounds.min.z + m, bounds.max.z - m);

    const c = nav.index(p.x, p.z, p.y);
    const h = nav.heightAt(p.x, p.z, p.y);
    if (Number.isNaN(h) ? p.y < -8 : p.y < h - 1.2) { // slipped through a hole in the scan
      p.copy(this.safe);
      this.vy = 0;
      this.camY = p.y;
      return;
    }
    const inside = nav.playable(c);
    if (inside && this.onGround && Math.abs(p.y - h) < 0.4) this.safe.copy(p);

    // Rooftops and the woods cannot be reached by the horde, so they are not a refuge.
    const refuge = !this.game.mapOnly && !inside && nav.nearestOpen(p.x, p.z, 5, true, p.y) < 0;
    this.outside = refuge ? this.outside + dt : 0;
    hud.warn(this.outside > 0.5 ? `Get back to the condo${this.outside < 5 ? ` · ${Math.ceil(5 - this.outside)}` : ''}` : '');
    if (this.outside > 5 && !this.game.online) { this.outside -= 0.5; this.damage(6, null); } // online, the server does this
  }

  updateCamera(camera: THREE.PerspectiveCamera, dt: number) {
    // Smooth the bumpy photogrammetry floor without lagging behind falls.
    const gap = this.pos.y - this.camY;
    this.camY = Math.abs(gap) > 1 ? this.pos.y - Math.sign(gap) : lerp(this.camY, this.pos.y, damp(this.onGround ? 16 : 40, dt));
    this.eye.set(this.pos.x, this.camY + EYE, this.pos.z);

    const { scoped } = this.game.weapons;
    const wantTP = (this.thirdPerson && !scoped) || !this.alive;
    this.tp = lerp(this.tp, wantTP ? 1 : 0, damp(13, dt));
    if (Math.abs(this.tp - (wantTP ? 1 : 0)) < 0.004) this.tp = wantTP ? 1 : 0;

    this.recoil *= Math.exp(-dt * 11);
    this.shakeAmt *= Math.exp(-dt * 5);
    const t = this.game.time, sh = this.shakeAmt * 0.05;
    const bob = Math.min(1, this.gait / WALK) * (1 - this.aim * 0.8) * (1 - this.tp);
    camera.rotation.set(this.pitch + this.recoil * 0.035 + Math.sin(t * 47) * sh, this.yaw + Math.sin(t * 39 + 1) * sh, Math.sin(t * 43 + 2) * sh, 'YXZ');
    camera.position.copy(this.eye);
    camera.position.y += Math.abs(Math.sin(this.phase)) * 0.045 * bob - 0.02 * bob;

    if (this.tp > 0) {
      _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
      _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      _cam.set(0, TP.up, 0).addScaledVector(_right, TP.right).addScaledVector(_fwd, -lerp(TP.back, 1.55, this.aim));
      const want = _cam.length();
      _cam.multiplyScalar(1 / want);
      const hit = this.game.world.raycast(this.eye, _cam, want + 0.3);
      const free = hit ? Math.max(0.3, hit.distance - 0.3) : want;
      this.tpDist = free < this.tpDist ? free : lerp(this.tpDist, free, damp(7, dt));
      camera.position.addScaledVector(_cam, this.tpDist * this.tp);
    }
    this.rig.root.visible = this.tp * this.tpDist > 0.75;
    const { fov: wide } = this.game.settings, fov = lerp(wide, scoped ? SCOPE : wide * AIM_ZOOM, this.aim) + (this.sprinting ? 5 : 0);
    camera.fov = lerp(camera.fov, fov, damp(12, dt));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
