import * as THREE from 'three';
import { box, merge, sharedMaterial } from './lowpoly.js';

const BREAK = 12; // seconds between waves
const _a = new THREE.Vector3();

export class Waves {
  constructor(game) { this.game = game; this.reset(); }

  reset() { this.n = 0; this.phase = 'break'; this.timer = 4; this.queue = []; this.spawnT = 0; this.fieldReady = false; }

  get remaining() { return this.phase === 'fight' ? this.queue.length + this.game.horde.aliveCount : 0; }

  static roster(n) {
    const total = Math.round(6 + n * 3.2 + n ** 1.35 * 0.4);
    const bloaters = n < 3 ? 0 : Math.floor((n - 1) / 2) + (n % 5 === 0 ? 2 : 0);
    const runners = n < 2 ? 0 : Math.round(total * Math.min(0.45, 0.14 + n * 0.035));
    const list = [...Array(bloaters).fill('bloater'), ...Array(runners).fill('runner')];
    while (list.length < total) list.push('walker');
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[list[i], list[j]] = [list[j], list[i]]; }
    return list;
  }

  start() {
    this.n++;
    this.phase = 'fight';
    this.queue = Waves.roster(this.n);
    this.hpScale = 1 + (this.n - 1) * 0.07;
    this.maxAlive = Math.min(8 + this.n * 2, 28);
    this.spawnT = 0;
    this.game.hud.banner(`Wave ${this.n}`, { 1: 'Walkers: slow, and they claw up close', 2: 'Leapers: they crouch, then pounce', 3: 'Bloaters: dodge the acid, jump the slam' }[this.n]
      ?? (this.n % 5 === 0 ? 'Heavy horde' : `${this.queue.length} infected`));
    this.game.audio.wave(true);
  }

  skip() { if (this.phase === 'break') this.timer = Math.min(this.timer, 0.01); }

  update(dt) {
    const { horde, hud, player, weapons } = this.game;
    if (this.phase === 'break') {
      this.timer -= dt;
      if (this.timer <= 0) this.start();
      return;
    }
    this.spawnT -= dt;
    if (this.queue.length && this.spawnT <= 0 && horde.aliveCount < this.maxAlive) {
      const p = this.findSpawn();
      if (p) horde.spawn(this.queue.pop(), p.x, p.z, this.hpScale);
      this.spawnT = Math.max(0.35, 1.3 - this.n * 0.08);
    }
    if (!this.queue.length && horde.aliveCount === 0) {
      this.phase = 'break';
      this.timer = BREAK;
      player.heal(25);
      weapons.addAmmo('shotgun', 6);
      weapons.addAmmo('smg', 32);
      weapons.addAmmo('pistol', 16);
      this.game.score += this.n * 250;
      hud.banner(`Wave ${this.n} cleared`, '+25 health, 6 shells, 32 SMG rounds and 16 pistol rounds');
      this.game.audio.wave(false);
    }
  }

  /** A walkable spot at a fair walking distance, out of the player's sight if possible. */
  findSpawn() {
    const { world, player } = this.game, nav = world.nav;
    let fallback = null;
    for (let i = 0; i < 160; i++) {
      const c = nav.spawnCells[Math.floor(Math.random() * nav.spawnCells.length)];
      const x = nav.cellX(c), z = nav.cellZ(c);
      const straight = Math.hypot(x - player.pos.x, z - player.pos.z), path = nav.pathDistance(x, z);
      if (straight < 15 || path < 20 || path > 60) continue;
      _a.set(x, nav.ground[c] + 1.2, z);
      if (!world.hasLineOfSight(player.eye, _a)) return _a;
      if (!fallback && straight > 24) fallback = _a.clone();
      if (i > 70 && fallback) break;
    }
    return fallback;
  }
}

let ammoGeo, medGeo;
export class Pickups {
  constructor(game) {
    this.game = game;
    this.list = [];
    ammoGeo ??= merge([
      box(0.42, 0.24, 0.26, '#5d6b3c'), box(0.44, 0.05, 0.28, '#3c4628', { p: [0, 0.13, 0] }), box(0.12, 0.1, 0.27, '#e0b23c', { p: [0, 0, 0] }),
    ]);
    medGeo ??= merge([
      box(0.42, 0.28, 0.2, '#ece8de'), box(0.2, 0.06, 0.21, '#c62a22'), box(0.06, 0.2, 0.21, '#c62a22'), box(0.16, 0.05, 0.06, '#8b8779', { p: [0, 0.17, 0] }),
    ]);
  }

  drop(kind, x, z) {
    const m = new THREE.Mesh(kind === 'ammo' ? ammoGeo : medGeo, sharedMaterial);
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: kind === 'ammo' ? '#ffc247' : '#ff5a4d', transparent: true, opacity: 0.8, depthWrite: false }));
    m.castShadow = true;
    const y = this.game.world.nav.heightAt(x, z);
    halo.position.set(x, y + 0.12, z);
    m.position.set(x, y + 0.5, z);
    this.game.scene.add(m, halo);
    this.list.push({ kind, m, halo, y, t: 0 });
  }

  update(dt) {
    const { player, weapons, hud, audio } = this.game;
    this.list = this.list.filter((p) => {
      p.t += dt;
      p.m.rotation.y += dt * 1.8;
      p.m.position.y = p.y + 0.5 + Math.sin(p.t * 3) * 0.07;
      const blink = p.t > 25 && Math.sin(p.t * 14) > 0;
      p.m.visible = p.halo.visible = !blink;
      const near = player.alive && Math.hypot(player.pos.x - p.m.position.x, player.pos.z - p.m.position.z) < 1.15 && Math.abs(player.pos.y - p.y) < 1.8;
      if (near && !(p.kind === 'med' && player.hp >= player.maxHp)) {
        if (p.kind === 'med') { player.heal(35); hud.toast('+35 health'); }
        else { weapons.addAmmo('shotgun', 8); weapons.addAmmo('smg', 32); weapons.addAmmo('pistol', 16); hud.toast('+8 shells, +32 SMG rounds +16 pistol rounds'); }
        audio.pickup();
        p.t = 99;
      }
      if (p.t < 32) return true;
      p.m.removeFromParent(); p.halo.removeFromParent(); p.halo.geometry.dispose(); p.halo.material.dispose();
      return false;
    });
  }
  clear() { for (const p of this.list) { p.m.removeFromParent(); p.halo.removeFromParent(); } this.list = []; }
}
