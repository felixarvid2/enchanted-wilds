import * as THREE from 'three';
import { G, mat, glow, mesh, grp, makeRig, swing, type Rig } from './shared';

let kiteGeo: THREE.ExtrudeGeometry | null = null;
function kite(): THREE.ExtrudeGeometry {
  if (!kiteGeo) {
    const s = new THREE.Shape();
    s.moveTo(0, 0.55);
    s.lineTo(0.3, 0.38);
    s.lineTo(0.28, -0.05);
    s.lineTo(0, -0.62);
    s.lineTo(-0.28, -0.05);
    s.lineTo(-0.3, 0.38);
    s.closePath();
    kiteGeo = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.02, bevelSegments: 1 });
  }
  return kiteGeo;
}

/** Hollow Knight: dark enchanted plate with purple glowing visor, cloak, kite shield, longsword. */
export function createKnightModel(): Rig {
  const root = new THREE.Group();
  const plate = mat('#2f2a4a', { metal: 0.55, rough: 0.4 });
  const plateD = mat('#1c1830', { metal: 0.5, rough: 0.5 });
  const trim = mat('#c9a24a', { metal: 0.7, rough: 0.35 });
  const cloth = mat('#5a2a78');
  const clothD = mat('#3a1a54');
  const violet = glow('#c06bff');
  const blade = mat('#cdb8f0', { metal: 0.8, rough: 0.2, emissive: '#7a3fd0', ei: 0.35 });

  const body = grp(root, 0, 0.95, 0);
  mesh(G.lathe([[0.0, -0.1], [0.25, -0.05], [0.33, 0.2], [0.4, 0.45], [0.3, 0.62], [0.12, 0.7]], 10), plate, 0, 0, 0, body, 1, 1, 0.8);
  mesh(G.box(0.1, 0.5, 0.02), trim, 0, 0.3, 0.3, body);
  mesh(G.cyl(0.34, 0.4, 0.08, 10), trim, 0, -0.05, 0, body);
  mesh(G.cone(0.4, 0.6, 10), clothD, 0, -0.35, 0.05, body).rotation.x = Math.PI; // tabard skirt
  mesh(G.box(0.36, 0.6, 0.04), cloth, 0, -0.38, 0.28, body);
  // cloak
  const cloak = grp(body, 0, 0.62, -0.2);
  mesh(G.box(0.7, 1.3, 0.05), clothD, 0, -0.65, -0.06, cloak);
  // pauldrons
  for (const s of [-1, 1]) {
    mesh(G.sphere(0.2, 8, 6), plateD, s * 0.44, 0.6, 0, body, 1, 0.8, 1.1);
    mesh(G.cone(0.07, 0.3, 5), trim, s * 0.5, 0.78, 0, body).rotation.z = s * -0.5;
  }
  // head: helm
  const head = grp(body, 0, 0.9, 0.0);
  mesh(G.sphere(0.2, 10, 8), plate, 0, 0, 0, head, 1, 1.15, 1.05);
  mesh(G.cyl(0.205, 0.205, 0.05, 10), trim, 0, 0.0, 0, head);
  mesh(G.box(0.26, 0.045, 0.04), violet, 0, 0.04, 0.2, head);
  mesh(G.box(0.045, 0.2, 0.03), plateD, 0, -0.05, 0.2, head);
  const plume = mesh(G.cone(0.08, 0.5, 6), mat('#a838d8'), 0, 0.28, -0.12, head);
  plume.rotation.x = -0.9;
  mesh(G.cone(0.045, 0.2, 5), trim, 0, 0.27, 0.0, head);

  const legL = grp(body, -0.16, -0.05, 0);
  const legR = grp(body, 0.16, -0.05, 0);
  for (const l of [legL, legR]) {
    mesh(G.cyl(0.11, 0.09, 0.9, 7), plateD, 0, -0.45, 0, l);
    mesh(G.sphere(0.12, 6, 5), plate, 0, -0.5, 0.05, l, 1, 0.8, 1.2);
    mesh(G.box(0.18, 0.1, 0.32), plate, 0, -0.92, 0.07, l);
  }

  const armR = grp(body, 0.46, 0.55, 0);
  mesh(G.cyl(0.09, 0.08, 0.5, 7), plate, 0, -0.25, 0, armR);
  mesh(G.sphere(0.1, 6, 5), trim, 0, -0.52, 0, armR);
  const sword = grp(armR, 0, -0.55, 0);
  sword.rotation.x = Math.PI / 2; // held pointing forward from the hand when arm hangs? we rotate arm instead
  sword.rotation.x = 0;
  mesh(G.cyl(0.03, 0.03, 0.22, 6), mat('#3a2a1a'), 0, 0, 0, sword);
  mesh(G.box(0.34, 0.05, 0.07), trim, 0, -0.12, 0, sword);
  mesh(G.box(0.08, 1.15, 0.02), blade, 0, -0.72, 0, sword);
  mesh(G.cone(0.04, 0.16, 4), blade, 0, -1.37, 0, sword).rotation.x = Math.PI;
  mesh(G.box(0.012, 1.1, 0.03), violet, 0, -0.72, 0, sword);

  const armL = grp(body, -0.46, 0.55, 0);
  mesh(G.cyl(0.09, 0.08, 0.5, 7), plate, 0, -0.25, 0, armL);
  const shield = grp(armL, -0.05, -0.45, 0.2);
  const sh = mesh(kite(), plateD, 0, 0, 0, shield);
  sh.position.set(0, 0, -0.03);
  mesh(G.box(0.06, 0.8, 0.02), trim, 0, 0, 0.1, shield);
  mesh(G.box(0.4, 0.06, 0.02), trim, 0, 0.12, 0.1, shield);
  mesh(G.sphere(0.07, 6, 5), violet, 0, 0.12, 0.12, shield);

  const poses = {
    idle: { armR: -0.2, armL: -0.2, shieldUp: 0, lean: 0, twist: 0, bob: 1 },
    block: { armR: -0.3, armL: -1.35, shieldUp: 1, lean: 0.05, twist: 0, bob: 0 },
    windup: { armR: -2.9, armL: -1.1, shieldUp: 0.4, lean: -0.3, twist: -0.2, bob: 0 },
    strike: { armR: -0.4, armL: -1.0, shieldUp: 0.4, lean: 0.45, twist: 0.15, bob: 0 },
    windup2: { armR: -1.7, armL: -1.1, shieldUp: 0.4, lean: -0.1, twist: -1.0, bob: 0 },
    strike2: { armR: -1.7, armL: -1.1, shieldUp: 0.4, lean: 0.3, twist: 1.0, bob: 0 },
    thrustWind: { armR: -1.5, armL: -1.2, shieldUp: 0.6, lean: -0.3, twist: -0.4, bob: 0 },
    thrust: { armR: -1.55, armL: -1.2, shieldUp: 0.6, lean: 0.4, twist: 0.2, bob: 0 },
    recover: { armR: -0.5, armL: -0.4, shieldUp: 0.2, lean: 0.2, twist: 0, bob: 0 },
    notice: { armR: -2.6, armL: -0.4, shieldUp: 0, lean: -0.1, twist: 0, bob: 0 },
    hurt: { armR: -1.2, armL: -0.9, shieldUp: 0, lean: -0.5, twist: 0.2, bob: 0 },
    stagger: { armR: -1.2, armL: -0.4, shieldUp: 0, lean: -0.7, twist: 0.3, bob: 0 },
    dead: { armR: -0.2, armL: -0.2, shieldUp: 0, lean: -1.2, twist: 0, bob: 0 },
  };
  return makeRig(root, { body, sword, shield }, poses, (c, t, move) => {
    body.position.y = 0.95 + Math.abs(Math.sin(t * 6)) * 0.03 * move + Math.sin(t * 1.5) * 0.01 * c.bob;
    body.rotation.x = c.lean;
    body.rotation.y = c.twist;
    armR.rotation.x = c.armR;
    armL.rotation.x = c.armL;
    armL.rotation.z = c.shieldUp * 0.6;
    shield.rotation.y = 0;
    shield.rotation.x = c.shieldUp * 1.2;
    shield.position.set(-0.05 + c.shieldUp * 0.12, -0.45, 0.2);
    cloak.rotation.x = 0.1 + move * 0.3 + Math.sin(t * 2) * 0.05;
    swing(legL, legR, t, 6, 0.6, move);
  });
}
