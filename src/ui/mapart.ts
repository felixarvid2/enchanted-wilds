import { REGIONS, WORLD_HALF_SIZE } from '../core/types';
import type { Physics } from '../world/Physics';
import { regionAt, waterLevel } from '../world/Terrain';

/** Shaded-relief terrain renders used by the minimap and the world map. */
const cache = new Map<string, HTMLCanvasElement>();

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function terrainCanvas(physics: Physics, style: 'mini' | 'parchment'): HTMLCanvasElement {
  const hit = cache.get(style);
  if (hit) return hit;
  const S = physics.size;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const H = physics.heights;
  const M = physics.mask;
  const regionRgb: Record<string, [number, number, number]> = {};
  for (const r of Object.values(REGIONS)) regionRgb[r.id] = hexToRgb(r.color);
  const parch: [number, number, number] = [226, 196, 140];
  const pm = style === 'parchment' ? 0.32 : 0.0;
  for (let j = 0; j < S; j++) {
    const z = -WORLD_HALF_SIZE + j * physics.res;
    for (let i = 0; i < S; i++) {
      const x = -WORLD_HALF_SIZE + i * physics.res;
      const k = j * S + i;
      const mask = M[k];
      const o = k * 4;
      if (mask < 0.12) {
        d[o + 3] = 0;
        continue;
      }
      const h = H[k];
      const hx = H[j * S + Math.min(S - 1, i + 1)] - H[j * S + Math.max(0, i - 1)];
      const hz = H[Math.min(S - 1, j + 1) * S + i] - H[Math.max(0, j - 1) * S + i];
      let light = 1 - hx * 0.05 - hz * 0.07; // light from the north-west
      light = Math.max(0.55, Math.min(1.35, light)) * (0.88 + Math.min(1, Math.max(0, h / 30)) * 0.22);
      const reg = regionAt(x, z);
      let [r, g, b] = regionRgb[reg];
      // keep region tint, but desaturate slightly towards an earthy tone
      r = r * 0.8 + 70 * 0.2;
      g = g * 0.8 + 80 * 0.2;
      b = b * 0.8 + 60 * 0.2;
      const wl = waterLevel(x, z);
      if (h < wl) {
        const depth = Math.min(1, (wl - h) / 2.5);
        r = 70 - depth * 30;
        g = 150 - depth * 40;
        b = 205 - depth * 30;
        light = 0.95 + (1 - depth) * 0.1;
      }
      r = (r * (1 - pm) + parch[0] * pm) * light;
      g = (g * (1 - pm) + parch[1] * pm) * light;
      b = (b * (1 - pm) + parch[2] * pm) * light;
      d[o] = r > 255 ? 255 : r;
      d[o + 1] = g > 255 ? 255 : g;
      d[o + 2] = b > 255 ? 255 : b;
      d[o + 3] = mask > 0.5 ? 255 : Math.round(((mask - 0.12) / 0.38) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  cache.set(style, cv);
  return cv;
}

/** Convert world XZ to terrain-canvas pixel coords. */
export function worldToTex(x: number, z: number, physics: Physics): [number, number] {
  return [(x + WORLD_HALF_SIZE) / physics.res, (z + WORLD_HALF_SIZE) / physics.res];
}
