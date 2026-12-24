import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import WebSocket from 'ws';
import { createApp } from '../server/app.ts';
import { loadMap } from '../server/map.ts';
import type { Collision } from '../src/sim/collision.ts';
import { PROTOCOL, type Message, type ServerMessage } from '../src/sim/protocol.ts';

/** A message of the server, or word that a snapshot came. */
type Incoming = ServerMessage | { t: 'snapshot' };
type Name = Incoming['t'];
interface Client {
  ws: WebSocket;
  inbox: Incoming[];
  /** Takes anything, as the server has to. */
  send(message: { t: string; [key: string]: unknown }): void;
  /** The next message of a kind. */
  next<T extends Name>(t: T): Promise<Extract<Incoming, { t: T }>>;
}

let app: ReturnType<typeof createApp>, port: number, map: Collision;
const clients: Client[] = [];
before(async () => {
  map = await loadMap(new URL('../condo.glb', import.meta.url));
  app = createApp({ map, maxRooms: 2, origins: ['https://game.test'], log: () => {} });
  port = await app.listen(0, '127.0.0.1');
});
after(async () => { for (const c of clients) c.ws.terminate(); await app.close(); });

async function client(name?: string, origin = 'https://game.test'): Promise<Client> {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin }), inbox: Incoming[] = [], waiting: { t: Name; ok: (m: Incoming) => void }[] = [];
  ws.on('message', (d, binary) => {
    const m: Incoming = binary ? { t: 'snapshot' } : JSON.parse(String(d));
    const i = waiting.findIndex((w) => w.t === m.t);
    if (i >= 0) waiting.splice(i, 1)[0].ok(m); else inbox.push(m);
  });
  await new Promise<void>((ok, no) => { ws.once('open', ok); ws.once('error', no); });
  const c: Client = {
    ws, inbox,
    send: (m) => ws.send(JSON.stringify(m)),
    next<T extends Name>(t: T) {
      const i = inbox.findIndex((m) => m.t === t);
      const found = i >= 0 ? Promise.resolve(inbox.splice(i, 1)[0]) : new Promise<Incoming>((ok, no) => { waiting.push({ t, ok }); setTimeout(() => no(new Error(`no ${t}`)), 3000).unref(); });
      return found as Promise<Extract<Incoming, { t: T }>>;
    },
  };
  clients.push(c);
  c.send({ t: 'hello', v: PROTOCOL, name });
  return c;
}
const health = async () => (await fetch(`http://127.0.0.1:${port}/health`)).json() as Promise<{ idle: number }>;

test('pages from elsewhere are refused', async () => {
  await assert.rejects(client('Eve', 'https://evil.test'), /403/);
});

test('nobody enters without a nickname', async () => {
  for (const blank of ['', '   ', '\u200b\u0007', undefined]) {
    const c = await client(blank);
    c.send({ t: 'create' });
    assert.equal((await c.next('error')).why, 'name');
    c.ws.terminate();
  }
  assert.equal(app.rooms.size, 0);
});

test('a room holds 16 players, and only open ones are listed', async () => {
  const host = await client('Host');
  host.send({ t: 'create', open: false });
  const { code } = await host.next('joined');
  await host.next('snapshot');
  const rest = await Promise.all(Array.from({ length: 16 }, (_, i) => client(`P${i}`)));
  for (const c of rest) c.send({ t: 'join', code: code.toLowerCase() });
  const results = await Promise.all(rest.map((c) => Promise.race([c.next('joined').then(() => 'in'), c.next('error').then((m) => m.why)])));
  assert.equal(results.filter((r) => r === 'in').length, 15);
  assert.equal(results.filter((r) => r === 'full').length, 1);

  const other = await client('Other');
  assert.deepEqual((await other.next('rooms')).list, []);
  other.send({ t: 'create', open: true });
  await other.next('joined');
  const third = await client('Third');
  assert.equal((await third.next('rooms')).list.length, 1);
  third.send({ t: 'create' });
  assert.equal((await third.next('error')).why, 'busy');
  third.send({ t: 'join', code: 'NOPE2' });
  assert.equal((await third.next('error')).why, 'missing');
});

test('nobody can pause the server or skip the countdown', async () => {
  const room = [...app.rooms.values()].at(-1)!, c = clients.find((x) => x.ws.readyState === WebSocket.OPEN)!;
  const time = room.time, { timer } = room.waves;
  for (const t of ['pause', 'skip', 'start', 'Enter']) c.send({ t });
  await new Promise((ok) => setTimeout(ok, 500));
  assert.equal(room.waves.phase, 'break');
  const passed = room.time - time;
  assert.ok(passed > 0.3 && passed < 0.8, `the room advanced ${passed} s in half a second`);
  assert.ok(Math.abs(timer - room.waves.timer - passed) < 0.01);
});

test('the score table carries every player\'s ping', async () => {
  const c = clients.find((x) => x.inbox.some((m) => m.t === 'roster'))!;
  await new Promise((ok) => setTimeout(ok, 2500));
  const { list, late } = c.inbox.filter((m): m is Message<'roster'> => m.t === 'roster').at(-1)!;
  assert.ok(list.length > 0 && list.every(({ ping = -1 }) => Number.isInteger(ping) && ping >= 0 && ping < 500), JSON.stringify(list));
  assert.ok(Number.isInteger(late) && late < 500, `late: ${late}`);
});

test('an outdated page is told to reload', async () => {
  const c = await client('Old');
  c.send({ t: 'hello', v: PROTOCOL - 1, name: 'Old' });
  assert.equal((await c.next('error')).why, 'version');
});

test('the idle clock stands still while someone plays and runs once they leave', async () => {
  await new Promise((ok) => setTimeout(ok, 1100));
  assert.equal((await health()).idle, 0);
  for (const c of clients) c.ws.terminate();
  await new Promise((ok) => setTimeout(ok, 2200));
  assert.ok((await health()).idle >= 1);
});
