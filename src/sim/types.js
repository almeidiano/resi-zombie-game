export const TYPES = {
  // Slow and steady. Grabs and claws at arm's length.
  walker: { name: 'Walker', hp: 100, speed: [1.7, 2.6], scale: 1, bodyR: 0.29, headR: 0.2, radius: 0.35, score: 100, headMult: 2.4 },
  // Fragile and fast. Crouches, then pounces from several metres away.
  runner: { name: 'Leaper', hp: 65, speed: [5.0, 5.9], scale: 0.98, bodyR: 0.25, headR: 0.2, radius: 0.32, score: 150, headMult: 2.4 },
  // A walking tank. Lobs acid from range and slams the ground up close.
  bloater: { name: 'Bloater', hp: 430, speed: [1.35, 1.6], scale: 1.22, bodyR: 0.66, headR: 0.24, radius: 0.7, score: 400, headMult: 1.7, weight: 5.7 },
  // Circles out of reach, then swoops. Two pistol shots bring it down.
  flyer: { name: 'Harpy', hp: 60, speed: [4.4, 5.4], scale: 1, bodyR: 0.27, headR: 0.21, radius: 0.5, score: 200, headMult: 2.4, flies: true },
  // The boss. Throws rocks from range, and a punch that sends people flying.
  brute: { name: 'Brute', hp: 2000, speed: [3.4, 3.8], scale: 1.45, bodyR: 0.5, headR: 0.2, radius: 0.95, score: 2000, headMult: 1.5, weight: 30 },
};
// Sent as 3 bits (types) and 5 bits (states), see protocol.js.
export const TYPE_NAMES = Object.keys(TYPES);
export const STATES = ['spawn', 'chase', 'claw', 'scratch', 'crouch', 'leap', 'recover', 'vomit', 'slam', 'dead', 'poise', 'swoop', 'punch', 'throw'];

const hash = (id, salt) => {
  let h = Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

/** What makes one zombie differ from the next follows from its id, so it never has to be sent. */
export function traits(id, type) {
  const [lo, hi] = TYPES[type].speed;
  return { size: 0.94 + 0.12 * hash(id, 1), speed: lo + (hi - lo) * hash(id, 2), look: Math.floor(hash(id, 3) * 1000) };
}
