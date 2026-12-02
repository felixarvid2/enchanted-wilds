import type * as THREE from 'three';
import type { Physics } from '../Physics';
import type { Quality } from '../../core/Settings';

export interface RegionBuildContext {
  scene: THREE.Scene;
  physics: Physics;
  quality: Quality;
  /** Deterministic RNG (0..1). */
  rand: () => number;
}

/** A built region: optional per-frame update (animated water, foliage wind, particles). */
export interface BuiltRegion {
  update?(time: number, dt: number, playerPos: THREE.Vector3): void;
}

/** PLACEHOLDER: region builders are registered here. */
export function buildRegions(_ctx: RegionBuildContext): BuiltRegion[] {
  return [];
}
