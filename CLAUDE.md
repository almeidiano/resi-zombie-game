# Resi Game

Low-poly, wave-based zombie shooter in three.js, set in a real condo that is built in code. Single player runs
entirely in the browser. Multiplayer (rooms of 16) runs the same rules on a Node.js server on AWS.
Played at <https://almeidiano.github.io/resi-zombie-game/>.

Read the matching file before working on a topic:

| Topic | File |
| --- | --- |
| Zombies, bosses, waves; adding a zombie | [docs/ZOMBIES.md](docs/ZOMBIES.md) |
| Weapons, ammo, drops; adding a weapon | [docs/WEAPONS.md](docs/WEAPONS.md) |
| Server, protocol, lag, anti-cheat | [docs/MULTIPLAYER.md](docs/MULTIPLAYER.md) |
| Map, collision, pathfinding, what keeps it quick | [docs/MAP.md](docs/MAP.md) |
| The buildings one can enter: where they stand, hall, stairs, storeys, flats, doors | [docs/BUILDING.md](docs/BUILDING.md) |
| The mission Apagão: its course, the flats, Diógenes | [docs/BLACKOUT.md](docs/BLACKOUT.md) |
| AWS, deploying, costs, secrets | [infra/README.md](infra/README.md) |
| Which constant tunes what | the table in [README.md](README.md) |

Balance numbers change often. The code is right and these files point to it; do not copy numbers here.

## Commands

    npm start             # the game, with Vite
    npm run sandbox       # to try things: no menu, no waves, every weapon; buttons and keys to call zombies, freeze them, fly around, and for rain, fog and day
    npm run blackout      # the mission Apagão, right from the start
    npm run server        # multiplayer server on :8080, in a second terminal; Vite forwards /ws to it
    npm run typecheck
    npm test              # node --test, about 30 tests of the rules and the server
    npm run build && npm run build:server
    npm run loadtest -- 4 16    # 4 rooms of 16 bots against a local server

CI runs typecheck, tests and both builds on every pull request. Run them before pushing.

## Layout

- `src/sim/`: the rules, without rendering or DOM. **Used by both the browser and the server.** `moves.ts` plays the recorded
  movements of zombies, whose frames in `moves-data.ts` are written by a program.
- `src/`: the browser side: drawing, sound, input, HUD, lobby. `main.ts` holds `Game`, `online.ts` a
  game that runs on the server, `ragdoll.ts` the falling bodies (Rapier, never on the server),
  `touch.ts` the buttons on phones, each of which stands for a key, `reload.ts` hands and gun parts while reloading, `knife.ts` the knife and its motion,
  `throw.ts` hands and arms while a grenade is thrown, `stance.ts` how players crawl, lie, help each other up and get up,
  `daylight.ts` sky and light, which only follow `src/sim/daytime.ts` and change no rules,
  `credits.ts` the contributors, asked from GitHub when the credits are opened,
  `sandbox.ts` what `npm run sandbox` adds, never in a build,
  `land.ts` the ground, trees, cars and all else around the buildings, `upper.ts` the hill with the blocks A, B and C, the water tower and the old gate, `entrance.ts` the gate, lodge and playground at the entrance of the condo, `court.ts` the sports court, the road beside it and the football,
  `facade.ts` and `hall.ts` the outside and inside of the buildings, `fittings.ts` awnings and air conditioners, `belongings.ts` what stands in the halls, `doors.ts` the doors of the flats and inside them, `weathering.ts` the stains on the outside.
  `speech.ts` what Diógenes says and the pause between two lines,
  `windows.ts` the light in the windows as seen from outside, `flats.ts` the flats with their furniture, `afar.ts` halls and flats from further away, `story.ts` Diógenes, the generator, lightning and what is said in the mission,
  `surfaces.ts` what everything is made of, with textures drawn by `bake.ts`; `lighting.ts` makes the light and shadow of three.js cheaper; `horde.ts` draws all zombies of a look at once;
  `lamps.ts` lights, `torches.ts` the flashlights of teammates, `props.ts` where they stand, `air.ts` fog, beams, dust and smoke, `stains.ts` blood, dirt and bullet
  holes, `shells.ts` cartridges, and `post.ts` turns the scene into the picture, on fewer pixels when it is slow.
  Very low graphics are the look from before all of these: `look.plain` in `surfaces.ts`. Whatever is added to the picture has to stay out of it,
  except for the simple rooms one sees from afar, the stones of the car park, the rain, which falls there as plain blue blocks from a cloudy sky, and the flashlight of the nearest teammate, without its beam. Low graphics have a shader of their own as well: `look.lean`.
- `server/`: `app.ts` connections and rooms, `room.ts` one game, `player.ts` one person, `map.ts` makes the map.
- `test/`: `sim` rules, `room` a room without a network, `app` the real server over WebSockets, `ragdoll` who
  goes limp and when, `daytime` the day and night cycle, `reload` hands on the guns, `knife` its two blows, `moves` the recorded movements of zombies, `throw` the pin and the hands around a grenade, `hands` energy, aiming and changing weapon in the browser, `loot` guns to be found and ammo for them, `launcher` the second trigger of the SMG, `knockout` being knocked out and helped up, `flashlight` its battery on both sides and the lights of teammates, `roll` the roll and its camera, `building` the hall and its stairs, `entrance` the land, its border and the way through the gate, `upper` the ways up the hill, its wall and the old gate, `court` the sports court and its ball, `facade` where the stains go, `bull` its attacks, `touch` the stick on phones, `credits` who is named in them, `sandbox` frozen zombies, the spectator and where zombies are called to, `story` the mission, `speech` the pause between what Diógenes says, `flats` the flats and what lies in them, `inside` their doors and windows, and that no two are alike, `shapes` how shapes are packed and thinned out, `roof` the ways onto it, climbing zombies, falls and lightning, `looks` where props stand, what zombies are made of and the plain look, `wake` the function that starts the server.
- `infra/`: CloudFormation and deploy script. `pages/`: the one page on GitHub Pages.
- `ferramentas/`: tools that measure the map, and `animacoes/` that records how zombies move, written in Portuguese.

## How it fits together

- A `Host` (`src/sim/host.ts`) is what the rules run in: `Game` in single player, `Room` on the server.
  Both own `horde, waves, pickups, acid, rocks, grenades, ball, story, doors` and the lightning (`Storm`). A new part of the rules has to be created, updated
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
- Shapes are built in code from the helpers in `src/lowpoly.ts`. No model files.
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
