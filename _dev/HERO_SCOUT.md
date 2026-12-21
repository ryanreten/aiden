# HERO SCOUT (Round 6, Step 0), 2026-12-09

Goal: a CC0 stylised humanoid base + professional animation library to replace the code-built heroes (pipe limbs, pendulum run).
Evidence: real-GPU headless Chrome (Intel UHD 630 class, `ANGLE ... UHD Graphics (0x00009B41)`), three r187 from the same CDN importmap as `public/index.html`, shots in `_dev\reference-shots\heroscout-*.png`, scripts in `_dev\harness\scout\` (page `scout.html`, driver `run.mjs`, `inspect.mjs`, `mapcheck.mjs`, `proportions.mjs`, `animsize.mjs`, results `out.json`).
Concept sheets: `_dev\hero-concepts\` was EMPTY when this was written (checked 13:13 IST), so the bases were judged against the written target in `HERO_ART_PROMPTS.md` (head about 1/6 of height, slightly large hands and feet, A-pose, the six descriptions) and against `Photos\` (Fortnite, style target only). Re-judge when the sheets arrive.

## 1. Recommendation (use it)

Quaternius **Universal Base Characters [Standard]** (Superhero Male + Female + 8 hairstyles) + **Universal Animation Library [Standard] + Library 2 [Standard]** (86 clips, same 65-bone rig). All CC0, all stock-GLTFLoader loadable (no Draco / meshopt / KTX2 / extensions), all animations retarget by bone name with no extra tooling. It is clearly better than the current heroes and than the KayKit chibi stand-ins: real anatomy, mocap-quality run and aim, a hair/beard set, and a rig the whole library shares.
It is NOT a finished Fortnite-style look out of the box. Three real gaps (details in section 6): (a) the bodies are bare skin-tight bodies in underwear, so every garment with volume (coats, hoodies, apron, helmet) has to be built by us; (b) the proportions are "superhero" (7.3 heads) and the concept prompt asks for chunky 6 heads: fixed cheaply with bone scales (shot `heroscout-lineup-chunky.png`); (c) the free tier has no strafe / backwards clips and no facial animation.

## 2. Licence and downloads (all from the official Quaternius itch.io pages, free Standard tier, no login, no payment; https only)

| Pack | Licence | Page | Files used |
|---|---|---|---|
| Universal Base Characters [Standard] (Aug 2025) | CC0 1.0 (`License_Standard.txt`: "CC0 1.0 Universal ... Models by @Quaternius"; itch page: "Creative Commons Zero v1.0 Universal", "No generative AI was used") | https://quaternius.itch.io/universal-base-characters , info https://quaternius.com/packs/universalbasecharacters.html | `Superhero_Male_FullBody.gltf/.bin`, `Superhero_Female_FullBody.gltf/.bin`, hair glTF (origin-at-0 and rigged-to-head-bone), Dark + Light skin base-colour PNGs, normals, roughness |
| Universal Animation Library [Standard] (v3.0, 16 Jun 2026) | CC0 1.0 (`License.txt`) | https://quaternius.itch.io/universal-animation-library | `UAL1_Standard.glb` (in place), `UAL1_Standard_RM.glb` (root motion) |
| Universal Animation Library 2 [Standard] | CC0 1.0 (`License.txt`) | https://quaternius.itch.io/universal-animation-library-2 | `UAL2_Standard.glb`, `_RM.glb`, `Mannequin_F.glb` |

Folders: `_dev\assets-heroes\quaternius-ubc-standard\` (63 MB), `quaternius-ual-standard\` (15 MB), `quaternius-ual2-standard\` (17 MB); licence + README files kept. The three downloaded zips (157 MB; the UBC one alone was 129 MB) were deleted after extraction to respect the 150 MB per pack cap (my own scratch; `harness\scout\itchdl.mjs` re-downloads them: it replays itch's "no thanks, just take me to the downloads" flow, no login). Only the needed members were extracted (FBX / Unity / Unreal copies left in the zip).
"Standard" is the free portion: UBC Standard = 2 of 6 bodies (the Regular and Teen proportions and the .blend files are in the $19.99 Source tier); UAL Standard = 43 of 120+ clips (Pro $9.99 = 41 MB, Source $14.99, both still CC0; NOT bought, so what exactly Pro adds beyond the page text "locomotion in 8 directions, crawling, swimming, emotes" is unverified).
Rejected alternatives (checked, not downloaded):
- Quaternius **Characters - Fantasy Races** (Nov 2026): 12 clothed models, UAL-compatible, but the licence is the Quaternius "QAL" licence (https://quaternius.com/license.html: no attribution, games allowed, but no redistribution of the assets as assets), NOT CC0, and fantasy races. Not equal on the "free for any use" test.
- Quaternius **Modular Character Outfits - Fantasy** (CC0, built for the UBC heads): the free Standard zip is 280 MB (over the 150 MB cap; only the Ranger and Peasant outfits are free), fantasy styling. A possible later add-on for clothing volume (partial fetch needed); not needed to decide.
- KayKit Adventurers (already in the project, CC0): chibi (about 4 heads), the proportions the user already rejected.
- Mixamo: Adobe login + Adobe terms, excluded by the rules. Other Quaternius packs (Animated Man/Woman, RPG Character, Ultimate Modular): older low-poly, different rigs, no shared 120-clip library: lower quality, not evaluated further.

## 3. Formats, triangles, rig

- UBC characters: `.gltf` + `.bin` + external 2048x2048 PNGs (base colour Dark and Light skin, normal, roughness; hair 2048 base/normal; eyes 256). Not GLB: needs a one-time embed (see section 7). No extensions, no morph targets, no animations in the character files.
- Pack defect (harmless): both glTFs reference `T_Hair_1_Normal_png.png` and `T_Eye_Normal_png.png`, which are not in the zip: GLTFLoader logs "Couldn't load texture" (hair / eye normal maps only). Drop those references when re-exporting.
- Triangles (index count / 3 from the glTF accessors): Male body 12,566 + eyes 768 + eyebrows 984 = **14,318**; Female 12,812 + 768 + 1,480 = **15,060**. Hair: Buzzed 830 (Buzzed female has an identical .bin size, so about the same, not measured), Simple parted 1,301, Beard 1,034, Long 2,906, Buns 3,284. So a finished hero is 15.2k to 18.3k before accessories: 1k to 3k over the Z1 budget of 15k. Cheap fixes: paint the eyebrows into the face texture (-1.0k / -1.5k), shorter hair, an LOD1 (not available in the pack; SimplifyModifier on skinned meshes is untested).
- Draw calls: body, eyes, eyebrows (3 materials) + hair = 4 per hero before accessories (the procedural hero is 2). Merging eyes + brows into the body atlas would give 2 to 3.
- Skeleton (identical in the characters, the hair-to-head-bone meshes and the animation mannequin, so clips bind by name): 65 joints, 4 weights per vertex, 30 fps clips.
  `root, pelvis, spine_01, spine_02, spine_03, neck_01, Head, clavicle_l/r, upperarm_l/r, lowerarm_l/r, hand_l/r, {index,middle,ring,pinky}_01..03 + _04_leaf (l/r), thumb_01..03 + _04_leaf (l/r), thigh_l/r, calf_l/r, foot_l/r, ball_l/r, ball_leaf_l/r`.
  Our needs: hand (fist centre) = `hand_r` / `hand_l`; head = `Head` (capital H; origin at the base of the skull, crown is +0.21 m, so tags/crowns/hats attach at about +0.2); spine = `spine_03` (also `spine_01/02`); hips = `pelvis` (`root` carries no motion in the in-place file). The game's `HERO_BONE_RE` finds all of them with no heroes.json override (checked against the regex table: `handr`, `handl`, `head`, `spine03`, `pelvis`).
  Bind pose is a T-pose with bone frames that are NOT world aligned (measured): `Head` is aligned (Y up, Z forward); `hand_r` has local X = up and local Y = -X; `spine_03` is tilted 13 degrees, `pelvis` 16, `neck_01` 17, `foot` / `ball` point forward-down (foot local Y = (0, -0.45, 0.89)). When attaching accessories parent them to a wrapper that cancels the bone's bind rotation (what the page does), or all hand-written offsets come out rotated.
- Retarget check: the animation mannequin and the characters differ by 1.4 cm (male) / 2.0 cm (female) mean bone offset (max 5.2 cm / 8.3 cm), so the rotation tracks are reused as they are; the translation tracks are dropped except the pelvis, scaled by the ratio of pelvis world heights (male 1.035, female 1.016). The earlier local-axis ratio I first used was wrong (it sank the pelvis 13 cm, feet went underground); fixed and re-rendered, ankle minimum now 0.085 to 0.115 m (bind ankle 0.086).
- Size of the animation data: 43 clips = 5.0 MB raw float32 (rotation 2.0, translation 1.5, scale 1.5). Dropping scale + non-pelvis translation leaves about 2.0 MB for all 43 clips, about 1 MB for the roughly 25 needed ones, before quantisation / gzip (arithmetic from the accessors, not a measured export).

## 4. Proportions vs the target

Measured at bind: Male 1.82 m, Female 1.775 m; chin-to-crown about 0.25 m = about 7.3 heads, legs 52% of height, realistic hands and feet. Fortnite (Photos) is about 7 heads with a heavier, simplified silhouette; the concept prompt asks for 6 heads, chunky. Cheap adjustment tested: bone scale Head x1.25, hands x1.35, feet x1.25 (`?prop=1.25`; scale tracks are dropped when retargeting so the scales persist; hats / hair parented to Head scale with it). Result (`heroscout-lineup-chunky.png`, `heroscout-lineup3q-b-chunky.png`): visibly closer to the chunky stylised sheets, faces still readable. Not tested: IK / fist-centre offsets with scaled hands (rig.hand must be re-measured), neck stretch at x1.4+.
Faces (`heroscout-faces.png`): sculpted stylised-realistic faces, readable at lineup size, modelled eyes with iris texture, separate eyebrow mesh (tint to hair colour). No facial bones and no morph targets: the expression is a fixed neutral, slightly stern look. "Friendly expressive face" from the prompt needs a texture/decal approach (smile, eyelids) and is UNVERIFIED.

## 5. Clip list (free tier) and mapping to our roles

All clips are in place in `UAL*_Standard.glb`; `*_RM.glb` is the same set with the `root` bone travelling (Jog 5.0 m, Sprint 5.5 m, Walk 1.3 m, Roll 5.0 m per loop). Use the in-place files; Jump_Start (0.35 m), Death01 (0.81 m), Hit_Knockback, Slide_Start (0.78 m) still move the PELVIS (body motion), which `heroStripRootMotion` would freeze (wanted for Jump_Start, not for Death01 / Slide: keep those).

UAL1 (43): A_TPose, Crouch_Fwd_Loop 2.0 s, Crouch_Idle_Loop 2.9, Dance_Loop 1.0, Death01 2.4, Driving_Loop, Fixing_Kneeling 5.2, Hit_Chest 0.33, Hit_Head 0.43, Idle_Loop 2.5, Idle_Talking_Loop, Idle_Torch_Loop, Interact 2.0, Jog_Fwd_Loop 0.93, Jump_Land 1.27, Jump_Loop 2.5, Jump_Start 1.33, PickUp_Table 0.83, Pistol_Aim_Down / _Neutral / _Up (0.17 s single poses), Pistol_Idle_Loop 1.67, Pistol_Reload 1.67, Pistol_Shoot 0.63, Punch_Cross, Punch_Jab, Push_Loop, Roll 1.47, Sitting_* (4), Spell_Simple_* (4), Sprint_Loop 0.67, Swim_Fwd_Loop, Swim_Idle_Loop, Sword_Attack 1.53, Sword_Idle, Walk_Formal_Loop 1.33, Walk_Loop 1.33.
UAL2 (43): A_TPose, Chest_Open, ClimbUp_1m 0.67, Consume, Farm_Harvest / PlantSeed / Watering, Hit_Knockback 0.83, Idle_FoldArms_Loop, Idle_Lantern_Loop, Idle_No_Loop, Idle_Rail_Call / _Loop, Idle_Shield_Break / _Loop, Idle_TalkingPhone_Loop, LayToIdle, Melee_Hook / _Rec, NinjaJump_Idle_Loop / _Land / _Start, OverhandThrow, Shield_Dash, Shield_OneShot, Slide_Start 0.83 / Slide_Loop 2.0 / Slide_Exit 0.5, Sword_Block, Sword_Dash, Sword_Heavy_Combo, Sword_Regular_A / A_Rec / B / B_Rec / C / Combo, TreeChopping_Loop, Walk_Carry_Loop, Yes, Zombie_Idle_Loop / _Scratch / _Walk_Fwd_Loop.

Measured planted-foot ground speed of the in-place clips (retargeted, ball bones, `scene=measure`): Walk_Loop 1.03 m/s, Jog_Fwd_Loop **6.23** m/s (IQR 6.09 to 6.37), Sprint_Loop **9.41** m/s (9.12 to 9.62), Crouch_Fwd_Loop 0.75. The game moves at `MOVE.walk` 6.0 and `MOVE.sprint` 8.5 m/s: play Jog at x0.96 and Sprint at x0.90 and the feet do not slide (heroH5 already measures this at load; the numbers show the library fits the game's speeds with no retiming). Stock fuzzy mapper `mapHeroClips` run offline on these names: idle = Idle_Loop, run = **Sprint_Loop** (wrong: pick Jog), aim = Pistol_Aim_Up (want Neutral), jump = Jump_Start, fall = Jump_Loop, land = Jump_Land, shoot = Pistol_Shoot, hit = Hit_Head, dead = Death01, cheer = Dance_Loop, chop = Sword_Attack, no strafeL / strafeR / back / glide / sky.

| Our role | Clip | Notes |
|---|---|---|
| idle | Idle_Loop | alternatives Idle_FoldArms_Loop, Idle_Talking_Loop |
| walk (slow / ADS / crouch-walk) | Walk_Loop 1.03 m/s, Crouch_Fwd_Loop 0.75 | the game's "walk" speed is 6 m/s, so the base run role is Jog |
| run (6 m/s) | **Jog_Fwd_Loop** (x0.96) | heroes.json `clips.run = "Jog_Fwd_Loop"` |
| sprint (8.5 m/s) | **Sprint_Loop** (x0.90) | heroH5 has no sprint role (HERO_ROLES): Z2 adds it |
| strafe L/R, back | none in the free tier | fallback strafe = run, back = run reversed (already in heroH5); better: turn the body toward the move direction, or Pro 8-direction locomotion (unverified) |
| jump | Jump_Start (1.33 s, long wind-up: play 2x or trim to the first 0.5 s) | |
| fall | Jump_Loop (2.5 s loop) | also skydive fallback |
| land | Jump_Land (1.27 s, squash) | |
| glide-hold (arms up) | **no clip**: procedural override after `mixer.update` | Jump_Loop legs + both upper arms rotated in CHARACTER space (right arm about +Z by -theta, left +theta, theta 2.4 to 3.1 rad), the glider IK then puts the hands on the handles. Shot `heroscout-glide-test.png` (hands overhead in a V). Rotation helper: `q' = parentWorldQ^-1 * R * parentWorldQ * qLocal`. Tuned by eye, not against the real glider |
| aim | Pistol_Aim_Neutral / _Up / _Down (aim-offset triplet by pitch) + Pistol_Idle_Loop | two-handed pistol pose; long-gun grip comes from the game's arm IK |
| aim layered over run | upper-body tracks only (`spine_01..03, neck_01, Head, clavicle, upperarm, lowerarm, hand, finger` bones) over a lower-body-only locomotion clip | verified, `heroscout-layer.png` (Jog + Aim_Neutral, Sprint + Aim_Up, Walk + Pistol_Idle, Jog + Aim_Down); must filter BOTH clips, weighting two actions on the same bones only blends 50/50 |
| shoot / reload | Pistol_Shoot 0.63, Spell_Simple_Shoot 0.5 / Pistol_Reload 1.67 | |
| build | Interact (2.0 s) or PickUp_Table (0.83) | no dedicated build-slap; a shortened Interact is a stand-in |
| melee / pickaxe | Sword_Attack, Punch_Cross / Jab, Melee_Hook, Sword_Regular_A/B/C | |
| hit / knockback | Hit_Chest, Hit_Head / Hit_Knockback | |
| emote | Dance_Loop (only 1.0 s, loops tight), Yes, Idle_No_Loop, Idle_TalkingPhone_Loop | weak: one dance in the free tier |
| death | Death01 (2.4 s, falls backward about 0.8 m) | heroH5 normally adds a procedural topple; this clip already falls |
| extras | Slide_Start/Loop/Exit (a Fortnite-style slide), Roll, ClimbUp_1m, Crouch_*, Swim_* | |

## 6. How well the six designs fit (recolour + bone-attached parts; PoC in `heroscout-lineup*.png` uses primitive stand-in accessories, a per-vertex bone-weight zone mask for top / sleeve / forearm / trousers / calf / shoe / glove colours, light-skin texture x tint)

The zone mask gives a clean skin-tight suit look (see `heroscout-lineup.png`). Everything with cloth volume needs geometry: build shells by inflating the body's own torso / arm / leg triangles 1 to 3 cm along the normals (skinned to the same bones, so they deform with the animation) and sculpt hems in code, or add attached code-modelled pieces. That is Z1's real workload.

| Hero | Base | Feasibility on this rig |
|---|---|---|
| Captain Confetti | Male + Hair_SimpleParted + Hair_Beard (exists) | hat, feather, belts, ruffles on `Head` / `spine` / `pelvis`: easy; the long coat needs a skinned skirt (thigh / calf weights) or cloth-style lag: medium. Curled moustache: custom bit on the beard. |
| Nova | Female (or male) + helmet shell on `Head`, visor raised | helmet, two-tank backpack on `spine_03`, chest box: easy; suit = zone colours + shell for bulk: easy. Best fit of the six. |
| Bolt | Male, hard-surface plates | all-metal zones with metalness 0.75 read well (`heroscout-lineup3q.png`); head is replaced by a modelled robot head (hides the face: no face-rig problem); plates as attached boxes on bones: easy. |
| Chef Sizzle | Male + beard + toque | toque, scarf, apron plate, oven mitt (scale on `hand_l`): easy; double-breasted jacket with rolled sleeves = zone colours + shell: medium. |
| Kickflip Kai | Male (a teen is NOT in the free pack: only the 1.82 m Superhero build; shrink 0.9 for a teen feel) + hair | cap, board on the back, cargo pockets: easy; the oversized hoodie needs a volumetric shell (hood, sleeves, belly pouch): medium-hard. |
| Sparkle | Female + Hair_Long (or Buns) | unicorn hood (partial sphere with horn, ears, mane tubes on `Head`), leggings zones, platform sneakers via foot scale: easy to medium; hoodie volume as for Kai. |

Faces stay serious; the friendly look has to be texture-driven (UNVERIFIED).

## 7. Performance (real GPU, own page, not the game's toon material)

- Load: both GLBs (7.6 + 8.1 MB) + 2 characters + 6 hair meshes + 4 PNG sets: 4.3 s cold, 0.9 to 1.8 s warm from a local server. Pack weight as shipped is heavy because of the PNGs: male body maps 1.4 + 4.3 + 3.2 MB, female similar.
- GPU memory (arithmetic, not measured): each 2048x2048 RGBA map with mips is about 22 MB, so body (base + normal + roughness) is about 67 MB per base, about 135 MB for both plus hair: too much for an i3 / 8 GB iGPU. Plan: 1024x1024 base + normal, drop the roughness map (constant), about 11 MB per base; export as JPEG / WebP for the download.
- 10 instances (SkeletonUtils.clone, all 6 designs, Jog / Sprint playing, with 6 primitive accessory meshes each): clone 33 to 44 ms for all ten; **88 draw calls** without shadows, **175** with a 2048 shadow map; 169,633 / 339,264 triangles (ground included); CPU+GPU time per frame (`render` + `gl.finish`) **3.9 ms** without and **5.7 ms** with shadows; 1 instance 0.74 ms. rAF stays at 60 fps (vsync locked, so headroom is the render time, not the fps). First frame after load had a 1.0 s stall in an earlier run (shader compile): call `renderer.compile` behind the loading screen.
- Per hero: 4 draw calls + accessories, 16k to 18k triangles; 12 players = about 200k, fine on this GPU per the numbers above, with LOD still advisable for the shadow pass.

## 8. Integration notes for Z1 / Z2

1. Pack once with three's `GLTFExporter` run in the existing headless-Chrome harness (SkinnedMesh + AnimationClips supported; embed textures, no new npm dependency): one GLB per hero with the mesh, the hair, textures at 1024 and the ~25 needed clips (rotation tracks + pelvis translation, float32 or quantised). NOT tried here; it is the first thing Z1 should prove. Alternative: change heroH5 to load one shared `clips.glb` and retarget per hero at runtime (the page does exactly this: `retargetClip`).
2. `heroes.json`: `"captain_0": { "yaw": 0, "height": 1.82, "clips": { "run": "Jog_Fwd_Loop", "aim": "Pistol_Aim_Neutral" } }`; the model faces +Z (glTF), no yaw fix needed (verified: heroes face the camera-right in side strips).
3. heroH5 limits to lift (read from `visuals.js`): no `sprint` role, no upper-body layer (aim is a full-body pose there), root-motion strip would freeze Death01 / Slide.
4. Per-vertex zone colouring is in `scout.html` (`addZones`, `clothMaterial`): bone-weight sums per zone, smoothstep 0.42 to 0.58, normal map faded out under cloth. It was done on MeshStandardMaterial; port to the game's `toon()` via `onBeforeCompile`.

## 9. Risks / unverified

- UNVERIFIED inside the real game (heroH5 loader, toon ramp, rim light, glider, weapons IK); everything above is in my own three page.
- Concept turnaround sheets did not exist yet: fit to the actual sheets is unjudged.
- Face friendliness / expressions; teen / regular proportions (Source tier only); strafe, backward, extra emotes (Pro tier content not downloaded or checked).
- Glide-hold arms are a procedural estimate; fist centre and weapon offsets after scaling hands x1.35 not re-measured; 1.8 m base used for teens.
- GLB packing (embed + downscale + clip subset) not tried; texture memory is arithmetic.
- Triangles per hero exceed 15k by 1k to 3k unless eyebrows are baked and hair trimmed; no LOD mesh in the pack.
- Free-tier counts: itch pages say 45 (UAL) and 42 (UAL2) free animations, the files contain 43 and 43 clips each (one is A_TPose).
- Hair "rigged to head bone" meshes carry the full 65-joint skin; binding them to the body's skeleton (bind to `body.skeleton`) worked in the renders.
- Chrome lock was shared with three other agents; two renders were redone after fixes (pelvis scale, camera), all other numbers come from the final batch (`out.json`).

## 10. Screenshots (`_dev\reference-shots\`)

`heroscout-lineup.png` (six designs, 7.3 heads), `heroscout-lineup-chunky.png` (head 1.25, hands 1.35, feet 1.25), `heroscout-lineup3q.png`, `heroscout-lineup3q-b-chunky.png`, `heroscout-faces.png`, `heroscout-run-jog.png` / `-run-sprint.png` (chunky) / `-run-walk.png` (8 frames over one cycle, side view), `heroscout-poses-air.png` (jump start / loop / land, roll, slide), `heroscout-poses-misc.png` (crouch, dance, interact, death), `heroscout-poses-aim.png` (pistol idle / aim / shoot / reload, hit), `heroscout-layer.png` (run + aim upper-body layer), `heroscout-glide-test.png` (procedural arms-up), `heroscout-bench10.png` (10 instances, shadows on).
