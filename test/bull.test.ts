import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import type { ServerPlayer } from '../server/player.ts';
import { Room } from '../server/room.ts';
import { PLAN, SITES, floorOf } from '../src/sim/building.ts';
import { BULL } from '../src/sim/bull.ts';
import type { Collision } from '../src/sim/collision.ts';
import { TICK, type Message, type ServerMessage } from '../src/sim/protocol.ts';
import { TYPES } from '../src/sim/types.ts';
import type { Point, Triple } from '../src/sim/util.ts';
import type { Zombie } from '../src/sim/zombies.ts';

let map: Collision;
before(() => { map = loadMap(); });

/** Someone in the car park, and a bull this far north of them. There are no waves. */
function setup(far = 22) {
  const room = new Room({ code: 'TEST2', map }), inbox: ServerMessage[] = [];
  const player = room.join('Ana', (m) => { if (!(m instanceof ArrayBuffer)) inbox.push(typeof m === 'string' ? JSON.parse(m) : JSON.parse(JSON.stringify(m))); });
  room.waves.update = () => {};
  const { nav } = map, home: Triple = [nav.cellX(map.home), nav.ground[map.home], nav.cellZ(map.home)];
  put(player, home);
  const bull = room.horde.spawn('bull', home[0], home[2] - far, 1);
  const all = <T extends ServerMessage['t']>(t: T) => inbox.filter((m): m is Message<T> => m.t === t);
  return { room, player, bull, home, all, events: () => all('ev').flatMap((m) => m.ev) };
}
const flat = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const put = (p: ServerPlayer, [x, y, z]: Triple) => { p.pos.set(x, y, z); p.eye.set(x, y + 1.62, z); p.onGround = true; p.idle = 0; };
/** Runs until something is so, and returns how long that took. */
function until(room: Room, so: () => boolean, most: number, each?: () => void) {
  let t = 0;
  for (; t < most && !so(); t += TICK) { each?.(); room.tick(); }
  assert.ok(so(), `not within ${most} s: ${so}`);
  return t;
}
const shot = (room: Room, p: ServerPlayer, z: Zombie, y: number) => ({ w: 'pistol', o: p.eye.toArray(), d: z.pos.clone().setY(z.pos.y + y).sub(p.eye).normalize().toArray(), s: 0, seed: 1, at: room.time });

test('a bull charges from ten metres, and drags along whoever it catches', () => {
  const { room, player, bull, home, all, events } = setup(), { charge } = BULL;
  until(room, () => bull.state === 'brace', 8);
  assert.ok(flat(bull.pos, player.pos) > 8 && flat(bull.pos, player.pos) <= charge.from, 'at about ten metres');
  assert.ok(Math.abs(until(room, () => bull.state === 'charge', 4) - charge.windup) < 0.2, 'it announces it');
  assert.ok(events().some((e) => e.e === 'bellow' && e.b === -1));
  until(room, () => player.held === bull.id, 2);
  assert.equal(player.hp, 100 - charge.damage);
  assert.ok(events().some((e) => e.e === 'held' && e.id === player.id && e.by === bull.id), 'the page is told');

  const ammo = player.ammo.pistol;
  room.shoot(player, shot(room, player, bull, 3));
  player.move({ seq: player.seq, pos: player.pos.clone().setX(player.pos.x + 1), yaw: 0, pitch: 0, roll: 0, rollYaw: 0, rollFacing: 0, alive: true, onGround: true, sprinting: false, aiming: false, reloading: false, vest: false, torch: false, spinning: false, weapon: 'pistol', battery: 1 });
  assert.deepEqual([player.ammo.pistol, flat(player.pos, bull.pos) < BULL.horns + 0.5], [ammo, true], 'on the horns one can do nothing');

  until(room, () => bull.state === 'recover', 4);
  assert.ok(flat(player.pos, new THREE.Vector3(...home)) > 5, 'all the way to where it stops');
  assert.equal(player.held, -1);
  assert.equal(player.hp, 100 - charge.damage - charge.drop);
  const fixes = all('place').length;
  player.move({ seq: player.seq, pos: player.pos.clone().setY(player.pos.y + 1), yaw: 0, pitch: 0, roll: 0, rollYaw: 0, rollFacing: 0, alive: true, onGround: false, sprinting: false, aiming: false, reloading: false, vest: false, torch: false, spinning: false, weapon: 'pistol', battery: 1 });
  assert.equal(all('place').length, fixes, 'and then they fly on as the page says');
});

test('a charge hardly turns, so sprinting aside as it starts is enough', () => {
  const { room, player, bull, home } = setup();
  until(room, () => bull.state === 'charge', 12);
  const from = bull.t;
  until(room, () => bull.state === 'recover', 4, () => put(player, [home[0] + Math.min(6, (bull.t - from) * 7), home[1], home[2]]));
  assert.equal(player.hp, 100);
});

test('a stomp hurts and dazes everyone close by, unless they are in the air', () => {
  const { stomp } = BULL;
  for (const [far, up, hit] of [[3, 0, true], [3, 1, false], [stomp.reach + BULL.hooves + 0.5, 0, false]] as const) {
    const { room, player, bull, home, all } = setup(3);
    until(room, () => bull.state === 'stomp', 6, () => put(player, home));
    until(room, () => bull.state === 'chase', 4, () => {
      put(player, [bull.pos.x + Math.sin(bull.yaw) * far, bull.pos.y + up, bull.pos.z + Math.cos(bull.yaw) * far]);
      player.onGround = !up;
    });
    assert.equal(player.hp, 100 - (hit ? stomp.damage : 0), `${far} m away, ${up} m up`);
    assert.deepEqual(all('daze').map((m) => m.s), hit ? [stomp.daze] : []);
    if (!hit) continue;
    player.dazedTo = room.time + 1;
    const hp = bull.hp;
    room.shoot(player, shot(room, player, bull, 3));
    assert.equal(bull.hp, hp, 'no shots while dazed');
    player.dazedTo = 0;
    room.shoot(player, shot(room, player, bull, 3));
    assert.ok(bull.hp < hp, 'but afterwards');
  }
});

test('right under it the hooves hurt even whoever jumps, and throw them out', () => {
  const { under } = BULL;
  for (const [along, aside, up, hit] of [[0, 0, 0, true], [0, 0, 1.2, true], [-under.back + 0.2, 0, 1, true], [0, under.half + 0.3, 0, false], [-under.back - 0.3, 0, 0, false]] as const) {
    const { room, player, bull, all } = setup(12);
    until(room, () => bull.state === 'chase', 3);
    const x = Math.sin(bull.yaw), z = Math.cos(bull.yaw);
    put(player, [bull.pos.x + x * along + z * aside, bull.pos.y + up, bull.pos.z + z * along - x * aside]);
    player.onGround = !up;
    room.tick();
    assert.equal(player.hp, 100 - (hit ? under.damage : 0), `${along} m along, ${aside} m aside, ${up} m up`);
    assert.equal(all('hurt').some((m) => m.knock === under.knock), hit, 'and out they go');
  }
});

test('several bulls cannot keep someone dazed for ever', () => {
  const { room, player, bull, all } = setup(3), { daze, rest } = BULL.stomp, times: number[] = [], home = bull.pos.clone();
  for (const [x, z] of [[4, 3], [-4, 3], [0, 6]]) room.horde.spawn('bull', home.x + x, home.z + z, 1);
  for (let t = 0, seen = 0; t < 25; t += TICK) {
    player.hp = 100;
    if (player.held < 0) put(player, player.pos.toArray());
    room.tick();
    if (all('daze').length > seen) { seen++; times.push(room.time); }
  }
  assert.ok(times.length > 1, 'they do stomp');
  times.reduce((a, b) => { assert.ok(b - a > daze + rest - 0.1, `dazed again after ${(b - a).toFixed(1)} s`); return b; });
});

test('whoever stays in a building dies there, on any storey, and the bull never goes in', () => {
  // Those where it is hardest to get at: on a bank, behind walls, and at the end of the longest way.
  for (const [i, storey] of [[9, 0], [10, PLAN.storeys - 1], [21, 0]]) {
    const { room, player, bull, events } = setup(), at = SITES[i].toWorld(0.5, floorOf(storey) + 0.02, PLAN.stairs + 1.2);
    until(room, () => !player.alive, 90, () => { // usually 25 s, but it may have to walk around the building first
      put(player, at);
      assert.equal(map.nav.buildingAt(bull.pos), -1);
    });
    const rams = events().flatMap((e) => (e.e === 'ram' ? [e.b] : []));
    assert.ok(rams.length >= 100 / BULL.ram.damage && rams.every((b) => b === i), `building ${i}`);
  }
});

test('a bull can be shot, best in its head, and is as tall as it looks', () => {
  const { room, player, bull } = setup(12), { hp, headMult } = TYPES.bull;
  until(room, () => bull.state === 'chase', 3);
  put(player, [bull.pos.x + 9, bull.pos.y, bull.pos.z]); // from the side
  const hit = (y: number, along = 0) => {
    const before = bull.hp, d = new THREE.Vector3(bull.pos.x + Math.sin(bull.yaw) * along, bull.pos.y + y, bull.pos.z + Math.cos(bull.yaw) * along).sub(player.eye).normalize();
    player.cool = 1;
    room.shoot(player, { w: 'pistol', o: player.eye.toArray(), d: d.toArray(), s: 0, seed: 1, at: room.time });
    return before - bull.hp;
  };
  const body = hit(3.6, 0.5), head = hit(2.2, 4.6);
  assert.ok(body > 0 && Math.abs(head / body - headMult) < 0.2, `${body} and ${head}`);
  assert.equal(hit(1, 0.3), 0, 'between its legs');
  assert.equal(hit(7), 0, 'over its back');
  assert.equal(bull.hp, hp - body - head);
});
