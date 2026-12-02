import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Physics } from '../Physics';
import type { Quality } from '../../core/Settings';
import { CORRIDORS, playableMask, waterLevel } from '../Terrain';
import { blocked, pathClearance, streamClearance } from './layout';

/** Shared animation clock for every vertex-shader animation (updated by region updates). */
export const timeU = { value: 0 };
/** Point-sprite pixel scale (framebuffer px per metre at distance 1); updated by index.ts. */
export const pxU = { value: 700 };

export interface Ctx {
  scene: THREE.Scene;
  physics: Physics;
  quality: Quality;
  rand: () => number;
  /** Everything a region adds goes here so it can be culled / toggled as a unit. */
  group: THREE.Group;
  culler: Culler;
  /** Density multiplier from quality. */
  density: number;
  updaters: ((time: number, dt: number, playerPos: THREE.Vector3) => void)[];
}

export const qualityDensity = (q: Quality) => (q === 'low' ? 0.4 : q === 'medium' ? 0.75 : 1);

// -------------------------------------------------------------------------------- math helpers
export const TAU = Math.PI * 2;
export const rr = (rand: () => number, a: number, b: number) => a + (b - a) * rand();
export const pick = <T,>(rand: () => number, arr: T[]): T => arr[Math.floor(rand() * arr.length) % arr.length];
export function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// -------------------------------------------------------------------------------- materials
export interface FoliageOpts {
  wind?: number;
  freq?: number;
  roughness?: number;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  /** enable per-vertex aTint mask: instance colour only affects tinted vertices */
  tint?: boolean;
  /** enable per-vertex aGlow emissive amount (Builder.glowNext) */
  glow?: boolean;
  glowPulse?: number;
  side?: THREE.Side;
  flat?: boolean;
  metalness?: number;
  transparent?: boolean;
  opacity?: number;
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();

export function foliageMaterial(opts: FoliageOpts = {}): THREE.MeshStandardMaterial {
  const key = JSON.stringify(opts);
  const hit = matCache.get(key);
  if (hit) return hit;
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: opts.flat ?? true,
    roughness: opts.roughness ?? 0.85,
    metalness: opts.metalness ?? 0,
    side: opts.side ?? THREE.FrontSide,
    emissive: new THREE.Color(opts.emissive ?? '#000000'),
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
  const wind = opts.wind ?? 0;
  const freq = opts.freq ?? 1.4;
  if (wind > 0 || opts.tint || opts.glow) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeU;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;\n${opts.tint ? 'attribute float aTint;' : ''}${opts.glow ? 'attribute float aGlow; varying float vGlow;' : ''}`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          ${
            wind > 0
              ? `{
            float hh = max(position.y, 0.0);
            #ifdef USE_INSTANCING
              vec3 ip = instanceMatrix[3].xyz;
            #else
              vec3 ip = vec3(0.0);
            #endif
            float ph = uTime * ${freq.toFixed(2)} + ip.x * 0.23 + ip.z * 0.31;
            float s1 = sin(ph) + 0.5 * sin(ph * 2.3 + 1.7);
            transformed.x += s1 * hh * hh * ${wind.toFixed(4)};
            transformed.z += cos(ph * 0.9 + 0.5) * hh * hh * ${(wind * 0.7).toFixed(4)};
          }`
              : ''
          }`
        );
      if (opts.glow) {
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform float uTime;')
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * (1.0 + ${(opts.glowPulse ?? 0).toFixed(2)} * sin(uTime * 1.7 + vGlow * 30.0));`);
      }
      if (opts.tint) {
        shader.vertexShader = shader.vertexShader.replace(
          '#include <color_vertex>',
          `#if defined( USE_COLOR )
            vColor = vec3( 1.0 ) * color.rgb;
          #endif
          #ifdef USE_INSTANCING_COLOR
            vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, aTint );
          #endif`
        );
      }
    };
    mat.customProgramCacheKey = () => `fol_${wind}_${freq}_${opts.tint ? 1 : 0}_${opts.glow ? 1 : 0}_${opts.glowPulse ?? 0}`;
  }
  matCache.set(key, mat);
  return mat;
}

// -------------------------------------------------------------------------------- geometry builder
type V3 = [number, number, number];
type ColorSpec = THREE.ColorRepresentation | [THREE.ColorRepresentation, THREE.ColorRepresentation];

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/**
 * Collects coloured primitives into one merged, non-indexed, vertex-coloured geometry.
 * Box / cylinder / cone positions are the BASE centre; sphere / blob positions are the centre.
 */
export class Builder {
  /** when true, new geometry uses fewer segments / blob detail 0 (distant LOD) */
  static lowPoly = false;
  private parts: THREE.BufferGeometry[] = [];
  /** number of parts that carry tint=1 (see FoliageOpts.tint) */
  private tintFlags: number[] = [];
  jitter = 0.07;
  /** emissive amount applied to parts added afterwards (needs FoliageOpts.glow) */
  glowNext = 0;
  constructor(private seed = 1) {}

  private paint(g: THREE.BufferGeometry, col: ColorSpec, tint: boolean): THREE.BufferGeometry {
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    const pos = g.attributes.position as THREE.BufferAttribute;
    const arr = new Float32Array(pos.count * 3);
    const grad = Array.isArray(col);
    _c1.set(grad ? (col as any)[0] : (col as any));
    _c2.set(grad ? (col as any)[1] : (col as any));
    const hgt = Math.max(1e-4, bb.max.y - bb.min.y);
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) - bb.min.y) / hgt;
      const j = 1 + (hash2(pos.getX(i) * 7.1 + this.seed, pos.getZ(i) * 5.3 + pos.getY(i) * 3.7) - 0.5) * 2 * this.jitter;
      arr[i * 3] = (_c1.r + (_c2.r - _c1.r) * t) * j;
      arr[i * 3 + 1] = (_c1.g + (_c2.g - _c1.g) * t) * j;
      arr[i * 3 + 2] = (_c1.b + (_c2.b - _c1.b) * t) * j;
    }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    g.userData.tint = tint ? 1 : 0;
    g.userData.glow = this.glowNext;
    return g;
  }

  private place(g: THREE.BufferGeometry, p: V3, r: V3 = [0, 0, 0], s: V3 | number = 1): THREE.BufferGeometry {
    const sc = typeof s === 'number' ? ([s, s, s] as V3) : s;
    _e.set(r[0], r[1], r[2], 'YXZ');
    _q.setFromEuler(_e);
    _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(sc[0], sc[1], sc[2]));
    g.applyMatrix4(_m);
    return g;
  }

  /** Add any geometry (position+normal), painted with `col`. */
  add(g: THREE.BufferGeometry, col: ColorSpec, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: V3 | number = 1, tint = false): this {
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute('uv');
    if (!g.attributes.normal) g.computeVertexNormals();
    this.paint(g, col, tint);
    this.place(g, p, r, s);
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, col: ColorSpec, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], tint = false): this {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(0, h / 2, 0);
    return this.add(g, col, p, r, 1, tint);
  }
  cyl(rt: number, rb: number, h: number, seg: number, col: ColorSpec, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], tint = false, openEnded = false): this {
    const g = new THREE.CylinderGeometry(rt, rb, h, Builder.lowPoly ? Math.min(seg, 5) : seg, 1, openEnded);
    g.translate(0, h / 2, 0);
    return this.add(g, col, p, r, 1, tint);
  }
  cone(rad: number, h: number, seg: number, col: ColorSpec, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], tint = false): this {
    const g = new THREE.ConeGeometry(rad, h, Builder.lowPoly ? Math.min(seg, 5) : seg, 1);
    g.translate(0, h / 2, 0);
    return this.add(g, col, p, r, 1, tint);
  }
  sphere(rad: number, detail: number, col: ColorSpec, p: V3 = [0, 0, 0], s: V3 | number = 1, tint = false): this {
    return this.add(new THREE.IcosahedronGeometry(rad, detail), col, p, [0, 0, 0], s, tint);
  }
  /** Lumpy icosphere (canopy / bush / rock). */
  blob(rad: number, col: ColorSpec, p: V3, s: V3 | number = 1, lump = 0.25, detail = 1, seed = 0, tint = false): this {
    const g = new THREE.IcosahedronGeometry(rad, Builder.lowPoly ? 0 : detail);
    const pos = g.attributes.position as THREE.BufferAttribute;
    // displace by a shared per-direction hash so coincident vertices stay welded
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const k = 1 + (hash2(Math.round(x * 50) + seed * 13.1, Math.round(y * 50) + Math.round(z * 50) * 1.7) - 0.5) * 2 * lump;
      pos.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals();
    return this.add(g, col, p, [0, hash2(seed, 3) * TAU, 0], s, tint);
  }
  /** Tapered tube along points (parallel-transport frames). */
  tube(pts: V3[], radii: number[], seg: number, col: ColorSpec, tint = false, cap = true): this {
    if (Builder.lowPoly) {
      seg = Math.min(seg, 4);
      if (pts.length > 4) {
        const keep = [0, Math.floor(pts.length / 3), Math.floor((pts.length * 2) / 3), pts.length - 1];
        radii = keep.map((i) => radii[i]);
        pts = keep.map((i) => pts[i]);
      }
    }
    const n = pts.length;
    const pos: number[] = [];
    const idx: number[] = [];
    let prevN = new THREE.Vector3(1, 0, 0);
    const T = new THREE.Vector3();
    const N = new THREE.Vector3();
    const Bv = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      N.copy(prevN).addScaledVector(T, -prevN.dot(T));
      if (N.lengthSq() < 1e-6) N.set(0, 0, 1).addScaledVector(T, -T.z);
      N.normalize();
      Bv.crossVectors(T, N);
      prevN = N.clone();
      for (let k = 0; k < seg; k++) {
        const ang = (k / seg) * TAU;
        const cx = Math.cos(ang) * radii[i];
        const cy = Math.sin(ang) * radii[i];
        pos.push(pts[i][0] + N.x * cx + Bv.x * cy, pts[i][1] + N.y * cx + Bv.y * cy, pts[i][2] + N.z * cx + Bv.z * cy);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < seg; k++) {
        const a = i * seg + k;
        const b = i * seg + ((k + 1) % seg);
        const c = (i + 1) * seg + k;
        const d = (i + 1) * seg + ((k + 1) % seg);
        idx.push(a, c, b, b, c, d);
      }
    if (cap) {
      const ci = pos.length / 3;
      pos.push(pts[n - 1][0], pts[n - 1][1], pts[n - 1][2]);
      for (let k = 0; k < seg; k++) idx.push((n - 1) * seg + k, ci, (n - 1) * seg + ((k + 1) % seg));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return this.add(g, col, [0, 0, 0], [0, 0, 0], 1, tint);
  }
  /** Flat quad from 4 corners (counter-clockwise when seen from the normal side). */
  quad(a: V3, b: V3, c: V3, d: V3, col: ColorSpec): this {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    g.computeVertexNormals();
    return this.add(g, col);
  }
  /** Extruded convex polygon prism (points in XZ, y from base to base+h). */
  prism(pts: [number, number][], h: number, col: ColorSpec, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0]): this {
    const sh = new THREE.Shape(pts.map((q) => new THREE.Vector2(q[0], -q[1])));
    const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    return this.add(g, col, p, r);
  }

  /** Merge everything. If any part is tinted a per-vertex aTint attribute is created. */
  build(): THREE.BufferGeometry {
    let anyTint = false;
    let anyGlow = false;
    for (const g of this.parts) {
      const n = g.attributes.position.count;
      const t = new Float32Array(n).fill(g.userData.tint ? 1 : 0);
      if (g.userData.tint) anyTint = true;
      g.setAttribute('aTint', new THREE.BufferAttribute(t, 1));
      if (g.userData.glow) anyGlow = true;
      g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n).fill(g.userData.glow || 0), 1));
    }
    const m = mergeGeometries(this.parts, false)!;
    if (!anyTint) m.deleteAttribute('aTint');
    if (!anyGlow) m.deleteAttribute('aGlow');
    for (const g of this.parts) g.dispose();
    this.parts = [];
    m.computeBoundingSphere();
    m.computeBoundingBox();
    return m;
  }
}

// -------------------------------------------------------------------------------- culling
interface CullItem {
  obj: THREE.Object3D;
  x: number;
  z: number;
  r: number;
  maxDist: number;
  minDist: number;
}
/** Distance-based visibility for chunked instance meshes (keeps draw calls and triangles down). */
export class Culler {
  items: CullItem[] = [];
  private t = 0;
  register(obj: THREE.Object3D, x: number, z: number, r: number, maxDist: number, minDist = 0): void {
    this.items.push({ obj, x, z, r, maxDist, minDist });
  }
  update(dt: number, p: THREE.Vector3, force = false): void {
    this.t -= dt;
    if (this.t > 0 && !force) return;
    this.t = 0.2;
    for (const it of this.items) {
      const dc = Math.hypot(it.x - p.x, it.z - p.z);
      it.obj.visible = dc - it.r < it.maxDist && dc + it.r >= it.minDist;
    }
  }
}

// -------------------------------------------------------------------------------- instancing
export interface ScatterOpts {
  cell?: number;
  maxDist?: number;
  minDist?: number;
  cast?: boolean;
  receive?: boolean;
}

/** Chunked instanced mesh builder: add instances, then build() into InstancedMesh per spatial cell. */
export class Scatter {
  private cells = new Map<number, { m: number[]; c: number[]; cx: number; cz: number }>();
  count = 0;
  constructor(public geo: THREE.BufferGeometry, public mat: THREE.Material, public opts: ScatterOpts = {}) {}

  add(x: number, y: number, z: number, rotY = 0, sx = 1, sy = sx, sz = sx, color?: THREE.ColorRepresentation | THREE.Color, tiltX = 0, tiltZ = 0): void {
    const cell = this.opts.cell ?? 90;
    const i = Math.floor(x / cell);
    const j = Math.floor(z / cell);
    const k = i * 10000 + j;
    let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = { m: [], c: [], cx: (i + 0.5) * cell, cz: (j + 0.5) * cell }));
    _e.set(tiltX, rotY, tiltZ, 'YXZ');
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    c.m.push(..._m.elements);
    if (color !== undefined) {
      _c1.set(color as THREE.ColorRepresentation);
      c.c.push(_c1.r, _c1.g, _c1.b);
    } else c.c.push(1, 1, 1);
    this.count++;
  }

  build(ctx: Ctx): THREE.InstancedMesh[] {
    const out: THREE.InstancedMesh[] = [];
    const cell = this.opts.cell ?? 90;
    const useColor = true;
    const gr = this.geo.boundingSphere?.radius ?? 5;
    for (const c of this.cells.values()) {
      const n = c.m.length / 16;
      const mesh = new THREE.InstancedMesh(this.geo, this.mat, n);
      mesh.instanceMatrix.array.set(c.m);
      mesh.instanceMatrix.needsUpdate = true;
      if (useColor) {
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(c.c), 3);
      }
      mesh.castShadow = this.opts.cast ?? false;
      mesh.receiveShadow = this.opts.receive ?? true;
      mesh.matrixAutoUpdate = false;
      mesh.computeBoundingSphere();
      ctx.group.add(mesh);
      if (this.opts.maxDist) ctx.culler.register(mesh, mesh.boundingSphere!.center.x, mesh.boundingSphere!.center.z, mesh.boundingSphere!.radius, this.opts.maxDist, this.opts.minDist ?? 0);
      out.push(mesh);
    }
    void cell;
    void gr;
    return out;
  }
}

/** Merge a builder into a single static mesh added to the ctx group. */
export function addStatic(ctx: Ctx, geo: THREE.BufferGeometry, mat: THREE.Material, pos: V3 = [0, 0, 0], rotY = 0, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.y = rotY;
  m.castShadow = shadow;
  m.receiveShadow = true;
  ctx.group.add(m);
  return m;
}

// -------------------------------------------------------------------------------- scatter points
export interface PointOpts {
  region?: (x: number, z: number) => boolean;
  /** skip if on a road / path with this clearance (metres, undefined = ignore paths) */
  path?: number;
  solid?: boolean;
  noWater?: boolean;
  minMask?: number;
  stream?: number;
}

/** Is (x,z) acceptable for solid scenery? Keeps corridors, paths, POIs and gates clear. */
export function okSolid(x: number, z: number, margin = 1): boolean {
  if (playableMask(x, z) < 0.5) return false;
  if (blocked(x, z, margin)) return false;
  if (pathClearance(x, z) < margin + 1.2) return false;
  for (const c of CORRIDORS) {
    // keep corridors fully open
    const ax = c.from[0],
      az = c.from[1],
      bx = c.to[0],
      bz = c.to[1];
    const abx = bx - ax;
    const abz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz)));
    if (Math.hypot(x - (ax + abx * t), z - (az + abz * t)) < c.width * 0.75 + margin) return false;
  }
  return true;
}

/** Jittered-grid sampler: calls fn for every accepted point (deterministic with ctx.rand). */
export function sample(ctx: Ctx, cx: number, cz: number, radius: number, spacing: number, fn: (x: number, z: number, h: number, rnd: () => number) => void, opts: PointOpts = {}): void {
  const sp = spacing / Math.sqrt(ctx.density);
  const n = Math.ceil(radius / sp);
  const rand = ctx.rand;
  for (let j = -n; j <= n; j++)
    for (let i = -n; i <= n; i++) {
      const x = cx + (i + rand()) * sp - sp / 2;
      const z = cz + (j + rand()) * sp - sp / 2;
      if ((x - cx) ** 2 + (z - cz) ** 2 > radius * radius) continue;
      if (opts.region && !opts.region(x, z)) continue;
      const mask = playableMask(x, z);
      if (mask < (opts.minMask ?? 0.3)) continue;
      if (opts.solid && !okSolid(x, z, 0.5)) continue;
      if (opts.path !== undefined && pathClearance(x, z) < opts.path) continue;
      if (opts.stream !== undefined && streamClearance(x, z) < opts.stream) continue;
      const h = ctx.physics.terrainHeight(x, z);
      if (opts.noWater && h < waterLevel(x, z) + 0.15) continue;
      fn(x, z, h, rand);
    }
}

// -------------------------------------------------------------------------------- particles
const moteVert = /* glsl */ `
uniform float uTime; uniform vec3 uCenter; uniform float uSize; uniform float uBaseY; uniform float uOpacity;
uniform float uMaxPx; uniform float uPx; uniform float uHeight; uniform float uSpeed; uniform float uDrift; uniform float uRise; uniform float uPointSize;
uniform vec2 uFlow;
attribute vec4 aSeed; attribute vec3 color;
varying vec3 vCol; varying float vA;
void main(){
  float t = uTime * uSpeed;
  vec2 p = aSeed.xy * uSize + uFlow * uTime;
  p += vec2(sin(t * 0.7 + aSeed.w * 6.283), cos(t * 0.53 + aSeed.w * 11.0)) * uDrift;
  p = mod(p - uCenter.xz + uSize * 0.5, uSize) - uSize * 0.5;
  float fade = 1.0 - smoothstep(0.32 * uSize, 0.5 * uSize, length(p));
  float yy = uRise > 0.0 ? fract(aSeed.z + uTime * uRise * (0.6 + aSeed.w * 0.8)) : aSeed.z;
  float edge = uRise > 0.0 ? smoothstep(0.0, 0.12, yy) * (1.0 - smoothstep(0.7, 1.0, yy)) : 1.0;
  float y = uBaseY + yy * uHeight + sin(t * 1.3 + aSeed.w * 20.0) * 0.25 * uDrift;
  vec4 mv = modelViewMatrix * vec4(uCenter.x + p.x, y, uCenter.z + p.y, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = 0.65 + 0.35 * sin(uTime * (1.5 + aSeed.w * 2.5) + aSeed.w * 40.0);
  gl_PointSize = clamp(uPointSize * (0.6 + aSeed.w * 0.8) * uPx / max(0.5, -mv.z), 1.0, uMaxPx);
  vA = fade * edge * tw * uOpacity * smoothstep(1.0, 5.0, -mv.z);
  vCol = color;
}`;
const moteFrag = /* glsl */ `
varying vec3 vCol; varying float vA;
void main(){
  vec2 c = gl_PointCoord - 0.5; float d = length(c);
  float a = smoothstep(0.5, 0.0, d); a = a * a * 1.6;
  gl_FragColor = vec4(vCol * (1.0 + a), a * vA);
  if (gl_FragColor.a < 0.01) discard;
}`;

export interface MoteOpts {
  count: number;
  size: number; // box size in metres around the player
  height: number;
  colors: THREE.ColorRepresentation[];
  pointSize?: number;
  speed?: number;
  drift?: number;
  rise?: number;
  flow?: [number, number];
  opacity?: number;
  additive?: boolean;
  maxPx?: number;
}

/** GPU-driven drifting particles that wrap around the player. */
export class Motes {
  readonly points: THREE.Points;
  private u: Record<string, THREE.IUniform>;
  private baseY = 0;
  /** 0..1 fade controlled by region membership */
  fade = 1;
  /** when set, particles stay in a box around this point instead of following the player */
  anchor?: THREE.Vector3;
  constructor(public o: MoteOpts, rand: () => number) {
    const geo = new THREE.BufferGeometry();
    const seed = new Float32Array(o.count * 4);
    const col = new Float32Array(o.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < o.count; i++) {
      seed.set([rand(), rand(), rand(), rand()], i * 4);
      c.set(o.colors[Math.floor(rand() * o.colors.length) % o.colors.length]);
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(o.count * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.u = {
      uTime: timeU,
      uCenter: { value: new THREE.Vector3() },
      uSize: { value: o.size },
      uBaseY: { value: 0 },
      uOpacity: { value: 1 },
      uPx: pxU,
      uMaxPx: { value: o.maxPx ?? 40 },
      uHeight: { value: o.height },
      uSpeed: { value: o.speed ?? 1 },
      uDrift: { value: o.drift ?? 1.5 },
      uRise: { value: o.rise ?? 0 },
      uPointSize: { value: o.pointSize ?? 0.3 },
      uFlow: { value: new THREE.Vector2(o.flow?.[0] ?? 0, o.flow?.[1] ?? 0) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: moteVert,
      fragmentShader: moteFrag,
      transparent: true,
      depthWrite: false,
      blending: o.additive === false ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }
  update(playerPos: THREE.Vector3, physics: Physics, fade: number): void {
    this.points.visible = fade > 0.01;
    if (this.anchor && Math.hypot(playerPos.x - this.anchor.x, playerPos.z - this.anchor.z) > 130) this.points.visible = false;
    if (!this.points.visible) return;
    const c = this.anchor ?? playerPos;
    const gy = this.anchor ? this.anchor.y : physics.terrainHeight(playerPos.x, playerPos.z);
    this.baseY += (gy - this.baseY) * (this.anchor ? 1 : 0.1);
    if (Math.abs(this.baseY - gy) > 8) this.baseY = gy;
    (this.u.uCenter.value as THREE.Vector3).set(c.x, 0, c.z);
    this.u.uBaseY.value = this.baseY;
    this.u.uOpacity.value = fade * (this.o.opacity ?? 1);
  }
}

/** Static soft glow sprites (lanterns, crystals, flames). Gentle twinkle in the shader. */
export function glowPoints(list: { p: V3; color: THREE.ColorRepresentation; size: number }[], phaseSeed = 1): THREE.Points {
  const n = list.length;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const size = new Float32Array(n);
  const ph = new Float32Array(n);
  const c = new THREE.Color();
  list.forEach((g, i) => {
    pos.set(g.p, i * 3);
    c.set(g.color);
    col.set([c.r, c.g, c.b], i * 3);
    size[i] = g.size;
    ph[i] = hash2(g.p[0] + phaseSeed, g.p[2]) * 40;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: timeU, uPx: pxU },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uPx; attribute float aSize; attribute float aPhase; attribute vec3 color;
      varying vec3 vCol; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.8 + 0.2 * sin(uTime * 2.1 + aPhase) * sin(uTime * 0.7 + aPhase * 1.7);
        gl_PointSize = min(aSize * tw * uPx / max(0.5, -mv.z), 200.0);
        vA = smoothstep(3.0, 9.0, -mv.z) * (1.0 - smoothstep(110.0, 200.0, -mv.z));
        vCol = color;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d); a = a * a;
        gl_FragColor = vec4(vCol, a * vA * 0.9);
        if (gl_FragColor.a < 0.01) discard;
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 4;
  return pts;
}

/** Screen scale for point sprites: pixels per unit at distance 1 (depends on viewport + fov). */
export function pointScale(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): number {
  const h = renderer.domElement.height;
  return h / (2 * Math.tan((camera.fov * Math.PI) / 360));
}

// -------------------------------------------------------------------------------- colliders
export function trunkCollider(ctx: Ctx, x: number, z: number, r: number, h = 4, blocksCamera = true): void {
  const y = ctx.physics.terrainHeight(x, z);
  ctx.physics.addCircle(x, z, r, y - 1, y + h, { blocksCamera });
}
export function boxCollider(ctx: Ctx, x: number, z: number, hx: number, hz: number, rot: number, h: number, blocksCamera = true, baseY?: number, yOff = -1.5): void {
  const y = baseY ?? ctx.physics.terrainHeight(x, z);
  ctx.physics.addBox(x, z, hx, hz, -rot, y + yOff, y + h, { blocksCamera });
}
/** Place point rotated by rot (rotation about Y: local +Z forward) */
export function rotXZ(lx: number, lz: number, rot: number): [number, number] {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return [lx * c + lz * s, -lx * s + lz * c];
}

// -------------------------------------------------------------------------------- static batches
function ensureAttrs(g: THREE.BufferGeometry): void {
  const n = g.attributes.position.count;
  if (!g.attributes.aTint) g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n), 1));
  if (!g.attributes.aGlow) g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1));
}

const batchMats: Record<string, () => THREE.Material> = {
  solid: () => foliageMaterial({ roughness: 0.9, tint: true }),
  glow: () => foliageMaterial({ glow: true, tint: true, roughness: 0.7, glowPulse: 0.08 }),
  cloth: () => foliageMaterial({ wind: 0.025, freq: 2.2, side: THREE.DoubleSide, roughness: 0.9 }),
  foliage: () => foliageMaterial({ wind: 0.0009, freq: 1.2, tint: true }),
  glass: () => foliageMaterial({ glow: true, tint: true, roughness: 0.2, metalness: 0.2, glowPulse: 0.15 }),
};

/**
 * Collects placed (transformed) geometries per spatial cell and material key, then merges
 * each into one mesh. Cheap draw calls, good frustum culling, shared materials.
 */
export class StaticBatch {
  private cells = new Map<string, THREE.BufferGeometry[]>();
  constructor(private ctx: Ctx, private cell = 70, private maxDist = 0) {}
  add(geo: THREE.BufferGeometry, key: string, x: number, y: number, z: number, rotY = 0, scale: number | V3 = 1): void {
    const g = geo.clone();
    const sc = typeof scale === 'number' ? ([scale, scale, scale] as V3) : scale;
    _e.set(0, rotY, 0, 'YXZ');
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(sc[0], sc[1], sc[2]));
    g.applyMatrix4(_m);
    ensureAttrs(g);
    const k = `${key}|${Math.floor(x / this.cell)}|${Math.floor(z / this.cell)}`;
    let l = this.cells.get(k);
    if (!l) this.cells.set(k, (l = []));
    l.push(g);
  }
  /** Convenience: add terrain-snapped (y from physics) */
  addGround(geo: THREE.BufferGeometry, key: string, x: number, z: number, rotY = 0, scale: number | V3 = 1, dy = 0): void {
    this.add(geo, key, x, this.ctx.physics.terrainHeight(x, z) + dy, z, rotY, scale);
  }
  finish(): void {
    for (const [k, list] of this.cells) {
      const key = k.split('|')[0];
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mat = (batchMats[key] ?? batchMats.solid)();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = key !== 'cloth' && key !== 'glass';
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.ctx.group.add(mesh);
      if (this.maxDist) this.ctx.culler.register(mesh, merged.boundingSphere!.center.x, merged.boundingSphere!.center.z, merged.boundingSphere!.radius, this.maxDist);
    }
    this.cells.clear();
  }
}

/** Cached geometry factory. */
const geoCache = new Map<string, THREE.BufferGeometry>();
export function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) geoCache.set(key, (g = make()));
  return g;
}

/** 0..1 presence of the player in a region (soft edge) for particle fades. */
export function regionFade(center: [number, number], radius: number, p: THREE.Vector3): number {
  const d = Math.hypot(p.x - center[0], p.z - center[1]) / radius;
  return 1 - Math.min(1, Math.max(0, (d - 0.75) / 0.35));
}

// -------------------------------------------------------------------------------- flames
const flameMat = new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
let flameGeo: THREE.BufferGeometry | null = null;
function getFlameGeo(): THREE.BufferGeometry {
  if (flameGeo) return flameGeo;
  const B = new Builder(4);
  B.jitter = 0;
  B.cone(0.34, 1.0, 6, ['#ff6a00', '#ffd060'], [0, 0, 0]);
  B.cone(0.2, 0.8, 5, ['#ffb030', '#fff4b0'], [0.05, 0, 0.02]);
  flameGeo = B.build();
  flameGeo.deleteAttribute('normal');
  flameGeo.deleteAttribute('aTint');
  flameGeo.deleteAttribute('aGlow');
  return flameGeo;
}

export interface FlameSet {
  mesh: THREE.InstancedMesh;
  update(time: number): void;
}

/** A set of animated flames (instanced; cheap). Colour comes from per-instance tint. */
export function createFlames(ctx: Ctx, spots: { p: V3; s: number; color?: THREE.ColorRepresentation }[]): FlameSet {
  const mesh = new THREE.InstancedMesh(getFlameGeo(), flameMat, spots.length);
  const c = new THREE.Color();
  spots.forEach((s, i) => {
    c.set(s.color ?? '#ffffff');
    mesh.setColorAt(i, c);
  });
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  ctx.group.add(mesh);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pp = new THREE.Vector3();
  const update = (time: number) => {
    spots.forEach((s, i) => {
      const f = 1 + 0.18 * Math.sin(time * 11 + i * 3.7) + 0.1 * Math.sin(time * 17.3 + i);
      sc.set(s.s * (1 + 0.1 * Math.sin(time * 9 + i)), s.s * f, s.s * (1 + 0.1 * Math.cos(time * 8 + i)));
      q.setFromAxisAngle(_up, time * 1.3 + i);
      m.compose(pp.set(s.p[0], s.p[1], s.p[2]), q, sc);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return { mesh, update };
}
const _up = new THREE.Vector3(0, 1, 0);

/** Yaw (rotation.y) that makes local +Z point from (x,z) towards (tx,tz). */
export const faceTo = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);

/** Two-level LOD scatter: full geometry up close, a low-poly copy further out. Same add/build API as Scatter. */
export class LodScatter {
  private near: Scatter;
  private far: Scatter;
  constructor(make: () => THREE.BufferGeometry, mat: THREE.Material, opts: ScatterOpts & { maxDist: number }, nearDist = 120) {
    opts = { ...opts, cell: Math.min(opts.cell ?? 60, 64) };
    this.near = new Scatter(make(), mat, { ...opts, maxDist: nearDist + 20 });
    Builder.lowPoly = true;
    const lowGeo = make();
    Builder.lowPoly = false;
    this.far = new Scatter(lowGeo, mat, { ...opts, minDist: nearDist, maxDist: opts.maxDist });
  }
  add(x: number, y: number, z: number, rotY = 0, sx = 1, sy = sx, sz = sx, color?: THREE.ColorRepresentation | THREE.Color, tx = 0, tz = 0): void {
    this.near.add(x, y, z, rotY, sx, sy, sz, color, tx, tz);
    this.far.add(x, y, z, rotY, sx, sy, sz, color, tx, tz);
  }
  build(ctx: Ctx): void {
    this.near.build(ctx);
    this.far.build(ctx);
  }
}
