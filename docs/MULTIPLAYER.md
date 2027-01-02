# Multiplayer

One Node.js process with up to `MAX_ROOMS` rooms of 16 players. Hosting is in
[infra/README.md](../infra/README.md).

## Who decides what

| The server | The player's browser |
| --- | --- |
| Zombies, waves, damage, health, drops, scores | Its own movement and view |
| Whether a shot or a blow was allowed and what it hit | Magazine, reloading, energy, the button that turns the barrels of a minigun, and the flashlight with its battery |

- **Nobody can pause or skip the countdown.** This is a requirement. No message for it exists, and a test
  makes sure that unknown messages do nothing. Esc only opens a menu while the game goes on.
- A nickname is required before entering a room. The server checks and cleans it as well.
- Everything from a client is untrusted (`Untrusted<T>` in `server/player.ts`): check type and range first.
- Players move themselves, so controls feel immediate. The server only limits distance (`slack`) and sends
  them back with `place` when they go too far. **Anything that throws a player must add to `slack`**, as
  `ServerPlayer.damage` does, or being hit looks like cheating.
- On the horns of a Bull the server moves the player (`held`): it ignores their `move`, and the page, told by the event
  `held`, puts them on the horns it draws. The message `daze` makes the page give up its controls for a while.
- Rolling uses the same client-side energy and movement as single player. Its speed must stay within the
  server's movement limit, and movement reports carry its progress, direction and starting orientation for
  other players' animations. Start and end are reported immediately so the server can reject shots during a roll.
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
in the order or number of `TYPES`, `STATES` or `ORDER`. Old pages are then asked to reload. A flag in a bit that was
always 0 does not need it, such as `torch`: old pages just do not show it.

## A game

- The first wave starts `FIRST_BREAK` after the room opens, so friends have time to join.
- Whoever runs out of health is knocked out first, see below. Once out of the fight they watch a teammate and return when
  the wave is cleared. When nobody is left standing the scores stay up for a moment, and a new game starts in the same room.
- Whoever does nothing for `IDLE_LIMIT` is removed. This also lets the instance switch off when someone
  leaves the game open. An empty room closes after `EMPTY_FOR`.
- `/health` reports `idle`, the seconds since somebody last played. The instance switches itself off on it
  after 5 minutes, and only creating a room wakes it (`Net.start` in `src/net.ts`). Opening the multiplayer menu
  just tries to reach a server that is already running, to list its rooms.
- Every room is in the list, and the list is the only way in. Empty ones are listed until they close, so that
  someone who lost their connection finds the way back.

## Knocked out

`KNOCKOUT` in `src/sim/knockout.ts` has the numbers. Only rooms have this: alone there is no friend to come.

- `down` counts the seconds that are left. `alive` is already false meanwhile, which is why zombies leave them alone and nothing
  hurts them. The server still takes their `move`, but `slack` grows only as fast as one crawls.
- A friend who holds E sends `help` with the player's id, and `help` with 0 on letting go. The server counts the seconds, and begins
  again after every break: letting go, moving away, being knocked out or dazed. The countdown waits while someone helps.
- Then the server sends `up`, and `saved` to everyone. They get up where they lay with their guns, and are safe until they stand.
- When the time is up the event `out` comes, and they fall as a ragdoll. When the last one standing goes down the game is over
  at once, also for those who are knocked out.
- Snapshots carry `down`, `saved` (how far the help has got) and `helps` (whom they are helping), so that every page draws the same.
  The poses and the way from one to the next are in `src/stance.ts`.

## Time of day

Everyone in a room sees the same sky without the server knowing about it: `roster` carries `began`, the
moment the current game began, and each browser works out the rest with `dayPart` from `src/sim/daytime.ts`.
A new game in the same room begins a new day.

## The mission

The server runs `Story` and sends its `state` as `story`: at once when it changes, and a few times a second while Diógenes walks or works.
Players send `use` with what they mean, and `offerFor` checks it. Someone who joins gets the state right away.

## Doors

`Doors` in `src/sim/doors.ts` runs on the server. A player sends `use` with the number of a `door`, the server checks that it is close enough and not locked, and sends `doors`: every
one that is not shut or was unlocked (the gates of the entrances among them, which are open unless somebody shut them), and `lots`, the number from which both sides work out which doors are locked in this game. How a door is beaten down comes as the events `door` and `bang`.

## Fog

The room decides when fog starts, its duration and direction. `roster` carries the current event so that
players who join later see the same fog. The event and its cooldown reset with the game. Its moving front
and minimap visibility are drawn locally from the room's game clock.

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
