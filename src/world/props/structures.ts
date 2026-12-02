import * as THREE from 'three';
import { Builder, TAU, cached, hash2 } from '../regions/common';

/**
 * Library of fantasy structure geometries (local space, ground at y=0, forward +Z).
 * Cached; place via StaticBatch.add / addGround. Parts that glow use Builder.glowNext
 * and so need the 'glow' batch key (those are returned in separate *Glow geometries).
 */
type V3 = [number, number, number];
const V = (x: number, y: number, z: number): V3 => [x, y, z];

export const STONE: [string, string] = ['#7d7a86', '#b4b0bc'];
export const STONE_DARK: [string, string] = ['#56535f', '#8a8694'];
export const MOSS: [string, string] = ['#3d6a3a', '#7ab04a'];
export const WOOD: [string, string] = ['#5a3e28', '#8a6842'];
export const WOOD_DARK: [string, string] = ['#3e2a1c', '#5e4430'];

/** Gable roof prism (triangle in XY extruded along Z), centred in Z. */
export function gable(B: Builder, w: number, h: number, d: number, col: string | [string, string], p: V3 = [0, 0, 0], r: V3 = [0, 0, 0]): Builder {
  const sh = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  return B.add(g, col, p, r);
}

/** Two sloped roof slabs (overhanging) over a w (X) x d (Z) footprint. */
export function gableRoof(B: Builder, w: number, d: number, rise: number, thick: number, col: string | [string, string], p: V3 = [0, 0, 0], overhang = 0.5): Builder {
  const half = w / 2 + overhang;
  const len = Math.hypot(half, rise);
  const ang = Math.atan2(rise, half);
  for (const s of [-1, 1]) {
    B.box(len, thick, d + overhang * 2, col, V(p[0] + (s * half) / 2 - Math.sin(ang) * thick * 0.0, p[1] + rise / 2, p[2]), [0, 0, s * -ang]);
  }
  return B;
}

export function column(h = 5, r = 0.55, broken = 0, seed = 1, stone = STONE): THREE.BufferGeometry {
  return cached(`col${h}_${r}_${broken}_${seed}`, () => {
    const B = new Builder(seed);
    B.box(r * 2.9, 0.4, r * 2.9, STONE_DARK, V(0, 0, 0));
    const hh = broken > 0 ? h * (0.45 + hash2(seed, 2) * 0.35) : h;
    B.cyl(r * 0.85, r, hh, 8, stone, V(0, 0.4, 0));
    if (broken > 0) {
      B.box(r * 1.1, 0.5, r * 0.9, stone, V(r * 1.4, 0, r * 0.7), [0, 0.6, 0.1]);
      B.box(r * 0.7, 0.35, r * 0.7, stone, V(-r * 1.3, 0, -r * 1.2), [0.2, 0.3, 0]);
      B.cyl(r * 0.5, r * 0.7, hh * 0.4, 8, stone, V(r * 2.2, 0, -r * 0.3), [0, 0, Math.PI / 2 - 0.1]);
    } else {
      B.box(r * 2.5, 0.35, r * 2.5, STONE_DARK, V(0, hh + 0.4, 0));
      B.box(r * 2.0, 0.3, r * 2.0, stone, V(0, hh + 0.75, 0));
    }
    // moss cap
    B.blob(r * 0.9, MOSS, V(0.1, 0.5, 0.1), V(1.1, 0.35, 1.1), 0.2, 1, seed);
    return B.build();
  });
}

/** Ruined stone archway: pillars + (maybe broken) lintel arc. Opening is along X, facing +Z. */
export function archway(width = 7, h = 6, broken = false, seed = 2): THREE.BufferGeometry {
  return cached(`arch${width}_${h}_${broken}_${seed}`, () => {
    const B = new Builder(seed);
    const hw = width / 2;
    for (const s of [-1, 1]) {
      B.box(1.8, 0.5, 1.8, STONE_DARK, V(s * hw, 0, 0));
      B.box(1.3, h, 1.3, STONE, V(s * hw, 0.5, 0));
      B.box(1.7, 0.45, 1.7, STONE_DARK, V(s * hw, h + 0.5, 0));
    }
    // arc made of wedge blocks
    const n = 11;
    for (let i = 0; i < n; i++) {
      if (broken && i > 6 && i < 9) continue;
      const a = (i / (n - 1)) * Math.PI;
      const cx = Math.cos(Math.PI - a) * hw;
      const cy = h + 1 + Math.sin(a) * hw * 0.55;
      B.box(1.0, 1.1, 1.4, i % 2 ? STONE : STONE_DARK, V(cx, cy - 0.5, 0), [0, 0, (Math.PI - a) - Math.PI / 2 + 0.0]);
    }
    B.blob(1.0, MOSS, V(-hw, h + 1, 0.2), V(1.2, 0.4, 1), 0.3, 1, seed);
    B.blob(0.8, MOSS, V(hw * 0.4, h + 1.8, 0.2), V(1.2, 0.35, 1), 0.3, 1, seed + 1);
    return B.build();
  });
}

/** Low irregular ruin wall of given length along X. */
export function ruinWall(len = 8, h = 2.4, seed = 3): THREE.BufferGeometry {
  return cached(`rwall${len}_${h}_${seed}`, () => {
    const B = new Builder(seed);
    const n = Math.ceil(len / 1.2);
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * (len / n);
      const hh = h * (0.35 + hash2(seed, i) * 0.65);
      B.box(len / n + 0.05, hh, 0.9 + hash2(seed, i + 7) * 0.2, i % 2 ? STONE : STONE_DARK, V(x, 0, 0), [0, hash2(seed, i + 3) * 0.1, 0]);
      if (hash2(seed, i + 11) > 0.55) B.blob(0.5, MOSS, V(x, hh, 0), V(1.4, 0.4, 1), 0.3, 1, i);
    }
    return B.build();
  });
}

export function tent(c1 = '#8a5a3a', c2 = '#c9a070', r = 2.2): THREE.BufferGeometry {
  return cached(`tent${c1}${c2}${r}`, () => {
    const B = new Builder(6);
    B.cone(r, r * 1.5, 6, [c1, c2], V(0, 0, 0), [0, 0.2, 0]);
    B.cone(r * 0.5, r * 0.5, 5, '#6a3a22', V(0, r * 1.45, 0));
    B.box(r * 0.55, r * 0.95, 0.12, '#2a1810', V(0, 0, r * 0.82));
    // poles
    B.cyl(0.07, 0.07, r * 2.1, 4, WOOD, V(0, r * 1.4, 0));
    return B.build();
  });
}

export function palisade(len = 4, h = 3.2, seed = 4): THREE.BufferGeometry {
  return cached(`pal${len}_${h}_${seed}`, () => {
    const B = new Builder(seed);
    const n = Math.round(len / 0.45);
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * (len / n);
      const hh = h * (0.8 + hash2(seed, i) * 0.4);
      B.cyl(0.2, 0.22, hh, 6, WOOD_DARK, V(x, 0, hash2(seed, i + 9) * 0.1 - 0.05), [0, 0, (hash2(seed, i + 2) - 0.5) * 0.08]);
      B.cone(0.2, 0.55, 6, WOOD, V(x, hh, 0));
    }
    B.box(len, 0.14, 0.14, '#3a2a1c', V(0, h * 0.35, 0.22));
    B.box(len, 0.14, 0.14, '#3a2a1c', V(0, h * 0.7, 0.22));
    return B.build();
  });
}

export function crate(s = 1): THREE.BufferGeometry {
  return cached(`crate${s}`, () => {
    const B = new Builder(8);
    B.box(0.9 * s, 0.9 * s, 0.9 * s, ['#6a4a2e', '#9a7648'], V(0, 0, 0));
    for (const y of [0.05, 0.75]) B.box(0.96 * s, 0.1 * s, 0.96 * s, '#4a3220', V(0, y * s, 0));
    return B.build();
  });
}

export function barrel(): THREE.BufferGeometry {
  return cached('barrel', () => {
    const B = new Builder(9);
    B.cyl(0.42, 0.36, 0.95, 8, ['#6a4a2e', '#8a6a44']);
    B.cyl(0.44, 0.44, 0.07, 8, '#3a3a40', V(0, 0.2, 0));
    B.cyl(0.44, 0.44, 0.07, 8, '#3a3a40', V(0, 0.7, 0));
    return B.build();
  });
}

export function sack(): THREE.BufferGeometry {
  return cached('sack', () => new Builder(10).blob(0.4, ['#a89060', '#d8c090'], V(0, 0.32, 0), V(1, 1.1, 1), 0.15, 1, 3).build());
}

/** Campfire / bonfire base (stones + logs). Flames added separately. */
export function fireBase(r = 0.8): THREE.BufferGeometry {
  return cached(`fire${r}`, () => {
    const B = new Builder(11);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      B.blob(0.22, STONE_DARK, V(Math.cos(a) * r, 0.1, Math.sin(a) * r), V(1, 0.7, 1), 0.3, 0, i);
    }
    for (let i = 0; i < 4; i++) B.cyl(0.08, 0.1, 1.2, 5, '#3a2616', V(0, 0.15, 0), [Math.PI / 2 - 0.35, (i / 4) * TAU, 0]);
    B.cyl(r * 0.7, r * 0.7, 0.08, 8, '#241a14', V(0, 0.02, 0));
    return B.build();
  });
}

/** Stone lantern / iron post lamp. Glow part separate. */
export function lampPost(h = 3.2): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const solid = cached(`lampS${h}`, () => {
    const B = new Builder(12);
    B.cyl(0.07, 0.1, h, 6, ['#2a2a30', '#4a4a54']);
    B.cyl(0.2, 0.25, 0.2, 6, '#2a2a30');
    B.box(0.4, 0.06, 0.4, '#2a2a30', V(0, h + 0.5, 0));
    B.cone(0.3, 0.3, 4, '#2a2a30', V(0, h + 0.55, 0), [0, 0.785, 0]);
    B.box(0.05, 0.5, 0.05, '#2a2a30', V(-0.17, h, -0.17));
    B.box(0.05, 0.5, 0.05, '#2a2a30', V(0.17, h, 0.17));
    return B.build();
  });
  const glow = cached(`lampG${h}`, () => {
    const B = new Builder(13);
    B.glowNext = 1.4;
    B.box(0.28, 0.45, 0.28, ['#ffb040', '#fff0a0'], V(0, h + 0.03, 0));
    return B.build();
  });
  return { solid, glow };
}

/** Plank bridge along Z (length) with railings. */
export function plankBridge(len = 14, width = 4.4, deckY = 0): THREE.BufferGeometry {
  return cached(`bridge${len}_${width}_${deckY}`, () => {
    const B = new Builder(14);
    const n = Math.round(len / 0.55);
    for (let i = 0; i < n; i++) {
      const z = -len / 2 + (i + 0.5) * (len / n);
      B.box(width, 0.14, len / n - 0.05, i % 2 ? WOOD : ['#6a4a2e', '#957040'], V(0, deckY - 0.14, z));
    }
    for (const s of [-1, 1]) {
      B.box(0.2, 0.22, len, WOOD_DARK, V(s * (width / 2 - 0.1), deckY - 0.45, 0));
      for (let i = 0; i <= 6; i++) {
        const z = -len / 2 + (i / 6) * len;
        B.box(0.18, 1.0, 0.18, WOOD_DARK, V(s * (width / 2), deckY - 0.1, z));
      }
      B.box(0.14, 0.14, len, WOOD, V(s * (width / 2), deckY + 0.85, 0));
    }
    return B.build();
  });
}

/** Wooden signpost. */
export function signpost(): THREE.BufferGeometry {
  return cached('sign', () => {
    const B = new Builder(15);
    B.cyl(0.1, 0.12, 2.2, 5, WOOD_DARK);
    B.box(1.0, 0.3, 0.08, WOOD, V(0.35, 1.6, 0.1), [0, 0, 0.05]);
    B.box(0.9, 0.3, 0.08, WOOD, V(-0.3, 1.15, -0.1), [0, 0, -0.06]);
    return B.build();
  });
}

/** Banner pole with cloth (use 'cloth' batch for cloth, 'solid' for pole). */
export function bannerPole(h = 4.5): THREE.BufferGeometry {
  return cached(`bpole${h}`, () => {
    const B = new Builder(16);
    B.cyl(0.07, 0.09, h, 6, '#3a2a1c');
    B.sphere(0.14, 0, '#d8b040', V(0, h + 0.1, 0));
    B.box(1.1, 0.08, 0.08, '#3a2a1c', V(0.5, h - 0.2, 0));
    return B.build();
  });
}
export function bannerCloth(c1: string, c2: string, w = 1.0, l = 2.2, h = 4.5): THREE.BufferGeometry {
  return cached(`bcloth${c1}${c2}${w}${l}${h}`, () => {
    const B = new Builder(17);
    B.jitter = 0.03;
    const g = new THREE.PlaneGeometry(w, l, 1, 4);
    // swallow-tail bottom
    B.add(g, [c1, c2], V(0.5, h - 0.25 - l / 2, 0.02), [0, 0, 0]);
    B.cone(w * 0.28, 0.5, 3, '#d8b040', V(0.5, h - 0.25 - l - 0.3, 0.03), [Math.PI, 0, 0]);
    return B.build();
  });
}

/** Mossy boulder (for alcoves, walls). */
export function boulder(r = 2, seed = 1): THREE.BufferGeometry {
  return cached(`boul${r}_${seed}`, () => new Builder(seed).blob(r, ['#5a5850', '#8f8c80'], V(0, r * 0.45, 0), V(1.15, 0.85, 1), 0.28, 1, seed, true).blob(r * 0.6, MOSS, V(0, r * 0.95, 0), V(1.1, 0.4, 1.1), 0.25, 1, seed + 5).build());
}

export function cottage(wallCol: string, roofCol: [string, string], w = 5.4, d = 4.6, seed = 1, thatch = false, floors = 1): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const key = `cot${wallCol}${roofCol[0]}${w}${d}${seed}${thatch}${floors}`;
  const solid = cached(key + 's', () => {
    const B = new Builder(seed);
    const wh = 2.5 * floors;
    B.box(w + 0.2, 1.6, d + 0.2, STONE_DARK, V(0, -1.3, 0)); // plinth reaching below slopes
    B.box(w + 0.2, 0.5, d + 0.2, STONE_DARK, V(0, -0.2, 0));
    B.box(w, wh, d, [wallCol, wallCol], V(0, 0.3, 0));
    // timber frame
    const frame = WOOD_DARK;
    for (const sx of [-1, 0, 1]) B.box(0.18, wh, d + 0.1, frame, V(sx * (w / 2 - 0.09), 0.3, 0));
    for (const sz of [-1, 1]) B.box(w + 0.1, 0.18, 0.1, frame, V(0, 0.3 + wh * 0.5, sz * (d / 2 + 0.02)));
    for (const sz of [-1, 1]) B.box(w + 0.1, 0.2, 0.1, frame, V(0, 0.3 + wh - 0.1, sz * (d / 2 + 0.02)));
    if (floors > 1) B.box(w + 0.15, 0.16, d + 0.15, frame, V(0, 0.3 + wh / 2, 0));
    // door
    B.box(1.0, 1.9, 0.12, '#4a2e1a', V(0, 0.3, d / 2 + 0.03));
    B.box(1.3, 0.14, 0.2, frame, V(0, 2.2, d / 2 + 0.05));
    // roof
    const rise = w * 0.42;
    const rt = thatch ? 0.5 : 0.2;
    gableRoof(B, w, d, rise, rt, roofCol, V(0, 0.3 + wh, 0), 0.5);
    gable(B, w, rise, d - 0.05, [wallCol, wallCol], V(0, 0.3 + wh, 0));
    B.cyl(0.14, 0.14, d + 1.1, 5, thatch ? '#a07a34' : '#5a3a2a', V(0, 0.3 + wh + rise + 0.05, -d / 2 - 0.55), [Math.PI / 2, 0, 0]);
    // chimney
    B.box(0.7, rise + wh * 0.6, 0.7, STONE, V(w * 0.28, 0.3 + wh * 0.4, -d * 0.2));
    B.box(0.9, 0.2, 0.9, STONE_DARK, V(w * 0.28, 0.3 + wh * 0.4 + rise + wh * 0.6, -d * 0.2));
    // flower box
    B.box(1.0, 0.25, 0.3, WOOD, V(w * 0.3, 0.3 + 1.0, d / 2 + 0.18));
    B.blob(0.28, ['#2f8a3c', '#e8508a'], V(w * 0.3 - 0.25, 1.65, d / 2 + 0.2), V(1, 0.7, 1), 0.3, 0, 1);
    B.blob(0.28, ['#2f8a3c', '#ffd040'], V(w * 0.3 + 0.25, 1.65, d / 2 + 0.2), V(1, 0.7, 1), 0.3, 0, 2);
    return B.build();
  });
  const glow = cached(key + 'g', () => {
    const B = new Builder(seed + 1);
    B.glowNext = 1.1;
    const gl: [string, string] = ['#ffb347', '#ffe8a0'];
    for (const s of [-1, 1]) B.box(0.8, 0.8, 0.1, gl, V(s * w * 0.28, 1.2, d / 2 + 0.04));
    B.box(0.1, 0.8, 0.8, gl, V(w / 2 + 0.02, 1.2, 0));
    B.box(0.1, 0.8, 0.8, gl, V(-w / 2 - 0.02, 1.2, 0));
    if (floors > 1) for (const s of [-1, 1]) B.box(0.7, 0.7, 0.1, gl, V(s * w * 0.28, 3.7, d / 2 + 0.04));
    return B.build();
  });
  return { solid, glow };
}

export function well(): THREE.BufferGeometry {
  return cached('well', () => {
    const B = new Builder(21);
    B.cyl(1.25, 1.35, 1.0, 10, STONE);
    B.cyl(0.95, 0.95, 0.05, 10, '#1a3a5a', V(0, 0.85, 0));
    for (const s of [-1, 1]) B.box(0.18, 2.6, 0.18, WOOD_DARK, V(s * 1.1, 0.9, 0));
    gableRoof(B, 2.4, 1.6, 0.9, 0.14, ['#7a3a2a', '#b8603a'], V(0, 3.4, 0), 0.25);
    B.cyl(0.07, 0.07, 2.2, 5, WOOD, V(0, 2.7, 0), [0, 0, Math.PI / 2]);
    B.cyl(0.18, 0.18, 0.4, 6, WOOD, V(0, 1.3, 0));
    return B.build();
  });
}

export function marketStall(c1 = '#c83a3a', c2 = '#f4ecd8', seed = 1): THREE.BufferGeometry {
  return cached(`stall${c1}${c2}${seed}`, () => {
    const B = new Builder(seed);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.cyl(0.07, 0.09, 2.5, 5, WOOD_DARK, V(sx * 1.3, 0, sz * 0.9));
    B.box(2.8, 0.9, 1.1, WOOD, V(0, 0, 0.45));
    B.box(3.0, 0.1, 1.3, WOOD_DARK, V(0, 0.9, 0.45));
    // striped awning, sloped
    for (let i = 0; i < 6; i++) {
      B.box(0.5, 0.06, 2.4, i % 2 ? c1 : c2, V(-1.25 + i * 0.5, 2.5 - 0.0, 0), [0.28, 0, 0]);
    }
    // goods
    for (let i = 0; i < 5; i++) B.blob(0.18, ['#9a2a20', '#e8503a'].map((c, k) => (seed % 2 ? ['#3a8a30', '#9ae050'][k] : c)) as [string, string], V(-0.9 + i * 0.45, 1.1, 0.5), 1, 0.1, 0, i);
    B.box(0.5, 0.35, 0.4, '#8a6a44', V(1.1, 0.9, 0.2));
    return B.build();
  });
}

export function windmillTower(): THREE.BufferGeometry {
  return cached('mill', () => {
    const B = new Builder(31);
    B.cyl(3.5, 3.9, 0.7, 10, STONE_DARK);
    B.cyl(2.2, 3.4, 9.5, 10, ['#e8dcc0', '#f6eed6'], V(0, 0.7, 0));
    // timber bands
    for (const y of [3, 6, 9]) B.cyl(2.9 - y * 0.08, 3.05 - y * 0.08, 0.2, 10, WOOD_DARK, V(0, y, 0));
    B.cone(2.9, 3.2, 10, ['#8a3a2a', '#c8603a'], V(0, 10.1, 0));
    B.box(1.2, 2.2, 0.3, '#4a2e1a', V(0, 0.7, 3.3));
    B.box(1.0, 1.3, 0.2, '#4a2e1a', V(0, 5.5, 2.5));
    // hub
    B.cyl(0.35, 0.35, 1.4, 8, WOOD_DARK, V(0, 10.5, 2.9), [Math.PI / 2, 0, 0]);
    return B.build();
  });
}

export function windmillSails(): THREE.BufferGeometry {
  return cached('sails', () => {
    const B = new Builder(32);
    B.cyl(0.4, 0.4, 0.5, 8, WOOD_DARK, V(0, 0, 0), [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      const rot: V3 = [0, 0, a];
      B.box(0.28, 8.8, 0.18, WOOD, V(0, 0, 0), rot);
      // lattice sail
      const cx = Math.sin(-a) * 0, cy = 0;
      void cx; void cy;
      const g = new THREE.PlaneGeometry(1.6, 6.0);
      const m = new THREE.Matrix4().makeRotationZ(a);
      g.applyMatrix4(m.multiply(new THREE.Matrix4().makeTranslation(1.0, 4.4, 0.0)));
      B.add(g, ['#d8c8a0', '#f4ecd0']);
    }
    return B.build();
  });
}

/** Round stone tower with conical roof. */
export function roundTower(r = 3.4, h = 14, roofCol: [string, string] = ['#7a2a8a', '#d060c0'], seed = 5): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const key = `rt${r}_${h}_${roofCol[0]}_${seed}`;
  const solid = cached(key + 's', () => {
    const B = new Builder(seed);
    const col: [string, string] = ['#a49cb4', '#d6cfe0'];
    B.cyl(r * 1.15, r * 1.25, 1.2, 12, STONE_DARK);
    B.cyl(r * 0.95, r * 1.08, h, 12, col, V(0, 1.0, 0));
    B.cyl(r * 1.18, r * 1.18, 0.5, 12, STONE, V(0, h + 0.2, 0));
    // merlons
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      B.box(r * 0.5, 0.9, r * 0.35, STONE, V(Math.cos(a) * r * 1.12, h + 0.7, Math.sin(a) * r * 1.12), [0, -a + Math.PI / 2, 0]);
    }
    B.cyl(r * 0.8, r * 0.95, 2.2, 12, col, V(0, h + 0.7, 0));
    B.cone(r * 1.35, r * 3.2, 12, roofCol, V(0, h + 2.9, 0));
    B.cyl(0.07, 0.07, 2.4, 5, '#d8b040', V(0, h + 2.9 + r * 3.2 - 0.2, 0));
    B.sphere(0.2, 0, '#ffd860', V(0, h + 2.9 + r * 3.2 + 2.2, 0));
    // door arch
    B.box(1.5, 2.4, 0.3, '#3a2616', V(0, 0.8, r * 1.1));
    return B.build();
  });
  const glow = cached(key + 'g', () => {
    const B = new Builder(seed + 2);
    B.glowNext = 1.3;
    for (let k = 0; k < 3; k++) {
      const y = 3.5 + k * (h - 5) / 2.2;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + k * 0.7;
        B.box(0.45, 1.1, 0.12, ['#ffb347', '#ffe8a0'], V(Math.cos(a) * r * 1.02, y, Math.sin(a) * r * 1.02), [0, -a + Math.PI / 2, 0]);
      }
    }
    return B.build();
  });
  return { solid, glow };
}

/** Crenellated wall segment along X (length len), height h, thickness t. */
export function wallSegment(len: number, h = 9, t = 2.4, seed = 6): THREE.BufferGeometry {
  return cached(`wall${len}_${h}_${t}_${seed}`, () => {
    const B = new Builder(seed);
    const col: [string, string] = ['#9c94ac', '#cfc6dc'];
    B.box(len, h, t, col, V(0, -1.5, 0));
    B.box(len, 0.35, t + 0.5, STONE, V(0, h - 1.5, 0));
    const n = Math.max(2, Math.round(len / 1.8));
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * (len / n);
      B.box(len / n * 0.55, 1.0, t * 0.5, STONE, V(x, h - 1.15, t * 0.2));
    }
    // buttresses
    const nb = Math.max(1, Math.round(len / 9));
    for (let i = 0; i < nb; i++) B.box(1.0, h * 0.9, 0.7, STONE, V(-len / 2 + (i + 0.5) * (len / nb), -1.5, -t / 2 - 0.2));
    return B.build();
  });
}

export function brazierBowl(): THREE.BufferGeometry {
  return cached('brazier', () => {
    const B = new Builder(41);
    B.cyl(0.5, 0.6, 0.3, 8, STONE_DARK);
    B.cyl(0.14, 0.2, 1.1, 6, '#2a2a30', V(0, 0.3, 0));
    B.cyl(0.55, 0.3, 0.45, 8, '#2a2a34', V(0, 1.4, 0));
    B.cyl(0.52, 0.52, 0.06, 8, '#ffb040', V(0, 1.85, 0));
    for (let i = 0; i < 3; i++) B.cyl(0.04, 0.04, 1.1, 4, '#2a2a30', V(Math.cos(i * 2.1) * 0.2, 0.3, Math.sin(i * 2.1) * 0.2), [Math.cos(i * 2.1) * 0.25, 0, Math.sin(i * 2.1) * 0.25]);
    return B.build();
  });
}

export function hedge(len = 4, h = 1.5, seed = 1): THREE.BufferGeometry {
  return cached(`hedge${len}_${h}_${seed}`, () => {
    const B = new Builder(seed);
    const n = Math.max(1, Math.round(len / 1.1));
    for (let i = 0; i < n; i++) {
      const x = -len / 2 + (i + 0.5) * (len / n);
      B.blob(0.75, ['#1f5a32', '#4da050'], V(x, h * 0.5, 0), V(1.1, h / 1.5, 1.0), 0.18, 1, seed + i, true);
    }
    return B.build();
  });
}

export function topiary(kind: 'cone' | 'sphere' | 'spiral' = 'cone'): THREE.BufferGeometry {
  return cached(`top${kind}`, () => {
    const B = new Builder(51);
    B.cyl(0.9, 1.0, 0.5, 8, STONE);
    B.cyl(0.12, 0.16, 0.6, 5, '#4a3226', V(0, 0.5, 0));
    if (kind === 'cone') {
      B.cone(0.95, 1.5, 8, ['#1f5a32', '#4da050'], V(0, 0.9, 0), [0, 0, 0], true);
      B.cone(0.7, 1.2, 8, ['#1f5a32', '#58b058'], V(0, 2.1, 0), [0, 0, 0], true);
    } else if (kind === 'sphere') {
      B.sphere(0.95, 1, ['#1f5a32', '#58b058'], V(0, 1.7, 0), 1, true);
      B.sphere(0.55, 1, ['#2a6a38', '#6cc060'], V(0, 2.9, 0), 1, true);
    } else {
      for (let i = 0; i < 5; i++) B.sphere(0.9 - i * 0.14, 1, ['#1f5a32', '#58b058'], V(Math.sin(i * 1.3) * 0.12, 1.2 + i * 0.7, 0), 1, true);
    }
    return B.build();
  });
}

export function statue(seed = 1): THREE.BufferGeometry {
  return cached(`statue${seed}`, () => {
    const B = new Builder(seed);
    B.box(1.8, 0.7, 1.8, STONE_DARK);
    B.box(1.4, 0.4, 1.4, STONE, V(0, 0.7, 0));
    // robed knight figure
    B.cone(0.55, 2.0, 8, ['#9a96a4', '#cfcad8'], V(0, 1.1, 0));
    B.cyl(0.3, 0.36, 0.9, 8, ['#a6a2b0', '#d8d4e0'], V(0, 2.6, 0));
    B.sphere(0.27, 1, '#d4d0dc', V(0, 3.7, 0));
    B.cone(0.3, 0.5, 8, '#8a869a', V(0, 3.85, 0));
    // sword
    B.box(0.1, 2.4, 0.04, '#ccd0dc', V(0.55, 1.2, 0.4), [0, 0, -0.05]);
    B.box(0.5, 0.08, 0.08, '#c8a840', V(0.55, 2.0, 0.4));
    B.blob(0.35, MOSS, V(-0.3, 0.9, 0.5), V(1.3, 0.4, 1), 0.3, 1, seed);
    return B.build();
  });
}

/** Plank walkway segment along Z with posts (swamp boardwalk). Centre at y=0; deck at deckH. */
export function boardwalk(len: number, width = 2.6, deckH = 0.9, seed = 1): THREE.BufferGeometry {
  return cached(`bw${len}_${width}_${deckH}_${seed}`, () => {
    const B = new Builder(seed);
    const n = Math.round(len / 0.5);
    for (let i = 0; i < n; i++) {
      const z = -len / 2 + (i + 0.5) * (len / n);
      B.box(width, 0.13, len / n - 0.04, i % 3 ? ['#4a3a2a', '#6a5238'] : ['#3a2e22', '#54402c'], V(hash2(seed, i) * 0.06, deckH - 0.13, z));
    }
    for (const s of [-1, 1]) B.box(0.14, 0.18, len, WOOD_DARK, V(s * (width / 2 - 0.15), deckH - 0.35, 0));
    const np = Math.max(2, Math.round(len / 3));
    for (let i = 0; i < np; i++) {
      const z = -len / 2 + (i / (np - 1)) * len;
      for (const s of [-1, 1]) {
        B.cyl(0.11, 0.13, deckH + 2.2, 5, WOOD_DARK, V(s * (width / 2 - 0.1), -2.0, z), [hash2(seed, i) * 0.05, 0, 0]);
        if (i % 2 === 0) B.box(0.1, 0.1, 3.1, WOOD, V(s * (width / 2 - 0.1), deckH + 0.85, z + 1.5 - 0.0));
      }
    }
    return B.build();
  });
}

export function anvil(): THREE.BufferGeometry {
  return cached('anvil', () => {
    const B = new Builder(71);
    B.box(0.7, 0.55, 0.7, WOOD_DARK);
    B.box(0.5, 0.2, 0.3, '#34343c', V(0, 0.55, 0));
    B.box(0.95, 0.22, 0.34, '#44444e', V(0, 0.72, 0));
    B.cone(0.17, 0.4, 4, '#44444e', V(0.62, 0.78, 0), [0, 0, -Math.PI / 2]);
    return B.build();
  });
}

/** Open-fronted smithy (front faces +Z). Forge glow separate. */
export function smithy(): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const solid = cached('smithyS', () => {
    const B = new Builder(72);
    const w = 7.4;
    const d = 6;
    B.box(w + 0.2, 1.4, d + 0.2, STONE_DARK, V(0, -1.2, 0));
    B.box(w, 0.25, d, STONE, V(0, 0.0, 0));
    B.box(w, 3.2, 0.5, ['#8a7a6a', '#b8a890'], V(0, 0.2, -d / 2 + 0.25));
    B.box(0.5, 3.2, d, ['#8a7a6a', '#b8a890'], V(-w / 2 + 0.25, 0.2, 0));
    for (const sx of [1]) B.box(0.4, 3.2, 0.4, WOOD_DARK, V(sx * (w / 2 - 0.2), 0.2, d / 2 - 0.2));
    B.box(0.4, 3.2, 0.4, WOOD_DARK, V(-w / 2 + 0.2, 0.2, d / 2 - 0.2));
    // sloped roof
    B.box(w + 1.2, 0.25, d + 1.4, ['#5a3a2a', '#8a5a3a'], V(0, 3.55, 0.1), [0.0, 0, -0.18]);
    // stone forge + chimney
    B.box(2.0, 1.1, 1.3, STONE, V(-w / 2 + 1.6, 0.2, -d / 2 + 1.1));
    B.box(1.1, 4.4, 1.0, STONE, V(-w / 2 + 1.6, 0.2, -d / 2 + 0.9));
    B.box(1.3, 0.3, 1.2, STONE_DARK, V(-w / 2 + 1.6, 4.6, -d / 2 + 0.9));
    // bellows, quench barrel, weapon rack
    B.cyl(0.5, 0.45, 0.8, 8, '#4a3a2e', V(1.2, 0.2, -d / 2 + 1.0));
    B.cyl(0.42, 0.42, 0.05, 8, '#2a4a6a', V(1.2, 1.0, -d / 2 + 1.0));
    B.box(2.2, 0.08, 0.4, WOOD, V(w / 2 - 1.6, 1.4, -d / 2 + 0.7));
    for (let i = 0; i < 4; i++) B.box(0.07, 1.3, 0.04, '#c8ccd8', V(w / 2 - 2.4 + i * 0.5, 1.5, -d / 2 + 0.9), [0, 0, (i - 1.5) * 0.1]);
    return B.build();
  });
  const glow = cached('smithyG', () => {
    const B = new Builder(73);
    B.glowNext = 2.2;
    B.box(1.1, 0.5, 0.15, ['#ff6a1a', '#ffc040'], V(-7.4 / 2 + 1.6, 0.7, -6 / 2 + 1.75));
    return B.build();
  });
  return { solid, glow };
}

export function barn(): THREE.BufferGeometry {
  return cached('barn', () => {
    const B = new Builder(74);
    const w = 9;
    const d = 12;
    const h = 4.4;
    B.box(w + 0.3, 1.6, d + 0.3, STONE_DARK, V(0, -1.3, 0));
    B.box(w, h, d, ['#a8362a', '#c8503a'], V(0, 0.2, 0));
    gable(B, w, 3.4, d - 0.1, ['#a8362a', '#c8503a'], V(0, h + 0.2, 0));
    gableRoof(B, w, d, 3.4, 0.3, ['#4a3a38', '#6a5a58'], V(0, h + 0.2, 0), 0.6);
    // big doors with white trim
    B.box(3.6, 3.6, 0.2, '#7a2a20', V(0, 0.2, d / 2 + 0.05));
    B.box(0.2, 3.7, 0.25, '#f2ecdc', V(0, 0.2, d / 2 + 0.1));
    B.box(3.8, 0.2, 0.25, '#f2ecdc', V(0, 3.8, d / 2 + 0.1));
    for (const s of [-1, 1]) B.box(0.18, 3.7, 0.25, '#f2ecdc', V(s * 1.9, 0.2, d / 2 + 0.1));
    B.box(1.4, 1.4, 0.2, '#f2ecdc', V(0, h + 1.1, d / 2 + 0.08));
    B.box(1.1, 1.1, 0.2, '#4a2a1a', V(0, h + 1.25, d / 2 + 0.12));
    return B.build();
  });
}

export function hayBale(): THREE.BufferGeometry {
  return cached('hay', () => new Builder(75).cyl(0.6, 0.6, 0.9, 10, ['#c8a438', '#e8cc60'], V(0, 0.6, 0), [0, 0, Math.PI / 2]).cyl(0.61, 0.61, 0.06, 10, '#8a6a2a', V(0, 0.6, 0), [0, 0, Math.PI / 2]).build());
}

export function scarecrow(): THREE.BufferGeometry {
  return cached('scarecrow', () => {
    const B = new Builder(76);
    B.cyl(0.07, 0.08, 2.4, 5, WOOD_DARK);
    B.cyl(0.06, 0.06, 1.8, 5, WOOD_DARK, V(0, 1.7, 0), [0, 0, Math.PI / 2]);
    B.cone(0.5, 1.1, 6, ['#6a4a8a', '#a07ac8'], V(0, 0.9, 0.0));
    B.sphere(0.28, 1, '#e8d090', V(0, 2.55, 0));
    B.cone(0.55, 0.4, 8, '#7a5a30', V(0, 2.7, 0));
    B.cyl(0.55, 0.55, 0.05, 8, '#7a5a30', V(0, 2.68, 0));
    for (const s of [-1, 1]) B.cone(0.12, 0.5, 4, '#e8c850', V(s * 0.95, 1.55, 0), [0, 0, s * 0.3 + Math.PI]);
    return B.build();
  });
}

/** Ruined round watchtower shell (open doorway towards +Z local). Colliders are placed by the caller. */
export function towerRuin(r = 4.6, seed = 9): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const solid = cached(`truin${r}${seed}`, () => {
    const B = new Builder(seed);
    const n = 14;
    const col: [string, string] = ['#8a8494', '#c0bac8'];
    B.cyl(r + 0.8, r + 1.2, 0.8, 14, STONE_DARK, V(0, -0.5, 0));
    B.cyl(r - 0.2, r - 0.2, 0.12, 14, '#6a6674', V(0, 0.2, 0)); // floor
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      // doorway on +Z (angle PI/2 in XZ since z = sin)
      const dz = Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2));
      if (Math.abs(dz) < 0.3) continue;
      const hh = 5.5 + hash2(seed, i) * 5.5 - (Math.abs(dz) < 0.6 ? 3.5 : 0);
      B.box(2.2, hh, 1.2, i % 2 ? col : ['#7a7486', '#b0aab8'], V(Math.cos(a) * r, 0.2, Math.sin(a) * r), [0, -a + Math.PI / 2, 0]);
      if (hash2(seed, i + 5) > 0.5) B.box(2.2, 0.9, 1.5, STONE, V(Math.cos(a) * r, 0.2 + hh, Math.sin(a) * r), [0, -a + Math.PI / 2, 0]);
    }
    // door lintel stubs
    for (const s of [-1, 1]) B.box(1.2, 5.5, 1.4, STONE, V(s * 2.4, 0.2, r), [0, 0, 0]);
    // fallen blocks + moss
    for (let i = 0; i < 6; i++) {
      const a = hash2(seed, i + 30) * TAU;
      B.box(1.0 + hash2(i, 4), 0.6, 0.8, STONE, V(Math.cos(a) * (r + 2.2), 0, Math.sin(a) * (r + 2.2)), [hash2(i, 2) * 0.3, hash2(i, 1) * 3, hash2(i, 3) * 0.3]);
    }
    B.blob(1.4, MOSS, V(0, 6, -r), V(1.5, 0.5, 1), 0.3, 1, 3);
    B.blob(1.0, MOSS, V(r, 4, 0), V(1, 0.5, 1.4), 0.3, 1, 4);
    return B.build();
  });
  const glow = cached(`truinG${r}${seed}`, () => {
    const B = new Builder(seed + 1);
    B.glowNext = 1.6;
    B.cyl(0.9, 0.9, 0.05, 8, ['#8ae8ff', '#e0ffff'], V(0, 0.3, 0));
    return B.build();
  });
  return { solid, glow };
}
