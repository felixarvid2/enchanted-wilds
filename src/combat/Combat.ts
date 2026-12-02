import * as THREE from 'three';
import type { Damageable, DamageSource } from '../core/types';
import type { VfxApi } from '../vfx/VfxApi';
import type { Physics } from '../world/Physics';

/** Something that can receive enemy attacks (the player). */
export interface PlayerTarget {
  readonly position: THREE.Vector3;
  readonly radius: number;
  readonly alive: boolean;
  /** True while dodge i-frames are active. */
  readonly invulnerable: boolean;
  /** Apply damage from an enemy. Returns damage actually taken (0 if dodged). */
  receiveDamage(amount: number, source: string, knockback?: THREE.Vector3): number;
  /** Apply a status effect such as poison or slow. */
  applyStatus(kind: 'poison' | 'slow' | 'freeze', duration: number, strength?: number): void;
}

export interface ProjectileSpec {
  owner: 'player' | 'enemy';
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  damage: number;
  radius: number;
  color: THREE.ColorRepresentation;
  /** Size of the glowing core. */
  size?: number;
  life?: number;
  /** For player projectiles: homing target. */
  homing?: Damageable | null;
  homingStrength?: number;
  gravity?: number;
  source?: DamageSource | string;
  /** Called when the projectile hits something or the ground. */
  onImpact?: (pos: THREE.Vector3) => void;
  /** Area damage radius on impact (enemy projectiles only, damages player). */
  splashRadius?: number;
}

interface Projectile extends Required<Omit<ProjectileSpec, 'homing' | 'onImpact' | 'position' | 'velocity'>> {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  homing: Damageable | null;
  onImpact?: (pos: THREE.Vector3) => void;
  age: number;
  active: boolean;
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

/**
 * Combat hub: registry of player-hittable targets, enemy->player damage, and pooled projectiles.
 */
export class Combat {
  /** All things the player can hit (enemies, bosses, breakables). */
  readonly targets = new Set<Damageable>();
  player!: PlayerTarget;
  private pool: Projectile[] = [];
  private coreGeo = new THREE.IcosahedronGeometry(1, 1);

  constructor(private scene: THREE.Scene, private vfx: VfxApi, private physics: Physics) {}

  register(t: Damageable): void {
    this.targets.add(t);
  }
  unregister(t: Damageable): void {
    this.targets.delete(t);
  }

  /** Targets within a cone in front of `origin`. Used by melee attacks. */
  queryArc(origin: THREE.Vector3, yaw: number, reach: number, arc: number, out: Damageable[] = []): Damageable[] {
    out.length = 0;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    for (const t of this.targets) {
      if (!t.alive) continue;
      const dx = t.position.x - origin.x;
      const dz = t.position.z - origin.z;
      const dy = t.position.y - origin.y;
      if (Math.abs(dy) > 3 + t.height) continue;
      const d = Math.hypot(dx, dz);
      if (d > reach + t.radius) continue;
      if (d < t.radius + 0.6) {
        out.push(t);
        continue;
      }
      const dot = (dx * fx + dz * fz) / d;
      if (dot >= Math.cos(arc / 2)) out.push(t);
    }
    return out;
  }

  /** Targets within a radius. */
  queryRadius(center: THREE.Vector3, radius: number, out: Damageable[] = []): Damageable[] {
    out.length = 0;
    for (const t of this.targets) {
      if (!t.alive) continue;
      const d = Math.hypot(t.position.x - center.x, t.position.z - center.z);
      if (d <= radius + t.radius && Math.abs(t.position.y - center.y) < 4 + t.height) out.push(t);
    }
    return out;
  }

  /** Nearest living target in front of the player for soft lock / homing. */
  nearestTarget(origin: THREE.Vector3, yaw: number, maxDist: number, maxAngle = Math.PI / 3): Damageable | null {
    let best: Damageable | null = null;
    let bestScore = Infinity;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    for (const t of this.targets) {
      if (!t.alive) continue;
      const dx = t.position.x - origin.x;
      const dz = t.position.z - origin.z;
      const d = Math.hypot(dx, dz);
      if (d > maxDist || d < 0.01) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d)));
      if (ang > maxAngle) continue;
      const score = d * (1 + ang * 2);
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
    return best;
  }

  /**
   * Enemy attack against the player. Returns damage dealt (0 if out of range/dodged).
   * Typical use: on the active frame of an enemy swing, call with the hit sphere.
   */
  hitPlayerSphere(center: THREE.Vector3, radius: number, damage: number, source: string, knockback = 6): number {
    const p = this.player;
    if (!p || !p.alive) return 0;
    const dx = p.position.x - center.x;
    const dz = p.position.z - center.z;
    const dy = p.position.y + 0.9 - center.y;
    if (Math.hypot(dx, dz) > radius + p.radius || Math.abs(dy) > radius + 1.2) return 0;
    _v.set(dx, 0, dz);
    if (_v.lengthSq() < 1e-4) _v.set(0, 0, 1);
    _v.normalize().multiplyScalar(knockback);
    return p.receiveDamage(damage, source, _v);
  }

  // ------------------------------------------------------------ projectiles

  spawnProjectile(spec: ProjectileSpec): void {
    let p = this.pool.find((x) => !x.active);
    if (!p) {
      const mesh = new THREE.Mesh(this.coreGeo, new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.95 }));
      this.scene.add(mesh);
      p = { mesh, position: mesh.position, velocity: new THREE.Vector3(), active: false, age: 0 } as unknown as Projectile;
      this.pool.push(p);
    }
    p.active = true;
    p.age = 0;
    p.owner = spec.owner;
    p.position.copy(spec.position);
    p.velocity.copy(spec.velocity);
    p.damage = spec.damage;
    p.radius = spec.radius;
    p.color = spec.color;
    p.size = spec.size ?? 0.25;
    p.life = spec.life ?? 3;
    p.homing = spec.homing ?? null;
    p.homingStrength = spec.homingStrength ?? 6;
    p.gravity = spec.gravity ?? 0;
    p.source = spec.source ?? 'spell';
    p.onImpact = spec.onImpact;
    p.splashRadius = spec.splashRadius ?? 0;
    p.mesh.visible = true;
    p.mesh.scale.setScalar(p.size);
    (p.mesh.material as THREE.MeshBasicMaterial).color.set(spec.color);
  }

  private impact(p: Projectile): void {
    p.active = false;
    p.mesh.visible = false;
    this.vfx.hitSpark(p.position, p.color, p.splashRadius > 0);
    if (p.splashRadius > 0) {
      this.vfx.ring(p.position, { color: p.color, radius: p.splashRadius, duration: 0.4 });
      if (p.owner === 'enemy') this.hitPlayerSphere(p.position, p.splashRadius, p.damage, String(p.source));
    }
    p.onImpact?.(p.position);
  }

  update(dt: number): void {
    for (const p of this.pool) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age > p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      if (p.homing && p.homing.alive) {
        _w.copy(p.homing.position);
        _w.y += p.homing.height * 0.6;
        _w.sub(p.position).normalize().multiplyScalar(p.velocity.length());
        p.velocity.lerp(_w, Math.min(1, p.homingStrength * dt));
      }
      p.velocity.y -= p.gravity * dt;
      p.position.addScaledVector(p.velocity, dt);
      this.vfx.trail(p.position, p.color, p.size * 1.6);

      if (p.position.y < this.physics.terrainHeight(p.position.x, p.position.z)) {
        this.impact(p);
        continue;
      }
      if (p.owner === 'player') {
        for (const t of this.targets) {
          if (!t.alive) continue;
          const dx = t.position.x - p.position.x;
          const dz = t.position.z - p.position.z;
          const dy = t.position.y + t.height * 0.5 - p.position.y;
          if (Math.hypot(dx, dz) < t.radius + p.radius && Math.abs(dy) < t.height * 0.6 + p.radius + 0.4) {
            _v.copy(p.velocity).setY(0).normalize().multiplyScalar(3);
            t.takeDamage(p.damage, _v, (p.source as DamageSource) ?? 'spell');
            this.impact(p);
            break;
          }
        }
      } else if (this.player?.alive) {
        const pl = this.player.position;
        const dx = pl.x - p.position.x;
        const dz = pl.z - p.position.z;
        const dy = pl.y + 0.9 - p.position.y;
        if (Math.hypot(dx, dz) < this.player.radius + p.radius && Math.abs(dy) < 1.1 + p.radius) {
          if (p.splashRadius <= 0) {
            _v.copy(p.velocity).setY(0).normalize().multiplyScalar(4);
            this.player.receiveDamage(p.damage, String(p.source), _v);
          }
          this.impact(p);
        }
      }
    }
  }

  clearProjectiles(): void {
    for (const p of this.pool) {
      p.active = false;
      p.mesh.visible = false;
    }
  }
}
