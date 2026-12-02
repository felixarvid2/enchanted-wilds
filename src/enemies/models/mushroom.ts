import * as THREE from 'three';
import { G, mat, glow, mesh, grp, makeRig, type Rig } from './shared';

/** Hopping mushroom creature. `cap` is the cap colour. Origin at feet. */
export function createMushroomModel(cap: string, spots: string, glowSpots: boolean): Rig {
  const root = new THREE.Group();
  const stem = mat('#f1e3c2');
  const stemD = mat('#d8c196');
  const capM = mat(cap);
  const spotM = glowSpots ? glow(spots) : mat(spots);
  const black = mat('#241a1a');
  const white = mat('#ffffff');

  const body = grp(root, 0, 0, 0);
  mesh(G.lathe([[0.0, 0.02], [0.26, 0.04], [0.31, 0.2], [0.26, 0.45], [0.2, 0.62], [0.0, 0.66]], 10), stem, 0, 0, 0, body);
  // feet
  for (const s of [-1, 1]) mesh(G.sphere(0.12, 7, 5), stemD, s * 0.16, 0.07, 0.08, body, 1.1, 0.6, 1.4);

  const capG = grp(body, 0, 0.6, 0);
  mesh(G.hemi(0.62, 14, 7), capM, 0, 0, 0, capG, 1, 0.78, 1);
  mesh(G.cyl(0.6, 0.3, 0.09, 14), stemD, 0, -0.01, 0, capG);
  // spots on cap surface
  const spotDirs: [number, number][] = [[0.35, 0], [0.7, 1.1], [0.75, 2.4], [0.65, 3.7], [0.8, 5.0], [0.3, 2.0], [0.9, 0.2]];
  for (const [pol, az] of spotDirs) {
    const r = 0.62;
    const x = Math.sin(pol) * Math.cos(az) * r;
    const z = Math.sin(pol) * Math.sin(az) * r;
    const y = Math.cos(pol) * r * 0.78;
    const s = mesh(G.sphere(0.1, 7, 5), spotM, x, y, z, capG, 1, 0.5, 1);
    s.lookAt(x * 2, y * 2 + 2, z * 2);
  }
  // face
  const face = grp(body, 0, 0.42, 0.24);
  for (const s of [-1, 1]) {
    mesh(G.sphere(0.075, 8, 6), white, s * 0.1, 0.03, 0, face);
    mesh(G.sphere(0.04, 6, 5), black, s * 0.1, 0.03, 0.05, face);
    mesh(G.sphere(0.05, 6, 5), mat('#ff9aa8'), s * 0.19, -0.06, -0.02, face, 1, 0.6, 0.5);
    const arm = mesh(G.capsule(0.05, 0.14, 5), stemD, s * 0.33, -0.08, -0.12, body);
    arm.rotation.z = s * 0.5;
  }
  mesh(G.box(0.1, 0.03, 0.03), black, 0, -0.09, 0.03, face);

  const poses = {
    idle: { squash: 0, lean: 0, puff: 0, tilt: 0 },
    windup: { squash: 0.55, lean: -0.1, puff: 0, tilt: 0 },
    strike: { squash: -0.4, lean: 0.1, puff: 1, tilt: 0 },
    recover: { squash: 0.15, lean: 0, puff: 0.3, tilt: 0 },
    air: { squash: -0.3, lean: 0.15, puff: 0, tilt: 0.1 },
    notice: { squash: -0.35, lean: 0, puff: 0, tilt: 0.15 },
    hurt: { squash: 0.4, lean: -0.4, puff: 0, tilt: -0.25 },
    dead: { squash: 0.8, lean: -1.0, puff: 0, tilt: 0 },
  };
  return makeRig(root, { body, capG }, poses, (c, t) => {
    const sq = c.squash + Math.sin(t * 3) * 0.02;
    body.scale.set(1 + sq * 0.35, 1 - sq * 0.4, 1 + sq * 0.35);
    body.rotation.x = c.lean;
    capG.rotation.z = c.tilt + Math.sin(t * 2.2) * 0.03;
    const p = 1 + c.puff * 0.18;
    capG.scale.set(p, 1, p);
  });
}
