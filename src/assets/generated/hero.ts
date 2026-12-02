import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export type ProceduralModelOptions = {
  wireframe?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  textureSize?: number;
  textureAnisotropy?: number;
  qualityPriority?: 'reference-fidelity' | 'balanced';
};

export type ProceduralModelRuntime = {
  nodes: Record<string, THREE.Object3D>;
  meshes: Record<string, THREE.Mesh>;
  sockets: Record<string, THREE.Object3D>;
  colliders: Record<string, unknown>;
  destructionGroups: Record<string, THREE.Object3D[]>;
};

type SculptMaterialSpec = Record<string, any>;

type ProudRingStack = { rings: [number, number, number, number][] };

// Signed distance to a stack of ellipse rings. Negative inside, positive outside.
//
// The sign is exact; the magnitude is the first-order estimate f / |grad f|, which UNDERSTATES how
// clear an outside point is and OVERSTATES how deep an inside point is. Both errors make the march
// below push slightly further than strictly necessary, which is the safe direction: the failure
// being prevented is a component sinking into the one beneath it and rendering as a bare patch.
function ringStackDistance(stack: ProudRingStack, x: number, y: number, z: number): number {
  const rings = stack.rings;
  const yMin = rings[0][0];
  const yMax = rings[rings.length - 1][0];
  let rx = rings[0][1];
  let rz = rings[0][2];
  let zc = rings[0][3];
  if (y >= yMax) {
    const last = rings[rings.length - 1];
    rx = last[1]; rz = last[2]; zc = last[3];
  } else if (y > yMin) {
    for (let i = 0; i + 1 < rings.length; i += 1) {
      const lo = rings[i];
      const hi = rings[i + 1];
      if (y >= lo[0] && y <= hi[0]) {
        const span = hi[0] - lo[0];
        const t = span > 1e-9 ? (y - lo[0]) / span : 0;
        rx = lo[1] + (hi[1] - lo[1]) * t;
        rz = lo[2] + (hi[2] - lo[2]) * t;
        zc = lo[3] + (hi[3] - lo[3]) * t;
        break;
      }
    }
  }
  const dx = x / rx;
  const dz = (z - zc) / rz;
  const f = dx * dx + dz * dz - 1;
  const gx = (2 * x) / (rx * rx);
  const gz = (2 * (z - zc)) / (rz * rz);
  const grad = Math.hypot(gx, gz);
  const radial = grad < 1e-12 ? -Math.min(rx, rz) : f / grad;
  const axial = Math.max(yMin - y, y - yMax);
  return Math.hypot(Math.max(radial, 0), Math.max(axial, 0)) + Math.min(Math.max(radial, axial), 0);
}

// Push every vertex outward until it stands `clearance` clear of the target's surface.
//
// WHY THE AUTHORED NUMBERS ARE ONLY A LOWER BOUND. A ring is an ELLIPSE, and the surface it has to
// clear generally is not. Any single ellipse that clears the widest point is loose at the narrowest
// and vice versa, so hand-widening moves the error rather than shrinking it -- measured on hair,
// where widening the side masses took closure from 42.2% to 40.9%, worse on all six views, with
// dark coverage DOWN because the widened mass had slid off the skull. Here the authored width is a
// floor and the real radius is MEASURED per vertex.
//
// Each vertex travels along its OWN radial spoke rather than along the field's gradient, so the
// ring keeps its vertex order and its seam positions and only its radius changes. `maxPush` is
// required, not a safeguard: an uncapped march walks inner vertices straight through the target and
// out the far side, closing the very gap the component exists to leave.
function applyStandProud(
  geometry: THREE.BufferGeometry,
  marcher: THREE.Object3D,
  target: THREE.Object3D,
  stack: ProudRingStack,
  clearance: number,
  maxPush: number,
): void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  marcher.updateWorldMatrix(true, false);
  target.updateWorldMatrix(true, false);
  const toTarget = new THREE.Matrix4().copy(target.matrixWorld).invert().multiply(marcher.matrixWorld);
  const fromTarget = new THREE.Matrix4().copy(toTarget).invert();
  const p = new THREE.Vector3();
  // A vertex can exhaust `maxPush` and still be inside the target. That is the cap doing its job --
  // an uncapped march walks vertices out the far side -- but it means the clearance this function
  // promises was NOT achieved, and saying nothing there hides exactly the defect the caller asked
  // to be protected from. Measured on the shipped fixture: 2 of 8 sampled hair vertices sat 0.059
  // inside a skull against a 0.04 cap and could never have reached clear.
  let unresolved = 0;

  for (let i = 0; i < position.count; i += 1) {
    p.fromBufferAttribute(position, i).applyMatrix4(toTarget);
    // The spoke is the vertex's own radial direction in the target's frame; marching along it keeps
    // each ring a ring, since every vertex holds its own angle and only its radius changes.
    //
    // A vertex on the axis has no radial direction at all -- and that is precisely the crown, the
    // one place a bald patch is most visible. Skipping it leaves the exact failure this function
    // exists to prevent. So a degenerate spoke marches axially instead, out through whichever cap
    // it is nearer, which is the direction the field itself measures there.
    const spokeLength = Math.hypot(p.x, p.z);
    const onAxis = spokeLength < 1e-9;
    const midHeight = (stack.rings[0][0] + stack.rings[stack.rings.length - 1][0]) / 2;
    const sx = onAxis ? 0 : p.x / spokeLength;
    const sz = onAxis ? 0 : p.z / spokeLength;
    const sy = onAxis ? (p.y >= midHeight ? 1 : -1) : 0;

    let travelled = 0;
    for (let step = 0; step < 24; step += 1) {
      const gap = ringStackDistance(stack, p.x, p.y, p.z);
      if (gap >= clearance) break;
      const move = Math.min(Math.max(0.002, clearance - gap), maxPush - travelled);
      if (move <= 0) break;
      p.x += sx * move;
      p.y += sy * move;
      p.z += sz * move;
      travelled += move;
    }

    if (ringStackDistance(stack, p.x, p.y, p.z) < clearance) unresolved += 1;

    p.applyMatrix4(fromTarget);
    position.setXYZ(i, p.x, p.y, p.z);
  }

  position.needsUpdate = true;
  geometry.computeVertexNormals();

  geometry.userData.standProud = { clearance, maxPush, unresolved, total: position.count };
  if (unresolved > 0) {
    console.warn(
      `standProud: ${unresolved}/${position.count} vertices could not reach ${clearance} within ` +
      `maxPush ${maxPush}. They are still inside the target and will render as bare patches. ` +
      `Raise maxPush, or move the component out so it does not start that deep.`,
    );
  }
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function readLayerNumber(value: unknown, keys: string[], fallback: number): number {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of keys) {
      if (typeof record[key] === 'number') return record[key] as number;
    }
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = /^#[0-9a-f]{3}$/i.test(hex)
    ? '#' + hex.slice(1).split('').map((part) => part + part).join('')
    : hex;
  const value = /^#[0-9a-f]{6}$/i.test(normalized) ? Number.parseInt(normalized.slice(1), 16) : 0x8a7a5f;
  return [clampAlbedoChannel((value >> 16) & 255), clampAlbedoChannel((value >> 8) & 255), clampAlbedoChannel(value & 255)];
}

function materialPalette(spec: SculptMaterialSpec): string[] {
  const palette = spec.colorVariation?.palette;
  if (Array.isArray(palette) && palette.length > 0) return palette.filter((value) => typeof value === 'string');
  const secondary = spec.albedo?.secondary;
  const colors = [spec.baseColor ?? spec.color ?? spec.albedo?.dominant, ...(Array.isArray(secondary) ? secondary : [])];
  return colors.filter((value): value is string => typeof value === 'string' && value.startsWith('#'));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function clampAlbedoChannel(value: number): number {
  return Math.max(30, Math.min(240, Math.round(value)));
}

function clampPbrF0(value: number): number {
  return Math.max(0.02, Math.min(1, value));
}

function clampPbrIor(value: number): number {
  return Math.max(1, Math.min(2.5, value));
}

function clampPbrMetalness(value: number): number {
  return value >= 0.5 ? 1 : 0;
}

function clampedAlbedoColor(spec: SculptMaterialSpec): THREE.Color {
  const source = typeof spec.baseColor === 'string' ? spec.baseColor : '#8A7A5F';
  // setStyle with an explicit SRGBColorSpace, NOT the numeric constructor.
  //
  // `new THREE.Color(r, g, b)` treats its arguments as LINEAR working-space components,
  // while an authored `baseColor` hex is sRGB. Feeding one to the other skipped the
  // transfer function and lifted every dark albedo: #2e2a28, authored as a near-black
  // vinyl, rendered at roughly sRGB 0.46 — a mid grey. The error is largest exactly where
  // it matters most, because the transfer curve is steepest near black.
  return new THREE.Color().setStyle(source, THREE.SRGBColorSpace);
}

function smoothCurve(value: number): number {
  return value * value * (3 - 2 * value);
}

function periodicHash(x: number, y: number, seed: number, periodX: number, periodY: number): number {
  const wrappedX = ((x % periodX) + periodX) % periodX;
  const wrappedY = ((y % periodY) + periodY) % periodY;
  let value = Math.imul(wrappedX + seed * 17, 374761393) ^ Math.imul(wrappedY + seed * 31, 668265263);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function periodicValueNoise(u: number, v: number, seed: number, periodX: number, periodY: number): number {
  const x = u * periodX;
  const y = v * periodY;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = smoothCurve(x - x0);
  const ty = smoothCurve(y - y0);
  const a = periodicHash(x0, y0, seed, periodX, periodY);
  const b = periodicHash(x0 + 1, y0, seed, periodX, periodY);
  const c = periodicHash(x0, y0 + 1, seed, periodX, periodY);
  const d = periodicHash(x0 + 1, y0 + 1, seed, periodX, periodY);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, tx), THREE.MathUtils.lerp(c, d, tx), ty);
}

type SurfaceBand = {
  frequency: number;
  amplitude: number;
  stretchX: number;
  stretchY: number;
  ridge: boolean;
};

function surfaceBands(spec: SculptMaterialSpec): SurfaceBand[] {
  const source = Array.isArray(spec.surfaceFrequencyBands) ? spec.surfaceFrequencyBands : [];
  const parsed = source.flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const band = item as Record<string, unknown>;
    const frequency = typeof band.frequency === 'number' ? band.frequency : 0;
    const amplitude = typeof band.amplitude === 'number' ? band.amplitude : 0;
    if (frequency <= 0 || amplitude <= 0) return [];
    const stretch = Array.isArray(band.stretch) ? band.stretch : [1, 1];
    const description = `${String(band.pattern ?? '')} ${String(band.role ?? '')}`.toLowerCase();
    return [{
      frequency,
      amplitude,
      stretchX: typeof stretch[0] === 'number' ? Math.max(0.1, stretch[0]) : 1,
      stretchY: typeof stretch[1] === 'number' ? Math.max(0.1, stretch[1]) : 1,
      ridge: /(ridge|groove|grain|fiber|striated|crack)/.test(description),
    }];
  });
  return parsed.length > 0 ? parsed : [
    { frequency: 2, amplitude: 0.42, stretchX: 1, stretchY: 1, ridge: false },
    { frequency: 12, amplitude: 0.22, stretchX: 1, stretchY: 1, ridge: false },
    { frequency: 56, amplitude: 0.08, stretchX: 1, stretchY: 1, ridge: false },
  ];
}

function sampleSurface(u: number, v: number, bands: SurfaceBand[], seed: number): number {
  let value = 0;
  let weight = 0;
  for (let index = 0; index < bands.length; index += 1) {
    const band = bands[index];
    const periodX = Math.max(1, Math.round(band.frequency * band.stretchX));
    const periodY = Math.max(1, Math.round(band.frequency * band.stretchY));
    let sample = periodicValueNoise(u, v, seed + index * 1013, periodX, periodY);
    if (band.ridge) sample = 1 - Math.abs(sample * 2 - 1);
    value += sample * band.amplitude;
    weight += band.amplitude;
  }
  return weight > 0 ? clamp01(value / weight) : 0.5;
}

function mixPalette(colors: [number, number, number][], value: number): [number, number, number] {
  if (colors.length === 1) return colors[0];
  const scaled = clamp01(value) * (colors.length - 1);
  const index = Math.min(colors.length - 2, Math.floor(scaled));
  const mix = scaled - index;
  const a = colors[index];
  const b = colors[index + 1];
  return [
    Math.round(THREE.MathUtils.lerp(a[0], b[0], mix)),
    Math.round(THREE.MathUtils.lerp(a[1], b[1], mix)),
    Math.round(THREE.MathUtils.lerp(a[2], b[2], mix)),
  ];
}

type ColorGradientStop = { offset: number; color: string };
type ColorGradientSpec = {
  type: 'linear' | 'radial';
  axis: [number, number];
  stops: ColorGradientStop[];
};

function parseRgba(value: string): [number, number, number] {
  const match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(value);
  if (!match) return [138, 122, 95];
  return [clampAlbedoChannel(Number(match[1])), clampAlbedoChannel(Number(match[2])), clampAlbedoChannel(Number(match[3]))];
}

// Analytical per-pixel gradient sample. The extraction schema's colorGradient carries
// exact rgba(...) stop colors (see extract_part_color_recipe.py), so this samples the
// same trend directly in JS math rather than round-tripping through a Canvas 2D
// createLinearGradient/createRadialGradient object — same visual result, and it composes
// directly with the existing noise/height-correlated colorVariation blend below.
function sampleColorGradient(gradient: ColorGradientSpec, u: number, v: number): [number, number, number] {
  const stops = gradient.stops.length >= 2 ? gradient.stops : [{ offset: 0, color: 'rgba(138,122,95,1)' }, { offset: 1, color: 'rgba(138,122,95,1)' }];
  let t: number;
  if (gradient.type === 'radial') {
    const [cx, cy] = gradient.axis;
    const dx = u - cx;
    const dy = v - cy;
    const maxRadius = Math.max(0.001, Math.hypot(Math.max(cx, 1 - cx), Math.max(cy, 1 - cy)));
    t = clamp01(Math.hypot(dx, dy) / maxRadius);
  } else {
    const [ax, ay] = gradient.axis;
    const projection = (u - 0.5) * ax + (v - 0.5) * ay;
    const maxProjection = 0.5 * (Math.abs(ax) + Math.abs(ay)) || 0.5;
    t = clamp01(projection / maxProjection + 0.5);
  }
  const scaled = t * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.max(0, Math.floor(scaled)));
  const mix = scaled - index;
  const a = parseRgba(stops[index].color);
  const b = parseRgba(stops[index + 1].color);
  return [
    THREE.MathUtils.lerp(a[0], b[0], mix),
    THREE.MathUtils.lerp(a[1], b[1], mix),
    THREE.MathUtils.lerp(a[2], b[2], mix),
  ];
}

function writePixel(data: Uint8ClampedArray, offset: number, red: number, green: number, blue: number): void {
  data[offset] = Math.max(0, Math.min(255, Math.round(red)));
  data[offset + 1] = Math.max(0, Math.min(255, Math.round(green)));
  data[offset + 2] = Math.max(0, Math.min(255, Math.round(blue)));
  data[offset + 3] = 255;
}

function makeCanvas(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function createMapTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  const projection = spec.textureProjection && typeof spec.textureProjection === 'object' ? spec.textureProjection : {};
  const repeat = Array.isArray(projection.repeat) ? projection.repeat : [2, 2];
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(
    typeof repeat[0] === 'number' ? repeat[0] : 2,
    typeof repeat[1] === 'number' ? repeat[1] : 2,
  );
  texture.anisotropy = Math.max(1, Math.round(options.textureAnisotropy ?? projection.anisotropy ?? 8));
  texture.needsUpdate = true;
  return texture;
}

type ProceduralTextureSet = {
  albedo: THREE.Texture;
  roughness: THREE.Texture;
  height: THREE.Texture;
  normal: THREE.Texture;
  ao: THREE.Texture;
  source: 'reference-pixel-extraction' | 'procedural';
};

function referenceMapUrl(spec: SculptMaterialSpec, channel: string): string | null {
  const reference = spec.referencePbr;
  if (!reference || typeof reference !== 'object') return null;
  if (reference.usable === false) return null;
  const confidence = typeof reference.confidence === 'number'
    ? reference.confidence
    : (typeof reference.estimatedFidelity === 'number' ? reference.estimatedFidelity : 0);
  const threshold = typeof reference.targetThreshold === 'number' ? reference.targetThreshold : 0.7;
  if (confidence < threshold) return null;
  const maps = reference.maps;
  if (!maps || typeof maps !== 'object') return null;
  const map = (maps as Record<string, unknown>)[channel];
  if (!map || typeof map !== 'object') return null;
  const record = map as Record<string, unknown>;
  const url = typeof record.url === 'string' && record.url.trim() ? record.url : record.path;
  return typeof url === 'string' && url.trim() ? url : null;
}

function createLoadedMapTexture(
  url: string,
  colorSpace: THREE.ColorSpace,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): THREE.Texture {
  const texture = new THREE.TextureLoader().load(url);
  const projection = spec.textureProjection && typeof spec.textureProjection === 'object' ? spec.textureProjection : {};
  const repeat = Array.isArray(projection.repeat) ? projection.repeat : [1, 1];
  texture.colorSpace = colorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(
    typeof repeat[0] === 'number' ? repeat[0] : 1,
    typeof repeat[1] === 'number' ? repeat[1] : 1,
  );
  texture.anisotropy = Math.max(1, Math.round(options.textureAnisotropy ?? projection.anisotropy ?? 8));
  texture.needsUpdate = true;
  return texture;
}

function makeReferenceTextureSet(spec: SculptMaterialSpec, options: ProceduralModelOptions): ProceduralTextureSet | null {
  const albedo = referenceMapUrl(spec, 'albedo');
  const roughness = referenceMapUrl(spec, 'roughness');
  const height = referenceMapUrl(spec, 'height');
  const normal = referenceMapUrl(spec, 'normal');
  const ao = referenceMapUrl(spec, 'ao');
  if (!albedo || !roughness || !height || !normal || !ao) return null;
  return {
    albedo: createLoadedMapTexture(albedo, THREE.SRGBColorSpace, spec, options),
    roughness: createLoadedMapTexture(roughness, THREE.NoColorSpace, spec, options),
    height: createLoadedMapTexture(height, THREE.NoColorSpace, spec, options),
    normal: createLoadedMapTexture(normal, THREE.NoColorSpace, spec, options),
    ao: createLoadedMapTexture(ao, THREE.NoColorSpace, spec, options),
    source: 'reference-pixel-extraction',
  };
}

function makeProceduralTextureSet(
  id: string,
  spec: SculptMaterialSpec,
  options: ProceduralModelOptions,
): ProceduralTextureSet | null {
  if (typeof document === 'undefined') return null;
  const qualityFirst = (options.qualityPriority ?? 'reference-fidelity') === 'reference-fidelity';
  const requested = options.textureSize ?? spec.textureResolution;
  const requestedSize = typeof requested === 'number' && Number.isFinite(requested)
    ? requested
    : (qualityFirst ? 1024 : 512);
  const size = Math.max(256, Math.min(2048, 2 ** Math.round(Math.log2(requestedSize))));
  const canvases = {
    albedo: makeCanvas(size),
    roughness: makeCanvas(size),
    height: makeCanvas(size),
    normal: makeCanvas(size),
    ao: makeCanvas(size),
  };
  const contexts = {
    albedo: canvases.albedo.getContext('2d'),
    roughness: canvases.roughness.getContext('2d'),
    height: canvases.height.getContext('2d'),
    normal: canvases.normal.getContext('2d'),
    ao: canvases.ao.getContext('2d'),
  };
  if (!contexts.albedo || !contexts.roughness || !contexts.height || !contexts.normal || !contexts.ao) return null;
  const images = {
    albedo: contexts.albedo.createImageData(size, size),
    roughness: contexts.roughness.createImageData(size, size),
    height: contexts.height.createImageData(size, size),
    normal: contexts.normal.createImageData(size, size),
    ao: contexts.ao.createImageData(size, size),
  };
  const seed = hashString(id);
  const bands = surfaceBands(spec);
  const heightField = new Float32Array(size * size);
  const roughnessField = new Float32Array(size * size);
  const palette = materialPalette(spec);
  const fallback = typeof spec.baseColor === 'string' ? spec.baseColor : '#8A7A5F';
  const colors = (palette.length >= 2 ? palette : [fallback, '#6E614B', '#A08F70']).map(hexToRgb);
  const baseRoughness = clamp01(readLayerNumber(spec.roughness, ['base'], 0.76));
  const roughnessVariation = clamp01(readLayerNumber(spec.roughness, ['variation'], 0.18));
  const colorAmplitude = clamp01(readLayerNumber(spec.colorVariation, ['amplitude', 'variation'], 0.18));
  const heightCorrelation = clamp01(readLayerNumber(spec.colorVariation, ['heightCorrelation'], 0.3));
  const colorGradient: ColorGradientSpec | undefined = spec.colorGradient;
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      const index = y * size + x;
      const height = sampleSurface(u, v, bands, seed + 101);
      const roughNoise = sampleSurface(u, v, bands, seed + 7001);
      const colorNoise = sampleSurface(u, v, bands, seed + 15013);
      heightField[index] = height;
      roughnessField[index] = clamp01(baseRoughness + (roughNoise - 0.5) * roughnessVariation * 2);
      let color: [number, number, number];
      if (colorGradient) {
        // Evidence-derived spatial gradient (Plan 1.3 Workstream C) takes priority
        // over the noise-based palette blend below — it is a measured trend, not a guess.
        color = sampleColorGradient(colorGradient, u, v);
      } else {
        const paletteValue = clamp01(
          0.5 + (colorNoise - 0.5) * colorAmplitude * 2 + (height - 0.5) * heightCorrelation
        );
        color = mixPalette(colors, paletteValue);
      }
      writePixel(images.albedo.data, index * 4, color[0], color[1], color[2]);
    }
  }
  const normalStrength = Math.max(0.05, readLayerNumber(spec.normal, ['strength', 'amplitude'], 0.35));
  const aoStrength = clamp01(readLayerNumber(spec.ambientOcclusion, ['cavityStrength', 'strength'], 0.35));
  for (let y = 0; y < size; y += 1) {
    const up = ((y - 1 + size) % size) * size;
    const down = ((y + 1) % size) * size;
    for (let x = 0; x < size; x += 1) {
      const left = (x - 1 + size) % size;
      const right = (x + 1) % size;
      const index = y * size + x;
      const center = heightField[index];
      const dx = (heightField[y * size + right] - heightField[y * size + left]) * normalStrength * 6;
      const dy = (heightField[down + x] - heightField[up + x]) * normalStrength * 6;
      const inverseLength = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const normalX = -dx * inverseLength;
      const normalY = -dy * inverseLength;
      const normalZ = inverseLength;
      const neighborAverage = (
        heightField[y * size + left] + heightField[y * size + right]
        + heightField[up + x] + heightField[down + x]
      ) * 0.25;
      const cavity = Math.max(0, neighborAverage - center);
      const ao = clamp01(1 - aoStrength * (cavity * 12 + (1 - center) * 0.16));
      const offset = index * 4;
      const heightByte = center * 255;
      const roughnessByte = roughnessField[index] * 255;
      writePixel(images.height.data, offset, heightByte, heightByte, heightByte);
      writePixel(images.roughness.data, offset, roughnessByte, roughnessByte, roughnessByte);
      writePixel(
        images.normal.data, offset,
        (normalX * 0.5 + 0.5) * 255,
        (normalY * 0.5 + 0.5) * 255,
        (normalZ * 0.5 + 0.5) * 255,
      );
      writePixel(images.ao.data, offset, ao * 255, ao * 255, ao * 255);
    }
  }
  contexts.albedo.putImageData(images.albedo, 0, 0);
  contexts.roughness.putImageData(images.roughness, 0, 0);
  contexts.height.putImageData(images.height, 0, 0);
  contexts.normal.putImageData(images.normal, 0, 0);
  contexts.ao.putImageData(images.ao, 0, 0);
  return {
    albedo: createMapTexture(canvases.albedo, THREE.SRGBColorSpace, spec, options),
    roughness: createMapTexture(canvases.roughness, THREE.NoColorSpace, spec, options),
    height: createMapTexture(canvases.height, THREE.NoColorSpace, spec, options),
    normal: createMapTexture(canvases.normal, THREE.NoColorSpace, spec, options),
    ao: createMapTexture(canvases.ao, THREE.NoColorSpace, spec, options),
    source: 'procedural',
  };
}

function createSculptMaterial(id: string, spec: SculptMaterialSpec, options: ProceduralModelOptions, denseComponent = false): THREE.MeshPhysicalMaterial {
  // A material that declares -- with evidence -- that its subject carries no texture
  // detail gets NO texture set. Synthesising one anyway is not a harmless default: the
  // branch below then forces color to white and roughness to 1 and reads both from the
  // generated maps, so the authored albedo and the reference-derived roughness are both
  // discarded, and the model gains mottling the reference does not have. Measured on the
  // tuxedo cat, whose black fur rendered as speckled grey-and-white from a palette that
  // only ever described two flat regions.
  const textureless = (spec.textureless as { declared?: boolean } | undefined)?.declared === true;
  const textures = textureless
    ? null
    : makeReferenceTextureSet(spec, options) ?? makeProceduralTextureSet(id, spec, options);
  const material = new THREE.MeshPhysicalMaterial({
    color: textures ? 0xffffff : clampedAlbedoColor(spec),
    roughness: textures ? 1 : clamp01(readLayerNumber(spec.roughness, ['base'], 0.76)),
    metalness: clampPbrMetalness(readLayerNumber(spec.metalness, ['base'], 0.0)),
    clearcoat: clamp01(readLayerNumber(spec.clearcoat, ['base', 'amount'], 0)),
    clearcoatRoughness: clamp01(readLayerNumber(spec.clearcoatRoughness, ['base'], 0.25)),
    transmission: clamp01(readLayerNumber(spec.transmission, ['base', 'amount'], 0)),
    ior: clampPbrIor(readLayerNumber(spec.ior, ['base', 'value'], 1.5)),
    thickness: Math.max(0, readLayerNumber(spec.thickness, ['base', 'amount'], 0)),
    attenuationDistance: Math.max(0.001, readLayerNumber(spec.attenuationDistance, ['base', 'value'], Infinity)),
    attenuationColor: new THREE.Color(typeof spec.attenuationColor === 'string' ? spec.attenuationColor : '#ffffff'),
    sheen: clamp01(readLayerNumber(spec.sheen, ['base', 'amount'], 0)),
    sheenColor: new THREE.Color(typeof spec.sheenColor === 'string' ? spec.sheenColor : '#ffffff'),
    sheenRoughness: clamp01(readLayerNumber(spec.sheenRoughness, ['base'], 1.0)),
    iridescence: clamp01(readLayerNumber(spec.iridescence, ['base', 'amount'], 0)),
    iridescenceIOR: clampPbrIor(readLayerNumber(spec.iridescenceIOR, ['base', 'value'], 1.3)),
    anisotropy: clamp01(readLayerNumber(spec.anisotropy, ['base', 'amount'], 0)),
    anisotropyRotation: readLayerNumber(spec.anisotropy, ['rotation'], 0),
    specularIntensity: clampPbrF0(readLayerNumber(spec.specularF0 ?? spec.f0 ?? spec.specularIntensity, ['base', 'value'], 1.0)),
    specularColor: new THREE.Color(typeof spec.specularColor === 'string' ? spec.specularColor : '#ffffff'),
    emissive: new THREE.Color(typeof spec.emissive === 'string' ? spec.emissive : '#000000'),
    emissiveIntensity: Math.max(0, readLayerNumber(spec.emissiveIntensity, ['base'], 1.0)),
    opacity: clamp01(readLayerNumber(spec.opacity, ['base'], 1)),
    transparent: readLayerNumber(spec.transmission, ['base', 'amount'], 0) > 0 || readLayerNumber(spec.opacity, ['base'], 1) < 1,
    alphaTest: Math.max(0, readLayerNumber(spec.alpha, ['cutoff', 'alphaTest'], 0)),
    wireframe: options.wireframe ?? false,
    side: spec.doubleSided === true ? THREE.DoubleSide : THREE.FrontSide,
    flatShading: spec.flatShading === true,
  });
  if (textures) {
    material.map = textures.albedo;
    material.roughnessMap = textures.roughness;
    material.normalMap = textures.normal;
    material.normalScale.setScalar(Math.max(0.05, readLayerNumber(spec.normal, ['strength', 'amplitude'], 0.35)));
    material.aoMap = textures.ao;
    material.aoMap.channel = 0;
    material.aoMapIntensity = readLayerNumber(spec.ambientOcclusion, ['cavityStrength', 'strength'], 0.35);
    const denseMesh = denseComponent || spec.denseMesh === true || spec.geometryDensity === 'dense' || spec.topologyClass === 'dense';
    const bumpScale = Math.max(0, readLayerNumber(spec.bump, ['amplitude', 'strength'], 0));
    const effectiveBumpScale = denseMesh ? Math.max(0.05, bumpScale) : bumpScale;
    if (effectiveBumpScale > 0) {
      material.bumpMap = textures.height;
      material.bumpScale = effectiveBumpScale;
    }
    const displacementScale = Math.max(0, readLayerNumber(spec.displacement, ['amplitude', 'strength'], 0));
    const effectiveDisplacementScale = denseMesh ? Math.max(0.005, displacementScale) : displacementScale;
    if (effectiveDisplacementScale > 0) {
      material.displacementMap = textures.height;
      material.displacementScale = effectiveDisplacementScale;
      material.displacementBias = -effectiveDisplacementScale * 0.5;
    }
  }
  material.envMapIntensity = readLayerNumber(spec, ['envMapIntensity'], 0.8);
  material.userData.sculptMaterial = spec;
  material.userData.proceduralMapsIndependent = true;
  material.userData.pbrConstraints = { albedoRange: [30, 240], binaryMetalness: true, f0Range: [0.02, 1], iorRange: [1, 2.5] };
  material.userData.pbrTextureSource = textures?.source ?? 'flat-fallback';
  material.userData.referencePbr = spec.referencePbr ?? null;
  material.userData.referenceMaterialId = spec.referenceMaterialId ?? spec.materialReference?.profileId ?? null;
  material.userData.materialEvidence = spec.materialEvidence ?? null;
  material.userData.validationViews = spec.materialReference?.validationViews ?? [];
  material.needsUpdate = true;
  return material;
}

type AttachmentEndpoint = {
  start: THREE.Vector3;
  midpoint: THREE.Vector3;
  quaternion: THREE.Quaternion;
  length: number;
  baseRadius: number;
  endRadius: number;
};

function readVector3(value: unknown, fallback: [number, number, number]): THREE.Vector3 {
  if (Array.isArray(value) && value.length === 3 && value.every((item) => typeof item === 'number')) {
    return new THREE.Vector3(value[0], value[1], value[2]);
  }
  return new THREE.Vector3(fallback[0], fallback[1], fallback[2]);
}

function readNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function makeAttachmentEndpoint(attachment: unknown): AttachmentEndpoint | null {
  if (!attachment || typeof attachment !== 'object') return null;
  const record = attachment as Record<string, unknown>;
  const start = readVector3(record.localStart, [0, 0, 0]);
  const end = readVector3(record.localEnd, [0, 1, 0]);
  const delta = end.clone().sub(start);
  const length = delta.length();
  if (length <= 0.0001) return null;
  const direction = delta.clone().normalize();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
  const baseRadius = Math.max(0.005, readNumber(record.baseRadius, 0.06));
  const endRadius = Math.max(0.003, readNumber(record.endRadius, baseRadius * 0.55));
  return {
    start,
    midpoint: delta.multiplyScalar(0.5),
    quaternion,
    length,
    baseRadius,
    endRadius,
  };
}

// Generated from ObjectSculptSpec target: Hero Adventurer
// Sculpt build pass: blockout
// This factory is intentionally pass-gated. Finish browser screenshot review before unlocking deeper passes.
export function createHeroAdventurerModel(options: ProceduralModelOptions = {}): THREE.Group {
  const root = new THREE.Group();
  root.name = "Hero Adventurer";
  root.userData.reconstructionEvidence = {"itemFamily": null, "subtype": null, "componentAdapter": null, "route": null, "exactnessTier": null, "referenceCamera": {"solved": false, "fovDegrees": 40.0, "aspect": 1.0, "orientation": {"yaw": 0.0, "pitch": 0.0, "roll": 0.0}, "positionHint": [0.0, 0.0, 3.0], "note": "For likeness work, solve the reference camera (forge/stage1_intake/solve_camera_pose.py) so the review render aligns with the photo and the reference can be projected. Confirm by overlay review."}, "approximationNotes": []};
  root.userData.materialPipeline = {};
  root.userData.materialReferenceRegistry = null;

  const materialMap: Record<string, THREE.Material> = {};
  materialMap["skin"] = createSculptMaterial(
    "skin",
    {"id": "skin", "name": "Skin", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#F0BE96", "color": "#F0BE96", "albedo": {"dominant": "#F0B08A", "secondary": ["#F9C9A7", "#E59066", "#BB694B"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "assets-src/hero/pbr/skin/skin_albedo.png", "url": "skin_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#F0B08A", "#F9C9A7", "#E59066", "#BB694B", "#412425"], "pattern": "reference-derived pixel palette", "amplitude": 0.291, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.52, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.161, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.061, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.682, "variation": 0.05, "map": {"path": "assets-src/hero/pbr/skin/skin_roughness.png", "url": "skin_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.0, "variation": 0.05}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.159, "map": {"path": "assets-src/hero/pbr/skin/skin_normal.png", "url": "skin_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "assets-src/hero/pbr/skin/skin_height.png", "url": "skin_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.01, "map": {"path": "assets-src/hero/pbr/skin/skin_height.png", "url": "skin_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "assets-src/hero/pbr/skin/skin_ao.png", "url": "skin_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.0, "scratches": ["fine edge scratches"], "chips": ["small chips on corners"]}, "dirt": {"amount": 0.03, "cavityBias": 0.6, "color": "#2F2A22"}, "localOverrides": [{"id": "cheek-blush", "kind": "stain", "description": "warm blush on cheeks"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "cropRegion": {"image": "assets-src/hero/reference.png", "box": [200, 195, 250, 235], "attempts": 1}, "classHint": "skin", "referencePbr": {"version": "1.0", "sourceImage": "assets-src/hero/materials/skin.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.725, "estimatedFidelity": 0.725, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "assets-src/hero/pbr/skin/skin_albedo.png", "url": "skin_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "assets-src/hero/pbr/skin/skin_roughness.png", "url": "skin_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "assets-src/hero/pbr/skin/skin_height.png", "url": "skin_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "assets-src/hero/pbr/skin/skin_normal.png", "url": "skin_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "assets-src/hero/pbr/skin/skin_ao.png", "url": "skin_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 200, "sourceHeight": 160, "mapSize": 1024, "cropBBoxPixels": {"x": 0, "y": 0, "width": 200, "height": 160}, "mask": {"backgroundColor": "#C25C3E", "backgroundNoise": 176.028, "transparentPixelFraction": 0.0, "foregroundCoverage": 1.0}, "mapStats": {"valueRange": 0.6937, "heightP90Gradient": 0.0026, "roughnessBase": 0.682, "roughnessVariation": 0.05, "normalStrength": 0.159, "blurRadius": 21}, "palette": ["#F0B08A", "#F9C9A7", "#E59066", "#BB694B", "#412425"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low high-frequency detail weakens normal/roughness inference"]}},
    options
  );
  materialMap["hair"] = createSculptMaterial(
    "hair",
    {"id": "hair", "name": "Brown hair", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#965F32", "color": "#965F32", "albedo": {"dominant": "#743B22", "secondary": ["#532616", "#955632", "#353C4B"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "assets-src/hero/pbr/hair/hair_albedo.png", "url": "hair_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#743B22", "#532616", "#955632", "#353C4B", "#B4784E"], "pattern": "reference-derived pixel palette", "amplitude": 0.133, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.391, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.196, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.081, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.69, "variation": 0.05, "map": {"path": "assets-src/hero/pbr/hair/hair_roughness.png", "url": "hair_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.0, "variation": 0.05}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.169, "map": {"path": "assets-src/hero/pbr/hair/hair_normal.png", "url": "hair_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "assets-src/hero/pbr/hair/hair_height.png", "url": "hair_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.01, "map": {"path": "assets-src/hero/pbr/hair/hair_height.png", "url": "hair_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "assets-src/hero/pbr/hair/hair_ao.png", "url": "hair_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.0, "scratches": ["fine edge scratches"], "chips": ["small chips on corners"]}, "dirt": {"amount": 0.0, "cavityBias": 0.6, "color": "#2F2A22"}, "localOverrides": [{"id": "hair-highlights", "kind": "gloss", "description": "warm highlight streaks on tufts", "roughness": 0.4}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "cropRegion": {"image": "assets-src/hero/reference.png", "box": [160, 110, 270, 160], "attempts": 1}, "classHint": "fabric", "referencePbr": {"version": "1.0", "sourceImage": "assets-src/hero/materials/hair.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.719, "estimatedFidelity": 0.719, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "assets-src/hero/pbr/hair/hair_albedo.png", "url": "hair_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "assets-src/hero/pbr/hair/hair_roughness.png", "url": "hair_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "assets-src/hero/pbr/hair/hair_height.png", "url": "hair_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "assets-src/hero/pbr/hair/hair_normal.png", "url": "hair_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "assets-src/hero/pbr/hair/hair_ao.png", "url": "hair_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 330, "sourceHeight": 150, "mapSize": 1024, "cropBBoxPixels": {"x": 0, "y": 0, "width": 330, "height": 150}, "mask": {"backgroundColor": "#3F394E", "backgroundNoise": 60.448, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.978}, "mapStats": {"valueRange": 0.3168, "heightP90Gradient": 0.01093, "roughnessBase": 0.69, "roughnessVariation": 0.05, "normalStrength": 0.169, "blurRadius": 21}, "palette": ["#743B22", "#532616", "#955632", "#353C4B", "#B4784E"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}},
    options
  );
  materialMap["cape"] = createSculptMaterial(
    "cape",
    {"id": "cape", "name": "Red wool cape", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#CD3723", "color": "#CD3723", "albedo": {"dominant": "#922215", "secondary": ["#D6461E", "#461613", "#E08A74"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "assets-src/hero/pbr/cape/cape_albedo.png", "url": "cape_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#922215", "#D6461E", "#461613", "#E08A74", "#55526B"], "pattern": "reference-derived pixel palette", "amplitude": 0.201, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.448, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.197, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.082, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.69, "variation": 0.05, "map": {"path": "assets-src/hero/pbr/cape/cape_roughness.png", "url": "cape_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.0, "variation": 0.05}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.169, "map": {"path": "assets-src/hero/pbr/cape/cape_normal.png", "url": "cape_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "assets-src/hero/pbr/cape/cape_height.png", "url": "cape_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.01, "map": {"path": "assets-src/hero/pbr/cape/cape_height.png", "url": "cape_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "assets-src/hero/pbr/cape/cape_ao.png", "url": "cape_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.15, "scratches": ["fine edge scratches"], "chips": ["small chips on corners"]}, "dirt": {"amount": 0.1, "cavityBias": 0.6, "color": "#2F2A22"}, "localOverrides": [{"id": "cape-hem-fray", "kind": "scratch", "description": "frayed darker hem tears"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "cropRegion": {"image": "assets-src/hero/reference.png", "box": [150, 235, 300, 290], "attempts": 1}, "classHint": "fabric", "referencePbr": {"version": "1.0", "sourceImage": "assets-src/hero/materials/cape.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.763, "estimatedFidelity": 0.763, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "assets-src/hero/pbr/cape/cape_albedo.png", "url": "cape_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "assets-src/hero/pbr/cape/cape_roughness.png", "url": "cape_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "assets-src/hero/pbr/cape/cape_height.png", "url": "cape_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "assets-src/hero/pbr/cape/cape_normal.png", "url": "cape_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "assets-src/hero/pbr/cape/cape_ao.png", "url": "cape_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 450, "sourceHeight": 165, "mapSize": 1024, "cropBBoxPixels": {"x": 0, "y": 0, "width": 450, "height": 165}, "mask": {"backgroundColor": "#704C6E", "backgroundNoise": 76.694, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9592}, "mapStats": {"valueRange": 0.4796, "heightP90Gradient": 0.0113, "roughnessBase": 0.69, "roughnessVariation": 0.05, "normalStrength": 0.169, "blurRadius": 21}, "palette": ["#922215", "#D6461E", "#461613", "#E08A74", "#55526B"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}},
    options
  );
  materialMap["armor-blue"] = createSculptMaterial(
    "armor-blue",
    {"id": "armor-blue", "name": "Blue padded armour", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#3C5AA0", "color": "#3C5AA0", "albedo": {"dominant": "#304566", "secondary": ["#4D5172", "#2C314A", "#1C192A"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "assets-src/hero/pbr/armor-blue/armor-blue_albedo.png", "url": "armor-blue_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#304566", "#4D5172", "#2C314A", "#1C192A", "#76708C"], "pattern": "reference-derived pixel palette", "amplitude": 0.126, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.385, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.189, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.077, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.686, "variation": 0.05, "map": {"path": "assets-src/hero/pbr/armor-blue/armor-blue_roughness.png", "url": "armor-blue_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.1, "variation": 0.05}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.167, "map": {"path": "assets-src/hero/pbr/armor-blue/armor-blue_normal.png", "url": "armor-blue_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "assets-src/hero/pbr/armor-blue/armor-blue_height.png", "url": "armor-blue_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.01, "map": {"path": "assets-src/hero/pbr/armor-blue/armor-blue_height.png", "url": "armor-blue_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "assets-src/hero/pbr/armor-blue/armor-blue_ao.png", "url": "armor-blue_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.2, "scratches": ["fine edge scratches"], "chips": ["small chips on corners"]}, "dirt": {"amount": 0.15, "cavityBias": 0.6, "color": "#2F2A22"}, "localOverrides": [{"id": "armor-trim", "kind": "linework", "description": "gold trim lines along armour edges"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "cropRegion": {"image": "assets-src/hero/reference.png", "box": [290, 265, 350, 325], "attempts": 1}, "classHint": "fabric", "referencePbr": {"version": "1.0", "sourceImage": "assets-src/hero/materials/armor-blue.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.701, "estimatedFidelity": 0.701, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "assets-src/hero/pbr/armor-blue/armor-blue_albedo.png", "url": "armor-blue_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "assets-src/hero/pbr/armor-blue/armor-blue_roughness.png", "url": "armor-blue_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "assets-src/hero/pbr/armor-blue/armor-blue_height.png", "url": "armor-blue_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "assets-src/hero/pbr/armor-blue/armor-blue_normal.png", "url": "armor-blue_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "assets-src/hero/pbr/armor-blue/armor-blue_ao.png", "url": "armor-blue_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 180, "sourceHeight": 180, "mapSize": 1024, "cropBBoxPixels": {"x": 0, "y": 0, "width": 180, "height": 180}, "mask": {"backgroundColor": "#3D4D65", "backgroundNoise": 94.207, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9005}, "mapStats": {"valueRange": 0.299, "heightP90Gradient": 0.00932, "roughnessBase": 0.686, "roughnessVariation": 0.05, "normalStrength": 0.167, "blurRadius": 21}, "palette": ["#304566", "#4D5172", "#2C314A", "#1C192A", "#76708C"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low high-frequency detail weakens normal/roughness inference"]}},
    options
  );
  materialMap["leather"] = createSculptMaterial(
    "leather",
    {"id": "leather", "name": "Brown leather", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#82552D", "color": "#82552D", "albedo": {"dominant": "#2F160E", "secondary": ["#354867", "#5E311C", "#323E52"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "assets-src/hero/pbr/leather/leather_albedo.png", "url": "leather_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#2F160E", "#354867", "#5E311C", "#323E52", "#8C5D43"], "pattern": "reference-derived pixel palette", "amplitude": 0.118, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.378, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.205, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.086, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.687, "variation": 0.05, "map": {"path": "assets-src/hero/pbr/leather/leather_roughness.png", "url": "leather_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.0, "variation": 0.05}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.172, "map": {"path": "assets-src/hero/pbr/leather/leather_normal.png", "url": "leather_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "assets-src/hero/pbr/leather/leather_height.png", "url": "leather_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.01, "map": {"path": "assets-src/hero/pbr/leather/leather_height.png", "url": "leather_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "assets-src/hero/pbr/leather/leather_ao.png", "url": "leather_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.35, "scratches": ["fine edge scratches"], "chips": ["small chips on corners"]}, "dirt": {"amount": 0.25, "cavityBias": 0.6, "color": "#2F2A22"}, "localOverrides": [{"id": "leather-scuffs", "kind": "scratch", "description": "scuffed creases at boot folds"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "cropRegion": {"image": "assets-src/hero/reference.png", "box": [100, 720, 190, 820], "attempts": 1}, "classHint": "fabric", "referencePbr": {"version": "1.0", "sourceImage": "assets-src/hero/materials/leather.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.728, "estimatedFidelity": 0.728, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "assets-src/hero/pbr/leather/leather_albedo.png", "url": "leather_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "assets-src/hero/pbr/leather/leather_roughness.png", "url": "leather_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "assets-src/hero/pbr/leather/leather_height.png", "url": "leather_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "assets-src/hero/pbr/leather/leather_normal.png", "url": "leather_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "assets-src/hero/pbr/leather/leather_ao.png", "url": "leather_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 180, "sourceHeight": 200, "mapSize": 1024, "cropBBoxPixels": {"x": 0, "y": 0, "width": 180, "height": 200}, "mask": {"backgroundColor": "#334F66", "backgroundNoise": 43.278, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9706}, "mapStats": {"valueRange": 0.2804, "heightP90Gradient": 0.0131, "roughnessBase": 0.687, "roughnessVariation": 0.05, "normalStrength": 0.172, "blurRadius": 21}, "palette": ["#2F160E", "#354867", "#5E311C", "#323E52", "#8C5D43"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}},
    options
  );
  materialMap["steel"] = createSculptMaterial(
    "steel",
    {"id": "steel", "name": "Dull steel", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#AAAFBE", "color": "#AAAFBE", "albedo": {"dominant": "#583F3C", "secondary": ["#3E1F1A", "#7C635E", "#D4B9A6"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "assets-src/hero/pbr/steel/steel_albedo.png", "url": "steel_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#583F3C", "#3E1F1A", "#7C635E", "#D4B9A6", "#394155"], "pattern": "reference-derived pixel palette", "amplitude": 0.283, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.516, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.174, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.069, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.684, "variation": 0.05, "map": {"path": "assets-src/hero/pbr/steel/steel_roughness.png", "url": "steel_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.85, "variation": 0.05}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.163, "map": {"path": "assets-src/hero/pbr/steel/steel_normal.png", "url": "steel_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "assets-src/hero/pbr/steel/steel_height.png", "url": "steel_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.01, "map": {"path": "assets-src/hero/pbr/steel/steel_height.png", "url": "steel_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "assets-src/hero/pbr/steel/steel_ao.png", "url": "steel_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.4, "scratches": ["fine edge scratches"], "chips": ["small chips on corners"]}, "dirt": {"amount": 0.2, "cavityBias": 0.6, "color": "#2F2A22"}, "localOverrides": [{"id": "steel-dents", "kind": "chip", "description": "dents and scratches on knee plates", "roughness": 0.3}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "cropRegion": {"image": "assets-src/hero/reference.png", "box": [255, 625, 335, 700], "attempts": 1}, "classHint": "metal", "referencePbr": {"version": "1.0", "sourceImage": "assets-src/hero/materials/steel.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.725, "estimatedFidelity": 0.725, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "assets-src/hero/pbr/steel/steel_albedo.png", "url": "steel_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "assets-src/hero/pbr/steel/steel_roughness.png", "url": "steel_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "assets-src/hero/pbr/steel/steel_height.png", "url": "steel_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "assets-src/hero/pbr/steel/steel_normal.png", "url": "steel_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "assets-src/hero/pbr/steel/steel_ao.png", "url": "steel_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 160, "sourceHeight": 150, "mapSize": 1024, "cropBBoxPixels": {"x": 0, "y": 0, "width": 160, "height": 150}, "mask": {"backgroundColor": "#433C49", "backgroundNoise": 70.718, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9481}, "mapStats": {"valueRange": 0.6729, "heightP90Gradient": 0.00576, "roughnessBase": 0.684, "roughnessVariation": 0.05, "normalStrength": 0.163, "blurRadius": 21}, "palette": ["#583F3C", "#3E1F1A", "#7C635E", "#D4B9A6", "#394155"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped", "low high-frequency detail weakens normal/roughness inference"]}},
    options
  );
  materialMap["gold"] = createSculptMaterial(
    "gold",
    {"id": "gold", "name": "Gold trim", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#D2A546", "color": "#D2A546", "albedo": {"dominant": "#61311B", "secondary": ["#8E5026", "#2F1913", "#534345"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "assets-src/hero/pbr/gold/gold_albedo.png", "url": "gold_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#61311B", "#8E5026", "#2F1913", "#534345", "#B18559"], "pattern": "reference-derived pixel palette", "amplitude": 0.192, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.44, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.195, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.081, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.689, "variation": 0.05, "map": {"path": "assets-src/hero/pbr/gold/gold_roughness.png", "url": "gold_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.9, "variation": 0.05}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.169, "map": {"path": "assets-src/hero/pbr/gold/gold_normal.png", "url": "gold_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "assets-src/hero/pbr/gold/gold_height.png", "url": "gold_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.01, "map": {"path": "assets-src/hero/pbr/gold/gold_height.png", "url": "gold_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "assets-src/hero/pbr/gold/gold_ao.png", "url": "gold_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.25, "scratches": ["fine edge scratches"], "chips": ["small chips on corners"]}, "dirt": {"amount": 0.1, "cavityBias": 0.6, "color": "#2F2A22"}, "localOverrides": [{"id": "gold-sheen", "kind": "gloss", "description": "polished buckle sheen", "roughness": 0.25}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "cropRegion": {"image": "assets-src/hero/reference.png", "box": [150, 405, 250, 460], "attempts": 1}, "classHint": "metal", "referencePbr": {"version": "1.0", "sourceImage": "assets-src/hero/materials/gold.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.753, "estimatedFidelity": 0.753, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "assets-src/hero/pbr/gold/gold_albedo.png", "url": "gold_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "assets-src/hero/pbr/gold/gold_roughness.png", "url": "gold_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "assets-src/hero/pbr/gold/gold_height.png", "url": "gold_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "assets-src/hero/pbr/gold/gold_normal.png", "url": "gold_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "assets-src/hero/pbr/gold/gold_ao.png", "url": "gold_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 300, "sourceHeight": 165, "mapSize": 1024, "cropBBoxPixels": {"x": 0, "y": 0, "width": 300, "height": 165}, "mask": {"backgroundColor": "#422820", "backgroundNoise": 36.701, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.9852}, "mapStats": {"valueRange": 0.4579, "heightP90Gradient": 0.01078, "roughnessBase": 0.689, "roughnessVariation": 0.05, "normalStrength": 0.169, "blurRadius": 21}, "palette": ["#61311B", "#8E5026", "#2F1913", "#534345", "#B18559"]}, "warnings": ["image is not clearly isolated from background; using most pixels as material evidence", "object/background separation is weak", "single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}},
    options
  );
  materialMap["cloth"] = createSculptMaterial(
    "cloth",
    {"id": "cloth", "name": "Grey-blue trousers", "type": "standard", "shaderModel": "MeshStandardMaterial / PBR approximation", "baseColor": "#5F5F7D", "color": "#5F5F7D", "albedo": {"dominant": "#3D2F34", "secondary": ["#1E1314", "#634D50", "#340A05"], "samplingNotes": "Reference-derived from foreground pixels; de-lit to reduce baked shadows/highlights.", "map": {"path": "assets-src/hero/pbr/cloth/cloth_albedo.png", "url": "cloth_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}}, "colorVariation": {"palette": ["#3D2F34", "#1E1314", "#634D50", "#340A05", "#B77835"], "pattern": "reference-derived pixel palette", "amplitude": 0.176, "heightCorrelation": 0.42}, "textureResolution": 1024, "textureProjection": {"mode": "uv", "repeat": [2.0, 2.0], "anisotropy": 8, "texelDensityIntent": "Preserve stable world/object-scale detail; do not stretch micro detail with component scale."}, "surfaceFrequencyBands": [{"id": "macro", "frequency": 2.0, "amplitude": 0.427, "role": "reference-derived broad albedo and height breakup"}, {"id": "meso", "frequency": 14.0, "amplitude": 0.236, "role": "reference-derived cracks, ridges, pores, grain, or leaf clusters"}, {"id": "micro", "frequency": 72.0, "amplitude": 0.104, "role": "reference-derived micro highlight breakup under grazing light"}], "roughness": {"base": 0.687, "variation": 0.05, "map": {"path": "assets-src/hero/pbr/cloth/cloth_roughness.png", "url": "cloth_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "localResponse": "reference-derived roughness estimate; cavities and textured zones trend rougher, bright highlights trend smoother"}, "metalness": {"base": 0.0, "variation": 0.05}, "normal": {"pattern": "reference-derived height-gradient normal map", "strength": 0.18, "map": {"path": "assets-src/hero/pbr/cloth/cloth_normal.png", "url": "cloth_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "heightSource": {"path": "assets-src/hero/pbr/cloth/cloth_height.png", "url": "cloth_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "space": "tangent"}, "bump": {"pattern": "reference-derived height field", "amplitude": 0.01, "map": {"path": "assets-src/hero/pbr/cloth/cloth_height.png", "url": "cloth_height.png", "channel": "height", "source": "reference-pixel-extraction"}}, "displacement": {"pattern": "none", "amplitude": 0.0, "scale": 1.0, "silhouetteAffects": false}, "ambientOcclusion": {"cavityStrength": 0.38, "contactShadowBias": 0.35, "map": {"path": "assets-src/hero/pbr/cloth/cloth_ao.png", "url": "cloth_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}, "notes": "Reference-derived cavity estimate from local height minima; verify against grazing-light screenshot."}, "wear": {"edgeWear": 0.1, "scratches": ["fine edge scratches"], "chips": ["small chips on corners"]}, "dirt": {"amount": 0.15, "cavityBias": 0.6, "color": "#2F2A22"}, "localOverrides": [{"id": "trouser-creases", "kind": "groove", "description": "soft creases behind the knees"}, {"id": "reference-pbr-pixel-evidence", "type": "material-map-evidence", "evidenceRefs": ["full-object"], "channels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "notes": "Use generated maps as material evidence, then refine after browser screenshot comparison."}], "shaderNotes": ["Prefer MeshPhysicalMaterial when clearcoat, sheen, transmission, or thin-surface response is observed; otherwise use MeshStandardMaterial-compatible PBR channels.", "Generate albedo, roughness, height/normal, and AO independently; never alias albedo into roughness.", "Use normal/bump/displacement only when they map to observed surface relief.", "Use displacement geometry when the observed relief changes the close-up silhouette; texture-only relief is insufficient there.", "Reference-derived maps are estimates from image pixels; verify with neutral, grazing, and reference-matched renders.", "Do not treat baked image shadows as final albedo; rerun extraction with a tighter material crop if highlights/shadows pollute the maps."], "notes": "Replace with image-derived color, roughness, noise, and edge-wear notes.", "cropRegion": {"image": "assets-src/hero/reference.png", "box": [120, 520, 280, 620], "attempts": 1}, "classHint": "fabric", "referencePbr": {"version": "1.0", "sourceImage": "assets-src/hero/materials/cloth.png", "extractor": "stage1_intake/extract_pbr_evidence.py", "method": "single-image pixel evidence with de-lighting estimate; not photogrammetry", "usable": true, "verdict": "pass", "confidence": 0.86, "estimatedFidelity": 0.86, "targetThreshold": 0.7, "hardLimit": "A single image cannot uniquely recover true albedo/roughness/normal/AO; maps are reference-derived estimates.", "maps": {"albedo": {"path": "assets-src/hero/pbr/cloth/cloth_albedo.png", "url": "cloth_albedo.png", "channel": "albedo", "source": "reference-pixel-extraction"}, "roughness": {"path": "assets-src/hero/pbr/cloth/cloth_roughness.png", "url": "cloth_roughness.png", "channel": "roughness", "source": "reference-pixel-extraction"}, "height": {"path": "assets-src/hero/pbr/cloth/cloth_height.png", "url": "cloth_height.png", "channel": "height", "source": "reference-pixel-extraction"}, "normal": {"path": "assets-src/hero/pbr/cloth/cloth_normal.png", "url": "cloth_normal.png", "channel": "normal", "source": "reference-pixel-extraction"}, "ao": {"path": "assets-src/hero/pbr/cloth/cloth_ao.png", "url": "cloth_ao.png", "channel": "ao", "source": "reference-pixel-extraction"}}, "diagnostics": {"sourceWidth": 160, "sourceHeight": 100, "mapSize": 1024, "cropBBoxPixels": {"x": 0, "y": 0, "width": 160, "height": 100}, "mask": {"backgroundColor": "#5B4B60", "backgroundNoise": 26.268, "transparentPixelFraction": 0.0, "foregroundCoverage": 0.8591}, "mapStats": {"valueRange": 0.4197, "heightP90Gradient": 0.02039, "roughnessBase": 0.687, "roughnessVariation": 0.05, "normalStrength": 0.18, "blurRadius": 21}, "palette": ["#3D2F34", "#1E1314", "#634D50", "#340A05", "#B77835"]}, "warnings": ["single-image inverse rendering cannot prove true physical PBR; confidence is capped"]}},
    options
  );

  const nodes: Record<string, THREE.Object3D> = { root };
  const meshes: Record<string, THREE.Mesh> = {};
  const sockets: Record<string, THREE.Object3D> = {};
  const colliders: Record<string, unknown> = {};
  const destructionGroups: Record<string, THREE.Object3D[]> = {};

  const endpoint_root_0 = makeAttachmentEndpoint(null);
  const node_root_0 = new THREE.Group();
  node_root_0.name = "Pelvis__pivot";
  node_root_0.scale.set(1, 1, 1);
  if (endpoint_root_0) {
    node_root_0.position.copy(endpoint_root_0.start);
    node_root_0.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_root_0.position.set(0.0, 0.95, 0.0);
    node_root_0.rotation.set(0.0, 0.0, 0.0);
  }
  node_root_0.userData.sculptComponent = {"id": "root", "name": "Pelvis", "level": "macro", "role": "pelvis", "importance": 1.0, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "hips joint = animation root, ground contact is 0.95 m below", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 0.4, "height": 0.26, "depth": 0.26, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.95, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "hips", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth"}}, "material": "cloth", "materialLayers": ["cloth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tunic-skirt-tabs", "kind": "detail", "description": "gold-trimmed tunic tabs hang over the hips"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 95, 125, 1.0)", "secondaryAlbedo": "rgba(60, 60, 85, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_root_0.userData.actionProfile = {"animationRole": "hips", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth"}};
  (nodes["root"] ?? root).add(node_root_0);
  nodes["root"] = node_root_0;
  const mesh_root_0Geometry = endpoint_root_0
    ? new THREE.CylinderGeometry(endpoint_root_0.endRadius, endpoint_root_0.baseRadius, endpoint_root_0.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_root_0) {
    mesh_root_0Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_root_0 = new THREE.Mesh(
    mesh_root_0Geometry,
    materialMap["cloth"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_root_0.name = "Pelvis";
  if (endpoint_root_0) {
    mesh_root_0.position.copy(endpoint_root_0.midpoint);
    mesh_root_0.quaternion.copy(endpoint_root_0.quaternion);
  }
  mesh_root_0.castShadow = options.castShadow ?? true;
  mesh_root_0.receiveShadow = options.receiveShadow ?? true;
  mesh_root_0.userData.sculptComponent = {"id": "root", "name": "Pelvis", "level": "macro", "role": "pelvis", "importance": 1.0, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "hips joint = animation root, ground contact is 0.95 m below", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": null, "attachment": null, "dimensions": {"width": 0.4, "height": 0.26, "depth": 0.26, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.95, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "hips", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "root", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth"}}, "material": "cloth", "materialLayers": ["cloth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "tunic-skirt-tabs", "kind": "detail", "description": "gold-trimmed tunic tabs hang over the hips"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 95, 125, 1.0)", "secondaryAlbedo": "rgba(60, 60, 85, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_root_0.add(mesh_root_0);
  meshes["root"] = mesh_root_0;
  colliders["root"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["root"] ??= [];
  destructionGroups["root"].push(node_root_0);

  const endpoint_torso_1 = makeAttachmentEndpoint(null);
  const node_torso_1 = new THREE.Group();
  node_torso_1.name = "Torso__pivot";
  node_torso_1.scale.set(1, 1, 1);
  if (endpoint_torso_1) {
    node_torso_1.position.copy(endpoint_torso_1.start);
    node_torso_1.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_torso_1.position.set(0.0, 0.27, 0.0);
    node_torso_1.rotation.set(0.0, 0.0, 0.0);
  }
  node_torso_1.userData.sculptComponent = {"id": "torso", "name": "Torso", "level": "macro", "role": "torso", "importance": 1.0, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "torso: continuous-sculpt form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.46, "height": 0.46, "depth": 0.28, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.27, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "spine", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "torso", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "armor-blue"}}, "material": "armor-blue", "materialLayers": ["armor-blue"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "chest-plate", "kind": "detail", "description": "blue cloth-and-leather chest piece with gold trim"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(60, 90, 160, 1.0)", "secondaryAlbedo": "rgba(35, 55, 110, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_torso_1.userData.actionProfile = {"animationRole": "spine", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "torso", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "armor-blue"}};
  (nodes["root"] ?? root).add(node_torso_1);
  nodes["torso"] = node_torso_1;
  const mesh_torso_1Geometry = endpoint_torso_1
    ? new THREE.CylinderGeometry(endpoint_torso_1.endRadius, endpoint_torso_1.baseRadius, endpoint_torso_1.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_torso_1) {
    mesh_torso_1Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_torso_1 = new THREE.Mesh(
    mesh_torso_1Geometry,
    materialMap["armor-blue"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_torso_1.name = "Torso";
  if (endpoint_torso_1) {
    mesh_torso_1.position.copy(endpoint_torso_1.midpoint);
    mesh_torso_1.quaternion.copy(endpoint_torso_1.quaternion);
  }
  mesh_torso_1.castShadow = options.castShadow ?? true;
  mesh_torso_1.receiveShadow = options.receiveShadow ?? true;
  mesh_torso_1.userData.sculptComponent = {"id": "torso", "name": "Torso", "level": "macro", "role": "torso", "importance": 1.0, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "torso: continuous-sculpt form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.46, "height": 0.46, "depth": 0.28, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.27, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "spine", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "torso", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "armor-blue"}}, "material": "armor-blue", "materialLayers": ["armor-blue"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "chest-plate", "kind": "detail", "description": "blue cloth-and-leather chest piece with gold trim"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(60, 90, 160, 1.0)", "secondaryAlbedo": "rgba(35, 55, 110, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_torso_1.add(mesh_torso_1);
  meshes["torso"] = mesh_torso_1;
  colliders["torso"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["torso"] ??= [];
  destructionGroups["torso"].push(node_torso_1);

  const endpoint_head_2 = makeAttachmentEndpoint(null);
  const node_head_2 = new THREE.Group();
  node_head_2.name = "Head__pivot";
  node_head_2.scale.set(1, 1, 1);
  if (endpoint_head_2) {
    node_head_2.position.copy(endpoint_head_2.start);
    node_head_2.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_head_2.position.set(0.0, 0.38, 0.01);
    node_head_2.rotation.set(0.0, 0.0, 0.0);
  }
  node_head_2.userData.sculptComponent = {"id": "head", "name": "Head", "level": "macro", "role": "head", "importance": 1.0, "confidence": 0.7, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "head: continuous-sculpt form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.34, "height": 0.36, "depth": 0.33, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.38, 0.01], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "head", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "head", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "skin"}}, "material": "skin", "materialLayers": ["skin"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "face", "kind": "detail", "description": "large dark eyes, small nose and mouth: stylised young adventurer"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 190, 150, 1.0)", "secondaryAlbedo": "rgba(200, 150, 115, 1.0)", "materialClass": "skin", "materialClassConfidence": 0.75}};
  node_head_2.userData.actionProfile = {"animationRole": "head", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "head", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "skin"}};
  (nodes["torso"] ?? root).add(node_head_2);
  nodes["head"] = node_head_2;
  const mesh_head_2Geometry = endpoint_head_2
    ? new THREE.CylinderGeometry(endpoint_head_2.endRadius, endpoint_head_2.baseRadius, endpoint_head_2.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_head_2) {
    mesh_head_2Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_head_2 = new THREE.Mesh(
    mesh_head_2Geometry,
    materialMap["skin"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_head_2.name = "Head";
  if (endpoint_head_2) {
    mesh_head_2.position.copy(endpoint_head_2.midpoint);
    mesh_head_2.quaternion.copy(endpoint_head_2.quaternion);
  }
  mesh_head_2.castShadow = options.castShadow ?? true;
  mesh_head_2.receiveShadow = options.receiveShadow ?? true;
  mesh_head_2.userData.sculptComponent = {"id": "head", "name": "Head", "level": "macro", "role": "head", "importance": 1.0, "confidence": 0.7, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "head: continuous-sculpt form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.34, "height": 0.36, "depth": 0.33, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.38, 0.01], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "head", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "head", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "skin"}}, "material": "skin", "materialLayers": ["skin"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "face", "kind": "detail", "description": "large dark eyes, small nose and mouth: stylised young adventurer"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 190, 150, 1.0)", "secondaryAlbedo": "rgba(200, 150, 115, 1.0)", "materialClass": "skin", "materialClassConfidence": 0.75}};
  node_head_2.add(mesh_head_2);
  meshes["head"] = mesh_head_2;
  colliders["head"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["head"] ??= [];
  destructionGroups["head"].push(node_head_2);

  const endpoint_cape_3 = makeAttachmentEndpoint(null);
  const node_cape_3 = new THREE.Group();
  node_cape_3.name = "Cape__pivot";
  node_cape_3.scale.set(1, 1, 1);
  if (endpoint_cape_3) {
    node_cape_3.position.copy(endpoint_cape_3.start);
    node_cape_3.rotation.set(0.12, 0.0, 0.0);
  } else {
    node_cape_3.position.set(0.0, -0.22, -0.17);
    node_cape_3.rotation.set(0.12, 0.0, 0.0);
  }
  node_cape_3.userData.sculptComponent = {"id": "cape", "name": "Cape", "level": "macro", "role": "cape", "importance": 0.95, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "red cape is the strongest colour cue", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.55, "height": 0.95, "depth": 0.03, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, -0.22, -0.17], "rotation": [0.12, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "cloth-sway", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cape", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cape"}}, "material": "cape", "materialLayers": ["cape"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "cape-hem", "kind": "detail", "description": "ragged flowing hem with darker underside"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(205, 55, 35, 1.0)", "secondaryAlbedo": "rgba(140, 30, 20, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_cape_3.userData.actionProfile = {"animationRole": "cloth-sway", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cape", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cape"}};
  (nodes["torso"] ?? root).add(node_cape_3);
  nodes["cape"] = node_cape_3;
  const mesh_cape_3Geometry = endpoint_cape_3
    ? new THREE.CylinderGeometry(endpoint_cape_3.endRadius, endpoint_cape_3.baseRadius, endpoint_cape_3.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_cape_3) {
    mesh_cape_3Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_cape_3 = new THREE.Mesh(
    mesh_cape_3Geometry,
    materialMap["cape"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_cape_3.name = "Cape";
  if (endpoint_cape_3) {
    mesh_cape_3.position.copy(endpoint_cape_3.midpoint);
    mesh_cape_3.quaternion.copy(endpoint_cape_3.quaternion);
  }
  mesh_cape_3.castShadow = options.castShadow ?? true;
  mesh_cape_3.receiveShadow = options.receiveShadow ?? true;
  mesh_cape_3.userData.sculptComponent = {"id": "cape", "name": "Cape", "level": "macro", "role": "cape", "importance": 0.95, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "red cape is the strongest colour cue", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.55, "height": 0.95, "depth": 0.03, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, -0.22, -0.17], "rotation": [0.12, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "cloth-sway", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "cape", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cape"}}, "material": "cape", "materialLayers": ["cape"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "cape-hem", "kind": "detail", "description": "ragged flowing hem with darker underside"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(205, 55, 35, 1.0)", "secondaryAlbedo": "rgba(140, 30, 20, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_cape_3.add(mesh_cape_3);
  meshes["cape"] = mesh_cape_3;
  colliders["cape"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["cape"] ??= [];
  destructionGroups["cape"].push(node_cape_3);

  const attachment_arm_l_4 = {"parentId": "torso", "parentSocket": "shoulder-l", "localStart": [0.27, 0.15, 0], "localEnd": [0.34, -0.28, 0.05], "baseRadius": 0.06, "endRadius": 0.05, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]};
  const endpoint_arm_l_4 = makeAttachmentEndpoint(attachment_arm_l_4);
  const node_arm_l_4 = new THREE.Group();
  node_arm_l_4.name = "Left Arm__pivot";
  node_arm_l_4.scale.set(1, 1, 1);
  if (endpoint_arm_l_4) {
    node_arm_l_4.position.copy(endpoint_arm_l_4.start);
    node_arm_l_4.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_arm_l_4.position.set(0.0, 0.0, 0.0);
    node_arm_l_4.rotation.set(0.0, 0.0, 0.0);
  }
  node_arm_l_4.userData.sculptComponent = {"id": "arm-l", "name": "Left Arm", "level": "macro", "role": "arm", "importance": 0.7, "confidence": 0.7, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "arm: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": {"parentId": "torso", "parentSocket": "shoulder-l", "localStart": [0.27, 0.15, 0], "localEnd": [0.34, -0.28, 0.05], "baseRadius": 0.06, "endRadius": 0.05, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.1, "height": 0.5, "depth": 0.1, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "arm", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "skin"}}, "material": "skin", "materialLayers": ["skin"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 190, 150, 1.0)", "secondaryAlbedo": "rgba(200, 150, 115, 1.0)", "materialClass": "skin", "materialClassConfidence": 0.75}};
  node_arm_l_4.userData.actionProfile = {"animationRole": "arm", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "skin"}};
  (nodes["torso"] ?? root).add(node_arm_l_4);
  nodes["arm-l"] = node_arm_l_4;
  const mesh_arm_l_4Geometry = endpoint_arm_l_4
    ? new THREE.CylinderGeometry(endpoint_arm_l_4.endRadius, endpoint_arm_l_4.baseRadius, endpoint_arm_l_4.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_arm_l_4) {
    mesh_arm_l_4Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_arm_l_4 = new THREE.Mesh(
    mesh_arm_l_4Geometry,
    materialMap["skin"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_arm_l_4.name = "Left Arm";
  if (endpoint_arm_l_4) {
    mesh_arm_l_4.position.copy(endpoint_arm_l_4.midpoint);
    mesh_arm_l_4.quaternion.copy(endpoint_arm_l_4.quaternion);
  }
  mesh_arm_l_4.castShadow = options.castShadow ?? true;
  mesh_arm_l_4.receiveShadow = options.receiveShadow ?? true;
  mesh_arm_l_4.userData.sculptComponent = {"id": "arm-l", "name": "Left Arm", "level": "macro", "role": "arm", "importance": 0.7, "confidence": 0.7, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "arm: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": {"parentId": "torso", "parentSocket": "shoulder-l", "localStart": [0.27, 0.15, 0], "localEnd": [0.34, -0.28, 0.05], "baseRadius": 0.06, "endRadius": 0.05, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.1, "height": 0.5, "depth": 0.1, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "arm", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "skin"}}, "material": "skin", "materialLayers": ["skin"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 190, 150, 1.0)", "secondaryAlbedo": "rgba(200, 150, 115, 1.0)", "materialClass": "skin", "materialClassConfidence": 0.75}};
  node_arm_l_4.add(mesh_arm_l_4);
  meshes["arm-l"] = mesh_arm_l_4;
  colliders["arm-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["arm-l"] ??= [];
  destructionGroups["arm-l"].push(node_arm_l_4);

  const attachment_arm_r_5 = {"parentId": "torso", "parentSocket": "shoulder-r", "localStart": [-0.27, 0.15, 0], "localEnd": [-0.34, -0.28, 0.05], "baseRadius": 0.06, "endRadius": 0.05, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]};
  const endpoint_arm_r_5 = makeAttachmentEndpoint(attachment_arm_r_5);
  const node_arm_r_5 = new THREE.Group();
  node_arm_r_5.name = "Right Arm__pivot";
  node_arm_r_5.scale.set(1, 1, 1);
  if (endpoint_arm_r_5) {
    node_arm_r_5.position.copy(endpoint_arm_r_5.start);
    node_arm_r_5.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_arm_r_5.position.set(0.0, 0.0, 0.0);
    node_arm_r_5.rotation.set(0.0, 0.0, 0.0);
  }
  node_arm_r_5.userData.sculptComponent = {"id": "arm-r", "name": "Right Arm", "level": "macro", "role": "arm", "importance": 0.7, "confidence": 0.7, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "arm: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": {"parentId": "torso", "parentSocket": "shoulder-r", "localStart": [-0.27, 0.15, 0], "localEnd": [-0.34, -0.28, 0.05], "baseRadius": 0.06, "endRadius": 0.05, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.1, "height": 0.5, "depth": 0.1, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "arm", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "skin"}}, "material": "skin", "materialLayers": ["skin"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 190, 150, 1.0)", "secondaryAlbedo": "rgba(200, 150, 115, 1.0)", "materialClass": "skin", "materialClassConfidence": 0.75}};
  node_arm_r_5.userData.actionProfile = {"animationRole": "arm", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "skin"}};
  (nodes["torso"] ?? root).add(node_arm_r_5);
  nodes["arm-r"] = node_arm_r_5;
  const mesh_arm_r_5Geometry = endpoint_arm_r_5
    ? new THREE.CylinderGeometry(endpoint_arm_r_5.endRadius, endpoint_arm_r_5.baseRadius, endpoint_arm_r_5.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_arm_r_5) {
    mesh_arm_r_5Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_arm_r_5 = new THREE.Mesh(
    mesh_arm_r_5Geometry,
    materialMap["skin"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_arm_r_5.name = "Right Arm";
  if (endpoint_arm_r_5) {
    mesh_arm_r_5.position.copy(endpoint_arm_r_5.midpoint);
    mesh_arm_r_5.quaternion.copy(endpoint_arm_r_5.quaternion);
  }
  mesh_arm_r_5.castShadow = options.castShadow ?? true;
  mesh_arm_r_5.receiveShadow = options.receiveShadow ?? true;
  mesh_arm_r_5.userData.sculptComponent = {"id": "arm-r", "name": "Right Arm", "level": "macro", "role": "arm", "importance": 0.7, "confidence": 0.7, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "arm: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": {"parentId": "torso", "parentSocket": "shoulder-r", "localStart": [-0.27, 0.15, 0], "localEnd": [-0.34, -0.28, 0.05], "baseRadius": 0.06, "endRadius": 0.05, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.1, "height": 0.5, "depth": 0.1, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "arm", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "arm-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "skin"}}, "material": "skin", "materialLayers": ["skin"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(240, 190, 150, 1.0)", "secondaryAlbedo": "rgba(200, 150, 115, 1.0)", "materialClass": "skin", "materialClassConfidence": 0.75}};
  node_arm_r_5.add(mesh_arm_r_5);
  meshes["arm-r"] = mesh_arm_r_5;
  colliders["arm-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["arm-r"] ??= [];
  destructionGroups["arm-r"].push(node_arm_r_5);

  const attachment_leg_l_6 = {"parentId": "root", "parentSocket": "hip-l", "localStart": [0.1, -0.04, 0], "localEnd": [0.11, -0.86, 0], "baseRadius": 0.095, "endRadius": 0.07, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]};
  const endpoint_leg_l_6 = makeAttachmentEndpoint(attachment_leg_l_6);
  const node_leg_l_6 = new THREE.Group();
  node_leg_l_6.name = "Left Leg__pivot";
  node_leg_l_6.scale.set(1, 1, 1);
  if (endpoint_leg_l_6) {
    node_leg_l_6.position.copy(endpoint_leg_l_6.start);
    node_leg_l_6.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_leg_l_6.position.set(0.0, 0.0, 0.0);
    node_leg_l_6.rotation.set(0.0, 0.0, 0.0);
  }
  node_leg_l_6.userData.sculptComponent = {"id": "leg-l", "name": "Left Leg", "level": "macro", "role": "leg", "importance": 0.8, "confidence": 0.7, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "leg: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": {"parentId": "root", "parentSocket": "hip-l", "localStart": [0.1, -0.04, 0], "localEnd": [0.11, -0.86, 0], "baseRadius": 0.095, "endRadius": 0.07, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.1, "height": 0.8, "depth": 0.1, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "leg", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth"}}, "material": "cloth", "materialLayers": ["cloth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 95, 125, 1.0)", "secondaryAlbedo": "rgba(60, 60, 85, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_leg_l_6.userData.actionProfile = {"animationRole": "leg", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth"}};
  (nodes["root"] ?? root).add(node_leg_l_6);
  nodes["leg-l"] = node_leg_l_6;
  const mesh_leg_l_6Geometry = endpoint_leg_l_6
    ? new THREE.CylinderGeometry(endpoint_leg_l_6.endRadius, endpoint_leg_l_6.baseRadius, endpoint_leg_l_6.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_leg_l_6) {
    mesh_leg_l_6Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_leg_l_6 = new THREE.Mesh(
    mesh_leg_l_6Geometry,
    materialMap["cloth"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_leg_l_6.name = "Left Leg";
  if (endpoint_leg_l_6) {
    mesh_leg_l_6.position.copy(endpoint_leg_l_6.midpoint);
    mesh_leg_l_6.quaternion.copy(endpoint_leg_l_6.quaternion);
  }
  mesh_leg_l_6.castShadow = options.castShadow ?? true;
  mesh_leg_l_6.receiveShadow = options.receiveShadow ?? true;
  mesh_leg_l_6.userData.sculptComponent = {"id": "leg-l", "name": "Left Leg", "level": "macro", "role": "leg", "importance": 0.8, "confidence": 0.7, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "leg: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": {"parentId": "root", "parentSocket": "hip-l", "localStart": [0.1, -0.04, 0], "localEnd": [0.11, -0.86, 0], "baseRadius": 0.095, "endRadius": 0.07, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.1, "height": 0.8, "depth": 0.1, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "leg", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth"}}, "material": "cloth", "materialLayers": ["cloth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 95, 125, 1.0)", "secondaryAlbedo": "rgba(60, 60, 85, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_leg_l_6.add(mesh_leg_l_6);
  meshes["leg-l"] = mesh_leg_l_6;
  colliders["leg-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["leg-l"] ??= [];
  destructionGroups["leg-l"].push(node_leg_l_6);

  const attachment_leg_r_7 = {"parentId": "root", "parentSocket": "hip-r", "localStart": [-0.1, -0.04, 0], "localEnd": [-0.11, -0.86, 0], "baseRadius": 0.095, "endRadius": 0.07, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]};
  const endpoint_leg_r_7 = makeAttachmentEndpoint(attachment_leg_r_7);
  const node_leg_r_7 = new THREE.Group();
  node_leg_r_7.name = "Right Leg__pivot";
  node_leg_r_7.scale.set(1, 1, 1);
  if (endpoint_leg_r_7) {
    node_leg_r_7.position.copy(endpoint_leg_r_7.start);
    node_leg_r_7.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_leg_r_7.position.set(0.0, 0.0, 0.0);
    node_leg_r_7.rotation.set(0.0, 0.0, 0.0);
  }
  node_leg_r_7.userData.sculptComponent = {"id": "leg-r", "name": "Right Leg", "level": "macro", "role": "leg", "importance": 0.8, "confidence": 0.7, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "leg: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": {"parentId": "root", "parentSocket": "hip-r", "localStart": [-0.1, -0.04, 0], "localEnd": [-0.11, -0.86, 0], "baseRadius": 0.095, "endRadius": 0.07, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.1, "height": 0.8, "depth": 0.1, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "leg", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth"}}, "material": "cloth", "materialLayers": ["cloth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 95, 125, 1.0)", "secondaryAlbedo": "rgba(60, 60, 85, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_leg_r_7.userData.actionProfile = {"animationRole": "leg", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth"}};
  (nodes["root"] ?? root).add(node_leg_r_7);
  nodes["leg-r"] = node_leg_r_7;
  const mesh_leg_r_7Geometry = endpoint_leg_r_7
    ? new THREE.CylinderGeometry(endpoint_leg_r_7.endRadius, endpoint_leg_r_7.baseRadius, endpoint_leg_r_7.length, 16, 6)
    : new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 8);
  if (!endpoint_leg_r_7) {
    mesh_leg_r_7Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_leg_r_7 = new THREE.Mesh(
    mesh_leg_r_7Geometry,
    materialMap["cloth"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_leg_r_7.name = "Right Leg";
  if (endpoint_leg_r_7) {
    mesh_leg_r_7.position.copy(endpoint_leg_r_7.midpoint);
    mesh_leg_r_7.quaternion.copy(endpoint_leg_r_7.quaternion);
  }
  mesh_leg_r_7.castShadow = options.castShadow ?? true;
  mesh_leg_r_7.receiveShadow = options.receiveShadow ?? true;
  mesh_leg_r_7.userData.sculptComponent = {"id": "leg-r", "name": "Right Leg", "level": "macro", "role": "leg", "importance": 0.8, "confidence": 0.7, "primitive": "cylinder", "topologyClass": "assembled-solid", "topologyRationale": "leg: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": {"parentId": "root", "parentSocket": "hip-r", "localStart": [-0.1, -0.04, 0], "localEnd": [-0.11, -0.86, 0], "baseRadius": 0.095, "endRadius": 0.07, "embedDepth": 0.02, "overlap": 0.02, "contactType": "socket", "gapTolerance": 0.01, "evidenceRefs": ["full-object"]}, "dimensions": {"width": 0.1, "height": 0.8, "depth": 0.1, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "leg", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "leg-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cloth"}}, "material": "cloth", "materialLayers": ["cloth"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(95, 95, 125, 1.0)", "secondaryAlbedo": "rgba(60, 60, 85, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_leg_r_7.add(mesh_leg_r_7);
  meshes["leg-r"] = mesh_leg_r_7;
  colliders["leg-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["leg-r"] ??= [];
  destructionGroups["leg-r"].push(node_leg_r_7);

  const endpoint_hair_cap_8 = makeAttachmentEndpoint(null);
  const node_hair_cap_8 = new THREE.Group();
  node_hair_cap_8.name = "Hair Cap__pivot";
  node_hair_cap_8.scale.set(1, 1, 1);
  if (endpoint_hair_cap_8) {
    node_hair_cap_8.position.copy(endpoint_hair_cap_8.start);
    node_hair_cap_8.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_hair_cap_8.position.set(0.0, 0.05, -0.02);
    node_hair_cap_8.rotation.set(0.0, 0.0, 0.0);
  }
  node_hair_cap_8.userData.sculptComponent = {"id": "hair-cap", "name": "Hair Cap", "level": "meso", "role": "hair", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "hair: continuous-sculpt form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "head", "attachment": null, "dimensions": {"width": 0.37, "height": 0.32, "depth": 0.36, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.05, -0.02], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hair-cap", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}}, "material": "hair", "materialLayers": ["hair"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "hair-tufts", "kind": "detail", "description": "spiky swept tufts on crown and brow, warm brown"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "standProud": {"againstComponentId": "head", "clearance": 0.008, "maxPush": 0.06}, "colorMaterialRecipe": {"dominantAlbedo": "rgba(150, 95, 50, 1.0)", "secondaryAlbedo": "rgba(100, 62, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_hair_cap_8.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hair-cap", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}};
  (nodes["head"] ?? root).add(node_hair_cap_8);
  nodes["hair-cap"] = node_hair_cap_8;
  const mesh_hair_cap_8Geometry = endpoint_hair_cap_8
    ? new THREE.CylinderGeometry(endpoint_hair_cap_8.endRadius, endpoint_hair_cap_8.baseRadius, endpoint_hair_cap_8.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_hair_cap_8) {
    mesh_hair_cap_8Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_hair_cap_8 = new THREE.Mesh(
    mesh_hair_cap_8Geometry,
    materialMap["hair"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hair_cap_8.name = "Hair Cap";
  if (endpoint_hair_cap_8) {
    mesh_hair_cap_8.position.copy(endpoint_hair_cap_8.midpoint);
    mesh_hair_cap_8.quaternion.copy(endpoint_hair_cap_8.quaternion);
  }
  mesh_hair_cap_8.castShadow = options.castShadow ?? true;
  mesh_hair_cap_8.receiveShadow = options.receiveShadow ?? true;
  mesh_hair_cap_8.userData.sculptComponent = {"id": "hair-cap", "name": "Hair Cap", "level": "meso", "role": "hair", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "continuous-sculpt", "topologyRationale": "hair: continuous-sculpt form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "head", "attachment": null, "dimensions": {"width": 0.37, "height": 0.32, "depth": 0.36, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.05, -0.02], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hair-cap", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}}, "material": "hair", "materialLayers": ["hair"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "hair-tufts", "kind": "detail", "description": "spiky swept tufts on crown and brow, warm brown"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "standProud": {"againstComponentId": "head", "clearance": 0.008, "maxPush": 0.06}, "colorMaterialRecipe": {"dominantAlbedo": "rgba(150, 95, 50, 1.0)", "secondaryAlbedo": "rgba(100, 62, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_hair_cap_8.add(mesh_hair_cap_8);
  meshes["hair-cap"] = mesh_hair_cap_8;
  colliders["hair-cap"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["hair-cap"] ??= [];
  destructionGroups["hair-cap"].push(node_hair_cap_8);

  const endpoint_hair_fringe_9 = makeAttachmentEndpoint(null);
  const node_hair_fringe_9 = new THREE.Group();
  node_hair_fringe_9.name = "Hair Fringe__pivot";
  node_hair_fringe_9.scale.set(1, 1, 1);
  if (endpoint_hair_fringe_9) {
    node_hair_fringe_9.position.copy(endpoint_hair_fringe_9.start);
    node_hair_fringe_9.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_hair_fringe_9.position.set(0.0, 0.12, 0.12);
    node_hair_fringe_9.rotation.set(0.0, 0.0, 0.0);
  }
  node_hair_fringe_9.userData.sculptComponent = {"id": "hair-fringe", "name": "Hair Fringe", "level": "meso", "role": "hair", "importance": 0.6, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "hair: continuous-sculpt form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "head", "attachment": null, "dimensions": {"width": 0.3, "height": 0.1, "depth": 0.1, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.12, 0.12], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hair-fringe", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}}, "material": "hair", "materialLayers": ["hair"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "standProud": {"againstComponentId": "head", "clearance": 0.008, "maxPush": 0.06}, "colorMaterialRecipe": {"dominantAlbedo": "rgba(150, 95, 50, 1.0)", "secondaryAlbedo": "rgba(100, 62, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_hair_fringe_9.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hair-fringe", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}};
  (nodes["head"] ?? root).add(node_hair_fringe_9);
  nodes["hair-fringe"] = node_hair_fringe_9;
  const mesh_hair_fringe_9Geometry = endpoint_hair_fringe_9
    ? new THREE.CylinderGeometry(endpoint_hair_fringe_9.endRadius, endpoint_hair_fringe_9.baseRadius, endpoint_hair_fringe_9.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_hair_fringe_9) {
    mesh_hair_fringe_9Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_hair_fringe_9 = new THREE.Mesh(
    mesh_hair_fringe_9Geometry,
    materialMap["hair"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hair_fringe_9.name = "Hair Fringe";
  if (endpoint_hair_fringe_9) {
    mesh_hair_fringe_9.position.copy(endpoint_hair_fringe_9.midpoint);
    mesh_hair_fringe_9.quaternion.copy(endpoint_hair_fringe_9.quaternion);
  }
  mesh_hair_fringe_9.castShadow = options.castShadow ?? true;
  mesh_hair_fringe_9.receiveShadow = options.receiveShadow ?? true;
  mesh_hair_fringe_9.userData.sculptComponent = {"id": "hair-fringe", "name": "Hair Fringe", "level": "meso", "role": "hair", "importance": 0.6, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "hair: continuous-sculpt form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "head", "attachment": null, "dimensions": {"width": 0.3, "height": 0.1, "depth": 0.1, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.12, 0.12], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hair-fringe", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}}, "material": "hair", "materialLayers": ["hair"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "standProud": {"againstComponentId": "head", "clearance": 0.008, "maxPush": 0.06}, "colorMaterialRecipe": {"dominantAlbedo": "rgba(150, 95, 50, 1.0)", "secondaryAlbedo": "rgba(100, 62, 32, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_hair_fringe_9.add(mesh_hair_fringe_9);
  meshes["hair-fringe"] = mesh_hair_fringe_9;
  colliders["hair-fringe"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["hair-fringe"] ??= [];
  destructionGroups["hair-fringe"].push(node_hair_fringe_9);

  const endpoint_pauldron_l_10 = makeAttachmentEndpoint(null);
  const node_pauldron_l_10 = new THREE.Group();
  node_pauldron_l_10.name = "Left Shoulder Guard__pivot";
  node_pauldron_l_10.scale.set(1, 1, 1);
  if (endpoint_pauldron_l_10) {
    node_pauldron_l_10.position.copy(endpoint_pauldron_l_10.start);
    node_pauldron_l_10.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pauldron_l_10.position.set(0.29, 0.2, 0.0);
    node_pauldron_l_10.rotation.set(0.0, 0.0, 0.0);
  }
  node_pauldron_l_10.userData.sculptComponent = {"id": "pauldron-l", "name": "Left Shoulder Guard", "level": "meso", "role": "pauldron", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "pauldron: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.17, "height": 0.12, "depth": 0.17, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.29, 0.2, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pauldron-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "armor-blue"}}, "material": "armor-blue", "materialLayers": ["armor-blue"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "pauldron-trim", "kind": "detail", "description": "gold-edged rounded shoulder cap"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(60, 90, 160, 1.0)", "secondaryAlbedo": "rgba(35, 55, 110, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_pauldron_l_10.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pauldron-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "armor-blue"}};
  (nodes["torso"] ?? root).add(node_pauldron_l_10);
  nodes["pauldron-l"] = node_pauldron_l_10;
  const mesh_pauldron_l_10Geometry = endpoint_pauldron_l_10
    ? new THREE.CylinderGeometry(endpoint_pauldron_l_10.endRadius, endpoint_pauldron_l_10.baseRadius, endpoint_pauldron_l_10.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_pauldron_l_10) {
    mesh_pauldron_l_10Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_pauldron_l_10 = new THREE.Mesh(
    mesh_pauldron_l_10Geometry,
    materialMap["armor-blue"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pauldron_l_10.name = "Left Shoulder Guard";
  if (endpoint_pauldron_l_10) {
    mesh_pauldron_l_10.position.copy(endpoint_pauldron_l_10.midpoint);
    mesh_pauldron_l_10.quaternion.copy(endpoint_pauldron_l_10.quaternion);
  }
  mesh_pauldron_l_10.castShadow = options.castShadow ?? true;
  mesh_pauldron_l_10.receiveShadow = options.receiveShadow ?? true;
  mesh_pauldron_l_10.userData.sculptComponent = {"id": "pauldron-l", "name": "Left Shoulder Guard", "level": "meso", "role": "pauldron", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "pauldron: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.17, "height": 0.12, "depth": 0.17, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.29, 0.2, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pauldron-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "armor-blue"}}, "material": "armor-blue", "materialLayers": ["armor-blue"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "pauldron-trim", "kind": "detail", "description": "gold-edged rounded shoulder cap"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(60, 90, 160, 1.0)", "secondaryAlbedo": "rgba(35, 55, 110, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_pauldron_l_10.add(mesh_pauldron_l_10);
  meshes["pauldron-l"] = mesh_pauldron_l_10;
  colliders["pauldron-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["pauldron-l"] ??= [];
  destructionGroups["pauldron-l"].push(node_pauldron_l_10);

  const endpoint_pauldron_r_11 = makeAttachmentEndpoint(null);
  const node_pauldron_r_11 = new THREE.Group();
  node_pauldron_r_11.name = "Right Shoulder Guard__pivot";
  node_pauldron_r_11.scale.set(1, 1, 1);
  if (endpoint_pauldron_r_11) {
    node_pauldron_r_11.position.copy(endpoint_pauldron_r_11.start);
    node_pauldron_r_11.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_pauldron_r_11.position.set(-0.29, 0.2, 0.0);
    node_pauldron_r_11.rotation.set(0.0, 0.0, 0.0);
  }
  node_pauldron_r_11.userData.sculptComponent = {"id": "pauldron-r", "name": "Right Shoulder Guard", "level": "meso", "role": "pauldron", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "pauldron: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.17, "height": 0.12, "depth": 0.17, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.29, 0.2, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pauldron-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "armor-blue"}}, "material": "armor-blue", "materialLayers": ["armor-blue"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(60, 90, 160, 1.0)", "secondaryAlbedo": "rgba(35, 55, 110, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_pauldron_r_11.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pauldron-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "armor-blue"}};
  (nodes["torso"] ?? root).add(node_pauldron_r_11);
  nodes["pauldron-r"] = node_pauldron_r_11;
  const mesh_pauldron_r_11Geometry = endpoint_pauldron_r_11
    ? new THREE.CylinderGeometry(endpoint_pauldron_r_11.endRadius, endpoint_pauldron_r_11.baseRadius, endpoint_pauldron_r_11.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_pauldron_r_11) {
    mesh_pauldron_r_11Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_pauldron_r_11 = new THREE.Mesh(
    mesh_pauldron_r_11Geometry,
    materialMap["armor-blue"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_pauldron_r_11.name = "Right Shoulder Guard";
  if (endpoint_pauldron_r_11) {
    mesh_pauldron_r_11.position.copy(endpoint_pauldron_r_11.midpoint);
    mesh_pauldron_r_11.quaternion.copy(endpoint_pauldron_r_11.quaternion);
  }
  mesh_pauldron_r_11.castShadow = options.castShadow ?? true;
  mesh_pauldron_r_11.receiveShadow = options.receiveShadow ?? true;
  mesh_pauldron_r_11.userData.sculptComponent = {"id": "pauldron-r", "name": "Right Shoulder Guard", "level": "meso", "role": "pauldron", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "pauldron: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.17, "height": 0.12, "depth": 0.17, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.29, 0.2, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "pauldron-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "armor-blue"}}, "material": "armor-blue", "materialLayers": ["armor-blue"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(60, 90, 160, 1.0)", "secondaryAlbedo": "rgba(35, 55, 110, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_pauldron_r_11.add(mesh_pauldron_r_11);
  meshes["pauldron-r"] = mesh_pauldron_r_11;
  colliders["pauldron-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["pauldron-r"] ??= [];
  destructionGroups["pauldron-r"].push(node_pauldron_r_11);

  const endpoint_scarf_12 = makeAttachmentEndpoint(null);
  const node_scarf_12 = new THREE.Group();
  node_scarf_12.name = "Red Scarf__pivot";
  node_scarf_12.scale.set(1, 1, 1);
  if (endpoint_scarf_12) {
    node_scarf_12.position.copy(endpoint_scarf_12.start);
    node_scarf_12.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_scarf_12.position.set(0.0, 0.22, 0.02);
    node_scarf_12.rotation.set(0.0, 0.0, 0.0);
  }
  node_scarf_12.userData.sculptComponent = {"id": "scarf", "name": "Red Scarf", "level": "meso", "role": "scarf", "importance": 0.6, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "scarf: continuous-sculpt form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.38, "height": 0.12, "depth": 0.26, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.22, 0.02], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "scarf", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cape"}}, "material": "cape", "materialLayers": ["cape"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "scarf-collar", "kind": "detail", "description": "red collar scarf joining into the cape"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(205, 55, 35, 1.0)", "secondaryAlbedo": "rgba(140, 30, 20, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_scarf_12.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "scarf", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cape"}};
  (nodes["torso"] ?? root).add(node_scarf_12);
  nodes["scarf"] = node_scarf_12;
  const mesh_scarf_12Geometry = endpoint_scarf_12
    ? new THREE.CylinderGeometry(endpoint_scarf_12.endRadius, endpoint_scarf_12.baseRadius, endpoint_scarf_12.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_scarf_12) {
    mesh_scarf_12Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_scarf_12 = new THREE.Mesh(
    mesh_scarf_12Geometry,
    materialMap["cape"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_scarf_12.name = "Red Scarf";
  if (endpoint_scarf_12) {
    mesh_scarf_12.position.copy(endpoint_scarf_12.midpoint);
    mesh_scarf_12.quaternion.copy(endpoint_scarf_12.quaternion);
  }
  mesh_scarf_12.castShadow = options.castShadow ?? true;
  mesh_scarf_12.receiveShadow = options.receiveShadow ?? true;
  mesh_scarf_12.userData.sculptComponent = {"id": "scarf", "name": "Red Scarf", "level": "meso", "role": "scarf", "importance": 0.6, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "continuous-sculpt", "topologyRationale": "scarf: continuous-sculpt form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.38, "height": 0.12, "depth": 0.26, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.22, 0.02], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "scarf", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "cape"}}, "material": "cape", "materialLayers": ["cape"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "scarf-collar", "kind": "detail", "description": "red collar scarf joining into the cape"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(205, 55, 35, 1.0)", "secondaryAlbedo": "rgba(140, 30, 20, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_scarf_12.add(mesh_scarf_12);
  meshes["scarf"] = mesh_scarf_12;
  colliders["scarf"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["scarf"] ??= [];
  destructionGroups["scarf"].push(node_scarf_12);

  const endpoint_chest_strap_13 = makeAttachmentEndpoint(null);
  const node_chest_strap_13 = new THREE.Group();
  node_chest_strap_13.name = "Cross Strap__pivot";
  node_chest_strap_13.scale.set(1, 1, 1);
  if (endpoint_chest_strap_13) {
    node_chest_strap_13.position.copy(endpoint_chest_strap_13.start);
    node_chest_strap_13.rotation.set(0.0, 0.0, 0.55);
  } else {
    node_chest_strap_13.position.set(0.0, 0.05, 0.13);
    node_chest_strap_13.rotation.set(0.0, 0.0, 0.55);
  }
  node_chest_strap_13.userData.sculptComponent = {"id": "chest-strap", "name": "Cross Strap", "level": "meso", "role": "strap", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "strap: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.07, "height": 0.55, "depth": 0.02, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.05, 0.13], "rotation": [0, 0, 0.55], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "chest-strap", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "strap-cross", "kind": "detail", "description": "diagonal leather chest straps with gold buckle"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_chest_strap_13.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "chest-strap", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}};
  (nodes["torso"] ?? root).add(node_chest_strap_13);
  nodes["chest-strap"] = node_chest_strap_13;
  const mesh_chest_strap_13Geometry = endpoint_chest_strap_13
    ? new THREE.CylinderGeometry(endpoint_chest_strap_13.endRadius, endpoint_chest_strap_13.baseRadius, endpoint_chest_strap_13.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_chest_strap_13) {
    mesh_chest_strap_13Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_chest_strap_13 = new THREE.Mesh(
    mesh_chest_strap_13Geometry,
    materialMap["leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_chest_strap_13.name = "Cross Strap";
  if (endpoint_chest_strap_13) {
    mesh_chest_strap_13.position.copy(endpoint_chest_strap_13.midpoint);
    mesh_chest_strap_13.quaternion.copy(endpoint_chest_strap_13.quaternion);
  }
  mesh_chest_strap_13.castShadow = options.castShadow ?? true;
  mesh_chest_strap_13.receiveShadow = options.receiveShadow ?? true;
  mesh_chest_strap_13.userData.sculptComponent = {"id": "chest-strap", "name": "Cross Strap", "level": "meso", "role": "strap", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "strap: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.07, "height": 0.55, "depth": 0.02, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.05, 0.13], "rotation": [0, 0, 0.55], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "chest-strap", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "strap-cross", "kind": "detail", "description": "diagonal leather chest straps with gold buckle"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_chest_strap_13.add(mesh_chest_strap_13);
  meshes["chest-strap"] = mesh_chest_strap_13;
  colliders["chest-strap"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["chest-strap"] ??= [];
  destructionGroups["chest-strap"].push(node_chest_strap_13);

  const endpoint_belt_14 = makeAttachmentEndpoint(null);
  const node_belt_14 = new THREE.Group();
  node_belt_14.name = "Belt__pivot";
  node_belt_14.scale.set(1, 1, 1);
  if (endpoint_belt_14) {
    node_belt_14.position.copy(endpoint_belt_14.start);
    node_belt_14.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_belt_14.position.set(0.0, 0.1, 0.0);
    node_belt_14.rotation.set(0.0, 0.0, 0.0);
  }
  node_belt_14.userData.sculptComponent = {"id": "belt", "name": "Belt", "level": "meso", "role": "belt", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "belt: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.43, "height": 0.08, "depth": 0.29, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.1, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "belt", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "belt-pouches", "kind": "detail", "description": "wide leather belt with pouches"}, {"id": "belt-studs", "kind": "detail", "description": "ring of gold rivets (repetition system belt-studs)"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_belt_14.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "belt", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}};
  (nodes["root"] ?? root).add(node_belt_14);
  nodes["belt"] = node_belt_14;
  const mesh_belt_14Geometry = endpoint_belt_14
    ? new THREE.CylinderGeometry(endpoint_belt_14.endRadius, endpoint_belt_14.baseRadius, endpoint_belt_14.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_belt_14) {
    mesh_belt_14Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_belt_14 = new THREE.Mesh(
    mesh_belt_14Geometry,
    materialMap["leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_belt_14.name = "Belt";
  if (endpoint_belt_14) {
    mesh_belt_14.position.copy(endpoint_belt_14.midpoint);
    mesh_belt_14.quaternion.copy(endpoint_belt_14.quaternion);
  }
  mesh_belt_14.castShadow = options.castShadow ?? true;
  mesh_belt_14.receiveShadow = options.receiveShadow ?? true;
  mesh_belt_14.userData.sculptComponent = {"id": "belt", "name": "Belt", "level": "meso", "role": "belt", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "belt: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.43, "height": 0.08, "depth": 0.29, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0.1, 0], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "belt", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "belt-pouches", "kind": "detail", "description": "wide leather belt with pouches"}, {"id": "belt-studs", "kind": "detail", "description": "ring of gold rivets (repetition system belt-studs)"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_belt_14.add(mesh_belt_14);
  meshes["belt"] = mesh_belt_14;
  colliders["belt"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["belt"] ??= [];
  destructionGroups["belt"].push(node_belt_14);

  const endpoint_bracer_l_15 = makeAttachmentEndpoint(null);
  const node_bracer_l_15 = new THREE.Group();
  node_bracer_l_15.name = "Left Bracer__pivot";
  node_bracer_l_15.scale.set(1, 1, 1);
  if (endpoint_bracer_l_15) {
    node_bracer_l_15.position.copy(endpoint_bracer_l_15.start);
    node_bracer_l_15.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bracer_l_15.position.set(0.33, -0.2, 0.04);
    node_bracer_l_15.rotation.set(0.0, 0.0, 0.0);
  }
  node_bracer_l_15.userData.sculptComponent = {"id": "bracer-l", "name": "Left Bracer", "level": "meso", "role": "bracer", "importance": 0.6, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "bracer: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.13, "height": 0.17, "depth": 0.13, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.33, -0.2, 0.04], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracer-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "bracer-bands", "kind": "detail", "description": "buckled leather forearm guards with gold rims"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_bracer_l_15.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracer-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}};
  (nodes["torso"] ?? root).add(node_bracer_l_15);
  nodes["bracer-l"] = node_bracer_l_15;
  const mesh_bracer_l_15Geometry = endpoint_bracer_l_15
    ? new THREE.CylinderGeometry(endpoint_bracer_l_15.endRadius, endpoint_bracer_l_15.baseRadius, endpoint_bracer_l_15.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_bracer_l_15) {
    mesh_bracer_l_15Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_bracer_l_15 = new THREE.Mesh(
    mesh_bracer_l_15Geometry,
    materialMap["leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bracer_l_15.name = "Left Bracer";
  if (endpoint_bracer_l_15) {
    mesh_bracer_l_15.position.copy(endpoint_bracer_l_15.midpoint);
    mesh_bracer_l_15.quaternion.copy(endpoint_bracer_l_15.quaternion);
  }
  mesh_bracer_l_15.castShadow = options.castShadow ?? true;
  mesh_bracer_l_15.receiveShadow = options.receiveShadow ?? true;
  mesh_bracer_l_15.userData.sculptComponent = {"id": "bracer-l", "name": "Left Bracer", "level": "meso", "role": "bracer", "importance": 0.6, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "bracer: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.13, "height": 0.17, "depth": 0.13, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.33, -0.2, 0.04], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracer-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "bracer-bands", "kind": "detail", "description": "buckled leather forearm guards with gold rims"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_bracer_l_15.add(mesh_bracer_l_15);
  meshes["bracer-l"] = mesh_bracer_l_15;
  colliders["bracer-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["bracer-l"] ??= [];
  destructionGroups["bracer-l"].push(node_bracer_l_15);

  const endpoint_bracer_r_16 = makeAttachmentEndpoint(null);
  const node_bracer_r_16 = new THREE.Group();
  node_bracer_r_16.name = "Right Bracer__pivot";
  node_bracer_r_16.scale.set(1, 1, 1);
  if (endpoint_bracer_r_16) {
    node_bracer_r_16.position.copy(endpoint_bracer_r_16.start);
    node_bracer_r_16.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_bracer_r_16.position.set(-0.33, -0.2, 0.04);
    node_bracer_r_16.rotation.set(0.0, 0.0, 0.0);
  }
  node_bracer_r_16.userData.sculptComponent = {"id": "bracer-r", "name": "Right Bracer", "level": "meso", "role": "bracer", "importance": 0.6, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "bracer: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.13, "height": 0.17, "depth": 0.13, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.33, -0.2, 0.04], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracer-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_bracer_r_16.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracer-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}};
  (nodes["torso"] ?? root).add(node_bracer_r_16);
  nodes["bracer-r"] = node_bracer_r_16;
  const mesh_bracer_r_16Geometry = endpoint_bracer_r_16
    ? new THREE.CylinderGeometry(endpoint_bracer_r_16.endRadius, endpoint_bracer_r_16.baseRadius, endpoint_bracer_r_16.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_bracer_r_16) {
    mesh_bracer_r_16Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_bracer_r_16 = new THREE.Mesh(
    mesh_bracer_r_16Geometry,
    materialMap["leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_bracer_r_16.name = "Right Bracer";
  if (endpoint_bracer_r_16) {
    mesh_bracer_r_16.position.copy(endpoint_bracer_r_16.midpoint);
    mesh_bracer_r_16.quaternion.copy(endpoint_bracer_r_16.quaternion);
  }
  mesh_bracer_r_16.castShadow = options.castShadow ?? true;
  mesh_bracer_r_16.receiveShadow = options.receiveShadow ?? true;
  mesh_bracer_r_16.userData.sculptComponent = {"id": "bracer-r", "name": "Right Bracer", "level": "meso", "role": "bracer", "importance": 0.6, "confidence": 0.7, "primitive": "ellipsoid", "topologyClass": "assembled-solid", "topologyRationale": "bracer: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.13, "height": 0.17, "depth": 0.13, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.33, -0.2, 0.04], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "bracer-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_bracer_r_16.add(mesh_bracer_r_16);
  meshes["bracer-r"] = mesh_bracer_r_16;
  colliders["bracer-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["bracer-r"] ??= [];
  destructionGroups["bracer-r"].push(node_bracer_r_16);

  const endpoint_hand_l_17 = makeAttachmentEndpoint(null);
  const node_hand_l_17 = new THREE.Group();
  node_hand_l_17.name = "Left Hand__pivot";
  node_hand_l_17.scale.set(1, 1, 1);
  if (endpoint_hand_l_17) {
    node_hand_l_17.position.copy(endpoint_hand_l_17.start);
    node_hand_l_17.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_hand_l_17.position.set(0.35, -0.33, 0.06);
    node_hand_l_17.rotation.set(0.0, 0.0, 0.0);
  }
  node_hand_l_17.userData.sculptComponent = {"id": "hand-l", "name": "Left Hand", "level": "meso", "role": "hand", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "hand: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.09, "height": 0.09, "depth": 0.09, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.35, -0.33, 0.06], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hand-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_hand_l_17.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hand-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}};
  (nodes["torso"] ?? root).add(node_hand_l_17);
  nodes["hand-l"] = node_hand_l_17;
  const mesh_hand_l_17Geometry = endpoint_hand_l_17
    ? new THREE.CylinderGeometry(endpoint_hand_l_17.endRadius, endpoint_hand_l_17.baseRadius, endpoint_hand_l_17.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_hand_l_17) {
    mesh_hand_l_17Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_hand_l_17 = new THREE.Mesh(
    mesh_hand_l_17Geometry,
    materialMap["leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hand_l_17.name = "Left Hand";
  if (endpoint_hand_l_17) {
    mesh_hand_l_17.position.copy(endpoint_hand_l_17.midpoint);
    mesh_hand_l_17.quaternion.copy(endpoint_hand_l_17.quaternion);
  }
  mesh_hand_l_17.castShadow = options.castShadow ?? true;
  mesh_hand_l_17.receiveShadow = options.receiveShadow ?? true;
  mesh_hand_l_17.userData.sculptComponent = {"id": "hand-l", "name": "Left Hand", "level": "meso", "role": "hand", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "hand: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.09, "height": 0.09, "depth": 0.09, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.35, -0.33, 0.06], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hand-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_hand_l_17.add(mesh_hand_l_17);
  meshes["hand-l"] = mesh_hand_l_17;
  colliders["hand-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["hand-l"] ??= [];
  destructionGroups["hand-l"].push(node_hand_l_17);

  const endpoint_hand_r_18 = makeAttachmentEndpoint(null);
  const node_hand_r_18 = new THREE.Group();
  node_hand_r_18.name = "Right Hand__pivot";
  node_hand_r_18.scale.set(1, 1, 1);
  if (endpoint_hand_r_18) {
    node_hand_r_18.position.copy(endpoint_hand_r_18.start);
    node_hand_r_18.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_hand_r_18.position.set(-0.35, -0.33, 0.06);
    node_hand_r_18.rotation.set(0.0, 0.0, 0.0);
  }
  node_hand_r_18.userData.sculptComponent = {"id": "hand-r", "name": "Right Hand", "level": "meso", "role": "hand", "importance": 0.8, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "hand: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.09, "height": 0.09, "depth": 0.09, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.35, -0.33, 0.06], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "hand", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [{"id": "handSocket", "localPosition": [0, -0.02, 0.0], "localRotation": [0, 0, 0], "purpose": "weapon grip: blade along +Y of socket (CharacterModel.handSocket)"}], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hand-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_hand_r_18.userData.actionProfile = {"animationRole": "hand", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [{"id": "handSocket", "localPosition": [0, -0.02, 0.0], "localRotation": [0, 0, 0], "purpose": "weapon grip: blade along +Y of socket (CharacterModel.handSocket)"}], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hand-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}};
  (nodes["torso"] ?? root).add(node_hand_r_18);
  nodes["hand-r"] = node_hand_r_18;
  const mesh_hand_r_18Geometry = endpoint_hand_r_18
    ? new THREE.CylinderGeometry(endpoint_hand_r_18.endRadius, endpoint_hand_r_18.baseRadius, endpoint_hand_r_18.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_hand_r_18) {
    mesh_hand_r_18Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_hand_r_18 = new THREE.Mesh(
    mesh_hand_r_18Geometry,
    materialMap["leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_hand_r_18.name = "Right Hand";
  if (endpoint_hand_r_18) {
    mesh_hand_r_18.position.copy(endpoint_hand_r_18.midpoint);
    mesh_hand_r_18.quaternion.copy(endpoint_hand_r_18.quaternion);
  }
  mesh_hand_r_18.castShadow = options.castShadow ?? true;
  mesh_hand_r_18.receiveShadow = options.receiveShadow ?? true;
  mesh_hand_r_18.userData.sculptComponent = {"id": "hand-r", "name": "Right Hand", "level": "meso", "role": "hand", "importance": 0.8, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "hand: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.09, "height": 0.09, "depth": 0.09, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.35, -0.33, 0.06], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "hand", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [{"id": "handSocket", "localPosition": [0, -0.02, 0.0], "localRotation": [0, 0, 0], "purpose": "weapon grip: blade along +Y of socket (CharacterModel.handSocket)"}], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "hand-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_hand_r_18.add(mesh_hand_r_18);
  meshes["hand-r"] = mesh_hand_r_18;
  colliders["hand-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["hand-r"] ??= [];
  destructionGroups["hand-r"].push(node_hand_r_18);
  const socket_hand_r_handSocket_0 = new THREE.Object3D();
  socket_hand_r_handSocket_0.name = "handSocket";
  socket_hand_r_handSocket_0.position.set(0.0, -0.02, 0.0);
  socket_hand_r_handSocket_0.rotation.set(0.0, 0.0, 0.0);
  socket_hand_r_handSocket_0.userData.socket = {"id": "handSocket", "localPosition": [0, -0.02, 0.0], "localRotation": [0, 0, 0], "purpose": "weapon grip: blade along +Y of socket (CharacterModel.handSocket)"};
  node_hand_r_18.add(socket_hand_r_handSocket_0);
  sockets["hand-r:handSocket"] = socket_hand_r_handSocket_0;

  const endpoint_knee_l_19 = makeAttachmentEndpoint(null);
  const node_knee_l_19 = new THREE.Group();
  node_knee_l_19.name = "Left Knee Pad__pivot";
  node_knee_l_19.scale.set(1, 1, 1);
  if (endpoint_knee_l_19) {
    node_knee_l_19.position.copy(endpoint_knee_l_19.start);
    node_knee_l_19.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_knee_l_19.position.set(0.11, -0.5, 0.06);
    node_knee_l_19.rotation.set(0.0, 0.0, 0.0);
  }
  node_knee_l_19.userData.sculptComponent = {"id": "knee-l", "name": "Left Knee Pad", "level": "meso", "role": "knee", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "knee: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.15, "height": 0.15, "depth": 0.13, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.11, -0.5, 0.06], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "knee-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "knee-plates", "kind": "detail", "description": "rounded steel knee caps"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(170, 175, 190, 1.0)", "secondaryAlbedo": "rgba(110, 115, 130, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.75}};
  node_knee_l_19.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "knee-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["root"] ?? root).add(node_knee_l_19);
  nodes["knee-l"] = node_knee_l_19;
  const mesh_knee_l_19Geometry = endpoint_knee_l_19
    ? new THREE.CylinderGeometry(endpoint_knee_l_19.endRadius, endpoint_knee_l_19.baseRadius, endpoint_knee_l_19.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_knee_l_19) {
    mesh_knee_l_19Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_knee_l_19 = new THREE.Mesh(
    mesh_knee_l_19Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_knee_l_19.name = "Left Knee Pad";
  if (endpoint_knee_l_19) {
    mesh_knee_l_19.position.copy(endpoint_knee_l_19.midpoint);
    mesh_knee_l_19.quaternion.copy(endpoint_knee_l_19.quaternion);
  }
  mesh_knee_l_19.castShadow = options.castShadow ?? true;
  mesh_knee_l_19.receiveShadow = options.receiveShadow ?? true;
  mesh_knee_l_19.userData.sculptComponent = {"id": "knee-l", "name": "Left Knee Pad", "level": "meso", "role": "knee", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "knee: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.15, "height": 0.15, "depth": 0.13, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.11, -0.5, 0.06], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "knee-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "knee-plates", "kind": "detail", "description": "rounded steel knee caps"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(170, 175, 190, 1.0)", "secondaryAlbedo": "rgba(110, 115, 130, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.75}};
  node_knee_l_19.add(mesh_knee_l_19);
  meshes["knee-l"] = mesh_knee_l_19;
  colliders["knee-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["knee-l"] ??= [];
  destructionGroups["knee-l"].push(node_knee_l_19);

  const endpoint_knee_r_20 = makeAttachmentEndpoint(null);
  const node_knee_r_20 = new THREE.Group();
  node_knee_r_20.name = "Right Knee Pad__pivot";
  node_knee_r_20.scale.set(1, 1, 1);
  if (endpoint_knee_r_20) {
    node_knee_r_20.position.copy(endpoint_knee_r_20.start);
    node_knee_r_20.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_knee_r_20.position.set(-0.11, -0.5, 0.06);
    node_knee_r_20.rotation.set(0.0, 0.0, 0.0);
  }
  node_knee_r_20.userData.sculptComponent = {"id": "knee-r", "name": "Right Knee Pad", "level": "meso", "role": "knee", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "knee: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.15, "height": 0.15, "depth": 0.13, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.11, -0.5, 0.06], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "knee-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(170, 175, 190, 1.0)", "secondaryAlbedo": "rgba(110, 115, 130, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.75}};
  node_knee_r_20.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "knee-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}};
  (nodes["root"] ?? root).add(node_knee_r_20);
  nodes["knee-r"] = node_knee_r_20;
  const mesh_knee_r_20Geometry = endpoint_knee_r_20
    ? new THREE.CylinderGeometry(endpoint_knee_r_20.endRadius, endpoint_knee_r_20.baseRadius, endpoint_knee_r_20.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_knee_r_20) {
    mesh_knee_r_20Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_knee_r_20 = new THREE.Mesh(
    mesh_knee_r_20Geometry,
    materialMap["steel"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_knee_r_20.name = "Right Knee Pad";
  if (endpoint_knee_r_20) {
    mesh_knee_r_20.position.copy(endpoint_knee_r_20.midpoint);
    mesh_knee_r_20.quaternion.copy(endpoint_knee_r_20.quaternion);
  }
  mesh_knee_r_20.castShadow = options.castShadow ?? true;
  mesh_knee_r_20.receiveShadow = options.receiveShadow ?? true;
  mesh_knee_r_20.userData.sculptComponent = {"id": "knee-r", "name": "Right Knee Pad", "level": "meso", "role": "knee", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "knee: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.15, "height": 0.15, "depth": 0.13, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.11, -0.5, 0.06], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "knee-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "steel"}}, "material": "steel", "materialLayers": ["steel"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(170, 175, 190, 1.0)", "secondaryAlbedo": "rgba(110, 115, 130, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.75}};
  node_knee_r_20.add(mesh_knee_r_20);
  meshes["knee-r"] = mesh_knee_r_20;
  colliders["knee-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["knee-r"] ??= [];
  destructionGroups["knee-r"].push(node_knee_r_20);

  const endpoint_boot_l_21 = makeAttachmentEndpoint(null);
  const node_boot_l_21 = new THREE.Group();
  node_boot_l_21.name = "Left Boot__pivot";
  node_boot_l_21.scale.set(1, 1, 1);
  if (endpoint_boot_l_21) {
    node_boot_l_21.position.copy(endpoint_boot_l_21.start);
    node_boot_l_21.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_boot_l_21.position.set(0.11, -0.8, 0.03);
    node_boot_l_21.rotation.set(0.0, 0.0, 0.0);
  }
  node_boot_l_21.userData.sculptComponent = {"id": "boot-l", "name": "Left Boot", "level": "meso", "role": "boot", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "boot: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.15, "height": 0.3, "depth": 0.24, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.11, -0.8, 0.03], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "boot-cuffs", "kind": "detail", "description": "folded leather boot cuffs with gold buckle strap"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_boot_l_21.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}};
  (nodes["root"] ?? root).add(node_boot_l_21);
  nodes["boot-l"] = node_boot_l_21;
  const mesh_boot_l_21Geometry = endpoint_boot_l_21
    ? new THREE.CylinderGeometry(endpoint_boot_l_21.endRadius, endpoint_boot_l_21.baseRadius, endpoint_boot_l_21.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_boot_l_21) {
    mesh_boot_l_21Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_boot_l_21 = new THREE.Mesh(
    mesh_boot_l_21Geometry,
    materialMap["leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_boot_l_21.name = "Left Boot";
  if (endpoint_boot_l_21) {
    mesh_boot_l_21.position.copy(endpoint_boot_l_21.midpoint);
    mesh_boot_l_21.quaternion.copy(endpoint_boot_l_21.quaternion);
  }
  mesh_boot_l_21.castShadow = options.castShadow ?? true;
  mesh_boot_l_21.receiveShadow = options.receiveShadow ?? true;
  mesh_boot_l_21.userData.sculptComponent = {"id": "boot-l", "name": "Left Boot", "level": "meso", "role": "boot", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "boot: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.15, "height": 0.3, "depth": 0.24, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.11, -0.8, 0.03], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "boot-cuffs", "kind": "detail", "description": "folded leather boot cuffs with gold buckle strap"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_boot_l_21.add(mesh_boot_l_21);
  meshes["boot-l"] = mesh_boot_l_21;
  colliders["boot-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["boot-l"] ??= [];
  destructionGroups["boot-l"].push(node_boot_l_21);

  const endpoint_boot_r_22 = makeAttachmentEndpoint(null);
  const node_boot_r_22 = new THREE.Group();
  node_boot_r_22.name = "Right Boot__pivot";
  node_boot_r_22.scale.set(1, 1, 1);
  if (endpoint_boot_r_22) {
    node_boot_r_22.position.copy(endpoint_boot_r_22.start);
    node_boot_r_22.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_boot_r_22.position.set(-0.11, -0.8, 0.03);
    node_boot_r_22.rotation.set(0.0, 0.0, 0.0);
  }
  node_boot_r_22.userData.sculptComponent = {"id": "boot-r", "name": "Right Boot", "level": "meso", "role": "boot", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "boot: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.15, "height": 0.3, "depth": 0.24, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.11, -0.8, 0.03], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_boot_r_22.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}};
  (nodes["root"] ?? root).add(node_boot_r_22);
  nodes["boot-r"] = node_boot_r_22;
  const mesh_boot_r_22Geometry = endpoint_boot_r_22
    ? new THREE.CylinderGeometry(endpoint_boot_r_22.endRadius, endpoint_boot_r_22.baseRadius, endpoint_boot_r_22.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_boot_r_22) {
    mesh_boot_r_22Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_boot_r_22 = new THREE.Mesh(
    mesh_boot_r_22Geometry,
    materialMap["leather"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_boot_r_22.name = "Right Boot";
  if (endpoint_boot_r_22) {
    mesh_boot_r_22.position.copy(endpoint_boot_r_22.midpoint);
    mesh_boot_r_22.quaternion.copy(endpoint_boot_r_22.quaternion);
  }
  mesh_boot_r_22.castShadow = options.castShadow ?? true;
  mesh_boot_r_22.receiveShadow = options.receiveShadow ?? true;
  mesh_boot_r_22.userData.sculptComponent = {"id": "boot-r", "name": "Right Boot", "level": "meso", "role": "boot", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "boot: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "root", "attachment": null, "dimensions": {"width": 0.15, "height": 0.3, "depth": 0.24, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.11, -0.8, 0.03], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "boot-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "leather"}}, "material": "leather", "materialLayers": ["leather"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(130, 85, 45, 1.0)", "secondaryAlbedo": "rgba(85, 55, 30, 1.0)", "materialClass": "fabric", "materialClassConfidence": 0.75}};
  node_boot_r_22.add(mesh_boot_r_22);
  meshes["boot-r"] = mesh_boot_r_22;
  colliders["boot-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["boot-r"] ??= [];
  destructionGroups["boot-r"].push(node_boot_r_22);

  const endpoint_belt_buckle_23 = makeAttachmentEndpoint(null);
  const node_belt_buckle_23 = new THREE.Group();
  node_belt_buckle_23.name = "Belt Buckle__pivot";
  node_belt_buckle_23.scale.set(1, 1, 1);
  if (endpoint_belt_buckle_23) {
    node_belt_buckle_23.position.copy(endpoint_belt_buckle_23.start);
    node_belt_buckle_23.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_belt_buckle_23.position.set(0.0, 0.0, 0.15);
    node_belt_buckle_23.rotation.set(0.0, 0.0, 0.0);
  }
  node_belt_buckle_23.userData.sculptComponent = {"id": "belt-buckle", "name": "Belt Buckle", "level": "micro", "role": "buckle", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "buckle: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "belt", "attachment": null, "dimensions": {"width": 0.07, "height": 0.07, "depth": 0.02, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0, 0.15], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "belt-buckle", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "gold"}}, "material": "gold", "materialLayers": ["gold"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "buckle-shine", "kind": "detail", "description": "polished gold buckle"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(210, 165, 70, 1.0)", "secondaryAlbedo": "rgba(150, 110, 40, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.75}};
  node_belt_buckle_23.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "belt-buckle", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "gold"}};
  (nodes["belt"] ?? root).add(node_belt_buckle_23);
  nodes["belt-buckle"] = node_belt_buckle_23;
  const mesh_belt_buckle_23Geometry = endpoint_belt_buckle_23
    ? new THREE.CylinderGeometry(endpoint_belt_buckle_23.endRadius, endpoint_belt_buckle_23.baseRadius, endpoint_belt_buckle_23.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_belt_buckle_23) {
    mesh_belt_buckle_23Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_belt_buckle_23 = new THREE.Mesh(
    mesh_belt_buckle_23Geometry,
    materialMap["gold"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_belt_buckle_23.name = "Belt Buckle";
  if (endpoint_belt_buckle_23) {
    mesh_belt_buckle_23.position.copy(endpoint_belt_buckle_23.midpoint);
    mesh_belt_buckle_23.quaternion.copy(endpoint_belt_buckle_23.quaternion);
  }
  mesh_belt_buckle_23.castShadow = options.castShadow ?? true;
  mesh_belt_buckle_23.receiveShadow = options.receiveShadow ?? true;
  mesh_belt_buckle_23.userData.sculptComponent = {"id": "belt-buckle", "name": "Belt Buckle", "level": "micro", "role": "buckle", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "buckle: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "belt", "attachment": null, "dimensions": {"width": 0.07, "height": 0.07, "depth": 0.02, "units": "metres", "confidence": 0.7}, "transform": {"position": [0, 0, 0.15], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "belt-buckle", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "gold"}}, "material": "gold", "materialLayers": ["gold"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "buckle-shine", "kind": "detail", "description": "polished gold buckle"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(210, 165, 70, 1.0)", "secondaryAlbedo": "rgba(150, 110, 40, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.75}};
  node_belt_buckle_23.add(mesh_belt_buckle_23);
  meshes["belt-buckle"] = mesh_belt_buckle_23;
  colliders["belt-buckle"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["belt-buckle"] ??= [];
  destructionGroups["belt-buckle"].push(node_belt_buckle_23);

  const endpoint_eye_l_24 = makeAttachmentEndpoint(null);
  const node_eye_l_24 = new THREE.Group();
  node_eye_l_24.name = "Left Eye__pivot";
  node_eye_l_24.scale.set(1, 1, 1);
  if (endpoint_eye_l_24) {
    node_eye_l_24.position.copy(endpoint_eye_l_24.start);
    node_eye_l_24.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_eye_l_24.position.set(0.07, 0.01, 0.15);
    node_eye_l_24.rotation.set(0.0, 0.0, 0.0);
  }
  node_eye_l_24.userData.sculptComponent = {"id": "eye-l", "name": "Left Eye", "level": "micro", "role": "eye", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "eye: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "head", "attachment": null, "dimensions": {"width": 0.06, "height": 0.07, "depth": 0.03, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.07, 0.01, 0.15], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "eye-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}}, "material": "hair", "materialLayers": ["hair"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(150, 95, 50, 1.0)", "secondaryAlbedo": "rgba(100, 62, 32, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75}};
  node_eye_l_24.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "eye-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}};
  (nodes["head"] ?? root).add(node_eye_l_24);
  nodes["eye-l"] = node_eye_l_24;
  const mesh_eye_l_24Geometry = endpoint_eye_l_24
    ? new THREE.CylinderGeometry(endpoint_eye_l_24.endRadius, endpoint_eye_l_24.baseRadius, endpoint_eye_l_24.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_eye_l_24) {
    mesh_eye_l_24Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_eye_l_24 = new THREE.Mesh(
    mesh_eye_l_24Geometry,
    materialMap["hair"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_eye_l_24.name = "Left Eye";
  if (endpoint_eye_l_24) {
    mesh_eye_l_24.position.copy(endpoint_eye_l_24.midpoint);
    mesh_eye_l_24.quaternion.copy(endpoint_eye_l_24.quaternion);
  }
  mesh_eye_l_24.castShadow = options.castShadow ?? true;
  mesh_eye_l_24.receiveShadow = options.receiveShadow ?? true;
  mesh_eye_l_24.userData.sculptComponent = {"id": "eye-l", "name": "Left Eye", "level": "micro", "role": "eye", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "eye: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "head", "attachment": null, "dimensions": {"width": 0.06, "height": 0.07, "depth": 0.03, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.07, 0.01, 0.15], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "eye-l", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}}, "material": "hair", "materialLayers": ["hair"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(150, 95, 50, 1.0)", "secondaryAlbedo": "rgba(100, 62, 32, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75}};
  node_eye_l_24.add(mesh_eye_l_24);
  meshes["eye-l"] = mesh_eye_l_24;
  colliders["eye-l"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["eye-l"] ??= [];
  destructionGroups["eye-l"].push(node_eye_l_24);

  const endpoint_eye_r_25 = makeAttachmentEndpoint(null);
  const node_eye_r_25 = new THREE.Group();
  node_eye_r_25.name = "Right Eye__pivot";
  node_eye_r_25.scale.set(1, 1, 1);
  if (endpoint_eye_r_25) {
    node_eye_r_25.position.copy(endpoint_eye_r_25.start);
    node_eye_r_25.rotation.set(0.0, 0.0, 0.0);
  } else {
    node_eye_r_25.position.set(-0.07, 0.01, 0.15);
    node_eye_r_25.rotation.set(0.0, 0.0, 0.0);
  }
  node_eye_r_25.userData.sculptComponent = {"id": "eye-r", "name": "Right Eye", "level": "micro", "role": "eye", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "eye: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "head", "attachment": null, "dimensions": {"width": 0.06, "height": 0.07, "depth": 0.03, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.07, 0.01, 0.15], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "eye-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}}, "material": "hair", "materialLayers": ["hair"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(150, 95, 50, 1.0)", "secondaryAlbedo": "rgba(100, 62, 32, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75}};
  node_eye_r_25.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "eye-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}};
  (nodes["head"] ?? root).add(node_eye_r_25);
  nodes["eye-r"] = node_eye_r_25;
  const mesh_eye_r_25Geometry = endpoint_eye_r_25
    ? new THREE.CylinderGeometry(endpoint_eye_r_25.endRadius, endpoint_eye_r_25.baseRadius, endpoint_eye_r_25.length, 16, 6)
    : new THREE.SphereGeometry(0.5, 32, 20);
  if (!endpoint_eye_r_25) {
    mesh_eye_r_25Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_eye_r_25 = new THREE.Mesh(
    mesh_eye_r_25Geometry,
    materialMap["hair"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_eye_r_25.name = "Right Eye";
  if (endpoint_eye_r_25) {
    mesh_eye_r_25.position.copy(endpoint_eye_r_25.midpoint);
    mesh_eye_r_25.quaternion.copy(endpoint_eye_r_25.quaternion);
  }
  mesh_eye_r_25.castShadow = options.castShadow ?? true;
  mesh_eye_r_25.receiveShadow = options.receiveShadow ?? true;
  mesh_eye_r_25.userData.sculptComponent = {"id": "eye-r", "name": "Right Eye", "level": "micro", "role": "eye", "importance": 0.6, "confidence": 0.7, "primitive": "sphere", "topologyClass": "assembled-solid", "topologyRationale": "eye: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "head", "attachment": null, "dimensions": {"width": 0.06, "height": 0.07, "depth": 0.03, "units": "metres", "confidence": 0.7}, "transform": {"position": [-0.07, 0.01, 0.15], "rotation": [0, 0, 0], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "eye-r", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "hair"}}, "material": "hair", "materialLayers": ["hair"], "deformations": [], "joints": [], "seams": [], "localFeatures": [], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(150, 95, 50, 1.0)", "secondaryAlbedo": "rgba(100, 62, 32, 1.0)", "materialClass": "unknown", "materialClassConfidence": 0.75}};
  node_eye_r_25.add(mesh_eye_r_25);
  meshes["eye-r"] = mesh_eye_r_25;
  colliders["eye-r"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["eye-r"] ??= [];
  destructionGroups["eye-r"].push(node_eye_r_25);

  const endpoint_scabbard_26 = makeAttachmentEndpoint(null);
  const node_scabbard_26 = new THREE.Group();
  node_scabbard_26.name = "Back Hilt__pivot";
  node_scabbard_26.scale.set(1, 1, 1);
  if (endpoint_scabbard_26) {
    node_scabbard_26.position.copy(endpoint_scabbard_26.start);
    node_scabbard_26.rotation.set(0.0, 0.0, -0.5);
  } else {
    node_scabbard_26.position.set(0.12, 0.3, -0.18);
    node_scabbard_26.rotation.set(0.0, 0.0, -0.5);
  }
  node_scabbard_26.userData.sculptComponent = {"id": "scabbard", "name": "Back Hilt", "level": "micro", "role": "hilt", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hilt: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.03, "height": 0.3, "depth": 0.03, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.12, 0.3, -0.18], "rotation": [0, 0, -0.5], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "scabbard", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "gold"}}, "material": "gold", "materialLayers": ["gold"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "back-hilt", "kind": "detail", "description": "second sword hilt visible over the right shoulder"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(210, 165, 70, 1.0)", "secondaryAlbedo": "rgba(150, 110, 40, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.75}};
  node_scabbard_26.userData.actionProfile = {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "scabbard", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "gold"}};
  (nodes["torso"] ?? root).add(node_scabbard_26);
  nodes["scabbard"] = node_scabbard_26;
  const mesh_scabbard_26Geometry = endpoint_scabbard_26
    ? new THREE.CylinderGeometry(endpoint_scabbard_26.endRadius, endpoint_scabbard_26.baseRadius, endpoint_scabbard_26.length, 16, 6)
    : new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  if (!endpoint_scabbard_26) {
    mesh_scabbard_26Geometry.scale(1.0, 1.0, 1.0);
  }
  const mesh_scabbard_26 = new THREE.Mesh(
    mesh_scabbard_26Geometry,
    materialMap["gold"] ?? new THREE.MeshStandardMaterial({ color: 0x888888 })
  );
  mesh_scabbard_26.name = "Back Hilt";
  if (endpoint_scabbard_26) {
    mesh_scabbard_26.position.copy(endpoint_scabbard_26.midpoint);
    mesh_scabbard_26.quaternion.copy(endpoint_scabbard_26.quaternion);
  }
  mesh_scabbard_26.castShadow = options.castShadow ?? true;
  mesh_scabbard_26.receiveShadow = options.receiveShadow ?? true;
  mesh_scabbard_26.userData.sculptComponent = {"id": "scabbard", "name": "Back Hilt", "level": "micro", "role": "hilt", "importance": 0.6, "confidence": 0.7, "primitive": "box", "topologyClass": "assembled-solid", "topologyRationale": "hilt: assembled-solid form chosen from reference silhouette", "geometryDescriptor": {"topologyIntent": "low-poly blockout with bevel-ready edges", "edgeTreatment": {"type": "none", "bevelRadius": 0.0, "segments": 1}, "deformationStack": [], "uvStrategy": "generated procedural coordinates", "normalStrategy": "vertex normals from generated geometry"}, "parent": "torso", "attachment": null, "dimensions": {"width": 0.03, "height": 0.3, "depth": 0.03, "units": "metres", "confidence": 0.7}, "transform": {"position": [0.12, 0.3, -0.18], "rotation": [0, 0, -0.5], "scale": [1, 1, 1]}, "actionProfile": {"animationRole": "static", "pivot": {"mode": "center", "localPosition": [0, 0, 0], "axis": [0, 1, 0], "confidence": 0.7}, "transformChannels": {"translate": true, "rotate": true, "scale": true, "bend": false, "twist": false, "detach": false, "visibility": true, "materialState": true}, "sockets": [], "collider": {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"}, "constraints": [], "destruction": {"breakable": false, "fractureGroup": "scabbard", "seamRefs": [], "detachableFragments": [], "breakImpulse": 0.0, "debrisMaterial": "gold"}}, "material": "gold", "materialLayers": ["gold"], "deformations": [], "joints": [], "seams": [], "localFeatures": [{"id": "back-hilt", "kind": "detail", "description": "second sword hilt visible over the right shoulder"}], "surfaceDetail": {"macroRoughness": 0.0, "microRoughness": 0.0, "bumpAmplitude": 0.0, "normalPattern": "", "displacementPattern": "", "occlusionPattern": "", "edgeWearPattern": "", "notes": ""}, "evidenceRefs": ["full-object"], "details": [], "fidelityTier": "blockout", "colorMaterialRecipe": {"dominantAlbedo": "rgba(210, 165, 70, 1.0)", "secondaryAlbedo": "rgba(150, 110, 40, 1.0)", "materialClass": "metal", "materialClassConfidence": 0.75}};
  node_scabbard_26.add(mesh_scabbard_26);
  meshes["scabbard"] = mesh_scabbard_26;
  colliders["scabbard"] = {"type": "box", "offset": [0, 0, 0], "scale": [1, 1, 1], "isTrigger": false, "notes": "proxy"};
  destructionGroups["scabbard"] ??= [];
  destructionGroups["scabbard"].push(node_scabbard_26);

  // standProud: hold these components outside the surfaces they cover.
  if (meshes["hair-cap"] && nodes["head"]) {
    applyStandProud(
      meshes["hair-cap"].geometry,
      meshes["hair-cap"],
      nodes["head"],
      {"rings": [[-0.5, 0.0001, 0.0001, 0.0], [-0.416667, 0.276385, 0.276385, 0.0], [-0.333333, 0.372678, 0.372678, 0.0], [-0.25, 0.433013, 0.433013, 0.0], [-0.166667, 0.471405, 0.471405, 0.0], [-0.083333, 0.493007, 0.493007, 0.0], [0.0, 0.5, 0.5, 0.0], [0.083333, 0.493007, 0.493007, 0.0], [0.166667, 0.471405, 0.471405, 0.0], [0.25, 0.433013, 0.433013, 0.0], [0.333333, 0.372678, 0.372678, 0.0], [0.416667, 0.276385, 0.276385, 0.0], [0.5, 0.0001, 0.0001, 0.0]]},
      0.008,
      0.06,
    );
  }
  if (meshes["hair-fringe"] && nodes["head"]) {
    applyStandProud(
      meshes["hair-fringe"].geometry,
      meshes["hair-fringe"],
      nodes["head"],
      {"rings": [[-0.5, 0.0001, 0.0001, 0.0], [-0.416667, 0.276385, 0.276385, 0.0], [-0.333333, 0.372678, 0.372678, 0.0], [-0.25, 0.433013, 0.433013, 0.0], [-0.166667, 0.471405, 0.471405, 0.0], [-0.083333, 0.493007, 0.493007, 0.0], [0.0, 0.5, 0.5, 0.0], [0.083333, 0.493007, 0.493007, 0.0], [0.166667, 0.471405, 0.471405, 0.0], [0.25, 0.433013, 0.433013, 0.0], [0.333333, 0.372678, 0.372678, 0.0], [0.416667, 0.276385, 0.276385, 0.0], [0.5, 0.0001, 0.0001, 0.0]]},
      0.008,
      0.06,
    );
  }

  root.userData.sculptRuntime = { nodes, meshes, sockets, colliders, destructionGroups } satisfies ProceduralModelRuntime;
  root.userData.lookDevTargets = {"qualityPriority": "reference-fidelity", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": true, "targetThreshold": 0.7, "stopOnLowConfidence": true, "script": "forge/stage1_intake/extract_pbr_evidence.py", "acceptedLimitation": "single-image extraction is reference-derived inference, not exact photogrammetry"}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"]}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  root.userData.actionReadiness = {
    note: 'Use root.userData.sculptRuntime.nodes for transforms, sockets for attachments, colliders for physics proxies, and destructionGroups for breakable sets.',
  };
  return root;
}

export function createHeroAdventurerLookDevLights(
  mode: 'neutral' | 'grazing' | 'reference' = 'neutral',
): THREE.Group {
  const lights = new THREE.Group();
  lights.name = "Hero Adventurer look-dev lights";
  const hemi = new THREE.HemisphereLight(
    mode === 'reference' ? 0xfff0d6 : 0xf2f4ff,
    0x363b42,
    mode === 'grazing' ? 0.28 : mode === 'reference' ? 0.72 : 0.85,
  );
  lights.add(hemi);
  const key = new THREE.DirectionalLight(
    mode === 'reference' ? 0xffcf8a : 0xfff4e8,
    mode === 'grazing' ? 4.2 : mode === 'reference' ? 2.6 : 2.15,
  );
  if (mode === 'grazing') key.position.set(7.5, 1.1, 4.0);
  else if (mode === 'reference') key.position.set(-4.5, 7.5, 5.0);
  else key.position.set(-4.0, 6.0, 5.5);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.018;
  key.shadow.radius = 7;
  key.shadow.blurSamples = 24;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 30;
  key.shadow.camera.left = -2.6;
  key.shadow.camera.right = 2.6;
  key.shadow.camera.top = 2.6;
  key.shadow.camera.bottom = -2.6;
  key.shadow.camera.updateProjectionMatrix();
  lights.add(key);
  const fill = new THREE.DirectionalLight(0xa8c4ff, mode === 'grazing' ? 0.12 : 0.42);
  fill.position.set(4.0, 3.0, 3.5);
  lights.add(fill);
  const rim = new THREE.DirectionalLight(0xfff1c4, mode === 'grazing' ? 0.28 : 0.85);
  rim.position.set(0.5, 4.5, -6.0);
  lights.add(rim);
  lights.userData.reviewMode = mode;
  lights.userData.lightingFromPhoto = ["key light: warm directional sun, 3200 lux equivalent, from upper-left-front (matches inventory-panel spotlight)", "fill light: cool sky hemisphere (#9fc4ff over #5a7a4a ground bounce) at 0.45 intensity", "rim light: cool blue back-left rim to separate silhouette from the dark backdrop", "exposure 1.0 with ACESFilmic tone mapping; stylised saturation kept high", "contact shadow: soft ambient-occlusion blob under the object, shadow-map castShadow on main meshes"];
  lights.userData.lookDevTargets = {"qualityPriority": "reference-fidelity", "materialPass": {"albedoPaletteRequired": true, "roughnessVariationRequired": true, "normalOrBumpRequired": true, "localOverridesRequired": true, "minimumTextureResolution": 1024, "preferredTextureResolution": 2048, "independentMapChannels": ["albedo", "roughness", "height", "normal", "ambient-occlusion"], "requiredSurfaceFrequencyBands": ["macro", "meso", "micro"], "geometryReliefRequiredWhenSilhouetteAffected": true, "referencePbrExtraction": {"requiredWhenSourceImagePresent": true, "targetThreshold": 0.7, "stopOnLowConfidence": true, "script": "forge/stage1_intake/extract_pbr_evidence.py", "acceptedLimitation": "single-image extraction is reference-derived inference, not exact photogrammetry"}, "mustAvoid": ["single flat albedo per material", "uniform roughness", "albedo texture reused as roughness/height/normal/AO", "single-frequency random noise", "plastic-looking smooth bark, stone, cloth, foliage, or aged material", "local color/detail described only in prose without material masks", "claiming exact PBR recovery when confidence is below the target threshold"]}, "lightingPass": {"requiredTerms": ["key light", "fill light", "rim or environment light", "exposure", "tone mapping", "background", "contact shadow"], "mustAvoid": ["ambient-only lighting", "flat value range", "missing contact shadow", "reference lighting copied without separating material readability"]}, "screenshotReview": ["Compare albedo palette and local color zones.", "Compare roughness/normal/bump response under light.", "Compare cavity dirt, edge wear, stains, moss, scratches, or other local masks.", "Compare key/fill/rim structure, exposure, tone mapping, background, and contact shadows.", "Capture a neutral-light render to verify material readability without reference lighting.", "Capture a grazing-light close-up to expose flat normals, uniform roughness, tiling, and plastic highlights.", "Capture a reference-matched render from the same camera framing as the source."]};
  return lights;
}

// PBR materials (clearcoat/iridescence/transmission/anisotropy) need an environment
// map to visually behave as intended — call this once per renderer and assign the
// result to scene.environment before rendering. No external HDR asset required.
export function createHeroAdventurerEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  return texture;
}

// Plan 1.3 §3.2 — auto-framing by bounding box. The Divine Eye can only compare a
// render to the reference if the object is FRAMED consistently (an object framed
// differently scores as wrong even when its shape is right). This positions the camera
// deterministically from the object's bounding box so it fills the frame at a stable
// margin, and sets near/far to the object scale. Call after adding the model to the
// scene, and again on resize (after updating camera.aspect).
export function frameHeroAdventurerCamera(
  camera: THREE.PerspectiveCamera,
  object: THREE.Object3D,
  options: { margin?: number; azimuthDeg?: number; elevationDeg?: number } = {},
): void {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const margin = options.margin ?? 1.15;
  const maxDim = Math.max(size.x, size.y, size.z) * margin;
  const fov = (camera.fov * Math.PI) / 180;
  // distance so the largest object dimension fits vertically in the frame
  const distance = (maxDim / 2) / Math.tan(fov / 2);
  const az = ((options.azimuthDeg ?? 0) * Math.PI) / 180;
  const el = ((options.elevationDeg ?? 0) * Math.PI) / 180;
  const dir = new THREE.Vector3(
    Math.sin(az) * Math.cos(el),
    Math.sin(el),
    Math.cos(az) * Math.cos(el),
  );
  camera.position.copy(center).addScaledVector(dir, distance);
  camera.near = Math.max(0.01, distance - maxDim);
  camera.far = distance + maxDim * 2;
  camera.lookAt(center);
  camera.updateProjectionMatrix();
}

// Plan 1.3 §3.2c — PRESENTATION composer (DOF + bloom). CRITICAL (R-POSTFX): this is
// for the showcase/hero render ONLY. The Divine Eye's EVALUATION render MUST use a
// plain renderer with NO composer — bloom blows highlights and DOF blurs edges, which
// would corrupt the deterministic IoU/DCD/edge/blowout signals. Enable dof/bloom ONLY
// when the reference photo actually exhibits them (detect_reference_effects.py authorizes).
export function createHeroAdventurerPresentationComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  options: { dof?: boolean; bloom?: boolean; bloomStrength?: number; dofFocus?: number; dofAperture?: number } = {},
): EffectComposer {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (options.dof) {
    composer.addPass(new BokehPass(scene, camera, {
      focus: options.dofFocus ?? 10.0,
      aperture: options.dofAperture ?? 0.0002,
      maxblur: 0.01,
    }));
  }
  if (options.bloom) {
    const size = new THREE.Vector2();
    renderer.getSize(size);
    composer.addPass(new UnrealBloomPass(size, options.bloomStrength ?? 0.4, 0.4, 0.85));
  }
  return composer;
}

export function configureHeroAdventurerRenderer(renderer: THREE.WebGLRenderer): void {
  // Load-bearing for view-dependent finishes (anodized / Doppler): without ACES + sRGB
  // the environment reflection reads flat/washed instead of a believable metal response.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
}

export function createHeroAdventurerInspectControls(
  camera: THREE.Camera,
  domElement: HTMLElement,
): OrbitControls {
  // View-dependent finishes only read correctly once the user orbits — their color
  // comes from the environment reflection, not albedo, so free rotation matters here.
  const controls = new OrbitControls(camera, domElement);
  controls.enableDamping = true;
  controls.minDistance = 1.0;
  controls.maxDistance = 8.0;
  controls.autoRotate = false;
  return controls;
}
