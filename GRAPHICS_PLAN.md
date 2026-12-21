# GRAPHICS PLAN (pass 3): make it look and feel better, keep it fast

User wants: better lighting + colour grading, better character animation feel, clouds / void / particles, better UI + effects. All art original.
Target hardware: a weak i3 laptop with integrated graphics, one Chrome tab, 4 players + up to 11 bots. Esc menu has a Graphics toggle
(Balanced / Ultra-Fast, stored per laptop). Every new cost must be switchable: Ultra-Fast must be at least as cheap as today.
Never delete files. Backups before editing: copy to `C:\Users\thisi\.claude\jobs\9fc45d8a\tmp\<file>.before-gfx.*`.
node: `C:\Users\thisi\AppData\Local\node-portable\node-v26.13.1-win-x64\node.exe` (PowerShell, Start-Process with redirected output + timeouts, one process at a time).

## Agent A: `public/visuals.js` only
1. Lighting + grading: warm low-ish sun (golden-hour feel without going orange), hemisphere sky/ground tuned for sand, slightly stronger
   contact shadows (shadow map follows the player as now; 2048 in Balanced, 1024 in Ultra-Fast), rim light on characters kept.
   Post-processing in Balanced only: EffectComposer + RenderPass + UnrealBloomPass (low strength ~0.45, threshold ~0.85 so only neon edges, windows,
   LEDs, muzzle flashes, the zone wall and loot beams bloom) + a final grading pass (ShaderPass: slight saturation +8%, gentle S-curve contrast,
   warm highlights / cool shadows, subtle vignette). Use the three/addons paths already in the import map (`three/addons/postprocessing/...`).
   Render at half-resolution bloom. Expose `setQuality('balanced'|'fast')` or reuse the existing graphics toggle API (find how game.js switches it);
   in fast mode skip the composer entirely and render directly.
2. Sky / void: soft gradient sky dome (deeper cyan at zenith -> pale at horizon), a big soft sun disc + glow, 2-3 layers of slowly drifting
   cloud puffs ABOVE and a slowly scrolling cloud sea far BELOW the floating tiles (instanced puffs or a big textured plane with alpha), faint
   light shafts are optional (skip if costly). Distant decorative floating rock islands (3-6, very low poly) around the arena edge to sell depth.
3. Particles (shared pooled system, no per-frame allocation): sand dust puffs on landing / sprint, tiny drifting dust motes near the camera,
   tile-collapse debris (rocks + sand chunks falling with the tile, plus a dust ring on warn), confetti on chest/pinata open (exists: keep),
   better muzzle flash (star sprite + short light), bullet impact sparks on solids and sand puffs on ground, shell casings optional,
   harvest chips (wood/stone/metal coloured), hit sparks on players, elimination burst (confetti + light beam up). Cap total live particles (e.g. 600 Balanced / 200 Fast).
4. Character feel (only in visuals.js; heroes.js animation is good, do not rewrite it): add a soft blob shadow under every character when the
   shadow map is off (fast mode), squash-and-stretch on landing (scale wrap briefly), a short emissive pulse when shield is up (if easy), and a
   speed-line/trail effect while skydiving. Keep `animateCharacter` API the same.
Verify: syntax check, `node --import ./register.mjs arenaVisualsTest.mjs` in `C:\Users\thisi\.claude\jobs\9fc45d8a\tmp\harness` (keep 44/44),
and one headless Chrome look pass (copy `tmp\qa6\run.mjs`; ports 3620/9400; own profile under `tmp\qa10\`) in BOTH quality modes: lobby, arena
overview, a town close-up, a firefight with bots, skydive. View the screenshots and judge honestly; report fps text from the HUD in both modes.

## Agent B: `public/game.js` + `public/index.html` only
1. Hook the new effects at the right game events (call the visuals agent's functions only through `V.fx.*` guarded with `if (V.fx.xxx)`):
   landing dust, sprint dust, impacts (from 'shot' events: ground vs solid vs player), harvest chips, tile-warn dust ring, elimination burst, muzzle flash.
2. Camera feel: subtle FOV kick on sprint (+5), small camera shake on nearby explosions / landing hard / getting hit (decays fast, max 0.15 m),
   smoother third-person follow (critically damped spring), no shake while ADS.
3. HUD / UI polish (keep every element id + handler; the lobby is already the blue 'locker' style): animated damage numbers (pop + rise, crit/headshot yellow),
   hit marker on the crosshair (white, red X on elimination), kill feed with weapon icons (simple inline SVG glyphs), elimination banner "ELIMINATED <name>",
   shield/health bars with smooth drain + chip animation, storm/zone timer pill pulse when < 10 s, bigger readable fonts at 1280x720 and 1024x600, a tiny
   per-hero portrait (coloured circle with the hero's initials) in the player list and on the end screen, victory screen confetti in CSS.
Verify: syntax check, `node --import ./register.mjs clientTiles.mjs 3596` in the harness folder (keep 37/37), plus one headless Chrome pass
(ports 3630/9410; own profile under `tmp\qa11\`) that takes screenshots of the HUD during a fight with bots, the kill feed, the end screen, and the lobby at 1024x600.

Both: be token-efficient (grep, batch edits, no full-file rereads), append choices to `ARENA_NOTES.md` under 'gfxA' / 'gfxB', and report concisely:
what changed, exact test counts, screenshots viewed with an honest judgment, anything unverified.
