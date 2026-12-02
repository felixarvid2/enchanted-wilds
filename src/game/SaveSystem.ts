import { SAVE_VERSION, defaultSave, state, type SaveData } from './GameState';

const KEY = 'enchanted-wilds:save';

/** Migrate older save versions forward. Unknown/corrupt data falls back to safe defaults. */
function migrate(raw: any): SaveData | null {
  if (!raw || typeof raw !== 'object' || typeof raw.version !== 'number') return null;
  if (raw.version > SAVE_VERSION) return null;
  const base = defaultSave();
  // Deep-merge known sections so new fields get defaults.
  const merged: SaveData = {
    ...base,
    ...raw,
    player: {
      ...base.player,
      ...(raw.player ?? {}),
      equipment: { ...base.player.equipment, ...(raw.player?.equipment ?? {}) },
      weaponLevels: { ...(raw.player?.weaponLevels ?? {}) },
    },
    inventory: { ...(raw.inventory ?? base.inventory) },
    quests: { ...(raw.quests ?? {}) },
    flags: { ...(raw.flags ?? {}) },
    version: SAVE_VERSION,
  };
  const p = merged.player;
  if (!Array.isArray(p.position) || p.position.length !== 3 || p.position.some((n) => !Number.isFinite(n))) {
    p.position = [...base.player.position];
  }
  if (!Array.isArray(merged.checkpoint) || merged.checkpoint.length !== 3) merged.checkpoint = [...base.checkpoint];
  if (!Array.isArray(p.abilities)) p.abilities = [];
  return merged;
}

export const SaveSystem = {
  hasSave(): boolean {
    try {
      return !!localStorage.getItem(KEY) && this.peek() !== null;
    } catch {
      return false;
    }
  },

  peek(): SaveData | null {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? migrate(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  },

  save(): boolean {
    try {
      state.data.savedAt = Date.now();
      localStorage.setItem(KEY, JSON.stringify(state.data));
      return true;
    } catch (err) {
      console.warn('[SaveSystem] save failed', err);
      return false;
    }
  },

  load(): boolean {
    const data = this.peek();
    if (!data) return false;
    state.data = data;
    return true;
  },

  newGame(): void {
    state.data = defaultSave();
  },

  clear(): void {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  },
};
