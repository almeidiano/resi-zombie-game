import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import { PLAN, SHELL, SITES, floorOf } from '../src/sim/building.ts';
import type { Collision } from '../src/sim/collision.ts';
import { BROKEN, DOORS, OPEN, SHUT, doorFor } from '../src/sim/doors.ts';
import { gateOf } from '../src/sim/flats.ts';
import { TICK } from '../src/sim/protocol.ts';
import type { ZombieType } from '../src/sim/types.ts';
import type { Triple } from '../src/sim/util.ts';

const [SITE] = SITES, GATE = gateOf(0);
/** In the building's own axes: a step inside the gate, and out on the street. */
const HALL: Triple = [0, floorOf(0), PLAN.gate.at - 0.9], STREET: Triple = [0.3, 0, SHELL.hl + 0.75];
let map: Collision;
before(() => { map = loadMap(); });

function setup(at = HALL) {
  const room = new Room({ code: 'TEST2', map });
  const player = room.join('Ana', () => {}), pos = SITE.toWorld(...at);
  room.waves.update = () => {};
  const stay = () => { player.idle = 0; player.pos.fromArray(pos); player.eye.fromArray(pos).setY(pos[1] + 1.62); };
  stay();
  room.tick();
  const spawn = (type: ZombieType) => { const [x, , z] = SITE.toWorld(...STREET); return room.horde.spawn(type, x, z, 1000); };
  const run = (seconds: number, done: () => boolean = () => false) => { for (let t = 0; t < seconds && !done(); t += TICK) { stay(); room.tick(); } };
  return { room, player, spawn, run };
}

test('the gate stands open at first, and E shuts and opens it, from the street as well', () => {
  for (const at of [HALL, [0, floorOf(0), PLAN.gate.at + 1] as Triple]) {
    const { room, player } = setup(at);
    assert.equal(room.world.doors[GATE], OPEN);
    assert.equal(doorFor(room.world, player.pos), GATE);
    assert.ok(room.doors.use(player, 1, GATE));
    assert.equal(room.world.doors[GATE], SHUT);
    assert.ok(room.doors.use(player, 1, GATE));
    assert.equal(room.world.doors[GATE], OPEN);
  }
});

test('a shut gate keeps the horde out until it is beaten down, and then stays open for good', () => {
  for (const type of ['walker', 'flyer'] as const) {
    const { room, player, spawn, run } = setup();
    assert.ok(room.doors.use(player, 1, GATE));
    const z = spawn(type), left = () => room.doors.hp.get(GATE) ?? DOORS.gate;
    run(40, () => left() < DOORS.gate);
    assert.equal(left(), DOORS.gate - DOORS.blow[type], `a ${type} beats at it`);
    run(8);
    assert.equal(room.world.doors[GATE], SHUT, 'which takes long');
    assert.equal(player.hp, 100, 'and nobody gets hurt through it');
    assert.ok(SITE.toLocal(z.pos.x, z.pos.z)[1] > PLAN.gate.at, `a ${type} is still outside`);
    room.doors.hp.set(GATE, 1);
    run(10, () => room.world.doors[GATE] === BROKEN);
    assert.equal(room.world.doors[GATE], BROKEN);
    assert.equal(room.doors.use(player, 1, GATE), false);
    assert.equal(doorFor(room.world, player.pos), -1);
    run(15, () => player.hp < 100);
    assert.ok(player.hp < 100, `a ${type} comes in`);
  }
});

test('the strong ones break it faster: the bloater most of the ordinary ones, the harpy least', () => {
  const { walker, runner, bloater, flyer, brute } = DOORS.blow;
  assert.ok(bloater > Math.max(walker, runner) && flyer < Math.min(walker, runner) && brute > bloater);
});

test('a new game finds it whole and open again', () => {
  const { room } = setup();
  room.world.setDoor(GATE, BROKEN);
  room.doors.clear();
  assert.equal(room.world.doors[GATE], OPEN);
});
