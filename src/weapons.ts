import * as THREE from 'three';
import { makeArm, makeGun, makeGunSet, type GunSet } from './guns.ts';
import type { Game, Input } from './main.ts';
import { CHAMBER, CYCLE, at, handle, type Hands } from './reload.ts';
import { GRENADE, ORDER, WEAPONS, castShot, fireShot, suppliesOf, type HitTest, type Pellet, type Shot, type SupplyKind, type WeaponKind } from './sim/weapons.ts';
import type { Triple } from './sim/util.ts';
import { BLOOD } from './events.ts';

/** Where a gun is held, seen from the eye: at the hip, and while aiming. */
const HIP: Record<WeaponKind, Triple> = {
  pistol: [0.2, -0.2, -0.42], shotgun: [0.19, -0.2, -0.36], smg: [0.19, -0.2, -0.38], sniper: [0.19, -0.21, -0.34],
};
const SIGHT: Record<WeaponKind, Triple> = { pistol: [0, -0.104, -0.4], shotgun: [0, -0.1, -0.3], smg: [0, -0.137, -0.42], sniper: [0, -0.125, -0.3] };

/** How far from there a gun is held up, and turned, to be reloaded or cycled. */
const WORK: Record<WeaponKind, { p: Triple; r: Triple }> = {
  pistol: { p: [-0.08, 0.1, -0.16], r: [0.3, 0.85, -0.3] }, shotgun: { p: [-0.05, 0.08, -0.06], r: [0.3, 0.3, -0.5] },
  smg: { p: [-0.08, 0.1, -0.08], r: [0.3, 0.35, -0.45] }, sniper: { p: [-0.1, 0.06, -0.2], r: [0.18, 0.25, -0.25] },
};

const _o = new THREE.Vector3(), _dir = new THREE.Vector3(), _base = new THREE.Vector3(), _aim = new THREE.Vector3(),
  _muzzle = new THREE.Vector3(), _p = new THREE.Vector3();
const lerp = THREE.MathUtils.lerp;

type Ammo = Record<WeaponKind, { mag: number; reserve: number }>;
const fullLoad = () => Object.fromEntries(ORDER.map((k) => [k, { mag: WEAPONS[k].loaded, reserve: WEAPONS[k].reserve }])) as Ammo;

export class Weapons {
  game: Game;
  view = new THREE.Group();
  /** The guns in first person, and the ones in the character's hands. */
  fp = {} as GunSet;
  hands = {} as Record<WeaponKind, Hands>;
  tp: GunSet;

  ammo = fullLoad();
  grenades = 0;
  current: WeaponKind = 'pistol';
  cool = 0;       // seconds until the next shot
  tossCool = 0;   // seconds until the next throw
  reloading = 0;  // seconds left of reloading
  stage = 0;      // 0 to 1 through the reload, kept after it for the hands to come back from
  work = 0;       // 0 to 1, how far the gun is held up for a reload
  rack = 1;       // 0 to 1 through pumping or working the bolt
  bloom = 0;      // extra spread from firing
  raise = 0;      // 0 to 1 while a gun is drawn
  kick = 0;
  flashT = 0;
  swayX = 0;
  swayY = 0;
  run = 0;        // 0 to 1, how far the gun is lowered for a sprint
  latch = false;  // the trigger has to be released before the next shot

  constructor(game: Game) {
    this.game = game;
    // Built small and close to the eye: it looks the same, but does not poke through walls.
    this.view.scale.setScalar(0.35);
    game.camera.add(this.view);
    this.tp = makeGunSet(game.player.gunMount);
    for (const k of ORDER) {
      const g = makeGun(k);
      const right = makeArm(), left = makeArm();
      g.add(right, left);
      if (k === 'pistol') right.scale.setScalar(0.95);
      this.hands[k] = { left, right };
      this.view.add(g);
      this.fp[k] = g;
    }
  }

  reset() {
    this.ammo = fullLoad();
    this.grenades = 0; this.tossCool = 0;
    this.current = 'pistol';
    this.cool = 0; this.reloading = 0; this.bloom = 0; this.raise = 0; this.kick = 0; this.flashT = 0; this.work = 0; this.rack = 1; this.swayX = this.swayY = 0;
    this.latch = false;
  }

  get def() { return WEAPONS[this.current]; }
  /** Looking through a telescopic sight. */
  get scoped() { const p = this.game.player; return !!this.def.scope && this.reloading <= 0 && this.raise >= 1 && p.alive && this.game.input.aim; }
  get spread() {
    const p = this.game.player, d = this.def;
    const move = Math.min(1, p.gait / 5) * 0.014 + (p.onGround ? 0 : 0.03);
    return (d.spread + this.bloom + (d.pellets > 1 ? move * 0.4 : move)) * lerp(1, d.pellets > 1 ? 0.75 : d.scope ? 0.01 : 0.35, p.aim);
  }

  select(k: WeaponKind) {
    if (k === this.current || !WEAPONS[k]) return;
    this.current = k;
    this.reloading = this.work = 0;
    this.rack = 1;
    this.raise = 0;
    this.cool = 0.25;
    this.latch = true;
    this.game.audio.click(0, 1500, 0.12);
  }
  cycle(n: number) { this.select(ORDER[(ORDER.indexOf(this.current) + n + ORDER.length) % ORDER.length]); }

  reload() {
    const a = this.ammo[this.current], d = this.def;
    if (this.reloading > 0 || a.mag >= d.mag || a.reserve <= 0) return;
    this.reloading = d.reload;
    this.game.audio.reload(this.current);
  }

  resupply(kind: SupplyKind) {
    for (const [k, n] of suppliesOf(kind)) this.addAmmo(k, n);
    if (kind === 'wave') this.addGrenades(GRENADE.wave);
  }
  addGrenades(n: number) { this.grenades = Math.min(GRENADE.max, this.grenades + n); }
  /** At least a starting load, as the server grants after a respawn. */
  restock() {
    for (const k of ORDER) {
      const a = this.ammo[k], short = WEAPONS[k].loaded + WEAPONS[k].reserve - a.mag - a.reserve;
      if (short > 0) a.reserve += short;
    }
    this.reloading = 0;
  }
  addAmmo(k: WeaponKind, n: number) { const a = this.ammo[k]; a.reserve = Math.min(WEAPONS[k].max, a.reserve + n); }

  /** Throws a grenade where the player looks. */
  toss() {
    const { game } = this, { player, camera } = game;
    if (!player.alive || this.tossCool > 0) return;
    if (this.grenades <= 0) { game.audio.click(0, 2600); game.hud.toast('No grenades'); return; }
    this.grenades--;
    this.tossCool = GRENADE.rate;
    this.raise = Math.min(this.raise, 0.35); // the gun drops while the other hand throws
    this.cool = Math.max(this.cool, 0.3);
    _dir.set(0, 0, -1).applyQuaternion(camera.quaternion);
    if (game.online) game.online.toss(player.eye, _dir);
    else game.grenades.toss(player, player.eye, _dir);
    game.audio.toss();
  }

  update(dt: number, input: Input) {
    this.tossCool -= dt;
    const d = this.def, a = this.ammo[this.current], p = this.game.player;
    this.cool -= dt;
    this.raise = Math.min(1, this.raise + dt * 4.5);
    this.bloom *= Math.exp(-dt * 7);
    this.kick *= Math.exp(-dt * 13);
    this.flashT -= dt;
    this.rack = Math.min(1, this.rack + dt / d.rate);

    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        if (d.shells) {
          a.mag++; a.reserve--;
          if (a.mag < d.mag && a.reserve > 0) { this.reloading = d.reload; this.game.audio.reload(this.current); }
          else { this.reloading = 0; this.rack = CHAMBER; this.game.audio.cycle(this.current, CHAMBER); }
        } else {
          const n = Math.min(d.mag - a.mag, a.reserve);
          a.mag += n; a.reserve -= n;
          this.reloading = 0;
        }
      }
    }
    if (!input.fire) this.latch = false;
    if (p.alive && input.fire && this.cool <= 0 && (d.auto || !this.latch)) {
      if (a.mag > 0 && (this.reloading <= 0 || d.shells)) {
        this.reloading = 0;
        this.latch = true;
        this.fire();
      } else if (a.mag <= 0 && this.reloading <= 0) {
        if (a.reserve > 0) this.reload();
        else if (!this.latch) { this.game.audio.click(0, 2600); this.game.hud.toast('Out of ammo'); }
        this.latch = true;
      }
    }
    this.#pose(dt);
  }

  fire() {
    const { game } = this, { camera, player, world, zombieView, fx, audio } = game;
    const d = this.def;
    this.ammo[this.current].mag--;
    this.cool = d.rate;
    this.rack = 0;
    game.stats.shots++;

    // Aim along the crosshair, then shoot from the character towards that point. In third
    // person this ignores whatever lies between the camera and the character's back.
    _dir.set(0, 0, -1).applyQuaternion(camera.quaternion);
    _o.copy(camera.position);
    const skip = Math.max(0, _p.subVectors(player.eye, _o).dot(_dir));
    _o.addScaledVector(_dir, skip);
    const wall = world.raycast(_o, _dir, d.range);
    const flesh = zombieView.hitTest(_o, _dir, wall ? wall.distance : d.range);
    _aim.copy(_o).addScaledVector(_dir, flesh ? flesh.dist : wall ? wall.distance : d.range);
    _o.copy(player.eye);
    _base.subVectors(_aim, _o).normalize();
    if (_base.dot(_dir) < 0.5) _base.copy(_dir); // target closer than the shoulder

    const gun = player.tp > 0.5 ? this.tp[this.current] : this.fp[this.current];
    gun.userData.muzzle.getWorldPosition(_muzzle);

    const shot: Shot = { weapon: this.current, origin: _o, dir: _base, spread: this.spread, seed: Math.floor(Math.random() * 2 ** 32) };
    const hitTest: HitTest = (o, dir, far) => zombieView.hitTest(o, dir, far);
    const draw = ({ i, dir, end, hit, wall }: Pellet) => {
      if (i % 2 === 0) fx.tracer(_muzzle, end);
      if (hit && game.online) { // the blow counts once the server says so, but should be felt now
        fx.burst(end, { n: hit.head ? 9 : 5, color: BLOOD[hit.type], speed: 2.6, size: 0.055, dir });
        zombieView.flash(hit.id);
      } else if (!hit && wall) fx.burst(end, { n: d.pellets > 1 ? 2 : 4, color: '#cdbf9f', speed: 1.8, size: 0.04, life: 0.45 });
    };
    if (game.online) {
      castShot(shot, world, hitTest, draw);
      game.online.shoot(shot);
    } else {
      const result = fireShot(shot, world, hitTest, game.horde, player, draw);
      if (result) {
        game.stats.hits++;
        for (const { zombie, head } of result.kills) game.onKill(zombie, head);
        this.landed(result.head, result.kills.length > 0);
      }
    }

    fx.muzzleFlash(_muzzle, d.pellets > 1 ? 1.7 : 1);
    this.flashT = 0.045;
    this.bloom = Math.min(0.045, this.bloom + d.bloom);
    this.kick = Math.min(2.4, this.kick + d.kick);
    player.recoil += d.kick;
    player.pitch = Math.min(1.45, player.pitch + d.kick * 0.007);
    player.yaw += (Math.random() - 0.5) * d.kick * 0.008;
    audio.shot(this.current);
  }

  /** Feedback for a shot that hit. */
  landed(head: boolean, kill: boolean) {
    this.game.hud.hitmarker(head, kill);
    this.game.audio.hit(head);
  }

  #pose(dt: number) {
    const p = this.game.player, k = this.current, d = this.def;
    this.view.visible = p.tp < 0.4 && p.alive && !(this.scoped && p.aim > 0.8);
    for (const n of ORDER) { this.fp[n].visible = n === k; this.tp[n].visible = n === k; }
    if (this.reloading > 0) this.stage = 1 - this.reloading / d.reload;
    this.work = THREE.MathUtils.clamp(this.work + (this.reloading > 0 ? dt : -dt) * 6, 0, 1);
    const work = THREE.MathUtils.smoothstep(this.work, 0, 1), held = Math.max(work, at(CYCLE[k]?.tilt, this.rack) * 0.5);
    const g = this.fp[k], aim = p.aim * (1 - work);
    const bob = Math.min(1, p.gait / 5) * (1 - aim * 0.85);
    const [hx, hy, hz] = HIP[k], [sx, sy, sz] = SIGHT[k], { p: [wx, wy, wz], r: [rx, ry, rz] } = WORK[k];
    const run = p.sprinting && this.reloading <= 0 ? 1 : 0;
    this.run = lerp(this.run, run, 1 - Math.exp(-dt * 10));

    const up = held * (1 - aim), lift = 1 - this.raise;
    g.position.set(
      lerp(hx, sx, aim) + wx * up + Math.sin(p.phase) * 0.012 * bob - this.run * 0.05 + this.swayX,
      lerp(hy, sy, aim) + wy * up - Math.abs(Math.cos(p.phase)) * 0.014 * bob - lift * lift * 0.35 - this.run * 0.05 + this.swayY + (p.onGround ? 0 : 0.012),
      lerp(hz, sz, aim) + wz * up + this.kick * 0.045,
    );
    g.rotation.set(this.kick * 0.075 + rx * up - lift * 0.8 - this.run * 0.3, this.run * 0.65 + ry * up, rz * up + this.run * 0.15);
    this.swayX *= Math.exp(-dt * 9); this.swayY *= Math.exp(-dt * 9);

    const state = { reload: this.stage, cycle: this.rack, work, loaded: this.ammo[k].mag > 0 };
    for (const gun of [g, this.tp[k]]) {
      handle(gun, k, state, gun === g ? this.hands[k] : undefined);
      if (k === 'pistol') gun.userData.slide.position.z = Math.max(gun.userData.slide.position.z, Math.min(0.045, this.kick * 0.09));
      const star = gun.userData.star;
      star.visible = this.flashT > 0;
      if (star.visible) { star.rotation.z = Math.random() * 3; star.scale.setScalar((d.pellets > 1 ? 1.6 : 1) * (0.8 + Math.random() * 0.5)); }
    }
  }

  sway(dx: number, dy: number) {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00012, -0.03, 0.03);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00012, -0.03, 0.03);
  }
}
