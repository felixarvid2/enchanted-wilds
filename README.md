<div align="center">

# The Enchanted Wilds

**A colourful third-person fantasy action-adventure that runs in the browser.**

Explore five connected regions, fight goblins, wolves and crystal sprites, take on four multi-phase bosses<br>
and lift the Hollow King's curse from the castle in the north.

![Willowmere village in Sunflower Plains](docs/screenshots/village.png)

</div>

## Play

Requires Node.js 18 or newer.

```bash
npm install
npm run dev
```

Open the address Vite prints (usually http://localhost:5173) and click **New Game**.
Progress is saved automatically in the browser. **Continue** picks up where you left off.

`npm run build` creates a static production build in `dist/` that can be hosted anywhere (relative paths).

## Controls

| | |
|---|---|
| **W A S D** · **Mouse** | Move · look around |
| **Left click** | Sword combo (3 hits). Hold to charge a heavy strike |
| **Right click** / **1** | Arcane Bolt |
| **2 · 3 · 4** | Whirlwind · Crystal Nova · Healing Bloom (unlocked by bosses) |
| **Space** · **Shift** · **C** | Jump · sprint · dodge roll |
| **E** | Talk, open, activate |
| **Q** · **R** | Health / mana potion |
| **T** | Lock on to the nearest enemy |
| **I** · **J** · **M** · **Esc** | Inventory · quests · map · pause |

On touch devices an on-screen joystick and buttons are shown automatically.

## The world

| Region | |
|---|---|
| **The Emerald Forest** | Giant trees, glowing mushrooms and the first trials. Boss: *Thornmaw the Bramble Troll* |
| **Sunflower Plains** | The village of Willowmere: blacksmith, side quests, windmills and an old watchtower |
| **Crystal Valley** | Crystal formations, waterfalls and rune pillars. Boss: *the Prism Colossus* |
| **The Forgotten Swamp** | Walkways over poisonous water behind a cursed fog. Boss: *Morwen the Mire Queen* |
| **The Enchanted Castle** | Courtyards, moonlit gardens and the throne hall. Final boss: *Malgrath the Hollow King* |

<table>
<tr>
<td><img src="docs/screenshots/forest.png" alt="The Emerald Forest"></td>
<td><img src="docs/screenshots/valley.png" alt="Crystal Valley"></td>
</tr>
<tr>
<td><img src="docs/screenshots/swamp.png" alt="The Forgotten Swamp"></td>
<td><img src="docs/screenshots/castle.png" alt="The Enchanted Castle"></td>
</tr>
</table>

## Features

- **Combat:** light combo, charged heavy attack, dodge roll with invulnerability frames, four spells, lock-on, hit-stop and camera shake.
- **Enemies:**
  - Eight enemy types with their own behaviour, from goblins that rush and wolf packs that flank to sniping crystal sprites, slamming stone guardians, swamp lurkers and shield-bearing knights.
  - Every attack is telegraphed. Nothing deals damage on contact.
- **Four bosses** with arenas, health bars and two to three phases each.
- **Progression:** levels, equipment (weapons, armour, trinkets), weapon upgrades with materials, heart crystals, mana blooms and new abilities from each region.
- **Quests:** a main story in four chapters plus five side quests, dialogue, a quest log, a world map with discovered locations, and a minimap.
- **Fully procedural:**
  - All models are built in code. No model, texture or audio files.
  - Music, ambience and sound effects are synthesised with the Web Audio API.
- **Saving:** versioned saves in `localStorage`, with checkpoints in the village and at shrines.
- **Settings:** volumes, graphics quality (low/medium/high), mouse sensitivity and Y inversion.

<table>
<tr>
<td><img src="docs/screenshots/combat.png" alt="Combat"></td>
<td><img src="docs/screenshots/inventory.png" alt="Inventory"></td>
</tr>
</table>

## Technology

Three.js, TypeScript and Vite. `three` is the only runtime dependency. Collision uses its own lightweight system: a heightfield plus simple colliders.

The central characters and props were built with [img2threejs](https://github.com/img2threejs/img2threejs) (git submodule under `tools/img2threejs`). A reference image becomes a validated sculpt specification and a generated Three.js factory, which is then hand-refined with skeleton and animation. Sources and specifications live in `assets-src/`:

```bash
git submodule update --init      # fetch img2threejs
npm run assets:generate          # spec -> src/assets/generated/*.ts
npm run assets:validate          # check reference, spec and model for each asset
```

The project structure and code conventions are described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The original design brief is in [docs/DESIGN_BRIEF.md](docs/DESIGN_BRIEF.md).

## Credits

- Game, models, music and sound effects are made procedurally in code.
- 3D asset pipeline: [img2threejs](https://github.com/img2threejs/img2threejs) (Apache-2.0).
- Fonts: Cinzel and Nunito via Google Fonts (SIL Open Font License).
