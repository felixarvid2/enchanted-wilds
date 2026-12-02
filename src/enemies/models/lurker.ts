import * as THREE from 'three';
import { G, mat, glow, mesh, grp, keep, makeRig, type Rig } from './shared';

/** Swamp lurker: a hulking amphibian that hides submerged. Origin at feet (waterline). */
export function createLurkerModel(): Rig {
  const root = new THREE.Group();
  const skin = mat('#3f8a62');
  const skinD = mat('#2a5f4a');
  const belly = mat('#9fcf6a');
  const slime = mat('#7fe08a', { emissive: '#3ac860', ei: 0.4 });
  const eyeM = mat('#ffd23a', { emissive: '#ffb000', ei: 0.7 });
  const black = mat('#15221c');
  const reed = mat('#5faa3a');

  const body = grp(root, 0, 0.55, 0);
  mesh(G.sphere(0.8, 12, 9), skin, 0, 0.1, -0.05, body, 1.1, 0.75, 1.25);
  mesh(G.sphere(0.55, 9, 7), belly, 0, -0.05, 0.4, body, 1, 0.7, 1);
  // warty bumps + reeds
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const x = Math.cos(a) * 0.55;
    const z = -0.2 + Math.sin(a) * 0.7;
    mesh(G.sphere(0.12 + (i % 3) * 0.03, 6, 5), skinD, x, 0.55 + (i % 2) * 0.05, z, body);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.1;
    const r = mesh(G.cone(0.05, 0.9 + (i % 3) * 0.25, 4), reed, Math.cos(a) * 0.35, 0.8, -0.5 + Math.sin(a) * 0.3, body);
    r.rotation.set(Math.sin(a) * 0.3 - 0.2, 0, Math.cos(a) * 0.3);
  }
  const head = grp(body, 0, 0.3, 0.85);
  mesh(G.sphere(0.5, 11, 8), skin, 0, 0, 0, head, 1.15, 0.7, 1);
  const jaw = grp(head, 0, -0.18, 0.15);
  mesh(G.sphere(0.45, 10, 6), skinD, 0, 0, 0.08, jaw, 1.1, 0.35, 1);
  for (let i = -2; i <= 2; i++) mesh(G.cone(0.04, 0.14, 4), mat('#f4efe0'), i * 0.14, 0.12, 0.38 - Math.abs(i) * 0.06, jaw);
  mesh(G.box(0.7, 0.04, 0.04), black, 0, 0.0, 0.5, head);
  for (const s of [-1, 1]) {
    mesh(G.sphere(0.17, 9, 7), eyeM, s * 0.3, 0.32, 0.12, head);
    mesh(G.box(0.03, 0.2, 0.03), black, s * 0.3, 0.33, 0.27, head);
  }
  const sac = keep(mesh(G.sphere(0.3, 9, 7), slime, 0, -0.24, 0.36, head));
  sac.userData.noTint = false;

  const mkArm = (s: number) => {
    const a = grp(body, s * 0.85, 0.15, 0.25);
    mesh(G.capsule(0.17, 0.55, 6), skin, 0, -0.3, 0, a);
    const hand = mesh(G.cone(0.32, 0.12, 4), skinD, 0, -0.78, 0.06, a, 1, 1, 1.2);
    hand.rotation.set(0, Math.PI / 4, 0);
    return a;
  };
  const armL = mkArm(-1);
  const armR = mkArm(1);

  const poses = {
    idle: { rise: 1, puff: 0, arms: 0.3, lean: 0, jaw: 0 },
    hidden: { rise: 0, puff: 0, arms: 0.3, lean: 0, jaw: 0 },
    emerge: { rise: 1, puff: 0, arms: -0.4, lean: -0.2, jaw: 0.3 },
    windup: { rise: 1, puff: 1, arms: 0.2, lean: -0.35, jaw: 0.1 },
    strike: { rise: 1, puff: 0, arms: 0.3, lean: 0.45, jaw: 0.7 },
    stompWind: { rise: 1, puff: 0, arms: -2.9, lean: -0.3, jaw: 0.5 },
    stomp: { rise: 1, puff: 0, arms: -0.2, lean: 0.4, jaw: 0.3 },
    recover: { rise: 1, puff: 0.2, arms: 0.2, lean: 0.15, jaw: 0 },
    notice: { rise: 1, puff: 0.5, arms: -1.2, lean: -0.2, jaw: 0.5 },
    hurt: { rise: 1, puff: 0, arms: -0.8, lean: -0.5, jaw: 0.6 },
    dead: { rise: 0, puff: 0, arms: 0.6, lean: 0.5, jaw: 0.8 },
  };
  return makeRig(root, { body, head }, poses, (c, t, move) => {
    body.position.y = 0.55 - (1 - c.rise) * 0.9 + Math.abs(Math.sin(t * 5)) * 0.05 * move;
    body.rotation.x = c.lean;
    armL.rotation.x = c.arms + Math.sin(t * 5) * 0.4 * move;
    armR.rotation.x = c.arms - Math.sin(t * 5) * 0.4 * move;
    jaw.rotation.x = c.jaw;
    const p = 1 + c.puff * 0.9 + Math.sin(t * 2.4) * 0.05;
    sac.scale.set(p, p, p);
  });
}
