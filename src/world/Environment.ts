import * as THREE from 'three';
import type { Engine } from '../core/Engine';
import { REGIONS, type RegionId } from '../core/types';
import { Builder, foliageMaterial, hash2, timeU, TAU } from './regions/common';
import { waterUniforms } from './regions/water';

/**
 * Sky dome (gradient, sun, soft clouds, stars), floating islands, and per-region lighting moods
 * that blend smoothly with the player's position.
 */
interface Mood {
  top: string;
  mid: string;
  horizon: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  sun: string;
  sunI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  exposure: number;
  cloud: string;
  cloudShade: string;
  cloudAmt: number;
  stars: number;
  glow: number; // low horizon glow strength
  glowCol: string;
}

const MOODS: Record<RegionId, Mood> = {
  forest: { top: '#4f93dc', mid: '#92cde6', horizon: '#f0e8b0', fog: '#bfe2a8', fogNear: 35, fogFar: 300, sun: '#ffe2a0', sunI: 1.95, hemiSky: '#d4f0c0', hemiGround: '#4a7a30', hemiI: 0.85, exposure: 0.92, cloud: '#fffbe8', cloudShade: '#b9d4d8', cloudAmt: 0.42, stars: 0, glow: 0.2, glowCol: '#ffd070' },
  plains: { top: '#3f86e6', mid: '#86c4f4', horizon: '#ffeab8', fog: '#f0e6c0', fogNear: 70, fogFar: 400, sun: '#fff0c8', sunI: 2.0, hemiSky: '#d8ecff', hemiGround: '#a89a42', hemiI: 0.82, exposure: 0.88, cloud: '#ffffff', cloudShade: '#bcd0ee', cloudAmt: 0.5, stars: 0, glow: 0.15, glowCol: '#ffe090' },
  valley: { top: '#3a36ac', mid: '#7c74d8', horizon: '#cdb4f2', fog: '#a090e0', fogNear: 40, fogFar: 330, sun: '#cfc4ff', sunI: 1.55, hemiSky: '#9aa8ff', hemiGround: '#40306c', hemiI: 0.85, exposure: 0.88, cloud: '#e4d4ff', cloudShade: '#8a78c8', cloudAmt: 0.45, stars: 0.5, glow: 0.35, glowCol: '#c080ff' },
  swamp: { top: '#1a4452', mid: '#37727a', horizon: '#7caa90', fog: '#3f6a5e', fogNear: 14, fogFar: 210, sun: '#c4ffdc', sunI: 1.6, hemiSky: '#7ac8b0', hemiGround: '#1e4034', hemiI: 1.05, exposure: 1.05, cloud: '#9fcfc0', cloudShade: '#4a8078', cloudAmt: 0.6, stars: 0.15, glow: 0.2, glowCol: '#70ffc0' },
  castle: { top: '#33186a', mid: '#a8409a', horizon: '#ffb468', fog: '#b86494', fogNear: 55, fogFar: 340, sun: '#ffc890', sunI: 1.7, hemiSky: '#c088d0', hemiGround: '#503068', hemiI: 0.72, exposure: 0.8, cloud: '#ffc0d8', cloudShade: '#8a3a88', cloudAmt: 0.5, stars: 0.35, glow: 1.0, glowCol: '#ffb050' },
};
const IDS = Object.keys(MOODS) as RegionId[];

class MoodState {
  top = new THREE.Color();
  mid = new THREE.Color();
  horizon = new THREE.Color();
  fog = new THREE.Color();
  sun = new THREE.Color();
  hemiSky = new THREE.Color();
  hemiGround = new THREE.Color();
  cloud = new THREE.Color();
  cloudShade = new THREE.Color();
  glowCol = new THREE.Color();
  fogNear = 0;
  fogFar = 0;
  sunI = 0;
  hemiI = 0;
  exposure = 1;
  cloudAmt = 0;
  stars = 0;
  glow = 0;
}
const PRE: Record<string, Record<string, THREE.Color>> = {};
for (const id of IDS) {
  const m = MOODS[id];
  PRE[id] = { top: new THREE.Color(m.top), mid: new THREE.Color(m.mid), horizon: new THREE.Color(m.horizon), fog: new THREE.Color(m.fog), sun: new THREE.Color(m.sun), hemiSky: new THREE.Color(m.hemiSky), hemiGround: new THREE.Color(m.hemiGround), cloud: new THREE.Color(m.cloud), cloudShade: new THREE.Color(m.cloudShade), glowCol: new THREE.Color(m.glowCol) };
}

const skyVert = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = position; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }`;
const skyFrag = /* glsl */ `
uniform vec3 uTop, uMid, uHorizon, uSunDir, uSunCol, uCloud, uCloudShade, uGlowCol, uGlowDir;
uniform float uTime, uCloudAmt, uStars, uGlow;
varying vec3 vDir;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += vn(p) * a; p = p * 2.03 + 7.3; a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.28, h));
  col = mix(col, uTop, smoothstep(0.22, 0.95, h));
  if (h < 0.0) col = mix(uHorizon, uMid * 0.8, smoothstep(0.0, -0.6, h));
  // stars
  if (uStars > 0.01 && h > 0.15) {
    vec2 sp = d.xz / (h + 0.3) * 60.0;
    float s = h21(floor(sp));
    float tw = 0.6 + 0.4 * sin(uTime * 2.0 + s * 40.0);
    col += vec3(1.0, 0.95, 1.0) * step(0.985, s) * tw * uStars * smoothstep(0.15, 0.5, h);
  }
  // sun disc + glows
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunCol * (pow(sd, 6.0) * 0.18 + pow(sd, 48.0) * 0.35);
  col = mix(col, uSunCol * 1.5, smoothstep(0.9986, 0.9993, sd));
  // low horizon glow (castle sunset)
  float gd = max(dot(d, normalize(uGlowDir)), 0.0);
  col += uGlowCol * uGlow * (pow(gd, 5.0) * 0.55 + pow(gd, 60.0) * 0.8) * smoothstep(-0.05, 0.1, h) * (1.0 - smoothstep(0.1, 0.6, h));
  // clouds
  if (h > 0.01) {
    vec2 uv = d.xz / (h + 0.22) * 1.5 + vec2(uTime * 0.012, uTime * 0.004);
    float n = fbm(uv);
    float t0 = 1.0 - uCloudAmt;
    float c = smoothstep(t0, t0 + 0.2, n);
    // soft shading: sample towards the sun
    float n2 = fbm(uv + normalize(uSunDir.xz) * 0.12);
    float shade = clamp((n - n2) * 5.0 + 0.5, 0.0, 1.0);
    vec3 cc = mix(uCloudShade, uCloud, shade * 0.8 + 0.2);
    cc += uGlowCol * uGlow * 0.25 * pow(gd, 3.0);
    float fadeH = smoothstep(0.01, 0.16, h);
    col = mix(col, cc, c * fadeH * 0.92);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Environment {
  private mood = new MoodState();
  private weights: Record<RegionId, number> = { forest: 0, plains: 1, valley: 0, swamp: 0, castle: 0 };
  private sky: THREE.Mesh;
  private skyU: Record<string, THREE.IUniform>;
  private islands = new THREE.Group();
  private init = false;
  private tmp = new THREE.Color();

  constructor(private engine: Engine) {
    const geo = new THREE.SphereGeometry(700, 32, 20);
    this.skyU = {
      uTop: { value: new THREE.Color() },
      uMid: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(60, 120, 40).normalize() },
      uSunCol: { value: new THREE.Color() },
      uCloud: { value: new THREE.Color() },
      uCloudShade: { value: new THREE.Color() },
      uGlowCol: { value: new THREE.Color() },
      uGlowDir: { value: new THREE.Vector3(0.15, 0.03, -1) },
      uTime: timeU,
      uCloudAmt: { value: 0.5 },
      uStars: { value: 0 },
      uGlow: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: this.skyU, vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.renderOrder = -100;
    this.sky.frustumCulled = false;
    engine.scene.add(this.sky);
    this.buildIslands();
    engine.scene.add(this.islands);
    // start with the plains mood
    this.blend(1, true);
    this.apply();
  }

  private buildIslands(): void {
    const mat = foliageMaterial({ glow: true, tint: false, roughness: 0.91, glowPulse: 0.1 });
    mat.fog = false;
    const rockCols: [string, string] = ['#5b5478', '#a89ccc'];
    const makeIsland = (variant: number): THREE.BufferGeometry => {
      const B = new Builder(variant * 7 + 1);
      const R = 26 + variant * 6;
      B.cone(R, R * 1.3, 8, rockCols, [0, -R * 1.3, 0], [Math.PI, 0, 0]);
      B.cone(R * 0.55, R * 0.9, 6, rockCols, [R * 0.2, -R * 1.9, R * 0.1], [Math.PI, 0.4, 0]);
      B.cyl(R, R * 0.96, 3.5, 10, ['#4a9a4a', '#8fd860'], [0, -1.2, 0]);
      if (variant === 0) {
        for (let i = 0; i < 7; i++) {
          const a = i * 2.3;
          const r = 6 + (i % 3) * 5;
          B.cyl(0.6, 0.9, 5, 5, '#6a4a30', [Math.cos(a) * r, 2, Math.sin(a) * r]);
          B.blob(3.2, ['#2d7a3c', '#8fd856'], [Math.cos(a) * r, 8, Math.sin(a) * r], [1, 0.8, 1], 0.2, 1, i);
        }
      } else if (variant === 1) {
        B.glowNext = 0.8;
        for (let i = 0; i < 6; i++) {
          const a = i * 1.1;
          const r = 3 + (i % 3) * 5;
          B.cone(2 + (i % 2), 11 + (i % 3) * 4, 6, i % 2 ? ['#7a64ff', '#e0d8ff'] : ['#ff6ad8', '#ffe0ff'], [Math.cos(a) * r, 2, Math.sin(a) * r], [hash2(i, 1) * 0.3, 0, hash2(i, 2) * 0.3]);
        }
        B.glowNext = 0;
      } else {
        B.box(10, 12, 10, ['#cdb8d8', '#efe0f0'], [0, 2, 0]);
        for (const [dx, dz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]] as const) {
          B.cyl(2, 2.2, 14, 8, ['#c9b4d6', '#ece0ee'], [dx, 2, dz]);
          B.cone(2.8, 8, 8, ['#a43fa0', '#e060b8'], [dx, 16, dz]);
        }
        B.cone(4.5, 20, 8, ['#a43fa0', '#e060b8'], [0, 14, 0]);
      }
      return B.build();
    };
    const spots: [number, number, number, number][] = [
      // angle, radius, height, variant
      [0.3, 520, 150, 0], [1.1, 560, 230, 2], [2.0, 500, 140, 1], [2.9, 580, 260, 0], [3.7, 510, 180, 1], [4.4, 560, 120, 2], [5.2, 540, 200, 0], [-1.0, 480, 110, 1],
      // a prominent pair to the north (towards the castle)
      [-1.57 + 0.5, 450, 190, 2], [-1.57 - 0.4, 470, 130, 1],
    ];
    const geos = [makeIsland(0), makeIsland(1), makeIsland(2)];
    spots.forEach(([a, r, y, v], i) => {
      const m = new THREE.Mesh(geos[v], mat);
      m.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      m.rotation.y = i;
      m.scale.setScalar(0.8 + hash2(i, 5) * 0.7);
      m.userData.baseY = y;
      m.userData.ph = i * 1.7;
      this.islands.add(m);
    });
  }

  private blend(dt: number, instant = false): void {
    const mood = this.mood;
    const k = instant ? 1 : 1 - Math.exp(-dt * 1.8);
    const t = this.tmp;
    const acc = new MoodState();
    for (const id of IDS) {
      const w = this.weights[id];
      if (w < 1e-4) continue;
      const m = MOODS[id];
      const p = PRE[id];
      acc.top.r += p.top.r * w; acc.top.g += p.top.g * w; acc.top.b += p.top.b * w;
      acc.mid.r += p.mid.r * w; acc.mid.g += p.mid.g * w; acc.mid.b += p.mid.b * w;
      acc.horizon.r += p.horizon.r * w; acc.horizon.g += p.horizon.g * w; acc.horizon.b += p.horizon.b * w;
      acc.fog.r += p.fog.r * w; acc.fog.g += p.fog.g * w; acc.fog.b += p.fog.b * w;
      acc.sun.r += p.sun.r * w; acc.sun.g += p.sun.g * w; acc.sun.b += p.sun.b * w;
      acc.hemiSky.r += p.hemiSky.r * w; acc.hemiSky.g += p.hemiSky.g * w; acc.hemiSky.b += p.hemiSky.b * w;
      acc.hemiGround.r += p.hemiGround.r * w; acc.hemiGround.g += p.hemiGround.g * w; acc.hemiGround.b += p.hemiGround.b * w;
      acc.cloud.r += p.cloud.r * w; acc.cloud.g += p.cloud.g * w; acc.cloud.b += p.cloud.b * w;
      acc.cloudShade.r += p.cloudShade.r * w; acc.cloudShade.g += p.cloudShade.g * w; acc.cloudShade.b += p.cloudShade.b * w;
      acc.glowCol.r += p.glowCol.r * w; acc.glowCol.g += p.glowCol.g * w; acc.glowCol.b += p.glowCol.b * w;
      acc.fogNear += m.fogNear * w; acc.fogFar += m.fogFar * w; acc.sunI += m.sunI * w; acc.hemiI += m.hemiI * w;
      acc.exposure += m.exposure * w; acc.cloudAmt += m.cloudAmt * w; acc.stars += m.stars * w; acc.glow += m.glow * w;
    }
    mood.top.lerp(acc.top, k); mood.mid.lerp(acc.mid, k); mood.horizon.lerp(acc.horizon, k); mood.fog.lerp(acc.fog, k);
    mood.sun.lerp(acc.sun, k); mood.hemiSky.lerp(acc.hemiSky, k); mood.hemiGround.lerp(acc.hemiGround, k);
    mood.cloud.lerp(acc.cloud, k); mood.cloudShade.lerp(acc.cloudShade, k); mood.glowCol.lerp(acc.glowCol, k);
    mood.fogNear += (acc.fogNear - mood.fogNear) * k; mood.fogFar += (acc.fogFar - mood.fogFar) * k;
    mood.sunI += (acc.sunI - mood.sunI) * k; mood.hemiI += (acc.hemiI - mood.hemiI) * k; mood.exposure += (acc.exposure - mood.exposure) * k;
    mood.cloudAmt += (acc.cloudAmt - mood.cloudAmt) * k; mood.stars += (acc.stars - mood.stars) * k; mood.glow += (acc.glow - mood.glow) * k;
    void t;
  }

  private apply(): void {
    const e = this.engine;
    const m = this.mood;
    const fog = e.scene.fog as THREE.Fog;
    fog.color.copy(m.fog);
    fog.near = m.fogNear;
    fog.far = m.fogFar;
    (e.scene.background as THREE.Color | null)?.copy?.(m.horizon);
    e.sun.color.copy(m.sun);
    e.sun.intensity = m.sunI;
    e.hemi.color.copy(m.hemiSky);
    e.hemi.groundColor.copy(m.hemiGround);
    e.hemi.intensity = m.hemiI;
    e.renderer.toneMappingExposure = m.exposure;
    const u = this.skyU;
    (u.uTop.value as THREE.Color).copy(m.top);
    (u.uMid.value as THREE.Color).copy(m.mid);
    // horizon colour of the dome matches the fog so distant terrain melts into it
    (u.uHorizon.value as THREE.Color).copy(m.fog).lerp(m.horizon, 0.35);
    (u.uSunCol.value as THREE.Color).copy(m.sun);
    (u.uCloud.value as THREE.Color).copy(m.cloud);
    (u.uCloudShade.value as THREE.Color).copy(m.cloudShade);
    (u.uGlowCol.value as THREE.Color).copy(m.glowCol);
    u.uCloudAmt.value = m.cloudAmt;
    u.uStars.value = m.stars;
    u.uGlow.value = m.glow;
    waterUniforms.uSkyCol.value.copy(m.mid).lerp(m.horizon, 0.4);
    waterUniforms.uSunCol.value.copy(m.sun);
  }

  update(_region: RegionId, time: number, dt: number, playerPos: THREE.Vector3): void {
    timeU.value = time;
    // position-based blend weights (smooth across region borders and corridors)
    let sum = 0;
    for (const id of IDS) {
      const r = REGIONS[id];
      const d = Math.hypot(playerPos.x - r.center[0], playerPos.z - r.center[1]) / (r.radius * 0.95);
      const w = Math.exp(-d * d * 2.6);
      this.weights[id] = w;
      sum += w;
    }
    for (const id of IDS) this.weights[id] /= sum || 1;
    this.blend(Math.min(dt, 0.1), !this.init);
    this.init = true;
    this.apply();
    const cam = this.engine.camera.position;
    this.sky.position.copy(cam);
    this.islands.position.set(cam.x * 0.92, 0, cam.z * 0.92);
    for (const c of this.islands.children) c.position.y = c.userData.baseY + Math.sin(time * 0.25 + c.userData.ph) * 3;
    void TAU;
  }
}
