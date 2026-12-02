import * as THREE from 'three';
import type { RegionId } from '../core/types';
import type { EnemyType } from '../world/WorldData';
import { Enemy, type EnemyHost, type EnemyOpts } from './Enemy';
import { ENEMY_CONFIGS, type AttackDef } from './EnemyConfig';
import type { Rig } from './models/shared';
import { createGoblinModel } from './models/goblin';
import { createMushroomModel } from './models/mushroom';
import { createWolfModel } from './models/wolf';
import { createSpriteModel } from './models/sprite';
import { createGuardianModel } from './models/guardian';
import { createDragonflyModel } from './models/dragonfly';
import { createLurkerModel } from './models/lurker';
import { createKnightModel } from './models/knight';

const _v = new THREE.Vector3();

/** Goblin: club rusher (swing combo) or spear thrower that keeps its distance. */
class Goblin extends Enemy {
  private spear: boolean;
  constructor(host: EnemyHost, id: string, region: RegionId, x: number, z: number, rig: Rig, opts: EnemyOpts) {
    super(host, ENEMY_CONFIGS.goblin, id, region, x, z, rig, opts);
    this.spear = opts.variant === 'spear';
    if (this.spear) {
      this.attacks = SPEAR_ATTACKS;
      this.cds = SPEAR_ATTACKS.map(() => 0);
      this.maxHp = this.hp = 34;
    }
  }
  protected isRangedAttacker(): boolean {
    return this.spear;
  }
  protected chase(dt: number, dist: number): void {
    if (!this.spear) return super.chase(dt, dist);
    this.facePlayer(6, dt);
    const p = this.player.position;
    if (dist < 5) {
      _v.set(this.position.x - p.x, 0, this.position.z - p.z).normalize();
      this.moveDir(_v.x, _v.z, this.cfg.speed * 0.85, dt);
    } else if (dist > 11) this.moveToward(p.x, p.z, this.cfg.speed, dt);
    else this.strafe(dt, dist, 0.35);
    this.tryAttack(dist);
  }
  protected beginActive(a: AttackDef): void {
    super.beginActive(a);
    if (a.kind === 'shot') this.rig.parts.spear.visible = false;
  }
  protected recoverTick(): void {
    if (this.spear && this.stateT > 0.35) this.rig.parts.spear.visible = true;
  }
  protected afterStaggerStart(): void {
    if (this.spear) this.rig.parts.spear.visible = true;
  }
}
const SPEAR_ATTACKS: AttackDef[] = [
  { id: 'throw', kind: 'shot', windPose: 'throwWind', strikePose: 'throw', windup: 0.8, active: 0.15, recover: 0.8, cooldown: 1.8, damage: 9, minRange: 4.5, maxRange: 18, weight: 1, proj: { speed: 15, count: 1, spread: 0, size: 0.24, color: '#ffd890', gravity: 3, life: 2.2 } },
  { id: 'poke', kind: 'melee', windPose: 'windup2', strikePose: 'strike2', windup: 0.5, active: 0.2, recover: 0.7, cooldown: 1, damage: 8, minRange: 0, maxRange: 2.5, weight: 1, reach: 1.6, radius: 0.9, knock: 5 },
];

/** Hopping spore mushroom. Big ones split in two when they die. */
class Mushroom extends Enemy {
  private big: boolean;
  private hopT = 0.5;
  private crouchT = 0;
  private hopDir = new THREE.Vector3();
  constructor(host: EnemyHost, id: string, region: RegionId, x: number, z: number, rig: Rig, opts: EnemyOpts) {
    super(host, ENEMY_CONFIGS.mushroom, id, region, x, z, rig, opts);
    this.big = opts.variant === 'big';
    if (!this.big) {
      this.attacks = [{ ...ENEMY_CONFIGS.mushroom.attacks[0], radius: 2.2, tele: 2.2, damage: 5, windup: 0.8 }];
    }
  }
  protected xpValue(): number {
    return this.big ? 18 : 7;
  }
  protected onDeath(): void {
    this.ctx.vfx.cloud(_v.copy(this.position).setY(this.position.y + 0.6), this.region === 'swamp' ? '#b070ff' : '#e8a0ff', this.big ? 2.2 : 1.4);
    if (this.big && !this.summoned) {
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * 6.28 + i * Math.PI;
        const m = this.host.spawnSummon('mushroom', this.position.x + Math.cos(a) * 0.9, this.position.z + Math.sin(a) * 0.9, this.region, 'small', false);
        m?.knockAway(Math.cos(a) * 5, Math.sin(a) * 5);
      }
    }
  }
  private leap(dx: number, dz: number, spd: number, vy: number): void {
    this.airborne = true;
    this.vy = vy;
    this.vx = dx * spd;
    this.vz = dz * spd;
    this.yaw = Math.atan2(dx, dz);
  }
  protected onLand(): void {
    this.hopT = 0.35 + Math.random() * 0.45;
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 0.1), { color: '#d8c9a0', count: 4, speed: 1.5, size: 0.25, life: 0.35, additive: false });
  }
  protected wander(dt: number): void {
    if (this.airborne) {
      this.anim = 'air';
      return;
    }
    this.wanderT -= dt;
    if (this.wanderT <= 0) {
      this.wanderT = 1.8 + Math.random() * 2.5;
      const sd = Math.hypot(this.position.x - this.spawn.x, this.position.z - this.spawn.z);
      const a = sd > 6 ? Math.atan2(this.spawn.z - this.position.z, this.spawn.x - this.position.x) : Math.random() * 6.28;
      this.leap(Math.cos(a), Math.sin(a), 1.8, 5.2);
    }
  }
  protected chase(dt: number, dist: number): void {
    if (this.airborne) {
      this.anim = 'air';
      return;
    }
    const p = this.player.position;
    if (this.crouchT > 0) {
      this.anim = 'windup';
      this.crouchT -= dt;
      this.facePlayer(8, dt);
      if (this.crouchT <= 0) this.leap(this.hopDir.x, this.hopDir.z, this.big ? 4.6 : 5.6, this.big ? 6.4 : 7.4);
      return;
    }
    this.facePlayer(8, dt);
    if (this.tryAttack(dist)) return;
    this.hopT -= dt;
    if (this.hopT <= 0 && dist > 2.6) {
      this.crouchT = 0.22;
      this.hopDir.set(p.x - this.position.x, 0, p.z - this.position.z).normalize();
      // zig-zag a bit so hops are not perfectly predictable
      const s = (Math.random() - 0.5) * 0.7;
      const c = Math.cos(s);
      const sn = Math.sin(s);
      this.hopDir.set(this.hopDir.x * c - this.hopDir.z * sn, 0, this.hopDir.x * sn + this.hopDir.z * c);
    } else if (dist <= 2.6) this.strafe(dt, dist, 0.2);
  }
  /** Mushrooms stay put while their spores wind up. */
  protected windupTick(): void {
    this.vx = this.vz = 0;
  }
}

/** Enchanted wolf: circles as part of a pack, then lunges from a telegraphed crouch. */
class Wolf extends Enemy {
  private circleT = 0;
  private lungeAt = 1 + Math.random() * 2.5;
  private circleR = 5 + Math.random() * 2;
  protected chase(dt: number, dist: number): void {
    this.facePlayer(9, dt);
    const p = this.player.position;
    if (dist > 13) {
      this.moveToward(p.x, p.z, this.cfg.speed, dt);
      return;
    }
    const dx = this.position.x - p.x;
    const dz = this.position.z - p.z;
    const d = Math.max(0.1, dist);
    const dir = this.index % 2 ? 1 : -1;
    const radial = (this.circleR - d) * 0.35;
    const mx = (-dz / d) * dir + (dx / d) * radial;
    const mz = (dx / d) * dir + (dz / d) * radial;
    const l = Math.hypot(mx, mz) || 1;
    this.moveDir(mx / l, mz / l, this.cfg.speed * 0.8, dt);
    this.circleT += dt;
    if (this.circleT > this.lungeAt && dist < 8 && dist > 2.5 && this.host.lungeLock <= 0) {
      if (this.tryAttack(dist)) {
        this.host.lungeLock = 1.0;
        this.circleT = 0;
        this.lungeAt = 1.2 + Math.random() * 2.2;
      }
    }
  }
  protected onDashStart(a: AttackDef): void {
    super.onDashStart(a);
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 0.5), { color: '#8ff8ff', count: 10, speed: 3, size: 0.3, life: 0.4 });
  }
}

/** Crystal wisp: floats at range and fires telegraphed shards. */
class Sprite extends Enemy {
  protected isRangedAttacker(): boolean {
    return true;
  }
  protected turnRate(): number {
    return 5;
  }
  protected chase(dt: number, dist: number): void {
    this.facePlayer(5, dt);
    const p = this.player.position;
    if (dist < 6.5) {
      _v.set(this.position.x - p.x, 0, this.position.z - p.z).normalize();
      this.moveDir(_v.x, _v.z, this.cfg.speed, dt);
    } else if (dist > 11) this.moveToward(p.x, p.z, this.cfg.speed, dt);
    else this.strafe(dt, dist, 0.45);
    if (this.cds.every((c) => c <= this.t)) {
      _v.set(this.position.x, this.position.y + 0.8, this.position.z);
      _w2.set(p.x, p.y + 1, p.z);
      if (!this.ctx.physics.lineOfSight(_v, _w2)) return;
    }
    this.tryAttack(dist);
  }
}
const _w2 = new THREE.Vector3();

/** Stone guardian: slow, high poise, heavy telegraphed slam + shockwave. */
class Guardian extends Enemy {
  protected turnRate(): number {
    return 2.2;
  }
  protected preferredDist(): number {
    return 3.4;
  }
  protected onNotice(): void {
    this.ctx.cam.shake(0.12 * this.shakeScale());
  }
}

/** Dragonfly: circles overhead, hovers and winds up, then dives at the spot where you stood. */
class Dragonfly extends Enemy {
  private orbitDir = Math.random() < 0.5 ? 1 : -1;
  private orbitR = 7 + Math.random() * 3;
  private ang = Math.random() * 6.28;
  constructor(host: EnemyHost, id: string, region: RegionId, x: number, z: number, rig: Rig, opts: EnemyOpts) {
    super(host, ENEMY_CONFIGS.dragonfly, id, region, x, z, rig, opts);
    this.cds[0] = Math.random() * 3;
  }
  protected flyHeight(time: number): number {
    if (this.state === 'active') return 0.9;
    if (this.state === 'recover') return 1.0;
    return (this.cfg.hover ?? 2.4) + Math.sin(time * 1.8 + this.index) * 0.3;
  }
  protected chase(dt: number, dist: number): void {
    this.flyRate = 4;
    const p = this.player.position;
    this.ang += this.orbitDir * 0.8 * dt;
    const tx = p.x + Math.sin(this.ang) * this.orbitR;
    const tz = p.z + Math.cos(this.ang) * this.orbitR;
    this.faceToward(p.x, p.z, 4, dt);
    const d = this.moveToward(tx, tz, this.cfg.speed, dt);
    if (d > 20) this.ang = Math.atan2(this.position.x - p.x, this.position.z - p.z);
    this.tryAttack(dist);
  }
  protected turnRate(): number {
    return 5;
  }
  protected onWindupStart(): void {
    this.flyRate = 6;
  }
  protected beginActive(a: AttackDef): void {
    super.beginActive(a);
    this.flyRate = 10;
  }
  protected recoverTick(): void {
    this.flyRate = 5;
  }
  protected onDashHit(): void {
    this.stateT = Math.max(this.stateT, 0.45);
  }
}

/** Swamp lurker: hides submerged, ambushes from close range, spits poison globs and stomps. */
class Lurker extends Enemy {
  private attackCount = 0;
  private emergeCd = 0;
  private bubbleT = 0;
  constructor(host: EnemyHost, id: string, region: RegionId, x: number, z: number, rig: Rig, opts: EnemyOpts) {
    super(host, ENEMY_CONFIGS.lurker, id, region, x, z, rig, opts);
    this.goHidden();
  }
  private goHidden(): void {
    this.hidden = true;
    this.obj.visible = false;
    this.ctx.combat.unregister(this);
    this.setState('idle');
    this.attackCount = 0;
    this.anim = 'hidden';
  }
  setVisible(v: boolean): void {
    this.obj.visible = v && !this.hidden;
  }
  protected hiddenTick(dt: number): void {
    this.emergeCd -= dt;
    const d = this.dist2P();
    this.bubbleT -= dt;
    if (this.bubbleT <= 0 && d < 35) {
      this.bubbleT = 0.8 + Math.random() * 0.5;
      _v.set(this.position.x, this.ctx.physics.terrainHeight(this.position.x, this.position.z) + 0.15, this.position.z);
      this.ctx.vfx.burst(_v, { color: '#bfeaff', count: 4, speed: 1.3, size: 0.28, life: 0.7, up: 0.9, gravity: -1, additive: false });
      this.ctx.vfx.ring(_v, { color: '#9fdcd0', radius: 0.9, duration: 0.7 });
    }
    if (this.emergeCd <= 0 && this.player.alive && d < 11) this.emerge();
  }
  private emerge(): void {
    const P = this.player.position;
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * 6.28;
      const x = P.x + Math.cos(a) * 6.5;
      const z = P.z + Math.sin(a) * 6.5;
      if (this.ctx.physics.walkable(x, z) && Math.hypot(x - this.spawn.x, z - this.spawn.z) < this.cfg.leash) {
        this.position.set(x, this.ctx.physics.groundHeight(x, z, 99, 0.5), z);
        break;
      }
    }
    this.hidden = false;
    this.obj.visible = true;
    this.ctx.combat.register(this);
    this.hurtImmune = 0.6;
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 0.3), { color: '#bfeaff', count: 22, speed: 4, size: 0.4, life: 0.7, up: 0.7, additive: false });
    this.ctx.vfx.ring(_v.copy(this.position), { color: '#9fdcd0', radius: 2.4, duration: 0.5 });
    this.alertT = 0.9;
    this.setState('notice');
    this.attackCount = 0;
  }
  private beginSubmerge(): void {
    this.cancelTeles();
    this.cur = null;
    this.setState('submerge');
  }
  protected think(dt: number): void {
    if (this.state === 'submerge') {
      this.stateT += dt;
      this.anim = 'hidden';
      if (this.stateT > 0.7) {
        this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 0.3), { color: '#bfeaff', count: 14, speed: 3, size: 0.35, life: 0.6, additive: false });
        this.goHidden();
        this.emergeCd = 2.2 + Math.random() * 1.5;
        this.spawn.copy(this.position);
      }
      return;
    }
    if (this.state === 'return') {
      this.beginSubmerge();
      return;
    }
    super.think(dt);
  }
  protected endActive(a: AttackDef, dist: number): void {
    this.attackCount++;
    super.endActive(a, dist);
  }
  protected chase(dt: number, dist: number): void {
    if (this.attackCount >= 3 && this.state === 'chase') return this.beginSubmerge();
    this.facePlayer(5, dt);
    const p = this.player.position;
    const stompReady = this.cds[1] <= this.t;
    const want = stompReady ? 3.4 : 8;
    if (dist > want + 0.6) this.moveToward(p.x, p.z, this.cfg.speed, dt);
    else if (dist < 3 && !stompReady) {
      _v.set(this.position.x - p.x, 0, this.position.z - p.z).normalize();
      this.moveDir(_v.x, _v.z, this.cfg.speed * 0.7, dt);
    } else this.strafe(dt, dist, 0.25);
    this.tryAttack(dist);
  }
  protected isRangedAttacker(): boolean {
    return true;
  }
  protected afterStaggerStart(): void {
    if (Math.random() < 0.15) this.attackCount = 3;
  }
}

/** Hollow Knight: shield up against light frontal hits; heavy attacks and spells break the guard. */
class Knight extends Enemy {
  private blockT = 0;
  private blockCool = 1;
  private blockHits = 0;
  private blocking = false;
  protected think(dt: number): void {
    if (this.state !== 'chase') this.blocking = false;
    super.think(dt);
  }
  protected turnRate(): number {
    return 5.5;
  }
  protected preferredDist(): number {
    return 2.1;
  }
  protected absorb(amount: number, source: string): boolean {
    if (!this.blocking || this.state !== 'chase') return false;
    const p = this.player.position;
    const dx = p.x - this.position.x;
    const dz = p.z - this.position.z;
    const d = Math.hypot(dx, dz) || 1;
    if ((dx * this.fwdX + dz * this.fwdZ) / d < 0.3) return false;
    _v.set(this.position.x + this.fwdX * 0.8, this.position.y + 1.2, this.position.z + this.fwdZ * 0.8);
    if (source === 'melee') {
      this.ctx.vfx.hitSpark(_v, '#ffffff', false);
      this.barT = 3;
      this.kb.set(-dx / d * 1.5, 0, -dz / d * 1.5);
      this.blockHits++;
      if (this.blockHits >= 2) {
        this.blocking = false;
        this.blockT = 0;
        this.blockCool = 2.5;
        const a = this.attacks[0];
        if (d < a.maxRange + 0.6) {
          this.startAttack(a);
          this.cds[0] = this.t + 1.5;
          this.stateT = a.windup * 0.35;
        }
      }
      return true;
    }
    // guard break
    void amount;
    this.ctx.vfx.hitSpark(_v, '#ffd84d', true);
    this.blocking = false;
    this.blockT = 0;
    this.blockCool = 3.5;
    this.hurtDur = 1.0;
    this.hurtAnim = 'stagger';
    return false;
  }
  protected chase(dt: number, dist: number): void {
    this.facePlayer(this.turnRate(), dt);
    const p = this.player.position;
    this.blockCool -= dt;
    if (this.blockT > 0) {
      this.blocking = true;
      this.anim = 'block';
      this.blockT -= dt;
      if (dist > 2.8) this.moveToward(p.x, p.z, this.cfg.speed * 0.5, dt);
      else this.strafe(dt, dist, 0.2);
      if (this.blockT <= 0) {
        this.blocking = false;
        this.blockCool = 2.2;
      }
      return;
    }
    this.blocking = false;
    if (dist < 8 && dist > 2.4 && this.blockCool <= 0 && Math.random() < dt * 0.9) {
      this.blockT = 1.4 + Math.random() * 0.8;
      this.blockHits = 0;
    }
    if (dist > this.preferredDist()) this.moveToward(p.x, p.z, this.cfg.speed, dt);
    else this.strafe(dt, dist, 0.25);
    this.tryAttack(dist);
  }
}

// ---------------------------------------------------------------- factory

type Ctor = new (host: EnemyHost, id: string, region: RegionId, x: number, z: number, rig: Rig, opts: EnemyOpts) => Enemy;

function plain(type: EnemyType): Ctor {
  return class extends Enemy {
    constructor(host: EnemyHost, id: string, region: RegionId, x: number, z: number, rig: Rig, opts: EnemyOpts) {
      super(host, ENEMY_CONFIGS[type], id, region, x, z, rig, opts);
    }
  };
}

const CLASSES: Record<EnemyType, Ctor> = {
  goblin: Goblin,
  mushroom: Mushroom,
  wolf: class extends Wolf {
    constructor(host: EnemyHost, id: string, region: RegionId, x: number, z: number, rig: Rig, opts: EnemyOpts) {
      super(host, ENEMY_CONFIGS.wolf, id, region, x, z, rig, opts);
    }
  },
  sprite: class extends Sprite {
    constructor(host: EnemyHost, id: string, region: RegionId, x: number, z: number, rig: Rig, opts: EnemyOpts) {
      super(host, ENEMY_CONFIGS.sprite, id, region, x, z, rig, opts);
    }
  },
  guardian: class extends Guardian {
    constructor(host: EnemyHost, id: string, region: RegionId, x: number, z: number, rig: Rig, opts: EnemyOpts) {
      super(host, ENEMY_CONFIGS.guardian, id, region, x, z, rig, opts);
    }
  },
  dragonfly: Dragonfly,
  lurker: Lurker,
  knight: class extends Knight {
    constructor(host: EnemyHost, id: string, region: RegionId, x: number, z: number, rig: Rig, opts: EnemyOpts) {
      super(host, ENEMY_CONFIGS.knight, id, region, x, z, rig, opts);
    }
  },
};
void plain;

function makeRig(type: EnemyType, region: RegionId, variant: string | undefined): Rig {
  switch (type) {
    case 'goblin':
      return createGoblinModel(variant === 'spear' ? 'spear' : 'club');
    case 'mushroom':
      if (region === 'swamp') return createMushroomModel(variant === 'small' ? '#4fc8a8' : '#8a4fd0', '#d8ff9a', true);
      return createMushroomModel(variant === 'small' ? '#f08a30' : '#e0453a', '#fff4e0', false);
    case 'wolf':
      if (region === 'valley') return createWolfModel('#8f78d8', '#ff9cf0');
      if (region === 'plains') return createWolfModel('#8a909c', '#7fffd0');
      return createWolfModel('#5f78a8', '#6ff0ff');
    case 'sprite':
      return region === 'castle' ? createSpriteModel('#b66bff', '#ffe0ff') : createSpriteModel('#4fd2ff', '#e0ffff');
    case 'guardian':
      return region === 'castle' ? createGuardianModel('#d27bff', '#6e6a82') : createGuardianModel('#5ff0d0', '#8f9a92');
    case 'dragonfly':
      return region === 'swamp' ? createDragonflyModel('#a8c83a', '#ffe27a', '#9cff9c') : createDragonflyModel();
    case 'lurker':
      return createLurkerModel();
    case 'knight':
      return createKnightModel();
  }
}

export function createEnemy(host: EnemyHost, type: EnemyType, id: string, region: RegionId, x: number, z: number, opts: EnemyOpts = {}): Enemy {
  const o = { ...opts };
  if (type === 'mushroom') {
    o.scale = o.variant === 'big' ? 1.5 : o.variant === 'small' ? 0.65 : 1;
    o.hp = o.variant === 'big' ? 60 : 20;
  }
  const rig = makeRig(type, region, o.variant);
  const e = new CLASSES[type](host, id, region, x, z, rig, o);
  return e;
}
