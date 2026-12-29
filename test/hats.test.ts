import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import { Rig, VARIANTS, type RigKind } from '../src/characters.ts';
import { hatShape, wear } from '../src/hats.ts';
import type { Collision } from '../src/sim/collision.ts';
import type { GameEvent } from '../src/sim/host.ts';
import { HAT, HAT_KINDS, nextHat, type HatKind } from '../src/sim/hats.ts';
import { decodeMove, encodeMove, type Move, type ServerMessage } from '../src/sim/protocol.ts';
import { TYPES, TYPE_NAMES, traits } from '../src/sim/types.ts';

let map: Collision;
before(async () => { map = await loadMap(new URL('../condo.glb', import.meta.url)); });

function setup(names = ['Ana']) {
  const room = new Room({ code: 'TEST9', map }), inbox: ServerMessage[] = [];
  const players = names.map((n) => room.join(n, (m) => { if (!(m instanceof ArrayBuffer)) inbox.push(typeof m === 'string' ? JSON.parse(m) : structuredClone(m)); })), [player] = players;
  room.waves.update = () => {};
  const events = (): GameEvent[] => inbox.flatMap((m) => (m.t === 'ev' ? m.ev : []));
  const report = (hat: HatKind | null, over: Partial<Move> = {}) => player.move({ seq: player.seq, pos: player.pos, yaw: 0, pitch: 0, roll: 0, rollYaw: 0, rollFacing: 0, alive: true, onGround: true, sprinting: false, aiming: false, reloading: false, vest: false, weapon: 'pistol', hat, battery: 1, ...over });
  /** A walker beside the player with this on its head. */
  const wearing = (hat: HatKind | null) => { const z = room.horde.spawn('walker', player.pos.x + 5, player.pos.z, 1); z.hat = hat; return z; };
  const lying = () => room.pickups.list.map((p) => p.kind).filter((k) => k.startsWith('hat-'));
  return { room, players, player, events, report, wearing, lying };
}
/** Whether a share seen in n tries fits the chance it should have. */
const fits = (share: number, chance: number, n: number) => Math.abs(share - chance) < 5 * Math.sqrt(chance * (1 - chance) / n);

test('some zombies wear a hat, every kind of it, and the page and the server agree on which', () => {
  const n = 6000;
  for (const type of TYPE_NAMES) {
    const hats = Array.from({ length: n }, (_, id) => traits(id, type).hat), worn = hats.filter((h) => h !== null);
    if (TYPES[type].hatless) { assert.equal(worn.length, 0, type); continue; }
    assert.ok(fits(worn.length / n, HAT.worn, n), `${type}: ${worn.length} of ${n}`);
    for (const k of HAT_KINDS) assert.ok(fits(worn.filter((h) => h === k).length / worn.length, 1 / HAT_KINDS.length, worn.length), `${type} ${k}`);
  }
  const { room, player } = setup(), z = room.horde.spawn('walker', player.pos.x + 5, player.pos.z, 1);
  assert.equal(z.hat, traits(z.id, z.type).hat);
});

test('a killed zombie loses the hat it wore now and then, and never another one', () => {
  const { room, player, events, wearing, lying } = setup(), n = 3000;
  for (const hat of HAT_KINDS) {
    const z = wearing(hat);
    let fell = 0;
    for (let i = 0; i < n; i++) { room.pickups.list = []; room.pickups.lootFrom(z, player); const list = lying(); assert.ok(list.every((k) => k === `hat-${hat}`)); fell += list.length; }
    assert.ok(fits(fell / n, HAT.drops, n), `${hat}: ${fell} of ${n}`);
    room.tick();
    const drops = events().filter((e) => e.e === 'drop' && e.k === `hat-${hat}`);
    assert.ok(drops.length && drops.every((e) => e.e === 'drop' && e.z === z.id), 'everyone hears whose it was');
  }
  room.pickups.list = [];
  const bare = wearing(null);
  for (let i = 0; i < 300; i++) room.pickups.lootFrom(bare, player);
  assert.equal(lying().length, 0);
});

test('a hat only falls while someone lacks it, and is picked up once by each', () => {
  const { room, players: [a, b], wearing, lying } = setup(['Ana', 'Bia']), z = wearing('cone');
  b.pos.x += 30;
  const drop = () => { room.pickups.list = []; room.pickups.drop('hat-cone', a.pos.x, a.pos.z); room.pickups.update(0.05); return lying().length; };
  assert.equal(drop(), 0);
  assert.deepEqual(a.hats, ['cone']);
  assert.equal(drop(), 1, 'a second one is left for someone else');
  const falls = () => { room.pickups.list = []; for (let i = 0; i < 200; i++) room.pickups.lootFrom(z, a); return lying().length > 0; };
  assert.ok(falls());
  b.collect('hat-cone');
  assert.ok(!falls());
});

test('a player is seen with a hat they have, and keeps it until a new game', () => {
  const { player, report } = setup();
  report('helmet');
  assert.equal(player.hat, null, 'not with one they never found');
  player.collect('hat-helmet'); player.collect('hat-pan');
  report('helmet');
  assert.equal(player.hat, 'helmet');
  player.place(player.pos.clone(), 'revive');
  assert.deepEqual([player.hat, player.hats], ['helmet', ['helmet', 'pan']]);
  report(null);
  assert.equal(player.hat, null, 'it can be taken off');
  player.newGame();
  assert.deepEqual([player.hat, player.hats], [null, []]);
});

test('weapon and hat share a byte without getting in each other\'s way', () => {
  for (const hat of [null, ...HAT_KINDS]) for (const weapon of ['knife', 'rifle'] as const) {
    const m = decodeMove(Buffer.from(encodeMove(1, { alive: true, weapon, hat, pos: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, rollYaw: 0, rollFacing: 0, battery: 1 })))!;
    assert.deepEqual([m.weapon, m.hat, m.alive, m.vest], [weapon, hat, true, false]);
  }
});

test('changing goes through all hats and none', () => {
  assert.equal(nextHat(null, []), null);
  const seen: (HatKind | null)[] = [];
  for (let hat: HatKind | null = null, i = 0; i < 4; i++) seen.push(hat = nextHat(hat, ['cone', 'pan', 'helmet']));
  assert.deepEqual(seen, ['cone', 'pan', 'helmet', null]);
});

test('hats sit on every head without hiding the eyes, and replace the cap of a player', () => {
  for (const kind of Object.keys(VARIANTS) as RigKind[]) for (const hat of HAT_KINDS) {
    const rig = new Rig(kind);
    wear(rig, hat);
    if (kind === 'bull') { assert.equal(rig.hat, undefined); continue; }
    assert.ok(rig.hat!.visible && rig.hat!.parent === rig.head && rig.wears === hat);
    if (rig.cap) assert.equal(rig.cap.visible, false);
    rig.root.updateMatrixWorld(true);
    const eyes = rig.head.children.filter((c) => c !== rig.hat && c !== rig.cap), inFront = new THREE.Raycaster();
    for (const eye of eyes) { // seen from straight ahead
      const at = eye.getWorldPosition(new THREE.Vector3());
      inFront.set(at.clone().setZ(at.z + 2), new THREE.Vector3(0, 0, -1));
      const first = inFront.intersectObject(rig.head, true)[0];
      assert.notEqual(first?.object, rig.hat, `${hat} on a ${kind}`);
    }
    wear(rig, null);
    assert.ok(!rig.hat!.visible && rig.wears === null && (rig.cap?.visible ?? true));
  }
});

test('every part of a hat says what it is made of', () => {
  for (const kind of HAT_KINDS) for (const name of ['position', 'normal', 'color', 'surf', 'edge']) assert.equal(hatShape(kind).attributes[name]?.count, hatShape(kind).attributes.position.count, `${kind} ${name}`);
});
