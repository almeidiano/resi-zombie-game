import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { ZombieView } from '../src/zombies.ts';
import type { Push, Ragdolls } from '../src/ragdoll.ts';
import type { NavGrid } from '../src/sim/nav.ts';
import { TYPE_NAMES, type ZombieState, type ZombieType } from '../src/sim/types.ts';

const zombie = (type: ZombieType, over: Partial<ZombieState> = {}): ZombieState => ({ id: 1, type, state: 'chase', t: 0, pos: new THREE.Vector3(), yaw: 0, gait: 0, phase: 0, climb: false, fall: 1, size: 1, speed: 2, look: 0, hat: null, health: 1, ...over });

/** A view over flat ground that notes who falls, without the physics: Node.js cannot load Rapier's build for browsers. */
function setup() {
  const fallen: Push[] = [];
  let frozen = 0;
  const ragdolls = { add: (_: unknown, push: Push) => { fallen.push({ ...push, blow: push.blow && { ...push.blow } }); return { freeze: () => { frozen++; } }; } } as unknown as Ragdolls;
  const view = new ZombieView(new THREE.Scene(), ragdolls, { heightAt: () => 0 } as unknown as NavGrid);
  return { view, fallen, frozen: () => frozen };
}

test('every kind of zombie goes limp once when it dies', () => {
  for (const type of TYPE_NAMES) {
    const { view, fallen } = setup(), z = zombie(type);
    view.sync([z], 0, 0.02);
    assert.equal(fallen.length, 0);
    view.struck(z.id, [0, 1, 0], [0, 0, -1]);
    z.state = 'dead'; // the same object changes, as in single player
    view.sync([z], 0.02, 0.02);
    view.sync([z], 0.04, 0.02);
    assert.equal(fallen.length, 1, type);
    assert.ok(fallen[0].blow!.z < 0, 'it falls the way it was shot');
  }
});

test('online, where every frame brings new objects, it goes limp as well', () => {
  const { view, fallen } = setup();
  view.sync([zombie('walker')], 0, 0.02);
  view.sync([zombie('walker', { state: 'dead' })], 0.02, 0.02);
  assert.equal(fallen.length, 1);
});

test('a body that was there before the page saw it just lies there', () => {
  const { view, fallen } = setup();
  view.sync([zombie('walker', { state: 'dead', t: 2 })], 0, 0.02);
  view.sync([zombie('walker', { state: 'dead', t: 2.02 })], 0.02, 0.02);
  assert.equal(fallen.length, 0);
});

test('a body leaves the physics when it is removed', () => {
  const { view, frozen } = setup();
  view.sync([zombie('walker')], 0, 0.02);
  view.sync([zombie('walker', { state: 'dead' })], 0.02, 0.02);
  view.sync([], 0.04, 0.02);
  assert.equal(frozen(), 1);
  assert.equal(view.shown.size, 0);
});
