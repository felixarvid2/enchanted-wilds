import * as THREE from 'three';
import { boxGeo, cachedGeo, cylGeo, lowSphereGeo, mesh, sphereGeo, rotated } from './rig';

export interface ChestModel {
  root: THREE.Group;
  /** Lid pivot at the back hinge; rotate around X (negative = open) to animate. */
  lid: THREE.Object3D;
}

/**
 * Treasure chest: open-topped carcass (so the coin hoard shows when the lid opens), barrel-vault lid on a
 * back-edge hinge pivot, iron/gold straps, studs, lock plate.  Structure (body + hinge pivot + lid, straps, lock,
 * studs) comes from the img2threejs spec assets-src/treasure_chest/object-sculpt-spec.json
 * (blockout: src/assets/generated/treasure_chest.ts); the vault, tiers, plank detail and coin hoard are hand-made.
 */
interface Tier { plank: string; plankDark: string; band: string; bandRough: number; bandMetal: number; lock: string; stud: string; gem?: string; emissive?: string; trim: string }
const TIERS: Record<'wood' | 'iron' | 'royal', Tier> = {
  wood: { plank: '#9a6232', plankDark: '#6e421f', band: '#5a5d6a', bandRough: 0.5, bandMetal: 0.5, lock: '#e0b84a', stud: '#c9ccd6', trim: '#6e421f' },
  iron: { plank: '#667084', plankDark: '#444b5c', band: '#2c3038', bandRough: 0.45, bandMetal: 0.55, lock: '#b8c2d0', stud: '#d6dae4', trim: '#383d4a', gem: '#6fd0ff', emissive: '#3aa0ff' },
  royal: { plank: '#6c2f9c', plankDark: '#4a1f70', band: '#f0c040', bandRough: 0.32, bandMetal: 0.55, lock: '#ffd84d', stud: '#fff0a0', gem: '#ff4d7a', emissive: '#ff2a5a', trim: '#f0c040' },
};
const matCache = new Map<string, THREE.MeshStandardMaterial>();
function m(key: string, color: string, rough = 0.8, metal = 0, emissive?: string, ei = 0.8): THREE.MeshStandardMaterial {
  let x = matCache.get(key + color);
  if (!x) {
    x = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: emissive ?? '#000000', emissiveIntensity: emissive ? ei : 0 });
    matCache.set(key + color, x);
  }
  return x;
}

const W = 1.1, D = 0.7, BODY_H = 0.5, LID_R = 0.36, LID_H = 0.24;

/** Half-ellipse vault extruded along X, hinge edge at z=0 (pivot), spanning z 0..D. */
function vaultGeo(key: string, width: number, rx: number, ry: number): THREE.BufferGeometry {
  return cachedGeo(`vault_${key}`, () => {
    const s = new THREE.Shape();
    s.absellipse(0, 0, rx, ry, 0, Math.PI, false);
    s.lineTo(rx, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false, curveSegments: 14 });
    g.rotateY(Math.PI / 2);
    g.translate(-width / 2, 0, D / 2);
    g.computeVertexNormals();
    return g;
  });
}

export function createChestModel(tier: 'wood' | 'iron' | 'royal'): ChestModel {
  const T = TIERS[tier];
  const plank = m('plank', T.plank, 0.8);
  const plankDark = m('plankDark', T.plankDark, 0.9);
  const band = m('band', T.band, T.bandRough, T.bandMetal);
  const lockM = m('lock', T.lock, 0.3, 0.6);
  const studM = m('stud', T.stud, 0.35, 0.5);
  const trim = m('trim', T.trim, 0.6, tier === 'royal' ? 0.5 : 0.1);
  const dark = m('inside', '#1c120c', 1);
  const gold = m('coin', '#ffcf3a', 0.3, 0.6, '#ffa010', 0.45);

  const root = new THREE.Group();
  root.name = `Chest_${tier}`;

  // ---- carcass (open top): walls + floor
  const wall = 0.06;
  const add = (g: THREE.Object3D): void => { root.add(g); };
  add(mesh(boxGeo(), plank, W, BODY_H, wall, 0, BODY_H / 2, D / 2 - wall / 2));
  add(mesh(boxGeo(), plank, W, BODY_H, wall, 0, BODY_H / 2, -D / 2 + wall / 2));
  for (const s of [-1, 1]) add(mesh(boxGeo(), plank, wall, BODY_H, D - 2 * wall, s * (W / 2 - wall / 2), BODY_H / 2, 0));
  add(mesh(boxGeo(), dark, W - 2 * wall, 0.04, D - 2 * wall, 0, 0.1, 0, false));
  // coin hoard visible when opened
  const hoard = new THREE.Group();
  hoard.add(mesh(sphereGeo(), gold, 0.8, 0.22, 0.48, 0, 0.0, 0, false));
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const c = mesh(cylGeo(), gold, 0.1, 0.015, 0.1, Math.sin(a) * 0.3, 0.07 + (i % 3) * 0.02, Math.cos(a) * 0.15, false);
    c.rotation.set(0.3 * Math.sin(i), 0, 0.4 * Math.cos(i));
    hoard.add(c);
  }
  hoard.position.set(0, 0.34, 0);
  add(hoard);
  // plank seams + base trim + feet
  for (const z of [D / 2 + 0.002, -D / 2 - 0.002]) for (let i = 1; i < 6; i++) add(mesh(boxGeo(), plankDark, 0.008, BODY_H - 0.06, 0.008, -W / 2 + (W / 6) * i, BODY_H / 2 + 0.01, z, false));
  add(mesh(boxGeo(), trim, W + 0.04, 0.07, D + 0.04, 0, 0.035, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(mesh(boxGeo(), band, 0.1, 0.1, 0.1, sx * (W / 2 - 0.04), 0.05, sz * (D / 2 - 0.04)));
  // body straps (front/back/sides wrap) + rivets
  for (const x of [-0.36, 0.36]) {
    add(mesh(boxGeo(), band, 0.1, BODY_H, D + 0.03, x, BODY_H / 2, 0));
    for (const z of [D / 2 + 0.018, -D / 2 - 0.018]) for (const y of [0.12, 0.38]) add(mesh(lowSphereGeo(), studM, 0.03, 0.03, 0.02, x, y, z, false));
  }
  // top rim
  add(mesh(boxGeo(), trim, W + 0.02, 0.03, wall + 0.02, 0, BODY_H + 0.0, D / 2 - wall / 2));
  add(mesh(boxGeo(), trim, W + 0.02, 0.03, wall + 0.02, 0, BODY_H + 0.0, -D / 2 + wall / 2));

  // ---- hinge pivot + lid
  const lid = new THREE.Group();
  lid.name = 'lid';
  lid.position.set(0, BODY_H + 0.015, -D / 2);
  root.add(lid);
  lid.add(rotated(mesh(cylGeo(), band, 0.045, W + 0.06, 0.045, 0, 0, 0.0, false), 0, 0, Math.PI / 2));
  const vault = new THREE.Mesh(vaultGeo('lid', W, D / 2, LID_H), plank);
  vault.castShadow = true;
  lid.add(vault);
  for (const x of [-0.36, 0.36]) {
    const b = new THREE.Mesh(vaultGeo('strap', 0.1, D / 2 + 0.018, LID_H + 0.018), band);
    b.position.x = x; b.castShadow = true;
    lid.add(b);
    lid.add(mesh(lowSphereGeo(), studM, 0.032, 0.032, 0.02, x, LID_H + 0.018, D / 2, false));
  }
  // lid plank seams (follow the curve as thin strips)
  for (const a of [0.45, 0.9, 1.35, 1.8, 2.25, 2.7]) {
    const y = Math.sin(a) * (LID_H + 0.004), z = D / 2 + Math.cos(a) * (D / 2 + 0.004);
    const s = mesh(boxGeo(), plankDark, W - 0.04, 0.008, 0.008, 0, y, z, false);
    s.rotation.x = a - Math.PI / 2 + Math.PI;
    lid.add(s);
  }
  lid.add(mesh(boxGeo(), trim, W + 0.03, 0.035, 0.035, 0, 0.0, D + 0.0, false));
  // lock: plate on the carcass front below the lid seam, keyhole, hasp tongue hanging from the lid
  add(mesh(boxGeo(), lockM, 0.17, 0.2, 0.035, 0, BODY_H - 0.06, D / 2 + 0.03));
  add(mesh(boxGeo(), dark, 0.03, 0.06, 0.012, 0, BODY_H - 0.1, D / 2 + 0.05, false));
  lid.add(mesh(boxGeo(), lockM, 0.1, 0.12, 0.03, 0, -0.02, D + 0.0, false));
  if (T.gem) {
    const gem = mesh(cachedGeo('gemOct', () => new THREE.OctahedronGeometry(0.5)), m('gem', T.gem, 0.2, 0.1, T.emissive, 0.9), 0.07, 0.09, 0.05, 0, 0.0, 0, false);
    gem.position.set(0, BODY_H - 0.04, D / 2 + 0.06);
    root.add(gem);
  }
  if (tier === 'royal') {
    for (const sx of [-1, 1]) {
      const finial = mesh(sphereGeo(), band, 0.07, 0.07, 0.07, sx * (W / 2 + 0.0), 0, D / 2, false);
      finial.position.set(sx * (W / 2), LID_H * 0.1, D / 2);
      lid.add(finial);
    }
    lid.add(mesh(cachedGeo('crownGem', () => new THREE.OctahedronGeometry(0.5)), m('gem', T.gem!, 0.2, 0.1, T.emissive, 0.9), 0.08, 0.1, 0.08, 0, LID_H + 0.02, D / 2, false));
  }
  if (tier === 'iron') {
    for (let i = 0; i < 5; i++) add(mesh(lowSphereGeo(), studM, 0.035, 0.035, 0.02, -0.4 + i * 0.2, 0.25, D / 2 + 0.03, false));
  }

  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).castShadow = true; (o as THREE.Mesh).receiveShadow = true; } });
  return { root, lid };
}
