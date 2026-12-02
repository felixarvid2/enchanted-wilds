import { bus } from '../core/EventBus';
import { state } from './GameState';
import { ITEMS, getItem, SHOP_STOCK, WEAPON_UPGRADES, MAX_WEAPON_LEVEL } from '../items/ItemDB';

/**
 * Player progression & inventory API. All mutations of player stats, items, coins,
 * abilities and flags go through here so the proper events are emitted.
 */

export const ABILITIES: Record<string, { name: string; description: string; mana: number; cooldown: number; slot: number; icon: string; color: string }> = {
  bolt: { name: 'Arcane Bolt', description: 'Hurl a homing bolt of arcane energy. (Right mouse / 1)', mana: 8, cooldown: 0.45, slot: 1, icon: 'bolt', color: '#7ab8ff' },
  whirlwind: { name: 'Whirlwind', description: 'Spin with your blade, striking all nearby foes. (2)', mana: 15, cooldown: 6, slot: 2, icon: 'whirl', color: '#a0ff9a' },
  nova: { name: 'Crystal Nova', description: 'Release a burst of crystal shards that freezes enemies and shatters crystal barriers. (3)', mana: 25, cooldown: 10, slot: 3, icon: 'nova', color: '#c79bff' },
  bloom: { name: 'Healing Bloom', description: 'Summon a blossom that restores health over time. (4)', mana: 30, cooldown: 18, slot: 4, icon: 'bloom', color: '#ff9ad5' },
};

export function xpToNext(level: number): number {
  return Math.round(60 * Math.pow(level, 1.55));
}

export interface DerivedStats {
  maxHp: number;
  maxMp: number;
  damage: number;
  attackSpeed: number;
  reach: number;
  spellPower: number;
  defense: number;
  hpRegen: number;
  mpRegen: number;
}

export function derivedStats(): DerivedStats {
  const p = state.data.player;
  const weapon = getItem(p.equipment.weapon).weapon ?? { damage: 5, speed: 1, reach: 2, spellPower: 1 };
  const wl = p.weaponLevels[p.equipment.weapon] ?? 0;
  const armor = p.equipment.armor ? getItem(p.equipment.armor).armor?.defense ?? 0 : 0;
  const trinket = p.equipment.trinket ? getItem(p.equipment.trinket).trinket ?? {} : {};
  return {
    maxHp: 100 + (p.level - 1) * 12 + p.bonusHp + (trinket.maxHp ?? 0),
    maxMp: 50 + (p.level - 1) * 6 + p.bonusMp + (trinket.maxMp ?? 0),
    damage: weapon.damage * (1 + 0.2 * wl) * (1 + (p.level - 1) * 0.04),
    attackSpeed: weapon.speed,
    reach: weapon.reach,
    spellPower: weapon.spellPower * (1 + (p.level - 1) * 0.05),
    defense: armor,
    hpRegen: 0.6 + (trinket.hpRegen ?? 0),
    mpRegen: 2.5 + (trinket.mpRegen ?? 0),
  };
}

export function setFlag(flag: string, value = true): void {
  if (!!state.data.flags[flag] === value) return;
  state.data.flags[flag] = value;
  if (value) bus.emit('flag:set', { flag });
}

export function addXp(amount: number): void {
  const p = state.data.player;
  p.xp += Math.round(amount);
  while (p.xp >= xpToNext(p.level)) {
    p.xp -= xpToNext(p.level);
    p.level++;
    const s = derivedStats();
    p.hp = s.maxHp;
    p.mp = s.maxMp;
    bus.emit('player:levelup', { level: p.level });
    bus.emit('notify', { text: `Level up! You are now level ${p.level}.`, kind: 'level' });
  }
}

export function addCoins(delta: number): void {
  const p = state.data.player;
  p.coins = Math.max(0, p.coins + Math.round(delta));
  bus.emit('coins:changed', { coins: p.coins, delta });
}

export function itemCount(id: string): number {
  return state.data.inventory[id] ?? 0;
}

export function addItem(id: string, qty = 1, silent = false): void {
  const def = ITEMS[id];
  if (!def) {
    console.warn('Unknown item', id);
    return;
  }
  if (!def.stackable && itemCount(id) > 0) {
    // Non-stackable duplicates (e.g. reward weapon already bought) convert to coins.
    addCoins(Math.round(def.value * 0.5));
    return;
  }
  state.data.inventory[id] = itemCount(id) + (def.stackable ? qty : 1);
  bus.emit('item:added', { itemId: id, qty });
  if (!silent) bus.emit('notify', { text: `${def.name}${qty > 1 ? ` ×${qty}` : ''}`, kind: 'item' });
}

export function removeItem(id: string, qty = 1): boolean {
  if (itemCount(id) < qty) return false;
  state.data.inventory[id] = itemCount(id) - qty;
  if (state.data.inventory[id] <= 0) delete state.data.inventory[id];
  return true;
}

export function unlockAbility(id: string): void {
  const p = state.data.player;
  if (p.abilities.includes(id)) return;
  p.abilities.push(id);
  const a = ABILITIES[id];
  bus.emit('notify', { text: `New ability: ${a?.name ?? id}! Press ${a?.slot ?? '?'} to use it.`, kind: 'level' });
}

export function hasAbility(id: string): boolean {
  return state.data.player.abilities.includes(id);
}

/** Use a consumable. Returns false if it could not be used (e.g. full health). */
export function useItem(id: string): boolean {
  const def = ITEMS[id];
  if (!def?.consumable || itemCount(id) <= 0) return false;
  const p = state.data.player;
  const s = derivedStats();
  const c = def.consumable;
  if (c.heal && p.hp >= s.maxHp && !c.mana) {
    bus.emit('notify', { text: 'Health is already full.', kind: 'warning' });
    return false;
  }
  if (c.mana && !c.heal && p.mp >= s.maxMp) {
    bus.emit('notify', { text: 'Mana is already full.', kind: 'warning' });
    return false;
  }
  removeItem(id, 1);
  if (c.maxHpBonus) p.bonusHp += c.maxHpBonus;
  if (c.maxMpBonus) p.bonusMp += c.maxMpBonus;
  const s2 = derivedStats();
  if (c.heal) {
    p.hp = Math.min(s2.maxHp, p.hp + c.heal);
    bus.emit('player:healed', { amount: c.heal });
  }
  if (c.mana) p.mp = Math.min(s2.maxMp, p.mp + c.mana);
  if (c.maxHpBonus) {
    p.hp = s2.maxHp;
    bus.emit('notify', { text: `Maximum health increased to ${s2.maxHp}!`, kind: 'level' });
  }
  if (c.maxMpBonus) {
    p.mp = s2.maxMp;
    bus.emit('notify', { text: `Maximum mana increased to ${s2.maxMp}!`, kind: 'level' });
  }
  bus.emit('item:used', { itemId: id });
  return true;
}

export function equip(id: string): boolean {
  const def = ITEMS[id];
  if (!def || itemCount(id) <= 0) return false;
  const eq = state.data.player.equipment;
  if (def.category === 'weapon') eq.weapon = id;
  else if (def.category === 'armor') eq.armor = id;
  else if (def.category === 'trinket') eq.trinket = eq.trinket === id ? null : id;
  else return false;
  const s = derivedStats();
  const p = state.data.player;
  p.hp = Math.min(p.hp, s.maxHp);
  p.mp = Math.min(p.mp, s.maxMp);
  bus.emit('item:equipped', { itemId: id });
  return true;
}

export function isEquipped(id: string): boolean {
  const eq = state.data.player.equipment;
  return eq.weapon === id || eq.armor === id || eq.trinket === id;
}

// ------------------------------------------------------------------ shop

export function shopStock() {
  return SHOP_STOCK.map((s) => ({ ...s, item: getItem(s.itemId), owned: itemCount(s.itemId) }));
}

export function buy(itemId: string): boolean {
  const entry = SHOP_STOCK.find((s) => s.itemId === itemId);
  if (!entry) return false;
  const def = getItem(itemId);
  if (!def.stackable && itemCount(itemId) > 0) {
    bus.emit('notify', { text: 'You already own that.', kind: 'warning' });
    return false;
  }
  if (state.data.player.coins < entry.price) {
    bus.emit('notify', { text: 'Not enough coins.', kind: 'warning' });
    bus.emit('ui:sfx', { name: 'error' });
    return false;
  }
  addCoins(-entry.price);
  addItem(itemId, 1);
  bus.emit('ui:sfx', { name: 'buy' });
  return true;
}

export function sellValue(itemId: string): number {
  const def = getItem(itemId);
  return Math.max(1, Math.floor(def.value * 0.4));
}

export function sell(itemId: string): boolean {
  const def = getItem(itemId);
  if (def.category === 'quest' || isEquipped(itemId) || itemCount(itemId) <= 0) return false;
  removeItem(itemId, 1);
  addCoins(sellValue(itemId));
  bus.emit('ui:sfx', { name: 'buy' });
  return true;
}

export function weaponUpgradeInfo(weaponId = state.data.player.equipment.weapon) {
  const level = state.data.player.weaponLevels[weaponId] ?? 0;
  const next = level < MAX_WEAPON_LEVEL ? WEAPON_UPGRADES[level] : null;
  const affordable = !!next && state.data.player.coins >= next.coins && Object.entries(next.materials).every(([m, n]) => itemCount(m) >= n);
  return { weaponId, level, maxLevel: MAX_WEAPON_LEVEL, next, affordable };
}

export function upgradeWeapon(weaponId = state.data.player.equipment.weapon): boolean {
  const info = weaponUpgradeInfo(weaponId);
  if (!info.next || !info.affordable) {
    bus.emit('notify', { text: info.next ? 'Missing coins or materials.' : 'This weapon is fully upgraded.', kind: 'warning' });
    bus.emit('ui:sfx', { name: 'error' });
    return false;
  }
  addCoins(-info.next.coins);
  for (const [m, n] of Object.entries(info.next.materials)) removeItem(m, n);
  state.data.player.weaponLevels[weaponId] = info.level + 1;
  bus.emit('notify', { text: `${getItem(weaponId).name} upgraded to +${info.level + 1}!`, kind: 'item' });
  bus.emit('ui:sfx', { name: 'equip' });
  return true;
}
