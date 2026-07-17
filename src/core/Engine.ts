import * as THREE from 'three';
import type { QualitySettings } from './types';

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly clock = new THREE.Clock();

  private animationId = 0;
  private running = false;
  private onFrame: ((dt: number) => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.scene.background = new THREE.Color(0x87a0b8);
    this.scene.fog = new THREE.Fog(0x87a0b8, 25, 80);

    window.addEventListener('resize', this.onResize);
  }

  applyQuality(q: QualitySettings): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadowMapSize >= 1024;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = q.viewDistance * 0.35;
      this.scene.fog.far = q.viewDistance;
    }
  }

  setBackground(color: number, fogNear: number, fogFar: number): void {
    this.scene.background = new THREE.Color(color);
    this.scene.fog = new THREE.Fog(color, fogNear, fogFar);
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
