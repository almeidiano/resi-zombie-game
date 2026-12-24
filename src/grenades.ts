import * as THREE from 'three';
import { ball, box, merge, sharedMaterial, tube } from './lowpoly.ts';
import type { Grenade } from './sim/grenades.ts';

let geo: THREE.BufferGeometry | undefined;
/** Also lies on the ground as a drop, larger. */
export const grenadeShape = () => (geo ??= merge([
  ball(0.075, '#5f7040', { s: [1, 1.2, 1] }), tube(0.028, 0.034, 0.05, '#8b9098', { p: [0, 0.1, 0] }),
  box(0.022, 0.11, 0.016, '#a9b1bf', { p: [0.045, 0.07, 0], r: [0, 0, 0.35] }),
]));
const lampGeo = new THREE.SphereGeometry(0.035, 6, 5), lampMat = new THREE.MeshBasicMaterial({ color: '#ff3b24' });

/** Draws the grenades in a list. */
export class GrenadeView {
  scene: THREE.Scene;
  shown = new Map<number, THREE.Mesh>();

  constructor(scene: THREE.Scene) { this.scene = scene; }

  sync(list: Grenade[], dt: number) {
    const gone = new Set(this.shown.keys());
    for (const g of list) {
      gone.delete(g.id);
      let m = this.shown.get(g.id);
      if (!m) {
        m = new THREE.Mesh(grenadeShape(), sharedMaterial);
        m.castShadow = true;
        const lamp = new THREE.Mesh(lampGeo, lampMat);
        lamp.position.y = 0.14;
        m.add(lamp);
        this.scene.add(m);
        this.shown.set(g.id, m);
      }
      const turn = g.v.length() * dt * 1.2;
      m.position.copy(g.pos);
      m.rotation.x += turn * 1.7; m.rotation.z += turn;
      m.children[0].visible = Math.sin(g.t * (8 + g.t * 9)) > 0; // blinks faster and faster
    }
    for (const id of gone) { this.shown.get(id)?.removeFromParent(); this.shown.delete(id); }
  }

  clear() { this.sync([], 0); }
}
