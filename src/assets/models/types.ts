import type * as THREE from 'three';

/**
 * Model conventions for every asset factory:
 *  - 1 unit = 1 metre, Y up.
 *  - Origin/pivot at the feet / ground contact point, centred.
 *  - Forward = +Z (so Object3D.rotation.y = yaw works with yaw = atan2(dx, dz)).
 *  - Factories return fresh Object3Ds but share geometries/materials through caches.
 *  - Shadow casting enabled on meshes that matter for silhouette.
 */

export type CharacterAction =
  | 'idle'
  | 'move'
  | 'jump'
  | 'fall'
  | 'attack1'
  | 'attack2'
  | 'attack3'
  | 'heavy'
  | 'charge'
  | 'cast'
  | 'dodge'
  | 'whirlwind'
  | 'hurt'
  | 'dead'
  | 'interact'
  | 'talk';

export interface CharacterPose {
  action: CharacterAction;
  /** Progress through the current action 0..1 (loops for idle/move). */
  actionT: number;
  /** Horizontal speed normalised: 0 idle, ~0.5 walk, 1 sprint. */
  speed: number;
  /** Continuous time in seconds (for idle breathing, cloth sway). */
  time: number;
  grounded: boolean;
  /** Vertical velocity (for jump/fall poses). */
  vy: number;
}

/** A procedural, posable humanoid model (player and NPCs). */
export interface CharacterModel {
  root: THREE.Group;
  /** Socket in the right hand where weapons attach (weapon blade points along +Y of socket). */
  handSocket: THREE.Object3D;
  /** Apply a pose; called every frame. */
  update(pose: CharacterPose, dt: number): void;
  /** Swap the held weapon model. */
  setWeapon(weaponId: string | null): void;
  /** Swap the armour tint/style. */
  setArmor?(armorId: string | null): void;
  /** Flash white briefly when hit. */
  flash?(): void;
}
