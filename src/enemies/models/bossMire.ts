import * as THREE from 'three';
import { G, mat, glow, mesh, grp, keep, makeRig, type Rig } from './shared';

/** Morwen the Mire Queen (~4 m): a swamp witch hovering above a giant lily / root throne. */
export function createMireQueenModel(): Rig {
  const root = new THREE.Group();
  const pad = mat('#3f8f4a');
  const padD = mat('#2c6a3c');
  const petal = mat('#ffb0d8', { emissive: '#ff5fa8', ei: 0.15 });
  const petalD = mat('#e070b0');
  const wood = mat('#4a3322');
  const woodL = mat('#6a4a30');
  const robe = mat('#2a6a5c'); robe.userData.noMerge = true;
  const robeD = mat('#1c4a44');
  const skin = mat('#bfe6b4'); skin.userData.noMerge = true;
  const hairM = mat('#2f7a3a');
  const teal = glow('#7ffff0');
  const bloomM = mat('#7ffff0', { emissive: '#30e8d0', ei: 0.9 });

  // --- throne (static): lily pad, petals, roots
  const throne = grp(root, 0, 0, 0);
  mesh(G.cyl(3.0, 3.2, 0.3, 18), pad, 0, 0.15, 0, throne);
  mesh(G.cyl(2.2, 2.4, 0.25, 16), padD, 0, 0.4, 0, throne);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const p = grp(throne, Math.sin(a) * 1.7, 0.4, Math.cos(a) * 1.7);
    p.rotation.y = a;
    const m = mesh(G.sphere(1.0, 8, 6), i % 2 ? petal : petalD, 0, 1.2, 0, p, 0.45, 1.4, 0.12);
    m.rotation.x = -0.35;
    mesh(G.cone(0.14, 0.5, 5), mat('#ffe8f4'), 0, 2.6, 0.2, p);
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    const r = 2.8;
    const x0 = Math.sin(a) * r;
    const z0 = Math.cos(a) * r;
    mesh(G.tube([[x0, 0.3, z0], [x0 * 0.7 + 0.4, 1.6 + (i % 3) * 0.5, z0 * 0.7], [x0 * 0.4, 3.0 + (i % 2) * 0.6, z0 * 0.4 - 0.3], [x0 * 0.3, 3.5, z0 * 0.3]], 0.17, 16, 6), i % 2 ? wood : woodL, 0, 0, 0, throne);
    mesh(G.sphere(0.2, 7, 5), bloomM, x0 * 0.3, 3.55, z0 * 0.3, throne);
  }
  // little glowing blossoms around the pad
  for (let i = 0; i < 8; i++) mesh(G.sphere(0.14, 6, 5), bloomM, Math.sin(i * 0.8) * 3.0, 0.4, Math.cos(i * 0.8) * 3.0, throne);

  // --- the witch (hovers)
  const witch = grp(root, 0, 2.0, 0);
  const robeM = mesh(G.lathe([[0.0, -1.8], [0.2, -1.4], [0.55, -0.6], [0.65, 0.1], [0.5, 0.7], [0.35, 1.0], [0.0, 1.05]], 12), robe, 0, 0, 0, witch);
  void robeM;
  // tattered root-like robe tendrils
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    mesh(G.cone(0.14, 1.0 + (i % 3) * 0.4, 5), robeD, Math.sin(a) * 0.5, -1.2, Math.cos(a) * 0.5, witch).rotation.x = Math.PI;
  }
  mesh(G.cyl(0.5, 0.5, 0.1, 10), mat('#7ffff0', { emissive: '#30e8d0', ei: 0.5 }), 0, 0.2, 0, witch);
  const head = grp(witch, 0, 1.35, 0.05);
  mesh(G.sphere(0.3, 10, 8), skin, 0, 0, 0, head, 0.95, 1.1, 0.95);
  mesh(G.cone(0.05, 0.16, 4), skin, 0, -0.03, 0.3, head).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) {
    mesh(G.sphere(0.07, 7, 5), teal, s * 0.11, 0.05, 0.24, head, 1.2, 0.8, 0.6);
    const ear = mesh(G.cone(0.06, 0.3, 4), skin, s * 0.3, 0.05, 0, head);
    ear.rotation.z = s * -1.2;
  }
  // crown of antler branches with blossoms
  for (let i = 0; i < 7; i++) {
    const a = ((i - 3) / 6) * Math.PI * 0.9;
    const b = mesh(G.cone(0.05, 0.7 + (i % 2) * 0.3, 4), wood, Math.sin(a) * 0.22, 0.38, -0.08, head);
    b.rotation.z = -a * 0.9;
    mesh(G.sphere(0.07, 6, 5), bloomM, Math.sin(a) * 0.5, 0.85 + (i % 2) * 0.1, -0.08, head);
  }
  // hair: long vine strands
  const hair: THREE.Mesh[] = [];
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.1;
    hair.push(keep(mesh(G.tube([[x, 0.2, -0.2], [x * 2.5, -0.5, -0.45], [x * 3, -1.4, -0.4], [x * 3.5, -2.2, -0.2]], 0.045, 10, 5), hairM, 0, 0, 0, head)));
  }
  // arms
  const mkArm = (s: number) => {
    const a = grp(witch, s * 0.5, 0.85, 0);
    mesh(G.cyl(0.1, 0.08, 0.8, 6), skin, 0, -0.4, 0, a);
    mesh(G.cone(0.38, 0.9, 6), robe, 0, -0.2, 0, a, 0.5, 0.8, 0.5).rotation.x = Math.PI;
    mesh(G.sphere(0.11, 7, 5), skin, 0, -0.85, 0, a);
    for (let k = 0; k < 3; k++) mesh(G.cone(0.025, 0.2, 4), skin, (k - 1) * 0.05, -0.97, 0.03, a).rotation.x = Math.PI;
    return a;
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);
  // staff in the right hand
  const staff = grp(armR, 0, -0.85, 0);
  mesh(G.cyl(0.04, 0.05, 2.6, 6), wood, 0, 0.3, 0, staff);
  const orb = keep(mesh(G.sphere(0.24, 10, 8), teal, 0, 1.7, 0, staff));
  mesh(G.sphere(0.5, 10, 8), glow('#40ffd8', 0.25, true), 0, 1.7, 0, staff);
  for (let i = 0; i < 4; i++) mesh(G.cone(0.04, 0.4, 4), wood, Math.sin(i * 1.57) * 0.18, 1.55, Math.cos(i * 1.57) * 0.18, staff).rotation.set(Math.cos(i * 1.57) * 0.4, 0, -Math.sin(i * 1.57) * 0.4);

  const poses = {
    idle: { armR: -0.2, armL: -0.2, lean: 0, sink: 0, rise: 0, spread: 0 },
    cast: { armR: -2.0, armL: -2.0, lean: -0.2, sink: 0, rise: 0.4, spread: 0.3 },
    volley: { armR: -1.4, armL: -0.4, lean: 0.25, sink: 0, rise: 0.2, spread: 0 },
    pool: { armR: -2.8, armL: -2.8, lean: -0.3, sink: 0, rise: 0.8, spread: 0.6 },
    slam: { armR: -0.2, armL: -0.2, lean: 0.4, sink: 0, rise: -0.3, spread: 0.2 },
    summon: { armR: -2.9, armL: -2.9, lean: -0.3, sink: 0, rise: 1.0, spread: 0.8 },
    submerge: { armR: -0.2, armL: -0.2, lean: 0, sink: 1, rise: 0, spread: 0 },
    recover: { armR: -0.3, armL: -0.2, lean: 0.1, sink: 0, rise: -0.2, spread: 0 },
    hurt: { armR: -1.0, armL: -1.0, lean: -0.4, sink: 0, rise: 0, spread: 0 },
    dead: { armR: 0.3, armL: 0.3, lean: 0.8, sink: 1, rise: -1, spread: 0 },
  };
  const rig = makeRig(root, { witch, throne, orb }, poses, (c, t) => {
    witch.position.y = 2.0 + c.rise + Math.sin(t * 1.6) * 0.18 - c.sink * 4.2;
    witch.rotation.x = c.lean;
    armR.rotation.x = c.armR;
    armL.rotation.x = c.armL;
    armR.rotation.z = 0.35 + c.spread * 0.5;
    armL.rotation.z = -0.35 - c.spread * 0.5;
    for (let i = 0; i < hair.length; i++) hair[i].rotation.x = Math.sin(t * 1.8 + i) * 0.12;
    orb.scale.setScalar(1 + c.rise * 0.4 + Math.sin(t * 4) * 0.08);
    throne.rotation.y = Math.sin(t * 0.3) * 0.03;
  });
  rig.tintMats = [robe, skin];
  return rig;
}
