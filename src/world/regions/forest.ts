import * as THREE from 'three';
import { REGIONS } from '../../core/types';
import { fbm } from '../../core/noise';
import { regionAt } from '../Terrain';
import { LodScatter, Motes, Scatter, StaticBatch, TAU, boxCollider, createFlames, glowPoints, hash2, okSolid, pick, regionFade, rr, sample, trunkCollider, type Ctx } from './common';
import { addBlocker, pathClearance, STREAMS, streamClearance } from './layout';
import { bush, fern, flower, giantTree, grassTuft, lilyPad, mats, mediumTree, mushroom, pineTree, reeds, rimSample, rock, spire, tangentRot } from './foliage';
import { createWater } from './water';
import { archway, barrel, boulder, column, crate, fireBase, plankBridge, palisade, ruinWall, signpost, tent, bannerPole, bannerCloth, STONE } from '../props/structures';
import { Builder } from './common';

const CX = REGIONS.forest.center[0];
const CZ = REGIONS.forest.center[1];
const inForest = (x: number, z: number) => regionAt(x, z) === 'forest';

export function buildForest(ctx: Ctx): void {
  const rand = ctx.rand;
  const phys = ctx.physics;
  const R = REGIONS.forest;

  // ---- clearings (solid scatter keeps out)
  addBlocker(0, 328, 20); // starting glade
  addBlocker(-55, 258, 17); // shrine ruins
  addBlocker(42, 262, 21); // goblin camp
  addBlocker(0, 200, 27); // Thornmaw
  addBlocker(-69, 208, 9); // secret alcove
  addBlocker(0, 150, 12); // bridge
  addBlocker(0, 128, 12); // gate

  const batch = new StaticBatch(ctx, 80);
  const glows: { p: [number, number, number]; color: string; size: number }[] = [];
  const flames: { p: [number, number, number]; s: number; color?: string }[] = [];

  // ------------------------------------------------------------------ trees
  const canopyTints = ['#ffffff', '#ffffff', '#ffffff', '#f2ffb0', '#b8ffd0', '#ffe9a8', '#d6ffc8'];
  const giantMk: (() => THREE.BufferGeometry)[] = [() => giantTree(1), () => giantTree(2, ['#2a7a45', '#7fe08a']), () => giantTree(3, ['#357a30', '#b8e050'])];
  const giants = giantMk.map((g) => new LodScatter(g, mats.tree(), { cell: 100, maxDist: 300, cast: true }, 110));
  sample(
    ctx,
    CX,
    CZ,
    R.radius,
    15,
    (x, z, h, rnd) => {
      const d = fbm(x * 0.022 + 3, z * 0.022, 3);
      if (d < -0.12 + rnd() * 0.1) return;
      const s = rr(rnd, 0.75, 1.3);
      giants[Math.floor(rnd() * 3)].add(x, h - 0.4, z, rnd() * TAU, s, s * rr(rnd, 0.95, 1.15), s, pick(rnd, canopyTints));
      trunkCollider(ctx, x, z, 1.5 * s, 8);
    },
    { region: inForest, solid: true }
  );
  const medMk: (() => THREE.BufferGeometry)[] = [() => mediumTree(11), () => mediumTree(12, ['#3a8a3a', '#a8e060']), () => mediumTree(13, ['#2a6a42', '#6cc070']), () => mediumTree(14, ['#4a8a30', '#d8e060'])];
  const meds = medMk.map((g) => new LodScatter(g, mats.treeSmall(), { cell: 70, maxDist: 165, cast: true }, 75));
  sample(
    ctx,
    CX,
    CZ,
    R.radius,
    8.5,
    (x, z, h, rnd) => {
      const d = fbm(x * 0.03 + 9, z * 0.03 - 4, 3);
      if (d < -0.25 + rnd() * 0.25) return;
      const s = rr(rnd, 0.7, 1.25);
      meds[Math.floor(rnd() * 4)].add(x, h - 0.2, z, rnd() * TAU, s, s, s, pick(rnd, canopyTints));
      trunkCollider(ctx, x, z, 0.45 * s, 5);
    },
    { region: inForest, solid: true }
  );

  // pines on the mountain rim
  const pines = [() => pineTree(21), () => pineTree(22, ['#2a6a4a', '#7acc7a'], 16), () => pineTree(23, ['#1c5a40', '#4a9a5a'], 11)].map((g) => new LodScatter(g, mats.treeSmall(), { cell: 120, maxDist: 250, cast: false }, 90));
  rimSample(ctx, 'forest', 0.0, 0.62, 10, (x, z, h, m, rnd) => {
    if (rnd() < 0.15 + (1 - m) * 0.1 && m < 0.05) return;
    const s = rr(rnd, 0.9, 1.9) * (m < 0.1 ? 1.4 : 1);
    pines[Math.floor(rnd() * 3)].add(x, h - 0.5, z, rnd() * TAU, s, s * rr(rnd, 0.9, 1.3), s, pick(rnd, canopyTints));
    if (m > 0.4) trunkCollider(ctx, x, z, 0.5 * s, 6);
  });
  // rim giants on lower slopes
  const rimGiants = new LodScatter(() => giantTree(4, ['#245f3a', '#6cc060']), mats.tree(), { cell: 120, maxDist: 250, cast: false }, 90);
  rimSample(ctx, 'forest', 0.2, 0.75, 16, (x, z, h, m, rnd) => {
    if (rnd() < 0.2 || !okSolid(x, z, 1)) return;
    const s = rr(rnd, 0.9, 1.5);
    rimGiants.add(x, h - 0.4, z, rnd() * TAU, s, s, s, pick(rnd, canopyTints));
    trunkCollider(ctx, x, z, 1.5 * s, 8);
  });
  // rim rocks / cliffs
  const rimRocks = [rock(31, ['#5a584c', '#8e8a78'], 3.2, 1.1), rock(32, ['#5a584c', '#8e8a78'], 4.5, 1.3), spire(33, ['#5a584c', '#a09c88'], 8, 1.8)].map((g) => new Scatter(g, mats.rock(), { cell: 120, maxDist: 340, cast: false }));
  rimSample(ctx, 'forest', 0.0, 0.45, 9, (x, z, h, m, rnd) => {
    if (rnd() < 0.55) return;
    const s = rr(rnd, 0.8, 1.7);
    rimRocks[Math.floor(rnd() * 3)].add(x, h - 0.6, z, rnd() * TAU, s, s, s, pick(rnd, ['#ffffff', '#e8e0d0', '#d8e0d0']));
  });

  // ------------------------------------------------------------------ understory
  const bushGeos = [bush(41), bush(42, ['#2a7a45', '#6ccc80'], 1.1), bush(43, ['#3a7a2a', '#c0d850'], 0.8)].map((g) => new Scatter(g, mats.treeSmall(), { cell: 50, maxDist: 150, cast: false }));
  sample(
    ctx,
    CX,
    CZ,
    R.radius,
    5.5,
    (x, z, h, rnd) => {
      if (rnd() < 0.35) return;
      const s = rr(rnd, 0.7, 1.6);
      bushGeos[Math.floor(rnd() * 3)].add(x, h - 0.05, z, rnd() * TAU, s, s, s, pick(rnd, canopyTints));
    },
    { region: inForest, solid: true }
  );
  const ferns = new Scatter(fern(), mats.plant(), { cell: 40, maxDist: 90 });
  const ferns2 = new Scatter(fern(['#2a6a3a', '#9ae070'], 6, 0.8), mats.plant(), { cell: 40, maxDist: 90 });
  sample(
    ctx,
    CX,
    CZ,
    R.radius,
    3.4,
    (x, z, h, rnd) => {
      if (fbm(x * 0.05 - 7, z * 0.05, 2) < -0.1 && rnd() < 0.7) return;
      const s = rr(rnd, 0.7, 1.5);
      (rnd() < 0.5 ? ferns : ferns2).add(x, h - 0.03, z, rnd() * TAU, s, s, s, pick(rnd, ['#ffffff', '#d8ffd0', '#c8f0a0']));
    },
    { region: inForest, path: 1.0 }
  );
  const grass = new Scatter(grassTuft(0.75), mats.grass(), { cell: 32, maxDist: 55 });
  sample(
    ctx,
    CX,
    CZ,
    R.radius,
    1.5,
    (x, z, h, rnd) => {
      if (streamClearance(x, z) < 0.5) return;
      const s = rr(rnd, 0.7, 1.5);
      grass.add(x, h - 0.02, z, rnd() * TAU, s, s * rr(rnd, 0.7, 1.4), s, pick(rnd, ['#ffffff', '#e8ffd0', '#c8e8a0', '#a8d890']));
    },
    { region: inForest, path: 0.8, noWater: true }
  );
  // flowers: colour patches
  const flowers = new Scatter(flower(), mats.plant(), { cell: 40, maxDist: 85 });
  const fcols = ['#ff6ab0', '#ffd23a', '#ffffff', '#9a7aff', '#ff8a4a', '#6ad0ff'];
  sample(
    ctx,
    CX,
    CZ,
    R.radius,
    1.1,
    (x, z, h, rnd) => {
      const f = fbm(x * 0.07 + 20, z * 0.07 + 5, 2);
      if (f < 0.12 || rnd() < 0.55) return;
      const idx = Math.floor(((fbm(x * 0.03, z * 0.03 + 9, 2) + 1) * 3) % fcols.length);
      flowers.add(x, h - 0.02, z, rnd() * TAU, rr(rnd, 0.8, 1.4), rr(rnd, 0.8, 1.4), rr(rnd, 0.8, 1.4), fcols[(idx + (rnd() < 0.2 ? 1 : 0)) % fcols.length]);
    },
    { region: inForest, path: 0.6, noWater: true }
  );
  // glowing mushroom clusters
  const mush = new Scatter(mushroom(), mats.glow(), { cell: 50, maxDist: 110 });
  const mushBig = new Scatter(mushroom(1.1, 0.7), mats.glow(), { cell: 50, maxDist: 160 });
  const mcols = ['#6a9cff', '#b07aff', '#6affd8', '#ff8ad0'];
  sample(
    ctx,
    CX,
    CZ,
    R.radius,
    9,
    (x, z, h, rnd) => {
      if (rnd() < 0.45) return;
      const col = pick(rnd, mcols);
      const n = 3 + Math.floor(rnd() * 5);
      for (let i = 0; i < n; i++) {
        const a = rnd() * TAU;
        const d = rnd() * 1.4;
        const px = x + Math.cos(a) * d;
        const pz = z + Math.sin(a) * d;
        const s = rr(rnd, 0.6, 1.5);
        (s > 1.25 ? mushBig : mush).add(px, phys.terrainHeight(px, pz) - 0.03, pz, rnd() * TAU, s, s, s, col);
      }
      glows.push({ p: [x, h + 0.6, z], color: col, size: 3.2 });
    },
    { region: inForest, path: 1.5, noWater: true }
  );
  // scattered rocks
  const rocks = [rock(51), rock(52, ['#6a6a58', '#9a9a80'], 1), rock(53, ['#5a5e58', '#8a9488'], 1.2, 0.7)].map((g) => new Scatter(g, mats.rock(), { cell: 90, maxDist: 200, cast: true }));
  sample(
    ctx,
    CX,
    CZ,
    R.radius,
    16,
    (x, z, h, rnd) => {
      if (rnd() < 0.4) return;
      const s = rr(rnd, 0.7, 2.0);
      rocks[Math.floor(rnd() * 3)].add(x, h - 0.1, z, rnd() * TAU, s, s * rr(rnd, 0.7, 1.1), s, pick(rnd, ['#ffffff', '#e8e4d8', '#d8e0d0']));
      if (s > 1.0) ctx.physics.addCircle(x, z, 0.75 * s, h - 1, h + 0.9 * s, { blocksCamera: s > 1.6 });
    },
    { region: inForest, solid: true }
  );

  // ------------------------------------------------------------------ streams + water
  createWater(ctx, {
    level: 0.6,
    cx: CX,
    cz: CZ,
    half: 190,
    res: 512,
    shallow: '#8fe0c8',
    deep: '#2a8f98',
    foam: '#f4ffff',
    maxDepth: 2.5,
    region: (x, z) => regionAt(x, z) === 'forest',
  });
  const lilies = new Scatter(lilyPad(), mats.plant(), { cell: 40, maxDist: 90 });
  const stoneBank = new Scatter(rock(61, ['#6a6a60', '#a0a090'], 0.8, 0.8), mats.rock(), { cell: 100, maxDist: 110 });
  const reedS = new Scatter(reeds(1.4), mats.plant(), { cell: 40, maxDist: 100 });
  for (const st of STREAMS) {
    for (let i = 0; i < st.pts.length; i += 1) {
      const [x, z] = st.pts[i];
      if (!inForest(x, z)) continue;
      if (rand() < 0.2) {
        const lx = x + rr(rand, -1.2, 1.2);
        const lz = z + rr(rand, -1.2, 1.2);
        if (phys.terrainHeight(lx, lz) < 0.35) lilies.add(lx, 0.62, lz, rand() * TAU, rr(rand, 0.8, 1.5), 1, 1, pick(rand, ['#ffffff', '#ffe0f0', '#fff0c0']));
      }
      for (const side of [-1, 1]) {
        if (rand() < 0.28) {
          const a = rand() * TAU;
          const px = x + side * rr(rand, 3, 5.5) * Math.cos(1.2) + Math.cos(a);
          const pz = z + side * rr(rand, 3, 5.5) * Math.sin(1.2) + Math.sin(a);
          if (pathClearance(px, pz) < 2 || !inForest(px, pz)) continue;
          const s = rr(rand, 0.6, 1.6);
          stoneBank.add(px, phys.terrainHeight(px, pz) - 0.1, pz, rand() * TAU, s, s * 0.8, s);
        }
        if (rand() < 0.35) {
          const px = x + side * rr(rand, 2.6, 4.5);
          const pz = z + rr(rand, -2, 2);
          if (pathClearance(px, pz) < 1 || !inForest(px, pz)) continue;
          reedS.add(px, phys.terrainHeight(px, pz) - 0.05, pz, rand() * TAU, rr(rand, 0.8, 1.4));
        }
      }
    }
  }
  // wooden bridge over the southern stream, on the main trail
  {
    const bx = 0;
    const bz = 151;
    const deck = Math.max(phys.terrainHeight(bx, bz - 9), phys.terrainHeight(bx, bz + 9)) + 0.25;
    batch.add(plankBridge(18, 4.6, 0), 'solid', bx, deck, bz, 0);
    phys.addBox(bx, bz, 2.2, 8.5, 0, deck - 1.2, deck);
    // post lanterns
    glows.push({ p: [bx - 2.4, deck + 1.1, bz - 8.5], color: '#ffc060', size: 2.4 }, { p: [bx + 2.4, deck + 1.1, bz + 8.5], color: '#ffc060', size: 2.4 });
  }

  // ------------------------------------------------------------------ starting glade
  {
    const gx = 0;
    const gz = 328;
    batch.addGround(fireBase(0.9), 'solid', gx - 6, gz - 3);
    flames.push({ p: [gx - 6, phys.terrainHeight(gx - 6, gz - 3) + 0.1, gz - 3], s: 0.9 });
    glows.push({ p: [gx - 6, phys.terrainHeight(gx - 6, gz - 3) + 1.0, gz - 3], color: '#ffa040', size: 7 });
    // log seats
    for (const a of [0.5, 2.3, 4.2]) {
      const lx = gx - 6 + Math.cos(a) * 2.1;
      const lz = gz - 3 + Math.sin(a) * 2.1;
      const g = new Builder(7).cyl(0.28, 0.3, 1.6, 7, ['#5a3e28', '#8a6842'], [0, 0.28, 0], [0, 0, Math.PI / 2]).build();
      batch.addGround(g, 'solid', lx, lz, -a + Math.PI / 2);
    }
    batch.addGround(signpost(), 'solid', 5, 336, 0.3);
    // standing stones framing the glade
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.4;
      const x = gx + Math.cos(a) * 24;
      const z = gz + Math.sin(a) * 20;
      if (pathClearance(x, z) < 4 || !okSolid(x, z, 0)) continue;
      const g = spire(70 + i, ['#6a6a60', '#a8a698'], 3 + hash2(i, 2) * 2.5, 0.8);
      batch.addGround(g, 'solid', x, z, rand() * TAU);
      phys.addCircle(x, z, 0.8, phys.terrainHeight(x, z) - 1, phys.terrainHeight(x, z) + 4);
    }
  }

  // ------------------------------------------------------------------ ruined arches over the trail
  for (const [ax, az, ar, broken] of [[-4.5, 298, 0.3, false], [-3, 232, 0.12, true], [14, 168, 0.0, false]] as [number, number, number, boolean][]) {
    batch.addGround(archway(7.4, 5.6, broken, Math.floor(az)), 'solid', ax, az, ar);
    for (const s of [-1, 1]) {
      const [ox, oz] = [Math.cos(ar) * 3.7 * s, -Math.sin(ar) * 3.7 * s];
      ctx.physics.addCircle(ax + ox, az + oz, 0.95, phys.terrainHeight(ax, az) - 1, phys.terrainHeight(ax, az) + 6, { blocksCamera: true });
    }
    glows.push({ p: [ax, phys.terrainHeight(ax, az) + 7.5, az], color: '#ffe9a0', size: 2.5 });
  }

  // ------------------------------------------------------------------ Shrine of First Light (-55,258)
  {
    const sx = -55;
    const sz = 258;
    const y0 = phys.terrainHeight(sx, sz);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.5;
      const x = sx + Math.cos(a) * 8.6;
      const z = sz + Math.sin(a) * 8.6;
      batch.addGround(column(5.2 + hash2(i, 1), 0.55, i % 2 ? 1 : 0, 3 + i), 'solid', x, z, rand() * TAU);
      ctx.physics.addCircle(x, z, 0.75, phys.terrainHeight(x, z) - 1, phys.terrainHeight(x, z) + 5, { blocksCamera: true });
    }
    // back arch (north side), opening faces the shrine
    batch.addGround(archway(7.6, 6.4, false, 9), 'solid', sx, sz - 12, 0);
    for (const s of [-1, 1]) ctx.physics.addCircle(sx + s * 3.8, sz - 12, 0.95, y0 - 1, y0 + 7, { blocksCamera: true });
    // low walls forming a partial ring
    for (const [a, len] of [[2.4, 9], [3.5, 7], [5.9, 8]] as [number, number][]) {
      const x = sx + Math.cos(a) * 13.2;
      const z = sz + Math.sin(a) * 13.2;
      batch.addGround(ruinWall(len, 2.2, 3 + Math.floor(a)), 'solid', x, z, tangentRot(a));
      boxCollider(ctx, x, z, len / 2, 0.5, tangentRot(a), 2.0, false);
    }
    // glowing rune slabs
    const rg = new Builder(5);
    rg.glowNext = 1.6;
    rg.box(0.9, 0.08, 0.9, ['#ffd86a', '#fff4c0'], [0, 0, 0]);
    const runeGeo = rg.build();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const x = sx + Math.cos(a) * 4.8;
      const z = sz + Math.sin(a) * 4.8;
      batch.add(runeGeo, 'glow', x, phys.terrainHeight(x, z) + 0.03, z, -a);
      glows.push({ p: [x, phys.terrainHeight(x, z) + 0.3, z], color: '#ffd86a', size: 1.6 });
    }
    // sunlight motes rising around the shrine
    const m = new Motes({ count: 60, size: 20, height: 8, colors: ['#ffe9a0', '#fff6d0', '#c8ffa0'], pointSize: 0.5, rise: 0.08, drift: 1.0, speed: 0.6, opacity: 0.9 }, rand);
    m.anchor = new THREE.Vector3(sx, y0, sz);
    ctx.group.add(m.points);
    ctx.updaters.push((_t, _dt, p) => m.update(p, phys, 1));
  }

  // ------------------------------------------------------------------ Goblin camp, Bramble Hollow (42,262)
  {
    const cx = 42;
    const cz = 262;
    const campFlameY = phys.terrainHeight(cx, cz);
    batch.addGround(fireBase(1.2), 'solid', cx, cz);
    flames.push({ p: [cx, campFlameY + 0.1, cz], s: 1.4, color: '#ffd8a0' });
    glows.push({ p: [cx, campFlameY + 1.2, cz], color: '#ff9a40', size: 9 });
    const pal = palisade(4.4, 3.4, 5);
    const segs = 26;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * TAU;
      const deg = (a * 180) / Math.PI;
      // entrance gaps: west (towards the trail) and south
      if (Math.abs(((deg - 180 + 540) % 360) - 180) < 14 || Math.abs(((deg - 100 + 540) % 360) - 180) < 12) continue;
      const x = cx + Math.cos(a) * 17.5;
      const z = cz + Math.sin(a) * 17.5;
      if (!okSolid(x, z, -2) && pathClearance(x, z) < 0) continue;
      batch.addGround(pal, 'solid', x, z, tangentRot(a), 1, -0.2);
      boxCollider(ctx, x, z, 2.2, 0.25, tangentRot(a), 3.2, false);
    }
    const tentCols: [string, string][] = [['#6a8a3a', '#a8c870'], ['#8a5a3a', '#c9a070'], ['#5a7a4a', '#9ac080'], ['#7a4a3a', '#c88a68']];
    [0.35, 1.4, 2.7, 3.7].forEach((a, i) => {
      const x = cx + Math.cos(a) * 13.4;
      const z = cz + Math.sin(a) * 13.4;
      batch.addGround(tent(tentCols[i][0], tentCols[i][1], 2.3), 'solid', x, z, -a + Math.PI / 2 + Math.PI);
      ctx.physics.addCircle(x, z, 2.0, phys.terrainHeight(x, z) - 1, phys.terrainHeight(x, z) + 3.2, { blocksCamera: true });
      // crate + barrel by each tent
      const bx = x + Math.cos(a + 0.9) * 2.9;
      const bz = z + Math.sin(a + 0.9) * 2.9;
      batch.addGround(i % 2 ? barrel() : crate(1), 'solid', bx, bz, rand() * 3);
      ctx.physics.addCircle(bx, bz, 0.5, phys.terrainHeight(bx, bz) - 0.5, phys.terrainHeight(bx, bz) + 0.9);
    });
    // totem + banners at the west entrance
    const tot = new Builder(8).cyl(0.25, 0.3, 4.2, 6, ['#4a3220', '#6a4a30']).sphere(0.42, 1, '#e8e4cc', [0, 4.4, 0], [1, 1.1, 1]).cone(0.4, 0.8, 5, '#3a2a1c', [0, 4.7, 0]).build();
    const wx = cx - 19.5;
    batch.addGround(tot, 'solid', wx, cz - 5.5, 0);
    ctx.physics.addCircle(wx, cz - 5.5, 0.4, phys.terrainHeight(wx, cz - 5.5) - 1, phys.terrainHeight(wx, cz - 5.5) + 4);
    batch.addGround(bannerPole(4.6), 'solid', wx + 1, cz + 6, 0.4);
    batch.addGround(bannerCloth('#2f6a2a', '#6aa840', 1.0, 2.0, 4.6), 'cloth', wx + 1, cz + 6, 0.4, 1, 0);
    glows.push({ p: [wx, phys.terrainHeight(wx, cz - 5.5) + 5, cz - 5.5], color: '#9aff60', size: 2.2 });
    // cauldron
    const cg = new Builder(9).blob(0.7, ['#1a1a1e', '#3a3a42'], [0, 0.7, 0], [1, 0.85, 1], 0.05, 1, 2).cyl(0.5, 0.5, 0.06, 8, '#7aff4a', [0, 1.1, 0]).build();
    batch.addGround(cg, 'solid', cx + 4, cz - 5);
    glows.push({ p: [cx + 4, phys.terrainHeight(cx + 4, cz - 5) + 1.3, cz - 5], color: '#8aff50', size: 2.4 });
  }

  // ------------------------------------------------------------------ Thornmaw's clearing (0,200): ring of old stones + roots
  {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.2;
      const x = Math.cos(a) * 25.5;
      const z = 200 + Math.sin(a) * 25.5;
      if (pathClearance(x, z) < 2.6) continue;
      const g = spire(90 + i, ['#4e4c48', '#8a8678'], 4.5 + hash2(i, 5) * 2.5, 1.0);
      batch.addGround(g, 'solid', x, z, rand() * TAU);
      const y = phys.terrainHeight(x, z);
      phys.addCircle(x, z, 0.95, y - 1, y + 5, { blocksCamera: true });
      glows.push({ p: [x, y + 1.4, z], color: '#7aff90', size: 1.8 });
    }
    // thorny dead logs at the edge
    const log = new Builder(3).cyl(0.5, 0.65, 5.5, 6, ['#3a2a22', '#5a4636'], [0, 0.5, 0], [0, 0, Math.PI / 2]).blob(0.7, ['#2a4a2a', '#4a7a3a'], [0, 0.9, 0], [3, 0.5, 1], 0.3, 1, 2).build();
    for (const [x, z, r] of [[-17, 214, 0.5], [18, 216, -0.8], [-20, 190, 1.8]] as [number, number, number][]) {
      if (pathClearance(x, z) < 3) continue;
      batch.addGround(log, 'solid', x, z, r);
    }
  }

  // ------------------------------------------------------------------ Bramble Gate flanks (0,128)
  {
    for (const s of [-1, 1]) {
      const px = s * 10.2;
      batch.addGround(column(8.5, 0.95, 0, 40 + s), 'solid', px, 128, 0);
      const y = phys.terrainHeight(px, 128);
      phys.addCircle(px, 128, 1.2, y - 1, y + 9, { blocksCamera: true });
      for (let k = 0; k < 6; k++) {
        const bx = s * (13 + k * 3.2);
        const bz = 128 + rr(rand, -1.5, 1.5);
        batch.addGround(boulder(2.2 + hash2(k, s) * 1.0, 3 + k), 'solid', bx, bz, rand() * TAU);
        const by = phys.terrainHeight(bx, bz);
        phys.addCircle(bx, bz, 2.4, by - 1, by + 4.5, { blocksCamera: true });
      }
      glows.push({ p: [px, y + 9.2, 128], color: '#ffe48a', size: 2.4 });
    }
  }

  // ------------------------------------------------------------------ secret alcove (-72,205) behind the crystal barrier
  {
    const ax = -72;
    const az = 205;
    const open = Math.atan2(212 - 205, -66 + 72);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU;
      let diff = a - open;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      if (Math.abs(diff) < 0.5) continue;
      for (const [rad, sz] of [[6.2, 2.3], [8.6, 2.8]] as [number, number][]) {
        const x = ax + Math.cos(a) * rad;
        const z = az + Math.sin(a) * rad;
        batch.addGround(boulder(sz, 7 + i), 'solid', x, z, rand() * TAU);
        const y = phys.terrainHeight(x, z);
        phys.addCircle(x, z, sz * 1.0, y - 1, y + sz * 1.6, { blocksCamera: true });
      }
    }
    glows.push({ p: [ax, phys.terrainHeight(ax, az) + 1.5, az], color: '#b8a0ff', size: 4 });
  }

  // ------------------------------------------------------------------ build everything
  for (const g of giants) g.build(ctx);
  for (const g of meds) g.build(ctx);
  for (const g of pines) g.build(ctx);
  rimGiants.build(ctx);
  for (const g of rimRocks) g.build(ctx);
  for (const g of bushGeos) g.build(ctx);
  ferns.build(ctx);
  ferns2.build(ctx);
  grass.build(ctx);
  flowers.build(ctx);
  mush.build(ctx);
  mushBig.build(ctx);
  for (const g of rocks) g.build(ctx);
  lilies.build(ctx);
  stoneBank.build(ctx);
  reedS.build(ctx);
  batch.finish();
  ctx.group.add(glowPoints(glows, 3));
  const fl = createFlames(ctx, flames);
  ctx.updaters.push((t) => fl.update(t));

  // ------------------------------------------------------------------ ambient particles
  const fireflies = new Motes({ count: Math.round(160 * ctx.density), size: 80, height: 4.5, colors: ['#d8ff6a', '#ffe98a', '#aaff9a'], pointSize: 0.42, speed: 0.8, drift: 2.4, opacity: 1 }, rand);
  const pollen = new Motes({ count: Math.round(120 * ctx.density), size: 60, height: 9, colors: ['#fff3b0', '#ffffff'], pointSize: 0.16, speed: 0.4, drift: 3, opacity: 0.7, flow: [0.25, 0.1] }, rand);
  ctx.group.add(fireflies.points, pollen.points);
  ctx.updaters.push((_t, _dt, p) => {
    const f = regionFade(R.center, R.radius, p);
    fireflies.update(p, phys, f);
    pollen.update(p, phys, f);
  });
}
