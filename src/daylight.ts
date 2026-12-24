import * as THREE from 'three';
import type { DayMoment, DayPart } from './sim/daytime.ts';
import { clamp, lerp, type Point } from './sim/util.ts';

/** How a time of day looks. A light is a colour and a strength; the hemisphere has one colour from above and one from below. */
interface Look {
  /** From straight up over the horizon to straight down, at the heights in SKY. The fog takes the fourth, just below the horizon. */
  sky: [string, string, string, string, string];
  fog: number;
  hemi: [string, string, number];
  /** The sun or the moon, whichever is up. */
  light: [string, number];
  stars: number;
  /** The flashlight, which is hard to see in the sun. */
  torch: number;
  /** How much of the condo shows on the minimap, from 0 to 1. Its dots stay bright. */
  map: number;
}

const DAY: Look = { sky: ['#3d7cc0', '#79aede', '#c3dbea', '#b6cddb', '#8c9fa9'], fog: 0.006, hemi: ['#cfe2f7', '#9a8b74', 2], light: ['#fff0d4', 3.2], stars: 0, torch: 1, map: 0.62 };
const SUNSET: Look = { sky: ['#2c3c6b', '#8a6a86', '#f0955a', '#c98263', '#5c4a55'], fog: 0.009, hemi: ['#c99aa0', '#6e5a50', 1.7], light: ['#ff9a52', 3], stars: 0, torch: 3, map: 0.5 };
/** Between sun and moon, when neither shines: the light changes places without anyone seeing it. */
const DUSK: Look = { sky: ['#121a35', '#333a60', '#8a6478', '#57506b', '#2c2e44'], fog: 0.011, hemi: ['#8288b5', '#6a5f5a', 1.9], light: ['#000000', 0], stars: 0.35, torch: 5, map: 0.36 };
const NIGHT: Look = { sky: ['#020306', '#05080e', '#0f131b', '#0c0f16', '#080a0f'], fog: 0.0125, hemi: ['#7387b0', '#6e6254', 0.35], light: ['#b4c4e6', 0.5], stars: 1, torch: 5, map: 0.18 };
const DAWN: Look = { sky: ['#3a5688', '#9a92b4', '#f3b79a', '#cfa39a', '#6d6670'], fog: 0.0115, hemi: ['#b9a9c4', '#75655c', 1.8], light: ['#ffbd8a', 2.6], stars: 0, torch: 3, map: 0.5 };

const SET = 0.7, RISE = 0.3; // when the sun goes in the sunset, and comes in the dawn
/** What each part of the day passes through, and when, from 0 to 1. Each has to begin as the one before it ends. */
const LOOKS: Record<DayPart, [number, Look][]> = {
  day: [[0, DAY], [1, DAY]],
  sunset: [[0, DAY], [0.4, SUNSET], [SET, DUSK], [1, NIGHT]],
  night: [[0, NIGHT], [1, NIGHT]],
  dawn: [[0, NIGHT], [RISE, DUSK], [0.6, DAWN], [1, DAY]],
};

const MOON = new THREE.Vector3(-34, 62, 26).normalize();
const FAR = 75; // metres from the player to the light, for its shadows
const SKY = [0, 0.34, 0.49, 0.52, 1]; // 0 is straight up, 0.5 the horizon

/** Colours times their strength, so that a light that fades in does not bring the colour of the last one. */
const lit = (color: string, strength: number) => new THREE.Color(color).multiplyScalar(strength);
const prepare = (l: Look) => ({
  sky: l.sky.map((c) => new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace)), // kept as written: the sky is blended and drawn in screen colours
  above: lit(l.hemi[0], l.hemi[2]), below: lit(l.hemi[1], l.hemi[2]), light: lit(...l.light), fog: l.fog, stars: l.stars, torch: l.torch, map: l.map,
});
const ready = new Map([DAY, SUNSET, DUSK, NIGHT, DAWN].map((l) => [l, prepare(l)]));

/** Which way the sun is: low at both ends of its way, high at noon. */
function sunAt(part: DayPart, share: number, out: THREE.Vector3) {
  const way = part === 'day' ? lerp(0.15, 0.85, share) : part === 'dawn' ? 0.15 * clamp((share - RISE) / (1 - RISE), 0, 1) : lerp(0.85, 1, clamp(share / SET, 0, 1));
  return out.set(Math.cos(way * Math.PI) * 0.9, 0.06 + Math.sin(way * Math.PI) * 1.05, 0.45).normalize();
}

function starMap() {
  const w = 2048, h = 1024, data = new Uint8Array(w * h);
  for (let i = 0; i < 420; i++) data[Math.floor(h * (0.55 + Math.random() * 0.36)) * w + Math.floor(Math.random() * w)] = 60 + Math.random() * 195;
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Sky, fog, sun and moon over the condo, for every time of day: only light and air, no added scenery. */
export class Daylight {
  /** Sun and moon take turns: a second light with shadows would cost too much. */
  light = new THREE.DirectionalLight('#fff', 1);
  hemi = new THREE.HemisphereLight('#fff', '#fff', 1);
  fog = new THREE.FogExp2('#fff', 0.01);
  /** How strong the flashlight looks at this time of day. */
  torch = 0;
  /** How bright the minimap is at this time of day. */
  map = 0;
  uniforms = {
    sky: { value: SKY.map(() => new THREE.Color()) }, at: { value: SKY },
    body: { value: new THREE.Vector3() }, glow: { value: new THREE.Color() }, // the sun or the moon
    stars: { value: 0 }, starMap: { value: starMap() },
  };

  constructor(scene: THREE.Scene) {
    const { light } = this, c = light.shadow.camera;
    light.shadow.mapSize.set(2048, 2048);
    c.left = c.bottom = -42; c.right = c.top = 42; c.near = 1; c.far = 150;
    light.shadow.bias = -0.0012;
    light.shadow.normalBias = 0.14;
    const sky = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; // behind everything
        }`,
      fragmentShader: /* glsl */`
        #include <common>
        uniform vec3 sky[5], body, glow;
        uniform float at[5], stars;
        uniform sampler2D starMap;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float up = asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5;
          vec3 c = sky[0];
          for (int i = 1; i < 5; i++) c = mix(c, sky[i], clamp((1.0 - up - at[i - 1]) / (at[i] - at[i - 1]), 0.0, 1.0));
          c = mix(c, vec3(0.86, 0.9, 1.0), texture2D(starMap, vec2(atan(d.z, d.x) / PI2 + 0.5, up)).r * stars);
          float s = max(dot(d, body), 0.0);
          c += glow * (pow(s, 10.0) * 0.05 + pow(s, 250.0) * 0.12 + smoothstep(0.9992, 0.9996, s)) * smoothstep(-0.02, 0.03, d.y);
          gl_FragColor = vec4(c + (rand(gl_FragCoord.xy) - 0.5) / 255.0, 1.0); // the noise hides steps in the colours
        }`,
    }));
    sky.frustumCulled = false;
    sky.renderOrder = 1; // after the map, which hides most of it
    scene.fog = this.fog;
    scene.add(this.hemi, light, light.target, sky);
  }

  /**
   * @param moment the time of day, from dayPart()
   * @param focus where shadows are needed
   */
  update({ part, share }: DayMoment, focus: Point) {
    const stops = LOOKS[part], { uniforms: u, light, hemi, fog } = this;
    const i = stops.findIndex(([at], n) => n > 0 && share <= at);
    const [from, lookA] = stops[i - 1], [to, lookB] = stops[i];
    const a = ready.get(lookA)!, b = ready.get(lookB)!, k = THREE.MathUtils.smoothstep(share, from, to);
    u.sky.value.forEach((c, n) => c.lerpColors(a.sky[n], b.sky[n], k));
    u.stars.value = lerp(a.stars, b.stars, k);
    fog.color.copy(u.sky.value[3]).convertSRGBToLinear();
    fog.density = lerp(a.fog, b.fog, k);
    hemi.color.lerpColors(a.above, b.above, k);
    hemi.groundColor.lerpColors(a.below, b.below, k);
    light.color.lerpColors(a.light, b.light, k);
    u.glow.value.copy(light.color);
    this.torch = lerp(a.torch, b.torch, k);
    this.map = lerp(a.map, b.map, k);

    const moon = part === 'night' || (part === 'sunset' && share > SET) || (part === 'dawn' && share < RISE);
    if (moon) u.body.value.copy(MOON); else sunAt(part, share, u.body.value);
    // Snap to shadow texels, otherwise shadow edges crawl as the player walks.
    const snap = (v: number) => Math.round(v * 24) / 24;
    light.target.position.set(snap(focus.x), 0, snap(focus.z));
    light.position.copy(light.target.position).addScaledVector(u.body.value, FAR);
  }
}
