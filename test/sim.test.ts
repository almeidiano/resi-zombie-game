import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Snapshots } from '../src/sim/snapshots.ts';
import { hitTestStates } from '../src/sim/pose.ts';
import { STATES, TYPES, TYPE_NAMES, traits, type ZombieState, type ZombieType } from '../src/sim/types.ts';
import { Waves } from '../src/sim/waves.ts';
import type { Triple } from '../src/sim/util.ts';
import { castShot } from '../src/sim/weapons.ts';
import { decodeMove, decodeSnapshot, encodeMove, encodeSnapshot, type PlayerState } from '../src/sim/protocol.ts';

const near = (a: number, b: number, e: number, what: string) => assert.ok(Math.abs(a - b) <= e, `${what}: ${a} is not within ${e} of ${b}`);
const zombie = (id: number, type: ZombieType, over: Partial<ZombieState> = {}): ZombieState => ({ id, type, state: 'chase', t: 0, pos: new THREE.Vector3(), yaw: 0, gait: 0, phase: 0, climb: false, fall: 1, health: 1, ...traits(id, type), ...over });

test('a snapshot survives the trip', () => {
  const zombies = STATES.flatMap((state, i) => TYPE_NAMES.map((type, j) => zombie(i * 10 + j + 60000, type, { state, t: i * 0.3, health: i / 20, pos: new THREE.Vector3(-97.3 + i, 21.7, 97.2 - j), yaw: -2 + i, gait: 5.9, phase: 40 + i, climb: i % 2 === 0, fall: i % 2 ? 1 : -1 })));
  const player: PlayerState = { id: 16, alive: true, onGround: false, sprinting: true, aiming: false, reloading: true, vest: true, weapon: 'smg', hat: 'helmet', hp: 41.2, pos: new THREE.Vector3(1.5, 2.25, -3), yaw: 9, pitch: -1.45, roll: 0.4, rollYaw: -1, rollFacing: 1.25 };
  const s = decodeSnapshot(encodeSnapshot({ time: 1234.55, phase: 'fight', wave: 12, timer: 0, remaining: 345, players: [player], zombies, balls: [{ id: 0, pos: { x: -27.5, y: -0.25, z: -14.125 }, yaw: 0 }] }))!;
  assert.deepEqual(s.balls[0].pos, { x: -27.5, y: -0.25, z: -14.125 });
  assert.deepEqual([s.time, s.phase, s.wave, s.remaining, s.zombies.length], [1234.55, 'fight', 12, 345, zombies.length]);
  const p = s.players[0];
  assert.deepEqual([p.id, p.alive, p.onGround, p.sprinting, p.aiming, p.reloading, p.vest, p.weapon, p.hat, p.hp], [16, true, false, true, false, true, true, 'smg', 'helmet', 42]);
  near(p.pitch, -1.45, 0.01, 'pitch');
  near(p.roll, player.roll, 1 / 255, 'roll');
  near(Math.cos(p.rollYaw), Math.cos(player.rollYaw), 0.02, 'roll direction');
  near(Math.sin(p.rollFacing), Math.sin(player.rollFacing), 0.02, 'roll starting orientation');
  near(Math.cos(p.yaw), Math.cos(9), 1e-3, 'yaw');
  s.zombies.forEach((z, i) => {
    const o = zombies[i];
    assert.deepEqual([z.id, z.type, z.state, z.climb, z.fall, z.size, z.speed, z.hat], [o.id, o.type, o.state, o.climb, o.fall, o.size, o.speed, o.hat]);
    for (const k of ['x', 'y', 'z'] as const) near(z.pos[k], o.pos[k], 1 / 256, k);
    near(z.t, o.t, 0.011, 'state time');
    near(z.health, o.health, 0.02, 'health');
    near(Math.cos(z.phase), Math.cos(o.phase), 0.03, 'phase');
  });
});

test('a move survives the trip and junk does not', () => {
  const m = decodeMove(Buffer.from(encodeMove(200, { alive: true, onGround: true, weapon: 'shotgun', pos: { x: 1, y: 2, z: -3 }, yaw: 1, pitch: 0.5, roll: 0.6, rollYaw: -Math.PI / 2, rollFacing: Math.PI / 2, battery: 9 })))!;
  assert.deepEqual([m.seq, m.weapon, m.onGround, m.pos, m.battery], [200, 'shotgun', true, { x: 1, y: 2, z: -3 }, 9]);
  near(m.roll, 0.6, 1 / 255, 'roll');
  near(Math.sin(m.rollYaw), -1, 0.001, 'roll direction');
  near(m.rollFacing, Math.PI / 2, 0.001, 'roll starting orientation');
  assert.equal(decodeMove(Buffer.from([2, 0, 0])), null);
  assert.equal(decodeMove(Buffer.alloc(14)), null);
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

test('player roll progress follows the snapshot timeline', () => {
  const past = new Snapshots<{ time: number; players: PlayerState[] }>();
  const player: PlayerState = { id: 1, alive: true, onGround: true, sprinting: false, aiming: false, reloading: false,
    vest: false, weapon: 'pistol', hat: null, hp: 100, pos: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, rollYaw: 0, rollFacing: 0 };
  past.push({ time: 1, players: [player] });
  past.push({ time: 2, players: [{ ...player, roll: 0.2, rollYaw: 1 }] });
  past.push({ time: 3, players: [{ ...player, roll: 0.6, rollYaw: 1 }] });
  past.push({ time: 4, players: [player] });
  assert.equal(past.at(1.5, 'players')[0].roll, 0);
  near(past.at(2.5, 'players')[0].roll, 0.4, 1e-10, 'interpolated roll');
  near(past.at(3.5, 'players')[0].roll, 0.6, 1e-10, 'roll ends at the snapshot');
  assert.equal(past.at(4, 'players')[0].roll, 0);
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
  assert.ok(Waves.roster(5, 2).filter((t) => t === 'bloater').length >= 5);
});

test('harpies arrive with the fourth wave', () => {
  const flyers = (n: number, crowd?: number) => Waves.roster(n, crowd).filter((t) => t === 'flyer').length;
  assert.deepEqual([1, 2, 3, 4, 6].map((n) => flyers(n)), [0, 0, 0, 1, 2]);
  assert.equal(flyers(4, 2), 2);
});

test('bosses come every fourth wave: a Brute, then always one of each', () => {
  const bosses = (n: number, crowd?: number) => (['brute', 'bull'] as const).map((k) => Waves.roster(n, crowd).filter((t) => t === k).length);
  assert.deepEqual([1, 3, 4, 5, 8, 10, 12, 16, 20, 24].map((n) => bosses(n)), [[0, 0], [0, 0], [1, 0], [0, 0], [1, 1], [0, 0], [1, 1], [1, 1], [1, 1], [1, 1]]);
  for (const n of [4, 8, 12]) assert.deepEqual(bosses(n, 8.5), bosses(n), 'their number does not depend on the players');
  assert.equal(Waves.roster(4).at(-1), 'brute', 'it comes out first');
  const horde = Waves.roster(4).length - 1, usual = (Waves.roster(3).length + Waves.roster(5).length) / 2;
  assert.ok(Math.abs(horde / usual - 0.5) < 0.1, `wave 4 brings half a horde: ${horde} of ${usual}`);
  for (const n of [8, 12, 16, 20]) assert.ok(Waves.roster(n, 3).every((t) => TYPES[t].boss), `wave ${n} is bosses only`);
});
