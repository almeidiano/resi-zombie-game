import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Daylight } from '../src/daylight.ts';
import { PARTS, dayPart, type DayMoment } from '../src/sim/daytime.ts';

test('a game begins where it is told to and each part of the day lasts its minutes', () => {
  const minutes = { day: 5, sunset: 1, night: 3, dawn: 2 };
  const at = (min: number, start?: 'night') => dayPart(min * 60, minutes, start ?? 'day').part;
  assert.deepEqual([4.9, 5.1, 6.1, 9.1, 11.1].map((m) => at(m)), ['day', 'sunset', 'night', 'dawn', 'day']);
  assert.deepEqual([0, 2.9, 3.1, 5.1, 10.1].map((m) => at(m, 'night')), ['night', 'night', 'dawn', 'day', 'sunset']);
  assert.equal(dayPart(5.5 * 60, minutes, 'day').share, 0.5);
});

test('parts of 0 minutes are left out', () => {
  for (const s of [0, 100, 1e5]) {
    assert.equal(dayPart(s, { day: 0, sunset: 0, night: 5, dawn: 0 }, 'day').part, 'night');
    assert.deepEqual(dayPart(s, { day: 0, sunset: 0, night: 0, dawn: 0 }, 'day'), { part: 'day', share: 0 });
  }
});

test('the light never jumps, not even when sun and moon change places', () => {
  const daylight = new Daylight(new THREE.Scene()), { light, hemi, fog, uniforms } = daylight, focus = { x: 0, y: 0, z: 0 };
  /** Everything that is drawn, as numbers. The direction counts as much as the light is bright. */
  const drawn = (moment: DayMoment) => {
    daylight.update(moment, focus);
    const way = light.position.clone().sub(light.target.position).normalize().multiplyScalar(light.color.r + light.color.g + light.color.b);
    return [...way, ...light.color, ...hemi.color, ...hemi.groundColor, ...fog.color, fog.density * 100, daylight.torch, daylight.map, ...uniforms.sky.value.flatMap((c) => [...c]), uniforms.stars.value];
  };
  let before = drawn({ part: PARTS.at(-1)!, share: 1 });
  for (const part of PARTS) for (let i = 0; i < 1000; i++) {
    const now = drawn({ part, share: i / 1000 });
    now.forEach((v, n) => assert.ok(Number.isFinite(v) && Math.abs(v - before[n]) < 0.04, `value ${n} goes from ${before[n]} to ${v} at ${i / 1000} of the ${part}`));
    before = now;
  }
});
