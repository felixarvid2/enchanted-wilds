import type { Engine } from '../core/Engine';
import type { GameMode } from '../core/EventBus';
import type { Input } from '../core/Input';
import type { Interactable } from '../core/types';
import type { Player } from '../player/Player';
import type { World } from '../world/World';
import type { QuestSystem } from '../quests/QuestSystem';
import type { DialogueNode } from '../quests/Dialogue';
import type { EnemyManager } from '../enemies/EnemyManager';
import type { CameraRig } from '../player/CameraRig';

export type PanelId = 'inventory' | 'quests' | 'map' | 'shop' | 'settings' | 'controls';

/** What the UI (and other presentation layers) may use from the game. */
export interface GameApi {
  readonly engine: Engine;
  readonly input: Input;
  readonly player: Player;
  readonly world: World;
  readonly quests: QuestSystem;
  readonly enemies: EnemyManager;
  readonly cam: CameraRig;
  readonly mode: GameMode;
  /** Open panel while in 'panel' mode. */
  readonly panel: PanelId | null;
  /** Current dialogue node while in 'dialogue' mode. */
  readonly dialogue: DialogueNode | null;
  /** The interactable currently in range (for the HUD prompt). */
  readonly focusedInteractable: Interactable | null;
  /** Fps estimate. */
  readonly fps: number;

  startNewGame(): Promise<void>;
  continueGame(): Promise<void>;
  hasSave(): boolean;
  save(): boolean;
  pause(): void;
  resume(): void;
  openPanel(panel: PanelId): void;
  closePanel(): void;
  chooseDialogue(index: number): void;
  respawn(): void;
  quitToMenu(): void;
}
