import * as THREE from 'three';
import { REGIONS } from '../../core/types';
import { fbm } from '../../core/noise';
import { regionAt, RIDGES } from '../Terrain';
import { Builder, LodScatter, Motes, Scatter, StaticBatch, TAU, boxCollider, createFlames, faceTo, glowPoints, hash2, okSolid, pick, regionFade, rr, sample, trunkCollider, type Ctx } from './common';
import { addBlocker, pathClearance } from './layout';
import { bush, crystalCluster, fern, flower, grassTuft, lilyPad, mats, mediumTree, mushroom, pineTree, reeds, rimSample, rock, spire } from './foliage';
import { createWater, createWaterfall } from './water';
import { archway, bannerCloth, bannerPole, boulder, column, crate, lampPost, signpost, sack, tent, STONE, STONE_DARK, WOOD, WOOD_DARK } from '../props/structures';

const R = REGIONS.valley;
const inValley = (x: number, z: number) => regionAt(x, z) === 'valley' || (x > 120 && x < 230 && Math.abs(z) < 40);
const CRYSTAL_TINTS = ['#5aa8ff', '#7a6aff', '#b06aff', '#ff6ad0', '#5affe8', '#8ad0ff'];

export function buildValley(ctx: Ctx): void {
  const rand = ctx.rand;
  const phys = ctx.physics;
  const gy = (x: number, z: number) => phys.terrainHeight(x, z);
  const batch = new StaticBatch(ctx, 80);
  const glows: { p: [number, number, number]; color: string; size: number }[] = [];
  const flames: { p: [number, number, number]; s: number; color?: string }[] = [];

  addBlocker(178, 6, 14); // Quill's camp
  addBlocker(270, -10, 30); // rune terrace
  addBlocker(298, 74, 12); // falls bank
  addBlocker(330, -10, 14); // seal portal

  // ------------------------------------------------------------------ crystals
  const clusters = [crystalCluster(1, 5, 1), crystalCluster(2, 6, 1.3), crystalCluster(3, 4, 0.9), crystalCluster(4, 7, 1.6)].map((g) => new Scatter(g, mats.crystal(), { cell: 100, maxDist: 240, cast: false }));
  const bigCrystals = [crystalCluster(5, 4, 3.2), crystalCluster(6, 5, 4.4)].map((g) => new Scatter(g, mats.crystal(), { cell: 100, maxDist: 360, cast: true }));
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    10,
    (x, z, h, rnd) => {
      const n = fbm(x * 0.03 + 20, z * 0.03, 2);
      if (n < -0.1 + rnd() * 0.2) return;
      const s = rr(rnd, 0.7, 1.6);
      const col = pick(rnd, CRYSTAL_TINTS);
      const big = rnd() < 0.12;
      (big ? bigCrystals[Math.floor(rnd() * 2)] : clusters[Math.floor(rnd() * 4)]).add(x, h, z, rnd() * TAU, s, s, s, col);
      if (big || s > 1.2) phys.addCircle(x, z, big ? 2.0 * s : 0.8 * s, h - 1, h + (big ? 6 : 2), { blocksCamera: big });
      glows.push({ p: [x, h + (big ? 5 : 1.4) * s, z], color: col, size: big ? 10 : 4.2 });
    },
    { region: inValley, solid: true, noWater: true }
  );
  // crystal spires on the rim / cliffs
  const rimCrystals = [crystalCluster(7, 5, 4), crystalCluster(8, 6, 6.5)].map((g) => new Scatter(g, mats.crystal(), { cell: 120, maxDist: 400 }));
  rimSample(ctx, 'valley', 0.0, 0.5, 11, (x, z, h, m, rnd) => {
    if (rnd() < 0.35) return;
    const s = rr(rnd, 0.9, 1.7);
    const col = pick(rnd, CRYSTAL_TINTS);
    rimCrystals[Math.floor(rnd() * 2)].add(x, h - 0.6, z, rnd() * TAU, s, s, s, col);
    if (rnd() < 0.5) glows.push({ p: [x, h + 6 * s, z], color: col, size: 13 });
  });
  // violet rock + spires on the rim
  const rimRocks = [rock(11, ['#4c4a78', '#8a84c0'], 3.5, 1.2), rock(12, ['#4c4a78', '#9a94d0'], 5, 1.4), spire(13, ['#4c4a78', '#9a94d0'], 10, 2.2)].map((g) => new Scatter(g, mats.rock(), { cell: 120, maxDist: 360 }));
  rimSample(ctx, 'valley', 0.0, 0.5, 8, (x, z, h, m, rnd) => {
    if (rnd() < 0.4) return;
    const s = rr(rnd, 0.8, 1.7);
    rimRocks[Math.floor(rnd() * 3)].add(x, h - 0.7, z, rnd() * TAU, s, s, s, pick(rnd, ['#ffffff', '#e0d8ff', '#d0e0ff']));
  });
  // crystal-pines and twisted blossom trees
  const pines = [() => pineTree(31, ['#2a4a8a', '#7a9aff'], 12), () => pineTree(32, ['#4a3a9a', '#a88aff'], 15), () => pineTree(33, ['#1f5a7a', '#5ad0d8'], 10)].map((g) => new LodScatter(g, mats.treeSmall(), { cell: 100, maxDist: 280, cast: true }, 90));
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    13,
    (x, z, h, rnd) => {
      const n = fbm(x * 0.02 - 5, z * 0.02 + 8, 3);
      if (n < -0.05 + rnd() * 0.2) return;
      const s = rr(rnd, 0.8, 1.4);
      pines[Math.floor(rnd() * 3)].add(x, h - 0.3, z, rnd() * TAU, s, s, s, pick(rnd, ['#ffffff', '#ffd8ff', '#d8f0ff']));
      trunkCollider(ctx, x, z, 0.5 * s, 6);
    },
    { region: inValley, solid: true, noWater: true }
  );
  const blossom = [() => mediumTree(41, ['#6a3aa8', '#ff8ad8']), () => mediumTree(42, ['#3a5ac8', '#9ad8ff'])].map((g) => new LodScatter(g, mats.treeSmall(), { cell: 100, maxDist: 260, cast: true }, 90));
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    24,
    (x, z, h, rnd) => {
      if (rnd() < 0.4) return;
      const s = rr(rnd, 0.9, 1.5);
      blossom[Math.floor(rnd() * 2)].add(x, h - 0.2, z, rnd() * TAU, s, s, s, '#ffffff');
      trunkCollider(ctx, x, z, 0.5 * s, 5);
    },
    { region: inValley, solid: true, noWater: true }
  );
  // understory
  const ferns = new Scatter(fern(['#2a7a8a', '#8ae8d8'], 7, 1.0), mats.plant(), { cell: 40, maxDist: 90 });
  const grass = new Scatter(grassTuft(0.6, ['#2a5a7a', '#8ad8c8']), mats.grass(), { cell: 32, maxDist: 55 });
  const flowers = new Scatter(flower(0.55, 0.15), mats.plant(), { cell: 40, maxDist: 85 });
  const mush = new Scatter(mushroom(0.7, 0.45), mats.glow(), { cell: 50, maxDist: 120 });
  const rocks = [rock(51, ['#5a5888', '#9a98c8']), rock(52, ['#5a5888', '#a8a4d8'], 1.4, 0.8)].map((g) => new Scatter(g, mats.rock(), { cell: 90, maxDist: 200, cast: true }));
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    1.7,
    (x, z, h, rnd) => {
      const s = rr(rnd, 0.7, 1.4);
      grass.add(x, h - 0.02, z, rnd() * TAU, s, s * rr(rnd, 0.7, 1.3), s, pick(rnd, ['#ffffff', '#b0ffe8', '#d0b0ff', '#a0d0ff']));
      if (rnd() < 0.08) flowers.add(x + 0.3, h - 0.02, z, rnd() * TAU, rr(rnd, 0.8, 1.3), 1, 1, pick(rnd, ['#ff6ad0', '#9a7aff', '#6ad0ff', '#ffffff']));
    },
    { region: inValley, path: 0.8, noWater: true }
  );
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    4.5,
    (x, z, h, rnd) => {
      if (rnd() < 0.5) return;
      const s = rr(rnd, 0.7, 1.4);
      ferns.add(x, h - 0.03, z, rnd() * TAU, s, s, s, pick(rnd, ['#ffffff', '#d8b8ff', '#b8f0ff']));
    },
    { region: inValley, path: 1.0, noWater: true }
  );
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    9,
    (x, z, h, rnd) => {
      if (rnd() < 0.55) return;
      const col = pick(rnd, ['#6a9cff', '#c07aff', '#6affd8', '#ff8ad0']);
      for (let i = 0; i < 4; i++) {
        const px = x + rr(rnd, -1, 1);
        const pz = z + rr(rnd, -1, 1);
        const s = rr(rnd, 0.6, 1.4);
        mush.add(px, gy(px, pz) - 0.03, pz, rnd() * TAU, s, s, s, col);
      }
      glows.push({ p: [x, h + 0.6, z], color: col, size: 3 });
    },
    { region: inValley, path: 1.5, noWater: true }
  );
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    15,
    (x, z, h, rnd) => {
      if (rnd() < 0.4) return;
      const s = rr(rnd, 0.7, 2.0);
      rocks[Math.floor(rnd() * 2)].add(x, h - 0.1, z, rnd() * TAU, s, s * 0.8, s, pick(rnd, ['#ffffff', '#e0d8ff']));
      if (s > 1.0) phys.addCircle(x, z, 0.75 * s, h - 1, h + s, { blocksCamera: s > 1.6 });
    },
    { region: inValley, solid: true }
  );

  // ------------------------------------------------------------------ water + falls
  createWater(ctx, { level: -1.6, cx: 270, cz: -10, half: 170, res: 512, shallow: '#78d8f0', deep: '#3a3ad8', foam: '#f4f0ff', glow: '#7a5aff', glowAmount: 0.18, maxDepth: 4, region: (x, z) => regionAt(x, z) === 'valley' });
  const lilies = new Scatter(lilyPad(), mats.plant(), { cell: 40, maxDist: 90 });
  const reedS = new Scatter(reeds(1.3), mats.plant(), { cell: 40, maxDist: 100 });
  for (let i = 0; i < 1400; i++) {
    const x = R.center[0] + rr(rand, -150, 150);
    const z = R.center[1] + rr(rand, -120, 120);
    if (regionAt(x, z) !== 'valley') continue;
    const h = gy(x, z);
    const depth = -1.6 - h;
    if (depth > 0.15 && depth < 1.4 && rand() < 0.35) lilies.add(x, -1.57, z, rand() * TAU, rr(rand, 0.8, 1.5), 1, 1, pick(rand, ['#ffd8ff', '#d8e8ff', '#ffffff']));
    else if (depth < 0.2 && depth > -0.8 && rand() < 0.5) reedS.add(x, h - 0.05, z, rand() * TAU, rr(rand, 0.9, 1.5), 1, 1, pick(rand, ['#ffffff', '#d0ffe8']));
  }
  // Crystal Falls
  const base0 = gy(296, 79);
  let topZ = 90;
  while (topZ < 125 && gy(296, topZ) < base0 + 28) topZ += 1;
  let baseZ = 82;
  while (baseZ > 70 && gy(296, baseZ) > base0 + 1.5) baseZ -= 0.5;
  const fall = createWaterfall(ctx, phys, [296, topZ], [296, baseZ], 6.5, { color: '#a8e0ff', mist: '#f0f4ff', lift: 0.8 });
  for (const dx of [-8, 8, -14, 14]) {
    const x = 296 + dx;
    const z = baseZ + 2 + Math.abs(dx) * 0.1;
    rimCrystals[0].add(x, gy(x, z) - 0.3, z, rand() * TAU, 1.1, 1.1, 1.1, pick(rand, CRYSTAL_TINTS));
    glows.push({ p: [x, gy(x, z) + 5, z], color: '#8ad0ff', size: 9 });
  }
  glows.push({ p: [296, fall.base.y + 1.5, baseZ], color: '#ffffff', size: 10 });
  // second, smaller cascade on the north cliffs
  const fall2 = createWaterfall(ctx, phys, [225, -108], [225, -92], 3.2, { color: '#b8d8ff', mist: '#f0f4ff', lift: 0.6 });
  void fall2;

  // ------------------------------------------------------------------ Quill's camp (178,6)
  {
    const tg = tent('#5a3fa8', '#a68aee', 2.7);
    batch.addGround(tg, 'solid', 185, -2, faceTo(185, -2, 176, 6) + Math.PI);
    phys.addCircle(185, -2, 2.4, gy(185, -2) - 1, gy(185, -2) + 3.6, { blocksCamera: true });
    // table with books + shelves
    const B = new Builder(5);
    B.box(2.2, 0.08, 1.1, WOOD, [0, 0.85, 0]);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(0.1, 0.85, 0.1, WOOD_DARK, [sx * 0.95, 0, sz * 0.45]);
    const bc = ['#c83a5a', '#3a5ac8', '#e8b030', '#3aa86a', '#8a3ac8'];
    for (let i = 0; i < 7; i++) B.box(0.22, 0.28 + (i % 3) * 0.05, 0.16, bc[i % 5], [-0.8 + i * 0.26, 0.93, 0.05 * (i % 2)], [0, hash2(i, 3) * 0.4, 0]);
    B.glowNext = 1.4;
    B.sphere(0.16, 1, ['#7ad8ff', '#d0f4ff'], [0.7, 1.25, -0.25]);
    B.glowNext = 0;
    const table = B.build();
    batch.addGround(table, 'glow', 170, -2, 0.4);
    phys.addBox(170, -2, 1.2, 0.65, -0.4, gy(170, -2) - 0.5, gy(170, -2) + 1.0);
    glows.push({ p: [170.7, gy(170, -2) + 1.5, -2.2], color: '#7ad8ff', size: 3.5 });
    const shelf = new Builder(6);
    shelf.box(2.4, 2.2, 0.5, WOOD_DARK, [0, 0, 0]);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 9; i++) shelf.box(0.18, 0.5, 0.36, bc[(i + r) % 5], [-1.0 + i * 0.25, 0.1 + r * 0.7, 0.05]);
    const sg = shelf.build();
    batch.addGround(sg, 'solid', 188, 12, faceTo(188, 12, 176, 6));
    boxCollider(ctx, 188, 12, 1.3, 0.35, faceTo(188, 12, 176, 6), 2.4, false);
    batch.addGround(crate(1), 'solid', 182, 14, 0.4);
    batch.addGround(sack(), 'solid', 184, 15, 0.1);
    // lamps
    const lp = lampPost(3);
    for (const [x, z] of [[170, 12], [190, 4], [170, -8]] as [number, number][]) {
      batch.addGround(lp.solid, 'solid', x, z);
      batch.addGround(lp.glow, 'glow', x, z);
      phys.addCircle(x, z, 0.2, gy(x, z) - 0.5, gy(x, z) + 3.5);
      glows.push({ p: [x, gy(x, z) + 3.3, z], color: '#8ad8ff', size: 3.4 });
    }
    // big floating prism over the camp
    const pr = new Builder(8);
    pr.glowNext = 1.0;
    pr.cone(0.7, 1.4, 4, ['#7ad8ff', '#e8f8ff'], [0, 0, 0]);
    pr.cone(0.7, 1.4, 4, ['#7ad8ff', '#e8f8ff'], [0, 0, 0], [Math.PI, 0, 0]);
    const prism = pr.build();
    const pm = new THREE.Mesh(prism, mats.glow());
    pm.position.set(178, gy(178, 6) + 5, 6);
    ctx.group.add(pm);
    ctx.updaters.push((t) => {
      pm.rotation.y = t * 0.7;
      pm.position.y = gy(178, 6) + 5 + Math.sin(t * 1.3) * 0.25;
    });
    glows.push({ p: [178, gy(178, 6) + 5, 6], color: '#8ad8ff', size: 9 });
    batch.addGround(bannerPole(4), 'solid', 172, 16, 0.2);
    batch.addGround(bannerCloth('#5a3fa8', '#a68aee', 1, 2.2, 4), 'cloth', 172, 16, 0.2, 1, 0);
    batch.addGround(signpost(), 'solid', 160, 4, 0.2);
  }

  // ------------------------------------------------------------------ rune pillar sites
  const runeGeo = (() => {
    const B = new Builder(9);
    B.glowNext = 1.7;
    B.box(0.8, 0.07, 0.8, ['#6ab8ff', '#d0f0ff'], [0, 0, 0]);
    return B.build();
  })();
  const runeSites: [number, number][] = [[232, -58], [305, 42], [318, -52]];
  for (const [sx, sz] of runeSites) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      const x = sx + Math.cos(a) * 4.6;
      const z = sz + Math.sin(a) * 4.6;
      batch.add(runeGeo, 'glow', x, gy(x, z) + 0.03, z, -a);
      if (i % 2 === 0) glows.push({ p: [x, gy(x, z) + 0.3, z], color: '#8ad0ff', size: 1.8 });
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.8;
      const x = sx + Math.cos(a) * 7.6;
      const z = sz + Math.sin(a) * 7.6;
      if (!okSolid(x, z, -4)) continue;
      clusters[3].add(x, gy(x, z), z, rand() * TAU, 1.1, 1.1, 1.1, pick(rand, CRYSTAL_TINTS));
      phys.addCircle(x, z, 1.1, gy(x, z) - 1, gy(x, z) + 3, { blocksCamera: false });
      glows.push({ p: [x, gy(x, z) + 2, z], color: '#a08aff', size: 5 });
    }
    // broken columns at the site
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 2.1;
      const x = sx + Math.cos(a) * 9.5;
      const z = sz + Math.sin(a) * 9.5;
      batch.addGround(column(4.2, 0.5, 1, 20 + i), 'solid', x, z, rand() * TAU);
      phys.addCircle(x, z, 0.7, gy(x, z) - 1, gy(x, z) + 3);
    }
  }

  // ------------------------------------------------------------------ Rune Terrace (270,-10): ancient ruins
  {
    const tx = 270;
    const tz = -10;
    // glowing rune ring inlaid in the floor
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      for (const [r, g] of [[8, 1], [13, 1]] as [number, number][]) {
        const x = tx + Math.cos(a) * r;
        const z = tz + Math.sin(a) * r;
        batch.add(runeGeo, 'glow', x, gy(x, z) + 0.03, z, -a, [g * (r > 10 ? 1.2 : 1), 1, g]);
      }
    }
    for (let i = 0; i < 8; i++) glows.push({ p: [tx + Math.cos(i * 0.785) * 10.5, gy(tx, tz) + 0.4, tz + Math.sin(i * 0.785) * 10.5], color: '#80c8ff', size: 3 });
    // columns around
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.3;
      const x = tx + Math.cos(a) * 19;
      const z = tz + Math.sin(a) * 19;
      if (pathClearance(x, z) < 2.5) continue;
      batch.addGround(column(6 + hash2(i, 1) * 2.5, 0.65, i % 3 === 0 ? 1 : 0, 50 + i), 'solid', x, z, rand() * TAU);
      phys.addCircle(x, z, 0.85, gy(x, z) - 1, gy(x, z) + 7, { blocksCamera: true });
      if (i % 3 !== 0) glows.push({ p: [x, gy(x, z) + 8.5, z], color: '#90d0ff', size: 3 });
    }
    // gate arches on the east-west path
    for (const ax of [236, 304]) {
      batch.addGround(archway(8, 6.6, ax === 304, ax), 'solid', ax, -10, Math.PI / 2);
      for (const s of [-1, 1]) phys.addCircle(ax, -10 + s * 4, 0.95, gy(ax, -10) - 1, gy(ax, -10) + 7, { blocksCamera: true });
      glows.push({ p: [ax, gy(ax, -10) + 8.8, -10], color: '#a8d8ff', size: 4 });
    }
    // terrace walls (low ruins) at the north and south
    for (const [dz, rot] of [[-27, 0], [27, 0]] as [number, number][]) {
      for (let k = -2; k <= 2; k++) {
        if (Math.abs(k) < 1 && dz) continue;
        const x = tx + k * 9.4;
        const z = tz + dz + (k % 2) * 1.5;
        if (pathClearance(x, z) < 2) continue;
        const g = new Builder(Math.abs(k) + 3);
        for (let i = 0; i < 4; i++) g.box(2.3, 0.9 + hash2(k, i) * 2.0, 1.2, i % 2 ? ['#5a587e', '#9490c0'] : ['#4a4870', '#807cb0'], [-3.5 + i * 2.35, 0, 0], [0, hash2(i, k) * 0.1, 0]);
        batch.addGround(g.build(), 'solid', x, z, rot);
        boxCollider(ctx, x, z, 4.8, 0.7, rot, 2.6, false);
      }
    }
  }

  // ------------------------------------------------------------------ seal portal + ridge walls (330,-10)
  {
    const rd = RIDGES[0];
    const x = rd.x;
    const z = rd.gapZ;
    batch.addGround(archway(14.4, 9.5, false, 77), 'solid', x, z, Math.PI / 2);
    for (const s of [-1, 1]) phys.addCircle(x, z + s * 7.2, 1.2, gy(x, z) - 1, gy(x, z) + 11, { blocksCamera: true });
    // crystal-studded keystone + flanking giants
    for (const s of [-1, 1]) {
      bigCrystals[1].add(x - 2, gy(x, z + s * 11), z + s * 11, rand() * TAU, 1.1, 1.1, 1.1, s > 0 ? '#ff6ad0' : '#7a6aff');
      glows.push({ p: [x - 2, gy(x, z + s * 11) + 7, z + s * 11], color: s > 0 ? '#ff6ad0' : '#7a6aff', size: 16 });
      phys.addCircle(x - 2, z + s * 11, 2.6, gy(x, z) - 2, gy(x, z) + 8, { blocksCamera: true });
    }
    glows.push({ p: [x, gy(x, z) + 11.5, z], color: '#d0b8ff', size: 8 });
    // solid walls along the ridge so nobody walks around the seal (door collider covers the gap)
    phys.addBox(x, -68.5, 3.4, 50, 0, -6, 60, { blocksCamera: false });
    phys.addBox(x, 56, 3.4, 56.5, 0, -6, 60, { blocksCamera: false });
    // glowing runes lining the approach
    for (let i = 0; i < 6; i++) {
      const px = 300 + i * 5;
      for (const s of [-1, 1]) {
        batch.add(runeGeo, 'glow', px, gy(px, -10 + s * 5) + 0.03, -10 + s * 5, 0);
      }
    }
  }

  // ------------------------------------------------------------------ Colossus arena (358,-10): ring of crystals
  {
    const ax = 358;
    const az = -10;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + 0.1;
      const r = 25.5 + hash2(i, 4) * 2;
      const x = ax + Math.cos(a) * r;
      const z = az + Math.sin(a) * r;
      const col = CRYSTAL_TINTS[i % CRYSTAL_TINTS.length];
      const big = i % 2 === 0;
      (big ? bigCrystals[1] : bigCrystals[0]).add(x, gy(x, z) - 0.2, z, rand() * TAU, big ? 1.0 : 1.2, 1, big ? 1.0 : 1.2, col);
      phys.addCircle(x, z, big ? 3.0 : 2.0, gy(x, z) - 2, gy(x, z) + 9, { blocksCamera: false });
      glows.push({ p: [x, gy(x, z) + (big ? 7 : 4), z], color: col, size: big ? 14 : 9 });
    }
    // floor runes
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * TAU;
      const x = ax + Math.cos(a) * 14.5;
      const z = az + Math.sin(a) * 14.5;
      batch.add(runeGeo, 'glow', x, gy(x, z) + 0.03, z, -a, [1.2, 1, 1]);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      glows.push({ p: [ax + Math.cos(a) * 14.5, gy(ax, az) + 0.4, az + Math.sin(a) * 14.5], color: '#b090ff', size: 3.5 });
    }
  }

  // ------------------------------------------------------------------ valley gate flanks (140,-1)
  {
    const gx = 140;
    for (const s of [-1, 1]) {
      const z = -1 + s * 10.4;
      batch.addGround(column(8, 0.95, 0, 90 + s), 'solid', gx, z, 0);
      phys.addCircle(gx, z, 1.2, gy(gx, z) - 1, gy(gx, z) + 9, { blocksCamera: true });
      glows.push({ p: [gx, gy(gx, z) + 9.4, z], color: '#a0d8ff', size: 4 });
      for (let k = 0; k < 6; k++) {
        const bz = -1 + s * (13.4 + k * 3.2);
        batch.addGround(boulder(2.3 + hash2(k, s) * 0.9, 20 + k), 'solid', gx + rr(rand, -1, 1), bz, rand() * TAU);
        phys.addCircle(gx, bz, 2.5, gy(gx, bz) - 1, gy(gx, bz) + 4.5, { blocksCamera: true });
      }
    }
  }

  // ------------------------------------------------------------------ build
  for (const g of clusters) g.build(ctx);
  for (const g of bigCrystals) g.build(ctx);
  for (const g of rimCrystals) g.build(ctx);
  for (const g of rimRocks) g.build(ctx);
  for (const g of pines) g.build(ctx);
  for (const g of blossom) g.build(ctx);
  ferns.build(ctx);
  grass.build(ctx);
  flowers.build(ctx);
  mush.build(ctx);
  for (const g of rocks) g.build(ctx);
  lilies.build(ctx);
  reedS.build(ctx);
  batch.finish();
  ctx.group.add(glowPoints(glows, 7));
  if (flames.length) {
    const fl = createFlames(ctx, flames);
    ctx.updaters.push((t) => fl.update(t));
  }
  const motes = new Motes({ count: Math.round(150 * ctx.density), size: 70, height: 7, colors: ['#8ad0ff', '#c0a0ff', '#ff9ae0', '#9affee'], pointSize: 0.3, rise: 0.05, drift: 2, speed: 0.6, opacity: 1 }, rand);
  const sparkle = new Motes({ count: Math.round(90 * ctx.density), size: 40, height: 3, colors: ['#ffffff', '#d8f0ff'], pointSize: 0.12, speed: 1.2, drift: 1, opacity: 0.9 }, rand);
  ctx.group.add(motes.points, sparkle.points);
  ctx.updaters.push((_t, _dt, p) => {
    const f = regionFade(R.center, R.radius, p);
    motes.update(p, phys, f);
    sparkle.update(p, phys, f);
  });
  void STONE;
  void STONE_DARK;
  void bush;
}
