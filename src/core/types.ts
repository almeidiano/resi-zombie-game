export type WeatherType = 'clear' | 'rain' | 'snow';
export type GameModeType = 'arcade' | 'traditional';
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';
export type GameState = 'loading' | 'menu' | 'playing' | 'paused' | 'gameover';
export type DayNightPreset = 'cycle' | 'dawn' | 'day' | 'dusk' | 'night';
export type CameraViewMode = 'third' | 'first';

export interface QualitySettings {
  shadowMapSize: number;
  maxZombies: number;
  viewDistance: number;
  particleDensity: number;
  animationDistance: number;
  pixelRatio: number;
}

export interface GameSettings {
  playerName: string;
  weather: WeatherType;
  volume: number;
  quality: QualityLevel;
  dayNight: DayNightPreset;
  viewMode: CameraViewMode;
}

export interface QualityProfile {
  low: QualitySettings;
  medium: QualitySettings;
  high: QualitySettings;
  ultra: QualitySettings;
}

export const QUALITY_PROFILES: QualityProfile = {
  low: {
    shadowMapSize: 512,
    maxZombies: 12,
    viewDistance: 160,
    particleDensity: 0.35,
    animationDistance: 40,
    pixelRatio: 0.75,
  },
  medium: {
    shadowMapSize: 1024,
    maxZombies: 20,
    viewDistance: 280,
    particleDensity: 0.65,
    animationDistance: 70,
    pixelRatio: 1,
  },
  high: {
    shadowMapSize: 2048,
    maxZombies: 30,
    viewDistance: 400,
    particleDensity: 1,
    animationDistance: 110,
    pixelRatio: 1.25,
  },
  ultra: {
    shadowMapSize: 4096,
    maxZombies: 40,
    viewDistance: 550,
    particleDensity: 1.35,
    animationDistance: 160,
    pixelRatio: 1.5,
  },
};

export interface MatchStats {
  kills: number;
  damageDealt: number;
  damageTaken: number;
  timeAlive: number;
  round: number;
  mode: GameModeType;
}
