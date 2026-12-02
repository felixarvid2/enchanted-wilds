import { bus } from '../core/EventBus';
import { state, hasFlag } from '../game/GameState';
import { QUESTS, type QuestDef, type Objective } from './QuestDB';
import { addCoins, addItem, addXp, itemCount, removeItem, setFlag, unlockAbility } from '../game/Progression';
import { BOSSES, LOCATIONS, type NpcId } from '../world/WorldData';

/**
 * Quest state machine. Quest progress lives in GameState so it saves automatically.
 * Objectives are evaluated against flags/inventory, plus kill counters fed by events.
 */
export class QuestSystem {
  constructor() {
    bus.on('enemy:killed', (e) => this.onKill(e.type, e.region));
    bus.on('flag:set', () => this.evaluate());
    bus.on('item:added', () => this.evaluate());
    bus.on('region:entered', (e) => {
      setFlag(`region_${e.region}`);
    });
  }

  startQuest(id: string): void {
    const q = QUESTS[id];
    if (!q || state.data.quests[id]) return;
    state.data.quests[id] = { status: 'active', step: 0, count: 0 };
    bus.emit('quest:started', { questId: id });
    bus.emit('notify', { text: `New quest: ${q.name}`, kind: 'quest' });
    this.evaluate();
  }

  isActive(id: string): boolean {
    return state.data.quests[id]?.status === 'active';
  }
  isCompleted(id: string): boolean {
    return state.data.quests[id]?.status === 'completed';
  }

  /** Current objective of an active quest. */
  currentObjective(id: string): Objective | null {
    const q = QUESTS[id];
    const p = state.data.quests[id];
    if (!q || !p || p.status !== 'active') return null;
    return q.steps[p.step] ?? null;
  }

  /** Human readable objective text including progress counters. */
  objectiveText(id: string): string {
    const obj = this.currentObjective(id);
    if (!obj) return '';
    const p = state.data.quests[id];
    if (obj.type === 'kill') return `${obj.text} (${p.count}/${obj.count})`;
    if (obj.type === 'collect') return `${obj.text} (${Math.min(itemCount(obj.item), obj.count)}/${obj.count})`;
    if (obj.type === 'switch') {
      const done = obj.ids.filter((s) => hasFlag(`switch_${s}`)).length;
      return obj.ids.length > 1 ? `${obj.text} (${done}/${obj.ids.length})` : obj.text;
    }
    return obj.text;
  }

  activeQuests(): QuestDef[] {
    return Object.keys(state.data.quests)
      .filter((id) => state.data.quests[id].status === 'active')
      .map((id) => QUESTS[id])
      .filter(Boolean)
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'main' ? -1 : 1));
  }

  completedQuests(): QuestDef[] {
    return Object.keys(state.data.quests)
      .filter((id) => state.data.quests[id].status === 'completed')
      .map((id) => QUESTS[id])
      .filter(Boolean);
  }

  /** The tracked quest objective world position (for the HUD marker / map), if known. */
  objectiveTarget(id: string): [number, number] | null {
    const obj = this.currentObjective(id);
    if (!obj) return null;
    // Resolved lazily to avoid circular imports with WorldData consumers.
    return resolveTarget(obj);
  }

  /** The quest the HUD tracks: first active main quest, otherwise first side quest. */
  trackedQuest(): QuestDef | null {
    return this.activeQuests()[0] ?? null;
  }

  private onKill(type: string, region: string): void {
    for (const q of this.activeQuests()) {
      const obj = this.currentObjective(q.id);
      if (obj?.type === 'kill' && obj.enemy === type && (!obj.region || obj.region === region)) {
        const p = state.data.quests[q.id];
        p.count++;
        bus.emit('quest:updated', { questId: q.id });
      }
    }
    this.evaluate();
  }

  /** Called by dialogue when the player talks to an NPC. Returns true if an objective advanced. */
  onTalk(npc: NpcId): boolean {
    let advanced = false;
    for (const q of this.activeQuests()) {
      const obj = this.currentObjective(q.id);
      if (!obj) continue;
      if (obj.type === 'talk' && obj.npc === npc) {
        this.advance(q.id);
        advanced = true;
      } else if (obj.type === 'deliver' && obj.npc === npc && itemCount(obj.item) >= obj.count) {
        removeItem(obj.item, obj.count);
        this.advance(q.id);
        advanced = true;
      }
    }
    if (advanced) this.evaluate();
    return advanced;
  }

  /** Does talking to this NPC advance some active objective? (Used for "!" markers.) */
  npcHasObjective(npc: NpcId): boolean {
    for (const q of this.activeQuests()) {
      const obj = this.currentObjective(q.id);
      if (!obj) continue;
      if (obj.type === 'talk' && obj.npc === npc) return true;
      if (obj.type === 'deliver' && obj.npc === npc && itemCount(obj.item) >= obj.count) return true;
    }
    return false;
  }

  /** Re-check all non-event objectives. */
  evaluate(): void {
    let changed = true;
    let guard = 0;
    while (changed && guard++ < 20) {
      changed = false;
      for (const q of this.activeQuests()) {
        const obj = this.currentObjective(q.id);
        if (obj && this.isSatisfied(q.id, obj)) {
          this.advance(q.id);
          changed = true;
        }
      }
    }
  }

  private isSatisfied(id: string, obj: Objective): boolean {
    const p = state.data.quests[id];
    switch (obj.type) {
      case 'kill':
        return p.count >= obj.count;
      case 'collect':
        return itemCount(obj.item) >= obj.count;
      case 'switch':
        return obj.ids.every((s) => hasFlag(`switch_${s}`));
      case 'boss': {
        const b = BOSSES.find((x) => x.id === obj.boss);
        return !!b && hasFlag(b.defeatedFlag);
      }
      case 'reach':
        return hasFlag(`loc_${obj.location}`);
      case 'region':
        return hasFlag(`region_${obj.region}`);
      case 'flag':
        return hasFlag(obj.flag);
      default:
        return false; // talk / deliver are event-driven
    }
  }

  private advance(id: string): void {
    const q = QUESTS[id];
    const p = state.data.quests[id];
    if (!q || !p || p.status !== 'active') return;
    // Move to the next step BEFORE setting step flags: setFlag re-enters evaluate() through the
    // 'flag:set' event, and a nested evaluate must see the new step (otherwise a step is skipped).
    const flags = q.stepFlags?.[p.step] ?? [];
    p.step++;
    p.count = 0;
    const done = p.step >= q.steps.length;
    if (done) p.status = 'completed';
    for (const f of flags) setFlag(f);
    if (done) {
      this.complete(id);
    } else {
      bus.emit('quest:updated', { questId: id });
      bus.emit('notify', { text: this.objectiveText(id), kind: 'quest' });
    }
  }

  private complete(id: string): void {
    const q = QUESTS[id];
    const p = state.data.quests[id];
    p.status = 'completed';
    bus.emit('quest:completed', { questId: id });
    bus.emit('notify', { text: `Quest complete: ${q.name}`, kind: 'quest' });
    const r = q.reward;
    if (r.coins) addCoins(r.coins);
    for (const [item, n] of Object.entries(r.items ?? {})) addItem(item, n);
    for (const a of r.abilities ?? []) unlockAbility(a);
    for (const f of r.flags ?? []) setFlag(f);
    addXp(r.xp);
    if (q.next) this.startQuest(q.next);
  }
}

function resolveTarget(obj: Objective): [number, number] | null {
  // Imported lazily-safe data tables
  switch (obj.type) {
    case 'talk':
    case 'deliver':
      return npcPos(obj.npc);
    case 'reach': {
      const l = LOCATIONS.find((x) => x.id === obj.location);
      return l ? l.pos : null;
    }
    case 'boss': {
      const b = BOSSES.find((x) => x.id === obj.boss);
      return b ? b.arena : null;
    }
    case 'switch': {
      const next = obj.ids.find((s) => !hasFlag(`switch_${s}`));
      return next ? switchPos(next) : null;
    }
    case 'region':
      return regionEntry(obj.region);
    case 'flag':
      if (obj.flag === 'gate_castle_open') return [0, -150];
      return null;
    case 'kill':
      return killTarget(obj.enemy, obj.region);
    default:
      return null;
  }
}

// Late-bound helpers (populated from WorldData to keep this module data-driven).
import { NPCS, SWITCHES, SPAWNS } from '../world/WorldData';
function npcPos(id: string): [number, number] | null {
  return NPCS.find((n) => n.id === id)?.pos ?? null;
}
function switchPos(id: string): [number, number] | null {
  return SWITCHES.find((s) => s.id === id)?.pos ?? null;
}
function regionEntry(region: string): [number, number] | null {
  const map: Record<string, [number, number]> = { valley: [165, -3], swamp: [-165, -3], castle: [0, -165], plains: [0, 60], forest: [0, 300] };
  return map[region] ?? null;
}
function killTarget(enemy: string, region?: string): [number, number] | null {
  const s = SPAWNS.find((sp) => sp.type === enemy && (!region || sp.region === region));
  return s ? s.pos : null;
}
