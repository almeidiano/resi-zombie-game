import * as THREE from 'three';
import { facadeShape, tanksShape } from './facade.ts';
import { entranceGround, entranceThings, signTexture, signs } from './entrance.ts';
import { courtFloor, courtTexture, courtThings, nets } from './court.ts';
import { Halls } from './hall.ts';
import { fittings } from './fittings.ts';
import { lean, merge, see, sparse } from './lowpoly.ts';
import { landGround, landThings, lampsOf, mist, woods } from './land.ts';
import { SURFACES, surfaceMaterial, type SurfaceMaterial } from './surfaces.ts';
import { GATE, SITES } from './sim/building.ts';
import { Collision } from './sim/collision.ts';
import { CARS } from './sim/land.ts';
import { upperThings } from './upper.ts';
import { Windows } from './windows.ts';
import type { Prop } from './props.ts';
import { agedMaterial } from './weathering.ts';

const _from = new THREE.Vector3();
/** A large shape in parts of so many metres, so that those out of sight are not drawn. */
const inBlocks = (whole: THREE.BufferGeometry, side = 30) => [...blocksOf(whole, side).values()];
/** The same by their place, `side` metres apart. */
function blocksOf(whole: THREE.BufferGeometry, side: number): Map<string, THREE.BufferGeometry> {
  const at = whole.attributes.position, blocks = new Map<string, number[]>();
  for (let i = 0; i < at.count; i += 3) {
    const key = `${Math.floor(at.getX(i) / side)},${Math.floor(at.getZ(i) / side)}`, list = blocks.get(key);
    if (list) list.push(i); else blocks.set(key, [i]);
  }
  return new Map([...blocks].map(([key, list]) => {
    const part = new THREE.BufferGeometry();
    for (const [name, { array, itemSize }] of Object.entries(whole.attributes)) {
      const out = new Float32Array(list.length * 3 * itemSize);
      list.forEach((i, k) => out.set((array as Float32Array).subarray(i * itemSize, (i + 3) * itemSize), k * 3 * itemSize));
      part.setAttribute(name, new THREE.BufferAttribute(out, itemSize));
    }
    return [key, part];
  }));
}

/** A picture of the map from above; x0, z0 and span place it in the world, in metres. */
export interface Minimap { canvas: HTMLCanvasElement; x0: number; z0: number; span: number }

/** The map as it is seen, on top of the map as the rules know it. */
export class World extends Collision {
  scene: THREE.Scene;
  // Set by load().
  minimap!: Minimap;
  windows!: Windows;
  halls!: Halls;
  /** Everything the map is made of. */
  built: THREE.Mesh[] = [];
  /** What stands on the ground, apart from the buildings. */
  things: THREE.Mesh[] = [];
  /** From how many metres on a simpler shape will do for leaves. */
  leaves = 40;
  /** What grows, in blocks: how it is drawn close by and from afar. */
  #trees: { box: THREE.Box3; near: THREE.Mesh; far: THREE.Mesh }[] = [];
  /** Where each of `built` is, and from where they were last arranged. */
  #boxes: THREE.Box3[] = [];
  #eye = new THREE.Vector3(Infinity, 0, 0);

  constructor(scene: THREE.Scene) {
    super();
    this.scene = scene;
  }

  /** Builds it all. In steps, so that the page can show how far it is. */
  async load(renderer: THREE.WebGLRenderer, onProgress: (share: number) => void) {
    const step = (share: number) => { onProgress(share); return new Promise((done) => setTimeout(done)); };
    await step(0.1);
    this.build();
    await step(0.45);
    await this.#draw(Math.min(8, renderer.capabilities.getMaxAnisotropy()), step);
    this.minimap = this.#renderMinimap(renderer);
    onProgress(1);
  }

  /** What is at a place that a ray going this way hits: something with a sound and look of its own, or else concrete. */
  surfaceAt(at: THREE.Vector3, dir: THREE.Vector3): 'metal' | 'wood' | 'leaf' | 'concrete' {
    const ray = new THREE.Raycaster(_from.copy(at).addScaledVector(dir, -0.15), dir, 0, 0.35), hit = ray.intersectObjects(this.things, false)[0] as THREE.Intersection<THREE.Mesh> | undefined;
    const surf = hit?.face && hit.object.geometry.attributes.surf, name = surf ? SURFACES[surf.getX(hit.face!.a)] : 'concrete';
    return name === 'metal' || name === 'paint' || name === 'glass' ? 'metal' : name === 'wood' || name === 'leaf' ? name : 'concrete';
  }

  /**
   * Draws what is near first, so that no time goes into what it hides, and leaves out what is too small to be seen from there.
   * All pieces share one origin, which is what they would be sorted by.
   */
  arrange(eye: THREE.Vector3) {
    if (this.#eye.distanceToSquared(eye) < 0.1) return;
    this.#eye.copy(eye);
    this.built.forEach((m, i) => {
      const away = this.#boxes[i].distanceToPoint(eye);
      m.renderOrder = 0.01 + Math.min(0.9, away * 0.003);
      see(m, away);
    });
    for (const { box, near, far } of this.#trees) far.visible = !(near.visible = box.distanceToPoint(eye) < this.leaves);
  }
  /** After another quality was chosen. */
  rearrange() { this.#eye.setX(Infinity); }

  /** Lamps at the front of parked cars, a few of which were left on. */
  headlights(): Prop[] { return CARS.filter((_, i) => i % 9 === 2).slice(0, 6).flatMap((c) => lampsOf(c, this.heights)); }

  async #draw(aniso: number, step: (share: number) => Promise<unknown>) {
    const material = surfaceMaterial({ fixed: true, puddles: true }), outside = agedMaterial(aniso), shape = lean(facadeShape()), solid = (g: THREE.BufferGeometry, material: THREE.Material) => {
      const m = sparse(new THREE.Mesh(g, material));
      m.castShadow = m.receiveShadow = true;
      this.built.push(m);
      return m;
    };
    material.shadowSide = outside.shadowSide = THREE.DoubleSide; // the walls are thin sheets that face outwards, and inside there has to be shade
    const leaves = surfaceMaterial({ fixed: true, side: THREE.DoubleSide });
    leaves.shadowSide = THREE.DoubleSide;
    const tanks = tanksShape(), places = SITES.map((s, i) => {
      const place = new THREE.Group();
      place.position.set(s.x, s.y, s.z);
      place.rotation.y = s.turn;
      place.add(solid(shape, outside), solid(lean(merge([fittings(i), tanks])), leaves));
      return place;
    });
    await step(0.6);
    this.halls = new Halls(places, (k, gone) => this.windows.openHall(k, gone));
    const gate = new THREE.Group(), sign = surfaceMaterial({ fixed: true, of: 'tile', map: signTexture(aniso), vertexColors: false }), court = courtThings(this.heights), land = landThings(this.heights), upper = upperThings(this.heights);
    gate.position.set(GATE.site.x, 0, GATE.site.z);
    gate.rotation.y = GATE.site.turn;
    this.things = inBlocks(merge([entranceThings(this.heights), court.things, land.things, upper.things])).map((g) => solid(lean(g), leaves));
    await step(0.75);
    const trees: THREE.Mesh[] = [];
    const full = blocksOf(merge([land.near, court.near, upper.near]), 22), simple = blocksOf(merge([land.far, court.far, upper.far]), 22);
    for (const [key, g] of full) {
      const near = solid(lean(g), leaves), other = simple.get(key);
      trees.push(near);
      this.things.push(near); // a bullet asks these for what it hits
      if (!other) continue;
      const far = solid(lean(other), leaves);
      trees.push(far);
      this.#trees.push({ box: new THREE.Box3(), near, far });
    }
    const far = inBlocks(woods(), 60).map((g) => solid(lean(g), leaves));
    for (const m of far) m.castShadow = false;
    await step(0.85);
    gate.add(...inBlocks(merge([entranceGround(this.heights), landGround()]), 50).map((g) => solid(lean(g), material)), ...this.things.filter((m) => !trees.includes(m)), ...trees, ...far, solid(lean(signs(this.heights)), sign), solid(lean(courtFloor()), surfaceMaterial({ fixed: true, of: 'concrete', puddles: true, map: courtTexture(aniso), vertexColors: false })), nets());
    const haze = new THREE.Mesh(mist(), new THREE.ShaderMaterial({
      uniforms: { color: { value: this.scene.fog!.color } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'attribute float aFar; varying float vFar; void main() { vFar = aFar; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 color; varying float vFar; void main() { gl_FragColor = vec4(color, vFar); }',
    }));
    gate.add(haze);
    places.push(gate);
    this.scene.add(...places, this.halls.light, this.halls.doors.group, this.halls.gates.group);
    this.windows = new Windows(this.scene);
    this.halls.flats.windows = this.windows;
    for (const p of places) p.updateMatrixWorld(true);
    this.#boxes = this.built.map((m) => new THREE.Box3().setFromObject(m));
    for (const t of this.#trees) for (const m of [t.near, t.far]) t.box.union(this.#boxes[this.built.indexOf(m)]);
    for (const p of places) p.traverse((o) => { o.matrixAutoUpdate = false; }); // nothing of this ever moves
  }

  /** The minimap is a real top-down render of the model. */
  #renderMinimap(renderer: THREE.WebGLRenderer): Minimap {
    const size = 1152;
    const b = this.bounds;
    const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    const half = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 200);
    cam.position.set(cx, 120, cz);
    cam.up.set(0, 0, -1);
    cam.lookAt(cx, 0, cz);

    const tmp = new THREE.Scene();
    const flat: THREE.Material[] = [];
    for (const m of this.built) {
      const { map } = m.material as SurfaceMaterial;
      const c = new THREE.Mesh(m.geometry as THREE.BufferGeometry, new THREE.MeshBasicMaterial({ map, vertexColors: 'color' in m.geometry.attributes, side: THREE.DoubleSide, toneMapped: false }));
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
