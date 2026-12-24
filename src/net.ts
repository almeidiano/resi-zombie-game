import { PROTOCOL, type ClientMessage, type ServerMessage } from './sim/protocol.ts';

const URL_ = import.meta.env.VITE_SERVER_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
const WAKE_PATH = '/api/wake';       // exists only on AWS, where the server sleeps when unused
const WAKE_FOR = 150_000;            // ms to keep trying while the server starts
const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'; // CloudFront signs requests to Lambda and needs the hash of the (empty) body

/** One function per message of the server, plus one for snapshots and one for the end of the connection. */
export type Handlers = { [M in ServerMessage as M['t']]: (message: M) => void } & {
  snapshot(data: ArrayBuffer): void;
  closed(): void;
};

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

function dial() {
  return new Promise<WebSocket>((ok, no) => {
    const ws = new WebSocket(URL_);
    ws.binaryType = 'arraybuffer';
    const timer = setTimeout(() => { ws.close(); no(new Error('timeout')); }, 6000);
    ws.onopen = () => { clearTimeout(timer); ok(ws); };
    ws.onerror = () => { clearTimeout(timer); no(new Error('refused')); };
  });
}

/** Asks for the server to be started. True when something is there to start it. */
async function wake() {
  try {
    const res = await fetch(WAKE_PATH, { method: 'POST', headers: { 'x-amz-content-sha256': EMPTY_SHA256 } });
    return res.ok && !!(await res.json()).state;
  } catch { return false; }
}

/** The connection to the server. */
export class Net {
  handlers: Handlers;
  ws: WebSocket | null = null;
  abandoned = false;

  constructor(handlers: Handlers) { this.handlers = handlers; }

  get open() { return this.ws?.readyState === WebSocket.OPEN; }

  /** Connects, starting the server first if it is asleep. */
  async connect(onStatus?: (seconds: number) => void) {
    const since = performance.now();
    this.abandoned = false;
    for (let tries = 0; !this.abandoned; tries++) {
      try {
        const ws = await dial();
        if (this.abandoned) { ws.close(); return false; }
        this.#attach(ws);
        return true;
      } catch (err) {
        if (this.abandoned) return false;
        // Asking again now and then covers a server that was just shutting down the first time.
        if (tries % 5 === 0 && !(await wake()) && tries === 0) throw err;
        if (performance.now() - since > WAKE_FOR) throw err;
        onStatus?.(Math.round((performance.now() - since) / 1000));
        await wait(2500);
      }
    }
    return false;
  }

  #attach(ws: WebSocket) {
    this.ws = ws;
    ws.onmessage = ({ data }) => {
      if (this.ws !== ws) return;
      if (typeof data !== 'string') { this.handlers.snapshot(data); return; }
      const m: ServerMessage = JSON.parse(data);
      // A newer server may send something this page has never heard of.
      (this.handlers[m.t] as ((message: ServerMessage) => void) | undefined)?.(m);
    };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.handlers.closed(); } };
  }

  hello(name: string) { this.send({ t: 'hello', v: PROTOCOL, name }); }
  send(m: ClientMessage | ArrayBuffer) { if (this.open) this.ws!.send(m instanceof ArrayBuffer ? m : JSON.stringify(m)); }

  close() {
    this.abandoned = true;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }
}
