import * as THREE from 'three';
import type { BossDef } from '../world/WorldData';
import { Boss } from './Boss';
import type { EnemyHost } from './Enemy';
import { createThornmawModel } from './models/bossThornmaw';
import { createColossusModel } from './models/bossColossus';
import { createMireQueenModel } from './models/bossMire';
import { createHollowKingModel } from './models/bossKing';

const _v = new THREE.Vector3();
const TAU = Math.PI * 2;

// =====================================================================================
// THORNMAW the Bramble Troll
// =====================================================================================
class Thornmaw extends Boss {
  private summonCd = 0;
  constructor(host: EnemyHost, def: BossDef) {
    super(host, def, { hp: 600, speed: 3.4, radius: 1.8, height: 5, thresholds: [0.5], arenaColor: '#9bff6a', deathColor: '#8ee04a' }, createThornmawModel(), def.name);
  }
  protected bossFrame(dt: number): void {
    this.summonCd -= dt;
    this.enrage += ((this.phase >= 2 ? 1 : 0) - this.enrage) * Math.min(1, dt * 2);
    this.applyEnrage('#ff2a10');
  }
  protected *onPhase(): Generator<number> {
    this.speedMul = 1.35;
    this.tm = 0.8;
    this.anim = 'roar';
    this.ctx.cam.shake(0.8);
    this.ctx.vfx.ring(_v.copy(this.position), { color: '#ff4a20', radius: 12, duration: 0.8 });
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 3), { color: '#ff6a30', count: 40, speed: 7, size: 0.6, life: 0.9 });
    yield 1.1;
    this.anim = 'summon';
    this.summon('goblin', 2, 12, 17);
    this.summonCd = 22;
    yield 1.0;
  }
  protected pickAttack(): Generator<number> {
    if (this.phase >= 2) {
      if (this.summonCd <= 0 && this.liveSummons() === 0) {
        this.summonCd = 22;
        return this.summonAttack();
      }
      switch (this.pick([['slam', 3], ['sweep', 2.5], ['burst', 2], ['roots', 3]])) {
        case 'slam': return this.slamCombo();
        case 'sweep': return this.sweep();
        case 'burst': return this.thornBurst();
        default: return this.roots();
      }
    }
    switch (this.pick([['slam', 3], ['sweep', 2.5], ['burst', 2]])) {
      case 'slam': return this.slam();
      case 'sweep': return this.sweep();
      default: return this.thornBurst();
    }
  }
  private *slam(): Generator<number> {
    yield* this.approach(5.4, 3.5);
    this.anim = 'slamWind';
    this.turn = 9;
    yield 0.28;
    this.turn = 0;
    const p = this.ahead(4.5);
    const fx = p.x, fz = p.z;
    this.tele(fx, fz, 3.5, this.W(0.85, 0.6), '#ff4030');
    yield this.W(0.85, 0.6);
    this.anim = 'slam';
    this.blast(fx, fz, 3.5, 26, 10, 'Thornmaw club', '#c8e07a', 0.7);
    yield this.R(0.3);
    this.anim = 'recover';
    yield this.R(1.0);
  }
  private *slamCombo(): Generator<number> {
    yield* this.slam();
    if (this.dist2P() < 9) yield* this.sweep();
  }
  private *sweep(): Generator<number> {
    yield* this.approach(4.6, 3.5);
    this.anim = 'sweepWind';
    this.turn = 9;
    yield 0.22;
    this.turn = 0;
    const c = this.ahead(2.8);
    this.tele(c.x, c.z, 4.4, this.W(0.8, 0.6), '#ff4030');
    yield this.W(0.8, 0.6);
    this.anim = 'sweep';
    this.ctx.vfx.slashArc(_v.copy(this.position).setY(this.position.y + 1.6), this.yaw, { color: '#d9f08a', radius: 6, arc: 2.8, duration: 0.3 });
    let hit = false;
    for (let i = 0; i < 6; i++) {
      const a = this.yaw + (i - 2.5) * 0.5;
      _v.set(this.position.x + Math.sin(a) * 3.8, this.position.y + 1, this.position.z + Math.cos(a) * 3.8);
      if (!hit && this.ctx.combat.hitPlayerSphere(_v, 1.9, 19, 'Thornmaw sweep', 9) > 0) hit = true;
      yield 0.045;
    }
    this.ctx.cam.shake(0.35);
    yield this.R(0.2);
    this.anim = 'recover';
    yield this.R(1.0);
  }
  private *thornBurst(): Generator<number> {
    this.anim = 'burstWind';
    this.turn = 4;
    this.tele(this.position.x, this.position.z, 3.2, this.W(0.8, 0.6), '#9bff6a');
    yield this.W(0.8, 0.6);
    const rings = this.phase >= 2 ? 2 : 1;
    for (let r = 0; r < rings; r++) {
      this.anim = 'burst';
      this.ctx.cam.shake(0.3);
      const n = 14;
      const off = r * (Math.PI / n) + Math.random();
      for (let i = 0; i < n; i++) {
        const a = off + (i / n) * TAU;
        this.shoot(this.position.x + Math.sin(a) * 2, this.position.y + 1.0, this.position.z + Math.cos(a) * 2, a, 8 + r * 1.5, 11, 0.32, '#a6e04a', { life: 2.6, flat: true });
      }
      this.ctx.vfx.ring(_v.copy(this.position), { color: '#a6e04a', radius: 4, duration: 0.4 });
      yield 0.55;
    }
    this.anim = 'recover';
    yield this.R(1.0);
  }
  private *roots(): Generator<number> {
    this.anim = 'burstWind';
    this.turn = 3;
    yield this.W(0.6, 0.5);
    this.anim = 'burst';
    const P = this.player;
    for (let i = 0; i < 6; i++) {
      const lead = i === 0 ? 0 : 0.5;
      const x = P.position.x + P.velocity.x * lead;
      const z = P.position.z + P.velocity.z * lead;
      this.host.hazards.groundStrike(x, z, 1.9, 0.85, 16, '#b8e04a', 'Bramble roots', '#6a4a2a', 7);
      yield 0.5;
    }
    yield 0.9;
    this.anim = 'recover';
    yield this.R(0.6);
  }
  private *summonAttack(): Generator<number> {
    this.turn = 0;
    this.anim = 'summon';
    this.ctx.cam.shake(0.4);
    yield 0.8;
    this.summon('goblin', 2, 12, 17);
    yield 1.0;
  }
}

// =====================================================================================
// THE PRISM COLOSSUS
// =====================================================================================
class Colossus extends Boss {
  private armorOn = true;
  constructor(host: EnemyHost, def: BossDef) {
    super(host, def, { hp: 1100, speed: 2.7, radius: 2.0, height: 5.5, thresholds: [0.6, 0.3], arenaColor: '#b48cff', deathColor: '#e69bff' }, createColossusModel(), def.name);
  }
  protected bossFrame(dt: number): void {
    this.enrage += ((this.phase >= 3 ? 1 : 0) - this.enrage) * Math.min(1, dt * 2);
    this.applyEnrage('#ff5ae8', 0.0);
  }
  protected *onPhase(np: number): Generator<number> {
    this.anim = 'roar';
    this.ctx.cam.shake(0.8);
    this.ctx.vfx.ring(_v.copy(this.position), { color: '#ffb0ff', radius: 14, duration: 0.8 });
    if (np === 2) {
      this.rig.parts.orbit.visible = true;
      this.speedMul = 1.1;
      this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 3), { color: '#9fdcff', count: 40, speed: 7, size: 0.6, life: 0.9 });
      yield 1.0;
      this.anim = 'summon';
      this.summon('sprite', 2, 9, 14, undefined);
      yield 1.0;
    } else {
      this.shatterArmor();
      this.speedMul = 1.5;
      this.tm = 0.8;
      yield 1.4;
    }
  }
  private shatterArmor(): void {
    if (!this.armorOn) return;
    this.armorOn = false;
    this.rig.parts.armor.visible = false;
    this.rig.parts.armArmor0.visible = false;
    this.rig.parts.armArmor1.visible = false;
    this.ctx.cam.shake(1);
    _v.copy(this.position).setY(this.position.y + 2.5);
    this.ctx.vfx.burst(_v, { color: '#8c88a8', count: 60, speed: 9, size: 0.8, life: 1.1, gravity: 8, additive: false, up: 0.5 });
    this.ctx.vfx.burst(_v, { color: '#ffffff', count: 30, speed: 7, size: 0.5, life: 0.7 });
    this.ctx.vfx.ring(_v.copy(this.position), { color: '#ffffff', radius: 12, duration: 0.7 });
  }
  protected pickAttack(): Generator<number> {
    const opts: [string, number][] = [['slam', 3], ['fan', 2.5], ['punch', 2.5]];
    if (this.phase >= 2) opts.push(['spiral', 2.5]);
    if (this.phase >= 3) opts.push(['rain', 3]);
    switch (this.pick(opts)) {
      case 'slam': return this.slam();
      case 'fan': return this.fan();
      case 'punch': return this.punch();
      case 'spiral': return this.spiral();
      default: return this.rain();
    }
  }
  private *slam(): Generator<number> {
    yield* this.approach(5.4, 3.5);
    this.anim = 'slamWind';
    this.turn = 9;
    yield 0.28;
    this.turn = 0;
    const p = this.ahead(4.2);
    const fx = p.x, fz = p.z;
    this.tele(fx, fz, 3.6, this.W(0.95, 0.7), '#ff60ff');
    yield this.W(0.95, 0.7);
    this.anim = 'slam';
    this.blast(fx, fz, 3.6, 28, 10, 'Colossus slam', '#c8a8ff', 0.8);
    const gy = this.ctx.physics.terrainHeight(fx, fz);
    this.host.hazards.ring(fx, gy, fz, 3.6, 13, 8, 15, '#d8b8ff', 'Prism shockwave', true);
    if (this.phase >= 3) {
      yield 0.5;
      this.host.hazards.ring(fx, gy, fz, 3.6, 13, 8, 15, '#ff9aff', 'Prism shockwave', true);
    }
    yield this.R(0.4);
    this.anim = 'recover';
    yield this.R(1.0);
  }
  private *punch(): Generator<number> {
    yield* this.approach(4.4, 3.5);
    const n = this.phase >= 2 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      this.anim = 'punchWind';
      this.turn = 9;
      yield 0.2;
      this.turn = 0;
      const p = this.ahead(3.2);
      const fx = p.x, fz = p.z;
      this.tele(fx, fz, 2.5, this.W(i ? 0.5 : 0.7, 0.45), '#ff60ff');
      yield this.W(i ? 0.5 : 0.7, 0.45);
      this.anim = 'punch';
      this.blast(fx, fz, 2.5, 22, 9, 'Colossus fist', '#c8a8ff', 0.5);
      yield 0.25;
    }
    this.anim = 'recover';
    yield this.R(1.0);
  }
  private *fan(): Generator<number> {
    this.anim = 'cast';
    this.turn = 6;
    yield this.W(0.85, 0.6);
    const volleys = this.phase >= 2 ? 3 : 2;
    for (let v = 0; v < volleys; v++) {
      this.anim = 'fan';
      const base = this.yawToPlayer();
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * 0.12;
        this.shoot(this.position.x + Math.sin(a) * 1.6, this.position.y + 3.4, this.position.z + Math.cos(a) * 1.6, a, 12, 10, 0.34, i % 2 ? '#e66be0' : '#6fe0ff', { life: 2.6 });
      }
      this.ctx.cam.shake(0.15);
      yield 0.2;
      this.anim = 'cast';
      yield 0.55;
    }
    this.anim = 'recover';
    yield this.R(0.9);
  }
  private *spiral(): Generator<number> {
    this.anim = 'cast';
    this.turn = 0;
    this.tele(this.position.x, this.position.z, 3, this.W(0.7, 0.6), '#9fe0ff');
    yield this.W(0.7, 0.6);
    this.anim = 'summon';
    let a = Math.random() * TAU;
    for (let i = 0; i < 26; i++) {
      for (let k = 0; k < 3; k++) {
        const b = a + (k / 3) * TAU;
        this.shoot(this.position.x + Math.sin(b) * 1.8, this.position.y + 2.6, this.position.z + Math.cos(b) * 1.8, b, 8.5, 8, 0.3, k % 2 ? '#e66be0' : '#6fe0ff', { life: 3, flat: true });
      }
      a += 0.33;
      yield 0.1;
    }
    this.anim = 'recover';
    yield this.R(1.2);
  }
  private *rain(): Generator<number> {
    this.anim = 'cast';
    this.turn = 4;
    yield this.W(0.6, 0.5);
    const P = this.player;
    for (let i = 0; i < 7; i++) {
      const lead = i < 2 ? 0 : 0.45;
      const x = P.position.x + P.velocity.x * lead + (Math.random() - 0.5) * 3;
      const z = P.position.z + P.velocity.z * lead + (Math.random() - 0.5) * 3;
      this.host.hazards.groundStrike(x, z, 2.0, 0.85, 15, '#e67bff', 'Crystal eruption', '#8cd8ff', 7);
      yield 0.4;
    }
    yield 0.9;
    this.anim = 'recover';
    yield this.R(0.6);
  }
}

// =====================================================================================
// MORWEN the Mire Queen
// =====================================================================================
class MireQueen extends Boss {
  private atkCount = 0;
  constructor(host: EnemyHost, def: BossDef) {
    super(host, def, { hp: 1500, speed: 2.4, radius: 2.2, height: 4.5, thresholds: [0.5], arenaColor: '#6fffd0', deathColor: '#7ffff0' }, createMireQueenModel(), def.name);
  }
  protected bossFrame(dt: number): void {
    this.enrage += ((this.phase >= 2 ? 1 : 0) - this.enrage) * Math.min(1, dt * 2);
    this.applyEnrage('#30ffc0');
  }
  protected *onPhase(): Generator<number> {
    this.speedMul = 1.25;
    this.tm = 0.85;
    this.anim = 'summon';
    this.ctx.cam.shake(0.7);
    this.ctx.vfx.ring(_v.copy(this.position), { color: '#6fffd0', radius: 14, duration: 0.9 });
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 3), { color: '#7ffff0', count: 40, speed: 7, size: 0.6, life: 0.9 });
    yield 1.2;
    this.summon('lurker', 2, 9, 15);
    yield 0.8;
  }
  protected pickAttack(): Generator<number> {
    this.atkCount++;
    if (this.phase >= 2) {
      if (this.atkCount % 3 === 0) return this.submerge();
      if (this.liveSummons() === 0 && this.atkCount % 5 === 0) return this.summonLurkers();
      switch (this.pick([['vine', 3], ['volley', 2], ['pools', 2]])) {
        case 'vine': return this.vines();
        case 'volley': return this.volley();
        default: return this.pools();
      }
    }
    return this.pick([['volley', 3], ['pools', 2.5]]) === 'volley' ? this.volley() : this.pools();
  }
  /** She glides to keep a casting distance. */
  private *kite(): Generator<number> {
    let t = 0;
    while (t < 0.9 && this.dist2P() < 7) {
      const p = this.player.position;
      _v.set(this.position.x - p.x, 0, this.position.z - p.z).normalize();
      this.moveDir(_v.x, _v.z, this.cfg.speed * this.speedMul, this.dtNow);
      t += this.dtNow;
      yield 0;
    }
  }
  private *volley(): Generator<number> {
    yield* this.kite();
    this.turn = 6;
    const bursts = this.phase >= 2 ? 4 : 3;
    for (let b = 0; b < bursts; b++) {
      this.anim = 'cast';
      yield this.W(0.6, 0.45);
      this.anim = 'volley';
      const base = this.yawToPlayer();
      for (let i = -1; i <= 1; i++) {
        const a = base + i * 0.17;
        this.shoot(this.position.x + Math.sin(a) * 1.2, this.position.y + 3.6, this.position.z + Math.cos(a) * 1.2, a, 10.5, 11, 0.36, '#8aff5a', {
          life: 3,
          onImpact: (p) => {
            const P = this.player.position;
            if (Math.hypot(P.x - p.x, P.z - p.z) < 1.8) this.player.applyStatus('poison', 3, 1);
            this.ctx.vfx.cloud(p, '#7fe05a', 1.2);
          },
        });
      }
      yield 0.3;
    }
    this.anim = 'recover';
    yield this.R(1.1);
  }
  private *pools(): Generator<number> {
    this.anim = 'pool';
    this.turn = 4;
    yield this.W(0.7, 0.5);
    const P = this.player.position;
    const spots: [number, number][] = [[P.x, P.z]];
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * TAU;
      spots.push([P.x + Math.cos(a) * (3.5 + Math.random() * 4), P.z + Math.sin(a) * (3.5 + Math.random() * 4)]);
    }
    const R = this.def.arenaRadius - 3;
    for (const [sx, sz] of spots) {
      let x = sx, z = sz;
      const dx = x - this.arenaC.x, dz = z - this.arenaC.y;
      const d = Math.hypot(dx, dz);
      if (d > R) { x = this.arenaC.x + (dx / d) * R; z = this.arenaC.y + (dz / d) * R; }
      this.host.hazards.groundStrike(x, z, 3, 0.95, 10, '#8aff5a', 'Mire pool', null, 5, () => this.host.hazards.poisonZone(x, z, 3, 6.5, 0, '#6fd84a'));
      yield 0.25;
    }
    yield 1.0;
    this.anim = 'recover';
    yield this.R(1.0);
  }
  private *vines(): Generator<number> {
    this.anim = 'slam';
    this.turn = 4;
    yield this.W(0.6, 0.5);
    const P = this.player;
    for (let i = 0; i < 5; i++) {
      const lead = i === 0 ? 0 : 0.5;
      this.host.hazards.groundStrike(P.position.x + P.velocity.x * lead, P.position.z + P.velocity.z * lead, 2.1, 0.85, 18, '#4fd04a', 'Mire vines', '#2f7a3a', 8);
      yield 0.55;
    }
    // close-range thrash
    this.tele(this.position.x, this.position.z, 5, 0.8, '#4fd04a');
    yield 0.8;
    this.blast(this.position.x, this.position.z, 5, 16, 10, 'Thrashing roots', '#4fd04a', 0.5);
    yield this.R(0.8);
  }
  private *submerge(): Generator<number> {
    this.turn = 0;
    this.anim = 'submerge';
    this.cancelTeles();
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 0.5), { color: '#a8f0e0', count: 30, speed: 5, size: 0.5, life: 0.8, additive: false });
    for (let t = 0; t < 1; t += this.dtNow) {
      this.yOffset = Math.min(1, t) * 7;
      yield 0;
    }
    this.yOffset = 7;
    this.hidden = true;
    this.ctx.combat.unregister(this);
    this.obj.visible = false;
    yield 1.0;
    // reappear somewhere else in the arena, away from the player
    const R = this.def.arenaRadius - 6;
    const P = this.player.position;
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * TAU;
      const r = 5 + Math.random() * (R - 5);
      const x = this.arenaC.x + Math.cos(a) * r;
      const z = this.arenaC.y + Math.sin(a) * r;
      if (Math.hypot(x - P.x, z - P.z) > 7 || i === 9) {
        this.position.set(x, this.ctx.physics.terrainHeight(x, z), z);
        break;
      }
    }
    this.hidden = false;
    this.obj.visible = true;
    this.ctx.combat.register(this);
    this.ctx.vfx.ring(_v.copy(this.position), { color: '#a8f0e0', radius: 6, duration: 0.6 });
    this.ctx.vfx.burst(_v.setY(this.position.y + 0.5), { color: '#ffb0d8', count: 30, speed: 6, size: 0.5, life: 0.8 });
    this.ctx.cam.shake(0.3);
    for (let t = 0; t < 0.9; t += this.dtNow) {
      this.yOffset = (1 - Math.min(1, t / 0.9)) * 7;
      yield 0;
    }
    this.yOffset = 0;
    this.anim = 'cast';
    yield 0.3;
    yield* this.vines();
  }
  private *summonLurkers(): Generator<number> {
    this.turn = 0;
    this.anim = 'summon';
    yield 1.0;
    this.summon('lurker', 2, 9, 15);
    yield 1.0;
  }
}

// =====================================================================================
// MALGRATH the Hollow King
// =====================================================================================
class HollowKing extends Boss {
  private knightCd = 0;
  constructor(host: EnemyHost, def: BossDef) {
    super(host, def, { hp: 2400, speed: 4.2, radius: 1.3, height: 3.8, thresholds: [0.66, 0.33], arenaColor: '#c06bff', deathColor: '#c06bff' }, createHollowKingModel(), def.name);
  }
  protected bossFrame(dt: number): void {
    this.knightCd -= dt;
    this.enrage += ((this.phase >= 3 ? 1 : this.phase >= 2 ? 0.35 : 0) - this.enrage) * Math.min(1, dt * 2);
    this.applyEnrage('#9a2cff');
  }
  protected *onPhase(np: number): Generator<number> {
    this.anim = 'summon';
    this.ctx.cam.shake(0.9);
    this.ctx.vfx.ring(_v.copy(this.position), { color: '#c06bff', radius: 16, duration: 0.9 });
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 3.5), { color: '#c06bff', count: 50, speed: 8, size: 0.7, life: 1 });
    if (np === 2) {
      this.speedMul = 1.1;
      this.tm = 0.9;
      yield 1.3;
    } else {
      this.speedMul = 1.3;
      this.tm = 0.8;
      yield 1.0;
      this.summon('knight', 2, 9, 15);
      this.knightCd = 28;
      yield 1.0;
    }
  }
  protected pickAttack(): Generator<number> {
    const opts: [string, number][] = [['combo', 3], ['wave', 2.5]];
    if (this.phase >= 2) opts.push(['teleport', 3], ['orbs', 2.5]);
    if (this.phase >= 3) {
      opts.push(['nova', 3.5]);
      if (this.knightCd <= 0 && this.liveSummons() === 0) {
        this.knightCd = 28;
        return this.summonKnights();
      }
    }
    switch (this.pick(opts)) {
      case 'combo': return this.combo();
      case 'wave': return this.darkWave();
      case 'teleport': return this.teleportStrikes();
      case 'orbs': return this.orbs();
      default: return this.nova();
    }
  }
  private *combo(): Generator<number> {
    yield* this.approach(3.8, 3.5);
    // 1: overhead
    this.anim = 'windup';
    this.turn = 9;
    yield 0.25;
    this.turn = 0;
    let p = this.ahead(2.6);
    let fx = p.x, fz = p.z;
    this.tele(fx, fz, 2.8, this.W(0.7, 0.55), '#c06bff');
    yield this.W(0.7, 0.55);
    this.anim = 'strike';
    this.blast(fx, fz, 2.8, 24, 9, 'Greatsword', '#c06bff', 0.6);
    yield 0.35;
    // 2: sweep
    this.anim = 'sweepWind';
    this.turn = 6;
    yield 0.2;
    this.turn = 0;
    p = this.ahead(2.2);
    this.tele(p.x, p.z, 3.8, this.W(0.55, 0.45), '#c06bff');
    yield this.W(0.55, 0.45);
    this.anim = 'sweep';
    this.ctx.vfx.slashArc(_v.copy(this.position).setY(this.position.y + 1.5), this.yaw, { color: '#d8a0ff', radius: 5.2, arc: 3.0, duration: 0.3 });
    let hit = false;
    for (let i = 0; i < 6; i++) {
      const a = this.yaw + (i - 2.5) * 0.45;
      _v.set(this.position.x + Math.sin(a) * 3.0, this.position.y + 1, this.position.z + Math.cos(a) * 3.0);
      if (!hit && this.ctx.combat.hitPlayerSphere(_v, 1.8, 20, 'Greatsword', 9) > 0) hit = true;
      yield 0.04;
    }
    yield 0.25;
    // 3: lunging thrust
    this.anim = 'thrustWind';
    this.turn = 8;
    yield 0.2;
    this.turn = 0;
    const dir = _v.set(this.fwdX, 0, this.fwdZ).clone();
    const tx = this.position.x + dir.x * 6;
    const tz = this.position.z + dir.z * 6;
    this.tele(tx, tz, 2, this.W(0.55, 0.45), '#c06bff');
    yield this.W(0.55, 0.45);
    this.anim = 'thrust';
    let hit2 = false;
    for (let t = 0; t < 0.26; t += this.dtNow) {
      this.moveDir(dir.x, dir.z, 23, this.dtNow);
      if (!hit2) {
        _v.set(this.position.x + dir.x * 1.8, this.position.y + 1.2, this.position.z + dir.z * 1.8);
        if (this.ctx.combat.hitPlayerSphere(_v, 1.5, 26, 'Greatsword thrust', 10) > 0) hit2 = true;
      }
      yield 0;
    }
    this.ctx.cam.shake(0.3);
    this.anim = 'recover';
    yield this.R(1.3);
  }
  private *darkWave(): Generator<number> {
    yield* this.approach(9, 2.5);
    const times = this.phase >= 2 ? 2 : 1;
    for (let k = 0; k < times; k++) {
      this.anim = 'windup';
      this.turn = 7;
      yield this.W(0.8, 0.6);
      this.turn = 0;
      this.anim = 'strike';
      this.ctx.cam.shake(0.5);
      const base = this.yaw;
      for (let i = 0; i < 9; i++) {
        const a = base + (i - 4) * 0.11;
        this.shoot(this.position.x + Math.sin(a) * 2, this.position.y + 0.7, this.position.z + Math.cos(a) * 2, a, 11, 14, 0.42, '#9a3cff', { life: 1.9, flat: true });
      }
      const gy = this.ctx.physics.terrainHeight(this.position.x, this.position.z);
      this.host.hazards.ring(this.position.x, gy, this.position.z, 2.5, 15, 10, 14, '#9a3cff', 'Dark wave', true);
      yield 0.6;
    }
    this.anim = 'recover';
    yield this.R(1.1);
  }
  private *teleportStrikes(): Generator<number> {
    const n = this.phase >= 3 ? 3 : 2;
    this.turn = 0;
    for (let i = 0; i < n; i++) {
      const P = this.player.position;
      const lx = P.x, lz = P.z;
      this.anim = 'vanish';
      this.tele(lx, lz, 3.2, 1.15, '#c06bff');
      this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 1.8), { color: '#9a3cff', count: 30, speed: 5, size: 0.7, life: 0.7 });
      yield 0.25;
      this.hidden = true;
      this.ctx.combat.unregister(this);
      this.obj.visible = false;
      yield 0.4;
      // reappear 3.2 m from the marked spot, facing it
      const a = Math.random() * TAU;
      const R = this.def.arenaRadius - 2;
      let x = lx + Math.cos(a) * 3.2, z = lz + Math.sin(a) * 3.2;
      const dx = x - this.arenaC.x, dz = z - this.arenaC.y;
      const d = Math.hypot(dx, dz);
      if (d > R) { x = this.arenaC.x + (dx / d) * R; z = this.arenaC.y + (dz / d) * R; }
      this.position.set(x, this.ctx.physics.terrainHeight(x, z), z);
      this.yaw = Math.atan2(lx - x, lz - z);
      this.hidden = false;
      this.obj.visible = true;
      this.ctx.combat.register(this);
      this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 1.8), { color: '#c06bff', count: 30, speed: 5, size: 0.7, life: 0.7 });
      this.anim = 'windup';
      yield 0.5;
      this.anim = 'strike';
      this.blast(lx, lz, 3.2, 24, 9, 'Shadow strike', '#c06bff', 0.6);
      yield this.R(0.5);
    }
    this.anim = 'recover';
    yield this.R(0.9);
  }
  private *orbs(): Generator<number> {
    this.anim = 'cast';
    this.turn = 4;
    yield this.W(0.75, 0.55);
    this.anim = 'wave';
    const n = this.phase >= 3 ? 5 : 4;
    for (let i = 0; i < n; i++) {
      const a = this.yawToPlayer() + (i - (n - 1) / 2) * 0.7;
      this.shoot(this.position.x + Math.sin(a) * 1.2, this.position.y + 3.0, this.position.z + Math.cos(a) * 1.2, a, 6.5, 13, 0.5, '#a23cff', { life: 4.6, homing: true, homingStrength: 1.5 });
      this.ctx.vfx.burst(_v.set(this.position.x + Math.sin(a) * 1.2, this.position.y + 3.0, this.position.z + Math.cos(a) * 1.2), { color: '#c06bff', count: 8, speed: 3, size: 0.4, life: 0.4 });
      yield 0.18;
    }
    yield 0.6;
    this.anim = 'recover';
    yield this.R(1.0);
  }
  private *nova(): Generator<number> {
    this.turn = 0;
    this.anim = 'nova';
    this.ctx.cam.shake(0.3);
    this.tele(this.position.x, this.position.z, 7.2, 1.5, '#d070ff');
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 3.6), { color: '#c06bff', count: 30, speed: 3, size: 0.6, life: 1.2 });
    yield 1.5;
    const gy = this.ctx.physics.terrainHeight(this.position.x, this.position.z);
    this.blast(this.position.x, this.position.z, 7.2, 32, 14, 'Crown nova', '#e0a0ff', 1.0);
    this.host.hazards.ring(this.position.x, gy, this.position.z, 7.2, 23, 11, 18, '#c06bff', 'Crown nova', true);
    this.ctx.vfx.burst(_v.copy(this.position).setY(this.position.y + 3.6), { color: '#ffffff', count: 40, speed: 12, size: 0.8, life: 0.8 });
    yield 0.9;
    this.anim = 'recover';
    yield this.R(1.4);
  }
  private *summonKnights(): Generator<number> {
    this.turn = 0;
    this.anim = 'summon';
    yield 1.0;
    this.summon('knight', 2, 9, 15);
    yield 1.0;
  }
}

export function createBoss(host: EnemyHost, def: BossDef): Boss {
  switch (def.id) {
    case 'thornmaw': return new Thornmaw(host, def);
    case 'colossus': return new Colossus(host, def);
    case 'mire_queen': return new MireQueen(host, def);
    default: return new HollowKing(host, def);
  }
}
