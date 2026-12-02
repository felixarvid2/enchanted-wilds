import { bus } from './EventBus';

export type Quality = 'low' | 'medium' | 'high';

export interface SettingsData {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  quality: Quality;
  mouseSensitivity: number;
  invertY: boolean;
  showFps: boolean;
}

const KEY = 'enchanted-wilds:settings';

const DEFAULTS: SettingsData = {
  masterVolume: 0.8,
  musicVolume: 0.5,
  sfxVolume: 0.8,
  quality: 'medium',
  mouseSensitivity: 1,
  invertY: false,
  showFps: false,
};

function load(): SettingsData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

export const settings: SettingsData = load();

export function saveSettings(patch: Partial<SettingsData>): void {
  Object.assign(settings, patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* storage unavailable */
  }
  bus.emit('settings:changed', {});
}
