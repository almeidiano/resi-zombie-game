# Changelog

The version is in `package.json`, and the game shows it in the bottom-right corner. Until 1.0:

- the middle number goes up for something players notice, such as a new zombie, weapon or feature;
- the last number goes up for fixes and balance changes.

`PROTOCOL` in `src/sim/protocol.ts` is separate: it only goes up when old pages can no longer talk to the server.

## 0.3.0

- The shotgun and the SMG start with an empty magazine, so only the pistol has ammo at first.
- The flashlight is off when a game starts. F turns it on.

## 0.2.0

- Day and night: a game begins by day, then goes through sunset, night and dawn, and starts over.
- The flashlight is faint in daylight and strong at night.
- Everyone in a multiplayer room sees the same time of day, and a new game begins a new day.
- Text over the game is easier to read against a bright sky.

## 0.1.0

The first numbered version, with everything made before it:

- Waves of zombies in the condo, in first or third person, with pistol, shotgun and SMG.
- Walkers, Leapers, Bloaters and flying Harpies, and boss waves with Brutes.
- Ammo from drops and from clearing a wave.
- Online multiplayer in rooms of up to 16 players.
- Zombies and players fall as ragdolls when they die.
- The version is shown in the bottom-right corner.
