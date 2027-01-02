# Resi Game

Low-poly, wave-based zombie shooter in three.js, set in a real condo that is built in code.

![The main menu, with the condo by day behind it](docs/menu.jpg)

    npm install
    npm start        # opens the game in the browser
    npm run sandbox  # to try things: no menu, no waves, every weapon, any zombie at the press of a button (the menu has "Explorar o mapa" for players)
    npm run build    # static build in dist/
    npm test         # game rules and multiplayer server
    npm run typecheck

Everything is written in TypeScript. Vite compiles it for the browser; Node.js 22.18 or newer runs
the server, the tests and the tools straight from the `.ts` files, without a build step. That only
works with syntax that can be erased, so no `enum` or parameter properties, and imports name the
real file (`./util.ts`). `npm run typecheck` reports anything else.

For multiplayer on your own machine, run `npm run server` in a second terminal. Then choose
Play Multiplayer in the menu, pick a nickname and create a room.

Controls: WASD move, Shift sprint, Left Alt + movement roll (40% energy), Space jump, mouse aim, left click shoot, right click aim with the pistol, SMG, rifle and sniper,
fire two shells at once with the shotgun or turn the barrels of the minigun, which has to be held for a moment before it fires, X turn burst fire on or off with the pistol or launch a grenade with the SMG
(with the knife: left click a quick slash, right click a slow, strong stab that takes energy), wheel or 1 to 7 to choose a weapon (the same key again does nothing more) and left click to take it, G grenade, R reload, V first/third person, F flashlight (uses up its battery), E use things, or hold it to help a friend up (multiplayer), Enter start the
next wave early (single player), Tab scores (multiplayer), Esc pause.
"Play in fullscreen" in the options fills the screen while playing. Esc leaves it, and Resume goes back.

On a phone or tablet, held sideways, the same keys are buttons on the screen: a stick to walk, sprint (hold to run
ahead, tap to keep it on for the stick), aim (tap to turn on or off; with the shotgun it fires two shells), X (with the pistol a tap turns burst fire on or off, with the SMG it launches a grenade), fire, jump, roll, grenade, reload, flashlight, view,
scores and pause. Tap a weapon to take it in hand. A finger anywhere else looks around, and so does one that slides off the fire
button. "Tap here to start now" begins the next wave.

Play online: <https://almeidiano.github.io/resi-zombie-game/>

## The sandbox

`npm run sandbox` goes straight into a game without waves, with every weapon and full ammo. Esc opens the settings together with these
buttons, and each has a key that does the same while playing:

| Key | What it does |
| --- | --- |
| J, K, L | Day or night, rain, fog |
| T, Y, U, I, O, P | Calls a Walker, Leaper, Bloater, Harpy, Brute or Bull, in front of you |
| C | Freezes all zombies, or lets them go on. They can still be shot |
| N | Spectator: fly through everything, unseen by the zombies. WASD goes where you look, Space up, Left Alt down, Shift faster. N again comes down right there |
| Enter | Fills up all ammo, grenades and rounds |

Zombies hurt as usual, but falls, rooftops and the flashlight cost nothing. "Recomeçar" in the pause menu starts over.

## Where to tune things

| What | File |
| --- | --- |
| Knife: damage, pace, reach and energy of both blows | `KNIFE` in `src/sim/weapons.ts` |
| Roll: energy, duration and speed | `ROLL` in `src/sim/roll.ts` |
| Gun damage, magazines, fire rate, spread | `WEAPONS` in `src/sim/weapons.ts` |
| How hands and guns move while reloading | `RELOAD` and `CYCLE` in `src/reload.ts` |
| How the knife moves | `FIST` (first person) and `ARM` (third) in `src/knife.ts` |
| Ammo from drops and from clearing a wave | `SUPPLIES` in `src/sim/weapons.ts` |
| The football on the court: kicks, bounce, how soon it comes back | `BALL` in `src/sim/ball.ts` |
| Grenades: how many you get and can carry, throw, fuse, blast | `GRENADE` in `src/sim/weapons.ts` |
| How long the minigun's barrels take to turn, and how much they slow one down; how rare it is | `SPIN`, `pace` in `WEAPONS` and `RARE` in `src/sim/weapons.ts` |
| What the right button does with each gun: aim, two shells at once, or turning the barrels; what X does: burst fire or a second trigger | `secondary` and `x` in `WEAPONS`, `src/sim/weapons.ts` |
| Bursts: rounds and pace. Two shells at once: the wait after them, and the kick | `SALVO` and `DOUBLE` in `src/sim/weapons.ts` |
| Grenade launcher: how many rounds you can carry, pace, flight | `SECONDARY` and `LAUNCHER` in `src/sim/weapons.ts` |
| How much a ballistic vest holds, and its share of a blow | `VEST` in `src/sim/pickups.ts` |
| The flashlight's battery: cells, how long one lasts, how many a drop has | `BATTERY` in `src/sim/pickups.ts` |
| How likely each zombie is to drop a gun | `arms` in `TYPES`, `src/sim/types.ts` |
| How often zombies drop anything else | `lootFrom` and `DROP_SHARE` in `src/sim/pickups.ts` |
| What lies around on the map: how much, how soon, how far | `SPREAD` in `src/sim/loot.ts`, the kinds in `#anyFind` in `src/sim/pickups.ts` |
| Zombie health, speed, score | `TYPES` in `src/sim/types.ts` |
| Zombie attacks | the `switch` in `Zombie.update`, `src/sim/zombies.ts` |
| Boss waves: which waves and which bosses | `BOSS_WAVES` in `src/sim/waves.ts` |
| Boss punch and rock | `'punch'` and `'throw'` in `src/sim/zombies.ts`, damage of the rock in `src/sim/rocks.ts` |
| The Bull's charge, stomp, and how it brings a building down on people | `BULL` in `src/sim/bull.ts` |
| Height and circling distance of the flying harpies | `HOVER` and `RING` in `src/sim/zombies.ts` |
| Zombie and player looks | `src/characters.ts` |
| Field of view before a player changes it, and how much aiming narrows it | `settings` in `src/main.ts`, `AIM_ZOOM` in `src/player.ts` |
| How bodies fall: joints, gravity, how many at once | the constants and `LIMBS` in `src/ragdoll.ts`, `BLOW` in `src/zombies.ts` |
| The mission Apagão: times, fuses, points, how rain and darkness come, how often the power fails later | `STORY`, `DUSK`, `HORDE`, `MAN` and `OUTAGE` in `src/sim/story.ts`; how long he waits between lines is `SPEECH` in `src/speech.ts` |
| How high a player jumps, in metres | `JUMP` in `src/player.ts` |
| The doors of the flats and the gates of the entrances: how much they take, and what each zombie does to them | `DOORS` in `src/sim/doors.ts` |
| How many flats on each storey are not locked | `UNLOCKED` in `src/sim/doors.ts` |
| Where the map ends, cars, plants, trees, poles | `BORDER`, `CARS`, `PLANTS`, `SHADES` and `LAND_POLES` in `src/sim/land.ts` |
| How much each level of graphics shows, and how far | the table in `applyQuality`, `src/main.ts` |
| How fast zombies climb walls | `SCALE` in `src/sim/zombies.ts` |
| How much a fall hurts | `FALL` in `src/sim/fall.ts` |
| Lightning on roofs: wait, warning, reach, damage | `BOLT` in `src/sim/storm.ts` |
| Wave size and mix, also per number of players | `Waves.roster` and `Waves.start` in `src/sim/waves.ts` |
| Minutes of day, sunset, night and dawn, and which one a game begins with | `MINUTES` and `START` in `src/sim/daytime.ts` |
| Fog delay, chance, duration, cooldown and movement | `FOG` in `src/sim/fog.ts` |
| Which street lamps work, flicker or stay dark once lightning has struck the generator, and which spark | `breakLamps` in `src/sim/lamps.ts` |
| Colours of the sky, light, fog, flashlight strength and minimap brightness at each time of day | `DAY`, `SUNSET`, `DUSK`, `NIGHT` and `DAWN` in `src/daylight.ts` |
| Size of the health, armor, flashlight and ammo plates | `--plate-size` in `src/style.css` |
| Size and place of the buttons on a touch screen | the `Touch screens` part of `src/style.css`, in `--u` |
| How far a finger turns the view, and the stick's dead zone | `TURN` and `DEAD` in `src/touch.ts` |
| Reach and width of the flashlight | `#light` in `src/main.ts` |
| Being knocked out in a room: how long, how fast one crawls, how long a friend needs, health afterwards | `KNOCKOUT` in `src/sim/knockout.ts` |
| How people crawl, lie, help and get up | `src/stance.ts` |
| Multiplayer countdown, time between games, idle limit | the constants at the top of `server/room.ts` |

How these parts work, and how to add a zombie or a weapon, is in [ZOMBIES](docs/ZOMBIES.md),
[WEAPONS](docs/WEAPONS.md), [MULTIPLAYER](docs/MULTIPLAYER.md) and [MAP](docs/MAP.md).

The map has no model file: the land, the buildings, the flats and all that stands around are made from the measures in `src/sim/`.
Collision, zombie pathfinding, spawn points and the minimap are computed from the same triangles when the game loads.

## Multiplayer

Rooms hold up to 16 players. `src/sim/` has the rules of the game without any rendering: single
player runs them in the browser, and `server/` runs the same files in Node.js.

- The server decides zombies, waves, damage, health, pickups and scores. Nobody can pause it or
  skip the countdown, because no message for that exists.
- Players move themselves, so controls feel immediate. The server rejects impossible movement. It
  does not try to detect every cheat, such as walking through a wall.
- Shots are checked against where the zombies were on the shooter's screen.
- Whoever runs out of health is knocked out for a while: nothing hurts them, but they can only crawl. A friend who holds E
  beside them helps them up. When nobody comes in time they watch a teammate until the wave is cleared. When nobody is left
  standing the scores are shown, and a new game starts.
- After three minutes without moving the mouse or shooting, a player is removed from the room.

Hosting it on AWS is described in [infra/README.md](infra/README.md). `npm run loadtest -- 4 16`
fills a local server with 4 rooms of 16 bots.

## Very important detail about the server deployment:
- The person who is hosting the game know that every push into main branch will reset the current server and room that people are playing. Do not worry or mention it.

## Initial Prompt that originated the game: 

> Create a low-poly zombie 3d game using three.js. The game is called "Resi Game". It will be possible to alternate between first and third person view. The zombie game will be based on waves. Create three types of zombies, with different appearances and attacks. The player's weapown can be these: pistol, shotgun and submachine gun. Most important: do not generate scenario or map, use as reference the existing 3D Model of Residencial's file: @condo.glb