import { Rig } from './characters.ts';
import type { Scene, Vector3 } from 'three';
import { hitTestRig, poseZombie } from './sim/pose.ts';
import type { ZombieState } from './sim/types.ts';
import type { Hit } from './sim/weapons.ts';

/** `heat` is how much of the glow of being hit is left. */
interface Shown { rig: Rig; heat: number; z: ZombieState }

/** Draws whatever zombies it is given, be they simulated here or received from the server. */
export class ZombieView {
  scene: Scene;
  shown = new Map<number, Shown>();

  constructor(scene: Scene) { this.scene = scene; }

  sync(list: ZombieState[], time: number, dt: number) {
    const gone = new Set(this.shown.keys());
    for (const z of list) {
      gone.delete(z.id);
      let s = this.shown.get(z.id);
      if (!s) {
        s = { rig: new Rig(z.type, { look: z.look }), heat: 0, z };
        this.scene.add(s.rig.root);
        this.shown.set(z.id, s);
      }
      s.z = z;
      s.heat = Math.max(0, s.heat - dt * 7);
      s.rig.material.emissive.setRGB(s.heat * 0.7, s.heat * 0.22, s.heat * 0.16);
      poseZombie(s.rig, z, time);
    }
    for (const id of gone) this.#remove(id);
  }

  /** Lights a zombie up for a moment when it is hit. */
  flash(id: number) { const s = this.shown.get(id); if (s) s.heat = 1; }

  /** Nearest zombie on a ray, as drawn. */
  hitTest(origin: Vector3, dir: Vector3, far: number) {
    let best: Hit | null = null;
    for (const { rig, z } of this.shown.values()) {
      if (z.state === 'dead') continue;
      best = hitTestRig(rig, z, origin, dir, best ? best.dist : far) ?? best;
    }
    return best;
  }

  #remove(id: number) { this.shown.get(id)?.rig.dispose(); this.shown.delete(id); }
  clear() { for (const id of [...this.shown.keys()]) this.#remove(id); }
}
