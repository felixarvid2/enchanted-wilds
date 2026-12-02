import * as THREE from 'three';
import type { DoorDef, SwitchDef } from '../WorldData';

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

/** PLACEHOLDER switch visuals (shrine, rune pillar, beacon, lever). */
export function createSwitchModel(style: SwitchDef['style']): SwitchModel {
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#8a8aa0', emissive: '#000000' });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 2.5, 8), mat);
  m.position.y = 1.25;
  m.castShadow = true;
  root.add(m);
  return {
    root,
    update(active) {
      mat.emissive.set(active ? (style === 'beacon' ? '#ffb347' : '#7ab8ff') : '#000000');
    },
  };
}

/** PLACEHOLDER door / gate / barrier visuals. Width = opening width in metres (along local X). */
export function createDoorModel(style: DoorDef['style'], width: number): DoorModel {
  const root = new THREE.Group();
  const color = style === 'fog_barrier' ? '#6a4a8a' : style === 'gate_crystal' || style === 'crystal_barrier' ? '#9b8cff' : '#6b4a32';
  const mat = new THREE.MeshStandardMaterial({ color, transparent: style === 'fog_barrier', opacity: 0.7 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(width, 5, 0.6), mat);
  m.position.y = 2.5;
  root.add(m);
  return {
    root,
    update(openT) {
      m.position.y = 2.5 - openT * 5.5;
      m.visible = openT < 0.99;
    },
  };
}
