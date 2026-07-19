import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { WorldCollision } from './WorldCollision';

/**
 * World environment.
 * Loads public/models/condo.glb at its native export scale (matches Blender).
 * Characters walk on real mesh geometry via WorldCollision (raycasts).
 */
export class Environment {
  readonly root = new THREE.Group();
  readonly collision = new WorldCollision();

  /** Half-extent of playable XZ (derived from model). */
  worldBounds = 28;
  /** Suggested fog/camera far distance for this map. */
  viewDistance = 120;
  sun: THREE.DirectionalLight | null = null;
  hemi: THREE.HemisphereLight | null = null;
  private usingPlaceholder = true;
  private mapSize = new THREE.Vector3(56, 20, 56);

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
    this.hemi = new THREE.HemisphereLight(0xc8d8ff, 0x3a3020, 0.9);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff2d6, 1.15);
    this.sun.position.set(40, 60, 30);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 200;
    this.sun.shadow.camera.left = -80;
    this.sun.shadow.camera.right = 80;
    this.sun.shadow.camera.top = 80;
    this.sun.shadow.camera.bottom = -80;
    this.sun.shadow.bias = -0.0005;
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.root.userData.sun = this.sun;
  }

  applyShadowQuality(mapSize: number): void {
    if (!this.sun) return;
    this.sun.shadow.mapSize.set(mapSize, mapSize);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }

  private async tryLoadCondo(): Promise<boolean> {
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync('/models/condo.glb');
      const model = gltf.scene;
      model.name = 'condo';

      // Prepare every mesh for reliable rendering + raycasts
      model.traverse((c) => {
        if (!(c instanceof THREE.Mesh)) return;

        c.castShadow = true;
        c.receiveShadow = true;

        // Wrong/stale bounding spheres after export → meshes "pop" out of view
        c.geometry.computeBoundingBox();
        c.geometry.computeBoundingSphere();
        // Expand sphere slightly so aggressive frustum tests don't clip edges
        if (c.geometry.boundingSphere) {
          c.geometry.boundingSphere.radius *= 1.15;
        }

        // CAD/export often has thin walls with flipped normals — missing faces in Three
        const mats = Array.isArray(c.material) ? c.material : [c.material];
        for (const m of mats) {
          if (m) {
            m.side = THREE.DoubleSide;
            m.needsUpdate = true;
          }
        }

        // Static environment: avoid false frustum culls on large/offset meshes
        c.frustumCulled = false;
      });

      // Keep native Blender/export scale — do NOT crush the map to ~70 units
      // (that was making humanoids look enormous next to doors/paths).
      this.root.add(model);
      model.updateMatrixWorld(true);

      let box = new THREE.Box3().setFromObject(model);
      if (box.isEmpty()) {
        throw new Error('condo.glb produced an empty bounding box');
      }

      // Center XZ on origin; put lowest point on y = 0
      const center = box.getCenter(new THREE.Vector3());
      model.position.x += -center.x;
      model.position.z += -center.z;
      model.position.y += -box.min.y;
      model.updateMatrixWorld(true);

      // Recompute bounds after placement (sphere centers stay correct for culling)
      model.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.geometry.computeBoundingSphere();
          if (c.geometry.boundingSphere) {
            c.geometry.boundingSphere.radius *= 1.15;
          }
        }
      });
      model.updateMatrixWorld(true);

      this.usingPlaceholder = false;

      const finalBox = new THREE.Box3().setFromObject(model);
      this.applyBoundsFromBox(finalBox);

      console.info(
        '[Environment] condo.glb loaded (native scale)',
        'size=',
        finalBox.getSize(new THREE.Vector3()).toArray().map((n) => n.toFixed(1)),
        'viewDistance=',
        this.viewDistance.toFixed(0),
      );
      return true;
    } catch (err) {
      console.warn('[Environment] condo.glb not loaded, using placeholder', err);
      return false;
    }
  }

  private applyBoundsFromBox(box: THREE.Box3): void {
    this.mapSize = box.getSize(new THREE.Vector3());
    this.worldBounds = Math.max(this.mapSize.x, this.mapSize.z) * 0.5;
    // Fog/camera must cover the full campus diagonal or distant buildings "disappear"
    const diagonal = Math.hypot(this.mapSize.x, this.mapSize.z);
    this.viewDistance = Math.max(120, diagonal * 1.35 + 40);
    this.collision.setBounds(box.min.clone(), box.max.clone());

    if (this.sun) {
      const e = this.worldBounds + 20;
      this.sun.position.set(e * 0.6, Math.max(40, this.mapSize.y * 1.2), e * 0.45);
      this.sun.shadow.camera.left = -e;
      this.sun.shadow.camera.right = e;
      this.sun.shadow.camera.top = e;
      this.sun.shadow.camera.bottom = -e;
      this.sun.shadow.camera.far = box.max.y + this.worldBounds + 40;
      this.sun.shadow.camera.updateProjectionMatrix();
      this.sun.target.position.set(0, 0, 0);
      this.sun.target.updateMatrixWorld();
    }
  }

  /** Collect mesh colliders and register with WorldCollision. */
  rebuildCollision(): void {
    const meshes: THREE.Object3D[] = [];
    this.root.updateMatrixWorld(true);
    this.root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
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

  get mapExtent(): THREE.Vector3 {
    return this.mapSize.clone();
  }

  /** Spawn on real ground, away from `awayFrom`. */
  getRandomSpawn(awayFrom: THREE.Vector3, minDist = 12): THREE.Vector3 {
    const half = this.worldBounds * 0.85;
    const dist = Math.max(minDist, this.worldBounds * 0.08);
    for (let i = 0; i < 50; i++) {
      const x = (Math.random() - 0.5) * half * 2;
      const z = (Math.random() - 0.5) * half * 2;
      const p = new THREE.Vector3(x, 0, z);
      if (p.distanceTo(awayFrom) < dist) continue;
      if (this.collision.snapToGround(p)) {
        if (p.y > awayFrom.y + 6) continue;
        return p;
      }
    }
    const fallback = awayFrom.clone();
    fallback.x += dist;
    this.collision.snapToGround(fallback);
    return fallback;
  }

  /** Good default player start near map center on walkable ground. */
  getPlayerSpawn(): THREE.Vector3 {
    const s = Math.max(4, this.worldBounds * 0.06);
    const candidates = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, s),
      new THREE.Vector3(s, 0, s),
      new THREE.Vector3(-s, 0, s),
      new THREE.Vector3(0, 0, -s),
      new THREE.Vector3(s * 1.5, 0, 0),
      new THREE.Vector3(-s * 1.5, 0, 0),
      new THREE.Vector3(s * 2, 0, s),
      new THREE.Vector3(-s * 2, 0, -s),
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
