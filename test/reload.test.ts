import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { makeArm, makeGun } from '../src/guns.ts';
import { CYCLE, RELOAD, handle, type Handling } from '../src/reload.ts';
import { ORDER, WEAPONS, type WeaponKind } from '../src/sim/weapons.ts';

/** A gun in two hands, and a function that puts it at a moment of its handling. */
function setup(kind: WeaponKind) {
  const gun = makeGun(kind), hands = { left: makeArm(), right: makeArm() };
  const { slide, mag, rounds } = gun.userData;
  const pose = (over: Partial<Handling> = {}) => handle(gun, kind, { reload: 0, cycle: 1, work: 1, loaded: false, ...over }, hands);
  return { gun, hands, slide, mag, rounds, pose };
}
const moments = Array.from({ length: 101 }, (_, i) => i / 100);
/** How far a hand strays from a part while it should be holding it. */
const drift = (offsets: THREE.Vector3[]) => Math.max(...offsets.map((o) => o.distanceTo(offsets[0])));

test('the moments of every motion are in order', () => {
  for (const kind of ORDER) for (const motion of [RELOAD[kind], CYCLE[kind]]) {
    for (const track of [motion?.tilt, motion?.slide, motion?.lift, motion?.mag, motion?.left, motion?.right, motion?.clicks]) {
      for (const [i, [at]] of (track ?? []).entries()) assert.ok(at >= 0 && at <= 1 && (!i || at > track![i - 1][0]), `${kind} at ${at}`);
    }
  }
});

test('a reload leaves the gun as it was, with a full magazine', () => {
  for (const kind of ORDER.filter((k) => !WEAPONS[k].shells)) {
    const { hands, slide, mag, rounds, pose } = setup(kind);
    pose({ work: 0 });
    const before = [hands.left, hands.right, slide, mag].map((o) => o.position.clone());
    pose({ reload: 0.05 });
    assert.equal(rounds.visible, false, `${kind}: the old magazine is empty`);
    pose({ reload: 1 });
    assert.equal(rounds.visible, true, `${kind}: the new one is not`);
    [hands.left, hands.right, slide, mag].forEach((o, i) => assert.ok(o.position.distanceTo(before[i]) < 1e-6, kind));
    assert.equal(slide.rotation.z, 0);
  }
});

test('the left hand carries the magazine out of the gun and a new one in', () => {
  for (const kind of ORDER) {
    const { hands, mag, pose } = setup(kind), held: THREE.Vector3[] = [];
    let far = 0;
    for (const reload of moments) {
      pose({ reload });
      if (mag.position.length() < 1e-3) continue;
      held.push(hands.left.position.clone().sub(mag.position));
      far = Math.max(far, mag.position.length());
    }
    assert.ok(far > 0.3, `${kind}: out of the picture`);
    assert.ok(drift(held) < 1e-6, kind);
  }
});

test('a hand is on the slide, the pump or the bolt while it is pulled back', () => {
  const cases = [['pistol', 'left', 'reload'], ['smg', 'left', 'reload'], ['shotgun', 'left', 'cycle'], ['sniper', 'right', 'reload'], ['sniper', 'right', 'cycle']] as const;
  for (const [kind, side, phase] of cases) {
    const { hands, slide, pose } = setup(kind), held: THREE.Vector3[] = [];
    let last = 0;
    for (const t of moments) {
      pose(phase === 'reload' ? { reload: t } : { cycle: t, work: 0 });
      slide.updateMatrixWorld();
      if (slide.position.z > last + 1e-6) held.push(slide.worldToLocal(hands[side].position.clone()));
      last = slide.position.z;
    }
    assert.ok(held.length > 3, `${kind} ${phase}: it moves`);
    assert.ok(drift(held) < 1e-6, `${kind} ${phase}`);
  }
});

test('without hands no magazine hangs in the air', () => {
  for (const kind of ORDER) {
    const gun = makeGun(kind), { mag } = gun.userData;
    for (const reload of moments) {
      handle(gun, kind, { reload, cycle: 1, work: 1, loaded: false });
      assert.ok(!mag.visible || mag.position.length() < 0.2, kind);
    }
    handle(gun, kind, { reload: 1, cycle: 1, work: 0, loaded: true });
    assert.equal(mag.visible, !WEAPONS[kind].shells, `${kind}: only a loose shell is out of sight afterwards`);
  }
});
