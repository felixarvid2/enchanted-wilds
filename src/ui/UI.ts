import { bus, type GameMode } from '../core/EventBus';
import type { GameApi } from '../game/GameApi';
import { DialogueBox } from './DialogueBox';
import { Hud } from './Hud';
import { Panels } from './Panels';
import { Screens } from './Screens';
import { sfx } from './dom';

/** The whole interface: loading, menus, HUD, panels, dialogue. Everything is mounted inside #ui-root. */
export class UI {
  private root: HTMLElement;
  private hud: Hud;
  private screens: Screens;
  private panels: Panels;
  private dialogue: DialogueBox;
  private prevMode: GameMode = 'loading';
  private lastSfx = 0;
  private lastHover: Element | null = null;
  private lastPanel: string | null = null;

  constructor(private game: GameApi) {
    this.root = document.getElementById('ui-root')!;
    this.root.innerHTML = '';
    this.root.dataset.mode = 'loading';
    this.hud = new Hud(game, this.root);
    this.dialogue = new DialogueBox(game, this.root);
    this.panels = new Panels(game, this.root);
    this.screens = new Screens(game, this.root);

    bus.on('game:state', (e) => this.onState(e.state));
    bus.on('ui:sfx', () => { this.lastSfx = performance.now(); });
    // Delegated hover / click sounds for every button (skipped when the click already produced its own sound).
    this.root.addEventListener('pointerover', (e) => {
      const t = (e.target as HTMLElement).closest('button:not(:disabled)');
      if (t && t !== this.lastHover) { this.lastHover = t; sfx('hover'); } else if (!t) this.lastHover = null;
    });
    this.root.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('button') as HTMLElement | null;
      if (!t || t.dataset.nosfx || (t as HTMLButtonElement).disabled) return;
      if (performance.now() - this.lastSfx > 40) sfx('click');
      if (t.tagName === 'BUTTON') t.blur();
    });
    // Never let right-click open the browser menu over the UI.
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Loading screen progress (0..1). */
  setLoading(p: number, label: string): void {
    this.screens.setLoading(p, label);
  }

  private onState(mode: GameMode): void {
    const s = this.screens;
    this.root.dataset.mode = mode;
    s.loading.classList.toggle('show', mode === 'loading');
    s.menu.classList.toggle('show', mode === 'menu');
    s.pause.classList.toggle('show', mode === 'paused');
    s.dead.classList.toggle('show', mode === 'dead');
    s.victory.classList.toggle('show', mode === 'victory');
    this.panels.el.classList.toggle('show', mode === 'panel');
    this.dialogue.el.classList.toggle('show', mode === 'dialogue');
    this.hud.el.classList.toggle('show', mode === 'playing' || mode === 'dialogue' || mode === 'dead');
    if (mode === 'menu' && this.prevMode !== 'menu') { s.setView('main'); }
    if (mode === 'victory') s.refreshVictory();
    if (mode !== 'paused' && mode !== 'menu') s.closeConfirm();
    if (mode === 'panel' && this.game.panel) { this.panels.show(this.game.panel); this.lastPanel = this.game.panel; } else { this.panels.hide(); this.lastPanel = null; }
    const overlay = (m: GameMode) => m === 'paused' || m === 'panel';
    if (overlay(mode) && !overlay(this.prevMode)) sfx('open');
    else if (!overlay(mode) && overlay(this.prevMode) && mode === 'playing') sfx('close');
    this.prevMode = mode;
  }

  update(dt: number): void {
    const g = this.game;
    // Pointer lock can be granted late (e.g. requested by startPlaying() right before the controls panel opens).
    // The cursor must be free whenever any interface is up, otherwise nothing is clickable.
    if (g.mode !== 'playing' && document.pointerLockElement) document.exitPointerLock();
    if (g.mode === 'panel' && g.panel && g.panel !== this.lastPanel) {
      this.lastPanel = g.panel;
      this.panels.show(g.panel);
    }
    this.hud.update(dt);
    this.dialogue.update(dt);
    this.panels.update(dt);
  }
}
