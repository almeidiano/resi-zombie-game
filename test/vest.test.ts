import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import type { Collision } from '../src/sim/collision.ts';
import { VEST, soak } from '../src/sim/pickups.ts';
import type { Message, ServerMessage } from '../src/sim/protocol.ts';

let map: Collision;
before(async () => { map = await loadMap(new URL('../condo.glb', import.meta.url)); });

function setup() {
  const room = new Room({ code: 'TEST3', open: true, map }), inbox: ServerMessage[] = [];
  room.waves.update = () => {};
  const player = room.join('Ana', (m) => { if (!(m instanceof ArrayBuffer)) inbox.push(typeof m === 'string' ? JSON.parse(m) : structuredClone(m)); });
  const hurt = () => inbox.filter((m): m is Message<'hurt'> => m.t === 'hurt').at(-1);
  const drop = () => { room.pickups.drop('vest', player.pos.x, player.pos.z); room.tick(); };
  return { room, player, hurt, drop };
}

test('a vest takes its share until it is worn out', () => {
  const p = { armor: 10 };
  assert.equal(soak(p, 10), 10 - 10 * VEST.share);
  assert.equal(p.armor, 10 - 10 * VEST.share);
  const left = p.armor;
  assert.equal(soak(p, 1000), 1000 - left);
  assert.equal(p.armor, 0);
  assert.equal(soak(p, 7), 7);
});

test('a vest is picked up and helps against blows, but not acid', () => {
  const { player, hurt, drop } = setup();
  drop();
  assert.equal(player.armor, VEST.gain);
  assert.equal(player.vest, true);
  player.damage(20, player.pos);
  const { hp, armor } = player;
  assert.deepEqual([hp, armor], [100 - 20 * (1 - VEST.share), VEST.gain - 20 * VEST.share]);
  assert.deepEqual([hurt()?.hp, hurt()?.armor], [hp, armor], 'the page hears of both');
  player.damage(10, null);
  assert.deepEqual([player.hp, player.armor], [hp - 10, armor]);
});

test('a full vest leaves the next one on the ground, and it does not survive its owner', () => {
  const { room, player, drop } = setup();
  player.armor = VEST.max - 1;
  drop();
  assert.equal(player.armor, VEST.max);
  drop();
  assert.equal(room.pickups.list.length, 1);
  player.place(player.pos.clone(), 'fix');
  assert.equal(player.armor, VEST.max, 'being sent back does not cost it');
  player.place(player.pos.clone(), 'revive');
  assert.equal(player.armor, 0);
});

test('zombies drop vests now and then', () => {
  const { room, player } = setup();
  const z = room.horde.spawn('walker', player.pos.x + 5, player.pos.z, 1);
  for (let i = 0; i < 1000; i++) room.pickups.lootFrom(z, player);
  const n = room.pickups.list.filter((p) => p.kind === 'vest').length;
  assert.ok(n > 40 && n < 130, `${n} in 1000`);
});
