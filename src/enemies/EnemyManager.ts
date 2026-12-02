import * as THREE from 'three';
import { hasFlag } from '../game/GameState';
import { mulberry32 } from '../core/noise';
import type { RegionId } from '../core/types';
import { BOSSES, SPAWNS, type EnemyType, type SpawnDef } from '../world/WorldData';
import type { Boss } from './Boss';
import { createBoss } from './bosses';
import { createEnemy } from './archetypes';
import type { Enemy, EnemyHost, EnemyOpts } from './Enemy';
import { Hazards } from './Hazards';
import type { BossStatus, EnemyContext } from './EnemyTypes';

export type { EnemyContext, BossStatus } from './EnemyTypes';

const SLEEP_DIST = 100;
const HIDE_DIST = 90;
const SHADOW_DIST = 45;

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Spawns and updates every enemy and boss. Enemies beyond ~120 m sleep (no AI/animation),
 * beyond ~180 m they are hidden. Enemies only come back through resetAll().
 */
export class EnemyManager implements EnemyHost {
  activeBoss: BossStatus | null = null;
  readonly ctx: EnemyContext;
  readonly hazards: Hazards;
  readonly awake: Enemy[] = [];
  attackSlots = 0;
  lungeLock = 0;
  private enemies: Enemy[] = [];
  private bosses = new Map<string, Boss>();
  private defeated = new Set<string>();
  private spawned = false;
  private summonSeq = 0;
  private inCombatFlag = false;

  constructor(ctx: EnemyContext) {
    this.ctx = ctx;
    this.hazards = new Hazards(ctx);
  }

  /** True if any enemy is currently aggro on the player (for music). */
  get inCombat(): boolean {
    return this.inCombatFlag;
  }

  spawnAll(): void {
    if (this.spawned) return;
    this.spawned = true;
    for (const def of SPAWNS) {
      if (def.activeFlag && !hasFlag(def.activeFlag)) continue;
      this.spawnGroup(def);
    }
    this.syncBosses();
  }

  /** Clear everything and respawn (new game, continue, respawn after death). */
  resetAll(): void {
    for (const e of this.enemies) e.dispose();
    this.enemies.length = 0;
    this.awake.length = 0;
    for (const b of this.bosses.values()) b.dispose();
    this.bosses.clear();
    this.defeated.clear();
    this.hazards.clear();
    this.ctx.combat.clearProjectiles();
    this.activeBoss = null;
    this.inCombatFlag = false;
    this.spawned = false;
    this.attackSlots = 0;
    this.lungeLock = 0;
    this.spawnAll();
  }

  private spawnGroup(def: SpawnDef): void {
    const rng = mulberry32(hash(def.id));
    const phys = this.ctx.physics;
    for (let i = 0; i < def.count; i++) {
      let x = def.pos[0];
      let z = def.pos[1];
      for (let k = 0; k < 14; k++) {
        const a = rng() * Math.PI * 2;
        const r = def.count === 1 ? 0 : Math.sqrt(rng()) * def.radius;
        const cx = def.pos[0] + Math.cos(a) * r;
        const cz = def.pos[1] + Math.sin(a) * r;
        const wet = def.type !== 'lurker' && phys.terrainHeight(cx, cz) < phys.waterLevel(cx, cz) + 0.1;
        if (phys.walkable(cx, cz) && !wet) {
          x = cx;
          z = cz;
          break;
        }
      }
      const opts: EnemyOpts = { group: def.id, index: i };
      if (def.type === 'goblin') opts.variant = rng() < 0.3 ? 'spear' : 'club';
      if (def.type === 'mushroom') opts.variant = i % 3 === 0 ? 'big' : 'small';
      const e = createEnemy(this, def.type, `${def.id}_${i}`, def.region, x, z, opts);
      this.enemies.push(e);
    }
  }

  spawnSummon(type: EnemyType, x: number, z: number, region: RegionId, variant?: string, summoned = true): Enemy | null {
    const e = createEnemy(this, type, `summon_${type}_${this.summonSeq++}`, region, x, z, { variant, summoned, index: this.summonSeq });
    this.enemies.push(e);
    this.ctx.vfx.burst(new THREE.Vector3(x, e.position.y + 0.6, z), { color: e.cfg.deathColor, count: 12, speed: 3, size: 0.4, life: 0.5 });
    return e;
  }

  alertAllies(src: Enemy): void {
    if (!src.group) return;
    for (const e of this.enemies) {
      if (e !== src && e.group === src.group && e.alive) {
        const dx = e.position.x - src.position.x;
        const dz = e.position.z - src.position.z;
        if (dx * dx + dz * dz < 16 * 16) e.alert();
      }
    }
  }

  /** Create bosses whose requirements are met; drop ones that were defeated. */
  private syncBosses(): void {
    for (const def of BOSSES) {
      const done = hasFlag(def.defeatedFlag);
      const ready = !done && !this.defeated.has(def.id) && (!def.requiresFlag || hasFlag(def.requiresFlag));
      const b = this.bosses.get(def.id);
      if (ready && !b) {
        this.bosses.set(def.id, createBoss(this, def));
      } else if (b && !ready && b.alive && !b.fighting) {
        b.dispose();
        this.bosses.delete(def.id);
      }
    }
  }

  update(dt: number, time: number): void {
    if (!this.spawned) this.spawnAll();
    dt = Math.min(dt, 0.05);
    const P = this.ctx.player.position;
    this.syncBosses();
    this.lungeLock = Math.max(0, this.lungeLock - dt);

    // wake/sleep, attack-slot census
    this.awake.length = 0;
    this.attackSlots = 0;
    let combat = false;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.removed) {
        e.dispose();
        this.enemies.splice(i, 1);
        continue;
      }
      const dx = e.position.x - P.x;
      const dz = e.position.z - P.z;
      const d2 = dx * dx + dz * dz;
      const awake = d2 < SLEEP_DIST * SLEEP_DIST;
      e.setVisible(d2 < HIDE_DIST * HIDE_DIST);
      e.setShadow(d2 < SHADOW_DIST * SHADOW_DIST);
      if (awake || e.state === 'dead') {
        this.awake.push(e);
        if (e.state === 'windup' || e.state === 'active') this.attackSlots++;
        if (e.aggro && e.alive) combat = true;
      }
    }
    for (const e of this.enemies) e.update(dt, time, this.awake.includes(e));
    // bosses
    let active: BossStatus | null = null;
    for (const [id, b] of this.bosses) {
      if (b.removed) {
        b.dispose();
        this.bosses.delete(id);
        this.defeated.add(id);
        continue;
      }
      const dx = b.position.x - P.x;
      const dz = b.position.z - P.z;
      const near = dx * dx + dz * dz < 110 * 110 || b.fighting;
      b.setVisible(near);
      b.setShadow(dx * dx + dz * dz < 70 * 70);
      b.update(dt, time, near);
      if (b.fighting && b.alive) {
        active = b.status;
        combat = true;
      }
    }
    this.activeBoss = active;
    this.inCombatFlag = combat;
    this.hazards.update(dt);
  }
}
