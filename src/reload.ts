import * as THREE from 'three';
import type { Gun } from './guns.ts';
import type { Triple } from './sim/util.ts';
import type { WeaponKind } from './sim/weapons.ts';

// How hands and loose parts move while a gun is reloaded, and while its pump or bolt is worked after a shot.
// Only for the eye: how long it takes and when the ammo counts is up to `WEAPONS` and `Weapons`.

/** What a hand is on. It goes along when that part moves; 'rest' is where it is while shooting. */
export type Hold = 'rest' | 'mag' | 'slide';
/** Values at moments from 0, the start, to 1, the end. In between they change smoothly. */
type Track<T> = [at: number, value: T][];
/** A noise: when, how high in Hz, how loud. */
export type Click = [at: number, hz: number, vol: number];

export interface Motion {
  /** 0 to 1, how much the gun is held up to work on it. A reload does without: `Weapons.work` tells. */
  tilt?: Track<number>;
  /** 0 to 1, how far the slide, pump or bolt is pulled back. */
  slide?: Track<number>;
  /** 0 to 1, how far the bolt handle is turned up. */
  lift?: Track<number>;
  /** How far the magazine, or the shell being loaded, is from its place in the gun. */
  mag?: Track<Triple>;
  /** From here on the magazine is a new one. */
  swap?: number;
  left?: Track<Hold>;
  right?: Track<Hold>;
  clicks: Click[];
}

const HOME: Triple = [0, 0, 0];
const STILL: Track<Hold> = [[0, 'rest']];

/** One reload, or one shell for weapons loaded one shell at a time. */
export const RELOAD: Record<WeaponKind, Motion> = {
  pistol: {
    left: [[0, 'rest'], [0.14, 'mag'], [0.62, 'mag'], [0.74, 'slide'], [0.86, 'slide'], [1, 'rest']],
    mag: [[0.15, HOME], [0.25, [0, -0.12, -0.027]], [0.37, [-0.13, -0.36, 0.02]], [0.4, [-0.13, -0.36, 0.02]], [0.52, [0, -0.12, -0.027]], [0.6, HOME]],
    swap: 0.38,
    slide: [[0.74, 0], [0.86, 1], [0.9, 0]],
    clicks: [[0.17, 1200, 0.2], [0.59, 1700, 0.2], [0.84, 1500, 0.18], [0.9, 2500, 0.22]],
  },
  // The hand brings a shell from below, pushes it in and goes for the next one. The pump follows after the last.
  shotgun: {
    left: [[0, 'mag']],
    mag: [[0, [-0.14, -0.34, 0.1]], [0.45, [0, -0.07, 0.03]], [0.68, HOME], [1, [-0.14, -0.34, 0.1]]],
    swap: 0.68,
    clicks: [[0.62, 1500, 0.2]],
  },
  smg: {
    left: [[0, 'rest'], [0.11, 'mag'], [0.56, 'mag'], [0.69, 'slide'], [0.82, 'slide'], [0.96, 'rest']],
    mag: [[0.12, HOME], [0.21, [0, -0.11, -0.005]], [0.33, [-0.15, -0.42, 0.02]], [0.37, [-0.15, -0.42, 0.02]], [0.47, [0, -0.1, -0.005]], [0.54, HOME]],
    swap: 0.34,
    slide: [[0.69, 0], [0.81, 1], [0.85, 0]],
    clicks: [[0.13, 1200, 0.2], [0.53, 1700, 0.2], [0.79, 1500, 0.18], [0.85, 2500, 0.22]],
  },
  // The bolt stays open while the magazine is changed.
  sniper: {
    right: [[0, 'rest'], [0.09, 'slide'], [0.25, 'slide'], [0.33, 'rest'], [0.72, 'rest'], [0.8, 'slide'], [0.94, 'slide'], [1, 'rest']],
    lift: [[0.09, 0], [0.15, 1], [0.88, 1], [0.94, 0]],
    slide: [[0.15, 0], [0.24, 1], [0.8, 1], [0.88, 0]],
    left: [[0, 'rest'], [0.24, 'rest'], [0.33, 'mag'], [0.68, 'mag'], [0.78, 'rest']],
    mag: [[0.34, HOME], [0.4, [0, -0.09, 0]], [0.48, [-0.15, -0.4, 0.02]], [0.51, [-0.15, -0.4, 0.02]], [0.61, [0, -0.09, 0]], [0.67, HOME]],
    swap: 0.49,
    clicks: [[0.1, 1500, 0.2], [0.23, 1200, 0.2], [0.35, 1200, 0.2], [0.66, 1700, 0.2], [0.87, 1600, 0.2], [0.93, 2300, 0.22]],
  },
};

/** What follows a shot until the next one can be fired. */
export const CYCLE: Partial<Record<WeaponKind, Motion>> = {
  shotgun: {
    tilt: [[0.3, 0], [0.5, 1], [0.7, 1], [0.95, 0]],
    slide: [[0.38, 0], [0.56, 1], [0.62, 1], [0.8, 0]],
    clicks: [[0.52, 1400, 0.16], [0.76, 1900, 0.16]],
  },
  sniper: {
    tilt: [[0.12, 0], [0.32, 1], [0.76, 1], [0.95, 0]],
    right: [[0.12, 'rest'], [0.3, 'slide'], [0.78, 'slide'], [0.94, 'rest']],
    lift: [[0.3, 0], [0.4, 1], [0.68, 1], [0.78, 0]],
    slide: [[0.4, 0], [0.52, 1], [0.57, 1], [0.68, 0]],
    clicks: [[0.35, 1500, 0.2], [0.5, 1200, 0.2], [0.67, 1900, 0.2], [0.77, 2100, 0.16]],
  },
};
/** Where the cycle begins when it only chambers a fresh shell, without a shot before it. */
export const CHAMBER = 0.25;

/** How far the slide, pump or bolt travels. */
const TRAVEL: Record<WeaponKind, number> = { pistol: 0.07, shotgun: 0.14, smg: 0.08, sniper: 0.09 };
/** The bolt turns around its own axis, this high in the gun. */
const BOLT = 0.065, TURN = 1.05;

/** A hand's place in the gun and how the arm turns; without that, the arm comes from the shoulder. */
interface Grip { p: Triple; r?: Triple }
const RIGHT: Grip = { p: [0, -0.06, 0.03], r: [0.28, 0.12, 0] };
const LEFT: Triple = [0.35, -0.5, 0];
const GRIPS: Record<WeaponKind, { mag: Grip; slide: Grip }> = {
  pistol: { mag: { p: [-0.01, -0.15, -0.02] }, slide: { p: [-0.02, 0.085, 0.045] } },
  shotgun: { mag: { p: [-0.01, -0.045, -0.02] }, slide: { p: [0.01, -0.055, -0.38], r: LEFT } },
  smg: { mag: { p: [-0.01, -0.19, -0.165] }, slide: { p: [-0.065, 0.1, -0.3] } },
  sniper: { mag: { p: [-0.01, -0.09, -0.14] }, slide: { p: [0.085, 0.035, 0.02] } },
};
/** Seen from the eye, below the edge of the picture. */
const SHOULDER = { left: [-0.24, -0.5, 0.05], right: [0.32, -0.5, 0.1] } satisfies Record<string, Triple>;

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1),
  _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _view = new THREE.Quaternion(), _up = new THREE.Vector3();
const lerp = THREE.MathUtils.lerp;

/** The keys around `t`, and how far it is from one to the other. */
function around<T>(track: Track<T>, t: number): [T, T, number] {
  const i = track.findIndex(([at]) => at > t);
  if (i === 0) return [track[0][1], track[0][1], 0];
  if (i < 0) { const last = track[track.length - 1][1]; return [last, last, 0]; }
  const [a, from] = track[i - 1], [b, to] = track[i];
  return [from, to, THREE.MathUtils.smoothstep(t, a, b)];
}
export function at(track: Track<number> | undefined, t: number) {
  if (!track) return 0;
  const [a, b, k] = around(track, t);
  return lerp(a, b, k);
}

export interface Hands { left: THREE.Object3D; right: THREE.Object3D }
export interface Handling {
  /** 0 to 1 through the reload, and through what follows a shot. */
  reload: number;
  cycle: number;
  /** 0 to 1, how much the reload has taken over from everything else. */
  work: number;
  /** Whether there are cartridges in the magazine. */
  loaded: boolean;
}

/** Moves the parts of a gun, and the hands on it if it has any. */
export function handle(gun: Gun, kind: WeaponKind, { reload, cycle, work, loaded }: Handling, hands?: Hands) {
  const { slide, mag, rounds, support } = gun.userData;
  const r = RELOAD[kind], c = CYCLE[kind];

  const turn = lerp(at(c?.lift, cycle), at(r.lift, reload), work) * TURN;
  slide.rotation.z = turn;
  slide.position.set(Math.sin(turn) * BOLT, (1 - Math.cos(turn)) * BOLT, lerp(at(c?.slide, cycle), at(r.slide, reload), work) * TRAVEL[kind]);

  mag.position.set(0, 0, 0);
  if (r.mag) {
    const [from, to, k] = around(r.mag, reload);
    mag.position.set(...from).lerp(_a.set(...to), k).multiplyScalar(work);
  }
  const fresh = reload >= (r.swap ?? 1), away = mag.position.length();
  // A shell stays in the gun. Without a hand to hold it, a magazine must not hang in the air.
  mag.visible = kind === 'shotgun' ? work > 0 && !fresh && (!!hands || away < 0.2) : !!hands || away < 0.2;
  rounds.visible = loaded || (work > 0 && fresh);
  if (!hands) return;

  _view.copy(gun.quaternion).invert();
  _up.set(0, 1, 0).applyQuaternion(_view);
  const grip = (hold: Hold, left: boolean, p: THREE.Vector3, q: THREE.Quaternion) => {
    if (kind === 'shotgun' && left && hold === 'rest') hold = 'slide'; // the hand never leaves the pump
    if (hold === 'rest') {
      if (left) p.set(support[0], support[1] - 0.035, support[2]); else p.set(...RIGHT.p);
      q.setFromEuler(_e.set(...(left ? LEFT : RIGHT.r!)));
      return;
    }
    const g = GRIPS[kind][hold];
    p.set(...g.p);
    if (hold === 'mag') p.add(mag.position);
    else p.applyAxisAngle(_z, slide.rotation.z).add(slide.position);
    if (g.r) q.setFromEuler(_e.set(...g.r));
    else q.setFromRotationMatrix(_m.lookAt(_a.set(...SHOULDER[left ? 'left' : 'right']).sub(gun.position).applyQuaternion(_view), p, _up));
  };
  const place = (track: Track<Hold> | undefined, t: number, left: boolean, p: THREE.Vector3, q: THREE.Quaternion) => {
    const [from, to, k] = around(track ?? STILL, t);
    grip(from, left, p, q);
    if (from === to) return;
    grip(to, left, _b, _q);
    p.lerp(_b, k);
    p.x += Math.sin(k * Math.PI) * (left ? -0.07 : 0.03); // around the gun, not through it
    q.slerp(_q, k);
  };
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  for (const [hand, left] of [[hands.left, true], [hands.right, false]] as const) {
    const side = left ? 'left' : 'right';
    place(c?.[side], cycle, left, hand.position, hand.quaternion);
    if (work <= 0) continue;
    place(r[side], reload, left, p, q);
    hand.position.lerp(p, work);
    hand.quaternion.slerp(q, work);
  }
}
