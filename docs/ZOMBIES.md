# Zombies and waves

Health, speed, size and score are in `TYPES` (`src/sim/types.ts`), behaviour in `src/sim/zombies.ts`,
waves in `src/sim/waves.ts`.

## The types

The names in the code differ from the ones players see.

| In the code | Player sees | From wave | Attacks | How to survive it |
| --- | --- | --- | --- | --- |
| `walker` | Walker | 1 | `claw` up close | Keep moving |
| `runner` | Leaper | 2 | `crouch`, then `leap`; `scratch` up close | Step aside as it jumps, not while it crouches |
| `bloater` | Bloater | 3 | `vomit` acid that leaves a puddle; `slam` up close | Leave the acid, jump the slam |
| `flyer` | Harpy | 4 | `poise` with a shriek, then `swoop` | Step aside just after the dive starts |
| `brute` | Brute | 4, then every 4th | `throw` a rock; `punch` that launches people | Sidestep the rock, sprint away from the punch |
| `bull` | Bull | 8, then every 4th | `brace`, then `charge`; `stomp` up close | Sidestep the charge, get away or jump as it rears up, stay out of the buildings |

- **Attacks announce themselves.** Each has a wind-up, because that is what makes it fair. Keep one in new attacks.
- **Leaper, Harpy and Bloater aim ahead** of a moving player, and so do rocks. Changing direction beats
  running straight on.
- **Harpy:** crawls out of the ground, takes off and circles `HOVER` above the player at distance `RING`.
  When it cannot see the player it flies low along the walkable paths, then climbs again. Its body falls
  onto whatever is below, but its loot lands where players can reach it.
- **Brute:** shots neither slow nor push it, and it does not hurry when few zombies are left. The punch
  hits everyone in front of it, which includes people on top of a car. Circling around it does not help.
  Rocks also hurt people close to where they land (`src/sim/rocks.ts`).

### The Bull

A boss as large as three bulls. `npm run bull` starts a game with one, nothing else and all the guns, and Enter
calls the next once it is dead. Its numbers are in `BULL` (`src/sim/bull.ts`).

- **Charge:** from about ten metres it paws the ground (`brace`), then runs in an almost straight line. Whoever it
  catches is on its horns (`HostPlayer.held`) until it stops, and thrown off there. It stops at anything it cannot climb.
- **Stomp:** a tremor around its front hooves that hurts and dazes (`HostPlayer.daze`). Like the Bloater's slam it does
  nothing to someone in the air, and it does not reach into buildings. After a daze there is a rest (`Horde.daze`): several
  Bulls would otherwise take turns until their victim is dead.
- **Cowardice is death:** it is too large for the doors. While its target is in a building it goes to the nearest wall
  and charges at that instead (`siege`). Every hit hurts everyone inside, on all storeys, and it does not stop before
  they are out or dead. A test does this with the buildings that are hardest to get at.
- It finds its way in a grid of its own, `world.wide` (see [MAP.md](MAP.md)).

Someone who is held or dazed (`helpless`) neither moves nor fights. Both the page and the server see to that.

## Behaviour

`Zombie.update` is a state machine: `chooseAttack` decides, the `switch` plays the state, and `this.t` is
the time spent in it. `hitDone` marks the blow being struck (sound and effect), `hurtDone` the damage,
which comes `host.strikeDelay` later.

- Zombies go for the nearest living player, with some preference for the one they already chase.
- They follow the flow field of the `NavGrid` (see [MAP.md](MAP.md)).
- `unstick` moves zombies that are wedged or left far behind to a new spawn point.
- `weight` decides who gives way in a crowd and how much shots push.
- Size, speed, looks and the [hat](WEAPONS.md#hats) follow from the id (`traits`), so they are never sent over the network.

The pose is a pure function of the state (`src/sim/pose.ts`). The server poses zombies too, to judge shots,
so what can be hit always matches what is drawn. Keep randomness and frame-by-frame memory out of it.

### Falling

Zombies and players that die turn into ragdolls (`src/ragdoll.ts`), moved by the physics engine Rapier.

- **Only the browser does this.** The rules and the server do not know about it, so loot, acid and the wave
  go by `pos`, and two players may see the same body come to rest differently.
- The colliders are made from the shapes in `src/characters.ts`, so a new zombie that walks upright needs nothing extra.
  For any other body, `dims` in its builder says where its joints are (`joints`) and which way they bend (`folds`).
- `LIMBS` holds the joints: what hangs from what, its weight, and how stiff it is. `BLOW` in `src/zombies.ts`
  is how hard a shot pushes.
- Bodies touch the map, but not each other. After a few seconds they are taken out of the physics.
- The `'dead'` pose in `src/sim/pose.ts` is only for bodies that lay there before the page saw them, for
  someone who joins a room late.

## Waves

`Waves.roster(n, crowd)` makes the list of a wave, and `Waves.start` sets the rest.

- More players mean more zombies, more of them at once, and faster spawning.
- Normal zombies get more health with each wave. Bosses get more health with each extra player
  instead, and stay the same on every wave.
- The queue is taken from its **end**, so whatever comes last in the list spawns first.
- They spawn 20 to 60 m away on foot, out of sight if possible.

### Boss waves

Every `BOSS_EVERY` waves, `Waves.bosses(n)` says which bosses come:

| Wave | Bosses | Besides them |
| --- | --- | --- |
| 4 | 1 Brute | about half the usual horde |
| 8 and every 4th | 1 Brute, 1 Bull | nothing |

- `WITH_HORDE` is how many boss waves bring half a horde.
- Nothing else drops ammo then, so a boss scatters some with every quarter of health it loses, more when
  it has more health. When this was set, that came to about 2.5 times the ammo needed to kill it with all
  the guns, and 1.7 times with only the pistol. A test covers the pistol. Check
  that it still holds after changing its health, weapon damage or `SUPPLIES`.
- Each boss (`boss` in `TYPES`) has a health bar at the top of the screen (`#drawBosses` in `src/hud.ts`).

## Adding a zombie

The type checker finds the places marked with ✓ once `ZombieType` has the new name.

1. `src/sim/types.ts`: `ZombieType`, then `TYPES` ✓ at the **end**, and new states at the end of `STATES`.
   Both are sent as positions in the list, with room for 8 types and 32 states.
2. `src/sim/protocol.ts`: raise `PROTOCOL`, so that open pages are asked to reload.
3. `src/sim/zombies.ts`: a branch in `chooseAttack` and its states in the `switch`. A type without a
   branch attacks like a Bloater.
4. `src/sim/pose.ts`: how it moves. A type without a branch is posed as a Bloater. Extra parts that can be
   hit go in `hitTestRig`; a body that is not upright has a list of its own, as `bullShape`.
5. `src/characters.ts`: its shape in `BUILDERS` ✓ and `VARIANTS` ✓. `src/hats.ts`: where a hat sits on its head in `FIT` ✓, or `hatless` in `TYPES`.
6. `src/sim/waves.ts`: when and how many, in `roster`.
7. `src/events.ts`: `BLOOD` ✓, a hint for its first wave in `HINTS`, and any new event, which also goes in
   `SimEvent` in `src/sim/host.ts`.
8. `src/hud.ts`: minimap colour in `DOT` ✓. `src/style.css`: its colour in the kill feed (`#feed .name`).
9. `src/audio.ts`: its voice in `groan` ✓, and a recording in `src/sons/zumbis/` if there is one (`VOICES`, `VOICE_VOLUME`).
10. Loot: `arms` ✓ in `TYPES`, higher the stronger it is, and if special: `lootFrom` in `src/sim/pickups.ts`.
11. A test in `test/room.test.ts`: it reaches the player, its attack hurts, and it can be shot.
