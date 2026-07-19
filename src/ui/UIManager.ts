import type {
  CameraViewMode,
  DayNightPreset,
  GameSettings,
  GameState,
  MatchStats,
  QualityLevel,
  WeatherType,
} from '../core/types';
import type { Player } from '../entities/Player';
import type { Zombie } from '../entities/Zombie';
import type { ModeHudInfo } from '../modes/GameMode';
import type { WeaponId } from '../weapons/WeaponDefs';

export interface UICallbacks {
  onStartArcade: () => void;
  onStartTraditional: () => void;
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
  onSettingsChange: (settings: Partial<GameSettings>) => void;
}

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
}

export class UIManager {
  private loading = $('loading-screen');
  private mainMenu = $('main-menu');
  private options = $('options-menu');
  private pause = $('pause-menu');
  private gameover = $('gameover-screen');
  private hud = $('hud');

  private progressBar = $('progress-bar');
  private loadingText = $('loading-text');
  private healthBar = $('health-bar');
  private armorBar = $('armor-bar');
  private healthText = $('health-text');
  private armorText = $('armor-text');
  private timer = $('timer');
  private modeInfo = $('mode-info');
  private ammoText = $('ammo-text');
  private weaponName = $('weapon-name');
  private playerNameDisplay = $('player-name-display');
  private minimap = $('minimap') as HTMLCanvasElement;
  private minimapCtx = this.minimap.getContext('2d')!;
  private killFeed = $('kill-feed');
  private gameoverTitle = $('gameover-title');
  private gameoverStats = $('gameover-stats');
  private clockTime = $('clock-time');
  private clockPhase = $('clock-phase');
  private viewModeHint = $('view-mode-hint');
  private weaponSlots = document.querySelectorAll<HTMLElement>('.weapon-slot');

  private optionsReturn: GameState = 'menu';
  private cbs: UICallbacks;

  constructor(cbs: UICallbacks) {
    this.cbs = cbs;
    this.bind();
  }

  private bind(): void {
    $('btn-arcade').addEventListener('click', () => this.cbs.onStartArcade());
    $('btn-traditional').addEventListener('click', () => this.cbs.onStartTraditional());
    $('btn-options-menu').addEventListener('click', () => {
      this.optionsReturn = 'menu';
      this.showOptions();
    });
    $('btn-options-back').addEventListener('click', () => {
      this.hideOptions();
      if (this.optionsReturn === 'menu') this.showMainMenu();
    });
    $('btn-resume').addEventListener('click', () => this.cbs.onResume());
    $('btn-restart').addEventListener('click', () => this.cbs.onRestart());
    $('btn-quit').addEventListener('click', () => this.cbs.onQuit());
    $('btn-retry').addEventListener('click', () => this.cbs.onRestart());
    $('btn-menu').addEventListener('click', () => this.cbs.onQuit());

    const volume = $('volume-slider') as HTMLInputElement;
    volume.addEventListener('input', () => {
      const v = Number(volume.value);
      $('volume-value').textContent = `${v}%`;
      this.cbs.onSettingsChange({ volume: v / 100 });
    });

    const quality = $('quality-select') as HTMLSelectElement;
    quality.addEventListener('change', () => {
      this.cbs.onSettingsChange({ quality: quality.value as QualityLevel });
    });

    const weather = $('weather-select') as HTMLSelectElement;
    weather.addEventListener('change', () => {
      this.cbs.onSettingsChange({ weather: weather.value as WeatherType });
    });

    const dayNight = $('daynight-select') as HTMLSelectElement;
    dayNight.addEventListener('change', () => {
      this.cbs.onSettingsChange({ dayNight: dayNight.value as DayNightPreset });
    });

    const viewMode = $('viewmode-select') as HTMLSelectElement;
    viewMode.addEventListener('change', () => {
      this.cbs.onSettingsChange({ viewMode: viewMode.value as CameraViewMode });
    });

    const name = $('player-name') as HTMLInputElement;
    name.addEventListener('change', () => {
      this.cbs.onSettingsChange({ playerName: name.value.trim() || 'Survivor' });
    });
  }

  setLoadingProgress(ratio: number, label: string): void {
    this.showOnly('loading');
    this.progressBar.style.width = `${Math.round(ratio * 100)}%`;
    this.loadingText.textContent = label;
  }

  showMainMenu(): void {
    this.showOnly('menu');
  }

  showOptions(): void {
    this.options.classList.remove('hidden');
  }

  hideOptions(): void {
    this.options.classList.add('hidden');
  }

  showHUD(playerName: string): void {
    this.showOnly('hud');
    this.playerNameDisplay.textContent = playerName;
  }

  showPause(): void {
    this.pause.classList.remove('hidden');
  }

  hidePause(): void {
    this.pause.classList.add('hidden');
  }

  showGameOver(stats: MatchStats): void {
    this.gameover.classList.remove('hidden');
    this.gameoverTitle.textContent = 'Você morreu';
    const mins = Math.floor(stats.timeAlive / 60);
    const secs = Math.floor(stats.timeAlive % 60);
    this.gameoverStats.innerHTML = `
      Modo: <strong>${stats.mode === 'arcade' ? 'Arcade' : 'Tradicional'}</strong><br/>
      Kills: <strong>${stats.kills}</strong><br/>
      Round: <strong>${stats.round}</strong><br/>
      Tempo: <strong>${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}</strong>
    `;
  }

  updateHUD(
    player: Player,
    elapsed: number,
    modeInfo: ModeHudInfo,
    clock: string,
    phase: string,
    viewMode: CameraViewMode,
  ): void {
    const hp = player.health / player.maxHealth;
    const ar = player.armor / player.maxArmor;
    this.healthBar.style.transform = `scaleX(${Math.max(0, hp)})`;
    this.armorBar.style.transform = `scaleX(${Math.max(0, ar)})`;
    this.healthText.textContent = String(Math.ceil(player.health));
    this.armorText.textContent = String(Math.ceil(player.armor));
    this.weaponName.textContent = player.weapon.name;
    this.ammoText.textContent = `${player.ammoInMag} / ∞`;

    const m = Math.floor(elapsed / 60);
    const s = Math.floor(elapsed % 60);
    this.timer.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    this.modeInfo.textContent = modeInfo.secondary
      ? `${modeInfo.line} — ${modeInfo.secondary}`
      : modeInfo.line;

    this.clockTime.textContent = clock;
    this.clockPhase.textContent = phase;
    this.viewModeHint.textContent =
      viewMode === 'first' ? '1ª pessoa · V' : '3ª pessoa · V';

    this.updateWeaponSlots(player.weaponKey);
  }

  updateWeaponSlots(active: WeaponId): void {
    this.weaponSlots.forEach((slot) => {
      slot.classList.toggle('active', slot.dataset.weapon === active);
    });
  }

  updateMinimap(player: Player, zombies: Zombie[], worldBounds: number): void {
    const ctx = this.minimapCtx;
    const w = this.minimap.width;
    const h = this.minimap.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(10, 16, 24, 0.85)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(100, 140, 180, 0.15)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const p = (i / 4) * w;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(w, p);
      ctx.stroke();
    }

    const scale = (w * 0.42) / worldBounds;
    const toMap = (x: number, z: number) => ({
      x: w / 2 + x * scale,
      y: h / 2 + z * scale,
    });

    for (const z of zombies) {
      if (!z.alive) continue;
      const p = toMap(z.position.x, z.position.z);
      ctx.fillStyle = '#ff4d5a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const pp = toMap(player.position.x, player.position.z);
    ctx.fillStyle = '#3ecf8e';
    ctx.beginPath();
    ctx.arc(pp.x, pp.y, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#3ecf8e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pp.x, pp.y);
    ctx.lineTo(pp.x - Math.sin(player.yaw) * 12, pp.y - Math.cos(player.yaw) * 12);
    ctx.stroke();
  }

  pushKill(text: string): void {
    const el = document.createElement('div');
    el.className = 'kill-entry';
    el.textContent = text;
    this.killFeed.prepend(el);
    setTimeout(() => el.remove(), 3000);
    while (this.killFeed.children.length > 5) {
      this.killFeed.lastChild?.remove();
    }
  }

  getMenuSettings(): Pick<GameSettings, 'playerName' | 'weather' | 'dayNight' | 'viewMode'> {
    const name = ($('player-name') as HTMLInputElement).value.trim() || 'Survivor';
    const weather = ($('weather-select') as HTMLSelectElement).value as WeatherType;
    const dayNight = ($('daynight-select') as HTMLSelectElement).value as DayNightPreset;
    const viewMode = ($('viewmode-select') as HTMLSelectElement).value as CameraViewMode;
    return { playerName: name, weather, dayNight, viewMode };
  }

  private showOnly(which: 'loading' | 'menu' | 'hud'): void {
    this.loading.classList.toggle('hidden', which !== 'loading');
    this.mainMenu.classList.toggle('hidden', which !== 'menu');
    this.hud.classList.toggle('hidden', which !== 'hud');
    this.pause.classList.add('hidden');
    this.gameover.classList.add('hidden');
    this.options.classList.add('hidden');
  }
}
