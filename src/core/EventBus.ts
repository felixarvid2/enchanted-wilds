import type { Vector3 } from 'three';
import type { RegionId } from './types';

/** Every cross-system event in the game. Systems talk through this bus instead of importing each other. */
export interface GameEvents {
  'enemy:windup': { type: string; position: Vector3; boss: boolean };
  'enemy:telegraph': { position: Vector3; radius: number };
  'enemy:killed': { enemyId: string; type: string; region: RegionId; xp: number; position: Vector3 };
  'enemy:damaged': { enemyId: string; amount: number; position: Vector3; crit: boolean };
  'boss:started': { bossId: string; name: string };
  'boss:health': { bossId: string; hp: number; maxHp: number; phase: number };
  'boss:defeated': { bossId: string };
  'player:damaged': { amount: number; source: string };
  'player:healed': { amount: number };
  'player:died': {};
  'player:respawned': {};
  'player:levelup': { level: number };
  'player:attack': { kind: 'light' | 'heavy' | 'combo3' };
  'player:cast': { spell: string };
  'player:dodge': {};
  'player:footstep': { surface: 'grass' | 'stone' | 'wood' | 'water' };
  'player:jump': {};
  'player:land': {};
  'item:added': { itemId: string; qty: number };
  'item:used': { itemId: string };
  'item:equipped': { itemId: string };
  'coins:changed': { coins: number; delta: number };
  'chest:opened': { chestId: string };
  'npc:talk': { npcId: string };
  'switch:activated': { switchId: string };
  'flag:set': { flag: string };
  'region:entered': { region: RegionId };
  'location:discovered': { locationId: string };
  'quest:started': { questId: string };
  'quest:updated': { questId: string };
  'quest:completed': { questId: string };
  'notify': { text: string; kind?: 'info' | 'quest' | 'item' | 'warning' | 'level' };
  'dialogue:open': { npcId: string };
  'dialogue:close': {};
  'ui:sfx': { name: 'click' | 'hover' | 'open' | 'close' | 'error' | 'buy' | 'equip' };
  'game:state': { state: GameMode };
  'game:victory': {};
  'settings:changed': {};
}

export type GameMode = 'loading' | 'menu' | 'playing' | 'paused' | 'dialogue' | 'panel' | 'dead' | 'victory';

type Handler<T> = (payload: T) => void;

export class EventBus {
  private handlers = new Map<keyof GameEvents, Set<Handler<any>>>();

  on<K extends keyof GameEvents>(event: K, handler: Handler<GameEvents[K]>): () => void {
    let set = this.handlers.get(event);
    if (!set) this.handlers.set(event, (set = new Set()));
    set.add(handler);
    return () => set!.delete(handler);
  }

  emit<K extends keyof GameEvents>(event: K, payload: GameEvents[K]): void {
    const set = this.handlers.get(event);
    if (!set) return;
    for (const h of set) {
      try {
        h(payload);
      } catch (err) {
        console.error(`[EventBus] handler for ${String(event)} failed`, err);
      }
    }
  }
}

/** Global singleton bus. */
export const bus = new EventBus();
