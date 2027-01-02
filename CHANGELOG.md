# Changelog

The version is in `package.json`, and the game shows it in the bottom-right corner. Until 1.0:

- the middle number goes up for something players notice, such as a new zombie, weapon or feature;
- the last number goes up for fixes and balance changes.

`PROTOCOL` in `src/sim/protocol.ts` is separate: it only goes up when old pages can no longer talk to the server.

## 0.45.0

- The barred gate at the entrance of every building can be shut and opened. It keeps the horde out for a long time: one can see and shoot through it, but nobody strikes through it.
- The stronger a zombie, the faster it breaks the gate down: a Bloater most of the ordinary ones, a Harpy least. A broken gate hangs bent and can no longer be shut, with a crash of metal.
- The Bull has a new head, and it still hangs upside down from its neck: a rotting skull of bare bone with empty sockets, a webbed jaw with rows of yellow teeth and fangs, torn hide and great cracked horns.
- The waves have a new order: walkers, then Leapers in the second, Bloaters in the third, the mission Apagão as the fourth, the Brute in the fifth, Harpies from the sixth, a normal seventh, and the Bull in the eighth. Both bosses bring half a horde.
- The Bull has more health, runs faster and charges much faster.
- The tremor of the Bull's stomp reaches twice as far, and throws up pieces of the ground, dust and cracks.
- Standing under the Bull is no longer safe: its hooves kick you out, even if you jump.
- The eyes of zombies no longer glow: at night they are hard to see without the flashlight.
- There are no more bosses after the eighth wave.
- The mission Apagão comes right after the third wave is over, whatever the time of day: the evening falls and the storm comes during that wave.
- The mission has far fewer zombies, and no longer Harpies or a Brute.
- Diógenes has much less health. He writhes and cries out when hurt.
- When he falls, you have 30 seconds to help him up. Otherwise he dies and the mission fails: the lights never come back, and half as many batteries turn up.
- While a fuse is not found, he remembers more about it every minute: the storey, then the flat, then where in it.
- When the mission succeeds, he thanks you and leaves you one more weapon, or ammunition if you have them all.
- What he says no longer runs together: there is a pause between one line and the next.

## 0.44.0

- The condo is complete: the blocks A, B and C stand on the hill behind the terrace. Their halls, flats and roofs can be entered like those of all others.
- Two ways lead up there, as in reality: the stairs of stone without a rail, and the ramp of concrete along the wall.
- On the hill are the big old water tower on its four legs, garages, parked cars, and plenty of scrub, tall grass and trees.
- The old gate of the condo, two leaves of rusty metal, stands at the end of the old road. It is locked, and nobody gets through.
- The wall now goes all the way around the hill. Zombies come from up there too, and street lamps light it at night.
- Walking down a long slope is smooth, and no longer counts as a fall.

## 0.43.0

- A new weapon, the minigun, under 7: six barrels, 200 rounds in its drum and 200 more, each as strong as one of the rifle, at about 20 a second.
- It does not fire at once. Hold the left button for two seconds while the barrels begin to turn and the crosshair closes, and let go to lose it again. The right button turns them without a shot, and the left one then fires right away.
- Whoever carries it walks and runs more slowly, and slower still while the barrels turn.
- It hardly ever turns up: most games end without anyone finding it.

## 0.42.0

- Which flats are locked is drawn anew in every game, in every block: one to three on each storey are open. Locked ones have a grille in front of the door, and they are real flats now, with their rooms behind the windows. So one no longer tells from outside which flats are open.
- Both bedrooms and the bathroom of every flat have doors. They open and shut with E, stop looks and shots, and zombies beat them down.
- Someone inside a flat can always open its front door, and it stays unlocked.
- The only roof over the entrance is the one right above the gate, as in reality: the recess at the front is open to the sky from there up. Whoever falls onto it from the roof cannot stay there for long.
- Players jump lower, about one metre instead of one and a half. Cars can still be climbed, over the bonnet.

## 0.41.0

- The flats have the plan of the real ones: a living room that goes through to the outer wall, a corridor, a kitchen, two bedrooms of the same size and a bathroom at the end, with the windows where they really are. Colours, floors and furniture still differ from flat to flat.
- The entrance of every block is as in reality: a wider and deeper recess in the white of the front, a wider gate at the top of a few steps, and the windows of kitchens and bathrooms with their bars on both sides.
- The power transformer stands beside every entrance, on the right of whoever walks in.
- The doors of neighbouring flats are right beside each other, and doors inside the flats lie against the wall instead of standing in the way.
- Blocks that stand in a row are a little further apart sideways. Zombies also get into the recess at the back of a block.

## 0.40.0

- Windows and gates are no longer black from far away: one sees the rooms of the flats that can be entered, with their colours, doors and furniture, and the halls with their stairs. This goes for all graphics, very low included.
- The windows of the locked flats stay dark or have their curtains drawn, so one can tell from outside which flats can be entered.

## 0.39.0

- In a room, whoever runs out of health is knocked out for 40 seconds instead of being out at once: zombies leave them alone and nothing hurts them, but they can only crawl, slowly.
- Friends help each other up: hold E beside someone who is knocked out for five seconds. One kneels down and presses on their chest, and they get back on their feet with some health and all their weapons.
- The countdown waits while a friend helps. Whoever lets go has to begin again. When nobody comes in time, they return after the wave, as before.
- The list of players and the minimap show who needs help.

## 0.38.1

- The blocks have the letters of the real condo, D to Z. The fuses of the mission Apagão are in Bloco V, next to the sports court, which used to be called Bloco 3.
- Flat numbers begin with 001 instead of 101: 001 to 004 on the ground floor, 101 to 104 on the first floor, and so on up to 304.

## 0.38.0

- In a room, everyone sees the flashlights of the others: the lamp on the chest, its beam in the dark, and the light it throws on the ground, walls and zombies.
- Players who come back after being down, or begin another game, no longer hold their guns backwards and upside down in third person and in rooms.

## 0.37.0

- The whole condo is new: built from photos instead of the old scan from the air, without its molten walls and trees. The car park of
  paving stones, the terrace with its wall of stones, ramps and stairs, gardens, round trees, parked cars, posts and cables. Walls, houses, woods and mist close it off.
- The game loads much faster, as there is no map to download any more.
- Every block looks different: awnings, air conditioners, bars and flower pots on the outside, and other plants, bicycles, pictures and
  boxes in every hall.
- All halls are open, and in every block two flats on each floor can be entered, with rooms a little larger than before and furniture, colours and
  decoration of their own. The other two are locked.
- Doors: E opens and shuts them. Zombies beat them down after a while.
- One can look out of the windows of a flat, also while it rains.
- The steel stairs outside the blocks are gone: the only way up to a roof is inside. The way down is over the walls, from one air conditioner,
  slab or awning to the next, which is different on every block and begins where the parapet has yellow paint. None of them holds anyone for long.
- The stairs from the car park to the terrace are walked up without having to jump at the top.
- Shadows have softer edges and no longer tremble while the sun moves or one walks, the pattern of a door stays in place while it opens, and very low graphics show the stones of the car park.
- The trail of a bullet stays at the muzzle of the gun, also while one runs.
- New sounds for shots in the head, for the knife going in, for a hard fall and for a wave that is won. What Diógenes says is typed out letter by letter, to the keys of a typewriter.
- Zombies also come for whoever stays on the upper storeys of a block, during the search for the fuses as well, and no longer fall off the side of the stairs to the terrace.
- "Explorar o mapa" in the menu: walk around the condo by day or by night, without zombies, waves and weapons.
- Low graphics are quicker than before, and the game no longer stutters at the first explosion or puddle of acid.
- The highest graphics have finer, more realistic textures: sand with pebbles, hewn paving stones with moss, rough plaster that chips off, bark and leaves.

## 0.36.0

- The first mission, Apagão: rain sets in during the wave before the first night, then lightning strikes the generator before everyone's eyes and the condo goes dark. Meet Diógenes at the entrance,
  bring him to the sports court, find three fuses in the flats of Bloco 3, and hold off a big wave while he repairs it. The reward is
  an SMG with 64 rounds and points. It works alone and in a room.
- Zombies climb over the low wall of the sports court, each in its own way, or take its gaps. Nobody walks through it any more.
- All street lamps and floodlights are on from dusk, in the rain too, and light shines in some windows of blocks and houses, with curtains or a television here and there, until lightning strikes the generator.
- Rain clouds no longer appear all at once: they move in from one side of the sky before the first drops, and leave after the last ones.
- The white crosshair disappears while aiming with the sights of a gun.
- The condo has a sound of its own: cicadas by day, and at night howling wind and iron clanking far away.
- The music gets quieter while Diógenes speaks.
- Later the power fails now and then at night, until it comes back or someone presses the button of the generator.
- Flats can be entered for the first time, with living room, bedrooms, kitchen and bathroom, and drawers and cupboards to search. E uses things.
- The stairs of all blocks lead on to the roof, and steel stairs lead there from outside.
- Zombies slowly climb the walls to whoever is up there. The Bull does not.
- Falling from high up hurts. From a roof it nearly kills.
- Staying on a roof in the rain attracts lightning. The air crackles before it strikes.

## 0.35.0

- It rains on very low graphics as well: many tiny blue drops that fall straight down, from a cloudy sky.
- The pictures of the weapons at the bottom of the screen are larger, so that they are easier to tell apart.

## 0.34.0

- Supplies lie around on the map, now and then even a gun: on the ground and in the halls, never on roofs, cars or trees. They stay
  until everyone is far away, and others turn up.
- Zombies leave something behind half as often. What bosses shake loose is as before, except for their guns.
- Fog is much rarer, and lasts from one to two and a half minutes.
- Harpies first turn up in wave 5, when they are announced, and no longer in wave 4.
- The minimap only shows zombies and supplies that are in sight: none behind walls or cars.
- The right button aims the pistol and the SMG again, as it does with the rifle and sniper.
- X turns bursts on or off with the pistol, and launches a grenade with the SMG. On a touch screen it is a button beside the aim button.
- The weapons are always at the bottom of the screen, one slot for each with its number key, a padlock until it is found, and the
  rounds left for it. The one in hand is lit. The mouse wheel changes weapon.
- In each game a different third of the street lamps work, a third blink out for a few seconds at a time, and the rest stay dark. Some broken ones spark.

## 0.33.0

- Zombies move in a new way. Walkers have four walks of their own, some of them with spasms. Leapers run on all fours, Bloaters
  sway with their belly, Harpies move like nervous birds, and all of them claw their way out of the ground.
- The Brute moves like a gorilla, beats its chest from afar, and also strikes with both fists. The Bull gallops, and cracks its neck
  before it charges.
- Movements can be heard: claws, wings, the steps of a Brute, a real gallop, cracking bones, a stone torn out of the ground. Both
  bosses have new roars.
- Every title on the screen has a sound of its own: a wave that starts or is won, a boss, the fog, falling, and hiding from a Bull.
- A headshot cracks, a moment after the shot so that it can be heard.
- The game is as fast as before with 50 zombies, and faster on very low graphics.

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
