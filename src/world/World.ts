import * as THREE from 'three';
import type { Engine } from '../core/Engine';
import { bus } from '../core/EventBus';
import { settings } from '../core/Settings';
import type { RegionId } from '../core/types';
import type { Interactable } from '../core/types';
import { mulberry32 } from '../core/noise';
import { state, hasFlag } from '../game/GameState';
import { setFlag } from '../game/Progression';
import type { VfxApi } from '../vfx/VfxApi';
import { Physics } from './Physics';
import { regionAt } from './Terrain';
import { buildTerrainMesh } from './TerrainMesh';
import { buildRegions, type BuiltRegion } from './regions';
import { Environment } from './Environment';
import { CHESTS, DOORS, LOCATIONS, NPCS, PICKUPS, SWITCHES } from './WorldData';
import { ChestEntity, DoorEntity, NpcEntity, PickupEntity, SwitchEntity, type WorldInteractable } from './Interactables';

/** Visibility distance per interactable kind (metres). */
const CULL_DIST: Record<string, number> = { npc: 90, chest: 70, pickup: 60, switch: 140, door: 260, shrine: 140, sign: 60, portal: 140 };

/** Owns static world content: physics, terrain, region scenery and interactive objects. */
export class World {
  readonly physics: Physics;
  readonly interactables: WorldInteractable[] = [];
  readonly npcs: NpcEntity[] = [];
  readonly env: Environment;
  private regions: BuiltRegion[] = [];
  currentRegion: RegionId | null = null;

  constructor(private engine: Engine, private vfx: VfxApi) {
    this.physics = new Physics();
    this.env = new Environment(engine);
  }

  /** Build all static content. Split from the constructor so loading can report progress. */
  async build(progress: (p: number, label: string) => void): Promise<void> {
    const scene = this.engine.scene;
    progress(0.2, 'Shaping the land…');
    await nextFrame();
    buildTerrainMesh(scene, this.physics, settings.quality);
    progress(0.4, 'Growing forests…');
    await nextFrame();
    try {
      this.regions = buildRegions({ scene, physics: this.physics, quality: settings.quality, rand: mulberry32(1337) });
    } catch (err) {
      console.error('[World] region build failed', err);
    }
    progress(0.7, 'Waking the villagers…');
    await nextFrame();
    for (const d of NPCS) {
      const npc = new NpcEntity(d, scene, this.physics);
      this.npcs.push(npc);
      this.interactables.push(npc);
    }
    for (const d of CHESTS) this.interactables.push(new ChestEntity(d, scene, this.physics, this.vfx));
    for (const d of SWITCHES) this.interactables.push(new SwitchEntity(d, scene, this.physics, this.vfx));
    for (const d of DOORS) this.interactables.push(new DoorEntity(d, scene, this.physics, this.vfx));
    for (const d of PICKUPS) this.interactables.push(new PickupEntity(d, scene, this.physics, this.vfx));
  }

  /** Nearest interactable with an available prompt within its range. */
  nearestInteractable(pos: THREE.Vector3): Interactable | null {
    let best: Interactable | null = null;
    let bestD = Infinity;
    for (const it of this.interactables) {
      if (it.kind === 'pickup') continue; // auto-collected
      const d = Math.hypot(it.position.x - pos.x, it.position.z - pos.z);
      if (d > it.range || Math.abs(it.position.y - pos.y) > 3) continue;
      if (d < bestD && it.prompt()) {
        bestD = d;
        best = it;
      }
    }
    return best;
  }

  update(time: number, dt: number, playerPos: THREE.Vector3): void {
    const reg = regionAt(playerPos.x, playerPos.z);
    if (reg !== this.currentRegion) {
      this.currentRegion = reg;
      bus.emit('region:entered', { region: reg });
    }
    // Location discovery + checkpoints
    for (const loc of LOCATIONS) {
      const d = Math.hypot(playerPos.x - loc.pos[0], playerPos.z - loc.pos[1]);
      if (d < loc.radius) {
        if (!hasFlag(`loc_${loc.id}`)) {
          setFlag(`loc_${loc.id}`);
          bus.emit('location:discovered', { locationId: loc.id });
          bus.emit('notify', { text: `Discovered: ${loc.name}`, kind: 'info' });
        }
        if (loc.checkpoint) {
          const cp = state.data.checkpoint;
          if (Math.hypot(cp[0] - loc.pos[0], cp[2] - loc.pos[1]) > 1) {
            state.data.checkpoint = [loc.pos[0], 0, loc.pos[1]];
          }
        }
      }
    }
    for (const it of this.interactables) {
      // Distance culling: hide far objects entirely (draw calls) and only let near ones cast shadows.
      const d = Math.hypot(it.position.x - playerPos.x, it.position.z - playerPos.z);
      const root = it instanceof PickupEntity ? it.model : it.model.root;
      const show = d < CULL_DIST[it.kind];
      if (!show) {
        root.visible = false;
        continue;
      }
      if (!(it instanceof PickupEntity)) root.visible = true;
      const shadows = d < 40;
      if (root.userData.__shadows !== shadows) {
        root.userData.__shadows = shadows;
        root.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            if (o.userData.__cast === undefined) o.userData.__cast = o.castShadow;
            o.castShadow = shadows && !!o.userData.__cast;
          }
        });
      }
      it.update(time, dt, playerPos);
    }
    for (const r of this.regions) r.update?.(time, dt, playerPos);
    this.env.update(reg, time, dt, playerPos);
  }
}

function nextFrame(): Promise<void> {
  return new Promise((r) => requestAnimationFrame(() => r()));
}
