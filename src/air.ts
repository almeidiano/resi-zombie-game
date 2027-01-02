import * as THREE from 'three';
import { switchedOn, type Lamps } from './lamps.ts';
import type { Prop } from './props.ts';
import type { Effects } from './effects.ts';
import { MAX_PLAYERS } from './sim/protocol.ts';
import type { Point } from './sim/util.ts';

// What hangs in the air: fog that is thicker near the ground, beams of light, dust and ash, smoke, steam and sparks.

const chunk = THREE.ShaderChunk as Record<string, string>, evenFog = chunk.fog_fragment;
chunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth, vFogHeight;\n#endif';
chunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = -mvPosition.z; vFogHeight = dot(viewMatrix[1].xyz, mvPosition.xyz) + cameraPosition.y;\n#endif';
chunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogDensity; varying float vFogDepth, vFogHeight;\n#endif';
// Only very low graphics draw straight to the screen, where three.js maps the tones: they keep the even fog.
chunk.fog_fragment = /* glsl */`
  #ifdef TONE_MAPPING
    ${evenFog}
  #elif defined(USE_FOG)
    // It lies on the ground, up to about a man's height. This is how thick it is on average from the eye to there.
    float from = max(0.0, cameraPosition.y + 0.5) * 0.42, to = max(0.0, vFogHeight + 0.5) * 0.42, rise = from - to;
    float low = abs(rise) < 0.01 ? exp(-to) : (exp(-to) - exp(-from)) / rise;
    float clear = exp(-fogDensity * fogDensity * vFogDepth * vFogDepth - fogDensity * 1.5 * low * max(0.0, vFogDepth - 3.0));
    gl_FragColor.rgb = mix(fogColor, gl_FragColor.rgb, clear);
  #endif
`;

const MOTES = 420, PUFFS = 150;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), UP = new THREE.Vector3(0, -1, 0);
interface Puff { p: THREE.Vector3; v: THREE.Vector3; t: number; life: number; size: number; grow: number; dark: number; thick: number; drag: number; seed: number }

export class Air {
  /** All of it. Out of the scene it costs nothing. */
  group = new THREE.Group();
  /** Of the lamps, then of headlights that are still on, then of the flashlights of teammates. */
  #beams: THREE.InstancedMesh;
  #strength: THREE.InstancedBufferAttribute;
  #motes: THREE.Points;
  #puffs: THREE.InstancedMesh;
  #info = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4);
  #pool: Puff[] = Array.from({ length: PUFFS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 1, life: 1, size: 0, grow: 0, dark: 0, thick: 0, drag: 0, seed: Math.random() * 40 }));
  #next = 0;
  #wait = 0;
  #sparkIn = 2;
  #lamps: Lamps;
  #manholes: Point[];
  #headlights: number;
  #torches = 0;

  constructor(scene: THREE.Scene, lamps: Lamps, manholes: Point[], headlights: Prop[]) {
    this.#lamps = lamps;
    this.#manholes = manholes;
    this.#headlights = headlights.length;
    const cone = new THREE.ConeGeometry(1, 1, 28, 4, true).translate(0, -0.5, 0), { sources } = lamps, n = sources.length + headlights.length + MAX_PLAYERS;
    this.#strength = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    cone.setAttribute('glow', this.#strength);
    this.#beams = new THREE.InstancedMesh(cone, new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */`
        attribute vec3 glow; varying vec3 vGlow, vN, vV; varying float vDown;
        void main() {
          vGlow = glow; vDown = -position.y;
          mat4 m = modelViewMatrix * instanceMatrix; vec4 p = m * vec4(position, 1.0);
          vec3 out3 = normalize(vec3(normal.x, 0.0, normal.z)); // the point of the cone has one for each side
          vN = normalize(mat3(m) * (out3 / vec3(dot(instanceMatrix[0], instanceMatrix[0]), 1.0, dot(instanceMatrix[2], instanceMatrix[2]))));
          vV = -p.xyz; gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vGlow, vN, vV; varying float vDown;
        void main() {
          float facing = abs(dot(normalize(vN), normalize(vV))); // thin towards the outline, so no edge can be seen
          float k = facing * facing * facing * pow(1.0 - vDown, 2.0) * smoothstep(0.0, 0.03, vDown) * smoothstep(0.4, 2.5, length(vV));
          gl_FragColor = vec4(vGlow * k, 1.0);
        }`,
    }), n);
    sources.forEach((s, i) => { const long = s.spin || i >= lamps.lampCount ? 5 : 5.4; this.#aim(i, s.pos, _v.subVectors(s.aim, s.pos).normalize().clone(), long, long * Math.tan(s.angle) * 0.62); });
    headlights.forEach((h, i) => this.#aim(sources.length + i, _w.set(h.x, h.y, h.z), _v.set(h.dx, -0.06, h.dz).normalize().clone(), 6.5, 1.5));
    this.#beams.frustumCulled = false;
    this.#beams.renderOrder = 5;

    const spots = new Float32Array(MOTES * 3).map(() => Math.random());
    const dust = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(spots, 3));
    this.#motes = new THREE.Points(dust, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, light: { value: new THREE.Color() }, tall: { value: 1 } },
      vertexShader: /* glsl */`
        uniform float time, tall; varying float vA, vAsh;
        void main() {
          vec3 r = position; vAsh = step(0.72, fract(r.x * 97.0)); float t = time * (0.5 + r.y);
          vec3 p = r * vec3(18.0, 8.0, 18.0) + vec3(time * 0.35 + sin(t * 0.7 + r.z * 40.0) * 0.5, -time * mix(0.05, 0.42, vAsh) + sin(t + r.x * 40.0) * 0.2, cos(t * 0.6 + r.y * 30.0) * 0.5);
          p = mod(p - cameraPosition, vec3(18.0, 8.0, 18.0)) - vec3(9.0, 4.0, 9.0); // always around the eye
          vec4 v = viewMatrix * vec4(p + cameraPosition, 1.0);
          vA = smoothstep(9.0, 5.0, length(p)) * smoothstep(0.4, 1.2, -v.z);
          gl_Position = projectionMatrix * v; gl_PointSize = max(1.0, mix(0.009, 0.022, vAsh) * tall / max(0.1, -v.z));
        }`,
      fragmentShader: 'uniform vec3 light; varying float vA, vAsh; void main() { vec2 p = gl_PointCoord - 0.5; if (dot(p, p) > 0.25) discard; gl_FragColor = vec4(light * mix(1.0, 0.45, vAsh), vA * mix(0.35, 0.75, vAsh)); }',
    }));
    this.#motes.frustumCulled = false;
    this.#motes.renderOrder = 6;

    const sheet = new THREE.PlaneGeometry(1, 1);
    sheet.setAttribute('info', this.#info);
    this.#puffs = new THREE.InstancedMesh(sheet, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { light: { value: new THREE.Color() } },
      vertexShader: /* glsl */`
        attribute vec4 info; varying vec2 vUv; varying vec4 vInfo; varying float vNear;
        void main() {
          vUv = uv; vInfo = info; float a = info.w + info.x * 0.8; vec3 at = instanceMatrix[3].xyz; float size = instanceMatrix[0].x;
          vec4 v = viewMatrix * vec4(at, 1.0); vNear = smoothstep(0.25, 1.4, -v.z);
          v.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * size; gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */`
        uniform vec3 light; varying vec2 vUv; varying vec4 vInfo; varying float vNear;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
        void main() {
          vec2 p = vUv * 2.0 - 1.0; float cloud = n(vUv * 3.0 + vInfo.w) * 0.6 + n(vUv * 7.0 - vInfo.w) * 0.4;
          float a = smoothstep(1.0, 0.1, length(p) + (cloud - 0.5) * 0.9) * vInfo.z * smoothstep(0.0, 0.12, vInfo.x) * (1.0 - vInfo.x) * vNear;
          if (a < 0.004) discard;
          gl_FragColor = vec4(light * mix(1.0, 0.18, vInfo.y) * (0.7 + cloud * 0.5), a);
        }`,
    }), PUFFS);
    this.#puffs.frustumCulled = false;
    this.#puffs.renderOrder = 7;
    scene.add(this.group.add(this.#beams, this.#motes, this.#puffs));
  }

  #aim(i: number, at: THREE.Vector3, dir: THREE.Vector3, long: number, wide: number) { this.#beams.setMatrixAt(i, _m.compose(at, _q.setFromUnitVectors(UP, dir), _s.set(wide, long, wide))); }

  /** The beams of flashlights, from where, which way and how long. */
  shine(torches: { at: THREE.Vector3; dir: THREE.Vector3; long: number }[], k: number) {
    const from = this.#lamps.sources.length + this.#headlights, n = Math.min(MAX_PLAYERS, torches.length);
    for (let i = 0; i < Math.max(n, this.#torches); i++) {
      const on = i < n ? k : 0;
      this.#strength.setXYZ(from + i, 0.22 * on, 0.19 * on, 0.14 * on);
      if (i < n) { const { at, dir, long } = torches[i]; this.#aim(from + i, at, dir, long, long * 0.32); }
    }
    if (n) this.#beams.instanceMatrix.needsUpdate = true;
    this.#torches = n;
  }

  /** From 0, fast, to 2. */
  set quality(level: number) { this.#motes.geometry.setDrawRange(0, [0, 200, MOTES][level]); }

  /** @param dark from 0, steam, to 1, soot @param thick how much it hides @param out blown along the ground that fast, and soon stopped by the air */
  puff(at: Point, { up = 0.7, size = 0.35, grow = 0.9, life = 3, dark = 0.5, thick = 0.35, spread = 0.15, out = undefined as [x: number, z: number] | undefined } = {}) {
    if (!this.group.parent) return;
    const f = this.#pool[this.#next];
    this.#next = (this.#next + 1) % PUFFS;
    f.p.set(at.x + (Math.random() - 0.5) * spread, at.y, at.z + (Math.random() - 0.5) * spread);
    f.v.set((Math.random() - 0.5) * 0.3 + 0.12, up * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * 0.3);
    if (out) { f.v.x = out[0]; f.v.z = out[1]; }
    Object.assign(f, { drag: out ? 2.2 : 0, t: 0, life: life * (0.7 + Math.random() * 0.6), size: size * (0.7 + Math.random() * 0.6), grow, dark, thick });
  }

  /** @param light how bright the surroundings are @param tall height of the picture in pixels */
  update(dt: number, time: number, eye: THREE.Vector3, dark: number, light: THREE.Color, tall: number, fx: Effects) {
    const { sources, level, fires } = this.#lamps, on = switchedOn(dark), k = 0.05 + on * 0.1;
    sources.forEach((s, i) => this.#strength.setXYZ(i, s.color.r * k * level[i], s.color.g * k * level[i], s.color.b * k * level[i]));
    for (let i = 0; i < this.#headlights; i++) this.#strength.setXYZ(sources.length + i, 0.13 * on, 0.12 * on, 0.09 * on);
    this.#strength.needsUpdate = true;
    this.#beams.visible = on > 0;
    const motes = (this.#motes.material as THREE.ShaderMaterial).uniforms;
    motes.time.value = time; motes.tall.value = tall; motes.light.value.copy(light).multiplyScalar(0.55).addScalar(0.02 * on);
    ((this.#puffs.material as THREE.ShaderMaterial).uniforms.light.value as THREE.Color).copy(light).multiplyScalar(0.4).addScalar(0.035);

    const near = (p: Point) => Math.hypot(p.x - eye.x, p.z - eye.z) < 34;
    this.#wait -= dt;
    if (this.#wait <= 0 && dt > 0) {
      this.#wait = 0.22;
      for (const f of fires) if (near(f)) {
        this.puff(_w.copy(f).setY(f.y + 1), { dark: 0.85, thick: 0.3, up: 1.1, life: 3.2, size: 0.45 });
        if (Math.random() < 0.5) fx.burst(_w, { n: 1, color: '#ff9a3c', shine: 5, speed: 1, size: 0.013, life: 1.2, gravity: -0.8 });
      }
      this.#manholes.forEach((m, i) => { if (near(m) && Math.sin(time * 0.5 + i * 2) > -0.4) this.puff(_w.set(m.x, m.y + 0.1, m.z), { dark: 0, thick: 0.17, up: 0.8, life: 3.4, size: 0.5, spread: 0.4 }); });
    }
    this.#sparkIn -= dt;
    if (this.#sparkIn <= 0) { // a bare wire at a lamp that sparks, one of them at a time
      this.#sparkIn = 0.3 + Math.random() * 1.7;
      const wires = sources.filter((x) => x.sparks && near(x.pos)), s = wires[Math.floor(Math.random() * wires.length)];
      if (s) fx.burst(s.pos, { n: 9, color: '#cfe4ff', shine: 7, speed: 2.4, size: 0.014, life: 0.7, gravity: 9 });
    }
    this.#pool.forEach((f, i) => {
      if (f.t < 1) { f.t += dt / f.life; f.p.addScaledVector(f.v, dt); f.v.y *= Math.exp(-dt * 0.3); if (f.drag) { const k = Math.exp(-dt * f.drag); f.v.x *= k; f.v.z *= k; } f.size += f.grow * dt * 0.5; }
      this.#puffs.setMatrixAt(i, _m.makeScale(f.t < 1 ? f.size : 0, 1, 1).setPosition(f.p));
      this.#info.setXYZW(i, Math.min(1, f.t), f.dark, f.thick, f.seed);
    });
    this.#puffs.instanceMatrix.needsUpdate = this.#info.needsUpdate = true;
  }
}
