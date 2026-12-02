import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Shared helpers for procedural enemy models: cached geometries/materials and a tiny
 * channel-based pose system (each model lists named channels; poses are target values
 * which are critically damped every frame, then applied to the bones by the model).
 */

// ---------------------------------------------------------------- caches

const geoCache = new Map<string, THREE.BufferGeometry>();
function cg<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key) as T | undefined;
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

export const G = {
  sphere: (r: number, w = 12, h = 9) => cg(`s${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h)),
  hemi: (r: number, w = 14, h = 6) => cg(`hm${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h, 0, Math.PI * 2, 0, Math.PI / 2)),
  box: (x: number, y: number, z: number) => cg(`b${x},${y},${z}`, () => new THREE.BoxGeometry(x, y, z)),
  cone: (r: number, h: number, seg = 8) => cg(`c${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg)),
  cyl: (rt: number, rb: number, h: number, seg = 8) => cg(`y${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)),
  capsule: (r: number, len: number, seg = 8) => cg(`k${r},${len},${seg}`, () => new THREE.CapsuleGeometry(r, len, 4, seg)),
  oct: (r: number, detail = 0) => cg(`o${r},${detail}`, () => new THREE.OctahedronGeometry(r, detail)),
  ico: (r: number, detail = 0) => cg(`i${r},${detail}`, () => new THREE.IcosahedronGeometry(r, detail)),
  torus: (r: number, tube: number, rs = 8, ts = 24) => cg(`t${r},${tube},${rs},${ts}`, () => new THREE.TorusGeometry(r, tube, rs, ts)),
  circle: (r: number, seg = 24) => cg(`ci${r},${seg}`, () => new THREE.CircleGeometry(r, seg)),
  ring: (a: number, b: number, seg = 32) => cg(`ri${a},${b},${seg}`, () => new THREE.RingGeometry(a, b, seg)),
  /** Lathe from [radius, y] pairs. */
  lathe: (pts: [number, number][], seg = 10) =>
    cg(`l${seg}:${pts.join('|')}`, () => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg)),
  /** Tube along a list of [x,y,z] points. */
  tube: (pts: [number, number, number][], r: number, seg = 16, rs = 6) =>
    cg(`tu${r},${seg},${rs}:${pts.join('|')}`, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, rs)),
};

const matCache = new Map<string, THREE.Material>();

export interface MatOpts {
  emissive?: string;
  ei?: number;
  rough?: number;
  metal?: number;
  flat?: boolean;
  opacity?: number;
}

/** Saturated flat-shaded standard material (cached by parameters). */
export function mat(color: string, o: MatOpts = {}): THREE.MeshStandardMaterial {
  const key = `m${color}|${o.emissive ?? ''}|${o.ei ?? ''}|${o.rough ?? ''}|${o.metal ?? ''}|${o.flat ?? ''}|${o.opacity ?? ''}`;
  let m = matCache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      flatShading: o.flat ?? true,
      roughness: o.rough ?? 0.78,
      metalness: o.metal ?? 0.05,
      emissive: o.emissive ?? '#000000',
      emissiveIntensity: o.ei ?? 1,
      transparent: o.opacity !== undefined && o.opacity < 1,
      opacity: o.opacity ?? 1,
      side: o.opacity !== undefined && o.opacity < 1 ? THREE.DoubleSide : THREE.FrontSide,
    });
    matCache.set(key, m);
  }
  return m;
}

/** Unlit glow material; `additive` for halos. These are never tinted by hit flashes. */
export function glow(color: string, opacity = 1, additive = false): THREE.MeshBasicMaterial {
  const key = `g${color}|${opacity}|${additive}`;
  let m = matCache.get(key) as THREE.MeshBasicMaterial | undefined;
  if (!m) {
    m = new THREE.MeshBasicMaterial({
      color,
      transparent: opacity < 1 || additive,
      opacity,
      depthWrite: !additive && opacity >= 1,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    matCache.set(key, m);
  }
  return m;
}

/** Create a mesh. Glow/transparent materials are flagged so tints skip them. */
export function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D, sx = 1, sy = sx, sz = sx): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  const basic = material instanceof THREE.MeshBasicMaterial;
  m.castShadow = !basic && !material.transparent;
  if (basic || material.transparent) m.userData.noTint = true;
  parent?.add(m);
  return m;
}

export function grp(parent: THREE.Object3D | null, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent?.add(g);
  return g;
}

// ---------------------------------------------------------------- rig + poses

export type PoseTable = Record<string, Record<string, number>>;

export interface Rig {
  root: THREE.Group;
  /** Named bones/parts for the owner (weapon visibility etc.). */
  parts: Record<string, THREE.Object3D>;
  /** Tintable meshes and their original materials. */
  meshes: THREE.Mesh[];
  orig: THREE.Material[];
  ch: Record<string, number>;
  poses: PoseTable;
  apply(ch: Record<string, number>, t: number, move: number): void;
  tint: number;
  /** Materials whose emissive can be driven per instance (bosses). */
  tintMats?: THREE.MeshStandardMaterial[];
}

/** Flag a mesh that code animates directly so the static merge leaves it alone. */
export function keep<T extends THREE.Mesh>(m: T): T {
  m.userData.keep = true;
  return m;
}

const vcMats = new Map<string, THREE.MeshStandardMaterial>();
function vcMat(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const metal = m.metalness > 0.3;
  const key = metal ? 'm' : 'd';
  let v = vcMats.get(key);
  if (!v) {
    v = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: metal ? 0.4 : 0.85, metalness: metal ? 0.55 : 0.05 });
    vcMats.set(key, v);
  }
  return v;
}
let vcBasic: THREE.MeshBasicMaterial | null = null;
function bakeKey(m: THREE.Material): THREE.Material | null {
  const s = m as THREE.MeshStandardMaterial;
  if (s.isMeshStandardMaterial && !s.transparent && !s.userData.noMerge && s.emissive.getHex() === 0 && s.flatShading) return vcMat(s);
  const b = m as THREE.MeshBasicMaterial;
  if (b.isMeshBasicMaterial && !b.transparent) return (vcBasic ??= new THREE.MeshBasicMaterial({ vertexColors: true }));
  return null;
}

/**
 * Merge static sibling meshes of each joint: same-material meshes become one draw call, and plain
 * opaque standard materials are baked into vertex colours so a joint is usually a single mesh.
 */
export function mergeStatic(root: THREE.Object3D): void {
  const joints: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) joints.push(o);
  });
  for (const j of joints) {
    const buckets = new Map<THREE.Material, { m: THREE.Mesh; bake: boolean }[]>();
    for (const c of [...j.children]) {
      const m = c as THREE.Mesh;
      if (!m.isMesh || m.userData.keep || m.children.length || !m.visible) continue;
      const bk = bakeKey(m.material as THREE.Material);
      const bake = !!bk;
      const key = bk ?? (m.material as THREE.Material);
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = []));
      b.push({ m, bake });
    }
    for (const [material, list] of buckets) {
      if (list.length < 2) continue;
      let geos = list.map(({ m, bake }) => {
        m.updateMatrix();
        const g = m.geometry.clone();
        g.applyMatrix4(m.matrix);
        // Already-baked meshes (from an earlier merge pass) keep their vertex colours.
        if (bake && !((m.material as THREE.Material & { vertexColors?: boolean }).vertexColors && g.getAttribute('color'))) {
          const col = (m.material as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial).color;
          const n = g.getAttribute('position').count;
          const arr = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) {
            arr[i * 3] = col.r;
            arr[i * 3 + 1] = col.g;
            arr[i * 3 + 2] = col.b;
          }
          g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        }
        return g;
      });
      if (geos.some((g) => !g.index) && geos.some((g) => g.index)) geos = geos.map((g) => (g.index ? g.toNonIndexed() : g));
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      const mm = new THREE.Mesh(merged, material);
      mm.castShadow = list[0].m.castShadow;
      if (list[0].m.userData.noTint) mm.userData.noTint = true;
      for (const { m } of list) j.remove(m);
      j.add(mm);
    }
  }
}

/**
 * Find joints that never move under any pose (probe the rig's apply function) and fold their meshes
 * into the parent joint so they can merge further.
 */
function collapseStatic(root: THREE.Group, parts: Record<string, THREE.Object3D>, poses: PoseTable, apply: Rig['apply']): void {
  const groups: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o !== root && !(o as THREE.Mesh).isMesh) groups.push(o);
  });
  const snap = () => groups.map((g) => g.matrix.clone().elements.slice());
  const settle = () => groups.forEach((g) => g.updateMatrix());
  const base: Record<string, number> = {};
  for (const p of Object.values(poses)) for (const k of Object.keys(p)) base[k] = 0;
  Object.assign(base, poses.idle ?? {});
  apply({ ...base }, 0.2, 0);
  settle();
  const ref = snap();
  const moved = new Set<number>();
  const probe = (ch: Record<string, number>, t: number, move: number) => {
    apply(ch, t, move);
    settle();
    const cur = snap();
    cur.forEach((e, i) => {
      for (let k = 0; k < 16; k++) if (Math.abs(e[k] - ref[i][k]) > 1e-5) {
        moved.add(i);
        break;
      }
    });
  };
  probe({ ...base }, 1.9, 1);
  for (const p of Object.values(poses)) probe({ ...base, ...p }, 1.3, 1);
  apply({ ...base }, 0.2, 0);
  settle();
  const protectedSet = new Set<THREE.Object3D>(Object.values(parts));
  const bad = new Set<THREE.Object3D>();
  groups.forEach((g, i) => {
    if (moved.has(i) || protectedSet.has(g) || g.children.some((c) => c.userData.keep)) {
      for (let a: THREE.Object3D | null = g; a && a !== root; a = a.parent) bad.add(a);
    }
  });
  root.updateMatrixWorld(true);
  for (const g of groups) {
    if (bad.has(g) || !g.parent) continue;
    // topmost static subtree only
    if (g.parent !== root && !bad.has(g.parent)) continue;
    const parent = g.parent;
    const meshes: THREE.Object3D[] = [];
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o);
    });
    for (const m of meshes) parent.attach(m);
    parent.remove(g);
  }
}

export function makeRig(root: THREE.Group, parts: Record<string, THREE.Object3D>, poses: PoseTable, apply: Rig['apply']): Rig {
  if (!(globalThis as { __NO_MERGE?: boolean }).__NO_MERGE) {
    mergeStatic(root);
    collapseStatic(root, parts, poses, apply);
    mergeStatic(root);
  }
  const meshes: THREE.Mesh[] = [];
  const orig: THREE.Material[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !m.userData.noTint) {
      meshes.push(m);
      orig.push(m.material as THREE.Material);
    }
  });
  const ch: Record<string, number> = {};
  for (const p of Object.values(poses)) for (const k of Object.keys(p)) ch[k] = 0;
  const rig: Rig = { root, parts, meshes, orig, ch, poses, apply, tint: 0 };
  Object.assign(ch, poses.idle ?? {});
  return rig;
}

/** Damp channels toward the pose and apply to the bones. */
export function stepRig(rig: Rig, anim: string, dt: number, t: number, move: number, k = 14): void {
  const target = rig.poses[anim] ?? rig.poses.idle;
  const idle = rig.poses.idle;
  const a = 1 - Math.exp(-k * dt);
  const ch = rig.ch;
  for (const key in ch) {
    const goal = target[key] ?? idle[key] ?? 0;
    ch[key] += (goal - ch[key]) * a;
  }
  rig.apply(ch, t, move);
}

const OVR: (THREE.Material | null)[] = [
  null,
  new THREE.MeshBasicMaterial({ color: '#ffffff' }),
  new THREE.MeshBasicMaterial({ color: '#ff6a5a' }),
  new THREE.MeshStandardMaterial({ color: '#a8ecff', emissive: '#4fb4e8', emissiveIntensity: 0.7, flatShading: true, roughness: 0.2 }),
  new THREE.MeshStandardMaterial({ color: '#ff9a5a', emissive: '#ff4a10', emissiveIntensity: 0.9, flatShading: true }),
];
/** Tint modes: 0 normal, 1 white flash, 2 red flash, 3 ice, 4 warning glow. */
export function setTint(rig: Rig, mode: number): void {
  if (rig.tint === mode) return;
  rig.tint = mode;
  const o = OVR[mode];
  for (let i = 0; i < rig.meshes.length; i++) rig.meshes[i].material = o ?? rig.orig[i];
}

/** Walk cycle helper: swing two limbs in opposition. */
export function swing(a: THREE.Object3D, b: THREE.Object3D, t: number, freq: number, amp: number, move: number, off = 0): void {
  const s = Math.sin(t * freq) * amp * move;
  a.rotation.x = s + off;
  b.rotation.x = -s + off;
}

export const TAU = Math.PI * 2;
