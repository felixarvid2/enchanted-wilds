import * as THREE from 'three';
import { ITEMS } from '../../items/ItemDB';
import { boxGeo, cachedGeo, coneGeo, cylGeo, lowSphereGeo, mesh, sphereGeo, latheMesh, rotated } from './rig';
import { createWeaponModel } from './weapons';

/**
 * World pickup visual per item icon (potion, mushroom, ore, crystal, flower, heart, moss, ring, lantern, sigil, charm,
 * amulet, pelt, armour, weapons).  Origin at ground; the model floats ~0.5 m above it with a soft additive glow
 * sprite.  Gameplay code bobs/rotates the returned group.
 */
let glowTex: THREE.CanvasTexture | null = null;
const glowMats = new Map<string, THREE.SpriteMaterial>();
function glowSprite(color: string, size = 1.0, opacity = 0.5): THREE.Sprite {
  if (!glowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    glowTex = new THREE.CanvasTexture(c);
    glowTex.colorSpace = THREE.SRGBColorSpace;
  }
  const key = color + opacity;
  let sm = glowMats.get(key);
  if (!sm) {
    sm = new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
    glowMats.set(key, sm);
  }
  const sp = new THREE.Sprite(sm);
  sp.scale.set(size, size, 1);
  return sp;
}

const mats = new Map<string, THREE.MeshStandardMaterial>();
function sm(color: string, rough = 0.6, metal = 0, glow = 0, emissive?: string): THREE.MeshStandardMaterial {
  const key = `${color}|${rough}|${metal}|${glow}|${emissive}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive: glow ? (emissive ?? color) : '#000000', emissiveIntensity: glow });
    mats.set(key, m);
  }
  return m;
}
const glass = (color: string, glow = 0.45): THREE.MeshStandardMaterial => {
  const key = `glass|${color}|${glow}`;
  let m = mats.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.8, emissive: color, emissiveIntensity: glow }); mats.set(key, m); }
  return m;
};

const lighten = (c: string, k: number): string => '#' + new THREE.Color(c).lerp(new THREE.Color('#ffffff'), k).getHexString();
const darken = (c: string, k: number): string => '#' + new THREE.Color(c).lerp(new THREE.Color('#000000'), k).getHexString();

function heartGeo(): THREE.BufferGeometry {
  return cachedGeo('heart', () => {
    const s = new THREE.Shape();
    s.moveTo(0, -0.5); s.bezierCurveTo(-0.7, 0.05, -0.45, 0.6, 0, 0.25); s.bezierCurveTo(0.45, 0.6, 0.7, 0.05, 0, -0.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 2, curveSegments: 12 });
    g.translate(0, 0, -0.15);
    return g;
  });
}
function crystalGeo(): THREE.BufferGeometry {
  return cachedGeo('crystal', () => {
    const g = new THREE.CylinderGeometry(0.3, 0.5, 1, 6, 1);
    const top = new THREE.ConeGeometry(0.3, 0.45, 6);
    top.translate(0, 0.725, 0);
    const merged = mergeSimple([g, top]);
    return merged;
  });
}
function mergeSimple(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = []; const idx: number[] = []; let off = 0;
  for (const g0 of gs) {
    const g = g0.index ? g0 : g0;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  out.computeVertexNormals();
  return out;
}

export function createPickupModel(itemId: string): THREE.Object3D {
  const item = ITEMS[itemId];
  const color = item?.color ?? '#ffffff';
  const icon = item?.icon ?? 'gem';
  const root = new THREE.Group();
  root.name = `Pickup_${itemId}`;
  const g = new THREE.Group();
  g.position.y = 0.5;
  root.add(g);
  let glowSize = 1.0;

  switch (icon) {
    case 'potion': {
      const liquid = glass(color, 0.55);
      const bottle = latheMesh(`potion`, [[0.001, -0.16], [0.1, -0.16], [0.15, -0.11], [0.16, -0.02], [0.12, 0.07], [0.06, 0.12], [0.05, 0.2], [0.001, 0.2]], liquid, 1, 14);
      g.add(bottle);
      g.add(mesh(cylGeo(), sm('#b98a55', 0.9), 0.09, 0.07, 0.09, 0, 0.23, 0));
      g.add(mesh(cylGeo(), sm('#e8d8a8', 0.8), 0.11, 0.015, 0.11, 0, 0.19, 0, false));
      g.add(mesh(sphereGeo(), sm(lighten(color, 0.7), 0.3, 0, 0.9), 0.045, 0.07, 0.03, -0.07, 0.0, 0.1, false));
      if (itemId.startsWith('greater')) g.add(rotated(mesh(cachedGeo('torusRing', () => new THREE.TorusGeometry(0.5, 0.06, 6, 14)), sm('#ffd84d', 0.3, 0.6), 0.2, 0.2, 0.2, 0, 0.15, 0, false), Math.PI / 2, 0, 0));
      glowSize = 0.9;
      break;
    }
    case 'mushroom': {
      const cap = new THREE.Mesh(cachedGeo('mushCap', () => new THREE.SphereGeometry(0.5, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.55)), sm(color, 0.5, 0, 0.7));
      cap.scale.set(0.34, 0.24, 0.34); cap.position.y = 0.05; cap.castShadow = true;
      g.add(cap);
      g.add(mesh(cylGeo(), sm('#f2ead8', 0.8), 0.09, 0.22, 0.09, 0, -0.06, 0));
      for (let i = 0; i < 5; i++) { const a = i * 1.3; g.add(mesh(lowSphereGeo(), sm('#ffffff', 0.5, 0, 0.8), 0.045, 0.03, 0.045, Math.sin(a) * 0.09, 0.15 + (i % 2) * 0.03, Math.cos(a) * 0.09, false)); }
      const m2 = cap.clone(); m2.scale.multiplyScalar(0.5); m2.position.set(0.17, -0.1, 0.05); g.add(m2);
      g.add(mesh(cylGeo(), sm('#f2ead8', 0.8), 0.05, 0.1, 0.05, 0.17, -0.17, 0.05));
      glowSize = 1.1;
      break;
    }
    case 'ore': {
      const rock = sm(color, 0.85, 0.2);
      const r1 = mesh(cachedGeo('oreRock', () => new THREE.DodecahedronGeometry(0.5, 0)), rock, 0.36, 0.28, 0.32, 0, -0.04, 0);
      r1.rotation.set(0.3, 0.5, 0.2); g.add(r1);
      const r2 = mesh(cachedGeo('oreRock', () => new THREE.DodecahedronGeometry(0.5, 0)), rock, 0.2, 0.18, 0.2, 0.18, -0.1, 0.08); r2.rotation.set(1, 0.2, 0.4); g.add(r2);
      for (let i = 0; i < 5; i++) { const a = i * 1.7; const f = mesh(cachedGeo('oreFleck', () => new THREE.OctahedronGeometry(0.5)), sm('#ffb36a', 0.3, 0.8, 0.5), 0.07, 0.07, 0.07, Math.sin(a) * 0.14, 0.02 + 0.04 * (i % 3), Math.cos(a) * 0.12, false); g.add(f); }
      glowSize = 0.8;
      break;
    }
    case 'crystal': {
      const cm = glass(color, 0.8);
      const main = new THREE.Mesh(crystalGeo(), cm); main.scale.set(0.2, 0.34, 0.2); main.castShadow = true; g.add(main);
      const s1 = main.clone(); s1.scale.set(0.12, 0.2, 0.12); s1.position.set(0.14, -0.1, 0.04); s1.rotation.z = -0.4; g.add(s1);
      const s2 = main.clone(); s2.scale.set(0.1, 0.16, 0.1); s2.position.set(-0.13, -0.12, -0.02); s2.rotation.z = 0.5; g.add(s2);
      glowSize = 1.2;
      break;
    }
    case 'flower': {
      const pm = sm(color, 0.5, 0, 0.6);
      g.add(mesh(cylGeo(), sm('#4aa04a', 0.8), 0.03, 0.34, 0.03, 0, -0.1, 0));
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const p = mesh(sphereGeo(), pm, 0.13, 0.04, 0.2, Math.sin(a) * 0.1, 0.1, Math.cos(a) * 0.1);
        p.rotation.set(0.3, a, 0);
        g.add(p);
      }
      g.add(mesh(sphereGeo(), sm('#fff2a8', 0.4, 0, 1.0), 0.09, 0.07, 0.09, 0, 0.12, 0, false));
      const leaf = mesh(sphereGeo(), sm('#4aa04a', 0.8), 0.16, 0.03, 0.08, 0.1, -0.1, 0); leaf.rotation.z = 0.5; g.add(leaf);
      glowSize = 1.1;
      break;
    }
    case 'heart': {
      const h = new THREE.Mesh(heartGeo(), glass(color, 0.7)); h.scale.set(0.42, 0.42, 0.42); h.castShadow = true; g.add(h);
      g.add(mesh(sphereGeo(), sm(lighten(color, 0.7), 0.3, 0, 0.9), 0.07, 0.05, 0.03, -0.1, 0.1, 0.1, false));
      glowSize = 1.3;
      break;
    }
    case 'moss': {
      const mm = sm(color, 0.9, 0, 0.5);
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4; const r = 0.05 + 0.04 * (i % 3);
        const b = mesh(sphereGeo(), mm, 0.14 - 0.01 * (i % 3), 0.1, 0.14, Math.sin(a) * r * 2, -0.1 + (i % 2) * 0.05, Math.cos(a) * r * 2);
        g.add(b);
      }
      for (let i = 0; i < 5; i++) g.add(mesh(lowSphereGeo(), sm('#eaffd0', 0.5, 0, 1), 0.035, 0.035, 0.035, Math.sin(i * 1.9) * 0.12, 0.0 + 0.04 * i % 3, Math.cos(i * 1.9) * 0.1, false));
      glowSize = 1.0;
      break;
    }
    case 'ring': {
      const band = mesh(cachedGeo('ringTorus', () => new THREE.TorusGeometry(0.5, 0.11, 8, 20)), sm(itemId === 'lost_ring' ? '#b8b8c0' : '#e8c860', 0.25, 0.8), 0.26, 0.26, 0.26, 0, 0, 0);
      band.rotation.x = Math.PI / 2 - 0.5; g.add(band);
      g.add(mesh(cachedGeo('ringGem', () => new THREE.OctahedronGeometry(0.5)), glass(color, 1.0), 0.11, 0.14, 0.11, 0, 0.17, 0.08, false));
      glowSize = 0.8;
      break;
    }
    case 'amulet':
    case 'charm': {
      const chain = mesh(cachedGeo('chainTorus', () => new THREE.TorusGeometry(0.5, 0.02, 6, 20)), sm('#d8c070', 0.3, 0.8), 0.3, 0.34, 0.3, 0, 0.1, 0, false); g.add(chain);
      g.add(mesh(cachedGeo('charmGem', () => new THREE.OctahedronGeometry(0.5)), glass(color, 0.8), 0.17, 0.22, 0.12, 0, -0.1, 0));
      g.add(mesh(cachedGeo('torusRing', () => new THREE.TorusGeometry(0.5, 0.06, 6, 14)), sm('#d8c070', 0.3, 0.8), 0.24, 0.3, 0.24, 0, -0.1, 0, false));
      glowSize = 1.0;
      break;
    }
    case 'lantern': {
      const frame = sm('#4a3a28', 0.6, 0.5);
      g.add(mesh(cylGeo(), frame, 0.22, 0.04, 0.22, 0, -0.16, 0)); g.add(mesh(cylGeo(), frame, 0.22, 0.04, 0.22, 0, 0.12, 0));
      g.add(mesh(coneGeo(), frame, 0.26, 0.12, 0.26, 0, 0.2, 0));
      g.add(mesh(cachedGeo('lanternGlass', () => new THREE.CylinderGeometry(0.5, 0.42, 1, 8, 1, true)), glass('#ffe9a0', 1.0), 0.2, 0.26, 0.2, 0, -0.02, 0, false));
      g.add(mesh(sphereGeo(), sm('#fff2b0', 0.3, 0, 2.0), 0.1, 0.12, 0.1, 0, -0.02, 0, false));
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; g.add(mesh(cylGeo(), frame, 0.015, 0.28, 0.015, Math.sin(a) * 0.1, -0.02, Math.cos(a) * 0.1, false)); }
      g.add(mesh(cachedGeo('lanternHandle', () => new THREE.TorusGeometry(0.5, 0.04, 6, 14, Math.PI)), frame, 0.16, 0.16, 0.16, 0, 0.24, 0, false));
      glowSize = 1.5;
      break;
    }
    case 'sigil': {
      const disc = mesh(cylGeo(), sm('#3a3f55', 0.5, 0.5), 0.36, 0.05, 0.36, 0, 0, 0); disc.rotation.x = Math.PI / 2; g.add(disc);
      const ring = mesh(cachedGeo('sigRing', () => new THREE.TorusGeometry(0.5, 0.05, 6, 24)), sm('#d8c070', 0.3, 0.8), 0.36, 0.36, 0.36, 0, 0, 0.0, false); g.add(ring);
      g.add(mesh(cachedGeo('sigGem', () => new THREE.OctahedronGeometry(0.5)), glass(color, 1.2), 0.2, 0.26, 0.1, 0, 0, 0.05, false));
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const sp = mesh(coneGeo(), glass(color, 0.9), 0.05, 0.1, 0.05, Math.sin(a) * 0.23, Math.cos(a) * 0.23, 0.03, false); sp.rotation.z = -a; g.add(sp); }
      glowSize = 1.4;
      break;
    }
    case 'pelt': {
      const fur = sm(color, 1);
      g.add(mesh(cachedGeo('peltBody', () => new THREE.SphereGeometry(0.5, 10, 6)), fur, 0.36, 0.06, 0.26, 0, -0.04, 0));
      g.add(mesh(sphereGeo(), fur, 0.12, 0.06, 0.12, 0.16, -0.04, 0.12)); g.add(mesh(sphereGeo(), fur, 0.12, 0.06, 0.12, -0.16, -0.04, 0.12));
      g.add(mesh(sphereGeo(), fur, 0.12, 0.06, 0.1, 0.15, -0.04, -0.12)); g.add(mesh(sphereGeo(), fur, 0.12, 0.06, 0.1, -0.15, -0.04, -0.12));
      g.add(mesh(sphereGeo(), sm(darken(color, 0.3), 1), 0.2, 0.07, 0.14, 0, -0.02, 0, false));
      glowSize = 0.6;
      break;
    }
    case 'armor': {
      const am = sm(color, 0.5, 0.35, itemId === 'crystal_plate' ? 0.4 : 0);
      g.add(latheMesh('pickupArmor', [[0.001, -0.2], [0.14, -0.2], [0.17, -0.05], [0.18, 0.08], [0.12, 0.17], [0.001, 0.2]], am, 0.6, 14));
      for (const s of [-1, 1]) g.add(mesh(sphereGeo(), am, 0.14, 0.1, 0.14, s * 0.2, 0.15, 0));
      g.add(mesh(boxGeo(), sm('#d2a546', 0.3, 0.6), 0.08, 0.3, 0.02, 0, 0.0, 0.11, false));
      glowSize = 1.1;
      break;
    }
    case 'sword':
    case 'axe': {
      const w = createWeaponModel(itemId);
      w.rotation.z = -0.8; w.scale.setScalar(0.45); w.position.y = -0.05;
      g.add(w);
      glowSize = 1.2;
      break;
    }
    default: {
      g.add(mesh(cachedGeo('gemOct', () => new THREE.OctahedronGeometry(0.5)), glass(color, 0.8), 0.28, 0.36, 0.28, 0, 0, 0));
    }
  }
  const glow = glowSprite(color, glowSize * 1.1, 0.5);
  g.add(glow);
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  return root;
}
