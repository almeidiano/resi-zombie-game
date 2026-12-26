# Map

The whole map is `condo.glb`: a scan of a real condo in which the car park and the sports court were
rebuilt in low poly. **Nothing about the place is written into the game code**, except for the blocks of flats, which
are built in code and can be entered: see [BUILDING.md](BUILDING.md). Collision, paths, spawn points and the minimap are computed from its
triangles at load time, so another export works as long as it keeps position and scale.

- `src/sim/collision.ts`: scale and origin (`MAP_SCALE`, `MAP_OFFSET`), rays and lines of sight.
- `src/sim/nav.ts`: a grid of half-metre cells with ground height, walls and walking costs.
- `src/world.ts` loads it for the browser, `server/map.ts` for the server, which reads only the triangles.

## What a new export needs

The server's reader is small on purpose and stops with an error when it meets something else:

- Binary `.glb`, not compressed (no Draco or meshopt), with indexed triangles.
- No rotated or nested nodes: apply transforms before exporting.
- Every material has a texture, since the browser draws the map from its textures only.

`npm test` loads the real map, so it catches the first two.

## Walking

- `nav.playable(cell)`: can be reached on foot from the car park, where players start. Zombies spawn and walk
  only there.
- `nav.updateField(targets)` measures the way from every cell to the nearest player. Zombies follow it with
  `nav.steer`, so one update serves the whole horde. Each room has its own, through `world.fork()`.
- Zombies climb ledges and cars up to `CLIMB` and fall up to `DROP`.
- Rooftops and the woods are out of their reach. Players who stay there lose health after 5 seconds, so that
  they are not a refuge.
- Place things with `nav.nearestOpen` and `nav.heightAt`, so that they do not end up in a wall or on a roof. Pass the
  height of whoever they belong to: in the building it tells the storey.

## Tools

`npm run map` starts the game without zombies: single player has no waves, and rooftops and the woods cost no
health. Rooms on the server are not affected. It only exists during development (`mapOnly` in `src/main.ts`).

`ferramentas/` has the scripts that rebuilt the map (`cenario.ts`, which needs the original file named in its
first lines) and that measure it (`medir.ts`, `perfil.ts`, `saidas.ts`). Run them with
`node ferramentas/<name>.ts` from the project folder.
