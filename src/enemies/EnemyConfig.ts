import type { EnemyType } from '../world/WorldData';

/** One telegraphed enemy attack. All times in seconds. */
export interface AttackDef {
  id: string;
  kind: 'melee' | 'aoe' | 'dash' | 'shot' | 'spore' | 'spit' | 'stomp' | 'slam';
  /** Rig pose names for each stage. */
  windPose: string;
  strikePose: string;
  windup: number;
  active: number;
  recover: number;
  cooldown: number;
  damage: number;
  minRange: number;
  maxRange: number;
  weight: number;
  /** Melee: hit sphere centre distance in front / radius. AoE: radius is `radius`. */
  reach?: number;
  radius?: number;
  knock?: number;
  /** Ground telegraph radius (0 = none). Placed in front at `reach` for melee/slam, on self for aoe. */
  tele?: number;
  /** Dash speed during the active window. */
  dashSpeed?: number;
  /** Projectile parameters for shot/spit. */
  proj?: { speed: number; count: number; spread: number; size: number; color: string; gravity?: number; splash?: number; life?: number; y?: number };
  /** Name of an attack that may follow immediately (combo) and chance. */
  chain?: string;
  chainChance?: number;
}

export type Behavior = 'melee' | 'ranged' | 'flank' | 'hop' | 'kite' | 'slow' | 'dragonfly' | 'lurker' | 'knight';

export interface EnemyConfig {
  type: EnemyType;
  name: string;
  hp: number;
  speed: number;
  aggro: number;
  leash: number;
  xp: number;
  scale: number;
  radius: number;
  height: number;
  flying?: boolean;
  hover?: number;
  behavior: Behavior;
  attacks: AttackDef[];
  /** Hit sources that never stagger this enemy. */
  poise?: string[];
  deathStyle: 'fall' | 'pop' | 'shatter' | 'crumble' | 'sink' | 'dissolve';
  deathColor: string;
  hitColor: string;
  barHeight: number;
}

const A = (a: Partial<AttackDef> & Pick<AttackDef, 'id' | 'kind'>): AttackDef => ({
  windPose: 'windup',
  strikePose: 'strike',
  windup: 0.6,
  active: 0.2,
  recover: 0.6,
  cooldown: 1.5,
  damage: 10,
  minRange: 0,
  maxRange: 2.5,
  weight: 1,
  ...a,
});

export const ENEMY_CONFIGS: Record<EnemyType, EnemyConfig> = {
  goblin: {
    type: 'goblin', name: 'Goblin', hp: 42, speed: 4.6, aggro: 17, leash: 38, xp: 14, scale: 1, radius: 0.5, height: 1.5,
    behavior: 'melee',
    attacks: [
      A({ id: 'swing', kind: 'melee', windup: 0.6, active: 0.22, recover: 0.55, damage: 10, maxRange: 2.3, reach: 1.5, radius: 0.95, knock: 6, cooldown: 1.2, chain: 'swing2', chainChance: 0.4 }),
      A({ id: 'swing2', kind: 'melee', windPose: 'windup2', strikePose: 'strike2', windup: 0.38, active: 0.2, recover: 0.7, damage: 8, maxRange: 2.6, reach: 1.5, radius: 1.0, knock: 5, cooldown: 0, weight: 0 }),
    ],
    deathStyle: 'fall', deathColor: '#9be85a', hitColor: '#fff2b0', barHeight: 1.9,
  },
  mushroom: {
    type: 'mushroom', name: 'Sporecap', hp: 38, speed: 3.4, aggro: 14, leash: 34, xp: 12, scale: 1, radius: 0.55, height: 1.3,
    behavior: 'hop',
    attacks: [A({ id: 'spores', kind: 'spore', windup: 0.9, active: 0.25, recover: 0.8, damage: 7, minRange: 0, maxRange: 4.2, radius: 3.0, tele: 3.0, cooldown: 3.5 })],
    deathStyle: 'pop', deathColor: '#e8a0ff', hitColor: '#ffe0ff', barHeight: 1.7,
  },
  wolf: {
    type: 'wolf', name: 'Enchanted Wolf', hp: 48, speed: 7.2, aggro: 22, leash: 50, xp: 20, scale: 1, radius: 0.6, height: 1.1,
    behavior: 'flank',
    attacks: [A({ id: 'lunge', kind: 'dash', windPose: 'crouch', strikePose: 'lunge', windup: 0.65, active: 0.4, recover: 0.8, damage: 13, minRange: 2.5, maxRange: 8, dashSpeed: 13, radius: 1.0, knock: 7, cooldown: 2.8 })],
    deathStyle: 'dissolve', deathColor: '#6ff0ff', hitColor: '#d0ffff', barHeight: 1.5,
  },
  sprite: {
    type: 'sprite', name: 'Crystal Wisp', hp: 30, speed: 4.2, aggro: 24, leash: 46, xp: 18, scale: 1, radius: 0.55, height: 1.6, flying: true, hover: 1.5,
    behavior: 'kite',
    attacks: [
      A({ id: 'shard', kind: 'shot', windup: 0.85, active: 0.15, recover: 0.7, damage: 9, minRange: 3, maxRange: 20, cooldown: 2.4, proj: { speed: 11, count: 1, spread: 0, size: 0.28, color: '#7fe9ff', life: 2.6 } }),
      A({ id: 'fan', kind: 'shot', windup: 1.1, active: 0.15, recover: 0.9, damage: 7, minRange: 5, maxRange: 18, cooldown: 6, weight: 0.5, proj: { speed: 10, count: 3, spread: 0.3, size: 0.24, color: '#ff9cf0', life: 2.6 } }),
    ],
    deathStyle: 'shatter', deathColor: '#9fe8ff', hitColor: '#e0ffff', barHeight: 2.0,
  },
  guardian: {
    type: 'guardian', name: 'Stone Guardian', hp: 170, speed: 2.1, aggro: 14, leash: 32, xp: 55, scale: 1, radius: 1.1, height: 3.0,
    behavior: 'slow',
    attacks: [A({ id: 'slam', kind: 'slam', windup: 1.15, active: 0.2, recover: 1.3, damage: 24, minRange: 0, maxRange: 4.6, reach: 2.4, radius: 3.2, tele: 3.2, knock: 9, cooldown: 2.8 })],
    poise: ['melee', 'spell', 'whirlwind', 'sunfire'],
    deathStyle: 'crumble', deathColor: '#9aa89a', hitColor: '#e8f0d0', barHeight: 3.5,
  },
  dragonfly: {
    type: 'dragonfly', name: 'Giant Dragonfly', hp: 32, speed: 6.5, aggro: 24, leash: 46, xp: 16, scale: 1.35, radius: 0.55, height: 0.9, flying: true, hover: 2.4,
    behavior: 'dragonfly',
    attacks: [A({ id: 'dive', kind: 'dash', windPose: 'windup', strikePose: 'dive', windup: 0.75, active: 0.55, recover: 1.0, damage: 11, minRange: 3, maxRange: 20, dashSpeed: 15, radius: 1.0, knock: 6, cooldown: 3.2, tele: 1.4 })],
    deathStyle: 'fall', deathColor: '#8af2ff', hitColor: '#e8ffff', barHeight: 1.6,
  },
  lurker: {
    type: 'lurker', name: 'Mire Lurker', hp: 80, speed: 3.0, aggro: 13, leash: 34, xp: 34, scale: 1, radius: 0.95, height: 1.6,
    behavior: 'lurker',
    attacks: [
      A({ id: 'spit', kind: 'spit', windPose: 'windup', strikePose: 'strike', windup: 0.85, active: 0.15, recover: 0.8, damage: 12, minRange: 5, maxRange: 17, cooldown: 3, proj: { speed: 12, count: 1, spread: 0, size: 0.38, color: '#7ff070', gravity: 9, splash: 2.0, life: 3 } }),
      A({ id: 'stomp', kind: 'stomp', windPose: 'stompWind', strikePose: 'stomp', windup: 1.0, active: 0.2, recover: 1.1, damage: 16, minRange: 0, maxRange: 4.2, radius: 3.6, tele: 3.6, knock: 8, cooldown: 3.5 }),
    ],
    deathStyle: 'sink', deathColor: '#6fe07a', hitColor: '#d8ffc8', barHeight: 2.2,
  },
  knight: {
    type: 'knight', name: 'Hollow Knight', hp: 115, speed: 3.9, aggro: 18, leash: 40, xp: 42, scale: 1, radius: 0.6, height: 2.0,
    behavior: 'knight',
    attacks: [
      A({ id: 'slash', kind: 'melee', windup: 0.65, active: 0.2, recover: 0.5, damage: 14, maxRange: 2.7, reach: 1.9, radius: 1.1, knock: 6, cooldown: 1.6, chain: 'slash2', chainChance: 0.5 }),
      A({ id: 'slash2', kind: 'melee', windPose: 'windup2', strikePose: 'strike2', windup: 0.4, active: 0.2, recover: 0.8, damage: 12, maxRange: 3, reach: 1.9, radius: 1.2, knock: 6, cooldown: 0, weight: 0 }),
      A({ id: 'thrust', kind: 'dash', windPose: 'thrustWind', strikePose: 'thrust', windup: 0.75, active: 0.3, recover: 0.9, damage: 17, minRange: 3, maxRange: 7, dashSpeed: 12, radius: 1.1, knock: 7, cooldown: 4, weight: 0.8 }),
    ],
    deathStyle: 'dissolve', deathColor: '#c06bff', hitColor: '#e8c8ff', barHeight: 2.5,
  },
};
