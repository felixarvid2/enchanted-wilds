import * as THREE from 'three';
import type { BurstOptions, Telegraph, VfxApi } from './VfxApi';
import { bus } from '../core/EventBus';

/**
 * Pooled particle-based visual effects.
 * (Baseline implementation – a richer version can replace internals while keeping VfxApi.)
 */
const MAX_PARTICLES = 3000;

export class Vfx implements VfxApi {
  private geo = new THREE.BufferGeometry();
  private positions = new Float32Array(MAX_PARTICLES * 3);
  private colors = new Float32Array(MAX_PARTICLES * 3);
  private sizes = new Float32Array(MAX_PARTICLES);
  private vel = new Float32Array(MAX_PARTICLES * 3);
  private life = new Float32Array(MAX_PARTICLES);
  private maxLife = new Float32Array(MAX_PARTICLES);
  private grav = new Float32Array(MAX_PARTICLES);
  private baseSize = new Float32Array(MAX_PARTICLES);
  private cursor = 0;
  private points: THREE.Points;
  private rings: { mesh: THREE.Mesh; t: number; dur: number; r: number; active: boolean }[] = [];
  private telegraphs: { mesh: THREE.Mesh; fill: THREE.Mesh; t: number; dur: number; active: boolean }[] = [];
  private tmpColor = new THREE.Color();

  constructor(private scene: THREE.Scene) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      uniforms: {},
      vertexShader: `
        attribute float size;
        varying vec3 vColor;
        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * (300.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(vColor * a * 1.6, a);
        }`,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    for (let i = 0; i < MAX_PARTICLES; i++) this.positions[i * 3 + 1] = -9999;
  }

  private emit(p: THREE.Vector3, vx: number, vy: number, vz: number, color: THREE.Color, size: number, life: number, gravity: number): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    this.positions[i * 3] = p.x;
    this.positions[i * 3 + 1] = p.y;
    this.positions[i * 3 + 2] = p.z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.colors[i * 3] = color.r;
    this.colors[i * 3 + 1] = color.g;
    this.colors[i * 3 + 2] = color.b;
    this.baseSize[i] = size;
    this.sizes[i] = size;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.grav[i] = gravity;
  }

  burst(pos: THREE.Vector3, o: BurstOptions): void {
    const c = this.tmpColor.set(o.color);
    const n = o.count ?? 16;
    const sp = o.speed ?? 4;
    for (let k = 0; k < n; k++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const s = sp * (0.4 + Math.random() * 0.6);
      const up = o.up ?? 0.3;
      this.emit(pos, Math.sin(ph) * Math.cos(th) * s, Math.abs(Math.cos(ph)) * s * up + Math.cos(ph) * s * (1 - up), Math.sin(ph) * Math.sin(th) * s, c, (o.size ?? 0.35) * (0.6 + Math.random() * 0.8), (o.life ?? 0.7) * (0.6 + Math.random() * 0.6), o.gravity ?? 4);
    }
  }

  hitSpark(pos: THREE.Vector3, color: THREE.ColorRepresentation = '#fff4c2', big = false): void {
    this.burst(pos, { color, count: big ? 28 : 14, speed: big ? 9 : 6, size: big ? 0.5 : 0.35, life: 0.35, gravity: 6 });
    this.burst(pos, { color: '#ffffff', count: 4, speed: 1, size: big ? 1.6 : 1.0, life: 0.12, gravity: 0 });
  }

  slashArc(origin: THREE.Vector3, yaw: number, opts: { color: THREE.ColorRepresentation; radius: number; arc?: number; duration?: number; tilt?: number; reverse?: boolean }): void {
    const c = this.tmpColor.set(opts.color);
    const arc = opts.arc ?? Math.PI * 0.9;
    const steps = 22;
    const p = new THREE.Vector3();
    for (let k = 0; k < steps; k++) {
      const t = k / (steps - 1);
      const a = yaw + (opts.reverse ? 1 : -1) * (t - 0.5) * arc;
      for (const rr of [0.55, 0.8, 1]) {
        p.set(origin.x + Math.sin(a) * opts.radius * rr, origin.y + 1.1 + (t - 0.5) * (opts.tilt ?? 0.4), origin.z + Math.cos(a) * opts.radius * rr);
        this.emit(p, Math.sin(a) * 1.5, 0.3, Math.cos(a) * 1.5, c, 0.45 * rr, (opts.duration ?? 0.25) * (0.7 + t * 0.6), 0);
      }
    }
  }

  private getRing(): (typeof this.rings)[number] {
    let r = this.rings.find((x) => !x.active);
    if (!r) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.85, 1, 48),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
      );
      mesh.rotation.x = -Math.PI / 2;
      this.scene.add(mesh);
      r = { mesh, t: 0, dur: 1, r: 1, active: false };
      this.rings.push(r);
    }
    return r;
  }

  ring(pos: THREE.Vector3, opts: { color: THREE.ColorRepresentation; radius: number; duration?: number }): void {
    const r = this.getRing();
    r.active = true;
    r.t = 0;
    r.dur = opts.duration ?? 0.5;
    r.r = opts.radius;
    r.mesh.visible = true;
    r.mesh.position.copy(pos).y += 0.15;
    (r.mesh.material as THREE.MeshBasicMaterial).color.set(opts.color);
  }

  telegraph(pos: THREE.Vector3, radius: number, duration: number, color: THREE.ColorRepresentation = '#ff3b3b'): Telegraph {
    bus.emit('enemy:telegraph', { position: pos, radius });
    let t = this.telegraphs.find((x) => !x.active);
    if (!t) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48), mat);
      const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 48), mat.clone());
      mesh.rotation.x = fill.rotation.x = -Math.PI / 2;
      this.scene.add(mesh, fill);
      t = { mesh, fill, t: 0, dur: 1, active: false };
      this.telegraphs.push(t);
    }
    const tg = t;
    tg.active = true;
    tg.t = 0;
    tg.dur = duration;
    tg.mesh.visible = tg.fill.visible = true;
    tg.mesh.position.copy(pos).y += 0.12;
    tg.fill.position.copy(pos).y += 0.1;
    tg.mesh.scale.setScalar(radius);
    tg.fill.scale.setScalar(0.01);
    (tg.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    (tg.fill.material as THREE.MeshBasicMaterial).color.set(color);
    (tg.fill as any).userData.radius = radius;
    return {
      cancel: () => {
        tg.active = false;
        tg.mesh.visible = tg.fill.visible = false;
      },
    };
  }

  trail(pos: THREE.Vector3, color: THREE.ColorRepresentation, size = 0.4): void {
    const c = this.tmpColor.set(color);
    this.emit(pos, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, c, size, 0.3, 0);
  }

  sparkle(pos: THREE.Vector3, color: THREE.ColorRepresentation = '#ffe28a'): void {
    const c = this.tmpColor.set(color);
    const p = new THREE.Vector3();
    for (let k = 0; k < 3; k++) {
      p.set(pos.x + (Math.random() - 0.5) * 0.8, pos.y + Math.random() * 0.4, pos.z + (Math.random() - 0.5) * 0.8);
      this.emit(p, 0, 0.8 + Math.random(), 0, c, 0.25, 1.2, 0);
    }
  }

  levelUp(pos: THREE.Vector3): void {
    const c = this.tmpColor.set('#ffd84d');
    const p = new THREE.Vector3();
    for (let k = 0; k < 80; k++) {
      const a = (k / 80) * Math.PI * 8;
      p.set(pos.x + Math.cos(a) * 1.2, pos.y + (k / 80) * 2.5, pos.z + Math.sin(a) * 1.2);
      this.emit(p, Math.cos(a) * 0.5, 2, Math.sin(a) * 0.5, c, 0.4, 1.4, 0);
    }
    this.ring(pos, { color: '#ffd84d', radius: 4, duration: 0.8 });
  }

  heal(pos: THREE.Vector3): void {
    const c = this.tmpColor.set('#7dff9a');
    const p = new THREE.Vector3();
    for (let k = 0; k < 12; k++) {
      p.set(pos.x + (Math.random() - 0.5) * 1.5, pos.y + Math.random() * 1.5, pos.z + (Math.random() - 0.5) * 1.5);
      this.emit(p, 0, 1.5, 0, c, 0.3, 0.9, 0);
    }
  }

  cloud(pos: THREE.Vector3, color: THREE.ColorRepresentation, radius: number): void {
    const c = this.tmpColor.set(color);
    const p = new THREE.Vector3();
    for (let k = 0; k < 30; k++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * radius;
      p.set(pos.x + Math.cos(a) * r, pos.y + 0.3 + Math.random() * 0.8, pos.z + Math.sin(a) * r);
      this.emit(p, Math.cos(a) * 0.4, 0.4, Math.sin(a) * 0.4, c, 0.9 + Math.random() * 0.6, 1.2, -0.2);
    }
  }

  update(dt: number, _camera: THREE.Camera): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.positions[i * 3 + 1] = -9999;
        this.sizes[i] = 0;
        continue;
      }
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.positions[i * 3] += this.vel[i * 3] * dt;
      this.positions[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.sizes[i] = this.baseSize[i] * Math.min(1, (this.life[i] / this.maxLife[i]) * 2);
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.size as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    for (const r of this.rings) {
      if (!r.active) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      r.mesh.scale.setScalar(0.2 + k * r.r);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    }
    for (const t of this.telegraphs) {
      if (!t.active) continue;
      t.t += dt;
      const k = Math.min(1, t.t / t.dur);
      t.fill.scale.setScalar(Math.max(0.01, k * (t.fill.userData.radius as number)));
      if (t.t >= t.dur + 0.05) {
        t.active = false;
        t.mesh.visible = t.fill.visible = false;
      }
    }
  }
}
