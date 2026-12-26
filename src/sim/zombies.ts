import * as THREE from 'three';
import type { Host, HostPlayer } from './host.ts';
import type { NavGrid } from './nav.ts';
import { TYPES, traits, type ZombieAction, type ZombieDef, type ZombieState, type ZombieType } from './types.ts';
import { headPosition } from './pose.ts';
import { anyAmmo } from './pickups.ts';
import { angleTo, clamp, lerp, rand, xyz, type Point } from './util.ts';

// Zombie behaviour without any rendering. The `host` it runs in is either the browser (single
// player) or a room on the server, see host.ts.

const GRAVITY = 16;
const HOVER = 3.5, RING = 7;          // harpy: height above the player, and distance it circles at
const LOW = 0.6;                      // harpy: height above the ground on the way to a player it cannot see
const CHEST = 0.9, WINGROOM = 0.55;   // harpy: middle of the body, and how close to a wall that may get
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3(), b = new THREE.Vector3(), move = new THREE.Vector3(), step = new THREE.Vector3();
const turn = (from: number, to: number, max: number) => from + clamp(angleTo(from, to), -max, max);
const flat = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.z - q.z);

class Zombie implements ZombieState {
  host: Host;
  id: number;
  type: ZombieType;
  def: ZombieDef;
  size: number;
  speed: number;
  look: number;
  pos: THREE.Vector3;
  vel = new THREE.Vector3();
  push = new THREE.Vector3();
  dir = new THREE.Vector3();
  hp: number;
  maxHp: number;
  target: HostPlayer | null = null;
  state: ZombieAction = 'spawn';
  t = 0;
  hitDone = false;   // the blow of this state has been struck
  hurtDone = false;  // and has hurt whoever was in its way
  yaw: number;
  phase = Math.random() * 6;
  gait = 0;
  slow = 0;
  cooldown = rand(0.3, 1.2);
  think = Math.random() * 0.25;
  groan = rand(1, 6);
  los = false;
  stuck = 0;
  fall = 1;
  climb = false;
  throwT = rand(1.5, 3); // seconds until a brute may throw again
  side: number;          // which way round a harpy circles
  sideT = 0;
  pull = 0;              // how hard a swooping harpy is pulled up again, and for how long it swoops
  swoopT = 0;
  floor = 0;             // where the body of a harpy comes to rest
  mark: THREE.Vector3;   // where it was when it was last checked for being stuck

  constructor(host: Host, id: number, type: ZombieType, x: number, z: number, hpScale: number) {
    this.host = host;
    this.id = id;
    this.type = type;
    this.def = TYPES[type];
    ({ size: this.size, speed: this.speed, look: this.look } = traits(id, type));
    this.pos = new THREE.Vector3(x, host.world.nav.heightAt(x, z), z);
    this.hp = this.maxHp = this.def.hp * hpScale;
    const target = this.pickTarget();
    this.yaw = target ? Math.atan2(target.pos.x - x, target.pos.z - z) : 0;
    this.side = id & 1 ? 1 : -1;
    this.mark = this.pos.clone();
    host.emit({ e: 'spawn', p: xyz(this.pos) });
    if (type === 'brute') host.emit({ e: 'roar', p: xyz(this.pos) });
  }

  get alive() { return this.state !== 'dead'; }
  get health() { return Math.max(0, this.hp / this.maxHp); }
  set(state: ZombieAction) { this.state = state; this.t = 0; this.hitDone = false; this.hurtDone = false; }

  /** The nearest player still standing; the current one gets some preference. */
  pickTarget(): HostPlayer | null {
    let best: HostPlayer | null = null, bd = Infinity;
    for (const p of this.host.players) {
      if (!p.alive) continue;
      const d = flat(p.pos, this.pos) * (p === this.target ? 0.8 : 1);
      if (d < bd) { bd = d; best = p; }
    }
    this.target = best ?? this.target ?? this.host.players[0] ?? null;
    return this.target;
  }

  /** Returns true when this was the end of it. */
  damage(amount: number, head: boolean, dir: THREE.Vector3, power: number, point: Point, by?: HostPlayer) {
    if (!this.alive) return false;
    const { weight = 1 } = this.def, boss = this.type === 'brute';
    const quarter = Math.ceil(this.health * 4);
    this.hp -= amount * (head ? this.def.headMult : 1);
    this.slow = boss ? 0 : weight > 1 ? 0.06 : 0.22;
    if (this.state !== 'leap' && !boss) this.push.addScaledVector(dir, (weight > 1 ? 0.15 : 1) * power).setY(0);
    // Every quarter of a boss's health shakes ammunition loose, more from a tougher one: it may be all there is.
    if (boss && this.hp > 0 && Math.ceil(this.health * 4) < quarter) this.host.pickups.scatter(this, Array.from({ length: Math.max(2, Math.round(this.maxHp / 1000)) }, anyAmmo));
    this.host.emit({ e: 'hit', z: this.id, k: this.type, h: head ? 1 : 0, p: xyz(point), d: xyz(dir), by: by?.id });
    if (this.hp > 0) return false;
    this.die(dir);
    return true;
  }

  die(dir: THREE.Vector3) {
    headPosition(this, this.host.time, a);
    this.set('dead');
    if (this.def.flies) { // it drops onto whatever is below, which can be a roof
      this.vel.set(0, 0, 0);
      const below = this.host.world.raycast(b.copy(this.pos).setY(this.pos.y + CHEST), DOWN, 60);
      this.floor = Math.max(this.host.world.nav.heightAt(this.pos.x, this.pos.z, this.pos.y), below ? below.point.y : -Infinity);
    }
    this.fall = Math.sign(Math.sin(this.yaw) * dir.x + Math.cos(this.yaw) * dir.z) || 1; // shot from behind: falls forward
    this.host.emit({ e: 'die', z: this.id, k: this.type, p: xyz(this.pos), at: xyz(a) });
    if (this.type === 'bloater') this.host.acid.puddle(this.pos, 1.7, 4);
  }

  /** Returns false once the body may be removed. */
  update(dt: number, slowest: number) {
    const { host } = this, { world, players } = host;
    const nav = world.nav;
    this.t += dt;

    if (this.state === 'dead' && this.def.flies) {
      this.vel.y -= GRAVITY * dt;
      this.pos.y = Math.max(this.floor, this.pos.y + this.vel.y * dt);
      if (this.t > 3) this.floor -= dt * 0.5;
      return this.t < 5;
    }
    if (this.state === 'dead') {
      this.pos.y = lerp(this.pos.y, nav.heightAt(this.pos.x, this.pos.z, this.pos.y), Math.min(1, dt * 10)) - (this.t > 3 ? dt * 0.5 : 0);
      return this.t < 5;
    }

    this.think -= dt;
    const thinking = this.think < 0;
    if (thinking || !this.target?.alive) this.pickTarget();
    const player = this.target;
    if (!player) return true;

    const dx = player.pos.x - this.pos.x, dz = player.pos.z - this.pos.z, dy = player.pos.y - this.pos.y;
    const dist = Math.hypot(dx, dz);
    const toPlayer = Math.atan2(dx, dz);
    this.slow = Math.max(0, this.slow - dt);
    this.cooldown -= dt;
    this.throwT -= dt;
    if (thinking) {
      this.think = 0.22 + Math.random() * 0.1;
      this.los = dist < 26 && world.hasLineOfSight(a.copy(this.pos).setY(this.pos.y + 1.5), player.eye);
    }
    this.groan -= dt;
    if (this.groan < 0) {
      this.groan = rand(4, 10);
      if (dist < 32) host.emit({ e: 'groan', k: this.type, p: xyz(this.pos) });
    }

    move.set(0, 0, 0);
    switch (this.state) {
      case 'spawn':
        if (this.t > 1.1) this.set('chase');
        break;

      case 'chase': {
        const next = player.alive && this.chooseAttack(dist, dy);
        if (next) { this.set(next); break; }
        if (this.def.flies) { this.circle(dt, dx, dz, dist, slowest); this.unstick(dt, dist); break; }
        if (dist < 1.6 && this.los && Math.abs(dy) < 1.2) this.dir.set(dx / dist, 0, dz / dist);
        else if (!nav.steer(this.pos.x, this.pos.z, this.dir, this.pos.y)) this.dir.set(dx / (dist || 1), 0, dz / (dist || 1)).multiplyScalar(dist > 1 ? 1 : 0);
        const reach = this.def.radius + 0.75;
        if (dist > reach || Math.abs(dy) > 1.6) {
          move.copy(this.dir).multiplyScalar(this.speed * (this.slow > 0 ? 0.35 : 1) * slowest);
          this.yaw = turn(this.yaw, Math.atan2(this.dir.x, this.dir.z), dt * 7);
        } else this.yaw = turn(this.yaw, toPlayer, dt * 7);
        this.unstick(dt, dist);
        break;
      }

      case 'claw': // walker: 0.45s wind-up, then a two-handed swipe
        this.yaw = turn(this.yaw, toPlayer, dt * 5);
        if (this.t < 0.45) move.set(dx, 0, dz).normalize().multiplyScalar(dist > 1 ? 1.4 : 0);
        this.strike(0.45, dist < 1.95 && Math.abs(dy) < 1.7, 12, 2);
        if (this.t > 0.95) { this.cooldown = 0.35; this.set('chase'); }
        break;

      case 'scratch': // leaper caught too close to pounce
        this.yaw = turn(this.yaw, toPlayer, dt * 8);
        this.strike(0.25, dist < 1.8 && Math.abs(dy) < 1.7, 7, 1);
        if (this.t > 0.55) { this.cooldown = 0.45; this.set('chase'); }
        break;

      case 'crouch': // leaper: telegraph, then commit to where the player is heading
        this.yaw = turn(this.yaw, toPlayer, dt * 9);
        if (this.t > 0.42) {
          const T = clamp(dist / 11, 0.38, 0.75);
          const tx = dx + player.vel.x * T * 0.6, tz = dz + player.vel.z * T * 0.6;
          this.vel.set(tx / T, (clamp(dy, -3, 2.5) + 0.5 * GRAVITY * T * T) / T, tz / T);
          this.yaw = Math.atan2(tx, tz);
          host.emit({ e: 'shriek', p: xyz(this.pos) });
          this.set('leap');
        }
        break;

      case 'leap': {
        this.vel.y -= GRAVITY * dt;
        if (nav.indoors(nav.index(this.pos.x, this.pos.z, this.pos.y))) this.bump(dt);
        const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
        if (nav.canStand(nx, nz, this.pos.y)) { this.pos.x = nx; this.pos.z = nz; } else { this.vel.x = this.vel.z = 0; }
        this.pos.y += this.vel.y * dt;
        // Whoever is in the way takes the pounce, not only the one it was aimed at.
        const caught = !this.hitDone && players.find((p) => p.alive && flat(p.pos, this.pos) < 1.15 && Math.abs(p.pos.y - this.pos.y) < 1.5);
        if (caught) {
          this.hitDone = true;
          caught.damage(19, this.pos, 6);
          this.vel.x *= 0.2; this.vel.z *= 0.2;
        }
        const h = nav.heightAt(this.pos.x, this.pos.z, this.pos.y);
        if (this.t > 0.15 && this.pos.y <= h) {
          this.pos.y = h;
          this.vel.set(0, 0, 0);
          this.set('recover');
        }
        break;
      }

      case 'recover':
        if (this.t > 0.65) { this.cooldown = rand(1.2, 2.2); this.set('chase'); }
        break;

      case 'vomit': // bloater: lobbed acid that leaves a burning puddle
        this.yaw = turn(this.yaw, toPlayer, dt * 4);
        if (this.t > 0.85 && !this.hitDone) { this.hitDone = true; this.spit(player); }
        if (this.t > 1.5) { this.cooldown = rand(2.4, 3.8); this.set('chase'); }
        break;

      case 'poise': // harpy: hangs in the air with raised wings, then commits to a swoop
        this.yaw = turn(this.yaw, toPlayer, dt * 9);
        if (!this.hitDone) { this.hitDone = true; host.emit({ e: 'shriek', p: xyz(this.pos) }); }
        if (this.t > 0.6) {
          const T = clamp(dist / 12, 0.45, 1), h = this.pos.y - player.pos.y - 0.25;
          const tx = dx + player.vel.x * T * 0.5, tz = dz + player.vel.z * T * 0.5;
          // Lowest exactly where the player should be after T seconds, then up again.
          this.vel.set(tx / T, (-2 * h) / T, tz / T);
          this.pull = (2 * h) / (T * T);
          this.swoopT = T * 1.55;
          this.yaw = Math.atan2(tx, tz);
          host.emit({ e: 'swipe', p: xyz(this.pos) });
          this.set('swoop');
        }
        break;

      case 'swoop': {
        this.vel.y += this.pull * dt;
        const free = this.glide(a.copy(this.vel), dt);
        const caught = !this.hitDone && players.find((p) => p.alive && flat(p.pos, this.pos) < 1.15 && Math.abs(p.pos.y - this.pos.y) < 1.5);
        if (caught) { this.hitDone = true; caught.damage(15, this.pos, 5); }
        if (!free || this.t > this.swoopT) { this.cooldown = rand(2.2, 3.6); this.set('chase'); }
        break;
      }

      case 'punch': { // brute: half a second to get away, or out of its front
        const free = this.t < 0.5;
        this.yaw = turn(this.yaw, toPlayer, dt * (free ? 5 : 0.5));
        if (free && dist > 1.7) move.set(dx / dist, 0, dz / dist).multiplyScalar(2.5);
        if (!free && !this.hitDone) {
          this.hitDone = true;
          host.emit({ e: 'punch', p: xyz(a.set(this.pos.x + Math.sin(this.yaw) * 1.7, this.pos.y + 1, this.pos.z + Math.cos(this.yaw) * 1.7)) });
        }
        if (this.t > 0.5 + host.strikeDelay && !this.hurtDone) {
          this.hurtDone = true;
          for (const p of players) {
            const d = flat(p.pos, this.pos), off = Math.abs(angleTo(this.yaw, Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z)));
            if (p.alive && d < 3.1 && (off < 1.1 || d < 0.8) && Math.abs(p.pos.y - this.pos.y) < 2.6) p.damage(45, this.pos, 16, 7);
          }
        }
        if (this.t > 1.15) { this.cooldown = rand(0.8, 1.4); this.set('chase'); }
        break;
      }

      case 'throw': // brute: tears a rock out of the ground, lifts it, lets go after a second
        this.yaw = turn(this.yaw, toPlayer, dt * (this.t < 1 ? 5 : 1));
        if (this.t > 1 && !this.hitDone) { this.hitDone = true; this.hurl(player); }
        if (this.t > 1.5) { this.throwT = rand(4, 7); this.set('chase'); }
        break;

      case 'slam': // bloater: shock wave, can be jumped over
        this.yaw = turn(this.yaw, toPlayer, dt * 2);
        if (this.t > 0.85 && !this.hitDone) {
          this.hitDone = true;
          host.emit({ e: 'slam', p: xyz(this.pos) });
        }
        if (this.t > 0.85 + host.strikeDelay && !this.hurtDone) {
          this.hurtDone = true;
          for (const p of players) {
            if (!p.alive || flat(p.pos, this.pos) >= 4.4 || Math.abs(p.pos.y - this.pos.y) >= 2) continue;
            const airborne = p.pos.y - nav.heightAt(p.pos.x, p.pos.z, p.pos.y) > 0.45 && !p.onGround;
            if (!airborne) p.damage(30, this.pos, 11);
          }
        }
        if (this.t > 1.6) { this.cooldown = 1; this.set('chase'); }
        break;
    }

    const airborne = this.def.flies && this.state !== 'spawn';
    if (airborne) { if (this.state !== 'swoop') this.fly(dt, move, player); }
    else if (this.state !== 'leap') this.walk(dt, move, nav);
    this.gait = lerp(this.gait, move.length(), Math.min(1, dt * 8));
    this.phase += airborne ? dt * 10 : dt * (this.type === 'runner' ? 2.0 : this.type === 'brute' ? 1.5 : 2.7) * this.gait; // wings never rest
    return true;
  }

  chooseAttack(dist: number, dy: number): ZombieAction | false | null {
    const { nav } = this.host.world, tight = nav.indoors(nav.index(this.pos.x, this.pos.z, this.pos.y));
    if (tight && !this.los) return null; // the player may be next door, or on the stairs overhead
    if (this.type === 'brute') {
      if (dist < 2.7 && Math.abs(dy) < 2.4) return this.cooldown <= 0 && 'punch'; // tall enough to reach the top of a car
      return this.throwT <= 0 && dist > 5 && this.los && 'throw';
    }
    if (this.cooldown > 0) return null;
    const level = Math.abs(dy) < 1.7;
    if (this.type === 'walker') return dist < 1.6 && level && 'claw';
    if (this.type === 'runner') {
      if (dist < 1.7 && level) return 'scratch';
      return dist > 3 && dist < 8.5 && this.los && Math.abs(dy) < 3 && 'crouch';
    }
    if (this.type === 'flyer') {
      const high = dy < -HOVER * 0.6 || this.t > (tight ? 2 : 5); // under a tree or a roof there may be no room to climb
      return high && (tight || dist > 3) && dist < 13 && this.los && 'poise';
    }
    if (dist < 3.1 && level) return 'slam';
    return dist > 4.5 && dist < 24 && this.los && 'vomit';
  }

  strike(at: number, inReach: boolean, dmg: number, knock: number) {
    if (this.t >= at && !this.hitDone) {
      this.hitDone = true;
      this.host.emit({ e: 'swipe', p: xyz(this.pos) });
    }
    if (this.t >= at + this.host.strikeDelay && !this.hurtDone) {
      this.hurtDone = true;
      if (inReach) this.target?.damage(dmg, this.pos, knock);
    }
  }

  spit(player: HostPlayer) {
    headPosition(this, this.host.time, a);
    a.x += Math.sin(this.yaw) * 0.35; a.z += Math.cos(this.yaw) * 0.35;
    const g = 13, d = flat(player.pos, a), T = clamp(d / 13, 0.45, 1.6);
    const tx = player.pos.x + player.vel.x * T * 0.55, tz = player.pos.z + player.vel.z * T * 0.55;
    b.set((tx - a.x) / T, (player.pos.y + 0.5 - a.y + 0.5 * g * T * T) / T, (tz - a.z) / T);
    this.host.acid.lob(a, b, g);
  }

  hurl(player: HostPlayer) {
    const { world, rocks } = this.host, fx = Math.sin(this.yaw) * 0.9, fz = Math.cos(this.yaw) * 0.9;
    a.set(this.pos.x + fx, this.pos.y + 2.9, this.pos.z + fz);
    if (!world.hasLineOfSight(b.copy(this.pos).setY(this.pos.y + 1.5), a)) a.y = this.pos.y + 1.6; // under a tree
    const g = 9, T = clamp(flat(player.pos, a) / 19, 0.35, 1.6);
    const tx = player.pos.x + player.vel.x * T * 0.6, tz = player.pos.z + player.vel.z * T * 0.6;
    b.set((tx - a.x) / T, (player.pos.y + 1 - a.y + 0.5 * g * T * T) / T, (tz - a.z) / T);
    rocks.throw(a, b, g);
  }

  /** Harpy: round and round a player it sees; along the walkable way to one it does not. */
  circle(dt: number, dx: number, dz: number, dist: number, hurry: number) {
    const speed = this.speed * (this.slow > 0 ? 0.35 : 1) * hurry, d = dist || 1;
    if (this.los) {
      const inward = clamp((dist - RING) / 2.5, -1, 1), round = Math.sqrt(1 - inward * inward) * this.side;
      this.dir.set((dx * inward - dz * round) / d, 0, (dz * inward + dx * round) / d);
      this.yaw = turn(this.yaw, Math.atan2(dx, dz), dt * 7);
    } else {
      if (!this.host.world.nav.steer(this.pos.x, this.pos.z, this.dir, this.pos.y)) this.dir.set(dx / d, 0, dz / d);
      this.yaw = turn(this.yaw, Math.atan2(this.dir.x, this.dir.z), dt * 7);
    }
    move.copy(this.dir).multiplyScalar(speed);
  }

  fly(dt: number, m: THREE.Vector3, player: HostPlayer) {
    const { nav } = this.host.world;
    this.push.multiplyScalar(Math.exp(-dt * 5));
    this.sideT -= dt;
    const v = a.set(m.x + this.push.x, 0, m.z + this.push.z);
    const ground = nav.heightAt(this.pos.x, this.pos.z, this.pos.y);
    let height = player.pos.y + HOVER;
    if (!this.los) {
      height = ground;
      for (const s of [0.7, 1.4]) { // rise in time for the next ledge or car
        const x = this.pos.x + this.dir.x * s, z = this.pos.z + this.dir.z * s;
        if (nav.canStand(x, z, ground)) height = Math.max(height, nav.heightAt(x, z, ground));
      }
      height += LOW;
    }
    v.y = clamp((Math.max(height, ground + LOW) - this.pos.y) * 2.5, -4, 4);
    // Close to the ground the walkable grid already keeps clear of walls.
    if (!this.los && this.pos.y - ground < 2 * LOW + 0.2 && nav.canStand(this.pos.x, this.pos.z, this.pos.y)) {
      nav.slide(this.pos, v.x * dt, v.z * dt);
      this.pos.y = Math.max(this.pos.y + v.y * dt, nav.heightAt(this.pos.x, this.pos.z, this.pos.y) + 0.1);
    } else if (!this.glide(v, dt) && this.sideT < 0) { this.side = -this.side; this.sideT = 1.5; }
  }

  /** Moves through the air by v (which it changes), sliding along walls. False when something was in the way. */
  glide(v: THREE.Vector3, dt: number) {
    const { world } = this.host;
    for (let tries = 0; tries < 3; tries++) {
      const speed = v.length();
      if (speed < 1e-3) break;
      const hit = world.raycast(b.copy(this.pos).setY(this.pos.y + CHEST), step.copy(v).divideScalar(speed), speed * dt + WINGROOM);
      if (!hit) {
        if (world.nav.index(this.pos.x + v.x * dt, this.pos.z + v.z * dt) < 0) break; // the edge of the map
        this.pos.addScaledVector(v, dt);
        this.pos.y = Math.max(this.pos.y, world.nav.heightAt(this.pos.x, this.pos.z, this.pos.y) + 0.1);
        return tries === 0;
      }
      const { normal } = hit.face!;
      v.addScaledVector(normal, -v.dot(normal));
    }
    return false;
  }

  /** A leap indoors ends at the ceiling and at walls: the grid only knows what stands on the floor. */
  bump(dt: number) {
    const { world } = this.host, { vel } = this;
    b.copy(this.pos).setY(this.pos.y + 1.3); // its head
    if (vel.y > 0 && world.raycast(b, UP, 0.2 + vel.y * dt)) vel.y = 0;
    const speed = vel.length();
    if (speed > 0 && world.raycast(b, step.copy(vel).divideScalar(speed), speed * dt + 0.2)) vel.set(0, Math.min(0, vel.y), 0);
  }

  walk(dt: number, m: THREE.Vector3, nav: NavGrid) {
    this.push.multiplyScalar(Math.exp(-dt * 7));
    const vx = m.x + this.push.x, vz = m.z + this.push.z;
    const h0 = nav.heightAt(this.pos.x, this.pos.z, this.pos.y);
    const climbing = h0 - this.pos.y > 0.35; // finish hauling the body up before moving on
    const k = climbing ? 0.25 : 1;
    const mx = vx * dt * k, mz = vz * dt * k;
    if (!nav.slide(this.pos, mx, mz) && !nav.canStand(this.pos.x, this.pos.z, this.pos.y)) { this.pos.x += mx; this.pos.z += mz; } // walk out of a wall
    const h = nav.heightAt(this.pos.x, this.pos.z, this.pos.y);
    if (h > this.pos.y) this.pos.y = Math.min(h, this.pos.y + dt * (h - this.pos.y > 0.35 ? 2.6 : 7));
    else { this.vel.y = Math.min(0, this.vel.y) - GRAVITY * dt; this.pos.y += this.vel.y * dt; if (this.pos.y <= h) { this.pos.y = h; this.vel.y = 0; } }
    this.climb = climbing;
  }

  /** Zombies that are wedged, or left far behind, come back somewhere useful. */
  unstick(dt: number, dist: number) {
    this.stuck += dt;
    if (this.stuck < 5) return;
    const { nav } = this.host.world;
    const lost = !(this.def.flies && this.los) && dist > 4 && this.mark.distanceTo(this.pos) < 0.7;
    const far = !this.los && nav.pathDistance(this.pos.x, this.pos.z, this.pos.y) > 75;
    this.stuck = 0;
    this.mark.copy(this.pos);
    if (!lost && !far) return;
    const p = this.host.waves.findSpawn();
    if (!p) return;
    this.pos.set(p.x, nav.heightAt(p.x, p.z), p.z);
    this.set('spawn');
  }
}

export type { Zombie };

export class Horde {
  host: Host;
  list: Zombie[] = [];
  byId = new Map<number, Zombie>();
  nextId = Math.floor(Math.random() * 60000);

  constructor(host: Host) { this.host = host; }
  get aliveCount() { let n = 0; for (const z of this.list) if (z.alive) n++; return n; }
  get(id: number) { return this.byId.get(id); }

  spawn(type: ZombieType, x: number, z: number, hpScale: number) {
    this.nextId = (this.nextId + 1) & 0xffff; // ids travel as 16 bits
    const zombie = new Zombie(this.host, this.nextId, type, x, z, hpScale);
    this.list.push(zombie);
    this.byId.set(zombie.id, zombie);
    return zombie;
  }

  update(dt: number) {
    const L = this.list, nav = this.host.world.nav;
    const shift = (z: Zombie, x: number, k: number) => {
      const nx = z.pos.x + x, nz = z.pos.z + k;
      if (nav.canWalk(nx, nz, z.pos.y)) { z.pos.x = nx; z.pos.z = nz; }
    };
    // Personal space, so a crowd surrounds the player instead of stacking up.
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      if (!p.alive || p.state === 'leap' || p.state === 'swoop') continue;
      for (let j = i + 1; j < L.length; j++) {
        const q = L[j];
        if (!q.alive || q.state === 'leap' || q.state === 'swoop' || p.def.flies !== q.def.flies) continue;
        const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, r = p.def.radius + q.def.radius + 0.12, d = Math.hypot(dx, dz);
        if (d >= r || d < 1e-4) continue;
        const f = ((r - d) / d) * Math.min(0.5, dt * 14); // the lighter one gives way
        const wp = p.def.weight ?? 1, wq = q.def.weight ?? 1, share = wq / (wp + wq);
        shift(p, -dx * f * share, -dz * f * share);
        shift(q, dx * f * (1 - share), dz * f * (1 - share));
      }
    }
    const hurry = this.host.waves.remaining <= 3 ? 1.3 : 1; // the last few come running, except bosses
    this.list = L.filter((z) => {
      if (z.update(dt, z.type === 'brute' ? 1 : hurry)) return true;
      this.byId.delete(z.id);
      return false;
    });
  }

  clear() { this.list = []; this.byId.clear(); }
}
