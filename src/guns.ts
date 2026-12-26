import * as THREE from 'three';
import { box, tube, merge, sharedMaterial } from './lowpoly.ts';
import type { Triple } from './sim/util.ts';
import { GUNS, type GunKind } from './sim/weapons.ts';

export interface Gun extends THREE.Group {
  userData: {
    /** The part that is pulled back: pistol slide, shotgun pump, SMG cocking handle, sniper bolt. */
    slide: THREE.Mesh;
    /** The part that is replaced: the magazine, or the shell going into the shotgun. */
    mag: THREE.Mesh;
    /** The cartridges at the top of the magazine. */
    rounds: THREE.Mesh;
    muzzle: THREE.Object3D;
    /** Where the other hand goes. */
    support: Triple;
    /** The burst of light at the muzzle, hidden until the gun fires. */
    star: THREE.Mesh;
  };
}
export type GunSet = Record<GunKind, Gun>;
type Shape = 'body' | 'slide' | 'mag' | 'rounds';
interface GunParts extends Record<Shape, THREE.BufferGeometry[]> { muzzle: Triple; support: Triple }

// Guns point down -Z with the grip near the origin.
const STEEL = '#3b4048', DARK = '#1e2126', WOOD = '#7a4a26', LIGHT = '#6a727c', GUNMETAL = '#363b43', GREY = '#555d68', BRASS = '#d8b24a';
const X90: Triple = [Math.PI / 2, 0, 0];

const PARTS: Record<GunKind, GunParts> = {
  pistol: {
    body: [
      box(0.04, 0.05, 0.2, DARK, { p: [0, 0.03, -0.08] }), box(0.036, 0.13, 0.055, WOOD, { p: [0, -0.05, 0.0], r: [0.22, 0, 0] }),
      box(0.012, 0.012, 0.06, STEEL, { p: [0, -0.025, -0.06] }), box(0.008, 0.016, 0.01, LIGHT, { p: [0, 0.085, -0.17] }),
    ],
    slide: [box(0.042, 0.04, 0.22, LIGHT, { p: [0, 0.06, -0.08] }), box(0.044, 0.03, 0.04, STEEL, { p: [0, 0.06, 0.005] })],
    mag: [box(0.026, 0.12, 0.04, LIGHT, { p: [0, -0.05, 0], r: [0.22, 0, 0] }), box(0.04, 0.014, 0.062, STEEL, { p: [0, -0.12, -0.016], r: [0.22, 0, 0] })],
    rounds: [tube(0.009, 0.009, 0.034, BRASS, { p: [0, 0.014, -0.003], r: X90 })],
    muzzle: [0, 0.06, -0.21], support: [0.01, -0.05, -0.01],
  },
  shotgun: {
    body: [
      tube(0.017, 0.017, 0.62, STEEL, { p: [0, 0.055, -0.42], r: X90 }), tube(0.015, 0.015, 0.5, DARK, { p: [0, 0.02, -0.36], r: X90 }),
      box(0.05, 0.075, 0.22, DARK, { p: [0, 0.035, -0.03] }), box(0.042, 0.1, 0.06, WOOD, { p: [0, -0.035, 0.075], r: [0.5, 0, 0] }),
      box(0.042, 0.1, 0.27, WOOD, { p: [0, -0.02, 0.21], r: [0.16, 0, 0] }), box(0.044, 0.12, 0.025, DARK, { p: [0, -0.045, 0.345], r: [0.16, 0, 0] }),
      box(0.01, 0.014, 0.01, BRASS, { p: [0, 0.08, -0.71] }),
    ],
    slide: [box(0.055, 0.05, 0.17, WOOD, { p: [0, 0.015, -0.38] })],
    mag: [tube(0.014, 0.014, 0.055, '#a8322a', { p: [0, 0.02, -0.105], r: X90 })],
    rounds: [tube(0.0155, 0.0155, 0.018, BRASS, { p: [0, 0.02, -0.07], r: X90 })],
    muzzle: [0, 0.055, -0.74], support: [0.01, -0.02, -0.38],
  },
  // A compact submachine gun: fat ribbed handguard, hooded front sight, curved magazine, sliding stock.
  smg: {
    body: [
      box(0.046, 0.05, 0.3, GREY, { p: [0, 0.05, -0.08], tx: 0.8 }), tube(0.023, 0.023, 0.3, GUNMETAL, { p: [0, 0.076, -0.08], r: X90, seg: 8 }),
      box(0.04, 0.045, 0.17, GUNMETAL, { p: [0, 0.008, -0.005] }), box(0.042, 0.05, 0.062, GUNMETAL, { p: [0, 0.01, -0.125] }),
      box(0.038, 0.12, 0.052, GUNMETAL, { p: [0, -0.06, 0.05], r: [0.3, 0, 0] }),
      box(0.012, 0.006, 0.08, GREY, { p: [0, -0.045, -0.03] }), box(0.01, 0.03, 0.008, GREY, { p: [0, -0.03, -0.068] }), box(0.008, 0.026, 0.01, LIGHT, { p: [0, -0.024, -0.025], r: [-0.3, 0, 0] }),
      box(0.058, 0.062, 0.17, GUNMETAL, { p: [0, 0.048, -0.315], tx: 0.75 }),
      ...[-0.26, -0.3, -0.34, -0.38].map((z) => box(0.061, 0.05, 0.012, GREY, { p: [0, 0.042, z], tx: 0.8 })),
      tube(0.012, 0.012, 0.19, GREY, { p: [0, 0.092, -0.315], r: X90 }),
      tube(0.011, 0.011, 0.09, LIGHT, { p: [0, 0.055, -0.435], r: X90 }), tube(0.018, 0.018, 0.04, GUNMETAL, { p: [0, 0.055, -0.47], r: X90, seg: 8 }),
      ...[0, 1, 2, 3, 4, 5].map((k) => box(0.016, 0.006, 0.02, GREY, { p: [Math.sin(k * Math.PI / 3) * 0.017, 0.118 + Math.cos(k * Math.PI / 3) * 0.017, -0.395], r: [0, 0, -k * Math.PI / 3] })),
      box(0.004, 0.02, 0.006, LIGHT, { p: [0, 0.108, -0.395] }),
      tube(0.011, 0.011, 0.022, GREY, { p: [0, 0.102, 0.045], r: X90, seg: 8 }), box(0.018, 0.012, 0.03, GUNMETAL, { p: [0, 0.096, 0.045] }),
      box(0.05, 0.06, 0.022, GUNMETAL, { p: [0, 0.05, 0.08] }),
      box(0.009, 0.012, 0.2, LIGHT, { p: [0.021, 0.062, 0.18] }), box(0.009, 0.012, 0.2, LIGHT, { p: [-0.021, 0.062, 0.18] }),
      box(0.05, 0.05, 0.022, GUNMETAL, { p: [0, 0.055, 0.285] }), box(0.034, 0.1, 0.02, GUNMETAL, { p: [0, 0.0, 0.292], r: [-0.12, 0, 0] }),
    ],
    slide: [box(0.036, 0.012, 0.014, LIGHT, { p: [-0.024, 0.094, -0.3] })],
    mag: [
      box(0.028, 0.075, 0.05, GREY, { p: [0, -0.045, -0.128], r: [0.05, 0, 0] }), box(0.028, 0.07, 0.05, GREY, { p: [0, -0.107, -0.14], r: [0.22, 0, 0] }),
      box(0.028, 0.065, 0.05, GREY, { p: [0, -0.163, -0.16], r: [0.4, 0, 0] }), box(0.032, 0.012, 0.056, GUNMETAL, { p: [0, -0.194, -0.173], r: [0.4, 0, 0] }),
    ],
    rounds: [tube(0.009, 0.009, 0.04, BRASS, { p: [0, -0.006, -0.126], r: X90 })],
    muzzle: [0, 0.055, -0.5], support: [0.01, 0.01, -0.31],
  },
  // Bolt action with a long barrel and a telescopic sight.
  sniper: {
    body: [
      tube(0.013, 0.017, 0.62, GREY, { p: [0, 0.062, -0.58], r: [-Math.PI / 2, 0, 0] }), tube(0.024, 0.024, 0.08, GUNMETAL, { p: [0, 0.062, -0.92], r: X90, seg: 8 }),
      box(0.042, 0.05, 0.28, GUNMETAL, { p: [0, 0.058, -0.14] }), box(0.054, 0.052, 0.4, '#56613f', { p: [0, 0.018, -0.33], tx: 0.9 }),
      box(0.05, 0.055, 0.2, '#56613f', { p: [0, 0.01, -0.04] }), box(0.042, 0.115, 0.055, '#4a5437', { p: [0, -0.055, 0.065], r: [0.42, 0, 0] }),
      box(0.045, 0.085, 0.24, '#56613f', { p: [0, -0.005, 0.2], r: [0.1, 0, 0] }), box(0.04, 0.03, 0.14, '#4a5437', { p: [0, 0.05, 0.21] }), box(0.047, 0.125, 0.025, GUNMETAL, { p: [0, -0.015, 0.325] }),
      box(0.012, 0.006, 0.08, GREY, { p: [0, -0.04, -0.03] }),
      tube(0.018, 0.018, 0.26, GUNMETAL, { p: [0, 0.125, -0.13], r: X90, seg: 8 }), tube(0.031, 0.024, 0.08, GUNMETAL, { p: [0, 0.125, -0.285], r: [-Math.PI / 2, 0, 0], seg: 8 }),
      tube(0.026, 0.022, 0.06, GUNMETAL, { p: [0, 0.125, 0.02], r: X90, seg: 8 }), tube(0.026, 0.026, 0.004, '#6fa8d8', { p: [0, 0.125, -0.327], r: X90, seg: 8 }),
      tube(0.012, 0.012, 0.03, GREY, { p: [0, 0.15, -0.12] }), box(0.016, 0.035, 0.022, GREY, { p: [0, 0.095, -0.2] }), box(0.016, 0.035, 0.022, GREY, { p: [0, 0.095, -0.06] }),
      tube(0.007, 0.007, 0.24, LIGHT, { p: [0.022, -0.005, -0.42], r: X90 }), tube(0.007, 0.007, 0.24, LIGHT, { p: [-0.022, -0.005, -0.42], r: X90 }),
    ],
    slide: [tube(0.009, 0.009, 0.1, LIGHT, { p: [0, 0.065, 0.0], r: X90 }), tube(0.006, 0.006, 0.06, LIGHT, { p: [0.038, 0.052, 0.01], r: [0, 0, 1.2] }), box(0.02, 0.02, 0.02, GUNMETAL, { p: [0.068, 0.042, 0.01] })],
    mag: [box(0.034, 0.06, 0.085, GREY, { p: [0, -0.035, -0.14] })],
    rounds: [tube(0.009, 0.009, 0.075, BRASS, { p: [0, -0.002, -0.14], r: X90 })],
    muzzle: [0, 0.062, -0.97], support: [0.01, -0.01, -0.36],
  },
};
const geo: Partial<Record<GunKind, Record<Shape, THREE.BufferGeometry>>> = {};
const starGeo = new THREE.OctahedronGeometry(0.07, 0), starMat = new THREE.MeshBasicMaterial({ color: '#ffdf9a' });

export function makeGun(kind: GunKind) {
  const p = PARTS[kind], shape = (geo[kind] ??= { body: merge(p.body), slide: merge(p.slide), mag: merge(p.mag), rounds: merge(p.rounds) });
  const g = new THREE.Group() as Gun;
  const [body, slide, mag, rounds] = [shape.body, shape.slide, shape.mag, shape.rounds].map((s) => new THREE.Mesh(s, sharedMaterial));
  body.castShadow = slide.castShadow = mag.castShadow = true;
  mag.add(rounds);
  mag.visible = kind !== 'shotgun'; // a shell only shows on its way into the gun
  const muzzle = new THREE.Object3D();
  muzzle.position.set(...p.muzzle);
  const star = new THREE.Mesh(starGeo, starMat);
  star.scale.set(1, 1, 2.2);
  star.visible = false;
  muzzle.add(star);
  g.add(body, slide, mag, muzzle);
  g.userData = { slide, mag, rounds, muzzle, support: p.support, star };
  return g;
}

/** All of a gun in one piece around its middle, for one on the ground. */
export const gunShape = (kind: GunKind) => { const { body, slide, mag } = PARTS[kind]; return merge([...body, ...slide, ...mag]).center(); };

let armGeo: THREE.BufferGeometry | undefined;
/** Gloved forearm for the first-person view; the hand is at the origin, elbow towards +Z. */
export function makeArm() {
  armGeo ??= merge([
    box(0.075, 0.08, 0.1, '#26292e', { p: [0, 0, 0.0] }), box(0.082, 0.085, 0.05, '#17191c', { p: [0, 0, 0.07] }),
    box(0.1, 0.1, 0.62, '#b5452f', { p: [0, -0.005, 0.39] }),
  ]);
  return new THREE.Mesh(armGeo, sharedMaterial);
}


/** Every gun at once in a character's hands, to be shown one at a time. */
export function makeGunSet(mount: THREE.Object3D) {
  const set = {} as GunSet;
  for (const k of GUNS) { set[k] = makeGun(k); mount.add(set[k]); }
  return set;
}
