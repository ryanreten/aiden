# STYLE FIX PLAN (2026-12-07, after the realistic build)

## User feedback
"Fix the rough edges", "the graphics for the assets and everything is a bit like sandpaper", "look at fortnite and properly recreate it".

## Diagnosis (lead)
- SANDPAPER: the ambientCG textures are PHOTO SCANS. Tiled at 2-4 m with normal maps (+ R2's weathering blotches and ripples) they add high-frequency grain on every surface (speckled plaster, pebbly ground, grainy rock) and shimmer when the camera moves (aliasing). The Fortnite art style is the opposite: HAND-PAINTED surfaces with broad, soft value changes and little micro-noise; detail comes from SHAPES (bevels, chunky trim, planks with real gaps) and LIGHT (soft AO, rim, edge highlights). Fix = paint the surfaces smooth, not add detail.
- FACES: "realistic but simplified" reads stiff/uncanny. Fortnite-style = STYLISED: slightly larger expressive eyes, smooth skin with warm soft shading, small clean nose, defined lips, chunky stylised hair clumps.
- "Recreate Fortnite": we may NOT copy Fortnite (characters, map, names, logos, UI art, textures). We DO match its ART STYLE and GAME FEEL as closely as possible with original content (same quality bar).

## Fortnite art-style rules for this round (original content)
1. Surfaces: painterly, clean, low-frequency colour variation (large soft gradients, gentle hand-painted strokes), crisp edges; no visible grain at 2-10 m; normal maps subtle or none; texel detail only where it reads as a SHAPE (plank seams, brick outlines, roof tile rows, rock strata bands as broad painted stripes).
2. Shapes: chunky, slightly exaggerated, bevelled edges catching light; readable silhouettes.
3. Light: bright warm sun, saturated colours (a bit more than now), soft blue shadows, gentle AO, soft rim; nothing muddy or grey.
4. Characters: stylised humans with appealing faces (see above), clean materials (no grain), clear colour blocking.
5. Anti-aliasing matters: no shimmering edges or crawling textures.
6. Performance: Ultra-Fast stays ~60 fps on the Intel UHD; Balanced should get closer to 60 (today 44).

## Ownership (exact-string edits, Grep right before each edit, syntax check after each batch; backups tmp\*.before-style)
- S1 SURFACES: public/real.js (materials/textures), the R2 world material + texture-array shader code in public/visuals.js (ARENA_NOTES 'realR2' lists it), public/r3.js material kit (items/guns/builds), post-processing / anti-aliasing / tone mapping / grade in visuals.js, public/textures/* (may ADD generated painted textures; keep the ambientCG originals).
- S2 HEROES: public/heroes.js, public/r1glider.js (faces, hair, materials, Bolt's face, distant-hero LOD for fps).
- S3 FEEL + POLISH: public/game.js + public/index.html (NOT the hero-card code), server.js only if needed for a feature and only with tests: Fortnite-style game feel presentation (original): full-screen map on M with the bus route line and the next circle, bus route line on the minimap during the bus, storm phase banners with timers ("The storm is forming", "Storm shrinking"), cleaner pickup prompt (rarity card), elimination/knock feedback, the console warning 'THREE.Texture: Unable to serialize' (find the source), and any HUD overlap at 1280x720 / 1024x600.
Requests across owners: ARENA_NOTES.md under 'style-requests'.

## Keep green / evidence
Same as REAL_PLAN.md (harness `_dev\harness`, E2E `_dev\e2e`), ports S1 3960-3969/9660-9669, S2 3970-3979/9670-9679, S3 3980-3989/9680-9689. Screenshots to C:\Users\thisi\.claude\jobs\9fc45d8a\tmp\style\<agent>\ (before AND after, same camera), best 6 to `_dev\reference-shots\style-<agent>-*.png`. Compare against `Photos\` for STYLE.
