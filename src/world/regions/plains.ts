import * as THREE from 'three';
import { REGIONS } from '../../core/types';
import { fbm } from '../../core/noise';
import { regionAt } from '../Terrain';
import { Builder, LodScatter, Motes, Scatter, StaticBatch, TAU, boxCollider, createFlames, faceTo, glowPoints, hash2, okSolid, pick, regionFade, rr, sample, trunkCollider, type Ctx } from './common';
import { addBlocker, pathClearance } from './layout';
import { bush, fenceSegment, flower, giantTree, grassTuft, mats, mediumTree, pineTree, rimSample, rock, spire, sunflower, tangentRot, wheat } from './foliage';
import { anvil, barn, boulder, bannerCloth, bannerPole, barrel, column, cottage, crate, hayBale, lampPost, marketStall, sack, scarecrow, smithy, towerRuin, well, windmillSails, windmillTower, fireBase, tent, STONE, signpost } from '../props/structures';

const R = REGIONS.plains;
const inPlains = (x: number, z: number) => regionAt(x, z) === 'plains';

export function buildPlains(ctx: Ctx): void {
  const rand = ctx.rand;
  const phys = ctx.physics;
  const batch = new StaticBatch(ctx, 80);
  const glows: { p: [number, number, number]; color: string; size: number }[] = [];
  const flames: { p: [number, number, number]; s: number; color?: string }[] = [];
  const gy = (x: number, z: number) => phys.terrainHeight(x, z);

  // clearings
  addBlocker(0, 20, 40); // village
  addBlocker(66, 70, 20); // windmill farm
  addBlocker(-70, -45, 16); // watchtower
  addBlocker(92, -55, 9); // hidden treasure
  addBlocker(-62, 64, 14);

  // ------------------------------------------------------------------ Willowmere village
  const houseSpots: { x: number; z: number; wall: string; roof: [string, string]; w: number; d: number; thatch: boolean; floors: number; seed: number }[] = [
    { x: -27, z: 34, wall: '#f0e0b8', roof: ['#b8602e', '#e08a4a'], w: 6, d: 5, thatch: false, floors: 1, seed: 1 },
    { x: -40, z: 22, wall: '#e8c8a0', roof: ['#8a6a2a', '#c8a448'], w: 5.4, d: 4.6, thatch: true, floors: 1, seed: 2 },
    { x: -34, z: -6, wall: '#f4ead0', roof: ['#3a7a9a', '#6ab4d0'], w: 5.8, d: 5, thatch: false, floors: 2, seed: 3 },
    { x: -19, z: -17, wall: '#e8d4b8', roof: ['#9a3a3a', '#d86a5a'], w: 5, d: 4.4, thatch: false, floors: 1, seed: 4 },
    { x: 19, z: -17, wall: '#f0e4c4', roof: ['#8a6a2a', '#d0aa48'], w: 5.2, d: 4.6, thatch: true, floors: 1, seed: 5 },
    { x: 33, z: -8, wall: '#e8cfa8', roof: ['#6a4a9a', '#9a7ad0'], w: 5.6, d: 4.8, thatch: false, floors: 2, seed: 6 },
    { x: 38, z: 30, wall: '#f4e8c8', roof: ['#b8602e', '#e08a4a'], w: 5.4, d: 5, thatch: false, floors: 1, seed: 7 },
    { x: 27, z: 44, wall: '#ecd8b0', roof: ['#8a6a2a', '#c8a448'], w: 6, d: 5, thatch: true, floors: 1, seed: 8 },
    { x: 13, z: 50, wall: '#f0e0c0', roof: ['#3a8a6a', '#6ac0a0'], w: 5, d: 4.4, thatch: false, floors: 1, seed: 9 },
    { x: -13, z: 52, wall: '#e8d0a8', roof: ['#9a3a3a', '#d86a5a'], w: 5.6, d: 4.8, thatch: false, floors: 1, seed: 10 },
    { x: -44, z: 44, wall: '#f2e6c6', roof: ['#8a6a2a', '#c8a448'], w: 5.2, d: 4.6, thatch: true, floors: 1, seed: 11 },
    { x: 46, z: 8, wall: '#ead6b0', roof: ['#b8602e', '#e08a4a'], w: 5, d: 4.6, thatch: false, floors: 1, seed: 12 },
  ];
  for (const h of houseSpots) {
    const rot = faceTo(h.x, h.z, 0, 20) + (hash2(h.seed, 3) - 0.5) * 0.3;
    const { solid, glow } = cottage(h.wall, h.roof, h.w, h.d, h.seed, h.thatch, h.floors);
    batch.addGround(solid, 'solid', h.x, h.z, rot);
    batch.addGround(glow, 'glow', h.x, h.z, rot);
    boxCollider(ctx, h.x, h.z, h.w / 2 + 0.3, h.d / 2 + 0.3, rot, 6 + h.floors * 2.5, true);
    const [fx, fz] = [h.x + Math.sin(rot) * (h.d / 2 + 1.2), h.z + Math.cos(rot) * (h.d / 2 + 1.2)];
    glows.push({ p: [fx + Math.cos(rot) * 1.2, gy(fx, fz) + 1.6, fz - Math.sin(rot) * 1.2], color: '#ffc060', size: 1.8 });
  }
  // Town hall (two floors, bigger) beside the south road
  {
    const x = 12;
    const z = -8;
    const rot = faceTo(x, z, 0, 20);
    const { solid, glow } = cottage('#f2e8d0', ['#2f5fa8', '#5a8ad8'], 8.4, 6.4, 20, false, 2);
    batch.addGround(solid, 'solid', x, z, rot);
    batch.addGround(glow, 'glow', x, z, rot);
    boxCollider(ctx, x, z, 4.6, 3.6, rot, 12, true);
    batch.addGround(bannerPole(6.5), 'solid', x + 4.5, z + 4, rot);
    batch.addGround(bannerCloth('#2f5fa8', '#ffd84d', 1.1, 2.6, 6.5), 'cloth', x + 4.5, z + 4, rot, 1, 0);
  }
  // Smithy by Bruna (16,26): open front faces the plaza (-x)
  {
    const x = 25;
    const z = 27;
    const rot = faceTo(x, z, 0, 22);
    const { solid, glow } = smithy();
    batch.addGround(solid, 'solid', x, z, rot);
    batch.addGround(glow, 'glow', x, z, rot);
    // back + sides collider (leave the open front walkable but blocked by the forge corner)
    boxCollider(ctx, x, z, 3.9, 3.2, rot, 9, true);
    const ax = 19.6;
    const az = 28.2;
    batch.addGround(anvil(), 'solid', ax, az, 0.5);
    ctx.physics.addCircle(ax, az, 0.5, gy(ax, az) - 0.5, gy(ax, az) + 1);
    flames.push({ p: [x - 1.2 * Math.sin(rot) * 0, gy(x, z) + 1.1, z - 1.0], s: 0.7, color: '#ffb060' });
    glows.push({ p: [x, gy(x, z) + 1.6, z - 1.0], color: '#ff8a30', size: 6 });
  }
  // Well in the centre of the plaza
  batch.addGround(well(), 'solid', 0, 21, 0);
  ctx.physics.addCircle(0, 21, 1.5, gy(0, 21) - 1, gy(0, 21) + 1.1, { blocksCamera: false });
  // Market stalls along the plaza's north edge
  const stalls: [number, number, string, string][] = [
    [9.5, 30, '#c83a3a', '#f4ecd8'],
    [-8, 31, '#2f7ab8', '#f4ecd8'],
    [-12, 12.5, '#e8a030', '#f4ecd8'],
    [12.5, 11.5, '#6ab04a', '#f4ecd8'],
  ];
  stalls.forEach(([x, z, c1, c2], i) => {
    const rot = faceTo(x, z, 0, 20);
    batch.addGround(marketStall(c1, c2, i), 'solid', x, z, rot);
    boxCollider(ctx, x, z, 1.6, 0.8, rot, 2.8, false);
    for (let k = 0; k < 2; k++) {
      const cx = x + Math.cos(rot) * (1.9 + k * 0.7) * (k ? -1 : 1);
      const cz = z - Math.sin(rot) * (1.9 + k * 0.7) * (k ? -1 : 1);
      batch.addGround(k ? barrel() : crate(1), 'solid', cx, cz, rand() * 3);
    }
  });
  // Lantern posts around the plaza & along the roads
  const lp = lampPost(3.2);
  const lampSpots: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.3;
    lampSpots.push([Math.cos(a) * 14.5, 20 + Math.sin(a) * 14.5]);
  }
  for (let t = 0; t < 4; t++) {
    lampSpots.push([4.4, 50 + t * 20], [-4.4, 60 + t * 20], [4.4, -12 - t * 18], [-4.4, -22 - t * 18], [26 + t * 20, 8.4], [-26 - t * 20, 8.4]);
  }
  for (const [x, z] of lampSpots) {
    if (regionAt(x, z) !== 'plains') continue;
    // skip if overlapping NPCs/chests/stalls (blockers are 3m)
    batch.addGround(lp.solid, 'solid', x, z, 0);
    batch.addGround(lp.glow, 'glow', x, z, 0);
    ctx.physics.addCircle(x, z, 0.2, gy(x, z) - 0.5, gy(x, z) + 3.8);
    glows.push({ p: [x, gy(x, z) + 3.4, z], color: '#ffc060', size: 3.2 });
  }
  // Banners on poles around the plaza
  [[-9, 4, '#e8a030', '#ffe080'], [9, 4, '#c83a3a', '#ff9a8a'], [-15, 22, '#2f7ab8', '#8ad0ff'], [15, 18, '#6ab04a', '#c0f080']].forEach(([x, z, c1, c2]) => {
    batch.addGround(bannerPole(5.2), 'solid', x as number, z as number, 0);
    batch.addGround(bannerCloth(c1 as string, c2 as string, 1.1, 2.4, 5.2), 'cloth', x as number, z as number, 0, 1, 0);
    ctx.physics.addCircle(x as number, z as number, 0.15, gy(x as number, z as number) - 0.5, gy(x as number, z as number) + 5);
  });
  batch.addGround(signpost(), 'solid', 4, 41, -0.3);
  batch.addGround(signpost(), 'solid', -4, -3, 0.3);

  // ------------------------------------------------------------------ Windmill farm (66,70)
  const sailsGroup = new THREE.Group();
  {
    const x = 68;
    const z = 70;
    const rot = faceTo(x, z, 40, 40);
    batch.addGround(windmillTower(), 'solid', x, z, rot);
    ctx.physics.addCircle(x, z, 3.8, gy(x, z) - 1, gy(x, z) + 11, { blocksCamera: true });
    // sails: separate animated mesh at the hub
    const sm = new THREE.Mesh(windmillSails(), mats.solid());
    sm.castShadow = true;
    sailsGroup.add(sm);
    const hub = new THREE.Vector3(0, 10.5, 3.45);
    hub.applyAxisAngle(new THREE.Vector3(0, 1, 0), rot);
    sailsGroup.position.set(x + hub.x, gy(x, z) + hub.y, z + hub.z);
    sailsGroup.rotation.y = rot;
    ctx.group.add(sailsGroup);
    // barn + farmhouse
    const bx = 44;
    const bz = 80;
    batch.addGround(barn(), 'solid', bx, bz, 0.5);
    boxCollider(ctx, bx, bz, 4.8, 6.2, 0.5, 10, true);
    const fh = cottage('#f0e0b8', ['#8a6a2a', '#c8a448'], 6.2, 5, 31, true, 1);
    const fx = 40;
    const fz = 62;
    const fr = faceTo(fx, fz, 52, 60);
    batch.addGround(fh.solid, 'solid', fx, fz, fr);
    batch.addGround(fh.glow, 'glow', fx, fz, fr);
    boxCollider(ctx, fx, fz, 3.4, 2.8, fr, 8, true);
    // hay bales, scarecrow, crates
    for (const [hx, hz] of [[56, 82], [58.5, 83.5], [57, 86], [34, 72]] as [number, number][]) {
      batch.addGround(hayBale(), 'solid', hx, hz, rand() * 3);
      ctx.physics.addCircle(hx, hz, 0.75, gy(hx, hz) - 0.5, gy(hx, hz) + 1.1);
    }
    batch.addGround(scarecrow(), 'solid', 64, 56, 0.4);
    ctx.physics.addCircle(64, 56, 0.3, gy(64, 56) - 0.5, gy(64, 56) + 2.5);
  }

  // ------------------------------------------------------------------ Old Watchtower ruin (-70,-45)
  {
    const x = -70;
    const z = -45;
    const { solid, glow } = towerRuin(4.6, 9);
    batch.addGround(solid, 'solid', x, z, 0);
    batch.addGround(glow, 'glow', x, z, 0);
    const y0 = gy(x, z);
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const dz = Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2));
      if (Math.abs(dz) < 0.3) continue;
      const cx = x + Math.cos(a) * 4.6;
      const cz = z + Math.sin(a) * 4.6;
      ctx.physics.addBox(cx, cz, 1.1, 0.6, a - Math.PI / 2, y0 - 1, y0 + 7, { blocksCamera: true });
    }
    for (const s of [-1, 1]) ctx.physics.addCircle(x + s * 2.4, z + 4.6, 0.75, y0 - 1, y0 + 6, { blocksCamera: true });
    glows.push({ p: [x, y0 + 1.5, z], color: '#8ae8ff', size: 3 });
    // flags & ivy
    batch.addGround(bannerPole(3.5), 'solid', x + 8, z + 8, 0.6);
    batch.addGround(bannerCloth('#6a3a2a', '#a86a4a', 0.9, 1.6, 3.5), 'cloth', x + 8, z + 8, 0.6, 1, 0);
  }

  // ------------------------------------------------------------------ hidden treasure (92,-55)
  {
    const x = 92;
    const z = -55;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.4;
      const px = x + Math.cos(a) * 5.4;
      const pz = z + Math.sin(a) * 5.4;
      batch.addGround(spire(120 + i, ['#6a6a60', '#a8a498'], 2.6 + hash2(i, 2) * 1.5, 0.7), 'solid', px, pz, rand() * TAU);
      ctx.physics.addCircle(px, pz, 0.7, gy(px, pz) - 1, gy(px, pz) + 3);
      glows.push({ p: [px, gy(px, pz) + 1.8, pz], color: '#ffe48a', size: 1.6 });
    }
    batch.addGround(giantTree(7, ['#6a9a2a', '#d8d850']), 'foliage', x + 9, z - 6, 0.3, 0.8);
    trunkCollider(ctx, x + 9, z - 6, 1.5, 8);
  }

  // ------------------------------------------------------------------ goblin outpost near (-62,64)
  {
    const cx = -62;
    const cz = 64;
    batch.addGround(fireBase(1.0), 'solid', cx, cz);
    flames.push({ p: [cx, gy(cx, cz) + 0.1, cz], s: 1.0, color: '#ffd8a0' });
    glows.push({ p: [cx, gy(cx, cz) + 1.0, cz], color: '#ff9a40', size: 7 });
    [0.6, 2.4, 4.3].forEach((a, i) => {
      const x = cx + Math.cos(a) * 12.8;
      const z = cz + Math.sin(a) * 12.8;
      batch.addGround(tent(i % 2 ? '#6a8a3a' : '#8a5a3a', i % 2 ? '#a8c870' : '#c9a070', 2.1), 'solid', x, z, -a + Math.PI * 1.5);
      ctx.physics.addCircle(x, z, 1.9, gy(x, z) - 1, gy(x, z) + 3, { blocksCamera: true });
    });
  }

  // ------------------------------------------------------------------ scatter: trees, fields, grass, flowers
  const oaks = [() => mediumTree(201, ['#4a9a30', '#b8e050']), () => mediumTree(202, ['#5aa030', '#e0e060']), () => mediumTree(203, ['#3a8a38', '#98d858'])].map((g) => new LodScatter(g, mats.treeSmall(), { cell: 90, maxDist: 300, cast: true }, 100));
  sample(
    ctx,
    R.center[0],
    R.center[1],
    R.radius,
    22,
    (x, z, h, rnd) => {
      if (rnd() < 0.35 || Math.hypot(x, z - 20) < 45) return;
      const s = rr(rnd, 0.9, 1.5);
      oaks[Math.floor(rnd() * 3)].add(x, h - 0.2, z, rnd() * TAU, s, s, s, pick(rnd, ['#ffffff', '#fff2b0', '#d8ffb0']));
      trunkCollider(ctx, x, z, 0.5 * s, 5);
    },
    { region: inPlains, solid: true }
  );
  // a few giant landmark trees on hills
  const giantP = new Scatter(giantTree(5, ['#5aa030', '#d0e050']), mats.tree(), { cell: 120, maxDist: 360, cast: true });
  for (const [x, z] of [[-48, 96], [80, -20], [-84, 20], [30, -84], [100, 50]] as [number, number][]) {
    if (!okSolid(x, z, 2)) continue;
    giantP.add(x, gy(x, z) - 0.4, z, rand() * TAU, 0.85, 0.85, 0.85, '#ffffff');
    trunkCollider(ctx, x, z, 1.4, 8);
  }
  // bushes
  const bushes = [bush(211, ['#3f8a30', '#9ad84a']), bush(212, ['#4a9a38', '#e8d858'], 1.1)].map((g) => new Scatter(g, mats.treeSmall(), { cell: 50, maxDist: 150 }));
  sample(ctx, R.center[0], R.center[1], R.radius, 10, (x, z, h, rnd) => {
    if (rnd() < 0.4) return;
    const s = rr(rnd, 0.8, 1.5);
    bushes[Math.floor(rnd() * 2)].add(x, h - 0.05, z, rnd() * TAU, s, s, s, pick(rnd, ['#ffffff', '#fff2b0']));
  }, { region: inPlains, solid: true });
  // rocks
  const rocks = [rock(221, ['#8a8470', '#c0b89e']), rock(222, ['#7a7664', '#b0a890'], 1.3, 0.8)].map((g) => new Scatter(g, mats.rock(), { cell: 90, maxDist: 200, cast: true }));
  sample(ctx, R.center[0], R.center[1], R.radius, 20, (x, z, h, rnd) => {
    if (rnd() < 0.5) return;
    const s = rr(rnd, 0.7, 1.8);
    rocks[Math.floor(rnd() * 2)].add(x, h - 0.1, z, rnd() * TAU, s, s * 0.8, s);
    if (s > 1.0) ctx.physics.addCircle(x, z, 0.75 * s, h - 1, h + s, { blocksCamera: s > 1.6 });
  }, { region: inPlains, solid: true });

  // sunflower + wheat fields (organic ellipses)
  const sunflowers = new Scatter(sunflower(), mats.plant(), { cell: 32, maxDist: 80 });
  const wheats = new Scatter(wheat(1.1), mats.plant(), { cell: 32, maxDist: 70 });
  const wheats2 = new Scatter(wheat(0.75), mats.plant(), { cell: 32, maxDist: 70 });
  const fields: [number, number, number, number, 's' | 'w'][] = [
    [-60, 100, 34, 22, 's'],
    [72, -28, 26, 20, 's'],
    [-40, -70, 30, 22, 's'],
    [60, 45, 30, 16, 'w'],
    [-85, 50, 16, 28, 'w'],
    [30, -65, 24, 18, 'w'],
    [95, 95, 20, 16, 's'],
    [-20, 105, 26, 14, 'w'],
  ];
  const fenceGeo = fenceSegment(2.4);
  const fenceB = new StaticBatch(ctx, 80);
  const sp = 1.45 / Math.sqrt(ctx.density);
  for (const [fx, fz, rx, rz, kind] of fields) {
    for (let j = -Math.ceil(rz * 1.3 / sp); j <= Math.ceil(rz * 1.3 / sp); j++)
      for (let i = -Math.ceil(rx * 1.3 / sp); i <= Math.ceil(rx * 1.3 / sp); i++) {
        const x = fx + i * sp + (rand() - 0.5) * sp * 0.6;
        const z = fz + j * sp * 1.05 + (rand() - 0.5) * sp * 0.4;
        const e = ((x - fx) / rx) ** 2 + ((z - fz) / rz) ** 2;
        if (e > 0.82 + fbm(x * 0.09, z * 0.09, 2) * 0.28) continue;
        if (!inPlains(x, z) || !okSolid(x, z, -1.8) || Math.hypot(x, z - 20) < 42) continue;
        if (pathClearance(x, z) < 1.2) continue;
        const h = gy(x, z);
        if (kind === 's') sunflowers.add(x, h - 0.05, z, rand() * TAU, rr(rand, 0.75, 1.25), rr(rand, 0.75, 1.3), rr(rand, 0.75, 1.25), pick(rand, ['#ffffff', '#fff0d0', '#ffe8b0']), 0, 0);
        else (rand() < 0.5 ? wheats : wheats2).add(x, h - 0.05, z, rand() * TAU, rr(rand, 0.8, 1.3), rr(rand, 0.8, 1.2), rr(rand, 0.8, 1.3), pick(rand, ['#ffffff', '#fff0c0']));
      }
    // fence line along the front edge of wheat fields
    if (kind === 'w') {
      const n = Math.floor((rx * 1.7) / 2.4);
      for (let k = 0; k < n; k++) {
        const x = fx - rx * 0.85 + k * 2.4 + 1.2;
        const z = fz + rz * 0.95;
        if (!okSolid(x, z, 0) || !inPlains(x, z)) continue;
        fenceB.addGround(fenceGeo, 'solid', x, z, 0);
        boxCollider(ctx, x, z, 1.2, 0.12, 0, 1.0, false);
      }
    }
  }
  // grass + wildflowers across the plains
  const grass = new Scatter(grassTuft(0.6, ['#3a7a1e', '#a8c83c']), mats.grass(), { cell: 32, maxDist: 60 });
  const flowers = new Scatter(flower(0.5, 0.13), mats.plant(), { cell: 40, maxDist: 90 });
  const fcols = ['#ff6ab0', '#ffffff', '#9a7aff', '#ff8a4a', '#6ad0ff', '#ff4a4a'];
  sample(ctx, R.center[0], R.center[1], R.radius, 1.45, (x, z, h, rnd) => {
    const s = rr(rnd, 0.7, 1.5);
    grass.add(x, h - 0.02, z, rnd() * TAU, s, s * rr(rnd, 0.7, 1.4), s, pick(rnd, ['#ffffff', '#e8f0b0', '#d0e890', '#f0e090']));
    if (rnd() < 0.09 && fbm(x * 0.06, z * 0.06, 2) > -0.1) flowers.add(x + 0.3, h - 0.02, z, rnd() * TAU, rr(rnd, 0.8, 1.3), 1, 1, pick(rnd, fcols));
  }, { region: inPlains, path: 0.7 });
  // village flowerbeds
  sample(ctx, 0, 20, 40, 1.6, (x, z, h, rnd) => {
    if (Math.hypot(x, z - 20) < 15.5 || rnd() < 0.55 || pathClearance(x, z) < 1.5) return;
    flowers.add(x, h - 0.02, z, rnd() * TAU, rr(rnd, 0.9, 1.4), 1, 1, pick(rnd, fcols));
  }, { region: inPlains, solid: false });

  // rim: trees + rocks on the mountains
  const pines = [() => pineTree(231, ['#2a6a3a', '#7ab860'], 14), () => pineTree(232, ['#3a7a3a', '#9ad070'], 11)].map((g) => new LodScatter(g, mats.treeSmall(), { cell: 120, maxDist: 320 }, 100));
  rimSample(ctx, 'plains', 0.0, 0.5, 10, (x, z, h, m, rnd) => {
    if (rnd() < 0.3) return;
    const s = rr(rnd, 1, 2) * (m < 0.1 ? 1.3 : 1);
    pines[Math.floor(rnd() * 2)].add(x, h - 0.4, z, rnd() * TAU, s, s * rr(rnd, 0.9, 1.3), s, pick(rnd, ['#ffffff', '#e8ffc8']));
    if (m > 0.35) trunkCollider(ctx, x, z, 0.5 * s, 6);
  });
  const rimRocks = [rock(241, ['#7a7462', '#b4ac94'], 3.5, 1.2), spire(242, ['#7a7462', '#b8b098'], 9, 2)].map((g) => new Scatter(g, mats.rock(), { cell: 120, maxDist: 340 }));
  rimSample(ctx, 'plains', 0.0, 0.4, 9, (x, z, h, m, rnd) => {
    if (rnd() < 0.5) return;
    const s = rr(rnd, 0.8, 1.7);
    rimRocks[Math.floor(rnd() * 2)].add(x, h - 0.6, z, rnd() * TAU, s, s, s);
  });

  // ------------------------------------------------------------------ build
  for (const g of oaks) g.build(ctx);
  giantP.build(ctx);
  for (const g of bushes) g.build(ctx);
  for (const g of rocks) g.build(ctx);
  sunflowers.build(ctx);
  wheats.build(ctx);
  wheats2.build(ctx);
  grass.build(ctx);
  flowers.build(ctx);
  for (const g of pines) g.build(ctx);
  for (const g of rimRocks) g.build(ctx);
  batch.finish();
  fenceB.finish();
  ctx.group.add(glowPoints(glows, 5));
  const fl = createFlames(ctx, flames);
  ctx.updaters.push((t, dt) => {
    fl.update(t);
    sailsGroup.rotation.z -= dt * 0.55;
  });

  // pollen / butterflies-ish motes
  const pollen = new Motes({ count: Math.round(130 * ctx.density), size: 70, height: 8, colors: ['#fff3a0', '#ffffff', '#ffd070'], pointSize: 0.18, speed: 0.4, drift: 3, opacity: 0.8, flow: [0.4, 0.15] }, rand);
  ctx.group.add(pollen.points);
  ctx.updaters.push((_t, _dt, p) => pollen.update(p, phys, regionFade(R.center, R.radius, p)));
  void Builder;
  void column;
  void boulder;
  void sack;
  void STONE;
}
