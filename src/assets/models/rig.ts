import * as THREE from 'three';

/**
 * Shared stylised-humanoid joint hierarchy + geometry/material helpers used by the hero, the NPC
 * family and (indirectly) the weapon sockets.  Conventions: 1 unit = 1 m, forward +Z, origin at feet,
 * the character's LEFT is +X and RIGHT is -X (matches the img2threejs frame contract used in the specs).
 *
 *   root
 *    └ body (roll pivot, y = 0.85)
 *       └ inner (y = -0.85)
 *          └ hips ─ spine ─ chest ─ neck ─ head
 *                 │          ├ shoulderL/R ─ elbow ─ wrist ─ (hand, handSocket on the right)
 *                 │          └ capeRoot
 *                 └ thighL/R ─ knee ─ ankle
 */
export interface Rig {
  root: THREE.Group;
  body: THREE.Group;
  inner: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  shL: THREE.Group;
  elL: THREE.Group;
  wrL: THREE.Group;
  shR: THREE.Group;
  elR: THREE.Group;
  wrR: THREE.Group;
  thL: THREE.Group;
  knL: THREE.Group;
  anL: THREE.Group;
  thR: THREE.Group;
  knR: THREE.Group;
  anR: THREE.Group;
  capeRoot: THREE.Group;
  handSocket: THREE.Object3D;
}

export const ROLL_PIVOT_Y = 0.85;

function grp(parent: THREE.Object3D, x = 0, y = 0, z = 0, name = ''): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.name = name;
  parent.add(g);
  return g;
}

export function createRig(): Rig {
  const root = new THREE.Group();
  const body = grp(root, 0, ROLL_PIVOT_Y, 0, 'body');
  const inner = grp(body, 0, -ROLL_PIVOT_Y, 0, 'inner');
  const hips = grp(inner, 0, 0.9, 0, 'hips');
  const spine = grp(hips, 0, 0.08, 0, 'spine');
  const chest = grp(spine, 0, 0.2, 0, 'chest');
  const neck = grp(chest, 0, 0.23, 0, 'neck');
  const head = grp(neck, 0, 0.17, 0, 'head');
  const shL = grp(chest, 0.26, 0.16, 0, 'shoulderL');
  const elL = grp(shL, 0, -0.27, 0, 'elbowL');
  const wrL = grp(elL, 0, -0.25, 0, 'wristL');
  const shR = grp(chest, -0.26, 0.16, 0, 'shoulderR');
  const elR = grp(shR, 0, -0.27, 0, 'elbowR');
  const wrR = grp(elR, 0, -0.25, 0, 'wristR');
  const thL = grp(hips, 0.105, -0.04, 0, 'thighL');
  const knL = grp(thL, 0, -0.4, 0, 'kneeL');
  const anL = grp(knL, 0, -0.36, 0, 'ankleL');
  const thR = grp(hips, -0.105, -0.04, 0, 'thighR');
  const knR = grp(thR, 0, -0.4, 0, 'kneeR');
  const anR = grp(knR, 0, -0.36, 0, 'ankleR');
  const capeRoot = grp(chest, 0, 0.15, -0.14, 'capeRoot');
  // Weapon socket: blade along +Y of the socket. Rotated so that with the arm hanging the blade points forward.
  const handSocket = new THREE.Object3D();
  handSocket.name = 'handSocket';
  handSocket.position.set(0, -0.03, 0.01);
  handSocket.rotation.x = Math.PI / 2;
  wrR.add(handSocket);
  return { root, body, inner, hips, spine, chest, neck, head, shL, elL, wrL, shR, elR, wrR, thL, knL, anL, thR, knR, anR, capeRoot, handSocket };
}

// ------------------------------------------------------------------------------------------------
// geometry cache (shared by every model)
// ------------------------------------------------------------------------------------------------
const geoCache = new Map<string, THREE.BufferGeometry>();
export function cachedGeo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

export const sphereGeo = (): THREE.BufferGeometry => cachedGeo('sphere', () => new THREE.SphereGeometry(0.5, 12, 9));
export const lowSphereGeo = (): THREE.BufferGeometry => cachedGeo('lowSphere', () => new THREE.SphereGeometry(0.5, 10, 8));
export const boxGeo = (): THREE.BufferGeometry => cachedGeo('box', () => new THREE.BoxGeometry(1, 1, 1));
export const cylGeo = (): THREE.BufferGeometry => cachedGeo('cyl', () => new THREE.CylinderGeometry(0.5, 0.5, 1, 14, 1));
export const coneGeo = (): THREE.BufferGeometry => cachedGeo('cone', () => new THREE.ConeGeometry(0.5, 1, 8, 1));
export const capsuleGeo = (): THREE.BufferGeometry => cachedGeo('capsule', () => new THREE.CapsuleGeometry(0.5, 1, 4, 10));

/** Rounded-ish box: BoxGeometry with beveled look via normals smoothing is overkill; plain box is used for trim. */
export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, sx: number, sy: number, sz: number, x = 0, y = 0, z = 0, cast = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = cast;
  return m;
}

/** Limb segment hanging down (-Y) from its joint: capsule of total length `len`, radius r. */
export function limb(parent: THREE.Object3D, len: number, r: number, mat: THREE.Material, rEnd = r, x = 0, z = 0): THREE.Mesh {
  const g = cachedGeo(`limb_${len.toFixed(3)}_${r.toFixed(3)}_${rEnd.toFixed(3)}`, () => {
    const geo = new THREE.CylinderGeometry(r, rEnd, len, 12, 1);
    geo.translate(0, -len / 2, 0);
    return geo;
  });
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, 0, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/** Lathe from [radius, y] pairs, scaled in z for an elliptical cross-section. */
export function latheMesh(key: string, pts: [number, number][], mat: THREE.Material, zScale = 0.7, segs = 16): THREE.Mesh {
  const g = cachedGeo(`lathe_${key}`, () => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs));
  const m = new THREE.Mesh(g, mat);
  m.scale.z = zScale;
  m.castShadow = true;
  return m;
}

/** Per-model standard material (models tint/flash their own materials, so they are not shared across instances). */
export function mat(color: THREE.ColorRepresentation, rough = 0.8, metal = 0, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
}

export const ease = {
  inOut: (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t: number): number => 1 - (1 - t) * (1 - t),
  in: (t: number): number => t * t,
  clamp01: (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t),
};

/** Linear remap of t from [a,b] to [0,1], clamped. */
export const seg = (t: number, a: number, b: number): number => ease.clamp01((t - a) / (b - a));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Collect unique standard materials under an object (for flash/tint helpers). */
export function collectMaterials(root: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const set = new Set<THREE.MeshStandardMaterial>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && (m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) set.add(m.material as THREE.MeshStandardMaterial);
  });
  return [...set];
}

/** Set a mesh's rotation and return it (Object3D.add() returns the parent, so chaining .rotation on add() is a bug). */
export function rotated<T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T {
  o.rotation.set(x, y, z);
  return o;
}
