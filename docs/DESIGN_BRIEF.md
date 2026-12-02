# THE ENCHANTED WILDS
## Full game implementation prompt for Claude Code / Codex

> **Instruction:** Build the actual game in the current repository. Do not stop at a concept document, mock-up, or prototype. Make sensible implementation decisions autonomously, run the project, test it, and fix problems as you go.

## Visual direction and references

The game is a colourful, stylised 3D fantasy action-adventure. Aim for a cohesive, polished indie-game look: saturated but harmonious colours, expressive silhouettes, lush environments, magical lighting, readable combat effects, and charming details. The world should feel inviting and adventurous, with occasional mysterious or dangerous areas.

**Do not use science-fiction themes.** No spaceships, futuristic guns, robots, cyberpunk, or sci-fi machinery. Use fantasy materials and motifs: wood, stone, iron, leather, crystals, plants, runes, old ruins, lanterns, and magic.

The images below are visual direction, not assets to copy literally. Use them to understand the intended palette, atmosphere, composition, gameplay readability, and interface style. Create original game assets that fit one consistent art direction.

### Overall world and art direction

![World overview and overall visual direction](world_overview.png)

### Gameplay and combat readability

![Third-person combat in a colourful forest arena](combat_gameplay.png)

### Environments

| Enchanted forest | Crystal valley |
|---|---|
| ![Enchanted forest](enchanted_forest.png) | ![Crystal valley](crystal_valley.png) |

| Sunflower plains | Forgotten swamp |
|---|---|
| ![Sunflower plains](sunflower_plains.png) | ![Forgotten swamp](forgotten_swamp.png) |

| Enchanted castle | Boss encounter |
|---|---|
| ![Enchanted castle](enchanted_castle.png) | ![Boss encounter](boss_encounter.png) |

### Interface direction

| Inventory | World map and quests |
|---|---|
| ![Inventory UI](inventory_ui.png) | ![Map and quest UI](world_map_quest_ui.png) |

---

# 1. Your role and objective

Act as an autonomous senior game developer, gameplay engineer, technical artist, and game designer. Create a complete, playable 3D game called **The Enchanted Wilds**.

The game is a third-person fantasy action-adventure. The player explores a connected magical world, fights creatures, discovers secrets, completes quests, collects treasure, improves equipment and abilities, and ultimately confronts a major threat.

The finished result must be a real game with working systems, not a collection of static scenes. Prioritise a polished, complete core experience over a huge world full of unfinished features.

# 2. Required repository and technology

Main 3D asset-generation project:

https://github.com/img2threejs/img2threejs

Inspect the repository, documentation, examples, source code, and current feature status before integrating it. Use its actual supported workflow to generate procedural Three.js assets from image references wherever practical.

Suggested game stack:

- Three.js for rendering and 3D scene management.
- TypeScript for game code.
- Vite for development and production builds.
- img2threejs for procedural 3D asset generation.
- Rapier for physics and collision handling, if suitable.
- HTML/CSS for menus and interface overlays.

Keep the project browser-playable and structure it so that Android touch controls can be added. Do not add a framework or dependency without a clear reason.

**Important:** Do not claim that img2threejs supports a feature unless you verify it in the repository. Treat roadmap items as future work, not implemented functionality. If a desired asset cannot be produced through img2threejs, create a considered alternative using Three.js geometry, materials, textures, or another practical asset workflow. Do not block game development on one generation feature.

# 3. Game world

Build a cohesive fantasy world with several visually distinct regions. Connect them through paths, gates, bridges, portals, or other in-world transitions. The world should feel like one place rather than a set of unrelated test levels.

## Region A: The Emerald Forest

A lush starting region with huge trees, winding paths, streams, flowers, glowing mushrooms, old stone structures, small clearings, and friendly wildlife. Teach the player movement, interaction, combat, and exploration here.

## Region B: Crystal Valley

A colourful valley filled with blue, violet, and pink crystal formations, waterfalls, caves, ancient ruins, and magical hazards. Introduce enemies with ranged attacks and environmental puzzles.

## Region C: Sunflower Plains

Golden fields, rolling hills, farms, windmills, a small village, abandoned watchtowers, and hidden treasure. Include NPCs, side quests, and a safe hub where the player can prepare for expeditions.

## Region D: The Forgotten Swamp

A mysterious but visually rich wetland with twisted trees, luminous plants, wooden walkways, deep water, ruins, and dangerous creatures. Use a darker palette while retaining strong colour accents and visual clarity.

## Region E: The Enchanted Castle

A memorable late-game area with grand halls, courtyards, gardens, magical architecture, challenging enemies, and the final boss. Give this region a strong visual identity and a satisfying conclusion.

Build a sensible progression path between regions. The player should have clear goals and reasons to revisit earlier areas when new abilities or keys become available.

# 4. Player and controls

Implement a third-person player character with:

- Responsive walking and running.
- Jumping and falling.
- Camera-relative movement and mouse-controlled camera.
- Camera collision or obstruction handling where practical.
- Dodge roll or dash with a cooldown.
- Basic melee attack and a combo or charged attack.
- A magical ranged attack that consumes mana.
- Health, mana, damage feedback, and death/respawn handling.
- Interaction with NPCs, chests, doors, switches, and quest objects.

Use keyboard and mouse as the primary controls. Design the input layer so touch controls can be added without rewriting gameplay. Include a short control guide in the game.

# 5. Combat and enemies

Combat should be readable, responsive, and satisfying. Give attacks clear anticipation, impact feedback, recovery, and cooldowns. Avoid enemies that simply walk into the player and deal contact damage.

Implement several enemy archetypes, for example:

- Small forest goblins that rush and swing weapons.
- Mushroom creatures that hop, split, or release spores.
- Flying insects that circle and dive.
- Stone guardians with slow, heavy attacks.
- Swamp creatures that use area attacks or poison-like effects.
- Enchanted wolves that flank and lunge.

Each enemy needs a distinct appearance, movement style, attack behaviour, health, damage, hit reaction, and defeat behaviour. Use a reusable enemy architecture driven by data/configuration where sensible.

Implement at least three boss encounters. Each boss should have a unique model or silhouette, a health bar, multiple attacks, and at least two recognisable phases or behaviour changes. Bosses must be beatable and properly integrated into progression.

# 6. Progression and game loop

Create a satisfying loop:

1. Explore an area and discover points of interest.
2. Fight enemies, solve simple environmental challenges, and complete objectives.
3. Collect coins, materials, equipment, and quest items.
4. Return to a village or safe location to upgrade and prepare.
5. Unlock a new route, ability, or region.
6. Face stronger enemies and bosses.

Implement:

- Experience and player levels.
- Health and mana upgrades.
- A small set of unlockable abilities.
- Weapons and equipment with meaningful differences.
- Collectible treasure and crafting or upgrade materials.
- Main quests and optional side quests.
- Region unlocks and boss rewards.
- Save/load support using browser storage, with versioned save data and safe defaults.

Do not create a complex crafting system unless it adds meaningful gameplay. Keep the first version focused and complete.

# 7. Items, inventory, and interaction

Create a functional inventory with item icons, names, descriptions, categories, and quantities. Include a small set of weapons, consumables, quest items, and upgrade materials.

Implement usable health and mana consumables. Chests should open, provide rewards, and remember that they have been looted. NPCs should support dialogue and quest interactions. Doors, switches, and pickups must have visible feedback and functional outcomes.

# 8. Quests and world navigation

Implement a main quest with a clear beginning, middle, and ending. Add several optional side quests that introduce the world and reward exploration.

Include:

- Quest log with active and completed quests.
- Clear objective text.
- World map or region map with discovered locations.
- Basic objective markers where useful, without cluttering the screen.
- Notifications when objectives update or rewards are received.

Make sure every displayed quest objective can actually be completed.

# 9. Art and asset pipeline

Use img2threejs as a meaningful part of the production pipeline. Investigate how to generate and integrate:

- The player character and NPCs.
- Enemy and boss models.
- Weapons, shields, and equipment.
- Trees, plants, mushrooms, rocks, and crystals.
- Buildings, ruins, bridges, and props.
- Chests, switches, shrines, and magical objects.

Organise generated assets in a predictable asset directory. Keep source prompts or reference images alongside generated assets where practical. Add a repeatable workflow or scripts for importing and validating generated assets.

Do not generate assets at runtime. Generate them during development, review the results, optimise them, and load the approved versions as game assets.

Maintain consistent scale, orientation, origin/pivot conventions, materials, and naming. Use separate components only where they are needed for animation, interaction, or destruction. Add appropriate collision shapes rather than relying on expensive mesh collisions for everything.

Avoid using primitive placeholder geometry as final art. Primitive geometry is acceptable during early prototyping, but replace important visible objects before declaring the game complete.

# 10. Visual quality and effects

The game must be colourful and visually coherent. Use:

- Rich, varied colours with deliberate colour harmony.
- Attractive daylight, sunset, and region-specific lighting.
- Soft shadows where performance allows.
- Atmospheric fog and sky treatment.
- Waterfalls, streams, and stylised water.
- Animated foliage and environmental movement.
- Magical particles, spell trails, impact effects, and glowing runes.
- Distinct silhouettes for enemies and interactable objects.
- Clear visual contrast between hazards, loot, and scenery.

Use bloom sparingly and only if it improves the art direction. Do not rely on post-processing to compensate for weak assets or lighting. Keep combat effects readable and avoid excessive screen clutter.

# 11. User interface

Create a polished fantasy-themed interface that matches the world. It should include:

- Main menu with New Game, Continue, Settings, and Credits.
- Pause menu and resume flow.
- Health and mana display.
- Ability slots and cooldown feedback.
- Inventory and equipment screens.
- Quest log.
- Map.
- Dialogue boxes.
- Boss health bars.
- Item pickup and quest notifications.
- Settings for sound, music, and graphics quality where practical.

Use consistent typography, iconography, spacing, and colours. The interface must be readable at common desktop resolutions and adaptable to smaller screens. Every visible button must work.

# 12. Audio

Create an audio manager and integrate suitable original or appropriately licensed audio. Include ambient sounds, footsteps, attacks, impacts, magic, enemies, interface feedback, and background music. If external audio files are not available, use simple procedural sound effects where practical. Do not leave broken audio references in the project.

# 13. Performance and engineering quality

- Use TypeScript types and modular systems.
- Separate rendering, input, player, enemies, combat, quests, inventory, UI, audio, and save systems.
- Use object pooling for frequent projectiles and effects where useful.
- Use instancing for repeated foliage and props where appropriate.
- Dispose of unused geometries, materials, and textures.
- Keep collision geometry simple.
- Avoid unnecessary per-frame allocations.
- Use sensible texture sizes and model complexity.
- Provide loading feedback and handle asset failures gracefully.
- Ensure the game can be built for production.
- Keep code understandable and maintainable.

Aim for stable performance on ordinary gaming laptops. Provide a lower-quality graphics option if needed.

# 14. Development workflow

Work autonomously and implement the game in stages. Do not stop after writing a plan.

1. Inspect the existing repository and the img2threejs project.
2. Set up or adapt the game project and verify that it runs.
3. Implement player movement, camera, collisions, and interaction.
4. Build a polished first playable slice in the Emerald Forest.
5. Implement one complete enemy archetype and a working combat loop.
6. Add pickups, a chest, one NPC, and one quest that can be completed.
7. Add inventory, progression, save/load, and UI.
8. Add a boss encounter and a clear end to the first playable slice.
9. Expand the world with the remaining regions and content.
10. Add audio, visual effects, settings, and polish.
11. Test the production build and fix runtime errors and broken flows.

After each stage, run the game and verify the actual behaviour. Do not merely assume that code works because it compiles.

If the full scope is too large for one pass, finish a coherent and polished vertical slice first, then continue expanding it. Never represent unfinished systems as complete.

# 15. Definition of done

The game is considered complete only when:

- It starts from the main menu and can be played from beginning to ending.
- Player movement, camera, combat, and interaction work.
- Multiple enemy types behave distinctly.
- At least three boss encounters are implemented and beatable.
- The regions are connected through working progression.
- Main and side quests can be completed.
- Inventory, items, equipment, and upgrades work.
- Save and continue work.
- The map and quest log reflect actual game state.
- Audio and visual feedback are integrated.
- All important UI controls work.
- The production build succeeds.
- There are no critical runtime errors or softlocks in the main progression.

## Final instruction

Start by inspecting the repository and the img2threejs capabilities. Then begin implementing the actual game immediately. Make creative decisions where details are unspecified. Keep the art direction colourful, magical, and consistent. Build a complete, playable experience rather than a technical demonstration.
