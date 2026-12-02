import type * as THREE from 'three';

export type RegionId = 'forest' | 'plains' | 'valley' | 'swamp' | 'castle';

export interface RegionInfo {
  id: RegionId;
  name: string;
  /** Centre of the region in world XZ. */
  center: [number, number];
  /** Approximate radius used for region detection and the map. */
  radius: number;
  /** Map tint colour (CSS). */
  color: string;
}

/** World layout. X = east, -Z = north. 1 unit = 1 metre. */
export const REGIONS: Record<RegionId, RegionInfo> = {
  forest: { id: 'forest', name: 'The Emerald Forest', center: [0, 250], radius: 150, color: '#3fa34d' },
  plains: { id: 'plains', name: 'Sunflower Plains', center: [0, 20], radius: 140, color: '#e8b931' },
  valley: { id: 'valley', name: 'Crystal Valley', center: [270, -10], radius: 140, color: '#8a6cf0' },
  swamp: { id: 'swamp', name: 'The Forgotten Swamp', center: [-270, -10], radius: 140, color: '#3d8c7a' },
  castle: { id: 'castle', name: 'The Enchanted Castle', center: [0, -270], radius: 130, color: '#d06bd8' },
};

export const WORLD_HALF_SIZE = 420;

/** Anything that can be hit by the player. Enemies and breakable objects implement this. */
export interface Damageable {
  readonly id: string;
  readonly position: THREE.Vector3;
  /** Collision radius used for hit tests. */
  readonly radius: number;
  /** Height of the target (for projectile hits / markers). */
  readonly height: number;
  alive: boolean;
  /** Apply damage. `knockback` is a world-space impulse direction * strength. */
  takeDamage(amount: number, knockback: THREE.Vector3, source: DamageSource): void;
}

export type DamageSource = 'melee' | 'heavy' | 'spell' | 'nova' | 'whirlwind' | 'sunfire';

export type InteractableKind = 'npc' | 'chest' | 'door' | 'switch' | 'pickup' | 'shrine' | 'sign' | 'portal';

/** An object the player can interact with by pressing E. */
export interface Interactable {
  readonly id: string;
  readonly kind: InteractableKind;
  readonly position: THREE.Vector3;
  /** Interaction reach in metres. */
  readonly range: number;
  /** Prompt shown in HUD, e.g. "Talk to Elder Rowan". Return null when interaction is unavailable. */
  prompt(): string | null;
  interact(): void;
}
