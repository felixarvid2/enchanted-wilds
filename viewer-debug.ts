import * as THREE from 'three';
import { createPlayerModel } from './src/assets/models/player';
import { createNpcModel } from './src/assets/models/npc';
import { createChestModel } from './src/assets/models/chest';
import { createPickupModel } from './src/assets/models/pickup';
import { createWeaponModel } from './src/assets/models/weapons';
import { createHeroAdventurerModel } from './src/assets/generated/hero';
import { createGlowingSwordModel } from './src/assets/generated/sword';
import { createTreasureChestModel } from './src/assets/generated/treasure_chest';
import { createVillagerModel } from './src/assets/generated/villager';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ITEMS } from './src/items/ItemDB';

const W = 1600, H = 900;
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false); canvas.width = W; canvas.height = H;
renderer.shadowMap.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#9fc4e8');
scene.add(new THREE.HemisphereLight('#bcd8ff', '#6a8a4a', 1.1));
const sun = new THREE.DirectionalLight('#fff0d0', 2.6); sun.position.set(3, 6, 4); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 20 }); scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 32), new THREE.MeshStandardMaterial({ color: '#7fb05a', roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const pm = new THREE.PMREMGenerator(renderer); const envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);

function pose(action: string, t = 0.5, speed = 0, time = 0, vy = 0) { return { action, actionT: t, speed, time, grounded: true, vy } as any; }

function build(item: any): { obj: THREE.Object3D; target: number; dist: number } {
  let obj: THREE.Object3D; let target = 0.9, dist = 5.2;
  switch (item.kind) {
    case 'hero': {
      const m = createPlayerModel(); m.setArmor?.(item.armor ?? 'traveler_tunic'); m.setWeapon(item.weapon === undefined ? 'iron_sword' : item.weapon);
      const p = pose(item.action ?? 'idle', item.t ?? 0.5, item.speed ?? 0, item.time ?? 0.3, item.vy ?? 0);
      for (let i = 0; i < 40; i++) { p.time = (item.time ?? 0.3) - (40 - i) * 0.001; m.update(p, 0.05); } p.time = item.time ?? 0.3; m.update(p, 0.001);
      if (item.flash) { m.flash!(); m.update(p, 0.01); }
      obj = m.root; break; }
    case 'npc': { const m = createNpcModel(item.look); m.setWeapon(null); const p = pose(item.action ?? 'idle', item.t ?? 0.5, 0, item.time ?? 1.2); for (let i = 0; i < 30; i++) m.update(p, 0.05); obj = m.root; target = 0.8; dist = 4.4; break; }
    case 'chest': { const m = createChestModel(item.tier); m.lid.rotation.x = -(item.open ?? 0) * 1.9; obj = m.root; target = 0.4; dist = 3.2; break; }
    case 'pickup': { obj = createPickupModel(item.id); target = 0.5; dist = 1.8; break; }
    case 'weapon': { obj = createWeaponModel(item.id); obj.position.y = 0.55; obj.rotation.z = 0.0; target = 0.7; dist = 3.2; break; }
    case 'gen': { const f: any = { hero: createHeroAdventurerModel, sword: createGlowingSwordModel, chest: createTreasureChestModel, villager: createVillagerModel }[item.id as string]; obj = f(); const b = new THREE.Box3().setFromObject(obj); obj.position.y = -b.min.y; target = (b.max.y - b.min.y) / 2; dist = (b.max.y - b.min.y) * 3 + 1.5; break; }
    default: throw new Error('kind');
  }
  if (item.dist) dist = item.dist; if (item.target !== undefined) target = item.target;
  return { obj, target, dist };
}

(window as any).sheet = (items: any[], cols: number) => {
  const rows = Math.ceil(items.length / cols); const cw = Math.floor(W / cols), ch = Math.floor(H / rows);
  renderer.setScissorTest(true); renderer.setClearColor('#9fc4e8'); renderer.clear();
  items.forEach((it, i) => {
    const { obj, target, dist } = build(it); scene.add(obj); scene.environment = it.kind === 'gen' ? envTex : null;
    const x = (i % cols) * cw, y = H - (Math.floor(i / cols) + 1) * ch;
    renderer.setViewport(x, y, cw, ch); renderer.setScissor(x, y, cw, ch);
    cam.aspect = cw / ch; cam.updateProjectionMatrix();
    const a = (it.angle ?? 0) * Math.PI / 180; const pitch = it.pitch ?? 0.12;
    cam.position.set(Math.sin(a) * dist, target + dist * pitch, Math.cos(a) * dist); cam.lookAt(0, target, 0);
    sun.position.set(3 + Math.sin(a) * 2, 6, 4 + Math.cos(a) * 2); sun.target.position.set(0, 0, 0);
    renderer.render(scene, cam); scene.remove(obj);
  });
  let tris = 0;
  return renderer.info.render.triangles;
};
(window as any).tris = (item: any) => { const { obj } = build(item); let n = 0; obj.traverse((o: any) => { if (o.isMesh) { const g = o.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3; } }); return Math.round(n); };
(window as any).ready = true;
