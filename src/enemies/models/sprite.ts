import * as THREE from 'three';
import { G, mat, glow, mesh, grp, makeRig, type Rig } from './shared';

/** Crystal wisp: a floating cluster of crystals around a glowing core. Origin at the base (hover offset applied by owner). */
export function createSpriteModel(color: string, core: string): Rig {
  const root = new THREE.Group();
  const cry = mat(color, { emissive: color, ei: 0.55, rough: 0.25, metal: 0.2 });
  const cryD = mat(new THREE.Color(color).multiplyScalar(0.7).getStyle(), { emissive: color, ei: 0.35, rough: 0.3 });
  const body = grp(root, 0, 0.8, 0);
  const coreM = mesh(G.oct(0.34, 0), cry, 0, 0, 0, body, 0.8, 1.5, 0.8);
  mesh(G.sphere(0.11, 8, 6), glow(core), 0, 0, 0, body);
  const halo = mesh(G.sphere(0.62, 12, 9), glow(color, 0.1, true), 0, 0, 0, body);
  halo.userData.noTint = true;
  // pair of small face-like glints
  for (const s of [-1, 1]) mesh(G.sphere(0.05, 6, 5), glow('#ffffff'), s * 0.1, 0.1, 0.22, body, 1, 1.4, 0.6);

  const orbit = grp(body, 0, 0, 0);
  const shards: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const g = grp(orbit, Math.cos(a) * 0.62, Math.sin(i * 2.1) * 0.25, Math.sin(a) * 0.62);
    const s = mesh(G.cone(0.1, 0.42, 5), i % 2 ? cry : cryD, 0, 0, 0, g);
    mesh(G.cone(0.1, 0.22, 5), i % 2 ? cry : cryD, 0, -0.3, 0, g).rotation.x = Math.PI;
    g.rotation.set(Math.sin(i) * 0.5, 0, Math.cos(i) * 0.5);
    shards.push(s);
  }
  // wispy tail
  for (let i = 1; i <= 3; i++) mesh(G.cone(0.2 - i * 0.04, 0.4, 5), cryD, 0, -0.55 - i * 0.22, 0, body).rotation.x = Math.PI;

  const poses = {
    idle: { charge: 0, spin: 1, lunge: 0 },
    windup: { charge: 1, spin: 4, lunge: -0.3 },
    strike: { charge: 0.2, spin: 2, lunge: 0.5 },
    recover: { charge: 0, spin: 1, lunge: 0 },
    notice: { charge: 0.4, spin: 3, lunge: 0 },
    hurt: { charge: 0, spin: 6, lunge: -0.6 },
    dead: { charge: 1, spin: 10, lunge: 0 },
  };
  let spinA = 0;
  return makeRig(root, { body, orbit }, poses, (c, t) => {
    spinA += c.spin * 0.016;
    orbit.rotation.y = spinA;
    orbit.rotation.x = Math.sin(t * 0.8) * 0.2;
    const s = 1 + c.charge * 0.5 + Math.sin(t * 6) * 0.05;
    coreM.scale.set(0.8 * s, 1.5 * s, 0.8 * s);
    halo.scale.setScalar(1 + c.charge * 0.9);
    body.position.y = 0.8 + Math.sin(t * 2.2) * 0.08;
    body.position.z = c.lunge * 0.3;
    for (let i = 0; i < shards.length; i++) shards[i].scale.setScalar(1 + c.charge * 0.35);
  });
}
