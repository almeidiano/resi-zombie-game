import * as THREE from 'three';
import type { GameModeType } from '../core/types';
import type { Environment } from '../world/Environment';
import { Zombie } from '../entities/Zombie';
import type { Player } from '../entities/Player';
import type { AnimationSystem } from '../systems/AnimationSystem';

export interface ModeHudInfo {
  line: string;
  secondary?: string;
}

export abstract class GameMode {
  abstract readonly type: GameModeType;
  abstract readonly label: string;

  protected elapsed = 0;
  protected kills = 0;

  abstract update(
    dt: number,
    player: Player,
    zombies: Zombie[],
    env: Environment,
    anim: AnimationSystem,
    scene: THREE.Scene,
    maxZombies: number,
  ): void;

  abstract getHudInfo(): ModeHudInfo;

  onKill(): void {
    this.kills += 1;
  }

  getKills(): number {
    return this.kills;
  }

  getElapsed(): number {
    return this.elapsed;
  }

  tickTime(dt: number): void {
    this.elapsed += dt;
  }

  abstract getRound(): number;

  reset(): void {
    this.elapsed = 0;
    this.kills = 0;
  }
}

function cleanupDead(zombies: Zombie[], anim: AnimationSystem, scene: THREE.Scene): void {
  for (let i = zombies.length - 1; i >= 0; i--) {
    if (zombies[i].shouldRemove()) {
      anim.unregister(zombies[i].id);
      scene.remove(zombies[i].mesh);
      zombies.splice(i, 1);
    }
  }
}

function spawnZombie(
  player: Player,
  zombies: Zombie[],
  env: Environment,
  anim: AnimationSystem,
  scene: THREE.Scene,
  difficulty: number,
): void {
  cleanupDead(zombies, anim, scene);
  const zombie = new Zombie(anim, difficulty);
  zombie.spawnAt(env.getRandomSpawn(player.position, 14));
  scene.add(zombie.mesh);
  zombies.push(zombie);
}

export class ArcadeMode extends GameMode {
  readonly type = 'arcade' as const;
  readonly label = 'Arcade';
  private spawnTimer = 0;
  private spawnInterval = 2.2;

  reset(): void {
    super.reset();
    this.spawnTimer = 0.8;
    this.spawnInterval = 2.2;
  }

  update(
    dt: number,
    player: Player,
    zombies: Zombie[],
    env: Environment,
    anim: AnimationSystem,
    scene: THREE.Scene,
    maxZombies: number,
  ): void {
    this.tickTime(dt);
    cleanupDead(zombies, anim, scene);
    this.spawnTimer -= dt;
    this.spawnInterval = Math.max(0.85, 2.2 - this.elapsed * 0.01);

    const alive = zombies.filter((z) => z.alive).length;
    if (this.spawnTimer <= 0 && alive < maxZombies && player.alive) {
      this.spawnTimer = this.spawnInterval;
      const difficulty = 1 + Math.floor(this.elapsed / 45);
      spawnZombie(player, zombies, env, anim, scene, difficulty);
    }
  }

  getHudInfo(): ModeHudInfo {
    return {
      line: `ARCADE · ${this.kills} kills`,
      secondary: 'Horda infinita',
    };
  }

  getRound(): number {
    return 1 + Math.floor(this.elapsed / 60);
  }
}

export class TraditionalMode extends GameMode {
  readonly type = 'traditional' as const;
  readonly label = 'Tradicional';
  private round = 1;
  private toKill = 0;
  private killedThisRound = 0;
  private betweenRounds = 0;
  private spawning = true;
  private spawnQueue = 0;
  private spawnTimer = 0;

  reset(): void {
    super.reset();
    this.round = 1;
    this.killedThisRound = 0;
    this.betweenRounds = 0;
    this.spawning = true;
    this.spawnQueue = this.zombiesForRound(1);
    this.toKill = this.spawnQueue;
    this.spawnTimer = 0.5;
  }

  update(
    dt: number,
    player: Player,
    zombies: Zombie[],
    env: Environment,
    anim: AnimationSystem,
    scene: THREE.Scene,
    maxZombies: number,
  ): void {
    this.tickTime(dt);
    cleanupDead(zombies, anim, scene);

    if (this.betweenRounds > 0) {
      this.betweenRounds -= dt;
      if (this.betweenRounds <= 0) {
        this.round += 1;
        this.killedThisRound = 0;
        this.spawnQueue = this.zombiesForRound(this.round);
        this.toKill = this.spawnQueue;
        this.spawning = true;
      }
      return;
    }

    if (this.spawning && this.spawnQueue > 0) {
      this.spawnTimer -= dt;
      const alive = zombies.filter((z) => z.alive).length;
      if (this.spawnTimer <= 0 && alive < maxZombies && player.alive) {
        this.spawnTimer = 0.65;
        spawnZombie(player, zombies, env, anim, scene, this.round);
        this.spawnQueue -= 1;
        if (this.spawnQueue <= 0) this.spawning = false;
      }
    }

    const alive = zombies.filter((z) => z.alive).length;
    if (!this.spawning && alive === 0 && this.killedThisRound >= this.toKill) {
      this.betweenRounds = 3.5;
    }
  }

  onKill(): void {
    super.onKill();
    this.killedThisRound += 1;
  }

  getHudInfo(): ModeHudInfo {
    if (this.betweenRounds > 0) {
      return {
        line: `ROUND ${this.round} COMPLETO`,
        secondary: `Próximo em ${Math.ceil(this.betweenRounds)}s`,
      };
    }
    return {
      line: `ROUND ${this.round}`,
      secondary: `${this.killedThisRound} / ${this.toKill} zumbis`,
    };
  }

  getRound(): number {
    return this.round;
  }

  private zombiesForRound(r: number): number {
    return 5 + (r - 1) * 3;
  }
}
