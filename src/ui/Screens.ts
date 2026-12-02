import { bus } from '../core/EventBus';
import { saveSettings, settings, type Quality } from '../core/Settings';
import { state } from '../game/GameState';
import { SaveSystem } from '../game/SaveSystem';
import type { GameApi } from '../game/GameApi';
import { btn, esc, fmtTime, h, sfx } from './dom';
import { icon, UI_ICONS } from './icons';

/** Non-HUD screens: loading, main menu (+settings/credits), pause, death, victory, confirm dialog, shared settings/controls views. */

// ------------------------------------------------------------------ shared views

function slider(label: string, key: 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'mouseSensitivity', min: number, max: number, step: number, fmt: (v: number) => string): HTMLElement {
  const row = h('div', 'set-row');
  const val = h('span', 'set-val');
  const input = h('input', 'range') as HTMLInputElement;
  input.type = 'range';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(settings[key]);
  const paint = () => {
    val.textContent = fmt(Number(input.value));
    input.style.setProperty('--pct', ((Number(input.value) - min) / (max - min)) * 100 + '%');
  };
  paint();
  input.addEventListener('input', () => { paint(); saveSettings({ [key]: Number(input.value) } as any); });
  input.addEventListener('change', () => { input.blur(); sfx('click'); });
  row.append(h('label', '', label), input, val);
  return row;
}

function toggle(label: string, key: 'invertY' | 'showFps', hint = ''): HTMLElement {
  const row = h('div', 'set-row');
  const b = h('button', 'switch');
  b.type = 'button';
  b.setAttribute('role', 'switch');
  const paint = () => { b.classList.toggle('on', settings[key]); b.setAttribute('aria-checked', String(settings[key])); b.innerHTML = `<i></i><span>${settings[key] ? 'On' : 'Off'}</span>`; };
  paint();
  b.addEventListener('click', () => { saveSettings({ [key]: !settings[key] }); paint(); });
  const l = h('label', '', label + (hint ? `<small>${hint}</small>` : ''));
  row.append(l, b);
  return row;
}

export function buildSettingsView(): HTMLElement {
  const w = h('div', 'settings-view');
  const audio = h('div', 'set-group', '<h3>Audio</h3>');
  audio.append(
    slider('Master volume', 'masterVolume', 0, 1, 0.01, (v) => Math.round(v * 100) + '%'),
    slider('Music volume', 'musicVolume', 0, 1, 0.01, (v) => Math.round(v * 100) + '%'),
    slider('Effects volume', 'sfxVolume', 0, 1, 0.01, (v) => Math.round(v * 100) + '%'),
  );
  const gfx = h('div', 'set-group', '<h3>Graphics</h3>');
  const qrow = h('div', 'set-row');
  qrow.append(h('label', '', 'Quality<small>Lower is faster on weaker machines</small>'));
  const seg = h('div', 'seg');
  (['low', 'medium', 'high'] as Quality[]).forEach((q) => {
    const b = h('button', 'seg-btn' + (settings.quality === q ? ' on' : ''), q[0].toUpperCase() + q.slice(1));
    b.type = 'button';
    b.addEventListener('click', () => {
      saveSettings({ quality: q });
      seg.querySelectorAll('.seg-btn').forEach((x) => x.classList.toggle('on', x === b));
    });
    seg.appendChild(b);
  });
  qrow.append(seg);
  gfx.append(qrow, toggle('Show FPS counter', 'showFps'));
  const ctl = h('div', 'set-group', '<h3>Controls</h3>');
  ctl.append(slider('Mouse sensitivity', 'mouseSensitivity', 0.3, 2.5, 0.05, (v) => v.toFixed(2) + '×'), toggle('Invert Y axis', 'invertY'));
  w.append(audio, gfx, ctl);
  return w;
}

const KEYS = (...k: string[]) => k.map((x) => `<kbd>${x}</kbd>`).join('');
const CONTROL_GROUPS: { title: string; rows: [string, string][] }[] = [
  {
    title: 'Movement',
    rows: [
      [KEYS('W', 'A', 'S', 'D'), 'Move'],
      ['<kbd class="wide">Mouse</kbd>', 'Look around'],
      [KEYS('Space'), 'Jump'],
      [KEYS('Shift'), 'Sprint'],
      [KEYS('C') + ' / ' + KEYS('Alt'), 'Dodge roll (brief invulnerability)'],
      [KEYS('T') + ' / <kbd class="wide">Middle mouse</kbd>', 'Lock on to a target'],
    ],
  },
  {
    title: 'Combat',
    rows: [
      ['<kbd class="wide">Left click</kbd>', 'Attack: tap for a 3-hit combo, hold to charge a heavy strike'],
      ['<kbd class="wide">Right click</kbd> / ' + KEYS('1'), 'Arcane Bolt'],
      [KEYS('2'), 'Whirlwind'],
      [KEYS('3'), 'Crystal Nova'],
      [KEYS('4'), 'Healing Bloom'],
      [KEYS('Q') + ' ' + KEYS('R'), 'Health potion / Mana potion'],
    ],
  },
  {
    title: 'World & Menus',
    rows: [
      [KEYS('E'), 'Interact, talk, open chests'],
      [KEYS('I') + ' / ' + KEYS('Tab'), 'Inventory'],
      [KEYS('J'), 'Quest log'],
      [KEYS('M'), 'World map'],
      [KEYS('Esc'), 'Pause menu'],
    ],
  },
];

export function buildControlsView(): HTMLElement {
  const w = h('div', 'controls-view');
  for (const g of CONTROL_GROUPS) {
    const col = h('div', 'ctl-group', `<h3>${g.title}</h3>`);
    for (const [k, d] of g.rows) col.appendChild(h('div', 'ctl-row', `<span class="ctl-keys">${k}</span><span class="ctl-desc">${d}</span>`));
    w.appendChild(col);
  }
  return w;
}

// ------------------------------------------------------------------ screens

const TIPS = [
  'Tap the attack button for a combo; hold it to unleash a charged heavy strike.',
  'Crystal Nova can shatter crystal barriers hiding secret treasure.',
  'Speak to everyone in Willowmere. Villagers always have work for a hero.',
  'Dodge rolls grant a moment of invulnerability. Time them well.',
  'Healing Bloom restores health over time. Stay inside its petals.',
  'Visit the blacksmith to sharpen your blade with ore and crystal shards.',
];

export class Screens {
  readonly loading: HTMLElement;
  readonly menu: HTMLElement;
  readonly pause: HTMLElement;
  readonly dead: HTMLElement;
  readonly victory: HTMLElement;
  readonly modal: HTMLElement;
  private bar!: HTMLElement;
  private label!: HTMLElement;
  private pct!: HTMLElement;
  private view: 'main' | 'settings' | 'credits' = 'main';
  private menuCard!: HTMLElement;
  private saveInfo!: HTMLElement;
  private contBtn!: HTMLButtonElement;
  private victoryStats!: HTMLElement;
  private confirmCb: (() => void) | null = null;

  constructor(private game: GameApi, root: HTMLElement) {
    this.loading = this.buildLoading();
    this.menu = this.buildMenu();
    this.pause = this.buildPause();
    this.dead = this.buildDead();
    this.victory = this.buildVictory();
    this.modal = h('div', 'modal');
    root.append(this.loading, this.menu, this.pause, this.dead, this.victory, this.modal);
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (this.modal.classList.contains('show')) { this.closeConfirm(); e.stopPropagation(); return; }
      if (this.game.mode === 'menu' && this.view !== 'main') { this.setView('main'); e.stopPropagation(); }
    }, true);
    bus.on('game:victory', () => this.refreshVictory());
  }

  // ---- loading
  private buildLoading(): HTMLElement {
    const s = h('div', 'screen loading show');
    s.innerHTML = `<div class="stars"></div>
      <div class="loading-box">
        <div class="emblem">${UI_ICONS.emblem}</div>
        <div class="logo-the">The</div>
        <div class="logo-main small">Enchanted Wilds</div>
        <div class="loadbar"><div class="loadbar-fill"></div></div>
        <div class="loading-label">Gathering starlight…</div>
        <div class="loading-tip">${TIPS[Math.floor(Math.random() * TIPS.length)]}</div>
      </div>`;
    this.bar = s.querySelector('.loadbar-fill')!;
    this.label = s.querySelector('.loading-label')!;
    this.pct = this.label;
    return s;
  }

  setLoading(p: number, label: string): void {
    this.bar.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
    this.label.textContent = label;
  }

  // ---- menu
  private buildMenu(): HTMLElement {
    const s = h('div', 'screen menu');
    s.innerHTML = `<div class="menu-vignette"></div><div class="menu-card"></div><div class="menu-foot">Three.js · built with img2threejs · v1.0</div>`;
    this.menuCard = s.querySelector('.menu-card')!;
    this.setView('main');
    return s;
  }

  private logo(): HTMLElement {
    return h('div', 'logo', `<div class="emblem big">${UI_ICONS.emblem}</div><div class="logo-the"><s></s>The<s></s></div><h1 class="logo-main">Enchanted Wilds</h1><div class="logo-orn"><i></i><b></b><i></i></div>`);
  }

  setView(v: 'main' | 'settings' | 'credits'): void {
    this.view = v;
    const c = this.menuCard;
    c.innerHTML = '';
    c.className = 'menu-card v-' + v;
    if (v === 'main') {
      c.appendChild(this.logo());
      const list = h('div', 'menu-buttons');
      const has = this.game.hasSave();
      list.append(
        btn('New Game', () => this.newGame(), 'big primary'),
        (this.contBtn = btn('Continue', () => void this.game.continueGame(), 'big', { disabled: !has, title: has ? '' : 'No saved game found' })),
        btn('Settings', () => this.setView('settings'), 'big'),
        btn('Credits', () => this.setView('credits'), 'big'),
      );
      this.saveInfo = h('div', 'save-info');
      c.append(list, this.saveInfo);
      this.refreshSaveInfo();
    } else if (v === 'settings') {
      const p = h('div', 'panel sub-panel');
      p.append(h('h2', 'panel-title', 'Settings'), buildSettingsView(), btn('Back', () => this.setView('main'), 'back'));
      c.appendChild(p);
    } else {
      const p = h('div', 'panel sub-panel credits');
      p.innerHTML = `<h2 class="panel-title">Credits</h2>
        <div class="credit-list">
          <div><b>Game design &amp; code</b><span>Built with Three.js, TypeScript and Vite</span></div>
          <div><b>3D asset pipeline</b><span>img2threejs (Apache-2.0)</span></div>
          <div><b>Typography</b><span>Cinzel &amp; Nunito (SIL OFL) via Google Fonts</span></div>
          <div><b>Audio</b><span>Procedural WebAudio: every sound and melody is synthesised live</span></div>
          <div><b>Interface</b><span>Hand-drawn SVG icons and DOM/CSS panels</span></div>
        </div>
        <p class="thanks">Thank you for playing The Enchanted Wilds.</p>`;
      p.appendChild(btn('Back', () => this.setView('main'), 'back'));
      c.appendChild(p);
    }
  }

  refreshSaveInfo(): void {
    if (this.view !== 'main') return;
    const has = this.game.hasSave();
    this.contBtn.disabled = !has;
    this.contBtn.title = has ? '' : 'No saved game found';
    const save = has ? SaveSystem.peek() : null;
    this.saveInfo.innerHTML = save
      ? `<span>${icon('level')} Level <b>${save.player.level}</b></span><span>Play time <b>${fmtTime(save.playTime)}</b></span><span>${new Date(save.savedAt).toLocaleDateString()}</span>`
      : '<span class="dim">No saved journey yet</span>';
  }

  private newGame(): void {
    if (this.game.hasSave()) {
      this.confirm('Begin a new journey?', 'Starting a new game will overwrite your existing save.', 'Overwrite & Start', () => void this.game.startNewGame(), true);
    } else void this.game.startNewGame();
  }

  // ---- confirm
  confirm(title: string, text: string, ok: string, cb: () => void, danger = false): void {
    this.modal.innerHTML = '';
    const box = h('div', 'panel confirm-box');
    box.append(h('h2', 'panel-title', esc(title)), h('p', '', esc(text)));
    const row = h('div', 'btn-row');
    row.append(btn('Cancel', () => this.closeConfirm(), ''), btn(ok, () => { this.closeConfirm(); cb(); }, danger ? 'primary danger' : 'primary'));
    box.append(row);
    this.modal.appendChild(box);
    this.modal.classList.add('show');
    sfx('open');
  }
  closeConfirm(): void {
    this.modal.classList.remove('show');
  }

  // ---- pause
  private buildPause(): HTMLElement {
    const s = h('div', 'screen pause');
    const box = h('div', 'panel pause-box');
    box.append(h('h2', 'panel-title', 'Paused'));
    const list = h('div', 'menu-buttons');
    list.append(
      btn('Resume', () => this.game.resume(), 'big primary'),
      btn('Inventory', () => this.game.openPanel('inventory'), 'big'),
      btn('Quests', () => this.game.openPanel('quests'), 'big'),
      btn('Map', () => this.game.openPanel('map'), 'big'),
      btn('Settings', () => this.game.openPanel('settings'), 'big'),
      btn('Controls', () => this.game.openPanel('controls'), 'big'),
      btn('Save Game', () => {
        const ok = this.game.save();
        bus.emit('notify', { text: ok ? 'Game saved.' : 'Could not save the game.', kind: ok ? 'info' : 'warning' });
        sfx(ok ? 'equip' : 'error');
      }, 'big'),
      btn('Quit to Main Menu', () => this.confirm('Return to the main menu?', 'Your progress will be saved first.', 'Quit to Menu', () => this.game.quitToMenu(), true), 'big'),
    );
    box.append(list);
    s.append(box);
    return s;
  }

  // ---- death
  private buildDead(): HTMLElement {
    const s = h('div', 'screen dead');
    s.innerHTML = `<div class="dead-vig"></div><div class="dead-box"><div class="dead-skull">${UI_ICONS.skull}</div><h1>You have fallen</h1><p>The wilds are not done with you yet.</p></div>`;
    s.querySelector('.dead-box')!.appendChild(btn('Respawn', () => this.game.respawn(), 'big primary'));
    return s;
  }

  // ---- victory
  private buildVictory(): HTMLElement {
    const s = h('div', 'screen victory');
    s.innerHTML = `<div class="victory-glow"></div>
      <div class="panel victory-box">
        <div class="emblem big">${UI_ICONS.emblem}</div>
        <h1>The Wilds Are Saved</h1>
        <p class="vic-text">The Hollow King, Malgrath, is no more. Light returns to the Enchanted Castle, the mire clears, the crystals sing again, and the Emerald Forest breathes easy. Willowmere will tell your tale for a thousand years.</p>
        <div class="vic-stats"></div>
        <div class="vic-credits">Thank you for playing &middot; Built with Three.js &middot; Fonts: Cinzel &amp; Nunito &middot; Procedural audio</div>
        <div class="btn-row"></div>
      </div>`;
    this.victoryStats = s.querySelector('.vic-stats')!;
    const row = s.querySelector('.btn-row')!;
    row.append(btn('Continue exploring', () => this.game.resume(), 'big primary'), btn('Main menu', () => this.game.quitToMenu(), 'big'));
    return s;
  }

  refreshVictory(): void {
    const d = state.data;
    const chests = Object.keys(d.flags).filter((f) => f.startsWith('chest_') && d.flags[f]).length;
    const done = Object.values(d.quests).filter((q) => q.status === 'completed').length;
    this.victoryStats.innerHTML = [
      ['Level', String(d.player.level)],
      ['Play time', fmtTime(d.playTime)],
      ['Quests completed', String(done)],
      ['Chests opened', String(chests)],
    ].map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join('');
  }
}
