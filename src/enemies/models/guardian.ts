import * as THREE from 'three';
import { G, mat, glow, mesh, grp, makeRig, swing, type Rig } from './shared';

/** Stone guardian: mossy runic golem, ~3 m tall. */
export function createGuardianModel(rune = '#5ff0d0', stoneCol = '#8f9a92'): Rig {
  const root = new THREE.Group();
  const stone = mat(stoneCol, { rough: 0.95 });
  const stoneD = mat(new THREE.Color(stoneCol).multiplyScalar(0.68).getStyle(), { rough: 1 });
  const moss = mat('#4d9a3a');
  const mossL = mat('#7cc443');
  const runeM = glow(rune);
  const eye = glow('#ffffff');

  const body = grp(root, 0, 1.2, 0);
  mesh(G.box(1.25, 1.2, 0.85), stone, 0, 0.65, 0, body).rotation.y = 0.0;
  mesh(G.box(0.95, 0.5, 0.75), stoneD, 0, -0.05, 0, body);
  // chest rune
  const runeG = grp(body, 0, 0.7, 0.44);
  mesh(G.ring(0.14, 0.2, 6), runeM, 0, 0, 0, runeG);
  mesh(G.box(0.05, 0.36, 0.01), runeM, 0, 0, 0, runeG);
  mesh(G.box(0.3, 0.05, 0.01), runeM, 0, 0.05, 0, runeG);
  // moss patches
  for (const [x, y, z, s] of [[-0.4, 1.28, 0.1, 0.4], [0.35, 1.3, -0.2, 0.34], [0.0, 0.1, 0.4, 0.22], [-0.55, 0.5, 0.35, 0.2]] as number[][])
    mesh(G.sphere(s, 7, 5), moss, x, y, z, body, 1.3, 0.45, 1.1);
  mesh(G.sphere(0.14, 6, 4), mossL, 0.2, 1.33, 0.1, body, 1.3, 0.5, 1.1);
  // head
  const head = grp(body, 0, 1.55, 0.1);
  mesh(G.box(0.55, 0.5, 0.5), stone, 0, 0, 0, head);
  mesh(G.box(0.6, 0.12, 0.54), stoneD, 0, 0.3, 0, head); // brow ledge
  for (const s of [-1, 1]) {
    mesh(G.box(0.12, 0.06, 0.04), eye, s * 0.13, 0.08, 0.26, head);
    mesh(G.cone(0.07, 0.3, 5), mossL, s * 0.2, 0.34, 0, head);
  }
  mesh(G.box(0.28, 0.05, 0.03), stoneD, 0, -0.12, 0.26, head);

  // arms: boulder shoulder, thick arm, big fist
  const mkArm = (s: number) => {
    const sh = grp(body, s * 0.88, 1.12, 0);
    mesh(G.ico(0.38, 0), stone, 0, 0.04, 0, sh);
    mesh(G.sphere(0.2, 6, 4), moss, s * 0.05, 0.36, 0.05, sh, 1.4, 0.5, 1.4);
    mesh(G.box(0.42, 1.0, 0.42), stoneD, 0, -0.55, 0, sh);
    const fist = mesh(G.box(0.62, 0.55, 0.62), stone, 0, -1.2, 0.05, sh);
    fist.rotation.y = 0.2;
    mesh(G.box(0.5, 0.06, 0.02), runeM, 0, -0.5, 0.22, sh);
    return sh;
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);

  const legL = grp(body, -0.35, 0.0, 0);
  const legR = grp(body, 0.35, 0.0, 0);
  for (const l of [legL, legR]) {
    mesh(G.box(0.5, 0.9, 0.5), stoneD, 0, -0.45, 0, l);
    mesh(G.box(0.62, 0.3, 0.8), stone, 0, -1.05, 0.1, l);
  }

  const poses = {
    idle: { armR: 0.05, armL: 0.05, lean: 0, glow: 0.8, drop: 0 },
    windup: { armR: -3.0, armL: -3.0, lean: -0.3, glow: 1.6, drop: 0 },
    strike: { armR: -0.4, armL: -0.4, lean: 0.4, glow: 2.2, drop: 0.15 },
    recover: { armR: -0.3, armL: -0.3, lean: 0.35, glow: 0.6, drop: 0.1 },
    notice: { armR: -0.9, armL: -0.9, lean: -0.15, glow: 1.8, drop: 0 },
    hurt: { armR: -0.5, armL: -0.2, lean: -0.2, glow: 0.4, drop: 0 },
    dead: { armR: 0.8, armL: 0.8, lean: 0.5, glow: 0, drop: 0.7 },
  };
  return makeRig(root, { body, runeG }, poses, (c, t, move) => {
    body.position.y = 1.2 - c.drop - Math.abs(Math.sin(t * 3)) * 0.05 * move;
    body.rotation.x = c.lean;
    body.rotation.z = Math.sin(t * 3) * 0.03 * move;
    armR.rotation.x = c.armR + Math.sin(t * 1.5) * 0.03;
    armL.rotation.x = c.armL - Math.sin(t * 1.5) * 0.03;
    swing(legL, legR, t, 3, 0.5, move);
    runeG.scale.setScalar(Math.max(0.01, c.glow + Math.sin(t * 4) * 0.1));
  });
}
