import * as THREE from 'three';
import { G, mat, glow, mesh, grp, keep, makeRig, swing, type Rig } from './shared';

/** Malgrath the Hollow King (~3.5 m): armoured sorcerer-king, hollow floating crown, greatsword. */
export function createHollowKingModel(): Rig {
  const root = new THREE.Group();
  const plate = mat('#241f3d', { metal: 0.6, rough: 0.35, emissive: '#000000', ei: 1 }); plate.userData.noMerge = true;
  const plateD = mat('#16122a', { metal: 0.5, rough: 0.45, emissive: '#000000', ei: 1 }); plateD.userData.noMerge = true;
  const gold = mat('#d6aa45', { metal: 0.8, rough: 0.3 });
  const cloth = mat('#4a1d6a');
  const clothD = mat('#2a0f42');
  const vio = glow('#c46bff');
  const vioS = glow('#8a3cff', 0.35, true);
  const blade = mat('#bba6e8', { metal: 0.85, rough: 0.2, emissive: '#6a2fd0', ei: 0.5 });
  const wisp = glow('#6a2fd0', 0.35);

  const body = grp(root, 0, 1.75, 0);
  mesh(G.lathe([[0.0, -0.3], [0.34, -0.2], [0.5, 0.2], [0.62, 0.7], [0.52, 1.05], [0.2, 1.2]], 10), plate, 0, 0, 0, body, 1, 1, 0.78);
  mesh(G.cyl(0.45, 0.5, 0.12, 10), gold, 0, -0.12, 0, body);
  mesh(G.box(0.14, 0.8, 0.03), gold, 0, 0.6, 0.42, body);
  // chest crack glow
  const heart = keep(mesh(G.sphere(0.16, 8, 6), vio, 0, 0.65, 0.4, body, 1, 1.6, 0.5));
  mesh(G.box(0.5, 0.05, 0.03), gold, 0, 0.95, 0.4, body);
  // long tabard / skirt plates
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    mesh(G.box(0.3, 1.1, 0.06), i % 2 ? clothD : cloth, Math.sin(a) * 0.5, -0.8, Math.cos(a) * 0.4, body).rotation.set(Math.cos(a) * 0.15, a, Math.sin(a) * -0.15);
  }
  // cape
  const cape = grp(body, 0, 1.05, -0.35);
  mesh(G.box(1.2, 2.4, 0.05), clothD, 0, -1.2, -0.04, cape).rotation.x = 0.0;
  for (let i = -2; i <= 2; i++) mesh(G.cone(0.14, 0.5, 4), clothD, i * 0.24, -2.55 + (i % 2) * 0.1, -0.04, cape).rotation.x = Math.PI;
  // pauldrons with spikes
  for (const s of [-1, 1]) {
    mesh(G.sphere(0.42, 9, 7), plateD, s * 0.85, 1.0, 0, body, 1, 0.75, 1.1);
    mesh(G.torus(0.4, 0.05, 6, 14), gold, s * 0.85, 0.98, 0, body, 1, 1, 1).rotation.x = Math.PI / 2;
    for (let k = 0; k < 3; k++) mesh(G.cone(0.08, 0.5, 5), gold, s * (0.85 + k * 0.12), 1.3 + k * 0.05, -0.1 + k * 0.12, body).rotation.z = s * -(0.3 + k * 0.4);
  }
  // head: hollow helm with a dark void and glowing eyes
  const head = grp(body, 0, 1.55, 0.02);
  mesh(G.sphere(0.34, 10, 8), plate, 0, 0, 0, head, 1, 1.2, 1.05);
  mesh(G.box(0.4, 0.34, 0.1), mat('#05030a'), 0, 0.0, 0.3, head);
  for (const s of [-1, 1]) mesh(G.box(0.1, 0.045, 0.03), vio, s * 0.1, 0.05, 0.36, head).rotation.z = s * -0.3;
  mesh(G.box(0.05, 0.4, 0.04), gold, 0, 0.06, 0.34, head);
  // hollow floating crown
  const crown = grp(root, 0, 3.55, 0);
  mesh(G.torus(0.46, 0.06, 6, 24), gold, 0, 0, 0, crown).rotation.x = Math.PI / 2;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    mesh(G.cone(0.07, 0.45 + (i % 2) * 0.2, 5), gold, Math.sin(a) * 0.46, 0.25, Math.cos(a) * 0.46, crown);
    mesh(G.sphere(0.05, 6, 5), vio, Math.sin(a) * 0.46, 0.55 + (i % 2) * 0.2, Math.cos(a) * 0.46, crown);
  }
  const crownCore = keep(mesh(G.sphere(0.34, 10, 8), vioS, 0, 0.1, 0, crown));
  mesh(G.circle(0.42, 24), glow('#a45cff', 0.4, true), 0, 0.02, 0, crown).rotation.x = -Math.PI / 2;

  const legL = grp(body, -0.28, -0.3, 0);
  const legR = grp(body, 0.28, -0.3, 0);
  for (const l of [legL, legR]) {
    mesh(G.cyl(0.2, 0.15, 1.4, 8), plateD, 0, -0.75, 0, l);
    mesh(G.sphere(0.2, 7, 6), plate, 0, -0.78, 0.08, l, 1, 0.8, 1.2);
    mesh(G.box(0.3, 0.14, 0.55), plate, 0, -1.45, 0.12, l);
    mesh(G.cone(0.1, 0.3, 5), gold, 0, -1.45, 0.45, l).rotation.x = Math.PI / 2;
  }

  const mkArm = (s: number) => {
    const a = grp(body, s * 0.95, 0.95, 0);
    mesh(G.cyl(0.17, 0.14, 1.0, 8), plate, 0, -0.52, 0, a);
    mesh(G.sphere(0.17, 7, 5), gold, 0, -1.05, 0, a);
    return a;
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);
  const sword = grp(armR, 0, -1.08, 0);
  mesh(G.cyl(0.05, 0.05, 0.5, 6), mat('#2a1a12'), 0, 0.0, 0, sword);
  mesh(G.box(0.7, 0.1, 0.12), gold, 0, -0.3, 0, sword);
  mesh(G.box(0.2, 2.2, 0.05), blade, 0, -1.45, 0, sword);
  mesh(G.cone(0.1, 0.4, 4), blade, 0, -2.75, 0, sword, 1, 1, 0.25).rotation.x = Math.PI;
  mesh(G.box(0.03, 2.1, 0.07), vio, 0, -1.45, 0, sword);
  mesh(G.sphere(0.09, 6, 5), vio, 0, 0.3, 0, sword);
  // left hand: a swirling dark orb when casting
  const castOrb = grp(armL, 0, -1.3, 0.1);
  mesh(G.sphere(0.2, 8, 6), vio, 0, 0, 0, castOrb);
  mesh(G.sphere(0.4, 8, 6), vioS, 0, 0, 0, castOrb);

  // shadow wisps around his feet
  const wisps = grp(root, 0, 0, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    mesh(G.cone(0.2, 1.0, 5), wisp, Math.sin(a) * 0.9, 0.5, Math.cos(a) * 0.9, wisps);
  }

  const poses = {
    idle: { armR: -0.25, armL: -0.15, lean: 0, twist: 0, crouch: 0, orb: 0, crown: 0 },
    windup: { armR: -3.0, armL: -0.4, lean: -0.3, twist: 0, crouch: 0, orb: 0, crown: 0 },
    strike: { armR: -0.5, armL: -0.3, lean: 0.5, twist: 0, crouch: 0.15, orb: 0, crown: 0 },
    sweepWind: { armR: -1.57, armL: -0.4, lean: -0.1, twist: -1.5, crouch: 0.1, orb: 0, crown: 0 },
    sweep: { armR: -1.57, armL: -0.4, lean: 0.15, twist: 1.6, crouch: 0.1, orb: 0, crown: 0 },
    thrustWind: { armR: -1.4, armL: -0.6, lean: -0.35, twist: -0.5, crouch: 0.15, orb: 0, crown: 0 },
    thrust: { armR: -1.57, armL: -0.6, lean: 0.55, twist: 0.2, crouch: 0.1, orb: 0, crown: 0 },
    cast: { armR: -2.8, armL: -2.0, lean: -0.15, twist: 0, crouch: 0, orb: 1, crown: 0.5 },
    wave: { armR: -0.9, armL: -1.6, lean: 0.2, twist: 0, crouch: 0.1, orb: 1, crown: 0.3 },
    summon: { armR: -2.9, armL: -2.9, lean: -0.3, twist: 0, crouch: 0, orb: 1, crown: 1 },
    nova: { armR: -2.9, armL: -2.9, lean: -0.5, twist: 0, crouch: -0.1, orb: 1, crown: 2 },
    vanish: { armR: -0.4, armL: -0.4, lean: 0.2, twist: 0, crouch: 0.4, orb: 0, crown: 0 },
    recover: { armR: -0.5, armL: -0.3, lean: 0.25, twist: 0, crouch: 0.2, orb: 0, crown: 0 },
    hurt: { armR: -1.0, armL: -0.8, lean: -0.35, twist: 0, crouch: 0.1, orb: 0, crown: 0 },
    dead: { armR: -0.2, armL: -0.2, lean: 0.9, twist: 0, crouch: 1.0, orb: 0, crown: 0 },
  };
  const rig = makeRig(root, { body, crown, sword, castOrb, heart, crownCore, wisps }, poses, (c, t, move) => {
    body.position.y = 1.75 - c.crouch * 0.6 + Math.abs(Math.sin(t * 2.5)) * 0.06 * move + Math.sin(t * 1.3) * 0.03;
    body.rotation.x = c.lean;
    body.rotation.y = c.twist;
    armR.rotation.x = c.armR;
    armL.rotation.x = c.armL;
    armR.rotation.z = 0.1;
    armL.rotation.z = -0.15;
    swing(legL, legR, t, 2.8, 0.5, move);
    cape.rotation.x = 0.08 + move * 0.25 + Math.sin(t * 1.7) * 0.06;
    crown.position.y = 3.55 - c.crouch * 0.6 + Math.sin(t * 1.6) * 0.1 + c.crown * 0.35;
    crown.rotation.y = t * (0.8 + c.crown * 2.5);
    const cs = 1 + c.crown * 0.5 + Math.sin(t * 4) * 0.05;
    crownCore.scale.setScalar(cs);
    castOrb.scale.setScalar(Math.max(0.01, c.orb));
    heart.scale.set(1 + Math.sin(t * 3) * 0.15, 1.6, 0.5);
    wisps.rotation.y = -t * 0.7;
  });
  rig.tintMats = [plate, plateD];
  return rig;
}
