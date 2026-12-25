import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Snapshots } from '../src/sim/snapshots.ts';
import { hitTestStates } from '../src/sim/pose.ts';
import { STATES, TYPE_NAMES, traits, type ZombieState, type ZombieType } from '../src/sim/types.ts';
import { Waves } from '../src/sim/waves.ts';
import type { Triple } from '../src/sim/util.ts';
import { castShot } from '../src/sim/weapons.ts';
import { decodeMove, decodeSnapshot, encodeMove, encodeSnapshot, type PlayerState } from '../src/sim/protocol.ts';

const near = (a: number, b: number, e: number, what: string) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} is not within ${e} of ${b}`);
const zombie = (id: number, type: ZombieType, over: Partial<ZombieState> = {}): ZombieState => ({ id, type, state: 'chase', t: 0, pos: new THREE.Vector3(), yaw: 0, gait: 0, phase: 0, climb: false, fall: 1, health: 1, ...traits(id, type), ...over });

test('a snapshot survives the trip', () => {
  const zombies = STATES.flatMap((state, i) => TYPE_NAMES.map((type, j) => zombie(i * 10 + j + 60000, type, { state, t: i * 0.3, health: i / 20, pos: new THREE.Vector3(-97.3 + i, 21.7, 97.2 - j), yaw: -2 + i, gait: 5.9, phase: 40 + i, climb: i % 2 === 0, fall: i % 2 ? 1 : -1 })));
  const player: PlayerState = { id: 16, alive: true, onGround: false, sprinting: true, aiming: false, reloading: true, vest: true, weapon: 'smg', hp: 41.2, pos: new THREE.Vector3(1.5, 2.25, -3), yaw: 9, pitch: -1.45 };
  const s = decodeSnapshot(encodeSnapshot({ time: 1234.55, phase: 'fight', wave: 12, timer: 0, remaining: 345, players: [player], zombies }))!;
  assert.deepEqual([s.time, s.phase, s.wave, s.remaining, s.zombies.length], [1234.55, 'fight', 12, 345, zombies.length]);
  const p = s.players[0];
  assert.deepEqual([p.id, p.alive, p.onGround, p.sprinting, p.aiming, p.reloading, p.vest, p.weapon, p.hp], [16, true, false, true, false, true, true, 'smg', 42]);
  near(p.pitch, -1.45, 0.01, 'pitch');
  near(Math.cos(p.yaw), Math.cos(9), 1e-3, 'yaw');
  s.zombies.forEach((z, i) => {
    const o = zombies[i];
    assert.deepEqual([z.id, z.type, z.state, z.climb, z.fall, z.size, z.speed], [o.id, o.type, o.state, o.climb, o.fall, o.size, o.speed]);
    for (const k of ['x', 'y', 'z'] as const) near(z.pos[k], o.pos[k], 1 / 256, k);
    near(z.t, o.t, 0.011, 'state time');
    near(z.health, o.health, 0.02, 'health');
    near(Math.cos(z.phase), Math.cos(o.phase), 0.03, 'phase');
  });
});

test('a move survives the trip and junk does not', () => {
  const m = decodeMove(Buffer.from(encodeMove(200, { alive: true, onGround: true, weapon: 'shotgun', pos: { x: 1, y: 2, z: -3 }, yaw: 1, pitch: 0.5, battery: 0.4 })))!;
  assert.deepEqual([m.seq, m.weapon, m.onGround, m.pos], [200, 'shotgun', true, { x: 1, y: 2, z: -3 }]);
  near(m.battery, 0.4, 1 / 255, 'battery');
  assert.equal(decodeMove(Buffer.from([2, 0, 0])), null);
  assert.equal(decodeMove(Buffer.alloc(encodeMove(0, { weapon: 'pistol', pos: m.pos, yaw: 0, pitch: 0 }).byteLength)), null);
});

test('the past is interpolated, but not across a teleport or a change of state', () => {
  const past = new Snapshots<{ time: number; zombies: ZombieState[] }>();
  const at = (x: number) => ({ pos: new THREE.Vector3(x, 0, 0) });
  past.push({ time: 1, zombies: [zombie(1, 'walker', { ...at(0), t: 2 }), zombie(2, 'walker', at(0))] });
  past.push({ time: 1.05, zombies: [zombie(1, 'walker', { ...at(1), state: 'claw', t: 0.02 }), zombie(2, 'walker', at(30))] });
  const [a, b] = past.at(1.025, 'zombies');
  near(a.pos.x, 0.5, 1e-6, 'midway');
  assert.equal(a.state, 'chase');
  assert.equal(past.at(1.045, 'zombies')[0].state, 'claw');
  assert.equal(b.pos.x, 30);
});

test('shots at the head and at the body are told apart', () => {
  const z = zombie(7, 'walker'), from = new THREE.Vector3(0, 1, 10);
  const aim = (y: number) => hitTestStates([z], 0, from, new THREE.Vector3(0, y - 1, -10).normalize(), 50);
  assert.equal(aim(1.0)?.head, false);
  assert.equal(aim(1.72)?.head, true);
  assert.equal(aim(3), null);
  assert.equal(hitTestStates([{ ...z, state: 'dead' }], 0, from, new THREE.Vector3(0, 0, -1), 50), null);
});

test('the same seed gives the same pellets', () => {
  const shoot = (seed: number) => { const out: Triple[] = []; castShot({ weapon: 'shotgun', origin: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), spread: 0.05, seed }, { raycast: () => null }, () => null, (p) => out.push(p.dir.toArray())); return out; };
  assert.equal(shoot(5).length, 9);
  assert.deepEqual(shoot(5), shoot(5));
  assert.notDeepEqual(shoot(5), shoot(6));
});

test('waves grow with the number of players', () => {
  assert.equal(Waves.roster(1).length, 10);
  assert.equal(Waves.roster(1, 1 + 15 * 0.5).length, 82);
  assert.ok(Waves.roster(5, 2).filter((t) => t === 'bloater').length >= 8);
});

test('harpies arrive with the fourth wave', () => {
  const flyers = (n: number, crowd?: number) => Waves.roster(n, crowd).filter((t) => t === 'flyer').length;
  assert.deepEqual([1, 2, 3, 4, 6].map((n) => flyers(n)), [0, 0, 0, 2, 3]);
  assert.equal(flyers(4, 2), 4);
});

test('bosses come every fourth wave and double each time', () => {
  const bosses = (n: number, crowd?: number) => Waves.roster(n, crowd).filter((t) => t === 'brute').length;
  assert.deepEqual([1, 3, 4, 5, 8, 12, 16].map((n) => bosses(n)), [0, 0, 1, 0, 2, 4, 8]);
  assert.equal(bosses(8, 8.5), 2, 'their number does not depend on the players');
  assert.equal(Waves.roster(4).at(-1), 'brute', 'it comes out first');
  assert.ok(Waves.roster(4).length > 5, 'the first one brings a horde');
  for (const n of [8, 12, 16, 20]) assert.ok(Waves.roster(n, 3).every((t) => t === 'brute'), `wave ${n} is bosses only`);
});
