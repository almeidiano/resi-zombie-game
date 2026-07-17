import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WorldCollision } from './WorldCollision';

/**
 * World environment.
 * Loads public/models/condo.glb when present; otherwise a courtyard placeholder.
 * Characters walk on real mesh geometry via WorldCollision (raycasts).
 */
export class Environment {
  readonly root = new THREE.Group();
  readonly collision = new WorldCollision();

  /** Half-extent of playable XZ (derived from model). */
  worldBounds = 28;
  private usingPlaceholder = true;

  async init(scene: THREE.Scene): Promise<void> {
    scene.add(this.root);
    this.setupLights(scene);

    const loaded = await this.tryLoadCondo();
    if (!loaded) {
      this.buildPlaceholder();
    }

    this.rebuildCollision();
  }

  private setupLights(scene: THREE.Scene): void {
    const hemi = new THREE.HemisphereLight(0xc8d8ff, 0x3a3020, 0.85);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff2d6, 1.15);
    sun.position.set(18, 28, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 120;
    sun.shadow.camera.left = -50;
    sun.shadow.camera.right = 50;
    sun.shadow.camera.top = 50;
    sun.shadow.camera.bottom = -50;
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    this.root.userData.sun = sun;
  }

  applyShadowQuality(mapSize: number): void {
    const sun = this.root.userData.sun as THREE.DirectionalLight | undefined;
    if (!sun) return;
    sun.shadow.mapSize.set(mapSize, mapSize);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }

  private async tryLoadCondo(): Promise<boolean> {
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync('/models/condo.glb');
      const model = gltf.scene;
      model.name = 'condo';

      model.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.castShadow = true;
          c.receiveShadow = true;
          // Solid geometry for raycasts (skinned not expected on buildings)
          c.geometry.computeBoundingBox();
          c.geometry.computeBoundingSphere();
        }
      });

      // Optional uniform scale if the export is huge/tiny vs humanoid (~1.8m).
      // Condo export is ~250 units wide / ~250 tall — treat as meters-ish campus
      // and fit to a playable footprint without crushing proportions badly.
      this.root.add(model);
      model.updateMatrixWorld(true);

      let box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const maxHoriz = Math.max(size.x, size.z);

      // Target ~70m playable width so humanoid scale feels right
      const targetWidth = 70;
      if (maxHoriz > 0.01 && (maxHoriz > targetWidth * 1.4 || maxHoriz < targetWidth * 0.35)) {
        const scale = targetWidth / maxHoriz;
        model.scale.setScalar(scale);
        model.updateMatrixWorld(true);
        box = new THREE.Box3().setFromObject(model);
      }

      // Center XZ on origin; put lowest vertex on y = 0 (fixes floating characters)
      const center = box.getCenter(new THREE.Vector3());
      model.position.x += -center.x;
      model.position.z += -center.z;
      model.position.y += -box.min.y;
      model.updateMatrixWorld(true);

      this.usingPlaceholder = false;

      const finalBox = new THREE.Box3().setFromObject(model);
      this.applyBoundsFromBox(finalBox);

      console.info(
        '[Environment] condo.glb loaded',
        'size=',
        finalBox.getSize(new THREE.Vector3()).toArray().map((n) => n.toFixed(1)),
        'colliders pending rebuild',
      );
      return true;
    } catch (err) {
      console.warn('[Environment] condo.glb not loaded, using placeholder', err);
      return false;
    }
  }

  private applyBoundsFromBox(box: THREE.Box3): void {
    const size = box.getSize(new THREE.Vector3());
    this.worldBounds = Math.max(size.x, size.z) * 0.5;
    this.collision.setBounds(box.min.clone(), box.max.clone());

    const sun = this.root.userData.sun as THREE.DirectionalLight | undefined;
    if (sun) {
      const e = this.worldBounds + 10;
      sun.shadow.camera.left = -e;
      sun.shadow.camera.right = e;
      sun.shadow.camera.top = e;
      sun.shadow.camera.bottom = -e;
      sun.shadow.camera.far = box.max.y + 40;
      sun.shadow.camera.updateProjectionMatrix();
    }
  }

  /** Collect mesh colliders and register with WorldCollision. */
  rebuildCollision(): void {
    const meshes: THREE.Object3D[] = [];
    this.root.updateMatrixWorld(true);
    this.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      // Skip pure helper/visual if tagged
      if (obj.userData.noCollision) return;
      meshes.push(obj);
    });
    this.collision.setColliders(meshes);

    const box = new THREE.Box3().setFromObject(this.root);
    if (!box.isEmpty()) {
      this.applyBoundsFromBox(box);
    }

    console.info(`[Environment] collision meshes: ${meshes.length}`);
  }

  private buildPlaceholder(): void {
    // Ground
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(this.worldBounds * 2, this.worldBounds * 2),
      new THREE.MeshStandardMaterial({ color: 0x4a5a3a, roughness: 0.95 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.root.add(ground);

    const pathMat = new THREE.MeshStandardMaterial({ color: 0x6a6a68, roughness: 0.9 });
    const path = new THREE.Mesh(new THREE.PlaneGeometry(4, this.worldBounds * 2), pathMat);
    path.rotation.x = -Math.PI / 2;
    path.position.y = 0.01;
    path.receiveShadow = true;
    this.root.add(path);

    const path2 = new THREE.Mesh(new THREE.PlaneGeometry(this.worldBounds * 2, 4), pathMat);
    path2.rotation.x = -Math.PI / 2;
    path2.position.y = 0.012;
    path2.receiveShadow = true;
    this.root.add(path2);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0xc8b8a0, roughness: 0.85 });
    const wallH = 2.4;
    const wallT = 0.35;
    const half = this.worldBounds;
    const walls: THREE.Mesh[] = [
      new THREE.Mesh(new THREE.BoxGeometry(half * 2, wallH, wallT), wallMat),
      new THREE.Mesh(new THREE.BoxGeometry(half * 2, wallH, wallT), wallMat),
      new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, half * 2), wallMat),
      new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, half * 2), wallMat),
    ];
    walls[0].position.set(0, wallH / 2, -half);
    walls[1].position.set(0, wallH / 2, half);
    walls[2].position.set(-half, wallH / 2, 0);
    walls[3].position.set(half, wallH / 2, 0);
    for (const w of walls) {
      w.castShadow = true;
      w.receiveShadow = true;
      this.root.add(w);
    }

    const buildingMat = new THREE.MeshStandardMaterial({ color: 0xd0c4b0, roughness: 0.8 });
    const accents = new THREE.MeshStandardMaterial({ color: 0x4a6a8a, roughness: 0.5 });
    const buildings = [
      { x: -14, z: -14, w: 10, d: 8, h: 6 },
      { x: 12, z: -12, w: 12, d: 9, h: 8 },
      { x: -12, z: 12, w: 9, d: 10, h: 5 },
      { x: 14, z: 14, w: 8, d: 8, h: 7 },
    ];
    for (const b of buildings) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), buildingMat);
      mesh.position.set(b.x, b.h / 2, b.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      const win = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.8, b.h * 0.25, b.d + 0.05), accents);
      win.position.set(b.x, b.h * 0.55, b.z);
      // Windows are decorative — still collide as part of building volume is enough
      win.userData.noCollision = true;
      this.root.add(win);
    }

    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const r = 8 + (i % 3) * 3;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.2, 1.2, 6),
        new THREE.MeshStandardMaterial({ color: 0x5a3a20 }),
      );
      trunk.position.set(Math.cos(angle) * r, 0.6, Math.sin(angle) * r);
      trunk.castShadow = true;
      const foliage = new THREE.Mesh(
        new THREE.SphereGeometry(0.9, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0x3a6a30, roughness: 0.95 }),
      );
      foliage.position.set(trunk.position.x, 1.8, trunk.position.z);
      foliage.castShadow = true;
      foliage.userData.noCollision = true;
      this.root.add(trunk, foliage);
    }

    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(3.5, 3.5, 0.15, 24),
      new THREE.MeshStandardMaterial({ color: 0x888880, roughness: 0.7 }),
    );
    plaza.position.y = 0.05;
    plaza.receiveShadow = true;
    this.root.add(plaza);

    this.applyBoundsFromBox(new THREE.Box3().setFromObject(this.root));
  }

  get isPlaceholder(): boolean {
    return this.usingPlaceholder;
  }

  /** Spawn on real ground, away from `awayFrom`. */
  getRandomSpawn(awayFrom: THREE.Vector3, minDist = 12): THREE.Vector3 {
    const half = this.worldBounds * 0.85;
    for (let i = 0; i < 40; i++) {
      const x = (Math.random() - 0.5) * half * 2;
      const z = (Math.random() - 0.5) * half * 2;
      const p = new THREE.Vector3(x, 0, z);
      if (p.distanceTo(awayFrom) < minDist) continue;
      if (this.collision.snapToGround(p)) {
        // Prefer outdoor ground (not high rooftops): reject if much higher than awayFrom
        if (p.y > awayFrom.y + 4) continue;
        return p;
      }
    }
    const fallback = awayFrom.clone();
    fallback.x += minDist;
    this.collision.snapToGround(fallback);
    return fallback;
  }

  /** Good default player start near map center on walkable ground. */
  getPlayerSpawn(): THREE.Vector3 {
    const candidates = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 5),
      new THREE.Vector3(3, 0, 3),
      new THREE.Vector3(-3, 0, 4),
      new THREE.Vector3(0, 0, -4),
      new THREE.Vector3(8, 0, 0),
      new THREE.Vector3(-8, 0, 0),
    ];
    let best: THREE.Vector3 | null = null;
    let bestY = Infinity;
    for (const c of candidates) {
      if (this.collision.snapToGround(c) && c.y < bestY) {
        bestY = c.y;
        best = c.clone();
      }
    }
    if (best) return best;
    const p = new THREE.Vector3(0, 0, 0);
    this.collision.snapToGround(p);
    return p;
  }
}
