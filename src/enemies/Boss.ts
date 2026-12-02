import * as THREE from 'three';
import { bus } from '../core/EventBus';
import type { DamageSource } from '../core/types';
import type { BossDef, EnemyType } from '../world/WorldData';
import { Enemy, type EnemyHost } from './Enemy';
import type { EnemyConfig } from './EnemyConfig';
import type { BossStatus } from './EnemyTypes';
import type { Rig } from './models/shared';
import { setTint } from './models/shared';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

export interface BossStats {
  hp: number;
  speed: number;
  radius: number;
  height: number;
  /** Phase thresholds as hp fractions, e.g. [0.5] for two phases. */
  thresholds: number[];
  arenaColor: string;
  deathColor: string;
}

/**
 * Boss base: scripted attacks written as generators (`yield seconds` to wait), phase thresholds,
 * arena containment, health reporting and a dramatic death.
 */
export abstract class Boss extends Enemy {
  readonly def: BossDef;
  readonly status: BossStatus;
  fighting = false;
  phase = 1;
  protected dying = false;
  protected intro = 0;
  protected script: Generator<number> | null = null;
  protected wait = 0;
  protected pendingPhase = 0;
  protected turn = 7;
  protected speedMul = 1;
  /** Time multiplier for windups/recoveries (< 1 = faster/enraged). */
  protected tm = 1;
  protected invuln = false;
  protected dtNow = 0.016;
  protected summons: Enemy[] = [];
  protected lastAttack = '';
  protected stats: BossStats;
  private arena: THREE.Group;
  private arenaWall: THREE.Mesh;
  private arenaRing: THREE.Mesh;
  private arenaA = 0;
  protected arenaC = new THREE.Vector2();
  private deathBurstT = 0;
  protected enrage = 0;

  constructor(host: EnemyHost, def: BossDef, stats: BossStats, rig: Rig, name: string) {
    const cfg: EnemyConfig = {
      type: 'guardian' as EnemyType,
      name,
      hp: stats.hp,
      speed: stats.speed,
      aggro: 0,
      leash: 999,
      xp: 0,
      scale: 1,
      radius: stats.radius,
      height: stats.height,
      behavior: 'slow',
      attacks: [],
      deathStyle: 'crumble',
      deathColor: stats.deathColor,
      hitColor: '#ffffff',
      barHeight: 0,
    };
    super(host, cfg, `boss_${def.id}`, def.region, def.arena[0], def.arena[1], rig, {});
    this.isBoss = true;
    this.def = def;
    this.stats = stats;
    this.arenaC.set(def.arena[0], def.arena[1]);
    this.status = { id: def.id, name: def.name, title: def.title, hp: this.hp, maxHp: this.maxHp, phase: 1 };
    this.yaw = Math.PI; // face the arena entrance by default; refined when the player approaches
    this.deathDur = 4;
    // arena ring + soft wall
    const R = def.arenaRadius;
    this.arena = new THREE.Group();
    const gy = host.ctx.physics.terrainHeight(def.arena[0], def.arena[1]);
    this.arena.position.set(def.arena[0], gy, def.arena[1]);
    this.arenaWall = new THREE.Mesh(
      new THREE.CylinderGeometry(R, R, 9, 64, 1, true),
      new THREE.MeshBasicMaterial({ color: stats.arenaColor, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.arenaWall.position.y = 3.5;
    this.arenaRing = new THREE.Mesh(
      new THREE.RingGeometry(R - 0.5, R, 96),
      new THREE.MeshBasicMaterial({ color: stats.arenaColor, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.arenaRing.rotation.x = -Math.PI / 2;
    this.arenaRing.position.y = 0.3;
    this.arena.add(this.arenaWall, this.arenaRing);
    this.arena.visible = false;
    host.ctx.scene.add(this.arena);
  }

  dispose(): void {
    this.ctx.scene.remove(this.arena);
    this.arena.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    for (const s of this.summons) s.despawn(false);
    super.dispose();
  }

  // ------------------------------------------------------------------ damage

  /** Frozen/stagger do not apply to bosses. */
  freeze(_seconds: number): void {
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + this.height * 0.6), { color: '#aef0ff', count: 8, speed: 2.5, size: 0.3, life: 0.4 });
  }

  takeDamage(amount: number, knockback: THREE.Vector3, source: DamageSource): void {
    void knockback;
    void source;
    if (!this.alive || this.hidden || this.invuln || this.intro > 0) return;
    if (!this.fighting) this.startFight();
    this.hp = Math.max(0, this.hp - amount);
    this.flashT = 0.08;
    const hp = this.position.clone();
    hp.y += this.height * 0.6;
    bus.emit('enemy:damaged', { enemyId: this.id, amount, position: hp, crit: false });
    this.status.hp = this.hp;
    bus.emit('boss:health', { bossId: this.def.id, hp: this.hp, maxHp: this.maxHp, phase: this.phase });
    if (this.hp <= 0) {
      this.die();
      return;
    }
    const frac = this.hp / this.maxHp;
    let np = 1;
    for (const t of this.stats.thresholds) if (frac < t) np++;
    if (np > this.phase && np > this.pendingPhase) this.pendingPhase = np;
  }

  protected die(): void {
    if (this.dying) return;
    this.dying = true;
    this.alive = false;
    this.hp = 0;
    this.status.hp = 0;
    this.cancelTeles();
    this.ctx.combat.unregister(this);
    this.script = null;
    this.setState('dead');
    this.anim = 'dead';
    for (const s of this.summons) if (s.alive) s.despawn();
    this.host.hazards.clear();
    this.ctx.combat.clearProjectiles();
    this.ctx.cam.shake(1);
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + this.height * 0.5), { color: '#ffffff', count: 40, speed: 9, size: 0.7, life: 0.8 });
    this.ctx.vfx.ring(_v.copy(this.position), { color: this.stats.deathColor, radius: 14, duration: 0.8 });
    bus.emit('boss:health', { bossId: this.def.id, hp: 0, maxHp: this.maxHp, phase: this.phase });
    bus.emit('boss:defeated', { bossId: this.def.id });
  }

  protected deathTick(dt: number): void {
    const k = Math.min(1, this.stateT / this.deathDur);
    this.arenaA = Math.max(0, this.arenaA - dt * 0.8);
    this.deathBurstT -= dt;
    if (this.deathBurstT <= 0 && k < 0.92) {
      this.deathBurstT = 0.12;
      _v.set(this.position.x + (Math.random() - 0.5) * this.radius * 2.4, this.position.y + Math.random() * this.height, this.position.z + (Math.random() - 0.5) * this.radius * 2.4);
      this.ctx.vfx.burst(_v, { color: Math.random() < 0.5 ? this.stats.deathColor : '#ffffff', count: 14, speed: 5, size: 0.55, life: 0.7 });
      this.ctx.vfx.hitSpark(_v, this.stats.deathColor, true);
      this.ctx.cam.shake(0.35 + k * 0.4);
    }
    this.rig.root.position.set((Math.random() - 0.5) * 0.15 * (1 - k), -k * k * this.height * 0.45, (Math.random() - 0.5) * 0.15 * (1 - k));
    const s = this.baseScale * (k > 0.85 ? Math.max(0.001, 1 - (k - 0.85) / 0.15) : 1);
    this.rig.root.scale.setScalar(s);
    if (this.stateT > this.deathDur) {
      this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + this.height * 0.4), { color: this.stats.deathColor, count: 60, speed: 10, size: 0.8, life: 1.1, up: 0.4 });
      this.ctx.vfx.ring(_v.copy(this.position), { color: '#ffffff', radius: 20, duration: 1 });
      this.ctx.cam.shake(0.8);
      this.removed = true;
    }
  }

  // ------------------------------------------------------------------ fight flow

  protected hiddenTick(dt: number): void {
    this.think(dt);
  }

  startFight(): void {
    if (this.fighting || this.dying) return;
    this.fighting = true;
    this.intro = 2.2;
    this.ctx.cam.shake(0.5);
    bus.emit('boss:started', { bossId: this.def.id, name: this.def.name });
    bus.emit('boss:health', { bossId: this.def.id, hp: this.hp, maxHp: this.maxHp, phase: this.phase });
    this.ctx.vfx.ring(_v.copy(this.position), { color: this.stats.arenaColor, radius: 10, duration: 0.8 });
  }

  protected think(dt: number): void {
    this.dtNow = dt;
    const P = this.player;
    this.stateT += dt;
    if (this.dying) return;
    if (!this.fighting) {
      this.anim = 'idle';
      const dx = P.position.x - this.arenaC.x;
      const dz = P.position.z - this.arenaC.y;
      const d = Math.hypot(dx, dz);
      if (d < 45) this.facePlayer(1.2, dt);
      if (P.alive && d <= this.def.arenaRadius) this.startFight();
      return;
    }
    this.arenaA = Math.min(1, this.arenaA + dt * 1.5);
    if (P.alive) this.containPlayer();
    if (this.intro > 0) {
      this.intro -= dt;
      this.anim = 'roar';
      this.facePlayer(3, dt);
      if (this.intro <= 0) this.introDone();
      return;
    }
    if (!P.alive) {
      this.anim = 'idle';
      return;
    }
    this.bossFrame(dt);
    if (this.turn > 0) this.facePlayer(this.turn, dt);
    this.tickScript(dt);
  }

  protected introDone(): void {}
  protected bossFrame(_dt: number): void {}

  private containPlayer(): void {
    const p = this.player.position;
    const dx = p.x - this.arenaC.x;
    const dz = p.z - this.arenaC.y;
    const d = Math.hypot(dx, dz);
    const max = this.def.arenaRadius - 0.9;
    if (d > max) {
      p.x = this.arenaC.x + (dx / d) * max;
      p.z = this.arenaC.y + (dz / d) * max;
      const v = this.player.velocity;
      const out = (v.x * dx + v.z * dz) / d;
      if (out > 0) {
        v.x -= (dx / d) * out;
        v.z -= (dz / d) * out;
      }
    }
  }

  private tickScript(dt: number): void {
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.wait > 0) return;
    }
    if (!this.script) {
      if (this.pendingPhase > this.phase) {
        const np = this.pendingPhase;
        this.pendingPhase = 0;
        this.script = this.transitionScript(np);
      } else this.script = this.pickAttack();
    }
    const r = this.script.next();
    if (r.done) {
      this.script = null;
      this.anim = 'idle';
      this.turn = 7;
      this.invuln = false;
      this.wait = this.gap();
    } else this.wait = r.value;
  }

  /** Pause between attacks. */
  protected gap(): number {
    return 0.35 * this.tm;
  }

  private *transitionScript(np: number): Generator<number> {
    this.cancelTeles();
    this.phase = np;
    this.status.phase = np;
    bus.emit('boss:health', { bossId: this.def.id, hp: this.hp, maxHp: this.maxHp, phase: np });
    this.invuln = true;
    this.turn = 4;
    yield* this.onPhase(np);
    this.invuln = false;
  }

  protected abstract pickAttack(): Generator<number>;
  protected abstract onPhase(phase: number): Generator<number>;

  // ------------------------------------------------------------------ script helpers

  /** Windup time scaled by phase (never below `min`). */
  protected W(t: number, min = 0.5): number {
    return Math.max(min, t * this.tm);
  }
  protected R(t: number): number {
    return t * this.tm;
  }

  protected *approach(range: number, maxT: number): Generator<number> {
    let t = 0;
    this.turn = 8;
    while (t < maxT && this.dist2P() > range) {
      const p = this.player.position;
      this.anim = 'idle';
      this.moveToward(p.x, p.z, this.cfg.speed * this.speedMul, this.dtNow);
      t += this.dtNow;
      yield 0;
    }
  }

  protected pick(options: [string, number][]): string {
    let total = 0;
    for (const [n, w] of options) if (n !== this.lastAttack) total += w;
    let r = Math.random() * total;
    for (const [n, w] of options) {
      if (n === this.lastAttack) continue;
      r -= w;
      if (r <= 0) {
        this.lastAttack = n;
        return n;
      }
    }
    this.lastAttack = options[0][0];
    return options[0][0];
  }

  protected liveSummons(): number {
    this.summons = this.summons.filter((s) => s.alive && !s.removed);
    return this.summons.length;
  }

  protected summon(type: EnemyType, count: number, minR: number, maxR: number, variant?: string): void {
    const R = this.def.arenaRadius;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283;
      const r = minR + Math.random() * (maxR - minR);
      const x = this.arenaC.x + Math.cos(a) * Math.min(r, R - 3);
      const z = this.arenaC.y + Math.sin(a) * Math.min(r, R - 3);
      const e = this.host.spawnSummon(type, x, z, this.region, variant);
      if (e) {
        this.summons.push(e);
        e.alert();
      }
      _v.set(x, this.ctx.physics.terrainHeight(x, z) + 1, z);
      this.ctx.vfx.burst(_v, { color: this.stats.arenaColor, count: 20, speed: 4, size: 0.5, life: 0.7 });
      this.ctx.vfx.ring(_v, { color: this.stats.arenaColor, radius: 3, duration: 0.5 });
    }
  }

  /** Point `d` metres ahead of the boss. */
  protected ahead(d: number, out = _w): THREE.Vector3 {
    return out.set(this.position.x + this.fwdX * d, this.ctx.physics.terrainHeight(this.position.x + this.fwdX * d, this.position.z + this.fwdZ * d), this.position.z + this.fwdZ * d);
  }

  /** One-shot damaging circle on the ground with ring + dust feedback. */
  protected blast(x: number, z: number, r: number, dmg: number, knock: number, source: string, color: string, shake = 0.5): number {
    const gy = this.ctx.physics.terrainHeight(x, z);
    _v.set(x, gy + 0.5, z);
    const dealt = this.ctx.combat.hitPlayerSphere(_v, r, dmg, source, knock);
    _v.set(x, gy, z);
    this.ctx.vfx.ring(_v, { color, radius: r, duration: 0.35 });
    this.ctx.vfx.burst(_v.setY(gy + 0.4), { color, count: 22, speed: 6, size: 0.55, life: 0.7, up: 0.7, additive: false });
    this.ctx.cam.shake(Math.max(0.15, shake - this.dist2P() * 0.015));
    return dealt;
  }

  /** Fire an enemy projectile from the boss toward `yaw` (+ pitch toward the player's chest). */
  protected shoot(ox: number, oy: number, oz: number, yaw: number, speed: number, dmg: number, size: number, color: string, opts: { life?: number; aim?: boolean; gravity?: number; homing?: boolean; homingStrength?: number; onImpact?: (p: THREE.Vector3) => void; flat?: boolean } = {}): void {
    const P = this.player.position;
    let vy = 0;
    if (!opts.flat) {
      const d = Math.max(1, Math.hypot(P.x - ox, P.z - oz));
      vy = ((P.y + 1.0 - oy) / d) * speed * 0.85;
    }
    _v.set(ox, oy, oz);
    _w.set(Math.sin(yaw) * speed, vy, Math.cos(yaw) * speed);
    this.ctx.combat.spawnProjectile({
      owner: 'enemy',
      position: _v,
      velocity: _w,
      damage: dmg,
      radius: 0.45,
      color,
      size,
      life: opts.life ?? 3.2,
      gravity: opts.gravity ?? 0,
      source: this.def.name,
      homing: opts.homing ? (this.ctx.player as unknown as import('../core/types').Damageable) : null,
      homingStrength: opts.homingStrength ?? 1.2,
      onImpact: opts.onImpact,
    });
  }

  protected yawToPlayer(ox = this.position.x, oz = this.position.z): number {
    const P = this.player.position;
    return Math.atan2(P.x - ox, P.z - oz);
  }

  /** Emissive glow driven by enrage amount (0..1). */
  protected applyEnrage(color: string, base = 0.0): void {
    const mats = this.rig.tintMats;
    if (!mats) return;
    const k = base + this.enrage * (0.35 + Math.sin(this.t * 6) * 0.1);
    for (const m of mats) {
      m.emissive.set(color);
      m.emissiveIntensity = k;
    }
  }

  protected finishFrame(dt: number, time: number): void {
    super.finishFrame(dt, time);
    if (this.arena.visible !== this.arenaA > 0.01) this.arena.visible = this.arenaA > 0.01;
    if (this.arena.visible) {
      const pulse = 0.5 + Math.sin(time * 2.5) * 0.15;
      (this.arenaWall.material as THREE.MeshBasicMaterial).opacity = 0.1 * this.arenaA * pulse;
      (this.arenaRing.material as THREE.MeshBasicMaterial).opacity = 0.6 * this.arenaA * (0.7 + Math.sin(time * 3) * 0.3);
      this.arenaWall.rotation.y = time * 0.05;
    }
    void setTint;
  }
}
