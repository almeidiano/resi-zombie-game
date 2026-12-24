import * as THREE from 'three';
import type { Host } from './host.ts';
import type { ZombieType } from './types.ts';

const BREAK = 12; // seconds between waves
const BOSS_EVERY = 4, MOST_BOSSES = 16;
const _a = new THREE.Vector3();

export interface WaveStatus {
  /** The current wave, or the last one during a break. */
  n: number;
  phase: 'break' | 'fight' | 'over';
  /** Seconds until the phase ends, except in a fight. */
  timer: number;
  remaining: number;
}

export class Waves implements WaveStatus {
  host: Host;
  firstBreak: number;
  n = 0;
  phase: 'break' | 'fight' = 'break';
  timer = 0;
  queue: ZombieType[] = [];
  spawnT = 0;
  hpScale = 1;
  bossScale = 1;
  maxAlive = 0;
  pace = 1;

  /** @param firstBreak seconds before the first wave */
  constructor(host: Host, { firstBreak = 4 } = {}) { this.host = host; this.firstBreak = firstBreak; this.reset(); }

  reset() { this.n = 0; this.phase = 'break'; this.timer = this.firstBreak; this.queue = []; this.spawnT = 0; }

  get remaining() { return this.phase === 'fight' ? this.queue.length + this.host.horde.aliveCount : 0; }

  /** One boss on wave 4, then twice as many every fourth wave. */
  static bosses(n: number) { return n % BOSS_EVERY ? 0 : Math.min(2 ** (n / BOSS_EVERY - 1), MOST_BOSSES); }

  /** @param crowd how much bigger the wave gets for the number of players */
  static roster(n: number, crowd = 1): ZombieType[] {
    const bosses = Waves.bosses(n);
    const many = (type: ZombieType, count: number) => Array<ZombieType>(count).fill(type);
    if (bosses && n > BOSS_EVERY) return many('brute', bosses); // later bosses come alone
    const share = bosses ? crowd / 2 : crowd; // the first one brings half a horde
    const total = Math.round((6 + n * 3.2 + n ** 1.35 * 0.4) * share);
    const bloaters = n < 3 ? 0 : Math.round((Math.floor((n - 1) / 2) + (n % 5 === 0 ? 2 : 0)) * share);
    const runners = n < 2 ? 0 : Math.round(total * Math.min(0.45, 0.14 + n * 0.035));
    const flyers = n < 4 ? 0 : Math.round(Math.min(2 + Math.floor((n - 4) / 2), 8) * crowd);
    const list = [...many('bloater', bloaters), ...many('runner', runners), ...many('flyer', flyers)];
    while (list.length < total) list.push('walker');
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[list[i], list[j]] = [list[j], list[i]]; }
    return [...list, ...many('brute', bosses)]; // the last ones come out first
  }

  start() {
    const party = this.host.players.length;
    this.n++;
    this.phase = 'fight';
    this.queue = Waves.roster(this.n, 1 + (party - 1) * 0.5);
    this.hpScale = 1 + (this.n - 1) * 0.07;
    this.bossScale = 1 + (party - 1) * 0.6; // their number already grows with the waves
    this.maxAlive = Math.min(8 + this.n * 2 + (party - 1) * 3, party > 1 ? 48 : 28);
    this.pace = party ** 0.7;
    this.spawnT = 0;
    this.host.emit({ e: 'wave', n: this.n, count: this.queue.length, bosses: Waves.bosses(this.n) });
  }

  /** Single player only: the server has no message that leads here. */
  skip() { if (this.phase === 'break') this.timer = Math.min(this.timer, 0.01); }

  update(dt: number) {
    const { horde } = this.host;
    if (this.phase === 'break') {
      this.timer -= dt;
      if (this.timer <= 0) this.start();
      return;
    }
    this.spawnT -= dt;
    if (this.queue.length && this.spawnT <= 0 && horde.aliveCount < this.maxAlive) {
      const p = this.findSpawn();
      if (p) { const type = this.queue.pop()!; horde.spawn(type, p.x, p.z, type === 'brute' ? this.bossScale : this.hpScale); }
      this.spawnT = Math.max(0.35, 1.3 - this.n * 0.08) / this.pace;
    }
    if (!this.queue.length && horde.aliveCount === 0) {
      this.phase = 'break';
      this.timer = BREAK;
      this.host.emit({ e: 'clear', n: this.n });
      this.host.onWaveCleared(this.n);
    }
  }

  /** A walkable spot at a fair walking distance, out of every player's sight if possible. */
  findSpawn(): THREE.Vector3 | null {
    const { world, players } = this.host, nav = world.nav;
    const alive = players.filter((p) => p.alive);
    const watch = alive.length ? alive : players;
    let fallback: THREE.Vector3 | null = null;
    for (let i = 0; i < 160; i++) {
      const c = nav.spawnCells[Math.floor(Math.random() * nav.spawnCells.length)];
      const x = nav.cellX(c), z = nav.cellZ(c);
      const path = nav.pathDistance(x, z);
      if (path < 20 || path > 60) continue;
      const straight = Math.min(...watch.map((p) => Math.hypot(x - p.pos.x, z - p.pos.z)));
      if (straight < 15) continue;
      _a.set(x, nav.ground[c] + 1.2, z);
      if (!watch.some((p) => world.hasLineOfSight(p.eye, _a))) return _a;
      if (!fallback && straight > 24) fallback = _a.clone();
      if (i > 70 && fallback) break;
    }
    return fallback;
  }
}
