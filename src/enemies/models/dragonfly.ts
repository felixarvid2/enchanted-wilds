import * as THREE from 'three';
import { G, mat, glow, mesh, grp, makeRig, type Rig } from './shared';

/** Giant iridescent dragonfly. Origin at the body centre (owner sets hover height). */
export function createDragonflyModel(body1 = '#2fc4b0', wingA = '#8af2ff', wingB = '#e4a8ff'): Rig {
  const root = new THREE.Group();
  const bodyM = mat(body1, { emissive: body1, ei: 0.25, rough: 0.35, metal: 0.3 });
  const bodyD = mat(new THREE.Color(body1).multiplyScalar(0.55).getStyle(), { rough: 0.4, metal: 0.3 });
  const eyeM = mat('#ff5fb0', { emissive: '#ff2f90', ei: 0.7, rough: 0.2 });
  const wA = glow(wingA, 0.55);
  const wB = glow(wingB, 0.5);

  const body = grp(root, 0, 0.6, 0);
  const thorax = mesh(G.sphere(0.2, 9, 7), bodyM, 0, 0, 0, body, 1, 0.95, 1.4);
  void thorax;
  const head = grp(body, 0, 0.0, 0.34);
  mesh(G.sphere(0.15, 8, 6), bodyD, 0, 0, 0, head);
  for (const s of [-1, 1]) mesh(G.sphere(0.12, 8, 6), eyeM, s * 0.1, 0.04, 0.05, head);
  mesh(G.cone(0.04, 0.12, 5), mat('#ffd24a'), 0, -0.06, 0.15, head).rotation.x = Math.PI / 2;
  // tail: segmented tapering abdomen
  const tail = grp(body, 0, 0, -0.25);
  for (let i = 0; i < 6; i++) {
    const r = 0.1 - i * 0.012;
    mesh(G.cyl(r, r + 0.012, 0.22, 7), i % 2 ? bodyD : bodyM, 0, 0, -0.1 - i * 0.2, tail).rotation.x = Math.PI / 2;
  }
  mesh(G.cone(0.04, 0.2, 5), bodyD, 0, 0, -1.4, tail).rotation.x = -Math.PI / 2;
  // legs
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const l = mesh(G.cyl(0.012, 0.012, 0.3, 4), bodyD, s * 0.14, -0.14, 0.12 - i * 0.1, body);
    l.rotation.z = s * 0.9;
  }
  // wings: two pairs, pivot at thorax
  const wings: THREE.Group[] = [];
  const wingShape = G.circle(1, 14);
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
    const w = grp(body, s * 0.1, 0.15, 0.1 - k * 0.18);
    const m = mesh(wingShape, k ? wB : wA, s * 0.65, 0, 0, w, 0.65, 0.2 - k * 0.03, 1);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(0.66, 0.2 - k * 0.04, 1);
    // scale applies in local space of the rotated circle: x -> span, y -> chord
    wings.push(w);
    w.userData.side = s;
    w.userData.k = k;
  }

  const poses = {
    idle: { pitch: 0, flap: 1, tailCurl: 0.1, roll: 0 },
    windup: { pitch: -0.5, flap: 1.3, tailCurl: 0.5, roll: 0 },
    dive: { pitch: 0.75, flap: 0.3, tailCurl: -0.1, roll: 0 },
    strike: { pitch: 0.75, flap: 0.3, tailCurl: -0.1, roll: 0 },
    recover: { pitch: -0.2, flap: 1.5, tailCurl: 0.2, roll: 0 },
    notice: { pitch: -0.2, flap: 1.6, tailCurl: 0.3, roll: 0 },
    hurt: { pitch: -0.4, flap: 1, tailCurl: 0.2, roll: 0.5 },
    dead: { pitch: 0.4, flap: 0, tailCurl: 0.3, roll: 1.4 },
  };
  return makeRig(root, { body }, poses, (c, t, move) => {
    body.rotation.x = c.pitch + Math.sin(t * 2) * 0.05;
    body.rotation.z = c.roll + move * Math.sin(t * 1.3) * 0.15;
    tail.rotation.x = c.tailCurl + Math.sin(t * 3) * 0.05;
    const f = Math.sin(t * 48) * 0.7 * c.flap;
    for (const w of wings) {
      const s = w.userData.side as number;
      const k = w.userData.k as number;
      w.rotation.z = s * (f * (k ? -1 : 1) + 0.12 * (1 - c.flap * 0.3));
      w.rotation.y = s * (0.3 - k * 0.5);
    }
  });
}
