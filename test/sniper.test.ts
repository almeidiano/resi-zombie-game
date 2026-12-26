import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import type { Collision } from '../src/sim/collision.ts';
import { decodeMove, encodeMove } from '../src/sim/protocol.ts';
import { TYPES } from '../src/sim/types.ts';
import type { Triple } from '../src/sim/util.ts';
import { ORDER, WEAPONS } from '../src/sim/weapons.ts';

let map: Collision;
before(async () => { map = await loadMap(new URL('../condo.glb', import.meta.url)); });

/** A player and a walker that stands still in plain view. */
function setup() {
  const room = new Room({ code: 'TEST3', open: true, map }), player = room.join('Ana', () => {}), { nav } = room.world;
  room.waves.update = () => {};
  for (let a = 0; a < 6.3; a += 0.2) {
    const x = player.pos.x + Math.cos(a) * 5, z = player.pos.z + Math.sin(a) * 5;
    if (!nav.canStand(x, z, player.pos.y)) continue;
    const zombie = room.horde.spawn('walker', x, z, 1), chest = zombie.pos.clone().setY(zombie.pos.y + 1.1);
    if (room.world.hasLineOfSight(player.eye, chest)) {
      zombie.update = () => true;
      zombie.set('chase');
      room.tick();
      const d = chest.sub(player.eye).normalize().toArray() as Triple;
      return { room, player, zombie, shoot: () => room.shoot(player, { w: 'sniper', o: player.eye.toArray(), d, s: 0, seed: 1, at: room.time }) };
    }
    room.horde.clear();
  }
  throw new Error('no free spot for a target');
}

test('a game starts without a sniper', () => {
  const { player, zombie, shoot } = setup();
  assert.equal(player.ammo.sniper, 0);
  shoot();
  assert.equal(zombie.alive, true);
});

test('one bullet to the body stops a walker, and is used up', () => {
  const { player, zombie, shoot } = setup();
  player.collect('gun-sniper');
  const had = player.ammo.sniper;
  shoot();
  assert.equal(zombie.alive, false);
  assert.equal(player.ammo.sniper, had - 1);
  for (const type of ['walker', 'runner', 'flyer'] as const) assert.ok(WEAPONS.sniper.damage > TYPES[type].hp * 2, `${type}: also in later waves`);
});

test('every weapon fits into the bits it is sent in', () => {
  for (const weapon of ORDER) assert.equal(decodeMove(new Uint8Array(encodeMove(1, { alive: true, weapon, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 })))?.weapon, weapon);
});
