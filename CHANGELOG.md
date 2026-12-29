# Changelog

The version is in `package.json`, and the game shows it in the bottom-right corner. Until 1.0:

- the middle number goes up for something players notice, such as a new zombie, weapon or feature;
- the last number goes up for fixes and balance changes.

`PROTOCOL` in `src/sim/protocol.ts` is separate: it only goes up when old pages can no longer talk to the server.

## 0.33.0

- Some zombies wear a hat: a saucepan, a traffic cone or a red football helmet. Every kind of zombie may have one, except the Bull.
- When a zombie with a hat is killed, the hat may fall off. Pick it up to wear it. H, or the button with a hat on a touch screen, changes
  between the hats found so far and none. In a room everyone sees it.
- Hats are only for the looks and protect nobody. They are kept after being down, but not for a new game.

## 0.32.0

- Looking down shows the player's own body, from the chest to the feet, with the vest if there is one. The legs walk and jump along.
- Reloading can be heard: the magazine coming out and going in, the bolt, each shell of the shotgun, and its pump. Breaking a reload
  off also breaks off its noises.
- Recorded sounds for the blows of zombies, acid that lands, bosses pounding the ground, and rocks and walls that break.
- The shotgun sounds much heavier. Bullets that hit, headshots, the knife and footsteps are recordings as well, and so is picking up
  ammo, a medkit or equipment.
- The player groans when hurt, over a soft thud.
- Motion blur in third person no longer smears the player. Only the surroundings blur, by how far away they are.
- The ground no longer looks jagged in the beam of the flashlight.

## 0.31.0

- The entrance of the condo looks like the real one: the wall with its name, the porter's lodge, the open gate, the paved road
  along a white wall with palms, and a playground under large trees. Before, it was a lump of dark, molten shapes.
- The street outside the gate: houses on both sides, the old wall of the condo, poles with a tangle of wires, and a broken lorry.
- Molten trees and cars between the nearest buildings are gone, with new trees in their place.
- Street lamps light the way in at night. Zombies come through the gate, which is wide enough for a Bull.
- The sports court no longer floats above the ground. It is a football court now, with worn paint, two goals instead of the basketball
  hoops, a low wall with gaps in it, and what is left of a green net above.
- There is a ball in the middle of it. Run into it to kick it, or move it with bullets, the knife and grenades. Zombies kick it as well.
  It bounces off walls, posts and nets, and after a goal it goes back to the middle. In a room everyone plays with the same ball.
- The game speaks Brazilian Portuguese: menus, messages, names of zombies and weapons.
- Zombies have recorded voices: each kind has its own groan, and so do the pounce, the swoop, the acid, the bosses and dying. They stay
  well below the guns, and only a few are heard at once.
- All graphics levels are faster with the same look, by 15 to 20% on the graphics built into a processor. When the game still
  gets slow, it recovers sooner and the picture stays sharper.
- Film grain can be turned off in the options.
- The options name the graphics card when the browser uses a slow one, and say how to change it. There, the game starts on medium graphics.
- A road of paving stones leads from the entrance past the court to the car park, under casuarinas, with parked motorbikes beside it.

## 0.30.0

- The right button switches the pistol to burst fire and back, instead of aiming. In bursts, each click fires 3 shots in quick succession.
  The pause after them is longer, so a burst hits hard at once but is no faster than single shots in the long run. The burst's picture
  beside the ammo says that it is on.
- The right button of the shotgun fires two shells at once, instead of aiming, for twice the damage. The next shot takes twice as long,
  and the gun kicks harder. With a single shell left, it is a normal shot.
- On a touch screen, the aim button shows three rounds with the pistol and two shells with the shotgun. A ring around it means that
  burst fire is on.
- Changing weapon no longer cuts short the wait after a slow shot, such as that of the sniper rifle. The gun you change to is ready as quickly as before.

## 0.29.0

- The pistol and the shotgun have new models, as detailed as the other guns. The pistol is a 1911 with wooden grips, whose slide opens
  to show the barrel. The shotgun has a ribbed wooden pump, a stock with a rubber pad, and spare shells at its side.
- The hands hold both where their grips are, and the pistol's magazine leaves along its grip. Aiming the pistol looks right through its
  sights. Damage, ammo and accuracy are the same as before.

## 0.28.1

- Zombies drop rounds for the SMG's grenade launcher more than twice as often.
- The magazine of the 7.62 rifle holds 30 rounds instead of 20, and the rifle is found with 30 spare rounds instead of 20.
  Ammo dropped for it and clearing a wave give 30 rounds too, instead of 20.
- Batteries for the flashlight are rarer: ordinary zombies leave them behind less than half as often. Bloaters and bosses drop as
  many as before.

## 0.28.0

- G now takes out a grenade: one hand pulls its pin, the other throws it. It flies where you look once it leaves the hand, about
  two thirds of a second after the key. In third person the whole body throws, and teammates can be seen throwing too.
- Both hands are busy meanwhile, so nobody shoots, aims, strikes or reloads until the throw is over, and a reload is called off.
  Throws take a little longer than before. Rolling holds the grenade back until you are on your feet again.
- The blast of grenades hurts zombies up to 10 m away, instead of 7, and looks larger too. So does that of the SMG's grenade launcher.
  It is no more dangerous to whoever threw it than before.
- Up to 3 grenades can be carried, instead of 6.
- With a mouse, grenades are now shown on a plate of their own, right of health and armor: a picture and how many are left.

## 0.27.0

- With a mouse, weapons are now chosen beside the score, in four columns: knife, pistol, SMG and shotgun, rifle and sniper. The
  column of the chosen one shows pictures, the others a small yellow square for each weapon you have. Red means out of ammo.
- The columns appear with the mouse wheel, which goes through all weapons, or with keys 1 to 4, which stand for the columns.
  Pressing a key again goes to the next weapon of its column.
- A left click takes the chosen weapon, and the columns disappear. Without a click they do so after a moment, and nothing changes.
- Phones and tablets keep their row of weapons, and grenades stay where they were.

## 0.26.0

- The SMG has a grenade launcher under its barrel. The right button fires a big round that goes off at the first zombie, wall or
  ground it touches, with the blast of a grenade.
- Zombies now and then drop a round for it, one at a time, while someone has the SMG. Up to 3 can be carried. Clearing a wave gives none.
- The rounds that are left are shown right of the SMG's ammo, also when there are none.
- The SMG no longer aims, as its right button now belongs to the launcher. It shoots straighter from the hip instead.
- On phones the aim button launches a grenade while the SMG is in hand.

## 0.25.0

- A new gun to be found: the Brazilian 7.62 rifle, on key 6. It is automatic, with 20 rounds in the magazine and up to 90 in reserve.
  Every bullet does more than twice the damage of one from the SMG, but the rifle kicks much harder, so short bursts hit best.
- Zombies drop the rifle and its ammo like those of the other guns, and clearing a wave gives a magazine for it.

## 0.24.1

- The graphics levels, each with its description, are under Options and in the pause menu only. Play Singleplayer starts the
  game right away.

## 0.24.0

- A fourth graphics level, very low: the look the game had before 0.22.0. No shadows, filters, textures, street lamps, ground
  fog or stains, and by far the fastest. Nobody bumps into the lamps and barrels that are not there.

## 0.23.1

- Half as many Leapers and Harpies in every wave, and a third fewer Bloaters. Walkers take their places, so the waves are as
  large as before.
- Wave 8 and every fourth wave after it is a fight against one Brute and one Bull, without a horde. Their number no longer grows.

## 0.23.0

- Graphics come in three levels: low, medium and high. They can be chosen right before a game starts, along with motion blur,
  which can be turned off.
- Turning on the flashlight for the first time no longer freezes the game for some seconds.
- The ground has no dark blots any more, and wet ground no longer looks like snow.
- The game runs faster, most of all on computers without a graphics card of their own.

## 0.22.0

- The condo looks like a horror film: cracked concrete, peeling plaster, wet asphalt, rust, rotten wood and dirty cloth. No two
  places wear the same way.
- Street lamps, floodlights and burning barrels light the night, with soft shadows. Fog lies on the ground, dust and ash float,
  smoke rises from the barrels and steam from the manholes, and faulty lamps throw sparks.
- Puddles, dirt, rust and old handprints on walls and ground. The blood of zombies stays for a few minutes and then fades.
- Guns have weight: they lag behind a turn, smoke, and throw out empty cartridges. A shot leaves sparks on metal, dust on
  concrete, splinters on wood and a wound on a zombie.
- No two zombies look alike, and their eyes glow in the dark.
- The picture has bloom, exposure that adapts like an eye, cold colours, film grain, and a lens that suffers with every blow.
- When a computer cannot keep up, the game draws fewer pixels instead of fewer frames.

## 0.21.0

- A plainer main menu: Play Singleplayer, Play Multiplayer, Options, Controls and Credits, as white words without boxes.
- Volume, graphics and fullscreen are under Options. The keys, mouse sensitivity and field of view are under Controls.
  The pause menu still has all settings in one place.
- Credits lists the people who contributed to the game on GitHub, and keeps itself up to date.

## 0.20.0

- The game can be played on phones and tablets, held sideways. They get their own HUD: a stick to walk, buttons for sprint,
  aim, fire, jump, roll, grenades, reload, flashlight, view, scores and pause, and a bar of weapons to tap.
- Holding the sprint button runs ahead without the stick. A tap keeps sprint on for the stick.
- A finger anywhere else looks around. Sliding off the fire button aims while shooting.
- Phones start in fullscreen where the browser allows it, which can be turned off in the settings.
- With a mouse and keyboard, nothing changes.

## 0.19.1

- Batteries for the flashlight are rarer: ordinary zombies and Bloaters leave them behind less often. Bosses still always
  drop one.
- A battery picked up now gives two cells instead of three.

## 0.19.0

- The multiplayer server only starts when someone creates a room. Opening the multiplayer menu just looks for open rooms.
- While the server starts, a log shows what is happening on AWS: the state of the machine, what has started on it, and
  whether the game answers.
- Invite links, room codes to type in and hidden rooms are gone. Every room is in the list of open rooms.
- Whoever loses the connection finds their room in the list for half a minute, even if nobody else is in it.

## 0.18.0

- The game can fill the whole screen: turn on "Play in fullscreen" in the settings. Esc pauses and leaves fullscreen, and
  Resume goes back to it.

## 0.17.0

- A new boss, the Bull, comes with wave 8 and brings half a horde. It is huge, thin and fast, with its head upside down and an
  arm on its back.
- It charges and drags whoever it catches along on its horns. Up close it stomps, which leaves everyone around it dazed for
  two seconds, unless they jump.
- It does not fit into the buildings, but rams them until everyone inside is out or dead.
- From wave 12 on, boss waves bring as many Brutes as Bulls: two of each, then four, then eight.

## 0.16.1

- Zombies no longer get stuck on the doorstep of a building, or at the corner of a ledge too high to climb.

## 0.16.0

- Fog can roll in during a game, obscuring distant views and minimap markers for a few minutes. In multiplayer, everyone
  shares the same weather.

## 0.15.0

- The blocks of flats look lived in: cream walls with brick red bands, dark grey entrances and a dark base, in place of
  the clean light grey and pink.
- Rain has left dark streaks under the roofs, plaster peels off near the ground, and there are cracks and chipped paint.
  Buildings next to each other have different stains.

## 0.14.1

- The plates for health, armor, flashlight and ammo are a quarter smaller.

## 0.14.0

- Press Left Alt while moving to roll in that direction, at a cost of 40% energy. Teammates can see the roll too.
- The body rolls in the chosen direction, and the first-person view turns with it. Guns cannot fire until the roll ends.

## 0.13.0

- The flashlight runs on a battery of ten cells. It only uses them up while it is on, and goes out with the last one: a full
  battery is about enough for one night. Turn the light off with F to save it.
- While the flashlight is on, its cells are shown in green above health and armor.
- Zombies drop batteries, a Brute always. Each gives three cells, has a green ring and shows as a green dot on the minimap.
- A new game starts with a full battery, and so does coming back from being down.
- In multiplayer the flashlight is off when a new game starts in the same room, as it already was in single player.

## 0.12.0

- The minimap shows only the slice of the map and markers within the player's forward field of view.

## 0.11.0

- The slash with the knife is one smooth sweep, from left to right. It hits a moment later than before, just as often.
- A stab with the knife takes energy, the same that sprinting uses up. A few in a row are fine; after that they get slower,
  and there is none left to run away with. Without enough energy only the slash works.
- The sniper rifle has a proper telescopic sight, with glass at both ends. It can be seen in your hands, on teammates and on
  a rifle lying on the ground, which is also a little larger.
- The sniper rifle no longer aims while it is drawn or reloaded, or while the bolt is worked after a shot. Keep the right
  button held to aim again as soon as it is ready.

## 0.10.0

- Health, armor and ammo are now large yellow figures on dark plates in the bottom corners.
- Armor is always shown, as a number instead of a bar that only appeared with a vest.
- The energy for sprinting is a bar along the foot of the health and armor plate.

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
