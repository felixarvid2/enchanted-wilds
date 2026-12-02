import * as THREE from 'three';
import type { Engine } from '../core/Engine';
import type { RegionId } from '../core/types';

/**
 * PLACEHOLDER environment: sky, fog and per-region lighting moods.
 * Blends towards the mood of the region the player is in.
 */
export class Environment {
  constructor(private engine: Engine) {}
  update(region: RegionId, _time: number, dt: number, _playerPos: THREE.Vector3): void {
    const fogColors: Record<RegionId, string> = { forest: '#bfe3c8', plains: '#cfe8ff', valley: '#d8ccff', swamp: '#5a6b5a', castle: '#e8c8f0' };
    const fog = this.engine.scene.fog as THREE.Fog;
    fog.color.lerp(new THREE.Color(fogColors[region]), Math.min(1, dt));
  }
}
