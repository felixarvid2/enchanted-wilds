/**
 * Pure layout data shared by Terrain (riverbeds), TerrainMesh (path colouring) and the region
 * scenery (placement exclusion). No imports from Terrain to avoid cycles.
 */

export type Pt = [number, number];

export function distToSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const l2 = abx * abx + abz * abz;
  let t = l2 > 0 ? ((px - ax) * abx + (pz - az) * abz) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

export function distToPolyline(x: number, z: number, pts: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSeg(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < best) best = d;
  }
  return best;
}

/** Catmull-Rom smoothing of control points into a dense polyline. */
export function smoothPath(ctrl: Pt[], sub = 8): Pt[] {
  const out: Pt[] = [];
  const n = ctrl.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)];
    const p1 = ctrl[i];
    const p2 = ctrl[i + 1];
    const p3 = ctrl[Math.min(n - 1, i + 2)];
    for (let s = 0; s < sub; s++) {
      const t = s / sub;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(ctrl[n - 1]);
  return out;
}

export interface PathDef {
  pts: Pt[];
  /** Full width in metres. */
  width: number;
  kind: 'dirt' | 'cobble' | 'mud';
}

const P = (ctrl: Pt[], width: number, kind: PathDef['kind'] = 'dirt'): PathDef => ({ pts: smoothPath(ctrl), width, kind });

export const PATHS: PathDef[] = [
  // ---- forest
  P([[0, 345], [0, 330], [-6, 305], [4, 275], [-8, 245], [0, 220], [0, 200], [0, 180], [0, 150], [0, 128]], 5),
  P([[-6, 305], [-30, 288], [-42, 272], [-55, 258]], 3.6),
  P([[4, 275], [20, 272], [34, 266], [42, 262]], 3.6),
  P([[-8, 245], [-28, 250], [-45, 256]], 3),
  P([[4, 275], [30, 285], [52, 288]], 3),
  // ---- plains (corridors continue to the village)
  P([[0, 128], [0, 100], [0, 70], [0, 45]], 6, 'dirt'),
  P([[0, -5], [0, -40], [0, -80], [0, -130], [0, -150]], 6),
  P([[18, 15], [50, 10], [90, 5], [140, -1]], 6),
  P([[-18, 15], [-50, 10], [-90, 5], [-140, -1]], 6),
  P([[18, 38], [40, 56], [60, 68]], 4),
  P([[-18, 8], [-40, -10], [-58, -28], [-70, -45]], 4),
  P([[40, -8], [60, -30], [78, -42], [92, -55]], 2.4),
  // ---- valley
  P([[140, -1], [178, 6], [215, -10], [250, -10], [270, -10], [300, -10], [330, -10], [358, -10]], 6),
  P([[270, -10], [280, 25], [290, 50], [297, 70]], 3.4),
  P([[250, -10], [240, -35], [232, -58]], 3),
  P([[270, -10], [296, 20], [305, 42]], 3),
  P([[300, -10], [310, -35], [318, -52]], 3),
  P([[215, -10], [210, -35], [205, -60]], 2.6),
  // ---- swamp (dark mud) - the boardwalk network follows these
  P([[-140, -1], [-165, 4], [-180, 10], [-205, 2], [-232, -4], [-260, -10], [-300, -10], [-332, -10], [-358, -10]], 5, 'mud'),
  P([[-232, -4], [-240, 25], [-248, 58]], 3.4, 'mud'),
  P([[-232, -4], [-224, -35], [-222, -70]], 3.4, 'mud'),
  P([[-300, -10], [-308, -35], [-312, -58]], 3.4, 'mud'),
  P([[-300, -10], [-302, 20], [-305, 55]], 3.4, 'mud'),
  // ---- castle (cobble)
  P([[0, -150], [0, -175], [0, -200], [0, -215], [0, -245], [0, -275], [0, -310]], 9, 'cobble'),
  P([[0, -215], [-30, -232], [-55, -245]], 4, 'cobble'),
  P([[0, -215], [30, -225], [58, -228]], 4, 'cobble'),
];

/** Dense stream polylines in the forest (also carved into the terrain). */
export const STREAMS: { pts: Pt[]; width: number }[] = [
  { pts: smoothPath([[-130, 168], [-100, 166], [-70, 160], [-40, 153], [-10, 150], [15, 152], [50, 148], [90, 158], [120, 170], [150, 178]]), width: 5 },
  { pts: smoothPath([[125, 335], [108, 305], [94, 275], [96, 240], [101, 205], [100, 180], [92, 160]]), width: 4 },
  { pts: smoothPath([[-135, 296], [-114, 268], [-104, 236], [-102, 202], [-92, 178], [-72, 161]]), width: 4 },
];

/** Distance from (x,z) to the nearest road/trail edge (negative = on the path). */
export function pathClearance(x: number, z: number): number {
  let best = Infinity;
  for (const p of PATHS) {
    const d = distToPolyline(x, z, p.pts) - p.width * 0.5;
    if (d < best) best = d;
  }
  return best;
}

export function streamClearance(x: number, z: number): number {
  let best = Infinity;
  for (const s of STREAMS) {
    const d = distToPolyline(x, z, s.pts) - s.width * 0.5;
    if (d < best) best = d;
  }
  return best;
}

// ------------------------------------------------------------------ blockers (placement exclusion)
interface Blocker {
  x: number;
  z: number;
  r: number;
}
const blockers: Blocker[] = [];
const bgrid = new Map<number, Blocker[]>();
const BCELL = 32;
const bkey = (i: number, j: number) => (i + 500) * 2048 + (j + 500);

/** Register a circular area scenery scatter must keep clear of. */
export function addBlocker(x: number, z: number, r: number): void {
  const b = { x, z, r };
  blockers.push(b);
  for (let i = Math.floor((x - r) / BCELL); i <= Math.floor((x + r) / BCELL); i++)
    for (let j = Math.floor((z - r) / BCELL); j <= Math.floor((z + r) / BCELL); j++) {
      const k = bkey(i, j);
      let l = bgrid.get(k);
      if (!l) bgrid.set(k, (l = []));
      l.push(b);
    }
}

export function blocked(x: number, z: number, margin = 0): boolean {
  const l = bgrid.get(bkey(Math.floor(x / BCELL), Math.floor(z / BCELL)));
  if (!l) return false;
  for (const b of l) if (Math.hypot(x - b.x, z - b.z) < b.r + margin) return true;
  return false;
}

export function clearBlockers(): void {
  blockers.length = 0;
  bgrid.clear();
}
