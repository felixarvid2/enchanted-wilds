import type * as THREE from 'three';
import type { Physics } from '../world/Physics';
import type { Combat } from '../combat/Combat';
import type { VfxApi } from '../vfx/VfxApi';
import type { Player } from '../player/Player';
import type { CameraRig } from '../player/CameraRig';

export interface EnemyContext {
  scene: THREE.Scene;
  physics: Physics;
  combat: Combat;
  vfx: VfxApi;
  player: Player;
  cam: CameraRig;
}

export interface BossStatus {
  id: string;
  name: string;
  title: string;
  hp: number;
  maxHp: number;
  phase: number;
}

/** PLACEHOLDER enemy manager – real implementation spawns SPAWNS + BOSSES from WorldData. */
export class EnemyManager {
  activeBoss: BossStatus | null = null;
  constructor(private ctx: EnemyContext) {}
  spawnAll(): void {}
  resetAll(): void {}
  /** True if any enemy is currently aggro on the player (for music). */
  get inCombat(): boolean {
    return false;
  }
  update(_dt: number, _time: number): void {}
}
