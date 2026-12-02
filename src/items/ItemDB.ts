export type ItemCategory = 'weapon' | 'armor' | 'trinket' | 'consumable' | 'material' | 'quest';

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  description: string;
  /** Icon key; UI draws icons procedurally from this key + colour. */
  icon: string;
  color: string;
  /** Sell / reference value in coins. */
  value: number;
  stackable: boolean;
  weapon?: { damage: number; speed: number; reach: number; spellPower: number };
  armor?: { defense: number };
  trinket?: { maxHp?: number; maxMp?: number; hpRegen?: number; mpRegen?: number };
  consumable?: { heal?: number; mana?: number; maxHpBonus?: number; maxMpBonus?: number };
}

const I = (d: ItemDef) => d;

export const ITEMS: Record<string, ItemDef> = {
  // ---------------------------------------------------------------- weapons
  wooden_sword: I({
    id: 'wooden_sword', name: 'Oak Training Sword', category: 'weapon', icon: 'sword', color: '#b07a45', value: 5, stackable: false,
    description: 'A sturdy practice blade carved from forest oak. Better than bare hands.',
    weapon: { damage: 9, speed: 1.0, reach: 2.2, spellPower: 1.0 },
  }),
  iron_sword: I({
    id: 'iron_sword', name: 'Ironleaf Sword', category: 'weapon', icon: 'sword', color: '#c9d3dd', value: 150, stackable: false,
    description: 'Forged by Bruna in the village smithy. Reliable and sharp.',
    weapon: { damage: 15, speed: 1.0, reach: 2.3, spellPower: 1.0 },
  }),
  briar_cleaver: I({
    id: 'briar_cleaver', name: 'Briar Cleaver', category: 'weapon', icon: 'axe', color: '#6fbf4a', value: 220, stackable: false,
    description: 'A heavy thorn-wrapped greatblade. Slow, but every swing reaches far.',
    weapon: { damage: 24, speed: 0.8, reach: 2.9, spellPower: 0.9 },
  }),
  crystal_blade: I({
    id: 'crystal_blade', name: 'Prism Edge', category: 'weapon', icon: 'sword', color: '#8fd3ff', value: 320, stackable: false,
    description: 'Cut from living crystal. Swift and humming with arcane power (+20% spell power).',
    weapon: { damage: 22, speed: 1.15, reach: 2.4, spellPower: 1.2 },
  }),
  sunfire_blade: I({
    id: 'sunfire_blade', name: 'Dawnbringer', category: 'weapon', icon: 'sword', color: '#ffb347', value: 500, stackable: false,
    description: 'A blade that remembers the first sunrise. Burns away darkness (+35% spell power).',
    weapon: { damage: 30, speed: 1.05, reach: 2.5, spellPower: 1.35 },
  }),
  // ---------------------------------------------------------------- armor
  traveler_tunic: I({
    id: 'traveler_tunic', name: "Traveller's Tunic", category: 'armor', icon: 'armor', color: '#a0522d', value: 5, stackable: false,
    description: 'Comfortable cloth with a red cape. Offers little protection.',
    armor: { defense: 0 },
  }),
  leather_armor: I({
    id: 'leather_armor', name: 'Wolfhide Jerkin', category: 'armor', icon: 'armor', color: '#8b5a2b', value: 100, stackable: false,
    description: 'Hardened leather stitched with wolf fur. Reduces damage taken.',
    armor: { defense: 3 },
  }),
  iron_mail: I({
    id: 'iron_mail', name: 'Ironleaf Mail', category: 'armor', icon: 'armor', color: '#aab4be', value: 300, stackable: false,
    description: 'Interlocking iron rings shaped like leaves.',
    armor: { defense: 6 },
  }),
  crystal_plate: I({
    id: 'crystal_plate', name: 'Prismguard Plate', category: 'armor', icon: 'armor', color: '#9b8cff', value: 450, stackable: false,
    description: 'Crystal-inlaid plate armour, light as silk and twice as tough as steel.',
    armor: { defense: 10 },
  }),
  // ---------------------------------------------------------------- trinkets
  amber_charm: I({
    id: 'amber_charm', name: 'Amber Charm', category: 'trinket', icon: 'charm', color: '#ffbf3c', value: 80, stackable: false,
    description: 'Warm to the touch. +25 maximum health.',
    trinket: { maxHp: 25 },
  }),
  sapphire_ring: I({
    id: 'sapphire_ring', name: "Mae's Sapphire Ring", category: 'trinket', icon: 'ring', color: '#3c8cff', value: 120, stackable: false,
    description: 'An heirloom ring. +20 maximum mana and faster mana regeneration.',
    trinket: { maxMp: 20, mpRegen: 2 },
  }),
  heartwood_amulet: I({
    id: 'heartwood_amulet', name: 'Heartwood Amulet', category: 'trinket', icon: 'amulet', color: '#5fd068', value: 200, stackable: false,
    description: 'Carved from the swamp’s oldest tree. Slowly restores health.',
    trinket: { hpRegen: 2, maxHp: 15 },
  }),
  // ---------------------------------------------------------------- consumables
  health_potion: I({
    id: 'health_potion', name: 'Healing Draught', category: 'consumable', icon: 'potion', color: '#ff4d6d', value: 20, stackable: true,
    description: 'Restores 50 health. (Q)',
    consumable: { heal: 50 },
  }),
  greater_health_potion: I({
    id: 'greater_health_potion', name: 'Greater Healing Draught', category: 'consumable', icon: 'potion', color: '#ff2a8a', value: 45, stackable: true,
    description: 'Restores 120 health.',
    consumable: { heal: 120 },
  }),
  mana_potion: I({
    id: 'mana_potion', name: 'Moonwater Flask', category: 'consumable', icon: 'potion', color: '#4da6ff', value: 20, stackable: true,
    description: 'Restores 40 mana. (R)',
    consumable: { mana: 40 },
  }),
  heart_crystal: I({
    id: 'heart_crystal', name: 'Heart Crystal', category: 'consumable', icon: 'heart', color: '#ff5a7a', value: 0, stackable: true,
    description: 'Permanently increases maximum health by 20. Use from the inventory.',
    consumable: { maxHpBonus: 20 },
  }),
  mana_bloom: I({
    id: 'mana_bloom', name: 'Mana Bloom', category: 'consumable', icon: 'flower', color: '#7a8cff', value: 0, stackable: true,
    description: 'Permanently increases maximum mana by 15. Use from the inventory.',
    consumable: { maxMpBonus: 15 },
  }),
  // ---------------------------------------------------------------- materials
  glowcap: I({
    id: 'glowcap', name: 'Glowcap Mushroom', category: 'material', icon: 'mushroom', color: '#5ff2d0', value: 4, stackable: true,
    description: 'A softly glowing mushroom. Herbalists prize it.',
  }),
  iron_ore: I({
    id: 'iron_ore', name: 'Iron Ore', category: 'material', icon: 'ore', color: '#8d8d99', value: 6, stackable: true,
    description: 'Used by the blacksmith to upgrade weapons.',
  }),
  crystal_shard: I({
    id: 'crystal_shard', name: 'Crystal Shard', category: 'material', icon: 'crystal', color: '#b48cff', value: 10, stackable: true,
    description: 'A fragment of singing crystal. Used for upgrades.',
  }),
  wolf_pelt: I({
    id: 'wolf_pelt', name: 'Wolf Pelt', category: 'material', icon: 'pelt', color: '#9a8878', value: 8, stackable: true,
    description: 'Thick fur from an enchanted wolf.',
  }),
  swamp_moss: I({
    id: 'swamp_moss', name: 'Lumen Moss', category: 'material', icon: 'moss', color: '#9cff6b', value: 8, stackable: true,
    description: 'Moss that glows in the dark waters of the swamp.',
  }),
  // ---------------------------------------------------------------- quest
  sunlit_lantern: I({
    id: 'sunlit_lantern', name: 'Sunlit Lantern', category: 'quest', icon: 'lantern', color: '#ffd84d', value: 0, stackable: false,
    description: 'Holds a captured sunbeam. Its light can part the swamp’s cursed fog.',
  }),
  crystal_sigil: I({
    id: 'crystal_sigil', name: 'Crystal Sigil', category: 'quest', icon: 'sigil', color: '#9fd8ff', value: 0, stackable: false,
    description: 'Half of the seal that bars the Enchanted Castle.',
  }),
  swamp_sigil: I({
    id: 'swamp_sigil', name: 'Mire Sigil', category: 'quest', icon: 'sigil', color: '#6bffb0', value: 0, stackable: false,
    description: 'The other half of the castle seal, pried from the Mire Queen.',
  }),
  lost_ring: I({
    id: 'lost_ring', name: 'Tarnished Ring', category: 'quest', icon: 'ring', color: '#c0c0c0', value: 0, stackable: false,
    description: 'Found in the old watchtower. Old Mae might recognise it.',
  }),
};

export function getItem(id: string): ItemDef {
  const it = ITEMS[id];
  if (!it) throw new Error(`Unknown item ${id}`);
  return it;
}

/** Items sold by the blacksmith and their prices. */
export const SHOP_STOCK: { itemId: string; price: number }[] = [
  { itemId: 'health_potion', price: 25 },
  { itemId: 'mana_potion', price: 25 },
  { itemId: 'greater_health_potion', price: 60 },
  { itemId: 'iron_sword', price: 150 },
  { itemId: 'leather_armor', price: 100 },
  { itemId: 'iron_mail', price: 320 },
  { itemId: 'amber_charm', price: 140 },
];

/** Weapon upgrade costs per level (index = current level). Max level 3. Each level +20% damage. */
export const WEAPON_UPGRADES: { coins: number; materials: Record<string, number> }[] = [
  { coins: 60, materials: { iron_ore: 2 } },
  { coins: 140, materials: { iron_ore: 3, crystal_shard: 3 } },
  { coins: 260, materials: { crystal_shard: 5, swamp_moss: 3 } },
];
export const MAX_WEAPON_LEVEL = WEAPON_UPGRADES.length;
