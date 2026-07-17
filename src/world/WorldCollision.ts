import * as THREE from 'three';

const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _tmp = new THREE.Vector3();

export interface MoveParams {
  radius: number;
  height: number;
  /** Max vertical step the character can climb (stairs/curbs). */
  stepHeight?: number; // defaults scale with character height if omitted
  /** Max slope normal.y considered walkable. */
  minWalkableNormalY?: number;
}

/**
 * Raycast-based collision against the condo GLB (or placeholder meshes).
 * - Ground snap via downward ray
 * - Horizontal blocking + wall slide
 * - Small step-up for curbs/stairs
 */
export class WorldCollision {
  private colliders: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();
  private boundsMin = new THREE.Vector3(-50, -10, -50);
  private boundsMax = new THREE.Vector3(50, 80, 50);
  private skyY = 80;

  setColliders(objects: THREE.Object3D[]): void {
    this.colliders = objects;
    // Ensure world matrices are current for first queries
    for (const o of objects) o.updateWorldMatrix(true, false);
  }

  setBounds(min: THREE.Vector3, max: THREE.Vector3): void {
    this.boundsMin.copy(min);
    this.boundsMax.copy(max);
    this.skyY = max.y + 40;
  }

  get colliderCount(): number {
    return this.colliders.length;
  }

  /**
   * Returns walkable ground height at (x,z), or null if nothing below.
   * `fromY` starts the ray slightly above the character to avoid self-miss on floors.
   */
  sampleGround(x: number, z: number, fromY?: number, minNormalY = 0.4): number | null {
    if (this.colliders.length === 0) return 0;

    const startY = fromY ?? this.skyY;
    _origin.set(x, startY, z);
    _dir.set(0, -1, 0);
    this.raycaster.set(_origin, _dir);
    this.raycaster.near = 0;
    this.raycaster.far = startY - this.boundsMin.y + 20;

    const hits = this.raycaster.intersectObjects(this.colliders, false);
    for (const hit of hits) {
      if (!hit.face) {
        return hit.point.y;
      }
      _normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
      if (_normal.y >= minNormalY) {
        return hit.point.y;
      }
    }
    // Fallback: any hit (roofs / steep) so characters don't fall forever
    return hits[0]?.point.y ?? null;
  }

  /**
   * Move on XZ with wall collision, then snap feet to ground.
   * Mutates `position` in place.
   */
  moveWithCollision(
    position: THREE.Vector3,
    deltaXZ: THREE.Vector3,
    params: MoveParams,
  ): void {
    const stepHeight = params.stepHeight ?? 0.45;
    const minN = params.minWalkableNormalY ?? 0.4;
    const radius = params.radius;
    const bodyY = position.y + params.height * 0.5;

    let nextX = position.x + deltaXZ.x;
    let nextZ = position.z + deltaXZ.z;

    // Horizontal collision (full move → axis slide)
    if (deltaXZ.x !== 0 || deltaXZ.z !== 0) {
      if (this.blockedHorizontal(position.x, bodyY, position.z, nextX, nextZ, radius)) {
        const tryX = position.x + deltaXZ.x;
        const tryZ = position.z;
        if (!this.blockedHorizontal(position.x, bodyY, position.z, tryX, tryZ, radius)) {
          nextX = tryX;
          nextZ = tryZ;
        } else {
          const tryX2 = position.x;
          const tryZ2 = position.z + deltaXZ.z;
          if (!this.blockedHorizontal(position.x, bodyY, position.z, tryX2, tryZ2, radius)) {
            nextX = tryX2;
            nextZ = tryZ2;
          } else {
            nextX = position.x;
            nextZ = position.z;
          }
        }
      }
    }

    // Clamp to map bounds (XZ)
    const pad = radius + 0.2;
    nextX = THREE.MathUtils.clamp(nextX, this.boundsMin.x + pad, this.boundsMax.x - pad);
    nextZ = THREE.MathUtils.clamp(nextZ, this.boundsMin.z + pad, this.boundsMax.z - pad);

    // Ground sample from above head so we don't start inside geometry
    const probeFrom = Math.max(position.y + params.height + 1.5, position.y + stepHeight + 0.5);
    const ground = this.sampleGround(nextX, nextZ, probeFrom, minN);

    if (ground === null) {
      // No ground: keep previous XZ if possible, still try to hold Y
      const stay = this.sampleGround(position.x, position.z, probeFrom, minN);
      if (stay !== null) position.y = stay;
      return;
    }

    const rise = ground - position.y;
    if (rise > stepHeight + 0.05) {
      // Too steep / wall treated as ground jump — cancel XZ
      const groundHere = this.sampleGround(position.x, position.z, probeFrom, minN);
      if (groundHere !== null) position.y = groundHere;
      return;
    }

    position.x = nextX;
    position.z = nextZ;
    position.y = ground;
  }

  /** Place entity on ground at current XZ (spawn / reset). */
  snapToGround(position: THREE.Vector3, height = 1.8): boolean {
    const fromY = Math.max(this.skyY, position.y + height + 5);
    const y = this.sampleGround(position.x, position.z, fromY);
    if (y === null) return false;
    position.y = y;
    return true;
  }

  private blockedHorizontal(
    fromX: number,
    fromY: number,
    fromZ: number,
    toX: number,
    toZ: number,
    radius: number,
  ): boolean {
    if (this.colliders.length === 0) return false;

    _tmp.set(toX - fromX, 0, toZ - fromZ);
    const dist = _tmp.length();
    if (dist < 1e-6) return false;
    _tmp.multiplyScalar(1 / dist);

    // Ray from body center toward move, length = travel + radius
    _origin.set(fromX, fromY, fromZ);
    this.raycaster.set(_origin, _tmp);
    this.raycaster.near = 0;
    this.raycaster.far = dist + radius;

    const hits = this.raycaster.intersectObjects(this.colliders, false);
    for (const hit of hits) {
      if (!hit.face) {
        if (hit.distance <= dist + radius) return true;
        continue;
      }
      _normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
      // Vertical surfaces block; gentle slopes do not
      if (Math.abs(_normal.y) < 0.55 && hit.distance <= dist + radius) {
        return true;
      }
    }

    // Side probes (capsule-ish) to reduce corner tunneling
    const side = radius * 0.7;
    const perpX = -_tmp.z * side;
    const perpZ = _tmp.x * side;
    for (const s of [-1, 1] as const) {
      _origin.set(fromX + perpX * s, fromY, fromZ + perpZ * s);
      this.raycaster.set(_origin, _tmp);
      this.raycaster.far = dist + radius * 0.5;
      const sideHits = this.raycaster.intersectObjects(this.colliders, false);
      for (const hit of sideHits) {
        if (!hit.face) continue;
        _normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
        if (Math.abs(_normal.y) < 0.55 && hit.distance <= dist + radius * 0.5) {
          return true;
        }
      }
    }

    return false;
  }
}
