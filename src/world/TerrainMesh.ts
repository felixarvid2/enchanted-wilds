import * as THREE from 'three';
import { REGIONS, WORLD_HALF_SIZE, type RegionId } from '../core/types';
import type { Physics } from './Physics';
import { playableMask, waterLevel } from './Terrain';
import { fbm, smoothstep } from '../core/noise';
import type { Quality } from '../core/Settings';
import { PATHS } from './regions/layout';

/**
 * Chunked stylised terrain: per-region palettes baked into vertex colours, plus a splat texture
 * (paths / cobble / flagstone) and fine procedural detail in the fragment shader.
 * Normals come from the shared heightfield so chunk seams are invisible.
 */
interface Palette {
  a: string; // low / shaded grass
  b: string; // bright grass
  c: string; // accent patches (flowers, dry grass, moss)
  dirt: string;
  rock: string;
  bed: string; // under water
}

const PAL: Record<RegionId, Palette> = {
  forest: { a: '#2a7236', b: '#78c64c', c: '#4aa05a', dirt: '#8a6a45', rock: '#6e6a58', bed: '#6a5a3a' },
  plains: { a: '#8cbe3f', b: '#e2cf5c', c: '#b8d04a', dirt: '#c9a566', rock: '#8f8672', bed: '#8a7a4a' },
  valley: { a: '#4c6a9c', b: '#9686e0', c: '#6fb4d8', dirt: '#8c84b8', rock: '#6a68a0', bed: '#2f3f78' },
  swamp: { a: '#27463a', b: '#527a4a', c: '#3f8a6a', dirt: '#4a4030', rock: '#4a5a4e', bed: '#1f3a30' },
  castle: { a: '#58875a', b: '#a6c47a', c: '#c780c8', dirt: '#9a8a78', rock: '#7a7088', bed: '#5a5a70' },
};
const IDS = Object.keys(PAL) as RegionId[];

const SPLAT = 1024;

function bakeSplat(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = SPLAT;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, SPLAT, SPLAT);
  const k = SPLAT / (WORLD_HALF_SIZE * 2);
  const X = (x: number) => (x + WORLD_HALF_SIZE) * k;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.globalCompositeOperation = 'lighter';
  const draw = (pts: [number, number][], w: number, col: string) => {
    g.strokeStyle = col;
    g.lineWidth = Math.max(1.2, w * k);
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), X(p[1])) : g.moveTo(X(p[0]), X(p[1]))));
    g.stroke();
  };
  g.filter = 'blur(1.2px)';
  for (const p of PATHS) {
    if (p.kind === 'cobble') draw(p.pts, p.width, '#00ff00');
    else {
      draw(p.pts, p.width * 1.35, '#880000'); // soft wide edge
      draw(p.pts, p.width, '#ff0000');
    }
  }
  const disc = (x: number, z: number, r: number, col: string) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(X(x), X(z), r * k, 0, Math.PI * 2);
    g.fill();
  };
  // Village plaza (cobble with dirt apron), castle courtyard, arenas
  disc(0, 20, 17, '#990000');
  disc(0, 20, 12.5, '#00ff00');
  disc(0, -215, 27, '#00ff00');
  disc(0, -175, 12, '#00ff00');
  disc(-55, -245, 15, '#007700');
  disc(0, 200, 19, '#aa0000'); // Thornmaw clearing: trampled earth
  disc(42, 262, 14, '#aa0000'); // goblin camp
  disc(358, -10, 23, '#0000ff'); // colossus arena slabs
  disc(-358, -10, 23, '#0000ff'); // temple arena
  disc(270, -10, 12, '#0000cc'); // rune terrace
  disc(178, 6, 8, '#880000');
  disc(-180, 12, 7, '#770000');
  disc(-55, 258, 9, '#0000aa'); // forest shrine flagstones
  disc(60, 68, 9, '#880000'); // farm yard
  disc(-70, -45, 10, '#0000aa');
  g.filter = 'none';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.flipY = false;
  return tex;
}

const noiseGlsl = /* glsl */ `
float th(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float tn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(th(i), th(i+vec2(1,0)), f.x), mix(th(i+vec2(0,1)), th(i+vec2(1,1)), f.x), f.y); }
`;

export function buildTerrainMesh(scene: THREE.Scene, physics: Physics, quality: Quality): THREE.Group {
  const group = new THREE.Group();
  group.name = 'terrain';
  const step = quality === 'low' ? 4 : 2;
  const chunks = 12;
  const size = WORLD_HALF_SIZE * 2;
  const chunkSize = size / chunks;
  const segs = Math.round(chunkSize / step);
  const splat = bakeSplat();

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSplat = { value: splat };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aDirt;\nvarying vec3 vDirt;\nvarying vec3 vTW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDirt = aDirt;\nvTW = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uSplat;\nvarying vec3 vDirt;\nvarying vec3 vTW;\n${noiseGlsl}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 w = vTW.xz;
          float n1 = tn(w * 0.18);
          float n2 = tn(w * 0.9 + 11.0);
          float n3 = tn(w * 3.7 + 5.0);
          float n4 = tn(w * 14.0);
          // organic ground variation + tiny speckle
          diffuseColor.rgb *= 0.86 + 0.26 * n1 + 0.1 * (n2 - 0.5) + 0.07 * (n4 - 0.5);
          vec4 sp = texture2D(uSplat, (w + 420.0) / 840.0);
          float edge = (n2 * 0.5 + n3 * 0.5 - 0.5) * 0.32;
          float dirt = smoothstep(0.42, 0.62, sp.r + edge);
          vec3 dcol = vDirt * (0.82 + 0.3 * n2 + 0.12 * (n3 - 0.5));
          // pebbles
          dcol *= 1.0 - 0.18 * smoothstep(0.78, 0.9, n4);
          diffuseColor.rgb = mix(diffuseColor.rgb, dcol, dirt);
          // cobblestones
          float cob = smoothstep(0.4, 0.55, sp.g + edge * 0.5);
          if (cob > 0.001) {
            vec2 g = w * vec2(1.1, 1.45);
            g.x += floor(g.y) * 0.5;
            vec2 id = floor(g); vec2 f = fract(g);
            float mortar = step(0.07, f.x) * step(0.1, f.y);
            float v = th(id);
            vec3 stone = mix(vec3(0.46, 0.42, 0.52), vec3(0.74, 0.68, 0.74), v);
            stone *= mix(0.55, 1.0, mortar) * (0.9 + 0.15 * n3);
            diffuseColor.rgb = mix(diffuseColor.rgb, stone, cob);
          }
          // large flagstone slabs (arenas, terraces, shrines)
          float fl = smoothstep(0.4, 0.55, sp.b + edge * 0.4);
          if (fl > 0.001) {
            vec2 g = w * 0.32;
            vec2 id = floor(g); vec2 f = fract(g);
            float gap = step(0.045, f.x) * step(0.045, f.y);
            float v = th(id + 3.0);
            vec3 stone = mix(vec3(0.42, 0.42, 0.55), vec3(0.66, 0.65, 0.78), v) * mix(vec3(0.5), vec3(1.0), gap);
            stone = mix(stone, diffuseColor.rgb * 1.7, 0.18) * (0.88 + 0.2 * n2);
            diffuseColor.rgb = mix(diffuseColor.rgb, stone, fl);
          }
        }`
      );
  };
  mat.customProgramCacheKey = () => 'terrain_v1';

  const cA = new THREE.Color();
  const cB = new THREE.Color();
  const cC = new THREE.Color();
  const col = new THREE.Color();
  const dcol = new THREE.Color();
  const rockC = new THREE.Color();
  const bedC = new THREE.Color();
  const snow = new THREE.Color('#e6e4ff');
  const pre: Record<string, { a: THREE.Color; b: THREE.Color; c: THREE.Color; d: THREE.Color; r: THREE.Color; bed: THREE.Color }> = {};
  for (const id of IDS) {
    const p = PAL[id];
    pre[id] = { a: new THREE.Color(p.a), b: new THREE.Color(p.b), c: new THREE.Color(p.c), d: new THREE.Color(p.dirt), r: new THREE.Color(p.rock), bed: new THREE.Color(p.bed) };
  }
  const wts = new Float32Array(IDS.length);

  for (let cz = 0; cz < chunks; cz++)
    for (let cx = 0; cx < chunks; cx++) {
      const geo = new THREE.PlaneGeometry(chunkSize, chunkSize, segs, segs);
      geo.rotateX(-Math.PI / 2);
      const ox = -WORLD_HALF_SIZE + (cx + 0.5) * chunkSize;
      const oz = -WORLD_HALF_SIZE + (cz + 0.5) * chunkSize;
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const n = pos.count;
      const colors = new Float32Array(n * 3);
      const dirts = new Float32Array(n * 3);
      const normals = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const x = pos.getX(i) + ox;
        const z = pos.getZ(i) + oz;
        const h = physics.terrainHeight(x, z);
        pos.setY(i, h);
        // normal from shared heightfield
        const e = 2;
        const nx = physics.terrainHeight(x - e, z) - physics.terrainHeight(x + e, z);
        const nz = physics.terrainHeight(x, z - e) - physics.terrainHeight(x, z + e);
        const nl = Math.hypot(nx, 2 * e, nz);
        normals[i * 3] = nx / nl;
        normals[i * 3 + 1] = (2 * e) / nl;
        normals[i * 3 + 2] = nz / nl;
        const steep = 1 - normals[i * 3 + 1];
        // region weights
        let ws = 0;
        for (let k = 0; k < IDS.length; k++) {
          const r = REGIONS[IDS[k]];
          const d = Math.hypot(x - r.center[0], z - r.center[1]) / r.radius;
          const w = Math.exp(-d * d * 7) + 1e-5;
          wts[k] = w;
          ws += w;
        }
        cA.setRGB(0, 0, 0);
        cB.setRGB(0, 0, 0);
        cC.setRGB(0, 0, 0);
        dcol.setRGB(0, 0, 0);
        rockC.setRGB(0, 0, 0);
        bedC.setRGB(0, 0, 0);
        for (let k = 0; k < IDS.length; k++) {
          const w = wts[k] / ws;
          const p = pre[IDS[k]];
          cA.r += p.a.r * w; cA.g += p.a.g * w; cA.b += p.a.b * w;
          cB.r += p.b.r * w; cB.g += p.b.g * w; cB.b += p.b.b * w;
          cC.r += p.c.r * w; cC.g += p.c.g * w; cC.b += p.c.b * w;
          dcol.r += p.d.r * w; dcol.g += p.d.g * w; dcol.b += p.d.b * w;
          rockC.r += p.r.r * w; rockC.g += p.r.g * w; rockC.b += p.r.b * w;
          bedC.r += p.bed.r * w; bedC.g += p.bed.g * w; bedC.b += p.bed.b * w;
        }
        const f1 = fbm(x * 0.045, z * 0.045, 3) * 0.5 + 0.5;
        const f2 = fbm(x * 0.012 + 50, z * 0.012, 2) * 0.5 + 0.5;
        col.copy(cA).lerp(cB, Math.min(1, Math.max(0, f1 * 1.15 - 0.1)));
        // accent patches
        col.lerp(cC, smoothstep(0.58, 0.8, f2) * 0.55);
        // darker toward low spots and gentle hue drift
        col.multiplyScalar(0.88 + 0.2 * f1);
        const m = playableMask(x, z);
        const outside = 1 - m;
        // slopes become rock; outside the playable area mountains are rocky with forested lower flanks
        const rockAmt = Math.min(1, Math.max(0, smoothstep(0.16, 0.42, steep) + outside * 0.65));
        col.lerp(rockC, rockAmt);
        if (h > 34 + fbm(x * 0.05, z * 0.05, 2) * 4) col.lerp(snow, smoothstep(34, 48, h) * (0.4 + 0.5 * (1 - steep * 2)));
        // shoreline wetness / bed
        const wl = waterLevel(x, z);
        if (wl > -100) {
          const wet = smoothstep(wl + 0.9, wl + 0.05, h);
          col.lerp(bedC, wet * 0.85);
        }
        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
        dirts[i * 3] = dcol.r;
        dirts[i * 3 + 1] = dcol.g;
        dirts[i * 3 + 2] = dcol.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('aDirt', new THREE.BufferAttribute(dirts, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geo.deleteAttribute('uv');
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(ox, 0, oz);
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      group.add(mesh);
    }
  scene.add(group);
  return group;
}
