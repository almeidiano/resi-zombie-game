import * as THREE from 'three';
import { box, cone, madeOf, merge, sharedMaterial, tube } from './lowpoly.ts';
import { grenadeShape, roundShape } from './grenades.ts';
import { gunShape } from './guns.ts';
import { hatDrop } from './hats.ts';
import { lifeOf, type Drop } from './sim/pickups.ts';
import { isGunDrop, type PickupKind } from './sim/weapons.ts';

let geo: Record<PickupKind, THREE.BufferGeometry> | undefined;
const ringGeo = new THREE.RingGeometry(0.4, 0.5, 20).rotateX(-Math.PI / 2);
const ringMat = (color: string) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false });
const RING: Record<PickupKind, THREE.Material> = { pistol: ringMat('#ffd23f'), shotgun: ringMat('#ff8a2e'), smg: ringMat('#4fb3ff'), sniper: ringMat('#c58bff'), rifle: ringMat('#ff5470'), med: ringMat('#f4f1ea'), grenade: ringMat('#8fd14a'), launcher: ringMat('#ff3b24'), vest: ringMat('#3f6bff'), battery: ringMat('#2fd65a'), 'gun-shotgun': ringMat('#3df5e6'), 'gun-smg': ringMat('#3df5e6'), 'gun-sniper': ringMat('#3df5e6'), 'gun-rifle': ringMat('#3df5e6'), 'hat-pan': ringMat('#ff8fd0'), 'hat-cone': ringMat('#ff8fd0'), 'hat-helmet': ringMat('#ff8fd0') };

const BRASS = '#d9a93a', COPPER = '#b8683a', STEEL = '#3a4049', GUNSTEEL = '#4b463f';
const round = (x: number, y: number, z: number, r: number, h: number) => [tube(r, r, h, BRASS, { p: [x, y + h / 2, z] }), cone(r, r * 2.4, COPPER, { p: [x, y + h + r * 1.2, z], seg: 6 })];
const shell = (x: number, z: number, y = -0.2, tilt = 0) => [
  tube(0.075, 0.075, 0.3, '#c8321f', { p: [x, y + 0.23, z], r: [0, 0, tilt], seg: 8 }),
  tube(0.082, 0.086, 0.1, BRASS, { p: [x + Math.sin(tilt) * 0.19, y + 0.04, z], r: [0, 0, tilt], seg: 8 }),
];

/** An open carton of short rounds. */
const pistolAmmo = () => [
  box(0.44, 0.2, 0.3, '#5d6b3c', { p: [0, -0.08, 0] }), box(0.45, 0.06, 0.31, '#e9dfc0', { p: [0, -0.08, 0] }),
  ...[-0.14, 0, 0.14].flatMap((x) => [-0.075, 0.075].flatMap((z) => round(x, 0, z, 0.045, 0.1))),
];
/** Three shells standing together. */
const shotgunAmmo = () => [...shell(-0.1, 0.06), ...shell(0.1, 0.06), ...shell(0, -0.11)];
/** A curved magazine with a round on top. */
const smgAmmo = () => [
  box(0.17, 0.2, 0.11, STEEL, { p: [0, 0.14, 0] }), box(0.17, 0.2, 0.11, STEEL, { p: [0.025, -0.04, 0], r: [0, 0, 0.22] }),
  box(0.17, 0.2, 0.11, STEEL, { p: [0.085, -0.21, 0], r: [0, 0, 0.44] }), box(0.21, 0.05, 0.14, '#23272d', { p: [0.13, -0.31, 0], r: [0, 0, 0.44] }),
  ...[-0.02, 0.16].map((y) => box(0.13, 0.03, 0.12, '#6d7683', { p: [y < 0 ? 0.02 : 0, y, 0], r: [0, 0, y < 0 ? 0.2 : 0] })),
  tube(0.04, 0.04, 0.13, BRASS, { p: [0.03, 0.27, 0], r: [0, 0, Math.PI / 2] }), cone(0.04, 0.1, COPPER, { p: [-0.085, 0.27, 0], r: [0, 0, Math.PI / 2], seg: 6 }),
];
/** Long rounds side by side in a clip. */
const sniperAmmo = () => [box(0.42, 0.07, 0.14, STEEL, { p: [0, -0.24, 0] }), ...[-0.14, 0, 0.14].flatMap((x) => round(x, -0.22, 0, 0.05, 0.34))];
/** A straight magazine with a round on top, and two more beside it. */
const rifleAmmo = () => [
  box(0.25, 0.46, 0.1, GUNSTEEL, { p: [0, -0.04, 0] }), box(0.28, 0.05, 0.13, '#2b2925', { p: [0, -0.285, 0] }), ...[-0.05, 0.05].map((x) => box(0.018, 0.4, 0.112, '#6b645a', { p: [x, -0.04, 0] })),
  tube(0.036, 0.036, 0.17, BRASS, { p: [0.03, 0.225, 0], r: [0, 0, Math.PI / 2] }), cone(0.036, 0.11, COPPER, { p: [-0.11, 0.225, 0], r: [0, 0, Math.PI / 2], seg: 6 }),
  ...[-0.045, 0.045].flatMap((z) => round(0.2, -0.31, z, 0.036, 0.24)),
];

/** Two cells side by side, green at the top end. */
const batteryCells = () => [-0.12, 0.12].flatMap((x) => [
  tube(0.1, 0.1, 0.3, '#23272d', { p: [x, -0.07, 0], seg: 10 }), tube(0.102, 0.102, 0.13, '#3fd45f', { p: [x, 0.145, 0], seg: 10 }),
  tube(0.042, 0.042, 0.06, '#c9ced6', { p: [x, 0.24, 0], seg: 8 }),
]);

/** Draws the drops in a list. */
export class PickupView {
  scene: THREE.Scene;
  shown = new Map<number, THREE.Group>();
  geo: Record<PickupKind, THREE.BufferGeometry>;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.geo = geo ??= madeOf('metal', { cloth: ['#2c3a55', '#3d4f72', '#4a6190'], paint: ['#5d6b3c', '#e9dfc0', '#ece8de', '#c62a22', '#c8321f', '#23272d', '#3fd45f'] }, () => ({
      pistol: merge(pistolAmmo()),
      shotgun: merge(shotgunAmmo()),
      smg: merge(smgAmmo()),
      sniper: merge(sniperAmmo()),
      rifle: merge(rifleAmmo()),
      med: merge([
        box(0.42, 0.28, 0.2, '#ece8de'), box(0.2, 0.06, 0.21, '#c62a22'), box(0.06, 0.2, 0.21, '#c62a22'), box(0.16, 0.05, 0.06, '#8b8779', { p: [0, 0.17, 0] }),
      ]),
      'gun-shotgun': gunShape('shotgun').scale(1.2, 1.2, 1.2), 'gun-smg': gunShape('smg').scale(1.3, 1.3, 1.3), 'gun-sniper': gunShape('sniper').scale(1.2, 1.2, 1.2), 'gun-rifle': gunShape('rifle').scale(1.2, 1.2, 1.2),
      'hat-pan': hatDrop('pan'), 'hat-cone': hatDrop('cone'), 'hat-helmet': hatDrop('helmet'),
      battery: merge(batteryCells()),
      grenade: grenadeShape().clone().scale(2.6, 2.6, 2.6),
      launcher: roundShape().clone().scale(3.4, 3.4, 3.4),
      vest: merge([
        box(0.42, 0.4, 0.2, '#2c3a55', { tx: 0.9 }), box(0.28, 0.22, 0.03, '#4a6190', { p: [0, 0.04, 0.115] }),
        ...[-0.12, 0, 0.12].map((x) => box(0.1, 0.09, 0.05, '#3d4f72', { p: [x, -0.13, 0.12] })),
        ...[-0.13, 0.13].map((x) => box(0.08, 0.14, 0.18, '#2c3a55', { p: [x, 0.25, 0] })),
      ]),
    }));
  }

  sync(list: Drop[]) {
    const gone = new Set(this.shown.keys());
    for (const p of list) {
      gone.delete(p.id);
      let g = this.shown.get(p.id);
      if (!g) {
        const m = new THREE.Mesh(this.geo[p.kind], sharedMaterial), halo = new THREE.Mesh(ringGeo, RING[p.kind]);
        m.castShadow = true;
        halo.position.y = 0.12;
        if (isGunDrop(p.kind)) halo.scale.setScalar(1.6);
        g = new THREE.Group();
        g.position.set(p.x, p.y, p.z);
        g.add(m, halo);
        this.scene.add(g);
        this.shown.set(p.id, g);
      }
      g.children[0].rotation.y = p.t * 1.8;
      g.children[0].position.y = 0.5 + Math.sin(p.t * 3) * 0.07;
      g.visible = !(p.t > lifeOf(p.kind) - 7 && Math.sin(p.t * 14) > 0);
    }
    for (const id of gone) { this.shown.get(id)?.removeFromParent(); this.shown.delete(id); }
  }

  clear() { this.sync([]); }
}
