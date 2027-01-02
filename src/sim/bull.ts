import type { Vector3 } from 'three';
import type { NavGrid } from './nav.ts';
import type { Point } from './util.ts';

/** The numbers of the bull's attacks, in metres and seconds. How it moves between them is in zombies.ts and pose.ts. */
export const BULL = {
  /** It keeps this far from walls and trees where it can, and squeezes through where there is no other way. */
  room: 1.5,
  /** From its middle to its horns when it charges, and to its front hooves. */
  horns: 5.4, hooves: 1.7,
  /**
   * The charge. from: how close the player has to be, but not closer than `least`; aim: until when it still turns to them;
   * turn: how far it can bend its way, in radians per second; half: how far to either side it catches people; far: how
   * far it runs; damage: when it hits, and `drop` when it lets go.
   */
  charge: { from: 12.5, least: 6, windup: 2, aim: 1.8, speed: 20.4, turn: 0.22, half: 1.4, far: 26, damage: 55, drop: 10 },
  /** The stomp. from: how close to its front hooves the player has to be; lands: when they come down; reach: of the tremor; rest: how long after a daze nobody is dazed again. */
  stomp: { from: 4.2, lands: 1.3, lasts: 2.1, reach: 10, damage: 30, daze: 2, rest: 3 },
  /**
   * Under it, where its hooves hurt even whoever jumps. back and front: from its middle along its body; half: to either
   * side; high: above its feet; every: seconds between two kicks; knock: throws them out from under it.
   */
  under: { back: 3, front: 2.4, half: 1.1, high: 2.5, damage: 20, every: 0.8, knock: 9 },
  /** The charge against a building with players in it. from: how close to its walls; runUp: the way it needs between them and its middle. */
  ram: { from: 11, runUp: 9, damage: 28 },
};

/** Where someone hangs who was caught by a charge. */
export function onHorns({ pos, yaw }: { pos: Point; yaw: number }, nav: NavGrid, out: Vector3) {
  const x = pos.x + Math.sin(yaw) * BULL.horns, z = pos.z + Math.cos(yaw) * BULL.horns;
  return out.set(x, Math.max(nav.heightAt(x, z, pos.y), pos.y - 1) + 0.5, z);
}
