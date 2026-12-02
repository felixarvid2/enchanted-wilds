import * as THREE from 'three';
import { Builder, TAU, foliageMaterial, hash2, type Ctx } from './common';
import { playableMask } from '../Terrain';
import { regionAt } from '../Terrain';
import type { RegionId } from '../../core/types';
import { REGIONS } from '../../core/types';

/** Shared materials + geometry prototypes for trees, plants, rocks, crystals. */
export const mats = {
  tree: () => foliageMaterial({ wind: 0.00045, freq: 1.1, tint: true }),
  treeSmall: () => foliageMaterial({ wind: 0.003, freq: 1.5, tint: true }),
  grass: () => foliageMaterial({ wind: 0.4, freq: 2.0, side: THREE.DoubleSide, flat: false, roughness: 1, tint: true }),
  plant: () => foliageMaterial({ wind: 0.06, freq: 1.8, tint: true, side: THREE.DoubleSide, flat: false }),
  rock: () => foliageMaterial({ roughness: 0.95, tint: true }),
  glow: () => foliageMaterial({ glow: true, tint: true, glowPulse: 0.12, roughness: 0.6 }),
  glowPlant: () => foliageMaterial({ glow: true, tint: true, wind: 0.04, glowPulse: 0.2, roughness: 0.7, side: THREE.DoubleSide }),
  crystal: () => foliageMaterial({ glow: true, tint: true, glowPulse: 0.15, roughness: 0.25, metalness: 0.1 }),
  solid: () => foliageMaterial({ roughness: 0.9 }),
  solidGlow: () => foliageMaterial({ glow: true, roughness: 0.8, glowPulse: 0.1 }),
  cloth: () => foliageMaterial({ wind: 0.03, freq: 2.4, side: THREE.DoubleSide, roughness: 0.9 }),
};

const V = (x: number, y: number, z: number): [number, number, number] => [x, y, z];

/** Trunk centreline with gentle twist. */
function trunkPath(h: number, twist: number, seed: number, n = 7, lean = 0): [number, number, number][] {
  const pts: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    pts.push(V(Math.sin(t * 4 + seed) * twist * t + lean * t * t, t * h, Math.cos(t * 3.4 + seed * 1.3) * twist * 0.8 * t));
  }
  return pts;
}

function canopyBlobs(B: Builder, cx: number, cy: number, cz: number, spread: number, rad: number, n: number, seed: number, cols: [string, string]): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + hash2(seed, i) * 1.2;
    const rdist = i === 0 ? 0 : spread * (0.55 + hash2(i, seed) * 0.5);
    const y = cy + (i === 0 ? rad * 0.5 : (hash2(seed + 3, i) - 0.3) * rad * 0.7);
    B.blob(rad * (0.8 + hash2(seed, i + 9) * 0.45), cols, V(cx + Math.cos(a) * rdist, y, cz + Math.sin(a) * rdist), V(1, 0.78, 1), 0.2, 1, seed + i, true);
  }
}

const BARK = ['#4a3226', '#7a5638'] as [string, string];

/** Huge twisting forest tree (~22 m). */
export function giantTree(seed: number, canopy: [string, string] = ['#276b35', '#7fcf4e']): THREE.BufferGeometry {
  const B = new Builder(seed);
  const h = 21 + hash2(seed, 1) * 4;
  const pts = trunkPath(h, 2.2, seed, 8, hash2(seed, 5) * 2 - 1);
  const radii = [2.3, 2.0, 1.7, 1.45, 1.25, 1.05, 0.85, 0.6];
  B.tube(pts, radii, 8, BARK);
  // buttress roots
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + seed;
    B.cone(0.9, 3.4, 5, ['#4a3226', '#6a4a30'], V(Math.cos(a) * 1.9, -0.3, Math.sin(a) * 1.9), [0.95, -a + Math.PI / 2, 0]);
  }
  const top = pts[pts.length - 1];
  // branches into outer canopy lobes
  const lobes = 5;
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * TAU + hash2(seed, 7);
    const sy = h * (0.58 + i * 0.07);
    const sp = pts[Math.min(pts.length - 1, Math.round((sy / h) * (pts.length - 1)))];
    const ex = top[0] + Math.cos(a) * 6.2;
    const ez = top[2] + Math.sin(a) * 6.2;
    const ey = h * (0.78 + hash2(seed, i) * 0.12);
    B.tube([sp, V((sp[0] + ex) / 2, (sp[1] + ey) / 2 + 0.6, (sp[2] + ez) / 2), V(ex, ey, ez)], [0.55, 0.42, 0.28], 5, BARK);
    B.blob(4.2 + hash2(seed, i + 20) * 1.4, canopy, V(ex, ey + 2.2, ez), V(1.1, 0.7, 1.1), 0.22, 1, seed + i, true);
  }
  B.blob(6.4, canopy, V(top[0], h + 2.4, top[2]), V(1.15, 0.72, 1.15), 0.2, 1, seed + 40, true);
  B.blob(4.5, canopy, V(top[0] + 1, h + 6, top[2] - 1), V(1, 0.75, 1), 0.2, 1, seed + 41, true);
  return B.build();
}

/** Medium broadleaf tree (~9 m). */
export function mediumTree(seed: number, canopy: [string, string] = ['#2e7d3a', '#8fd856']): THREE.BufferGeometry {
  const B = new Builder(seed);
  const h = 7.5 + hash2(seed, 2) * 3;
  const pts = trunkPath(h, 0.7, seed, 5, hash2(seed, 4) - 0.5);
  B.tube(pts, [0.55, 0.45, 0.36, 0.28, 0.18], 6, BARK);
  const top = pts[pts.length - 1];
  canopyBlobs(B, top[0], h - 0.5, top[2], 1.9, 2.7, 4 + Math.floor(hash2(seed, 6) * 2), seed, canopy);
  return B.build();
}

/** Tiered pine / fir. */
export function pineTree(seed: number, cols: [string, string] = ['#1f5e3a', '#5fae5a'], h = 13): THREE.BufferGeometry {
  const B = new Builder(seed);
  B.cyl(0.28, 0.5, h * 0.35, 6, BARK);
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const r = (1 - t) * 3.1 + 0.8;
    B.cone(r, h * 0.3, 7, cols, V(0, h * 0.2 + t * h * 0.72, 0), [0, i, 0], true);
  }
  return B.build();
}

/** Round bushy shrub. */
export function bush(seed: number, cols: [string, string] = ['#2f8a3c', '#8fd84f'], r = 0.9): THREE.BufferGeometry {
  const B = new Builder(seed);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + seed;
    B.blob(r * (0.75 + hash2(seed, i) * 0.4), cols, V(Math.cos(a) * r * 0.6, r * 0.55, Math.sin(a) * r * 0.6), V(1, 0.8, 1), 0.2, 1, seed + i, true);
  }
  return B.build();
}

/** Short grass tuft (4 blades, 3 tris each). */
export function grassTuft(h = 0.7, cols: [string, string] = ['#2c6e2a', '#9be05a']): THREE.BufferGeometry {
  const B = new Builder(3);
  B.jitter = 0.12;
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.4;
    const lean = 0.25 + (i % 2) * 0.2;
    const bh = h * (0.7 + (i / 3) * 0.5);
    const w = 0.055;
    const g = new THREE.BufferGeometry();
    const bx = Math.cos(a) * 0.06;
    const bz = Math.sin(a) * 0.06;
    const dx = Math.cos(a + 1.2);
    const dz = Math.sin(a + 1.2);
    const mx = bx + Math.cos(a) * lean * 0.3;
    const mz = bz + Math.sin(a) * lean * 0.3;
    const tx = bx + Math.cos(a) * lean * 1.0;
    const tz = bz + Math.sin(a) * lean * 1.0;
    const P = [
      bx - dx * w, 0, bz - dz * w,
      bx + dx * w, 0, bz + dz * w,
      mx - dx * w * 0.6, bh * 0.55, mz - dz * w * 0.6,
      mx + dx * w * 0.6, bh * 0.55, mz + dz * w * 0.6,
      tx, bh, tz,
    ];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 4]);
    g.computeVertexNormals();
    B.add(g, cols, [0, 0, 0], [0, 0, 0], 1, true);
  }
  return B.build();
}

/** Fern / broad leaf plant. */
export function fern(cols: [string, string] = ['#2a7a3a', '#74d070'], blades = 7, len = 1.1): THREE.BufferGeometry {
  const B = new Builder(5);
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * TAU;
    const g = new THREE.BufferGeometry();
    const w = 0.16;
    const l = len * (0.8 + hash2(i, 1) * 0.4);
    // curved leaf: base -> mid (raised) -> tip (drooping)
    const P = [-w * 0.3, 0.02, 0, w * 0.3, 0.02, 0, -w, l * 0.35, l * 0.35, w, l * 0.35, l * 0.35, 0, l * 0.5, l * 0.85];
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 4]);
    g.computeVertexNormals();
    B.add(g, cols, [0, 0, 0], [0, a, 0], 1, true);
  }
  return B.build();
}

/** Simple flower: stem + head (head tinted by instance colour). */
export function flower(h = 0.55, headR = 0.14): THREE.BufferGeometry {
  const B = new Builder(9);
  B.cyl(0.02, 0.03, h, 4, ['#2a6e2a', '#5fb04a']);
  B.cone(0.13, 0.12, 4, '#3a8a3a', V(0.0, h * 0.35, 0), [0, 0.5, 0.0]);
  B.sphere(headR, 0, '#ffffff', V(0, h + 0.02, 0), V(1, 0.55, 1), true);
  B.sphere(headR * 0.45, 0, '#ffd23a', V(0, h + 0.1, 0), 1);
  return B.build();
}

/** Glowing mushroom (cap glows, tinted by instance). */
export function mushroom(h = 0.6, capR = 0.38): THREE.BufferGeometry {
  const B = new Builder(11);
  B.cyl(0.07, 0.1, h, 6, '#e8e4cc');
  B.glowNext = 0.9;
  B.sphere(capR, 1, ['#6a8cff', '#c0f0ff'], V(0, h, 0), V(1, 0.6, 1), true);
  B.glowNext = 0;
  return B.build();
}

/** Lumpy rock (grey-brown); tint with instance colour. */
export function rock(seed: number, cols: [string, string] = ['#6c6860', '#a9a496'], r = 1, flat = 0.8): THREE.BufferGeometry {
  const B = new Builder(seed);
  B.blob(r, cols, V(0, r * 0.35 * flat, 0), V(1.1, flat, 1), 0.32, 1, seed, true);
  if (hash2(seed, 77) > 0.4) B.blob(r * 0.55, cols, V(r * 0.85, r * 0.15, r * 0.3), V(1, 0.7, 1), 0.3, 1, seed + 3, true);
  return B.build();
}

/** Tall standing stone / boulder spire. */
export function spire(seed: number, cols: [string, string] = ['#5d5a60', '#9a96a0'], h = 4, r = 0.9): THREE.BufferGeometry {
  const B = new Builder(seed);
  B.cyl(r * 0.45, r, h, 6, cols, V(0, -0.3, 0), [hash2(seed, 1) * 0.12, 0, hash2(seed, 2) * 0.12], true);
  B.cone(r * 0.46, h * 0.28, 6, cols, V(0, h - 0.3, 0), [0, 0, 0], true);
  return B.build();
}

/** Crystal cluster (glowing, tint with instance colour). */
export function crystalCluster(seed: number, n = 5, size = 1): THREE.BufferGeometry {
  const B = new Builder(seed);
  B.jitter = 0.05;
  B.glowNext = 0.55;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + hash2(seed, i) * 1.5;
    const d = i === 0 ? 0 : 0.5 + hash2(seed, i + 4) * 0.5;
    const h = size * (i === 0 ? 2.4 : 1.1 + hash2(seed, i + 8) * 1.2);
    const r = size * (i === 0 ? 0.42 : 0.24 + hash2(seed, i + 2) * 0.12);
    const lean = i === 0 ? 0.08 : 0.28 + hash2(seed, i + 6) * 0.3;
    const rot: [number, number, number] = [lean * Math.cos(a), 0, -lean * Math.sin(a)];
    const base: [number, number, number] = [Math.cos(a) * d * size, -0.1, Math.sin(a) * d * size];
    B.cyl(r, r * 1.05, h * 0.62, 6, ['#6a5ad8', '#b9a8ff'], base, rot, true);
    // tip: cone placed on top of the shaft following lean
    const tipBase: [number, number, number] = [base[0] + Math.sin(rot[2] * -1) * h * 0.62 * 0, base[1] + h * 0.62, base[2]];
    const shaftTop = new THREE.Vector3(0, h * 0.62, 0).applyEuler(new THREE.Euler(rot[0], 0, rot[2], 'YXZ'));
    tipBase[0] = base[0] + shaftTop.x;
    tipBase[1] = base[1] + shaftTop.y;
    tipBase[2] = base[2] + shaftTop.z;
    B.cone(r, h * 0.42, 6, ['#b9a8ff', '#f4eeff'], tipBase, rot, true);
  }
  B.glowNext = 0;
  B.cone(size * 0.9, size * 0.35, 7, ['#3a3558', '#555070'], V(0, -0.15, 0), [Math.PI, 0, 0]);
  return B.build();
}

/** Wooden fence post+rails segment of given length along X. */
export function fenceSegment(len = 2.4): THREE.BufferGeometry {
  const B = new Builder(2);
  B.box(0.14, 1.1, 0.14, ['#5a3e28', '#8a6842'], V(-len / 2, 0, 0));
  B.box(0.14, 1.1, 0.14, ['#5a3e28', '#8a6842'], V(len / 2, 0, 0));
  B.box(len, 0.1, 0.08, '#7a5a38', V(0, 0.62, 0));
  B.box(len, 0.1, 0.08, '#7a5a38', V(0, 0.9, 0));
  return B.build();
}

/**
 * Scatter over the mountain rim of a region (just outside the playable mask), where mask is in [lo, hi].
 */
export function rimSample(ctx: Ctx, id: RegionId, lo: number, hi: number, spacing: number, fn: (x: number, z: number, h: number, mask: number, rnd: () => number) => void): void {
  const R = REGIONS[id];
  const sp = spacing / Math.sqrt(ctx.density);
  const ext = R.radius + 90;
  const n = Math.ceil(ext / sp);
  for (let j = -n; j <= n; j++)
    for (let i = -n; i <= n; i++) {
      const x = R.center[0] + (i + ctx.rand()) * sp;
      const z = R.center[1] + (j + ctx.rand()) * sp;
      if (Math.hypot(x - R.center[0], z - R.center[1]) > ext) continue;
      if (regionAt(x, z) !== id) continue;
      const m = playableMask(x, z);
      if (m < lo || m > hi) continue;
      fn(x, z, ctx.physics.terrainHeight(x, z), m, ctx.rand);
    }
}

export function tangentRot(theta: number): number {
  return -(theta + Math.PI / 2);
}

/** Cattail / reed clump. */
export function reeds(h = 1.5): THREE.BufferGeometry {
  const B = new Builder(61);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3;
    B.cyl(0.015, 0.03, h * (0.8 + hash2(i, 3) * 0.4), 4, ['#3a5a2a', '#8aa84a'], [Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15], [Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12], true);
  }
  B.cyl(0.05, 0.05, 0.28, 6, '#5a3a22', [0.12, h * 0.78, 0.06]);
  B.cyl(0.05, 0.05, 0.28, 6, '#5a3a22', [-0.1, h * 0.7, -0.08]);
  return B.build();
}

export function lilyPad(): THREE.BufferGeometry {
  const B = new Builder(62);
  B.cyl(0.45, 0.45, 0.03, 8, ['#2f8a3c', '#6cc04a']);
  B.sphere(0.12, 0, '#ffb0d8', [0.1, 0.1, 0.05], [1, 0.7, 1], true);
  return B.build();
}

/** Hanging moss strand curtain (swamp trees). */
export function mossStrands(n = 6, len = 2.4, seed = 1): THREE.BufferGeometry {
  const B = new Builder(seed);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + seed;
    const l = len * (0.6 + hash2(seed, i) * 0.7);
    B.cone(0.16, l, 4, ['#9ad870', '#3f7a46'], [Math.cos(a) * 0.5, -l, Math.sin(a) * 0.5], [Math.PI, 0, 0], true);
  }
  return B.build();
}

export function sunflower(): THREE.BufferGeometry {
  const B = new Builder(81);
  B.cyl(0.035, 0.06, 1.7, 5, ['#2a6a28', '#5aa83a']);
  B.cone(0.3, 0.12, 4, '#3a8a30', [0.18, 0.7, 0], [0, 0, -1.1], false);
  B.cone(0.26, 0.1, 4, '#3a8a30', [-0.16, 1.05, 0], [0, 0, 1.1], false);
  B.add(new THREE.CylinderGeometry(0.44, 0.44, 0.07, 12), '#f4b814', [0, 1.78, 0.04], [Math.PI / 2 - 0.5, 0, 0], 1, true);
  B.add(new THREE.CylinderGeometry(0.4, 0.4, 0.08, 12), '#ffd83a', [0, 1.78, 0.045], [Math.PI / 2 - 0.5, 0.26, 0], 1, true);
  B.add(new THREE.CylinderGeometry(0.2, 0.2, 0.11, 8), '#5a3a1a', [0, 1.78, 0.07], [Math.PI / 2 - 0.5, 0, 0]);
  return B.build();
}

export function wheat(h = 1.0): THREE.BufferGeometry {
  const B = new Builder(82);
  B.jitter = 0.1;
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26;
    const hh = h * (0.85 + hash2(i, 2) * 0.3);
    B.cyl(0.012, 0.022, hh, 3, ['#9a8a38', '#d8c060'], [Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1], [Math.sin(a) * 0.14, 0, Math.cos(a) * 0.14], true);
    B.cone(0.05, 0.22, 4, ['#d8a838', '#f4d870'], [Math.cos(a) * 0.1 + Math.sin(a) * 0.14 * hh, hh - 0.08, Math.sin(a) * 0.1 + Math.cos(a) * 0.14 * hh], [Math.sin(a) * 0.14, 0, Math.cos(a) * 0.14], true);
  }
  return B.build();
}

/** Gnarled swamp tree with arching roots, drooping canopy and glowing shelf fungi. */
export function swampTree(seed: number, dead = false): THREE.BufferGeometry {
  const B = new Builder(seed);
  const h = 8 + hash2(seed, 1) * 5;
  const lean = (hash2(seed, 2) - 0.5) * 5;
  const pts = trunkPath(h, 1.6, seed, 7, lean);
  const bark: [string, string] = ['#2a2420', '#5a4a3c'];
  B.tube(pts, [0.95, 0.8, 0.62, 0.5, 0.38, 0.26, 0.14], 7, bark);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + seed;
    const r = 3.2 + hash2(seed, i) * 1.8;
    B.tube([[Math.cos(a) * 0.5, 1.6, Math.sin(a) * 0.5], [Math.cos(a) * r * 0.55, 1.3, Math.sin(a) * r * 0.55], [Math.cos(a) * r, -0.5, Math.sin(a) * r]], [0.42, 0.3, 0.14], 5, bark);
  }
  const top = pts[pts.length - 1];
  for (let i = 0; i < (dead ? 5 : 3); i++) {
    const a = (i / 3) * TAU + hash2(seed, 9);
    const sp = pts[3 + (i % 3)];
    const ex = sp[0] + Math.cos(a) * (dead ? 3.4 : 3.8);
    const ez = sp[2] + Math.sin(a) * (dead ? 3.4 : 3.8);
    const ey = sp[1] + 1.8 + hash2(seed, i) * 2;
    B.tube([sp, [(sp[0] + ex) / 2, (sp[1] + ey) / 2 + 0.5, (sp[2] + ez) / 2], [ex, ey, ez]], [0.3, 0.22, 0.08], 5, bark);
    if (!dead) {
      B.blob(2.5, ['#1c3a30', '#4f8a5a'], [ex, ey + 0.6, ez], [1.3, 0.55, 1.3], 0.22, 1, seed + i, true);
      B.add(mossStrands(5, 2.8, seed + i), ['#9ad870', '#3f7a46'], [ex, ey - 0.3, ez], [0, 0, 0], 1, true);
    } else {
      B.tube([[ex, ey, ez], [ex + Math.cos(a) * 1.2, ey + 1.2, ez + Math.sin(a) * 1.2], [ex + Math.cos(a) * 2, ey + 2.4, ez + Math.sin(a) * 2]], [0.1, 0.07, 0.03], 4, bark);
    }
  }
  if (!dead) {
    B.blob(3.2, ['#1c3a30', '#4f8a5a'], [top[0], h + 0.6, top[2]], [1.4, 0.55, 1.4], 0.22, 1, seed + 20, true);
    B.add(mossStrands(8, 3.2, seed + 9), ['#9ad870', '#3f7a46'], [top[0], h - 0.2, top[2]], [0, 0, 0], 1, true);
  }
  // glowing shelf fungi
  B.glowNext = 0.9;
  for (let i = 0; i < 4; i++) {
    const t = 0.15 + i * 0.16;
    const p = pts[Math.round(t * 6)];
    const a = hash2(seed, i + 30) * TAU;
    B.cone(0.5, 0.28, 7, i % 2 ? ['#2affc0', '#b8fff0'] : ['#ff6ad8', '#ffd0f4'], [p[0] + Math.cos(a) * 0.8, p[1], p[2] + Math.sin(a) * 0.8], [0.0, 0, Math.PI / 2 - 1.2]);
  }
  B.glowNext = 0;
  return B.build();
}

/** Luminous bloom (glowing bulb on a stem), tinted per instance. */
export function glowBloom(h = 0.9): THREE.BufferGeometry {
  const B = new Builder(91);
  B.cyl(0.025, 0.04, h, 4, ['#1a4a3a', '#3a8a5a']);
  B.cone(0.3, 0.1, 4, '#1f6a4a', [0.15, h * 0.3, 0], [0, 0, -1.0]);
  B.cone(0.26, 0.1, 4, '#1f6a4a', [-0.13, h * 0.5, 0.05], [0, 0, 1.0]);
  B.glowNext = 1.4;
  B.sphere(0.17, 1, ['#ffffff', '#ffffff'], [0, h + 0.1, 0], [1, 1.2, 1], true);
  B.glowNext = 0.8;
  B.cone(0.2, 0.2, 5, ['#ffffff', '#ffffff'], [0, h - 0.12, 0], [Math.PI, 0, 0], true);
  B.glowNext = 0;
  return B.build();
}

/** Big luminous lily for swamp water: flat pad + glowing flower. */
export function glowLily(): THREE.BufferGeometry {
  const B = new Builder(92);
  B.cyl(0.6, 0.6, 0.04, 9, ['#1f5a40', '#3a9a62']);
  B.glowNext = 1.3;
  for (let i = 0; i < 5; i++) B.cone(0.12, 0.38, 4, ['#ffffff', '#ffffff'], [Math.cos(i * 1.26) * 0.12, 0.04, Math.sin(i * 1.26) * 0.12], [Math.cos(i * 1.26) * 0.7, 0, Math.sin(i * 1.26) * 0.7], true);
  B.glowNext = 0;
  return B.build();
}
