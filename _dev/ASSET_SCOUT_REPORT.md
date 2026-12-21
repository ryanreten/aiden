# ASSET SCOUT REPORT: Aiden's Birthday Royale (round 5, resumed run)

Written 2026-12-06. Work folder: `C:\Users\thisi\.claude\jobs\9fc45d8a\tmp\assets\` (no project file was edited). Scripts used: `..\scout\scan.mjs` (glTF statistics), `..\scout\rend.mjs` (CPU flat-shaded preview), `..\scout\build.mjs` (staging), `..\scout\tex.ps1` (texture resize). Preview sheets: `staging\previews\s1..s4.png`. Machine-readable manifest of the integration list: `..\scout\manifest.json`.

## 0. Verdict in six lines

1. **Best WORLD pack: Kenney Survival Kit (CC0) with the Kenney Nature Kit as its natural extension** (same author, same shape language, one palette method, every model under 760 tris). Use KayKit Medieval Hexagon only as an accent set (windmill, market hall, well, flags), 5 to 6 pieces.
2. **Best TEXTURE source: ambientCG** (8 materials, CC0), but only as luminance detail at 256 px (they are photographic scans and break ART_DIRECTION principle 3 if used raw). Best three: Plaster003, Ground093C, Planks037A.
3. **Best temporary STAND-IN characters: KayKit Adventurers** (the only character pack we hold): 5 rigged GLBs, 5.7k to 7.0k tris, 41 joints, 76 clips. Four are already in `public/models/`; the only new one is `Rogue_Hooded.glb`.
4. **No house in any pack fits our 7 to 8 m wide, 3.2 m tall flat-roof house with a roof deck.** Keep the procedural houses; use pack models for dressing, cover, set pieces and rocks. The packs are not a house-replacement source.
5. All 824 models parse cleanly; the only glTF extensions used are `KHR_texture_transform` and `KHR_materials_unlit`, both built into the stock GLTFLoader. No Draco, meshopt or KTX2 anywhere. No unclear licence: everything is CC0.
6. No extra download was made (166.2 MB of the 400 MB cap used; staging adds about 4 MB).

## 1. Style target (what I ranked against)

The user's sheets (`contact\sheet.jpg`, `processed.jpg`): chunky toy-like heroes with big heads and glossy hand-painted cloth, candy colours (teal, coral, purple, sunny yellow), pastel-saturated toy blasters, a wooden lattice windmill on a sandstone base, a party bus, striped hot-air balloons, wooden chests with teal metal. Every pack below is flatter and less glossy than that; the plan is to recolour to the palette, render with our toon ramp, and bake AO, so ranking is by shape language (chunky, bevelled, rounded), recolourability and triangle budget, not by native colours.

## 2. Ranked shortlist (packs)

Style fit = closeness of shape language to the user's sheets (1 to 5). Use = value for our eight tile kinds (1 to 5). Tris = per model.

| Rank | Pack | Licence / author | Style fit | Use | Tris (median / max) | Verdict |
|---|---|---|---|---|---|---|
| 1 | Kenney Survival Kit 2.0 (80 GLB) | CC0, Kenney | 4 | 4 | 124 / 758 | WORLD primary: crates, barrels, fences, tents, signs, lean-to structures, metal panels, sandy rocks, planks. One 512 px palette (`Models/GLB format/Textures/colormap.png`, indexed PNG) plus an alternate `Models/Textures/variation-a.png`: recolour = edit one image. |
| 2 | Kenney Nature Kit 2.1 (329 GLB) | CC0, Kenney | 3 | 4 | 76 / 720 | WORLD secondary: cacti, rock spires, boulders, 80 cliff pieces (mesa and canyon modules), palms, fences, obelisk. Flat colours, no textures, `KHR_materials_unlit`: replace materials, trivial to recolour. |
| 3 | Kenney Car Kit 3.1 (50 GLB) | CC0, Kenney | 4 | 3 | 1,952 / 3,124 | Vehicles for yard and market (pickup, van, delivery, tractor). 24 of 50 models are slightly over the 2,000 prop budget: allow 1 to 2 per tile. |
| 4 | KayKit Medieval Hexagon 1.0 (221 glTF) | CC0, Kay Lousberg | 4 | 3 | 288 / 5,659 | ACCENT set pieces. Rounded, gradient-palette, warm, with red/blue/green/yellow variants (matches our building palette). Medieval theme and miniature scale (1 to 2 m cells). Reject the ~150 hex tile, river, coast and water pieces. |
| 5 | Kay Lousberg and Isa Lousberg picks (Poly Pizza, 7 GLB) | CC0 | 4 | 3 | 436 / 1,496 | Cheap and metric-scale: two dead trees (216 and 256 tris), stone arch (436), two cacti (224 and 504). Skip the skull-and-lantern tree. |
| 6 | Kenney Blaster Kit 2.1 (40 GLB) | CC0, Kenney | 4 | 2 | 380 / 882 | Toy blasters in purple, yellow, grey: closest match to the user's weapon sheet, but the game already has its own gun art. Keep `crate-medium` (supply crate with open, close, open-close clips) and one blaster as stand-ins. |
| 7 | KayKit City Builder Bits 1.0 (41 glTF) | CC0, Kay Lousberg | 3 | 2 | 586 / 1,885 | Urban theme (taxis, traffic lights, roads, shopfronts), 2 m cells, buildings 1.65 to 3.05 m tall at 2 m wide: wrong proportions. Keep only `watertower` (146 tris) and `streetlight`. |
| 8 | Quaternius props via Poly Pizza (24 GLB) | CC0, Quaternius | 2.5 | 2.5 | 1,397 / 15,464 | Mixed sources and muted semi-realistic palettes; 10 of 24 over 2,000 tris, two over 8,000. Keep 4: Water_Tank, Windmill_jpHoi (wooden, closest to the user's windmill), Container_Red, Container_Small. |
| 9 | KayKit Adventurers 1.0 (5 GLB + 27 props) | CC0, Kay Lousberg | 3.5 (characters) | stand-in | 52 / 6,952 | Stand-in heroes only (section 4c). Weapons/props are medieval: not used. |
| 10 | ambientCG x8 (1K JPG) | CC0, ambientCG | 1 raw, 3 processed | 5 (detail only) | n/a | Texture source (section 4b). |

## 3. The four named picks

### (a) Single best WORLD pack: Kenney Survival Kit (+ Nature Kit)
Why: smallest and cleanest geometry (max 758 tris, so the whole kit fits any budget), one shared palette image so recolour is a single edit, chunky bevelled shapes closest to "toy props" without a medieval or urban theme, covers the battle-royale cover vocabulary (crates, barrels, fences, tents, scaffolding, panels, signs, rocks) and its Nature Kit sibling supplies cacti, mesa and canyon modules, rock spires and palms in the same hand. The chest and crate have open/close clips.
Caveat: native scale is miniature (fence panel 0.5 m, tree 1.7 m, crate 0.25 m) and every default colour is off palette (teal grass, orange dirt); both are one-line fixes at load (uniform scale table in the integration list, material or palette recolour).

### (b) Best TEXTURE source: ambientCG
Only source of tiling detail maps. All 1024 px (Bricks084 is 1024x512), seamless, with Color, NormalGL/DX, Roughness, Displacement (+AO, Metalness or Opacity on some). They are photoreal scans, so: convert to luminance, normalise to mid-grey with low contrast, blur 1 to 2 px at 256 px, then multiply by the palette colour in the shader. Do not use Roughness, Displacement or Metalness (toon pipeline). Staged resized copies are in `staging\textures\`.

| Material | Native size | Avg colour | Luminance range | Use |
|---|---|---|---|---|
| Plaster003 | 1024x1024 | #dbd8d5 | 209-251 | plaster walls (near white: tints to cream, coral, sky, yellow, olive cleanly). BEST |
| Ground093C | 1024x1024 | #d0bc96 | 180-219 | sand ground and dunes (already warm tan; keep contrast very low) |
| Planks037A | 1024x1024 | #513f2f | 50-91 | wood: decks, stalls, fences, crates (lift to mid-grey first) |
| Rock061 | 1024x1024 | #5e514b | 75-102 | mesa and canyon strata (normalise, tint coral-orange) |
| RoofingTiles013A | 1024x1024 | #323136 | 37-61 | roof detail (very dark; normalise, tint terracotta or teal); Opacity map not needed |
| MetalPlates013 | 1024x1024 | #5d5552 | 66-109 | containers, hatches, tank (tint cool teal-grey) |
| Ground109 | 1024x1024 | #807156 | 96-139 | dirt streets (our street colour is 0xc79b5e: brighten about 40 percent) |
| Bricks084 | 1024x512 (2:1) | #b2a985 | 156-198 | optional market plinths and low walls; low priority; staged at true 2:1 (256x128, 512x256) |

Also useful as colour sources (not detail): the Kenney `colormap.png` (512) and the KayKit gradient atlas (`hexagons_medieval.png` / `citybits_texture.png`, 1024x1024, 32 vertical-gradient swatches, 15 KB). Gradients are what give KayKit its painterly feel.

### (c) Best temporary STAND-IN characters: KayKit Adventurers
Only character pack downloaded, and the clear choice: stock-loader friendly, 5 skinned meshes, 5,683 to 6,952 tris (within the 12,000 hero cap), 41 joints, 76 clips (Idle, Walking_A/B/C, Running_A/B, Running_Strafe_Left/Right, Jump_Start/Idle/Land/Full, 1H and 2H Ranged_Aiming/Shoot/Reload, Death_A/B, Hit_A/B, Cheer, Throw, PickUp, Interact, Dodge_*, Block, Spellcast_*, Sit, Lie, T-Pose, Unarmed_*), one 1024 px palette texture each, 3.5 MB per GLB. They are the game's round-1 characters (Knight, Barbarian, Mage, Rogue already ship in `public/models/`, unmodified, credited in `public/models/CREDITS.md`); `Rogue_Hooded.glb` is the only new body. Proportions: head about one third of height (our rule is about one quarter), all weapons, hats, capes and shields are separate nodes inside the same GLB (hide the ones not wanted), medieval costumes. Recolour via the per-character palette PNG.

### (d) REJECT (and why)
| Item | Reason |
|---|---|
| Quaternius `Dead_Trees` (15,464 tris, 2.7 MB, 29.7 m wide) and `Dead_Tree` (5,702 tris, 2.5 MB, 12.8 m tall, two 1024 textures) | far over prop budget and weight; replaced by Kay's dead trees (216 and 256 tris) |
| Quaternius `Sack_Trench` (7,168) and `Sack_Trench_Small` (3,584) | 3.5x and 1.8x over prop budget; the start tile already has procedural sandbags |
| Quaternius `Truck` (7,474), `Pickup_Truck` (6,432), `Chest` (3,190), `Mill` (8,126), `Tower_Windmill` (7,827) | over budget and semi-realistic or medieval-timber look; Kenney vehicles are 2,000 to 2,800; the game has original chests |
| Quaternius `Town_Sign` (highway gantry, 5.98x5.35 m, 1,397 tris), `Dumpster`, `Bag`, `Rocks`, the three Quaternius cacti (one is a potted houseplant) | wrong theme, tiny, or duplicated by better Kenney/Isa assets |
| `Tree_Dead_Large_Deco` (skull and lantern) | skull motif, 1,496 tris; family-friendly rule |
| KayKit Hexagon `hex_*`, river, coast, waterlily, waterplant pieces (about 150) | hex terrain and water contradict our square tiles and water-free cloud-sea world |
| KayKit City Builder Bits buildings, roads, cars, traffic lights | wrong proportions for our 3.2 m houses, modern city theme, 0.4 m native cars |
| KayKit Adventurers weapons and props (27) | medieval swords, crossbows and shields clash with the blaster theme |
| Nature Kit ground_river*, bridge_*, lily, crops, mushrooms | no water in the world; farm dressing optional only |
| ambientCG raw maps as materials | photoreal PBR: violates "painterly, not photoreal" unless processed (section 3b) |
| All `.blend`, `.usdc`, `.mtlx`, `.tres`, `.fbx`, `.obj`, `.dae`, `.stl`, `.url`, `.html` files | duplicates or non-runtime; never opened or executed |

## 4. Vetting results (all measured by script, not by eye)

- 824 models parsed (221 hex, 329 nature, 80 survival, 50 car, 40 blaster, 41 city, 32 adventurers, 24 + 5 + 2 Poly Pizza), 0 parse errors, extensionsRequired empty everywhere, extensionsUsed only `KHR_texture_transform` (Kenney survival, car, blaster) and `KHR_materials_unlit` (Kenney nature). Both are supported by the stock GLTFLoader.
- Skinned: only the 5 KayKit characters. Animated (clips, no skin): Kenney survival `chest` (open, close, open-close), Kenney blaster `crate-small/medium/wide` (open, close, open-close). Everything else static. Separate nodes you can rotate in code: Kenney vehicle wheels (`wheel-front-left/right`, `wheel-back-left/right`) and the KayKit hex windmill fan (`building_windmill_top_fan_*`, child of `building_windmill_top_*`). Quaternius `Windmill_jpHoi` is ONE mesh with 4 primitives (blades not separable without splitting it). Kenney `kart-oobi` has a `character` (driver) node.
- Triangles (per model, min / median / max): survival 28/124/758; nature 2/76/720; car 28/1,952/3,124 (24 models over 2,000); blaster 12/380/882; hex 16/288/5,659 (45 over 2,000, none over 8,000); city 18/586/1,885; adventurers (incl. 27 props) 52/310/6,952; Quaternius 84/1,397/15,464 (10 over 2,000, 2 over 8,000); Kay and Isa picks 216 to 1,496.
- Textures: Kenney survival, car, blaster = one external 512x512 `Textures/colormap.png` each (survival is an indexed PNG); nature = none (material colours only); KayKit = one 1024x1024 gradient PNG (copy shipped in every folder; external); KayKit characters = 1024x1024 embedded; Poly Pizza = 512 or 1024 embedded where present, else flat colours.
- Vertex colours: only Quaternius Dead_Tree. No pack has baked AO: use the game's AO bake.

## 5. Scale and proportion findings (house question answered)

| Question | Answer |
|---|---|
| Is a house roughly 8x3x7 m? | No. KayKit City `building_A` is 2 x 1.65 x 2 (x3.75 gives 7.5 x 6.2 x 7.5: twice our wall height, and our collision boxes are 3.2 m plus 0.5 m parapet). KayKit hex `building_home_A` is 0.79 x 0.93 x 0.85 (pitched roof; x9 gives 7.1 x 8.4 x 7.6). Nothing has a flat roof deck with stairs. Keep procedural houses. |
| Tree 4 to 6 m? | Nature `tree_default` 1.71 m: x3.5 gives 6.0 m. Palm 1.36 m: x4 gives 5.4 m. Kay dead trees are already metric: 4.2 and 5.1 m. |
| Cactus 2.3 m (game rule `2.3*s`)? | Nature `cactus_tall` 0.75 m x3 gives 2.25 m. Isa cactus x3.5 gives 2.2 m. |
| Arch (lintel at y 5 to 6.2 m)? | Kay `Arch` is 4.22 x 4.41 x 0.77 m native; x1.4 gives 5.9 x 6.2 x 1.1 m. |
| Windmill? | Quaternius `Windmill_jpHoi` x6 gives 8.1 x 11.5 x 4.0 m (wooden, flat colours); KayKit hex `windmill` x6 gives 6.8 x 8.8 x 4.9 m (stone base, fan node, 4 colours). |
| Vehicles? | Kenney car kit x1.7: pickup 2.55 x 2.2 x 5.0 m. |

Everything except Poly Pizza and Quaternius containers is miniature and needs a per-model uniform scale. Never use non-uniform scale (windows and wheels distort). All server collision stays authoritative: each model must be fitted inside the contract box of the prop it replaces (ARENA_NOTES: props are drawn inside their boxes and `s` is ignored for them).

## 6. Mapping to arena tile kinds

| Tile kind | Models (basenames from the list below) |
|---|---|
| town | fence, fence-doorway, signpost, metal-panel, box, van, streetlight, well_blue, windmill_red (15 percent of towns) |
| plaza | watertower (KayKit city) or Water_Tank, well_blue, statue_obelisk, rock-flat, tree_palmTall, Arch, signpost, streetlight |
| mesa | cliff_block_rock, cliff_blockSlope_rock, cliff_steps_rock, rock_tallA/H, rock_largeD, rock-sand-b, Dead_tree_k80N/68VK, cacti (the game derives the red formation from un-owned solid boxes: cliff modules can dress them) |
| grove | tree_oak, tree_palmTall, rock_largeD, fence_simple, tent, Windmill (40 percent) |
| yard | Container_Red/Small, truck, tractor, delivery, barrel, box, box-large, fence, windmill (60 percent), Water_Tank, wheelbarrow, structure-roof, cacti |
| canyon | rock-sand-b, rock_tallA/H, rock_largeD, cliff modules, dead trees, cacti, signpost, metal-panel |
| market | market_yellow, delivery, van, barrel, box-large, wheelbarrow, flags, streetlight, crate-medium (supply) |
| start | fence_simple (ring), flags, tent, rock-flat, statue_obelisk, crate-medium (supply), Arch |

## 7. Recommended integration list (59 items: 46 world, 8 textures, 5 stand-in heroes; no audio)

Paths in the first column are relative to `tmp\assets\`. Staged files are self-contained GLBs (external bin and textures embedded, geometry untouched, no scale or recolour baked in). Scale is the factor to apply at load.

### 7a. World (46)

| # | Source file | Staged copy | Tris | Native size m | Scale | Target size m | Tile kinds | Notes |
|---|---|---|---|---|---|---|---|---|
| 1 | `oga_kenney-survival-kit/Models/GLB format/barrel.glb` | `staging/world/ksv__barrel.glb` | 412 | 0.24 x 0.34 x 0.24 | x3.2 | 0.77 x 1.09 x 0.77 | market yard start town | barrel decor; palette swap to teal/coral bands |
| 2 | `oga_kenney-survival-kit/Models/GLB format/box.glb` | `staging/world/ksv__box.glb` | 124 | 0.25 x 0.25 x 0.25 | x4 | 1 x 1 x 1 | town yard market start | 1 m cover crate; recolour warm wood + teal trim |
| 3 | `oga_kenney-survival-kit/Models/GLB format/box-large.glb` | `staging/world/ksv__box-large.glb` | 124 | 0.25 x 0.25 x 0.5 | x4 | 1 x 1 x 2 | yard market | 1x1x2 m crate/cover |
| 4 | `oga_kenney-survival-kit/Models/GLB format/fence.glb` | `staging/world/ksv__fence.glb` | 48 | 0.5 x 0.52 x 0.04 | x3 | 1.5 x 1.56 x 0.12 | yard town start | 1.5 m panel; match fence contract box before swapping the procedural fence |
| 5 | `oga_kenney-survival-kit/Models/GLB format/fence-doorway.glb` | `staging/world/ksv__fence-doorway.glb` | 108 | 0.5 x 0.52 x 0.05 | x3 | 1.5 x 1.56 x 0.15 | yard town | gap piece next to fence.glb |
| 6 | `oga_kenney-survival-kit/Models/GLB format/signpost.glb` | `staging/world/ksv__signpost.glb` | 44 | 0.21 x 0.46 x 0.04 | x4 | 0.84 x 1.84 x 0.16 | town plaza yard canyon | direction sign; blank faces, add our own text decal |
| 7 | `oga_kenney-survival-kit/Models/GLB format/tent.glb` | `staging/world/ksv__tent.glb` | 124 | 0.56 x 0.49 x 0.56 | x5 | 2.8 x 2.45 x 2.8 | start yard grove | camp tent; recolour canvas to party stripes via palette |
| 8 | `oga_kenney-survival-kit/Models/GLB format/structure-roof.glb` | `staging/world/ksv__structure-roof.glb` | 188 | 0.54 x 0.66 x 0.55 | x6 | 3.24 x 3.96 x 3.3 | yard market | lean-to shelter (decor/cover; no server box unless added) |
| 9 | `oga_kenney-survival-kit/Models/GLB format/metal-panel.glb` | `staging/world/ksv__metal-panel.glb` | 280 | 0.5 x 0.5 x 0.05 | x4 | 2 x 2 x 0.2 | town yard canyon | corrugated barricade panel |
| 10 | `oga_kenney-survival-kit/Models/GLB format/rock-sand-b.glb` | `staging/world/ksv__rock-sand-b.glb` | 180 | 0.8 x 0.45 x 0.79 | x6 | 4.8 x 2.7 x 4.74 | canyon mesa yard | sandy boulder; recolour to warm strata |
| 11 | `oga_kenney-survival-kit/Models/GLB format/rock-flat.glb` | `staging/world/ksv__rock-flat.glb` | 274 | 1.79 x 0.19 x 1.45 | x3 | 5.37 x 0.57 x 4.35 | plaza start town | flat stepping slab / paving |
| 12 | `oga_kenney-nature-kit/Models/GLTF format/cactus_tall.glb` | `staging/world/knt__cactus_tall.glb` | 122 | 0.4 x 0.75 x 0.34 | x3 | 1.2 x 2.25 x 1.02 | yard canyon mesa | 2.25 m, matches game cactus 2.3*s; unlit ext, replace material |
| 13 | `oga_kenney-nature-kit/Models/GLTF format/cactus_short.glb` | `staging/world/knt__cactus_short.glb` | 116 | 0.34 x 0.53 x 0.3 | x3.5 | 1.19 x 1.85 x 1.05 | yard canyon mesa | small cactus variant |
| 14 | `oga_kenney-nature-kit/Models/GLTF format/rock_tallA.glb` | `staging/world/knt__rock_tallA.glb` | 136 | 0.98 x 1 x 0.68 | x5 | 4.9 x 5 x 3.4 | canyon mesa | rock spire ~5 m; recolour to coral/orange strata |
| 15 | `oga_kenney-nature-kit/Models/GLTF format/rock_tallH.glb` | `staging/world/knt__rock_tallH.glb` | 78 | 0.57 x 0.71 x 0.66 | x5 | 2.85 x 3.55 x 3.3 | canyon mesa | second spire silhouette |
| 16 | `oga_kenney-nature-kit/Models/GLTF format/rock_largeD.glb` | `staging/world/knt__rock_largeD.glb` | 80 | 1.07 x 0.57 x 1.03 | x5 | 5.35 x 2.85 x 5.15 | canyon mesa yard grove | boulder 5 m wide |
| 17 | `oga_kenney-nature-kit/Models/GLTF format/cliff_block_rock.glb` | `staging/world/knt__cliff_block_rock.glb` | 12 | 1 x 1 x 1 | x4 | 4 x 4 x 4 | mesa canyon | mesa module 4x4x4: dirt->red strata, grass->sand cream |
| 18 | `oga_kenney-nature-kit/Models/GLTF format/cliff_blockSlope_rock.glb` | `staging/world/knt__cliff_blockSlope_rock.glb` | 70 | 1.2 x 1 x 1 | x4 | 4.8 x 4 x 4 | mesa canyon | sloped mesa module |
| 19 | `oga_kenney-nature-kit/Models/GLTF format/cliff_steps_rock.glb` | `staging/world/knt__cliff_steps_rock.glb` | 219 | 1 x 1 x 1.05 | x4 | 4 x 4 x 4.2 | mesa canyon | natural stair-ledge module (219 tris) |
| 20 | `oga_kenney-nature-kit/Models/GLTF format/tree_palmTall.glb` | `staging/world/knt__tree_palmTall.glb` | 190 | 1.03 x 1.36 x 1.03 | x4 | 4.12 x 5.44 x 4.12 | plaza yard grove | desert palm ~5.4 m |
| 21 | `oga_kenney-nature-kit/Models/GLTF format/tree_oak.glb` | `staging/world/knt__tree_oak.glb` | 196 | 0.64 x 1.23 x 0.74 | x4 | 2.56 x 4.92 x 2.96 | grove | round tree ~4.9 m; recolour leaves to olive/teal |
| 22 | `oga_kenney-nature-kit/Models/GLTF format/fence_simple.glb` | `staging/world/knt__fence_simple.glb` | 64 | 1 x 0.35 x 0.07 | x3 | 3 x 1.05 x 0.21 | yard grove start | 3 m low fence module |
| 23 | `oga_kenney-nature-kit/Models/GLTF format/statue_obelisk.glb` | `staging/world/knt__statue_obelisk.glb` | 38 | 0.31 x 0.88 x 0.31 | x5 | 1.55 x 4.4 x 1.55 | plaza start | 4.4 m obelisk / monument |
| 24 | `oga_kenney-car-kit/Models/GLB format/truck.glb` | `staging/world/kcr__truck.glb` | 2,082 | 1.5 x 1.3 x 2.95 | x1.7 | 2.55 x 2.21 x 5.02 | yard market | pickup 2.55x2.2x5.0 m; 2,082 tris; wheels are child nodes |
| 25 | `oga_kenney-car-kit/Models/GLB format/van.glb` | `staging/world/kcr__van.glb` | 2,082 | 1.5 x 1.35 x 2.75 | x1.7 | 2.55 x 2.29 x 4.67 | market town | van; recolour body to palette |
| 26 | `oga_kenney-car-kit/Models/GLB format/delivery.glb` | `staging/world/kcr__delivery.glb` | 2,476 | 1.5 x 1.65 x 3.25 | x1.7 | 2.55 x 2.8 x 5.52 | market yard | box delivery truck (2,476 tris) |
| 27 | `oga_kenney-car-kit/Models/GLB format/tractor.glb` | `staging/world/kcr__tractor.glb` | 2,044 | 1.34 x 1.6 x 2.2 | x1.7 | 2.28 x 2.72 x 3.74 | yard | farm tractor (2,044 tris) |
| 28 | `oga_kenney-car-kit/Models/GLB format/kart-oobi.glb` | `staging/world/kcr__kart-oobi.glb` | 2,884 | 0.97 x 1.33 x 1.43 | x1.6 | 1.55 x 2.13 x 2.29 | start plaza | party kart (2,884 tris, over prop budget; decimate or use as hero set piece) |
| 29 | `oga_kenney-blaster-kit/Models/GLB format/crate-medium.glb` | `staging/world/kbl__crate-medium.glb` | 628 | 0.55 x 0.37 x 1 | x2.5 | 1.38 x 0.93 x 2.5 | start yard market | supply/ammo crate with open/close/open-close clips (628 tris) [clips: open, close, open-close] |
| 30 | `oga_kenney-blaster-kit/Models/GLB format/blaster-e.glb` | `staging/world/kbl__blaster-e.glb` | 802 | 0.17 x 0.41 x 1.39 | x0.7 | 0.12 x 0.29 x 0.97 | weapon pickup | long blaster stand-in (802 tris); game keeps its own gun art |
| 31 | `github_kaykit-medieval-hexagon/KayKit-Medieval-Hexagon-Pack-1.0-main/addons/kaykit_medieval_hexagon_pack/Assets/gltf/buildings/red/building_windmill_red.gltf` | `staging/world/kkh__building_windmill_red.glb` | 2,653 | 1.13 x 1.46 x 0.82 | x6 | 6.78 x 8.76 x 4.92 | yard grove town | windmill 6.8x8.8x4.9 m; fan + top are child nodes (rotate fan); 4 colour variants exist |
| 32 | `github_kaykit-medieval-hexagon/KayKit-Medieval-Hexagon-Pack-1.0-main/addons/kaykit_medieval_hexagon_pack/Assets/gltf/buildings/yellow/building_market_yellow.gltf` | `staging/world/kkh__building_market_yellow.glb` | 3,125 | 1.8 x 0.98 x 1.32 | x4 | 7.2 x 3.92 x 5.28 | market | market stall hall 7.2x3.9x5.3 m (3,125 tris) |
| 33 | `github_kaykit-medieval-hexagon/KayKit-Medieval-Hexagon-Pack-1.0-main/addons/kaykit_medieval_hexagon_pack/Assets/gltf/buildings/blue/building_well_blue.gltf` | `staging/world/kkh__building_well_blue.glb` | 726 | 0.65 x 0.83 x 0.75 | x6 | 3.9 x 4.98 x 4.5 | plaza town | well 3.9x5x4.5 m (726 tris) |
| 34 | `github_kaykit-medieval-hexagon/KayKit-Medieval-Hexagon-Pack-1.0-main/addons/kaykit_medieval_hexagon_pack/Assets/gltf/decoration/props/flag_red.gltf` | `staging/world/kkh__flag_red.glb` | 48 | 0.06 x 0.28 x 0.26 | x8 | 0.48 x 2.24 x 2.08 | start plaza market | flag 48 tris; bunting / spawn markers |
| 35 | `github_kaykit-medieval-hexagon/KayKit-Medieval-Hexagon-Pack-1.0-main/addons/kaykit_medieval_hexagon_pack/Assets/gltf/decoration/props/wheelbarrow.gltf` | `staging/world/kkh__wheelbarrow.glb` | 396 | 0.24 x 0.19 x 0.51 | x3 | 0.72 x 0.57 x 1.53 | yard market | dressing prop 0.7x0.6x1.5 m |
| 36 | `github_kaykit-city-builder-bits/KayKit-City-Builder-Bits-1.0-main/addons/kaykit_city_builder_bits/Assets/gltf/watertower.gltf` | `staging/world/kkc__watertower.glb` | 146 | 0.5 x 0.67 x 0.5 | x8 | 4 x 5.36 x 4 | plaza | water tower 4x5.4x4 m, only 146 tris (barrel on legs) |
| 37 | `github_kaykit-city-builder-bits/KayKit-City-Builder-Bits-1.0-main/addons/kaykit_city_builder_bits/Assets/gltf/streetlight.gltf` | `staging/world/kkc__streetlight.glb` | 176 | 0.27 x 0.96 x 0.07 | x4.5 | 1.22 x 4.32 x 0.32 | town plaza market | lamp post ~4.3 m (176 tris) |
| 38 | `polypizza_kay-lousberg-misc/Dead_tree_k80NkrvY2f.glb` | `staging/world/kkm__Dead_tree_k80NkrvY2f.glb` | 256 | 2.3 x 5.07 x 1.38 | x1 | 2.3 x 5.07 x 1.38 | canyon mesa yard | dead tree 5.1 m, 256 tris, native metric scale |
| 39 | `polypizza_kay-lousberg-misc/Dead_tree_68VK0NzgEZ.glb` | `staging/world/kkm__Dead_tree_68VK0NzgEZ.glb` | 216 | 1.81 x 4.19 x 0.47 | x1 | 1.81 x 4.19 x 0.47 | canyon mesa yard | dead tree 4.2 m, 216 tris |
| 40 | `polypizza_kay-lousberg-misc/Arch_uS8wgBVxOL.glb` | `staging/world/kkm__Arch_uS8wgBVxOL.glb` | 436 | 4.22 x 4.41 x 0.77 | x1.4 | 5.91 x 6.17 x 1.08 | plaza start | stone arch ~5.9x6.2 m after x1.4 (game arch lintel y 5..6.2); 436 tris |
| 41 | `polypizza_isa-lousberg-cacti/Cactus_A_j8VltLwzPG.glb` | `staging/world/isa__Cactus_A_j8VltLwzPG.glb` | 224 | 0.46 x 0.64 x 0.33 | x3.5 | 1.61 x 2.24 x 1.16 | yard canyon mesa | cactus 1.6x2.2 m, 224 tris |
| 42 | `polypizza_isa-lousberg-cacti/Cactus_jdZEAbmKA8.glb` | `staging/world/isa__Cactus_jdZEAbmKA8.glb` | 504 | 0.52 x 0.53 x 0.16 | x4 | 2.08 x 2.12 x 0.64 | yard canyon | prickly-pear pad cactus 2.1 m, 504 tris |
| 43 | `polypizza_quaternius-props/Water_Tank_XVB8vUbnZb.glb` | `staging/world/qtp__Water_Tank_XVB8vUbnZb.glb` | 872 | 1.62 x 3.52 x 2.35 | x1.3 | 2.11 x 4.58 x 3.06 | plaza yard | steel water tank on legs 2.1x4.6x3.1 m (872 tris) |
| 44 | `polypizza_quaternius-props/Windmill_jpHoi9xDLG.glb` | `staging/world/qtp__Windmill_jpHoi9xDLG.glb` | 2,090 | 1.35 x 1.92 x 0.66 | x6 | 8.1 x 11.52 x 3.96 | yard grove | wooden windmill 8.1x11.5x4.0 m (2,090 tris), closest to the user sheet windmill; flat colours |
| 45 | `polypizza_quaternius-props/Container_Red_vzzCNUB6Zn.glb` | `staging/world/qtp__Container_Red_vzzCNUB6Zn.glb` | 1,032 | 5.71 x 2.6 x 2.56 | x1 | 5.71 x 2.6 x 2.56 | yard market start | shipping container 5.7x2.6x2.6 m native (1,032 tris, 512 tex) |
| 46 | `polypizza_quaternius-props/Container_Small_B79i6fHgVU.glb` | `staging/world/qtp__Container_Small_B79i6fHgVU.glb` | 920 | 2.19 x 2.13 x 2.09 | x1 | 2.19 x 2.13 x 2.09 | yard market | small container cube 2.2 m (920 tris) |

### 7b. Textures (8): staged at `staging\textures\<id>_color_256.jpg`, `_color_512.jpg`, `_normalGL_256.jpg` (Bricks084 staged 2:1)

| # | Source folder | Staged | Role | Processing |
|---|---|---|---|---|
| 47 | `ambientcg_Plaster003\Plaster003_1K-JPG_Color.jpg` | `staging\textures\Plaster003_color_256.jpg` | plaster (houses, parapets) | luminance, low contrast, multiply by wall colour, tiling 256 px at 1 repeat per 2 m |
| 48 | `ambientcg_Ground093C\Ground093C_1K-JPG_Color.jpg` | `staging\textures\Ground093C_color_256.jpg` | sand ground, dunes | luminance, very low contrast, tint warm tan |
| 49 | `ambientcg_Planks037A\Planks037A_1K-JPG_Color.jpg` | `staging\textures\Planks037A_color_256.jpg` | wood (decks, stalls, fences, crates) | lift to mid-grey, tint warm wood |
| 50 | `ambientcg_Rock061\Rock061_1K-JPG_Color.jpg` | `staging\textures\Rock061_color_256.jpg` | mesa and canyon rock | normalise, tint coral-orange strata |
| 51 | `ambientcg_RoofingTiles013A\RoofingTiles013A_1K-JPG_Color.jpg` | `staging\textures\RoofingTiles013A_color_256.jpg` | roofs | normalise, tint terracotta or teal |
| 52 | `ambientcg_MetalPlates013\MetalPlates013_1K-JPG_Color.jpg` | `staging\textures\MetalPlates013_color_256.jpg` | containers, tank, hatches | tint cool teal-grey |
| 53 | `ambientcg_Ground109\Ground109_1K-JPG_Color.jpg` | `staging\textures\Ground109_color_256.jpg` | dirt streets | brighten, tint 0xc79b5e |
| 54 | `ambientcg_Bricks084\Bricks084_1K-JPG_Color.jpg` | `staging\textures\Bricks084_color_256.jpg` (256x128) | optional plinths | low priority; repeat.x = 0.5 compensates the 2:1 ratio |

### 7c. Stand-in heroes (5): base `github_kaykit-adventurers\KayKit-Character-Pack-Adventures-1.0-main\addons\kaykit_character_pack_adventures\Characters\gltf\`

| # | File | Tris | Rig / clips | Texture | Status |
|---|---|---|---|---|---|
| 55 | `Knight.glb` | 6,952 | 41 joints, 76 clips | 1024 emb (3.5 MB file) | already in `public/models/` |
| 56 | `Barbarian.glb` | 6,543 | same rig | 1024 emb | already in `public/models/` |
| 57 | `Mage.glb` | 5,683 | same rig | 1024 emb | already in `public/models/` |
| 58 | `Rogue.glb` | 6,377 | same rig | 1024 emb | already in `public/models/` |
| 59 | `Rogue_Hooded.glb` | 6,035 | same rig | 1024 emb | NEW (not in the project); not staged (3.5 MB), use the source path |

Audio: none downloaded and none recommended; ART_DIRECTION section 8 keeps the sound synthesised.

## 8. Conversion needs

1. **Scale**: uniform factor from the list at load (never non-uniform). Re-measure after the first visual test.
2. **Materials**: replace every imported material with the game's toon material. Survival, car and blaster keep their colours in a 512 palette PNG: recolour by editing that one image (both survival variants exist). Nature kit has flat material colours and `KHR_materials_unlit`: the stock loader makes `MeshBasicMaterial` (fullbright), so replacing the material is mandatory, and the default teal and orange are off palette. KayKit uses a gradient atlas: swap the atlas or tint per material.
3. **Palette textures and mipmaps**: swatch atlases bleed at distance with mipmaps; use `LinearFilter` without mipmaps, or keep 1024 px, or move colour to vertex colours.
4. **Texture dedupe**: every staged GLB embeds its own palette copy (Kenney 7 to 12 KB, KayKit 16 to 20 KB; the two Quaternius containers embed 512 px textures). Load once and share one `Texture` per pack so GPU memory does not multiply.
5. **Draw calls**: merge static props per tile per material (`mergeGeometries`) and instance repeats (barrels, crates, fences, rocks).
6. **Texture resize**: KayKit gradient atlas 1024 to 256 (about 15 KB to about 3 KB, visually identical); hero textures 1024 to 256 to 512 (cuts the 3.5 MB hero GLBs sharply); ambientCG already staged at 256 or 512.
7. **Animation hooks**: supply crate clips (`open`, `close`, `open-close`, on `crate-medium`; the survival `chest.glb` has the same three but is not in the list because the game keeps its original procedural chests); hex windmill fan node `building_windmill_top_fan_*`; Kenney vehicle wheel nodes (`wheel-*`). Quaternius `Windmill_jpHoi` has no separate blade node: leave static or split the mesh.
8. **Collision**: none of these models carry colliders. Each model must fit its contract box; no visual may extend a collider.
9. **Budget**: all world picks are under 2,000 tris except hex `market_yellow` (3,125), hex `windmill_red` (2,653), Quaternius `Windmill_jpHoi` (2,090), Kenney `truck` (2,082), `van` (2,082), `delivery` (2,476), `tractor` (2,044) and `kart-oobi` (2,884): all are single set pieces under the 8,000 building cap; use at most one or two per tile.

## 9. Risks

- Mixed hands (Kenney flat and angular, KayKit rounded with gradients, Quaternius muted): mitigated by one toon material, one recolour palette and AO bake, and by keeping the KayKit, Kay/Isa and Quaternius share to 16 of 46 items. The squint test in ART_DIRECTION section 3 should be rerun after the first integration.
- Every pack is flatter than the user's glossy sheets; the polish has to come from the shader, AO and rim light.
- Miniature native scale: wrong scale is the most likely integration bug; manifest.json holds the factors.
- Heroes: head about one third of height, medieval costumes, 76 clips and a 3.5 MB GLB each (first-load weight; 4 already ship).
- Sources and licences for Kenney and ambientCG downloads were not logged by the interrupted run; see `CREDITS-assets.md` for the canonical pages used.

## 10. Downloads log (166.2 MB measured, 158 MiB, cap 400 MB; per pack cap 150 MB respected)

All obtained in the interrupted run over https, no login, never executed, extracted into new folders. File sizes are measured now.

| Folder | Filename or content | Source | Size | Licence (as shipped in the pack) |
|---|---|---|---|---|
| `ambientcg_Bricks084` | Bricks084_1K-JPG zip contents (6 JPG, blend, usdc, mtlx, tres, png) | ambientcg.com | 5.1 MB | CC0 (ambientCG policy; no licence file in the zip) |
| `ambientcg_Ground093C` | Ground093C_1K-JPG | ambientcg.com | 5.1 MB | CC0 |
| `ambientcg_Ground109` | Ground109_1K-JPG | ambientcg.com | 9.1 MB | CC0 |
| `ambientcg_MetalPlates013` | MetalPlates013_1K-JPG | ambientcg.com | 7.0 MB | CC0 |
| `ambientcg_Planks037A` | Planks037A_1K-JPG | ambientcg.com | 5.8 MB | CC0 |
| `ambientcg_Plaster003` | Plaster003_1K-JPG | ambientcg.com | 7.9 MB | CC0 |
| `ambientcg_Rock061` | Rock061_1K-JPG | ambientcg.com | 7.4 MB | CC0 |
| `ambientcg_RoofingTiles013A` | RoofingTiles013A_1K-JPG | ambientcg.com | 4.3 MB | CC0 |
| `github_kaykit-adventurers` | KayKit-Character-Pack-Adventures-1.0-main | github.com/KayKit-Game-Assets | 18.8 MB | CC0 (LICENSE.txt, Kay Lousberg, 13/03/2023) |
| `github_kaykit-city-builder-bits` | KayKit-City-Builder-Bits-1.0-main | github.com/KayKit-Game-Assets | 3.9 MB | CC0 (LICENSE.txt) |
| `github_kaykit-medieval-hexagon` | KayKit-Medieval-Hexagon-Pack-1.0-main | github.com/KayKit-Game-Assets | 29.9 MB | CC0 (LICENSE.txt, 26/04/2024) |
| `oga_kenney-blaster-kit` | Blaster Kit 2.1 | kenney.nl | 4.5 MB | CC0 (License.txt) |
| `oga_kenney-car-kit` | Car Kit 3.1 | kenney.nl | 14.5 MB | CC0 (License.txt) |
| `oga_kenney-nature-kit` | Nature Kit 2.1 | kenney.nl | 29.4 MB | CC0 (License.txt) |
| `oga_kenney-survival-kit` | Survival Kit 2.0 | kenney.nl | 5.3 MB | CC0 (License.txt) |
| `polypizza_isa-lousberg-cacti` | Cactus_A_j8VltLwzPG.glb, Cactus_jdZEAbmKA8.glb | poly.pizza (SOURCE.txt) | 0.07 MB | CC0 1.0 |
| `polypizza_kay-lousberg-misc` | Arch, Arch_Gate, 2 x Dead_tree, Tree_Dead_Large_Deco | poly.pizza (SOURCE.txt) | 0.24 MB | CC0 1.0 |
| `polypizza_quaternius-props` | 24 GLB (Water_Tank, windmills, trucks, containers, cacti, ...) | poly.pizza (SOURCE.txt) | 8.0 MB | CC0 1.0 |

This run: no download. New files only: `staging\world\` (46 GLB, 2.5 MB), `staging\textures\` (24 JPG, 0.6 MB), `staging\previews\` (4 PNG), this report and `CREDITS-assets.md`; scratch scripts and sheets live in `..\scout\`.

## 11. What I could not verify

- Style judgments rest on my own CPU flat-shaded previews (`staging\previews\s1..s4.png`: no toon ramp, no AO, no engine) plus the Kenney `Preview.png` images and the KayKit palette atlases. Kenney survival colours are not visible in my previews (indexed PNG not decoded); I used Kenney's own preview image for those. Nothing was loaded in real three.js or Chrome (Chrome was off limits): "loads in the stock GLTFLoader" is inferred from the extension lists and a clean structural parse, not from an actual load. Skinned bounding boxes are rest pose with all attachments included.
- Triangle counts are accessor counts per node instance (checked: no mesh is instanced across nodes in the 46 staged files, so counts equal unique triangles).
- Source URLs for the Kenney, ambientCG and GitHub downloads were not recorded by the interrupted run; the canonical pages in `CREDITS-assets.md` are inferred from pack names and in-pack files, and the Poly Pizza licences come from `SOURCE.txt`, not re-fetched. ambientCG zips contain no licence file; CC0 is the site's stated policy.
- No performance measurement was taken (GPU in use by agent G1).
- The "Quaternius Chest" and "Barrel" were judged from geometry and one preview only.
