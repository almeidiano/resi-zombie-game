import { HAT, hatIn, isHatDrop, type HatDrop } from './hats.ts';
import type { Host, HostPlayer } from './host.ts';
import { xyz, type Point } from './util.ts';
import { FOUND, GRENADE, GUNS, SECONDARY, gunIn, isGunDrop, isSecondary, secondaryOf, type GunDrop, type PickupKind } from './weapons.ts';
import type { Zombie } from './zombies.ts';

/** gain: per vest; max: the most a player can wear; share: how much of a blow it takes until it is worn out. */
export const VEST = { gain: 50, max: 100, share: 0.6 };
/** Lets a player's vest take its part of a blow; returns what is left for the body. */
export function soak(p: { armor: number }, amount: number) {
  const held = Math.min(p.armor, amount * VEST.share);
  p.armor -= held;
  return amount - held;
}

/** The flashlight's battery. cells: the most it holds, and what everyone starts with; lasts: seconds of light in one cell; drop: cells per drop. */
export const BATTERY = { cells: 10, lasts: 12, drop: 2 };
/** How many cells still have something in them, as the HUD shows them. */
export const cellsLeft = (p: { battery: number }) => Math.ceil(p.battery);
/** What is in the battery with a drop added. */
export const charge = (p: { battery: number }) => Math.min(BATTERY.cells, p.battery + BATTERY.drop);

/** Seconds a drop stays on the ground. Guns and hats are rare, so there is more time to get to them. */
export const lifeOf = (kind: PickupKind) => (isGunDrop(kind) || isHatDrop(kind) ? 60 : 32);
const pick = <T>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

/** Whether a player has any use for a drop. If not, it stays where it is, perhaps for someone else. */
function wants(p: HostPlayer, kind: PickupKind) {
  if (kind === 'med') return p.hp < p.maxHp;
  if (kind === 'grenade') return p.grenades < GRENADE.max;
  if (isSecondary(kind)) return p.secondary[kind] < SECONDARY[kind].max && p.guns.some((g) => secondaryOf(g) === kind);
  if (kind === 'vest') return p.armor < VEST.max;
  if (kind === 'battery') return cellsLeft(p) < BATTERY.cells; // not for the first moments of light
  if (isHatDrop(kind)) return !p.hats.includes(hatIn(kind));
  return isGunDrop(kind) ? !p.guns.includes(gunIn(kind)) : p.guns.includes(kind);
}

/** Something on the ground: a medkit, a grenade, a vest, a battery, a hat, a gun, or ammunition for one of its triggers. `t` is its age in seconds. */
export interface Drop extends Point { id: number; kind: PickupKind; t: number }

export class Pickups {
  host: Host;
  list: Drop[] = [];
  nextId = 0;

  constructor(host: Host) { this.host = host; }

  /**
   * @param y indoors, a height on the storey that is meant
   * @param from the zombie that wore it, if it is a hat
   */
  drop(kind: PickupKind, x: number, z: number, y?: number, from?: Zombie) {
    const p: Drop = { id: ++this.nextId, kind, x, y: this.host.world.nav.heightAt(x, z, y), z, t: 0 };
    this.list.push(p);
    this.host.emit({ e: 'drop', id: p.id, k: kind, p: xyz(p), ...(from && { z: from.id }) });
  }

  /** Ammunition for a gun that someone has; the more people have it, the likelier. */
  anyAmmo() { return pick(this.host.players.flatMap((p) => p.guns)) ?? 'pistol'; }

  /** A round for the second trigger of a gun that someone has, if there is such a gun. */
  anySecondary() { return pick(this.host.players.flatMap((p) => p.guns.map(secondaryOf).filter((k) => k !== null))); }

  /** A gun that someone still lacks and that is not already waiting on the ground, if there is one. */
  anyGun(): GunDrop | undefined {
    const lacking = this.host.players.flatMap((p) => FOUND.filter((k) => !p.guns.includes(k)));
    for (const { kind } of this.list) if (isGunDrop(kind) && lacking.includes(gunIn(kind))) lacking.splice(lacking.indexOf(gunIn(kind)), 1);
    const gun = pick(lacking);
    return gun && `gun-${gun}`;
  }

  /** The hat of a dead zombie, if it falls off. Without anyone who lacks it, it stays on. */
  hatOf({ hat }: Zombie): HatDrop | undefined {
    if (hat && Math.random() < HAT.drops && this.host.players.some((p) => !p.hats.includes(hat))) return `hat-${hat}`;
  }

  /** What a dead zombie leaves behind; a badly hurt killer is more likely to get a medkit. */
  lootFrom(zombie: Zombie, killer: { hp: number }) {
    const { nav } = this.host.world;
    let { x, y, z } = zombie.pos;
    const c = zombie.def.flies ? nav.nearestOpen(x, z, 40, false, y) : -1; // it may have died over a roof
    if (c >= 0 && c !== nav.index(x, z, y)) { x = nav.cellX(c); z = nav.cellZ(c); y = nav.ground[c]; }
    const beside = (kind: PickupKind, dx: number) => {
      const n = this.#indoors(zombie.pos, dx, 0);
      if (n >= 0) this.drop(kind, nav.cellX(n), nav.cellZ(n), y); else this.drop(kind, x + dx, z, y);
    };
    const low = killer.hp < 45, roll = Math.random();
    const gun = Math.random() < zombie.def.arms ? this.anyGun() : undefined, hat = this.hatOf(zombie);
    if (hat) { const n = this.#around({ x, y, z }, 0, 1); if (n >= 0) this.drop(hat, nav.cellX(n), nav.cellZ(n), nav.ground[n], zombie); } // besides whatever else there is
    if (zombie.def.boss) this.scatter(zombie, [...GUNS.filter((k) => this.host.players.some((p) => p.guns.includes(k))), 'med', 'battery', ...(gun ? [gun] : [])]);
    else if (zombie.type === 'bloater') { this.drop(gun ?? this.anyAmmo(), x, z, y); if (low) beside('med', 1); if (roll < 0.35) beside('vest', -1); else if (roll < 0.5) beside('battery', -1); }
    else if (gun) this.drop(gun, x, z, y);
    else if (roll < (low ? 0.16 : 0.07)) this.drop('med', x, z, y);
    else if (roll < 0.3) this.drop(this.anyAmmo(), x, z, y);
    else if (roll < 0.36) this.drop('grenade', x, z, y);
    else if (roll < 0.44) this.drop('vest', x, z, y);
    else if (roll < 0.52) { const round = this.anySecondary(); if (round) this.drop(round, x, z, y); }
    else if (roll < 0.55) this.drop('battery', x, z, y);
  }

  /** Where something ends up that falls beside a zombie in the building: not behind a wall. -1 outdoors. */
  #indoors({ x, y, z }: Point, dx: number, dz: number) {
    const { nav } = this.host.world;
    if (!nav.indoors(nav.index(x, z, y))) return -1;
    for (let k = 1; k > 0; k -= 0.1) {
      const c = nav.index(x + dx * k, z + dz * k, y);
      if (nav.indoors(c) && nav.playable(c) && Math.abs(nav.ground[c] - y) < 2) return c;
    }
    return nav.nearestOpen(x, z, 4, false, y);
  }

  /** The cell nearest to a spot beside a zombie from where people can reach it, or -1. */
  #around(at: Point, dx: number, dz: number) {
    const c = this.#indoors(at, dx, dz);
    return c < 0 ? this.host.world.nav.nearestOpen(at.x + dx, at.z + dz, 40, false, at.y) : c;
  }

  /** Things shaken loose from a boss, landing around it where they can be reached. */
  scatter(zombie: Zombie, kinds: PickupKind[]) {
    const { nav } = this.host.world, turn = Math.random() * 6.28;
    kinds.forEach((kind, i) => {
      const a = turn + (i / Math.min(kinds.length, 8)) * 6.28, r = 2.2 + Math.floor(i / 8); // rings of eight
      const c = this.#around(zombie.pos, Math.cos(a) * r, Math.sin(a) * r);
      if (c >= 0) this.drop(kind, nav.cellX(c), nav.cellZ(c), nav.ground[c]);
    });
  }

  update(dt: number) {
    this.list = this.list.filter((p) => {
      p.t += dt;
      const who = this.host.players.find((q) => q.alive && Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < 1.15 && Math.abs(q.pos.y - p.y) < 1.8 && wants(q, p.kind));
      if (who) who.collect(p.kind);
      if (!who && p.t < lifeOf(p.kind)) return true;
      this.host.emit({ e: 'gone', id: p.id });
      return false;
    });
  }

  clear() { this.list = []; }
}
