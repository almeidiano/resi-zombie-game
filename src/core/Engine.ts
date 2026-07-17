import * as THREE from 'three';
import type { QualitySettings } from './types';

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly clock = new THREE.Clock();

  private animationId = 0;
  private running = false;
  private onFrame: ((dt: number) => void) | null = null;

  /** Map-driven minimum fog far (so large condos are not cut by default fog). */
  private mapViewDistance = 120;
  private qualityViewDistance = 120;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      // Helps avoid z-fighting / far-plane cutouts on large maps
      logarithmicDepthBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.scene.background = new THREE.Color(0x87a0b8);
    this.scene.fog = new THREE.Fog(0x87a0b8, 40, 200);

    window.addEventListener('resize', this.onResize);
  }

  /** Call after environment loads so fog covers the full campus. */
  setMapViewDistance(distance: number): void {
    this.mapViewDistance = Math.max(80, distance);
    this.refreshFog();
  }

  applyQuality(q: QualitySettings): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadowMapSize >= 1024;
    this.qualityViewDistance = q.viewDistance;
    this.refreshFog();
  }

  setBackground(color: number, fogNear?: number, fogFar?: number): void {
    this.scene.background = new THREE.Color(color);
    const far = fogFar ?? this.effectiveViewDistance();
    const near = fogNear ?? far * 0.35;
    this.scene.fog = new THREE.Fog(color, near, far);
  }

  effectiveViewDistance(): number {
    // Quality can raise the cap; never go below what the map needs
    return Math.max(this.mapViewDistance, this.qualityViewDistance);
  }

  private refreshFog(): void {
    const far = this.effectiveViewDistance();
    const near = far * 0.4;
    const color =
      this.scene.fog instanceof THREE.Fog
        ? this.scene.fog.color.getHex()
        : 0x87a0b8;
    this.scene.fog = new THREE.Fog(color, near, far);
  }

  start(onFrame: (dt: number) => void): void {
    this.onFrame = onFrame;
    this.running = true;
    this.clock.start();
    this.loop();
  }

  stop(): void {
    this.running = false;
    if (this.animationId) cancelAnimationFrame(this.animationId);
  }

  dispose(): void {
    this.stop();
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }

  private loop = (): void => {
    if (!this.running) return;
    this.animationId = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.onFrame?.(dt);
  };

  private onResize = (): void => {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };
}
