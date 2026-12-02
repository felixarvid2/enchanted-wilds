import * as THREE from 'three';
import type { DoorDef, SwitchDef } from '../WorldData';
import { Builder, TAU, foliageMaterial, hash2, timeU } from '../regions/common';

export interface SwitchModel {
  root: THREE.Group;
  /** Called every frame; `active` = switch has been activated. */
  update(active: boolean, time: number, dt: number): void;
}

export interface DoorModel {
  root: THREE.Group;
  /** openT: 0 closed .. 1 fully open (animated by the door logic). */
  update(openT: number, time: number, dt: number): void;
}

type V3 = [number, number, number];

// ------------------------------------------------------------------------------ shared helpers
let haloTex: THREE.CanvasTexture | null = null;
function halo(): THREE.CanvasTexture {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  haloTex = new THREE.CanvasTexture(c);
  haloTex.colorSpace = THREE.SRGBColorSpace;
  return haloTex;
}

function haloSprite(color: THREE.ColorRepresentation, size: number): THREE.Sprite {
  const m = new THREE.SpriteMaterial({ map: halo(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  s.renderOrder = 7;
  return s;
}

const solidMat = () => foliageMaterial({ roughness: 0.88 });

function glowMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true });
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

/** Strip the attributes foliage materials use but plain materials do not need. */
function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.deleteAttribute('aTint');
  g.deleteAttribute('aGlow');
  return g;
}

const flameMatFactory = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
function flameGeo(): THREE.BufferGeometry {
  const B = new Builder(4);
  B.jitter = 0;
  B.cone(0.42, 1.3, 7, ['#ff6a00', '#ffd060'], [0, 0, 0]);
  B.cone(0.26, 1.0, 6, ['#ffb030', '#fff4b0'], [0.04, 0, 0.02]);
  const g = B.build();
  g.deleteAttribute('normal');
  return plain(g);
}

const STONE: [string, string] = ['#6e6a78', '#a8a4b4'];
const STONE_D: [string, string] = ['#4a4654', '#7c788a'];
const MOSS: [string, string] = ['#3a6a38', '#7ab04a'];

// ------------------------------------------------------------------------------ switches
export function createSwitchModel(style: SwitchDef['style']): SwitchModel {
  switch (style) {
    case 'shrine':
      return shrineModel();
    case 'rune_pillar':
      return runePillarModel();
    case 'beacon':
      return beaconModel();
    default:
      return leverModel();
  }
}

function lerpTo(cur: number, target: number, dt: number, speed = 3): number {
  return cur + (target - cur) * Math.min(1, dt * speed);
}

function shrineModel(): SwitchModel {
  const root = new THREE.Group();
  const S = new Builder(1);
  S.cyl(2.3, 2.5, 0.4, 10, STONE_D);
  S.cyl(1.9, 2.1, 0.4, 10, STONE, [0, 0.4, 0]);
  S.cyl(1.5, 1.7, 0.3, 10, STONE_D, [0, 0.8, 0]);
  // stout carved pillar
  S.box(1.3, 2.4, 1.3, ['#8a869a', '#bab6c8'], [0, 1.1, 0]);
  S.box(1.7, 0.3, 1.7, STONE_D, [0, 3.5, 0]);
  S.box(1.5, 0.2, 1.5, STONE, [0, 3.8, 0]);
  // twin side braziers / curved arms
  for (const s of [-1, 1]) {
    S.cyl(0.14, 0.18, 1.5, 6, STONE, [s * 1.6, 0.8, 0]);
    S.box(0.5, 0.18, 0.5, STONE_D, [s * 1.6, 2.3, 0]);
  }
  // arch fragments behind
  S.box(0.5, 4.4, 0.7, STONE, [-1.9, 0.6, -1.0]);
  S.box(0.5, 4.4, 0.7, STONE, [1.9, 0.6, -1.0]);
  S.box(4.6, 0.55, 0.8, STONE_D, [0, 4.9, -1.0]);
  S.blob(0.6, MOSS, [-1.9, 5.0, -1.0], [1.5, 0.4, 1], 0.3, 1, 2);
  S.blob(0.7, MOSS, [1.2, 1.0, 1.2], [1.4, 0.4, 1], 0.3, 1, 3);
  const g = new THREE.Group();
  const solid = mesh(plain(S.build()), solidMat());
  g.add(solid);
  // sun emblem (glows when active)
  const E = new Builder(2);
  E.jitter = 0;
  E.cyl(0.62, 0.62, 0.14, 20, ['#ffd86a', '#fff0b0'], [0, 0, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    E.cone(0.1, 0.45, 4, ['#ffd86a', '#fff0b0'], [Math.cos(a) * 0.78, Math.sin(a) * 0.78, 0], [0, 0, a - Math.PI / 2]);
  }
  const emblem = mesh(plain(E.build()), glowMaterial(), false);
  emblem.position.set(0, 2.35, 0.72);
  g.add(emblem);
  const emblem2 = emblem.clone();
  emblem2.position.z = -0.72;
  emblem2.rotation.y = Math.PI;
  g.add(emblem2);
  const flameG = flameGeo();
  const fm = flameMatFactory();
  const flames = [new THREE.Mesh(flameG, fm), new THREE.Mesh(flameG, fm)];
  flames[0].position.set(-1.6, 2.4, 0);
  flames[1].position.set(1.6, 2.4, 0);
  flames.forEach((f) => (f.scale.setScalar(0.001)));
  g.add(...flames);
  const h = haloSprite('#ffe28a', 8);
  h.position.set(0, 2.6, 0);
  g.add(h);
  root.add(g);
  // runes glowing on the pedestal ring
  const ring = new Builder(3);
  ring.jitter = 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    ring.box(0.5, 0.05, 0.3, ['#ffd86a', '#fff0b0'], [Math.cos(a) * 2.0, 0, Math.sin(a) * 2.0], [0, -a + Math.PI / 2, 0]);
  }
  const ringMat = glowMaterial();
  const ringMesh = mesh(plain(ring.build()), ringMat, false);
  ringMesh.position.y = 0.82;
  g.add(ringMesh);
  let k = 0.12;
  let fl = 0;
  const em = (emblem.material as THREE.MeshBasicMaterial);
  return {
    root,
    update(active, time, dt) {
      k = lerpTo(k, active ? 1.0 : 0.1, dt, 2);
      fl = lerpTo(fl, active ? 1 : 0, dt, 1.6);
      const pulse = 1 + (active ? 0.18 * Math.sin(time * 3) : 0);
      em.color.setScalar(k * 1.5 * pulse + 0.1);
      ringMat.color.setScalar(k * 1.3 * pulse + 0.1);
      h.material.opacity = k * (active ? 0.9 + 0.1 * Math.sin(time * 2.5) : 0.15);
      h.scale.setScalar(5 + k * 6);
      flames.forEach((f, i) => {
        const s = fl * (0.9 + 0.15 * Math.sin(time * 11 + i * 2));
        f.scale.set(s * 0.8, s * (1 + 0.15 * Math.sin(time * 9 + i)), s * 0.8);
        f.rotation.y = time * 1.3 + i;
      });
      emblem.rotation.z = time * 0.2 * (active ? 1 : 0);
    },
  };
}

function runePillarModel(): SwitchModel {
  const root = new THREE.Group();
  const S = new Builder(11);
  S.cyl(2.0, 2.2, 0.35, 8, STONE_D);
  S.cyl(1.5, 1.8, 0.3, 8, STONE, [0, 0.35, 0]);
  S.box(1.5, 3.2, 1.5, ['#58547a', '#8a86b0'], [0, 0.65, 0]);
  S.box(1.2, 1.4, 1.2, ['#6a66a0', '#a09cd0'], [0, 3.85, 0]);
  S.box(1.7, 0.3, 1.7, STONE_D, [0, 3.6, 0]);
  S.box(1.5, 0.25, 1.5, STONE_D, [0, 0.55, 0]);
  S.cone(0.9, 0.9, 4, STONE, [0, 5.25, 0], [0, Math.PI / 4, 0]);
  const g = new THREE.Group();
  g.add(mesh(plain(S.build()), solidMat()));
  // glyph glows on 4 faces
  const R = new Builder(12);
  R.jitter = 0;
  const glyph = (x: number, y: number, z: number, ry: number) => {
    const c: [string, string] = ['#6ab8ff', '#e0f4ff'];
    R.box(0.16, 1.9, 0.05, c, [x, y, z], [0, ry, 0]);
    R.box(0.9, 0.16, 0.05, c, [x, y + 0.5, z], [0, ry, 0]);
    R.box(0.16, 0.7, 0.05, c, [x + Math.cos(ry) * 0.3, y - 0.3, z - Math.sin(ry) * 0.3], [0, ry, 0]);
    R.box(0.5, 0.14, 0.05, c, [x - Math.cos(ry) * 0.15, y - 0.8, z + Math.sin(ry) * 0.15], [0, ry, 0]);
  };
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const nx = Math.sin(a);
    const nz = Math.cos(a);
    glyph(nx * 0.78, 1.9, nz * 0.78, a);
  }
  const glyphMat = glowMaterial();
  g.add(mesh(plain(R.build()), glyphMat, false));
  // floating crystal
  const C = new Builder(13);
  C.jitter = 0.04;
  C.cone(0.45, 0.9, 6, ['#6ab8ff', '#e8f6ff'], [0, 0, 0]);
  C.cone(0.45, 0.9, 6, ['#6ab8ff', '#e8f6ff'], [0, 0, 0], [Math.PI, 0, 0]);
  const crystalMat = glowMaterial();
  const crystal = mesh(plain(C.build()), crystalMat, false);
  crystal.position.y = 6.6;
  g.add(crystal);
  const h = haloSprite('#7ab8ff', 6);
  h.position.y = 6.6;
  g.add(h);
  // floor rune ring
  const F = new Builder(14);
  F.jitter = 0;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    F.box(0.6, 0.05, 0.28, ['#6ab8ff', '#e0f4ff'], [Math.cos(a) * 2.8, 0, Math.sin(a) * 2.8], [0, -a + Math.PI / 2, 0]);
  }
  const floorMat = glowMaterial();
  const floor = mesh(plain(F.build()), floorMat, false);
  floor.position.y = 0.08;
  g.add(floor);
  root.add(g);
  let k = 0.1;
  return {
    root,
    update(active, time, dt) {
      k = lerpTo(k, active ? 1 : 0.07, dt, 2);
      const p = active ? 1 + 0.2 * Math.sin(time * 3) : 1;
      glyphMat.color.setScalar(k * 1.6 * p + 0.08);
      floorMat.color.setScalar(k * 1.2 * p + 0.06);
      crystalMat.color.setScalar(k * 1.6 + 0.25);
      crystal.rotation.y = time * (active ? 2.2 : 0.5);
      crystal.position.y = 6.6 + Math.sin(time * 1.6) * 0.18;
      h.position.y = crystal.position.y;
      h.material.opacity = k * 0.8 + 0.05;
      h.scale.setScalar(3 + k * 5);
    },
  };
}

function beaconModel(): SwitchModel {
  const root = new THREE.Group();
  const S = new Builder(21);
  S.cyl(1.4, 1.6, 0.4, 8, STONE_D);
  S.cyl(0.85, 1.1, 2.2, 8, STONE, [0, 0.4, 0]);
  S.cyl(1.05, 0.9, 0.3, 8, STONE_D, [0, 2.6, 0]);
  // iron brazier
  const iron: [string, string] = ['#24242c', '#4a4a56'];
  S.cyl(0.18, 0.28, 0.6, 6, iron, [0, 2.9, 0]);
  S.cyl(1.0, 0.45, 0.8, 10, iron, [0, 3.5, 0]);
  S.cyl(1.12, 1.12, 0.1, 10, ['#6a6a76', '#8a8a96'], [0, 4.25, 0]);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + 0.4;
    S.cyl(0.07, 0.09, 1.2, 4, iron, [Math.cos(a) * 0.95, 2.9, Math.sin(a) * 0.95], [Math.cos(a) * 0.15, 0, -Math.sin(a) * 0.15]);
  }
  // unlit logs
  for (let i = 0; i < 4; i++) S.cyl(0.12, 0.14, 1.3, 5, ['#2a1c12', '#4a3626'], [0, 4.2, 0], [Math.PI / 2 - 0.3, (i / 4) * TAU, 0]);
  S.blob(0.6, MOSS, [0.9, 0.5, 0.8], [1.4, 0.4, 1], 0.3, 1, 4);
  const g = new THREE.Group();
  g.add(mesh(plain(S.build()), solidMat()));
  const fg = flameGeo();
  const fm = flameMatFactory();
  const flames: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Mesh(fg, fm);
    const a = (i / 5) * TAU;
    f.position.set(i === 0 ? 0 : Math.cos(a) * 0.45, 4.3, i === 0 ? 0 : Math.sin(a) * 0.45);
    f.scale.setScalar(0.001);
    flames.push(f);
    g.add(f);
  }
  const h = haloSprite('#ffb040', 10);
  h.position.y = 5.3;
  g.add(h);
  // embers
  const N = 22;
  const ePos = new Float32Array(N * 3);
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
  const eMat = new THREE.PointsMaterial({ color: '#ffd070', size: 0.22, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const embers = new THREE.Points(eGeo, eMat);
  embers.frustumCulled = false;
  g.add(embers);
  root.add(g);
  let fl = 0;
  let burst = 0;
  return {
    root,
    update(active, time, dt) {
      const prev = fl;
      fl = lerpTo(fl, active ? 1 : 0, dt, 1.8);
      if (active && prev < 0.5 && fl >= 0.5) burst = 1;
      burst = Math.max(0, burst - dt * 1.6);
      const over = 1 + burst * 0.9;
      flames.forEach((f, i) => {
        const base = (i === 0 ? 1.4 : 1.0) * fl * over;
        const flick = 1 + 0.18 * Math.sin(time * 12 + i * 1.9) + 0.1 * Math.sin(time * 19 + i);
        f.scale.set(base * 0.9, base * flick * 1.2, base * 0.9);
        f.rotation.y = time * 1.5 + i;
      });
      h.material.opacity = fl * (0.7 + 0.2 * Math.sin(time * 9)) + 0.0;
      h.scale.setScalar(4 + fl * 8 * over);
      eMat.opacity = fl;
      embers.visible = fl > 0.02;
      if (embers.visible) {
        for (let i = 0; i < N; i++) {
          const t = (time * (0.35 + hash2(i, 1) * 0.3) + hash2(i, 2)) % 1;
          ePos[i * 3] = Math.sin(i * 12.9 + time * 0.8) * 0.5 * (0.4 + t);
          ePos[i * 3 + 1] = 4.4 + t * 4.2;
          ePos[i * 3 + 2] = Math.cos(i * 7.7 + time * 0.7) * 0.5 * (0.4 + t);
        }
        eGeo.attributes.position.needsUpdate = true;
      }
    },
  };
}

function leverModel(): SwitchModel {
  const root = new THREE.Group();
  const S = new Builder(31);
  S.cyl(1.2, 1.4, 0.4, 8, STONE_D);
  S.box(1.6, 1.0, 0.8, STONE, [0, 0.4, 0]);
  S.box(0.7, 0.2, 1.2, STONE_D, [0, 1.4, 0]);
  const g = new THREE.Group();
  g.add(mesh(plain(S.build()), solidMat()));
  const handle = new THREE.Group();
  const H = new Builder(32);
  H.cyl(0.07, 0.07, 1.7, 6, ['#6a6a76', '#8a8a96']);
  H.sphere(0.2, 1, ['#c83a3a', '#ff7a6a'], [0, 1.75, 0]);
  handle.add(mesh(plain(H.build()), solidMat()));
  handle.position.set(0, 1.35, 0);
  g.add(handle);
  root.add(g);
  let a = -0.7;
  return {
    root,
    update(active, _t, dt) {
      a = lerpTo(a, active ? 0.7 : -0.7, dt, 6);
      handle.rotation.z = a;
    },
  };
}

// ------------------------------------------------------------------------------ doors
export function createDoorModel(style: DoorDef['style'], width: number): DoorModel {
  switch (style) {
    case 'gate_wood':
      return brambleGate(width);
    case 'gate_crystal':
      return crystalGate(width);
    case 'fog_barrier':
      return fogBarrier(width);
    case 'castle_gate':
      return castleGate(width);
    case 'crystal_barrier':
      return crystalBarrier(width);
    default:
      return templeDoor(width);
  }
}

function brambleGate(width: number): DoorModel {
  const root = new THREE.Group();
  const gate = new THREE.Group();
  const hgt = 6.2;
  const W = new Builder(41);
  const wood: [string, string] = ['#4a3220', '#7a5636'];
  // posts
  for (const s of [-1, 1]) {
    W.cyl(0.55, 0.65, hgt + 1.2, 7, wood, [s * (width / 2 - 0.5), -0.4, 0]);
    W.cone(0.55, 0.9, 7, wood, [s * (width / 2 - 0.5), hgt + 0.8, 0]);
  }
  // planks
  const n = Math.round(width / 0.7);
  for (let i = 0; i < n; i++) {
    const x = -width / 2 + 0.8 + (i + 0.5) * ((width - 1.6) / n);
    const hh = hgt * (0.8 + hash2(i, 3) * 0.25);
    W.box((width - 1.6) / n - 0.05, hh, 0.35, i % 2 ? wood : ['#5a3e26', '#8a6842'], [x, 0, hash2(i, 1) * 0.1]);
    W.cone(0.18, 0.5, 4, '#6a4a2a', [x, hh, 0]);
  }
  for (const y of [1.2, 3.0, 4.8]) W.box(width - 1.0, 0.28, 0.2, '#2a2a30', [0, y, 0.25]);
  const gateMesh = mesh(plain(W.build()), solidMat());
  gate.add(gateMesh);
  // brambles (green/dark with thorns)
  const Bm = new Builder(42);
  Bm.jitter = 0.12;
  const thornCol: [string, string] = ['#3a2a30', '#8a3a48'];
  for (let i = 0; i < 16; i++) {
    const x0 = -width / 2 + hash2(i, 5) * width;
    const pts: V3[] = [];
    for (let k = 0; k < 6; k++) {
      const t = k / 5;
      pts.push([x0 + Math.sin(t * 5 + i) * 0.9, 0.3 + t * (hgt - 0.5) * (0.6 + hash2(i, 6) * 0.5), 0.35 + Math.cos(t * 4 + i * 2) * 0.28]);
    }
    Bm.tube(pts, [0.16, 0.15, 0.13, 0.11, 0.08, 0.04], 5, ['#2a3a20', '#5a7a30']);
    for (let k = 1; k < 5; k++) {
      const p = pts[k];
      Bm.cone(0.07, 0.34, 4, thornCol, [p[0], p[1], p[2] + 0.1], [Math.PI / 2 + hash2(i, k) - 0.5, hash2(k, i) * 6, 0]);
    }
    if (i % 3 === 0) Bm.sphere(0.2, 1, ['#8a2a9a', '#e060d8'], [pts[3][0], pts[3][1], pts[3][2] + 0.2]);
  }
  // heavy bramble band across the middle
  for (let i = 0; i < 8; i++) {
    const y = 0.8 + i * 0.7;
    Bm.blob(0.65, ['#2a3a20', '#6a8a38'], [-width / 2 + hash2(i, 9) * width, y, 0.3], [2.2, 0.7, 0.9], 0.3, 1, i);
  }
  const bramMat = foliageMaterial({ roughness: 0.9, emissive: '#6a1a8a', emissiveIntensity: 0.0, tint: true });
  // emissive pulse needs its own material instance so the shared cache is untouched
  const bm = bramMat.clone();
  bm.emissive = new THREE.Color('#5a1a7a');
  const bramGeo = plain(Bm.build());
  const bramble = mesh(bramGeo, bm);
  gate.add(bramble);
  root.add(gate);
  return {
    root,
    update(openT, time) {
      const e = openT * openT;
      gate.position.y = -e * (hgt + 1.5);
      bramble.scale.set(1, Math.max(0.01, 1 - openT * 1.4), 1 + openT * 0.2);
      bramble.rotation.z = openT * 0.1 * Math.sin(time * 14);
      bm.emissiveIntensity = openT > 0 ? 0 : 0.25 + 0.15 * Math.sin(time * 1.8);
      bramble.visible = openT < 0.7;
      root.visible = openT < 0.995;
    },
  };
}

function crystalGate(width: number): DoorModel {
  const root = new THREE.Group();
  const hgt = 7;
  const S = new Builder(51);
  for (const s of [-1, 1]) {
    S.box(1.4, hgt + 1.5, 1.6, STONE, [s * (width / 2 + 0.2), -0.4, 0]);
    S.box(1.8, 0.5, 2.0, STONE_D, [s * (width / 2 + 0.2), hgt + 1.1, 0]);
  }
  S.box(width + 2.4, 1.0, 1.8, STONE, [0, hgt + 1.0, 0]);
  S.box(width + 2.0, 0.4, 2.0, STONE_D, [0, hgt + 2.0, 0]);
  const frame = mesh(plain(S.build()), solidMat());
  root.add(frame);
  // crystal bars
  const bars: { m: THREE.Mesh; vx: number; vy: number; vz: number; spin: number; base: V3 }[] = [];
  const n = Math.round(width / 0.9);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.1, emissive: '#6a4aff', emissiveIntensity: 0.55, transparent: true, opacity: 1 });
  const barGeos: THREE.BufferGeometry[] = [];
  for (let v = 0; v < 3; v++) {
    const B = new Builder(52 + v);
    B.jitter = 0.05;
    const h = hgt * (0.9 + v * 0.07);
    B.cyl(0.32, 0.36, h * 0.8, 6, ['#6a5ad8', '#b9a8ff']);
    B.cone(0.32, h * 0.25, 6, ['#b9a8ff', '#f4eeff'], [0, h * 0.8, 0]);
    barGeos.push(plain(B.build()));
  }
  for (let i = 0; i < n; i++) {
    const x = -width / 2 + 0.6 + (i + 0.5) * ((width - 1.2) / n);
    const m = mesh(barGeos[i % 3], mat);
    m.position.set(x, 0, 0);
    root.add(m);
    bars.push({ m, vx: (hash2(i, 1) - 0.5) * 4, vy: 1 + hash2(i, 2) * 3, vz: 1 + hash2(i, 3) * 4, spin: (hash2(i, 4) - 0.5) * 4, base: [x, 0, 0] });
  }
  // cross bars (crystal)
  const crossGeo = (() => {
    const B = new Builder(60);
    B.cyl(0.18, 0.18, width - 0.8, 6, ['#6a5ad8', '#b9a8ff'], [0, 0, 0], [0, 0, Math.PI / 2]);
    return plain(B.build());
  })();
  const crosses = [2.2, 4.4].map((y) => {
    const c = mesh(crossGeo, mat);
    c.position.set(0, y, 0.1);
    root.add(c);
    return c;
  });
  const h = haloSprite('#9a8aff', width * 0.9);
  h.position.set(0, hgt * 0.5, 0.4);
  root.add(h);
  return {
    root,
    update(openT, time) {
      const e = openT;
      mat.opacity = 1 - Math.max(0, (e - 0.55) / 0.45);
      mat.emissiveIntensity = 0.55 + 0.25 * Math.sin(time * 2) + e * 1.5;
      bars.forEach((b, i) => {
        const t = Math.min(1, e * 1.4);
        b.m.position.set(b.base[0] + b.vx * t * t * 0.8, -t * t * (6 + i % 3) + b.vy * t * (1 - t) * 2, b.vz * t * t);
        b.m.rotation.set(b.spin * t, b.spin * 0.4 * t, b.spin * 0.7 * t);
      });
      crosses.forEach((c, i) => {
        c.position.y = 2.2 + i * 2.2 - e * e * 8;
        c.rotation.z = e * (i ? 1.2 : -1.2);
      });
      h.material.opacity = (1 - e) * (0.35 + 0.15 * Math.sin(time * 2.4));
      h.visible = e < 0.9;
      mat.visible = e < 0.99;
      crosses.forEach((c) => (c.visible = e < 0.99));
      bars.forEach((b) => (b.m.visible = e < 0.99));
    },
  };
}

function fogBarrier(width: number): DoorModel {
  const root = new THREE.Group();
  const hgt = 8;
  const uniforms = { uTime: timeU, uOpen: { value: 0 }, uSize: { value: new THREE.Vector2(width, hgt) } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uOpen; uniform vec2 uSize; varying vec2 vUv;
      float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += vn(p) * a; p = p * 2.03 + 7.3; a *= 0.5; } return s; }
      void main(){
        vec2 p = vUv * uSize * 0.22;
        float t = uTime;
        vec2 q = vec2(fbm(p + vec2(t * 0.15, -t * 0.1)), fbm(p + vec2(5.2, 1.3) - t * 0.12));
        float n = fbm(p * 1.4 + q * 2.2 + vec2(-t * 0.18, t * 0.25));
        float swirl = fbm(p * 2.2 + q * 3.0 - t * 0.3);
        vec3 deep = vec3(0.10, 0.02, 0.2);
        vec3 mid = vec3(0.45, 0.12, 0.7);
        vec3 hi = vec3(0.85, 0.5, 1.0);
        vec3 col = mix(deep, mid, smoothstep(0.25, 0.65, n));
        col = mix(col, hi, smoothstep(0.55, 0.9, swirl) * 0.8);
        float edge = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.65, vUv.y) * smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.93, vUv.x);
        float dissolve = smoothstep(uOpen * 1.3 - 0.15, uOpen * 1.3, n * 0.85 + 0.15 * swirl);
        float alpha = (0.35 + 0.55 * smoothstep(0.2, 0.75, n)) * edge * dissolve;
        gl_FragColor = vec4(col * (1.0 + (1.0 - dissolve) * 3.0), alpha);
        if (gl_FragColor.a < 0.01) discard;
      }`,
  });
  const plane = new THREE.PlaneGeometry(width, hgt, 1, 1);
  const layers: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(plane, i === 0 ? mat : mat);
    m.position.set(0, hgt / 2, (i - 1) * 0.5);
    m.renderOrder = 8 + i;
    layers.push(m);
    root.add(m);
  }
  // wisps
  const N = 90;
  const pos = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pm = new THREE.PointsMaterial({ color: '#c890ff', size: 0.5, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const wisps = new THREE.Points(geo, pm);
  wisps.frustumCulled = false;
  root.add(wisps);
  // cursed posts
  const S = new Builder(61);
  for (const s of [-1, 1]) {
    S.cyl(0.5, 0.7, hgt + 1, 6, ['#2a2430', '#5a4a68'], [s * (width / 2 + 0.3), -0.2, 0]);
    S.cone(0.5, 1.0, 6, ['#3a2a48', '#7a5a98'], [s * (width / 2 + 0.3), hgt + 0.8, 0]);
  }
  const posts = mesh(plain(S.build()), solidMat());
  root.add(posts);
  return {
    root,
    update(openT, time) {
      uniforms.uOpen.value = openT;
      for (let i = 0; i < N; i++) {
        const t = (time * (0.12 + hash2(i, 1) * 0.15) + hash2(i, 2)) % 1;
        pos[i * 3] = (hash2(i, 3) - 0.5) * width + Math.sin(time * 0.8 + i) * 0.8;
        pos[i * 3 + 1] = t * hgt;
        pos[i * 3 + 2] = Math.cos(time * 0.6 + i * 1.7) * 0.9;
      }
      geo.attributes.position.needsUpdate = true;
      pm.opacity = 0.8 * (1 - openT);
      layers.forEach((l) => (l.visible = openT < 0.98));
      wisps.visible = openT < 0.95;
    },
  };
}

function castleGate(width: number): DoorModel {
  const root = new THREE.Group();
  const hgt = Math.min(11, width * 0.72);
  const leaf = (side: -1 | 1): { g: THREE.Group; pivot: THREE.Mesh } => {
    const pivot = new THREE.Group();
    pivot.position.set(side * (width / 2), 0, 0);
    const lw = width / 2;
    const B = new Builder(71 + side);
    const dark: [string, string] = ['#2a1a2e', '#4a2e48'];
    // planks
    const n = 6;
    for (let i = 0; i < n; i++) {
      B.box(lw / n - 0.04, hgt, 0.5, i % 2 ? dark : ['#34223a', '#563858'], [-side * (lw * (i + 0.5)) / n, 0, 0]);
    }
    // iron straps and gold studs
    for (const y of [1.2, hgt * 0.5, hgt - 1.4]) {
      B.box(lw, 0.42, 0.62, ['#1a1a22', '#3a3a46'], [-side * lw / 2, y, 0]);
      for (let k = 0; k < 5; k++) B.sphere(0.1, 1, '#ffcf5a', [-side * (0.5 + k * ((lw - 0.9) / 4)), y, 0.34]);
    }
    // ornate vertical gold band at the meeting edge + arched upper trim
    B.box(0.3, hgt, 0.7, ['#c8a030', '#ffe080'], [-side * 0.15, 0, 0]);
    B.cone(0.45, 1.4, 4, ['#c8a030', '#ffe080'], [-side * 0.15, hgt, 0], [0, Math.PI / 4, 0]);
    // ring handle
    B.cyl(0.4, 0.4, 0.14, 12, ['#c8a030', '#ffe080'], [-side * 0.9, hgt * 0.45, 0.4], [Math.PI / 2, 0, 0]);
    B.sphere(0.2, 1, '#ffcf5a', [-side * 0.9, hgt * 0.45, 0.45]);
    pivot.add(mesh(plain(B.build()), solidMat()));
    // glowing sigil
    const G = new Builder(75 + side);
    G.jitter = 0;
    G.cyl(0.65, 0.65, 0.08, 6, side < 0 ? ['#7ab8ff', '#e0f0ff'] : ['#2affc0', '#d0fff0'], [-side * 1.6, hgt * 0.62, 0.36], [Math.PI / 2, 0, 0]);
    G.cyl(0.42, 0.42, 0.1, 6, ['#ffd86a', '#fff0b0'], [-side * 1.6, hgt * 0.62, 0.37], [Math.PI / 2, 0, 0]);
    const gm = glowMaterial();
    const glowMesh = mesh(plain(G.build()), gm, false);
    pivot.add(glowMesh);
    root.add(pivot);
    return { g: pivot, pivot: glowMesh };
  };
  const L = leaf(-1);
  const Rr = leaf(1);
  // door frame sills
  const S = new Builder(79);
  S.box(width + 1, 0.4, 2.2, STONE_D, [0, -0.2, 0]);
  const sill = mesh(plain(S.build()), solidMat());
  root.add(sill);
  const gms = [L.pivot.material, Rr.pivot.material] as THREE.MeshBasicMaterial[];
  return {
    root,
    update(openT, time) {
      const e = openT < 0.5 ? 2 * openT * openT : 1 - Math.pow(-2 * openT + 2, 2) / 2;
      const ang = e * 1.75;
      L.g.rotation.y = ang;
      Rr.g.rotation.y = -ang;
      const k = openT > 0 ? 1.6 + Math.sin(time * 3) * 0.2 : 0.55 + 0.25 * Math.sin(time * 1.7);
      gms.forEach((m) => m.color.setScalar(k));
    },
  };
}

function crystalBarrier(width: number): DoorModel {
  const root = new THREE.Group();
  const shards: { m: THREE.Mesh; dir: THREE.Vector3; spin: THREE.Vector3; base: V3; baseScale: number }[] = [];
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.1, emissive: '#c060ff', emissiveIntensity: 0.6, transparent: true, opacity: 1 });
  const cols: [string, string][] = [['#6a5ad8', '#d0c8ff'], ['#d858c0', '#ffd0f4'], ['#4a8ae0', '#c8e8ff']];
  const n = Math.round(width * 1.8);
  for (let i = 0; i < n; i++) {
    const B = new Builder(80 + i);
    B.jitter = 0.05;
    const h = 2.4 + hash2(i, 1) * 3.2;
    const r = 0.45 + hash2(i, 2) * 0.35;
    const c = cols[i % 3];
    B.cyl(r, r * 1.1, h * 0.65, 6, c);
    B.cone(r, h * 0.4, 6, [c[1], '#ffffff'], [0, h * 0.65, 0]);
    const m = mesh(plain(B.build()), mat);
    const x = -width / 2 + 0.5 + (i / Math.max(1, n - 1)) * (width - 1) + (hash2(i, 5) - 0.5) * 0.5;
    const z = (hash2(i, 6) - 0.5) * 1.6;
    m.position.set(x, -0.2, z);
    m.rotation.set((hash2(i, 7) - 0.5) * 0.5, hash2(i, 8) * 6, (hash2(i, 9) - 0.5) * 0.5);
    root.add(m);
    shards.push({ m, dir: new THREE.Vector3((hash2(i, 10) - 0.5) * 5, 3 + hash2(i, 11) * 5, 2 + hash2(i, 12) * 5), spin: new THREE.Vector3((hash2(i, 13) - 0.5) * 6, (hash2(i, 14) - 0.5) * 6, (hash2(i, 15) - 0.5) * 6), base: [x, -0.2, z], baseScale: 1 });
  }
  // a second, lower dense row to make it feel solid
  for (let i = 0; i < n; i++) {
    const B = new Builder(120 + i);
    const h = 1.2 + hash2(i, 21) * 1.6;
    B.cone(0.5, h, 5, cols[(i + 1) % 3], [0, 0, 0]);
    const m = mesh(plain(B.build()), mat);
    const x = -width / 2 + 0.3 + (i / Math.max(1, n - 1)) * (width - 0.6);
    m.position.set(x, -0.1, 0.9 + hash2(i, 22) * 0.4);
    root.add(m);
    shards.push({ m, dir: new THREE.Vector3((hash2(i, 23) - 0.5) * 6, 2 + hash2(i, 24) * 4, 3 + hash2(i, 25) * 4), spin: new THREE.Vector3((hash2(i, 26) - 0.5) * 8, 0, (hash2(i, 27) - 0.5) * 8), base: [x, -0.1, m.position.z], baseScale: 1 });
  }
  const h = haloSprite('#d890ff', width * 1.4);
  h.position.set(0, 1.6, 0.2);
  root.add(h);
  return {
    root,
    update(openT, time) {
      mat.emissiveIntensity = 0.55 + 0.25 * Math.sin(time * 2.2) + openT * 2;
      mat.opacity = 1 - Math.max(0, (openT - 0.5) / 0.5);
      const t = Math.min(1, openT * 1.5);
      shards.forEach((s) => {
        s.m.position.set(s.base[0] + s.dir.x * t * t, s.base[1] + s.dir.y * t - 9 * t * t * 0.6, s.base[2] + s.dir.z * t * t);
        s.m.rotation.x += s.spin.x * 0.016 * t;
        s.m.rotation.z += s.spin.z * 0.016 * t;
        s.m.scale.setScalar(1 - t * 0.7);
        s.m.visible = openT < 0.99;
      });
      h.material.opacity = (1 - openT) * (0.4 + 0.15 * Math.sin(time * 2.4));
      h.visible = openT < 0.9;
    },
  };
}

function templeDoor(width: number): DoorModel {
  const root = new THREE.Group();
  const hgt = Math.min(10, width * 0.85);
  const S = new Builder(91);
  const stone: [string, string] = ['#56665c', '#92a89a'];
  const dark: [string, string] = ['#36423a', '#667a6c'];
  for (const s of [-1, 1]) {
    S.box(1.6, hgt + 2.4, 2.2, dark, [s * (width / 2 + 0.4), -0.5, 0]);
    S.box(2.0, 0.6, 2.6, stone, [s * (width / 2 + 0.4), hgt + 1.9, 0]);
  }
  S.box(width + 3.2, 1.6, 2.6, dark, [0, hgt + 0.4, 0]);
  S.blob(0.8, MOSS, [-width / 2, hgt + 2.2, 0.5], [1.5, 0.5, 1], 0.3, 1, 3);
  const frame = mesh(plain(S.build()), solidMat());
  root.add(frame);
  const slabGroup = new THREE.Group();
  const B = new Builder(92);
  B.box(width, hgt, 1.2, stone, [0, 0, 0]);
  B.box(width - 0.8, 0.5, 1.4, dark, [0, 0.4, 0]);
  B.box(width - 0.8, 0.5, 1.4, dark, [0, hgt - 0.9, 0]);
  B.box(0.5, hgt - 1.2, 1.4, dark, [0, 0.4, 0]);
  B.blob(0.7, MOSS, [width * 0.3, hgt, 0.2], [1.6, 0.4, 1], 0.3, 1, 6);
  slabGroup.add(mesh(plain(B.build()), solidMat()));
  // glyphs
  const G = new Builder(93);
  G.jitter = 0;
  for (let i = 0; i < 12; i++) {
    const side = i < 6 ? -1 : 1;
    const row = i % 6;
    const x = side * (width * 0.18 + (row % 2) * width * 0.12);
    const y = 1.3 + Math.floor(row / 2) * (hgt - 2.8) / 2.4;
    const c: [string, string] = ['#2affc0', '#d0fff0'];
    G.box(0.8 + hash2(i, 1) * 0.6, 0.12, 0.05, c, [x, y, 0.62]);
    G.box(0.12, 0.7 + hash2(i, 2) * 0.5, 0.05, c, [x + 0.3, y, 0.62]);
    G.box(0.5, 0.12, 0.05, c, [x - 0.2, y + 0.6, 0.62]);
  }
  G.cyl(1.0, 1.0, 0.06, 16, ['#2affc0', '#d0fff0'], [0, hgt * 0.55, 0.62], [Math.PI / 2, 0, 0]);
  const gm = glowMaterial();
  slabGroup.add(mesh(plain(G.build()), gm, false));
  const h = haloSprite('#2affc0', width);
  h.position.set(0, hgt * 0.5, 1.0);
  slabGroup.add(h);
  root.add(slabGroup);
  let rumble = 0;
  return {
    root,
    update(openT, time, dt) {
      const e = openT * openT * (3 - 2 * openT);
      slabGroup.position.y = -e * (hgt + 0.5);
      rumble = openT > 0 && openT < 1 ? 1 : 0;
      slabGroup.position.x = rumble * Math.sin(time * 60) * 0.03;
      gm.color.setScalar(openT > 0 ? 1.6 : 0.55 + 0.2 * Math.sin(time * 1.5));
      h.material.opacity = (1 - openT) * (0.25 + 0.1 * Math.sin(time * 1.9));
      void dt;
    },
  };
}
