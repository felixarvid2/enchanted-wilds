import * as THREE from 'three';
import { REGIONS } from '../../core/types';
import { fbm } from '../../core/noise';
import { regionAt, RIDGES, waterLevel } from '../Terrain';
import { Builder, LodScatter, Motes, Scatter, StaticBatch, TAU, boxCollider, createFlames, faceTo, glowPoints, hash2, okSolid, pick, regionFade, rr, sample, trunkCollider, type Ctx } from './common';
import { addBlocker, PATHS, pathClearance } from './layout';
import { fern, glowBloom, glowLily, grassTuft, mats, mushroom, pineTree, reeds, rimSample, rock, spire, swampTree } from './foliage';
import { createWater } from './water';
import { archway, boardwalk, boulder, column, lampPost, ruinWall, statue, STONE, STONE_DARK, WOOD, WOOD_DARK } from '../props/structures';

const R = REGIONS.swamp;
const WL = 0.15;
const inSwamp = (x: number, z: number) => regionAt(x, z) === 'swamp';
const GLOW_COLS = ['#2affc0', '#ff6ad8', '#ffe45a', '#7aff5a', '#6ab8ff'];

export function buildSwamp(ctx: Ctx): void {
  const rand = ctx.rand;
  const phys = ctx.physics;
  const gy = (x: number, z: number) => phys.terrainHeight(x, z);
  const batch = new StaticBatch(ctx, 80);
  const glows: { p: [number, number, number]; color: string; size: number }[] = [];
  const flames: { p: [number, number, number]; s: number; color?: string }[] = [];

  addBlocker(-180, 14, 14); // Moss's hut
  addBlocker(-248, 58, 8);
  addBlocker(-312, -58, 8);
  addBlocker(-332, -10, 14); // temple door
  addBlocker(-222, -70, 6);
  addBlocker(-305, 55, 10);

  // ------------------------------------------------------------------ water first (so trees can root in it)
  createWater(ctx, { level: WL, cx: -270, cz: -10, half: 170, res: 512, shallow: '#4aa88a', deep: '#14463e', foam: '#c8ffe8', glow: '#2affc0', glowAmount: 0.14, maxDepth: 3, opacity: 0.9, region: inSwamp });

  // ------------------------------------------------------------------ trees
  const trees = [() => swampTree(1), () => swampTree(2), () => swampTree(3), () => swampTree(4, true)].map((g) => new LodScatter(g, mats.treeSmall(), { cell: 60, maxDist: 230, cast: true }, 55));
  const treeTints = ['#ffffff', '#ffffff', '#d8ffe8', '#e8d8ff', '#ffe8d8'];
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    11,
    (x, z, h, rnd) => {
      if (h < WL - 0.7) return;
      if (fbm(x * 0.03 - 4, z * 0.03, 2) < -0.35 && rnd() < 0.6) return;
      const s = rr(rnd, 0.8, 1.5);
      trees[Math.floor(rnd() * 4)].add(x, h - 0.2, z, rnd() * TAU, s, s, s, pick(rnd, treeTints));
      trunkCollider(ctx, x, z, 0.75 * s, 7);
    },
    { region: inSwamp, solid: true }
  );
  // rim trees
  const rimT = [() => swampTree(5, true), () => swampTree(6)].map((g) => new LodScatter(g, mats.treeSmall(), { cell: 120, maxDist: 250 }, 80));
  rimSample(ctx, 'swamp', 0.0, 0.7, 11, (x, z, h, m, rnd) => {
    if (rnd() < 0.4) return;
    const s = rr(rnd, 1, 1.9);
    rimT[Math.floor(rnd() * 2)].add(x, h - 0.3, z, rnd() * TAU, s, s, s, pick(rnd, treeTints));
    if (m > 0.4 && okSolid(x, z, 1)) trunkCollider(ctx, x, z, 0.8 * s, 7);
  });
  const pines = [() => pineTree(61, ['#142a24', '#3a6a52'], 14), () => pineTree(62, ['#1c3a30', '#4a8a62'], 11)].map((g) => new LodScatter(g, mats.treeSmall(), { cell: 120, maxDist: 250 }, 80));
  rimSample(ctx, 'swamp', 0.0, 0.45, 10, (x, z, h, m, rnd) => {
    if (rnd() < 0.35) return;
    const s = rr(rnd, 1, 2);
    pines[Math.floor(rnd() * 2)].add(x, h - 0.4, z, rnd() * TAU, s, s, s, pick(rnd, treeTints));
  });
  const rimRocks = [rock(71, ['#3a463e', '#6a7a6e'], 3.5, 1.2), spire(72, ['#3a463e', '#7a8a7e'], 9, 2)].map((g) => new Scatter(g, mats.rock(), { cell: 120, maxDist: 340 }));
  rimSample(ctx, 'swamp', 0.0, 0.4, 9, (x, z, h, m, rnd) => {
    if (rnd() < 0.5) return;
    const s = rr(rnd, 0.8, 1.7);
    rimRocks[Math.floor(rnd() * 2)].add(x, h - 0.6, z, rnd() * TAU, s, s, s);
  });

  // ------------------------------------------------------------------ plants
  const blooms = new Scatter(glowBloom(), mats.glowPlant(), { cell: 50, maxDist: 140 });
  const lilies = new Scatter(glowLily(), mats.glow(), { cell: 50, maxDist: 110 });
  const reedS = new Scatter(reeds(1.6), mats.plant(), { cell: 40, maxDist: 100 });
  const ferns = new Scatter(fern(['#1a4a3a', '#5ab890'], 7, 1.0), mats.plant(), { cell: 40, maxDist: 80 });
  const grass = new Scatter(grassTuft(0.6, ['#1a3a2a', '#6aa850']), mats.grass(), { cell: 32, maxDist: 50 });
  const mush = new Scatter(mushroom(0.7, 0.42), mats.glow(), { cell: 50, maxDist: 120 });
  const mushBig = new Scatter(mushroom(1.5, 0.95), mats.glow(), { cell: 50, maxDist: 160 });
  const rocks = [rock(81, ['#3a463e', '#6a7a6e']), rock(82, ['#3a463e', '#7a8a72'], 1.3, 0.8)].map((g) => new Scatter(g, mats.rock(), { cell: 90, maxDist: 180, cast: true }));
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    2.0,
    (x, z, h, rnd) => {
      const depth = WL - h;
      if (depth > 0.9) return;
      if (depth > 0.05) {
        // shallow water: reeds, lilies, blooms
        const r = rnd();
        if (r < 0.28) reedS.add(x, h - 0.05, z, rnd() * TAU, rr(rnd, 0.9, 1.6));
        else if (r < 0.5) lilies.add(x, WL + 0.02, z, rnd() * TAU, rr(rnd, 0.8, 1.5), 1, 1, pick(rnd, GLOW_COLS));
        return;
      }
      const s = rr(rnd, 0.7, 1.4);
      if (rnd() < 0.5) grass.add(x, h - 0.02, z, rnd() * TAU, s, s, s, pick(rnd, ['#ffffff', '#b8f0c8', '#d0e0a0']));
      if (rnd() < 0.12) blooms.add(x, h - 0.02, z, rnd() * TAU, rr(rnd, 0.8, 1.5), rr(rnd, 0.8, 1.6), rr(rnd, 0.8, 1.5), pick(rnd, GLOW_COLS));
      if (rnd() < 0.06 && depth < -0.2) reedS.add(x, h - 0.05, z, rnd() * TAU, rr(rnd, 0.8, 1.3));
    },
    { region: inSwamp, path: 0.7 }
  );
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    4.2,
    (x, z, h, rnd) => {
      if (h < WL + 0.05 || rnd() < 0.4) return;
      const s = rr(rnd, 0.7, 1.4);
      ferns.add(x, h - 0.03, z, rnd() * TAU, s, s, s, pick(rnd, ['#ffffff', '#c0f0d8', '#d8c8ff']));
    },
    { region: inSwamp, path: 1.0 }
  );
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    7,
    (x, z, h, rnd) => {
      if (h < WL + 0.1 || rnd() < 0.4) return;
      const col = pick(rnd, ['#2affc0', '#ff6ad8', '#7aff5a', '#6ab8ff']);
      const big = rnd() < 0.2;
      for (let i = 0; i < 4; i++) {
        const px = x + rr(rnd, -1, 1);
        const pz = z + rr(rnd, -1, 1);
        const s = rr(rnd, 0.6, 1.4);
        (big && i === 0 ? mushBig : mush).add(px, gy(px, pz) - 0.03, pz, rnd() * TAU, s, s, s, col);
      }
      glows.push({ p: [x, h + 0.7, z], color: col, size: big ? 5 : 3.2 });
    },
    { region: inSwamp, path: 1.5, solid: true }
  );
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    14,
    (x, z, h, rnd) => {
      if (rnd() < 0.4 || h < WL - 0.5) return;
      const s = rr(rnd, 0.7, 1.9);
      rocks[Math.floor(rnd() * 2)].add(x, h - 0.1, z, rnd() * TAU, s, s * 0.8, s, pick(rnd, ['#ffffff', '#d0e8d0']));
      if (s > 1.0) phys.addCircle(x, z, 0.75 * s, h - 1, h + s, { blocksCamera: s > 1.6 });
    },
    { region: inSwamp, solid: true }
  );

  // ------------------------------------------------------------------ boardwalks along the swamp trails
  const lp = lampPost(2.8);
  let lampCount = 0;
  for (const path of PATHS) {
    if (path.kind !== 'mud') continue;
    const pts = path.pts;
    // resample every ~4 m
    const samples: [number, number][] = [];
    let acc = 0;
    samples.push(pts[0]);
    for (let i = 1; i < pts.length; i++) {
      acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (acc >= 4) {
        samples.push(pts[i]);
        acc = 0;
      }
    }
    samples.push(pts[pts.length - 1]);
    const n = samples.length - 1;
    const need: boolean[] = [];
    const deck: number[] = [];
    for (let i = 0; i < n; i++) {
      const [ax, az] = samples[i];
      const [bx, bz] = samples[i + 1];
      let minT = Infinity;
      let maxT = -Infinity;
      for (const t of [0, 0.5, 1]) {
        const t1 = gy(ax + (bx - ax) * t, az + (bz - az) * t);
        minT = Math.min(minT, t1);
        maxT = Math.max(maxT, t1);
      }
      const inside = inSwamp(ax, az) && Math.abs(ax) > 145;
      need.push(inside && minT < WL + 0.4);
      deck.push(Math.max(WL + 0.6, maxT + 0.12));
    }
    // slope-limit deck heights
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 1; i < n; i++) deck[i] = Math.min(deck[i], deck[i - 1] + 0.4);
      for (let i = n - 2; i >= 0; i--) deck[i] = Math.min(deck[i], deck[i + 1] + 0.4);
    }
    for (let i = 0; i < n; i++) {
      if (!need[i] && !(need[i - 1] || need[i + 1])) continue;
      if (!need[i]) {
        // short ramp piece next to a boardwalk: only if terrain is within step height of the deck
        if (Math.abs(deck[i] - gy((samples[i][0] + samples[i + 1][0]) / 2, (samples[i][1] + samples[i + 1][1]) / 2)) > 0.5) continue;
      }
      const [ax, az] = samples[i];
      const [bx, bz] = samples[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const ry = Math.atan2(bx - ax, bz - az);
      const cx = (ax + bx) / 2;
      const cz = (az + bz) / 2;
      batch.add(boardwalk(len + 0.15, 2.7, 0, i % 5), 'solid', cx, deck[i], cz, ry);
      phys.addBox(cx, cz, 1.4, len / 2 + 0.05, -ry, deck[i] - 0.6, deck[i]);
      if (i % 6 === 3 && lampCount < 60) {
        lampCount++;
        const ox = Math.cos(ry) * 1.7;
        const oz = -Math.sin(ry) * 1.7;
        batch.add(lp.solid, 'solid', cx + ox, deck[i], cz + oz, 0);
        batch.add(lp.glow, 'glow', cx + ox, deck[i], cz + oz, 0);
        glows.push({ p: [cx + ox, deck[i] + 3.1, cz + oz], color: '#8affc8', size: 3.4 });
      }
    }
  }

  // ------------------------------------------------------------------ Old Moss's stilt hut (-180,12)
  {
    const hx = -172;
    const hz = 24;
    const base = Math.max(gy(hx, hz), WL) + 2.0;
    const rot = faceTo(hx, hz, -182, 12);
    const B = new Builder(31);
    const wood: [string, string] = ['#4a3626', '#7a5a3c'];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.cyl(0.18, 0.24, 6, 6, WOOD_DARK, [sx * 2.4, -4.2, sz * 2.0]);
    B.box(6.4, 0.3, 5.4, wood, [0, -0.2, 0]);
    B.box(5.2, 2.6, 4.2, ['#6a5238', '#8a6c48'], [0, 0.1, 0]);
    for (const sx of [-1, 1]) B.box(0.2, 2.7, 4.3, WOOD_DARK, [sx * 2.55, 0.1, 0]);
    // thatch roof
    for (const s of [-1, 1]) B.box(3.4, 0.45, 5.6, ['#5a4a22', '#8a7a3a'], [s * 1.5, 3.2, 0], [0, 0, -s * 0.55]);
    B.cyl(0.16, 0.16, 5.8, 5, '#3a2a18', [0, 4.2, -2.9], [Math.PI / 2, 0, 0]);
    B.box(1.0, 1.9, 0.14, '#3a2616', [0, 0.1, 2.14]);
    // porch + steps
    B.box(3.6, 0.2, 2.2, wood, [0, -0.2, 3.7]);
    for (let i = 0; i < 3; i++) B.box(1.6, 0.18, 0.6, wood, [0, -0.5 - i * 0.55, 5.2 + i * 0.6]);
    // herb racks
    B.box(2.4, 0.08, 0.1, WOOD_DARK, [-1.9, 2.4, 3.9]);
    for (let i = 0; i < 6; i++) B.cone(0.14, 0.7, 5, i % 2 ? ['#3a8a4a', '#8ad060'] : ['#8a5ab0', '#c89ae0'], [-2.9 + i * 0.38, 1.7, 3.9], [Math.PI, 0, 0]);
    const hut = B.build();
    const G = new Builder(32);
    G.glowNext = 1.6;
    for (const s of [-1, 1]) G.box(0.8, 0.8, 0.12, ['#ffb347', '#ffe8a0'], [s * 1.5, 0.9, 2.17]);
    G.glowNext = 1.2;
    G.box(0.4, 0.5, 0.4, ['#7aff9a', '#e0ffe8'], [1.8, 0.1, 3.9]);
    const hutGlow = G.build();
    batch.add(hut, 'solid', hx, base, hz, rot);
    batch.add(hutGlow, 'glow', hx, base, hz, rot);
    phys.addBox(hx, hz, 3.2, 2.7, -rot, base - 3, base + 5.5, { blocksCamera: true });
    // walkway linking the hut porch to the trail
    const px = hx + Math.sin(rot) * 3.7;
    const pz = hz + Math.cos(rot) * 3.7;
    glows.push({ p: [px, base + 1.2, pz], color: '#7aff9a', size: 3 });
    glows.push({ p: [hx, base + 1.0, hz], color: '#ffb347', size: 8 });
    // a rowboat and cauldron by the water
    const bt = new Builder(33);
    bt.blob(1, ['#4a3626', '#8a6a44'], [0, 0.2, 0], [0.9, 0.35, 2.4], 0.05, 1, 1);
    bt.box(1.6, 0.06, 0.2, WOOD_DARK, [0, 0.35, 0.3]);
    batch.add(bt.build(), 'solid', -190, Math.max(gy(-190, 28), WL) - 0.05, 28, 0.9);
    const cauldron = new Builder(34).blob(0.6, ['#1a1a1e', '#3a3a42'], [0, 0.6, 0], [1, 0.85, 1], 0.05, 1, 2).cyl(0.42, 0.42, 0.05, 8, '#7aff4a', [0, 0.98, 0]).build();
    batch.addGround(cauldron, 'solid', -176, 8);
    glows.push({ p: [-176, gy(-176, 8) + 1.3, 8], color: '#8aff50', size: 3 });
    phys.addCircle(-176, 8, 0.65, gy(-176, 8) - 0.5, gy(-176, 8) + 1.1);
  }

  // ------------------------------------------------------------------ ruins: chest ruin (-305,55), islands, sunken columns
  {
    const cx = -305;
    const cz = 55;
    // three-sided chapel ruin around the chest
    for (const [dx, dz, len, rot] of [[0, -6, 10, 0], [-6.5, 0, 9, Math.PI / 2], [6.5, 0, 9, Math.PI / 2]] as [number, number, number, number][]) {
      batch.addGround(ruinWall(len, 3.2, Math.floor(dx + 10)), 'solid', cx + dx, cz + dz, rot);
      boxCollider(ctx, cx + dx, cz + dz, len / 2, 0.55, rot, 3, true);
    }
    for (const [dx, dz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]] as [number, number][]) {
      batch.addGround(column(5, 0.55, dx * dz > 0 ? 1 : 0, 31 + dx), 'solid', cx + dx, cz + dz, rand() * TAU);
      phys.addCircle(cx + dx, cz + dz, 0.75, gy(cx + dx, cz + dz) - 1, gy(cx + dx, cz + dz) + 5, { blocksCamera: true });
    }
    glows.push({ p: [cx, gy(cx, cz) + 1.2, cz], color: '#2affc0', size: 4 });
    // chest island at (-222,-70): dead tree + lantern
    const ix = -222;
    const iz = -70;
    batch.addGround(statue(3), 'solid', ix + 5.5, iz - 3, 0.8);
    phys.addCircle(ix + 5.5, iz - 3, 1.0, gy(ix + 5.5, iz - 3) - 1, gy(ix + 5.5, iz - 3) + 4.2, { blocksCamera: true });
    glows.push({ p: [ix + 5.5, gy(ix + 5.5, iz - 3) + 3.8, iz - 3], color: '#2affc0', size: 3 });
    const lanternP = new Builder(5).cyl(0.07, 0.1, 2.6, 5, WOOD_DARK).build();
    batch.addGround(lanternP, 'solid', ix - 3.4, iz + 2, 0);
    glows.push({ p: [ix - 3.4, gy(ix - 3.4, iz + 2) + 2.7, iz + 2], color: '#ffd070', size: 3 });
  }
  // sunken ruins scattered on dry land
  {
    let placed = 0;
    for (let tries = 0; tries < 400 && placed < 9; tries++) {
      const x = R.center[0] + rr(rand, -130, 130);
      const z = R.center[1] + rr(rand, -110, 110);
      if (!inSwamp(x, z) || !okSolid(x, z, 6) || gy(x, z) < WL + 0.25 || Math.abs(x + 270) < 20 && Math.abs(z) < 20) continue;
      placed++;
      const kind = placed % 3;
      if (kind === 0) {
        batch.addGround(archway(7, 5.5, true, placed), 'solid', x, z, rand() * TAU);
        phys.addCircle(x, z, 4, gy(x, z) - 1, gy(x, z) + 1.5); // low rubble footprint (walk-around)
      } else if (kind === 1) {
        for (let i = 0; i < 4; i++) {
          const a = rand() * TAU;
          const px = x + Math.cos(a) * 3;
          const pz = z + Math.sin(a) * 3;
          batch.addGround(column(4.5, 0.55, i % 2, placed * 7 + i), 'solid', px, pz, rand() * TAU, 1, -0.2);
          phys.addCircle(px, pz, 0.7, gy(px, pz) - 1, gy(px, pz) + 4, { blocksCamera: true });
        }
      } else {
        batch.addGround(statue(placed), 'solid', x, z, rand() * TAU, 1, -0.3);
        phys.addCircle(x, z, 1.0, gy(x, z) - 1, gy(x, z) + 4.3, { blocksCamera: true });
        glows.push({ p: [x, gy(x, z) + 3.6, z], color: '#2affc0', size: 2.6 });
      }
    }
  }

  // ------------------------------------------------------------------ beacon sites
  for (const [bx, bz] of [[-248, 58], [-312, -58]] as [number, number][]) {
    const B = new Builder(41);
    B.cyl(3.6, 3.9, 0.35, 12, STONE_DARK, [0, -0.15, 0]);
    B.cyl(3.0, 3.2, 0.2, 12, ['#6a6a76', '#8a8a96'], [0, 0.15, 0]);
    const g = B.build();
    batch.addGround(g, 'solid', bx, bz, 0, 1, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.78;
      const x = bx + Math.cos(a) * 5.2;
      const z = bz + Math.sin(a) * 5.2;
      batch.addGround(spire(200 + i, ['#4a5a50', '#8aa090'], 2.8, 0.6), 'solid', x, z, rand() * TAU);
      phys.addCircle(x, z, 0.65, gy(x, z) - 1, gy(x, z) + 3);
      glows.push({ p: [x, gy(x, z) + 2.4, z], color: '#2affc0', size: 2 });
    }
  }

  // ------------------------------------------------------------------ swamp gate flanks (-140,-1)
  for (const s of [-1, 1]) {
    const z = -1 + s * 10.4;
    batch.addGround(column(8, 0.95, 0, 91 + s), 'solid', -140, z, 0);
    phys.addCircle(-140, z, 1.2, gy(-140, z) - 1, gy(-140, z) + 9, { blocksCamera: true });
    glows.push({ p: [-140, gy(-140, z) + 9.4, z], color: '#8affc8', size: 4 });
    for (let k = 0; k < 6; k++) {
      const bz = -1 + s * (13.4 + k * 3.2);
      batch.addGround(boulder(2.3 + hash2(k, s) * 0.9, 40 + k), 'solid', -140 + rr(rand, -1, 1), bz, rand() * TAU);
      phys.addCircle(-140, bz, 2.5, gy(-140, bz) - 1, gy(-140, bz) + 4.5, { blocksCamera: true });
    }
  }

  // ------------------------------------------------------------------ Sunken Temple facade (-332,-10) + ridge colliders
  {
    const rd = RIDGES[1];
    const x = rd.x;
    const z = rd.gapZ;
    const B = new Builder(51);
    const stone: [string, string] = ['#5a6a60', '#9ab0a2'];
    const dark: [string, string] = ['#3a463e', '#6a7a6e'];
    for (const s of [-1, 1]) {
      const pz = s * 7.6;
      B.cyl(2.2, 2.6, 1.2, 10, dark, [0, 0, pz]);
      B.cyl(1.55, 1.8, 14, 10, stone, [0, 1.2, pz]);
      for (const y of [4, 8, 12]) B.cyl(1.85, 1.85, 0.4, 10, dark, [0, y, pz]);
      B.box(4.2, 1.4, 4.2, dark, [0, 15.2, pz]);
      B.blob(1.3, ['#2a5a38', '#6ab04a'], [0.8, 8, pz + 1.2], [1, 0.6, 1], 0.3, 1, 3 + s);
    }
    B.box(3.8, 2.8, 20.4, stone, [0, 16.6, 0]);
    B.box(4.4, 0.7, 21.2, dark, [0, 19.4, 0]);
    B.blob(2.2, ['#2a5a38', '#6ab04a'], [0, 19.6, -6], [1.2, 0.5, 2], 0.3, 1, 7);
    // heavy wall blocks flanking to the ridge
    for (const s of [-1, 1])
      for (let k = 0; k < 4; k++) {
        const zz = s * (11.5 + k * 3.7);
        B.box(3.6, 6 + hash2(k, s) * 3.5, 3.6, k % 2 ? stone : dark, [hash2(k, 3) * 0.6 - 0.3, 0, zz], [0, hash2(k, 2) * 0.15, 0]);
        B.blob(0.9, ['#2a5a38', '#6ab04a'], [0.6, 6 + hash2(k, s) * 3.5, zz], [1.2, 0.5, 1.2], 0.3, 1, k);
      }
    batch.addGround(B.build(), 'solid', x + 1, z, 0);
    const G = new Builder(52);
    G.glowNext = 1.8;
    G.box(0.2, 1.6, 6, ['#2affc0', '#b8fff0'], [-1.95, 16.6, 0]);
    for (const s of [-1, 1]) for (const y of [5, 9, 13]) G.box(0.15, 1.0, 0.8, ['#2affc0', '#b8fff0'], [-1.6, y, s * 7.6]);
    batch.addGround(G.build(), 'glow', x + 1, z, 0);
    for (const s of [-1, 1]) {
      phys.addCircle(x + 1, z + s * 7.6, 2.0, gy(x, z) - 2, gy(x, z) + 16, { blocksCamera: true });
      glows.push({ p: [x - 1, gy(x, z) + 16.4, z + s * 7.6], color: '#2affc0', size: 7 });
      flames.push({ p: [x + 1, gy(x, z) + 16, z + s * 7.6], s: 1.6, color: '#60ffd8' });
      // statues flanking the entrance
      batch.addGround(statue(5 + s), 'solid', x - 5, z + s * 12, faceTo(x - 5, z + s * 12, x - 12, z));
      phys.addCircle(x - 5, z + s * 12, 1.1, gy(x - 5, z + s * 12) - 1, gy(x - 5, z + s * 12) + 4.4, { blocksCamera: true });
      glows.push({ p: [x - 5, gy(x - 5, z + s * 12) + 3.7, z + s * 12], color: '#2affc0', size: 2.4 });
    }
    // walls along the ridge: north part ends at the pillar (z-9.5), south part begins at (z+9.5)
    phys.addBox(x + 1, -68.2, 3.4, 49.8 - 0, 0, -6, 60, { blocksCamera: false });
    phys.addBox(x + 1, 56, 3.4, 56.5, 0, -6, 60, { blocksCamera: false });
  }

  // ------------------------------------------------------------------ Mire Queen's arena (-358,-10)
  {
    const ax = -358;
    const az = -10;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + 0.15;
      const r = 25.5 + hash2(i, 5) * 1.5;
      const x = ax + Math.cos(a) * r;
      const z = az + Math.sin(a) * r;
      batch.addGround(column(7 + hash2(i, 1) * 3, 0.9, i % 3 === 0 ? 1 : 0, 70 + i), 'solid', x, z, rand() * TAU);
      phys.addCircle(x, z, 1.1, gy(x, z) - 1, gy(x, z) + 9, { blocksCamera: false });
      if (i % 3 !== 0) glows.push({ p: [x, gy(x, z) + 9.5, z], color: '#2affc0', size: 4 });
    }
    const rg = new Builder(53);
    rg.glowNext = 1.8;
    rg.box(0.9, 0.07, 0.9, ['#2affc0', '#b8fff0'], [0, 0, 0]);
    const runeGeo = rg.build();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      const x = ax + Math.cos(a) * 15;
      const z = az + Math.sin(a) * 15;
      batch.add(runeGeo, 'glow', x, gy(x, z) + 0.03, z, -a, [1.2, 1, 1]);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.5;
      const x = ax + Math.cos(a) * 19;
      const z = az + Math.sin(a) * 19;
      const br = new Builder(54).cyl(0.4, 0.6, 0.3, 8, STONE_DARK).cyl(0.12, 0.2, 1.3, 6, '#2a2a30', [0, 0.3, 0]).cyl(0.55, 0.3, 0.4, 8, '#2a2a34', [0, 1.6, 0]).build();
      batch.addGround(br, 'solid', x, z, 0);
      phys.addCircle(x, z, 0.6, gy(x, z) - 0.5, gy(x, z) + 2.1);
      flames.push({ p: [x, gy(x, z) + 2.0, z], s: 0.9, color: '#60ffd8' });
      glows.push({ p: [x, gy(x, z) + 2.6, z], color: '#2affc0', size: 6 });
    }
  }

  // ------------------------------------------------------------------ build + ambience
  for (const g of trees) g.build(ctx);
  for (const g of rimT) g.build(ctx);
  for (const g of pines) g.build(ctx);
  for (const g of rimRocks) g.build(ctx);
  blooms.build(ctx);
  lilies.build(ctx);
  reedS.build(ctx);
  ferns.build(ctx);
  grass.build(ctx);
  mush.build(ctx);
  mushBig.build(ctx);
  for (const g of rocks) g.build(ctx);
  batch.finish();
  ctx.group.add(glowPoints(glows, 11));
  const fl = createFlames(ctx, flames);
  ctx.updaters.push((t) => fl.update(t));

  const fireflies = new Motes({ count: Math.round(220 * ctx.density), size: 80, height: 4, colors: ['#9affc8', '#d8ff6a', '#7ae8ff', '#ff9ae8'], pointSize: 0.45, speed: 0.7, drift: 2.4, opacity: 1 }, rand);
  const wisps = new Motes({ count: Math.round(14 * ctx.density), size: 90, height: 3.5, colors: ['#9affff', '#c0a8ff', '#a8ffd0'], pointSize: 1.5, maxPx: 90, speed: 0.4, drift: 5, opacity: 0.7 }, rand);
  const mist = new Motes({ count: Math.round(45 * ctx.density), size: 70, height: 1.2, colors: ['#8fc8b0', '#7aa8a0'], pointSize: 7, maxPx: 260, speed: 0.25, drift: 3, opacity: 0.16, additive: false }, rand);
  ctx.group.add(fireflies.points, wisps.points, mist.points);
  ctx.updaters.push((_t, _dt, p) => {
    const f = regionFade(R.center, R.radius, p);
    fireflies.update(p, phys, f);
    wisps.update(p, phys, f);
    mist.update(p, phys, f);
  });
  void WOOD;
  void STONE;
  void waterLevel;
  void pathClearance;
}
