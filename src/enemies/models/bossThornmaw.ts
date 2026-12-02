import * as THREE from 'three';
import { G, mat, glow, mesh, grp, makeRig, swing, type Rig } from './shared';

/** Thornmaw the Bramble Troll (~5 m): hunched mossy troll, bramble-covered back, thorny log club. */
export function createThornmawModel(): Rig {
  const root = new THREE.Group();
  const skin = mat('#6b9440', { emissive: '#000000', ei: 1 }); skin.userData.noMerge = true;
  const skinD = mat('#4a6f30', { emissive: '#000000', ei: 1 }); skinD.userData.noMerge = true;
  const belly = mat('#a6bf5c', { emissive: '#000000', ei: 1 }); belly.userData.noMerge = true;
  const bark = mat('#5a3a22');
  const barkL = mat('#7a5632');
  const vine = mat('#2f6a2a');
  const thorn = mat('#3a2616');
  const rose = mat('#ff4f7a', { emissive: '#ff2060', ei: 0.3 });
  const tusk = mat('#f4ecd0');
  const eye = glow('#ffb324');
  const black = mat('#1a1410');

  const body = grp(root, 0, 2.25, 0);
  // hunched torso
  const torso = grp(body, 0, 0, 0);
  mesh(G.sphere(1.35, 12, 9), skin, 0, 0.4, 0, torso, 1.1, 1.0, 0.95);
  mesh(G.sphere(1.0, 10, 8), belly, 0, -0.1, 0.65, torso, 1, 0.9, 0.7);
  mesh(G.sphere(1.0, 10, 8), skinD, 0, -0.9, 0, torso, 1.0, 0.7, 0.9); // hips
  // moss patches
  for (const [x, y, z, s] of [[-0.9, 1.4, 0.2, 0.5], [0.7, 1.55, 0.1, 0.42], [0, 1.75, -0.1, 0.35], [-1.2, 0.1, 0.5, 0.3]] as number[][])
    mesh(G.sphere(s, 8, 6), mat('#4fa83a'), x, y, z, torso, 1.4, 0.45, 1.3);
  // bramble back
  const back = grp(torso, 0, 0.7, -0.9);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 1.6 - Math.PI * 0.8;
    const rowY = (i % 4) * 0.45 - 0.4;
    const t = mesh(G.cone(0.14 + (i % 3) * 0.04, 1.0 + (i % 5) * 0.2, 5), thorn, Math.sin(a) * 1.0, rowY + 0.5, -0.25 - Math.cos(a) * 0.15, back);
    t.rotation.set(-0.9 - (i % 3) * 0.2, 0, -Math.sin(a) * 0.9);
  }
  for (let i = 0; i < 5; i++) {
    const v = mesh(G.tube([[-1.1, -0.6 + i * 0.2, 0.1], [-0.5, 0.2 + i * 0.1, -0.5], [0.4, 0.7 - i * 0.1, -0.55], [1.1, 0.0 + i * 0.25, 0.0]], 0.09, 14, 5), vine, 0, 0.3, -0.3, back);
    void v;
  }
  for (let i = 0; i < 6; i++) mesh(G.sphere(0.17, 6, 5), rose, Math.cos(i * 1.9) * 0.9, 0.5 + (i % 3) * 0.4, -0.7 - (i % 2) * 0.1, back);
  // head
  const head = grp(body, 0, 1.15, 1.05);
  mesh(G.sphere(0.62, 11, 8), skin, 0, 0, 0, head, 1.1, 0.95, 1.0);
  mesh(G.box(1.1, 0.16, 0.5), skinD, 0, 0.22, 0.4, head).rotation.x = 0.2; // brow
  mesh(G.sphere(0.26, 8, 6), skin, 0, -0.1, 0.55, head, 1.4, 0.8, 0.8); // nose
  mesh(G.cyl(0.5, 0.5, 0.18, 9), black, 0, -0.38, 0.42, head, 1, 1, 0.6);
  for (const s of [-1, 1]) {
    mesh(G.sphere(0.11, 8, 6), eye, s * 0.26, 0.08, 0.52, head);
    mesh(G.cone(0.1, 0.5, 5), tusk, s * 0.34, -0.2, 0.62, head).rotation.set(-0.5, 0, s * 0.15);
    const ear = mesh(G.cone(0.16, 0.7, 5), skinD, s * 0.66, 0.14, -0.05, head, 1, 1, 0.5);
    ear.rotation.z = s * -(Math.PI / 2 + 0.4);
    mesh(G.cone(0.08, 0.6, 5), mat('#4fa83a'), s * 0.3, 0.7, -0.1, head).rotation.z = s * -0.4;
  }
  for (let i = 0; i < 3; i++) mesh(G.sphere(0.1, 5, 4), rose, -0.2 + i * 0.2, 0.62, 0.0, head);

  // arms (pivot at shoulder), thick and long
  const mkArm = (s: number) => {
    const a = grp(body, s * 1.6, 1.0, 0.1);
    mesh(G.sphere(0.6, 9, 7), skin, 0, 0, 0, a);
    mesh(G.cyl(0.4, 0.34, 1.7, 8), skin, 0, -0.95, 0, a);
    mesh(G.sphere(0.5, 8, 6), skinD, 0, -1.85, 0, a);
    return a;
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);
  const club = grp(armR, 0, -1.95, 0);
  mesh(G.cyl(0.26, 0.3, 1.2, 8), bark, 0, 0.3, 0, club);
  mesh(G.cyl(0.62, 0.34, 2.6, 9), bark, 0, -1.4, 0, club);
  mesh(G.sphere(0.6, 9, 6), barkL, 0, -2.85, 0, club, 1, 0.5, 1);
  for (let i = 0; i < 12; i++) {
    const a = i * 2.1;
    const y = -0.7 - (i % 5) * 0.45;
    const r = 0.55;
    const sp = mesh(G.cone(0.1, 0.5, 5), thorn, Math.sin(a) * r, y, Math.cos(a) * r, club);
    sp.rotation.set(Math.cos(a) * 1.3, 0, -Math.sin(a) * 1.3);
  }

  // legs
  const legL = grp(body, -0.7, -1.0, 0);
  const legR = grp(body, 0.7, -1.0, 0);
  for (const l of [legL, legR]) {
    mesh(G.cyl(0.55, 0.45, 1.4, 8), skinD, 0, -0.7, 0, l);
    mesh(G.box(0.95, 0.35, 1.2), skin, 0, -1.2, 0.2, l);
    for (let i = -1; i <= 1; i++) mesh(G.cone(0.1, 0.25, 4), tusk, i * 0.28, -1.2, 0.85, l).rotation.x = Math.PI / 2;
  }

  const poses = {
    idle: { armR: -0.15, armL: 0.1, lean: 0.1, twist: 0, crouch: 0, headX: 0, glow: 0 },
    slamWind: { armR: -3.2, armL: -2.5, lean: -0.4, twist: 0, crouch: -0.15, headX: -0.3, glow: 0 },
    slam: { armR: -0.95, armL: -0.7, lean: 0.55, twist: 0, crouch: 0.3, headX: 0.3, glow: 0 },
    sweepWind: { armR: -1.57, armL: 0.4, lean: -0.05, twist: -1.3, crouch: 0.1, headX: 0, glow: 0 },
    sweep: { armR: -1.57, armL: 0.4, lean: 0.1, twist: 1.5, crouch: 0.1, headX: 0, glow: 0 },
    roar: { armR: -2.6, armL: -2.8, lean: -0.55, twist: 0, crouch: -0.1, headX: -0.5, glow: 0 },
    burstWind: { armR: -0.6, armL: -0.6, lean: -0.1, twist: 0, crouch: 0.6, headX: 0.2, glow: 0 },
    burst: { armR: -2.0, armL: -2.0, lean: -0.5, twist: 0, crouch: -0.1, headX: -0.3, glow: 0 },
    summon: { armR: -2.9, armL: -2.9, lean: -0.5, twist: 0, crouch: 0, headX: -0.4, glow: 0 },
    recover: { armR: -0.5, armL: -0.2, lean: 0.4, twist: 0, crouch: 0.2, headX: 0.2, glow: 0 },
    hurt: { armR: -0.8, armL: -0.8, lean: -0.3, twist: 0, crouch: 0.1, headX: -0.2, glow: 0 },
    dead: { armR: 0.3, armL: 0.3, lean: 1.0, twist: 0, crouch: 1.2, headX: 0.6, glow: 0 },
  };
  const rig = makeRig(root, { body, head, club }, poses, (c, t, move) => {
    body.position.y = 2.25 - c.crouch * 0.8 + Math.abs(Math.sin(t * 2.4)) * 0.12 * move + Math.sin(t * 1.2) * 0.04;
    torso.rotation.x = c.lean;
    body.rotation.y = c.twist;
    head.rotation.x = c.headX;
    armR.rotation.x = c.armR;
    armL.rotation.x = c.armL;
    armR.rotation.z = 0.12;
    armL.rotation.z = -0.12;
    swing(legL, legR, t, 2.4, 0.5, move);
    legL.position.y = legR.position.y = -1.0 + c.crouch * 0.3;
  });
  rig.tintMats = [skin, skinD, belly];
  return rig;
}
