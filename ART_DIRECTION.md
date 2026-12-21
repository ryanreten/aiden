# ART DIRECTION: "premium indie stylised party battle royale" (user request 2026-12-06: "high quality indie game, but also a Fortnite-style battle royale")

## 1. The target in one sentence
The gameplay and structure of a Fortnite-style battle royale (third person, bus drop, build, shrinking circle, loot rarities, last one standing) wearing the polish and cohesion of a high-quality indie game: one confident art style, painterly warm lighting, hand-painted-looking surfaces, chunky readable shapes, restrained effects, a UI that feels designed, and sound that fits. Mood references (feel, not copying): toy-like readability (Fall Guys, Overcooked), painterly lighting (Sable, Hades), clear shape language (Kenney/Quaternius-style stylised kits). The user's own generated sheets in `Resources photo\new\` and the item sheet are THE style target.
Originality rule stays: no Epic/other-game IP, no real brands, no private photos.

## 2. The five principles (every agent, every asset, every UI change)
1. COHERENCE over detail: one shape language (chunky, rounded, bevelled), one shading model, one light direction, one palette. A simple object in the right style beats a detailed one in the wrong style.
2. READABILITY: silhouettes recognisable from 30 m; value hierarchy: players > loot / interactables > buildings > ground > sky. Nothing in the world may be brighter or more saturated than a player or a rarity beam.
3. PAINTERLY, NOT PHOTOREAL: soft gradients, subtle hand-painted grain, baked ambient occlusion, soft cool shadows, gentle rim light. No noisy PBR scans, no harsh specular, no mixed texel density.
4. MOTION WITH INTENT: 12 animation principles (anticipation, follow-through, squash and stretch, easing, arcs, secondary motion); UI motion 120-200 ms ease-out; world motion slow and calm (wind, clouds), combat motion crisp.
5. RESTRAINT: few effects, each readable; post-processing subtle (soft bloom on lights only, gentle grade, mild vignette). If an effect hides gameplay, cut it.

## 3. Colour script
Sky: saturated cyan (zenith) to pale warm horizon, soft white clouds. Ground: warm tan sand (never white or orange-brown mud). Buildings: plaster cream / coral red / sky blue / sunny yellow / olive. Rock: warm red-orange strata. Accents: teal, coral, sunny yellow, soft purple (UI and loot). Neon cyan/magenta ONLY for the circle edge and tile edges. Shadows: blue-violet, never grey or black. Saturation cap: nothing above the hero accent colours. Rarity colours fixed: grey, green, blue, purple, gold.
Per-scene check: squint test (blur the screenshot: you must still see player, loot, ground, sky as four separate value groups).

## 4. Materials and textures
Toon ramp with 5-8 soft steps (done) + baked AO in vertex colours + one small shared detail texture per material family (plaster, wood, rock, sand, metal, roof), 256 px tiling, hand-painted look (soft strokes, slight colour variation, gentle edge wear), same texel density across the world. Recolour imported assets to the palette (vertex colour tint or texture tint) instead of using their native colours. Windows: warm lit at dusk look + faint sky reflection. Water-free world: the void is a cloud sea.

## 5. Characters
Chunky proportions (head about 1/4 of body height), big expressive eyes, simplified hands, thick soft clothing shapes, 3000-12000 triangles, the SAME shading ramp and rim light as the world, no outlines unless used everywhere. The user's art sheets are the target; GLB heroes made from them replace procedural ones. Stand-in characters (from free packs) must be recoloured to the hero palette and are temporary.
Animation: run cycle with foot-plant and body twist, anticipation on jumps and shots, squash on landing, weighty dive, floaty glide, readable dance; weapon always in the hand, barrel along the aim line.

## 6. VFX
Shape-based sprites (stars, rings, puffs, streaks), colour-coded (rarity, damage type), short life, pooled, capped. Muzzle flash barrel-sized; impacts match the surface (sand puff, wood chips, metal sparks); elimination = confetti burst + light beam; tile collapse = dust ring + falling chunks. No full-screen flashes except a short soft damage vignette.

## 7. UI language
Bright blue glass panels (the locker look), rounded corners 14-22 px, white/yellow selection outlines, Lilita One (display) + Nunito (body), an 8 px spacing grid, at most 3 type sizes per screen, safe margins, AA contrast, one icon style (flat with soft inner shadow), motion 150 ms ease-out, HUD minimal in combat (health, shield, ammo, hotbar, compass, minimap, callouts). Every screen (loading, lobby, pause, end, spectate) uses the same components. Tips on the loading screen. No dead buttons.

## 8. Audio
Soft, rounded, slightly cartoony synthesised sounds; consistent loudness hierarchy: own gun > own hits / pickups > nearby players > world ambience; the theme loop is the lobby voice. Footsteps by surface, build/break by material, kill chimes rising.

## 9. Asset intake rules (free packs, user GLBs, generated textures)
Every imported asset passes a STYLE CHECK before use: matches the chunky shape language, can be recoloured to the palette, texture style compatible (or replaced by our detail texture), triangle budget respected (props <= 2,000, buildings <= 8,000, heroes <= 12,000), loads in the stock GLTFLoader, licence recorded in `CREDITS-assets.md`. Prefer ONE or TWO coherent packs over many different ones. Reject mismatched styles even if they look good alone.

## 10. Style audit (Gate B; lead + a fresh reviewer agent, scored 1-5 each, average >= 4 to ship; evidence = real-GPU screenshots compared against the user's sheets)
Cohesion | silhouette readability | palette discipline | lighting and shadow quality | material quality | character quality | animation polish | VFX clarity | UI consistency | audio fit. Any score <= 2 blocks the release and becomes a fix task with an owner.
