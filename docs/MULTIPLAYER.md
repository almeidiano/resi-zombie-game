# Multiplayer

One Node.js process with up to `MAX_ROOMS` rooms of 16 players. Hosting is in
[infra/README.md](../infra/README.md).

## Who decides what

| The server | The player's browser |
| --- | --- |
| Zombies, waves, damage, health, drops, scores | Its own movement and view, its flashlight and battery |
| Whether a shot was allowed and what it hit | Magazine and reloading |

- **Nobody can pause or skip the countdown.** This is a requirement. No message for it exists, and a test
  makes sure that unknown messages do nothing. Esc only opens a menu while the game goes on.
- A nickname is required before entering a room. The server checks and cleans it as well.
- Everything from a client is untrusted (`Untrusted<T>` in `server/player.ts`): check type and range first.
- Players move themselves, so controls feel immediate. The server only limits distance (`slack`) and sends
  them back with `place` when they go too far. **Anything that throws a player must add to `slack`**, as
  `ServerPlayer.damage` does, or being hit looks like cheating.
- `seq` counts teleports. Positions sent before the browser heard of the latest one are ignored.

## Timing

- `Room.tick` runs 20 times a second (`TICK`) and sends everyone a snapshot.
- Browsers draw the world `VIEW_DELAY` in the past and blend between snapshots (`src/sim/snapshots.ts`).
  Events wait in a queue until the drawn moment reaches them.
- A shot carries the moment its shooter saw. The server looks that moment up in `room.past` and tests the
  shot against the zombies as they stood then, at most `REWIND` ago.

## Messages

All in `src/sim/protocol.ts`. Snapshots and movement are binary, everything else is JSON named by `t`.

**Raise `PROTOCOL` when an open page could no longer talk to the server**: a different byte layout, or a change
in the order or number of `TYPES`, `STATES` or `ORDER`. Old pages are then asked to reload.

## A game

- The first wave starts `FIRST_BREAK` after the room opens, so friends have time to join.
- Whoever goes down watches a teammate and returns when the wave is cleared. When everyone is down the
  scores stay up for a moment, and a new game starts in the same room.
- Whoever does nothing for `IDLE_LIMIT` is removed. This also lets the instance switch off when someone
  leaves the game open. An empty room closes after `EMPTY_FOR`.
- `/health` reports `idle`, the seconds since somebody last played. The instance switches itself off on it
  after 5 minutes, and opening the multiplayer menu wakes it (`src/net.ts`).

## Time of day

Everyone in a room sees the same sky without the server knowing about it: `roster` carries `began`, the
moment the current game began, and each browser works out the rest with `dayPart` from `src/sim/daytime.ts`.
A new game in the same room begins a new day.

## When zombies freeze

It is rarely the CPU: the server used about 1% in real games. When this was looked into, the log showed single
players' connections pausing for up to 11 s, and no pause of the server. To tell them apart:

- **Tab** shows the ping of every player, and the worst of the last 30 seconds for updates, server and browser.
- The server logs every pause over half a second, either `the server paused` or `the connection of player N
  paused`. [infra/README.md](../infra/README.md) says how to read the log.

## Performance

One process uses one core, so a larger instance does not help, and neither does a second vCPU. The most
expensive step is the path update (`updateField`), so rooms do it only every `FIELD_EVERY` seconds and up to
`FIELD_REACH` metres. Run `npm run loadtest` after changing anything that runs per zombie or per tick.
