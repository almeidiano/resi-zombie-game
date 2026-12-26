import { Rig } from './characters.ts';
import { Vector3, type Scene } from 'three';
import type { Ragdoll, Ragdolls } from './ragdoll.ts';
import type { Collision } from './sim/collision.ts';
import { hitTestRig, poseZombie } from './sim/pose.ts';
import { TYPES, type ZombieState } from './sim/types.ts';
import type { Triple } from './sim/util.ts';
import type { Hit } from './sim/weapons.ts';

const SINK = 3;         // seconds a body lies before it sinks into the ground
const BLOW = 1.1;       // speed a bullet or pellet gives a body of normal weight
const HARDEST = 6;      // and what a whole shotgun blast gives at most
const TELEPORT = 20;    // metres per second; whatever is faster did not walk there

interface Shown {
  rig: Rig;
  /** How much of the glow of being hit is left. */
  heat: number;
  z: ZombieState;
  /** Was it standing when last drawn? In single player `z` itself has changed by then. */
  stood: boolean;
  vel: Vector3;
  /** What is left of the push of recent hits, and where the last one landed. */
  blow: Vector3;
  at: Vector3;
  doll?: Ragdoll;
  /** How far below its place the body is drawn. */
  low: number;
}

/** Draws whatever zombies it is given, be they simulated here or received from the server. */
export class ZombieView {
  scene: Scene;
  ragdolls: Ragdolls;
  nav: Collision['nav'];
  shown = new Map<number, Shown>();

  constructor(scene: Scene, ragdolls: Ragdolls, nav: Collision['nav']) {
    this.scene = scene;
    this.ragdolls = ragdolls;
    this.nav = nav;
  }

  sync(list: ZombieState[], time: number, dt: number) {
    const gone = new Set(this.shown.keys());
    for (const z of list) {
      gone.delete(z.id);
      let s = this.shown.get(z.id);
      const known = !!s;
      if (!s) {
        s = { rig: new Rig(z.type, { look: z.look }), heat: 0, z, stood: false, vel: new Vector3(), blow: new Vector3(), at: new Vector3(), low: 0 };
        this.scene.add(s.rig.root);
        this.shown.set(z.id, s);
      }
      const died = s.stood && z.state === 'dead';
      s.stood = z.state !== 'dead';
      s.z = z;
      s.heat = Math.max(0, s.heat - dt * 7);
      s.rig.material.emissive.setRGB(s.heat * 0.7, s.heat * 0.22, s.heat * 0.16);
      if (died) this.#drop(s);
      if (s.doll) this.#lie(s, s.doll, dt);
      else { // also those that were dead before this page saw them
        _was.copy(s.rig.root.position);
        poseZombie(s.rig, z, time);
        if (known && dt > 0) s.vel.subVectors(s.rig.root.position, _was).divideScalar(dt);
        if (s.vel.length() > TELEPORT) s.vel.set(0, 0, 0);
      }
      s.blow.multiplyScalar(Math.exp(-dt * 12));
    }
    for (const id of gone) this.#remove(id);
  }

  /** Goes limp in the pose it was last seen in. */
  #drop(s: Shown) {
    const { rig: { root }, z, vel, blow, at } = s;
    // One that was still in the ground or halfway up a ledge would fall through the map.
    const y = Math.max(root.position.y, z.pos.y, this.nav.heightAt(z.pos.x, z.pos.z, z.pos.y) || -Infinity);
    s.low = y - root.position.y;
    if (s.low > 0) vel.y = 0;
    root.position.y = y;
    blow.clampLength(0, HARDEST).divideScalar(Math.sqrt(TYPES[z.type].weight ?? 1));
    s.doll = this.ragdolls.add(s.rig, blow.lengthSq() > 0 ? { vel, blow, at } : { vel });
  }

  #lie(s: Shown, doll: Ragdoll, dt: number) {
    const { root } = s.rig, sunk = Math.max(0, s.z.t - SINK), y = root.position.y + s.low;
    if (sunk > 0) doll.freeze();
    s.low = sunk > 0 ? sunk * sunk * 0.45 : s.low * Math.exp(-dt * 15);
    root.position.y = y - s.low;
  }

  /** Lights a zombie up for a moment when it is hit. */
  flash(id: number) { const s = this.shown.get(id); if (s) s.heat = 1; }

  /** Remembers a hit, for the way the body falls if it was the last one. */
  struck(id: number, at: Triple, dir: Triple) {
    const s = this.shown.get(id);
    if (!s) return;
    s.blow.addScaledVector(_dir.fromArray(dir), BLOW);
    s.at.fromArray(at);
  }

  /** Nearest zombie on a ray, as drawn. */
  hitTest(origin: Vector3, dir: Vector3, far: number) {
    let best: Hit | null = null;
    for (const { rig, z } of this.shown.values()) {
      if (z.state === 'dead') continue;
      best = hitTestRig(rig, z, origin, dir, best ? best.dist : far) ?? best;
    }
    return best;
  }

  #remove(id: number) {
    const s = this.shown.get(id);
    s?.doll?.freeze();
    s?.rig.dispose();
    this.shown.delete(id);
  }
  clear() { for (const id of [...this.shown.keys()]) this.#remove(id); }
}
const _was = new Vector3(), _dir = new Vector3();
