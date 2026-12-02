import * as THREE from 'three';
import type { Physics } from '../Physics';
import { timeU, type Ctx, Motes } from './common';

const noiseGlsl = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm2(vec2 p){ return vn(p)*0.55 + vn(p*2.07+3.1)*0.3 + vn(p*4.3+7.7)*0.15; }
`;

export interface WaterOpts {
  level: number;
  cx: number;
  cz: number;
  half: number;
  shallow: THREE.ColorRepresentation;
  deep: THREE.ColorRepresentation;
  foam?: THREE.ColorRepresentation;
  sky?: THREE.ColorRepresentation;
  /** clamp for water depth texture (m) */
  maxDepth?: number;
  glow?: THREE.ColorRepresentation;
  glowAmount?: number;
  /** only draw water where this returns true (region mask) */
  region?: (x: number, z: number) => boolean;
  opacity?: number;
  res?: number;
}

export const waterUniforms = {
  uSunDir: { value: new THREE.Vector3(60, 120, 40).normalize() },
  uSunCol: { value: new THREE.Color('#fff1d6') },
  uSkyCol: { value: new THREE.Color('#bcd8ff') },
};

/** Stylised animated water plane with a baked depth map for shoreline foam and colour. */
export function createWater(ctx: Ctx, o: WaterOpts): THREE.Mesh {
  const res = o.res ?? 256;
  const data = new Uint8Array(res * res * 4);
  const maxD = o.maxDepth ?? 3.5;
  let any = false;
  for (let j = 0; j < res; j++)
    for (let i = 0; i < res; i++) {
      const x = o.cx - o.half + ((i + 0.5) / res) * o.half * 2;
      const z = o.cz - o.half + ((j + 0.5) / res) * o.half * 2;
      let d = o.level - ctx.physics.terrainHeight(x, z);
      if (o.region && !o.region(x, z)) d = -1;
      if (d > 0) any = true;
      const v = d <= 0 ? 0 : Math.min(255, 4 + (d / maxD) * 251);
      const k = (j * res + i) * 4;
      data[k] = v;
      data[k + 1] = d > 0 ? 255 : 0;
      data[k + 2] = 0;
      data[k + 3] = 255;
    }
  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: timeU,
        uDepth: { value: tex },
        uBox: { value: new THREE.Vector4(o.cx - o.half, o.cz - o.half, o.half * 2, maxD) },
        uShallow: { value: new THREE.Color(o.shallow) },
        uDeep: { value: new THREE.Color(o.deep) },
        uFoam: { value: new THREE.Color(o.foam ?? '#ffffff') },
        uGlow: { value: new THREE.Color(o.glow ?? '#000000') },
        uGlowAmt: { value: o.glowAmount ?? 0 },
        uOpacity: { value: o.opacity ?? 0.88 },
        uSunDir: waterUniforms.uSunDir,
        uSunCol: waterUniforms.uSunCol,
        uSkyCol: waterUniforms.uSkyCol,
      },
    ]),
    vertexShader: /* glsl */ `
      varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform sampler2D uDepth; uniform vec4 uBox;
      uniform vec3 uShallow, uDeep, uFoam, uGlow, uSunDir, uSunCol, uSkyCol; uniform float uGlowAmt, uOpacity;
      varying vec3 vW;
      #include <common>
      #include <fog_pars_fragment>
      ${noiseGlsl}
      void main(){
        vec2 uv = (vW.xz - uBox.xy) / uBox.z;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
        vec4 dt = texture2D(uDepth, uv);
        float d = (dt.r * 255.0 - 4.0) / 251.0 * uBox.w;
        float cover = dt.g;
        if (cover < 0.5 && dt.r < 0.005) discard;
        d = max(d, 0.0);
        vec2 p = vW.xz;
        float t = uTime;
        // ripple normal from two scrolling noise fields
        float e = 0.06;
        vec2 q1 = p * 0.55 + vec2(t * 0.06, t * 0.045);
        vec2 q2 = p * 1.3 - vec2(t * 0.09, -t * 0.07);
        float n0 = fbm2(q1) + fbm2(q2) * 0.6;
        float nx = fbm2(q1 + vec2(e, 0.0)) + fbm2(q2 + vec2(e, 0.0)) * 0.6;
        float nz = fbm2(q1 + vec2(0.0, e)) + fbm2(q2 + vec2(0.0, e)) * 0.6;
        vec3 N = normalize(vec3((n0 - nx) * 1.6, 1.0, (n0 - nz) * 1.6));
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        vec3 L = normalize(uSunDir);
        vec3 R = reflect(-L, N);
        float spec = pow(max(dot(R, V), 0.0), 70.0);
        float depthK = smoothstep(0.0, 2.2, d);
        vec3 col = mix(uShallow, uDeep, depthK);
        col += uGlow * uGlowAmt * (0.55 + 0.45 * n0);
        col = mix(col, uSkyCol, fres * 0.4);
        col += uSunCol * spec * 0.9;
        // caustic-ish light bands
        float caus = smoothstep(0.62, 0.9, vn(p * 1.8 + vec2(t * 0.2, -t * 0.15)) * vn(p * 2.4 - t * 0.12));
        col += caus * 0.08 * (1.0 - depthK);
        // shoreline foam
        float wob = fbm2(p * 1.4 + t * 0.12) * 0.28;
        float foam = smoothstep(0.2, 0.03, d + wob * 0.5 - 0.08) * (0.6 + 0.4 * sin(t * 1.4 + d * 22.0 + wob * 8.0));
        foam += smoothstep(0.9, 0.62, vn(p * 3.0 + t * 0.1)) * smoothstep(0.5, 0.2, d) * 0.08;
        col = mix(col, uFoam, clamp(foam, 0.0, 1.0));
        float alpha = smoothstep(0.0, 0.35, d) * (0.5 + 0.42 * depthK) * uOpacity / 0.88 + foam * 0.3;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const geo = new THREE.PlaneGeometry(o.half * 2, o.half * 2, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(o.cx, o.level, o.cz);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  mesh.visible = any;
  ctx.group.add(mesh);
  return mesh;
}

/**
 * Waterfall: a ribbon following the terrain surface from (x0,z0) (top) down to (x1,z1),
 * with scrolling streak shader and mist particles at the base.
 */
export function createWaterfall(ctx: Ctx, physics: Physics, top: [number, number], bottom: [number, number], width: number, opts: { color?: THREE.ColorRepresentation; mist?: THREE.ColorRepresentation; lift?: number } = {}): { mist: Motes; base: THREE.Vector3 } {
  const segs = 28;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const dx = bottom[0] - top[0];
  const dz = bottom[1] - top[1];
  const len = Math.hypot(dx, dz);
  const nx = -dz / len;
  const nz = dx / len;
  const lift = opts.lift ?? 0.5;
  let prevH = physics.terrainHeight(top[0], top[1]);
  let accum = 0;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const x = top[0] + dx * t;
    const z = top[1] + dz * t;
    const h = physics.terrainHeight(x, z);
    accum += Math.abs(h - prevH) + len / segs * 0.2;
    prevH = h;
    for (const s of [-1, 1]) {
      const w = width * (0.5 + 0.35 * t) * s;
      const px = x + nx * w;
      const pz = z + nz * w;
      pos.push(px, Math.max(physics.terrainHeight(px, pz), h - 0.5) + lift * (1 - t * 0.5), pz);
      uv.push(s < 0 ? 0 : 1, accum);
    }
    if (i < segs) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: timeU, uCol: { value: new THREE.Color(opts.color ?? '#aee6ff') } }]),
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uCol; varying vec2 vUv;
      #include <common>
      #include <fog_pars_fragment>
      ${noiseGlsl}
      void main(){
        float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float s = vn(vec2(vUv.x * 9.0, vUv.y * 0.55 + uTime * 2.6)) * 0.6 + vn(vec2(vUv.x * 22.0 + 4.0, vUv.y * 0.9 + uTime * 4.0)) * 0.4;
        float streak = smoothstep(0.25, 0.85, s);
        vec3 col = mix(uCol, vec3(1.0), streak * 0.75);
        float a = edge * (0.45 + 0.5 * streak);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  ctx.group.add(mesh);
  const bh = physics.terrainHeight(bottom[0], bottom[1]);
  const base = new THREE.Vector3(bottom[0], bh, bottom[1]);
  const mist = new Motes(
    { count: 90, size: 14, height: 5, colors: [opts.mist ?? '#e6f6ff'], pointSize: 2.6, maxPx: 150, rise: 0.12, drift: 1.2, speed: 0.6, opacity: 0.35, additive: false },
    ctx.rand
  );
  mist.anchor = base;
  ctx.group.add(mist.points);
  ctx.updaters.push((_t, _dt, p) => mist.update(p, physics, 1));
  return { mist, base };
}
