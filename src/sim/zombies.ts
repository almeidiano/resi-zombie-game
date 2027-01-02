import * as THREE from 'three';
import { BULL, onHorns } from './bull.ts';
import { SHELL } from './building.ts';
import { middleOf } from './doors.ts';
import type { Host, HostPlayer } from './host.ts';
import type { Hop, NavGrid, Wall } from './nav.ts';
import { TYPES, traits, type ZombieAction, type ZombieDef, type ZombieState, type ZombieType } from './types.ts';
import { VAULT, headPosition } from './pose.ts';
import { angleTo, clamp, lerp, rand, xyz, type Point } from './util.ts';

// Zombie behaviour without any rendering. The `host` it runs in is either the browser (single
// player) or a room on the server, see host.ts.

const GRAVITY = 16;
const HOVER = 3.5, RING = 7;          // harpy: height above the player, and distance it circles at
const LOW = 0.6;                      // harpy: height above the ground on the way to a player it cannot see
const CHEST = 0.9, WINGROOM = 0.55;   // harpy: middle of the body, and how close to a wall that may get
/** How a zombie climbs the wall of a building: metres per second at least and for each it walks, how far its middle is from the wall, and how far behind the parapet it stands up. */
const SCALE = { least: 0.5, more: 0.14, off: 0.42, over: 0.95 };
const INSET = 2;                      // bull: how far behind the walls of a building it aims
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
const a = new THREE.Vector3(), b = new THREE.Vector3(), move = new THREE.Vector3(), step = new THREE.Vector3();
/** How much a zombie's legs move for every metre, so that its feet do not slide. Beyond `BOUND` metres per second steps get longer instead of faster. */
const STRIDE: Partial<Record<ZombieType, number>> = { walker: 3.878, runner: 3.12, bloater: 4.488, brute: 2.6, bull: 1.33 }, BOUND = 7;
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
  tauntT = rand(3, 7);   // and until it may beat its chest
  side: number;          // which way round a harpy circles
  sideT = 0;
  pull = 0;              // how hard a swooping harpy is pulled up again, and for how long it swoops
  swoopT = 0;
  floor = 0;             // where the body of a harpy comes to rest
  siege = -1;            // number of the building a bull charges at, because its prey hides there
  ran = 0;               // how far a bull has charged, and whether something solid ended it
  crashed = false;
  prey: HostPlayer[] = []; // those on its horns
  wall: Wall | null = null; // the one it is climbing, or jumping off
  up = true;
  hop: Hop | null = null;   // the low wall it is getting over, from where to where
  from = new THREE.Vector3();
  to = new THREE.Vector3();
  door = -1;                // the front door it is beating at instead of a player
  mark: THREE.Vector3;   // where it was when it was last checked for being stuck

  constructor(host: Host, id: number, type: ZombieType, x: number, z: number, hpScale: number, y?: number) {
    this.host = host;
    this.id = id;
    this.type = type;
    this.def = TYPES[type];
    ({ size: this.size, speed: this.speed, look: this.look } = traits(id, type));
    this.pos = new THREE.Vector3(x, host.world.nav.heightAt(x, z, y), z);
    this.hp = this.maxHp = this.def.hp * hpScale;
    const target = this.pickTarget();
    this.yaw = target ? Math.atan2(target.pos.x - x, target.pos.z - z) : 0;
    this.side = id & 1 ? 1 : -1;
    this.mark = this.pos.clone();
    host.emit({ e: 'spawn', p: xyz(this.pos) });
    if (this.def.boss) host.emit({ e: 'roar', k: this.type, p: xyz(this.pos) });
  }

  get alive() { return this.state !== 'dead'; }
  /** The map as this one can walk it. */
  get nav() { return this.type === 'bull' ? this.host.world.wide : this.host.world.nav; }
  get health() { return Math.max(0, this.hp / this.maxHp); }
  set(state: ZombieAction) { this.state = state; this.t = 0; this.hitDone = false; this.hurtDone = false; this.door = -1; }

  /** The nearest player still standing; the current one gets some preference. */
  pickTarget(): HostPlayer | null {
    let best: HostPlayer | null = null, bd = Infinity;
    for (const p of this.host.players) {
      if (!p.alive) continue;
      const d = flat(p.pos, this.pos) * (p === this.target ? 0.8 : 1);
      if (d < bd) { bd = d; best = p; }
    }
    const { bait } = this.host.story;
    if (bait && this.type !== 'bull' && flat(bait.pos, this.pos) * 1.15 < bd) best = bait;
    this.target = best ?? this.target ?? this.host.players[0] ?? null;
    return this.target;
  }

  /** Returns true when this was the end of it. */
  damage(amount: number, head: boolean, dir: THREE.Vector3, power: number, point: Point, by?: HostPlayer) {
    if (!this.alive) return false;
    const { weight = 1 } = this.def, boss = !!this.def.boss;
    const quarter = Math.ceil(this.health * 4);
    this.hp -= amount * (head ? this.def.headMult : 1);
    this.slow = boss ? 0 : weight > 1 ? 0.06 : 0.22;
    if (this.state !== 'leap' && !boss) this.push.addScaledVector(dir, (weight > 1 ? 0.15 : 1) * power).setY(0);
    // Every quarter of a boss's health shakes ammunition loose, more from a tougher one: it may be all there is.
    if (boss && this.hp > 0 && Math.ceil(this.health * 4) < quarter) this.host.pickups.scatter(this, Array.from({ length: Math.max(2, Math.round(this.maxHp / 1000)) }, () => this.host.pickups.anyAmmo()));
    this.host.emit({ e: 'hit', z: this.id, k: this.type, h: head ? 1 : 0, p: xyz(point), d: xyz(dir), by: by?.id });
    if (this.hp > 0) return false;
    this.die(dir);
    return true;
  }

  die(dir: THREE.Vector3) {
    headPosition(this, this.host.time, a);
    this.letGo();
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
    const { host, nav } = this, { world, players } = host;
    this.t += dt;

    if (this.state === 'dead' && this.def.flies) {
      this.vel.y -= GRAVITY * dt;
      this.pos.y = Math.max(this.floor, this.pos.y + this.vel.y * dt);
      if (this.t > 3) this.floor -= dt * 0.5;
      return this.t < 5;
    }
    if (this.state === 'dead') {
      const below = nav.heightAt(this.pos.x, this.pos.z, this.pos.y);
      if (this.t < 3 && this.pos.y > below + 0.6) { this.vel.y -= GRAVITY * dt; this.pos.y = Math.max(below, this.pos.y + this.vel.y * dt); return true; } // shot off a wall
      this.pos.y = lerp(this.pos.y, below, Math.min(1, dt * 10)) - (this.t > 3 ? dt * 0.5 : 0);
      return this.t < 5;
    }

    this.think -= dt;
    const thinking = this.think < 0;
    if (thinking || !this.target?.alive) this.pickTarget();
    const player = this.target;
    if (!player) return true;

    const dx = player.pos.x - this.pos.x, dz = player.pos.z - this.pos.z, dy = player.pos.y - this.pos.y;
    const dist = Math.hypot(dx, dz);
    const beats = this.door >= 0 ? middleOf(this.door) : null, toPlayer = beats ? Math.atan2(beats[0] - this.pos.x, beats[2] - this.pos.z) : Math.atan2(dx, dz); // or to what it strikes at
    this.slow = Math.max(0, this.slow - dt);
    this.cooldown -= dt;
    this.throwT -= dt;
    this.tauntT -= dt;
    if (thinking) {
      this.think = 0.22 + Math.random() * 0.1;
      this.los = dist < 26 && !world.barred(this.pos, player.pos) && world.hasLineOfSight(a.copy(this.pos).setY(this.pos.y + (this.type === 'bull' ? 3 : 1.5)), player.eye);
    }
    this.groan -= dt;
    if (this.groan < 0) {
      this.groan = rand(4, 10);
      if (dist < 32) host.emit({ e: 'groan', k: this.type, p: xyz(this.pos) });
    }

    if (this.state === 'vault') { this.vault(dt, slowest); return true; }
    if (this.wall && this.state === 'chase') { this.scale(dt, slowest); return true; }

    if (this.type === 'bull' && this.state !== 'spawn' && this.state !== 'charge') this.trample(); // a charge takes them on its horns

    move.set(0, 0, 0);
    switch (this.state) {
      case 'spawn':
        if (this.t > 1.1) this.set('chase');
        break;

      case 'chase': {
        const next = player.alive && this.chooseAttack(player, dist, dy);
        if (next) { this.set(next); break; }
        if (!(this.los && (this.def.flies || dist < 2)) && this.jumps()) { this.vault(dt, slowest); return true; }
        if (this.def.flies) { if (!this.los) this.batter(); this.circle(dt, dx, dz, dist, slowest); this.unstick(dt, dist); break; }
        if (this.batter()) break;
        const way = this.type !== 'bull' && nav.wallAt(this.pos.x, this.pos.z, this.pos.y);
        if (way && !(this.los && dist < 5 && Math.abs(dy) < 1.5)) { this.wall = way.wall; this.up = way.up; this.vel.set(0, 0, 0); this.scale(dt, slowest); return true; }
        if (dist < 1.6 && this.los && Math.abs(dy) < 1.2) this.dir.set(dx / dist, 0, dz / dist);
        else if (!nav.steer(this.pos.x, this.pos.z, this.dir, this.pos.y)) this.dir.set(dx / (dist || 1), 0, dz / (dist || 1)).multiplyScalar(dist > 1 ? 1 : 0);
        const reach = this.def.radius + 0.75;
        if (dist > reach || !this.los || Math.abs(dy) > 1.6) { // or it would stop at the other side of a wall
          move.copy(this.dir).multiplyScalar(this.speed * (this.slow > 0 ? 0.35 : 1) * slowest);
          const ahead = Math.atan2(this.dir.x, this.dir.z);
          if (this.type === 'bull') move.multiplyScalar(Math.max(0.2, Math.cos(angleTo(this.yaw, ahead)))); // too long to walk sideways
          this.yaw = turn(this.yaw, ahead, dt * (this.type === 'bull' ? 3.5 : 7));
        } else this.yaw = turn(this.yaw, toPlayer, dt * 7);
        this.unstick(dt, dist);
        break;
      }

      case 'claw': // walker: 0.45s wind-up, then a two-handed swipe
        this.yaw = turn(this.yaw, toPlayer, dt * 5);
        if (this.t < 0.45 && !beats) move.set(dx, 0, dz).normalize().multiplyScalar(dist > 1 ? 1.4 : 0);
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
          host.emit({ e: 'shriek', p: xyz(this.pos), k: this.type });
          this.set('leap');
        }
        break;

      case 'leap': {
        this.vel.y -= GRAVITY * dt;
        if (nav.indoors(nav.index(this.pos.x, this.pos.z, this.pos.y))) this.bump(dt);
        const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
        const top = nav.topAt(nx, nz); // of a low wall, off which it bounds if it is not quite high enough
        if (this.pos.y > top - 0.6 && top > -Infinity) { this.pos.x = nx; this.pos.z = nz; this.pos.y = Math.max(this.pos.y, top); }
        else if (nav.canStand(nx, nz, this.pos.y)) { this.pos.x = nx; this.pos.z = nz; } else { this.vel.x = this.vel.z = 0; }
        this.pos.y += this.vel.y * dt;
        // Whoever is in the way takes the pounce, not only the one it was aimed at.
        const caught = !this.hitDone && players.find((p) => p.alive && flat(p.pos, this.pos) < 1.15 && Math.abs(p.pos.y - this.pos.y) < 1.5);
        if (caught && !world.barred(this.pos, caught.pos)) {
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

      case 'brace': { // bull: paws the ground while it turns to whoever it is after, or to the building they hide in
        const goal = this.siege < 0 ? player.pos : this.wallOf(this.siege, b);
        if (this.t < BULL.charge.aim) this.yaw = turn(this.yaw, Math.atan2(goal.x - this.pos.x, goal.z - this.pos.z), dt * 2.5);
        if (!this.hitDone) { this.hitDone = true; host.emit({ e: 'bellow', p: xyz(this.pos), b: this.siege }); }
        if (this.siege >= 0 && flat(goal, this.pos) < BULL.ram.runUp + INSET) {
          move.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
          const level = [0.5, 1].every((d) => { const x = this.pos.x + move.x * d, z = this.pos.z + move.z * d; return this.fits(x, z) && Math.abs(nav.heightAt(x, z, this.pos.y) - this.pos.y) < 0.4; });
          move.multiplyScalar(level ? 4 : 0); // not down a bank, which would then be in the way
        }
        if (this.t > BULL.charge.windup) { this.ran = 0; this.set('charge'); }
        break;
      }

      case 'charge':
        this.charge(dt, toPlayer);
        break;

      case 'stomp': // bull: rears up, kicks the air, and brings both hooves down
        if (this.t < 0.9) this.yaw = turn(this.yaw, toPlayer, dt * 1.5);
        a.copy(this.pos).addScaledVector(this.ahead(step), BULL.hooves);
        if (this.t > BULL.stomp.lands && !this.hitDone) { this.hitDone = true; host.emit({ e: 'stomp', p: xyz(a) }); }
        if (this.t > BULL.stomp.lands + host.strikeDelay && !this.hurtDone) {
          this.hurtDone = true;
          for (const p of players) {
            if (!p.alive || flat(p.pos, a) >= BULL.stomp.reach || Math.abs(p.pos.y - this.pos.y) >= 2.5 || !this.shaken(p) || nav.buildingAt(p.pos) >= 0) continue;
            p.damage(BULL.stomp.damage, a, 3);
            if (p.alive) host.horde.daze(p);
          }
        }
        if (this.t > BULL.stomp.lasts) { this.cooldown = 1.8; this.set('chase'); } // time to get away after being dazed
        break;

      case 'recover':
        if (this.type === 'bull') { this.stagger(); break; }
        if (this.t > 0.65) { this.cooldown = rand(1.2, 2.2); this.set('chase'); }
        break;

      case 'vomit': // bloater: lobbed acid that leaves a burning puddle
        this.yaw = turn(this.yaw, toPlayer, dt * 4);
        if (this.t > 0.85 && !this.hitDone) { this.hitDone = true; this.spit(player); }
        if (this.t > 1.5) { this.cooldown = rand(2.4, 3.8); this.set('chase'); }
        break;

      case 'poise': // harpy: hangs in the air with raised wings, then commits to a swoop
        this.yaw = turn(this.yaw, toPlayer, dt * 9);
        if (!this.hitDone) { this.hitDone = true; host.emit({ e: 'shriek', p: xyz(this.pos), k: this.type }); }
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
        if (caught && !world.barred(this.pos, caught.pos)) { this.hitDone = true; caught.damage(15, this.pos, 5); }
        if (!free || this.t > this.swoopT) { this.cooldown = rand(2.2, 3.6); this.set('chase'); }
        break;
      }

      case 'smash': // brute: the same with both fists
      case 'punch': { // brute: half a second to get away, or out of its front
        const free = this.t < 0.5;
        this.yaw = turn(this.yaw, toPlayer, dt * (free ? 5 : 0.5));
        if (free && dist > 1.7 && !beats) move.set(dx / dist, 0, dz / dist).multiplyScalar(2.5);
        if (!free && !this.hitDone) {
          this.hitDone = true;
          host.emit({ e: 'punch', p: xyz(a.set(this.pos.x + Math.sin(this.yaw) * 1.7, this.pos.y + 1, this.pos.z + Math.cos(this.yaw) * 1.7)), k: this.type, ...(this.state === 'smash' && { both: true }) });
        }
        if (this.t > 0.5 + host.strikeDelay && !this.hurtDone) {
          this.hurtDone = true;
          if (beats) host.doors.hit(this.door, this.type);
          else for (const p of players) {
            const d = flat(p.pos, this.pos), off = Math.abs(angleTo(this.yaw, Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z)));
            if (p.alive && !world.barred(this.pos, p.pos) && d < 3.1 && (off < 1.1 || d < 0.8) && Math.abs(p.pos.y - this.pos.y) < 2.6) p.damage(45, this.pos, 16, 7);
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

      case 'taunt': // brute: beats its chest and roars, but not while someone comes close
        this.yaw = turn(this.yaw, toPlayer, dt * 4);
        if (this.t > 1.9 && !this.hitDone) { this.hitDone = true; host.emit({ e: 'roar', k: this.type, p: xyz(this.pos) }); }
        if (this.t > 3.4 || dist < 6) { this.tauntT = rand(16, 26); this.set('chase'); }
        break;

      case 'slam': // bloater: shock wave, can be jumped over
        this.yaw = turn(this.yaw, toPlayer, dt * 2);
        if (this.t > 0.85 && !this.hitDone) {
          this.hitDone = true;
          host.emit({ e: 'slam', p: xyz(this.pos) });
        }
        if (this.t > 0.85 + host.strikeDelay && !this.hurtDone) {
          this.hurtDone = true;
          if (beats) host.doors.hit(this.door, this.type);
          else for (const p of players) {
            if (!p.alive || flat(p.pos, this.pos) >= 4.4 || Math.abs(p.pos.y - this.pos.y) >= 2 || world.barred(this.pos, p.pos)) continue;
            if (this.shaken(p)) p.damage(30, this.pos, 11);
          }
        }
        if (this.t > 1.6) { this.cooldown = 1; this.set('chase'); }
        break;
    }

    const airborne = this.def.flies && this.state !== 'spawn';
    if (airborne) { if (this.state !== 'swoop') this.fly(dt, move, player); }
    else if (this.state !== 'leap' && this.state !== 'charge') this.walk(dt, move, nav);
    this.gait = lerp(this.gait, move.length(), Math.min(1, dt * 8));
    this.phase += airborne ? dt * 10 : dt * (STRIDE[this.type] ?? 4.71) * (Math.min(this.gait, BOUND) + Math.max(0, this.gait - BOUND) * 0.4); // wings never rest
    return true;
  }

  chooseAttack(player: HostPlayer, dist: number, dy: number): ZombieAction | false | null {
    if (this.type === 'bull') return this.chooseBull(player, dist, dy);
    const { nav } = this.host.world, tight = nav.indoors(nav.index(this.pos.x, this.pos.z, this.pos.y));
    if (tight && !this.los) return null; // the player may be next door, or on the stairs overhead
    if (this.type === 'brute') {
      if (dist < 2.7 && Math.abs(dy) < 2.4) return this.cooldown <= 0 && (Math.random() < 0.5 ? 'smash' : 'punch'); // tall enough to reach the top of a car
      if (this.tauntT <= 0 && dist > 9 && this.los) return 'taunt';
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

  /** Does a tremor in the ground reach them, or are they in the air? */
  shaken(p: HostPlayer) { return p.onGround || p.pos.y - this.nav.heightAt(p.pos.x, p.pos.z, p.pos.y) <= 0.45; }

  /** Which way it looks. */
  ahead(out: THREE.Vector3) { return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }

  /** A bull charges from about ten metres and stomps up close. Whoever is in a building brings that down on themselves. */
  chooseBull(player: HostPlayer, dist: number, dy: number): ZombieAction | false {
    this.siege = this.nav.buildingAt(player.pos);
    if (this.cooldown > 0) return false;
    if (this.siege >= 0) return this.canRam(this.siege) && 'brace';
    if (flat(player.pos, a.copy(this.pos).addScaledVector(this.ahead(step), BULL.hooves)) < BULL.stomp.from && Math.abs(dy) < 2.5) return 'stomp';
    const { from, least } = BULL.charge;
    return dist > least && dist < from && this.los && Math.abs(dy) < 3 && this.freeWay(player.pos, dist - BULL.horns) && 'brace';
  }

  /** The nearest part of a building, a little behind its walls so that it is never aimed at past a corner. */
  wallOf(building: number, out: THREE.Vector3) {
    const H = this.nav.houses[building], [u, v] = H.toLocal(this.pos.x, this.pos.z), w = SHELL.hw - INSET, l = SHELL.hl - INSET;
    return out.fromArray(H.toWorld(clamp(u, -w, w), 0, clamp(v, -l, l))).setY(this.pos.y);
  }

  /** Can it stand there, and get away again? Between two walls there may be ground that leads nowhere. */
  fits(x: number, z: number) {
    const { nav } = this, c = nav.index(x, z, this.pos.y);
    return nav.canStand(x, z, this.pos.y) && (!!nav.blocked[c] || nav.playable(c));
  }

  /** Is there room for a bull all the way to `length` metres in the direction of a point? */
  freeWay(to: Point, length: number) {
    const d = flat(to, this.pos) || 1, x = (to.x - this.pos.x) / d, z = (to.z - this.pos.z) / d;
    for (let s = 0.5; s < length; s += 0.5) for (const side of [-0.75, 0, 0.75]) if (!this.nav.canStand(this.pos.x + x * s + z * side, this.pos.z + z * s - x * side, this.pos.y)) return false;
    return true;
  }

  /** Close enough to a building to charge at it, and nothing else in between? Where it can get no closer it charges anyway. */
  canRam(building: number) {
    const wall = this.wallOf(building, b), d = flat(wall, this.pos), { nav } = this;
    if (nav.pathDistance(this.pos.x, this.pos.z) < 1) return true;
    if (d > BULL.ram.from + INSET) return false;
    for (let s = 0; s < d; s += 0.5) {
      const x = lerp(this.pos.x, wall.x, s / d), z = lerp(this.pos.z, wall.z, s / d);
      if (!nav.canStand(x, z, this.pos.y)) return nav.atHouse(x, z) === nav.houses[building];
    }
    return true;
  }

  /** Right under it is no place to hide from its blows. */
  trample() {
    const { host, nav } = this, { back, front, half, high, damage, every, knock } = BULL.under, fwd = this.ahead(step), { trod } = host.horde;
    for (const p of host.players) {
      const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, dy = p.pos.y - this.pos.y, along = dx * fwd.x + dz * fwd.z;
      if (!p.alive || p.held >= 0 || along < -back || along > front || Math.abs(dx * fwd.z - dz * fwd.x) > half || dy < -1.5 || dy > high || nav.buildingAt(p.pos) >= 0 || host.time < (trod.get(p) ?? 0)) continue;
      trod.set(p, host.time + every);
      host.emit({ e: 'punch', p: xyz(p.pos) });
      p.damage(damage, this.pos, knock);
    }
  }

  /** Runs straight on, over whoever is in the way, and takes them along on its horns until it stops. */
  charge(dt: number, toPlayer: number) {
    const { nav } = this, { speed, turn: bend, half, far, damage } = BULL.charge;
    if (this.siege < 0) this.yaw = turn(this.yaw, toPlayer, dt * bend);
    const fwd = this.ahead(step), pace = speed * Math.min(1, 0.3 + this.t * 3);
    this.crashed = false;
    for (let left = pace * dt; left > 0 && !this.crashed; left -= 0.25) {
      const d = Math.min(left, 0.25), x = this.pos.x + fwd.x * d, z = this.pos.z + fwd.z * d;
      if (!this.fits(x, z) || !nav.canStand(x + fwd.x * BULL.horns, z + fwd.z * BULL.horns, this.pos.y)) this.crashed = true;
      else { this.pos.x = x; this.pos.z = z; this.ran += d; }
    }
    this.pos.y += clamp(nav.heightAt(this.pos.x, this.pos.z, this.pos.y) - this.pos.y, -12 * dt, 9 * dt);
    move.copy(fwd).multiplyScalar(pace); // for its legs
    for (const p of this.host.players) {
      const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, front = dx * fwd.x + dz * fwd.z;
      if (!p.alive || p.held >= 0 || front < 0 || front > BULL.horns + 1 || Math.abs(dx * fwd.z - dz * fwd.x) > half || Math.abs(p.pos.y - this.pos.y) > 3 || nav.buildingAt(p.pos) >= 0) continue;
      p.damage(damage, this.pos);
      if (p.alive) { p.seize(this.id); this.prey.push(p); }
    }
    for (const p of this.prey) if (p.alive && p.held === this.id) onHorns(this, nav, p.pos);
    if (!this.crashed && this.ran < far) return;

    this.letGo();
    onHorns(this, nav, a);
    const H = nav.houses[this.siege], hit = !!H && flat(this.wallOf(this.siege, b), a) < INSET + 3;
    if (hit) this.host.emit({ e: 'ram', p: xyz(a), b: this.siege });
    else { this.siege = -1; if (this.crashed) this.host.emit({ e: 'punch', p: xyz(a) }); }
    this.set('recover');
  }

  /** Throws off whoever is on its horns. */
  letGo() {
    for (const p of this.prey) if (p.held === this.id) {
      p.release();
      p.damage(BULL.charge.drop, this.pos, 9, 5);
    }
    this.prey = [];
  }

  /** After a charge a bull slides on for a moment, or reels back from what it ran into. */
  stagger() {
    const { nav, host, siege } = this;
    this.ahead(move).multiplyScalar(this.crashed ? (this.t < 0.7 ? -3 : 0) : BULL.charge.speed * Math.max(0, 1 - this.t / 0.4));
    if (siege >= 0 && this.t >= host.strikeDelay && !this.hurtDone) { // on every storey
      this.hurtDone = true;
      for (const p of host.players) if (p.alive && nav.buildingAt(p.pos) === siege) p.damage(BULL.ram.damage, this.pos);
    }
    if (this.t > 1.3) { this.cooldown = siege >= 0 ? 0.4 : 0.9; this.siege = -1; this.stuck = 0; this.mark.copy(this.pos); this.set('chase'); }
  }

  /** Beats at the shut door or gate that is in its way, if there is one right here. @returns whether it stays where it is */
  batter() {
    const { nav, pos } = this, ahead = this.type === 'bull' ? null : nav.doorAhead(pos.x, pos.z, pos.y, this.type === 'brute' || this.type === 'bloater' ? 4 : 2);
    if (!ahead) return false;
    const [x, , z] = middleOf(ahead.door);
    this.yaw = turn(this.yaw, Math.atan2(x - pos.x, z - pos.z), 0.15);
    this.stuck = 0; this.mark.copy(pos);
    if (this.cooldown > 0) return true;
    if (this.type === 'flyer') { this.cooldown = 1; this.host.emit({ e: 'swipe', p: xyz(pos) }); this.host.doors.hit(ahead.door, this.type); return true; }
    this.set(this.type === 'walker' ? 'claw' : this.type === 'runner' ? 'scratch' : this.type === 'bloater' ? 'slam' : 'punch');
    this.door = ahead.door;
    return true;
  }

  strike(at: number, inReach: boolean, dmg: number, knock: number) {
    if (this.t >= at && !this.hitDone) {
      this.hitDone = true;
      this.host.emit({ e: 'swipe', p: xyz(this.pos) });
    }
    if (this.t >= at + this.host.strikeDelay && !this.hurtDone) {
      this.hurtDone = true;
      if (this.door >= 0) this.host.doors.hit(this.door, this.type);
      else if (inReach && this.target && !this.host.world.barred(this.pos, this.target.pos)) this.target.damage(dmg, this.pos, knock);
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
        if (world.barred(this.pos, step.copy(this.pos).addScaledVector(v, dt))) break;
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

  /** Whether it begins to get over a low wall here. Only one at a time in the same place. */
  jumps() {
    const { nav, pos } = this, hop = nav.ledgeAt(pos.x, pos.z, pos.y);
    if (!hop || this.host.horde.list.some((o) => o !== this && o.state === 'vault' && flat(o.pos, pos) < 0.8)) return false;
    const { x, z, nx, nz, over } = hop, out = (pos.x - x) * nx + (pos.z - z) * nz, behind = (nav.cellX(over) - x) * nx + (nav.cellZ(over) - z) * nz;
    this.hop = hop;
    this.from.copy(pos);
    this.to.set(pos.x + nx * (behind - out), 0, pos.z + nz * (behind - out));
    if (!nav.canStand(this.to.x, this.to.z, pos.y)) this.to.set(nav.cellX(over), 0, nav.cellZ(over));
    this.to.y = nav.heightAt(this.to.x, this.to.z, pos.y);
    this.vel.set(0, 0, 0); this.push.set(0, 0, 0);
    this.climb = false;
    this.set('vault');
    return true;
  }
  /** Over a low wall, each in its own way. `t` also says how far the pose is, so whoever is hit is slower in both. */
  vault(dt: number, hurry: number) {
    const { from, to, pos, type } = this, { lasts, lift } = VAULT[type], { nx, nz } = this.hop!;
    this.t += dt * ((this.slow > 0 ? 0.35 : 1) * hurry - 1); // update() has added dt
    const s = Math.min(1, this.t / lasts), ease = (p: number, q: number) => { const k = clamp((s - p) / (q - p), 0, 1); return k * k * (3 - 2 * k); };
    const along = type === 'runner' || type === 'flyer' ? ease(0, 1) : 0.3 * ease(0, 0.28) + 0.42 * ease(0.3, 0.68) + 0.28 * ease(0.68, 1);
    pos.lerpVectors(from, to, along);
    pos.y += lift * ease(0.12, 0.42) * (1 - ease(0.6, 0.9));
    this.yaw = turn(this.yaw, Math.atan2(-nx, -nz), dt * 9);
    this.gait = lerp(this.gait, type === 'flyer' ? this.speed : 0, Math.min(1, dt * 8));
    if (type === 'flyer') this.phase += dt * 14;
    this.stuck = 0; this.mark.copy(pos);
    if (s < 1) return;
    this.hop = null;
    this.set('chase');
  }

  /** Slowly up the wall of a building and over the parapet, or with a leap down from its roof. */
  scale(dt: number, hurry: number) {
    const wall = this.wall!, { x, z, nx, nz, edge } = wall, { nav, pos } = this, slow = (this.slow > 0 ? 0.35 : 1) * hurry;
    const out = (pos.x - x) * nx + (pos.z - z) * nz, along = (x - pos.x) * -nz + (z - pos.z) * nx; // how far it is in front of the wall, and beside the place to climb
    const go = (to: number, speed: number) => {
      const d = to - out, l = Math.hypot(d, along), k = Math.min(1, (speed * slow * dt) / (l || 1));
      pos.x += (nx * d - nz * along) * k; pos.z += (nz * d + nx * along) * k;
      return l < 0.12;
    };
    this.stuck = 0; this.mark.copy(pos);
    this.yaw = turn(this.yaw, Math.atan2(this.up ? -nx : nx, this.up ? -nz : nz), dt * 6);
    this.climb = false;
    const { speed } = this, climbs = SCALE.least + SCALE.more * Math.min(4, speed) / (this.def.weight ?? 1);
    if (!this.up) { // onto the parapet, and off it: from there on it falls as it walks
      const top = nav.ground[wall.top];
      if (out < -0.7) pos.y = top; else pos.y = Math.min(edge, pos.y + dt * 3);
      if (go(0.6, 2.2) || out > 0.45) { this.wall = null; this.vel.set(0, 0, 0); this.set('recover'); }
      this.climb = pos.y > top + 0.1;
    } else if (pos.y < edge - 0.02 && out > 0) {
      const foot = nav.heightAt(pos.x, pos.z), low = pos.y < foot + 0.4;
      if (low && nav.dist[wall.top] > nav.dist[wall.foot]) { this.wall = null; return; } // whoever was up there has come down
      if (low && !go(SCALE.off, speed)) pos.y = Math.max(pos.y - 6 * dt, Math.min(pos.y + 6 * dt, foot));
      else if (this.host.horde.list.some((o) => o !== this && o.wall === wall && o.up && o.alive && o.pos.y > pos.y && o.pos.y < pos.y + 1.7 && flat(o.pos, pos) < 1)) this.climb = !low; // hangs on below the next one
      else { this.climb = true; pos.y = Math.min(edge, pos.y + climbs * slow * dt); this.phase += climbs * slow * dt * 5; }
    } else { // over the parapet
      const there = go(-SCALE.over, 1.3);
      this.climb = out > -0.4;
      pos.y = out > -0.4 ? edge : Math.max(nav.ground[wall.top], pos.y - 4 * dt);
      if (there) { this.wall = null; this.climb = false; pos.y = nav.ground[wall.top]; this.vel.set(0, 0, 0); }
    }
    this.gait = lerp(this.gait, this.climb ? 0.8 : 1.5, Math.min(1, dt * 8));
    if (!this.climb) this.phase += dt * 6;
  }

  /** Zombies that are wedged, or left far behind, come back somewhere useful. */
  unstick(dt: number, dist: number) {
    this.stuck += dt;
    if (this.stuck < 5) return;
    const { nav } = this.host.world;
    const lost = !(this.def.flies && this.los) && dist > 4 && this.mark.distanceTo(this.pos) < 0.7;
    const way = nav.pathDistance(this.pos.x, this.pos.z, this.pos.y), far = !this.los && way > 75;
    this.stuck = 0;
    this.mark.copy(this.pos);
    if (!lost && !far) return;
    const p = this.host.waves.findSpawn();
    if (!p || (!lost && nav.pathDistance(p.x, p.z) > way - 10)) return; // the way to someone high up is long from everywhere
    this.pos.set(p.x, nav.heightAt(p.x, p.z), p.z);
    this.set('spawn');
  }
}

export type { Zombie };

/** Too fast to be held up by others. */
const DASHES = new Set<ZombieAction>(['leap', 'swoop', 'charge', 'vault']);

export class Horde {
  host: Host;
  list: Zombie[] = [];
  byId = new Map<number, Zombie>();
  nextId = Math.floor(Math.random() * 60000);
  fieldT = 0;            // seconds until the way of the bulls is worked out anew
  steady = new WeakMap<HostPlayer, number>(); // until when a player cannot be dazed
  trod = new WeakMap<HostPlayer, number>();   // until when a player under a bull is not kicked again
  frozen = false;        // see freeze()

  constructor(host: Host) { this.host = host; }

  /** Those alive stand still in whatever they were doing, and let go of whoever they carry. Only the sandbox does this. */
  freeze(on: boolean) {
    this.frozen = on;
    if (on) for (const p of this.host.players) p.release();
  }

  /** Several bulls would otherwise take turns, and whoever was dazed once would never get away. */
  daze(p: HostPlayer) {
    const { time } = this.host, { daze, rest } = BULL.stomp;
    if (time < (this.steady.get(p) ?? 0)) return;
    this.steady.set(p, time + daze + rest);
    p.daze(daze);
  }
  get aliveCount() { let n = 0; for (const z of this.list) if (z.alive) n++; return n; }
  get(id: number) { return this.byId.get(id); }

  /** @param y indoors, a height on the storey that is meant */
  spawn(type: ZombieType, x: number, z: number, hpScale: number, y?: number) {
    this.nextId = (this.nextId + 1) & 0xffff; // ids travel as 16 bits
    const zombie = new Zombie(this.host, this.nextId, type, x, z, hpScale, y);
    if (type === 'bull') this.fieldT = 0;
    this.list.push(zombie);
    this.byId.set(zombie.id, zombie);
    return zombie;
  }

  update(dt: number) {
    const L = this.list, { world, players } = this.host, { nav } = world, high = ({ pos: { x, y, z } }: { pos: Point }) => nav.onTop(nav.index(x, z, y));
    nav.roofs = players.some((p) => p.alive && high(p)) || L.some((z) => z.wall || high(z));
    this.fieldT -= dt;
    if (this.fieldT <= 0) {
      this.fieldT = 0.5;
      const alive = players.filter((p) => p.alive), ways = L.filter((z) => z.type === 'bull' && z.alive).map((z) => world.wide.pathDistance(z.pos.x, z.pos.z));
      // Not much further than the bulls are, as the whole map takes a while. One without a way there makes it the whole map.
      if (alive.length && ways.length) world.wide.updateField(alive.map((p) => p.pos), Math.max(...ways) + 40);
    }
    const shift = (z: Zombie, x: number, k: number) => {
      const nx = z.pos.x + x, nz = z.pos.z + k;
      if (z.nav.canStep(z.pos, nx, nz)) { z.pos.x = nx; z.pos.z = nz; }
    };
    // Personal space, so a crowd surrounds the player instead of stacking up.
    for (let i = 0; i < L.length && !this.frozen; i++) {
      const p = L[i];
      if (!p.alive || p.wall || DASHES.has(p.state)) continue;
      for (let j = i + 1; j < L.length; j++) {
        const q = L[j];
        if (!q.alive || q.wall || DASHES.has(q.state) || p.def.flies !== q.def.flies) continue;
        const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, r = p.def.radius + q.def.radius + 0.12, d = Math.hypot(dx, dz);
        if (d >= r || d < 1e-4) continue;
        const f = ((r - d) / d) * Math.min(0.5, dt * 14); // the lighter one gives way
        const wp = p.def.weight ?? 1, wq = q.def.weight ?? 1, share = wq / (wp + wq);
        shift(p, -dx * f * share, -dz * f * share);
        shift(q, dx * f * (1 - share), dz * f * (1 - share));
      }
    }
    const { waves } = this.host, hurry = waves.phase === 'fight' && waves.remaining <= 3 ? 1.3 : 1; // the last few come running, except bosses
    this.list = L.filter((z) => {
      if (this.frozen && z.alive && z.state !== 'spawn') { z.push.set(0, 0, 0); return true; } // out of the ground first, or there would be nothing to see
      if (z.update(dt, z.def.boss ? 1 : hurry)) return true;
      this.byId.delete(z.id);
      return false;
    });
  }

  /** Takes one away, without a trace. */
  dismiss(z: Zombie) { this.list = this.list.filter((o) => o !== z); this.byId.delete(z.id); }

  clear() { this.list = []; this.byId.clear(); this.steady = new WeakMap(); this.trod = new WeakMap(); this.frozen = false; }
}
