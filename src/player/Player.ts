import * as THREE from 'three';
import type { Input } from '../core/Input';
import type { Physics } from '../world/Physics';
import type { Combat, PlayerTarget } from '../combat/Combat';
import type { VfxApi } from '../vfx/VfxApi';
import type { CameraRig } from './CameraRig';
import type { CharacterAction, CharacterModel } from '../assets/models/types';
import type { Damageable, DamageSource } from '../core/types';
import { createPlayerModel } from '../assets/models/player';
import { bus } from '../core/EventBus';
import { state } from '../game/GameState';
import { ABILITIES, derivedStats, hasAbility, itemCount, useItem, setFlag } from '../game/Progression';
import { angleDiff, damp } from '../core/noise';

const GRAVITY = 26;
const WALK = 6.2;
const SPRINT = 9.6;
const JUMP_V = 9.2;
const DODGE_TIME = 0.42;
const DODGE_SPEED = 15;
const DODGE_COOLDOWN = 0.75;
const IFRAME_TIME = 0.34;
const HEAVY_CHARGE = 0.32; // hold time before a click becomes a charge
const HEAVY_MAX = 1.1;

interface AttackDef {
  action: CharacterAction;
  duration: number;
  /** Normalised hit window start/end. */
  hitStart: number;
  hitEnd: number;
  damageMul: number;
  arc: number;
  reachAdd: number;
  knockback: number;
  /** Forward lunge distance. */
  lunge: number;
  source: DamageSource;
}

const COMBO: AttackDef[] = [
  { action: 'attack1', duration: 0.42, hitStart: 0.28, hitEnd: 0.55, damageMul: 1, arc: Math.PI * 0.75, reachAdd: 0, knockback: 3, lunge: 1.0, source: 'melee' },
  { action: 'attack2', duration: 0.42, hitStart: 0.28, hitEnd: 0.55, damageMul: 1.1, arc: Math.PI * 0.75, reachAdd: 0, knockback: 3, lunge: 1.0, source: 'melee' },
  { action: 'attack3', duration: 0.62, hitStart: 0.35, hitEnd: 0.6, damageMul: 1.7, arc: Math.PI * 1.1, reachAdd: 0.4, knockback: 9, lunge: 1.8, source: 'melee' },
];

/**
 * The player character: movement, combat, abilities, status effects and health.
 * Reads actions from Input only, so other input sources (touch) plug in transparently.
 */
export class Player implements PlayerTarget {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly radius = 0.45;
  readonly height = 1.8;
  yaw = Math.PI;
  model: CharacterModel;
  grounded = true;
  alive = true;

  /** Cooldowns remaining in seconds, keyed by ability id + 'dodge'. */
  readonly cooldowns: Record<string, number> = { dodge: 0, bolt: 0, whirlwind: 0, nova: 0, bloom: 0, potion: 0 };

  private action: CharacterAction = 'idle';
  private actionTime = 0;
  private actionDuration = 1;
  private comboIndex = -1;
  private comboQueued = false;
  private hitThisSwing = new Set<Damageable>();
  private attackHeldTime = 0;
  private charging = false;
  private chargeLevel = 0;
  private iframes = 0;
  private dodgeDir = new THREE.Vector3();
  private hurtTimer = 0;
  private deadTimer = 0;
  private whirlTick = 0;
  private bloomTime = 0;
  private poisonTime = 0;
  private poisonDps = 0;
  private slowTime = 0;
  private slowMul = 1;
  private footstepT = 0;
  private fallStartY = 0;
  private time = 0;
  private prevPos = new THREE.Vector3();
  private knock = new THREE.Vector3();
  private hitList: Damageable[] = [];
  private tmp = new THREE.Vector3();
  private lockTarget: Damageable | null = null;
  /** Set by Game; called for hit-stop on strong hits. */
  onHitStop: (seconds: number) => void = () => {};

  constructor(
    private scene: THREE.Scene,
    private input: Input,
    private physics: Physics,
    private combat: Combat,
    private vfx: VfxApi,
    private cam: CameraRig,
  ) {
    this.model = createPlayerModel();
    scene.add(this.model.root);
    this.refreshEquipment();
    bus.on('item:equipped', () => this.refreshEquipment());
  }

  get invulnerable(): boolean {
    return this.iframes > 0 || !this.alive;
  }

  get isCharging(): boolean {
    return this.charging;
  }
  get charge(): number {
    return this.chargeLevel;
  }
  get currentLockTarget(): Damageable | null {
    return this.lockTarget;
  }

  refreshEquipment(): void {
    this.model.setWeapon(state.data.player.equipment.weapon);
    this.model.setArmor?.(state.data.player.equipment.armor);
  }

  /** Place the player (used on load / respawn). */
  teleport(x: number, z: number, yaw = this.yaw, y?: number): void {
    // Land on the terrain (or a low platform such as a bridge), never on top of walls, roofs or pillars.
    this.position.set(x, y ?? this.physics.groundHeight(x, z, this.physics.terrainHeight(x, z) + 0.5, this.radius), z);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.prevPos.copy(this.position);
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = yaw;
    this.cam.snapTo(this.position, yaw + Math.PI);
  }

  revive(): void {
    const s = derivedStats();
    state.data.player.hp = s.maxHp;
    state.data.player.mp = s.maxMp;
    this.alive = true;
    this.setAction('idle', 1);
    this.poisonTime = this.slowTime = 0;
    this.iframes = 1.5;
  }

  // ------------------------------------------------------------------ damage

  receiveDamage(amount: number, source: string, knockback?: THREE.Vector3): number {
    if (!this.alive || this.iframes > 0) return 0;
    const s = derivedStats();
    const dmg = Math.max(1, Math.round(amount * (100 / (100 + s.defense * 10))));
    const p = state.data.player;
    p.hp = Math.max(0, p.hp - dmg);
    bus.emit('player:damaged', { amount: dmg, source });
    this.model.flash?.();
    this.cam.shake(Math.min(1, 0.25 + dmg / 40));
    this.vfx.hitSpark(this.tmp.copy(this.position).setY(this.position.y + 1.1), '#ff5555');
    if (knockback) this.knock.add(knockback);
    if (p.hp <= 0) {
      this.die();
    } else if (dmg >= 12 && this.action !== 'dodge' && !this.isBusyWithAbility()) {
      this.charging = false;
      this.setAction('hurt', 0.3);
      this.iframes = Math.max(this.iframes, 0.3);
    } else {
      this.iframes = Math.max(this.iframes, 0.15);
    }
    return dmg;
  }

  applyStatus(kind: 'poison' | 'slow' | 'freeze', duration: number, strength = 1): void {
    if (!this.alive) return;
    if (kind === 'poison') {
      this.poisonTime = Math.max(this.poisonTime, duration);
      this.poisonDps = Math.max(this.poisonDps, 4 * strength);
    } else {
      this.slowTime = Math.max(this.slowTime, duration);
      this.slowMul = kind === 'freeze' ? 0.2 : 0.55;
    }
  }

  get poisoned(): boolean {
    return this.poisonTime > 0;
  }
  get slowed(): boolean {
    return this.slowTime > 0;
  }

  private die(): void {
    this.alive = false;
    this.charging = false;
    this.setAction('dead', 1.2);
    this.deadTimer = 0;
    bus.emit('player:died', {});
  }

  private isBusyWithAbility(): boolean {
    return this.action === 'whirlwind' || this.action === 'heavy';
  }

  private setAction(a: CharacterAction, duration: number): void {
    this.action = a;
    this.actionTime = 0;
    this.actionDuration = duration;
  }

  // ------------------------------------------------------------------ update

  update(dt: number): void {
    this.time += dt;
    const s = derivedStats();
    const p = state.data.player;
    for (const k in this.cooldowns) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    this.iframes = Math.max(0, this.iframes - dt);
    this.actionTime += dt;
    this.prevPos.copy(this.position);

    if (!this.alive) {
      this.deadTimer += dt;
      this.applyGravityAndCollide(dt, 0, 0);
      this.animate(dt);
      return;
    }

    // Regeneration and status effects
    p.mp = Math.min(s.maxMp, p.mp + s.mpRegen * dt);
    if (this.poisonTime <= 0) p.hp = Math.min(s.maxHp, p.hp + s.hpRegen * dt * (this.inCombatRecently() ? 0.3 : 1));
    if (this.poisonTime > 0) {
      this.poisonTime -= dt;
      p.hp -= this.poisonDps * dt;
      if (Math.random() < dt * 6) this.vfx.burst(this.tmp.copy(this.position).setY(this.position.y + 1.2), { color: '#8dff4d', count: 2, speed: 1, size: 0.25, life: 0.6, gravity: -1 });
      if (p.hp <= 0) {
        p.hp = 0;
        this.die();
        return;
      }
    }
    if (this.slowTime > 0) this.slowTime -= dt;
    if (this.bloomTime > 0) {
      this.bloomTime -= dt;
      p.hp = Math.min(s.maxHp, p.hp + (8 + s.maxHp * 0.03) * dt);
      if (Math.random() < dt * 8) this.vfx.heal(this.position);
    }

    // Water: deep swamp water poisons and slows
    const water = this.physics.waterLevel(this.position.x, this.position.z);
    const depth = water - this.position.y;
    let waterMul = 1;
    if (depth > 0.05) waterMul = depth > 0.7 ? 0.55 : 0.8;
    if (depth > 0.7 && this.physics.terrainHeight(this.position.x, this.position.z) < water - 0.7 && waterLevelIsSwamp(this.position.x)) {
      this.applyStatus('poison', 1.5, 1.5);
    }

    this.handleInput(dt, s);

    // Movement
    const busy = this.isActionLocked();
    const move = this.input.move;
    let wishX = 0;
    let wishZ = 0;
    const fwd = this.cam.forward(this.tmp);
    // right vector = (−fwd.z, 0, fwd.x)
    wishX = fwd.x * move.y - fwd.z * move.x;
    wishZ = fwd.z * move.y + fwd.x * move.x;
    const wishLen = Math.hypot(wishX, wishZ);
    const sprinting = this.input.isDown('sprint') && wishLen > 0.1 && !this.charging;
    let speed = (sprinting ? SPRINT : WALK) * (this.slowTime > 0 ? this.slowMul : 1) * waterMul;
    if (this.charging) speed *= 0.35;

    let vx = 0;
    let vz = 0;
    if (this.action === 'dodge') {
      const k = 1 - this.actionTime / this.actionDuration;
      vx = this.dodgeDir.x * DODGE_SPEED * (0.4 + k * 0.8);
      vz = this.dodgeDir.z * DODGE_SPEED * (0.4 + k * 0.8);
    } else if (this.action === 'whirlwind') {
      vx = wishX * WALK * 0.55;
      vz = wishZ * WALK * 0.55;
    } else if (!busy) {
      vx = wishX * speed;
      vz = wishZ * speed;
      if (wishLen > 0.1) {
        const targetYaw = Math.atan2(wishX, wishZ);
        this.yaw += angleDiff(this.yaw, targetYaw) * damp(this.charging ? 6 : 14, dt);
      }
    } else if (this.isAttacking()) {
      // Lunge forward early in the swing
      const def = COMBO[Math.max(0, this.comboIndex)];
      const t = this.actionTime / this.actionDuration;
      if (t < 0.45) {
        const l = (def?.lunge ?? 1) / (this.actionDuration * 0.45);
        vx = Math.sin(this.yaw) * l;
        vz = Math.cos(this.yaw) * l;
      }
    }
    // Smooth horizontal velocity for responsiveness without snapping
    const accel = this.grounded ? 18 : 5;
    this.velocity.x += (vx - this.velocity.x) * damp(accel, dt);
    this.velocity.z += (vz - this.velocity.z) * damp(accel, dt);
    if (this.action === 'dodge') {
      this.velocity.x = vx;
      this.velocity.z = vz;
    }

    this.applyGravityAndCollide(dt, this.velocity.x, this.velocity.z);

    // Footsteps
    const hs = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.grounded && hs > 1) {
      this.footstepT += dt * hs * 0.32;
      if (this.footstepT > 1) {
        this.footstepT = 0;
        const surface = depth > 0.05 ? 'water' : this.position.y > this.physics.terrainHeight(this.position.x, this.position.z) + 0.2 ? 'wood' : 'grass';
        bus.emit('player:footstep', { surface });
      }
    }

    // Action end
    if (this.actionTime >= this.actionDuration && this.action !== 'idle' && this.action !== 'move') {
      if (this.isAttacking() && this.comboQueued && this.comboIndex < COMBO.length - 1) {
        this.startCombo(this.comboIndex + 1, s);
      } else {
        this.comboIndex = -1;
        this.comboQueued = false;
        this.setAction('idle', 1);
      }
    }

    this.updateAttackHits(s);
    this.updateWhirlwind(dt, s);
    this.animate(dt);
  }

  private lastHitTime = -10;
  private inCombatRecently(): boolean {
    return this.time - this.lastHitTime < 5;
  }

  private isAttacking(): boolean {
    return this.action === 'attack1' || this.action === 'attack2' || this.action === 'attack3';
  }

  private isActionLocked(): boolean {
    return this.isAttacking() || this.action === 'heavy' || this.action === 'cast' || this.action === 'hurt' || this.action === 'dodge';
  }

  private applyGravityAndCollide(dt: number, vx: number, vz: number): void {
    this.velocity.y -= GRAVITY * dt;
    this.knock.multiplyScalar(Math.exp(-dt * 8));
    this.position.x += (vx + this.knock.x) * dt;
    this.position.z += (vz + this.knock.z) * dt;
    this.position.y += this.velocity.y * dt;
    this.physics.resolve(this.position, this.prevPos, this.radius, this.height);
    const ground = this.physics.groundHeight(this.position.x, this.position.z, Math.max(this.position.y, this.prevPos.y), this.radius);
    const wasGrounded = this.grounded;
    if (this.position.y <= ground) {
      this.position.y = ground;
      if (!wasGrounded) {
        bus.emit('player:land', {});
        const fall = this.fallStartY - ground;
        if (fall > 2.5) this.vfx.burst(this.tmp.copy(this.position).setY(ground + 0.1), { color: '#d9c9a3', count: 10, speed: 3, size: 0.4, life: 0.5, gravity: 2, up: 0.8 });
      }
      this.velocity.y = 0;
      this.grounded = true;
    } else if (this.position.y > ground + 0.25 || this.velocity.y > 0) {
      if (wasGrounded) this.fallStartY = this.position.y;
      this.grounded = false;
    } else {
      // snap down small steps / slopes
      this.position.y = ground;
      this.velocity.y = 0;
      this.grounded = true;
    }
    // Safety: never fall below the world
    if (this.position.y < -30) {
      this.position.copy(this.prevPos);
      this.position.y = this.physics.terrainHeight(this.position.x, this.position.z) + 1;
    }
  }

  private handleInput(dt: number, s: ReturnType<typeof derivedStats>): void {
    const inp = this.input;
    const p = state.data.player;

    // Lock-on toggle
    if (inp.wasPressed('lockOn')) {
      this.lockTarget = this.lockTarget ? null : this.combat.nearestTarget(this.position, this.cam.yaw + Math.PI, 25, Math.PI / 2.2);
    }
    if (this.lockTarget && (!this.lockTarget.alive || this.lockTarget.position.distanceTo(this.position) > 32)) this.lockTarget = null;
    this.cam.lockTarget = this.lockTarget ? this.lockTarget.position : null;

    // Jump
    if (inp.wasPressed('jump') && this.grounded && !this.isActionLocked()) {
      this.velocity.y = JUMP_V;
      this.grounded = false;
      this.fallStartY = this.position.y;
      bus.emit('player:jump', {});
    }

    // Dodge
    if (inp.wasPressed('dodge') && this.cooldowns.dodge <= 0 && this.action !== 'dead' && this.action !== 'whirlwind') {
      const fwd = this.cam.forward(this.tmp);
      let dx = fwd.x * inp.move.y - fwd.z * inp.move.x;
      let dz = fwd.z * inp.move.y + fwd.x * inp.move.x;
      if (Math.hypot(dx, dz) < 0.1) {
        dx = Math.sin(this.yaw);
        dz = Math.cos(this.yaw);
      }
      const l = Math.hypot(dx, dz);
      this.dodgeDir.set(dx / l, 0, dz / l);
      this.yaw = Math.atan2(dx, dz);
      this.charging = false;
      this.comboIndex = -1;
      this.comboQueued = false;
      this.setAction('dodge', DODGE_TIME);
      this.iframes = IFRAME_TIME;
      this.cooldowns.dodge = DODGE_COOLDOWN;
      bus.emit('player:dodge', {});
      this.vfx.burst(this.tmp.copy(this.position).setY(this.position.y + 0.2), { color: '#e8dcc0', count: 8, speed: 2, size: 0.35, life: 0.4, gravity: 1, up: 0.6 });
    }

    // Melee: tap = combo, hold = charged heavy
    if (inp.isDown('attack')) this.attackHeldTime += dt;
    if (inp.wasPressed('attack')) {
      this.attackHeldTime = 0;
      if (this.isAttacking()) {
        if (this.actionTime / this.actionDuration > 0.35) this.comboQueued = true;
      } else if (!this.isActionLocked() && this.action !== 'whirlwind') {
        this.startCombo(0, s);
      }
    }
    if (inp.isDown('attack') && this.attackHeldTime > HEAVY_CHARGE && !this.charging && !this.isActionLocked() && this.action !== 'whirlwind' && this.grounded) {
      this.charging = true;
      this.chargeLevel = 0;
      this.setAction('charge', 10);
    }
    // A held press that began during the first swing turns into a charge when the swing ends.
    if (this.charging) {
      this.chargeLevel = Math.min(1, this.chargeLevel + dt / HEAVY_MAX);
      if (Math.random() < dt * 20) this.vfx.trail(this.tmp.copy(this.position).setY(this.position.y + 1.2 + Math.random()), this.chargeLevel >= 1 ? '#ffd84d' : '#9fd3ff', 0.3);
      this.faceAim();
      if (!inp.isDown('attack')) this.releaseHeavy(s);
    }

    // Spells / abilities
    if ((inp.wasPressed('cast') || inp.wasPressed('ability1')) && !this.charging) this.tryAbility('bolt', s);
    if (inp.wasPressed('ability2')) this.tryAbility('whirlwind', s);
    if (inp.wasPressed('ability3')) this.tryAbility('nova', s);
    if (inp.wasPressed('ability4')) this.tryAbility('bloom', s);

    // Quick potions
    if (inp.wasPressed('potionHealth') && this.cooldowns.potion <= 0) {
      const id = itemCount('health_potion') > 0 ? 'health_potion' : itemCount('greater_health_potion') > 0 ? 'greater_health_potion' : null;
      if (id && useItem(id)) {
        this.cooldowns.potion = 1;
        this.vfx.heal(this.position);
      } else if (!id) bus.emit('notify', { text: 'No healing potions!', kind: 'warning' });
    }
    if (inp.wasPressed('potionMana') && this.cooldowns.potion <= 0) {
      if (itemCount('mana_potion') > 0) {
        if (useItem('mana_potion')) this.cooldowns.potion = 1;
      } else bus.emit('notify', { text: 'No mana potions!', kind: 'warning' });
    }
    void p;
  }

  /** Face the soft-lock target or camera forward when attacking. */
  private faceAim(): void {
    const t = this.lockTarget ?? this.combat.nearestTarget(this.position, this.yaw, 6, Math.PI / 2);
    if (t) {
      this.yaw = Math.atan2(t.position.x - this.position.x, t.position.z - this.position.z);
    } else if (this.input.move.x !== 0 || this.input.move.y !== 0) {
      const fwd = this.cam.forward(this.tmp);
      const mx = this.input.move.x;
      const my = this.input.move.y;
      this.yaw = Math.atan2(fwd.x * my - fwd.z * mx, fwd.z * my + fwd.x * mx);
    }
  }

  private startCombo(index: number, s: ReturnType<typeof derivedStats>): void {
    const def = COMBO[index];
    this.comboIndex = index;
    this.comboQueued = false;
    this.hitThisSwing.clear();
    this.faceAim();
    this.setAction(def.action, def.duration / s.attackSpeed);
    bus.emit('player:attack', { kind: index === 2 ? 'combo3' : 'light' });
    const weaponColor = weaponTrailColor(state.data.player.equipment.weapon);
    this.vfx.slashArc(this.position, this.yaw, { color: weaponColor, radius: s.reach + def.reachAdd, arc: def.arc, duration: 0.22, reverse: index === 1, tilt: index === 2 ? 0.1 : 0.5 });
  }

  private releaseHeavy(s: ReturnType<typeof derivedStats>): void {
    this.charging = false;
    const lvl = this.chargeLevel;
    this.comboIndex = -1;
    this.hitThisSwing.clear();
    this.setAction('heavy', 0.55 / s.attackSpeed);
    bus.emit('player:attack', { kind: 'heavy' });
    // Heavy smash: immediate area hit in front
    const reach = s.reach + 0.8 + lvl;
    const center = this.tmp.set(this.position.x + Math.sin(this.yaw) * reach * 0.6, this.position.y, this.position.z + Math.cos(this.yaw) * reach * 0.6);
    this.vfx.ring(center, { color: lvl >= 1 ? '#ffd84d' : '#9fd3ff', radius: 2.5 + lvl * 1.5, duration: 0.45 });
    this.vfx.burst(center.clone().setY(center.y + 0.3), { color: '#e8d6a8', count: 20, speed: 6, size: 0.45, life: 0.6, gravity: 8, up: 0.8 });
    this.cam.shake(0.4 + lvl * 0.4);
    const targets = this.combat.queryRadius(center, 2.5 + lvl * 1.5, this.hitList);
    for (const t of targets) this.dealDamage(t, s.damage * (1.8 + lvl * 1.4), 10 + lvl * 6, 'heavy');
    if (targets.length) this.onHitStop(0.08);
  }

  private updateAttackHits(s: ReturnType<typeof derivedStats>): void {
    if (!this.isAttacking() || this.comboIndex < 0) return;
    const def = COMBO[this.comboIndex];
    const t = this.actionTime / this.actionDuration;
    if (t < def.hitStart || t > def.hitEnd) return;
    const targets = this.combat.queryArc(this.position, this.yaw, s.reach + def.reachAdd, def.arc, this.hitList);
    let any = false;
    for (const tg of targets) {
      if (this.hitThisSwing.has(tg)) continue;
      this.hitThisSwing.add(tg);
      this.dealDamage(tg, s.damage * def.damageMul, def.knockback, def.source);
      any = true;
    }
    if (any) {
      this.onHitStop(this.comboIndex === 2 ? 0.07 : 0.035);
      this.cam.shake(this.comboIndex === 2 ? 0.35 : 0.15);
    }
  }

  private dealDamage(t: Damageable, base: number, knock: number, source: DamageSource): void {
    const crit = Math.random() < 0.1;
    const dmg = Math.round(base * (0.9 + Math.random() * 0.2) * (crit ? 1.5 : 1));
    const dir = this.tmp.set(t.position.x - this.position.x, 0, t.position.z - this.position.z);
    if (dir.lengthSq() < 1e-4) dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    dir.normalize().multiplyScalar(knock);
    t.takeDamage(dmg, dir, source);
    this.lastHitTime = this.time;
    const hp = t.position.clone();
    hp.y += t.height * 0.6;
    this.vfx.hitSpark(hp, crit ? '#ffd84d' : '#fff4c2', crit);
  }

  private tryAbility(id: string, s: ReturnType<typeof derivedStats>): void {
    const a = ABILITIES[id];
    const p = state.data.player;
    if (!hasAbility(id)) {
      if (id === 'bolt') bus.emit('notify', { text: 'You have not learned any magic yet. Find the Shrine of First Light.', kind: 'warning' });
      return;
    }
    if (this.cooldowns[id] > 0 || this.action === 'dead' || this.action === 'dodge' || this.action === 'whirlwind') return;
    if (p.mp < a.mana) {
      bus.emit('notify', { text: 'Not enough mana.', kind: 'warning' });
      bus.emit('ui:sfx', { name: 'error' });
      return;
    }
    p.mp -= a.mana;
    this.cooldowns[id] = a.cooldown;
    this.charging = false;
    bus.emit('player:cast', { spell: id });
    const chest = this.tmp.copy(this.position);
    chest.y += 1.3;
    switch (id) {
      case 'bolt': {
        const target = this.lockTarget ?? this.combat.nearestTarget(this.position, this.cam.yaw + Math.PI, 30, Math.PI / 4);
        if (target) this.yaw = Math.atan2(target.position.x - this.position.x, target.position.z - this.position.z);
        else this.yaw = this.cam.yaw + Math.PI;
        const dir = new THREE.Vector3(Math.sin(this.yaw), 0.02, Math.cos(this.yaw));
        // Aim slightly upward with camera pitch when no target
        const start = chest.clone().addScaledVector(dir, 0.8);
        this.combat.spawnProjectile({ owner: 'player', position: start, velocity: dir.multiplyScalar(24), damage: 14 * s.spellPower + s.damage * 0.3, radius: 0.45, color: '#7ab8ff', size: 0.28, life: 2.2, homing: target, homingStrength: 5, source: 'spell' });
        this.setAction('cast', 0.3);
        break;
      }
      case 'whirlwind': {
        this.setAction('whirlwind', 1.1);
        this.whirlTick = 0;
        break;
      }
      case 'nova': {
        this.setAction('cast', 0.45);
        this.vfx.ring(this.position, { color: '#c79bff', radius: 9, duration: 0.6 });
        this.vfx.burst(chest, { color: '#c79bff', count: 60, speed: 12, size: 0.45, life: 0.7, gravity: 2 });
        this.cam.shake(0.5);
        for (const t of this.combat.queryRadius(this.position, 9, this.hitList)) {
          this.dealDamage(t, 22 * s.spellPower + s.damage * 0.8, 8, 'nova');
          (t as any).freeze?.(2.5);
        }
        this.checkCrystalBarrier();
        break;
      }
      case 'bloom': {
        this.setAction('cast', 0.45);
        this.bloomTime = 6;
        this.vfx.ring(this.position, { color: '#ff9ad5', radius: 3, duration: 0.8 });
        this.vfx.heal(this.position);
        break;
      }
    }
  }

  /** Crystal Nova shatters nearby crystal barriers (revisit mechanic). */
  private checkCrystalBarrier(): void {
    const bx = -66;
    const bz = 212;
    if (Math.hypot(this.position.x - bx, this.position.z - bz) < 12) setFlag('barrier_forest_broken');
    bus.emit('player:cast', { spell: 'nova_shatter_check' });
  }

  private updateWhirlwind(dt: number, s: ReturnType<typeof derivedStats>): void {
    if (this.action !== 'whirlwind') return;
    this.yaw += dt * 16;
    this.whirlTick -= dt;
    if (this.whirlTick <= 0) {
      this.whirlTick = 0.22;
      this.vfx.slashArc(this.position, this.yaw, { color: '#a0ff9a', radius: 3.4, arc: Math.PI * 2, duration: 0.2, tilt: 0 });
      for (const t of this.combat.queryRadius(this.position, 3.6, this.hitList)) this.dealDamage(t, s.damage * 0.75, 4, 'whirlwind');
    }
  }

  private animate(dt: number): void {
    const hs = Math.hypot(this.velocity.x, this.velocity.z);
    let action = this.action;
    if (action === 'idle' || action === 'move') {
      action = !this.grounded ? (this.velocity.y > 0 ? 'jump' : 'fall') : hs > 0.5 ? 'move' : 'idle';
      this.action = action === 'move' || action === 'idle' ? action : this.action;
    }
    const t = action === 'charge' ? this.chargeLevel : action === 'idle' || action === 'move' || action === 'jump' || action === 'fall' ? (this.time % 1) : Math.min(1, this.actionTime / this.actionDuration);
    this.model.update({ action, actionT: t, speed: Math.min(1, hs / SPRINT), time: this.time, grounded: this.grounded, vy: this.velocity.y }, dt);
    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = this.yaw;
    // Blink while invulnerable after respawn
    this.model.root.visible = !(this.iframes > 0.4 && Math.floor(this.time * 20) % 2 === 0 && this.action !== 'dodge');
  }

  get deathTime(): number {
    return this.alive ? 0 : this.deadTimer;
  }
}

function waterLevelIsSwamp(x: number): boolean {
  return x < -150;
}

function weaponTrailColor(id: string): string {
  switch (id) {
    case 'crystal_blade':
      return '#8fd3ff';
    case 'sunfire_blade':
      return '#ffb347';
    case 'briar_cleaver':
      return '#9cff6b';
    default:
      return '#e8f4ff';
  }
}
