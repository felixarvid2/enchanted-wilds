import * as THREE from 'three';
import { WORLD_HALF_SIZE } from '../core/types';
import type { Physics } from './Physics';
import { regionAt } from './Terrain';
import { fbm } from '../core/noise';
import type { Quality } from '../core/Settings';

/**
 * Builds the chunked terrain mesh from the cached heightfield.
 * (Baseline vertex-colour implementation.)
 */
const REGION_COLORS: Record<string, [string, string]> = {
  forest: ['#3f8f3a', '#6cbf4a'],
  plains: ['#8fc24a', '#d8c25a'],
  valley: ['#6a8f9a', '#9a8fd0'],
  swamp: ['#3d5a3a', '#5a6b3a'],
  castle: ['#7a9a6a', '#a8b890'],
};

export function buildTerrainMesh(scene: THREE.Scene, physics: Physics, quality: Quality): THREE.Group {
  const group = new THREE.Group();
  group.name = 'terrain';
  const step = quality === 'low' ? 4 : 2;
  const chunks = 8;
  const size = WORLD_HALF_SIZE * 2;
  const chunkSize = size / chunks;
  const segs = Math.round(chunkSize / step);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const cA = new THREE.Color();
  const cB = new THREE.Color();
  const rock = new THREE.Color('#8a8478');
  for (let cz = 0; cz < chunks; cz++)
    for (let cx = 0; cx < chunks; cx++) {
      const geo = new THREE.PlaneGeometry(chunkSize, chunkSize, segs, segs);
      geo.rotateX(-Math.PI / 2);
      const ox = -WORLD_HALF_SIZE + (cx + 0.5) * chunkSize;
      const oz = -WORLD_HALF_SIZE + (cz + 0.5) * chunkSize;
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) + ox;
        const z = pos.getZ(i) + oz;
        const h = physics.terrainHeight(x, z);
        pos.setY(i, h);
        const reg = regionAt(x, z);
        const [a, b] = REGION_COLORS[reg];
        cA.set(a);
        cB.set(b);
        cA.lerp(cB, 0.5 + fbm(x * 0.05, z * 0.05, 2) * 0.8);
        const n = physics.terrainNormal(x, z);
        const steep = 1 - n.y;
        if (steep > 0.15) cA.lerp(rock, Math.min(1, (steep - 0.15) * 4));
        colors[i * 3] = cA.r;
        colors[i * 3 + 1] = cA.g;
        colors[i * 3 + 2] = cA.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(ox, 0, oz);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  scene.add(group);
  return group;
}
