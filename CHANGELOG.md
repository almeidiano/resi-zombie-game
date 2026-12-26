# Changelog

The version is in `package.json`, and the game shows it in the bottom-right corner. Until 1.0:

- the middle number goes up for something players notice, such as a new zombie, weapon or feature;
- the last number goes up for fixes and balance changes.

`PROTOCOL` in `src/sim/protocol.ts` is separate: it only goes up when old pages can no longer talk to the server.

## 0.9.0

- A game starts with only the knife and the pistol. The shotgun, the SMG and the sniper rifle have to be found.
- Zombies rarely drop a gun when they die, always one that somebody still lacks. The stronger the zombie, the likelier:
  walkers hardly ever do, a Brute every other time.
- A gun on the ground has a large turquoise ring, shows on the minimap and stays for a minute. It comes loaded, with a few
  spare rounds.
- The pistol comes with fewer spare rounds at the start: one magazine instead of three.
- Ammo is only dropped for guns that somebody has, and clearing a wave gives ammo for your own.
- You keep your guns when you come back from being down, but not for a new game.

## 0.8.0

- A knife, on key 1. The guns move up by one, to keys 2 to 5. A game still starts with the pistol in hand.
  - Left click: a quick, weak slash that sweeps to both sides.
  - Right click: a slow, strong stab. It stops a walker of the first waves with one blow to the body.
  - It needs no ammo, so there is always something left to fight with.
  - In multiplayer the others see it in your hand, and kills with it have their own icon.

## 0.7.1

- The stairs in the buildings have steps of a natural size: 18 cm high, where they were 25 cm. The floors are thinner, and
  the buildings are about 4.5 m less tall.

## 0.7.0

- Every block of flats of the condo is now a low-poly building you can enter: 22 of them, each with a hall and stairs up to
  the third floor.
- Zombies follow you inside and up the stairs. In there they attack only when they see you.
- Players are 1.73 m tall, a little smaller than before. Under the ceiling of a building they jump less high.
- A slider for the field of view, in the menu and in the pause menu.
- The moon no longer lights the night, so the flashlight matters more.

## 0.6.0

- Reloading in first person is done by hand. How long it takes has not changed:
  - Pistol: the empty magazine comes out, a new one goes in, and the hand pulls the slide.
  - Shotgun: shells go in one at a time, and the hand works the pump afterwards, as it does after each shot.
  - SMG: the empty magazine comes out, a new one goes in, and the hand pulls the cocking handle.
  - Sniper rifle: the hand opens the bolt, changes the magazine and closes the bolt. It also works the bolt after
    each shot.
- The sounds of reloading follow the hands.

## 0.5.1

- The stamina bar is pale yellow, so it is no longer mistaken for the blue vest bar.

## 0.5.0

- Nights are much darker, so the flashlight matters.
- The minimap dims with the time of day and is darkest at night. The dots on it stay bright.

## 0.4.0

- Sniper rifle, on key 4: aiming looks through a telescopic sight, and one bullet stops most zombies. It starts
  empty and has its own ammo drop.
- Grenades, thrown with G. A game starts without any: each cleared wave gives 3 and a drop gives 1, up to 6.
  The blast hurts zombies and whoever threw it, but not teammates. Walls and cars give cover.
- Ballistic vest, dropped by zombies: it takes 60% of each blow until it is worn out, but does not help against
  acid on the ground. Everyone can see who wears one.
- The health bar is red, and the vest has a blue bar right below it.
- New look for the submachine gun.
- New sounds for the sniper and for explosions.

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
