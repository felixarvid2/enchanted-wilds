# assets-src: img2threejs sources for the hero assets

Each folder is one asset that went through the [img2threejs](../tools/img2threejs) forge pipeline:

| id | reference | emitted factory | hand-refined runtime model |
|---|---|---|---|
| `hero` | crop of `docs/reference/inventory_ui.png` | `src/assets/generated/hero.ts` | `src/assets/models/player.ts` (+ `rig.ts`) |
| `sword` | crop of the glowing sword in `inventory_ui.png` | `src/assets/generated/sword.ts` | `src/assets/models/weapons.ts` |
| `villager` | concept sketch (no villager exists in the art set) | `src/assets/generated/villager.ts` | `src/assets/models/npc.ts` |
| `treasure_chest` | concept sketch (no chest exists in the art set) | `src/assets/generated/treasure_chest.ts` | `src/assets/models/chest.ts` |

Per folder: `reference.png`, `pre-spec-assessment.json`, `object-sculpt-spec.json` (components, materials, pivots, sockets,
`gameIntegration`), `materials/` (per-material reference crops) + `pbr/` (reference-pixel PBR maps from
`extract_pbr_evidence.py`), `evidence/probe.json`; the hero also has `review/` (render + comparison sheets).

## Workflow (all outputs are generated at development time; nothing is generated at runtime)

```bash
python3 scripts/assets/make_references.py   # crop/sketch assets-src/*/reference.png
python3 scripts/assets/author_specs.py      # probe_image -> new_pre_spec_assessment -> new_sculpt_spec -> fill components/materials
                                            #   -> extract_pbr_evidence (per material) -> validate_sculpt_spec --strict-quality
npm run assets:generate                     # validate + generate_threejs_factory.py -> src/assets/generated/<id>.ts (fails on BLOCKED)
npm run assets:validate                     # reference + spec (normal & strict) + generated + hand-refined factory exist
```

Authoring data lives in `scripts/assets/assets_def.py` (what was observed in each reference). The generator only emits the
unlocked pass (`blockout`: macro components, neutral materials, sockets/pivots in `root.userData.sculptRuntime`); the game
uses the hand-refined factories, which follow the spec's hierarchy, pivots (hips, shoulders, lid hinge, handSocket) and palette.
Frame contract: forward +Z, so the character's LEFT is +X (enforced by the strict gate).
