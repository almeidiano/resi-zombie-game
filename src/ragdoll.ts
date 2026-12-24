import * as RAPIER from '@dimforge/rapier3d';
import * as THREE from 'three';
import type { Rig } from './characters.ts';
import type { Collision } from './sim/collision.ts';
import type { Point } from './sim/util.ts';

// Bodies that collapse instead of playing an animation. Only for the eye: the rules and the server
// know nothing of this, so two players may see the same zombie come to rest differently.

const GRAVITY = 16;       // the same as for living zombies
const STEP = 1 / 60;      // longest physics step, in seconds
const MOST = 24;          // bodies in motion at once; beyond that the oldest one stays as it lies
const CALM = 1;           // seconds until a body starts to come to rest
const STILL = 2.5;        // seconds until one that hardly moves is left as it lies, and
const ENOUGH = 8;         // until any is
const EVERY = 3;          // frames between checks for limbs caught behind a wall
const SNUG = 0.85;        // colliders are a bit smaller than the limbs, so that spikes and claws do not prop them up
const ROUND = 0.7;        // how round their edges are, so that the thick ones roll over instead of sitting
const MAP = 1, BODY = 2;
/** Collision groups: bodies touch the map, but neither each other nor themselves. */
const groups = (is: number, touches: number) => (is << 16) | touches;

type Limb = 'hips' | 'torso' | 'head' | 'armL' | 'armR' | 'foreL' | 'foreR' | 'legL' | 'legR' | 'shinL' | 'shinR';
interface Joint {
  /** What it hangs from. */
  to?: Limb;
  /** Share of the body's weight. */
  mass: number;
  /** Knees and elbows only bend around x, between these angles. */
  bend?: [number, number];
  /** How strongly it returns to its place in an upright body, and how much it resists moving. */
  stiff?: number;
  damp?: number;
}
/** Every limb after the one it hangs from. */
const LIMBS: Record<Limb, Joint> = {
  hips: { mass: 0.18 },
  torso: { to: 'hips', mass: 0.3, stiff: 60, damp: 9 },
  head: { to: 'torso', mass: 0.08, stiff: 45, damp: 8 },
  armL: { to: 'torso', mass: 0.05, stiff: 4, damp: 3 },
  armR: { to: 'torso', mass: 0.05, stiff: 4, damp: 3 },
  foreL: { to: 'armL', mass: 0.03, bend: [-2.3, 0], damp: 2 },
  foreR: { to: 'armR', mass: 0.03, bend: [-2.3, 0], damp: 2 },
  legL: { to: 'hips', mass: 0.09, stiff: 14, damp: 5 },
  legR: { to: 'hips', mass: 0.09, stiff: 14, damp: 5 },
  shinL: { to: 'legL', mass: 0.05, bend: [0, 2.3], damp: 2 },
  shinR: { to: 'legR', mass: 0.05, bend: [0, 2.3], damp: 2 },
};
const NAMES = Object.keys(LIMBS) as Limb[];
const { AngX, AngY, AngZ } = RAPIER.JointAxis;
// Rapier 0.21 hands out spherical joints as generic ones, which lack this method but can use it.
const { configureMotorPosition } = RAPIER.SphericalImpulseJoint.prototype;

/** What sets a body in motion, besides its own weight. */
export interface Push {
  /** How fast it was moving. */
  vel: Point;
  /** Speed the last blow gives it, and where that landed. */
  blow?: Point;
  at?: Point;
}

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _box = new THREE.Box3(), _size = new THREE.Vector3(), _mid = new THREE.Vector3();
const vec = (p: Point) => new RAPIER.Vector3(p.x, p.y, p.z);
const NONE = { x: 0, y: 0, z: 0 };

/** The physics world: the map, and whoever fell in it. */
export class Ragdolls {
  world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  list: Ragdoll[] = [];
  map: Collision;

  constructor(map: Collision) {
    this.map = map;
    const { index, attributes } = map.bvh.geometry;
    const desc = RAPIER.ColliderDesc.trimesh(attributes.position.array as Float32Array, new Uint32Array(index!.array));
    this.world.createCollider(desc.setFriction(1).setCollisionGroups(groups(MAP, BODY)));
  }

  /** Lets a rig go limp from the pose it is in. `loose` is something it drops, if anything. */
  add(rig: Rig, push: Push, loose?: THREE.Object3D) {
    if (this.list.length >= MOST) this.list[0].freeze();
    const doll = new Ragdoll(this, rig, push, loose);
    this.list.push(doll);
    return doll;
  }

  update(dt: number) {
    if (!this.list.length || dt <= 0) return;
    const n = Math.ceil(dt / STEP - 1e-6);
    this.world.timestep = dt / n;
    for (let i = 0; i < n; i++) this.world.step();
    for (const doll of [...this.list]) doll.update(dt);
  }
}

export class Ragdoll {
  /** Where the hips are. */
  pos = new THREE.Vector3();
  age = 0;
  frame = 0;
  owner: Ragdolls;
  rig: Rig;
  loose?: { part: THREE.Object3D; body: RAPIER.RigidBody; home: THREE.Matrix4 };
  bodies = {} as Record<Limb, RAPIER.RigidBody>;
  // The rig's root stays where it was; the hips move away from it.
  #toRoot: THREE.Matrix4;
  #turnRoot: THREE.Quaternion;
  /** Far end of each limb, seen from its joint. */
  #tips = {} as Record<Limb, THREE.Vector3>;

  constructor(owner: Ragdolls, rig: Rig, { vel, blow, at }: Push, loose?: THREE.Object3D) {
    this.owner = owner;
    this.rig = rig;
    const { world } = owner, scale = rig.root.scale.x;
    rig.torso.scale.setScalar(1); // a bloater may be breathing in
    rig.root.updateWorldMatrix(true, true);
    this.#toRoot = rig.root.matrixWorld.clone().invert();
    this.#turnRoot = rig.root.getWorldQuaternion(new THREE.Quaternion()).invert();

    const solid = (part: THREE.Object3D, box: THREE.Box3, mass: number) => {
      part.getWorldPosition(_p);
      part.getWorldQuaternion(_q);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(_p.x, _p.y, _p.z).setRotation(_q)
        .setLinvel(vel.x, vel.y, vel.z).setAngularDamping(1));
      const s = box.getSize(_size).multiplyScalar(scale * SNUG / 2), c = box.getCenter(_mid).multiplyScalar(scale);
      const round = ROUND * Math.min(s.x, s.y, s.z);
      world.createCollider(RAPIER.ColliderDesc.roundCuboid(s.x - round, s.y - round, s.z - round, round).setTranslation(c.x, c.y, c.z)
        .setMass(mass).setFriction(1).setCollisionGroups(groups(BODY, MAP)), body);
      return body;
    };

    for (const name of NAMES) {
      const { to, mass, bend, stiff = 0, damp = 0 } = LIMBS[name], part = rig[name];
      if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
      const body = (this.bodies[name] = solid(part, part.geometry.boundingBox!, mass));
      const { min, max } = part.geometry.boundingBox!;
      this.#tips[name] = new THREE.Vector3(0, max.y > -min.y ? max.y : min.y, 0).multiplyScalar(scale * SNUG);
      if (!to) continue;
      const anchor = vec(_p.copy(part.position).multiplyScalar(scale));
      if (bend) {
        const joint = world.createImpulseJoint(RAPIER.JointData.revolute(anchor, vec(NONE), { x: 1, y: 0, z: 0 }), this.bodies[to], body, true) as RAPIER.RevoluteImpulseJoint;
        // Keep whatever twist the pose has, and let only the bend around x change.
        const q = part.quaternion, twist = _r.set(q.x, 0, 0, q.w).normalize();
        joint.setFrameX1(_q.copy(q).multiply(twist.invert()));
        joint.setLimits(...bend);
        joint.configureMotorVelocity(0, damp);
      } else {
        const joint = world.createImpulseJoint(RAPIER.JointData.spherical(anchor, vec(NONE)), this.bodies[to], body, true) as RAPIER.SphericalImpulseJoint;
        for (const axis of [AngX, AngY, AngZ]) configureMotorPosition.call(joint, axis, 0, stiff, damp);
      }
    }
    if (loose) {
      loose.updateMatrix();
      this.loose = { part: loose, body: solid(loose, _box.setFromCenterAndSize(_p.set(0, 0, -0.1), _size.set(0.06, 0.14, 0.5)), 0.03), home: loose.matrix.clone() };
    }
    if (blow) this.#strike(blow, at);
    this.pos.copy(this.bodies.hips.translation());
  }

  /** Half of a blow moves the whole body, the other half the limb it hit. */
  #strike(blow: Point, at?: Point) {
    let hit = this.bodies.torso, near = Infinity;
    for (const name of NAMES) {
      const body = this.bodies[name], d = at ? _p.copy(body.worldCom()).distanceTo(at) : Infinity;
      if (d < near) { near = d; hit = body; }
      body.applyImpulse(vec(_p.copy(blow).multiplyScalar(0.5 * LIMBS[name].mass)), true);
    }
    hit.applyImpulse(vec(_p.copy(blow).multiplyScalar(0.5)), true);
  }

  update(dt: number) {
    this.age += dt;
    if (this.frame++ % EVERY === 0) this.#free();
    this.#draw();
    const { x, y, z } = this.bodies.hips.linvel();
    if (this.age > ENOUGH || (this.age > STILL && Math.hypot(x, y, z) < 1)) this.freeze();
    else if (this.age > CALM) for (const name of NAMES) this.bodies[name].setAngularDamping(1 + (this.age - CALM) * 12);
  }

  /**
   * Walls and ground are thin sheets, solid from both sides. A limb on the other side of one than its body
   * would be held there while the body pulls at it, and thrash about. It touches nothing until it is back.
   */
  #free() {
    const { map } = this.owner, cut = {} as Record<Limb, boolean>;
    const crossed = (a: THREE.Vector3, b: THREE.Vector3) => { const far = b.sub(a).length(); return far > 0.01 && !!map.raycast(a, b.divideScalar(far), far); };
    for (const name of NAMES) {
      const { to } = LIMBS[name], body = this.bodies[name];
      if (!to || name === 'torso') continue; // these keep the body from falling out of the world
      _p.copy(body.translation());
      cut[name] = cut[to] || crossed(_size.copy(this.bodies[to].translation()), _mid.copy(_p))
        || crossed(_p, _mid.copy(this.#tips[name]).applyQuaternion(_q.copy(body.rotation())).add(_p));
      body.collider(0).setCollisionGroups(cut[name] ? 0 : groups(BODY, MAP));
    }
  }

  /** Puts the rig where its bodies are. */
  #draw() {
    const { bodies, rig, loose } = this;
    this.pos.copy(bodies.hips.translation());
    rig.hips.position.copy(this.pos).applyMatrix4(this.#toRoot);
    for (const name of NAMES) {
      const { to } = LIMBS[name];
      // Limbs only turn, so that they stay attached however hard the body is hit.
      _q.copy(to ? _r.copy(bodies[to].rotation()).invert() : this.#turnRoot);
      rig[name].quaternion.copy(_q.multiply(_r.copy(bodies[name].rotation())));
    }
    if (loose) {
      const back = _q.copy(bodies.torso.rotation()).invert();
      loose.part.position.copy(loose.body.translation()).sub(bodies.torso.translation()).applyQuaternion(back);
      loose.part.quaternion.copy(back.multiply(_r.copy(loose.body.rotation())));
    }
  }

  /** Stops moving, and stays as it lies. */
  freeze() {
    const { list, world } = this.owner, i = list.indexOf(this);
    if (i < 0) return;
    list.splice(i, 1);
    for (const name of NAMES) world.removeRigidBody(this.bodies[name]);
    if (this.loose) world.removeRigidBody(this.loose.body);
  }

  /** Back on its feet: the rig can be posed again. */
  dispose() {
    this.freeze();
    const { rig, loose } = this;
    for (const name of NAMES) rig[name].quaternion.identity();
    rig.hips.position.set(0, rig.dims.hip, 0);
    if (loose) loose.home.decompose(loose.part.position, loose.part.quaternion, loose.part.scale);
  }
}
