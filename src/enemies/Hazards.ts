import * as THREE from 'three';
import type { EnemyContext } from './EnemyTypes';

interface Zone {
  active: boolean;
  x: number;
  z: number;
  y: number;
  r: number;
  life: number;
  max: number;
  dmg: number;
  tick: number;
  puff: number;
  color: string;
  mesh: THREE.Mesh;
}

interface Ring {
  active: boolean;
  x: number;
  y: number;
  z: number;
  r: number;
  r1: number;
  speed: number;
  thick: number;
  dmg: number;
  hit: boolean;
  jumpable: boolean;
  source: string;
}

interface Strike {
  active: boolean;
  t: number;
  x: number;
  z: number;
  r: number;
  dmg: number;
  knock: number;
  source: string;
  color: string;
  tele: { cancel(): void } | null;
  /** Visual spike (rises when the strike lands). */
  spike: Spike | null;
  fn: (() => void) | null;
}

interface Spike {
  mesh: THREE.Mesh;
  t: number;
  active: boolean;
  h: number;
}

const _v = new THREE.Vector3();
const _k = new THREE.Vector3();

/**
 * Lingering/timed damaging things that are not owned by one enemy: poison pools, expanding
 * shockwave rings, delayed ground strikes (with rising spikes). Everything pooled.
 */
export class Hazards {
  private zones: Zone[] = [];
  private rings: Ring[] = [];
  private strikes: Strike[] = [];
  private spikes: Spike[] = [];
  private zoneGeo = new THREE.CircleGeometry(1, 32);
  private spikeGeo = new THREE.ConeGeometry(0.5, 1, 6);
  private spikeMats = new Map<string, THREE.MeshStandardMaterial>();
  private t = 0;

  constructor(private ctx: EnemyContext) {
    this.spikeGeo.translate(0, 0.5, 0);
  }

  private spikeMat(color: string): THREE.MeshStandardMaterial {
    let m = this.spikeMats.get(color);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.6, emissive: color, emissiveIntensity: 0.25 });
      this.spikeMats.set(color, m);
    }
    return m;
  }

  /** Lingering poison pool. */
  poisonZone(x: number, z: number, r: number, life: number, dmgOnSpawn = 0, color = '#69d84a'): void {
    let zn = this.zones.find((q) => !q.active);
    if (!zn) {
      const mesh = new THREE.Mesh(this.zoneGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 2;
      this.ctx.scene.add(mesh);
      zn = { active: false, x: 0, z: 0, y: 0, r: 1, life: 0, max: 1, dmg: 0, tick: 0, puff: 0, color, mesh };
      this.zones.push(zn);
    }
    zn.active = true;
    zn.x = x;
    zn.z = z;
    zn.y = this.ctx.physics.terrainHeight(x, z);
    zn.r = r;
    zn.life = zn.max = life;
    zn.dmg = dmgOnSpawn;
    zn.tick = 0;
    zn.puff = 0;
    zn.color = color;
    (zn.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    zn.mesh.position.set(x, zn.y + 0.14, z);
    zn.mesh.scale.setScalar(r);
    zn.mesh.visible = true;
    if (dmgOnSpawn > 0) this.ctx.combat.hitPlayerSphere(_v.set(x, zn.y + 0.9, z), r, dmgOnSpawn, 'poison pool', 3);
  }

  /** Expanding ground ring that hurts the player when it passes them (jump or dodge it). */
  ring(x: number, y: number, z: number, r0: number, r1: number, speed: number, dmg: number, color: string, source = 'shockwave', jumpable = true): void {
    let rg = this.rings.find((q) => !q.active);
    if (!rg) {
      rg = { active: false } as Ring;
      this.rings.push(rg);
    }
    rg.active = true;
    rg.x = x;
    rg.y = y;
    rg.z = z;
    rg.r = r0;
    rg.r1 = r1;
    rg.speed = speed;
    rg.thick = 0.9;
    rg.dmg = dmg;
    rg.hit = false;
    rg.jumpable = jumpable;
    rg.source = source;
    _v.set(x, y, z);
    this.ctx.vfx.ring(_v, { color, radius: r1, duration: Math.max(0.25, (r1 - r0) / speed) });
  }

  /** Telegraphed ground strike at (x,z): after `delay` damages the player within r and raises a spike. */
  groundStrike(x: number, z: number, r: number, delay: number, dmg: number, color: string, source: string, spikeColor: string | null = '#5a3a22', knock = 7, fn: (() => void) | null = null): void {
    let s = this.strikes.find((q) => !q.active);
    if (!s) {
      s = { active: false } as Strike;
      this.strikes.push(s);
    }
    s.active = true;
    s.t = delay;
    s.x = x;
    s.z = z;
    s.r = r;
    s.dmg = dmg;
    s.knock = knock;
    s.source = source;
    s.color = color;
    s.fn = fn;
    s.spike = null;
    _v.set(x, this.ctx.physics.terrainHeight(x, z), z);
    s.tele = this.ctx.vfx.telegraph(_v, r, delay, color);
    if (!spikeColor) return;
    // pre-grab a spike mesh with its colour
    let sp = this.spikes.find((q) => !q.active);
    if (!sp) {
      const mesh = new THREE.Mesh(this.spikeGeo, this.spikeMat(spikeColor));
      mesh.castShadow = true;
      mesh.visible = false;
      this.ctx.scene.add(mesh);
      sp = { mesh, t: 0, active: false, h: 3 };
      this.spikes.push(sp);
    }
    sp.active = true;
    sp.t = -1;
    sp.mesh.material = this.spikeMat(spikeColor);
    sp.mesh.visible = false;
    s.spike = sp;
  }

  clear(): void {
    for (const z of this.zones) {
      z.active = false;
      z.mesh.visible = false;
    }
    for (const r of this.rings) r.active = false;
    for (const s of this.strikes) {
      if (s.active) s.tele?.cancel();
      s.active = false;
    }
    for (const sp of this.spikes) {
      sp.active = false;
      sp.mesh.visible = false;
    }
  }

  update(dt: number): void {
    this.t += dt;
    const { player, vfx, combat, cam, physics } = this.ctx;
    const pp = player.position;

    for (const z of this.zones) {
      if (!z.active) continue;
      z.life -= dt;
      if (z.life <= 0) {
        z.active = false;
        z.mesh.visible = false;
        continue;
      }
      const fade = Math.min(1, z.life / 0.8, (z.max - z.life) / 0.25 + 0.2);
      (z.mesh.material as THREE.MeshBasicMaterial).opacity = (0.3 + Math.sin(this.t * 4 + z.x) * 0.06) * fade;
      z.puff -= dt;
      if (z.puff <= 0) {
        z.puff = 0.5;
        const a = Math.random() * Math.PI * 2;
        const rr = Math.sqrt(Math.random()) * z.r * 0.9;
        _v.set(z.x + Math.cos(a) * rr, z.y + 0.3, z.z + Math.sin(a) * rr);
        vfx.cloud(_v, z.color, 0.9);
      }
      z.tick -= dt;
      if (z.tick <= 0 && player.alive) {
        z.tick = 0.3;
        if (Math.hypot(pp.x - z.x, pp.z - z.z) < z.r + 0.2 && pp.y < z.y + 1.6) player.applyStatus('poison', 1.6, 1);
      }
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      const prev = r.r;
      r.r += r.speed * dt;
      if (r.r >= r.r1) r.active = false;
      if (r.hit || !player.alive) continue;
      const d = Math.hypot(pp.x - r.x, pp.z - r.z);
      if (d >= prev - r.thick && d <= r.r + r.thick * 0.5 && (!r.jumpable || pp.y < physics.terrainHeight(pp.x, pp.z) + 0.7)) {
        _k.set(pp.x - r.x, 0, pp.z - r.z).normalize().multiplyScalar(5);
        if (player.receiveDamage(r.dmg, r.source, _k) > 0) r.hit = true;
      }
    }

    for (const s of this.strikes) {
      if (!s.active) continue;
      s.t -= dt;
      const sp = s.spike;
      if (s.t <= 0.0) {
        s.active = false;
        _v.set(s.x, physics.terrainHeight(s.x, s.z) + 0.5, s.z);
        combat.hitPlayerSphere(_v, s.r, s.dmg, s.source, s.knock);
        vfx.burst(_v, { color: s.color, count: 18, speed: 5, size: 0.35, life: 0.6, up: 0.8 });
        cam.shake(0.18);
        if (sp) {
          sp.t = 0;
          sp.mesh.visible = true;
          sp.mesh.position.set(s.x, physics.terrainHeight(s.x, s.z) - 0.2, s.z);
          sp.h = 2.4 + s.r * 0.5;
          sp.mesh.rotation.y = Math.random() * 6;
        }
        s.fn?.();
      }
    }

    for (const sp of this.spikes) {
      if (!sp.active || sp.t < 0) continue;
      sp.t += dt;
      const k = sp.t;
      const rise = Math.min(1, k / 0.15);
      const fall = k > 0.9 ? Math.max(0, 1 - (k - 0.9) / 0.35) : 1;
      sp.mesh.scale.set(0.9 + (1 - fall) * -0.5, Math.max(0.01, sp.h * rise * fall), 0.9 + (1 - fall) * -0.5);
      if (k > 1.25) {
        sp.active = false;
        sp.mesh.visible = false;
      }
    }
  }
}
