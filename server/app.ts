import { randomInt } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { performance } from 'node:perf_hooks';
import { WebSocket, WebSocketServer } from 'ws';
import type { Collision } from '../src/sim/collision.ts';
import { CODE_ALPHABET, CODE_LENGTH, MAX_PLAYERS, NAME_LENGTH, PROTOCOL, TICK, decodeMove, type Refusal } from '../src/sim/protocol.ts';
import type { Send, ServerPlayer } from './player.ts';
import { Room } from './room.ts';

const EMPTY_FOR = 30_000;      // ms an empty room is kept, in case someone lost their connection
const HEARTBEAT = 15_000;      // ms without an answer before a connection counts as dead
const PING_EVERY = 2000;       // ms
const PAUSE = 500;             // ms of delay worth a line in the log: players see the zombies stop
const MESSAGES = 150;          // per second and connection; a player firing an SMG sends about 35
const SLOW = 256 * 1024;       // bytes waiting to be sent before snapshots are skipped
const STUCK = 2 * 1024 * 1024; // bytes waiting before the connection is dropped
const BUSY = 0.8;              // share of the CPU in use above which no new rooms are opened

const cleanName = (s: unknown) => String(s ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, NAME_LENGTH).trim();

class Connection extends WebSocket {
  address?: string;
  /** When it last answered, on the clock of performance.now(). */
  heard = 0;
  /** The last ping in ms. */
  latency?: number;
}

interface Options {
  /** From loadMap(). */
  map: Collision;
  /** Pages allowed to connect, such as https://example.com; empty allows all. */
  origins?: string[];
  maxRooms?: number;
  maxPerAddress?: number;
  log?: (line: string) => void;
}

/**
 * The multiplayer server: a lobby and any number of rooms on one WebSocket endpoint, /ws. */
export function createApp({ map, origins = [], maxRooms = 4, maxPerAddress = 40, log = console.log }: Options) {
  const rooms = new Map<string, Room>();
  let load = 0, before = performance.eventLoopUtilization();
  // When somebody last played or tried to. The instance switches itself off on this (infra/idle-check.sh).
  let lastUsed = performance.now();
  const idleSeconds = () => {
    if ([...rooms.values()].some((r) => r.players.length)) lastUsed = performance.now();
    return Math.floor((performance.now() - lastUsed) / 1000);
  };

  const http = createServer((req, res) => {
    if (req.url !== '/health') { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ rooms: rooms.size, players: wss.clients.size, load: +load.toFixed(3), idle: idleSeconds(), protocol: PROTOCOL }));
  });

  const wss = new WebSocketServer({ WebSocket: Connection, noServer: true, maxPayload: 1024, perMessageDeflate: false });
  // CloudFront appends the address it saw; anything before that was typed by the client.
  const addressOf = (req: IncomingMessage) => String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1)?.trim() || req.socket.remoteAddress;

  http.on('upgrade', (req, socket, head) => {
    const refuse = (status: string) => { socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`); };
    socket.on('error', () => {});
    if (req.url?.split('?')[0] !== '/ws') return refuse('404 Not Found');
    if (origins.length && !origins.includes(req.headers.origin ?? '')) return refuse('403 Forbidden');
    const address = addressOf(req);
    let same = 0;
    for (const ws of wss.clients) if (ws.address === address) same++;
    if (same >= maxPerAddress || wss.clients.size >= maxRooms * MAX_PLAYERS * 2) return refuse('503 Service Unavailable');
    wss.handleUpgrade(req, socket, head, (ws) => { ws.address = address; connected(ws); });
  });

  function openRoom(open: boolean) {
    let code: string;
    do code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join(''); while (rooms.has(code));
    const room = new Room({ code, open, map });
    rooms.set(code, room);
    log(`room ${code} opened (${rooms.size} running)`);
    let next = performance.now(), emptySince = next;
    const run = () => {
      const now = performance.now();
      if (room.players.length) emptySince = now;
      else if (now - emptySince > EMPTY_FOR) { rooms.delete(code); log(`room ${code} closed (${rooms.size} running)`); return; }
      room.late = Math.max(room.late, now - next);
      if (now - next > PAUSE) log(`room ${code}: the server paused for ${Math.round(now - next)} ms`);
      try { room.tick(); } catch (err) {
        // One broken game must not take the others down with it.
        console.error(`room ${code} failed`, err);
        rooms.delete(code);
        for (const p of [...room.players]) p.kick('crash');
        return;
      }
      next = Math.max(next + TICK * 1000, now - 200); // after a stall, catch up a little, not all of it
      room.timer = setTimeout(run, Math.max(0, next - performance.now()));
    };
    room.timer = setTimeout(run, 0);
    return room;
  }

  function connected(ws: Connection) {
    let player: ServerPlayer | null = null, room: Room | null = null, name = '', greeted = false, budget = MESSAGES;
    ws.heard = performance.now();
    const send: Send = (data) => {
      if (ws.readyState !== ws.OPEN) return;
      if (ws.bufferedAmount > STUCK) { ws.terminate(); return; }
      if (data instanceof ArrayBuffer) { if (ws.bufferedAmount < SLOW) ws.send(data); return; }
      ws.send(typeof data === 'string' ? data : JSON.stringify(data));
    };
    const fail = (why: Refusal) => send({ t: 'error', why });
    const leave = () => { if (player) { lastUsed = performance.now(); room?.leave(player); } player = room = null; };
    const enter = (target: Room) => {
      leave();
      room = target;
      player = room.join(name, send);
      player.connection = ws; // its ping goes into the score table
      player.kick = (why) => { leave(); send({ t: 'kicked', why }); };
    };
    const sendRooms = () => send({ t: 'rooms', list: [...rooms.values()].filter((r) => r.open && r.players.length).map((r) => r.summary) });

    const refill = setInterval(() => { budget = MESSAGES; }, 1000);
    ws.on('pong', (data) => {
      ws.heard = performance.now();
      const ms = ws.heard - Number(data);
      if (!(ms >= 0)) return;
      if (room && player && ms > PAUSE && !((ws.latency ?? 0) > PAUSE)) log(`room ${room.code}: the connection of player ${player.id} paused for ${Math.round(ms)} ms`);
      ws.latency = Math.round(ms);
    });
    ws.on('error', () => {});
    ws.on('close', () => { clearInterval(refill); leave(); });
    ws.on('message', (data, binary) => {
      if (--budget < 0) { ws.close(1008, 'too many messages'); return; }
      if (binary) { const m = decodeMove(data as Buffer); if (m) player?.move(m); return; }
      let m: Record<string, unknown> | null; // whatever a stranger cares to send
      try { m = JSON.parse(String(data)); } catch { m = null; }
      if (!m || typeof m !== 'object') { ws.close(1007, 'not a message'); return; }
      if (m.t === 'hello') {
        if (m.v !== PROTOCOL) { fail('version'); return; }
        lastUsed = performance.now();
        greeted = true;
        name = cleanName(m.name);
        sendRooms();
        return;
      }
      if (!greeted) return;
      if (!name && (m.t === 'create' || m.t === 'join')) { fail('name'); return; }
      switch (m.t) {
        case 'rooms': sendRooms(); break;
        case 'create':
          if (rooms.size >= maxRooms || load > BUSY) fail('busy');
          else enter(openRoom(m.open === true));
          break;
        case 'join': {
          const target = rooms.get(String(m.code ?? '').toUpperCase());
          if (!target) fail('missing');
          else if (target !== room && target.full) fail('full');
          else if (target !== room) enter(target);
          break;
        }
        case 'leave': leave(); sendRooms(); break;
        case 'shot': if (player) room?.shoot(player, m); break;
        case 'cut': if (player) room?.cut(player, m); break;
        case 'toss': if (player) room?.toss(player, m); break;
        // Anything else, a request to pause or to start the next wave included, does nothing.
      }
    });
  }

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      const now = performance.now();
      if (now - ws.heard > HEARTBEAT) ws.terminate();
      else ws.ping(String(now)); // browsers answer by themselves, even while the game is busy drawing
    }
  }, PING_EVERY);
  const gauge = setInterval(() => {
    const now = performance.eventLoopUtilization();
    load = performance.eventLoopUtilization(now, before).utilization;
    before = now;
  }, 2000);

  return {
    http, rooms,
    async listen(port: number, host?: string) { await new Promise<void>((ok, no) => http.once('error', no).listen(port, host, ok)); return (http.address() as AddressInfo).port; },
    async close() {
      clearInterval(heartbeat); clearInterval(gauge);
      for (const r of rooms.values()) clearTimeout(r.timer);
      rooms.clear();
      for (const ws of wss.clients) ws.close(1001, 'restart');
      http.closeIdleConnections();
      await Promise.race([new Promise((ok) => http.close(ok)), new Promise((ok) => setTimeout(ok, 1000))]);
      for (const ws of wss.clients) ws.terminate();
    },
  };
}
