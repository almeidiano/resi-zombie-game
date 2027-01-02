# The mission Apagão (blackout)

The first mission of the game. It runs by the same rules alone and in a room: `Story` in `src/sim/story.ts`.

## How it goes

1. During the wave before the first night it starts to rain, harder and harder, while it gets dark (`DUSK`). Once it is fully dark,
   in the next break, everyone watches lightning strike the generator in the corner of the sports court (`omen`, `strike`; `film()`
   in `src/story.ts`). All lamps go out and the next wave waits.
2. Diógenes calls from the entrance of the condo. Whoever gets there talks to him with E, once none of the horde is left.
3. He limps to the generator, but only with company (`STORY.follow`), and many zombies come for him. He falls, but never dies:
   somebody helps him up. Near the generator no more of them come, and he has time to look at it.
   While players search the flats he puts his lantern out and hides beside the generator: the horde goes for players only, and more of it comes.
4. Two fuses are burnt. Spare ones lie in two of the eight flats of Bloco V that are not locked, others in every game. He remembers
   the storey and then the flat over the radio if nobody finds them (`STORY.hint`). A zombie waits in one of the wardrobes.
5. Whoever carries a fuse can only fire the pistol, and drops it by falling.
6. He repairs the generator while a big wave comes in three stages. The lantern goes out in the third, and a Brute comes.
7. The lights come back, and dawn after them. Everyone gets the SMG with 64 rounds in the magazine (`LONG_MAG`) and points.

Afterwards the power fails now and then at night. It comes back by itself, or at once when someone presses the button of the generator.

## How it works

- Everything players may know is in `state`, which is sent as it is. Where the fuses are is not in it.
- `offerFor` says what E does. The page uses it for the text on the screen, the server to check what a player asks for.
- `bait` is Diógenes when the horde may go for him, and `#quiet` counts who has to go before he speaks.
- His lantern is the light of the halls (`Halls.light`), which goes to whatever is closest: one light more would cost time in every pixel.
- The music gets quiet while he speaks (`Audio.talk`).
- `skyAt` holds the night for as long as the mission takes.
- Until the lightning strikes, every lamp works: `Lamps.roll()` in `src/lamps.ts` repairs them all, and the first time without power breaks
  some (`breakLamps`). Lamps and `src/windows.ts` go by `Daylight.dark`, not by the stars, which rain hides.
- `src/story.ts` draws and says everything: Diógenes, the generator, the lightning, subtitles and the task. All dialogue is
  text, without voices.
- The flats: see [BUILDING.md](BUILDING.md). The mission only uses those of the building `FLAT_SITE` (`MISSION_FLATS`), and only there drawers and cupboards can be searched.

`npm run blackout` starts in the evening before: rain sets in after a few seconds, and lightning strikes about a minute later.
