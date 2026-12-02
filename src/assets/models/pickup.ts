import * as THREE from 'three';
import { ITEMS } from '../../items/ItemDB';

/** PLACEHOLDER world pickup visual for an item (floating, glowing). Origin at ground. */
export function createPickupModel(itemId: string): THREE.Object3D {
  const color = ITEMS[itemId]?.color ?? '#ffffff';
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.25), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 }));
  m.position.y = 0.6;
  const g = new THREE.Group();
  g.add(m);
  return g;
}
