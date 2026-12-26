import * as THREE from 'three';
import { Rig } from './characters.ts';
import { sharedMaterial } from './lowpoly.ts';
import type { Collision } from './sim/collision.ts';
import type { NavGrid } from './sim/nav.ts';
import type { Point } from './sim/util.ts';

const MAX_PARTICLES = 420, MAX_TRACERS = 40;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
const _c = new THREE.Color(), _v = new THREE.Vector3(), _up = new THREE.Vector3(0, 0, 1);

interface Particle { life: number; p: THREE.Vector3; v: THREE.Vector3; size: number; max: number; g: number; spin: number }
type Tracer = THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial> & { life: number };
type BasicMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
interface Ring { m: BasicMesh; t: number; radius: number }
interface Puddle extends Point { m: BasicMesh; r: number; t: number; bubble: number }
/** Acid or a rock in flight; `dust` is the colour of what it leaves in the air. */
interface Glob { id: number | string; m: THREE.Mesh; v: THREE.Vector3; g: number; t: number; dust?: string }
interface Burst {
  /** How many particles. */
  n?: number;
  color?: string;
  speed?: number;
  size?: number;
  life?: number;
  gravity?: number;
  /** Where most of them go; everywhere when left out. */
  dir?: THREE.Vector3 | null;
  up?: number;
}

/** Particles, tracers, muzzle light, acid and shock waves, all pooled. */
export class Effects {
  scene: THREE.Scene;
  nav: NavGrid;
  parts: Particle[] = [];
  next = 0;
  mesh: THREE.InstancedMesh;
  tracers: Tracer[];
  tracerNext = 0;
  flash: THREE.PointLight;
  rings: Ring[] = [];
  ringGeo: THREE.BufferGeometry;
  fireGeo = new THREE.IcosahedronGeometry(1, 1);
  puddles: Puddle[] = [];
  puddleMat: THREE.MeshBasicMaterial;
  globs: Glob[] = [];
  globGeo: THREE.BufferGeometry;
  globMat: THREE.MeshBasicMaterial;

  constructor(scene: THREE.Scene, nav: NavGrid) {
    this.scene = scene;
    this.nav = nav;

    this.mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), MAX_PARTICLES);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.parts.push({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), size: 0, max: 1, g: 0, spin: Math.random() * 6 });
      this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, _c.set('#fff'));
    }
    scene.add(this.mesh);

    const tracerGeo = new THREE.BoxGeometry(0.018, 0.018, 1);
    tracerGeo.translate(0, 0, 0.5);
    this.tracers = Array.from({ length: MAX_TRACERS }, () => {
      const m = Object.assign(new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: '#ffd98a', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })), { life: 0 });
      m.visible = false;
      scene.add(m);
      return m;
    });

    // Always in the scene: adding lights later would recompile every material mid-fight.
    this.flash = new THREE.PointLight('#ffb35c', 0, 14, 1);
    scene.add(this.flash);

    this.ringGeo = new THREE.RingGeometry(0.86, 1, 28).rotateX(-Math.PI / 2);
    this.puddleMat = new THREE.MeshBasicMaterial({ color: '#8fd420', transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.globGeo = new THREE.IcosahedronGeometry(0.24, 0);
    this.globMat = new THREE.MeshBasicMaterial({ color: '#b7f23c' });
  }

  burst(pos: Point, { n = 8, color = '#8c1713', speed = 3, size = 0.06, life = 0.6, gravity = 12, dir = null, up = 1 }: Burst = {}) {
    _c.set(color);
    for (let i = 0; i < n; i++) {
      const k = this.next;
      this.next = (k + 1) % MAX_PARTICLES;
      const p = this.parts[k];
      p.p.copy(pos);
      p.v.set(Math.random() - 0.5, Math.random() * up, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.35 + Math.random()));
      if (dir) p.v.addScaledVector(dir, speed * (0.4 + Math.random() * 0.8));
      p.size = size * (0.5 + Math.random());
      p.life = p.max = life * (0.6 + Math.random() * 0.8);
      p.g = gravity;
      this.mesh.setColorAt(k, _c);
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3) {
    const t = this.tracers[this.tracerNext];
    this.tracerNext = (this.tracerNext + 1) % MAX_TRACERS;
    _v.subVectors(to, from);
    const len = _v.length();
    if (len < 1) return;
    t.position.copy(from);
    t.quaternion.setFromUnitVectors(_up, _v.multiplyScalar(1 / len));
    t.scale.set(1, 1, len);
    t.life = 0.07;
    t.visible = true;
  }

  muzzleFlash(pos: THREE.Vector3, power = 1) {
    this.flash.position.copy(pos);
    this.flash.intensity = 26 * power;
  }

  shockwave({ x, y, z }: Point, radius: number, color = '#d8c9a4') {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(x, this.nav.heightAt(x, z, y) + 0.18, z);
    this.scene.add(m);
    this.rings.push({ m, t: 0, radius });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      _v.set(x + Math.cos(a) * radius * 0.5, m.position.y, z + Math.sin(a) * radius * 0.5);
      this.burst(_v, { n: 2, color, speed: 2.5, size: 0.09, life: 0.5 });
    }
  }

  /** Fireball, smoke, flying dirt and a flash. */
  explosion(pos: Point) {
    const p = new THREE.Vector3().copy(pos);
    const m = new THREE.Mesh(this.fireGeo, new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.position.copy(p).y += 0.4;
    this.scene.add(m);
    this.rings.push({ m, t: 0, radius: 3.2 });
    const y = this.nav.floorBelow(p);
    if (Number.isFinite(y)) this.shockwave({ x: p.x, y, z: p.z }, 6, '#c9b48c');
    this.burst(p, { n: 34, color: '#ffc04d', speed: 9, size: 0.13, life: 0.45, gravity: 6 });
    this.burst(p, { n: 26, color: '#ff6a2b', speed: 6, size: 0.17, life: 0.6, gravity: 2 });
    this.burst(p, { n: 30, color: '#4a4742', speed: 2.6, size: 0.34, life: 1.5, gravity: -1.2 });
    this.burst(p, { n: 22, color: '#6d5f4b', speed: 8, size: 0.08, life: 1.1 });
    this.muzzleFlash(p.setY(p.y + 1), 7);
  }

  /** Acid in flight. It stops at the first wall; splat() removes it when it hits anything else. */
  throwAcid(id: number, from: THREE.Vector3, velocity: THREE.Vector3, gravity: number) {
    const m = new THREE.Mesh(this.globGeo, this.globMat);
    m.position.copy(from);
    this.scene.add(m);
    this.globs.push({ id, m, v: velocity.clone(), g: gravity, t: 0 });
  }

  /** The same for a brute's rock; crash() ends it. */
  throwRock(id: number, from: THREE.Vector3, velocity: THREE.Vector3, gravity: number) {
    const m = new THREE.Mesh(Rig.rock(), sharedMaterial);
    m.scale.setScalar(1.45);
    m.castShadow = true;
    m.position.copy(from);
    this.scene.add(m);
    this.globs.push({ id: `rock${id}`, m, v: velocity.clone(), g: gravity, t: 0, dust: '#8d8276' });
  }
  crash(id: number) { this.splat(`rock${id}`); }

  splat(id: number | string) {
    this.globs = this.globs.filter((g) => { if (g.id === id) g.m.removeFromParent(); return g.id !== id; });
  }

  puddle({ x, y, z }: Point, radius: number, life: number) {
    // A jagged fan draped over the ground of the scan.
    const n = 11, pos: number[] = [], { nav } = this, indoors = nav.indoors(nav.index(x, z, y));
    const pt = (px: number, pz: number) => pos.push(px, nav.heightAt(px, pz, y) + 0.05, pz);
    const rim = Array.from({ length: n }, (_, i): [number, number] => {
      const a = (i / n) * Math.PI * 2;
      let r = radius * (0.75 + Math.random() * 0.3);
      // It ends at the walls of a hall.
      if (indoors) for (let s = 0; s < r; s += 0.15) if (!nav.canStand(x + Math.cos(a) * s, z + Math.sin(a) * s, y)) r = Math.min(r, s + 0.15);
      return [x + Math.cos(a) * r, z + Math.sin(a) * r];
    });
    for (let i = 0; i < n; i++) { pt(x, z); pt(...rim[(i + 1) % n]); pt(...rim[i]); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(g, this.puddleMat.clone());
    this.scene.add(m);
    this.puddles.push({ m, x, y: nav.heightAt(x, z, y), z, r: radius, t: life, bubble: 0 });
  }

  update(dt: number, world: Pick<Collision, 'raycast'>) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.parts[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      p.v.y -= p.g * dt;
      p.p.addScaledVector(p.v, dt);
      if (p.v.y < 0 && p.g > 0) {
        const h = this.nav.heightAt(p.p.x, p.p.z, p.p.y - 0.6) + 0.03; // not the floor above it
        if (p.p.y < h && p.p.y > h - 0.6) { p.p.y = h; p.v.set(0, 0, 0); p.g = 0; }
      }
      const s = p.life > 0 ? p.size * Math.min(1, (p.life / p.max) * 2) : 0;
      _q.setFromEuler(_e.set(p.spin + p.life * 7, p.spin * 2, p.life * 5));
      this.mesh.setMatrixAt(i, _m.compose(p.p, _q, _s.setScalar(s)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;

    for (const t of this.tracers) if (t.visible) {
      t.life -= dt;
      t.material.opacity = Math.max(0, t.life / 0.07);
      if (t.life <= 0) t.visible = false;
    }
    this.flash.intensity = this.flash.intensity < 0.05 ? 0 : this.flash.intensity * Math.exp(-dt * 28);

    this.rings = this.rings.filter((r) => {
      r.t += dt / 0.45;
      r.m.scale.setScalar(Math.max(0.01, r.radius * Math.sqrt(Math.min(1, r.t))));
      r.m.material.opacity = 1 - r.t;
      if (r.t < 1) return true;
      r.m.removeFromParent();
      r.m.material.dispose();
      return false;
    });

    this.globs = this.globs.filter((g) => {
      g.t += dt;
      const step = _v.copy(g.v).multiplyScalar(dt);
      const len = step.length();
      const hit = world.raycast(g.m.position, step.clone().normalize(), len + 0.1);
      if (hit || g.t > 5) { g.m.removeFromParent(); return false; }
      g.m.position.add(step);
      g.v.y -= g.g * dt;
      g.m.rotation.x += dt * 9;
      if (Math.random() < dt * 40) this.burst(g.m.position, { n: 1, color: g.dust ?? '#a4e02c', speed: 0.5, size: 0.07, life: 0.4 });
      return true;
    });

    this.puddles = this.puddles.filter((a) => {
      a.t -= dt;
      a.m.material.opacity = 0.62 * Math.min(1, a.t);
      a.bubble -= dt;
      if (a.bubble < 0) {
        a.bubble = 0.12;
        const r = Math.sqrt(Math.random()) * a.r * 0.8, an = Math.random() * 6.28;
        this.burst(_v.set(a.x + Math.cos(an) * r, a.y + 0.1, a.z + Math.sin(an) * r), { n: 1, color: '#c9ff55', speed: 0.7, size: 0.05, life: 0.5, gravity: -0.5 });
      }
      if (a.t > 0) return true;
      a.m.removeFromParent();
      a.m.geometry.dispose();
      a.m.material.dispose();
      return false;
    });
  }

  clear() {
    for (const p of this.parts) p.life = Math.min(p.life, 0.001);
    for (const r of this.rings) r.m.removeFromParent();
    for (const g of this.globs) g.m.removeFromParent();
    for (const a of this.puddles) { a.m.removeFromParent(); a.m.geometry.dispose(); a.m.material.dispose(); }
    this.rings = []; this.globs = []; this.puddles = [];
  }
}
