import * as THREE from 'three';

export interface ChestModel {
  root: THREE.Group;
  /** Lid pivot; rotate around X (negative = open) to animate. */
  lid: THREE.Object3D;
}

/** PLACEHOLDER chest – replace with the img2threejs-derived treasure chest. */
export function createChestModel(tier: 'wood' | 'iron' | 'royal'): ChestModel {
  const root = new THREE.Group();
  const color = tier === 'royal' ? '#7a3fa8' : tier === 'iron' ? '#6a6a7a' : '#8b5a2b';
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.7), new THREE.MeshStandardMaterial({ color }));
  base.position.y = 0.3;
  base.castShadow = true;
  const lid = new THREE.Group();
  lid.position.set(0, 0.6, -0.35);
  const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 0.7), new THREE.MeshStandardMaterial({ color }));
  lidMesh.position.set(0, 0.12, 0.35);
  lid.add(lidMesh);
  root.add(base, lid);
  return { root, lid };
}
