import * as THREE from 'three';
import { boxGeo, cachedGeo, coneGeo, cylGeo, lowSphereGeo, mesh, sphereGeo } from './rig';

/**
 * Weapon models. Origin = centre of the grip, blade along +Y, crossguard along X, flat of the blade facing +/-Z.
 * Structure (grip / guard / blade / pommel, +Y blade axis, 1.2 m reference length) follows the
 * img2threejs blockout in src/assets/generated/sword.ts (spec: assets-src/sword/object-sculpt-spec.json);
 * the five variants below are hand-refined in code.
 */

const matCache = new Map<string, THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial>();
function shared<T extends THREE.Material>(key: string, make: () => T): T {
  let m = matCache.get(key) as T | undefined;
  if (!m) {
    m = make();
    matCache.set(key, m as never);
  }
  return m;
}
const std = (key: string, color: string, rough = 0.6, metal = 0, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  shared(key, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }));

/** Pointed blade: tapered extrude, origin at the blade base, length along +Y. */
function bladeGeo(key: string, len: number, w: number, thick: number, tipLen: number, taper = 0.88): THREE.BufferGeometry {
  return cachedGeo(`blade_${key}`, () => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo((w / 2) * taper, len - tipLen);
    s.lineTo(0, len);
    s.lineTo((-w / 2) * taper, len - tipLen);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.35, bevelSize: thick * 0.35, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, -thick / 2);
    g.computeVertexNormals();
    return g;
  });
}

function addGrip(g: THREE.Group, len: number, r: number, color: string): void {
  const grip = mesh(cylGeo(), std('grip_' + color, color, 0.85), r * 2, len, r * 2);
  g.add(grip);
  // wrap bands
  const band = std('gripband_' + color, '#3a2414', 0.9);
  for (let i = 0; i < 4; i++) g.add(mesh(cylGeo(), band, r * 2.25, 0.018, r * 2.25, 0, -len / 2 + (i + 0.7) * (len / 4.4), 0, false));
}

function guard(g: THREE.Group, w: number, y: number, mat: THREE.Material, knobMat: THREE.Material, curve = 0.015): void {
  g.add(mesh(boxGeo(), mat, w, 0.035, 0.055, 0, y, 0));
  for (const s of [-1, 1]) {
    g.add(mesh(sphereGeo(), knobMat, 0.05, 0.05, 0.05, s * (w / 2), y - curve, 0));
  }
  g.add(mesh(boxGeo(), mat, 0.07, 0.06, 0.07, 0, y - 0.01, 0));
}

function sword(id: string): THREE.Group {
  const g = new THREE.Group();
  g.name = id;
  const blade = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.castShadow = true;
    g.add(m);
    return m;
  };
  switch (id) {
    case 'wooden_sword': {
      addGrip(g, 0.2, 0.019, '#6a4528');
      const wood = std('wood', '#b07a45', 0.85);
      guard(g, 0.2, 0.115, std('woodDark', '#8a5a30', 0.85), std('woodDark', '#8a5a30', 0.85), 0);
      blade(bladeGeo('wood', 0.78, 0.085, 0.03, 0.12, 0.95), wood, 0.13);
      g.add(mesh(boxGeo(), std('woodGrain', '#8e5f33', 0.9), 0.012, 0.6, 0.036, 0, 0.5, 0, false));
      g.add(mesh(sphereGeo(), std('woodDark', '#8a5a30', 0.85), 0.055, 0.055, 0.055, 0, -0.115, 0));
      break;
    }
    case 'iron_sword': {
      addGrip(g, 0.2, 0.019, '#6e4628');
      const steel = std('steel', '#c9d3dd', 0.28, 0.45);
      const bronze = std('bronze', '#b08040', 0.4, 0.45);
      guard(g, 0.26, 0.115, bronze, bronze);
      blade(bladeGeo('iron', 0.88, 0.075, 0.016, 0.14), steel, 0.125);
      g.add(mesh(boxGeo(), std('steelFuller', '#8d99a8', 0.35, 0.45), 0.012, 0.6, 0.02, 0, 0.5, 0, false));
      g.add(mesh(sphereGeo(), bronze, 0.06, 0.06, 0.06, 0, -0.115, 0));
      // leaf motif on the guard ("Ironleaf")
      g.add(mesh(sphereGeo(), std('leafGreen', '#4aa04a', 0.5, 0.2), 0.045, 0.07, 0.02, 0, 0.14, 0.03));
      break;
    }
    case 'briar_cleaver': {
      addGrip(g, 0.26, 0.023, '#3b3020');
      const iron = std('briarIron', '#5b6458', 0.55, 0.7);
      const thorn = std('thorn', '#6fbf4a', 0.6, 0.1, { emissive: '#2a6a1a', emissiveIntensity: 0.5 });
      const bark = std('bark', '#4a3a24', 0.9);
      guard(g, 0.3, 0.15, bark, thorn, 0.03);
      blade(bladeGeo('briar', 1.1, 0.19, 0.04, 0.22, 0.85), iron, 0.17);
      // thorny vine wrapped over the blade
      const vine = std('vine', '#3f7a2a', 0.8);
      for (let i = 0; i < 6; i++) {
        const y = 0.3 + i * 0.16;
        g.add(mesh(boxGeo(), vine, 0.2 - i * 0.012, 0.03, 0.05, 0, y, 0, false)).rotation.z = i % 2 ? 0.35 : -0.35;
      }
      for (let i = 0; i < 9; i++) {
        const side = i % 2 ? 1 : -1;
        const y = 0.26 + i * 0.1;
        const t = mesh(coneGeo(), thorn, 0.04, 0.12 - i * 0.004, 0.04, side * (0.1 - i * 0.004), y, 0);
        t.rotation.z = -side * 1.3;
        g.add(t);
      }
      g.add(mesh(coneGeo(), thorn, 0.05, 0.16, 0.05, 0, 0.05, 0.0)).position.y = -0.18;
      (g.children[g.children.length - 1] as THREE.Mesh).rotation.x = Math.PI;
      break;
    }
    case 'crystal_blade': {
      addGrip(g, 0.2, 0.019, '#2a2f55');
      const silver = std('crystalSilver', '#cfd8ff', 0.25, 0.45);
      const cryst = shared('crystalBlade', () => new THREE.MeshPhysicalMaterial({
        color: '#8fd3ff', roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.78, emissive: '#3aa0ff', emissiveIntensity: 0.55,
        clearcoat: 1, clearcoatRoughness: 0.1, flatShading: true,
      }));
      const core = std('crystalCore', '#e8fbff', 0.2, 0, { emissive: '#bfeaff', emissiveIntensity: 1.6 });
      guard(g, 0.22, 0.115, silver, silver, 0.0);
      // faceted blade: low-poly extrude, flat shaded
      const geo = cachedGeo('blade_crystal', () => {
        const s = new THREE.Shape();
        s.moveTo(-0.045, 0); s.lineTo(0.045, 0); s.lineTo(0.06, 0.25); s.lineTo(0.04, 0.62); s.lineTo(0, 0.95); s.lineTo(-0.04, 0.62); s.lineTo(-0.06, 0.25); s.closePath();
        const e = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.02, bevelSegments: 1 });
        e.translate(0, 0, -0.015);
        return e;
      });
      blade(geo, cryst, 0.125);
      g.add(mesh(boxGeo(), core, 0.014, 0.8, 0.014, 0, 0.55, 0, false));
      // floating shards beside the guard
      for (const s of [-1, 1]) {
        const sh = mesh(coneGeo(), cryst, 0.04, 0.16, 0.04, s * 0.08, 0.24, 0.0, false);
        sh.rotation.z = -s * 0.25;
        g.add(sh);
      }
      g.add(mesh(sphereGeo(), core, 0.05, 0.05, 0.05, 0, 0.115, 0.03, false));
      g.add(mesh(lowSphereGeo(), silver, 0.06, 0.06, 0.06, 0, -0.115, 0));
      break;
    }
    case 'sunfire_blade': {
      addGrip(g, 0.2, 0.019, '#5a1c10');
      const gold = std('sunGold', '#ffc24a', 0.25, 0.45, { emissive: '#ff8a1a', emissiveIntensity: 0.35 });
      const flame = std('sunFlame', '#ffb347', 0.4, 0, { emissive: '#ff7a10', emissiveIntensity: 1.8, transparent: true, opacity: 0.9 });
      const hot = std('sunHot', '#fff2b0', 0.4, 0, { emissive: '#ffe070', emissiveIntensity: 2.2 });
      guard(g, 0.28, 0.115, gold, flame, 0.03);
      blade(bladeGeo('sun', 0.92, 0.08, 0.018, 0.14), gold, 0.125);
      // flame-like emissive edges: stacked tapered tongues along both edges
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) {
          const y = 0.2 + i * 0.14;
          const t = mesh(coneGeo(), flame, 0.034, 0.17 - i * 0.012, 0.012, s * 0.046, y, 0, false);
          t.rotation.z = -s * (0.12 + 0.03 * i);
          g.add(t);
        }
      }
      g.add(mesh(boxGeo(), hot, 0.012, 0.8, 0.02, 0, 0.55, 0, false));
      g.add(mesh(coneGeo(), flame, 0.08, 0.22, 0.04, 0, 0.14, 0, false)); // flame crest above guard
      g.add(mesh(sphereGeo(), flame, 0.07, 0.07, 0.07, 0, -0.12, 0));
      break;
    }
    default:
      return sword('iron_sword');
  }
  g.traverse((o) => {
    o.castShadow = (o as THREE.Mesh).isMesh;
  });
  return g;
}

export function createWeaponModel(id: string): THREE.Object3D {
  return sword(id);
}
