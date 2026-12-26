# The buildings one can enter

All 22 blocks of flats of the condo are the same low-poly building, with a hall and stairs on all four storeys,
modelled on a real one. They took the place of the blocks in the scan. This file is a handover: what was built, why it
is the way it is, and what is still open.

**Status:** in development, without a pull request yet. The building itself was made on `building-interior`, putting it
in the place of all blocks on `feat/low-poly-buildings`.

| Phase | What | State |
| --- | --- | --- |
| 1 | Outside, ground floor, first floor, placed on the map | done |
| 2 | Second and third floor, all stairs | done |
| 3 | The same building in place of every block of the scan | done, waiting for the owner's look at it |
| 4 | Finishing: see [What is left](#what-is-left) | open |

## The blocks of the condo

`BLOCKS` in `src/sim/building.ts` lists them, first those east of the car park, then those west of it, each from north to
south. There are 2 single buildings, 4 pairs and 4 rows of three.

- In a row every building stands exactly behind the one before (`BEHIND`) and half a building to its side (`BESIDE`). The
  owner joined them by eye in two models, and the roofs of the scan gave the same numbers.
- `side` is 1 where the next one stands out to the right, as in those models, and -1 where the scan has it mirrored: the
  two northern rows west of the car park.
- **All fronts look at the car park. That is a guess**: the scan is too blurred to tell the front from the back. To turn a
  row around, start it from its other end with `turn` changed by half a turn. `side` stays the same.
- All buildings of a row stand on one level, which is `y`. The ground below them differs by about half a metre.

## Where things are

| File | What |
| --- | --- |
| `src/sim/building.ts` | Every measure, what is solid, where one can walk, and the cut in the scan. No drawing |
| `src/facade.ts` | Draws the outside, the balcony and the ground around it |
| `src/hall.ts` | Draws the inside from reusable pieces, and holds the light of all halls (`Halls`) |
| `src/sim/nav.ts` | The navigation grid, with cells of their own for each storey |
| `src/sim/collision.ts`, `src/world.ts` | Put the building into the map, for the rules and for the eye |
| `src/survivor.ts`, `src/player.ts` | `TALL`, and the lower jump indoors (`#spring`) |
| `test/building.test.ts` | Walks, jumps, looks for holes and sends every zombie up and down, and visits all buildings |

Change a number in `PLAN` or above it, and walls, stairs, collision, paths and most objects follow.

## Rules from the owner

- **The outside is approved. Do not change it without asking.** Compared with the approved model only the wall at
  the end of the front slot differs, where the gate and the balcony are.
- The photos and scans in `referencias/` are a model to build from. The game never loads them, and they are
  **not in the repository and must not be added**: it is public, and they are private. `.gitignore` has them.
  What matters about them is written down below.
- Low poly, flat colours, shapes built in code. Form and proportion come from the scans, colours from the photos.
- Doors of flats and of the store room never open. The gate always stands open.
- Nothing of the inside may come through the outside.
- At the end of each phase: run the game, take pictures, compare them with the photos, show them, and wait.

## Measures

In the game one unit is one metre. Taken with a tape in the real building:

| | Real | In the game |
| --- | --- | --- |
| Floor to ceiling, all storeys | 2.64 m | the same |
| Width of the hall, all storeys | 2.5 m | 15 % more (`WIDER`) |
| Length of the ground floor, gate to stairs | 6.06 m | the same |
| Length of the halls upstairs | about 2.7 m in the scan, "a little longer" | 3 m |
| Steps in each flight | 8 | the same |

**On trial:** steps 0.25 m high (`RISER`), from a note the owner is not sure about. It may be the depth of a step, as
the scan has 0.17 m for the height and 0.26 m for the depth. Two flights of eight steps lead from floor to floor, so
this makes that 4 m, the floors 1.36 m thick, and the building 17.7 m high instead of 12.6. The outside follows
(`lift`). With 0.17 it is again exactly the approved one.

From the scans: from floor to floor it is 2.72 to 2.76 m, a landing is 1.2 m deep, a door 0.86 by 2.1 m, the windows
of the hall 2.05 by 0.5 m with the sill at 1.66 m, the parapet on the third floor about 1 m high.

Why some numbers are not the real ones:

- **15 % wider:** a Bloater is 1.32 m wide and a real flight 1.16 m. It would walk through the walls.
- **Gate 1.6 m wide:** the real one is 2.55 m, but the slot in the approved outside is only 1.8 m.
- **The ground floor is longer** because it reaches further to the front. Its roof is a balcony under the window of
  the first floor, open to the slot. The owner called the balcony perfect.
- **Players are 1.73 m tall**, the average in Brazil, and jump about 0.75 m in the building instead of 1.5 m:
  nobody hits their head on the ceiling of a real hall. Outside the jump is unchanged, or cars could not be climbed.

## Layout

A building has its own axes: `u` across, to the right of someone who walks in; `y` up; `v` towards the front. Each entry
of `SITES` is one building: where it stands, how it is turned, and `toWorld` and `toLocal` to convert.

Someone who walks in has four doors, two on each side, and the stairs at the back. The way up begins on the
**right**, turns on the landing, and arrives on the **left** of the next storey. On the ground floor the store room
is under the stairs, on the left. On the third floor a parapet closes the right side and follows the last flight
down, in place of a wall.

What the photos show, as seen by someone who walks in:

| Storey | Walls | Doors and objects |
| --- | --- | --- |
| Ground | Beige plaster, grey beside the first flight | Left: brown door with a strip of glass, white door, white meter box. Right: two white doors, two pictures, extinguisher. White store room door with a black notice board. Plants, green mats, red mat at the gate, stockings on the doors |
| First | White tiles with dark joints, ochre from the landing above on | Left: two dark red doors, black mat. Right: grey door with a dark frame, mustard door, teal mat. Window with bars and a pot of red flowers, small dark vent low on the wall |
| Second | Yellow plaster | White doors. Right: wreath and red tinsel, red mat, teal mat with a maroon edge. Extinguisher under an open window. **The doors on the left are a guess**, no photo shows them |
| Third | Yellow plaster, window wall in tiles that look like wood | White doors. Left: two wreaths, orange and striped mats. Right: a dark pouch on the front door, red mat. Two tilting panes, round lamp, broken hatch in the ceiling, blue towel on the parapet, bare plaster over the landing |

All doors have a barred gate in front. Floors and steps are dark grey granite with light risers.

## How it works

- **The scan is cut, not edited.** `clearLots` takes everything on the lots (`LOTS`) out of the triangles of
  `condo.glb` at load time, in the browser and on the server, and `lotTriangles` puts the buildings there. A lot is a few
  rectangles, one for each building of a row. `measureEdges` follows their edges so that the ground meets the scan without
  a gap. Both sides have to end up with the same triangles.
- `SHREDS` and `LITTER` throw away what is left of old walls and cut trees and would hang in the air.
- **Solid is not what is drawn.** Collision is made of a few flat shapes. Under the feet the steps are a slope.
- **Storeys in the navigation.** Outdoors a point has one ground. In a building every storey has cells of its own
  (0.25 m, in line with the walls), appended to the same arrays, building after building. `joints` connect them at the top of each staircase
  and at the gate.
  - **Pass the height.** `index`, `heightAt`, `canStand`, `steer`, `nearestOpen` and `pathDistance` take a `y` that
    tells which storey is meant. Without it they mean the lowest one, which is wrong for anything that may be upstairs.
  - `floorBelow(point)` is for something in the air or on a wall, such as a hit.
  - `canWalk` is `canStand` without stepping over an edge.
- **Light:** one point light for the lamps of all buildings. It moves to the lamp nearest to the player, as every light
  costs time in every pixel of the game.
- **All buildings share their shapes.** The inside is drawn only from closer than `SIGHT`. From further away dark plates
  (`shutShape`) close the gate and the windows of the hall, or one would look into nothing.
- Zombies are born only outside. Being in the building is not a refuge, so it costs no health.
- `PROTOCOL` went up once for this branch, as old pages would not have the building.

## Mistakes already made

- **The two grids have to overlap at the entrance.** With a gap of a few centimetres some zombies stood still there.
- Outdoor cells are not in line with the building. Close to its walls `atHouse` decides for the exact point, not for
  the cell, and `steer` looks for the best cell next to a zombie. Otherwise they get stuck at the corners.
- Harpies had no room to dive in the hall and never hit anyone. Indoors they dive from close up.
- Leapers could jump through a ceiling: `bump` stops them.
- Bloaters and Brutes struck people through walls and floors. In the building zombies attack only whom they see.
- Loot could land behind a wall or in the street.
- In tests that move a player by hand, `player.eye` has to move as well, or nobody sees them.
- Walls in several pieces need to overlap a little, or dots of light show along the seams.

## Looking at it

`npm run map` starts without zombies. After starting a game, in the console of the browser:

    __game.player.reset(22.4, -72.1)              // in front of the gate
    __game.player.pos.set(30.3, 6.4, -73.4)       // first floor
    __game.player.pos.set(30.3, 10.4, -73.4)      // second floor
    __game.player.pos.set(30.3, 14.4, -73.4)      // third floor

Numbers are better checked in a simulation than by playing: make a `Room`, put a player on a storey, spawn zombies
and call `room.tick()`, as the test does. When paths change, try hundreds of random starting points. Both times
zombies got stuck, a handful of fixed ones had not shown it.

## What is left

- **Kitchen and bathroom windows** on both sides of the slot. The real building has them. A first try from the photos
  was taken out because it did not look right. The owner will measure them first.
- **Speed on a real graphics card.** So far only triangles and draw calls were counted, not frames per second. If
  the insides turn out to matter, lower `SIGHT` or split them by storey.
- **Which way the fronts look**, see above.
- **A real multiplayer game** in the buildings, with several players on different storeys.
- The foot of a Brute may show in the ceiling of the storey below.
- Then, before the pull request: raise the version with the `changelog-version` skill, and retake the picture of the menu
  if the building shows in it.
