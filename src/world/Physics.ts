import * as THREE from 'three';
import { WORLD_HALF_SIZE } from '../core/types';
import { terrainHeight, playableMask, waterLevel } from './Terrain';

/**
 * Lightweight custom physics: a cached heightfield, static circle/box colliders
 * (with vertical extents so they can be stood on) and simple raycasts.
 * Rapier was considered but a full rigid-body engine is unnecessary for a
 * character-driven game with static scenery; this keeps the bundle small.
 */

export interface CircleCollider {
  kind: 'circle';
  x: number;
  z: number;
  r: number;
  minY: number;
  maxY: number;
  blocksCamera?: boolean;
  /** Optional tag (e.g. gate id) so colliders can be removed later. */
  tag?: string;
}

export interface BoxCollider {
  kind: 'box';
  x: number;
  z: number;
  /** Half extents along local X / Z. */
  hx: number;
  hz: number;
  /** Rotation around Y (radians). NOTE: opposite sign to Object3D.rotation.y — pass -mesh.rotation.y. */
  rot: number;
  minY: number;
  maxY: number;
  blocksCamera?: boolean;
  tag?: string;
}

export type Collider = CircleCollider | BoxCollider;

const CELL = 16;
const STEP_HEIGHT = 0.6;

export class Physics {
  /** Heightfield resolution in metres. */
  readonly res = 2;
  readonly size: number;
  readonly heights: Float32Array;
  readonly mask: Float32Array;
  private grid = new Map<number, Collider[]>();
  private all: Collider[] = [];

  constructor() {
    this.size = Math.floor((WORLD_HALF_SIZE * 2) / this.res) + 1;
    this.heights = new Float32Array(this.size * this.size);
    this.mask = new Float32Array(this.size * this.size);
    for (let j = 0; j < this.size; j++) {
      const z = -WORLD_HALF_SIZE + j * this.res;
      for (let i = 0; i < this.size; i++) {
        const x = -WORLD_HALF_SIZE + i * this.res;
        this.heights[j * this.size + i] = terrainHeight(x, z);
        this.mask[j * this.size + i] = playableMask(x, z);
      }
    }
  }

  private sample(arr: Float32Array, x: number, z: number): number {
    const fx = (x + WORLD_HALF_SIZE) / this.res;
    const fz = (z + WORLD_HALF_SIZE) / this.res;
    const max = this.size - 1.001;
    const cx = Math.min(Math.max(fx, 0), max);
    const cz = Math.min(Math.max(fz, 0), max);
    const i = Math.floor(cx);
    const j = Math.floor(cz);
    const tx = cx - i;
    const tz = cz - j;
    const s = this.size;
    const a = arr[j * s + i];
    const b = arr[j * s + i + 1];
    const c = arr[(j + 1) * s + i];
    const d = arr[(j + 1) * s + i + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }

  /** Terrain height only (cached, bilinear). */
  terrainHeight(x: number, z: number): number {
    return this.sample(this.heights, x, z);
  }

  walkable(x: number, z: number): boolean {
    return this.sample(this.mask, x, z) > 0.35;
  }

  waterLevel(x: number, z: number): number {
    return waterLevel(x, z);
  }

  /** Terrain normal (approximate). */
  terrainNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const e = 1;
    const hx = this.terrainHeight(x + e, z) - this.terrainHeight(x - e, z);
    const hz = this.terrainHeight(x, z + e) - this.terrainHeight(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }

  // ---------------------------------------------------------------- colliders

  private key(cx: number, cz: number): number {
    return (cx + 1000) * 4096 + (cz + 1000);
  }

  private bounds(c: Collider): [number, number] {
    return c.kind === 'circle' ? [c.r, c.r] : [Math.hypot(c.hx, c.hz), Math.hypot(c.hx, c.hz)];
  }

  add(c: Collider): Collider {
    this.all.push(c);
    const [ex, ez] = this.bounds(c);
    const x0 = Math.floor((c.x - ex) / CELL);
    const x1 = Math.floor((c.x + ex) / CELL);
    const z0 = Math.floor((c.z - ez) / CELL);
    const z1 = Math.floor((c.z + ez) / CELL);
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const k = this.key(i, j);
        let list = this.grid.get(k);
        if (!list) this.grid.set(k, (list = []));
        list.push(c);
      }
    return c;
  }

  addCircle(x: number, z: number, r: number, minY: number, maxY: number, opts: Partial<CircleCollider> = {}): CircleCollider {
    return this.add({ kind: 'circle', x, z, r, minY, maxY, ...opts }) as CircleCollider;
  }

  addBox(x: number, z: number, hx: number, hz: number, rot: number, minY: number, maxY: number, opts: Partial<BoxCollider> = {}): BoxCollider {
    return this.add({ kind: 'box', x, z, hx, hz, rot, minY, maxY, ...opts }) as BoxCollider;
  }

  remove(c: Collider): void {
    this.all = this.all.filter((o) => o !== c);
    for (const list of this.grid.values()) {
      const i = list.indexOf(c);
      if (i >= 0) list.splice(i, 1);
    }
  }

  removeByTag(tag: string): void {
    for (const c of this.all.filter((o) => o.tag === tag)) this.remove(c);
  }

  private nearbyScratch: Collider[] = [];
  private nearbySet = new Set<Collider>();
  nearby(x: number, z: number, r: number): Collider[] {
    const out = this.nearbyScratch;
    out.length = 0;
    this.nearbySet.clear();
    const x0 = Math.floor((x - r) / CELL);
    const x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL);
    const z1 = Math.floor((z + r) / CELL);
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const list = this.grid.get(this.key(i, j));
        if (!list) continue;
        for (const c of list)
          if (!this.nearbySet.has(c)) {
            this.nearbySet.add(c);
            out.push(c);
          }
      }
    return out;
  }

  /**
   * Ground height under a point, including tops of colliders the entity can step onto.
   * `y` is the entity's current feet height.
   */
  groundHeight(x: number, z: number, y: number, radius = 0.3): number {
    let g = this.terrainHeight(x, z);
    for (const c of this.nearby(x, z, radius + 1)) {
      if (c.maxY > y + STEP_HEIGHT) continue;
      if (c.maxY <= g) continue;
      if (this.overlaps2D(c, x, z, radius * 0.5)) g = c.maxY;
    }
    return g;
  }

  private overlaps2D(c: Collider, x: number, z: number, r: number): boolean {
    if (c.kind === 'circle') return Math.hypot(x - c.x, z - c.z) < c.r + r;
    const cos = Math.cos(-c.rot);
    const sin = Math.sin(-c.rot);
    const dx = x - c.x;
    const dz = z - c.z;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    return Math.abs(lx) < c.hx + r && Math.abs(lz) < c.hz + r;
  }

  /**
   * Push a cylinder (feet at pos.y, given radius/height) out of colliders and keep it inside
   * the playable area. Mutates `pos`. `prev` is the position before this frame's movement.
   */
  resolve(pos: THREE.Vector3, prev: THREE.Vector3, radius: number, height: number): void {
    // Playable boundary: slide along it.
    if (!this.walkable(pos.x, pos.z)) {
      if (this.walkable(pos.x, prev.z)) pos.z = prev.z;
      else if (this.walkable(prev.x, pos.z)) pos.x = prev.x;
      else {
        pos.x = prev.x;
        pos.z = prev.z;
      }
    }
    for (let iter = 0; iter < 2; iter++) {
      for (const c of this.nearby(pos.x, pos.z, radius + 1)) {
        if (pos.y >= c.maxY - STEP_HEIGHT * 0.5 || pos.y + height <= c.minY) continue;
        if (c.kind === 'circle') {
          const dx = pos.x - c.x;
          const dz = pos.z - c.z;
          const d = Math.hypot(dx, dz);
          const min = c.r + radius;
          if (d < min) {
            if (c.maxY <= pos.y + STEP_HEIGHT) continue; // will step up
            const nx = d > 1e-4 ? dx / d : 1;
            const nz = d > 1e-4 ? dz / d : 0;
            pos.x = c.x + nx * min;
            pos.z = c.z + nz * min;
          }
        } else {
          const cos = Math.cos(-c.rot);
          const sin = Math.sin(-c.rot);
          const dx = pos.x - c.x;
          const dz = pos.z - c.z;
          let lx = dx * cos - dz * sin;
          let lz = dx * sin + dz * cos;
          const ox = c.hx + radius - Math.abs(lx);
          const oz = c.hz + radius - Math.abs(lz);
          if (ox > 0 && oz > 0) {
            if (c.maxY <= pos.y + STEP_HEIGHT) continue;
            if (ox < oz) lx += Math.sign(lx || 1) * ox;
            else lz += Math.sign(lz || 1) * oz;
            const c2 = Math.cos(c.rot);
            const s2 = Math.sin(c.rot);
            pos.x = c.x + lx * c2 - lz * s2;
            pos.z = c.z + lx * s2 + lz * c2;
          }
        }
      }
    }
  }

  /**
   * Distance along a ray until it hits terrain or a camera-blocking collider.
   * Used for camera obstruction and line-of-sight checks.
   */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number, cameraOnly = true): number {
    const step = 0.5;
    for (let t = step; t <= maxDist; t += step) {
      const x = origin.x + dir.x * t;
      const y = origin.y + dir.y * t;
      const z = origin.z + dir.z * t;
      if (y < this.terrainHeight(x, z) + 0.2) return Math.max(0, t - step);
      for (const c of this.nearby(x, z, 0.5)) {
        if (cameraOnly && !c.blocksCamera) continue;
        if (y < c.minY || y > c.maxY) continue;
        if (this.overlaps2D(c, x, z, 0)) return Math.max(0, t - step);
      }
    }
    return maxDist;
  }

  /** Clear line of sight between two points (terrain + camera-blocking colliders). */
  lineOfSight(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const dir = _v.subVectors(b, a);
    const len = dir.length();
    if (len < 0.01) return true;
    dir.divideScalar(len);
    return this.raycast(a, dir, len) >= len - 0.5;
  }
}

const _v = new THREE.Vector3();
