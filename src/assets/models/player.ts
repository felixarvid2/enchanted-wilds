import * as THREE from 'three';
import type { CharacterModel, CharacterPose } from './types';
import { boxGeo, capsuleGeo, coneGeo, createRig, cylGeo, ease, latheMesh, lerp, limb, mat, mesh, seg, sphereGeo, cachedGeo, ROLL_PIVOT_Y } from './rig';
import { createWeaponModel } from './weapons';

/**
 * Hero model: stylised young adventurer (brown spiky hair, red cape + scarf, blue padded armour with gold trim,
 * brown leather, steel knee plates).  ~1.85 m incl. hair, chibi-leaning head, fully joint-animated.
 *
 * Provenance: structure, palette and proportions come from the img2threejs spec
 * assets-src/hero/object-sculpt-spec.json (blockout factory: src/assets/generated/hero.ts, reference crop of
 * docs/reference/inventory_ui.png).  This file is the hand-refined runtime version with a real joint hierarchy
 * (rig.ts) and procedural animation.
 */

// -------------------------------------------------------------------------------- armour tints
interface ArmorLook {
  armor: string; armorMetal: number; armorRough: number; armorEmis?: string;
  leather: string; trim: string; pauldron: number; underTunic: string;
}
const ARMOR_LOOKS: Record<string, ArmorLook> = {
  traveler_tunic: { armor: '#4a6ab0', armorMetal: 0, armorRough: 0.85, leather: '#82552d', trim: '#d2a546', pauldron: 0.8, underTunic: '#5f5f7d' },
  leather_armor: { armor: '#8b5a2b', armorMetal: 0.05, armorRough: 0.75, leather: '#4e3118', trim: '#c9a24a', pauldron: 1.0, underTunic: '#5a4a3a' },
  iron_mail: { armor: '#aab4be', armorMetal: 0.75, armorRough: 0.38, leather: '#4a3a30', trim: '#e0e4ea', pauldron: 1.25, underTunic: '#4a5060' },
  crystal_plate: { armor: '#9b8cff', armorMetal: 0.35, armorRough: 0.22, armorEmis: '#5a48d8', leather: '#2e2a58', trim: '#bfeaff', pauldron: 1.4, underTunic: '#3c3680' },
};

// -------------------------------------------------------------------------------- pose model
const KEYS = [
  'rootY', 'rootZ', 'bodyY', 'bodyRX', 'bodyRZ',
  'hipsX', 'hipsY', 'hipsZ', 'spineX', 'spineY', 'spineZ', 'chestX', 'chestY', 'chestZ', 'neckX', 'neckY', 'headX', 'headY', 'headZ',
  'sLx', 'sLy', 'sLz', 'eLx', 'wLx', 'sRx', 'sRy', 'sRz', 'eRx', 'wRx',
  'tLx', 'tLz', 'kLx', 'aLx', 'tRx', 'tRz', 'kRx', 'aRx', 'capeX', 'capeZ', 'chestScale',
] as const;
type Key = (typeof KEYS)[number];
type Pose = Record<Key, number>;
const zeroPose = (): Pose => Object.fromEntries(KEYS.map((k) => [k, 0])) as Pose;

/** Right (sword) arm: shoulder pitch, elbow flex, desired blade pitch (0 = blade forward, -PI/2 = up, +PI/2 = down). */
function armR(T: Pose, sh: number, el: number, blade: number): void {
  T.sRx = sh; T.eRx = el; T.wRx = blade - sh - el;
}

const TAU = Math.PI * 2;

/** Fill target pose T for the action; returns smoothing rate and a direct (un-smoothed) body spin. */
function solve(T: Pose, p: CharacterPose): { rate: number; spin: number; roll: number } {
  const { action: a, actionT: t, speed, time } = p;
  let rate = 14;
  let spin = 0;
  let roll = 0;
  const breathe = Math.sin(time * 1.7);
  switch (a) {
    case 'idle':
    case 'interact':
    case 'talk': {
      T.chestScale = 0.012 * breathe;
      T.chestX = 0.02 + 0.015 * breathe;
      T.spineZ = 0.01 * Math.sin(time * 0.8);
      T.headY = 0.18 * Math.sin(time * 0.45) * Math.sin(time * 0.17);
      T.headX = 0.04 + 0.03 * Math.sin(time * 0.9);
      T.rootY = -0.01 + 0.006 * breathe;
      T.hipsX = 0.02; T.kLx = 0.06; T.kRx = 0.06; T.tLx = -0.03; T.tRx = -0.03; T.tLz = 0.04; T.tRz = -0.04; T.aLx = -0.03; T.aRx = -0.03;
      T.sLz = 0.1 + 0.02 * breathe; T.sLx = 0.04 * Math.sin(time * 1.1); T.eLx = -0.2;
      T.sRz = -0.1 - 0.02 * breathe; armR(T, 0.05 * Math.sin(time * 1.1 + 1), -0.3, 0.32);
      T.capeX = 0.06;
      if (a === 'interact') { T.sLx = -1.0; T.eLx = -0.5; T.chestX = 0.1; T.headX = 0.15; }
      break;
    }
    case 'move': {
      const f = 5.2 + 5.8 * speed;
      const ph = time * f;
      const run = ease.clamp01((speed - 0.35) / 0.5);
      const amp = 0.38 + 0.5 * run;
      const s = Math.sin(ph), c = Math.cos(ph);
      T.tLx = -s * amp; T.tRx = s * amp;
      T.kLx = 0.1 + Math.max(0, c) * (0.5 + 0.9 * run) + 0.3 * run; T.kRx = 0.1 + Math.max(0, -c) * (0.5 + 0.9 * run) + 0.3 * run;
      T.aLx = -T.tLx * 0.35; T.aRx = -T.tRx * 0.35;
      T.rootY = -0.02 - 0.03 * run + Math.abs(Math.cos(ph)) * (0.025 + 0.03 * run) * -1 + 0.03 * run;
      T.hipsY = -s * 0.12; T.hipsX = 0.03 + 0.05 * run;
      T.spineX = 0.05 + 0.2 * run; T.spineY = s * 0.16; T.chestY = s * 0.12; T.spineZ = c * 0.025;
      T.headX = -0.06 - 0.1 * run; T.headY = -s * 0.1;
      T.sLx = s * (0.55 + 0.5 * run); T.eLx = -0.35 - 0.9 * run; T.sLz = 0.1;
      T.sRz = -0.1; armR(T, -s * (0.25 + 0.2 * run), -0.4 - 0.5 * run, 0.35 - 0.5 * run);
      T.capeX = 0.15 + 0.5 * speed; T.capeZ = 0;
      rate = 20;
      break;
    }
    case 'jump': {
      T.sLx = -0.6; T.sLz = 0.6; T.eLx = -0.4; T.sRz = -0.6; armR(T, -0.9, -0.5, -0.2);
      T.tLx = -0.7; T.kLx = 1.1; T.tRx = -0.15; T.kRx = 0.4; T.aLx = 0.3; T.tLz = 0.08; T.tRz = -0.08;
      T.spineX = 0.1; T.headX = -0.15; T.rootY = 0.02; T.capeX = -0.1 + Math.max(0, -p.vy) * 0.01 + 0.2;
      rate = 16;
      break;
    }
    case 'fall': {
      T.sLz = 1.0; T.sLx = -0.15; T.eLx = -0.25; T.sRz = -1.0; armR(T, -0.2, -0.2, 0.3);
      T.tLx = -0.3; T.kLx = 0.5; T.tRx = 0.1; T.kRx = 0.3; T.aLx = 0.4; T.aRx = 0.4; T.tLz = 0.15; T.tRz = -0.15;
      T.spineX = 0.04; T.headX = -0.1; T.capeX = 1.1 + Math.min(1, Math.max(0, -p.vy) / 14) * 0.5;
      rate = 12;
      break;
    }
    case 'attack1': { // right -> left horizontal slash
      rate = 40;
      const w = ease.out(seg(t, 0, 0.26)); const s = ease.out(seg(t, 0.26, 0.58)); const r = ease.inOut(seg(t, 0.62, 1));
      const yaw = lerp(lerp(-0.1, -1.0, w), 1.15, s);
      T.chestY = yaw * (1 - r); T.spineY = yaw * 0.4 * (1 - r); T.hipsY = yaw * 0.25 * (1 - r);
      T.spineX = 0.18 * (1 - r) + 0.05; T.headY = -yaw * 0.5 * (1 - r);
      T.sRz = lerp(-0.1, lerp(-0.9, -0.15, s), 1 - r * 0.6) * (1 - r) + -0.1 * r;
      armR(T, lerp(-0.4, -1.25, w) * (1 - r) + -0.1 * r, lerp(-0.5, -0.15, s) * (1 - r) - 0.3 * r, 0.02 * (1 - r) + 0.35 * r);
      T.sLx = lerp(0.2, -0.5, s) * (1 - r); T.sLz = 0.7 * (1 - r) + 0.1 * r; T.eLx = -0.6 * (1 - r) - 0.2 * r;
      T.tLx = -0.55 * s * (1 - r); T.kLx = 0.45 * s * (1 - r) + 0.1; T.tRx = 0.3 * s * (1 - r); T.kRx = 0.3 * (1 - r) + 0.1; T.tLz = 0.15; T.tRz = -0.2 * (1 - r);
      T.rootY = -0.1 * s * (1 - r); T.rootZ = 0.15 * s * (1 - r);
      T.capeX = 0.4 + 0.4 * s;
      break;
    }
    case 'attack2': { // left -> right rising backhand slash
      rate = 40;
      const w = ease.out(seg(t, 0, 0.24)); const s = ease.out(seg(t, 0.24, 0.58)); const r = ease.inOut(seg(t, 0.62, 1));
      const yaw = lerp(lerp(0.1, 1.0, w), -1.2, s);
      T.chestY = yaw * (1 - r); T.spineY = yaw * 0.4 * (1 - r); T.hipsY = yaw * 0.3 * (1 - r);
      T.spineX = 0.1 * (1 - r) + 0.05; T.headY = -yaw * 0.5 * (1 - r);
      T.sRz = lerp(0.1, -0.5, s) * (1 - r) - 0.1 * r; T.sRy = lerp(0.5, -0.1, s) * (1 - r);
      armR(T, lerp(-0.6, -1.3, s) * (1 - r) - 0.1 * r, lerp(-0.9, -0.1, s) * (1 - r) - 0.3 * r, (lerp(0.9, lerp(0.5, -0.9, s), w >= 1 ? 1 : 0)) * (1 - r) + 0.55 * r);
      T.sLx = lerp(-0.5, 0.3, s) * (1 - r); T.sLz = 0.6 * (1 - r) + 0.1 * r; T.eLx = -0.5;
      T.tRx = -0.55 * s * (1 - r); T.kRx = 0.4 * s * (1 - r) + 0.1; T.tLx = 0.25 * s * (1 - r); T.kLx = 0.3 * (1 - r) + 0.1;
      T.rootY = -0.08 * s * (1 - r); T.rootZ = 0.12 * s * (1 - r);
      T.capeX = 0.5 + 0.3 * s;
      break;
    }
    case 'attack3': { // spinning wind-up then overhead finisher
      rate = 44;
      const sp = seg(t, 0, 0.46); const slam = ease.in(seg(t, 0.48, 0.62)); const r = ease.inOut(seg(t, 0.72, 1));
      spin = TAU * ease.inOut(sp) * (1 - 0) ; if (t > 0.5) spin = 0;
      const raise = ease.out(seg(t, 0, 0.3));
      const blade = lerp(lerp(0.3, -2.5, raise), 0.75, slam) * (1 - r) + 0.55 * r;
      armR(T, lerp(lerp(-0.2, -2.6, raise), -0.9, slam) * (1 - r) - 0.1 * r, lerp(-0.3, -0.45, raise) * (1 - r) - 0.3 * r, blade);
      T.sLx = lerp(0, -2.2, raise) * (1 - slam * 0.6) * (1 - r); T.eLx = -0.5 * raise * (1 - r) - 0.2 * r; T.sLz = 0.4 * (1 - r) + 0.1 * r;
      T.spineX = (-0.25 * raise + 0.9 * slam) * (1 - r) + 0.05; T.chestX = 0.2 * slam * (1 - r); T.headX = -0.2 * raise * (1 - slam) * (1 - r);
      T.tLx = -0.4 * slam * (1 - r); T.kLx = (0.5 * raise + 0.5 * slam) * (1 - r) + 0.1; T.tRx = 0.2 * slam * (1 - r); T.kRx = (0.5 * raise + 0.4 * slam) * (1 - r) + 0.1; T.tLz = 0.15; T.tRz = -0.15;
      T.rootY = (-0.1 * raise - 0.15 * slam) * (1 - r); T.rootZ = 0.2 * slam * (1 - r);
      T.capeX = 0.9 * (1 - slam * 0.6);
      break;
    }
    case 'heavy': { // big overhead slam
      rate = 36;
      const up = ease.inOut(seg(t, 0, 0.48)); const slam = ease.in(seg(t, 0.5, 0.62)); const r = ease.inOut(seg(t, 0.78, 1));
      const k = 1 - r;
      armR(T, lerp(lerp(-0.2, -2.75, up), -0.6, slam) * k - 0.1 * r, lerp(-0.3, -0.35, up) * k - 0.3 * r, lerp(lerp(0.3, -2.7, up), 0.7, slam) * k + 0.55 * r);
      T.sLx = lerp(lerp(0, -2.5, up), -1.2, slam) * k; T.eLx = -0.5 * up * k - 0.2 * r; T.sLz = 0.25 * k + 0.1 * r; T.sLy = -0.2 * up * k;
      T.spineX = (-0.35 * up + 1.0 * slam) * k + 0.05; T.chestX = 0.25 * slam * k; T.headX = (-0.3 * up + 0.5 * slam) * k;
      T.tLx = -0.45 * slam * k; T.tRx = 0.3 * slam * k; T.kLx = (0.35 * up + 0.7 * slam) * k + 0.1; T.kRx = (0.35 * up + 0.5 * slam) * k + 0.1; T.tLz = 0.2 * k; T.tRz = -0.2 * k;
      T.rootY = (-0.05 * up - 0.22 * slam) * k; T.rootZ = 0.25 * slam * k;
      T.capeX = 1.0 * (1 - slam * 0.7);
      break;
    }
    case 'charge': {
      rate = 14;
      const lv = ease.clamp01(t);
      const tr = Math.sin(time * 62) * 0.012 * (0.3 + lv);
      armR(T, 0.35, -1.25, -0.9 + 0.3 * lv);
      T.sRz = -0.35; T.sRy = -0.4; T.chestY = -0.55; T.spineY = -0.25; T.spineX = 0.2 + 0.08 * lv; T.headX = 0.08; T.headY = 0.3;
      T.sLx = -0.9; T.sLz = 0.45; T.eLx = -0.7; T.sLy = 0.3;
      T.tLx = -0.5; T.kLx = 0.75; T.tRx = 0.35; T.kRx = 0.55; T.tLz = 0.25; T.tRz = -0.25; T.aLx = 0.3; T.aRx = -0.1;
      T.rootY = -0.2 - 0.04 * lv + tr; T.hipsZ = Math.sin(time * 58) * 0.03 * lv; T.chestZ = Math.sin(time * 71) * 0.035 * lv;
      T.capeX = 0.5 + 0.5 * lv;
      break;
    }
    case 'cast': { // left arm thrusts forward
      rate = 34;
      const pull = ease.out(seg(t, 0, 0.28)); const th = ease.out(seg(t, 0.28, 0.46)); const r = ease.inOut(seg(t, 0.62, 1));
      const k = 1 - r;
      T.sLx = lerp(lerp(0, 0.25, pull), -1.55, th) * k; T.eLx = lerp(lerp(-0.2, -1.4, pull), -0.05, th) * k; T.sLz = 0.12 * k + 0.1 * r; T.sLy = 0.0;
      T.wLx = -0.2 * th * k;
      armR(T, -0.25 * k - 0.1 * r, -0.5 * k - 0.3 * r, 0.8 * k + 0.55 * r);
      T.sRz = -0.25 * k - 0.1 * r;
      T.chestY = lerp(lerp(0, 0.4, pull), -0.25, th) * k; T.spineX = (0.1 * pull + 0.15 * th) * k + 0.04; T.headX = -0.05 * th * k;
      T.tLx = -0.35 * th * k; T.kLx = 0.3 * th * k + 0.1; T.tRx = 0.3 * th * k; T.kRx = 0.2 * k + 0.1; T.tLz = 0.15 * k; T.tRz = -0.15 * k;
      T.rootY = -0.08 * th * k; T.capeX = 0.4 + 0.5 * th * k;
      break;
    }
    case 'dodge': { // forward roll: the whole body rotates about its middle
      rate = 30;
      const tuck = ease.inOut(seg(t, 0, 0.18)) * (1 - ease.inOut(seg(t, 0.82, 1)));
      roll = TAU * ease.inOut(seg(t, 0.04, 0.96));
      T.bodyY = -0.38 * tuck + Math.sin(t * Math.PI) * 0.12;
      T.tLx = -1.8 * tuck; T.kLx = 2.0 * tuck; T.tRx = -1.8 * tuck; T.kRx = 2.0 * tuck; T.tLz = 0.1; T.tRz = -0.1;
      T.sLx = -1.3 * tuck; T.eLx = -1.9 * tuck; T.sLz = 0.2; T.sRz = -0.2;
      armR(T, -1.3 * tuck - 0.1 * (1 - tuck), -1.9 * tuck - 0.3 * (1 - tuck), 0.7);
      T.spineX = 0.7 * tuck; T.chestX = 0.3 * tuck; T.headX = 0.7 * tuck; T.neckX = 0.2 * tuck;
      T.capeX = 0.6;
      break;
    }
    case 'whirlwind': { // arms out; the Player spins the yaw
      rate = 20;
      const e = ease.out(seg(t, 0, 0.1)) * (1 - ease.in(seg(t, 0.92, 1)));
      T.sLz = 1.45 * e + 0.1 * (1 - e); T.sLx = 0; T.eLx = -0.1;
      T.sRz = -1.45 * e - 0.1 * (1 - e); armR(T, 0, -0.1, 0.0);
      T.spineX = 0.18 * e; T.chestY = 0; T.bodyRZ = 0.18 * e; T.headX = -0.1 * e;
      T.tLx = -0.25 * e; T.tRx = 0.25 * e; T.tLz = 0.3 * e; T.tRz = -0.3 * e; T.kLx = 0.4 * e + 0.1; T.kRx = 0.4 * e + 0.1;
      T.rootY = -0.12 * e + Math.sin(time * 14) * 0.02 * e; T.capeX = 1.2 * e; T.capeZ = 0.3 * Math.sin(time * 9) * e;
      break;
    }
    case 'hurt': {
      rate = 30;
      const env = Math.sin(Math.PI * ease.clamp01(t)) ;
      T.chestX = -0.45 * env; T.spineX = -0.2 * env; T.headX = -0.35 * env; T.headZ = 0.15 * env;
      T.rootZ = -0.14 * env; T.rootY = -0.08 * env;
      T.sLz = 0.1 + 0.7 * env; T.sRz = -0.1 - 0.7 * env; T.sLx = 0.3 * env; armR(T, 0.3 * env, -0.3, 0.55 - 0.5 * env);
      T.kLx = 0.1 + 0.4 * env; T.kRx = 0.1 + 0.3 * env; T.tLx = -0.25 * env; T.tRx = 0.1 * env;
      T.capeX = 0.2 + 0.7 * env;
      break;
    }
    case 'dead': {
      rate = 16;
      const kneel = ease.out(seg(t, 0, 0.4)); const fall = ease.in(seg(t, 0.4, 0.95));
      T.tLx = -0.3 * kneel; T.kLx = 1.5 * kneel; T.tRx = 0.2 * kneel; T.kRx = 1.7 * kneel; T.rootY = -0.42 * kneel * (1 - fall);
      T.spineX = -0.1 * kneel; T.headX = 0.5 * kneel * (1 - fall) + 0.1 * fall; T.chestX = 0.2 * kneel * (1 - fall);
      T.sLz = (0.15 + 0.9 * fall); T.sRz = -(0.15 + 0.9 * fall); T.sLx = 0.1; armR(T, 0.1, -0.2, 1.5);
      T.bodyRX = -Math.PI / 2 * fall; T.bodyY = -0.7 * fall; T.capeX = 0.2;
      rate = 14;
      break;
    }
    default:
      T.rootY = 0;
  }
  return { rate, spin, roll };
}

// -------------------------------------------------------------------------------- model
export function createPlayerModel(): CharacterModel {
  const rig = createRig();
  const { root } = rig;
  root.name = 'HeroModel';

  const skin = mat('#f0be96', 0.7);
  const hairM = mat('#965f32', 0.65);
  const eyeW = mat('#ffffff', 0.4);
  const iris = mat('#6a3a1c', 0.3);
  const dark = mat('#1d1418', 0.3);
  const capeM = mat('#cd3723', 0.85, 0, { side: THREE.DoubleSide, emissive: '#4a0e08', emissiveIntensity: 0.8 });
  const capeDark = mat('#8c1e14', 0.9, 0, { side: THREE.DoubleSide });
  const armorM = mat('#4a6ab0', 0.8);
  const trimM = mat('#d2a546', 0.4, 0.45);
  const leatherM = mat('#82552d', 0.8);
  const steelM = mat('#aab4be', 0.4, 0.4);
  const clothM = mat('#5f5f7d', 0.9);
  const glowM = mat('#7cc4ff', 0.3, 0, { emissive: '#4aa8ff', emissiveIntensity: 0.8 });

  // ---------------------------------------------------------------- torso & hips
  const pelvis = mesh(sphereGeo(), clothM, 0.31, 0.2, 0.23, 0, 0, 0);
  rig.hips.add(pelvis);
  const lower = latheMesh('hero_lower', [[0.1, -0.03], [0.165, 0.0], [0.17, 0.06], [0.165, 0.13], [0.178, 0.21]], armorM, 0.68);
  rig.spine.add(lower);
  const upper = latheMesh('hero_upper', [[0.001, -0.2], [0.17, -0.2], [0.205, -0.12], [0.225, -0.02], [0.235, 0.08], [0.215, 0.16], [0.13, 0.22], [0.001, 0.235]], armorM, 0.68);
  rig.chest.add(upper);
  // gold hem trim along the bottom of the armour
  const hem = mesh(cachedGeo('hemRing', () => new THREE.TorusGeometry(0.168, 0.012, 6, 20)), trimM, 1, 0.68, 1, 0, 0.205, 0);
  hem.rotation.x = Math.PI / 2; hem.scale.set(1, 0.68, 1);
  rig.spine.add(hem);
  // leather cross straps
  for (const s of [-1, 1]) {
    const st = mesh(boxGeo(), leatherM, 0.05, 0.4, 0.018, 0, 0.0, 0.142);
    st.rotation.z = s * 0.62;
    st.position.x = 0;
    rig.chest.add(st);
  }
  rig.chest.add(mesh(sphereGeo(), trimM, 0.06, 0.06, 0.03, 0, 0.0, 0.155));
  // belt, buckle, studs, pouches
  const belt = mesh(cylGeo(), leatherM, 0.36, 0.085, 0.26, 0, 0.0, 0);
  rig.spine.add(belt); belt.position.y = 0.0;
  rig.hips.add(mesh(boxGeo(), trimM, 0.075, 0.07, 0.025, 0, 0.08, 0.128));
  for (let i = 0; i < 9; i++) {
    const a = -1.4 + (i / 8) * 2.8;
    rig.hips.add(mesh(cachedGeo('studLow', () => new THREE.SphereGeometry(0.5, 6, 4)), trimM, 0.022, 0.022, 0.022, Math.sin(a) * 0.168, 0.08 - 0.0, Math.cos(a) * 0.123, false));
  }
  rig.hips.children[rig.hips.children.length - 1].position.y = 0.08;
  for (const s of [-1, 1]) rig.hips.add(mesh(boxGeo(), leatherM, 0.08, 0.1, 0.07, s * 0.19, 0.02, 0.05));
  // tunic tabs hanging from the belt
  const tabs: THREE.Object3D[] = [];
  for (const [x, z, w, ry] of [[0, 0.15, 0.13, 0], [0.17, 0.08, 0.1, 0.9], [-0.17, 0.08, 0.1, -0.9], [0, -0.15, 0.16, 0]] as const) {
    const tabG = new THREE.Group();
    tabG.position.set(x, 0.04, z); tabG.rotation.y = ry;
    tabG.add(mesh(boxGeo(), clothM, w, 0.2, 0.025, 0, -0.1, 0));
    tabG.add(mesh(boxGeo(), trimM, w, 0.018, 0.028, 0, -0.2, 0, false));
    rig.hips.add(tabG);
    tabs.push(tabG);
  }
  // scarf collar (red) + knot
  const scarf = mesh(cachedGeo('scarf', () => new THREE.TorusGeometry(0.135, 0.045, 8, 18)), capeM, 1, 1, 0.8, 0, 0.215, 0.0);
  scarf.rotation.x = Math.PI / 2 - 0.2;
  rig.chest.add(scarf);
  rig.chest.add(mesh(sphereGeo(), capeM, 0.09, 0.1, 0.06, 0.03, 0.17, 0.14));
  // back hilt over the right shoulder (reference: second blade visible)
  const hilt = new THREE.Group(); hilt.position.set(0.13, 0.06, -0.16); hilt.rotation.z = -0.8; hilt.rotation.x = -0.1;
  hilt.add(mesh(cylGeo(), leatherM, 0.03, 0.17, 0.03, 0, 0.09, 0));
  hilt.add(mesh(boxGeo(), trimM, 0.12, 0.025, 0.03, 0, 0.19, 0));
  hilt.add(mesh(sphereGeo(), trimM, 0.04, 0.04, 0.04, 0, 0.0, 0));
  rig.chest.add(hilt);

  // ---------------------------------------------------------------- neck, head, face, hair
  rig.neck.add(mesh(cylGeo(), skin, 0.1, 0.12, 0.1, 0, 0.0, 0));
  const head = mesh(cachedGeo('headSphere', () => new THREE.SphereGeometry(0.5, 24, 18)), skin, 0.38, 0.4, 0.37, 0, 0.0, 0.0);
  rig.head.add(head);
  for (const s of [-1, 1]) {
    // ears
    rig.head.add(mesh(sphereGeo(), skin, 0.05, 0.08, 0.04, s * 0.188, -0.005, 0));
    // eyes: white, iris, pupil, highlight
    const ex = s * 0.07;
    rig.head.add(mesh(sphereGeo(), eyeW, 0.07, 0.092, 0.04, ex, 0.0, 0.158, false));
    rig.head.add(mesh(sphereGeo(), iris, 0.052, 0.074, 0.03, ex, -0.004, 0.172, false));
    rig.head.add(mesh(sphereGeo(), dark, 0.028, 0.04, 0.02, ex, -0.004, 0.183, false));
    rig.head.add(mesh(sphereGeo(), eyeW, 0.016, 0.02, 0.012, ex + s * -0.012, 0.018, 0.19, false));
    // brows
    const br = mesh(boxGeo(), hairM, 0.065, 0.014, 0.012, ex, 0.07, 0.165, false);
    br.rotation.z = -s * 0.2;
    rig.head.add(br);
  }
  rig.head.add(mesh(sphereGeo(), skin, 0.03, 0.03, 0.03, 0, -0.045, 0.184, false));
  rig.head.add(mesh(boxGeo(), dark, 0.048, 0.011, 0.008, 0, -0.095, 0.17, false));
  // hair: cap + swept tufts
  const hairCap = mesh(sphereGeo(), hairM, 0.415, 0.37, 0.405, 0, 0.045, -0.02);
  rig.head.add(hairCap);
  const tuft = (x: number, y: number, z: number, len: number, rx: number, rz: number, w = 0.075): void => {
    const t = mesh(coneGeo(), hairM, w, len, w * 0.9, x, y, z);
    t.rotation.set(rx, 0, rz);
    t.position.y += len * 0.35;
    rig.head.add(t);
  };
  // crown spikes (up/back), side swoops, brow fringe
  tuft(0.0, 0.17, 0.0, 0.2, -0.3, 0, 0.1);
  tuft(0.1, 0.14, -0.02, 0.19, -0.2, -0.55); tuft(-0.1, 0.14, -0.02, 0.19, -0.2, 0.55);
  tuft(0.17, 0.06, -0.03, 0.17, 0, -1.0); tuft(-0.17, 0.06, -0.03, 0.17, 0, 1.0);
  tuft(0.0, 0.12, -0.12, 0.2, -1.1, 0, 0.11);
  tuft(0.08, 0.1, -0.1, 0.17, -0.9, -0.5); tuft(-0.08, 0.1, -0.1, 0.17, -0.9, 0.5);
  tuft(0.05, 0.16, 0.1, 0.15, 0.9, -0.2, 0.06); tuft(-0.04, 0.17, 0.11, 0.16, 0.9, 0.3, 0.06);
  tuft(0.115, 0.11, 0.11, 0.14, 0.7, -0.6, 0.06); tuft(-0.12, 0.12, 0.1, 0.14, 0.7, 0.7, 0.06);
  tuft(0.0, 0.0, -0.17, 0.18, -2.1, 0, 0.12);

  // ---------------------------------------------------------------- cape (3 chained segments)
  const capeSeg: THREE.Group[] = [];
  let capeParent: THREE.Object3D = rig.capeRoot;
  const widths = [0.42, 0.48, 0.56, 0.66];
  const capeGeo = (i: number): THREE.BufferGeometry => cachedGeo(`capeSeg${i}`, () => {
    const g = new THREE.PlaneGeometry(1, 1, 1, 1);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) pos.setX(v, pos.getX(v) * (pos.getY(v) > 0 ? widths[i] : widths[i + 1]));
    g.computeVertexNormals();
    return g;
  });
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    g.position.y = i === 0 ? 0 : -0.27;
    const panel = mesh(capeGeo(i), capeM, 1, 0.28, 1, 0, -0.14, 0);
    g.add(panel);
    capeParent.add(g);
    capeParent = g;
    capeSeg.push(g);
  }
  // ragged hem: downward pointing triangular tongues
  const hemGeo = cachedGeo('hemTri', () => { const c = new THREE.ConeGeometry(0.5, 1, 3); c.rotateY(Math.PI / 6); c.rotateX(Math.PI); return c; });
  for (let i = 0; i < 5; i++) {
    const tg = mesh(hemGeo, capeDark, 0.13, 0.13 + (i % 2) * 0.07, 0.02, (i - 2) * 0.13, -0.28 - 0.05, 0);
    capeSeg[2].add(tg);
  }
  rig.capeRoot.position.set(0, 0.17, -0.15);

  // ---------------------------------------------------------------- arms
  const pauldrons: THREE.Group[] = [];
  for (const [sh, el, wr, s] of [[rig.shL, rig.elL, rig.wrL, 1], [rig.shR, rig.elR, rig.wrR, -1]] as const) {
    limb(sh, 0.28, 0.054, skin, 0.047);
    limb(sh, 0.14, 0.076, armorM, 0.072); // short sleeve
    el.add(mesh(sphereGeo(), skin, 0.09, 0.09, 0.09, 0, 0, 0));
    limb(el, 0.25, 0.05, skin, 0.042);
    // bracer: leather cylinder + gold rims
    el.add(mesh(cylGeo(), leatherM, 0.14, 0.15, 0.14, 0, -0.14, 0));
    el.add(mesh(cylGeo(), trimM, 0.15, 0.02, 0.15, 0, -0.065, 0, false));
    el.add(mesh(cylGeo(), trimM, 0.145, 0.02, 0.145, 0, -0.215, 0, false));
    // glove / fist
    wr.add(mesh(sphereGeo(), leatherM, 0.115, 0.115, 0.115, 0, -0.045, 0.0));
    // pauldron
    const pg = new THREE.Group();
    pg.position.set(s * 0.03, 0.04, 0);
    pg.add(mesh(sphereGeo(), armorM, 0.25, 0.17, 0.25, 0, 0, 0));
    const rim = mesh(cachedGeo('pauldronRim', () => new THREE.TorusGeometry(0.12, 0.012, 6, 16)), trimM, 1, 1, 1, 0, -0.02, 0, false);
    rim.rotation.x = Math.PI / 2;
    pg.add(rim);
    sh.add(pg);
    pauldrons.push(pg);
  }
  // left thumb hint & right grip detail are covered by the fist sphere

  // ---------------------------------------------------------------- legs
  for (const [th, kn, an] of [[rig.thL, rig.knL, rig.anL], [rig.thR, rig.knR, rig.anR]] as const) {
    limb(th, 0.4, 0.1, clothM, 0.082);
    kn.add(mesh(sphereGeo(), clothM, 0.15, 0.15, 0.15, 0, 0, 0));
    limb(kn, 0.36, 0.08, clothM, 0.062);
    const pad = mesh(sphereGeo(), steelM, 0.13, 0.12, 0.07, 0, 0.0, 0.075);
    kn.add(pad);
    // boot: shaft + cuff + strap + foot
    const shaft = limb(kn, 0.27, 0.088, leatherM, 0.075);
    shaft.position.y = -0.1;
    kn.add(mesh(cylGeo(), leatherM, 0.21, 0.06, 0.21, 0, -0.12, 0));
    kn.add(mesh(cylGeo(), trimM, 0.19, 0.016, 0.19, 0, -0.16, 0, false));
    an.add(mesh(sphereGeo(), leatherM, 0.17, 0.13, 0.32, 0, -0.04, 0.06));
    an.add(mesh(sphereGeo(), leatherM, 0.12, 0.09, 0.12, 0, -0.07, 0.17));
    an.add(mesh(cylGeo(), mat('#3b2814', 0.9), 0.14, 0.025, 0.3, 0, -0.095, 0.05, false));
  }

  // ---------------------------------------------------------------- state: weapon / armour / flash
  let weaponObj: THREE.Object3D | null = null;
  let weaponId: string | null = null;
  const setWeapon = (id: string | null): void => {
    if (weaponObj) rig.handSocket.remove(weaponObj);
    weaponObj = null; weaponId = id;
    if (!id) return;
    weaponObj = createWeaponModel(id);
    rig.handSocket.add(weaponObj);
  };

  const mats = [skin, hairM, eyeW, iris, dark, capeM, capeDark, armorM, trimM, leatherM, steelM, clothM, glowM];
  const baseEmis = new Map(mats.map((m) => [m, [m.emissive.clone(), m.emissiveIntensity] as const]));
  let flashT = 0;
  let flashCol = new THREE.Color('#ffffff');
  const setArmor = (id: string | null): void => {
    const L = ARMOR_LOOKS[id ?? 'traveler_tunic'] ?? ARMOR_LOOKS.traveler_tunic;
    armorM.color.set(L.armor); armorM.metalness = L.armorMetal; armorM.roughness = L.armorRough;
    armorM.emissive.set(L.armorEmis ?? '#000000'); armorM.emissiveIntensity = L.armorEmis ? 0.4 : 0;
    baseEmis.set(armorM, [armorM.emissive.clone(), armorM.emissiveIntensity]);
    leatherM.color.set(L.leather); trimM.color.set(L.trim); clothM.color.set(L.underTunic);
    for (const p of pauldrons) p.scale.setScalar(L.pauldron);
  };
  setArmor('traveler_tunic');

  const P = zeroPose();
  const T = zeroPose();
  const tmpE = new THREE.Euler();
  void tmpE; void capsuleGeo; void ROLL_PIVOT_Y;

  const update = (pose: CharacterPose, dt: number): void => {
    for (const k of KEYS) T[k] = 0;
    const { rate, spin, roll } = solve(T, pose);
    const a = 1 - Math.exp(-rate * Math.min(dt, 0.05));
    for (const k of KEYS) P[k] += (T[k] - P[k]) * a;

    // Player owns root.position; all pose offsets live in the body group
    rig.body.position.set(0, ROLL_PIVOT_Y + P.bodyY + P.rootY, P.rootZ);
    rig.body.rotation.set(roll || P.bodyRX, spin, P.bodyRZ);
    rig.hips.rotation.set(P.hipsX, P.hipsY, P.hipsZ);
    rig.spine.rotation.set(P.spineX, P.spineY, P.spineZ);
    rig.chest.rotation.set(P.chestX, P.chestY, P.chestZ);
    rig.chest.scale.set(1 + P.chestScale, 1 + P.chestScale * 1.5, 1 + P.chestScale);
    rig.neck.rotation.set(P.neckX, P.neckY, 0);
    rig.head.rotation.set(P.headX, P.headY, P.headZ);
    rig.shL.rotation.set(P.sLx, P.sLy, P.sLz); rig.elL.rotation.x = P.eLx; rig.wrL.rotation.x = P.wLx;
    rig.shR.rotation.set(P.sRx, P.sRy, P.sRz); rig.elR.rotation.x = P.eRx; rig.wrR.rotation.x = P.wRx;
    rig.thL.rotation.set(P.tLx, 0, P.tLz); rig.knL.rotation.x = P.kLx; rig.anL.rotation.x = P.aLx;
    rig.thR.rotation.set(P.tRx, 0, P.tRz); rig.knR.rotation.x = P.kRx; rig.anR.rotation.x = P.aRx;

    // tunic tabs follow the legs a little
    tabs[0].rotation.x = Math.min(0.2, Math.max(-0.7, (P.tLx + P.tRx) * 0.5)) * 0.8;
    tabs[3].rotation.x = -tabs[0].rotation.x * 0.5;

    // cape: chained lag + wave
    const t = pose.time;
    const sp = pose.speed;
    for (let i = 0; i < 3; i++) {
      const wave = Math.sin(t * 3.1 - i * 1.0) * (0.05 + 0.12 * sp) + Math.sin(t * 1.3 + i) * 0.03;
      capeSeg[i].rotation.x = (i === 0 ? 0.12 : 0.0) + (P.capeX + 0.04) * (i === 0 ? 0.55 : 0.35) + wave;
      capeSeg[i].rotation.z = Math.sin(t * 2.2 - i * 0.9) * 0.05 * (0.4 + sp) + P.capeZ * (i + 1) * 0.4;
    }

    // flash tint
    if (flashT > 0) {
      flashT -= dt;
      const k = Math.max(0, flashT / 0.2);
      for (const m of mats) {
        m.emissive.copy(flashCol); m.emissiveIntensity = 0.6 * k;
      }
      if (flashT <= 0) for (const m of mats) { const [c, i] = baseEmis.get(m)!; m.emissive.copy(c); m.emissiveIntensity = i; }
    }
  };

  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).receiveShadow = false; });
  setWeapon(null);

  return {
    root,
    handSocket: rig.handSocket,
    update,
    setWeapon,
    setArmor,
    flash() {
      flashT = 0.2;
      flashCol = new THREE.Color(Math.random() < 0.5 ? '#ffffff' : '#ff4040');
      flashCol.set('#ff6a5a');
    },
  };
  void weaponId;
}
