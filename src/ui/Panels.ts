import { bus } from '../core/EventBus';
import { state } from '../game/GameState';
import { ABILITIES, buy, derivedStats, equip, isEquipped, itemCount, sell, sellValue, shopStock, upgradeWeapon, useItem, weaponUpgradeInfo, xpToNext } from '../game/Progression';
import type { GameApi, PanelId } from '../game/GameApi';
import { getItem, ITEMS, type ItemCategory, type ItemDef } from '../items/ItemDB';
import { QUESTS, type QuestDef } from '../quests/QuestDB';
import { btn, esc, h, sfx } from './dom';
import { abilityIconSvg, icon, itemIcon } from './icons';
import { MapView } from './MapView';
import { buildControlsView, buildSettingsView } from './Screens';
import { REGIONS } from '../core/types';

const TABS: { id: PanelId; label: string }[] = [
  { id: 'inventory', label: 'Inventory' },
  { id: 'quests', label: 'Quests' },
  { id: 'map', label: 'Map' },
  { id: 'settings', label: 'Settings' },
];
const CAT_ORDER: ItemCategory[] = ['weapon', 'armor', 'trinket', 'consumable', 'material', 'quest'];
const CAT_LABEL: Record<string, string> = { all: 'All', weapon: 'Weapons', armor: 'Armor', trinket: 'Trinkets', consumable: 'Potions', material: 'Materials', quest: 'Quest' };

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

export class Panels {
  readonly el: HTMLElement;
  private box: HTMLElement;
  private tabs: HTMLElement;
  private body: HTMLElement;
  private shown: PanelId | null = null;
  private filter: 'all' | ItemCategory = 'all';
  private sel: string | null = null;
  private questSel: string | null = null;
  private shopTab: 'buy' | 'sell' | 'upgrade' = 'buy';
  private map: MapView;
  private firstTimeControls = false;

  constructor(private game: GameApi, root: HTMLElement) {
    this.el = h('div', 'screen panel-screen');
    this.box = h('div', 'panel big-panel');
    this.tabs = h('div', 'tabbar');
    this.body = h('div', 'panel-body');
    this.box.append(this.tabs, this.body);
    this.el.appendChild(this.box);
    root.appendChild(this.el);
    this.map = new MapView(game);
    const refresh = () => this.refresh();
    for (const ev of ['item:added', 'item:used', 'item:equipped', 'coins:changed', 'quest:updated', 'quest:started', 'quest:completed', 'player:levelup'] as const) bus.on(ev, refresh);
  }

  /** Called when the game switches to / changes panel. */
  show(id: PanelId): void {
    const changed = id !== this.shown;
    this.shown = id;
    if (changed) {
      if (id === 'controls') this.firstTimeControls = state.data.playTime < 3;
      this.buildShell(id);
      this.render();
    }
  }

  hide(): void {
    this.shown = null;
  }

  update(dt: number): void {
    if (this.shown === 'map') this.map.update(dt);
  }

  private refresh(): void {
    if (!this.shown) return;
    if (this.shown === 'inventory' || this.shown === 'shop' || this.shown === 'quests') this.render();
  }

  private buildShell(id: PanelId): void {
    this.box.className = `panel big-panel p-${id}`;
    this.tabs.innerHTML = '';
    const isShop = id === 'shop';
    if (isShop) {
      this.tabs.append(h('div', 'tab-title', 'Bruna’s Forge'));
    } else {
      for (const t of TABS) {
        const b = h('button', 'tab' + (t.id === id ? ' on' : ''), t.label);
        b.type = 'button';
        b.addEventListener('click', () => { if (t.id !== this.shown) { sfx('click'); this.game.openPanel(t.id); } });
        this.tabs.appendChild(b);
      }
      if (id === 'controls') this.tabs.appendChild(h('button', 'tab on', 'Controls'));
    }
    const close = h('button', 'close-btn', icon('close'));
    close.type = 'button';
    close.title = 'Close (Esc)';
    close.addEventListener('click', () => { sfx('close'); this.game.closePanel(); });
    this.tabs.appendChild(close);
  }

  private render(): void {
    const id = this.shown;
    if (!id) return;
    const scroll = this.body.querySelector<HTMLElement>('.scroll-keep');
    const st = scroll?.scrollTop ?? 0;
    this.body.innerHTML = '';
    switch (id) {
      case 'inventory': this.renderInventory(); break;
      case 'quests': this.renderQuests(); break;
      case 'map': this.renderMap(); break;
      case 'shop': this.renderShop(); break;
      case 'settings': this.body.append(h('h2', 'panel-title', 'Settings'), buildSettingsView()); break;
      case 'controls': this.renderControls(); break;
    }
    const sc = this.body.querySelector<HTMLElement>('.scroll-keep');
    if (sc && st) sc.scrollTop = st;
  }

  // ================================================================== inventory

  private invItems(): ItemDef[] {
    const inv = state.data.inventory;
    return Object.keys(inv)
      .filter((k) => inv[k] > 0 && ITEMS[k])
      .map((k) => ITEMS[k])
      .sort((a, b) => CAT_ORDER.indexOf(a.category) - CAT_ORDER.indexOf(b.category) || a.value - b.value || a.name.localeCompare(b.name));
  }

  private renderInventory(): void {
    const p = state.data.player;
    const s = derivedStats();
    const items = this.invItems();
    if (!this.sel || !ITEMS[this.sel] || (itemCount(this.sel) <= 0)) this.sel = p.equipment.weapon;
    const view = items.filter((i) => this.filter === 'all' || i.category === this.filter);

    const wrap = h('div', 'inv');
    // ---- left: equipment + stats
    const left = h('div', 'inv-left');
    const eq = h('div', 'equip');
    const slot = (label: string, id: string | null, kind: string) => {
      const d = h('button', 'eslot' + (id && this.sel === id ? ' sel' : '') + (id ? '' : ' empty'));
      d.type = 'button';
      d.innerHTML = id ? `${itemIcon(id)}<span class="eslot-lbl">${label}</span>` : `<span class="eslot-ph"></span><span class="eslot-lbl">${label}</span>`;
      if (id) {
        const wl = p.weaponLevels[id];
        if (wl) d.insertAdjacentHTML('beforeend', `<em class="plus">+${wl}</em>`);
        d.title = getItem(id).name;
        d.addEventListener('click', () => { this.sel = id; sfx('click'); this.render(); });
      } else d.title = `No ${kind} equipped`;
      return d;
    };
    eq.append(slot('Weapon', p.equipment.weapon, 'weapon'), slot('Armor', p.equipment.armor, 'armor'), slot('Trinket', p.equipment.trinket, 'trinket'));
    left.appendChild(eq);

    const stats = h('div', 'stats');
    const xpPct = Math.min(100, (p.xp / xpToNext(p.level)) * 100);
    stats.innerHTML = `
      <div class="stat-head"><div class="stat-lvl">${p.level}</div><div><div class="stat-name">Wanderer</div><div class="stat-xp"><i style="width:${xpPct}%"></i></div><small>XP ${p.xp} / ${xpToNext(p.level)}</small></div></div>
      <dl>
        <div><dt>Health</dt><dd>${Math.round(p.hp)} / ${s.maxHp}</dd></div>
        <div><dt>Mana</dt><dd>${Math.round(p.mp)} / ${s.maxMp}</dd></div>
        <div><dt>Damage</dt><dd>${f1(s.damage)}</dd></div>
        <div><dt>Defense</dt><dd>${f1(s.defense)}</dd></div>
        <div><dt>Spell power</dt><dd>${f1(s.spellPower * 100)}%</dd></div>
        <div><dt>Attack speed</dt><dd>${f1(s.attackSpeed)}×</dd></div>
      </dl>
      <div class="coin-line">${icon('coin')}<b>${p.coins}</b></div>`;
    left.appendChild(stats);

    const abil = h('div', 'abil-row');
    for (const [aid, a] of Object.entries(ABILITIES)) {
      const has = p.abilities.includes(aid);
      abil.insertAdjacentHTML('beforeend', `<div class="abil-chip${has ? '' : ' locked'}" title="${esc(a.name)}${has ? '' : ' (locked)'}"><span>${abilityIconSvg(a.icon, a.color)}</span></div>`);
    }
    left.appendChild(abil);

    // ---- middle: filter + grid
    const mid = h('div', 'inv-mid');
    const filt = h('div', 'filters');
    for (const f of ['all', ...CAT_ORDER] as const) {
      const b = h('button', 'chip' + (this.filter === f ? ' on' : ''), CAT_LABEL[f]);
      b.type = 'button';
      b.addEventListener('click', () => { this.filter = f; sfx('click'); this.render(); });
      filt.appendChild(b);
    }
    const grid = h('div', 'grid scroll-keep');
    for (const it of view) {
      const b = h('button', 'cell' + (this.sel === it.id ? ' sel' : '') + (isEquipped(it.id) ? ' worn' : ''));
      b.type = 'button';
      b.title = it.name;
      b.innerHTML = `${itemIcon(it)}${it.stackable || itemCount(it.id) > 1 ? `<b class="qty">${itemCount(it.id)}</b>` : ''}${isEquipped(it.id) ? '<i class="worn-mark">E</i>' : ''}`;
      b.addEventListener('click', () => { this.sel = it.id; sfx('click'); this.render(); });
      b.addEventListener('dblclick', () => this.itemAction(it));
      grid.appendChild(b);
    }
    const minCells = 24;
    for (let i = view.length; i < Math.max(minCells, Math.ceil(view.length / 6) * 6); i++) grid.appendChild(h('div', 'cell blank'));
    mid.append(filt, grid);

    // ---- right: details
    const right = h('div', 'inv-right');
    const sel = this.sel && ITEMS[this.sel] ? ITEMS[this.sel] : null;
    if (sel) right.append(...this.itemDetails(sel));
    wrap.append(left, mid, right);
    this.body.appendChild(wrap);
  }

  private itemAction(it: ItemDef): void {
    if (it.category === 'consumable') {
      if (useItem(it.id)) sfx('equip');
      else sfx('error');
    } else if (it.category === 'weapon' || it.category === 'armor' || it.category === 'trinket') {
      if (equip(it.id)) sfx('equip');
    }
    this.render();
  }

  private statRows(it: ItemDef): { label: string; val: number; base: number | null; fmt?: (v: number) => string; inverse?: boolean }[] {
    const p = state.data.player;
    const rows: { label: string; val: number; base: number | null; fmt?: (v: number) => string }[] = [];
    const cur = isEquipped(it.id);
    if (it.weapon) {
      const w = (id: string) => { const d = getItem(id).weapon!; return { dmg: d.damage * (1 + 0.2 * (p.weaponLevels[id] ?? 0)), spd: d.speed, reach: d.reach, sp: d.spellPower }; };
      const a = w(it.id);
      const b = cur ? null : w(p.equipment.weapon);
      rows.push({ label: 'Damage', val: a.dmg, base: b?.dmg ?? null }, { label: 'Attack speed', val: a.spd, base: b?.spd ?? null, fmt: (v) => f1(v) + '×' }, { label: 'Reach', val: a.reach, base: b?.reach ?? null, fmt: (v) => f1(v) + 'm' }, { label: 'Spell power', val: a.sp * 100, base: b ? b.sp * 100 : null, fmt: (v) => Math.round(v) + '%' });
    }
    if (it.armor) {
      const cd = p.equipment.armor ? getItem(p.equipment.armor).armor?.defense ?? 0 : 0;
      rows.push({ label: 'Defense', val: it.armor.defense, base: cur ? null : cd });
    }
    if (it.trinket) {
      const t = it.trinket;
      const c = (!cur && p.equipment.trinket ? getItem(p.equipment.trinket).trinket : null) ?? {};
      const hasCur = !cur && !!p.equipment.trinket;
      const base = (k: 'maxHp' | 'maxMp' | 'hpRegen' | 'mpRegen') => (cur ? null : hasCur ? c[k] ?? 0 : 0);
      if (t.maxHp || (hasCur && c.maxHp)) rows.push({ label: 'Max health', val: t.maxHp ?? 0, base: base('maxHp') });
      if (t.maxMp || (hasCur && c.maxMp)) rows.push({ label: 'Max mana', val: t.maxMp ?? 0, base: base('maxMp') });
      if (t.hpRegen || (hasCur && c.hpRegen)) rows.push({ label: 'Health regen', val: t.hpRegen ?? 0, base: base('hpRegen'), fmt: (v) => f1(v) + '/s' });
      if (t.mpRegen || (hasCur && c.mpRegen)) rows.push({ label: 'Mana regen', val: t.mpRegen ?? 0, base: base('mpRegen'), fmt: (v) => f1(v) + '/s' });
    }
    return rows;
  }

  private itemDetails(it: ItemDef): HTMLElement[] {
    const out: HTMLElement[] = [];
    const wl = state.data.player.weaponLevels[it.id] ?? 0;
    const head = h('div', 'det-head');
    head.innerHTML = `${itemIcon(it, 'lg')}<div><h3 class="cat-${it.category}">${esc(it.name)}${wl ? ` <em>+${wl}</em>` : ''}</h3><span class="det-cat">${CAT_LABEL[it.category].replace(/s$/, '')}${isEquipped(it.id) ? ' · Equipped' : ''}${it.stackable ? ` · Owned ${itemCount(it.id)}` : ''}</span></div>`;
    out.push(head, h('p', 'det-desc', esc(it.description)));
    const rows = this.statRows(it);
    if (rows.length) {
      const d = h('div', 'det-stats');
      for (const r of rows) {
        const fmt = r.fmt ?? f1;
        const diff = r.base == null ? 0 : r.val - r.base;
        const cls = Math.abs(diff) < 0.05 ? '' : diff > 0 ? 'up' : 'down';
        d.insertAdjacentHTML('beforeend', `<div><span>${r.label}</span><b>${fmt(r.val)}${cls ? `<small class="${cls}">${diff > 0 ? '▲ +' : '▼ '}${fmt(Math.abs(diff) < 0.05 ? 0 : diff).replace(/^-/, '')}</small>` : ''}</b></div>`);
      }
      out.push(d);
    }
    if (it.consumable) {
      const c = it.consumable;
      const parts: string[] = [];
      if (c.heal) parts.push(`Restores ${c.heal} health`);
      if (c.mana) parts.push(`Restores ${c.mana} mana`);
      if (c.maxHpBonus) parts.push(`+${c.maxHpBonus} max health (permanent)`);
      if (c.maxMpBonus) parts.push(`+${c.maxMpBonus} max mana (permanent)`);
      out.push(h('div', 'det-effect', parts.map((x) => `<div>${x}</div>`).join('')));
    }
    if (it.value > 0) out.push(h('div', 'det-value', `${icon('coin')} Worth ${it.value} · sells for ${sellValue(it.id)}`));
    const act = h('div', 'det-actions');
    if (it.category === 'consumable') act.append(btn('Use', () => this.itemAction(it), 'primary'));
    else if (it.category === 'weapon' || it.category === 'armor') act.append(btn(isEquipped(it.id) ? 'Equipped' : 'Equip', () => this.itemAction(it), 'primary', { disabled: isEquipped(it.id) }));
    else if (it.category === 'trinket') act.append(btn(isEquipped(it.id) ? 'Unequip' : 'Equip', () => this.itemAction(it), 'primary'));
    else if (it.category === 'quest') act.append(h('div', 'det-note', 'Quest item. It cannot be dropped or sold.'));
    else act.append(h('div', 'det-note', 'Crafting material. Trade it to the blacksmith.'));
    out.push(act);
    return out;
  }

  // ================================================================== quests

  private questRewardHtml(q: QuestDef): string {
    const r = q.reward;
    const chips: string[] = [`<span class="rw">${icon('level')} ${r.xp} XP</span>`];
    if (r.coins) chips.push(`<span class="rw">${icon('coin')} ${r.coins}</span>`);
    for (const [id, n] of Object.entries(r.items ?? {})) if (ITEMS[id]) chips.push(`<span class="rw">${itemIcon(id, 'xs')} ${esc(ITEMS[id].name)}${n > 1 ? ` ×${n}` : ''}</span>`);
    for (const a of r.abilities ?? []) if (ABILITIES[a]) chips.push(`<span class="rw">${icon('level')} ${esc(ABILITIES[a].name)}</span>`);
    return chips.join('');
  }

  private renderQuests(): void {
    const qs = this.game.quests;
    const active = qs.activeQuests();
    const done = qs.completedQuests();
    const all = [...active, ...done];
    if (!this.questSel || !all.find((q) => q.id === this.questSel)) this.questSel = (qs.trackedQuest() ?? all[0])?.id ?? null;

    const wrap = h('div', 'qlog');
    const list = h('div', 'q-list scroll-keep');
    const section = (title: string, arr: QuestDef[], isDone: boolean) => {
      list.appendChild(h('h4', 'q-sect', `${title} <small>${arr.length}</small>`));
      if (!arr.length) list.appendChild(h('div', 'q-empty', isDone ? 'Nothing finished yet.' : 'No active quests. Seek out the villagers.'));
      for (const q of arr) {
        const b = h('button', 'q-item' + (this.questSel === q.id ? ' sel' : '') + (isDone ? ' done' : ''));
        b.type = 'button';
        b.innerHTML = `${icon(q.kind === 'main' ? 'crown' : 'quest', q.kind === 'main' ? 'main' : '')}<span><b>${esc(q.name)}</b><small>${esc(REGIONS[q.region].name)}${isDone ? ' · Complete' : ''}</small></span>`;
        b.addEventListener('click', () => { this.questSel = q.id; sfx('click'); this.render(); });
        list.appendChild(b);
      }
    };
    section('Active', active, false);
    section('Completed', done, true);

    const det = h('div', 'q-detail parchment');
    const q = this.questSel ? QUESTS[this.questSel] : null;
    if (!q) det.innerHTML = '<div class="q-none">Your quest log is empty.</div>';
    else {
      const prog = state.data.quests[q.id];
      const isDone = prog?.status === 'completed';
      const upto = isDone ? q.steps.length : prog?.step ?? 0;
      let html = `<div class="q-title">${q.kind === 'main' ? icon('crown', 'main') : ''}<h2>${esc(q.name)}</h2></div><div class="q-sub">${q.kind === 'main' ? 'Main quest' : 'Side quest'} · ${esc(REGIONS[q.region].name)}${isDone ? ' · <b>Completed</b>' : ''}</div><p class="q-sum">${esc(q.summary)}</p>`;
      if (!isDone) html += `<h4>Current objective</h4><div class="q-cur"><span class="diamond"></span>${esc(qs.objectiveText(q.id))}</div>`;
      if (upto > 0) {
        html += `<h4>${isDone ? 'Journey' : 'Completed steps'}</h4><ul class="q-steps">`;
        for (let i = 0; i < upto; i++) html += `<li>${icon('check')}${esc(q.steps[i].text)}</li>`;
        html += '</ul>';
      }
      html += `<h4>${isDone ? 'Rewards received' : 'Rewards'}</h4><div class="q-rewards">${this.questRewardHtml(q)}</div>`;
      det.innerHTML = html;
    }
    wrap.append(list, det);
    this.body.appendChild(wrap);
  }

  // ================================================================== map

  private renderMap(): void {
    const wrap = h('div', 'mapwrap');
    const side = h('div', 'map-side parchment');
    const qs = this.game.quests;
    const act = qs.activeQuests();
    const main = act.filter((q) => q.kind === 'main');
    const sides = act.filter((q) => q.kind !== 'main');
    const blk = (title: string, arr: QuestDef[]) => {
      let s = `<h3>${title}</h3>`;
      if (!arr.length) s += '<div class="ms-none">None</div>';
      for (const q of arr) s += `<div class="ms-q"><span class="diamond"></span><div><b>${esc(q.name)}</b><small>${esc(qs.objectiveText(q.id))}</small></div></div>`;
      return s;
    };
    side.innerHTML = `${blk('Main Quest', main)}${blk('Side Quests', sides)}
      <h3>Legend</h3>
      <ul class="legend">
        <li><i class="lg-loc"></i>Discovered location</li>
        <li><i class="lg-cp"></i>Checkpoint</li>
        <li><i class="lg-npc"></i>Villager</li>
        <li><i class="lg-open"></i>Open gate</li>
        <li><i class="lg-shut"></i>Sealed gate</li>
        <li><i class="lg-boss"></i>Boss lair</li>
        <li><i class="lg-obj"></i>Quest objective</li>
        <li><i class="lg-you"></i>You</li>
      </ul><div class="map-hint">Drag to pan · scroll to zoom</div>`;
    wrap.append(this.map.el, side);
    this.body.appendChild(wrap);
    this.map.open();
  }

  // ================================================================== shop

  private renderShop(): void {
    const p = state.data.player;
    const wrap = h('div', 'shop');
    const top = h('div', 'shop-top');
    const tabs = h('div', 'filters');
    for (const t of ['buy', 'sell', 'upgrade'] as const) {
      const b = h('button', 'chip' + (this.shopTab === t ? ' on' : ''), t[0].toUpperCase() + t.slice(1));
      b.type = 'button';
      b.addEventListener('click', () => { this.shopTab = t; sfx('click'); this.render(); });
      tabs.appendChild(b);
    }
    top.append(tabs, h('div', 'coin-line big', `${icon('coin')}<b>${p.coins}</b>`));
    const list = h('div', 'shop-list scroll-keep');

    const row = (it: ItemDef, info: string, action: HTMLElement, extra = '') => {
      const r = h('div', 'srow');
      r.innerHTML = `${itemIcon(it)}<div class="srow-main"><b class="cat-${it.category}">${esc(it.name)}</b><small>${info}</small>${extra}</div>`;
      r.appendChild(action);
      return r;
    };

    if (this.shopTab === 'buy') {
      for (const s of shopStock()) {
        const owned = !s.item.stackable && s.owned > 0;
        const can = p.coins >= s.price && !owned;
        const b = btn(owned ? 'Owned' : `${icon('coin')} ${s.price}`, () => { if (buy(s.itemId)) this.render(); }, 'buy' + (can ? '' : ' cant'), { disabled: owned });
        const stat = s.item.weapon ? `Damage ${s.item.weapon.damage}` : s.item.armor ? `Defense ${s.item.armor.defense}` : esc(s.item.description);
        list.appendChild(row(s.item, `${stat}${s.item.stackable ? ` · You own ${s.owned}` : ''}`, b));
      }
    } else if (this.shopTab === 'sell') {
      const sellable = this.invItems().filter((i) => i.category !== 'quest' && !isEquipped(i.id));
      if (!sellable.length) list.appendChild(h('div', 'q-empty', 'Nothing to sell right now.'));
      for (const it of sellable) {
        list.appendChild(row(it, `${it.stackable ? `Owned ${itemCount(it.id)} · ` : ''}${esc(it.description)}`, btn(`Sell ${icon('coin')} ${sellValue(it.id)}`, () => { if (sell(it.id)) this.render(); }, 'sell')));
      }
    } else {
      const info = weaponUpgradeInfo();
      const w = getItem(info.weaponId);
      const box = h('div', 'upgrade');
      const nextDmg = (lvl: number) => (w.weapon!.damage * (1 + 0.2 * lvl) * (1 + (p.level - 1) * 0.04));
      let html = `<div class="up-head">${itemIcon(w, 'lg')}<div><h3>${esc(w.name)} <em>+${info.level}</em></h3><small>Equipped weapon · Damage ${f1(w.weapon!.damage * (1 + 0.2 * info.level))}</small></div></div>`;
      html += `<div class="up-pips">${Array.from({ length: info.maxLevel }, (_, i) => `<i class="${i < info.level ? 'on' : ''}"></i>`).join('')}</div>`;
      if (info.next) {
        html += `<h4>Upgrade to +${info.level + 1}</h4><div class="up-gain">Damage ${f1(w.weapon!.damage * (1 + 0.2 * info.level))} → <b>${f1(w.weapon!.damage * (1 + 0.2 * (info.level + 1)))}</b></div><div class="up-mats">`;
        void nextDmg;
        html += `<div class="mat ${p.coins >= info.next.coins ? 'ok' : 'no'}">${icon('coin')}<span class="mn">Coins</span><b>${p.coins} / ${info.next.coins}</b></div>`;
        for (const [m, n] of Object.entries(info.next.materials)) {
          const d = getItem(m);
          html += `<div class="mat ${itemCount(m) >= n ? 'ok' : 'no'}">${itemIcon(d, 'xs')}<span class="mn">${esc(d.name)}</span><b>${itemCount(m)} / ${n}</b></div>`;
        }
        html += '</div>';
      } else html += '<div class="up-max">This weapon has reached its full potential.</div>';
      box.innerHTML = html;
      if (info.next) box.appendChild(btn('Upgrade', () => { if (upgradeWeapon()) this.render(); else this.render(); }, 'big primary' + (info.affordable ? '' : ' cant')));
      list.appendChild(box);
    }
    wrap.append(top, list);
    this.body.appendChild(wrap);
  }

  // ================================================================== controls

  private renderControls(): void {
    const head = h('div', 'ctl-head');
    head.innerHTML = this.firstTimeControls
      ? '<h2 class="panel-title">Welcome, Wanderer</h2><p>The Enchanted Wilds await. Here is how to survive them.</p>'
      : '<h2 class="panel-title">Controls</h2>';
    const cv = buildControlsView();
    const foot = h('div', 'ctl-foot');
    foot.append(btn(this.firstTimeControls ? 'Begin your adventure' : 'Back to game', () => { sfx('click'); this.game.closePanel(); }, 'big primary'));
    this.body.append(head, cv, foot);
  }
}
