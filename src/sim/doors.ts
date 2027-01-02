import { PLAN, SITES, floorOf, frontDoor, placeOf } from './building.ts';
import type { Collision } from './collision.ts';
import { DOOR, FLATS, FLAT_SITE, INNER, PER_STOREY, buildingOf, doorOf, flatAt, homeOf, inFlat, gateOf, innerDoor, isGate, isInner, storeyOf } from './flats.ts';
import type { Host, HostPlayer } from './host.ts';
import type { ZombieType } from './types.ts';
import { seeded, type Point, type Triple } from './util.ts';

// The doors of the flats: the front doors, and inside those of the bedrooms and of the bathroom. E opens and shuts them, and the
// horde beats down the ones that are in its way. The gate of each entrance is one too: of steel, open when a game begins, and
// shot through between its bars. Some front doors are locked, other ones in every game. How each of them is stands
// in Collision.doors and Collision.locked, where whoever looks for a way or shoots needs it; here is what changes it.

/** What a door can be. A broken one stays open for the rest of the game. */
export const SHUT = 0, OPEN = 1, BROKEN = 2;
export type DoorState = typeof SHUT | typeof OPEN | typeof BROKEN;
/** hp, inner, gate: what it takes to beat down a front door, one inside a flat, and the gate of an entrance; reach: how close one has to be to its middle to use it; blow: what each kind does to it. */
export const DOORS: { hp: number; inner: number; gate: number; reach: number; blow: Record<ZombieType, number> } = {
  hp: 190, inner: 80, gate: 900, reach: 1.7, blow: { walker: 12, runner: 8, bloater: 34, flyer: 7, brute: 70, bull: 0 },
};
/**
 * How many of the four flats on a storey are not locked: one of these numbers is drawn for every storey of every building in each game, and then
 * which flats they are. In the building of the mission it is always `mission`, as the fuses are in three of them.
 */
export const UNLOCKED = { each: [1, 2, 2, 3], mission: 2 };

/** All that are not shut, and those that were locked and no longer are. */
export type DoorList = [door: number, state: DoorState][];

/** The locks of a game: 1 for each front door that is locked. Always the same ones for the same number. */
export function drawLocks(lots: number): Uint8Array {
  const random = seeded(lots), locked = new Uint8Array(SITES.length * FLATS).fill(1);
  for (let first = 0; first < locked.length; first += PER_STOREY) {
    const some = random(), flats = [0, 1, 2, 3], n = buildingOf(first) === FLAT_SITE ? UNLOCKED.mission : UNLOCKED.each[Math.floor(some * UNLOCKED.each.length)];
    for (let i = 0; i < n; i++) locked[first + flats.splice(Math.floor(random() * flats.length), 1)[0]] = 0;
  }
  return locked;
}

const middles = new Map<number, Triple>();
/** The middle of a door, on the floor. */
export function middleOf(door: number): Triple {
  let at = middles.get(door);
  if (!at) { const { u, v } = placeOf(door); middles.set(door, (at = isInner(door) || isGate(door) ? SITES[buildingOf(door)].toWorld(u, floorOf(storeyOf(homeOf(door))), v) : frontDoor(door))); }
  return at;
}

/** The doors close enough to be used from here: in the hall the front doors and the gate, in a flat its own ones, and from the street a gate. */
function around(world: Collision, p: Point, slack: number): { door: number; x: number; z: number; far: number }[] {
  const c = world.nav.index(p.x, p.z, p.y), near = (doors: number[]) => doors.filter((d) => world.doors[d] !== BROKEN).map((door) => { const [x, , z] = middleOf(door), dx = x - p.x, dz = z - p.z; return { door, x: dx, z: dz, far: Math.hypot(dx, dz) }; })
    .filter(({ door, far }) => far < DOORS.reach * slack && Math.abs(middleOf(door)[1] - p.y) < 1.2);
  if (!world.nav.indoors(c)) return near(SITES.map((_, k) => gateOf(k)));
  const { home } = world.nav.houseOf(c), S = SITES[home], k = Math.round((p.y - S.y - PLAN.ground) / PLAN.storey), [u, v] = S.toLocal(p.x, p.z);
  if (k < 0 || k >= PLAN.storeys) return [];
  const first = doorOf(home, k * PER_STOREY), mine = first + flatAt(u, v), list = inFlat(u, v) ? [mine, ...Array.from({ length: INNER }, (_, n) => innerDoor(mine, n))] : [0, 1, 2, 3].map((f) => first + f);
  if (!k && !inFlat(u, v)) list.push(gateOf(home));
  return near(list);
}

/** The door that E is for, if there is one. Of two it is the one that somebody who looks this way means. It may be locked. */
export function doorFor(world: Collision, p: Point, yaw?: number): number {
  let best = -1, least = Infinity;
  for (const { door, x, z, far } of around(world, p, 1)) {
    const ahead = yaw === undefined || far < 0.01 ? 0 : (-Math.sin(yaw) * x - Math.cos(yaw) * z) / far, score = far * (1.6 - ahead);
    if (score < least) { least = score; best = door; }
  }
  return best;
}
/** Is a door locked for somebody here? From inside the flat it can always be opened. */
export function lockedFor(world: Collision, door: number, { x, z }: Point) { return !!world.locked[door] && !inFlat(...SITES[buildingOf(door)].toLocal(x, z)); }

export class Doors {
  host: Host;
  hp = new Map<number, number>();
  /** What the locks of this game were drawn from, and those that somebody has opened since. */
  lots = 0;
  #undone = new Set<number>();
  /** Changed in a way that everyone has to hear of. */
  dirty = true;
  /** The flats with someone in them. */
  #lived = new Set<number>();

  constructor(host: Host) { this.host = host; this.#lock(); }

  clear() {
    this.hp.clear();
    this.#lived.clear();
    this.host.world.resetDoors();
    this.#lock();
    this.dirty = true;
  }

  #lock() {
    this.lots = Math.floor(Math.random() * 2 ** 31);
    this.#undone.clear();
    this.host.world.locked.set(drawLocks(this.lots));
  }

  /** What has to be told to someone who joins. */
  get list(): DoorList { return [...this.host.world.doors].flatMap((state, door): DoorList => (state || this.#undone.has(door) ? [[door, state as DoorState]] : [])); }

  #set(door: number, state: DoorState) {
    const { world } = this.host;
    world.setDoor(door, state);
    if (world.locked[door]) { world.locked[door] = 0; this.#undone.add(door); }
    this.dirty = true;
    this.host.emit({ e: 'door', n: door, s: state, p: middleOf(door) });
  }

  /** Is someone standing where the leaf has to go? */
  #inTheWay(door: number) {
    const { toLocal } = SITES[buildingOf(door)], y = middleOf(door)[1], at = placeOf(door);
    const there = ({ x, y: h, z }: Point) => { if (Math.abs(h - y) > 1.5) return false; const [u, v] = toLocal(x, z), [off, side] = at.across ? [v - at.v, u - at.u] : [u - at.u, v - at.v]; return Math.abs(off) < 0.5 && Math.abs(side) < (isGate(door) ? PLAN.gate.half : DOOR.half) + 0.15; };
    return this.host.players.some((p) => p.alive && there(p.pos)) || this.host.horde.list.some((z) => z.alive && there(z.pos));
  }

  /** Opens or shuts a door for a player. @param door the one that is meant  @param slack how much further away it may be  @returns whether it did */
  use(p: HostPlayer, slack = 1, door = doorFor(this.host.world, p.pos)) {
    const { world } = this.host;
    if (!p.alive || !around(world, p.pos, slack).some((d) => d.door === door) || lockedFor(world, door, p.pos)) return false;
    const open = world.doors[door] === OPEN;
    if (open && this.#inTheWay(door)) return false;
    this.#set(door, open ? SHUT : OPEN);
    return true;
  }

  /** A blow of the horde. */
  hit(door: number, by: ZombieType) {
    if (this.host.world.doors[door] !== SHUT) return;
    const full = isGate(door) ? DOORS.gate : isInner(door) ? DOORS.inner : DOORS.hp, left = (this.hp.get(door) ?? full) - DOORS.blow[by];
    this.hp.set(door, left);
    if (left > 0) this.host.emit({ e: 'bang', n: door, p: middleOf(door), d: 1 - left / full });
    else this.#set(door, BROKEN);
  }

  /**
   * Works out the way to some places for everyone who walks. Flats with nobody in them are left out: there are so many that
   * they would take most of the time.
   */
  lead(targets: Point[], reach?: number) {
    const { world: { nav }, horde, players } = this.host, lived = new Set<number>();
    const see = ({ x, y, z }: Point) => { const f = nav.flatOf(nav.index(x, z, y)); if (f >= 0) lived.add(f); };
    targets.forEach(see);
    for (const p of players) see(p.pos);
    for (const z of horde.list) if (z.alive) see(z.pos);
    for (const f of this.#lived) if (!lived.has(f)) nav.setLived(f, false);
    for (const f of lived) if (!this.#lived.has(f)) nav.setLived(f, true);
    this.#lived = lived;
    nav.updateField(targets, reach);
  }
}
