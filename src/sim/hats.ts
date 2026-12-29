/** What some zombies wear on their heads, and players after them. Only for the looks: a hat protects nobody. */
export type HatKind = 'pan' | 'cone' | 'helmet';
/** One of them lying on the ground. */
export type HatDrop = `hat-${HatKind}`;

/** What players read. */
export const HATS: Record<HatKind, string> = { pan: 'Panela', cone: 'Cone de trânsito', helmet: 'Capacete de futebol americano' };
/** Sent as their place in this list, see protocol.ts: new ones go at the end. */
export const HAT_KINDS = Object.keys(HATS) as HatKind[];
/** worn: share of the zombies that wear one; drops: how likely it is to fall off when its zombie is killed. */
export const HAT = { worn: 0.3, drops: 0.35 };

export const isHatDrop = (kind: string): kind is HatDrop => kind.startsWith('hat-');
export const hatIn = (kind: HatDrop) => kind.slice(4) as HatKind;

/** The next thing to wear out of those a player has: each in turn, then none. */
export const nextHat = (hat: HatKind | null, hats: readonly HatKind[]): HatKind | null => hats[hat ? hats.indexOf(hat) + 1 : 0] ?? null;
