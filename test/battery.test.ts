import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import type { Collision } from '../src/sim/collision.ts';
import { BATTERY } from '../src/sim/pickups.ts';
import type { ServerMessage } from '../src/sim/protocol.ts';

let map: Collision;
before(async () => { map = await loadMap(new URL('../condo.glb', import.meta.url)); });

function setup() {
  const room = new Room({ code: 'TEST4', open: true, map }), inbox: ServerMessage[] = [];
  room.waves.update = () => {};
  const player = room.join('Ana', (m) => { if (!(m instanceof ArrayBuffer)) inbox.push(typeof m === 'string' ? JSON.parse(m) : structuredClone(m)); });
  const drop = () => { room.pickups.drop('battery', player.pos.x, player.pos.z); room.tick(); };
  const report = (battery: number) => player.move({ seq: player.seq, pos: player.pos.clone(), yaw: 0, pitch: 0, alive: true, onGround: true, sprinting: false, aiming: false, reloading: false, vest: false, weapon: 'pistol', battery });
  return { room, player, inbox, drop, report };
}

test('a battery is picked up by whoever has used theirs, and left by whoever has not', () => {
  const { room, player, inbox, drop, report } = setup();
  drop();
  assert.equal(room.pickups.list.length, 1, 'a game starts with a full one');
  report(0);
  room.tick();
  assert.equal(room.pickups.list.length, 0);
  assert.equal(player.battery, BATTERY.gain);
  assert.ok(inbox.some((m) => m.t === 'got' && m.k === 'battery'), 'the page hears of it');
});

test('coming back brings a full battery, being sent back does not', () => {
  const { player, report } = setup();
  report(0.2);
  player.place(player.pos.clone(), 'fix');
  assert.equal(player.battery, 0.2);
  player.place(player.pos.clone(), 'revive');
  assert.equal(player.battery, 1);
});

test('zombies drop batteries now and then', () => {
  const { room, player } = setup();
  const z = room.horde.spawn('walker', player.pos.x + 5, player.pos.z, 1);
  for (let i = 0; i < 1000; i++) room.pickups.lootFrom(z, player);
  const n = room.pickups.list.filter((p) => p.kind === 'battery').length;
  assert.ok(n > 40 && n < 130, `${n} in 1000`);
});
