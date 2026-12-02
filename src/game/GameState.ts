/**
 * The complete, serialisable game state. Everything that must survive save/load lives here.
 * Systems read/write it directly; SaveSystem persists it.
 */
export const SAVE_VERSION = 1;

export interface QuestProgress {
  status: 'active' | 'completed';
  step: number;
  /** Counter for the current step (kills etc.). */
  count: number;
}

export interface EquipmentSlots {
  weapon: string;
  armor: string | null;
  trinket: string | null;
}

export interface SaveData {
  version: number;
  savedAt: number;
  playTime: number;
  player: {
    level: number;
    xp: number;
    hp: number;
    mp: number;
    /** Permanent max-HP/mana bonuses from heart crystals / mana blooms. */
    bonusHp: number;
    bonusMp: number;
    coins: number;
    position: [number, number, number];
    yaw: number;
    abilities: string[];
    equipment: EquipmentSlots;
    /** Weapon upgrade level per weapon id. */
    weaponLevels: Record<string, number>;
  };
  inventory: Record<string, number>;
  quests: Record<string, QuestProgress>;
  /** World flags: opened chests, gates, defeated bosses, discovered locations, etc. */
  flags: Record<string, boolean>;
  /** Last checkpoint (respawn point). */
  checkpoint: [number, number, number];
}

export const SPAWN_POINT: [number, number, number] = [0, 0, 330];

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    savedAt: 0,
    playTime: 0,
    player: {
      level: 1,
      xp: 0,
      hp: 100,
      mp: 50,
      bonusHp: 0,
      bonusMp: 0,
      coins: 25,
      position: [...SPAWN_POINT],
      yaw: Math.PI,
      abilities: [],
      equipment: { weapon: 'wooden_sword', armor: 'traveler_tunic', trinket: null },
      weaponLevels: {},
    },
    inventory: { wooden_sword: 1, traveler_tunic: 1, health_potion: 2 },
    quests: {},
    flags: {},
    checkpoint: [...SPAWN_POINT],
  };
}

/** Mutable singleton holding the active state. */
export const state: { data: SaveData } = { data: defaultSave() };

export function hasFlag(flag: string): boolean {
  return !!state.data.flags[flag];
}
