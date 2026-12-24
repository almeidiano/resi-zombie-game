// Fills a server with bots that walk, aim and shoot, and reports how it copes.
//   npm run loadtest -- [rooms] [players per room] [seconds]
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { PROTOCOL, decodeSnapshot, encodeMove, type ClientMessage, type ServerMessage } from '../src/sim/protocol.ts';
import type { Point, Triple } from '../src/sim/util.ts';
import type { ZombieState } from '../src/sim/types.ts';

const [rooms = 1, perRoom = 16, seconds = 50] = process.argv.slice(2).map(Number);
const PORT = 18080 + rooms;
const server = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, PORT: String(PORT), MAX_ROOMS: String(rooms) }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok) => server.stdout.once('data', ok));

let bytes = 0, kills = 0, most = 0;
const gaps: number[] = [];
/** Resolves to the code of the room it is in. */
function bot(i: number, code?: string) {
  return new Promise<string>((ok) => {
    // Every bot claims an address of its own, as if behind CloudFront.
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { 'x-forwarded-for': `10.0.${i >> 8}.${i & 255}` } });
    ws.binaryType = 'arraybuffer';
    let id = 0, seq = 0, pos: Point | null = null, last = 0, cool = 0;
    const send = (m: ClientMessage) => ws.send(JSON.stringify(m));
    ws.on('open', () => { send({ t: 'hello', v: PROTOCOL, name: `Bot ${i}` }); send(code ? { t: 'join', code } : { t: 'create', open: true }); });
    ws.on('message', (raw, binary) => {
      const data = raw as ArrayBuffer; // see binaryType
      bytes += data.byteLength;
      if (!binary) {
        const m: ServerMessage = JSON.parse(Buffer.from(data).toString());
        if (m.t === 'joined') { id = m.you; ok(m.code); }
        if (m.t === 'place') { seq = m.seq; pos = { x: m.p[0], y: m.p[1], z: m.p[2] }; }
        if (m.t === 'mark' && m.kill) kills++;
        return;
      }
      const now = performance.now();
      if (last) gaps.push(now - last);
      last = now;
      const snap = decodeSnapshot(data);
      if (!snap) return;
      const me = snap.players.find((p) => p.id === id);
      most = Math.max(most, snap.zombies.length);
      if (!me?.alive || !pos) return;
      const eye: Triple = [pos.x, pos.y + 1.62, pos.z];
      let best: ZombieState | null = null, bd = 25;
      for (const z of snap.zombies) { const d = Math.hypot(z.pos.x - pos.x, z.pos.z - pos.z); if (z.state !== 'dead' && z.state !== 'spawn' && d < bd) { bd = d; best = z; } }
      ws.send(encodeMove(seq, { alive: true, onGround: true, weapon: 'pistol', pos, yaw: now / 900, pitch: 0 }));
      cool -= 0.05;
      if (!best || cool > 0) return;
      cool = 0.2;
      const d: Triple = [best.pos.x - eye[0], best.pos.y + 1.2 - eye[1], best.pos.z - eye[2]];
      send({ t: 'shot', w: 'pistol', o: eye, d, s: 0.02, seed: Math.floor(Math.random() * 1e9), at: snap.time });
    });
  });
}

const usage = async () => (await fetch(`http://127.0.0.1:${PORT}/health`)).json() as Promise<{ load: number }>;
let n = 0;
for (let r = 0; r < rooms; r++) { const code = await bot(n++); await Promise.all(Array.from({ length: perRoom - 1 }, () => bot(n++, code))); }
await new Promise((ok) => setTimeout(ok, 24_000)); // the countdown and the first zombies
bytes = 0; gaps.length = 0;
const loads: number[] = [], from = performance.now();
while (performance.now() - from < (seconds - 24) * 1000) { await new Promise((ok) => setTimeout(ok, 2000)); loads.push((await usage()).load); }
gaps.sort((a, b) => a - b);
const took = (performance.now() - from) / 1000, pct = (q: number) => gaps[Math.floor(gaps.length * q)]?.toFixed(0);
console.log(JSON.stringify({
  rooms, players: n, mostZombiesPerRoom: most, kills,
  cpu: `${(loads.reduce((a, b) => a + b) / loads.length * 100).toFixed(0)}% average, ${(Math.max(...loads) * 100).toFixed(0)}% peak`,
  snapshotGapMs: { median: pct(0.5), p99: pct(0.99), worst: pct(0.9999) },
  downloadPerPlayer: `${(bytes / n / took / 1024).toFixed(0)} KB/s`,
}, null, 1));
server.kill();
process.exit(0);
