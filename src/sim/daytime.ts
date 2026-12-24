/**
 * Minutes each part of the day lasts, in the order they follow each other; then it starts over.
 * 0 leaves a part out: with only one part left, it is always that time of day.
 */
export const MINUTES = { day: 2, sunset: 1.5, night: 2, dawn: 1.5 };
export type DayPart = keyof typeof MINUTES;
/** A part of the day, and how much of it is over, from 0 to 1. */
export interface DayMoment { part: DayPart; share: number }
/** What a game begins with: 'day' or 'night', or in the middle of the colours with 'sunset' or 'dawn'. */
export const START: DayPart = 'day';

export const PARTS = Object.keys(MINUTES) as DayPart[];

/** The time of day after so many seconds of a game. */
export function dayPart(seconds: number, minutes: Record<DayPart, number> = MINUTES, start: DayPart = START): DayMoment {
  const first = PARTS.indexOf(start), order = [...PARTS.slice(first), ...PARTS.slice(0, first)];
  let left = (seconds / 60) % order.reduce((sum, p) => sum + minutes[p], 0);
  for (const part of order) {
    if (left < minutes[part]) return { part, share: left / minutes[part] };
    left -= minutes[part];
  }
  return { part: start, share: 0 }; // every part is 0 minutes long
}
