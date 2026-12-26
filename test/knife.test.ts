import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import * as THREE from 'three';
import { loadMap } from '../server/map.ts';
import type { Untrusted } from '../server/player.ts';
import { Room } from '../server/room.ts';
import { poseArm, poseFist } from '../src/knife.ts';
import type { Collision } from '../src/sim/collision.ts';
import { TICK, type CutMessage, type ServerMessage } from '../src/sim/protocol.ts';
import { FIRST, GUNS, KNIFE, ORDER, castCut, type Blow, type Hit } from '../src/sim/weapons.ts';

let map: Collision;
before(async () => { map = await loadMap(new URL('../condo.glb', import.meta.url)); });

/** A player and a walker that stands still, this far away and in plain view. */
function setup(distance: number) {
  const room = new Room({ code: 'TEST5', open: true, map }), inbox: ServerMessage[] = [], { nav } = room.world;
  const player = room.join('Ana', (m) => { if (!(m instanceof ArrayBuffer)) inbox.push(typeof m === 'string' ? JSON.parse(m) : structuredClone(m)); });
  room.waves.update = () => {};
  for (let a = 0; a < 6.3; a += 0.2) {
    const x = player.pos.x + Math.cos(a) * distance, z = player.pos.z + Math.sin(a) * distance;
    if (!nav.canStand(x, z, player.pos.y) || Math.abs(nav.heightAt(x, z) - player.pos.y) > 0.2) continue;
    const zombie = room.horde.spawn('walker', x, z, 1), chest = zombie.pos.clone().setY(zombie.pos.y + 1.1);
    if (room.world.hasLineOfSight(player.eye, chest)) {
      zombie.update = () => true;
      zombie.set('chase');
      room.tick();
      const run = (s: number) => { for (let t = 0; t < s - 1e-6; t += TICK) room.tick(); };
      const cut = (b: Blow, over: Untrusted<CutMessage> = {}) => room.cut(player, { b, o: player.eye.toArray(), d: chest.clone().sub(player.eye).normalize().toArray(), at: room.time, ...over });
      return { room, player, zombie, run, cut, inbox, events: () => inbox.flatMap((m) => (m.t === 'ev' ? m.ev : [])) };
    }
    room.horde.clear();
  }
  throw new Error('no free spot for a target');
}

test('the knife comes before the pistol, which is still what a game starts with', () => {
  assert.deepEqual(ORDER, ['knife', ...GUNS]);
  assert.equal(FIRST, 'pistol');
  assert.equal(setup(1.5).player.weapon, FIRST);
});

test('a slash is quick and weak, a stab slow and strong', () => {
  const { slash, stab } = KNIFE;
  assert.ok(slash.rate < stab.rate && slash.lands < stab.lands && slash.damage < stab.damage);
  for (const b of ['slash', 'stab'] as const) {
    assert.ok(KNIFE[b].lands < KNIFE[b].rate);
    const { zombie, cut } = setup(1.5), { hp } = zombie;
    cut(b);
    assert.ok(Math.abs(hp - zombie.hp - KNIFE[b].damage) < 1e-9, b);
  }
});

test('it only reaches whoever is close', () => {
  const { zombie, cut, events, run } = setup(4), { hp } = zombie;
  cut('stab');
  run(TICK);
  assert.equal(zombie.hp, hp);
  assert.ok(events().some((e) => e.e === 'cut' && e.b === 'stab'), 'the others see it all the same');
});

test('the server holds blows to their pace, in any order', () => {
  const { zombie, player, run, cut } = setup(1.5);
  zombie.hp = 1e9;
  const landed = (b: Blow) => { const { hp } = zombie; cut(b); return zombie.hp < hp; };
  let n = 0;
  for (let i = 0; i < 50; i++) if (landed('slash')) n++;
  assert.ok(n <= 2, `${n} slashes at once`);
  run(2);
  // As a browser sends them: each begins when the last one is over, and is reported when it lands.
  for (const [i, b] of (['stab', 'slash', 'stab', 'stab', 'slash', 'slash', 'slash'] as const).entries()) {
    run(KNIFE[b].lands);
    assert.ok(landed(b), `${b}, number ${i + 1}`);
    run(KNIFE[b].rate - KNIFE[b].lands);
  }
  for (const bad of [{ b: 'bite' }, { b: 'constructor' }, { o: [0, 500, 0] }, { d: [0, 0, 0] }, { d: null }, { at: null }]) {
    run(2);
    const { hp } = zombie;
    cut('stab', bad);
    assert.equal(zombie.hp, hp, JSON.stringify(bad));
  }
  assert.equal(player.shots, 0, 'accuracy is about shooting');
});

test('a kill with the knife is scored, and takes no ammunition', () => {
  const { zombie, player, cut, run, events, inbox } = setup(1.5), had = { ...player.ammo };
  zombie.hp = KNIFE.stab.damage;
  cut('stab');
  assert.equal(zombie.alive, false);
  run(TICK);
  assert.equal(player.kills, 1);
  assert.ok(player.score > 0);
  assert.deepEqual(player.ammo, had);
  assert.ok(events().some((e) => e.e === 'kill' && e.w === 'knife'));
  assert.ok(inbox.some((m) => m.t === 'mark' && m.kill));
});

test('a blow sweeps to the sides, takes the middle first, and stops at walls', () => {
  const origin = new THREE.Vector3(), dir = new THREE.Vector3(0, 0, -1), open = { raycast: () => null };
  /** A head that is hit by every ray less than 0.1 rad from an angle. */
  const at = (...angles: number[]) => (_: THREE.Vector3, d: THREE.Vector3): Hit | null => {
    const i = angles.findIndex((a) => Math.abs(Math.atan2(-d.x, -d.z) - a) < 0.1);
    return i < 0 ? null : { id: i, type: 'walker', dist: 1, head: true };
  };
  const { arc } = KNIFE.slash;
  for (const side of [-1, 1]) {
    assert.equal(castCut({ blow: 'slash', origin, dir }, open, at(side * arc * 0.9))?.hit?.head, false, 'only a head that is aimed at counts');
    assert.equal(castCut({ blow: 'slash', origin, dir }, open, at(side * (arc + 0.2))), null);
    assert.equal(castCut({ blow: 'stab', origin, dir }, open, at(side * arc * 0.9)), null, 'a stab is narrower');
  }
  const both = castCut({ blow: 'slash', origin, dir }, open, at(arc * 0.7, 0))?.hit;
  assert.deepEqual([both?.id, both?.head], [1, true]);
  const wall = { distance: 0.5 } as THREE.Intersection;
  const blocked = castCut({ blow: 'stab', origin, dir }, { raycast: () => wall }, (_o, _d, far) => (far > 1 ? { id: 1, type: 'walker', dist: 1, head: false } : null));
  assert.deepEqual([blocked?.hit, blocked?.wall], [null, wall]);
});

test('after a blow the hand is back where it was', () => {
  const [part, fore, still, bent] = Array.from({ length: 4 }, () => new THREE.Object3D());
  const { rate, lands } = KNIFE.stab;
  for (const blow of ['slash', 'stab'] as const) {
    poseFist(still, null);
    poseFist(part, { blow, t: KNIFE[blow].lands });
    assert.ok(part.position.distanceTo(still.position) > 0.1, 'it moves');
    for (const t of [0, KNIFE[blow].rate]) {
      poseFist(part, { blow, t });
      assert.ok(part.position.distanceTo(still.position) < 1e-6 && part.quaternion.angleTo(still.quaternion) < 1e-6, blow);
    }
  }
  poseArm(still, bent, null);
  poseArm(part, fore, { blow: 'stab', t: lands });
  assert.ok(part.quaternion.angleTo(still.quaternion) > 0.5);
  poseArm(part, fore, { blow: 'stab', t: rate });
  assert.ok(part.quaternion.angleTo(still.quaternion) < 1e-6 && fore.quaternion.angleTo(bent.quaternion) < 1e-6);
});
