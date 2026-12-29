# Resi Game

Low-poly, wave-based zombie shooter in three.js, set in a real condo (`condo.glb`). Single player runs
entirely in the browser. Multiplayer (rooms of 16) runs the same rules on a Node.js server on AWS.
Played at <https://almeidiano.github.io/resi-zombie-game/>.

Read the matching file before working on a topic:

| Topic | File |
| --- | --- |
| Zombies, bosses, waves; adding a zombie | [docs/ZOMBIES.md](docs/ZOMBIES.md) |
| Weapons, ammo, drops, hats; adding a weapon | [docs/WEAPONS.md](docs/WEAPONS.md) |
| Server, protocol, lag, anti-cheat | [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md) |
| Map, collision, pathfinding | [docs/MAP.md](docs/MAP.md) |
| The buildings one can enter: where they stand, hall, stairs, storeys | [docs/BUILDING.md](docs/BUILDING.md) |
| AWS, deploying, costs, secrets | [infra/README.md](infra/README.md) |
| Which constant tunes what | the table in [README.md](README.md) |

Balance numbers change often. The code is right and these files point to it; do not copy numbers here.

## Commands

    npm start             # the game, with Vite
    npm run map           # the same without zombies, to look around the map
    npm run bull          # nothing but the Bull, to try that boss
    npm run guns          # no zombies, but every weapon with full ammo, to try them
    npm run server        # multiplayer server on :8080, in a second terminal; Vite forwards /ws to it
    npm run typecheck
    npm test              # node --test, about 30 tests of the rules and the server
    npm run build && npm run build:server
    npm run loadtest -- 4 16    # 4 rooms of 16 bots against a local server

CI runs typecheck, tests and both builds on every pull request. Run them before pushing.

## Layout

- `src/sim/`: the rules, without rendering or DOM. **Used by both the browser and the server.**
- `src/`: the browser side: drawing, sound, input, HUD, lobby. `main.ts` holds `Game`, `online.ts` a
  game that runs on the server, `ragdoll.ts` the falling bodies (Rapier, never on the server),
  `touch.ts` the buttons on phones, each of which stands for a key, `reload.ts` hands and gun parts while reloading, `knife.ts` the knife and its motion,
  `throw.ts` hands and arms while a grenade is thrown, `hats.ts` the hats on zombies and players,
  `daylight.ts` sky and light, which only follow `src/sim/daytime.ts` and change no rules,
  `credits.ts` the contributors, asked from GitHub when the credits are opened,
  `entrance.ts` the gate, lodge and playground at the entrance of the condo, `court.ts` the sports court, the road beside it and the football,
  `facade.ts` and `hall.ts` the outside and inside of the buildings, `weathering.ts` the stains on the outside.
  `surfaces.ts` what everything is made of, with textures drawn by `bake.ts`; `horde.ts` draws all zombies of a look at once;
  `lamps.ts` lights, `props.ts` where they stand, `air.ts` fog, beams, dust and smoke, `stains.ts` blood, dirt and bullet
  holes, `shells.ts` cartridges, and `post.ts` turns the scene into the picture, on fewer pixels when it is slow.
  Very low graphics are the look from before all of these: `look.plain` in `surfaces.ts`. Whatever is added to the picture has to stay out of it.
- `server/`: `app.ts` connections and rooms, `room.ts` one game, `player.ts` one person, `map.ts` reads the map.
- `test/`: `sim` rules, `room` a room without a network, `app` the real server over WebSockets, `ragdoll` who
  goes limp and when, `daytime` the day and night cycle, `reload` hands on the guns, `knife` its two blows, `throw` the pin and the hands around a grenade, `hands` energy, aiming and changing weapon in the browser, `loot` guns to be found and ammo for them, `hats` who wears one, when it falls off and who may put it on, `launcher` the second trigger of the SMG, `flashlight` its battery on both sides, `roll` the roll and its camera, `building` the hall and its stairs, `entrance` the way through the gate, `court` the sports court and its ball, `facade` where the stains go, `bull` its attacks, `touch` the stick on phones, `credits` who is named in them, `looks` where props stand, what zombies are made of and the plain look, `wake` the function that starts the server.
- `infra/`: CloudFormation and deploy script. `pages/`: the one page on GitHub Pages.
- `ferramentas/`: tools that rebuild and measure the map, written in Portuguese.

## How it fits together

- A `Host` (`src/sim/host.ts`) is what the rules run in: `Game` in single player, `Room` on the server.
  Both own `horde, waves, pickups, acid, rocks, grenades, ball`. A new part of the rules has to be created, updated
  **and** cleared in both.
- Rules never draw or play sounds. They call `host.emit(event)`; `src/events.ts` turns events into
  effects and `src/online.ts` handles the ones only a room has.
- A gameplay change belongs in `src/sim/`, so that both modes get it. Check both.
- `strikeDelay` is the time between a blow being struck and it hurting: 0 in single player, 0.12 s
  online, because players see the zombies slightly in the past.

## TypeScript

Node.js runs the `.ts` files as they are (22.18 or newer), so there is no build step for server and tests:

- Only syntax that can be erased: no `enum`, `namespace` or parameter properties.
- Imports name the real file (`./util.ts`), and types use `import type` or `type`.
- `src/sim/` is checked twice, once without the DOM. Nothing there may use `window`, `document` or audio.
- Lists of zombies and weapons are `Record<ZombieType, ...>` and `Record<GunKind, ...>`, so
  `npm run typecheck` points at most places a new one is missing. The topic files list the rest.

## Language

Everything players read is in Brazilian Portuguese (`pt-BR`), with its accents. Code, comments, docs and the changelog stay in English.

## Style

- Compact code, single quotes, two spaces. Comments are short, in English, and say why.
- Units are metres, seconds and radians. `y` is up.
- Shapes are built in code from the helpers in `src/lowpoly.ts`. No model files besides the map.
- Tests take numbers from `TYPES`, `WEAPONS` and `SUPPLIES` instead of repeating them. Otherwise a
  balance change breaks the tests, and with them the deploy.
- Text from other players goes on the page through `textContent`, never as HTML.

## Workflow

- Work on a branch and open a pull request to `main`. The owner reviews and merges.
- After a change players can notice, use the `changelog-version` skill to raise the version.
- **Every push to `main` deploys and restarts the running server, which ends the games in progress**,
  even when only text changed. Merge when nobody is playing. Open pages need a reload afterwards.
- The repository is public. Never commit a secret, not even on a branch.

## Checking changes

- Simulating is faster and more exact than playing: make a `Room` as `test/room.test.ts` does and call
  `room.tick()`, which advances the game by `TICK`.
- During development `window.__game` is the running game, to look around in from the console. In single player
  `__game.began -= 60` moves the time of day a minute ahead.
- Headless browsers draw only a few frames per second. Distances and timings measured there are wrong,
  so step the game yourself or measure in a simulation.
