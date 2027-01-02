# The mission Apagão (blackout)

The first mission of the game. It runs by the same rules alone and in a room: `Story` in `src/sim/story.ts`.

## How it goes

1. The mission takes the place of wave `STORY.wave`. During the wave before it the evening hurries by and it starts to rain, harder
   and harder (`DUSK`). Once that wave is over and it is fully dark, everyone watches lightning strike the generator in the corner
   of the sports court (`omen`, `strike`; `film()` in `src/story.ts`). All lamps go out and the waves wait.
2. Diógenes calls from the entrance of the condo. Whoever gets there talks to him with E, once none of the horde is left.
3. He limps to the generator, but only with company (`STORY.follow`), and zombies come for him. He has little health (`MAN`)
   and writhes and complains when hurt. When he falls somebody has `STORY.bleed` seconds to help him up, or the mission fails. Near the generator no more of them come, and he has time to look at it.
   While players search the flats he puts his lantern out and hides beside the generator: the horde goes for players only, and more of it comes.
4. Three fuses are burnt. Spare ones lie in three of the flats of Bloco V that are not locked, others in every game. While one is not found he
   remembers more over the radio every `STORY.hint` seconds: the storey, then the flat, then the drawer or cupboard. A zombie waits in one of the wardrobes.
5. Whoever carries a fuse can only fire the pistol, and drops it by falling.
6. He repairs the generator while zombies come in three stages. The lantern goes out in the third. How many come in the mission is
   in `HORDE`; no Harpies and no bosses, which appear in later waves.
7. The lights come back, and dawn after them. Everyone gets the SMG with 64 rounds in the magazine (`LONG_MAG`) and points,
   and he drops a gun somebody lacks beside him, or ammunition when nobody lacks one.

## When it fails

The phase is `failed` for the rest of the game. The lamps stay dark (emergency lights and candles as in the blackout), dawn still comes, the waves go on, nobody gets the
prize and `Pickups.drop` leaves half of the batteries out.

## After a success

The power fails now and then at night. It comes back by itself, or at once when someone presses the button of the generator.

## How it works

- Everything players may know is in `state`, which is sent as it is. Where the fuses are is not in it.
- `offerFor` says what E does. The page uses it for the text on the screen, the server to check what a player asks for.
- `bait` is Diógenes when the horde may go for him, and `#quiet` counts who has to go before he speaks.
- His lantern is the light of the halls (`Halls.light`), which goes to whatever is closest: one light more would cost time in every pixel.
- What he says goes through `src/speech.ts`: one line at a time with `SPEECH.gap` seconds between two. A new phase drops what was
  being said; complaints of pain are only said when he has nothing else to say. `STORY.talk` and `STORY.look` have to be long enough for their lines.
- The music gets quiet while he speaks (`Audio.talk`).
- `skyAt` holds the night for as long as the mission takes.
- Until the lightning strikes, every lamp works: `Lamps.roll()` in `src/lamps.ts` repairs them all, and the first time without power breaks
  some (`breakLamps`). Lamps and `src/windows.ts` go by `Daylight.dark`, not by the stars, which rain hides.
- `src/story.ts` draws and says everything: Diógenes, the generator, the lightning, subtitles and the task. All dialogue is
  text, without voices.
- The flats: see [BUILDING.md](BUILDING.md). The mission only uses those of the building `FLAT_SITE` (`MISSION_FLATS`), and only there drawers and cupboards can be searched.

`npm run blackout` starts in the evening before: rain sets in at once, and lightning strikes about `DUSK.rise` seconds later.
