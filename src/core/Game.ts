import { Engine } from './Engine';
import { Input } from './Input';
import { AudioSystem } from './AudioSystem';
import { AssetLoader } from './AssetLoader';
import {
  QUALITY_PROFILES,
  type GameModeType,
  type GameSettings,
  type GameState,
  type MatchStats,
} from './types';
import { Environment } from '../world/Environment';
import { Player } from '../entities/Player';
import { Zombie } from '../entities/Zombie';
import { AnimationSystem } from '../systems/AnimationSystem';
import { CameraSystem } from '../systems/CameraSystem';
import { CombatSystem } from '../systems/CombatSystem';
import { WeatherSystem } from '../systems/WeatherSystem';
import { DayNightSystem } from '../systems/DayNightSystem';
import { LODSystem } from '../systems/LODSystem';
import { ArcadeMode, TraditionalMode, type GameMode } from '../modes/GameMode';
import { UIManager } from '../ui/UIManager';

export class Game {
  private engine: Engine;
  private input: Input;
  private audio = new AudioSystem();
  private anim = new AnimationSystem();
  private cameraSys = new CameraSystem();
  private combat: CombatSystem;
  private weather: WeatherSystem;
  private dayNight = new DayNightSystem();
  private lod = new LODSystem();
  private env = new Environment();
  private ui: UIManager;

  private player: Player;
  private zombies: Zombie[] = [];
  private mode: GameMode | null = null;
  private state: GameState = 'loading';

  private settings: GameSettings = {
    playerName: 'Survivor',
    weather: 'clear',
    volume: 0.7,
    quality: 'medium',
    dayNight: 'cycle',
    viewMode: 'third',
  };

  private stats: MatchStats = {
    kills: 0,
    damageDealt: 0,
    damageTaken: 0,
    timeAlive: 0,
    round: 1,
    mode: 'arcade',
  };

  private escWasDown = false;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas);
    this.input = new Input(canvas);
    this.combat = new CombatSystem(this.engine.scene);
    this.weather = new WeatherSystem(this.engine.scene);
    this.player = new Player(this.anim);

    this.ui = new UIManager({
      onStartArcade: () => void this.startMatch('arcade'),
      onStartTraditional: () => void this.startMatch('traditional'),
      onResume: () => this.resume(),
      onRestart: () => void this.restart(),
      onQuit: () => this.quitToMenu(),
      onSettingsChange: (s) => this.applySettings(s),
    });
  }

  async init(): Promise<void> {
    const loader = new AssetLoader();
    await loader.load((ratio, label) => this.ui.setLoadingProgress(ratio, label));

    await this.env.init(this.engine.scene);
    this.engine.setMapViewDistance(this.env.viewDistance);
    this.cameraSys.setFar(this.env.viewDistance);
    this.weather.setMapExtent(this.env.mapExtent);
    this.dayNight.ensureStars(this.engine.scene, this.env.worldBounds);
    this.dayNight.setPreset(this.settings.dayNight);
    this.cameraSys.setMode(this.settings.viewMode);
    this.applyQuality();
    this.weather.apply(this.settings.weather, this.engine);

    this.engine.scene.add(this.player.mesh);
    this.player.mesh.visible = false;

    this.engine.start((dt) => this.frame(dt));
    this.state = 'menu';
    this.ui.showMainMenu();
  }

  private applySettings(partial: Partial<GameSettings>): void {
    this.settings = { ...this.settings, ...partial };
    if (partial.volume !== undefined) this.audio.setVolume(partial.volume);
    if (partial.quality !== undefined) this.applyQuality();
    if (partial.weather !== undefined) {
      this.weather.apply(partial.weather, this.engine);
    }
    if (partial.dayNight !== undefined) {
      this.dayNight.setPreset(partial.dayNight);
    }
    if (partial.viewMode !== undefined) {
      this.cameraSys.setMode(partial.viewMode);
    }
  }

  private applyQuality(): void {
    const q = QUALITY_PROFILES[this.settings.quality];
    this.engine.applyQuality(q);
    this.env.applyShadowQuality(q.shadowMapSize);
    this.weather.setDensity(q.particleDensity);
  }

  private async startMatch(modeType: GameModeType): Promise<void> {
    const menu = this.ui.getMenuSettings();
    this.settings.playerName = menu.playerName;
    this.settings.weather = menu.weather;
    this.settings.dayNight = menu.dayNight;
    this.settings.viewMode = menu.viewMode;

    await this.audio.ensure();
    this.audio.setVolume(this.settings.volume);
    this.audio.startAmbient();

    this.clearZombies();
    this.mode = modeType === 'arcade' ? new ArcadeMode() : new TraditionalMode();
    this.mode.reset();

    const spawn = this.env.getPlayerSpawn();
    this.player.reset(spawn);
    this.anim.setState(this.player.id, 'idle', 0);
    if (!this.player.mesh.parent) {
      this.engine.scene.add(this.player.mesh);
    }

    this.dayNight.setPreset(this.settings.dayNight);
    this.cameraSys.setMode(this.settings.viewMode);
    this.player.mesh.visible = this.settings.viewMode === 'third';
    this.weather.apply(this.settings.weather, this.engine);
    this.stats = {
      kills: 0,
      damageDealt: 0,
      damageTaken: 0,
      timeAlive: 0,
      round: 1,
      mode: modeType,
    };

    this.state = 'playing';
    this.ui.showHUD(this.settings.playerName);
    this.input.requestPointerLock();
  }

  private async restart(): Promise<void> {
    if (!this.mode) return;
    const t = this.mode.type;
    this.ui.hidePause();
    await this.startMatch(t);
  }

  private resume(): void {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.hidePause();
    this.input.requestPointerLock();
  }

  private pause(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.exitPointerLock();
    this.ui.showPause();
  }

  private quitToMenu(): void {
    this.clearZombies();
    this.player.mesh.visible = false;
    this.mode = null;
    this.audio.stopAmbient();
    this.input.exitPointerLock();
    this.state = 'menu';
    this.ui.showMainMenu();
  }

  private clearZombies(): void {
    for (const z of this.zombies) {
      this.anim.unregister(z.id);
      this.engine.scene.remove(z.mesh);
    }
    this.zombies = [];
  }

  private frame(dt: number): void {
    this.handleGlobalInput();

    if (this.state === 'playing' && this.mode) {
      this.updatePlaying(dt);
    } else {
      // Animate day/night on menu too
      this.dayNight.update(
        dt,
        this.engine,
        this.env,
        this.settings.weather,
        this.cameraSys.camera.position,
      );
    }

    this.cameraSys.update(dt, this.player);
    this.engine.renderer.render(this.engine.scene, this.cameraSys.camera);
  }

  private handleGlobalInput(): void {
    const esc = this.input.isDown('Escape');
    if (esc && !this.escWasDown) {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
    }
    this.escWasDown = esc;
  }

  private updatePlaying(dt: number): void {
    if (!this.mode) return;
    const q = QUALITY_PROFILES[this.settings.quality];
    const speedMul = this.weather.traction;

    // View toggle
    if (this.input.consumePress('KeyV')) {
      const mode = this.cameraSys.toggleMode();
      this.settings.viewMode = mode;
    }

    // Weapons: 1 / 2 / 3 / scroll
    if (this.input.consumePress('Digit1') || this.input.consumePress('Numpad1')) {
      this.player.setWeapon('pistol');
    }
    if (this.input.consumePress('Digit2') || this.input.consumePress('Numpad2')) {
      this.player.setWeapon('shotgun');
    }
    if (this.input.consumePress('Digit3') || this.input.consumePress('Numpad3')) {
      this.player.setWeapon('smg');
    }
    const wheel = this.input.consumeWheel();
    if (wheel > 20) this.player.cycleWeapon(1);
    else if (wheel < -20) this.player.cycleWeapon(-1);

    this.player.update(
      dt,
      this.input,
      this.anim,
      this.audio,
      speedMul,
      this.env.collision,
      this.cameraSys.mode,
    );

    // Combat
    if (this.input.leftDown && this.input.pointerLocked) {
      const result = this.combat.tryFire(
        this.player,
        this.zombies,
        this.cameraSys.camera,
        this.cameraSys,
        this.audio,
      );
      this.stats.damageDealt += result.damageDealt;
      if (result.kills > 0) {
        this.stats.kills += result.kills;
        this.mode.onKill();
        this.ui.pushKill(
          `${this.settings.playerName} eliminou um zumbi (${this.player.weapon.name})`,
        );
      }
    }
    this.combat.update(dt);

    // Zombies
    for (const z of this.zombies) {
      const { hitPlayer } = z.update(dt, this.player, this.anim, speedMul, this.env.collision);
      if (hitPlayer > 0 && this.player.alive) {
        const dmg = this.player.takeDamage(hitPlayer);
        this.stats.damageTaken += dmg;
        this.cameraSys.addShake(0.18, 0.2);
        this.audio.playDamage();
        this.audio.playZombieGrowl();
      }
    }

    // Mode spawner
    this.mode.update(
      dt,
      this.player,
      this.zombies,
      this.env,
      this.anim,
      this.engine.scene,
      q.maxZombies,
    );

    // LOD + animations
    const { visible, animated } = this.lod.update(
      this.cameraSys.camera,
      this.zombies,
      this.anim,
      q.animationDistance,
    );
    this.anim.update(dt, visible, animated);

    // Weather + day/night
    this.weather.update(dt, this.cameraSys.camera.position);
    this.dayNight.update(
      dt,
      this.engine,
      this.env,
      this.settings.weather,
      this.cameraSys.camera.position,
    );

    // Stats / HUD
    this.stats.timeAlive = this.mode.getElapsed();
    this.stats.round = this.mode.getRound();
    this.ui.updateHUD(
      this.player,
      this.mode.getElapsed(),
      this.mode.getHudInfo(),
      this.dayNight.getClockLabel(),
      this.dayNight.getPhaseLabel(),
      this.cameraSys.mode,
    );
    this.ui.updateMinimap(this.player, this.zombies, this.env.worldBounds);

    if (!this.player.alive) {
      this.state = 'gameover';
      this.input.exitPointerLock();
      this.audio.stopAmbient();
      this.ui.showGameOver(this.stats);
    }
  }
}
