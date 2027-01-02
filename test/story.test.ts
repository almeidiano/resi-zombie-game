import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import type { ServerPlayer } from '../server/player.ts';
import type { Collision } from '../src/sim/collision.ts';
import { dayPart } from '../src/sim/daytime.ts';
import { FLATS, FLAT_SITE, SPOTS, doorOf, flatOf, storeyOf } from '../src/sim/flats.ts';
import { PLAN } from '../src/sim/building.ts';
import { UNLOCKED } from '../src/sim/doors.ts';
import { TICK, type Message, type ServerMessage } from '../src/sim/protocol.ts';
import { rainAt } from '../src/sim/rain.ts';
import { DUSK, GENERATOR_AT, NIGHT_FROM, OUTAGE, SPOT_AT, STORY, carries, onMission, powered, skyAt, type Phase, type StoryState } from '../src/sim/story.ts';
import { LONG_MAG, WEAPONS, magOf } from '../src/sim/weapons.ts';
import type { Point } from '../src/sim/util.ts';

let map: Collision;
before(() => { map = loadMap(); });

/** A room in which nobody can be hurt, and what each of its players has heard about the mission. */
function setup(names = ['Ana'], safe = true) {
  const room = new Room({ code: 'TEST2', map });
  const people = names.map((name) => {
    const inbox: ServerMessage[] = [], player = room.join(name, (m) => { if (!(m instanceof ArrayBuffer)) inbox.push(typeof m === 'string' ? JSON.parse(m) : structuredClone(m)); });
    player.kick = () => room.leave(player);
    if (safe) player.damage = () => {};
    return { player, heard: () => inbox.filter((m): m is Message<'story'> => m.t === 'story').at(-1)!.s };
  });
  return { room, people, story: room.story };
}
const run = (room: Room, seconds: number, each?: () => boolean | void) => { for (let t = 0; t < seconds; t += TICK) { for (const p of room.players) p.idle = 0; if (each?.()) return true; room.tick(); } return false; };
const to = (p: ServerPlayer, at: Point) => p.place(p.pos.clone().set(at.x, at.y, at.z), 'fix');
const until = (room: Room, phase: Phase, seconds: number, each?: () => void) => { run(room, seconds, () => { each?.(); return room.story.state.phase === phase; }); assert.equal(room.story.state.phase, phase); };
const calm = (room: Room) => { room.horde.clear(); };
/** Lightning has struck, and the player has done all that leads to the search. */
function toSearch(room: Room, p: ServerPlayer) {
  const { story } = room;
  room.waves.n = 1;
  story.begin(true);
  until(room, 'call', 9);
  to(p, story.man.pos);
  assert.deepEqual(story.use(p), { do: 'talk' });
  until(room, 'walk', STORY.talk + 1);
  until(room, 'look', 200, () => { to(p, story.man.pos); calm(room); });
  until(room, 'search', STORY.look + 1);
}
const fuses = (room: Room) => [...room.story.hidden].filter(([, what]) => what === 'fuse').map(([n]) => n);
/** Everything up to the repair, as fast as can be. */
function toRepair(room: Room, p: ServerPlayer) {
  toSearch(room, p);
  for (const n of fuses(room)) { to(p, SPOT_AT[n]); room.use(p, { t: 'use', n } as never); }
  to(p, GENERATOR_AT);
  assert.deepEqual(room.story.use(p), { do: 'give' });
  assert.equal(room.story.state.phase, 'repair');
}

test('rain and darkness come bit by bit during the wave before, and lightning strikes only when both are there', () => {
  const { room, story, people: [{ heard }] } = setup();
  room.time += NIGHT_FROM - DUSK.before - 5; // the sun is setting
  room.waves.n = 1; room.waves.phase = 'fight'; room.waves.queue = ['walker']; room.waves.maxAlive = 0;
  let wet = 0;
  run(room, DUSK.before + DUSK.rise + 30, () => {
    const now = rainAt(room.rain.event, room.clock);
    assert.ok(now - wet < 0.03, `it rains ${now} after ${wet}`);
    wet = now;
  });
  assert.ok(wet > 0.65);
  assert.equal(story.state.phase, 'off', 'not in the middle of a wave');
  assert.equal(dayPart(skyAt(story.state, room.clock)).part, 'night');
  room.waves.phase = 'break'; room.waves.queue = []; room.waves.timer = 12;
  until(room, 'omen', DUSK.pause + 1);
  assert.ok(powered(story.state), 'everyone looks there before it strikes');
  until(room, 'strike', STORY.omen + 1);
  run(room, TICK * 2);
  assert.ok(!powered(heard()));
  until(room, 'call', STORY.strike + 1);
  assert.equal(room.waves.phase, 'break', 'no wave begins during the mission');
});

test('a wave that would run into the lightning waits for it', () => {
  const { room } = setup();
  room.time += NIGHT_FROM - DUSK.before - 1;
  room.waves.n = 1; room.waves.phase = 'break'; room.waves.timer = 1e9;
  run(room, DUSK.before);
  room.waves.timer = 1;
  until(room, 'omen', 30);
  assert.equal(room.waves.n, 1);
});

test('nobody of the horde comes while he speaks, and none finds him while he hides', () => {
  const { room, story, people: [{ player: p }] } = setup(), { man } = story;
  room.waves.n = 1;
  story.begin(true);
  until(room, 'call', 9);
  run(room, 20);
  assert.ok(room.horde.aliveCount > 0);
  to(p, man.pos);
  run(room, 0.2);
  assert.equal(story.use(p), null, 'first they have to go');
  calm(room);
  run(room, 0.2);
  assert.deepEqual(story.use(p), { do: 'talk' });
  run(room, STORY.talk - 1, () => { assert.equal(room.horde.aliveCount, 0); });
  until(room, 'walk', 3);
  let most = 0;
  until(room, 'look', 240, () => { to(p, man.pos); most = Math.max(most, room.horde.aliveCount); if (room.horde.aliveCount > 9) calm(room); man.hp = man.maxHp; });
  assert.ok(most > 6, `${most} on the way`);
  run(room, STORY.look - 1, () => { assert.equal(room.horde.aliveCount, 0); });
  until(room, 'search', 3);
  to(p, SPOT_AT[story.state.flats[0] * SPOTS]);
  man.hp = man.maxHp;
  run(room, 60);
  assert.ok(room.horde.aliveCount > 10 && man.hp === man.maxHp && !story.bait);
});

test('zombies find a way to whoever searches a flat, on every storey', () => {
  const { room, people: [{ player: p }] } = setup();
  room.waves.phase = 'break'; room.waves.timer = 1e9;
  for (let flat = 0; flat < FLATS; flat += 3) { // a locked one as well: somebody in there is no safer
    to(p, SPOT_AT[flat * SPOTS]);
    run(room, 0.5);
    let found = 0;
    for (let i = 0; i < 40; i++) if (room.waves.findSpawn()) found++;
    assert.ok(found > 30, `${found} of 40 for flat ${flat}`);
  }
});

test('nobody is attacked by a wave before the night, and the mission does not come by day', () => {
  const { room, story } = setup();
  room.waves.n = 1; room.waves.phase = 'break'; room.waves.timer = 1e9;
  run(room, 10);
  assert.equal(story.state.phase, 'off');
});

test('Diógenes waits for company on his way, and reaches the generator with it', () => {
  const { room, story, people: [{ player: p }] } = setup(), { man } = story;
  room.waves.n = 1;
  story.begin(true);
  until(room, 'call', 9);
  assert.equal(story.use(p), null, 'too far away to talk');
  to(p, man.pos);
  story.use(p);
  until(room, 'walk', STORY.talk + 1);
  to(p, { x: room.world.nav.cellX(room.world.home), y: 0, z: room.world.nav.cellZ(room.world.home) });
  calm(room);
  const from = man.pos.clone();
  man.safe = 1e9;
  run(room, 5, () => calm(room));
  assert.ok(man.pos.distanceTo(from) < 1, 'alone he does not go');
  let seconds = 0;
  until(room, 'look', 200, () => { to(p, man.pos); calm(room); seconds += TICK; });
  assert.ok(seconds > 25 && seconds < 110, `${seconds} s`);
  assert.ok(Math.hypot(man.pos.x - GENERATOR_AT.x, man.pos.z - GENERATOR_AT.z) < 3);
});

test('each fuse is in an open flat of its own, all of which can be reached, and nobody is told where', () => {
  const { room, story, people: [{ player: p, heard }] } = setup();
  for (let i = 0; i < 4; i++) {
    room.story.clear(); room.rain.reset();
    toSearch(room, p);
    const found = fuses(room), { flats } = story.state, { nav } = room.world;
    assert.equal(new Set(found.map(flatOf)).size, STORY.fuses);
    assert.ok(found.every((n) => flats.includes(flatOf(n))));
    assert.equal(flats.length, UNLOCKED.mission * PLAN.storeys);
    assert.ok(flats.every((f) => !room.world.locked[doorOf(FLAT_SITE, f)]), 'none of them is locked');
    for (const f of flats) nav.setLived(doorOf(FLAT_SITE, f), true); // the way into a flat is only worked out while somebody is in it
    nav.updateField([p.pos]);
    for (const f of flats) for (let n = f * SPOTS; n < (f + 1) * SPOTS; n++) assert.ok(nav.pathDistance(SPOT_AT[n].x, SPOT_AT[n].z, SPOT_AT[n].y + 0.2) < 500, `spot ${n}`); // the shut door counts as a long way
    for (const f of flats) nav.setLived(doorOf(FLAT_SITE, f), false);
    run(room, 0.1);
    assert.ok(!('hidden' in heard()) && heard().fuses.every((x) => x.is === 'lost' && !x.p));
  }
});

test('he remembers over the radio first the storey and then the flat', () => {
  const { room, story, people: [{ player: p }] } = setup();
  toSearch(room, p);
  assert.ok(!story.state.hint);
  run(room, STORY.hint + 1, () => calm(room));
  const [n] = fuses(room);
  assert.deepEqual(story.state.hint, { storey: storeyOf(flatOf(n)) });
  run(room, STORY.hint + 1, () => calm(room));
  assert.deepEqual(story.state.hint, { storey: storeyOf(flatOf(n)), flat: flatOf(n) });
});

test('whoever has a fuse can only fire the pistol, and loses it by falling', () => {
  const { room, story, people: [{ player: ana }, { player: bia }] } = setup(['Ana', 'Bia']);
  toSearch(room, ana);
  const [n] = fuses(room), shot = (p: ServerPlayer, w: string) => p.takeShot({ w, o: p.eye.toArray(), d: [0, 0, -1], s: 0, seed: 1, at: room.time });
  ana.collect('gun-smg');
  to(ana, SPOT_AT[n]);
  room.use(ana, { t: 'use', n } as never);
  assert.ok(carries(story.state, ana.id) && !carries(story.state, bia.id));
  assert.equal(shot(ana, 'smg'), null);
  assert.ok(shot(ana, 'pistol'));
  run(room, TICK * 2);
  ana.hp = 0;
  run(room, TICK * 2);
  const lying = story.state.fuses.find((f) => f.is === 'lies')!;
  assert.ok(lying.p && Math.hypot(lying.p[0] - SPOT_AT[n].x, lying.p[2] - SPOT_AT[n].z) < 1);
  to(bia, SPOT_AT[n]);
  assert.equal(story.use(bia)?.do, 'take');
  assert.ok(carries(story.state, bia.id));
});

test('drawers cannot be searched through a wall, from afar or twice', () => {
  const { room, story, people: [{ player: p }] } = setup();
  toSearch(room, p);
  const n = story.state.flats[0] * SPOTS;
  room.use(p, { t: 'use', n } as never);
  assert.ok(!story.state.searched.length);
  to(p, SPOT_AT[n]);
  assert.deepEqual(story.use(p), { do: 'search', n });
  assert.ok(story.state.searched.includes(n));
  const again = story.use(p);
  assert.ok(!again || (again.do === 'search' && again.n !== n));
});

test('the repair takes as long as he stands, brings a big wave, and ends with light, dawn and the prize', () => {
  const { room, story, people: [{ player: p, heard }] } = setup(), { man } = story, score = p.score;
  toRepair(room, p);
  man.hp = 0; // on the ground he does nothing
  const { work } = story.state;
  run(room, 3);
  assert.ok(story.state.work - work < 0.1);
  to(p, man.pos);
  assert.deepEqual(story.use(p), { do: 'lift' });
  let most = 0, brute = false;
  run(room, STORY.repair + 2, () => { man.hp = man.maxHp; most = Math.max(most, room.horde.aliveCount); brute ||= room.horde.list.some((z) => z.type === 'brute'); return !onMission(story.state); });
  assert.ok(most >= 15 && most <= 50, `${most} zombies`);
  assert.ok(brute);
  run(room, 0.2);
  assert.ok(heard().prize && powered(heard()));
  assert.ok(p.guns.includes('smg') && p.score >= score + STORY.points);
  assert.equal(magOf('smg', heard().prize), LONG_MAG);
  assert.equal(magOf('pistol', true), WEAPONS.pistol.mag);
  run(room, 60, () => calm(room));
  assert.notEqual(dayPart(skyAt(story.state, room.clock)).part, 'night', 'the night is over');
  assert.equal(rainAt(room.rain.event, room.clock), 0);
  assert.ok(room.waves.n > 1, 'the waves go on');
});

test('the horde goes for Diógenes, who falls but does not die', () => {
  const { room, story, people: [{ player: p }] } = setup();
  toRepair(room, p);
  to(p, { x: room.world.nav.cellX(room.world.home), y: 0.1, z: room.world.nav.cellZ(room.world.home) });
  assert.ok(run(room, 80, () => story.state.man.down), 'left alone he falls');
  assert.equal(story.state.phase, 'repair');
  assert.equal(story.bait, null, 'and is left in peace');
});

test('later the power fails now and then at night, and comes back by itself or at the press of a button', () => {
  const { room, story, people: [{ player: p }] } = setup();
  room.waves.timer = 1e9;
  story.state.stop = null; story.state.phase = 'idle'; story.state.since = 0; story.state.prize = true;
  let night = true;
  assert.ok(run(room, 3000, () => { calm(room); night = dayPart(skyAt(story.state, room.clock)).part === 'night'; return story.state.phase === 'outage'; }));
  assert.ok(night && !powered(story.state));
  const { score } = p;
  to(p, GENERATOR_AT);
  assert.deepEqual(story.use(p), { do: 'restart' });
  assert.ok(powered(story.state) && p.score === score + STORY.press);
  story.state.phase = 'outage'; story.state.since = room.clock;
  run(room, OUTAGE.lasts + 1, () => calm(room));
  assert.ok(powered(story.state));
});

test('whoever joins hears of the mission at once, and a new game begins without it', () => {
  const { room, story, people: [{ player: p }] } = setup();
  toSearch(room, p);
  let told: StoryState | undefined;
  room.join('Caio', (m) => { if (!(m instanceof ArrayBuffer) && typeof m !== 'string' && m.t === 'story') told = structuredClone(m.s); });
  assert.deepEqual(told?.flats, story.state.flats);
  for (const q of room.players) q.hp = 0;
  room.onDown(p);
  run(room, 13);
  assert.equal(story.state.phase, 'off');
  assert.ok(room.world.doors.every((o) => !o) && !room.waves.held);
});
