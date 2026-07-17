import * as THREE from 'three';
import { CHARACTER_SCALE } from '../core/scale';

export interface HumanoidPalette {
  skin: number;
  shirt: number;
  shorts: number;
  socks: number;
  shoes: number;
  hair: number;
  accent?: number;
}

const PLAYER_PALETTE: HumanoidPalette = {
  skin: 0xd4a574,
  shirt: 0x2c5f8a,
  shorts: 0x1a1a2e,
  socks: 0xffffff,
  shoes: 0x222222,
  hair: 0x3b2414,
  accent: 0x3ecf8e,
};

const ZOMBIE_PALETTES: HumanoidPalette[] = [
  { skin: 0x8f9a6a, shirt: 0x5a4030, shorts: 0x3a3a2a, socks: 0x6a6a5a, shoes: 0x2a2a2a, hair: 0x2a2010 },
  { skin: 0x7a8b5c, shirt: 0x4a3040, shorts: 0x2a2a3a, socks: 0x5a5a4a, shoes: 0x1a1a1a, hair: 0x1a1010 },
  { skin: 0x9aaa70, shirt: 0x304050, shorts: 0x403020, socks: 0x707060, shoes: 0x333322, hair: 0x403020 },
  { skin: 0x6d7a55, shirt: 0x2a3a2a, shorts: 0x1a1a1a, socks: 0x4a4a3a, shoes: 0x111111, hair: 0x0a0a0a },
];

/**
 * Procedural mid-poly humanoid (~few hundred tris) as stand-in for
 * ~10k-tri GLTF characters. Bone groups named for future mixamo/GLTF swap.
 */
export function createHumanoid(isPlayer: boolean, seed = Math.random()): THREE.Group {
  const palette = isPlayer
    ? PLAYER_PALETTE
    : ZOMBIE_PALETTES[Math.floor(seed * ZOMBIE_PALETTES.length)];

  const root = new THREE.Group();
  root.name = isPlayer ? 'player' : 'zombie';

  const mat = (color: number, rough = 0.85) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.05 });

  // Hips / torso
  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.y = 0.95;
  root.add(hips);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.38, 6, 10), mat(palette.shirt));
  torso.name = 'spine';
  torso.position.y = 0.28;
  torso.castShadow = true;
  hips.add(torso);

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), mat(palette.skin, 0.7));
  head.name = 'head';
  head.position.y = 0.62;
  head.castShadow = true;
  hips.add(head);

  // Hair cap
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(palette.hair, 0.95));
  hair.position.y = 0.66;
  hair.castShadow = true;
  hips.add(hair);

  // Face marker (eyes)
  const face = new THREE.Group();
  face.name = 'face';
  face.position.set(0, 0.62, 0.12);
  const eyeGeo = new THREE.SphereGeometry(0.025, 6, 6);
  const eyeMat = mat(isPlayer ? 0x222222 : 0xaa2222, 0.4);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.045, 0.02, 0);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.045, 0.02, 0);
  face.add(leftEye, rightEye);
  hips.add(face);

  // Arms
  const armGeo = new THREE.CapsuleGeometry(0.06, 0.32, 4, 6);
  const leftArm = new THREE.Mesh(armGeo, mat(palette.skin));
  leftArm.name = 'leftArm';
  leftArm.position.set(-0.32, 0.32, 0);
  leftArm.rotation.z = 0.15;
  leftArm.castShadow = true;
  hips.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, mat(palette.skin));
  rightArm.name = 'rightArm';
  rightArm.position.set(0.32, 0.32, 0);
  rightArm.rotation.z = -0.15;
  rightArm.castShadow = true;
  hips.add(rightArm);

  // Accessory: watch on player left wrist / random hat for zombie
  if (isPlayer) {
    const watch = new THREE.Mesh(
      new THREE.TorusGeometry(0.055, 0.012, 6, 12),
      mat(palette.accent ?? 0xcccccc, 0.3),
    );
    watch.position.set(-0.32, 0.08, 0.02);
    watch.rotation.x = Math.PI / 2;
    hips.add(watch);

    // Simple rifle prop
    const gun = new THREE.Group();
    gun.name = 'weapon';
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.45), mat(0x2a2a2a, 0.4));
    body.position.set(0.22, 0.2, 0.28);
    body.castShadow = true;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.28, 8), mat(0x111111, 0.3));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0.22, 0.2, 0.55);
    gun.add(body, barrel);
    hips.add(gun);
  } else if (seed > 0.55) {
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.08, 10), mat(0x3a2a1a));
    hat.position.y = 0.78;
    hat.castShadow = true;
    hips.add(hat);
  } else if (seed > 0.3) {
    const gloveL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), mat(0x333333));
    gloveL.position.set(-0.32, 0.05, 0);
    const gloveR = gloveL.clone();
    gloveR.position.x = 0.32;
    hips.add(gloveL, gloveR);
  }

  // Legs
  const legGeo = new THREE.CapsuleGeometry(0.07, 0.36, 4, 6);
  const leftLeg = new THREE.Mesh(legGeo, mat(palette.shorts));
  leftLeg.name = 'leftLeg';
  leftLeg.position.set(-0.1, 0.45, 0);
  leftLeg.castShadow = true;
  root.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, mat(palette.shorts));
  rightLeg.name = 'rightLeg';
  rightLeg.position.set(0.1, 0.45, 0);
  rightLeg.castShadow = true;
  root.add(rightLeg);

  // Socks + shoes
  for (const side of [-1, 1] as const) {
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.12, 8), mat(palette.socks));
    sock.position.set(side * 0.1, 0.14, 0);
    root.add(sock);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.18), mat(palette.shoes, 0.5));
    shoe.position.set(side * 0.1, 0.04, 0.03);
    shoe.castShadow = true;
    root.add(shoe);
  }

  // Fit humanoids to the condo GLB scale (see core/scale.ts)
  root.scale.setScalar(CHARACTER_SCALE);

  // Collision helper (world units after scale)
  root.userData.radius = 0.35 * CHARACTER_SCALE;
  root.userData.height = 1.8 * CHARACTER_SCALE;

  return root;
}

export function getBone(root: THREE.Object3D, name: string): THREE.Object3D | null {
  return root.getObjectByName(name) ?? null;
}
