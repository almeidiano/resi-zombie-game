import { HAT, HAT_KINDS, type HatKind } from './hats.ts';
import type { Point } from './util.ts';

export type ZombieType = 'walker' | 'runner' | 'bloater' | 'flyer' | 'brute' | 'bull';

export interface ZombieDef {
  /** What players read. */
  name: string;
  plural: string;
  hp: number;
  /** Slowest and fastest of its kind, in metres per second. */
  speed: [number, number];
  scale: number;
  bodyR: number;
  headR: number;
  /** Room it takes up in a crowd. */
  radius: number;
  score: number;
  headMult: number;
  /** How likely it is to leave a gun behind that someone still lacks: the stronger, the likelier. */
  arms: number;
  /** How hard it is to push around; 1 when left out. */
  weight?: number;
  flies?: boolean;
  /** Has a health bar at the top of the screen, is not slowed or pushed by shots, and leaves supplies behind on the way. */
  boss?: boolean;
  /** Never wears a hat, because its head hangs upside down. */
  hatless?: boolean;
}

export const TYPES: Record<ZombieType, ZombieDef> = {
  // Slow and steady. Grabs and claws at arm's length.
  walker: { name: 'Andarilho', plural: 'Andarilhos', hp: 100, speed: [1.7, 2.6], scale: 1, bodyR: 0.29, headR: 0.2, radius: 0.35, score: 100, headMult: 2.4, arms: 0.015 },
  // Fragile and fast. Crouches, then pounces from several metres away.
  runner: { name: 'Saltador', plural: 'Saltadores', hp: 65, speed: [5.0, 5.9], scale: 0.98, bodyR: 0.25, headR: 0.2, radius: 0.32, score: 150, headMult: 2.4, arms: 0.025 },
  // A walking tank. Lobs acid from range and slams the ground up close.
  bloater: { name: 'Inchado', plural: 'Inchados', hp: 430, speed: [1.35, 1.6], scale: 1.22, bodyR: 0.66, headR: 0.24, radius: 0.7, score: 400, headMult: 1.7, arms: 0.1, weight: 5.7 },
  // Circles out of reach, then swoops. Two pistol shots bring it down.
  flyer: { name: 'Harpia', plural: 'Harpias', hp: 60, speed: [4.4, 5.4], scale: 1, bodyR: 0.27, headR: 0.21, radius: 0.5, score: 200, headMult: 2.4, arms: 0.04, flies: true },
  // A boss. Throws rocks from range, and a punch that sends people flying.
  brute: { name: 'Brutamontes', plural: 'Brutamontes', hp: 3000, speed: [3.4, 3.8], scale: 1.45, bodyR: 0.5, headR: 0.2, radius: 0.95, score: 2000, headMult: 1.5, arms: 0.5, weight: 30, boss: true },
  // A boss three times the size of a bull. Charges, stomps, and brings buildings down on those who hide in them.
  bull: { name: 'Touro', plural: 'Touros', hp: 2700, speed: [6.3, 6.7], scale: 3, bodyR: 0.23, headR: 0.15, radius: 1.5, score: 2500, headMult: 1.5, arms: 0.55, weight: 60, boss: true, hatless: true },
};
// Sent as 3 bits (types) and 5 bits (states), see protocol.ts.
export const TYPE_NAMES = Object.keys(TYPES) as ZombieType[];
export const STATES = ['spawn', 'chase', 'claw', 'scratch', 'crouch', 'leap', 'recover', 'vomit', 'slam', 'dead', 'poise', 'swoop', 'punch', 'throw', 'brace', 'charge', 'stomp'] as const;
export type ZombieAction = (typeof STATES)[number];

/** Everything a zombie's pose follows from. */
export interface ZombiePose {
  id: number;
  type: ZombieType;
  state: ZombieAction;
  /** Seconds in this state. */
  t: number;
  pos: Point;
  yaw: number;
  gait: number;
  phase: number;
  climb: boolean;
  /** Which way it falls: 1 forward, -1 backward. */
  fall: number;
  size: number;
  speed: number;
}
/** A zombie as it is drawn and sent. */
export interface ZombieState extends ZombiePose {
  /** Share of its health left. */
  health: number;
  look: number;
  hat: HatKind | null;
}

const hash = (id: number, salt: number) => {
  let h = Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** What makes one zombie differ from the next follows from its id, so it never has to be sent. */
export function traits(id: number, type: ZombieType) {
  const { speed: [lo, hi], hatless } = TYPES[type];
  const hat = !hatless && hash(id, 4) < HAT.worn ? HAT_KINDS[Math.floor(hash(id, 5) * HAT_KINDS.length)] : null;
  return { size: 0.94 + 0.12 * hash(id, 1), speed: lo + (hi - lo) * hash(id, 2), look: Math.floor(hash(id, 3) * 1000), hat };
}
