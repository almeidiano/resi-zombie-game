import type { Host } from './host.ts';
import { xyz, type Point } from './util.ts';
import { GRENADE, ORDER, type PickupKind } from './weapons.ts';
import type { Zombie } from './zombies.ts';

/** gain: per vest; max: the most a player can wear; share: how much of a blow it takes until it is worn out. */
export const VEST = { gain: 50, max: 100, share: 0.6 };
/** Lets a player's vest take its part of a blow; returns what is left for the body. */
export function soak(p: { armor: number }, amount: number) {
  const held = Math.min(p.armor, amount * VEST.share);
  p.armor -= held;
  return amount - held;
}

/** The flashlight's battery, counted from 0 to 1. life: seconds of light in a full one; bars: how many the HUD shows; gain: per drop. */
export const BATTERY = { life: 120, bars: 3, gain: 1 / 3 };

const LIFE = 32; // seconds a drop stays on the ground
export const anyAmmo = () => ORDER[Math.floor(Math.random() * ORDER.length)];

/** Something on the ground: a medkit, a grenade, a vest, a battery, or ammunition for a weapon. `t` is its age in seconds. */
export interface Drop extends Point { id: number; kind: PickupKind; t: number }

export class Pickups {
  host: Host;
  list: Drop[] = [];
  nextId = 0;

  constructor(host: Host) { this.host = host; }

  drop(kind: PickupKind, x: number, z: number) {
    const p: Drop = { id: ++this.nextId, kind, x, y: this.host.world.nav.heightAt(x, z), z, t: 0 };
    this.list.push(p);
    this.host.emit({ e: 'drop', id: p.id, k: kind, p: xyz(p) });
  }

  /** What a dead zombie leaves behind; a badly hurt killer is more likely to get a medkit. */
  lootFrom(zombie: Zombie, killer: { hp: number }) {
    const { nav } = this.host.world;
    let { x, z } = zombie.pos;
    const c = zombie.def.flies ? nav.nearestOpen(x, z, 40) : -1; // it may have died over a roof
    if (c >= 0 && c !== nav.index(x, z)) { x = nav.cellX(c); z = nav.cellZ(c); }
    const low = killer.hp < 45, roll = Math.random();
    if (zombie.type === 'brute') this.scatter(zombie, [...ORDER, 'med', 'battery']);
    else if (zombie.type === 'bloater') { this.drop(anyAmmo(), x, z); if (low) this.drop('med', x + 1, z); if (roll < 0.35) this.drop('vest', x - 1, z); }
    else if (roll < (low ? 0.16 : 0.07)) this.drop('med', x, z);
    else if (roll < 0.3) this.drop(anyAmmo(), x, z);
    else if (roll < 0.36) this.drop('grenade', x, z);
    else if (roll < 0.44) this.drop('vest', x, z);
    else if (roll < 0.52) this.drop('battery', x, z);
  }

  /** Things shaken loose from a boss, landing around it where they can be reached. */
  scatter(zombie: Zombie, kinds: PickupKind[]) {
    const { nav } = this.host.world, turn = Math.random() * 6.28;
    kinds.forEach((kind, i) => {
      const a = turn + (i / Math.min(kinds.length, 8)) * 6.28, r = 2.2 + Math.floor(i / 8); // rings of eight
      const c = nav.nearestOpen(zombie.pos.x + Math.cos(a) * r, zombie.pos.z + Math.sin(a) * r, 40);
      if (c >= 0) this.drop(kind, nav.cellX(c), nav.cellZ(c));
    });
  }

  update(dt: number) {
    this.list = this.list.filter((p) => {
      p.t += dt;
      const who = this.host.players.find((q) => q.alive && Math.hypot(q.pos.x - p.x, q.pos.z - p.z) < 1.15
        && Math.abs(q.pos.y - p.y) < 1.8 && !(p.kind === 'med' && q.hp >= q.maxHp) && !(p.kind === 'grenade' && q.grenades >= GRENADE.max) && !(p.kind === 'vest' && q.armor >= VEST.max)
        && !(p.kind === 'battery' && q.battery >= 1));
      if (who) who.collect(p.kind);
      if (!who && p.t < LIFE) return true;
      this.host.emit({ e: 'gone', id: p.id });
      return false;
    });
  }

  clear() { this.list = []; }
}
