import * as THREE from 'three';
import type { WeatherType } from '../core/types';
import type { Engine } from '../core/Engine';

export class WeatherSystem {
  private rain: THREE.Points | null = null;
  private snow: THREE.Points | null = null;
  private current: WeatherType = 'clear';
  private particleDensity = 1;
  /** Movement traction multiplier (snow slows characters). */
  traction = 1;
  private scene: THREE.Scene;
  private spread = 60;
  private ceiling = 28;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /** Match particle volume / snow sheet to map size. */
  setMapExtent(size: THREE.Vector3): void {
    this.spread = Math.max(40, Math.max(size.x, size.z) * 0.55);
    this.ceiling = Math.max(20, size.y * 0.35 + 12);
    if (this.snowPlane) {
      this.clearSnowTint();
      if (this.current === 'snow') this.addSnowGroundTint();
    }
  }

  setDensity(d: number): void {
    this.particleDensity = d;
    if (this.current !== 'clear') this.apply(this.current);
  }

  apply(weather: WeatherType, engine?: Engine): void {
    this.clearParticles();
    this.current = weather;
    this.traction = weather === 'snow' ? 0.72 : 1;

    const far = engine?.effectiveViewDistance() ?? 200;
    const near = far * 0.35;

    if (weather === 'rain') {
      this.rain = this.createParticles(0x99bbdd, 0.06, 3500 * this.particleDensity, true);
      this.scene.add(this.rain);
      engine?.setBackground(0x5a6a78, near, far);
    } else if (weather === 'snow') {
      this.snow = this.createParticles(0xffffff, 0.1, 2200 * this.particleDensity, false);
      this.scene.add(this.snow);
      engine?.setBackground(0xb8c4d0, near, far);
      this.addSnowGroundTint();
    } else {
      engine?.setBackground(0x87a0b8, near, far);
      this.clearSnowTint();
    }
  }

  update(dt: number, cameraPos: THREE.Vector3): void {
    if (this.rain) this.fall(this.rain, dt, 22, cameraPos, 0.15);
    if (this.snow) this.fall(this.snow, dt, 4.5, cameraPos, 0.8, true);
  }

  get weather(): WeatherType {
    return this.current;
  }

  private createParticles(
    color: number,
    size: number,
    count: number,
    elongated: boolean,
  ): THREE.Points {
    const n = Math.max(100, Math.floor(count));
    const positions = new Float32Array(n * 3);
    const s = this.spread;
    for (let i = 0; i < n; i++) {
      positions[i * 3] = (Math.random() - 0.5) * s;
      positions[i * 3 + 1] = Math.random() * this.ceiling;
      positions[i * 3 + 2] = (Math.random() - 0.5) * s;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color,
      size: elongated ? size * 0.5 : size,
      transparent: true,
      opacity: elongated ? 0.55 : 0.85,
      depthWrite: false,
      sizeAttenuation: true,
    });
    return new THREE.Points(geo, mat);
  }

  private fall(
    points: THREE.Points,
    dt: number,
    speed: number,
    cam: THREE.Vector3,
    drift: number,
    flutter = false,
  ): void {
    const pos = points.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const s = this.spread;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] -= speed * dt * (0.7 + Math.random() * 0.3);
      arr[i] += (Math.random() - 0.5) * drift * dt * (flutter ? 3 : 1);
      arr[i + 2] += (Math.random() - 0.5) * drift * dt * (flutter ? 3 : 1);
      if (arr[i + 1] < 0) {
        arr[i] = cam.x + (Math.random() - 0.5) * s;
        arr[i + 1] = this.ceiling * (0.55 + Math.random() * 0.45);
        arr[i + 2] = cam.z + (Math.random() - 0.5) * s;
      }
    }
    pos.needsUpdate = true;
    points.position.x = cam.x;
    points.position.z = cam.z;
  }

  private snowPlane: THREE.Mesh | null = null;

  private addSnowGroundTint(): void {
    this.clearSnowTint();
    const geo = new THREE.PlaneGeometry(this.spread * 2, this.spread * 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xdde8f2,
      transparent: true,
      opacity: 0.35,
      roughness: 1,
    });
    this.snowPlane = new THREE.Mesh(geo, mat);
    this.snowPlane.rotation.x = -Math.PI / 2;
    this.snowPlane.position.y = 0.02;
    this.snowPlane.receiveShadow = true;
    this.snowPlane.userData.noCollision = true;
    this.scene.add(this.snowPlane);
  }

  private clearSnowTint(): void {
    if (this.snowPlane) {
      this.scene.remove(this.snowPlane);
      this.snowPlane.geometry.dispose();
      (this.snowPlane.material as THREE.Material).dispose();
      this.snowPlane = null;
    }
  }

  private clearParticles(): void {
    for (const p of [this.rain, this.snow]) {
      if (!p) continue;
      this.scene.remove(p);
      p.geometry.dispose();
      (p.material as THREE.Material).dispose();
    }
    this.rain = null;
    this.snow = null;
  }
}
