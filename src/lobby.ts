import { Net } from './net.ts';
import { Online } from './online.ts';
import { $ } from './dom.ts';
import type { Game, Store } from './main.ts';
import { CODE_LENGTH, MAX_PLAYERS, NAME_LENGTH, type ClientMessage, type KickReason, type Refusal, type RoomSummary } from './sim/protocol.ts';

// The address to hand out. The page may be shown inside another one, so its own is not always it.
const SITE = import.meta.env.VITE_SITE_URL || `${location.origin}${location.pathname}`;
const ERRORS: Record<Refusal | KickReason, string> = {
  missing: 'No room has that code. It may have closed.',
  full: `That room already has ${MAX_PLAYERS} players.`,
  busy: 'The server has no space for another room right now. Join an open one, or try again later.',
  version: 'The game was updated. Reload the page to play online.',
  name: 'Choose a nickname first.',
  idle: 'You left the room after 3 minutes without moving.',
  crash: 'The room stopped because of an error on the server. Please create a new one.',
};

/** The multiplayer menu: nickname, rooms, and the way in and out of them. */
export class Lobby {
  game: Game;
  store: Store;
  name: HTMLInputElement;
  code: HTMLInputElement;
  net: Net;
  /** Waiting for the server to answer a request. */
  waiting = false;
  connecting: Promise<boolean> | null = null;

  constructor(game: Game, store: Store) {
    this.game = game;
    this.store = store;
    this.name = $<HTMLInputElement>('nick');
    this.code = $<HTMLInputElement>('code');
    this.name.maxLength = NAME_LENGTH;
    this.code.maxLength = CODE_LENGTH;
    this.name.value = store.get('name', '');
    this.net = new Net({
      snapshot: (data) => game.online?.snapshot(data),
      ev: (m) => game.online?.ev(m),
      place: (m) => game.online?.place(m),
      hurt: (m) => game.online?.hurt(m),
      mark: (m) => game.online?.mark(m),
      got: (m) => game.online?.got(m),
      roster: (m) => game.online?.scores(m),
      rooms: ({ list }) => this.#showRooms(list),
      joined: (m) => { this.#busy(false); this.status(''); game.enterOnline(new Online(game, this.net, m)); },
      error: ({ why }) => { this.#busy(false); this.status(ERRORS[why] ?? 'The server refused the request.', true); if (why === 'name') this.name.focus(); },
      kicked: ({ why }) => { game.exitOnline(); this.status(ERRORS[why] ?? 'You were removed from the room.', true); },
      closed: () => {
        const code = game.online?.code;
        if (code) { game.exitOnline(); this.code.value = code; }
        this.#busy(false);
        if (game.state === 'lobby') this.status(code ? 'The connection to the server was lost. Join again to continue.' : 'Disconnected from the server. Create or join a room to reconnect.', true);
      },
    });

    this.#lockUntilNamed();
    this.name.oninput = () => this.#lockUntilNamed();
    this.name.onchange = () => store.set('name', this.name.value.trim());
    this.code.oninput = () => { this.code.value = this.code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); this.#lockUntilNamed(); };
    $('create').onclick = () => this.#act({ t: 'create', open: $<HTMLInputElement>('listed').checked });
    $('joinForm').onsubmit = (e) => { e.preventDefault(); if (this.code.value) this.#act({ t: 'join', code: this.code.value }); };
    $('lobbyBack').onclick = () => this.hide();
    $('invite').onclick = async () => {
      const link = `${SITE}?room=${game.online?.code}`;
      try { await navigator.clipboard.writeText(link); $('invite').textContent = 'Link copied'; }
      catch { window.prompt('Copy this link', link); }
      setTimeout(() => { $('invite').textContent = 'Copy invite link'; }, 2000);
    };
    setInterval(() => { if (game.state === 'lobby') this.net.send({ t: 'rooms' }); }, 3000);
  }

  get nickname() { return this.name.value.trim(); }

  /** An invitation such as ?room=ABCDE. */
  static get invited() { return new URLSearchParams(location.search).get('room')?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH) ?? ''; }

  async show(code = '') {
    this.game.setState('lobby');
    if (code) this.code.value = code;
    this.status('');
    this.#lockUntilNamed();
    (this.nickname ? $('create') : this.name).focus();
    if (await this.#connect()) this.net.hello(this.nickname);
  }

  hide() { this.net.close(); this.#busy(false); this.status(''); this.game.setState('menu'); }

  status(text: string, bad = false) { $('lobbyStatus').textContent = text; $('lobbyStatus').classList.toggle('bad', bad); }

  /** Nobody gets into a room without a nickname. */
  #lockUntilNamed() {
    const named = !!this.nickname && !this.waiting;
    $<HTMLButtonElement>('create').disabled = !named;
    $<HTMLButtonElement>('join').disabled = !named || this.code.value.length !== CODE_LENGTH;
    for (const b of $('rooms').querySelectorAll('button')) b.disabled = !named || b.dataset.full === '1';
  }
  #busy(on: boolean) { this.waiting = on; this.#lockUntilNamed(); }

  async #connect() {
    if (this.net.open) return true;
    if (this.connecting) return this.connecting;
    this.status('Connecting to the server');
    this.connecting = this.net.connect((s) => this.status(`Starting the server. It sleeps when nobody is playing, and takes about a minute to wake up (${s} s)`))
      .then((ok) => { if (ok) this.status(''); return ok; })
      .catch(() => { this.status('The multiplayer server cannot be reached. Try again in a moment.', true); return false; })
      .finally(() => { this.connecting = null; });
    return this.connecting;
  }

  async #act(message: ClientMessage) {
    if (!this.nickname) { this.status(ERRORS.name, true); this.name.focus(); return; }
    this.store.set('name', this.nickname);
    this.game.audio.unlock(); // browsers only allow sound after a click
    this.#busy(true);
    if (!(await this.#connect()) || this.game.state !== 'lobby') { this.#busy(false); return; }
    this.net.hello(this.nickname);
    this.net.send(message);
  }

  #showRooms(list: RoomSummary[]) {
    $('rooms').replaceChildren(...list.map((r) => {
      const li = document.createElement('li'), b = document.createElement('button'), info = document.createElement('span');
      info.textContent = `${r.code} · wave ${r.wave} · ${r.players}/${MAX_PLAYERS} players`;
      b.type = 'button';
      b.textContent = r.players >= MAX_PLAYERS ? 'Full' : 'Join';
      b.dataset.full = r.players >= MAX_PLAYERS ? '1' : '';
      b.onclick = () => this.#act({ t: 'join', code: r.code });
      li.append(info, b);
      return li;
    }));
    $('noRooms').hidden = list.length > 0;
    this.#lockUntilNamed();
  }
}
