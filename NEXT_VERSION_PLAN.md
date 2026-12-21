# NEXT VERSION PLAN (written 2026-12-07 for a hand-off to another account)

## 1. What the user asked for (latest, in order)
1. 2026-12-07: "take the following screenshots and try making that a part of the game and the effects more realistic and match the realistic graphics" -> folder `Photos\` (13 images, ALL from Fortnite: a lush painterly bush, the Victory Royale HUD, two glider-over-town shots, the old lobby with a glowing pedestal, pickaxe fight, glider over farms, a barn interior with glowing ammo, glider over a lake).
2. Answers (AskUserQuestion): WORLD = "Keep desert, make it realistic"; HEROES = "Stylised-realistic heroes" (replace the cute toy heroes).
3. "use more of the style and also make it with unity or some other tool that i can run on i3 with 8 gb in windows 11".
4. "prepare a handoff to another account with the plans and your next steps".

## 2. Hard rule about the screenshots
They are Fortnite (Epic) material: never copy them, their textures, models, logos, names ("Victory Royale", "Fortnite"), or exact UI art into the game. Use them as a STYLE TARGET only and rebuild every quality with original art. This matches the user's standing "original art only" rule. The `Photos\` folder must never be shipped (it is outside `public\`, keep it that way).

## 3. What "the style" means, taken from the references (the target list)
- Lighting: strong warm sun, long soft shadows, saturated deep-blue sky with painterly streaky clouds, ambient occlusion in creases, gentle bloom, slight atmospheric haze on distant hills.
- Materials: painterly-realistic textures with real detail at mid scale (wood planks with grain, rock strata, plaster, sand ripples), soft not noisy; the ambientCG textures in `_dev\assets-staging\textures` NOW FIT (they were rejected for the toy look).
- Foliage: dense leaf-card shrubs and trees that sway (the bush reference), grass/tuft clumps; for the desert: sagebrush, desert willow, palms, agave, cacti with real shading, dry grass tufts.
- Heroes: stylised-realistic humans (~6.5 heads tall), detailed outfits (straps, pouches, folds), realistic shading; our own 6 designs (Captain, Nova astronaut, Bolt robot, Chef, Kai skater, Sparkle unicorn-hoodie). Animations with weight.
- Glider: a handlebar glider held overhead with both hands (original design), wing panels, small thrusters.
- Lobby: dark-blue stage, the hero centred on a glowing cyan pedestal, empty party slots marked with "+", a matchmaking panel (yellow header) at the right, level/XP card at the left. Original texts and layout details.
- HUD: compass strip top centre with degrees; minimap top right with the zone circle, under it timer / players alive / eliminations; network stats small top left (ping, packet loss); kill feed left; health (green) + shield (blue) bars with numbers bottom centre; ammo count above; build pieces (4) + weapon slots with rarity-coloured backgrounds bottom right; material counters (wood/stone/metal) right side; victory banner "#1 Birthday Royale!" in a slanted banner.
- Effects: muzzle flash with a short light, bullet tracers, impact sparks / dust / wood chips by surface, glowing loot (ammo boxes glow with rarity), storm as a purple swirling wall, landing dust, heal/shield particles, elimination effect.

## 4. ENGINE DECISION (needs the user's final yes; recommendation first)
The user's laptop: Windows 11, Intel i3, 8 GB RAM, Intel UHD integrated graphics. It is a WORK laptop: the user must install any engine themselves (an agent must not download-and-run installers on it), or use a personal PC.

| Option | Runs on i3/8 GB? | Install | Friends abroad | Realistic look | Effort |
|---|---|---|---|---|---|
| **Godot 4 (RECOMMENDED)** | Yes, comfortably (editor ~150 MB, single exe, starts in seconds) | Download one zip from godotengine.org, no account, free (MIT) | Export a Windows .exe (they download and run) and/or a Web build; built-in multiplayer (ENet/WebSocket), headless dedicated server export | Good with the Forward+/Mobile renderer (real PBR, SDFGI/SSAO, volumetric fog, GPU particles); use the Mobile renderer on the Intel UHD for 60 fps | Full client rewrite (GDScript), server can stay Node (switch socket.io -> plain WebSocket JSON) or move to Godot headless |
| Unity 6 (URP) | Editor works but SLOW: 8 GB is the minimum, imports/compiles take minutes on an i3 | Unity Hub + editor 8-15 GB, Unity account | Windows build; WebGL build heavy; Netcode for GameObjects | Very good (URP, huge free asset store incl. stylised packs) | Full rewrite (C#), heavier tooling, slowest iteration on this laptop |
| Unreal 5 | NO (needs 16-32 GB, strong GPU) | 50+ GB | | Best | not feasible |
| Stay in the browser (Three.js, current) | Yes (already 60 fps on Ultra-Fast) | none | friends just open a link / run the zip | Can go much further (PBR textures, foliage cards, better lights), but browser limits remain | No rewrite; fastest path to a better-looking version |

Recommendation: **Godot 4** if the user wants a "real game engine" (it is the only engine that runs well on this laptop and is free with no account). Keep the current browser game as the playable fallback until the Godot version beats it. If the user prefers zero installs and speed, push the browser version toward the reference style instead (sections 3 and 6 apply to both).

## 5. If Godot: migration plan
Phase G0 (user, 10 min): download Godot 4.x "Standard" (not .NET) for Windows from godotengine.org on a PERSONAL machine or with work-IT approval; unzip to e.g. `C:\Users\<you>\Godot\`; tell the assistant the path. The assistant then writes .gd/.tscn/.tres files as text and runs Godot headless (`--headless --script`, `--export-release`) for checks, only with the user's permission for that exe.
Phase G1: project skeleton `aidens-birthday-royale-godot\` (new folder, never touch the old one): third-person controller (camera boom, sprint, jump), desert terrain test level, Mobile renderer, 60 fps check on the laptop.
Phase G2: port gameplay rules from `server.js` (tiles/zone/loot/weapons/building/bots/difficulty/awards are all documented in the code + tests): networking = Node server kept, protocol switched to JSON over plain WebSocket (Godot `WebSocketPeer`), OR Godot headless server with `MultiplayerAPI` (decide in G2; keeping Node keeps 27 test suites useful).
Phase G3: art per section 3 (realistic desert, PBR textures from ambientCG CC0, foliage cards, stylised-realistic heroes modelled procedurally or from CC0 humanoid bases such as Quaternius/Kenney animated characters re-dressed; Mixamo-style animation sets only if licence allows), HUD/lobby per section 3.
Phase G4: export Windows .exe + Web, online test with friends (Render / Host Online on a personal PC as today).

## 6. If staying in the browser: next round (3 Sonnet agents max, same contract style as TOY_PLAN.md)
- R1 HEROES: stylised-realistic humans in heroes.js (same API, ~8-12k tris), detailed outfits, normal-mapped details baked procedurally; handlebar glider held overhead.
- R2 WORLD: realistic desert: PBR MeshStandardMaterial with ambientCG textures (Ground093C/109 sand, Rock061, Plaster003, Planks037A, RoofingTiles013A, MetalPlates013, Bricks084; already resized in `_dev\assets-staging\textures`), leaf-card desert shrubs/trees that sway, dry grass tufts, deep-blue sky with painterly clouds, warm sun, SSAO on Balanced+, haze. Replace toy.js usage with a new `real.js` material module. Kenney Survival/Nature models from the scout list may be used where they fit after re-texturing.
- R3 EFFECTS + UI: muzzle light, tracers, surface impacts, purple swirling storm wall, glowing loot, landing dust; HUD + lobby re-laid-out per section 3 (original art/text, "#1 Birthday Royale!").
- Lead: verify (27 suites, E2E, fps on Ultra-Fast/Balanced), package.

## 7. Next steps for whoever continues (in order)
1. Ask the user ONE question: Godot 4 (recommended) vs stay in the browser vs Unity (explain the table in section 4 briefly). Do not install anything yourself.
2. If browser: launch R1/R2/R3 (section 6) with a contract doc like TOY_PLAN.md (ownership, keep-green list, ports, evidence), then verify and package.
3. If Godot: user does G0; then G1 skeleton with 60 fps check on the laptop before anything else.
4. Always: keep `dist\AidensBirthdayRoyale.zip` (toy build) + older zips as fallbacks; never delete; never use the Photos images in the game.
