import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LINES, SPEECH, Speech, secondsOf } from '../src/speech.ts';
import { TICK } from '../src/sim/protocol.ts';
import { STORY } from '../src/sim/story.ts';

/** Every line that shows up in so many seconds: from when to when. */
function listen(speech: Speech, seconds: number) {
  const heard: { text: string; from: number; to: number }[] = [];
  let was = '';
  for (let t = 0; t < seconds; t += TICK) {
    const now = speech.update(TICK);
    if (now !== was) {
      assert.ok(!was || !now, 'one does not run into the next');
      if (now) heard.push({ text: now, from: t, to: seconds }); else heard.at(-1)!.to = t;
      was = now;
    }
  }
  return heard;
}

test('each line comes two seconds after the one before it has gone, the urgent one first', () => {
  const speech = new Speech();
  speech.say('Um.');
  speech.say('Dois.');
  speech.say('Antes de tudo.', true);
  const heard = listen(speech, 30);
  assert.deepEqual(heard.map((h) => h.text), ['Antes de tudo.', 'Um.', 'Dois.']);
  heard.slice(1).forEach((h, i) => assert.ok(h.from - heard[i].to >= SPEECH.gap - TICK, `${h.from - heard[i].to} s`));
  assert.ok(speech.free);
});

test('a line that is cut off is followed by the same breath', () => {
  const speech = new Speech();
  speech.say('Uma frase que ninguém vai ouvir até o fim.');
  speech.update(TICK);
  speech.say('Nem esta.');
  speech.hush();
  assert.ok(!speech.free);
  speech.say('Outra.');
  const [next] = listen(speech, 5);
  assert.equal(next.text, 'Outra.');
  assert.ok(next.from >= SPEECH.gap - TICK * 2, `${next.from} s`);
});

test('he has finished before the mission goes on', () => {
  for (const phase of ['talk', 'look'] as const) {
    const lines = LINES[phase]!, needed = lines.reduce((s, text) => s + secondsOf(text) + SPEECH.gap, 0);
    assert.ok(needed <= STORY[phase], `${phase}: ${needed} s of ${STORY[phase]}`);
  }
});
