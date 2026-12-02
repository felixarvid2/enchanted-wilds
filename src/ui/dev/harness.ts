import '../styles.css';
import * as THREE from 'three';
import { bus, type GameMode } from '../../core/EventBus';
import { Physics } from '../../world/Physics';
import { QuestSystem } from '../../quests/QuestSystem';
import { SaveSystem } from '../../game/SaveSystem';
import { state } from '../../game/GameState';
import { buildDialogue } from '../../quests/Dialogue';
import { NPCS } from '../../world/WorldData';
import { addItem, unlockAbility } from '../../game/Progression';
import { UI } from '../UI';

const physics = new Physics();
const cam = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 1000);
const g: any = {
  engine: { camera: cam },
  input: {},
  player: { position: new THREE.Vector3(0, 0, 325), yaw: Math.PI, cooldowns: { dodge: 0, bolt: 0, whirlwind: 0, nova: 0, bloom: 0, potion: 0 }, poisoned: false, slowed: false, isCharging: false, charge: 0 },
  world: { physics, currentRegion: 'forest', npcs: NPCS.slice(0, 3).map((n, i) => ({ def: n, position: new THREE.Vector3(n.pos[0], 0, n.pos[1]), hasObjective: i === 0 })) },
  quests: new QuestSystem(),
  enemies: { activeBoss: null },
  cam: { yaw: Math.PI },
  mode: 'loading' as GameMode, panel: null, dialogue: null, focusedInteractable: null, fps: 60,
  setMode(m: GameMode) { this.mode = m; bus.emit('game:state', { state: m }); },
  hasSave: () => SaveSystem.hasSave(),
  async startNewGame() { SaveSystem.newGame(); this.quests.startQuest('main_1'); this.panel = null; this.setMode('playing'); this.openPanel('controls'); SaveSystem.save(); },
  async continueGame() { SaveSystem.load(); this.setMode('playing'); },
  save: () => SaveSystem.save(),
  pause() { this.setMode('paused'); },
  resume() { this.panel = null; this.dialogue = null; this.setMode('playing'); },
  openPanel(p: string) { this.panel = p; this.dialogue = null; this.setMode('panel'); },
  closePanel() { this.panel = null; this.resume(); },
  chooseDialogue(i: number) { const c = this.dialogue.choices[i]; c.action?.(); if (this.mode === 'panel') return; if (c.next) { this.dialogue = c.next; bus.emit('game:state', { state: 'dialogue' }); } else { this.dialogue = null; this.resume(); } },
  respawn() { state.data.player.hp = 100; this.setMode('playing'); },
  quitToMenu() { this.setMode('menu'); },
  talk(id: string) { this.dialogue = buildDialogue(id as any, { quests: this.quests, openShop: () => this.openPanel('shop') }, false); this.setMode('dialogue'); },
};
(window as any).G = g;
(window as any).H = { addItem, unlockAbility, state, bus };
const ui = new UI(g);
(window as any).UIi = ui;
ui.setLoading(0.6, 'Summoning creatures…');
let last = performance.now();
let t = 0;
function loop(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
  if ((window as any).spin) g.cam.yaw += dt * 0.5;
  cam.position.set(g.player.position.x, 3, g.player.position.z + 5);
  cam.lookAt(g.player.position.x, 1.5, g.player.position.z - 5);
  cam.updateMatrixWorld();
  ui.update(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
setTimeout(() => { g.setMode('menu'); }, 300);
