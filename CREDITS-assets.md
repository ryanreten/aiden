# CREDITS-assets (candidate packs from the Asset Scout run, 2026-12-06)

Every pack below is CC0 1.0 (public domain dedication, https://creativecommons.org/publicdomain/zero/1.0/): free for personal, educational and commercial use, attribution not required. Credit is given anyway. Licence text was read from the file shipped in each pack (License.txt / LICENSE.txt / SOURCE.txt) except ambientCG, whose zips carry no licence file (CC0 is the site's published policy).

Status of use: these lists cover the 59-item integration list in `ASSET_SCOUT_REPORT.md`. Only packs actually used in the game must remain in the final `CREDITS` shown to the player; trim this file to what ships. Modifications to record when applied: external buffers and textures embedded into single GLB files (geometry unchanged, done for the staged copies), then uniform scaling, recolouring to the game palette, and merged geometry (not yet done).

## Models

| Pack | Author | Licence | Page (see note) | Used files |
|---|---|---|---|---|
| Survival Kit 2.0 | Kenney (www.kenney.nl) | CC0 1.0 | https://kenney.nl/assets/survival-kit | barrel, box, box-large, fence, fence-doorway, signpost, tent, structure-roof, metal-panel, rock-sand-b, rock-flat |
| Nature Kit 2.1 | Kenney | CC0 1.0 | https://kenney.nl/assets/nature-kit | cactus_tall, cactus_short, rock_tallA, rock_tallH, rock_largeD, cliff_block_rock, cliff_blockSlope_rock, cliff_steps_rock, tree_palmTall, tree_oak, fence_simple, statue_obelisk |
| Car Kit 3.1 | Kenney | CC0 1.0 | https://kenney.nl/assets/car-kit | truck, van, delivery, tractor, kart-oobi |
| Blaster Kit 2.1 | Kenney | CC0 1.0 | https://kenney.nl/assets/blaster-kit | crate-medium, blaster-e |
| Medieval Hexagon Pack 1.0 | Kay Lousberg (www.kaylousberg.com), KayKit | CC0 1.0 | https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0 | building_windmill_red, building_market_yellow, building_well_blue, flag_red, wheelbarrow |
| City Builder Bits 1.0 | Kay Lousberg, KayKit | CC0 1.0 | https://github.com/KayKit-Game-Assets/KayKit-City-Builder-Bits-1.0 | watertower, streetlight |
| Adventurers Character Pack 1.0 | Kay Lousberg, KayKit | CC0 1.0 | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 | Knight, Barbarian, Mage, Rogue, Rogue_Hooded (stand-in heroes) |
| Arch (uS8wgBVxOL) | Kay Lousberg | CC0 1.0 | https://poly.pizza/m/uS8wgBVxOL | Arch_uS8wgBVxOL.glb |
| Dead tree (k80NkrvY2f) | Kay Lousberg | CC0 1.0 | https://poly.pizza/m/k80NkrvY2f | Dead_tree_k80NkrvY2f.glb |
| Dead tree (68VK0NzgEZ) | Kay Lousberg | CC0 1.0 | https://poly.pizza/m/68VK0NzgEZ | Dead_tree_68VK0NzgEZ.glb |
| Cactus A (j8VltLwzPG) | Isa Lousberg | CC0 1.0 | https://poly.pizza/m/j8VltLwzPG | Cactus_A_j8VltLwzPG.glb |
| Cactus (jdZEAbmKA8) | Isa Lousberg | CC0 1.0 | https://poly.pizza/m/jdZEAbmKA8 | Cactus_jdZEAbmKA8.glb |
| Water Tank (XVB8vUbnZb) | Quaternius | CC0 1.0 | https://poly.pizza/m/XVB8vUbnZb | Water_Tank_XVB8vUbnZb.glb |
| Windmill (jpHoi9xDLG) | Quaternius | CC0 1.0 | https://poly.pizza/m/jpHoi9xDLG | Windmill_jpHoi9xDLG.glb |
| Container Red (vzzCNUB6Zn) | Quaternius | CC0 1.0 | https://poly.pizza/m/vzzCNUB6Zn | Container_Red_vzzCNUB6Zn.glb |
| Container Small (B79i6fHgVU) | Quaternius | CC0 1.0 | https://poly.pizza/m/B79i6fHgVU | Container_Small_B79i6fHgVU.glb |

## Textures (ambientCG, CC0 1.0, https://ambientcg.com/license)

| Material | Page |
|---|---|
| Plaster003 | https://ambientcg.com/view?id=Plaster003 |
| Ground093C | https://ambientcg.com/view?id=Ground093C |
| Planks037A | https://ambientcg.com/view?id=Planks037A |
| Rock061 | https://ambientcg.com/view?id=Rock061 |
| RoofingTiles013A | https://ambientcg.com/view?id=RoofingTiles013A |
| MetalPlates013 | https://ambientcg.com/view?id=MetalPlates013 |
| Ground109 | https://ambientcg.com/view?id=Ground109 |
| Bricks084 | https://ambientcg.com/view?id=Bricks084 |

Staged 256 and 512 px JPG copies are resized (and Bricks084 kept at its 2:1 aspect) from the 1K-JPG Color and NormalGL maps; they will be further processed (luminance, tint) before use.

## Note on the Page column

The interrupted download run did not log exact download URLs. Poly Pizza page URLs come from each pack's `SOURCE.txt`. Kenney, KayKit and ambientCG page URLs are the canonical pages for those pack names and were not re-fetched in this session (network use was not needed and the licence files shipped in the packs were read instead). Pack folders prefixed `oga_` are the Kenney packs (possibly fetched through OpenGameArt); their `License.txt` names Kenney as creator.

## Hero base character + animation library (Hero Scout, 2026-12-09; candidates for Round 6, NOT yet used in the game)

Downloaded from the official Quaternius itch.io pages (https://quaternius.itch.io/), free "Standard" tier, no login, no payment. Each pack folder under `_dev/assets-heroes/` keeps the licence file shipped in the zip (`License.txt` / `License_Standard.txt`: "CC0 1.0 Universal (CC0 1.0) Public Domain Dedication, https://creativecommons.org/publicdomain/zero/1.0/, Models by @Quaternius"). Attribution is not required, credit is given anyway. The itch.io pages also state "Creative Commons Zero v1.0 Universal" and "No generative AI was used".

| Pack | Author | Licence | Page | What was kept in `_dev/assets-heroes/` |
|---|---|---|---|---|
| Universal Base Characters [Standard] (Aug 2025) | Quaternius | CC0 1.0 | https://quaternius.itch.io/universal-base-characters (info: https://quaternius.com/packs/universalbasecharacters.html) | Superhero_Male / Superhero_Female (glTF + Dark and Light skin textures, normal, roughness), 8 hairstyles + eyebrows (origin-at-0 and rigged-to-head-bone glTF), licence (`License_Standard.txt`). The downloaded zips were deleted after extraction (size cap); `_dev/harness/scout/itchdl.mjs` re-downloads them |
| Universal Animation Library [Standard] (v3.0, Jun 2026) | Quaternius | CC0 1.0 | https://quaternius.itch.io/universal-animation-library (info: https://quaternius.com/packs/universalanimationlibrary.html) | UAL1_Standard.glb (in place) and UAL1_Standard_RM.glb (root motion), 43 clips, licence, README |
| Universal Animation Library 2 [Standard] | Quaternius | CC0 1.0 | https://quaternius.itch.io/universal-animation-library-2 | UAL2_Standard.glb and _RM.glb, 43 clips, Mannequin_F.glb, licence, README |

Z1 (round 6): public/heroes/kai_*.glb and captain_*.glb are ORIGINAL designs built on the Quaternius Universal Base Characters [Standard] skeleton / head / hands (CC0) with all clothing, hair, hats, boots, board, face paint and the GLB packing made for this game (generator in _dev/harness/z1/). Animation clips: Quaternius UAL 1 + 2 (CC0).

Modifications to record if used: re-export to GLB, textures downscaled / recompressed, recolouring and bone-attached accessories (all original to this game), clip renaming / retargeting by bone name, removal of translation tracks other than the pelvis. Not CC0 and therefore NOT adopted: Quaternius "Characters - Fantasy Races" (Nov 2026) is under the Quaternius "QAL" licence (free for games, no attribution, but no redistribution of the assets as assets); see `_dev/HERO_SCOUT.md`.
