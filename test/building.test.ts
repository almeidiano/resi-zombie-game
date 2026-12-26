import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import { OPENINGS, PLAN, SHELL, SITES, WINDOWS, clearLots, floorOf } from '../src/sim/building.ts';
import type { Collision } from '../src/sim/collision.ts';
import { TICK } from '../src/sim/protocol.ts';
import { TYPE_NAMES, type ZombieType } from '../src/sim/types.ts';
import type { Triple } from '../src/sim/util.ts';

interface Input { x: number; z: number; sprint: boolean; jump: boolean; fire: boolean; aim: boolean }
interface Body { pos: THREE.Vector3; safe: THREE.Vector3; yaw: number; update(dt: number, input: Input): void }
const file = '../src/player.ts'; // in a variable, because the types behind it need a browser and these files are checked without
const { Player } = await import(file) as { Player: new (game: object) => Body };
const { TALL } = await import('../src/survivor.ts');

const [SITE] = SITES, { toLocal, toWorld } = SITE; // most is tried in the first building, as they are all alike
let map: Collision;
before(async () => { map = await loadMap(new URL('../condo.glb', import.meta.url)); });

const rise = PLAN.steps * PLAN.riser, last = PLAN.storeys - 1, flight = (PLAN.half + PLAN.mid) / 2, rest = (PLAN.landing + PLAN.back) / 2;
/** Places in the building's own axes. */
const STREET: Triple = [0, 0, SHELL.hl + 0.75], TOP: Triple = [0.5, floorOf(last), PLAN.front - 1.2];
/** The way from the street to the top storey, corner by corner. */
const WAY: Triple[] = [STREET, [0, floorOf(0), PLAN.gateWall - 0.9]];
for (let k = 0; k < last; k++) {
  const y = floorOf(k);
  WAY.push([flight, y, PLAN.stairs + 0.6], [flight, y + rise, rest], [-flight, y + rise, rest], [-flight, y + PLAN.storey, PLAN.stairs + 0.6]);
}
WAY.push(TOP);

/** The player of the browser, moved by its own rules through the real map, without a browser. */
function walker(at: Triple, { y: ground, toLocal, toWorld } = SITE) {
  const none = () => {};
  const game = { scene: new THREE.Scene(), world: map, online: null, time: 0, weapons: { scoped: false, grenades: 0 }, hud: { warn: none, hurt: none }, audio: { step: none, hurt: none } };
  const player = new Player(game), [x, y, z] = toWorld(...at);
  player.pos.set(x, y + 0.02, z);
  player.safe.copy(player.pos);
  const input: Input = { x: 0, z: -1, sprint: false, jump: false, fire: false, aim: false };
  const place = (): Triple => { const [u, v] = toLocal(player.pos.x, player.pos.z); return [u, player.pos.y - ground, v]; };
  /** Walks straight at a point; the seconds it took, or Infinity. */
  const go = (to: Triple, over: Partial<Input> = {}, limit = 6) => {
    const [tx, , tz] = toWorld(...to);
    for (let t = 0; t < limit; t += 1 / 60) {
      const dx = tx - player.pos.x, dz = tz - player.pos.z;
      if (Math.hypot(dx, dz) < 0.25 && Math.abs(place()[1] - to[1]) < 0.3) return t;
      player.yaw = Math.atan2(-dx, -dz);
      player.update(1 / 60, { ...input, ...over });
    }
    return Infinity;
  };
  return { player, input, place, go };
}

test('a player walks from the street to the top storey and back, also at a run', () => {
  for (const sprint of [false, true]) {
    const { go, place } = walker(STREET);
    for (const to of [...WAY.slice(1), ...WAY.slice(0, -1).reverse()]) assert.ok(go(to, { sprint }) < Infinity, `stuck at ${place().map((n) => n.toFixed(2))} on the way to ${to.map((n) => n.toFixed(2))}`);
  }
});

test('nobody gets through the walls, floors and ceilings', () => {
  const [w, back] = [PLAN.half, PLAN.back];
  for (const [i, from] of WAY.slice(1).entries()) for (let a = 0; a < 12; a++) {
    const { player, input, place } = walker(from);
    player.yaw = (a / 12) * Math.PI * 2;
    for (let t = 0; t < 2.5; t += 1 / 60) {
      if (t > 1.2 && a % 3 === 0) player.yaw += 0.02;
      player.update(1 / 60, { ...input, sprint: true, jump: a % 2 === 0 });
      const [u, y, v] = place(), out = v > PLAN.gateWall - 0.05;
      if (v > SHELL.hl + 0.4) break; // out in the street
      const where = `from ${i}, direction ${a}: ${[u, y, v].map((n) => n.toFixed(2))}`;
      assert.ok(y > -0.4 && y < floorOf(last) + PLAN.room, `height ${where}`);
      if (out) assert.ok(y < 2 && (v > SHELL.hl || Math.abs(u) < SHELL.slot), `outside ${where}`);
      else assert.ok(Math.abs(u) < w - 0.3 && v > back + 0.3, `inside ${where}`);
    }
  }
});

test('no head touches a ceiling in a jump, and outside one still gets onto a car', () => {
  /** How high the feet get. */
  const leap = (at: Triple, over: Partial<Input>) => {
    const { player, input, place } = walker(at);
    let top = 0;
    for (let t = 0; t < 1.5; t += 1 / 60) { player.update(1 / 60, { ...input, z: 0, jump: true, ...over }); top = Math.max(top, place()[1] - at[1]); }
    return top;
  };
  for (let k = 0; k <= last; k++) for (const u of [-0.8, 0, 0.8]) for (const over of [{}, { z: -1, sprint: true }]) {
    const top = leap([u, floorOf(k), PLAN.stairs + 1.5], over);
    assert.ok(top > 0.5 && top + TALL < PLAN.room - 0.1, `${top.toFixed(2)} m off the floor of storey ${k}`);
  }
  assert.ok(leap(STREET, {}) > 1.4);
});

test('from inside one sees out only through the gate and the windows', () => {
  const from = new THREE.Vector3(), dir = new THREE.Vector3(), end = SHELL.hl - SHELL.slotDepth;
  for (const [u, y, v] of WAY.slice(1)) {
    from.fromArray(toWorld(u, y + 1.6, v));
    for (let i = 0; i < 4000; i++) {
      const h = 1 - (2 * (i + 0.5)) / 4000, a = i * 2.39996, r = Math.sqrt(1 - h * h);
      const [lu, lv] = [Math.cos(a) * r, Math.sin(a) * r];
      dir.fromArray(toWorld(lu, h, lv)).sub(_o.fromArray(toWorld(0, 0, 0)));
      const hit = map.raycast(from, dir, 200);
      const [hu, hv] = hit ? toLocal(hit.point.x, hit.point.z) : [Infinity, Infinity], hy = hit ? hit.point.y - SITE.y : Infinity;
      // The ground floor reaches further to the front than the others.
      if (Math.abs(hu) < PLAN.half + 0.02 && hv > PLAN.back - 0.02 && hv < (hy < floorOf(0) + PLAN.room + 0.02 ? end : PLAN.outer) + 0.02) continue;
      /** Does it go through this opening in a wall across the building? */
      const through = (wall: number, o: { half: number; y0: number; y1: number }) => {
        const s = (wall - v) / lv, oy = y + 1.6 + h * s;
        return s > 0 && Math.abs(u + lu * s) <= o.half + 0.01 && oy > o.y0 - 0.01 && oy < o.y1 + 0.01;
      };
      assert.ok(through(end, OPENINGS[0]) || WINDOWS.some((o) => through(PLAN.outer, o)), `a hole: from ${i} a ray gets to ${[hu, hy, hv].map((n) => n.toFixed(2))}`);
    }
  }
});
const _o = new THREE.Vector3();

/** One zombie, and a player who stands still and cannot be hurt. How long it takes to get there, and whether it ever went through something. */
function hunt(type: ZombieType, from: Triple, to: Triple, seconds: number, { toWorld } = SITE) {
  const room = new Room({ code: 'TEST2', open: true, map }), player = room.join('Ana', () => {}), at = toWorld(...to);
  room.waves.update = () => {};
  room.waves.findSpawn = () => null; // no way out for one that is stuck
  let struck = 0, through = 0;
  player.damage = () => { struck++; };
  const stay = () => { player.idle = 0; player.pos.fromArray(at); player.eye.fromArray(at).setY(at[1] + 1.62); };
  stay();
  room.tick();
  const [x, y, z] = toWorld(...from), it = room.horde.spawn(type, x, z, 1000), was = new THREE.Vector3(), way = new THREE.Vector3();
  it.pos.set(x, map.nav.heightAt(x, z, y), z);
  for (let t = 0; t < seconds; t += TICK) {
    stay();
    was.copy(it.pos).setY(it.pos.y + 0.9);
    room.tick();
    const far = way.copy(it.pos).setY(it.pos.y + 0.9).sub(was).length();
    if (far > 1e-4 && map.raycast(was, way.divideScalar(far), far)) through++;
    if (struck) return { t, through };
  }
  return { t: Infinity, through };
}

test('every kind of zombie climbs the stairs, comes down again, and goes through no wall', () => {
  // From all over the street, as the two grids of the navigation meet at the entrance.
  const streets = [-2.6, -1.1, -0.4, 0, 0.3, 0.9, 2.2].map((u, i): Triple => [u, 0, STREET[2] + (i % 3) * 0.13]);
  for (const type of TYPE_NAMES) for (const [from, to] of [...streets.map((s) => [s, TOP]), [TOP, STREET], [TOP, WAY[1]]]) {
    const { t, through } = hunt(type, from, to, 45);
    assert.ok(t < Infinity, `a ${type} never got from ${from.map((n) => n.toFixed(1))} to ${to.map((n) => n.toFixed(1))}`);
    assert.equal(through, 0, `a ${type} went through something`);
  }
});

const flat = ([x, y, z]: Triple): [number, number, number] => [x, z, y];
test('all buildings can be reached and climbed, by players and by zombies', () => {
  const { nav, home } = map;
  nav.updateField([{ x: nav.cellX(home), z: nav.cellZ(home) }]);
  for (const [i, site] of SITES.entries()) {
    const where = `in building ${i}, at ${site.x.toFixed(0)}, ${site.z.toFixed(0)}`;
    for (let k = 0; k <= last; k++) {
      const [x, y, z] = site.toWorld(0.5, floorOf(k), PLAN.stairs + 1.2);
      assert.ok(nav.pathDistance(x, z, y) < Infinity, `no way from the car park to storey ${k} ${where}`);
    }
    const { go, place } = walker(STREET, site);
    for (const to of WAY.slice(1)) assert.ok(go(to, { sprint: true }) < Infinity, `a player is stuck at ${place().map((n) => n.toFixed(2))} ${where}`);
    const { t, through } = hunt('walker', STREET, TOP, 45, site);
    assert.ok(t < Infinity, `a walker never got up ${where}`);
    assert.equal(through, 0, `a walker went through something ${where}`);
  }
});

test('the storeys are told apart by height', () => {
  const { nav } = map;
  for (let k = 0; k <= last; k++) {
    const [x, y, z] = toWorld(0.5, floorOf(k), PLAN.stairs + 1.2);
    for (const up of [0, 0.8]) assert.ok(Math.abs(nav.heightAt(x, z, y + up) - y) < 1e-6);
    assert.ok(nav.playable(nav.index(x, z, y)) && nav.canStand(x, z, y));
    assert.ok(Math.abs(nav.floorBelow(new THREE.Vector3(x, y + PLAN.room, z)) - y) < 1e-6, 'the ceiling belongs to the storey below it');
  }
  assert.ok(nav.spawnCells.every((c) => !nav.indoors(c)), 'the horde comes from outside');
  const y = floorOf(last), hall = toWorld(flight, y, PLAN.stairs + 0.6), over = toWorld(flight, y, PLAN.stairs - 0.2);
  assert.ok(nav.canWalk(...flat(hall)) && !nav.canWalk(...flat(over)), 'nobody walks over the parapet of the top storey');
});

test('things dropped in the hall stay on its floor', () => {
  const room = new Room({ code: 'TEST2', open: true, map }), player = room.join('Ana', () => {}), { nav } = map;
  const [x, y, z] = toWorld(PLAN.half - 0.5, floorOf(last), PLAN.front - 0.5);
  player.hp = 10;
  for (let i = 0; i < 60; i++) {
    const zombie = room.horde.spawn(i % 2 ? 'bloater' : 'brute', x, z, 1);
    zombie.pos.set(x, y, z);
    room.pickups.lootFrom(zombie, player);
  }
  assert.ok(room.pickups.list.length > 100);
  for (const p of room.pickups.list) assert.ok(p.y > y - PLAN.storey && p.y < y + 0.1 && nav.playable(nav.index(p.x, p.z, p.y)), `${p.kind} out of reach at ${toLocal(p.x, p.z).map((n) => n.toFixed(2))}, ${(p.y - SITE.y).toFixed(2)}`);
});

test('the lot is cut out of the scan, and nothing beyond it', () => {
  const corner = (u: number, y: number, v: number) => toWorld(u, y, v);
  const soup = new Float32Array([...corner(-30, 3, 0), ...corner(30, 3, 0.5), ...corner(-30, 3, 1), ...corner(-30, 3, 20), ...corner(30, 3, 20), ...corner(0, 3, 30), ...corner(0, 5, 0), ...corner(1, 5, 0), ...corner(0, 5, 1)]);
  const left = clearLots(soup), area = (s: Float32Array) => {
    let sum = 0;
    for (let i = 0; i < s.length; i += 9) sum += new THREE.Triangle(new THREE.Vector3().fromArray(s, i), new THREE.Vector3().fromArray(s, i + 3), new THREE.Vector3().fromArray(s, i + 6)).getArea();
    return sum;
  };
  assert.ok(area(left) > area(soup) - 24 && area(left) < area(soup) - 8, 'only the strip across the lot and the triangle on it are gone');
  assert.equal(clearLots(soup.slice(9, 18)).length, 9);
});
