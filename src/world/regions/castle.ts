import * as THREE from 'three';
import { REGIONS } from '../../core/types';
import { playableMask, regionAt } from '../Terrain';
import { Builder, Motes, Scatter, StaticBatch, TAU, boxCollider, createFlames, faceTo, glowPoints, hash2, okSolid, pick, regionFade, rr, sample, timeU, trunkCollider, type Ctx } from './common';
import { addBlocker, pathClearance } from './layout';
import { bush, flower, grassTuft, mats, pineTree, rimSample, rock, spire } from './foliage';
import { bannerCloth, bannerPole, boulder, brazierBowl, column, hedge, lampPost, roundTower, statue, topiary, wallSegment, STONE, STONE_DARK } from '../props/structures';

const R = REGIONS.castle;
const CX = R.center[0];
const CZ = R.center[1];
const FLOOR = 16;
const MAG: [string, string] = ['#8a2a8a', '#e060c0'];
const MAG_DARK: [string, string] = ['#5a1a6a', '#a040a8'];
const GOLD = '#ffcf5a';
const WALL: [string, string] = ['#9c94ac', '#d4cce0'];

type V3 = [number, number, number];

export function buildCastle(ctx: Ctx): void {
  const rand = ctx.rand;
  const phys = ctx.physics;
  const gy = (x: number, z: number) => phys.terrainHeight(x, z);
  const batch = new StaticBatch(ctx, 90);
  const glows: { p: V3; color: string; size: number }[] = [];
  const flames: { p: V3; s: number; color?: string }[] = [];

  addBlocker(0, -150, 30); // gate approach
  addBlocker(0, -215, 28); // courtyard
  addBlocker(-55, -245, 20); // gardens
  addBlocker(58, -228, 8);
  addBlocker(0, -300, 40); // throne hall + keep

  // ------------------------------------------------------------------ helpers
  const placeTower = (x: number, z: number, r: number, h: number, roof: [string, string] = MAG, collide = true) => {
    const t = roundTower(r, h, roof, Math.floor(Math.abs(x * 7 + z)) % 50);
    batch.addGround(t.solid, 'solid', x, z, rand() * TAU, 1, -0.6);
    batch.addGround(t.glow, 'glow', x, z, 0, 1, -0.6);
    if (collide) phys.addCircle(x, z, r * 1.2, gy(x, z) - 2, gy(x, z) + h + 6, { blocksCamera: true });
    glows.push({ p: [x, gy(x, z) + h + r * 3.3 + 3, z], color: GOLD, size: 5 });
  };
  const wallPiece = (ax: number, az: number, bx: number, bz: number, h: number, t = 2.6) => {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.5) return;
    const ry = Math.atan2(bx - ax, bz - az) - Math.PI / 2; // wallSegment runs along local X
    const cx = (ax + bx) / 2;
    const cz = (az + bz) / 2;
    const w0 = 8;
    batch.addGround(wallSegment(w0, h, t, 3), 'solid', cx, cz, ry, [len / w0, 1, 1], 0);
    phys.addBox(cx, cz, len / 2 + 0.2, t / 2 + 0.1, -ry, gy(cx, cz) - 3, gy(cx, cz) + h, { blocksCamera: true });
  };

  // ------------------------------------------------------------------ gatehouse (0,-150)
  {
    const gz = -150;
    for (const s of [-1, 1]) {
      placeTower(s * 12.6, gz, 4.6, 26, MAG, true);
      // curtain walls running into the cliffs
      wallPiece(s * 17.4, gz, s * 44, gz, 12, 3);
    }
    // gate arch: lintel tying the towers together over the opening
    const B = new Builder(61);
    B.box(18.2, 3.0, 4.2, WALL, [0, 13.4, 0]);
    B.box(18.8, 0.7, 4.8, STONE, [0, 16.4, 0]);
    for (let i = 0; i < 9; i++) B.box(1.2, 1.0, 1.4, STONE, [-8 + i * 2, 17.1, 1.2]);
    // arch voussoirs under the lintel
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI;
      B.box(1.5, 1.4, 3.4, i % 2 ? STONE : STONE_DARK, [Math.cos(Math.PI - a) * 7.4, 11.8 + Math.sin(a) * 1.5, 0], [0, 0, Math.PI - a - Math.PI / 2]);
    }
    for (const s of [-1, 1]) {
      B.box(1.4, 12, 3.4, STONE, [s * 7.6, 0, 0]);
      B.box(1.8, 0.6, 3.8, STONE_DARK, [s * 7.6, 12, 0]);
    }
    B.box(3, 2, 0.5, ['#c8a030', '#ffe080'], [0, 14.3, 2.3]);
    batch.addGround(B.build(), 'solid', 0, gz, 0, 1, 0);
    bannerAt(0, gz, 0);
    function bannerAt(x: number, z: number, _r: number) {
      for (const s of [-1, 1]) {
        const bx = x + s * 4.8;
        batch.addGround(bannerCloth('#8a2a8a', '#ffcf5a', 1.6, 6, 12), 'cloth', bx, z + 2.4, 0, 1, 0);
        batch.addGround(new Builder(5).box(2.0, 0.18, 0.18, '#3a2a1c', [0, 11.8, 0]).build(), 'solid', bx - 0.2, z + 2.4, 0, 1, 0);
      }
    }
    // braziers lighting the road to the gate
    for (const s of [-1, 1]) for (const dz of [8, 24]) lampAt(s * 6.2, gz + dz);
  }

  function lampAt(x: number, z: number, h = 3.6) {
    const lp = lampPost(h);
    batch.addGround(lp.solid, 'solid', x, z, 0);
    batch.addGround(lp.glow, 'glow', x, z, 0);
    phys.addCircle(x, z, 0.22, gy(x, z) - 0.5, gy(x, z) + h + 1);
    glows.push({ p: [x, gy(x, z) + h + 0.3, z], color: '#ffc070', size: 3.6 });
  }

  // ------------------------------------------------------------------ outer curtain wall following the plateau edge
  const ringPts: ([number, number] | null)[] = [];
  const N = 72;
  for (let i = 0; i < N; i++) {
    const th = (i / N) * TAU;
    let found: number | null = null;
    for (let r = 34; r < 112; r += 1) {
      if (playableMask(CX + Math.cos(th) * r, CZ + Math.sin(th) * r) < 0.6) {
        found = r - 2.6;
        break;
      }
    }
    ringPts.push(found === null ? null : [CX + Math.cos(th) * found, CZ + Math.sin(th) * found]);
  }
  for (let i = 0; i < N; i++) {
    const a = ringPts[i];
    const b = ringPts[(i + 1) % N];
    if (!a || !b) continue;
    // leave the canyon approach (south) open
    if (Math.min(a[1], b[1]) > -184 && Math.abs(a[0]) < 30 && Math.abs(b[0]) < 30) continue;
    if (a[1] > -165 || b[1] > -165) continue;
    wallPiece(a[0], a[1], b[0], b[1], 9.5, 2.6);
    if (i % 4 === 0) placeTower(a[0], a[1], 2.9, 14, MAG, true);
  }
  // end towers where the wall meets the canyon road
  for (const s of [-1, 1]) placeTower(s * 24, -176, 3.2, 17, MAG, true);

  // ------------------------------------------------------------------ keep wall (z=-275) with the throne hall door (0,-275)
  {
    const kz = -275;
    // find half width of plateau at kz
    let half = 60;
    for (let x = 30; x < 120; x++) {
      if (playableMask(x, kz) < 0.6) {
        half = x - 3;
        break;
      }
    }
    const doorHalf = 5;
    for (const s of [-1, 1]) {
      placeTower(s * (doorHalf + 5.4), kz, 4.8, 34, MAG, true);
      wallPiece(s * (doorHalf + 9.8), kz, s * half, kz, 16, 3);
      placeTower(s * 34, kz, 3.6, 22, MAG, true);
      placeTower(s * 58, kz, 3.4, 20, MAG, true);
    }
    // door arch
    const B = new Builder(63);
    B.box(16.4, 3.4, 4.6, WALL, [0, 11.2, 0]);
    B.box(17.2, 0.7, 5.2, STONE, [0, 14.4, 0]);
    for (let i = 0; i < 9; i++) B.box(1.2, 1.0, 1.4, STONE, [-7.4 + i * 1.85, 15.1, 1.2]);
    for (const s of [-1, 1]) B.box(1.6, 10.6, 3.8, STONE, [s * 5.6, 0, 0]);
    B.box(2.4, 1.6, 0.5, ['#c8a030', '#ffe080'], [0, 12.2, 2.5]);
    batch.addGround(B.build(), 'solid', 0, kz, 0, 1, 0);
    for (const s of [-1, 1]) {
      lampAt(s * 7.4, kz + 7, 4.2);
      batch.addGround(bannerCloth('#8a2a8a', '#ffcf5a', 1.8, 7, 14), 'cloth', s * 14.5, kz + 2.7, 0, 1, 0);
    }
  }

  // ------------------------------------------------------------------ Hall of the Hollow Crown (0,-310)
  {
    const hx = 0;
    const hz = -310;
    const Rin = 31;
    const Rout = 34.4;
    const wallH = 24;
    // wall ring (segments, gap at the south for the door)
    const segs = 64;
    const B = new Builder(71);
    const G = new Builder(72);
    G.glowNext = 1.7;
    for (let i = 0; i < segs; i++) {
      const th = (i / segs) * TAU;
      const x = Math.cos(th) * (Rin + 1.6);
      const z = Math.sin(th) * (Rin + 1.6);
      // gap near +Z (south): door
      const gap = Math.abs(x) < 6.2 && z > 0;
      if (gap) continue;
      const len = (TAU * (Rin + 1.6)) / segs + 0.15;
      const ry = -th + Math.PI / 2;
      B.box(len, wallH, 3.4, i % 2 ? MAG_DARK : [MAG_DARK[0], '#8a3a98'], [x, 0, z], [0, ry, 0]);
      B.box(len + 0.2, 0.7, 4.0, STONE, [x, wallH, z], [0, ry, 0]);
      if (i % 2 === 0) B.box(len * 0.6, 1.3, 1.6, STONE, [Math.cos(th) * (Rin + 2.2), wallH + 0.7, Math.sin(th) * (Rin + 2.2)], [0, ry, 0]);
      phys.addBox(hx + x, hz + z, len / 2 + 0.1, 1.8, -ry, FLOOR - 2, FLOOR + wallH, { blocksCamera: true });
    }
    // pilasters & glowing tall windows
    for (let i = 0; i < 16; i++) {
      const th = (i / 16) * TAU + TAU / 32;
      const x = Math.cos(th);
      const z = Math.sin(th);
      if (Math.abs(x * (Rin + 1.6)) < 8 && z > 0) continue;
      B.box(1.8, wallH - 1, 1.6, STONE, [x * (Rin - 0.2), 0, z * (Rin - 0.2)], [0, -th + Math.PI / 2, 0]); // inner pilaster
      B.box(2.2, wallH + 6, 2.0, STONE, [x * (Rin + 3.4), 0, z * (Rin + 3.4)], [0, -th + Math.PI / 2, 0]); // outer buttress
      B.cone(1.5, 5, 6, MAG, [x * (Rin + 3.4), wallH + 6, z * (Rin + 3.4)]);
      const th2 = th + TAU / 32;
      G.box(1.4, 9, 0.2, ['#ff9ae8', '#fff0c0'], [Math.cos(th2) * (Rin - 0.05), 8, Math.sin(th2) * (Rin - 0.05)], [0, -th2 + Math.PI / 2, 0]);
      G.box(1.4, 9, 0.2, ['#ff9ae8', '#fff0c0'], [Math.cos(th2) * (Rin + 3.45), 8, Math.sin(th2) * (Rin + 3.45)], [0, -th2 + Math.PI / 2, 0]);
      glows.push({ p: [hx + Math.cos(th2) * (Rin + 3.6), FLOOR + 12, hz + Math.sin(th2) * (Rin + 3.6)], color: '#ff9ae8', size: 6 });
    }
    // door jambs
    for (const s of [-1, 1]) {
      B.box(2.6, wallH, 4.4, STONE, [s * 6.6, 0, Rin + 1.6]);
      B.box(1.0, wallH + 4, 1.0, STONE_DARK, [s * 8.2, 0, Rin + 3.8]);
    }
    B.box(14.6, 3.6, 4.4, STONE, [0, 11.4, Rin + 1.6]);
    // interior columns with arches
    const nCol = 12;
    for (let i = 0; i < nCol; i++) {
      const th = (i / nCol) * TAU + 0.2;
      const x = Math.cos(th) * 25;
      const z = Math.sin(th) * 25;
      B.cyl(1.0, 1.15, 0.8, 10, STONE_DARK, [x, 0, z]);
      B.cyl(0.78, 0.92, 15, 10, ['#b8aec8', '#e8e0f0'], [x, 0.8, z]);
      B.cyl(1.1, 1.0, 0.8, 10, STONE_DARK, [x, 15.8, z]);
      B.box(2.2, 0.5, 2.2, STONE, [x, 16.6, z], [0, -th, 0]);
      glows.push({ p: [hx + x, FLOOR + 17.4, hz + z], color: GOLD, size: 3 });
      phys.addCircle(hx + x, hz + z, 1.15, FLOOR - 1, FLOOR + 17, { blocksCamera: false });
      // rib arching to the wall
      const th2 = th + TAU / nCol / 2;
      void th2;
      const ribPts: V3[] = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const rr2 = 25 + (Rin - 25) * t;
        ribPts.push([Math.cos(th) * rr2, 17.2 + Math.sin(t * Math.PI * 0.5) * 4.5, Math.sin(th) * rr2]);
      }
      B.tube(ribPts, [0.5, 0.45, 0.42, 0.4, 0.38, 0.36, 0.34], 6, ['#8a7a9a', '#c8bcd8']);
    }
    // floating crown ring of light is a glow mesh below
    batch.addGround(B.build(), 'solid', hx, hz, 0, 1, 0);
    batch.addGround(G.build(), 'glow', hx, hz, 0, 1, 0);

    // polished floor with rune circle
    const F = new Builder(73);
    F.cyl(Rin, Rin, 0.16, 48, ['#2a1f3a', '#3a2a50'], [0, 0, 0]);
    F.cyl(24.2, 24.2, 0.04, 48, ['#4a3a68', '#5a4a80'], [0, 0.16, 0]);
    F.cyl(12, 12, 0.04, 40, ['#3a2a58', '#4a3a70'], [0, 0.2, 0]);
    batch.add(F.build(), 'solid', hx, FLOOR + 0.04, hz, 0);
    const FG = new Builder(74);
    FG.glowNext = 1.5;
    for (let i = 0; i < 72; i++) {
      const th = (i / 72) * TAU;
      FG.box(1.1, 0.05, 0.55, i % 3 === 0 ? ['#ffcf5a', '#fff0b0'] : ['#e060d0', '#ffb0f0'], [Math.cos(th) * 22, 0, Math.sin(th) * 22], [0, -th + Math.PI / 2, 0]);
    }
    for (let i = 0; i < 40; i++) {
      const th = (i / 40) * TAU;
      FG.box(0.9, 0.05, 0.4, ['#ffcf5a', '#fff0b0'], [Math.cos(th) * 14.5, 0, Math.sin(th) * 14.5], [0, -th + Math.PI / 2, 0]);
    }
    for (let i = 0; i < 8; i++) {
      const th = (i / 8) * TAU;
      FG.box(0.4, 0.05, 11, ['#e060d0', '#ffb0f0'], [Math.cos(th) * 7.5, 0, Math.sin(th) * 7.5], [0, -th + Math.PI / 2 + Math.PI / 2, 0]);
    }
    FG.glowNext = 1.8;
    FG.cyl(1.6, 1.6, 0.06, 20, ['#ffcf5a', '#ffffff'], [0, 0, 0]);
    batch.add(FG.build(), 'glow', hx, FLOOR + 0.25, hz, 0);
    for (let i = 0; i < 12; i++) {
      const th = (i / 12) * TAU;
      glows.push({ p: [hx + Math.cos(th) * 18, FLOOR + 0.5, hz + Math.sin(th) * 18], color: '#ff9ae8', size: 3 });
    }

    // braziers around the hall
    const bz = brazierBowl();
    for (let i = 0; i < 8; i++) {
      const th = (i / 8) * TAU + TAU / 16;
      const x = hx + Math.cos(th) * 20.5;
      const z = hz + Math.sin(th) * 20.5;
      batch.add(bz, 'solid', x, FLOOR, z, 0);
      phys.addCircle(x, z, 0.65, FLOOR - 0.5, FLOOR + 1.9);
      flames.push({ p: [x, FLOOR + 1.95, z], s: 1.1, color: i % 2 ? '#ff90f0' : '#ffd060' });
      glows.push({ p: [x, FLOOR + 3, z], color: i % 2 ? '#ff80e8' : '#ffc050', size: 8 });
    }
    // banners between columns
    for (let i = 0; i < nCol; i++) {
      const th = (i / nCol) * TAU + 0.2 + TAU / nCol / 2;
      const x = hx + Math.cos(th) * (Rin - 0.4);
      const z = hz + Math.sin(th) * (Rin - 0.4);
      if (Math.abs(x - hx) < 6.5 && z > hz) continue;
      batch.add(bannerCloth(i % 2 ? '#8a2a8a' : '#c8a030', i % 2 ? '#ff80d8' : '#fff0a0', 2.4, 9, 14), 'cloth', x, FLOOR + 3, z, -th - Math.PI / 2, 1);
    }
    // throne dais (north side)
    const dz = hz - 27;
    const T = new Builder(75);
    const stone: [string, string] = ['#3a2a50', '#5a4a78'];
    T.box(15, 0.6, 7, stone, [0, 0, 0]);
    T.box(11, 0.6, 5, stone, [0, 0.6, -0.6]);
    T.box(7, 0.6, 3.4, stone, [0, 1.2, -1.2]);
    T.box(2.4, 1.0, 2.2, ['#2a1a3a', '#4a3a60'], [0, 1.8, -1.6]); // seat
    T.box(2.6, 5.5, 0.6, ['#2a1a3a', '#4a3a60'], [0, 1.8, -2.7]); // back
    for (const s of [-1, 1]) T.box(0.5, 1.6, 2.2, ['#2a1a3a', '#4a3a60'], [s * 1.5, 1.8, -1.6]);
    T.cone(0.5, 2.4, 4, ['#c8a030', '#ffe080'], [0, 7.2, -2.7]);
    for (const s of [-1, 1]) T.cone(0.4, 2.0, 4, ['#c8a030', '#ffe080'], [s * 1.2, 7.1, -2.7]);
    batch.add(T.build(), 'solid', hx, FLOOR, dz, 0);
    phys.addBox(hx, dz, 7.5, 3.5, 0, FLOOR - 1, FLOOR + 0.6);
    phys.addBox(hx, dz - 0.6, 5.5, 2.5, 0, FLOOR - 1, FLOOR + 1.2);
    phys.addBox(hx, dz - 1.2, 3.5, 1.7, 0, FLOOR - 1, FLOOR + 1.8);
    glows.push({ p: [hx, FLOOR + 9, dz - 2.7], color: GOLD, size: 12 });
    // statues flanking the dais
    for (const s of [-1, 1]) {
      batch.addGround(statue(8 + s), 'solid', hx + s * 12, dz + 1, faceTo(hx + s * 12, dz + 1, hx, hz));
      phys.addCircle(hx + s * 12, dz + 1, 1.1, FLOOR - 1, FLOOR + 4.5, { blocksCamera: false });
    }
    // floating crown ring above the hall
    const crown = new THREE.Group();
    const cm = new Builder(76);
    cm.glowNext = 1.6;
    for (let i = 0; i < 18; i++) {
      const th = (i / 18) * TAU;
      cm.cone(0.7, 3.4, 4, ['#ffcf5a', '#fff4b8'], [Math.cos(th) * 9, 0, Math.sin(th) * 9]);
    }
    cm.glowNext = 1.2;
    cm.cyl(9.2, 9.2, 0.35, 36, ['#e060d0', '#ffb0f0'], [0, -0.1, 0]);
    const cmesh = new THREE.Mesh(cm.build(), mats.glow());
    crown.add(cmesh);
    crown.position.set(hx, FLOOR + 36, hz);
    ctx.group.add(crown);
    ctx.updaters.push((t) => {
      crown.rotation.y = t * 0.18;
      crown.position.y = FLOOR + 36 + Math.sin(t * 0.6) * 0.6;
    });
    glows.push({ p: [hx, FLOOR + 37, hz], color: '#ffb0f0', size: 30 });
  }

  // ------------------------------------------------------------------ distant spires (silhouette from far away)
  for (const [x, z, h, r] of [[0, -334, 62, 5.2], [-44, -318, 48, 4], [44, -318, 48, 4], [-24, -340, 38, 3.2], [24, -340, 38, 3.2]] as [number, number, number, number][]) {
    if (playableMask(x, z) < 0.3) continue;
    placeTower(x, z, r, h, MAG, false);
  }

  // ------------------------------------------------------------------ Royal Courtyard (0,-215)
  {
    // fountains
    const fountain = (() => {
      const B = new Builder(81);
      B.cyl(3.6, 3.9, 0.9, 16, ['#8a84a0', '#c4bcd4']);
      B.cyl(3.2, 3.2, 0.1, 16, '#2a6a9a', [0, 0.82, 0]);
      B.cyl(0.6, 0.8, 1.9, 8, STONE, [0, 0.2, 0]);
      B.cyl(1.7, 0.8, 0.45, 12, ['#8a84a0', '#c4bcd4'], [0, 1.6, 0]);
      B.cyl(1.4, 1.4, 0.06, 12, '#4ab0e8', [0, 2.0, 0]);
      B.cyl(0.25, 0.35, 1.3, 6, STONE, [0, 2.0, 0]);
      B.sphere(0.4, 1, ['#d8d0e8', '#ffffff'], [0, 3.4, 0]);
      return B.build();
    })();
    const sprayCols = ['#bfe8ff', '#ffffff'];
    for (const s of [-1, 1]) {
      const x = s * 25;
      const z = -203;
      batch.addGround(fountain, 'solid', x, z, 0);
      phys.addCircle(x, z, 3.8, gy(x, z) - 1, gy(x, z) + 1.0, { blocksCamera: false });
      const m = new Motes({ count: 50, size: 8, height: 4, colors: sprayCols, pointSize: 0.28, rise: 0.35, drift: 0.6, speed: 1, opacity: 0.9, additive: false }, rand);
      m.anchor = new THREE.Vector3(x, gy(x, z) + 1.8, z);
      ctx.group.add(m.points);
      ctx.updaters.push((_t, _dt, p) => m.update(p, phys, 1));
      glows.push({ p: [x, gy(x, z) + 2.6, z], color: '#8ad8ff', size: 6 });
    }
    // statues lining the approach road
    for (const [x, z] of [[-9, -186], [9, -186], [-9, -242], [9, -242], [-9, -262], [9, -262]] as [number, number][]) {
      batch.addGround(statue(Math.floor(x + z)), 'solid', x, z, faceTo(x, z, 0, z));
      phys.addCircle(x, z, 1.0, gy(x, z) - 1, gy(x, z) + 4.4, { blocksCamera: false });
      glows.push({ p: [x, gy(x, z) + 3.7, z], color: '#ff9ae8', size: 2.4 });
    }
    // lamps along the road
    for (let z = -170; z > -270; z -= 12) {
      lampAt(-6.4, z - 3);
      lampAt(6.4, z - 9);
    }
    // banners in the courtyard
    for (const [x, z] of [[-40, -200], [40, -200], [-40, -232], [40, -232]] as [number, number][]) {
      batch.addGround(bannerPole(8), 'solid', x, z, 0);
      batch.addGround(bannerCloth('#8a2a8a', '#ffcf5a', 1.5, 4.4, 8), 'cloth', x, z, 0, 1, 0);
      phys.addCircle(x, z, 0.2, gy(x, z) - 0.5, gy(x, z) + 8);
    }
    // flowerbeds + hedges flanking the courtyard sides
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const x = s * (38 + k * 0);
        const z = -190 - k * 11;
        batch.addGround(hedge(9, 1.4, k + 3), 'foliage', x, z, Math.PI / 2);
        boxCollider(ctx, x, z, 0.8, 4.6, 0, 1.4, false);
      }
    }
    // east pavilion (castle_heart pickup at (58,-228)): ring of columns + dome
    {
      const px = 58;
      const pz = -228;
      const P = new Builder(82);
      P.cyl(6.4, 6.6, 0.4, 14, STONE_DARK, [0, -0.2, 0]);
      for (let i = 0; i < 6; i++) {
        const th = (i / 6) * TAU;
        P.cyl(0.4, 0.5, 6.2, 8, ['#c0b8d0', '#eee8f4'], [Math.cos(th) * 5.4, 0, Math.sin(th) * 5.4]);
        phys.addCircle(px + Math.cos(th) * 5.4, pz + Math.sin(th) * 5.4, 0.55, gy(px, pz) - 1, gy(px, pz) + 7, { blocksCamera: false });
      }
      P.cyl(6.2, 6.0, 0.6, 14, STONE, [0, 6.2, 0]);
      P.cone(6.3, 3.6, 14, MAG, [0, 6.8, 0]);
      P.sphere(0.45, 1, '#ffcf5a', [0, 10.7, 0]);
      batch.addGround(P.build(), 'solid', px, pz, 0);
      glows.push({ p: [px, gy(px, pz) + 1.2, pz], color: '#ff80b0', size: 5 });
    }
  }

  // ------------------------------------------------------------------ Moonlit Gardens (-55,-245)
  {
    const gx = -55;
    const gz = -245;
    const blossoms = new Scatter(
      (() => {
        const B = new Builder(91);
        B.tube([[0, 0, 0], [0.4, 2, 0.2], [-0.2, 4, 0.1], [0.2, 5.4, 0]], [0.38, 0.3, 0.22, 0.14], 6, ['#4a3226', '#7a5638']);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU;
          B.blob(2.0, ['#c8409c', '#ffb0e8'], [Math.cos(a) * 1.6, 5.4 + (i % 2) * 0.6, Math.sin(a) * 1.6], [1.1, 0.7, 1.1], 0.2, 1, i, true);
        }
        B.blob(2.4, ['#d850b0', '#ffc8f0'], [0, 6.4, 0], [1.1, 0.7, 1.1], 0.2, 1, 9, true);
        return B.build();
      })(),
      mats.tree(),
      { cell: 80, maxDist: 220, cast: true }
    );
    const hedges: [number, number, number, number][] = [];
    // perimeter hedge with openings east (courtyard) and south
    const nH = 22;
    for (let i = 0; i < nH; i++) {
      const th = (i / nH) * TAU;
      const deg = (th * 180) / Math.PI;
      if (Math.abs(((deg - 0 + 540) % 360) - 180) > 168 || Math.abs(((deg - 90 + 540) % 360) - 180) > 172) continue; // east + south gaps
      const x = gx + Math.cos(th) * 19.5;
      const z = gz + Math.sin(th) * 19.5;
      hedges.push([x, z, 5.4, -th + Math.PI / 2 + Math.PI / 2 - Math.PI / 2]);
    }
    for (const [x, z, len, rot] of hedges) {
      batch.addGround(hedge(len, 1.9, Math.floor(x)), 'foliage', x, z, rot - Math.PI / 2 + Math.PI / 2);
      boxCollider(ctx, x, z, len / 2, 0.7, rot, 1.9, false);
    }
    // blossom trees at the rim of the garden, topiaries near the path
    for (let i = 0; i < 9; i++) {
      const th = (i / 9) * TAU + 0.35;
      const x = gx + Math.cos(th) * 15.5;
      const z = gz + Math.sin(th) * 15.5;
      if (Math.hypot(x + 50, z + 255) < 11 || Math.hypot(x + 60, z + 250) < 4.5) continue;
      const deg = (th * 180) / Math.PI;
      if (Math.abs(((deg + 540) % 360) - 180) > 165) continue;
      blossoms.add(x, gy(x, z), z, rand() * TAU, 1.2, 1.2, 1.2, pick(rand, ['#ffffff', '#ffd8f0', '#f0d8ff']));
      trunkCollider(ctx, x, z, 0.5, 5);
      glows.push({ p: [x, gy(x, z) + 5, z], color: '#ff9ae8', size: 5 });
    }
    for (const [dx, dz, k] of [[-12, 12, 'cone'], [12, 14, 'sphere'], [-14, -10, 'spiral'], [14, -14, 'cone'], [0, -17, 'sphere']] as [number, number, 'cone' | 'sphere' | 'spiral'][]) {
      const x = gx + dx;
      const z = gz + dz;
      if (Math.hypot(x + 50, z + 255) < 11.5 || Math.hypot(x + 60, z + 250) < 4.5) continue;
      batch.addGround(topiary(k), 'foliage', x, z, 0);
      phys.addCircle(x, z, 0.9, gy(x, z) - 0.5, gy(x, z) + 3, { blocksCamera: false });
    }
    // lanterns, a moon-bloom pond & benches
    for (const [dx, dz] of [[-4, -6], [6, 8], [-17, 2], [15, -4]] as [number, number][]) {
      const x = gx + dx;
      const z = gz + dz;
      if (Math.hypot(x + 50, z + 255) < 6.5 || Math.hypot(x + 60, z + 250) < 3.2) continue;
      lampAt(x, z, 3.2);
    }
    blossoms.build(ctx);
    // glowing moon-flowers (instanced)
    const blooms = new Scatter(
      (() => {
        const B = new Builder(92);
        B.cyl(0.03, 0.05, 0.7, 4, ['#2a6a3a', '#5ab070']);
        B.glowNext = 1.2;
        B.sphere(0.18, 1, ['#ffffff', '#ffffff'], [0, 0.78, 0], [1, 0.8, 1], true);
        return B.build();
      })(),
      mats.glowPlant(),
      { cell: 80, maxDist: 100 }
    );
    sample(ctx, gx, gz, 21, 1.2, (x, z, h, rnd) => {
      if (Math.hypot(x - gx, z - gz) < 3 || rnd() < 0.5) return;
      if (Math.hypot(x + 60, z + 250) < 2.6) return;
      blooms.add(x, h, z, rnd() * TAU, rr(rnd, 0.8, 1.4), rr(rnd, 0.8, 1.4), rr(rnd, 0.8, 1.4), pick(rnd, ['#ff80e0', '#a8a0ff', '#80e8ff', '#ffe080']));
    }, { path: 0.9 });
    blooms.build(ctx);
    const flowers = new Scatter(flower(0.5, 0.14), mats.plant(), { cell: 80, maxDist: 90 });
    sample(ctx, gx, gz, 21, 1.1, (x, z, h, rnd) => {
      if (rnd() < 0.5) return;
      flowers.add(x, h, z, rnd() * TAU, rr(rnd, 0.8, 1.4), 1, 1, pick(rnd, ['#ff6ab0', '#ffffff', '#c08aff', '#ffd23a', '#ff8a8a']));
    }, { path: 0.9 });
    flowers.build(ctx);
  }

  // ------------------------------------------------------------------ plateau grass, flowers, rim scatter
  {
    const grass = new Scatter(grassTuft(0.55, ['#4a7a52', '#b0dc88']), mats.grass(), { cell: 60, maxDist: 50 });
    const fl = new Scatter(flower(0.45, 0.13), mats.plant(), { cell: 70, maxDist: 80 });
    sample(ctx, CX, CZ, 100, 1.9, (x, z, h, rnd) => {
      if (z > -176 || pathClearance(x, z) < 1.2) return;
      const s = rr(rnd, 0.7, 1.3);
      grass.add(x, h, z, rnd() * TAU, s, s, s, pick(rnd, ['#ffffff', '#ffd8ff', '#d0e8c0']));
      if (rnd() < 0.08) fl.add(x, h, z, rnd() * TAU, 1, 1, 1, pick(rnd, ['#ff80e0', '#ffe080', '#c8a0ff']));
    }, { region: (x, z) => regionAt(x, z) === 'castle' && z < -280 === false && Math.hypot(x, z + 270) < 90, minMask: 0.9 });
    grass.build(ctx);
    fl.build(ctx);
    // outside the walls: pines and crags
    const pines = [pineTree(101, ['#3a2a6a', '#8a6ac8'], 15), pineTree(102, ['#2a3a6a', '#6a8ae0'], 12)].map((g) => new Scatter(g, mats.treeSmall(), { cell: 120, maxDist: 330 }));
    rimSample(ctx, 'castle', 0.0, 0.45, 8, (x, z, h, m, rnd) => {
      if (rnd() < 0.3) return;
      const s = rr(rnd, 1, 2);
      pines[Math.floor(rnd() * 2)].add(x, h - 0.4, z, rnd() * TAU, s, s * rr(rnd, 0.9, 1.3), s, pick(rnd, ['#ffffff', '#ffd8f0', '#d8d8ff']));
    });
    for (const g of pines) g.build(ctx);
    const rimRocks = [rock(111, ['#5a4a7a', '#a090c0'], 3.6, 1.2), spire(112, ['#5a4a7a', '#a898c8'], 10, 2.2)].map((g) => new Scatter(g, mats.rock(), { cell: 120, maxDist: 340 }));
    rimSample(ctx, 'castle', 0.0, 0.4, 9, (x, z, h, m, rnd) => {
      if (rnd() < 0.5) return;
      const s = rr(rnd, 0.8, 1.7);
      rimRocks[Math.floor(rnd() * 2)].add(x, h - 0.6, z, rnd() * TAU, s, s, s);
    });
    for (const g of rimRocks) g.build(ctx);
  }

  // ------------------------------------------------------------------ build
  batch.finish();
  ctx.group.add(glowPoints(glows, 13));
  const fl = createFlames(ctx, flames);
  ctx.updaters.push((t) => fl.update(t));

  const sparks = new Motes({ count: Math.round(160 * ctx.density), size: 70, height: 12, colors: ['#ffcf5a', '#ff9ae8', '#ffffff', '#c8a0ff'], pointSize: 0.28, rise: 0.04, drift: 2.2, speed: 0.6, opacity: 1 }, rand);
  const petals = new Motes({ count: Math.round(70 * ctx.density), size: 50, height: 8, colors: ['#ffb0e0', '#ffd8f0'], pointSize: 0.2, speed: 0.5, drift: 3, opacity: 0.8, flow: [0.5, -0.2] }, rand);
  ctx.group.add(sparks.points, petals.points);
  ctx.updaters.push((_t, _dt, p) => {
    const f = regionFade([CX, CZ + 30], 150, p);
    sparks.update(p, phys, f);
    petals.update(p, phys, f);
  });
  void okSolid;
  void hash2;
  void timeU;
  void boulder;
  void STONE;
  void column;
  void bush;
}
