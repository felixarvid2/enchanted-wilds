import * as THREE from 'three';
import type { Interactable, InteractableKind } from '../core/types';
import { bus } from '../core/EventBus';
import { state, hasFlag } from '../game/GameState';
import { addCoins, addItem, setFlag, unlockAbility, itemCount, removeItem } from '../game/Progression';
import { ITEMS } from '../items/ItemDB';
import type { Physics } from './Physics';
import type { VfxApi } from '../vfx/VfxApi';
import type { ChestDef, DoorDef, NpcDef, PickupDef, SwitchDef } from './WorldData';
import { createChestModel, type ChestModel } from '../assets/models/chest';
import { createNpcModel } from '../assets/models/npc';
import { createPickupModel } from '../assets/models/pickup';
import { createDoorModel, createSwitchModel, type DoorModel, type SwitchModel } from './props/interactiveProps';
import type { CharacterModel } from '../assets/models/types';

/** Base for placed interactive objects. */
abstract class BaseInteractable implements Interactable {
  readonly position = new THREE.Vector3();
  abstract readonly kind: InteractableKind;
  range = 2.6;
  constructor(readonly id: string) {}
  abstract prompt(): string | null;
  abstract interact(): void;
  update(_time: number, _dt: number, _playerPos: THREE.Vector3): void {}
}

// ---------------------------------------------------------------------------- NPC
export class NpcEntity extends BaseInteractable {
  readonly kind = 'npc' as const;
  model: CharacterModel;
  private talkT = 0;
  private baseYaw: number;
  /** Set by game: shows "!" marker when the NPC has something for the player. */
  hasObjective = false;
  marker: THREE.Sprite;
  onTalk: (npc: NpcEntity) => void = () => {};

  constructor(readonly def: NpcDef, scene: THREE.Scene, physics: Physics) {
    super(def.id);
    this.range = 3.2;
    this.position.set(def.pos[0], physics.groundHeight(def.pos[0], def.pos[1], 999), def.pos[1]);
    this.model = createNpcModel(def.look);
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = def.yaw;
    this.baseYaw = def.yaw;
    scene.add(this.model.root);
    physics.addCircle(this.position.x, this.position.z, 0.5, this.position.y, this.position.y + 1.8);
    this.marker = makeMarkerSprite();
    this.marker.position.set(0, 2.55, 0);
    this.model.root.add(this.marker);
  }

  prompt(): string {
    return `Talk to ${this.def.name}`;
  }

  interact(): void {
    this.talkT = 2.5;
    bus.emit('npc:talk', { npcId: this.id });
    this.onTalk(this);
  }

  update(time: number, dt: number, playerPos: THREE.Vector3): void {
    this.talkT = Math.max(0, this.talkT - dt);
    const d = playerPos.distanceTo(this.position);
    // Turn to face the player when nearby
    const want = d < 7 ? Math.atan2(playerPos.x - this.position.x, playerPos.z - this.position.z) : this.baseYaw;
    let diff = want - this.model.root.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.model.root.rotation.y += diff * Math.min(1, dt * 4);
    this.model.update({ action: this.talkT > 0 ? 'talk' : 'idle', actionT: (time * 0.5) % 1, speed: 0, time, grounded: true, vy: 0 }, dt);
    this.marker.visible = this.hasObjective;
    this.marker.position.y = 2.55 + Math.sin(time * 3) * 0.1;
  }
}

function makeMarkerSprite(): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffd84d';
  g.strokeStyle = '#5a3a00';
  g.lineWidth = 6;
  g.font = 'bold 56px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.strokeText('!', 32, 34);
  g.fillText('!', 32, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(0.7, 0.7, 0.7);
  s.renderOrder = 10;
  return s;
}

// ---------------------------------------------------------------------------- Chest
export class ChestEntity extends BaseInteractable {
  readonly kind = 'chest' as const;
  model: ChestModel;
  private openT = 0;

  constructor(readonly def: ChestDef, scene: THREE.Scene, physics: Physics, private vfx: VfxApi) {
    super(def.id);
    this.position.set(def.pos[0], physics.groundHeight(def.pos[0], def.pos[1], 999), def.pos[1]);
    this.model = createChestModel(def.tier);
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = def.yaw;
    scene.add(this.model.root);
    physics.addBox(this.position.x, this.position.z, 0.6, 0.4, -def.yaw, this.position.y, this.position.y + 0.9);
    if (this.opened) this.openT = 1;
  }

  get opened(): boolean {
    return hasFlag(`chest_${this.id}`);
  }

  prompt(): string | null {
    if (this.opened) return null;
    if (this.def.requiresFlag && !hasFlag(this.def.requiresFlag)) return null;
    return 'Open chest';
  }

  interact(): void {
    if (this.opened) return;
    setFlag(`chest_${this.id}`);
    bus.emit('chest:opened', { chestId: this.id });
    if (this.def.coins) {
      addCoins(this.def.coins);
      bus.emit('notify', { text: `+${this.def.coins} coins`, kind: 'item' });
    }
    for (const [item, n] of Object.entries(this.def.items)) addItem(item, n);
    const p = this.position.clone();
    p.y += 0.8;
    this.vfx.burst(p, { color: '#ffd84d', count: 40, speed: 5, size: 0.4, life: 1, gravity: 4, up: 0.9 });
  }

  update(time: number, dt: number): void {
    const target = this.opened ? 1 : 0;
    this.openT += (target - this.openT) * Math.min(1, dt * 5);
    this.model.lid.rotation.x = -this.openT * 1.9;
    if (!this.opened && Math.random() < dt * 3) this.vfx.sparkle(this.position.clone().setY(this.position.y + 0.6), '#ffe28a');
    void time;
  }
}

// ---------------------------------------------------------------------------- Switch
export class SwitchEntity extends BaseInteractable {
  readonly kind = 'switch' as const;
  model: SwitchModel;

  constructor(readonly def: SwitchDef, scene: THREE.Scene, physics: Physics, private vfx: VfxApi) {
    super(def.id);
    this.range = 3.2;
    this.position.set(def.pos[0], physics.groundHeight(def.pos[0], def.pos[1], 999), def.pos[1]);
    this.model = createSwitchModel(def.style);
    this.model.root.position.copy(this.position);
    scene.add(this.model.root);
    physics.addCircle(this.position.x, this.position.z, 0.8, this.position.y, this.position.y + 2.5);
  }

  get active(): boolean {
    return hasFlag(`switch_${this.id}`);
  }

  prompt(): string | null {
    if (this.active) return null;
    if (this.def.requiresFlag && !hasFlag(this.def.requiresFlag)) return null;
    return this.def.style === 'shrine' ? `Pray at the ${this.def.name}` : this.def.style === 'beacon' ? 'Light the beacon' : `Awaken the ${this.def.name}`;
  }

  interact(): void {
    if (this.active) return;
    setFlag(`switch_${this.id}`);
    bus.emit('switch:activated', { switchId: this.id });
    const p = this.position.clone();
    p.y += 2;
    this.vfx.burst(p, { color: this.def.style === 'beacon' ? '#ffb347' : '#7ab8ff', count: 60, speed: 6, size: 0.5, life: 1.2, gravity: 0, up: 0.5 });
    this.vfx.ring(this.position, { color: '#ffffff', radius: 6, duration: 0.8 });
    if (this.id === 'forest_shrine') {
      unlockAbility('bolt');
      bus.emit('notify', { text: 'The shrine’s light fills you. Right-click to cast Arcane Bolt!', kind: 'level' });
    } else bus.emit('notify', { text: `${this.def.name} awakened`, kind: 'quest' });
  }

  update(time: number, dt: number): void {
    this.model.update(this.active, time, dt);
  }
}

// ---------------------------------------------------------------------------- Door / gate
export class DoorEntity extends BaseInteractable {
  readonly kind = 'door' as const;
  model: DoorModel;
  private openT = 0;
  private colliderTag: string;
  private hintCooldown = 0;

  constructor(readonly def: DoorDef, scene: THREE.Scene, private physics: Physics, private vfx: VfxApi) {
    super(def.id);
    this.range = def.width * 0.5 + 2.5;
    this.position.set(def.pos[0], physics.terrainHeight(def.pos[0], def.pos[1]), def.pos[1]);
    this.model = createDoorModel(def.style, def.width);
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = def.yaw;
    scene.add(this.model.root);
    this.colliderTag = `door_${def.id}`;
    if (this.isOpen) this.openT = 1;
    else this.physics.addBox(this.position.x, this.position.z, def.width / 2 + 1, 0.8, -def.yaw, this.position.y - 5, this.position.y + 12, { tag: this.colliderTag, blocksCamera: false });
  }

  get isOpen(): boolean {
    return hasFlag(this.def.openFlag);
  }

  prompt(): string | null {
    if (this.isOpen) return null;
    if (this.def.id === 'castle_gate' && itemCount('crystal_sigil') > 0 && itemCount('swamp_sigil') > 0) return 'Place the sigils';
    return `Examine ${this.def.name}`;
  }

  interact(): void {
    if (this.isOpen) return;
    if (this.def.id === 'castle_gate' && itemCount('crystal_sigil') > 0 && itemCount('swamp_sigil') > 0) {
      removeItem('crystal_sigil');
      removeItem('swamp_sigil');
      setFlag(this.def.openFlag);
      bus.emit('notify', { text: 'The sigils blaze with light. The castle gate opens!', kind: 'quest' });
      return;
    }
    bus.emit('notify', { text: this.def.lockedHint, kind: 'info' });
  }

  update(time: number, dt: number, playerPos: THREE.Vector3): void {
    const open = this.isOpen;
    if (open && this.openT === 0) {
      // Just opened
      this.physics.removeByTag(this.colliderTag);
      this.vfx.burst(this.position.clone().setY(this.position.y + 2), { color: this.def.style === 'fog_barrier' ? '#ffd84d' : '#c79bff', count: 80, speed: 8, size: 0.6, life: 1.2, gravity: 1 });
      this.openT = 0.001;
    }
    if (open) this.openT = Math.min(1, this.openT + dt * 0.6);
    this.model.update(this.openT, time, dt);
    // Show a hint when the player bumps into a locked gate
    this.hintCooldown -= dt;
    if (!open && this.hintCooldown <= 0 && playerPos.distanceTo(this.position) < this.def.width * 0.5 + 1.5) {
      this.hintCooldown = 8;
      bus.emit('notify', { text: this.def.lockedHint, kind: 'info' });
    }
  }
}

// ---------------------------------------------------------------------------- Pickup
export class PickupEntity extends BaseInteractable {
  readonly kind = 'pickup' as const;
  model: THREE.Object3D;
  range = 1.8;

  constructor(readonly def: PickupDef, private scene: THREE.Scene, physics: Physics, private vfx: VfxApi) {
    super(def.id);
    this.position.set(def.pos[0], physics.groundHeight(def.pos[0], def.pos[1], 999), def.pos[1]);
    this.model = createPickupModel(def.itemId);
    this.model.position.copy(this.position);
    scene.add(this.model);
    this.model.visible = !this.taken;
  }

  get taken(): boolean {
    return hasFlag(`pickup_${this.id}`);
  }

  prompt(): string | null {
    return this.taken ? null : `Pick up ${ITEMS[this.def.itemId]?.name ?? 'item'}`;
  }

  interact(): void {
    if (this.taken) return;
    setFlag(`pickup_${this.id}`);
    addItem(this.def.itemId, this.def.qty);
    this.model.visible = false;
    this.vfx.burst(this.position.clone().setY(this.position.y + 0.6), { color: ITEMS[this.def.itemId]?.color ?? '#fff', count: 20, speed: 3, size: 0.3, life: 0.6, gravity: 1 });
  }

  update(time: number, dt: number, playerPos: THREE.Vector3): void {
    if (this.taken) {
      this.model.visible = false;
      return;
    }
    this.model.visible = true;
    this.model.rotation.y = time * 1.5;
    this.model.position.y = this.position.y + Math.sin(time * 2 + this.position.x) * 0.12;
    if (Math.random() < dt * 2) this.vfx.sparkle(this.position.clone().setY(this.position.y + 0.3), ITEMS[this.def.itemId]?.color);
    // Auto-collect when walking over it
    if (playerPos.distanceTo(this.position) < 1.2) this.interact();
    void this.scene;
  }
}

export type WorldInteractable = NpcEntity | ChestEntity | SwitchEntity | DoorEntity | PickupEntity;

/** Silence unused import warnings when tree-shaking. */
export const _stateRef = state;
