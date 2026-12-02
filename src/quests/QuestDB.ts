import type { EnemyType, BossId, NpcId } from '../world/WorldData';
import type { RegionId } from '../core/types';

export type Objective =
  | { type: 'talk'; npc: NpcId; text: string }
  | { type: 'kill'; enemy: EnemyType; count: number; region?: RegionId; text: string }
  | { type: 'collect'; item: string; count: number; text: string }
  /** Talk to an NPC while holding items; the items are removed. */
  | { type: 'deliver'; npc: NpcId; item: string; count: number; text: string }
  | { type: 'switch'; ids: string[]; text: string }
  | { type: 'boss'; boss: BossId; text: string }
  | { type: 'reach'; location: string; text: string }
  | { type: 'region'; region: RegionId; text: string }
  | { type: 'flag'; flag: string; text: string };

export interface QuestReward {
  xp: number;
  coins?: number;
  items?: Record<string, number>;
  abilities?: string[];
  flags?: string[];
}

export interface QuestDef {
  id: string;
  name: string;
  kind: 'main' | 'side';
  region: RegionId;
  giver: NpcId | null;
  summary: string;
  steps: Objective[];
  /** Flags set when each step completes (index aligned with steps, optional). */
  stepFlags?: (string[] | undefined)[];
  reward: QuestReward;
  /** Main quest started automatically after this one completes. */
  next?: string;
}

export const QUESTS: Record<string, QuestDef> = {
  // =========================================================== MAIN
  main_1: {
    id: 'main_1', name: 'The Wilds Awaken', kind: 'main', region: 'forest', giver: 'elder_rowan',
    summary: 'Goblins and a bramble troll have overrun the Emerald Forest. Elder Rowan believes you can drive them back.',
    steps: [
      { type: 'talk', npc: 'elder_rowan', text: 'Speak with Elder Rowan in the Starting Glade' },
      { type: 'kill', enemy: 'goblin', count: 4, region: 'forest', text: 'Drive the goblins out of Bramble Hollow' },
      { type: 'switch', ids: ['forest_shrine'], text: 'Light the Shrine of First Light (west of the glade)' },
      { type: 'boss', boss: 'thornmaw', text: 'Defeat Thornmaw in the clearing to the north' },
      { type: 'reach', location: 'village', text: 'Travel north to Willowmere Village' },
      { type: 'talk', npc: 'mayor_elin', text: 'Speak with Mayor Elin' },
    ],
    stepFlags: [undefined, undefined, ['forest_shrine_lit'], ['gate_forest_open'], undefined, ['gate_valley_open']],
    reward: { xp: 120, coins: 50, items: { health_potion: 2 } },
    next: 'main_2',
  },
  main_2: {
    id: 'main_2', name: 'Shards of Light', kind: 'main', region: 'valley', giver: 'mayor_elin',
    summary: 'A shadow spreads from the Enchanted Castle. Its gate answers only to two sigils. The first lies in Crystal Valley to the east.',
    steps: [
      { type: 'region', region: 'valley', text: 'Enter Crystal Valley through the eastern gate' },
      { type: 'talk', npc: 'scholar_quill', text: 'Ask Quill the scholar about the Crystal Sigil' },
      { type: 'switch', ids: ['valley_rune_1', 'valley_rune_2', 'valley_rune_3'], text: 'Awaken the three Rune Pillars' },
      { type: 'boss', boss: 'colossus', text: 'Defeat the Prism Colossus in the Heart of the Crystal' },
    ],
    stepFlags: [undefined, undefined, ['valley_cave_open'], undefined],
    reward: { xp: 300, coins: 120, items: { crystal_sigil: 1, sunlit_lantern: 1 } },
    next: 'main_3',
  },
  main_3: {
    id: 'main_3', name: 'Into the Mire', kind: 'main', region: 'swamp', giver: 'mayor_elin',
    summary: 'The Sunlit Lantern can part the cursed fog west of the village. The Mire Queen guards the second sigil.',
    steps: [
      { type: 'talk', npc: 'mayor_elin', text: 'Show the Sunlit Lantern to Mayor Elin' },
      { type: 'region', region: 'swamp', text: 'Pass through the fog into the Forgotten Swamp' },
      { type: 'switch', ids: ['swamp_beacon_1', 'swamp_beacon_2'], text: 'Light both Mire Beacons' },
      { type: 'boss', boss: 'mire_queen', text: 'Defeat Morwen, the Mire Queen, in the Sunken Temple' },
    ],
    stepFlags: [['gate_swamp_open'], undefined, ['swamp_temple_open'], undefined],
    reward: { xp: 500, coins: 200, items: { swamp_sigil: 1, sunfire_blade: 1 } },
    next: 'main_4',
  },
  main_4: {
    id: 'main_4', name: 'The Hollow Crown', kind: 'main', region: 'castle', giver: 'mayor_elin',
    summary: 'With both sigils in hand, the castle gate north of the village will open. End the Hollow King’s reign.',
    steps: [
      { type: 'talk', npc: 'mayor_elin', text: 'Tell Mayor Elin you are ready' },
      { type: 'flag', flag: 'gate_castle_open', text: 'Place both sigils in the Castle Gate (north of the village)' },
      { type: 'kill', enemy: 'knight', count: 5, region: 'castle', text: 'Defeat the Hollow Knights guarding the castle' },
      { type: 'boss', boss: 'hollow_king', text: 'Defeat Malgrath, the Hollow King' },
    ],
    stepFlags: [undefined, undefined, ['throne_open'], ['game_complete']],
    reward: { xp: 1000, coins: 500 },
  },
  // =========================================================== SIDE
  side_glowcaps: {
    id: 'side_glowcaps', name: 'Mushroom Medicine', kind: 'side', region: 'forest', giver: 'herbalist_fern',
    summary: 'Fern needs glowing mushrooms to brew remedies for the village.',
    steps: [
      { type: 'collect', item: 'glowcap', count: 5, text: 'Gather Glowcap Mushrooms' },
      { type: 'deliver', npc: 'herbalist_fern', item: 'glowcap', count: 5, text: 'Bring the Glowcaps to Fern' },
    ],
    reward: { xp: 80, coins: 40, items: { health_potion: 3, mana_potion: 1 } },
  },
  side_wolves: {
    id: 'side_wolves', name: 'Wolves at the Fence', kind: 'side', region: 'plains', giver: 'farmer_bram',
    summary: 'Enchanted wolves keep raiding Bram’s sheep pens near the windmill.',
    steps: [
      { type: 'kill', enemy: 'wolf', count: 4, region: 'plains', text: 'Hunt the wolves around Windmill Farm' },
      { type: 'talk', npc: 'farmer_bram', text: 'Return to Farmer Bram' },
    ],
    reward: { xp: 120, coins: 80, items: { leather_armor: 1 } },
  },
  side_ring: {
    id: 'side_ring', name: 'The Lost Heirloom', kind: 'side', region: 'plains', giver: 'old_mae',
    summary: 'Old Mae lost her family ring when bandits fled to the old watchtower, south-west of the village.',
    steps: [
      { type: 'collect', item: 'lost_ring', count: 1, text: 'Search the Old Watchtower for Mae’s ring' },
      { type: 'deliver', npc: 'old_mae', item: 'lost_ring', count: 1, text: 'Return the ring to Old Mae' },
    ],
    reward: { xp: 100, coins: 30, items: { sapphire_ring: 1 } },
  },
  side_shards: {
    id: 'side_shards', name: 'Crystal Resonance', kind: 'side', region: 'valley', giver: 'scholar_quill',
    summary: 'Quill is studying the song of the valley crystals and needs samples.',
    steps: [
      { type: 'collect', item: 'crystal_shard', count: 6, text: 'Collect Crystal Shards' },
      { type: 'deliver', npc: 'scholar_quill', item: 'crystal_shard', count: 6, text: 'Bring the shards to Quill' },
    ],
    reward: { xp: 200, coins: 100, items: { heart_crystal: 1, crystal_blade: 1 } },
  },
  side_moss: {
    id: 'side_moss', name: 'Lights in the Mire', kind: 'side', region: 'swamp', giver: 'hermit_moss',
    summary: 'Old Moss wants the bog lurkers thinned out and some lumen moss for his lamps.',
    steps: [
      { type: 'kill', enemy: 'lurker', count: 3, region: 'swamp', text: 'Defeat Bog Lurkers' },
      { type: 'collect', item: 'swamp_moss', count: 3, text: 'Gather Lumen Moss' },
      { type: 'deliver', npc: 'hermit_moss', item: 'swamp_moss', count: 3, text: 'Bring the moss to Old Moss' },
    ],
    reward: { xp: 250, coins: 120, items: { heartwood_amulet: 1 } },
  },
};

/** Abilities unlocked by bosses / shrines. */
export const BOSS_REWARDS: Record<BossId, { xp: number; coins: number; ability?: string; items?: Record<string, number> }> = {
  thornmaw: { xp: 150, coins: 60, ability: 'whirlwind', items: { health_potion: 2 } },
  colossus: { xp: 300, coins: 120, ability: 'nova', items: { crystal_shard: 3 } },
  mire_queen: { xp: 450, coins: 160, ability: 'bloom', items: { swamp_moss: 2 } },
  hollow_king: { xp: 0, coins: 0 },
};
