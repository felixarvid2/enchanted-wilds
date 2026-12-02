import * as THREE from 'three';
import { G, mat, glow, mesh, grp, keep, makeRig, swing, type Rig } from './shared';

/** The Prism Colossus (~5.5 m): a crystal golem wrapped in carved stone armour that shatters in the last phase. */
export function createColossusModel(): Rig {
  const root = new THREE.Group();
  const cry = mat('#7a63e8', { emissive: '#4a2fd0', ei: 0.45, rough: 0.25, metal: 0.25 });
  const cryL = mat('#a08dff', { emissive: '#7a60ff', ei: 0.5, rough: 0.2, metal: 0.2 });
  const cryP = mat('#e66be0', { emissive: '#d030c0', ei: 0.5, rough: 0.25 });
  const cryC = mat('#5fe0ff', { emissive: '#20b0e8', ei: 0.5, rough: 0.2 });
  const stone = mat('#7c7896', { rough: 0.95 });
  const stoneD = mat('#58547a', { rough: 1 });
  const coreM = glow('#ffd0ff');
  const eye = glow('#ffffff');

  const body = grp(root, 0, 2.5, 0);
  mesh(G.cyl(1.55, 0.95, 2.3, 6), cry, 0, 0.9, 0, body);
  mesh(G.oct(1.0, 0), cryL, 0, -0.3, 0, body, 1.3, 0.9, 1.0);
  // heart core, visible between armour plates
  const core = keep(mesh(G.sphere(0.5, 12, 9), coreM, 0, 1.0, 0.85, body));
  mesh(G.sphere(1.0, 10, 8), glow('#ff6af0', 0.22, true), 0, 1.0, 0.85, body);
  // crystal spikes growing from the back and shoulders
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const c = mesh(G.cone(0.28 + (i % 3) * 0.08, 1.3 + (i % 4) * 0.4, 6), i % 2 ? cryP : cryC, Math.sin(a) * 1.05, 1.9 + (i % 3) * 0.15, -0.5 + Math.cos(a) * 0.5, body);
    c.rotation.set(-0.5 + Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.5);
  }
  // head
  const head = grp(body, 0, 2.4, 0.25);
  mesh(G.oct(0.62, 0), cryL, 0, 0, 0, head, 1, 1.15, 1);
  for (const s of [-1, 1]) {
    mesh(G.box(0.26, 0.09, 0.05), eye, s * 0.2, 0.05, 0.4, head).rotation.z = s * -0.25;
    mesh(G.cone(0.14, 0.9, 5), cryC, s * 0.4, 0.55, -0.1, head).rotation.z = s * -0.35;
  }
  mesh(G.cone(0.16, 0.8, 5), cryP, 0, 0.7, 0, head);

  const mkArm = (s: number) => {
    const a = grp(body, s * 1.95, 1.7, 0);
    mesh(G.ico(0.7, 0), cryL, 0, 0, 0, a, 1, 1, 1);
    for (let i = 0; i < 3; i++) mesh(G.cone(0.2, 0.9, 5), i % 2 ? cryP : cryC, s * 0.3 * i, 0.5, 0.1 * i - 0.1, a).rotation.z = -s * (0.3 + i * 0.2);
    mesh(G.cyl(0.46, 0.4, 1.8, 6), cry, 0, -1.1, 0, a);
    const fist = grp(a, 0, -2.2, 0);
    mesh(G.ico(0.75, 0), cryL, 0, 0, 0.0, fist, 1, 1.05, 1);
    for (let i = 0; i < 5; i++) mesh(G.cone(0.14, 0.45, 5), cryC, Math.cos(i * 1.3) * 0.5, -0.2, Math.sin(i * 1.3) * 0.5, fist).rotation.x = Math.PI;
    return a;
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);

  const legL = grp(body, -0.8, -0.9, 0);
  const legR = grp(body, 0.8, -0.9, 0);
  for (const l of [legL, legR]) {
    mesh(G.cyl(0.62, 0.74, 1.8, 6), cry, 0, -0.8, 0, l);
    mesh(G.box(1.3, 0.5, 1.7), stoneD, 0, -1.65, 0.2, l);
    mesh(G.cone(0.2, 0.7, 5), cryP, 0, -0.1, 0.65, l).rotation.x = 1.2;
  }

  // stone armour shell (shatters in phase 3)
  const armor = grp(body, 0, 0, 0);
  mesh(G.box(2.1, 1.3, 1.0), stone, 0, 0.55, 0.05, armor).position.z = -0.35;
  mesh(G.box(1.5, 0.9, 0.3), stone, 0, 0.1, 1.05, armor).rotation.x = -0.1;
  mesh(G.box(1.5, 0.9, 0.3), stone, 0, 1.75, 0.95, armor).rotation.x = 0.1;
  for (const s of [-1, 1]) {
    mesh(G.box(1.0, 0.5, 1.0), stone, s * 1.95, 2.25, 0, armor).rotation.z = s * -0.3;
    mesh(G.box(0.7, 0.9, 0.6), stoneD, s * 1.95, 0.0, 0.0, armor).visible = true;
    mesh(G.box(0.8, 0.8, 0.8), stone, s * 1.95, -0.3, 0, armor);
  }
  mesh(G.box(0.7, 0.14, 0.02), glow('#7fe8ff'), 0, 0.6, 1.22, armor);
  mesh(G.box(0.14, 0.8, 0.02), glow('#7fe8ff'), 0, 0.6, 1.22, armor);
  // arm armour rides on the arm groups
  const armArmor = [armL, armR].map((a) => {
    const g = grp(a, 0, 0, 0);
    mesh(G.box(0.75, 1.0, 0.75), stone, 0, -1.2, 0, g);
    mesh(G.box(0.45, 0.15, 0.02), glow('#7fe8ff'), 0, -1.0, 0.39, g);
    return g;
  });

  // orbiting crystals (phase 2+)
  const orbit = grp(root, 0, 3.0, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const g = grp(orbit, Math.cos(a) * 3.1, Math.sin(i * 1.7) * 0.7, Math.sin(a) * 3.1);
    mesh(G.cone(0.25, 1.0, 5), i % 2 ? cryP : cryC, 0, 0.5, 0, g);
    mesh(G.cone(0.25, 0.6, 5), i % 2 ? cryP : cryC, 0, -0.3, 0, g).rotation.x = Math.PI;
    g.rotation.z = 0.3;
  }
  orbit.visible = false;

  const poses = {
    idle: { armR: 0.1, armL: 0.1, lean: 0, twist: 0, crouch: 0, glow: 1 },
    slamWind: { armR: -3.0, armL: -3.0, lean: -0.35, twist: 0, crouch: -0.1, glow: 1.5 },
    slam: { armR: -0.5, armL: -0.5, lean: 0.5, twist: 0, crouch: 0.4, glow: 2.0 },
    punchWind: { armR: -2.0, armL: 0.4, lean: -0.3, twist: -0.4, crouch: 0.1, glow: 1.4 },
    punch: { armR: -1.45, armL: 0.3, lean: 0.35, twist: 0.5, crouch: 0.15, glow: 2 },
    cast: { armR: -2.2, armL: -2.2, lean: -0.3, twist: 0, crouch: -0.1, glow: 2 },
    fan: { armR: -1.4, armL: -1.4, lean: 0.2, twist: 0, crouch: 0, glow: 2 },
    summon: { armR: -2.9, armL: -2.9, lean: -0.4, twist: 0, crouch: 0, glow: 2.5 },
    roar: { armR: -2.5, armL: -2.5, lean: -0.5, twist: 0, crouch: -0.1, glow: 2.5 },
    recover: { armR: -0.3, armL: -0.3, lean: 0.3, twist: 0, crouch: 0.2, glow: 1 },
    hurt: { armR: -0.8, armL: -0.4, lean: -0.2, twist: 0, crouch: 0.1, glow: 0.5 },
    dead: { armR: 0.3, armL: 0.3, lean: 0.4, twist: 0, crouch: 1.6, glow: 0 },
  };
  const rig = makeRig(root, { body, armor, orbit, core, head }, poses, (c, t, move) => {
    body.position.y = 2.5 - c.crouch * 0.9 + Math.abs(Math.sin(t * 2)) * 0.1 * move + Math.sin(t) * 0.04;
    body.rotation.x = c.lean;
    body.rotation.y = c.twist;
    armR.rotation.x = c.armR;
    armL.rotation.x = c.armL;
    armR.rotation.z = 0.1;
    armL.rotation.z = -0.1;
    swing(legL, legR, t, 2, 0.45, move);
    core.scale.setScalar(Math.max(0.2, c.glow * 0.8 + Math.sin(t * 5) * 0.08));
    orbit.rotation.y = t * 0.9;
    orbit.position.y = 3.0 + Math.sin(t * 1.6) * 0.15;
    head.rotation.y = Math.sin(t * 0.6) * 0.1;
  });
  rig.parts.armArmor0 = armArmor[0];
  rig.parts.armArmor1 = armArmor[1];
  rig.tintMats = [cry, cryL];
  return rig;
}
