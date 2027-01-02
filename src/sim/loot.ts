import { isGate } from './flats.ts';
import * as THREE from 'three';
import type { Collision } from './collision.ts';
import { STEP, type NavGrid } from './nav.ts';

/**
 * What lies around on the map. every: seconds between one thing turning up and the next; each: how many there are within
 * `reach` metres of a player at most; max: in the whole game; near: none turns up closer to a player; apart: between two
 * of them; forget: further than this from everyone, it is gone.
 */
export const SPREAD = { every: 8, each: 12, max: 48, near: 12, reach: 60, forget: 90, apart: 6 };

const known = new WeakMap<Float32Array, number[]>(); // by the ground, which every fork of a map shares

/** Cells that can be walked to from the car park without climbing or jumping down: no roofs, walls or other things one gets on top of. Nor the flats, as their doors are shut most of the time. */
export function groundSpots({ nav, home }: Collision) {
  let cells = known.get(nav.ground);
  if (!cells) known.set(nav.ground, (cells = walk(nav, home)));
  return cells;
}

function walk(nav: NavGrid, home: number) {
  const { ground, cost, offsets, inner, owner, outdoors, joints, doors } = nav, seen = new Uint8Array(ground.length), cells = [home];
  seen[home] = 1;
  const visit = (from: number, to: number) => {
    if (seen[to] || (doors.has(to) && !isGate(doors.get(to)!)) || nav.onTop(to) || Math.abs(ground[to] - ground[from]) > STEP) return;
    seen[to] = 1;
    cells.push(to);
  };
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i], steps = c < outdoors ? offsets : inner[owner[c - outdoors]];
    for (let d = 0; d < 8; d++) if (cost[c * 8 + d]) visit(c, c + steps[d]);
    for (const [n] of joints.get(c) ?? []) visit(c, n);
  }
  return cells.filter((c) => nav.playable(c));
}

const _from = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0);
const HEAD = 1.9, LOW = 0.3; // nothing may be between these heights above the ground, such as the roof of a car
// Some slopes lead up to where nobody walks. So nothing turns up this much higher than the ground this far around.
const RISE = 2, AROUND = [2.5, 4, 6];

/** Is there room for something on a cell, with nothing over or around it that would hide it, and not on top of anything? */
export function freeSpot(world: Collision, c: number) {
  const { nav } = world, x = nav.cellX(c), y = nav.ground[c], z = nav.cellZ(c);
  if (!nav.indoors(c) && AROUND.some((r) => [[r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dz]) => {
    const n = nav.outdoorCell(x + dx, z + dz);
    return n >= 0 && y - nav.ground[n] > RISE;
  }))) return false;
  return [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].every(([dx, dz]) => !world.raycast(_from.set(x + dx, y + HEAD, z + dz), DOWN, HEAD - LOW));
}
