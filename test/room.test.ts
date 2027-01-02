import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { DROP_SHARE } from '../src/sim/pickups.ts';
import { loadMap } from '../server/map.ts';
import { Room } from '../server/room.ts';
import type { ServerPlayer, Untrusted } from '../server/player.ts';
import type { Collision } from '../src/sim/collision.ts';
import { BATTERY } from '../src/sim/pickups.ts';
import { TICK, decodeMove, decodeSnapshot, encodeMove, type KickReason, type Message, type Move, type ServerMessage, type ShotMessage } from '../src/sim/protocol.ts';
import { CHANGE, DOUBLE, GUNS, SALVO, SPIN, SUPPLIES, WEAPONS, type PickupKind } from '../src/sim/weapons.ts';
import { TYPES, type ZombieType } from '../src/sim/types.ts';
import { ROLL } from '../src/sim/roll.ts';
import { seeded, type Point } from '../src/sim/util.ts';
import type { Zombie } from '../src/sim/zombies.ts';
import { FOG } from '../src/sim/fog.ts';
import { RAIN } from '../src/sim/rain.ts';

let map: Collision;
before(() => { map = loadMap(); });

/** A room without a network: messages end up in `inbox`, decoded unless they are snapshots. */
function setup(names = ['Ana']) {
  const room = new Room({ code: 'TEST2', map });
  const people = names.map((name) => {
    const inbox: ServerMessage[] = [], kicks: KickReason[] = [];
    const player = room.join(name, (m) => { if (!(m instanceof ArrayBuffer)) inbox.push(typeof m === 'string' ? JSON.parse(m) : JSON.parse(JSON.stringify(m))); });
    player.kick = (why) => { kicks.push(why); room.leave(player); };
    const all = <T extends ServerMessage['t']>(t: T) => inbox.filter((m): m is Message<T> => m.t === t);
    return { player, inbox, kicks, all, events: () => all('ev').flatMap((m) => m.ev) };
  });
  return { room, people };
}
const run = (room: Room, seconds: number, each?: () => void) => { for (let t = 0; t < seconds; t += TICK) { each?.(); room.tick(); } };
const moveTo = (p: ServerPlayer, pos: Point, over: Partial<Move> = {}) => p.move({ seq: p.seq, pos, yaw: Math.random(), pitch: 0, roll: 0, rollYaw: 0, rollFacing: 0, alive: true, onGround: true, sprinting: false, aiming: false, reloading: false, vest: false, torch: false, spinning: false, weapon: 'pistol', battery: BATTERY.cells, ...over });
const shotAt = (room: Room, p: ServerPlayer, z: Zombie, over: Untrusted<ShotMessage> = {}): Untrusted<ShotMessage> => ({ w: 'pistol', o: p.eye.toArray(), d: z.pos.clone().setY(z.pos.y + 1.1).sub(p.eye).normalize().toArray(), s: 0, seed: 1, at: room.time, ...over });

test('the server lets a minigun fire only after its barrels have turned, and shows others that they do', () => {
  const { room, people: [{ player }] } = setup(), z = target(room, player);
  let seen = false;
  room.join('Bia', (m) => { if (m instanceof ArrayBuffer) seen = !!decodeSnapshot(m)?.players.find((p) => p.id === player.id)?.spinning; });
  player.collect('gun-minigun');
  const shot = () => player.takeShot(shotAt(room, player, z, { w: 'minigun', s: 0 })), hold = (spinning: boolean, seconds: number) => run(room, seconds, () => moveTo(player, player.pos, { weapon: 'minigun', spinning }));
  hold(false, SPIN.up);
  assert.equal(shot(), null, 'carrying it is not enough');
  hold(true, SPIN.up / 2);
  assert.equal(shot(), null);
  hold(true, SPIN.up / 2);
  const taken = shot();
  assert.ok(taken && taken.spread > 0, 'nobody fires it without any spread');
  let fired = 0;
  run(room, 2, () => { moveTo(player, player.pos, { weapon: 'minigun', spinning: true }); while (shot()) fired++; });
  assert.ok(Math.abs(fired * WEAPONS.minigun.rate - 2) < 0.3, `${fired} shots in 2 s`);
  assert.ok(seen);
  hold(false, SPIN.down);
  assert.ok(!seen);
  assert.equal(shot(), null, 'and not once they stand still');
  moveTo(player, player.pos, { weapon: 'pistol', spinning: true });
  assert.ok(!player.spinning, 'a pistol has none');
});

test('the server accepts rolling movement and relays its pose', () => {
  const { room, people: [{ player, all }] } = setup();
  let observed = 0;
  room.join('Bia', (m) => {
    if (!(m instanceof ArrayBuffer)) return;
    const state = decodeSnapshot(m)?.players.find((p) => p.id === player.id);
    if (state?.roll) { observed++; assert.ok(Math.abs(Math.sin(state.rollYaw) + 1) < 0.001); assert.ok(Math.abs(state.rollFacing - Math.PI / 2) < 0.02); }
  });
  const start = player.pos.clone(), fixes = all('place').length;
  for (let t = 0; t < ROLL.duration; t += TICK) {
    const progress = (t + TICK) / ROLL.duration;
    const move = encodeMove(player.seq, { pos: { ...start, x: start.x + ROLL.speed * (t + TICK) }, yaw: 0, pitch: 0,
      alive: true, onGround: true, weapon: 'pistol', roll: progress, rollYaw: -Math.PI / 2, rollFacing: Math.PI / 2, battery: BATTERY.cells });
    player.move(decodeMove(new Uint8Array(move))!);
    assert.ok(Math.abs(player.roll - progress) <= 1 / 255);
    room.tick();
  }
  assert.equal(all('place').length, fixes, 'no correction during a roll');
  assert.ok(player.pos.x > start.x + ROLL.speed * ROLL.duration * 0.9);
  assert.ok(observed > 1, 'other players receive the roll');
});

test('the server refuses gunshots during a roll but accepts them after it ends', () => {
  const { room, people: [{ player }] } = setup();
  const z = target(room, player), shot = shotAt(room, player, z), ammo = player.ammo.pistol;
  moveTo(player, player.pos, { roll: 0.5 });
  assert.equal(player.takeShot(shot), null);
  assert.equal(player.ammo.pistol, ammo);
  moveTo(player, player.pos);
  assert.ok(player.takeShot(shot));
  assert.equal(player.ammo.pistol, ammo - 1);
});
/** A zombie standing three metres in front of a player, in plain view. */
function target(room: Room, p: ServerPlayer, type: ZombieType = 'walker') {
  const { nav } = room.world;
  for (let a = 0; a < 6.3; a += 0.3) {
    const x = p.pos.x + Math.cos(a) * 3, z = p.pos.z + Math.sin(a) * 3;
    if (!nav.canStand(x, z, p.pos.y) || Math.abs(nav.heightAt(x, z) - p.pos.y) > 0.3) continue;
    const zombie = room.horde.spawn(type, x, z, 1);
    if (room.world.hasLineOfSight(p.eye, zombie.pos.clone().setY(zombie.pos.y + 1.1))) return zombie;
    room.horde.clear();
  }
  throw new Error('no free spot for a target');
}

test('the first wave starts by itself after the countdown and hunts the players', () => {
  const { room, people: [a] } = setup();
  run(room, 19);
  assert.equal(room.waves.phase, 'break');
  run(room, 2);
  assert.equal(room.waves.phase, 'fight');
  assert.ok(a.events().some((e) => e.e === 'wave' && e.n === 1));
  run(room, 60);
  assert.ok(a.inbox.some((m) => m.t === 'hurt'), 'a player who stands still gets hurt');
});

test('when everyone is down the scores stay up, then a new game begins', () => {
  const { room, people: [a, b] } = setup(['Ana', 'Bia']);
  room.fog.start(0);
  room.rain.start(0);
  a.player.damage(200, null);
  assert.equal(room.over, false, 'one player is still standing');
  b.player.damage(200, null);
  assert.equal(room.over, true);
  run(room, 12.5);
  assert.equal(room.over, false);
  assert.ok(a.player.alive && b.player.alive);
  assert.equal(a.all('place').at(-1)?.why, 'restart');
  assert.equal(a.all('roster')[0].began, 0);
  assert.equal(a.all('roster').at(-1)?.began, room.began);
  assert.equal(a.all('roster').at(-1)?.fog, null);
  assert.equal(a.all('roster').at(-1)?.rain, null);
  assert.ok(room.began > 10, 'the new game begins with a new day');
});

test('fog starts for everyone and the room sends it to players who join later', () => {
  const { room, people: [a, b] } = setup(['Ana', 'Bia']);
  room.time = FOG.first + 1;
  const random = Math.random;
  try { Math.random = () => 0; room.tick(); } finally { Math.random = random; }
  const fog = room.fog.event;
  assert.ok(fog);
  assert.deepEqual(a.all('roster').at(-1)?.fog, fog);
  assert.deepEqual(b.all('roster').at(-1)?.fog, fog);
  assert.ok(a.events().some((e) => e.e === 'fog'));
  assert.ok(b.events().some((e) => e.e === 'fog'));
  const messages: ServerMessage[] = [];
  room.join('Cris', (m) => { if (typeof m === 'string') messages.push(JSON.parse(m)); });
  room.tick();
  assert.deepEqual(messages.find((m) => m.t === 'roster')?.fog, fog);
});

test('rain starts without a message and the room sends it to players who join later', () => {
  const { room, people: [a, b] } = setup(['Ana', 'Bia']);
  room.time = RAIN.first + 1;
  const random = Math.random;
  try { Math.random = () => 0; room.tick(); } finally { Math.random = random; }
  const rain = room.rain.event;
  assert.ok(rain);
  assert.deepEqual(a.all('roster').at(-1)?.rain, rain);
  assert.deepEqual(b.all('roster').at(-1)?.rain, rain);
  const messages: ServerMessage[] = [];
  room.join('Cris', (m) => { if (typeof m === 'string') messages.push(JSON.parse(m)); });
  room.tick();
  assert.deepEqual(messages.find((m) => m.t === 'roster')?.rain, rain);
});

test('the fallen return when the wave is cleared', () => {
  const { room, people: [a, b] } = setup(['Ana', 'Bia']);
  run(room, 21);
  a.player.damage(200, null);
  room.waves.queue = [];
  room.horde.clear();
  room.tick();
  assert.equal(room.waves.phase, 'break');
  assert.ok(a.player.alive);
  assert.equal(a.all('place').at(-1)?.why, 'revive');
  assert.equal(b.player.score, 250);
});

test('drops hand out ammunition for one weapon, cleared waves for all', () => {
  const { room, people: [{ player, all }] } = setup();
  player.guns = [...GUNS];
  player.ammo.minigun = 1; // it comes with all it can hold
  const gained = (what: () => void) => { const had = { ...player.ammo }; what(); return Object.fromEntries(GUNS.map((k) => [k, player.ammo[k] - had[k]])); };
  for (const kind of GUNS) {
    const only = Object.fromEntries(GUNS.map((k) => [k, k === kind ? SUPPLIES[kind][kind] : 0]));
    assert.deepEqual(gained(() => { room.pickups.drop(kind, player.pos.x, player.pos.z); room.tick(); }), only);
  }
  run(room, 21);
  assert.deepEqual(gained(() => { room.waves.queue = []; room.horde.clear(); room.tick(); }), { ...SUPPLIES.wave });
  assert.deepEqual(all('got').map((m) => m.k), [...GUNS, 'wave']);
});

test('zombies drop every kind of ammunition about equally often', () => {
  const { room, people: [{ player }] } = setup();
  player.guns = [...GUNS];
  const z = room.horde.spawn('bloater', player.pos.x + 5, player.pos.z, 1), count: Partial<Record<PickupKind, number>> = {};
  const each = 1000;
  for (let i = 0; i < each * GUNS.length / DROP_SHARE; i++) room.pickups.lootFrom(z, player);
  for (const { kind } of room.pickups.list) if (kind !== 'vest' && kind !== 'battery') count[kind] = (count[kind] ?? 0) + 1;
  assert.deepEqual(Object.keys(count).sort(), [...GUNS].sort());
  for (const kind of GUNS) assert.ok(Math.abs((count[kind] ?? 0) - each) < 150, JSON.stringify(count));
});

test('a kill is scored and reaches everyone\'s kill feed', () => {
  const { room, people: [a, b] } = setup(['Ana', 'Bia']);
  const z = target(room, a.player);
  z.set('chase'); // out of the ground, where it lies at first
  room.tick();
  for (let i = 0; i < 5 && z.alive; i++) { room.shoot(a.player, shotAt(room, a.player, z)); run(room, 0.2); }
  assert.equal(z.alive, false);
  assert.equal(a.player.kills, 1);
  assert.ok(a.player.score >= 100);
  assert.ok(a.inbox.some((m) => m.t === 'mark' && m.kill));
  const kill = b.events().find((e) => e.e === 'kill');
  assert.deepEqual([kill?.name, kill?.w, kill?.k], ['Ana', 'pistol', 'walker']);
});

test('a shot is judged by what the player saw when they fired', () => {
  const { room, people: [a] } = setup();
  const z = target(room, a.player);
  z.set('chase'); // out of the ground
  z.cooldown = 9;
  room.tick();
  const shot = shotAt(room, a.player, z), hp = z.hp;
  const away = z.pos.clone().sub(a.player.pos).setY(0).normalize();
  for (let i = 0; i < 4; i++) { room.tick(); z.pos.x += -away.z * 0.8; z.pos.z += away.x * 0.8; }
  room.past.last!.zombies[0].pos = z.pos.clone();
  a.player.eye.copy(a.player.pos).setY(a.player.pos.y + 1.62);
  room.shoot(a.player, { ...shot, at: room.time });
  assert.equal(z.hp, hp, 'aimed at the present, the shot misses');
  room.shoot(a.player, shot);
  assert.ok(z.hp < hp, 'aimed at the past, it hits');
});

test('rate of fire, ammunition and bad input are enforced', () => {
  const { room, people: [{ player }] } = setup();
  const z = target(room, player, 'bloater');
  z.hp = 1e9;
  room.tick();
  for (let i = 0; i < 50; i++) room.shoot(player, shotAt(room, player, z));
  assert.ok(player.shots <= 3, `${player.shots} pistol shots went off at once`);
  for (const bad of [{ w: 'cannon' }, { w: 'constructor' }, { o: [0, 500, 0] }, { o: [NaN, 0, 0] }, { d: null }, { s: 'x' }, { seed: 1.5 }, { at: null }]) {
    run(room, 0.5);
    const before = player.shots;
    room.shoot(player, shotAt(room, player, z, bad));
    assert.equal(player.shots, before, JSON.stringify(bad));
  }
  player.ammo.pistol = 0;
  const before = player.shots;
  room.shoot(player, shotAt(room, player, z));
  assert.equal(player.shots, before);
});

test('bursts at full pace reach the zombies, however unevenly they arrive', () => {
  const { room, people: [{ player }] } = setup(), { rate } = WEAPONS.pistol, late = 0.1;
  room.waves.update = () => {};
  const z = target(room, player), random = seeded(7), arrivals: number[] = [];
  z.hp = 1e9;
  player.ammo.pistol = 1e3;
  for (let b = 0; b < 40; b++) for (let i = 0; i < SALVO.shots; i++) arrivals.push(Math.max(arrivals.at(-1) ?? 0, b * SALVO.shots * rate + i * SALVO.gap + random() * late));
  run(room, 0.5);
  const start = room.time, all = arrivals.length;
  while (arrivals.length) {
    while (arrivals[0] <= room.time - start) { arrivals.shift(); player.takeShot(shotAt(room, player, z)); }
    room.tick();
    player.hp = 100;
  }
  assert.equal(player.shots, all);
});

test('two shells at once hurt twice as much, take both, and hold up only the shotgun', () => {
  const { room, people: [{ player, events }] } = setup(), { mag, rate } = WEAPONS.shotgun;
  room.waves.update = () => {};
  const z = target(room, player, 'brute');
  z.update = () => true;
  z.set('chase');
  z.hp = 1e6;
  const fire = (over: Untrusted<ShotMessage>) => { const { hp } = z, had = player.ammo.shotgun; room.shoot(player, shotAt(room, player, z, { w: 'shotgun', ...over })); return [hp - z.hp, had - player.ammo.shotgun]; };
  player.guns.push('shotgun', 'smg');
  player.ammo.shotgun = mag; player.ammo.smg = 9;
  run(room, 0.5);
  const [one] = fire({});
  assert.ok(one > 0);
  run(room, rate + 0.1);
  const [both, shells] = fire({ two: true });
  assert.ok(Math.abs(both / one - 2) < 0.01, `${both} instead of twice ${one}`);
  assert.equal(shells, DOUBLE.shells);
  room.tick();
  assert.deepEqual(events().flatMap((e) => (e.e === 'shot' ? [!!e.two] : [])), [false, true], 'the others see which it was');
  run(room, CHANGE);
  const before = player.shots;
  room.shoot(player, shotAt(room, player, z, { w: 'smg' }));
  assert.equal(player.shots, before + 1, 'another gun is ready');
  run(room, rate);
  assert.deepEqual(fire({}), [0, 0], 'this one is not, after the time of a normal shot');
  run(room, DOUBLE.rate - rate);
  player.ammo.shotgun = 1;
  assert.deepEqual(fire({ two: true }), [0, 0], 'one shell is not two');
  assert.equal(fire({ two: 'yes' })[1], 1);
  const { shots } = player;
  room.shoot(player, shotAt(room, player, z, { two: true }));
  assert.equal(player.shots, shots, 'nor does a pistol have two');
});

test('players can run but not teleport, and stale positions are ignored', () => {
  const { room, people: [{ player, inbox }] } = setup();
  run(room, 1);
  const start = player.pos.clone();
  moveTo(player, { x: start.x + 0.4, y: start.y, z: start.z });
  assert.ok(Math.abs(player.pos.x - start.x - 0.4) < 1e-9);
  const seq = player.seq;
  moveTo(player, { x: start.x + 60, y: start.y, z: start.z });
  assert.ok(player.pos.x < start.x + 1);
  const answer = inbox.at(-1);
  assert.ok(answer?.t === 'place' && answer.why === 'fix');
  moveTo(player, { x: start.x, y: start.y, z: start.z }, { seq });
  assert.notEqual(player.pos.x, start.x);
});

test('equal nicknames are told apart', () => {
  const { people } = setup(['Ana', 'ana', 'Ana']);
  assert.deepEqual(people.map((p) => p.player.name), ['Ana', 'ana (2)', 'Ana (3)']);
});

test('someone who does nothing for three minutes is removed', () => {
  const { room, people: [a] } = setup();
  room.waves.update = () => {};
  run(room, 181);
  assert.deepEqual(a.kicks, ['idle']);
  assert.equal(room.players.length, 0);
});

test('zombies go for the nearest player', () => {
  const { room, people: [a, b] } = setup(['Ana', 'Bia']);
  const { nav } = room.world;
  const far = nav.spawnCells.find((c) => Math.hypot(nav.cellX(c) - a.player.pos.x, nav.cellZ(c) - a.player.pos.z) > 40)!;
  b.player.pos.set(nav.cellX(far), nav.ground[far], nav.cellZ(far));
  const z = room.horde.spawn('walker', b.player.pos.x + 1, b.player.pos.z, 1);
  assert.equal(z.target, b.player);
  room.leave(b.player);
  room.tick();
  assert.equal(z.target, a.player);
});

test('a harpy takes off, swoops, and can be shot out of the air', () => {
  const { room, people: [{ player, inbox }] } = setup();
  room.waves.update = () => {};
  room.tick();
  const spot = room.waves.findSpawn()!, z = room.horde.spawn('flyer', spot.x, spot.z, 1);
  let top = 0;
  run(room, 40, () => { player.idle = 0; player.hp = 100; if (z.state === 'chase' && z.los) top = Math.max(top, z.pos.y - player.pos.y); });
  assert.ok(top > 2.5, `it only got ${top} m above the player`);
  assert.ok(inbox.some((m) => m.t === 'hurt' && m.n === 15), 'someone who stands still gets hit');

  assert.equal(room.horde.get(z.id), z, 'still the same game');
  for (let i = 0; i < 400 && !(z.state === 'chase' && z.los && z.pos.y - player.pos.y > 2.5); i++) { player.hp = 100; room.tick(); }
  const { nav } = room.world, high = z.pos.y;
  for (let i = 0; i < 40 && z.alive; i++) { player.cool = 1; room.shoot(player, shotAt(room, player, z)); room.tick(); }
  assert.equal(z.alive, false);
  assert.equal(player.kills, 1);
  run(room, 1.5);
  assert.ok(z.pos.y < high - 1, 'the body falls');
  room.pickups.list = [];
  z.pos.set(nav.cellX(nav.blocked.indexOf(1, nav.blocked.length >> 1)), 9, nav.cellZ(nav.blocked.indexOf(1, nav.blocked.length >> 1)));
  for (let i = 0; i < 100 && !room.pickups.list.length; i++) room.pickups.lootFrom(z, player);
  const [loot] = room.pickups.list;
  assert.ok(nav.playable(nav.index(loot.x, loot.z, loot.y)), 'what it drops can be reached');
});

/** A room with nothing in it but a brute at this distance, in plain view of the player. */
function bossRoom(distance: number) {
  const { room, people: [{ player, all, events }] } = setup();
  room.waves.update = () => {};
  room.pickups.spread = () => {};
  room.tick();
  const { nav } = room.world;
  for (let a = 0; a < 6.3; a += 0.1) {
    const x = player.pos.x + Math.cos(a) * distance, z = player.pos.z + Math.sin(a) * distance;
    if (!nav.canStand(x, z, player.pos.y) || Math.abs(nav.heightAt(x, z) - player.pos.y) > 0.5) continue;
    const boss = room.horde.spawn('brute', x, z, 1);
    if (room.world.hasLineOfSight(player.eye, boss.pos.clone().setY(boss.pos.y + 1.5))) return { room, player, all, events, boss };
    room.horde.clear();
  }
  throw new Error('no free spot for the boss');
}

test('a brute throws rocks from afar and its punch launches people', () => {
  const far = bossRoom(14);
  run(far.room, 8, () => { far.player.hp = 100; });
  assert.ok(far.events().some((e) => e.e === 'rock') && far.events().some((e) => e.e === 'crash'));
  assert.ok(far.all('hurt').some((m) => m.lift > 0), 'the rock hits someone who stands still');

  const close = bossRoom(2.5);
  run(close.room, 4, () => { close.player.hp = 100; });
  const punch = close.all('hurt').find((m) => m.lift >= 6);
  assert.ok(punch && punch.knock >= 15, 'far away');
  const { player } = close, from = player.pos.clone();
  player.slack = 14; // even right after coming back into the game
  const seq = player.seq;
  for (let i = 1; i <= 15; i++) { moveTo(player, { x: from.x + i * 0.8, y: from.y + 0.5, z: from.z }); player.update(); }
  assert.equal(player.seq, seq, 'the server accepts the flight');
});

test('a boss wave is played to its end', () => {
  const { room, people: [{ player, events }] } = setup();
  room.waves.n = 7; room.waves.timer = 0;
  run(room, 12, () => { player.hp = 100; player.idle = 0; });
  assert.equal(room.horde.list[0].type, 'bull');
  assert.ok(events().some((e) => e.e === 'wave' && e.n === 8 && e.bosses === 1 && e.count > 1));
  run(room, 90, () => {
    player.hp = 100; player.idle = 0;
    for (const z of room.horde.list) if (z.alive) z.damage(1e9, false, z.pos.clone().normalize(), 1, z.pos, player);
  });
  assert.ok(room.waves.phase === 'break' && events().some((e) => e.e === 'clear' && e.n === 8));
});

test('a brute drops supplies along the way and when it falls', () => {
  const { room, player, boss } = bossRoom(10);
  player.guns = [...GUNS];
  const dir = boss.pos.clone().sub(player.pos).normalize();
  const hit = (n: number) => boss.damage(n, false, dir, 1, boss.pos, player);
  const { hp } = TYPES.brute;
  assert.equal(hit(hp * 0.2), false);
  assert.equal(room.pickups.list.length, 0);
  hit(hp * 0.1);
  assert.ok(room.pickups.list.length >= 2, 'the first quarter is gone');
  assert.ok(Math.abs(boss.health - 0.7) < 1e-9);
  assert.equal(hit(hp * 0.7), true);
  room.pickups.list = [];
  room.pickups.lootFrom(boss, player);
  assert.deepEqual(room.pickups.list.map((p) => p.kind).sort(), ['med', 'battery', ...GUNS].sort());
});
