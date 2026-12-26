import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import condoUrl from '../condo.glb?url';
import { facadeShape, groundShape, shutShape } from './facade.ts';
import { Halls } from './hall.ts';
import { makeMaterial } from './lowpoly.ts';
import { SITES, clearLots, onLot } from './sim/building.ts';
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
  halls!: Halls;
  /** The buildings and their lots, which are drawn in place of a part of the scan. */
  built: THREE.Mesh[] = [];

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

    this.build(this.#mergePositions()); // before anything is cut, so that the server ends up with the same
    for (const m of this.meshes) this.#cutLots(m);
    this.#addBuildings();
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

  /** Takes the part on the lots of the buildings out of a piece of the scan. */
  #cutLots(m: MapMesh) {
    const { geometry: g, matrixWorld } = m, idx = g.index!, names = Object.keys(g.attributes).filter((n) => n !== 'position');
    const sizes = names.map((n) => g.attributes[n].itemSize), size = 3 + sizes.reduce((a, b) => a + b, 0);
    const keep: number[] = [], cut: number[] = [], v = new THREE.Vector3(), corners = new Float32Array(9);
    for (let i = 0; i < idx.count; i += 3) {
      for (let k = 0; k < 3; k++) v.fromBufferAttribute(g.attributes.position, idx.getX(i + k)).applyMatrix4(matrixWorld).toArray(corners, k * 3);
      const cuts = onLot(corners, 0, 3);
      for (let k = 0; k < 3; k++) {
        const c = idx.getX(i + k);
        if (!cuts) { keep.push(c); continue; }
        cut.push(...corners.subarray(k * 3, k * 3 + 3));
        names.forEach((n, j) => { for (let s = 0; s < sizes[j]; s++) cut.push(g.attributes[n].getComponent(c, s)); });
      }
    }
    if (!cut.length) return;
    const left = clearLots(new Float32Array(cut), size), old = g.attributes.position.count, extra = left.length / size, back = matrixWorld.clone().invert();
    /** The old numbers of an attribute, followed by those of the new corners. */
    const grown = (n: string, from: number, per: number) => {
      const a = g.attributes[n], out = new Float32Array((old + extra) * per);
      for (let i = 0; i < old; i++) for (let s = 0; s < per; s++) out[i * per + s] = a.getComponent(i, s);
      for (let i = 0; i < extra; i++) for (let s = 0; s < per; s++) out[(old + i) * per + s] = left[i * size + from + s];
      return new THREE.BufferAttribute(out, per);
    };
    const geo = new THREE.BufferGeometry(), pos = grown('position', 0, 3);
    for (let i = old; i < old + extra; i++) v.fromBufferAttribute(pos, i).applyMatrix4(back).toArray(pos.array, i * 3);
    geo.setAttribute('position', pos);
    names.forEach((n, j) => geo.setAttribute(n, grown(n, 3 + sizes.slice(0, j).reduce((a, b) => a + b, 0), sizes[j])));
    geo.setIndex([...keep, ...Array.from({ length: extra }, (_, i) => old + i)]);
    g.dispose();
    m.geometry = geo;
  }

  #addBuildings() {
    const material = makeMaterial(), shape = facadeShape(), solid = (g: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(g, material);
      m.castShadow = m.receiveShadow = true;
      this.built.push(m);
      return m;
    };
    material.shadowSide = THREE.DoubleSide; // the walls are thin sheets that face outwards, and inside there has to be shade
    const places = SITES.map((s) => {
      const place = new THREE.Group();
      place.position.set(s.x, s.y, s.z);
      place.rotation.y = s.turn;
      place.add(solid(shape));
      return place;
    });
    this.halls = new Halls(material, places, shutShape());
    this.scene.add(...places, solid(groundShape(this.edges)), this.halls.light);
    for (const p of places) p.updateMatrixWorld(true);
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
    for (const m of [...this.meshes, ...this.built]) {
      const { map } = m.material as THREE.MeshLambertMaterial;
      const c = new THREE.Mesh(m.geometry as THREE.BufferGeometry, new THREE.MeshBasicMaterial({ map, vertexColors: !map, side: THREE.DoubleSide }));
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
