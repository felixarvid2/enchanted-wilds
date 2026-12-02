import { REGIONS, WORLD_HALF_SIZE, type RegionId } from '../core/types';
import { fbm, smoothstep, clamp } from '../core/noise';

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
  const edge = WORLD_HALF_SIZE - 10;
  if (Math.abs(x) > edge || Math.abs(z) > edge) return 0;
  return best;
}

/** Base ground level and noise per region. */
function regionHeight(id: RegionId, x: number, z: number): number {
  switch (id) {
    case 'forest':
      return 2 + fbm(x * 0.02, z * 0.02, 4) * 5 + fbm(x * 0.08, z * 0.08, 2) * 0.6;
    case 'plains': {
      const rolling = fbm(x * 0.012 + 40, z * 0.012, 4) * 6;
      // flatten village plateau
      const dv = Math.hypot(x - 0, z - 20);
      const flat = smoothstep(30, 55, dv);
      return 2 + rolling * flat + 1.2 * (1 - flat);
    }
    case 'valley': {
      const n = fbm(x * 0.025 + 7, z * 0.025, 4);
      return -2 + n * 6 + Math.abs(fbm(x * 0.06, z * 0.06, 2)) * 2;
    }
    case 'swamp':
      return 0.2 + fbm(x * 0.03 - 9, z * 0.03, 3) * 2.2;
    case 'castle': {
      const d = Math.hypot(x - REGIONS.castle.center[0], z - REGIONS.castle.center[1]);
      return 16 + fbm(x * 0.02, z * 0.02, 3) * 2 * smoothstep(40, 90, d);
    }
  }
}

/** Ground height (metres) at world XZ, before platforms. */
export function terrainHeight(x: number, z: number): number {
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
  // Mountains outside the playable area.
  const mask = playableMask(x, z);
  const mountain = (1 - mask) * (22 + fbm(x * 0.03 + 100, z * 0.03, 4) * 18);
  return h + mountain;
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
