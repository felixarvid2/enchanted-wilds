import * as THREE from 'three';
import type { CharacterModel, CharacterPose } from './types';
import type { NpcDef } from '../../world/WorldData';
import { boxGeo, cachedGeo, coneGeo, createRig, cylGeo, ease, latheMesh, limb, mat, mesh, sphereGeo, rotated } from './rig';

/**
 * Villager family (Willowmere & friends): same joint hierarchy as the hero (rig.ts), long robes,
 * oversized round heads, varied per NpcDef.look (robe, accent, hair, skin, hat, beard, apron).
 * Structure/proportions come from the img2threejs spec assets-src/villager/object-sculpt-spec.json
 * (blockout factory: src/assets/generated/villager.ts); expression, hats, hair and animation are hand-written.
 */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

export function createNpcModel(look: NpcDef['look']): CharacterModel {
  const rig = createRig();
  rig.root.scale.setScalar(0.93);
  const robeM = mat(look.robe, 0.9);
  const robeDark = mat(new THREE.Color(look.robe).multiplyScalar(0.72), 0.9);
  const accentM = mat(look.accent, 0.5, 0.2);
  const skinM = mat(look.skin, 0.7);
  const hairM = mat(look.hair, 0.7);
  const dark = mat('#2a1c1c', 0.4);
  const white = mat('#ffffff', 0.4);
  const leather = mat('#5a3e28', 0.85);
  const seed = hash(look.hair + look.robe);

  // ---- body: robe (hips -> hem), upper torso, sash
  rig.hips.add(latheMesh('npc_skirt', [[0.001, 0.12], [0.17, 0.12], [0.2, 0.0], [0.27, -0.35], [0.36, -0.7], [0.42, -0.9], [0.001, -0.9]], robeM, 0.82, 18));
  const hem = mesh(cachedGeo('npcHem', () => new THREE.TorusGeometry(0.5, 0.03, 6, 28)), accentM, 0.84, 0.84, 0.69, 0, -0.87, 0, false);
  hem.rotation.x = Math.PI / 2;
  rig.hips.add(hem);
  rig.chest.add(latheMesh('npc_upper', [[0.001, -0.2], [0.17, -0.2], [0.2, -0.1], [0.215, 0.02], [0.2, 0.13], [0.12, 0.2], [0.001, 0.22]], robeM, 0.7, 16));
  const sash = mesh(cylGeo(), accentM, 0.37, 0.07, 0.27, 0, 0.0, 0);
  rig.spine.add(sash); sash.position.y = 0.03;
  rig.spine.add(mesh(boxGeo(), accentM, 0.07, 0.2, 0.025, 0.1, -0.1, 0.145));
  // collar
  const collar = mesh(cachedGeo('npcCollar', () => new THREE.TorusGeometry(0.12, 0.04, 8, 16)), robeDark, 1, 1, 0.8, 0, 0.2, 0);
  collar.rotation.x = Math.PI / 2 - 0.15;
  rig.chest.add(collar);
  rig.neck.add(mesh(cylGeo(), skinM, 0.09, 0.1, 0.09, 0, 0, 0));

  // ---- head + face
  const head = mesh(cachedGeo('npcHead', () => new THREE.SphereGeometry(0.5, 20, 14)), skinM, 0.4, 0.42, 0.39, 0, 0.02, 0);
  rig.head.add(head);
  for (const s of [-1, 1]) {
    rig.head.add(mesh(sphereGeo(), skinM, 0.05, 0.08, 0.04, s * 0.2, 0.0, 0));
    rig.head.add(mesh(sphereGeo(), white, 0.07, 0.085, 0.04, s * 0.075, 0.015, 0.165, false));
    rig.head.add(mesh(sphereGeo(), dark, 0.045, 0.06, 0.03, s * 0.075, 0.012, 0.18, false));
    rig.head.add(mesh(sphereGeo(), white, 0.014, 0.018, 0.01, s * 0.075 - 0.01, 0.03, 0.195, false));
    const br = mesh(boxGeo(), hairM, 0.07, 0.016, 0.014, s * 0.075, 0.085, 0.172, false);
    br.rotation.z = -s * 0.12;
    rig.head.add(br);
  }
  rig.head.add(mesh(sphereGeo(), skinM, 0.035, 0.04, 0.035, 0, -0.03, 0.195, false));
  const mouth = mesh(boxGeo(), dark, 0.05, 0.012, 0.01, 0, -0.085, 0.178, false);
  rig.head.add(mouth);
  // cheeks
  for (const s of [-1, 1]) rig.head.add(mesh(sphereGeo(), mat(new THREE.Color(look.skin).lerp(new THREE.Color('#ff7a7a'), 0.35), 0.8), 0.05, 0.035, 0.02, s * 0.12, -0.04, 0.16, false));

  // ---- hair (varies by seed) unless hooded
  const hood = look.hat === 'hood';
  if (!hood) {
    rig.head.add(mesh(sphereGeo(), hairM, 0.43, 0.36, 0.42, 0, 0.07, -0.025));
    if (look.hat !== 'wide') {
      const n = 5 + Math.floor(seed * 4);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const t = mesh(coneGeo(), hairM, 0.08, 0.13 + 0.05 * hash(look.hair + i), 0.08, Math.sin(a) * 0.11, 0.2, Math.cos(a) * 0.11 - 0.02);
        t.rotation.set(Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6);
        rig.head.add(t);
      }
      if (seed > 0.5) rig.head.add(mesh(sphereGeo(), hairM, 0.14, 0.14, 0.14, 0, 0.22, -0.12)); // bun
    }
    // side fringe
    rig.head.add(mesh(sphereGeo(), hairM, 0.34, 0.1, 0.12, 0, 0.14, 0.12));
  } else {
    rig.head.add(mesh(sphereGeo(), hairM, 0.34, 0.12, 0.1, 0, 0.12, 0.13)); // hair peeking out of the hood
  }

  // ---- hats
  if (hood) {
    const capGeo = cachedGeo('hoodCap', () => new THREE.SphereGeometry(0.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.6));
    const h = new THREE.Mesh(capGeo, robeM); h.scale.set(0.5, 0.5, 0.52); h.position.set(0, 0.03, -0.035); h.rotation.x = -0.62; h.castShadow = true;
    (h.material as THREE.Material).side = THREE.DoubleSide;
    rig.head.add(h);
    const tip = mesh(coneGeo(), robeM, 0.18, 0.28, 0.18, 0, 0.2, -0.2);
    tip.rotation.x = -1.0;
    rig.head.add(tip);
    rig.head.add(rotated(mesh(cachedGeo('hoodTrim', () => new THREE.TorusGeometry(0.5, 0.035, 6, 20, Math.PI * 1.3)), accentM, 0.38, 0.38, 0.3, 0, 0.07, 0.1, false), 0.2, 0, Math.PI * 0.85));
  } else if (look.hat === 'wide') {
    const straw = mat('#d8b868', 0.9);
    rig.head.add(mesh(cylGeo(), straw, 0.78, 0.03, 0.78, 0, 0.17, 0));
    rig.head.add(mesh(cylGeo(), straw, 0.34, 0.14, 0.34, 0, 0.24, 0));
    rig.head.add(mesh(cylGeo(), accentM, 0.355, 0.04, 0.355, 0, 0.2, 0, false));
  }
  if (look.beard) {
    const b = mesh(sphereGeo(), hairM, 0.26, 0.24, 0.16, 0, -0.14, 0.1);
    rig.head.add(b);
    rig.head.add(mesh(sphereGeo(), hairM, 0.14, 0.05, 0.05, 0, -0.06, 0.19, false));
    rig.head.add(rotated(mesh(coneGeo(), hairM, 0.16, 0.18, 0.1, 0, -0.27, 0.12), Math.PI, 0, 0));
  }
  if (look.apron) {
    rig.chest.add(mesh(boxGeo(), leather, 0.3, 0.46, 0.03, 0, -0.1, 0.15));
    rig.hips.add(mesh(boxGeo(), leather, 0.34, 0.62, 0.03, 0, -0.32, 0.25));
    for (const s of [-1, 1]) {
      const st = mesh(boxGeo(), leather, 0.035, 0.34, 0.02, s * 0.1, 0.1, 0.14);
      st.rotation.z = s * 0.2;
      rig.chest.add(st);
    }
    rig.hips.add(mesh(boxGeo(), accentM, 0.06, 0.06, 0.035, 0.1, -0.1, 0.26, false));
  }

  // ---- arms (wide sleeves)
  for (const [sh, el, wr] of [[rig.shL, rig.elL, rig.wrL], [rig.shR, rig.elR, rig.wrR]] as const) {
    limb(sh, 0.28, 0.062, robeM, 0.07);
    el.add(mesh(sphereGeo(), robeM, 0.13, 0.13, 0.13, 0, 0, 0));
    limb(el, 0.2, 0.07, robeM, 0.08);
    const cuff = mesh(cylGeo(), accentM, 0.17, 0.035, 0.17, 0, -0.2, 0, false);
    el.add(cuff);
    limb(el, 0.25, 0.036, skinM, 0.034);
    wr.add(mesh(sphereGeo(), skinM, 0.085, 0.09, 0.085, 0, -0.04, 0));
  }
  // shoes peeking from the hem
  for (const s of [-1, 1]) rig.hips.add(mesh(sphereGeo(), mat('#463228', 0.9), 0.14, 0.08, 0.26, s * 0.1, -0.88, 0.2));
  rig.shL.parent!.userData.keep = true;

  const P = { sLx: 0, sLz: 0.08, eLx: -0.1, sRx: 0, sRz: -0.08, eRx: -0.1, headX: 0, headY: 0, headZ: 0, chestX: 0, chestY: 0, bob: 0, tilt: 0 };
  const lerpK = (a: number, b: number, k: number): number => a + (b - a) * k;
  let talkBlend = 0;

  const update = (pose: CharacterPose, dt: number): void => {
    const t = pose.time;
    const talking = pose.action === 'talk' || pose.action === 'interact';
    talkBlend = lerpK(talkBlend, talking ? 1 : 0, 1 - Math.exp(-6 * Math.min(dt, 0.05)));
    const br = Math.sin(t * 1.5 + seed * 6);
    const k = 1 - Math.exp(-10 * Math.min(dt, 0.05));
    // target pose: idle
    let sLx = 0.04 * Math.sin(t * 0.9 + seed), sLz = 0.08 + 0.015 * br, eLx = -0.12;
    let sRx = 0.04 * Math.sin(t * 0.9 + 1 + seed), sRz = -0.08 - 0.015 * br, eRx = -0.12;
    let headX = 0.03 * br + 0.02, headY = 0.25 * Math.sin(t * 0.4 + seed * 9) * Math.sin(t * 0.13 + seed * 3), headZ = 0.0;
    let chestX = 0.015 * br, chestY = 0;
    let bob = 0.004 * br;
    // talk gestures: nodding head, expressive hands
    if (talkBlend > 0.01) {
      const g = Math.sin(t * 3.1), g2 = Math.sin(t * 2.3 + 1.3), nod = Math.max(0, Math.sin(t * 4.6));
      const w = talkBlend;
      sRx = lerpK(sRx, -0.9 - 0.45 * g, w); eRx = lerpK(eRx, -0.9 + 0.5 * g2, w); sRz = lerpK(sRz, -0.35, w);
      sLx = lerpK(sLx, -0.5 - 0.5 * g2, w); eLx = lerpK(eLx, -0.7 + 0.4 * g, w); sLz = lerpK(sLz, 0.3, w);
      headX = lerpK(headX, 0.05 + 0.14 * nod, w); headY = lerpK(headY, 0.12 * Math.sin(t * 1.7), w); headZ = lerpK(headZ, 0.05 * g2, w);
      chestX = lerpK(chestX, 0.05 * g2, w); chestY = lerpK(chestY, 0.1 * g, w);
      bob = lerpK(bob, 0.01 * Math.abs(g), w);
    }
    P.sLx += (sLx - P.sLx) * k; P.sLz += (sLz - P.sLz) * k; P.eLx += (eLx - P.eLx) * k;
    P.sRx += (sRx - P.sRx) * k; P.sRz += (sRz - P.sRz) * k; P.eRx += (eRx - P.eRx) * k;
    P.headX += (headX - P.headX) * k; P.headY += (headY - P.headY) * k; P.headZ += (headZ - P.headZ) * k;
    P.chestX += (chestX - P.chestX) * k; P.chestY += (chestY - P.chestY) * k; P.bob += (bob - P.bob) * k;
    rig.body.position.y = 0.85 + P.bob;
    rig.chest.rotation.set(P.chestX, P.chestY, 0);
    rig.head.rotation.set(P.headX, P.headY, P.headZ);
    rig.shL.rotation.set(P.sLx, 0, P.sLz); rig.elL.rotation.x = P.eLx;
    rig.shR.rotation.set(P.sRx, 0, P.sRz); rig.elR.rotation.x = P.eRx;
    mouth.scale.y = 0.012 * (talkBlend > 0.5 ? 1 + 1.4 * Math.max(0, Math.sin(t * 13)) : 1) / 0.012 * 0.012 / 0.012;
    mouth.scale.set(0.05, 0.012 + (talkBlend > 0.5 ? 0.02 * Math.max(0, Math.sin(t * 13)) : 0), 0.01);
    void ease;
  };

  rig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  return {
    root: rig.root,
    handSocket: rig.handSocket,
    update,
    setWeapon() { /* villagers are unarmed */ },
  };
}
