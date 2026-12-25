# Weapons and supplies

Everything that affects the rules is in `src/sim/weapons.ts`: `WEAPONS` (damage, magazine, fire rate,
spread and so on, with units in `WeaponDef`), `ORDER` and `SUPPLIES`. `src/weapons.ts` is the browser side:
input, reloading, and the gun on screen. `src/reload.ts` moves its parts and the hands.

The weapons are `pistol`, `shotgun`, `smg` and `sniper`, on keys 1 to 4. A game starts with all four, but only the
pistol has ammo. `mag` is what a magazine holds and `loaded` what is in it at the start; a `mag` of 0 could
never be reloaded.

## Shooting

1. `Weapons.fire` aims along the crosshair, then shoots from the character's eye towards that point, so
   first and third person hit the same things.
2. `castShot` traces every pellet. The spread comes from a seed, so browser and server get the same pellets.
3. `fireShot` also deals the damage. It runs in the browser in single player and in `Room.shoot` on the server.

- Headshots multiply damage by the zombie's `headMult` and give 1.5 times the score.
- Only weapons with several pellets lose damage over distance.
- Moving, jumping and holding the trigger widen the spread. Aiming narrows it.
- A weapon with `scope` is only accurate through its sight, which shows first person and zooms in (`Weapons.scoped`).
  Because of that the server accepts a shot without any spread from it.
- Online, the shooter sees tracers and blood at once, but damage and kills count only when the server says so.

## Reloading on screen

`src/reload.ts` only changes what is seen and heard, not the rules: `reload` and `rate` in `WEAPONS` set how long
a motion takes, and the ammo counts when the time is up.

- `RELOAD` has the motion of a reload (of one shell for the shotgun), `CYCLE` that of the pump or bolt after a shot.
  Their moments go from 0 to 1, so they stretch with the time in `WEAPONS`. Their `clicks` are the sounds.
- A hand is on something (`Hold`) and goes along with it, so it never lets go of a moving part. `GRIPS` says where.
- `WORK` in `src/weapons.ts` is how the gun is held up meanwhile.
- After the last shell the shotgun runs the end of its `CYCLE`, without making the player wait for it.
- In third person only the parts of the gun move, not the arms. Teammates' guns do not move.

## Ammo and drops

- `SUPPLIES` is the one place for ammo amounts: one entry per drop, plus `wave` for clearing a wave.
  Single player, the server and the messages on screen all read it.
- A drop is a medkit or ammo for **one** random weapon, each equally likely (`anyAmmo`). Clearing a wave
  gives ammo for all of them.
- `lootFrom` in `src/sim/pickups.ts` has the drop chances. Medkits get likelier when the killer is badly
  hurt. Bloaters always drop ammo. Brutes drop one of each ammo and a medkit, and more during the fight,
  see [ZOMBIES.md](ZOMBIES.md).
- `src/pickups.ts` draws each kind with its own model and ring colour.

The browser counts magazine and reserve separately. The server counts only the total per weapon
(`ServerPlayer.ammo`) and does not follow reloading.

## Grenades

Everything about them is in `GRENADE` (`src/sim/weapons.ts`), the flight and the blast in `src/sim/grenades.ts`.

- **A game starts without any.** They come from drops of common zombies and from clearing a wave, up to `max`.
  Whoever carries `max` leaves the drop on the ground. They are kept after coming back from being down.
- The blast loses strength with distance, and walls and cars give cover. It hurts zombies and whoever threw it,
  never teammates.
- Online the page only asks for a throw (`toss`). The server checks it, flies it and sets it off; the page flies
  the same grenade for the eye with `flyGrenade`, and `boom` says where it really went off.

## Ballistic vest

A vest (`VEST` in `src/sim/pickups.ts`) takes its share of every blow until it is worn out. A second one tops it
up, and whoever wears a full one leaves the next on the ground.

- Common zombies drop it now and then, Bloaters more often.
- `soak` runs wherever a player is damaged: `Player.damage` in single player, `ServerPlayer.damage` online.
- Blows without a direction, such as acid underfoot or leaving the condo, go past it.
- It is gone after a new game or after coming back from being down.
- Everyone sees it on the body: the snapshot says whether a player wears one, `hurt` how much is left.

## Adding a weapon

The type checker finds the places marked with ✓ once `WeaponKind` has the new name.

1. `src/sim/weapons.ts`: `WeaponKind`, `WEAPONS` ✓, `SUPPLIES` ✓, `ROUNDS` ✓, and the end of `ORDER`, which
   the type checker does **not** notice. `ORDER` decides the key, the HUD and what can drop.
2. `src/sim/protocol.ts`: raise `PROTOCOL`. The weapon is sent in 2 bits, and all **4** are taken: a fifth
   needs a wider field in `putFlags` and `getFlags`.
3. `src/main.ts`: the keys, `[1-4]` in the key handler. `index.html`: the list of controls.
4. `src/guns.ts`: its shape in `PARTS` ✓. `src/weapons.ts`: `HIP` ✓, `SIGHT` ✓ and `WORK` ✓.
   `src/reload.ts`: `RELOAD` ✓, `TRAVEL` ✓, `GRIPS` ✓, and `CYCLE` if it has a pump or bolt.
5. `src/pickups.ts`: the model ✓ and `RING` ✓ of its ammo.
6. `src/feed.ts`: its icon in `ICONS` ✓.
7. `src/audio.ts`: `SHOTS` ✓, `SHOT_VOLUME` ✓ and the sound in `shot` ✓ for when a recording is missing.
   Recordings are `.wav` files in `src/sons/`, found by the start of their name; note where they came from
   in `src/sons/LEIA-ME.md`.
8. `server/player.ts`: `ammo` ✓, in two places.
9. Ammo from bosses is shared among all weapons, so check that boss waves still give enough.
