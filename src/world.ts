import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import condoUrl from '../condo.glb?url';
import { Collision, MAP_OFFSET, MAP_SCALE } from './sim/collision.ts';

type MapMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
/** A picture of the map from above; x0, z0 and span place it in the world, in metres. */
export interface Minimap { canvas: HTMLCanvasElement; x0: number; z0: number; span: number }

/** The map as it is seen, on top of the map as the rules know it. */
export class World extends Collision {
  scene: THREE.Scene;
  meshes: MapMesh[] = [];
  // Set by load().
  root!: THREE.Group;
  minimap!: Minimap;

  constructor(scene: THREE.Scene) {
    super();
    this.scene = scene;
  }

  async load(renderer: THREE.WebGLRenderer, onProgress: (share: number) => void) {
    const gltf = await new GLTFLoader().loadAsync(condoUrl, (e) => {
      onProgress(e.total ? e.loaded / e.total : Math.min(e.loaded / 13.8e6, 1));
    });

    const root = new THREE.Group();
    root.name = 'condo';
    root.scale.set(...MAP_SCALE);
    root.position.set(...MAP_OFFSET);
    root.add(gltf.scene);
    root.updateMatrixWorld(true);

    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.meshes = [];
    root.traverse((node) => {
      if (!(node as THREE.Mesh).isMesh) return;
      const o = node as MapMesh, map = o.material.map!; // the scan is all texture
      map.anisotropy = aniso;
      o.material.dispose();
      o.material = new THREE.MeshLambertMaterial({ map, color: '#cbbda6', side: THREE.DoubleSide });
      o.castShadow = o.receiveShadow = true;
      o.matrixAutoUpdate = false;
      this.meshes.push(o);
    });
    this.scene.add(root);
    this.root = root;

    this.build(this.#mergePositions());
    this.minimap = this.#renderMinimap(renderer);
  }

  #mergePositions() {
    let count = 0;
    for (const m of this.meshes) count += m.geometry.index!.count;
    const out = new Float32Array(count * 3);
    const v = new THREE.Vector3();
    let k = 0;
    for (const m of this.meshes) {
      const pos = m.geometry.attributes.position;
      const idx = m.geometry.index!;
      for (let i = 0; i < idx.count; i++) {
        v.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(m.matrixWorld);
        out[k++] = v.x; out[k++] = v.y; out[k++] = v.z;
      }
    }
    return out;
  }

  /** The minimap is a real top-down render of the model. */
  #renderMinimap(renderer: THREE.WebGLRenderer): Minimap {
    const size = 768;
    const b = this.bounds;
    const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    const half = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 200);
    cam.position.set(cx, 120, cz);
    cam.up.set(0, 0, -1);
    cam.lookAt(cx, 0, cz);

    const tmp = new THREE.Scene();
    const flat: THREE.Material[] = [];
    for (const m of this.meshes) {
      const c = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ map: m.material.map, side: THREE.DoubleSide }));
      c.matrixAutoUpdate = false;
      c.matrix.copy(m.matrixWorld);
      tmp.add(c);
      flat.push(c.material);
    }
    const oldSize = renderer.getSize(new THREE.Vector2());
    const oldRatio = renderer.getPixelRatio();
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    renderer.render(tmp, cam);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
    renderer.setPixelRatio(oldRatio);
    renderer.setSize(oldSize.x, oldSize.y, false);
    for (const m of flat) m.dispose();
    return { canvas, x0: cx - half, z0: cz - half, span: half * 2 };
  }
}
