import * as THREE from 'three';
import type { CharacterModel, CharacterPose } from './types';

/**
 * PLACEHOLDER player model (to be replaced by the img2threejs-derived hero model).
 * Keeps the CharacterModel contract so gameplay code does not change.
 */
export function createPlayerModel(): CharacterModel {
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#3a5a9a' });
  const skin = new THREE.MeshStandardMaterial({ color: '#f0c29a' });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.6, 4, 8), mat);
  body.position.y = 1.0;
  body.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), skin);
  head.position.y = 1.65;
  head.castShadow = true;
  root.add(body, head);
  const arm = new THREE.Group();
  arm.position.set(-0.4, 1.35, 0);
  root.add(arm);
  const handSocket = new THREE.Object3D();
  handSocket.position.set(0, -0.6, 0.1);
  arm.add(handSocket);
  let weapon: THREE.Object3D | null = null;
  return {
    root,
    handSocket,
    update(pose: CharacterPose) {
      arm.rotation.x = pose.action.startsWith('attack') || pose.action === 'heavy' ? -1.5 + pose.actionT * 2.5 : Math.sin(pose.time * 8) * pose.speed * 0.6;
    },
    setWeapon(id) {
      if (weapon) handSocket.remove(weapon);
      weapon = null;
      if (!id) return;
      weapon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, 0.12), new THREE.MeshStandardMaterial({ color: '#ccd' }));
      weapon.position.y = 0.5;
      handSocket.add(weapon);
    },
  };
}
