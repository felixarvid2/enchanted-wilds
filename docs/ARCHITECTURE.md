# Architecture

The Enchanted Wilds is a browser game built with **Three.js + TypeScript + Vite**. No other runtime dependencies.

## Conventions

- 1 unit = 1 metre, Y up. World spans X/Z −420…420. X = east, −Z = north.
- Models: origin at the feet/ground contact, centred; **forward = +Z**, so `rotation.y = atan2(dx, dz)` faces a direction.
- All models are procedural factories (`createXxxModel()`), sharing geometries/materials through module-level caches.
  Repeated scenery uses `InstancedMesh` or merged geometry.
- Systems talk through the typed event bus (`src/core/EventBus.ts`) rather than importing each other.
- Everything persistent lives in `state.data` (`src/game/GameState.ts`) and is changed through `src/game/Progression.ts`.

## Layout

| Path | Responsibility |
|---|---|
| `src/core/` | Engine (renderer, scene, camera, sun), action-based `Input`, `EventBus`, `Settings`, noise/math helpers |
| `src/game/` | `Game` loop & mode state machine, `GameState` (save data), `SaveSystem` (versioned localStorage), `Progression` (xp, items, equipment, shop, abilities, flags) |
| `src/world/` | `Terrain` (analytic height/region/water functions), `Physics` (cached heightfield + static colliders + raycasts), `World`, `Interactables`, `WorldData` (all placed content), `regions/` (scenery), `props/`, `Environment` (sky/fog/light moods) |
| `src/player/` | `Player` controller (movement, combo/heavy/dodge, abilities, status effects), `CameraRig` |
| `src/combat/` | `Combat`: target registry, melee queries, enemy→player hits, pooled projectiles |
| `src/enemies/` | `EnemyManager`, data-driven enemy archetypes and bosses |
| `src/quests/` | `QuestDB` (main + side quests), `QuestSystem`, `Dialogue` |
| `src/items/` | `ItemDB`, shop stock, weapon upgrade costs |
| `src/ui/` | DOM/CSS interface: menus, HUD, panels, dialogue |
| `src/audio/` | Procedural WebAudio sound effects, ambience and music |
| `src/vfx/` | Pooled particle effects (`VfxApi`) |
| `src/assets/models/` | Character, item and prop model factories |
| `src/assets/generated/` | Factories emitted by the img2threejs pipeline (inputs for the hand-refined models) |
| `assets-src/` | img2threejs reference images + sculpt specs per asset |
| `tools/img2threejs/` | img2threejs (git submodule) |

## Game modes

`loading → menu → playing ⇄ paused | panel | dialogue → dead → playing … → victory`.
`Input.enabled` is true only in `playing`. `window.__game` exposes the running `Game` for debugging/tests.

## World layout

| Region | Centre | Notes |
|---|---|---|
| Emerald Forest | (0, 250) | Start (0, 330). Bramble Gate at (0, 128) opens after Thornmaw |
| Sunflower Plains | (0, 20) | Willowmere village hub (0, 20), flat radius ~35 |
| Crystal Valley | (270, −10) | Gate (140, −1). Rune pillars open the Crystal Seal (330, −10) → Colossus arena (358, −10) |
| Forgotten Swamp | (−270, −10) | Fog gate (−140, −1) needs the Sunlit Lantern. Beacons open the temple (−332, −10) → Mire Queen (−358, −10) |
| Enchanted Castle | (0, −270) | Plateau ~16 m. Gate (0, −150) needs both sigils. Throne hall door (0, −275) → Hollow King (0, −310) |

Progression: forest → village → valley (Crystal Sigil + Sunlit Lantern + Crystal Nova) → swamp (Mire Sigil) → castle → ending.
Crystal Nova also shatters a crystal barrier in the forest that hides a secret chest (revisit reward).
