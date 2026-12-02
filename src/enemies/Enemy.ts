import * as THREE from 'three';
import { bus } from '../core/EventBus';
import type { Damageable, DamageSource, RegionId } from '../core/types';
import type { EnemyType } from '../world/WorldData';
import type { AttackDef, EnemyConfig } from './EnemyConfig';
import type { EnemyContext } from './EnemyTypes';
import type { Hazards } from './Hazards';
import { setTint, stepRig, type Rig } from './models/shared';

/** Services the EnemyManager offers to every enemy. */
export interface EnemyHost {
  ctx: EnemyContext;
  hazards: Hazards;
  /** Awake enemies this frame (for separation). */
  awake: Enemy[];
  /** Number of regular enemies currently attacking (limits simultaneous attackers). */
  attackSlots: number;
  lungeLock: number;
  spawnSummon(type: EnemyType, x: number, z: number, region: RegionId, variant?: string, summoned?: boolean): Enemy | null;
  alertAllies(e: Enemy): void;
}

export type EState = 'idle' | 'notice' | 'chase' | 'return' | 'windup' | 'active' | 'recover' | 'hurt' | 'dead' | 'submerge';

export interface EnemyOpts {
  variant?: string;
  scale?: number;
  hp?: number;
  summoned?: boolean;
  group?: string;
  index?: number;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _prev = new THREE.Vector3();
const GRAVITY = 24;

// ---- shared alert + hp bar sprites -------------------------------------------------
let alertMat: THREE.SpriteMaterial | null = null;
function getAlertMat(): THREE.SpriteMaterial {
  if (!alertMat) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.font = 'bold 54px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = '#3a1000';
    g.strokeText('!', 32, 34);
    g.fillStyle = '#ffd23a';
    g.fillText('!', 32, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    alertMat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  }
  return alertMat;
}
const barMats = {
  bg: new THREE.SpriteMaterial({ color: '#150a10', transparent: true, opacity: 0.75, depthTest: false }),
  g: new THREE.SpriteMaterial({ color: '#58e05a', depthTest: false, transparent: true }),
  y: new THREE.SpriteMaterial({ color: '#f0d34a', depthTest: false, transparent: true }),
  r: new THREE.SpriteMaterial({ color: '#f0504a', depthTest: false, transparent: true }),
};

/** Base enemy: data-driven state machine, damage handling, animation, health bar. */
export class Enemy implements Damageable {
  readonly id: string;
  readonly position = new THREE.Vector3();
  radius: number;
  height: number;
  alive = true;
  hp: number;
  maxHp: number;
  readonly obj = new THREE.Group();
  readonly type: EnemyType;
  readonly region: RegionId;
  isBoss = false;
  removed = false;
  summoned: boolean;
  group: string;
  index: number;
  state: EState = 'idle';
  stateT = 0;
  anim = 'idle';
  yaw = 0;
  moveAmt = 0;
  awakeFlag = true;
  attacks: AttackDef[];
  protected spawn = new THREE.Vector3();
  protected kb = new THREE.Vector3();
  protected t = Math.random() * 10;
  protected cds: number[];
  protected cur: AttackDef | null = null;
  protected hitDone = false;
  protected dashDir = new THREE.Vector3();
  protected lockTarget = new THREE.Vector3();
  protected locked = false;
  protected flashT = 0;
  protected frozenT = 0;
  protected hurtImmune = 0;
  protected barT = 0;
  protected alertT = 0;
  protected wanderT = 0;
  protected wanderDir = new THREE.Vector3();
  protected wanderMove = false;
  protected deathDur = 0.9;
  protected teles: { h: { cancel(): void }; end: number }[] = [];
  protected vy = 0;
  protected airborne = false;
  protected vx = 0;
  protected vz = 0;
  protected hidden = false;
  protected targetable = true;
  protected baseScale: number;
  protected alertSprite: THREE.Sprite | null = null;
  protected barBg: THREE.Sprite | null = null;
  protected barFill: THREE.Sprite | null = null;
  protected barFillKind = '';
  protected ctx: EnemyContext;
  protected hurtDur = 0.38;
  protected hurtAnim = 'hurt';
  protected flyRate = 4;
  protected yOffset = 0;

  constructor(protected host: EnemyHost, readonly cfg: EnemyConfig, id: string, region: RegionId, x: number, z: number, readonly rig: Rig, opts: EnemyOpts = {}) {
    this.id = id;
    this.type = cfg.type;
    this.region = region;
    this.ctx = host.ctx;
    this.baseScale = (opts.scale ?? 1) * cfg.scale;
    this.radius = cfg.radius * (opts.scale ?? 1);
    this.height = cfg.height * (opts.scale ?? 1);
    this.maxHp = this.hp = opts.hp ?? cfg.hp;
    this.summoned = !!opts.summoned;
    this.group = opts.group ?? '';
    this.index = opts.index ?? 0;
    this.attacks = cfg.attacks;
    this.cds = cfg.attacks.map(() => 0);
    this.yaw = Math.random() * Math.PI * 2;
    this.position.set(x, this.ctx.physics.groundHeight(x, z, 999, this.radius) + (cfg.flying ? cfg.hover ?? 2 : 0), z);
    this.spawn.copy(this.position);
    rig.root.scale.setScalar(this.baseScale);
    this.obj.add(rig.root);
    this.obj.position.copy(this.position);
    this.obj.rotation.y = this.yaw;
    this.ctx.scene.add(this.obj);
    this.ctx.combat.register(this);
    this.wanderT = Math.random() * 3;
  }

  // ------------------------------------------------------------------ helpers

  protected get player() {
    return this.ctx.player;
  }

  protected dist2P(): number {
    const p = this.player.position;
    return Math.hypot(p.x - this.position.x, p.z - this.position.z);
  }

  protected faceToward(x: number, z: number, rate: number, dt: number): void {
    const target = Math.atan2(x - this.position.x, z - this.position.z);
    let d = target - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const step = rate * dt;
    this.yaw += Math.abs(d) < step ? d : Math.sign(d) * step;
  }

  protected facePlayer(rate: number, dt: number): void {
    const p = this.player.position;
    this.faceToward(p.x, p.z, rate, dt);
  }

  get fwdX(): number {
    return Math.sin(this.yaw);
  }
  get fwdZ(): number {
    return Math.cos(this.yaw);
  }

  /** Move horizontally (unit direction dx,dz) with collision. Returns nothing; updates moveAmt target. */
  protected moveDir(dx: number, dz: number, speed: number, dt: number): void {
    _prev.copy(this.position);
    this.position.x += dx * speed * dt;
    this.position.z += dz * speed * dt;
    this.ctx.physics.resolve(this.position, _prev, this.radius * 0.8, this.height);
    this.moveTarget = Math.min(1.3, speed / this.cfg.speed);
  }
  protected moveTarget = 0;

  protected moveToward(x: number, z: number, speed: number, dt: number): number {
    const dx = x - this.position.x;
    const dz = z - this.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return d;
    this.moveDir(dx / d, dz / d, speed, dt);
    return d;
  }

  protected tele(x: number, z: number, r: number, dur: number, color = '#ff4040'): void {
    _v.set(x, this.ctx.physics.terrainHeight(x, z), z);
    this.teles.push({ h: this.ctx.vfx.telegraph(_v, r, dur, color), end: this.t + dur });
  }

  protected cancelTeles(): void {
    for (const t of this.teles) if (t.end > this.t) t.h.cancel();
    this.teles.length = 0;
  }

  setState(s: EState): void {
    this.state = s;
    this.stateT = 0;
  }

  // ------------------------------------------------------------------ damage

  /** Subclass hook: return true if the hit was fully absorbed (e.g. blocked). */
  protected absorb(_amount: number, _source: DamageSource): boolean {
    return false;
  }

  protected canStagger(source: DamageSource): boolean {
    if (this.hurtImmune > 0) return false;
    if (this.cfg.poise?.includes(source)) return false;
    const attacking = this.state === 'windup' || this.state === 'active';
    if (attacking) return (source === 'heavy' || source === 'nova') && this.cfg.type !== 'guardian';
    return true;
  }

  takeDamage(amount: number, knockback: THREE.Vector3, source: DamageSource): void {
    if (!this.alive || this.hidden) return;
    if (this.absorb(amount, source)) return;
    this.hp -= amount;
    this.flashT = 0.1;
    this.barT = 4;
    const hp = this.position.clone();
    hp.y += this.height * 0.7;
    bus.emit('enemy:damaged', { enemyId: this.id, amount, position: hp, crit: false });
    const poised = this.cfg.poise?.includes(source) ?? false;
    this.kb.addScaledVector(knockback, poised ? 0.25 : 0.9);
    this.kb.y = 0;
    if (this.hp <= 0) {
      this.die();
      return;
    }
    if (this.state === 'idle' || this.state === 'return' || this.state === 'notice') {
      this.setState('chase');
      this.host.alertAllies(this);
    }
    if (this.canStagger(source)) {
      this.cancelTeles();
      this.cur = null;
      this.afterStaggerStart();
      this.setState('hurt');
      this.hurtImmune = 0.9;
    }
  }

  protected afterStaggerStart(): void {}

  knockAway(x: number, z: number): void {
    this.kb.x += x;
    this.kb.z += z;
  }

  /** Crystal Nova etc. Frozen enemies neither move nor attack. */
  freeze(seconds: number): void {
    if (!this.alive || this.hidden) return;
    this.frozenT = Math.max(this.frozenT, seconds);
    this.cancelTeles();
    if (this.state === 'windup' || this.state === 'active') {
      this.cur = null;
      this.setState('chase');
    }
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + this.height * 0.5), { color: '#aef0ff', count: 14, speed: 3, size: 0.3, life: 0.5 });
  }

  protected die(): void {
    if (!this.alive) return;
    this.alive = false;
    this.hp = 0;
    this.cancelTeles();
    this.ctx.combat.unregister(this);
    this.setState('dead');
    this.anim = 'dead';
    this.frozenT = 0;
    const pos = this.position.clone();
    bus.emit('enemy:killed', { enemyId: this.id, type: this.type, region: this.region, xp: this.summoned ? 0 : this.xpValue(), position: pos });
    _v.copy(this.position).setY(this.position.y + this.height * 0.5);
    this.ctx.vfx.burst(_v, { color: this.cfg.deathColor, count: 22, speed: 4.5, size: 0.4, life: 0.7, up: 0.4 });
    this.ctx.vfx.hitSpark(_v, this.cfg.deathColor, true);
    this.onDeath();
  }

  protected onDeath(): void {}
  protected xpValue(): number {
    return this.cfg.xp;
  }

  /** Silently remove (boss death clears its summons). */
  despawn(withPoof = true): void {
    if (this.alive) {
      this.alive = false;
      this.ctx.combat.unregister(this);
    }
    this.cancelTeles();
    if (withPoof) this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + this.height * 0.5), { color: this.cfg.deathColor, count: 14, speed: 3, size: 0.35, life: 0.6 });
    this.removed = true;
  }

  dispose(): void {
    this.cancelTeles();
    if (this.alive) this.ctx.combat.unregister(this);
    else this.ctx.combat.unregister(this);
    this.ctx.scene.remove(this.obj);
    this.removed = true;
  }

  // ------------------------------------------------------------------ AI

  /** Aggro test radius. */
  protected aggroRadius(): number {
    return this.cfg.aggro;
  }

  get aggro(): boolean {
    return this.alive && (this.state === 'chase' || this.state === 'windup' || this.state === 'active' || this.state === 'recover' || this.state === 'hurt' || this.state === 'notice');
  }

  protected think(dt: number): void {
    const P = this.player;
    const dist = this.dist2P();
    const pAlive = P.alive;
    this.stateT += dt;
    switch (this.state) {
      case 'idle': {
        this.anim = 'idle';
        this.wander(dt);
        if (pAlive && dist < this.aggroRadius()) this.noticePlayer();
        break;
      }
      case 'notice': {
        this.anim = 'notice';
        this.facePlayer(8, dt);
        if (this.stateT > 0.5) this.setState('chase');
        break;
      }
      case 'chase': {
        this.anim = 'idle';
        const sd = Math.hypot(this.position.x - this.spawn.x, this.position.z - this.spawn.z);
        if (!pAlive || dist > this.cfg.aggro * 2.1 || sd > this.cfg.leash) {
          this.setState('return');
          break;
        }
        this.chase(dt, dist);
        break;
      }
      case 'return': {
        this.anim = 'idle';
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.1 * dt);
        const d = this.moveToward(this.spawn.x, this.spawn.z, this.cfg.speed * 1.1, dt);
        this.faceToward(this.spawn.x, this.spawn.z, 6, dt);
        if (d < 1.2) this.setState('idle');
        else if (pAlive && dist < this.aggroRadius() * 0.55 && d < this.cfg.leash * 0.5) this.noticePlayer();
        break;
      }
      case 'windup': {
        const a = this.cur!;
        this.anim = a.windPose;
        const lockAt = a.windup * 0.35;
        if (this.stateT < lockAt) this.facePlayer(this.turnRate() * 1.6, dt);
        else if (!this.locked) this.lockAttack(a);
        this.windupTick(a, dt);
        if (this.stateT >= a.windup) {
          if (!this.locked) this.lockAttack(a);
          this.setState('active');
          this.hitDone = false;
          this.anim = a.strikePose;
          this.beginActive(a);
        }
        break;
      }
      case 'active': {
        const a = this.cur!;
        this.anim = a.strikePose;
        this.activeTick(a, dt);
        if (this.stateT >= a.active) this.endActive(a, dist);
        break;
      }
      case 'recover': {
        this.anim = 'recover';
        this.recoverTick(dt);
        if (this.stateT >= (this.cur?.recover ?? 0.5)) {
          this.cur = null;
          this.setState('chase');
        }
        break;
      }
      case 'hurt': {
        this.anim = this.hurtAnim;
        if (this.stateT > this.hurtDur) {
          this.hurtDur = 0.38;
          this.hurtAnim = 'hurt';
          this.setState('chase');
        }
        break;
      }
      default:
        break;
    }
  }

  protected turnRate(): number {
    return 7;
  }

  protected noticePlayer(): void {
    this.setState('notice');
    this.alertT = 0.9;
    this.host.alertAllies(this);
    this.onNotice();
  }
  protected onNotice(): void {}

  /** Called by allies to wake the group. */
  alert(): void {
    if (this.alive && !this.hidden && (this.state === 'idle' || this.state === 'return')) this.noticePlayer();
  }

  protected wander(dt: number): void {
    this.wanderT -= dt;
    if (this.wanderT <= 0) {
      this.wanderMove = Math.random() < 0.6;
      this.wanderT = 2 + Math.random() * 3.5;
      const a = Math.random() * Math.PI * 2;
      const tx = this.spawn.x + Math.cos(a) * 5 * Math.random();
      const tz = this.spawn.z + Math.sin(a) * 5 * Math.random();
      this.wanderDir.set(tx - this.position.x, 0, tz - this.position.z).normalize();
    }
    if (this.wanderMove) {
      const sd = Math.hypot(this.position.x - this.spawn.x, this.position.z - this.spawn.z);
      if (sd > 9) this.wanderDir.set(this.spawn.x - this.position.x, 0, this.spawn.z - this.position.z).normalize();
      this.faceToward(this.position.x + this.wanderDir.x, this.position.z + this.wanderDir.z, 3, dt);
      this.moveDir(this.wanderDir.x, this.wanderDir.z, this.cfg.speed * 0.28, dt);
    }
  }

  /** Default melee chase; archetypes override. */
  protected chase(dt: number, dist: number): void {
    this.facePlayer(this.turnRate(), dt);
    const want = this.preferredDist();
    const p = this.player.position;
    if (dist > want) this.moveToward(p.x, p.z, this.cfg.speed, dt);
    else this.strafe(dt, dist, 0.3);
    this.tryAttack(dist);
  }

  protected preferredDist(): number {
    const a = this.attacks[0];
    return Math.max(1.2, (a?.maxRange ?? 2) * 0.7);
  }

  /** Circle the player at their current distance. */
  protected strafe(dt: number, dist: number, speedMul: number, dir = this.index % 2 ? 1 : -1): void {
    const p = this.player.position;
    const dx = this.position.x - p.x;
    const dz = this.position.z - p.z;
    const d = Math.max(0.1, Math.hypot(dx, dz));
    this.moveDir((-dz / d) * dir, (dx / d) * dir, this.cfg.speed * speedMul, dt);
    void dist;
  }

  protected tryAttack(dist: number): boolean {
    if (this.host.attackSlots >= 2 && !this.isRangedAttacker()) return false;
    let total = 0;
    for (let i = 0; i < this.attacks.length; i++) {
      const a = this.attacks[i];
      if (a.weight <= 0 || this.cds[i] > this.t || dist < a.minRange || dist > a.maxRange || !this.attackAllowed(a)) continue;
      total += a.weight;
    }
    if (total <= 0) return false;
    let r = Math.random() * total;
    for (let i = 0; i < this.attacks.length; i++) {
      const a = this.attacks[i];
      if (a.weight <= 0 || this.cds[i] > this.t || dist < a.minRange || dist > a.maxRange || !this.attackAllowed(a)) continue;
      r -= a.weight;
      if (r <= 0) {
        this.startAttack(a);
        this.cds[i] = this.t + a.cooldown + a.windup + a.active + a.recover;
        this.host.attackSlots++;
        return true;
      }
    }
    return false;
  }

  protected isRangedAttacker(): boolean {
    return false;
  }
  protected attackAllowed(_a: AttackDef): boolean {
    return true;
  }

  protected startAttack(a: AttackDef): void {
    this.cur = a;
    this.locked = false;
    this.setState('windup');
    this.anim = a.windPose;
    bus.emit('enemy:windup', { type: this.type, position: this.position, boss: false });
    this.onWindupStart(a);
  }

  protected onWindupStart(_a: AttackDef): void {}
  protected windupTick(_a: AttackDef, _dt: number): void {}
  protected recoverTick(_dt: number): void {}

  /** Facing is locked: create telegraphs and remember where the attack goes. */
  protected lockAttack(a: AttackDef): void {
    this.locked = true;
    const rem = a.windup * 0.65;
    const px = this.player.position.x;
    const pz = this.player.position.z;
    this.dashDir.set(px - this.position.x, 0, pz - this.position.z);
    if (this.dashDir.lengthSq() < 1e-4) this.dashDir.set(this.fwdX, 0, this.fwdZ);
    this.dashDir.normalize();
    this.lockTarget.set(px, this.player.position.y, pz);
    if (!a.tele) return;
    switch (a.kind) {
      case 'melee':
      case 'slam':
        this.tele(this.position.x + this.fwdX * (a.reach ?? 1.5), this.position.z + this.fwdZ * (a.reach ?? 1.5), a.tele, rem);
        break;
      case 'dash':
        this.tele(px, pz, a.tele, rem, '#ff8040');
        break;
      default:
        this.tele(this.position.x, this.position.z, a.tele, rem, a.kind === 'spore' || a.kind === 'stomp' ? '#8be04a' : '#ff4040');
    }
  }

  protected beginActive(a: AttackDef): void {
    const vfx = this.ctx.vfx;
    const c = this.cfg;
    switch (a.kind) {
      case 'melee':
        vfx.slashArc(_v.copy(this.position).setY(this.position.y + this.height * 0.5), this.yaw, { color: c.hitColor, radius: (a.reach ?? 1.5) + 0.7, arc: 2.0, duration: 0.2 });
        break;
      case 'spore': {
        _v.copy(this.position).setY(this.position.y + 0.6);
        vfx.cloud(_v, this.region === 'swamp' ? '#b070ff' : '#c8f060', a.radius ?? 3);
        vfx.cloud(_w.copy(_v).setY(_v.y + 0.5), '#e8ff90', (a.radius ?? 3) * 0.7);
        if (this.hitCircle(this.position.x, this.position.z, a.radius ?? 3, a.damage, 'spores', a.knock ?? 3) || this.dist2P() < (a.radius ?? 3) + 0.4) {
          if (this.dist2P() < (a.radius ?? 3) + 0.4) this.player.applyStatus('poison', 4, 1);
        }
        break;
      }
      case 'stomp': {
        const r = a.radius ?? 3.5;
        this.hitCircle(this.position.x, this.position.z, r, a.damage, 'stomp', a.knock ?? 6);
        vfx.ring(_v.set(this.position.x, this.position.y, this.position.z), { color: '#8be04a', radius: r, duration: 0.4 });
        this.host.hazards.poisonZone(this.position.x, this.position.z, r * 0.85, 5, 0, '#6fd84a');
        this.ctx.cam.shake(0.3 * this.shakeScale());
        break;
      }
      case 'slam': {
        const cx = this.position.x + this.fwdX * (a.reach ?? 2);
        const cz = this.position.z + this.fwdZ * (a.reach ?? 2);
        const r = a.radius ?? 3;
        this.hitCircle(cx, cz, r, a.damage, 'guardian slam', a.knock ?? 8);
        const gy = this.ctx.physics.terrainHeight(cx, cz);
        vfx.ring(_v.set(cx, gy, cz), { color: '#f0e0a0', radius: r, duration: 0.3 });
        vfx.burst(_v.set(cx, gy + 0.3, cz), { color: '#b8aa90', count: 24, speed: 5, size: 0.5, life: 0.7, up: 0.7, additive: false });
        this.host.hazards.ring(cx, gy, cz, r, r + 4.5, 9, Math.round(a.damage * 0.5), '#ffe8a0', 'shockwave', true);
        this.ctx.cam.shake(Math.max(0.15, 0.7 - this.dist2P() * 0.04));
        break;
      }
      case 'shot':
      case 'spit':
        this.fireProjectiles(a);
        break;
      case 'aoe':
        this.hitCircle(this.position.x, this.position.z, a.radius ?? 3, a.damage, a.id, a.knock ?? 5);
        break;
      case 'dash':
        this.onDashStart(a);
        break;
    }
  }

  protected shakeScale(): number {
    return Math.max(0.3, 1 - this.dist2P() / 25);
  }

  protected onDashStart(_a: AttackDef): void {
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 0.3), { color: this.cfg.hitColor, count: 8, speed: 3, size: 0.3, life: 0.4, additive: false });
  }

  /** One-shot circle hit on the player. Returns damage dealt. */
  protected hitCircle(x: number, z: number, r: number, dmg: number, source: string, knock: number): number {
    _v.set(x, this.position.y + 0.9, z);
    return this.ctx.combat.hitPlayerSphere(_v, r, dmg, source, knock);
  }

  protected fireProjectiles(a: AttackDef): void {
    const pr = a.proj!;
    const P = this.player.position;
    const ox = this.position.x + this.fwdX * 0.6;
    const oz = this.position.z + this.fwdZ * 0.6;
    const oy = this.position.y + (this.cfg.flying ? 0.7 : this.height * 0.7);
    const tx = P.x;
    const ty = P.y + 1.0;
    const tz = P.z;
    const baseYaw = Math.atan2(tx - ox, tz - oz);
    for (let i = 0; i < pr.count; i++) {
      const off = pr.count > 1 ? (i - (pr.count - 1) / 2) * pr.spread : 0;
      const yaw = baseYaw + off;
      let vx = Math.sin(yaw) * pr.speed;
      let vz = Math.cos(yaw) * pr.speed;
      let vy = 0;
      if (pr.gravity) {
        const d = Math.max(1, Math.hypot(tx - ox, tz - oz));
        const T = d / pr.speed;
        vy = (ty - oy + 0.5 * pr.gravity * T * T) / T;
      } else {
        const d = Math.max(1, Math.hypot(tx - ox, tz - oz));
        vy = ((ty - oy) / d) * pr.speed * 0.9;
      }
      _v.set(ox, oy, oz);
      _w.set(vx, vy, vz);
      this.ctx.combat.spawnProjectile({
        owner: 'enemy',
        position: _v,
        velocity: _w,
        damage: a.damage,
        radius: pr.splash ? 0.5 : 0.4,
        color: pr.color,
        size: pr.size,
        life: pr.life ?? 3,
        gravity: pr.gravity ?? 0,
        splashRadius: pr.splash ?? 0,
        source: this.cfg.name,
        onImpact: pr.splash ? (p) => this.onSpitImpact(p) : undefined,
      });
      vx = vz = 0;
    }
    this.ctx.vfx.burst(_v.set(ox, oy, oz), { color: pr.color, count: 8, speed: 2.5, size: 0.3, life: 0.35 });
  }

  protected onSpitImpact(p: THREE.Vector3): void {
    this.host.hazards.poisonZone(p.x, p.z, 1.9, 4, 0, '#7fe05a');
    const P = this.player.position;
    if (Math.hypot(P.x - p.x, P.z - p.z) < 2.3) this.player.applyStatus('poison', 3, 1);
  }

  protected activeTick(a: AttackDef, dt: number): void {
    if (a.kind === 'melee' && !this.hitDone) {
      const reach = a.reach ?? 1.5;
      _v.set(this.position.x + this.fwdX * reach, this.position.y + 0.9, this.position.z + this.fwdZ * reach);
      if (this.ctx.combat.hitPlayerSphere(_v, a.radius ?? 0.9, a.damage, this.cfg.name, a.knock ?? 6) > 0) this.hitDone = true;
    } else if (a.kind === 'dash') {
      this.dashTick(a, dt);
    }
  }

  protected dashTick(a: AttackDef, dt: number): void {
    const sp = a.dashSpeed ?? 12;
    this.yaw = Math.atan2(this.dashDir.x, this.dashDir.z);
    this.moveDir(this.dashDir.x, this.dashDir.z, sp, dt);
    if (!this.hitDone) {
      _v.set(this.position.x + this.fwdX * 0.4, this.position.y + this.height * 0.5, this.position.z + this.fwdZ * 0.4);
      if (this.ctx.combat.hitPlayerSphere(_v, a.radius ?? 1, a.damage, this.cfg.name, a.knock ?? 6) > 0) {
        this.hitDone = true;
        this.onDashHit();
      }
    }
  }
  protected onDashHit(): void {}

  protected endActive(a: AttackDef, dist: number): void {
    if (a.chain && Math.random() < (a.chainChance ?? 0) && dist < 3.2) {
      const next = this.attacks.find((x) => x.id === a.chain);
      if (next) {
        this.startAttack(next);
        return;
      }
    }
    this.setState('recover');
  }

  // ------------------------------------------------------------------ per-frame

  update(dt: number, time: number, awake: boolean): void {
    this.t += dt;
    this.awakeFlag = awake;
    if (!awake) return;
    if (this.flashT > 0) this.flashT -= dt;
    if (this.hurtImmune > 0) this.hurtImmune -= dt;
    this.moveTarget = 0;

    if (this.state === 'dead') {
      this.stateT += dt;
      this.deathTick(dt);
      this.finishFrame(dt, time);
      return;
    }
    if (this.frozenT > 0) {
      this.frozenT -= dt;
    } else if (!this.hidden) {
      this.think(dt);
    } else {
      this.hiddenTick(dt);
    }
    // knockback
    if (this.kb.lengthSq() > 0.01) {
      _prev.copy(this.position);
      this.position.x += this.kb.x * dt;
      this.position.z += this.kb.z * dt;
      this.ctx.physics.resolve(this.position, _prev, this.radius * 0.8, this.height);
      const k = Math.exp(-9 * dt);
      this.kb.multiplyScalar(k);
    }
    // separation from other awake enemies
    const list = this.host.awake;
    for (let i = 0; i < (this.isBoss ? 0 : list.length); i++) {
      const o = list[i];
      if (o === this || !o.alive || o.hidden || o.cfg.flying !== this.cfg.flying) continue;
      const dx = this.position.x - o.position.x;
      const dz = this.position.z - o.position.z;
      const min = (this.radius + o.radius) * 1.05;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = (min - d) * (o.isBoss ? 1 : 0.5);
        this.position.x += (dx / d) * push;
        this.position.z += (dz / d) * push;
      }
    }
    this.integrateVertical(dt, time);
    this.finishFrame(dt, time);
  }

  protected hiddenTick(_dt: number): void {}

  protected integrateVertical(dt: number, time: number): void {
    const phys = this.ctx.physics;
    const gy = phys.groundHeight(this.position.x, this.position.z, this.position.y + 0.6, this.radius);
    if (this.cfg.flying) {
      const target = gy + this.flyHeight(time);
      this.position.y += (target - this.position.y) * Math.min(1, dt * this.flyRate);
      return;
    }
    if (this.airborne) {
      this.vy -= GRAVITY * dt;
      this.position.y += this.vy * dt;
      if (this.vx !== 0 || this.vz !== 0) {
        _prev.copy(this.position);
        this.position.x += this.vx * dt;
        this.position.z += this.vz * dt;
        phys.resolve(this.position, _prev, this.radius * 0.8, this.height);
      }
      if (this.position.y <= gy && this.vy <= 0) {
        this.position.y = gy;
        this.airborne = false;
        this.vy = 0;
        this.vx = this.vz = 0;
        this.onLand();
      }
    } else if (this.position.y - gy > 0.5) {
      this.airborne = true;
      this.vy = 0;
    } else {
      this.position.y += (gy - this.position.y) * Math.min(1, dt * 14);
    }
  }
  protected onLand(): void {}
  protected flyHeight(time: number): number {
    return (this.cfg.hover ?? 2) + Math.sin(time * 1.8 + this.index) * 0.2;
  }

  protected deathTick(dt: number): void {
    const k = Math.min(1, this.stateT / this.deathDur);
    const r = this.rig.root;
    const s = this.baseScale;
    r.rotation.set(0, 0, 0);
    r.position.set(0, 0, 0);
    switch (this.cfg.deathStyle) {
      case 'fall':
        r.rotation.z = -Math.min(1, k * 3) * 1.45;
        r.position.x = Math.min(1, k * 3) * 0.3;
        r.scale.setScalar(s * (k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1));
        break;
      case 'pop':
        r.scale.setScalar(s * (k < 0.25 ? 1 + k * 1.4 : Math.max(0, 1.35 * (1 - (k - 0.25) / 0.75))));
        break;
      case 'shatter':
        r.scale.setScalar(s * Math.max(0, 1 - k * k) * (1 + Math.sin(k * 60) * 0.1));
        break;
      case 'crumble':
        r.scale.set(s, s * (1 - k * 0.7), s);
        r.position.x = Math.sin(this.stateT * 50) * 0.05 * (1 - k);
        if (k > 0.6) r.scale.multiplyScalar(1 - (k - 0.6) / 0.4);
        break;
      case 'sink':
        r.position.y = -k * 1.6;
        r.scale.setScalar(s * (k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1));
        break;
      case 'dissolve':
        r.rotation.y = k * 4;
        r.scale.setScalar(s * Math.max(0, 1 - k * k));
        r.position.y = k * 0.4;
        break;
    }
    if (this.cfg.flying && !this.cfg.deathStyle.includes('shatter')) {
      const gy = this.ctx.physics.terrainHeight(this.position.x, this.position.z);
      this.position.y = Math.max(gy, this.position.y - dt * 7);
    }
    if (this.cfg.deathStyle === 'crumble' && Math.random() < dt * 20) {
      this.ctx.vfx.burst(_v.set(this.position.x + (Math.random() - 0.5) * 1.5, this.position.y + Math.random() * 2, this.position.z + (Math.random() - 0.5) * 1.5), { color: '#b8b0a0', count: 3, speed: 1.5, size: 0.35, life: 0.6, additive: false, gravity: 4 });
    }
    if (this.stateT >= this.deathDur) {
      this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + this.height * 0.4), { color: this.cfg.deathColor, count: 10, speed: 3, size: 0.35, life: 0.5, up: 0.5 });
      this.removed = true;
    }
  }

  protected finishFrame(dt: number, time: number): void {
    // face + transform
    this.obj.position.copy(this.position);
    this.obj.position.y -= this.yOffset;
    this.obj.rotation.y = this.yaw;
    // animation
    this.moveAmt += (this.moveTarget - this.moveAmt) * Math.min(1, dt * 9);
    // tint priority: flash > frozen > warning
    let tint = 0;
    if (this.flashT > 0) tint = 1;
    else if (this.frozenT > 0) tint = 3;
    else if (this.state === 'windup' && Math.floor(this.t * 9) % 2 === 0) tint = 4;
    setTint(this.rig, tint);
    if (this.frozenT <= 0 || this.state === 'dead') stepRig(this.rig, this.anim, dt, this.t, this.moveAmt);
    this.updateSprites(dt);
  }

  protected updateSprites(dt: number): void {
    if (this.alertT > 0) {
      this.alertT -= dt;
      if (!this.alertSprite) {
        this.alertSprite = new THREE.Sprite(getAlertMat());
        this.alertSprite.renderOrder = 1000;
        this.obj.add(this.alertSprite);
      }
      const k = 0.9 - this.alertT;
      const pop = k < 0.2 ? k / 0.2 : 1;
      const sc = 0.2 + pop * 0.55 + Math.sin(k * 14) * 0.05 * (k < 0.5 ? 1 : 0);
      this.alertSprite.scale.set(sc, sc, 1);
      this.alertSprite.position.set(0, this.cfg.barHeight * (this.baseScale > 1.2 ? 1.2 : 1) + 0.5 + pop * 0.15, 0);
      this.alertSprite.visible = this.alertT > 0 && this.alive;
    } else if (this.alertSprite?.visible) this.alertSprite.visible = false;

    if (this.barT > 0 && this.alive) {
      this.barT -= dt;
      if (!this.barBg) {
        this.barBg = new THREE.Sprite(barMats.bg);
        this.barFill = new THREE.Sprite(barMats.g);
        this.barBg.renderOrder = 998;
        this.barFill.renderOrder = 999;
        this.barFill.center.set(0, 0.5);
        this.obj.add(this.barBg, this.barFill);
      }
      const w = 0.9 + Math.min(1, this.height / 3) * 0.5;
      const y = this.cfg.barHeight * (this.baseScale > 1.2 ? 1.2 : 1);
      const ratio = Math.max(0, this.hp / this.maxHp);
      this.barBg.visible = this.barFill!.visible = true;
      this.barBg.scale.set(w + 0.06, 0.14, 1);
      this.barBg.position.set(0, y, 0);
      this.barFill!.scale.set(Math.max(0.001, w * ratio), 0.09, 1);
      this.barFill!.position.set(-w / 2, y, 0);
      const kind = ratio > 0.5 ? 'g' : ratio > 0.25 ? 'y' : 'r';
      if (kind !== this.barFillKind) {
        this.barFillKind = kind;
        this.barFill!.material = barMats[kind];
      }
    } else if (this.barBg?.visible) {
      this.barBg.visible = this.barFill!.visible = false;
    }
  }

  setVisible(v: boolean): void {
    this.obj.visible = v && !this.hidden;
  }

  private shadowOn = true;
  /** Only nearby enemies cast shadows. */
  setShadow(on: boolean): void {
    if (on === this.shadowOn) return;
    this.shadowOn = on;
    for (const m of this.rig.meshes) m.castShadow = on;
  }
}
