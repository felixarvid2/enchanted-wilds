import * as THREE from 'three';
import { Engine } from '../core/Engine';
import { bus, type GameMode } from '../core/EventBus';
import { Input } from '../core/Input';
import { TouchControls } from '../core/TouchControls';
import { settings } from '../core/Settings';
import type { Interactable } from '../core/types';
import { Vfx } from '../vfx/Vfx';
import { World } from '../world/World';
import { Combat } from '../combat/Combat';
import { CameraRig } from '../player/CameraRig';
import { Player } from '../player/Player';
import { EnemyManager } from '../enemies/EnemyManager';
import { QuestSystem } from '../quests/QuestSystem';
import { QUESTS, BOSS_REWARDS } from '../quests/QuestDB';
import { buildDialogue, type DialogueNode } from '../quests/Dialogue';
import { AudioManager } from '../audio/AudioManager';
import { UI } from '../ui/UI';
import { state } from './GameState';
import { SaveSystem } from './SaveSystem';
import { addCoins, addItem, addXp, derivedStats, setFlag, unlockAbility } from './Progression';
import { BOSSES, NPCS } from '../world/WorldData';
import type { GameApi, PanelId } from './GameApi';
import type { NpcEntity } from '../world/Interactables';

const AUTOSAVE_INTERVAL = 45;

export class Game implements GameApi {
  readonly engine: Engine;
  readonly input: Input;
  readonly vfx: Vfx;
  readonly world: World;
  readonly combat: Combat;
  readonly cam: CameraRig;
  player!: Player;
  enemies!: EnemyManager;
  readonly quests: QuestSystem;
  readonly audio: AudioManager;
  ui!: UI;

  mode: GameMode = 'loading';
  panel: PanelId | null = null;
  dialogue: DialogueNode | null = null;
  focusedInteractable: Interactable | null = null;
  fps = 60;

  private hitStopTimer = 0;
  private autosaveTimer = 0;
  private victoryTimer = -1;
  private menuT = 0;
  private wasLocked = false;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private started = false;
  private touch: TouchControls | null = null;

  constructor(container: HTMLElement) {
    this.engine = new Engine(container);
    this.input = new Input(this.engine.renderer.domElement);
    this.input.mouseSensitivity = settings.mouseSensitivity;
    this.input.invertY = settings.invertY;
    this.vfx = new Vfx(this.engine.scene);
    this.world = new World(this.engine, this.vfx);
    this.combat = new Combat(this.engine.scene, this.vfx, this.world.physics);
    this.cam = new CameraRig(this.engine.camera, this.world.physics);
    this.quests = new QuestSystem();
    this.audio = new AudioManager();
    if (TouchControls.supported()) this.touch = new TouchControls(this.input);

    bus.on('settings:changed', () => {
      this.input.mouseSensitivity = settings.mouseSensitivity;
      this.input.invertY = settings.invertY;
    });
    this.wireEvents();

    document.addEventListener('pointerlockchange', () => {
      const locked = this.input.pointerLocked;
      if (!locked && this.wasLocked && this.mode === 'playing') this.pause();
      this.wasLocked = locked;
    });
    // Pause when the tab is hidden so fights don't continue unseen.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'playing') this.pause();
    });
    // WebGL context loss (GPU reset, driver crash): stop cleanly and offer a reload.
    const canvas = this.engine.renderer.domElement;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.save();
      const el = document.getElementById('boot-error');
      if (el) {
        el.style.display = 'flex';
        el.textContent = 'The graphics device was reset. Your progress has been saved — reload the page to continue.';
      }
    });
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    // Unlock audio on first user gesture
    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  async init(): Promise<void> {
    this.ui = new UI(this);
    this.setMode('loading');
    const progress = (p: number, label: string) => this.ui.setLoading(p, label);
    progress(0.05, 'Gathering starlight…');
    await new Promise((r) => requestAnimationFrame(r));
    await this.world.build(progress);
    progress(0.85, 'Summoning creatures…');
    this.player = new Player(this.engine.scene, this.input, this.world.physics, this.combat, this.vfx, this.cam);
    this.player.onHitStop = (s) => (this.hitStopTimer = Math.max(this.hitStopTimer, s));
    this.combat.player = this.player;
    this.audio.listener = this.player.position;
    this.enemies = new EnemyManager({ scene: this.engine.scene, physics: this.world.physics, combat: this.combat, vfx: this.vfx, player: this.player, cam: this.cam });
    for (const npc of this.world.npcs) npc.onTalk = (n) => this.talkTo(n);
    // Place player at spawn for the menu backdrop
    this.player.teleport(state.data.player.position[0], state.data.player.position[2], state.data.player.yaw);
    this.player.model.root.visible = false;
    progress(1, 'Ready');
    this.setMode('menu');
    this.engine.renderer.setAnimationLoop(() => this.frame());
  }

  // ------------------------------------------------------------------ events

  private wireEvents(): void {
    bus.on('enemy:killed', (e) => {
      addXp(e.xp);
      if (Math.random() < 0.55) addCoins(2 + Math.floor(Math.random() * 6 + e.xp * 0.15));
      // Material drops
      const drops: Record<string, string> = { wolf: 'wolf_pelt', sprite: 'crystal_shard', guardian: 'iron_ore', lurker: 'swamp_moss', goblin: 'iron_ore' };
      const d = drops[e.type];
      if (d && Math.random() < (e.type === 'goblin' ? 0.2 : 0.4)) addItem(d, 1);
      if (Math.random() < 0.08) addItem(Math.random() < 0.6 ? 'health_potion' : 'mana_potion', 1);
    });
    bus.on('boss:defeated', (e) => {
      const def = BOSSES.find((b) => b.id === e.bossId);
      if (!def || state.data.flags[def.defeatedFlag]) return;
      setFlag(def.defeatedFlag);
      const r = BOSS_REWARDS[def.id];
      if (r.coins) addCoins(r.coins);
      for (const [it, n] of Object.entries(r.items ?? {})) addItem(it, n);
      if (r.ability) unlockAbility(r.ability);
      if (r.xp) addXp(r.xp);
      bus.emit('notify', { text: `${def.name} defeated!`, kind: 'quest' });
      this.save();
      if (def.id === 'hollow_king') this.victoryTimer = 5;
    });
    bus.on('player:levelup', () => this.vfx.levelUp(this.player.position));
    bus.on('quest:completed', () => this.save());
    bus.on('chest:opened', () => this.save());
    bus.on('switch:activated', () => this.save());
  }

  private setMode(m: GameMode): void {
    this.mode = m;
    this.input.enabled = m === 'playing';
    if (m !== 'playing') this.input.exitPointerLock();
    this.touch?.setVisible(m === 'playing');
    bus.emit('game:state', { state: m });
  }

  // ------------------------------------------------------------------ flow

  hasSave(): boolean {
    return SaveSystem.hasSave();
  }

  async startNewGame(): Promise<void> {
    SaveSystem.newGame();
    this.applyState();
    this.quests.startQuest('main_1');
    // Show the controls guide first; pointer lock is requested when the player closes it.
    this.started = true;
    this.dialogue = null;
    this.panel = 'controls';
    this.setMode('panel');
    this.save();
  }

  async continueGame(): Promise<void> {
    if (!SaveSystem.load()) {
      bus.emit('notify', { text: 'Save data could not be loaded. Starting a new game.', kind: 'warning' });
      return this.startNewGame();
    }
    this.applyState();
    // Re-evaluate quests in case the data changed between versions.
    for (const id of Object.keys(state.data.quests)) if (!QUESTS[id]) delete state.data.quests[id];
    if (!state.data.quests['main_1']) this.quests.startQuest('main_1');
    this.quests.evaluate();
    this.startPlaying();
  }

  private applyState(): void {
    const p = state.data.player;
    const s = derivedStats();
    p.hp = Math.min(Math.max(1, p.hp), s.maxHp);
    p.mp = Math.min(p.mp, s.maxMp);
    this.player.alive = true;
    this.player.revive();
    p.hp = Math.min(p.hp, s.maxHp);
    this.player.teleport(p.position[0], p.position[2], p.yaw);
    this.player.refreshEquipment();
    this.player.model.root.visible = true;
    this.combat.clearProjectiles();
    this.enemies.resetAll();
    this.world.currentRegion = null;
    this.victoryTimer = -1;
  }

  private startPlaying(): void {
    this.started = true;
    this.panel = null;
    this.dialogue = null;
    this.setMode('playing');
    this.input.requestPointerLock();
  }

  save(): boolean {
    if (!this.started || this.mode === 'menu') return false;
    const p = state.data.player;
    if (this.player.alive) {
      p.position = [this.player.position.x, this.player.position.y, this.player.position.z];
      p.yaw = this.player.yaw;
    }
    return SaveSystem.save();
  }

  pause(): void {
    if (this.mode !== 'playing') return;
    this.setMode('paused');
  }

  resume(): void {
    this.panel = null;
    this.dialogue = null;
    this.setMode('playing');
    this.input.requestPointerLock();
    // Browsers only grant pointer lock from a click/tap; after Esc/keyboard the request fails.
    if (!this.touch) {
      window.setTimeout(() => {
        if (this.mode === 'playing' && !this.input.pointerLocked) bus.emit('notify', { text: 'Click the game to control the camera.', kind: 'info' });
      }, 400);
    }
  }

  openPanel(panel: PanelId): void {
    if (this.mode !== 'playing' && this.mode !== 'panel' && this.mode !== 'paused' && this.mode !== 'dialogue') return;
    this.panel = panel;
    this.dialogue = null;
    this.setMode('panel');
  }

  closePanel(): void {
    this.panel = null;
    this.resume();
  }

  quitToMenu(): void {
    this.save();
    this.started = false;
    this.panel = null;
    this.dialogue = null;
    this.player.model.root.visible = false;
    this.setMode('menu');
  }

  respawn(): void {
    const cp = state.data.checkpoint;
    state.data.player.position = [cp[0], cp[1], cp[2]];
    this.player.teleport(cp[0], cp[2]);
    this.player.revive();
    this.combat.clearProjectiles();
    this.enemies.resetAll();
    bus.emit('player:respawned', {});
    this.setMode('playing');
    this.input.requestPointerLock();
    this.save();
  }

  // ------------------------------------------------------------------ dialogue

  private talkTo(npc: NpcEntity): void {
    const advanced = this.quests.onTalk(npc.def.id);
    this.dialogue = buildDialogue(npc.def.id, { quests: this.quests, openShop: () => this.openPanel('shop') }, advanced);
    bus.emit('dialogue:open', { npcId: npc.def.id });
    this.setMode('dialogue');
  }

  chooseDialogue(index: number): void {
    const node = this.dialogue;
    if (!node) return;
    const choice = node.choices[index];
    if (!choice) return;
    bus.emit('ui:sfx', { name: 'click' });
    choice.action?.();
    if (this.mode === 'panel') return; // action opened a panel (shop)
    if (choice.next) {
      this.dialogue = choice.next;
      bus.emit('game:state', { state: 'dialogue' });
    } else {
      this.dialogue = null;
      bus.emit('dialogue:close', {});
      this.resume();
    }
  }

  // ------------------------------------------------------------------ loop

  private frame(): void {
    const rawDt = Math.min(0.05, this.engine.clock.getDelta());
    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum > 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }
    this.input.update();
    let dt = rawDt;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= rawDt;
      dt = rawDt * 0.08;
    }

    switch (this.mode) {
      case 'menu':
        this.updateMenuCamera(rawDt);
        this.engine.time += rawDt;
        this.world.update(this.engine.time, rawDt, this.engine.camera.position);
        break;
      case 'playing':
        this.updatePlaying(dt);
        break;
      case 'dead':
        this.updateWorldOnly(dt);
        break;
      case 'dialogue':
        this.updateDialogueKeys();
        this.cam.update(rawDt, this.player.position, 0, 0);
        this.world.update(this.engine.time, rawDt, this.player.position);
        break;
      case 'panel':
        if (this.input.wasPressed('pause') || (this.panel === 'inventory' && this.input.wasPressed('inventory')) || (this.panel === 'quests' && this.input.wasPressed('quests')) || (this.panel === 'map' && this.input.wasPressed('map'))) {
          this.closePanel();
        }
        break;
      case 'paused':
        if (this.input.wasPressed('pause')) this.resume();
        break;
      case 'victory':
        this.updateMenuCamera(rawDt);
        break;
    }

    this.vfx.update(dt, this.engine.camera);
    this.audio.update(rawDt, {
      region: this.world.currentRegion,
      inCombat: this.enemies?.inCombat ?? false,
      bossActive: !!this.enemies?.activeBoss,
      mode: this.mode,
    });
    this.ui.update(rawDt);
    this.engine.render();
    this.input.endFrame();
  }

  private updateDialogueKeys(): void {
    // Keyboard shortcuts work even though gameplay input is disabled.
    const n = this.dialogue?.choices.length ?? 0;
    void n;
  }

  private updatePlaying(dt: number): void {
    this.engine.time += dt;
    const t = this.engine.time;
    state.data.playTime += dt;

    if (this.input.wasPressed('pause')) return this.pause();
    if (this.input.wasPressed('inventory')) return this.openPanel('inventory');
    if (this.input.wasPressed('quests')) return this.openPanel('quests');
    if (this.input.wasPressed('map')) return this.openPanel('map');

    this.player.update(dt);
    this.cam.update(dt, this.player.position, this.input.look.x, this.input.look.y);
    this.enemies.update(dt, t);
    this.combat.update(dt);
    this.world.update(t, dt, this.player.position);
    this.engine.followShadow(this.player.position);

    // NPC quest markers
    for (const npc of this.world.npcs) npc.hasObjective = this.quests.npcHasObjective(npc.def.id) || this.npcOffersQuest(npc.def.id);

    // Interaction
    this.focusedInteractable = this.player.alive ? this.world.nearestInteractable(this.player.position) : null;
    if (this.input.wasPressed('interact') && this.focusedInteractable) {
      this.input.consume('interact');
      this.focusedInteractable.interact();
    }

    // Death
    if (!this.player.alive && this.player.deathTime > 2.2) {
      this.setMode('dead');
    }

    // Victory
    if (this.victoryTimer > 0) {
      this.victoryTimer -= dt;
      if (this.victoryTimer <= 0) {
        this.victoryTimer = -1;
        this.save();
        bus.emit('game:victory', {});
        this.setMode('victory');
      }
    }

    this.autosaveTimer += dt;
    if (this.autosaveTimer > AUTOSAVE_INTERVAL && this.player.alive) {
      this.autosaveTimer = 0;
      this.save();
    }
  }

  private npcOffersQuest(npcId: string): boolean {
    const side: Record<string, string> = { herbalist_fern: 'side_glowcaps', farmer_bram: 'side_wolves', old_mae: 'side_ring', scholar_quill: 'side_shards', hermit_moss: 'side_moss' };
    const q = side[npcId];
    if (!q || state.data.quests[q]) return false;
    if (npcId === 'scholar_quill') return !!state.data.flags['region_valley'];
    return true;
  }

  private updateWorldOnly(dt: number): void {
    this.engine.time += dt;
    this.player.update(dt);
    this.cam.update(dt, this.player.position, 0, 0);
    this.enemies.update(dt, this.engine.time);
    this.combat.update(dt);
    this.world.update(this.engine.time, dt, this.player.position);
  }

  private menuTarget = new THREE.Vector3();
  private updateMenuCamera(dt: number): void {
    this.menuT += dt * 0.04;
    const cx = 0;
    const cz = 300;
    const r = 40;
    const cam = this.engine.camera;
    cam.position.set(cx + Math.sin(this.menuT) * r, 0, cz + Math.cos(this.menuT) * r);
    cam.position.y = this.world.physics.terrainHeight(cam.position.x, cam.position.z) + 9;
    this.menuTarget.set(0, 12, 120);
    cam.lookAt(this.menuTarget);
    this.engine.followShadow(cam.position);
  }
}

void NPCS;
