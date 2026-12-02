import * as THREE from 'three';
import type { Physics } from '../Physics';
import { REGIONS } from '../../core/types';
import type { Quality } from '../../core/Settings';
import { BOSSES, CHESTS, DOORS, NPCS, PICKUPS, SPAWNS, SWITCHES } from '../WorldData';
import { Culler, pxU, qualityDensity, timeU, type Ctx } from './common';
import { addBlocker, clearBlockers } from './layout';
import { buildForest } from './forest';
import { buildPlains } from './plains';
import { buildValley } from './valley';
import { buildSwamp } from './swamp';
import { buildCastle } from './castle';

export interface RegionBuildContext {
  scene: THREE.Scene;
  physics: Physics;
  quality: Quality;
  /** Deterministic RNG (0..1). */
  rand: () => number;
}

/** A built region: optional per-frame update (animated water, foliage wind, particles). */
export interface BuiltRegion {
  update?(time: number, dt: number, playerPos: THREE.Vector3): void;
}

/** Keep solid scenery away from everything the gameplay layer places. */
function registerWorldBlockers(): void {
  clearBlockers();
  for (const n of NPCS) addBlocker(n.pos[0], n.pos[1], 3);
  for (const c of CHESTS) addBlocker(c.pos[0], c.pos[1], 3);
  for (const s of SWITCHES) addBlocker(s.pos[0], s.pos[1], 3.5);
  for (const p of PICKUPS) addBlocker(p.pos[0], p.pos[1], 1.8);
  for (const d of DOORS) addBlocker(d.pos[0], d.pos[1], d.width * 0.5 + 2.5);
  for (const b of BOSSES) addBlocker(b.arena[0], b.arena[1], b.arenaRadius + 1);
  for (const s of SPAWNS) addBlocker(s.pos[0], s.pos[1], s.radius + 2.5);
}

export function buildRegions(rc: RegionBuildContext): BuiltRegion[] {
  registerWorldBlockers();
  const out: BuiltRegion[] = [];
  const builders: [string, (ctx: Ctx) => void][] = [
    ['forest', buildForest],
    ['plains', buildPlains],
    ['valley', buildValley],
    ['swamp', buildSwamp],
    ['castle', buildCastle],
  ];
  const culler = new Culler();
  const groups: { g: THREE.Group; cx: number; cz: number; r: number }[] = [];
  const updaters: Ctx['updaters'] = [];
  for (const [name, fn] of builders) {
    const group = new THREE.Group();
    group.name = `region_${name}`;
    const ctx: Ctx = { scene: rc.scene, physics: rc.physics, quality: rc.quality, rand: rc.rand, group, culler, density: qualityDensity(rc.quality), updaters };
    try {
      fn(ctx);
    } catch (err) {
      console.error(`[regions] ${name} failed`, err);
    }
    rc.scene.add(group);
    const reg = REGIONS[name as keyof typeof REGIONS];
    groups.push({ g: group, cx: reg.center[0], cz: reg.center[1], r: reg.radius + (name === 'castle' ? 200 : 130) });
  }
  let first = true;
  out.push({
    update(time, dt, playerPos) {
      timeU.value = time;
      pxU.value = (window.innerHeight * Math.min(window.devicePixelRatio || 1, rc.quality === 'low' ? 1 : rc.quality === 'medium' ? 1.5 : 2)) / (2 * Math.tan((60 * Math.PI) / 360));
      for (const o of groups) o.g.visible = Math.hypot(playerPos.x - o.cx, playerPos.z - o.cz) < o.r;
      culler.update(dt, playerPos, first);
      first = false;
      for (const u of updaters) u(time, dt, playerPos);
    },
  });
  return out;
}
