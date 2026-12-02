import type { RegionId } from '../core/types';

/**
 * Single source of truth for placed content. Positions are world XZ (Y is taken from terrain).
 * Region builders create visuals around these; quests and the map reference the same ids.
 */

export interface LocationDef {
  id: string;
  name: string;
  region: RegionId;
  pos: [number, number];
  /** Discovery radius. */
  radius: number;
  /** Visiting this location saves a checkpoint (village, shrines, ...). */
  checkpoint?: boolean;
}

export const LOCATIONS: LocationDef[] = [
  { id: 'starting_glade', name: 'Starting Glade', region: 'forest', pos: [0, 330], radius: 18, checkpoint: true },
  { id: 'bramble_hollow', name: 'Bramble Hollow', region: 'forest', pos: [42, 262], radius: 20 },
  { id: 'forest_shrine', name: 'Shrine of First Light', region: 'forest', pos: [-55, 258], radius: 14, checkpoint: true },
  { id: 'thornmaw_lair', name: "Thornmaw's Clearing", region: 'forest', pos: [0, 200], radius: 22 },
  { id: 'village', name: 'Willowmere Village', region: 'plains', pos: [0, 20], radius: 32, checkpoint: true },
  { id: 'windmill_farm', name: 'Windmill Farm', region: 'plains', pos: [60, 68], radius: 22 },
  { id: 'old_watchtower', name: 'Old Watchtower', region: 'plains', pos: [-70, -45], radius: 14 },
  { id: 'scholar_camp', name: "Quill's Camp", region: 'valley', pos: [178, 6], radius: 14, checkpoint: true },
  { id: 'rune_terrace', name: 'Rune Terrace', region: 'valley', pos: [270, -10], radius: 30 },
  { id: 'crystal_falls', name: 'Crystal Falls', region: 'valley', pos: [295, 65], radius: 18 },
  { id: 'crystal_cave', name: 'Heart of the Crystal', region: 'valley', pos: [358, -10], radius: 20 },
  { id: 'hermit_hut', name: "Old Moss's Hut", region: 'swamp', pos: [-180, 10], radius: 14, checkpoint: true },
  { id: 'mire_walk', name: 'The Mire Walk', region: 'swamp', pos: [-260, -10], radius: 30 },
  { id: 'sunken_temple', name: 'Sunken Temple', region: 'swamp', pos: [-358, -10], radius: 20 },
  { id: 'castle_gate', name: 'Castle Gate', region: 'castle', pos: [0, -160], radius: 14, checkpoint: true },
  { id: 'castle_courtyard', name: 'Royal Courtyard', region: 'castle', pos: [0, -215], radius: 26, checkpoint: true },
  { id: 'castle_gardens', name: 'Moonlit Gardens', region: 'castle', pos: [-55, -245], radius: 18 },
  { id: 'throne_hall', name: 'Hall of the Hollow Crown', region: 'castle', pos: [0, -310], radius: 24 },
];

export type NpcId =
  | 'elder_rowan'
  | 'herbalist_fern'
  | 'mayor_elin'
  | 'blacksmith_bruna'
  | 'old_mae'
  | 'farmer_bram'
  | 'scholar_quill'
  | 'hermit_moss';

export interface NpcDef {
  id: NpcId;
  name: string;
  title: string;
  region: RegionId;
  pos: [number, number];
  /** Facing yaw in radians. */
  yaw: number;
  /** Look variety for the NPC model factory. */
  look: { robe: string; accent: string; hair: string; skin: string; hat?: 'hood' | 'wide' | 'none'; beard?: boolean; apron?: boolean };
}

export const NPCS: NpcDef[] = [
  { id: 'elder_rowan', name: 'Elder Rowan', title: 'Keeper of the Glade', region: 'forest', pos: [5, 320], yaw: Math.PI, look: { robe: '#3f7d4e', accent: '#e6c36a', hair: '#e8e8e8', skin: '#e9b98f', hat: 'hood', beard: true } },
  { id: 'herbalist_fern', name: 'Fern', title: 'Herbalist', region: 'forest', pos: [-30, 292], yaw: Math.PI / 2, look: { robe: '#7a5aa8', accent: '#9cff6b', hair: '#c0582f', skin: '#f1c7a1', hat: 'wide' } },
  { id: 'mayor_elin', name: 'Mayor Elin', title: 'Mayor of Willowmere', region: 'plains', pos: [0, 8], yaw: Math.PI, look: { robe: '#2f5fa8', accent: '#ffd84d', hair: '#3a2a1e', skin: '#d9a47c', hat: 'none' } },
  { id: 'blacksmith_bruna', name: 'Bruna', title: 'Blacksmith & Merchant', region: 'plains', pos: [16, 26], yaw: -Math.PI / 2, look: { robe: '#6b4a32', accent: '#ff8a3c', hair: '#1f1f1f', skin: '#a8714f', hat: 'none', apron: true } },
  { id: 'old_mae', name: 'Old Mae', title: 'Village Elder', region: 'plains', pos: [-16, 30], yaw: Math.PI / 2, look: { robe: '#a83f5f', accent: '#f0e0c0', hair: '#d8d8d8', skin: '#efc3a0', hat: 'hood' } },
  { id: 'farmer_bram', name: 'Bram', title: 'Farmer', region: 'plains', pos: [52, 60], yaw: Math.PI, look: { robe: '#8a7a3a', accent: '#e8b931', hair: '#7a4a22', skin: '#e0a882', hat: 'wide', beard: true } },
  { id: 'scholar_quill', name: 'Quill', title: 'Crystal Scholar', region: 'valley', pos: [176, 8], yaw: -Math.PI / 2, look: { robe: '#5a3fa8', accent: '#8fd3ff', hair: '#f0d080', skin: '#f1c7a1', hat: 'none' } },
  { id: 'hermit_moss', name: 'Old Moss', title: 'Swamp Hermit', region: 'swamp', pos: [-182, 12], yaw: Math.PI / 2, look: { robe: '#3d6b4a', accent: '#c7ff6b', hair: '#9aa58a', skin: '#c9a27f', hat: 'hood', beard: true } },
];

export interface ChestDef {
  id: string;
  region: RegionId;
  pos: [number, number];
  yaw: number;
  coins: number;
  items: Record<string, number>;
  /** Visual tier: wooden / iron / royal. */
  tier: 'wood' | 'iron' | 'royal';
  /** Optional flag that must be set before the chest can be reached/opened (barriers). */
  requiresFlag?: string;
}

export const CHESTS: ChestDef[] = [
  { id: 'forest_chest_1', region: 'forest', pos: [52, 288], yaw: -0.6, coins: 30, items: { health_potion: 1, iron_ore: 1 }, tier: 'wood' },
  { id: 'forest_chest_hollow', region: 'forest', pos: [48, 252], yaw: 0.4, coins: 40, items: { mana_potion: 2 }, tier: 'wood' },
  // Behind a crystal barrier that only Crystal Nova can shatter (reason to revisit).
  { id: 'forest_secret_chest', region: 'forest', pos: [-72, 205], yaw: 0.8, coins: 80, items: { briar_cleaver: 1, heart_crystal: 1 }, tier: 'royal', requiresFlag: 'barrier_forest_broken' },
  { id: 'plains_tower_chest', region: 'plains', pos: [-72, -47], yaw: 0, coins: 40, items: { lost_ring: 1, iron_ore: 2 }, tier: 'iron' },
  { id: 'plains_hidden_chest', region: 'plains', pos: [92, -55], yaw: 2.2, coins: 60, items: { heart_crystal: 1 }, tier: 'iron' },
  { id: 'valley_chest_1', region: 'valley', pos: [205, -60], yaw: 1.1, coins: 50, items: { mana_potion: 2, crystal_shard: 2 }, tier: 'iron' },
  { id: 'valley_chest_falls', region: 'valley', pos: [298, 75], yaw: 3.1, coins: 70, items: { crystal_plate: 1 }, tier: 'royal' },
  { id: 'swamp_chest_1', region: 'swamp', pos: [-222, -70], yaw: -0.3, coins: 80, items: { greater_health_potion: 2, heart_crystal: 1 }, tier: 'iron' },
  { id: 'swamp_chest_ruin', region: 'swamp', pos: [-305, 55], yaw: 0.9, coins: 60, items: { mana_bloom: 1, swamp_moss: 2 }, tier: 'wood' },
  { id: 'castle_chest_garden', region: 'castle', pos: [-60, -250], yaw: 1.4, coins: 120, items: { greater_health_potion: 3, mana_potion: 3 }, tier: 'royal' },
];

export interface SwitchDef {
  id: string;
  name: string;
  region: RegionId;
  pos: [number, number];
  /** Visual style. */
  style: 'shrine' | 'rune_pillar' | 'beacon' | 'lever';
  /** Flag that must be set before it can be activated (optional). */
  requiresFlag?: string;
}

export const SWITCHES: SwitchDef[] = [
  { id: 'forest_shrine', name: 'Shrine of First Light', region: 'forest', pos: [-55, 258], style: 'shrine' },
  { id: 'valley_rune_1', name: 'Rune Pillar of Dawn', region: 'valley', pos: [232, -58], style: 'rune_pillar' },
  { id: 'valley_rune_2', name: 'Rune Pillar of Dusk', region: 'valley', pos: [305, 42], style: 'rune_pillar' },
  { id: 'valley_rune_3', name: 'Rune Pillar of Night', region: 'valley', pos: [318, -52], style: 'rune_pillar' },
  { id: 'swamp_beacon_1', name: 'Mire Beacon', region: 'swamp', pos: [-248, 58], style: 'beacon' },
  { id: 'swamp_beacon_2', name: 'Mire Beacon', region: 'swamp', pos: [-312, -58], style: 'beacon' },
];

export interface DoorDef {
  id: string;
  name: string;
  region: RegionId;
  pos: [number, number];
  yaw: number;
  /** Width of the opening (collider). */
  width: number;
  /** The flag that opens this door. */
  openFlag: string;
  style: 'gate_wood' | 'gate_crystal' | 'fog_barrier' | 'castle_gate' | 'crystal_barrier' | 'temple_door';
  /** Shown when the player tries to pass while locked. */
  lockedHint: string;
}

export const DOORS: DoorDef[] = [
  { id: 'forest_gate', name: 'Bramble Gate', region: 'forest', pos: [0, 128], yaw: 0, width: 16, openFlag: 'gate_forest_open', style: 'gate_wood', lockedHint: 'Thick brambles block the path. Thornmaw’s magic holds them shut.' },
  { id: 'valley_gate', name: 'Crystal Gate', region: 'plains', pos: [140, -1], yaw: Math.PI / 2, width: 16, openFlag: 'gate_valley_open', style: 'gate_crystal', lockedHint: 'The crystal gate is sealed. Mayor Elin holds the key.' },
  { id: 'swamp_gate', name: 'Cursed Fog', region: 'plains', pos: [-140, -1], yaw: Math.PI / 2, width: 16, openFlag: 'gate_swamp_open', style: 'fog_barrier', lockedHint: 'A cursed fog swallows the path. Only true sunlight could part it.' },
  { id: 'castle_gate', name: 'Castle Gate', region: 'castle', pos: [0, -150], yaw: 0, width: 14, openFlag: 'gate_castle_open', style: 'castle_gate', lockedHint: 'Two empty sigil sockets glow faintly on the gate: one crystal, one mire.' },
  { id: 'valley_cave_door', name: 'Crystal Seal', region: 'valley', pos: [330, -10], yaw: Math.PI / 2, width: 12, openFlag: 'valley_cave_open', style: 'gate_crystal', lockedHint: 'Three rune pillars must be awakened to break this seal.' },
  { id: 'swamp_temple_door', name: 'Temple Door', region: 'swamp', pos: [-332, -10], yaw: Math.PI / 2, width: 12, openFlag: 'swamp_temple_open', style: 'temple_door', lockedHint: 'The temple door is dark. Light both Mire Beacons.' },
  { id: 'forest_barrier', name: 'Crystal Barrier', region: 'forest', pos: [-66, 212], yaw: 0.8, width: 6, openFlag: 'barrier_forest_broken', style: 'crystal_barrier', lockedHint: 'Dense crystal blocks the way. A powerful burst of crystal magic might shatter it.' },
  { id: 'castle_throne_door', name: 'Throne Hall Door', region: 'castle', pos: [0, -275], yaw: 0, width: 10, openFlag: 'throne_open', style: 'castle_gate', lockedHint: 'The hall is sealed while the castle guardians stand.' },
];

export type EnemyType = 'goblin' | 'mushroom' | 'wolf' | 'sprite' | 'guardian' | 'dragonfly' | 'lurker' | 'knight';
export type BossId = 'thornmaw' | 'colossus' | 'mire_queen' | 'hollow_king';

export interface SpawnDef {
  id: string;
  type: EnemyType;
  region: RegionId;
  pos: [number, number];
  count: number;
  /** Scatter radius around pos. */
  radius: number;
  /** Optional flag: spawn group only becomes active when this flag is set. */
  activeFlag?: string;
}

export const SPAWNS: SpawnDef[] = [
  // Forest
  { id: 'f_goblins_hollow', type: 'goblin', region: 'forest', pos: [42, 262], count: 4, radius: 10 },
  { id: 'f_mushrooms', type: 'mushroom', region: 'forest', pos: [-38, 228], count: 3, radius: 10 },
  { id: 'f_goblins_path', type: 'goblin', region: 'forest', pos: [20, 222], count: 2, radius: 6 },
  { id: 'f_wolves', type: 'wolf', region: 'forest', pos: [70, 215], count: 2, radius: 6 },
  // Plains
  { id: 'p_wolves_farm', type: 'wolf', region: 'plains', pos: [85, 85], count: 4, radius: 12 },
  { id: 'p_goblins_camp', type: 'goblin', region: 'plains', pos: [-62, 64], count: 3, radius: 8 },
  { id: 'p_dragonflies', type: 'dragonfly', region: 'plains', pos: [-40, -40], count: 3, radius: 10 },
  { id: 'p_wolves_tower', type: 'wolf', region: 'plains', pos: [-58, -62], count: 2, radius: 6 },
  { id: 'p_mushrooms', type: 'mushroom', region: 'plains', pos: [70, -40], count: 3, radius: 8 },
  // Valley
  { id: 'v_sprites_1', type: 'sprite', region: 'valley', pos: [222, 22], count: 3, radius: 10 },
  { id: 'v_sprites_2', type: 'sprite', region: 'valley', pos: [245, -42], count: 2, radius: 8 },
  { id: 'v_guardian_1', type: 'guardian', region: 'valley', pos: [265, 12], count: 1, radius: 2 },
  { id: 'v_sprites_3', type: 'sprite', region: 'valley', pos: [300, 30], count: 3, radius: 10 },
  { id: 'v_guardian_2', type: 'guardian', region: 'valley', pos: [312, -30], count: 1, radius: 2 },
  { id: 'v_wolves', type: 'wolf', region: 'valley', pos: [210, 50], count: 3, radius: 8 },
  // Swamp
  { id: 's_lurkers_1', type: 'lurker', region: 'swamp', pos: [-228, 22], count: 2, radius: 8 },
  { id: 's_dragonflies', type: 'dragonfly', region: 'swamp', pos: [-240, -22], count: 3, radius: 10 },
  { id: 's_lurkers_2', type: 'lurker', region: 'swamp', pos: [-262, -50], count: 2, radius: 8 },
  { id: 's_mushrooms', type: 'mushroom', region: 'swamp', pos: [-205, -38], count: 3, radius: 8 },
  { id: 's_lurkers_3', type: 'lurker', region: 'swamp', pos: [-300, 30], count: 2, radius: 8 },
  { id: 's_goblins', type: 'goblin', region: 'swamp', pos: [-290, -30], count: 3, radius: 8 },
  // Castle
  { id: 'c_knights_court', type: 'knight', region: 'castle', pos: [0, -215], count: 3, radius: 12 },
  { id: 'c_guardians', type: 'guardian', region: 'castle', pos: [30, -240], count: 1, radius: 2 },
  { id: 'c_guardians_2', type: 'guardian', region: 'castle', pos: [-30, -240], count: 1, radius: 2 },
  { id: 'c_knights_garden', type: 'knight', region: 'castle', pos: [-50, -255], count: 2, radius: 8 },
  { id: 'c_sprites', type: 'sprite', region: 'castle', pos: [45, -260], count: 2, radius: 6 },
];

export interface BossDef {
  id: BossId;
  name: string;
  title: string;
  region: RegionId;
  /** Arena centre and radius. The fight starts when the player enters the arena. */
  arena: [number, number];
  arenaRadius: number;
  /** Flag that must be set before the boss appears. */
  requiresFlag?: string;
  /** Flag set when defeated. */
  defeatedFlag: string;
}

export const BOSSES: BossDef[] = [
  { id: 'thornmaw', name: 'Thornmaw', title: 'the Bramble Troll', region: 'forest', arena: [0, 200], arenaRadius: 22, requiresFlag: 'forest_shrine_lit', defeatedFlag: 'boss_thornmaw' },
  { id: 'colossus', name: 'The Prism Colossus', title: 'Heart of the Valley', region: 'valley', arena: [358, -10], arenaRadius: 22, defeatedFlag: 'boss_colossus' },
  { id: 'mire_queen', name: 'Morwen', title: 'the Mire Queen', region: 'swamp', arena: [-358, -10], arenaRadius: 22, defeatedFlag: 'boss_mire_queen' },
  { id: 'hollow_king', name: 'Malgrath', title: 'the Hollow King', region: 'castle', arena: [0, -310], arenaRadius: 24, defeatedFlag: 'boss_hollow_king' },
];

export interface PickupDef {
  id: string;
  itemId: string;
  qty: number;
  region: RegionId;
  pos: [number, number];
}

const p = (id: string, itemId: string, region: RegionId, x: number, z: number, qty = 1): PickupDef => ({ id, itemId, qty, region, pos: [x, z] });

export const PICKUPS: PickupDef[] = [
  // Glowcaps for Fern's side quest
  p('glowcap_1', 'glowcap', 'forest', -22, 305),
  p('glowcap_2', 'glowcap', 'forest', -46, 282),
  p('glowcap_3', 'glowcap', 'forest', 26, 306),
  p('glowcap_4', 'glowcap', 'forest', 62, 238),
  p('glowcap_5', 'glowcap', 'forest', -62, 222),
  p('glowcap_6', 'glowcap', 'forest', 34, 212),
  p('glowcap_7', 'glowcap', 'forest', -80, 300),
  p('forest_mana_bloom', 'mana_bloom', 'forest', -88, 262),
  p('forest_ore_1', 'iron_ore', 'forest', 75, 300),
  // Plains
  p('plains_ore_1', 'iron_ore', 'plains', 40, -62),
  p('plains_ore_2', 'iron_ore', 'plains', -32, 92),
  p('plains_ore_3', 'iron_ore', 'plains', 98, 20),
  p('plains_potion', 'health_potion', 'plains', 64, 76),
  // Valley crystal shards
  p('shard_1', 'crystal_shard', 'valley', 215, -20),
  p('shard_2', 'crystal_shard', 'valley', 250, 40),
  p('shard_3', 'crystal_shard', 'valley', 280, -60),
  p('shard_4', 'crystal_shard', 'valley', 320, 20),
  p('shard_5', 'crystal_shard', 'valley', 268, 70),
  p('shard_6', 'crystal_shard', 'valley', 200, 30),
  p('valley_mana_bloom', 'mana_bloom', 'valley', 252, 82),
  // Swamp moss
  p('moss_1', 'swamp_moss', 'swamp', -210, 30),
  p('moss_2', 'swamp_moss', 'swamp', -250, -30),
  p('moss_3', 'swamp_moss', 'swamp', -280, 45),
  p('moss_4', 'swamp_moss', 'swamp', -300, -40),
  p('moss_5', 'swamp_moss', 'swamp', -232, 70),
  // Castle
  p('castle_heart', 'heart_crystal', 'castle', 58, -228),
];
