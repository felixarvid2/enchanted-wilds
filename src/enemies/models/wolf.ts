import * as THREE from 'three';
import { G, mat, glow, mesh, grp, makeRig, type Rig } from './shared';

/** Enchanted wolf with glowing rune markings. Forward +Z. */
export function createWolfModel(fur: string, mark: string): Rig {
  const root = new THREE.Group();
  const f = mat(fur);
  const fD = mat(new THREE.Color(fur).multiplyScalar(0.62).getStyle());
  const fL = mat(new THREE.Color(fur).lerp(new THREE.Color('#ffffff'), 0.45).getStyle());
  const mk = glow(mark);
  const black = mat('#15131c');

  const body = grp(root, 0, 0.7, 0);
  const torso = mesh(G.capsule(0.27, 0.75, 8), f, 0, 0, 0, body, 1, 1, 1);
  torso.rotation.x = Math.PI / 2;
  mesh(G.sphere(0.34, 9, 7), f, 0, 0.04, 0.38, body, 1, 1.05, 1.1); // chest
  mesh(G.sphere(0.28, 8, 6), fL, 0, -0.1, 0.5, body, 0.9, 0.7, 0.9); // light chest fur
  // mane tufts
  for (let i = 0; i < 5; i++) mesh(G.cone(0.1, 0.34, 5), fD, 0, 0.3 - i * 0.01, 0.55 - i * 0.2, body).rotation.x = -0.6 - i * 0.12;
  // glowing flank markings: chevrons + shoulder rune
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const a = mesh(G.box(0.03, 0.2, 0.025), mk, s * 0.265, 0.02, -0.1 - i * 0.16, body);
      a.rotation.z = s * 0.1;
      a.rotation.x = 0.7;
      const b = mesh(G.box(0.03, 0.2, 0.025), mk, s * 0.265, -0.1, -0.1 - i * 0.16, body);
      b.rotation.x = -0.7;
    }
    const rune = mesh(G.ring(0.06, 0.1, 6), mk, s * 0.345, 0.06, 0.4, body);
    rune.rotation.y = s * Math.PI / 2;
  }

  const head = grp(body, 0, 0.18, 0.78);
  mesh(G.sphere(0.2, 9, 7), f, 0, 0, 0, head, 1, 0.95, 1.1);
  const snout = mesh(G.cyl(0.07, 0.13, 0.3, 7), fL, 0, -0.04, 0.26, head);
  snout.rotation.x = Math.PI / 2;
  mesh(G.sphere(0.05, 6, 5), black, 0, 0.0, 0.42, head);
  const jaw = grp(head, 0, -0.1, 0.1);
  mesh(G.box(0.12, 0.04, 0.26), fL, 0, 0, 0.1, jaw);
  mesh(G.cone(0.02, 0.07, 4), mat('#fff'), 0.05, 0.04, 0.2, jaw);
  mesh(G.cone(0.02, 0.07, 4), mat('#fff'), -0.05, 0.04, 0.2, jaw);
  for (const s of [-1, 1]) {
    mesh(G.cone(0.075, 0.26, 4), fD, s * 0.12, 0.22, -0.05, head).rotation.z = s * -0.25;
    const eye = mesh(G.box(0.07, 0.025, 0.04), mk, s * 0.1, 0.07, 0.17, head);
    eye.rotation.z = s * -0.3;
  }
  mesh(G.box(0.025, 0.12, 0.02), mk, 0, 0.14, 0.17, head); // brow rune

  const tail = grp(body, 0, 0.08, -0.7);
  mesh(G.cone(0.1, 0.6, 6), f, 0, 0, -0.25, tail).rotation.x = -Math.PI / 2;
  mesh(G.sphere(0.07, 6, 5), mk, 0, 0, -0.55, tail);

  const legs: THREE.Group[] = [];
  const lowers: THREE.Group[] = [];
  for (const [x, z] of [[-0.19, 0.42], [0.19, 0.42], [-0.19, -0.42], [0.19, -0.42]]) {
    const l = grp(body, x, -0.1, z);
    mesh(G.cyl(0.085, 0.06, 0.38, 6), f, 0, -0.2, 0, l);
    const low = grp(l, 0, -0.38, 0);
    mesh(G.cyl(0.055, 0.04, 0.32, 6), fD, 0, -0.14, 0, low);
    mesh(G.box(0.1, 0.06, 0.16), fD, 0, -0.3, 0.04, low);
    legs.push(l);
    lowers.push(low);
  }

  const poses = {
    idle: { crouch: 0, headDown: 0, tailUp: 0.2, stretch: 0, jaw: 0, pitch: 0 },
    crouch: { crouch: 1, headDown: 0.35, tailUp: 0.7, stretch: 0, jaw: 0, pitch: 0.1 },
    lunge: { crouch: 0, headDown: -0.2, tailUp: -0.2, stretch: 1, jaw: 0.6, pitch: -0.35 },
    recover: { crouch: 0.3, headDown: 0.1, tailUp: 0, stretch: 0, jaw: 0, pitch: 0.1 },
    notice: { crouch: 0.2, headDown: -0.4, tailUp: 0.5, stretch: 0, jaw: 0.5, pitch: 0.2 },
    hurt: { crouch: 0.4, headDown: -0.3, tailUp: 0, stretch: 0, jaw: 0.4, pitch: 0.25 },
    dead: { crouch: 1.4, headDown: 0.4, tailUp: 0, stretch: 0, jaw: 0.2, pitch: 0 },
  };
  return makeRig(root, { body, head }, poses, (c, t, move) => {
    const gallop = Math.sin(t * 13) * 0.9 * move;
    body.position.y = 0.7 - c.crouch * 0.22 + Math.abs(Math.sin(t * 13)) * 0.06 * move;
    body.rotation.x = c.pitch + Math.sin(t * 13 + 1) * 0.05 * move;
    head.rotation.x = c.headDown + Math.sin(t * 1.5) * 0.04;
    jaw.rotation.x = c.jaw;
    tail.rotation.x = -c.tailUp + Math.sin(t * 5) * 0.2;
    tail.rotation.y = Math.sin(t * 3) * 0.3;
    legs[0].rotation.x = gallop - c.crouch * 0.5 - c.stretch * 1.1;
    legs[1].rotation.x = gallop * 0.9 - c.crouch * 0.5 - c.stretch * 1.1;
    legs[2].rotation.x = -gallop + c.crouch * 0.6 + c.stretch * 1.0;
    legs[3].rotation.x = -gallop * 0.9 + c.crouch * 0.6 + c.stretch * 1.0;
    for (let i = 0; i < 4; i++) lowers[i].rotation.x = Math.max(0, -legs[i].rotation.x) * 0.9 + c.crouch * 0.6;
  });
}
