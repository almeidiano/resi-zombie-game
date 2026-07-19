export type WeaponId = 'pistol' | 'shotgun' | 'smg';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  /** Damage per pellet / bullet. */
  damage: number;
  /** Seconds between shots. */
  fireRate: number;
  magSize: number;
  /** Infinite reserve for arcade feel. */
  infiniteReserve: boolean;
  /** Cone half-spread in radians (approx). */
  spread: number;
  /** Pellets per shot (shotgun). */
  pellets: number;
  /** Max hitscan range. */
  range: number;
  /** Camera shake intensity on fire. */
  shake: number;
  /** Automatic fire while holding mouse. */
  automatic: boolean;
  /** Relative muzzle flash / smoke scale. */
  muzzleScale: number;
  /** Damage falloff start distance. */
  falloffStart: number;
  /** Damage falloff end distance. */
  falloffEnd: number;
  /** Min damage multiplier at falloffEnd. */
  falloffMin: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistol: {
    id: 'pistol',
    name: 'Pistola',
    damage: 34,
    fireRate: 0.28,
    magSize: 12,
    infiniteReserve: true,
    spread: 0.012,
    pellets: 1,
    range: 90,
    shake: 0.06,
    automatic: false,
    muzzleScale: 0.85,
    falloffStart: 25,
    falloffEnd: 70,
    falloffMin: 0.55,
  },
  shotgun: {
    id: 'shotgun',
    name: 'Shotgun',
    damage: 16,
    fireRate: 0.85,
    magSize: 6,
    infiniteReserve: true,
    spread: 0.12,
    pellets: 8,
    range: 35,
    shake: 0.2,
    automatic: false,
    muzzleScale: 1.4,
    falloffStart: 8,
    falloffEnd: 28,
    falloffMin: 0.2,
  },
  smg: {
    id: 'smg',
    name: 'Submetralhadora',
    damage: 14,
    fireRate: 0.075,
    magSize: 30,
    infiniteReserve: true,
    spread: 0.035,
    pellets: 1,
    range: 70,
    shake: 0.045,
    automatic: true,
    muzzleScale: 0.7,
    falloffStart: 18,
    falloffEnd: 55,
    falloffMin: 0.4,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'shotgun', 'smg'];
