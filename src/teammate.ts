import * as THREE from 'three';
import { JACKETS, type Rig } from './characters.ts';
import { makeGunSet, type GunSet } from './guns.ts';
import { makeSurvivor, poseSurvivor, type SurvivorPose } from './survivor.ts';
import type { PlayerState } from './sim/protocol.ts';
import { ORDER, type WeaponKind } from './sim/weapons.ts';
import { lerp } from './sim/util.ts';

const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

function nameTag(name: string, color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 80;
  const g = canvas.getContext('2d')!;
  g.font = '600 46px "Bahnschrift", "DIN Alternate", "Roboto Condensed", system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 9; g.strokeStyle = '#0b1018'; g.lineJoin = 'round';
  g.strokeText(name, 256, 40, 500);
  g.fillStyle = color;
  g.fillText(name, 256, 40, 500);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  // Drawn over walls, so friends can find each other.
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false }));
  tag.renderOrder = 10;
  return tag;
}

export const colorOf = (id: number) => JACKETS[id % JACKETS.length];
/** Jacket colours are dark for text, so names use a lighter shade of them. */
export const textColorOf = (id: number) => `#${new THREE.Color(colorOf(id)).lerp(new THREE.Color('#ffffff'), 0.45).getHexString()}`;

/** Another player, drawn from what the server says about them. */
export class Teammate implements SurvivorPose {
  id: number;
  name?: string;
  scene: THREE.Scene;
  rig: Rig;
  gunMount: THREE.Group;
  guns: GunSet;
  tag?: THREE.Sprite;
  pos = new THREE.Vector3();
  camY = 0;
  yaw = 0;
  pitch = 0;
  phase = 0;
  gait = 0;
  air = 0;
  recoil = 0;
  deadT = 0;
  flashT = 0;
  onGround = true;
  sprinting = false;
  alive = true;
  hp = 100;
  weapon: WeaponKind = ORDER[0];
  #placed = false;

  constructor(scene: THREE.Scene, id: number, name: string) {
    this.id = id;
    ({ rig: this.rig, gunMount: this.gunMount } = makeSurvivor(id));
    this.guns = makeGunSet(this.gunMount);
    scene.add(this.rig.root);
    this.scene = scene;
    this.rename(name);
  }

  rename(name: string) {
    if (this.name === name) return;
    this.name = name;
    this.#dropTag();
    this.tag = nameTag(name, textColorOf(this.id));
    this.scene.add(this.tag);
  }

  update(s: PlayerState, dt: number, camera: THREE.Camera) {
    if (!this.#placed) { this.#placed = true; this.pos.copy(s.pos); this.camY = s.pos.y; }
    const speed = dt > 0 ? Math.hypot(s.pos.x - this.pos.x, s.pos.z - this.pos.z) / dt : 0;
    this.pos.copy(s.pos);
    const gap = s.pos.y - this.camY;
    this.camY = Math.abs(gap) > 1 ? s.pos.y : lerp(this.camY, s.pos.y, damp(18, dt));
    this.yaw = s.yaw; this.pitch = s.pitch; this.onGround = s.onGround; this.sprinting = s.sprinting; this.alive = s.alive; this.hp = s.hp;
    this.air = s.onGround ? 0 : this.air + dt;
    this.gait = lerp(this.gait, s.onGround && s.alive ? Math.min(speed, 7.4) : 0, damp(10, dt));
    this.phase += dt * (2.6 + this.gait * 1.25) * Math.min(1, this.gait);
    this.recoil *= Math.exp(-dt * 11);
    this.deadT = s.alive ? 0 : this.deadT + dt;
    this.weapon = s.weapon;
    this.flashT -= dt;
    for (const k of ORDER) { this.guns[k].visible = k === s.weapon; this.guns[k].userData.star.visible = this.flashT > 0; }
    poseSurvivor(this.rig, this.gunMount, this);

    const tag = this.tag!;
    tag.position.set(this.pos.x, this.camY + (s.alive ? 2.12 : 0.8), this.pos.z);
    const size = Math.max(0.22, camera.position.distanceTo(tag.position) * 0.026); // readable from afar
    tag.scale.set(size * 6.4, size, 1);
    tag.material.opacity = s.alive ? 0.95 : 0.5;
  }

  /** Shows a shot; returns where the muzzle is. */
  fire(weapon: WeaponKind, out: THREE.Vector3) {
    this.recoil += weapon === 'shotgun' ? 1.9 : 0.4;
    this.flashT = 0.05;
    return this.guns[weapon].userData.muzzle.getWorldPosition(out);
  }

  #dropTag() {
    if (!this.tag) return;
    this.tag.removeFromParent();
    this.tag.material.map?.dispose();
    this.tag.material.dispose();
  }
  dispose() { this.#dropTag(); this.rig.dispose(); }
}
