export interface Point { x: number; y: number; z: number }
export type Triple = [number, number, number];

export const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Signed shortest way from angle a to angle b. */
export const angleTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const lerpAngle = (a: number, b: number, t: number) => a + angleTo(a, b) * t;

const cm = (v: number) => Math.round(v * 100) / 100;
/** A point as events carry it: a plain array, to the centimetre. */
export const xyz = (v: Point): Triple => [cm(v.x), cm(v.y), cm(v.z)];

/** Small seeded generator (mulberry32): the same seed gives the same numbers everywhere. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
