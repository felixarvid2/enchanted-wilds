import type * as THREE from 'three';

/** Options for a particle burst. */
export interface BurstOptions {
  color: THREE.ColorRepresentation;
  count?: number;
  speed?: number;
  size?: number;
  life?: number;
  gravity?: number;
  /** Upward bias for velocities (0..1). */
  up?: number;
  /** Additive glow (default true). */
  additive?: boolean;
}

export interface Telegraph {
  cancel(): void;
}

/**
 * Visual effects API used by gameplay code. Implementation lives in vfx/Vfx.ts.
 * All effects must be pooled; calling these every frame must not allocate meshes.
 */
export interface VfxApi {
  update(dt: number, camera: THREE.Camera): void;
  burst(pos: THREE.Vector3, opts: BurstOptions): void;
  /** Small impact flash + sparks where a hit landed. */
  hitSpark(pos: THREE.Vector3, color?: THREE.ColorRepresentation, big?: boolean): void;
  /** Sword slash arc in front of an origin. yaw = facing (radians, 0 = +Z). */
  slashArc(origin: THREE.Vector3, yaw: number, opts: { color: THREE.ColorRepresentation; radius: number; arc?: number; duration?: number; tilt?: number; reverse?: boolean }): void;
  /** Expanding ring on the ground (shockwave, nova). */
  ring(pos: THREE.Vector3, opts: { color: THREE.ColorRepresentation; radius: number; duration?: number }): void;
  /** Ground warning decal for enemy attacks; fills up over `duration` then disappears. */
  telegraph(pos: THREE.Vector3, radius: number, duration: number, color?: THREE.ColorRepresentation): Telegraph;
  /** Continuous trail sample for projectiles (call each frame). */
  trail(pos: THREE.Vector3, color: THREE.ColorRepresentation, size?: number): void;
  /** Sparkle column for pickups / chests. */
  sparkle(pos: THREE.Vector3, color?: THREE.ColorRepresentation): void;
  /** Big celebratory effect for level ups. */
  levelUp(pos: THREE.Vector3): void;
  /** Heal motes rising around a point. */
  heal(pos: THREE.Vector3): void;
  /** Poison/spore cloud puff. */
  cloud(pos: THREE.Vector3, color: THREE.ColorRepresentation, radius: number): void;
}
