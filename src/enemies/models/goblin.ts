import * as THREE from 'three';
import { G, mat, glow, mesh, grp, makeRig, swing, type Rig } from './shared';

/** Forest goblin: big ears, pointed nose, rusty club or throwing spear. Origin at feet, forward +Z. */
export function createGoblinModel(variant: 'club' | 'spear'): Rig {
  const root = new THREE.Group();
  const skin = mat(variant === 'spear' ? '#7acb52' : '#62b845');
  const skinD = mat('#478f34');
  const cloth = mat(variant === 'spear' ? '#b8453a' : '#9a6a30');
  const wood = mat('#7a4f2c');
  const iron = mat('#9a8a78', { metal: 0.5, rough: 0.5 });
  const rust = mat('#b0602c');
  const eye = glow('#ffe84a');
  const black = mat('#1d1a18');
  const white = mat('#f6f0dc');

  const body = grp(root, 0, 0.62, 0);
  mesh(G.sphere(0.34, 10, 8), skin, 0, 0.3, 0, body, 1, 1.15, 0.9);
  const belt = mesh(G.cyl(0.33, 0.36, 0.1, 10), mat('#4a3020'), 0, 0.06, 0, body);
  void belt;
  mesh(G.cone(0.4, 0.34, 10), cloth, 0, -0.08, 0, body).rotation.x = Math.PI; // loincloth skirt

  // head
  const head = grp(body, 0, 0.86, 0.05);
  mesh(G.sphere(0.27, 12, 9), skin, 0, 0, 0, head, 1.15, 1, 1.02);
  for (const s of [-1, 1]) {
    const ear = mesh(G.cone(0.12, 0.55, 6), skinD, s * 0.34, 0.06, -0.02, head, 1, 1, 0.35);
    ear.rotation.z = s * -(Math.PI / 2 + 0.35);
    ear.rotation.y = s * 0.2;
    mesh(G.cone(0.07, 0.35, 5), mat('#e88a7a'), s * 0.33, 0.06, 0.0, head, 1, 1, 0.3).rotation.z = ear.rotation.z;
    mesh(G.sphere(0.075, 8, 6), eye, s * 0.12, 0.06, 0.22, head);
    mesh(G.sphere(0.035, 6, 5), black, s * 0.12, 0.06, 0.29, head);
    mesh(G.cone(0.03, 0.09, 4), white, s * 0.07, -0.13, 0.24, head).rotation.x = Math.PI; // tusks
    const brow = mesh(G.box(0.15, 0.03, 0.05), skinD, s * 0.12, 0.15, 0.24, head);
    brow.rotation.z = s * 0.35;
  }
  mesh(G.cone(0.065, 0.22, 6), skinD, 0, -0.01, 0.3, head).rotation.x = Math.PI / 2;
  mesh(G.box(0.2, 0.04, 0.05), black, 0, -0.12, 0.24, head);

  // legs
  const legL = grp(body, -0.14, 0.02, 0);
  const legR = grp(body, 0.14, 0.02, 0);
  for (const l of [legL, legR]) {
    mesh(G.cyl(0.09, 0.07, 0.5, 6), skin, 0, -0.27, 0, l);
    mesh(G.box(0.15, 0.08, 0.26), skinD, 0, -0.58, 0.05, l);
  }

  // arms (hang along -y; negative x rotation swings forward/up)
  const armL = grp(body, -0.36, 0.52, 0);
  mesh(G.cyl(0.07, 0.06, 0.45, 6), skin, 0, -0.22, 0, armL);
  mesh(G.sphere(0.08, 6, 5), skinD, 0, -0.48, 0, armL);
  const armR = grp(body, 0.36, 0.52, 0);
  mesh(G.cyl(0.07, 0.06, 0.45, 6), skin, 0, -0.22, 0, armR);
  mesh(G.sphere(0.08, 6, 5), skinD, 0, -0.48, 0, armR);

  const club = grp(armR, 0, -0.5, 0);
  const spear = grp(armR, 0, -0.5, 0);
  // club: gnarled wood with iron studs
  mesh(G.cyl(0.05, 0.05, 0.3, 6), wood, 0, -0.1, 0, club);
  mesh(G.cyl(0.14, 0.07, 0.62, 7), wood, 0, -0.5, 0, club).rotation.z = 0.0;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    mesh(G.cone(0.04, 0.12, 4), iron, Math.sin(a) * 0.13, -0.58 - (i % 2) * 0.1, Math.cos(a) * 0.13, club).rotation.set(Math.cos(a) * 1.4, 0, -Math.sin(a) * 1.4);
  }
  mesh(G.cyl(0.07, 0.07, 0.04, 7), rust, 0, -0.38, 0, club);
  // spear: long shaft, leaf blade, feather
  mesh(G.cyl(0.025, 0.025, 1.5, 5), wood, 0, -0.55, 0, spear);
  mesh(G.cone(0.07, 0.3, 4), iron, 0, -1.4, 0, spear).rotation.x = Math.PI;
  mesh(G.cone(0.05, 0.2, 4), mat('#d03030'), 0, 0.12, 0, spear, 1, 1, 0.4);
  club.visible = variant === 'club';
  spear.visible = variant === 'spear';
  if (variant === 'club') mesh(G.box(0.26, 0.2, 0.2), mat('#c9a050'), 0, 0.55, -0.1, body); // little backpack sack
  club.rotation.x = 0;
  spear.rotation.x = 0;

  const poses = {
    idle: { armR: -0.35, armL: 0.15, lean: 0, twist: 0, crouch: 0, head: 0 },
    windup: { armR: -2.9, armL: -1.0, lean: -0.3, twist: 0, crouch: 0.15, head: -0.2 },
    strike: { armR: -0.1, armL: 0.4, lean: 0.55, twist: 0, crouch: 0.05, head: 0.2 },
    windup2: { armR: -1.6, armL: 0.6, lean: -0.1, twist: -0.9, crouch: 0.1, head: 0 },
    strike2: { armR: -1.5, armL: 0.6, lean: 0.25, twist: 0.9, crouch: 0.1, head: 0 },
    recover: { armR: -0.5, armL: 0.2, lean: 0.25, twist: 0, crouch: 0.1, head: 0.2 },
    throwWind: { armR: -2.3, armL: -0.6, lean: -0.35, twist: -0.5, crouch: 0, head: -0.1 },
    throw: { armR: -0.9, armL: 0.5, lean: 0.4, twist: 0.5, crouch: 0.05, head: 0.1 },
    notice: { armR: -2.8, armL: -2.8, lean: -0.2, twist: 0, crouch: 0, head: -0.25 },
    hurt: { armR: -1.4, armL: -1.2, lean: -0.55, twist: 0, crouch: 0.25, head: -0.3 },
    dead: { armR: -1.2, armL: -1.2, lean: -1.4, twist: 0, crouch: 0.3, head: -0.4 },
  };

  return makeRig(root, { body, head, club, spear }, poses, (c, t, move) => {
    body.position.y = 0.62 - c.crouch * 0.18 + Math.abs(Math.sin(t * 9)) * 0.05 * move;
    body.rotation.x = c.lean;
    body.rotation.y = c.twist;
    armR.rotation.x = c.armR;
    armL.rotation.x = c.armL;
    head.rotation.x = c.head;
    swing(legL, legR, t, 9, 0.8, move);
    if (move < 0.1) {
      armR.rotation.z = Math.sin(t * 2) * 0.05 + 0.1;
      armL.rotation.z = -0.1;
    }
  });
}
