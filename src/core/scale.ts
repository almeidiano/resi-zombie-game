/**
 * Character size relative to the condo GLB (kept at Blender/export scale).
 *
 * The map used to be auto-shrunk to ~70 units, which made ~1.8-tall humanoids
 * look giant next to doors and paths. The GLB is no longer downscaled.
 *
 * If people still look slightly off vs doors, tweak only this number:
 *   < 1  → smaller characters
 *   > 1  → larger characters
 */
export const CHARACTER_SCALE = 0.05;

/** Approximate unscaled humanoid height in mesh units (before CHARACTER_SCALE). */
export const HUMANOID_BASE_HEIGHT = 1.8;

export const CHARACTER_HEIGHT = HUMANOID_BASE_HEIGHT * CHARACTER_SCALE;
export const CHARACTER_RADIUS = 0.35 * CHARACTER_SCALE;

/** Scale movement so smaller characters do not feel sluggish. */
export const MOVE_SPEED_SCALE = Math.max(0.55, CHARACTER_SCALE * 1.15);
