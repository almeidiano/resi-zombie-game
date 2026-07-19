import * as THREE from 'three';
import type { Engine } from '../core/Engine';
import type { Environment } from '../world/Environment';
import type { WeatherType } from '../core/types';

export type DayNightPreset = 'cycle' | 'dawn' | 'day' | 'dusk' | 'night';

/**
 * Day/night cycle driving sun, hemisphere light and fog tint.
 * timeOfDay: 0 = midnight, 0.25 = sunrise, 0.5 = noon, 0.75 = sunset.
 */
export class DayNightSystem {
  /** 0–1 continuous clock. */
  timeOfDay = 0.32;
  /** Full cycle duration in seconds (default ~4 min). */
  cycleDuration = 240;
  preset: DayNightPreset = 'cycle';

  private stars: THREE.Points | null = null;

  setPreset(preset: DayNightPreset): void {
    this.preset = preset;
    if (preset === 'dawn') this.timeOfDay = 0.24;
    else if (preset === 'day') this.timeOfDay = 0.4;
    else if (preset === 'dusk') this.timeOfDay = 0.74;
    else if (preset === 'night') this.timeOfDay = 0.0;
    // cycle keeps current time
  }

  ensureStars(scene: THREE.Scene, mapRadius: number): void {
    if (this.stars) return;
    const n = 900;
    const positions = new Float32Array(n * 3);
    const r = Math.max(80, mapRadius * 1.4);
    for (let i = 0; i < n; i++) {
      // Hemisphere dome
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(1 - v); // upper hemisphere-ish
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) + 10;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.55,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.stars = new THREE.Points(geo, mat);
    this.stars.frustumCulled = false;
    scene.add(this.stars);
  }

  update(
    dt: number,
    engine: Engine,
    env: Environment,
    weather: WeatherType,
    cameraPos: THREE.Vector3,
  ): void {
    if (this.preset === 'cycle') {
      this.timeOfDay = (this.timeOfDay + dt / this.cycleDuration) % 1;
    }

    const sun = env.sun;
    const hemi = env.hemi;
    if (!sun || !hemi) return;

    // Sun path: elevation peaks at noon
    const elev = Math.sin(this.timeOfDay * Math.PI * 2 - Math.PI / 2); // -1..1
    const azim = this.timeOfDay * Math.PI * 2;
    const dist = Math.max(60, env.worldBounds * 1.2);
    sun.position.set(
      Math.cos(azim) * dist,
      Math.max(2, elev * dist * 0.85 + dist * 0.15),
      Math.sin(azim) * dist * 0.65,
    );
    sun.target.position.set(0, 0, 0);
    sun.target.updateMatrixWorld();

    const dayFactor = THREE.MathUtils.clamp(elev * 0.5 + 0.5, 0, 1);
    // Smooth night: very dark when elev < 0
    const nightFactor = THREE.MathUtils.clamp(-elev, 0, 1);

    // Sun light
    const sunIntensity = THREE.MathUtils.lerp(0.02, 1.25, Math.pow(dayFactor, 1.2));
    sun.intensity = sunIntensity;
    sun.color.setRGB(
      THREE.MathUtils.lerp(0.55, 1, dayFactor),
      THREE.MathUtils.lerp(0.45, 0.95, dayFactor),
      THREE.MathUtils.lerp(0.35, 0.85, dayFactor),
    );
    // Golden hour boost near sunrise/sunset
    const golden = Math.exp(-Math.pow((dayFactor - 0.25) * 6, 2)) * 0.35
      + Math.exp(-Math.pow((dayFactor - 0.75) * 6, 2)) * 0.35;
    sun.color.offsetHSL(0.05 * golden, 0.15 * golden, 0);

    // Hemisphere ambient
    hemi.intensity = THREE.MathUtils.lerp(0.12, 0.95, dayFactor);
    hemi.color.set(dayFactor > 0.35 ? 0xc8d8ff : 0x1a2440);
    hemi.groundColor.set(dayFactor > 0.35 ? 0x3a3020 : 0x0a0c12);

    // Sky + fog colors (weather-tinted)
    const sky = this.skyColor(dayFactor, nightFactor, weather);
    const fogFar = engine.effectiveViewDistance();
    const fogNear = fogFar * (nightFactor > 0.5 ? 0.25 : 0.4);
    engine.setBackground(sky, fogNear, fogFar * (nightFactor > 0.6 ? 0.85 : 1));

    // Stars
    if (this.stars) {
      this.stars.position.copy(cameraPos);
      this.stars.position.y = 0;
      const mat = this.stars.material as THREE.PointsMaterial;
      mat.opacity = THREE.MathUtils.smoothstep(nightFactor, 0.15, 0.7) * 0.9;
      this.stars.visible = mat.opacity > 0.02;
    }
  }

  /** Human-readable clock HH:MM from timeOfDay. */
  getClockLabel(): string {
    const hours = (this.timeOfDay * 24) % 24;
    const h = Math.floor(hours);
    const m = Math.floor((hours - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  getPhaseLabel(): string {
    const t = this.timeOfDay;
    if (t < 0.2 || t >= 0.9) return 'Noite';
    if (t < 0.3) return 'Amanhecer';
    if (t < 0.7) return 'Dia';
    if (t < 0.85) return 'Entardecer';
    return 'Noite';
  }

  private skyColor(day: number, night: number, weather: WeatherType): number {
    // Base day/night
    const dayCol = new THREE.Color(0x87a0b8);
    const duskCol = new THREE.Color(0xc47a4a);
    const nightCol = new THREE.Color(0x060a14);
    const dawnCol = new THREE.Color(0xffb070);

    const c = new THREE.Color();
    if (night > 0.55) {
      c.copy(nightCol);
    } else if (day < 0.35) {
      // dawn / dusk blend
      const k = day / 0.35;
      c.copy(dawnCol).lerp(dayCol, k);
      if (this.timeOfDay > 0.5) c.copy(duskCol).lerp(nightCol, night);
    } else {
      c.copy(dayCol);
    }

    if (weather === 'rain') c.multiplyScalar(0.65).lerp(new THREE.Color(0x5a6a78), 0.4);
    if (weather === 'snow') c.lerp(new THREE.Color(0xb8c4d0), 0.35);

    return c.getHex();
  }
}
