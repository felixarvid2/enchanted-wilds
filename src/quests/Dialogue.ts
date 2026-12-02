import { state, hasFlag } from '../game/GameState';
import { itemCount } from '../game/Progression';
import { NPCS, type NpcId } from '../world/WorldData';
import type { QuestSystem } from './QuestSystem';

export interface DialogueChoice {
  label: string;
  /** Next node; undefined closes the dialogue. */
  next?: DialogueNode;
  /** Side effect executed when chosen (before moving on). */
  action?: () => void;
}

export interface DialogueNode {
  speaker: string;
  text: string;
  choices: DialogueChoice[];
}

export interface DialogueContext {
  quests: QuestSystem;
  openShop: () => void;
}

const line = (speaker: string, text: string, choices: DialogueChoice[] = [{ label: 'Farewell.' }]): DialogueNode => ({ speaker, text, choices });

/**
 * Builds the dialogue for an NPC based on current quest state.
 * Talk/deliver objectives are resolved by the caller via QuestSystem.onTalk before this runs,
 * so the text reflects what just happened via the `advanced` flag.
 */
export function buildDialogue(npcId: NpcId, ctx: DialogueContext, advanced: boolean): DialogueNode {
  const npc = NPCS.find((n) => n.id === npcId)!;
  const name = npc.name;
  const q = ctx.quests;
  const qs = state.data.quests;
  const step = (id: string) => qs[id]?.step ?? -1;

  switch (npcId) {
    case 'elder_rowan': {
      if (q.isActive('main_1') && step('main_1') === 1 && advanced) {
        return line(name, 'You are awake at last, wanderer! The forest is sick. Goblins swarm Bramble Hollow to the east, and a bramble troll called Thornmaw has sealed the northern path.', [
          {
            label: 'How can I help?',
            next: line(name, 'Drive the goblins from the Hollow first. Then light the Shrine of First Light to the west — its blessing will grant you arcane power. Only then can you face Thornmaw.', [
              { label: 'Any advice for fighting?', next: line(name, 'Left mouse swings your blade — chain three swings for a finishing blow, or hold it for a heavy strike. Press C to roll away from danger. Watch for the glint before an enemy strikes!') },
              { label: 'I will do it.' },
            ]),
          },
        ]);
      }
      if (q.isActive('main_1') && step('main_1') <= 3) return line(name, 'Bramble Hollow lies east, the Shrine of First Light west, and Thornmaw lurks to the north. May the leaves guide you.');
      if (hasFlag('boss_thornmaw') && !q.isCompleted('main_1')) return line(name, 'The brambles wither! The path north to Willowmere is open. Mayor Elin will want to meet you.');
      if (hasFlag('game_complete')) return line(name, 'The castle’s shadow is gone and the forest sings again. Thank you, hero.');
      return line(name, 'The forest remembers those who protect it. Come back whenever you need rest.');
    }

    case 'herbalist_fern': {
      if (!qs['side_glowcaps']) {
        return line(name, 'Oh! A traveller. I am brewing remedies, but the goblins scare me away from the glowcaps — those softly glowing mushrooms. Could you gather five for me?', [
          { label: 'I’ll find them.', action: () => q.startQuest('side_glowcaps') },
          { label: 'Not now.' },
        ]);
      }
      if (advanced && q.isCompleted('side_glowcaps')) return line(name, 'Wonderful, they are perfect! Take these potions — brewed with love and only a little goblin sweat.');
      if (q.isActive('side_glowcaps')) return line(name, `Glowcaps grow near tree roots all over the forest. You have ${itemCount('glowcap')} so far.`);
      return line(name, 'Thanks to you the village will have medicine all winter.');
    }

    case 'mayor_elin': {
      if (advanced && q.isActive('main_2') && step('main_2') === 0) {
        return line(name, 'So you are the one who felled Thornmaw! Listen: a shadow spreads from the Enchanted Castle to the north. Its gate opens only for the Crystal Sigil and the Mire Sigil.', [
          {
            label: 'Where do I find them?',
            next: line(name, 'The Crystal Sigil lies deep in Crystal Valley, east of here. I have unsealed the eastern gate for you. Seek out Quill, a scholar camped by the entrance. Visit Bruna’s smithy before you go!'),
          },
        ]);
      }
      if (advanced && q.isActive('main_3') && step('main_3') === 1) {
        return line(name, 'The Sunlit Lantern! Its light will burn through the cursed fog west of the village. The Mire Queen holds the second sigil in her sunken temple. Be careful — the swamp’s waters are poisonous.');
      }
      if (q.isActive('main_3') && step('main_3') === 0 && itemCount('sunlit_lantern') === 0) return line(name, 'You need something to part the cursed fog. Perhaps the valley holds an answer.');
      if (advanced && q.isActive('main_4') && step('main_4') === 1) {
        return line(name, 'Both sigils… I never thought I would see the day. Go to the castle gate north of the village and set them in place. Willowmere believes in you.');
      }
      if (q.isActive('main_2')) return line(name, 'The Crystal Sigil awaits in the valley to the east. Quill can help you.');
      if (q.isActive('main_3')) return line(name, 'The swamp lies west, past the fog. Light the beacons to open the temple.');
      if (q.isActive('main_4')) return line(name, 'The castle lies north. End this, hero.');
      if (hasFlag('game_complete')) return line(name, 'Willowmere will sing your name for a hundred years!');
      return line(name, 'Welcome to Willowmere, traveller.');
    }

    case 'blacksmith_bruna':
      return line(name, 'Need steel, potions or a sharper edge? Bruna’s got you covered — for a fair price.', [
        { label: 'Show me your wares.', action: () => ctx.openShop() },
        { label: 'Just passing through.' },
      ]);

    case 'old_mae': {
      if (!qs['side_ring']) {
        return line(name, 'Dearie, could an old woman ask a favour? Bandits snatched my family ring and fled to the old watchtower south-west of the village. Those wolves keep me from going myself.', [
          { label: 'I’ll get it back.', action: () => q.startQuest('side_ring') },
          { label: 'Maybe later.' },
        ]);
      }
      if (advanced && q.isCompleted('side_ring')) return line(name, 'My ring! Here — take my other ring, the sapphire one. It always helped my husband with his little spells.');
      if (q.isActive('side_ring')) return line(name, 'The watchtower is south-west, past the sunflower fields. Look for a chest at the top.');
      return line(name, 'Bless you, dear. Come by for pie any time.');
    }

    case 'farmer_bram': {
      if (!qs['side_wolves']) {
        return line(name, 'Those enchanted wolves keep taking my sheep! If you could hunt four of them down, I’d reward you with a fine jerkin.', [
          { label: 'Consider it done.', action: () => q.startQuest('side_wolves') },
          { label: 'Not right now.' },
        ]);
      }
      if (advanced && q.isCompleted('side_wolves')) return line(name, 'The flock is safe! Here, this wolfhide jerkin should keep you safe as well.');
      if (q.isActive('side_wolves')) return line(name, 'They prowl around the fields east of the windmill.');
      return line(name, 'The sheep send their thanks. Baa.');
    }

    case 'scholar_quill': {
      if (advanced && q.isActive('main_2') && step('main_2') === 2) {
        return line(name, 'The Crystal Sigil? It sleeps in the Heart of the Crystal, guarded by the Prism Colossus. The seal opens only if you awaken the three Rune Pillars around the valley. Beware the crystal sprites — they shoot from afar. Dodge their shards!', [
          {
            label: 'Anything else?',
            next: qs['side_shards']
              ? line(name, 'Good luck!')
              : line(name, 'If you find crystal shards, bring me six. I’ll make it worth your while!', [
                  { label: 'Sure.', action: () => q.startQuest('side_shards') },
                  { label: 'Maybe.' },
                ]),
          },
        ]);
      }
      if (!qs['side_shards'] && hasFlag('region_valley')) {
        return line(name, 'The valley crystals sing! Bring me six crystal shards and I’ll reward you with something special.', [
          { label: 'I’ll collect them.', action: () => q.startQuest('side_shards') },
          { label: 'Not now.' },
        ]);
      }
      if (advanced && q.isCompleted('side_shards')) return line(name, 'Marvellous resonance! Take this Prism Edge and a Heart Crystal. The valley thanks you.');
      if (q.isActive('side_shards')) return line(name, `Shards glitter all over the valley. You have ${itemCount('crystal_shard')} of 6.`);
      return line(name, 'Fascinating, fascinating…');
    }

    case 'hermit_moss': {
      if (!qs['side_moss']) {
        return line(name, 'Hmph. Visitors. If you’re going to wander my swamp, make yourself useful: thin out those bog lurkers and bring me three clumps of lumen moss.', [
          { label: 'Fine.', action: () => q.startQuest('side_moss') },
          { label: 'No thanks.' },
        ]);
      }
      if (advanced && q.isCompleted('side_moss')) return line(name, 'Hm. Not bad. Take this heartwood amulet — it’ll keep you alive longer than you deserve.');
      if (q.isActive('side_moss')) return line(name, 'Lurkers in the water, moss on the roots. Don’t step in the deep pools, they bite.');
      return line(name, 'The beacons light the temple door. The Queen waits beyond. Don’t die.');
    }
  }
  return line(name, '…');
}
