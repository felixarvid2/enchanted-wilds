import * as THREE from 'three';
import type { CharacterModel } from './types';
import type { NpcDef } from '../../world/WorldData';

/** PLACEHOLDER NPC model – replace with the stylised villager model family. */
export function createNpcModel(look: NpcDef['look']): CharacterModel {
  const root = new THREE.Group();
  const robe = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.4, 10), new THREE.MeshStandardMaterial({ color: look.robe }));
  robe.position.y = 0.7;
  robe.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshStandardMaterial({ color: look.skin }));
  head.position.y = 1.6;
  root.add(robe, head);
  const handSocket = new THREE.Object3D();
  root.add(handSocket);
  return { root, handSocket, update() {}, setWeapon() {} };
}
