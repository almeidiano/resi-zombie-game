# Resi Game

Low-poly, wave-based zombie shooter in three.js, set in the condo from `condo.glb`.

![The main menu, with the condo by day behind it](docs/menu.jpg)

    npm install
    npm start        # opens the game in the browser
    npm run map      # the same without zombies, to look around the map
    npm run build    # static build in dist/
    npm test         # game rules and multiplayer server
    npm run typecheck

Everything is written in TypeScript. Vite compiles it for the browser; Node.js 22.18 or newer runs
the server, the tests and the tools straight from the `.ts` files, without a build step. That only
works with syntax that can be erased, so no `enum` or parameter properties, and imports name the
real file (`./util.ts`). `npm run typecheck` reports anything else.

For multiplayer on your own machine, run `npm run server` in a second terminal. Then choose
Multiplayer in the menu, pick a nickname and create a room.

Controls: WASD move, Shift sprint, Space jump, mouse aim, left click shoot, right click aim
(with the knife: left click a quick slash, right click a slow, strong stab), 1 to 5 or wheel to change weapon, G grenade, R reload, V first/third person, F flashlight, Enter start the
next wave early (single player), Tab scores (multiplayer), Esc pause.

Play online: <https://almeidiano.github.io/resi-zombie-game/>

## Where to tune things

| What | File |
| --- | --- |
| Knife: damage, pace and reach of both blows | `KNIFE` in `src/sim/weapons.ts` |
| Gun damage, magazines, fire rate, spread | `WEAPONS` in `src/sim/weapons.ts` |
| How hands and guns move while reloading | `RELOAD` and `CYCLE` in `src/reload.ts` |
| How the knife moves | `FIST` (first person) and `ARM` (third) in `src/knife.ts` |
| Ammo from drops and from clearing a wave | `SUPPLIES` in `src/sim/weapons.ts` |
| Grenades: how many you get, fuse, blast | `GRENADE` in `src/sim/weapons.ts` |
| How much a ballistic vest holds, and its share of a blow | `VEST` in `src/sim/pickups.ts` |
| How likely each zombie is to drop a gun | `arms` in `TYPES`, `src/sim/types.ts` |
| How often zombies drop anything else | `lootFrom` in `src/sim/pickups.ts` |
| Zombie health, speed, score | `TYPES` in `src/sim/types.ts` |
| Zombie attacks | the `switch` in `Zombie.update`, `src/sim/zombies.ts` |
| Boss waves: how often, how many at most | `BOSS_EVERY` and `MOST_BOSSES` in `src/sim/waves.ts` |
| Boss punch and rock | `'punch'` and `'throw'` in `src/sim/zombies.ts`, damage of the rock in `src/sim/rocks.ts` |
| Height and circling distance of the flying harpies | `HOVER` and `RING` in `src/sim/zombies.ts` |
| Zombie and player looks | `src/characters.ts` |
| Field of view before a player changes it, and how much aiming narrows it | `settings` in `src/main.ts`, `AIM_ZOOM` in `src/player.ts` |
| How bodies fall: joints, gravity, how many at once | the constants and `LIMBS` in `src/ragdoll.ts`, `BLOW` in `src/zombies.ts` |
| Wave size and mix, also per number of players | `Waves.roster` and `Waves.start` in `src/sim/waves.ts` |
| Minutes of day, sunset, night and dawn, and which one a game begins with | `MINUTES` and `START` in `src/sim/daytime.ts` |
| Colours of the sky, light, fog, flashlight strength and minimap brightness at each time of day | `DAY`, `SUNSET`, `DUSK`, `NIGHT` and `DAWN` in `src/daylight.ts` |
| Reach and width of the flashlight | `#light` in `src/main.ts` |
| Multiplayer countdown, time between games, idle limit | the constants at the top of `server/room.ts` |

How these parts work, and how to add a zombie or a weapon, is in [ZOMBIES](docs/ZOMBIES.md),
[WEAPONS](docs/WEAPONS.md), [MULTIPLAYER](docs/MULTIPLAYER.md) and [MAP](docs/MAP.md).

The map is only ever read from `condo.glb`. Collision, zombie pathfinding, spawn points and the
minimap are computed from its triangles when the game loads, so a new export of the model
works without changes as long as it keeps the same position and scale.

## Multiplayer

Rooms hold up to 16 players. `src/sim/` has the rules of the game without any rendering: single
player runs them in the browser, and `server/` runs the same files in Node.js.

- The server decides zombies, waves, damage, health, pickups and scores. Nobody can pause it or
  skip the countdown, because no message for that exists.
- Players move themselves, so controls feel immediate. The server rejects impossible movement. It
  does not try to detect every cheat, such as walking through a wall.
- Shots are checked against where the zombies were on the shooter's screen.
- Whoever goes down watches a teammate until the wave is cleared. When everyone is down the scores
  are shown, and a new game starts.
- After three minutes without moving the mouse or shooting, a player is removed from the room.

Hosting it on AWS is described in [infra/README.md](infra/README.md). `npm run loadtest -- 4 16`
fills a local server with 4 rooms of 16 bots.

## Very important detail about the server deployment:
- The person who is hosting the game know that every push into main branch will reset the current server and room that people are playing. Do not worry and mention it.

## Initial Prompt that originated the game: 

> Create a low-poly zombie 3d game using three.js. The game is called "Resi Game". It will be possible to alternate between first and third person view. The zombie game will be based on waves. Create three types of zombies, with different appearances and attacks. The player's weapown can be these: pistol, shotgun and submachine gun. Most important: do not generate scenario or map, use as reference the existing 3D Model of Residencial's file: @condo.glb