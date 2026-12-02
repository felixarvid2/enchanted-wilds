import { REGIONS, WORLD_HALF_SIZE, type RegionId } from '../core/types';
import { fbm, smoothstep, clamp } from '../core/noise';
import { STREAMS, PATHS, distToPolyline } from './regions/layout';

/**
 * Analytic terrain description: height, walkable mask, region lookup and water level.
 * Pure functions of (x, z) so gameplay, rendering and the map all agree.
 */

/** Walkable corridors between regions (XZ segments with half-width). */
export const CORRIDORS: { from: [number, number]; to: [number, number]; width: number }[] = [
  { from: [0, 180], to: [0, 90], width: 16 }, // forest -> plains
  { from: [90, 5], to: [170, -5], width: 16 }, // plains -> valley
  { from: [-90, 5], to: [-170, -5], width: 16 }, // plains -> swamp
  { from: [0, -80], to: [0, -175], width: 14 }, // plains -> castle
];

/** Gate positions (used by World to place gate meshes/colliders and by the map). */
export const GATES = {
  forestGate: { pos: [0, 128] as [number, number], rot: 0, flag: 'gate_forest_open' },
  valleyGate: { pos: [140, -1] as [number, number], rot: Math.PI / 2, flag: 'gate_valley_open' },
  swampGate: { pos: [-140, -1] as [number, number], rot: Math.PI / 2, flag: 'gate_swamp_open' },
  castleGate: { pos: [0, -150] as [number, number], rot: 0, flag: 'gate_castle_open' },
};

const REGION_LIST = Object.values(REGIONS);

const boxCache = new WeakMap<object, [number, number, number, number]>();
/** distToPolyline with a bounding-box early out (returns Infinity when clearly out of range). */
function distToPolylineBox(x: number, z: number, pts: [number, number][], range: number): number {
  let b = boxCache.get(pts);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of pts) {
      b[0] = Math.min(b[0], p[0]);
      b[1] = Math.min(b[1], p[1]);
      b[2] = Math.max(b[2], p[0]);
      b[3] = Math.max(b[3], p[1]);
    }
    boxCache.set(pts, b);
  }
  if (x < b[0] - range || x > b[2] + range || z < b[1] - range || z > b[3] + range) return Infinity;
  return distToPolyline(x, z, pts);
}

/** Extra playable pockets so every placed POI (arenas, hidden spots, tower) is reachable: [x, z, radius]. */
const POCKETS: [number, number, number][] = [
  [-70, -45, 24], // old watchtower
  [92, -55, 14], // hidden treasure
  [358, -10, 30], // colossus arena
  [-358, -10, 30], // mire queen arena
];
/** Narrow trails to the pockets above. */
const EXTRA_TRAILS: { from: [number, number]; to: [number, number]; width: number }[] = [
  { from: [-40, -5], to: [-70, -45], width: 9 },
  { from: [66, -26], to: [92, -55], width: 7 },
  { from: [300, -10], to: [345, -10], width: 14 },
  { from: [-300, -10], to: [-345, -10], width: 14 },
];

/** North-south rock ridges across the valley and swamp that seal the boss arenas; only the door gap is open. */
export const RIDGES = [
  { x: 330, gapZ: -10, gapHalf: 8 },
  { x: -332, gapZ: -10, gapHalf: 8 },
];

/**
 * Flattened zones (boss arenas, camps, village, castle...). Height blends to `h`
 * (or the natural height at the centre, raised to at least `minH` so it stays above water).
 */
interface Zone {
  x: number;
  z: number;
  r: number;
  blend: number;
  h?: number;
  minH?: number;
  /** cached target */
  t?: number;
}
const ZONES: Zone[] = [
  // forest
  { x: 0, z: 200, r: 24, blend: 16, minH: 2.2 },
  { x: 0, z: 328, r: 18, blend: 14, minH: 1.8 },
  { x: -30, z: 292, r: 6, blend: 8, minH: 1.6 },
  { x: -55, z: 258, r: 14, blend: 12, minH: 1.6 },
  { x: 42, z: 262, r: 22, blend: 14, minH: 1.6 },
  { x: 52, z: 288, r: 5, blend: 6, minH: 1.4 },
  { x: -72, z: 205, r: 9, blend: 8, minH: 1.5 },
  // plains
  { x: -70, z: -45, r: 17, blend: 12, h: 5.2 },
  { x: 92, z: -55, r: 9, blend: 8, minH: 2.6 },
  { x: 60, z: 68, r: 16, blend: 14 },
  // valley
  { x: 178, z: 6, r: 14, blend: 12, minH: -0.2 },
  { x: 232, z: -58, r: 8, blend: 8, minH: -0.2 },
  { x: 305, z: 42, r: 8, blend: 8, minH: -0.2 },
  { x: 318, z: -52, r: 8, blend: 8, minH: -0.2 },
  { x: 205, z: -60, r: 5, blend: 6, minH: -0.2 },
  { x: 298, z: 74, r: 9, blend: 8, minH: 0.2 },
  { x: 270, z: -10, r: 26, blend: 20, h: 0.3 },
  { x: 330, z: -10, r: 10, blend: 14, h: 0.2 },
  { x: 358, z: -10, r: 26, blend: 10, h: 0.2 },
  // swamp
  { x: -180, z: 12, r: 12, blend: 10, minH: 0.7 },
  { x: -248, z: 58, r: 7, blend: 8, minH: 0.7 },
  { x: -312, z: -58, r: 7, blend: 8, minH: 0.7 },
  { x: -222, z: -70, r: 5, blend: 6, minH: 0.7 },
  { x: -305, z: 55, r: 5, blend: 6, minH: 0.7 },
  { x: -332, z: -10, r: 10, blend: 10, h: 0.7 },
  { x: -358, z: -10, r: 26, blend: 10, h: 0.7 },
  // castle plateau
  { x: 0, z: -270, r: 78, blend: 18, h: 16 },
];

function distToSegment(px: number, pz: number, a: [number, number], b: [number, number]): number {
  const abx = b[0] - a[0];
  const abz = b[1] - a[1];
  const t = clamp(((px - a[0]) * abx + (pz - a[1]) * abz) / (abx * abx + abz * abz), 0, 1);
  return Math.hypot(px - (a[0] + abx * t), pz - (a[1] + abz * t));
}

/**
 * Playable mask: 1 deep inside the playable area, 0 at/after the boundary.
 * Regions are slightly irregular blobs.
 */
export function playableMask(x: number, z: number): number {
  let best = 0;
  for (const r of REGION_LIST) {
    const d = Math.hypot(x - r.center[0], z - r.center[1]);
    const wobble = fbm(x * 0.012 + r.center[0], z * 0.012, 3) * 0.18;
    const rr = r.radius * (0.82 + wobble);
    best = Math.max(best, 1 - smoothstep(rr - 25, rr, d));
  }
  for (const c of CORRIDORS) {
    const d = distToSegment(x, z, c.from, c.to);
    best = Math.max(best, 1 - smoothstep(c.width - 6, c.width, d));
  }
  for (const p of POCKETS) {
    const d = Math.hypot(x - p[0], z - p[1]);
    best = Math.max(best, 1 - smoothstep(p[2] - 6, p[2], d));
  }
  for (const zn of ZONES) {
    const d = Math.hypot(x - zn.x, z - zn.z);
    if (d < zn.r + zn.blend) best = Math.max(best, 1 - smoothstep(zn.r * 0.95, zn.r + zn.blend * 0.5, d));
  }
  for (const c of EXTRA_TRAILS) {
    const d = distToSegment(x, z, c.from, c.to);
    best = Math.max(best, 1 - smoothstep(c.width - 4, c.width, d));
  }
  const edge = WORLD_HALF_SIZE - 10;
  if (Math.abs(x) > edge || Math.abs(z) > edge) return 0;
  return best;
}

/** Base ground level and noise per region. */
function regionHeight(id: RegionId, x: number, z: number): number {
  switch (id) {
    case 'forest':
      return 3.6 + fbm(x * 0.02, z * 0.02, 4) * 4.2 + fbm(x * 0.08, z * 0.08, 2) * 0.6;
    case 'plains': {
      const rolling = fbm(x * 0.012 + 40, z * 0.012, 4) * 6;
      // flatten village plateau
      const dv = Math.hypot(x - 0, z - 20);
      const flat = smoothstep(30, 55, dv);
      return 2 + rolling * flat + 1.2 * (1 - flat);
    }
    case 'valley': {
      const n = fbm(x * 0.025 + 7, z * 0.025, 4);
      return -1 + n * 6 + Math.abs(fbm(x * 0.06, z * 0.06, 2)) * 2;
    }
    case 'swamp':
      return 0.6 + fbm(x * 0.03 - 9, z * 0.03, 3) * 2.2;
    case 'castle': {
      const d = Math.hypot(x - REGIONS.castle.center[0], z - REGIONS.castle.center[1]);
      return 16 + fbm(x * 0.02, z * 0.02, 3) * 2 * smoothstep(40, 90, d);
    }
  }
}

function baseHeight(x: number, z: number): number {
  let wsum = 0;
  let hsum = 0;
  for (const r of REGION_LIST) {
    const d = Math.hypot(x - r.center[0], z - r.center[1]);
    const w = Math.exp(-((d / (r.radius * 0.75)) ** 2) * 2.2) + 1e-6;
    wsum += w;
    hsum += w * regionHeight(r.id, x, z);
  }
  let h = hsum / wsum;
  // Smooth corridors so paths are walkable.
  for (const c of CORRIDORS) {
    const d = distToSegment(x, z, c.from, c.to);
    const k = 1 - smoothstep(c.width * 0.4, c.width * 1.6, d);
    if (k > 0) {
      const flatNoise = fbm(x * 0.05, z * 0.05, 2) * 0.3;
      h = h * (1 - k * 0.35) + (h + flatNoise) * k * 0.35;
    }
  }
  return h;
}

/** Ground height (metres) at world XZ, before platforms. */
export function terrainHeight(x: number, z: number): number {
  let h = baseHeight(x, z);
  // Flatten POI zones.
  for (const zn of ZONES) {
    const d = Math.hypot(x - zn.x, z - zn.z);
    if (d > zn.r + zn.blend) continue;
    if (zn.t === undefined) zn.t = zn.h ?? Math.max(baseHeight(zn.x, zn.z), zn.minH ?? -Infinity);
    const k = 1 - smoothstep(zn.r, zn.r + zn.blend, d);
    h += (zn.t - h) * k;
  }
  // Keep trails above the water table (forest/valley) so main routes never flood.
  {
    const wl = waterLevel(x, z);
    if (wl > -100) {
      for (const p of PATHS) {
        const d = distToPolylineBox(x, z, p.pts, p.width * 0.5 + 6);
        if (d < p.width * 0.5 + 6) {
          const floor = wl + 0.4;
          if (h < floor) h += (floor - h) * (1 - smoothstep(p.width * 0.5, p.width * 0.5 + 6, d));
        }
      }
    }
  }
  // Rock ridges sealing the boss approaches (gap = door opening).
  for (const rd of RIDGES) {
    const k = 1 - smoothstep(2.5, 7.5, Math.abs(x - rd.x));
    if (k > 0 && Math.abs(z - rd.gapZ) < 160) {
      const gap = 1 - smoothstep(rd.gapHalf, rd.gapHalf + 6, Math.abs(z - rd.gapZ));
      const edge = 1 - smoothstep(110, 150, Math.abs(z - rd.gapZ));
      h += k * (1 - gap) * (20 + fbm(x * 0.08, z * 0.08, 2) * 6 + 6 * Math.sin(z * 0.11 + rd.x)) * (0.5 + 0.5 * edge) + 0;
    }
  }
  // Forest streams carve shallow riverbeds (water plane sits at 0.6).
  for (const st of STREAMS) {
    const d = distToPolylineBox(x, z, st.pts, 9);
    if (d < 9) {
      const bed = 0.05 + (d / 9) * 0.25;
      const bank = bed + smoothstep(1.6, 7.5, d) * Math.max(0, h - bed);
      h = Math.min(h, bank);
    }
  }
  // Mountains outside the playable area: craggy, growing taller further out.
  const mask = playableMask(x, z);
  if (mask < 1) {
    let far = Infinity;
    for (const r of REGION_LIST) far = Math.min(far, Math.hypot(x - r.center[0], z - r.center[1]) - r.radius);
    const ridge = 1 - Math.abs(fbm(x * 0.02 + 100, z * 0.02 - 30, 4));
    const m = 20 + fbm(x * 0.03 + 100, z * 0.03, 4) * 14 + ridge * ridge * 22 + clamp(far, 0, 220) * 0.14;
    h += (1 - mask) * m;
  }
  return h;
}

/** Which region a point belongs to (nearest centre weighted by radius). */
export function regionAt(x: number, z: number): RegionId {
  let best: RegionId = 'plains';
  let bestScore = Infinity;
  for (const r of REGION_LIST) {
    const s = Math.hypot(x - r.center[0], z - r.center[1]) / r.radius;
    if (s < bestScore) {
      bestScore = s;
      best = r.id;
    }
  }
  return best;
}

/** Water surface height at XZ, or -Infinity if there is no water. */
export function waterLevel(x: number, z: number): number {
  const reg = regionAt(x, z);
  if (reg === 'swamp') return 0.15;
  if (reg === 'valley') return -1.6;
  if (reg === 'forest') return 0.6;
  return -Infinity;
}

export function isWalkable(x: number, z: number): boolean {
  return playableMask(x, z) > 0.35;
}
