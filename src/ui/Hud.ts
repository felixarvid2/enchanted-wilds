import * as THREE from 'three';
import { bus } from '../core/EventBus';
import { settings } from '../core/Settings';
import { REGIONS, WORLD_HALF_SIZE } from '../core/types';
import { state, hasFlag } from '../game/GameState';
import { ABILITIES, derivedStats, hasAbility, itemCount, xpToNext } from '../game/Progression';
import type { GameApi } from '../game/GameApi';
import { CHESTS, LOCATIONS } from '../world/WorldData';
import { QUESTS } from '../quests/QuestDB';
import { getItem } from '../items/ItemDB';
import { h, esc } from './dom';
import { abilityIconSvg, icon, itemIconSvg, UI_ICONS } from './icons';
import { terrainCanvas } from './mapart';

const REGION_TAGLINE: Record<string, string> = {
  forest: 'Where the old trees whisper',
  plains: 'Golden fields of Willowmere',
  valley: 'Where the earth sings in crystal',
  swamp: 'Mist, moss and memory',
  castle: 'Seat of the Hollow King',
};

interface Banner { kind: 'region' | 'location' | 'level' | 'ability'; title: string; sub: string }
interface DmgNum { el: HTMLElement; pos: THREE.Vector3; t: number; life: number; dx: number; active: boolean }

const MM = 224; // minimap backing size
const MM_VIEW = 72; // metres from centre to rim
const ABILITY_ORDER = Object.entries(ABILITIES).sort((a, b) => a[1].slot - b[1].slot);

export class Hud {
  readonly el: HTMLElement;
  private q = <T extends HTMLElement = HTMLElement>(sel: string) => this.el.querySelector(sel) as T;

  // cached refs
  private hpFill!: HTMLElement; private hpGhost!: HTMLElement; private hpText!: HTMLElement;
  private mpFill!: HTMLElement; private mpText!: HTMLElement; private xpFill!: HTMLElement;
  private lvl!: HTMLElement; private coins!: HTMLElement; private statusPoison!: HTMLElement; private statusSlow!: HTMLElement;
  private mm!: HTMLCanvasElement; private mmCtx!: CanvasRenderingContext2D; private mmRegion!: HTMLElement;
  private trackerEl!: HTMLElement; private trName!: HTMLElement; private trObj!: HTMLElement; private trIcon!: HTMLElement;
  private bossEl!: HTMLElement; private bossName!: HTMLElement; private bossFill!: HTMLElement; private bossGhost!: HTMLElement; private bossPips!: HTMLElement;
  private promptEl!: HTMLElement; private chargeEl!: HTMLElement; private chargeArc!: SVGCircleElement;
  private toastsEl!: HTMLElement; private bannerLayer!: HTMLElement; private dmgLayer!: HTMLElement;
  private objEl!: HTMLElement; private objDist!: HTMLElement; private fpsEl!: HTMLElement;
  private slots: { id: string; el: HTMLElement; cd: HTMLElement; txt: HTMLElement; cost: number; lastCd: number; lastTxt: string }[] = [];
  private dodgeEl!: HTMLElement; private dodgeCd!: HTMLElement; private dodgeTxt!: HTMLElement;
  private potH!: HTMLElement; private potM!: HTMLElement; private potHc!: HTMLElement; private potMc!: HTMLElement;

  // cached values
  private last = { hp: -1, maxHp: -1, mp: -1, maxMp: -1, xp: -1, xpNext: -1, lvl: -1, coins: -1, prompt: '', objText: '', qid: '', fps: -1, region: '', ph: -1, bossHp: -1, potH: -1, potM: -1, low: false, dodge: -1, boss: '' };
  private dodgeMax = 1;
  private lastDodge = 0;
  private statTimer = 0;
  private stats = derivedStats();
  private mmTimer = 0;
  private trTimer = 0;
  private objTarget: [number, number] | null = null;
  private objTimer = 0;
  private banners: Banner[] = [];
  private bannerBusy = 0;
  private pendingRegion: string | null = null;
  private regionDelay = 0;
  private dmg: DmgNum[] = [];
  private v = new THREE.Vector3();
  private W = window.innerWidth;
  private H = window.innerHeight;
  private bossBase = 0;
  private mmTerrain: HTMLCanvasElement | null = null;
  private time = 0;

  constructor(private game: GameApi, parent: HTMLElement) {
    this.el = h('div', 'hud');
    this.el.innerHTML = `
      <div class="vignette-low"></div>
      <div class="hud-tl">
        <div class="portrait"><div class="portrait-img">${UI_ICONS.hero}</div><div class="lvl-badge">1</div></div>
        <div class="bars">
          <div class="bar hp"><div class="bar-ghost"></div><div class="bar-fill"></div><span class="bar-text"></span></div>
          <div class="bar mp"><div class="bar-fill"></div><span class="bar-text"></span></div>
          <div class="bar xp"><div class="bar-fill"></div></div>
          <div class="row-misc"><span class="coins-chip" title="Coins">${icon('coin')}<b class="coins">0</b></span><span class="status st-poison" hidden title="Poisoned">${icon('poison')}</span><span class="status st-slow" hidden title="Slowed">${icon('slow')}</span></div>
        </div>
      </div>
      <div class="hud-tr">
        <div class="minimap"><canvas width="${MM}" height="${MM}"></canvas><div class="mm-ring"></div></div>
        <div class="mm-region"></div>
        <div class="tracker" hidden><div class="tr-head"><span class="tr-ico"></span><span class="tr-name"></span></div><div class="tr-obj"></div></div>
      </div>
      <div class="toasts"></div>
      <div class="boss-bar" hidden>
        <div class="boss-name"></div>
        <div class="boss-track"><div class="bar-ghost"></div><div class="bar-fill"></div></div>
        <div class="boss-pips"></div>
      </div>
      <div class="banner-layer"></div>
      <div class="charge-ring"><svg viewBox="0 0 70 70"><circle cx="35" cy="35" r="30" class="cr-bg"/><circle cx="35" cy="35" r="30" class="cr-arc" transform="rotate(-90 35 35)"/></svg></div>
      <div class="prompt" hidden></div>
      <div class="hud-bottom">
        <div class="potions">
          <div class="pslot" data-k="Q" title="Healing potion (Q)"><span class="pico"></span><b class="pcount">0</b><i>Q</i></div>
          <div class="pslot" data-k="R" title="Mana potion (R)"><span class="pico"></span><b class="pcount">0</b><i>R</i></div>
        </div>
        <div class="abilities"></div>
        <div class="dodge" title="Dodge roll (C / Alt)"><div class="dodge-in">${icon('dodge')}</div><div class="dodge-cd"></div><span class="dodge-txt"></span><i>C</i></div>
      </div>
      <div class="obj-marker" hidden><div class="om-arrow"></div><div class="om-gem"></div><div class="om-dist"></div></div>
      <div class="dmg-layer"></div>
      <div class="fps" hidden></div>`;
    parent.appendChild(this.el);

    const q = this.q;
    this.hpFill = q('.bar.hp .bar-fill'); this.hpGhost = q('.bar.hp .bar-ghost'); this.hpText = q('.bar.hp .bar-text');
    this.mpFill = q('.bar.mp .bar-fill'); this.mpText = q('.bar.mp .bar-text'); this.xpFill = q('.bar.xp .bar-fill');
    this.lvl = q('.lvl-badge'); this.coins = q('.coins'); this.statusPoison = q('.st-poison'); this.statusSlow = q('.st-slow');
    this.mm = q<HTMLCanvasElement>('.minimap canvas'); this.mmCtx = this.mm.getContext('2d')!; this.mmRegion = q('.mm-region');
    this.trackerEl = q('.tracker'); this.trName = q('.tr-name'); this.trObj = q('.tr-obj'); this.trIcon = q('.tr-ico');
    this.bossEl = q('.boss-bar'); this.bossName = q('.boss-name'); this.bossFill = q('.boss-track .bar-fill'); this.bossGhost = q('.boss-track .bar-ghost'); this.bossPips = q('.boss-pips');
    this.promptEl = q('.prompt'); this.chargeEl = q('.charge-ring'); this.chargeArc = q<HTMLElement>('.cr-arc') as unknown as SVGCircleElement;
    this.toastsEl = q('.toasts'); this.bannerLayer = q('.banner-layer'); this.dmgLayer = q('.dmg-layer');
    this.objEl = q('.obj-marker'); this.objDist = q('.om-dist'); this.fpsEl = q('.fps');
    this.dodgeEl = q('.dodge'); this.dodgeCd = q('.dodge-cd'); this.dodgeTxt = q('.dodge-txt');
    const ps = this.el.querySelectorAll<HTMLElement>('.pslot');
    this.potH = ps[0]; this.potM = ps[1];
    this.potHc = ps[0].querySelector('.pcount')!; this.potMc = ps[1].querySelector('.pcount')!;
    ps[0].querySelector('.pico')!.innerHTML = itemIconSvg('potion', getItem('health_potion').color);
    ps[1].querySelector('.pico')!.innerHTML = itemIconSvg('potion', getItem('mana_potion').color);
    this.chargeArc.style.strokeDasharray = `${2 * Math.PI * 30}`;

    const abil = q('.abilities');
    for (const [id, a] of ABILITY_ORDER) {
      const s = h('div', 'aslot locked');
      s.dataset.id = id;
      s.title = `${a.name}\n${a.description}\nMana ${a.mana} · Cooldown ${a.cooldown}s`;
      s.innerHTML = `<div class="aslot-gem"><div class="aslot-icon">${abilityIconSvg(a.icon, a.color)}</div><div class="aslot-cd"></div><div class="aslot-lock">${UI_ICONS.lock}</div></div><span class="aslot-cdtxt"></span><i class="aslot-key">${a.slot}</i><em class="aslot-mana">${a.mana}</em>`;
      abil.appendChild(s);
      this.slots.push({ id, el: s, cd: s.querySelector('.aslot-cd')!, txt: s.querySelector('.aslot-cdtxt')!, cost: a.mana, lastCd: -1, lastTxt: '' });
    }

    window.addEventListener('resize', () => { this.W = window.innerWidth; this.H = window.innerHeight; });
    this.wire();
    for (let i = 0; i < 28; i++) {
      const e = h('div', 'dmg');
      this.dmgLayer.appendChild(e);
      this.dmg.push({ el: e, pos: new THREE.Vector3(), t: 0, life: 1, dx: 0, active: false });
    }
  }

  // ------------------------------------------------------------------ events

  private wire(): void {
    bus.on('notify', (e) => this.toast(e.text, e.kind ?? 'info'));
    bus.on('region:entered', (e) => { this.pendingRegion = e.region; this.regionDelay = 0.9; });
    bus.on('location:discovered', (e) => {
      const l = LOCATIONS.find((x) => x.id === e.locationId);
      if (l) this.banners.push({ kind: 'location', title: l.name, sub: 'Location discovered' });
    });
    bus.on('player:levelup', (e) => this.banners.push({ kind: 'level', title: 'Level Up!', sub: `You have reached level ${e.level}` }));
    bus.on('enemy:damaged', (e) => this.spawnDmg(e.position, Math.round(e.amount), e.crit ? 'crit' : '', 1.4));
    bus.on('player:damaged', (e) => this.spawnDmg(this.game.player.position, Math.round(e.amount), 'hurt', 2.2));
    bus.on('player:healed', (e) => this.spawnDmg(this.game.player.position, Math.round(e.amount), 'heal', 2.4));
    bus.on('coins:changed', () => { this.coins.parentElement!.classList.remove('bump'); void this.coins.offsetWidth; this.coins.parentElement!.classList.add('bump'); });
    bus.on('game:state', (e) => {
      if (e.state === 'menu' || e.state === 'loading') {
        this.banners.length = 0; this.pendingRegion = null; this.bannerLayer.innerHTML = ''; this.bannerBusy = 0;
        for (const d of this.dmg) { d.active = false; d.el.style.display = 'none'; }
      }
    });
    bus.on('quest:updated', () => { this.trackerEl.classList.remove('pulse'); void this.trackerEl.offsetWidth; this.trackerEl.classList.add('pulse'); });
    bus.on('quest:started', () => { this.trackerEl.classList.remove('pulse'); void this.trackerEl.offsetWidth; this.trackerEl.classList.add('pulse'); });
  }

  private toast(text: string, kind: string): void {
    const t = h('div', `toast k-${kind}`);
    t.innerHTML = `${icon(kind === 'warning' ? 'warn' : kind === 'quest' ? 'quest' : kind === 'item' ? 'item' : kind === 'level' ? 'level' : 'info', 'toast-ico')}<span>${esc(text)}</span>`;
    this.toastsEl.appendChild(t);
    while (this.toastsEl.children.length > 5) this.toastsEl.firstElementChild!.remove();
    window.setTimeout(() => t.classList.add('out'), 3800);
    window.setTimeout(() => t.remove(), 4300);
  }

  private spawnDmg(pos: THREE.Vector3, amount: number, cls: string, yOff: number): void {
    if (this.game.mode !== 'playing' && this.game.mode !== 'dead') return;
    let n = this.dmg.find((d) => !d.active);
    if (!n) n = this.dmg.reduce((a, b) => (a.t > b.t ? a : b));
    n.active = true;
    n.t = 0;
    n.life = cls === 'crit' ? 1.1 : 0.85;
    n.pos.copy(pos).y += yOff;
    n.dx = (Math.random() - 0.5) * 40;
    n.el.className = `dmg ${cls}`;
    n.el.textContent = (cls === 'heal' ? '+' : '') + amount + (cls === 'crit' ? '!' : '');
    n.el.style.display = 'block';
  }

  private showBanner(b: Banner): void {
    const e = h('div', `banner b-${b.kind}`);
    if (b.kind === 'region') e.innerHTML = `<div class="orn"><i></i><s></s><i></i></div><h1>${esc(b.title)}</h1><div class="sub">${esc(b.sub)}</div><div class="orn"><i></i><s></s><i></i></div>`;
    else e.innerHTML = `<div class="b-label">${esc(b.sub)}</div><h2>${esc(b.title)}</h2>`;
    this.bannerLayer.appendChild(e);
    this.bannerBusy = b.kind === 'region' ? 4.2 : 3.2;
    window.setTimeout(() => e.classList.add('out'), (this.bannerBusy - 0.7) * 1000);
    window.setTimeout(() => e.remove(), this.bannerBusy * 1000);
  }

  // ------------------------------------------------------------------ per frame

  update(dt: number): void {
    const g = this.game;
    const mode = g.mode;
    if (mode === 'loading' || mode === 'menu') return;
    this.time += dt;
    const p = state.data.player;

    this.statTimer -= dt;
    if (this.statTimer <= 0) { this.statTimer = 0.1; this.stats = derivedStats(); }
    const s = this.stats;
    const L = this.last;

    // bars
    const hp = Math.max(0, Math.round(p.hp));
    if (hp !== L.hp || s.maxHp !== L.maxHp) {
      L.hp = hp; L.maxHp = s.maxHp;
      const f = Math.min(1, hp / s.maxHp) * 100;
      this.hpFill.style.width = f + '%';
      this.hpGhost.style.width = f + '%';
      this.hpText.textContent = `${hp} / ${s.maxHp}`;
      const low = hp / s.maxHp < 0.3 && hp > 0;
      if (low !== L.low) { L.low = low; this.el.classList.toggle('low-hp', low); }
    }
    const mp = Math.round(p.mp);
    if (mp !== L.mp || s.maxMp !== L.maxMp) {
      L.mp = mp; L.maxMp = s.maxMp;
      this.mpFill.style.width = Math.min(1, mp / s.maxMp) * 100 + '%';
      this.mpText.textContent = `${mp} / ${s.maxMp}`;
    }
    const xpNext = xpToNext(p.level);
    if (p.xp !== L.xp || xpNext !== L.xpNext) {
      L.xp = p.xp; L.xpNext = xpNext;
      this.xpFill.style.width = Math.min(1, p.xp / xpNext) * 100 + '%';
      this.xpFill.parentElement!.title = `XP ${p.xp} / ${xpNext}`;
    }
    if (p.level !== L.lvl) { L.lvl = p.level; this.lvl.textContent = String(p.level); }
    if (p.coins !== L.coins) { L.coins = p.coins; this.coins.textContent = String(p.coins); }
    this.statusPoison.hidden = !g.player.poisoned;
    this.statusSlow.hidden = !g.player.slowed;

    // abilities
    for (const sl of this.slots) {
      const unlocked = hasAbility(sl.id);
      sl.el.classList.toggle('locked', !unlocked);
      sl.el.classList.toggle('nomana', unlocked && p.mp < sl.cost);
      const cd = unlocked ? g.player.cooldowns[sl.id] ?? 0 : 0;
      const frac = cd > 0 ? Math.min(1, cd / ABILITIES[sl.id].cooldown) : 0;
      const deg = Math.round(frac * 180) * 2;
      if (deg !== sl.lastCd) { sl.lastCd = deg; sl.cd.style.setProperty('--cd', deg + 'deg'); sl.el.classList.toggle('cooling', deg > 0); }
      const txt = cd > 0.05 ? (cd >= 1 ? String(Math.ceil(cd)) : cd.toFixed(1)) : '';
      if (txt !== sl.lastTxt) { sl.lastTxt = txt; sl.txt.textContent = txt; }
    }
    const dcd = g.player.cooldowns.dodge ?? 0;
    if (dcd > this.lastDodge + 0.01) this.dodgeMax = dcd;
    this.lastDodge = dcd;
    const dd = Math.round(Math.min(1, dcd / this.dodgeMax) * 180) * 2;
    if (dd !== L.dodge) {
      L.dodge = dd;
      this.dodgeCd.style.setProperty('--cd', dd + 'deg');
      this.dodgeEl.classList.toggle('cooling', dd > 0);
      this.dodgeTxt.textContent = dcd > 0.05 ? dcd.toFixed(1) : '';
    }
    const ph = itemCount('health_potion') + itemCount('greater_health_potion');
    const pm = itemCount('mana_potion');
    if (ph !== L.potH) { L.potH = ph; this.potHc.textContent = String(ph); this.potH.classList.toggle('empty', ph === 0); }
    if (pm !== L.potM) { L.potM = pm; this.potMc.textContent = String(pm); this.potM.classList.toggle('empty', pm === 0); }

    // prompt
    let prompt = '';
    if (mode === 'playing' && g.focusedInteractable) prompt = g.focusedInteractable.prompt() ?? '';
    if (prompt !== L.prompt) {
      L.prompt = prompt;
      this.promptEl.hidden = !prompt;
      if (prompt) this.promptEl.innerHTML = `<kbd>E</kbd><span>${esc(prompt)}</span>`;
    }

    // charge ring
    const charging = mode === 'playing' && g.player.isCharging;
    this.chargeEl.classList.toggle('on', charging);
    if (charging) {
      const c = g.player.charge;
      this.chargeArc.style.strokeDashoffset = String(2 * Math.PI * 30 * (1 - c));
      this.chargeEl.classList.toggle('full', c >= 0.99);
    }

    // tracker + objective target (4 Hz)
    this.trTimer -= dt;
    if (this.trTimer <= 0) { this.trTimer = 0.25; this.updateTracker(); }

    // region name under minimap
    const reg = g.world.currentRegion;
    const rname = reg ? REGIONS[reg].name : '';
    if (rname !== L.region) { L.region = rname; this.mmRegion.textContent = rname; }

    // minimap ~30fps
    this.mmTimer -= dt;
    if (this.mmTimer <= 0) { this.mmTimer = 1 / 30; this.drawMinimap(); }

    this.updateBoss();
    this.updateBanners(dt);
    this.updateObjMarker();
    this.updateDmg(dt);

    if (settings.showFps) {
      this.fpsEl.hidden = false;
      if (g.fps !== L.fps) { L.fps = g.fps; this.fpsEl.textContent = `${g.fps} FPS`; }
    } else this.fpsEl.hidden = true;
  }

  private updateTracker(): void {
    const q = this.game.quests;
    const tq = q.trackedQuest();
    if (!tq) {
      this.trackerEl.hidden = true;
      this.objTarget = null;
      return;
    }
    this.trackerEl.hidden = false;
    if (tq.id !== this.last.qid) {
      this.last.qid = tq.id;
      this.trName.textContent = tq.name;
      this.trIcon.innerHTML = icon(tq.kind === 'main' ? 'crown' : 'quest');
      this.trackerEl.classList.toggle('side', tq.kind !== 'main');
    }
    const text = q.objectiveText(tq.id);
    if (text !== this.last.objText) { this.last.objText = text; this.trObj.textContent = text; }
    this.objTarget = q.objectiveTarget(tq.id);
    void QUESTS;
  }

  private updateBoss(): void {
    const b = this.game.enemies.activeBoss;
    const m = this.game.mode;
    if (!b || (m !== 'playing' && m !== 'dead' && m !== 'dialogue')) {
      if (!this.bossEl.hidden) { this.bossEl.hidden = true; this.last.boss = ''; }
      return;
    }
    if (this.bossEl.hidden || this.last.boss !== b.id) {
      this.bossEl.hidden = false;
      this.last.boss = b.id;
      this.bossBase = 1;
      this.bossName.innerHTML = `<b>${esc(b.name)}</b> <span>${esc(b.title)}</span>`;
      this.last.ph = -1; this.last.bossHp = -1;
    }
    const hp = Math.max(0, Math.round(b.hp));
    if (hp !== this.last.bossHp) {
      this.last.bossHp = hp;
      const f = Math.min(1, hp / b.maxHp) * 100;
      this.bossFill.style.width = f + '%';
      this.bossGhost.style.width = f + '%';
    }
    if (b.phase !== this.last.ph) {
      this.last.ph = b.phase;
      const total = Math.max(2, b.phase);
      this.bossPips.innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i < b.phase ? 'on' : ''}"></i>`).join('');
    }
  }

  private updateBanners(dt: number): void {
    if (this.game.mode !== 'playing') return;
    if (this.pendingRegion) {
      this.regionDelay -= dt;
      if (this.regionDelay <= 0) {
        const r = REGIONS[this.pendingRegion as keyof typeof REGIONS];
        this.banners.unshift({ kind: 'region', title: r.name, sub: REGION_TAGLINE[r.id] ?? '' });
        this.pendingRegion = null;
      }
    }
    if (this.bannerBusy > 0) { this.bannerBusy -= dt; return; }
    const b = this.banners.shift();
    if (b) this.showBanner(b);
  }

  private updateObjMarker(): void {
    const t = this.objTarget;
    const g = this.game;
    if (!t || g.mode !== 'playing') { this.objEl.hidden = true; return; }
    const cam = g.engine.camera;
    const pp = g.player.position;
    const dist = Math.hypot(t[0] - pp.x, t[1] - pp.z);
    if (dist < 7) { this.objEl.hidden = true; return; }
    const y = g.world.physics.terrainHeight(t[0], t[1]) + 4;
    this.v.set(t[0], y, t[1]).project(cam);
    let { x, y: vy } = this.v;
    const behind = this.v.z > 1;
    if (behind) { x = -x; vy = -vy; }
    const margin = 0.9;
    let on = !behind && Math.abs(x) < margin && Math.abs(vy) < margin - 0.08;
    if (!on) {
      const k = Math.max(Math.abs(x) / margin, Math.abs(vy) / (margin - 0.08), 1e-4);
      x /= k; vy /= k;
      if (behind && Math.abs(x) < 0.2) x = x < 0 ? -0.2 : 0.2;
    }
    on = on && !behind;
    // Arrow direction comes from the unclamped edge position.
    const arrowAngle = Math.atan2(-vy, x);
    // Never draw over the bottom HUD bar (abilities/potions): lift the marker just above it.
    if (vy < -0.55) vy = -0.55;
    this.objEl.hidden = false;
    this.objEl.classList.toggle('edge', !on);
    this.objEl.style.transform = `translate(${((x * 0.5 + 0.5) * this.W).toFixed(1)}px, ${((-vy * 0.5 + 0.5) * this.H).toFixed(1)}px)`;
    const arrow = this.objEl.firstElementChild as HTMLElement;
    arrow.style.transform = `rotate(${on ? 0 : arrowAngle}rad)`;
    this.objDist.textContent = `${Math.round(dist)}m`;
  }

  private updateDmg(dt: number): void {
    const cam = this.game.engine.camera;
    for (const d of this.dmg) {
      if (!d.active) continue;
      d.t += dt;
      if (d.t >= d.life) { d.active = false; d.el.style.display = 'none'; continue; }
      this.v.copy(d.pos).project(cam);
      if (this.v.z > 1) { d.el.style.opacity = '0'; continue; }
      const k = d.t / d.life;
      const rise = 60 * (1 - Math.pow(1 - k, 2));
      const sx = (this.v.x * 0.5 + 0.5) * this.W + d.dx * k;
      const sy = (-this.v.y * 0.5 + 0.5) * this.H - rise;
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.7 : 1.3 - Math.min(0.3, (k - 0.12) * 0.6);
      d.el.style.opacity = String(k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1);
      d.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%,-50%) scale(${pop.toFixed(2)})`;
    }
  }

  // ------------------------------------------------------------------ minimap

  private drawMinimap(): void {
    const g = this.game;
    const ctx = this.mmCtx;
    if (!this.mmTerrain) this.mmTerrain = terrainCanvas(g.world.physics, 'mini');
    const R = MM / 2;
    const k = (R - 4) / MM_VIEW; // px per metre
    const pp = g.player.position;
    const theta = g.cam.yaw; // camera looks along (-sin yaw, -cos yaw)
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);

    ctx.clearRect(0, 0, MM, MM);
    ctx.save();
    ctx.beginPath();
    ctx.arc(R, R, R - 3, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#0d1530';
    ctx.fillRect(0, 0, MM, MM);
    ctx.save();
    ctx.translate(R, R);
    ctx.rotate(theta);
    ctx.scale(k, k);
    ctx.translate(-pp.x, -pp.z);
    ctx.imageSmoothingEnabled = true;
    const size = g.world.physics.size * g.world.physics.res;
    ctx.drawImage(this.mmTerrain, -WORLD_HALF_SIZE - 1, -WORLD_HALF_SIZE - 1, size, size);
    ctx.restore();

    const to = (x: number, z: number): [number, number] => {
      const dx = x - pp.x;
      const dz = z - pp.z;
      return [R + (dx * cos - dz * sin) * k, R + (dx * sin + dz * cos) * k];
    };
    const lim = (R - 8) * (R - 8);
    // chests
    ctx.fillStyle = '#ffd24a';
    ctx.strokeStyle = '#4a2c10';
    ctx.lineWidth = 1.2;
    for (const c of CHESTS) {
      if (hasFlag(`chest_${c.id}`) || (c.requiresFlag && !hasFlag(c.requiresFlag))) continue;
      const [x, y] = to(c.pos[0], c.pos[1]);
      if ((x - R) ** 2 + (y - R) ** 2 > lim) continue;
      ctx.beginPath();
      ctx.rect(x - 3.2, y - 2.6, 6.4, 5.2);
      ctx.fill();
      ctx.stroke();
    }
    // npcs
    for (const n of g.world.npcs) {
      const [x, y] = to(n.position.x, n.position.z);
      if ((x - R) ** 2 + (y - R) ** 2 > lim) continue;
      ctx.beginPath();
      ctx.arc(x, y, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = '#9fe8ff';
      ctx.fill();
      ctx.strokeStyle = '#0d1530';
      ctx.stroke();
      if (n.hasObjective) {
        ctx.font = '800 17px Nunito, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#2a1a05';
        ctx.strokeText('!', x, y - 6);
        ctx.fillStyle = '#ffd84d';
        ctx.fillText('!', x, y - 6);
        ctx.lineWidth = 1.2;
      }
    }
    // objective
    if (this.objTarget) {
      let [x, y] = to(this.objTarget[0], this.objTarget[1]);
      let dx = x - R;
      let dy = y - R;
      const d = Math.hypot(dx, dy);
      const edge = R - 11;
      const far = d > edge;
      if (far) { dx = (dx / d) * edge; dy = (dy / d) * edge; x = R + dx; y = R + dy; }
      const pulse = 1 + Math.sin(this.time * 4) * 0.12;
      ctx.save();
      ctx.translate(x, y);
      if (far) ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
      ctx.scale(pulse, pulse);
      ctx.beginPath();
      if (far) { ctx.moveTo(0, -7); ctx.lineTo(6, 5); ctx.lineTo(0, 2); ctx.lineTo(-6, 5); } else { ctx.moveTo(0, -7); ctx.lineTo(6, 0); ctx.lineTo(0, 7); ctx.lineTo(-6, 0); }
      ctx.closePath();
      ctx.fillStyle = '#ffd84d';
      ctx.strokeStyle = '#6b4510';
      ctx.lineWidth = 1.8;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // compass letters (rim)
    ctx.save();
    ctx.translate(R, R);
    ctx.font = '800 15px Cinzel, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const dirs: [string, number, number, string][] = [['N', 0, -1, '#ff7b7b'], ['E', 1, 0, '#e8d9a8'], ['S', 0, 1, '#e8d9a8'], ['W', -1, 0, '#e8d9a8']];
    for (const [ch, ux, uz, col] of dirs) {
      const rx = ux * cos - uz * sin;
      const ry = ux * sin + uz * cos;
      const rr = R - 12;
      ctx.fillStyle = 'rgba(8,12,30,.7)';
      ctx.beginPath();
      ctx.arc(rx * rr, ry * rr, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.fillText(ch, rx * rr, ry * rr + 1);
    }
    // player arrow
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0d1530';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }
}
