# ROUND 8 (lead, 2026-12-14) from _dev\REVIEW_2026-12-14b.md (avg 4.37; lowest Characters 4.2, VFX 4.2, Surface 4.3, Shape 4.3)
Goal: every area >= 4.5; Ultra-Fast stays steady 60 (now 59.9 fps p99 16.9); Balanced steady 60 on a quiet machine (now 56.3 fps, p95 33.3). Current build = .checkpoints\29-style7 (dist zip). Backups: _dev\backups-before-style8\.
Rules: same as STYLE_ROUND7.md (Sonnet; strict ownership; Grep before each edit; exact-string edits; node --check after each batch; CHROME LOCK + MEMORY; never delete project files; original art only; keep the 31 suites of _dev\runall6.ps1 green - run the ones you touch, each alone; BEFORE/AFTER real-GPU shots _dev\reference-shots\style8-<agent>-*.png; ARENA_NOTES 'style8<agent>'; honest report). No fps regression on Ultra-Fast (>= 59 fps, p95 <= 17 ms, CPU < 30% before; else A/B vs .checkpoints\29-style7).

## V1 WORLD (visuals.js world material/bake/decal regions, paint.js, r3props.js, r3stage.js) - review 1, 6, 8, 9, 10
- Sand + path fields: crisp painted wind ripples / pebble scatter instead of flat blurry streaks (no texture fetch if possible; cheap on Ultra-Fast).
- Teal walls: grey stucco blotches -> crisp patches or rain streaks.
- Truck: proper tyres with rims/treads, shaped cab (windows, grille, bumper).
- Lobby sandbags: seams, tied ends, less blob.
- Meadow decals: soft organic edge, no polygon cut-out or halo.

## V2 HEROES + GUNS (heroes.js, heroAnim.js, anim/, toy.js near-fade paths, r3guns.js) - review 3 (pistol), 4, 5
- Chef belt/pelvis panel, Sparkle torso specks + belly patch, mitten fists -> readable fingers/thumb on every hero (low tri), per-hero cheer variety (more than one source clip, or distinct procedural victory moves).
- Held gun: smooth 'nearA' fade like heroes (no dither).
- Pistol (and small guns) readable in third person: scale/silhouette/colour contrast.
- Lineup + close-up + cheer strips BEFORE/AFTER for all six.

## V3 PERF + END CARD + REAL FIGHT (game.js, index.html, _dev\e2e\*, visuals.js ONLY render-pipeline regions) - review 2, 3 (e2e), 7 + end-row name contrast
- Balanced steady 60: replace the muzzle PointLight with a uniform/sprite light; static or split world shadow map refreshed rarely; isolate W1 ground-shader cost on Balanced (GPU timer queries) and give Balanced a cheaper variant if needed. Measure ONLY on a quiet machine (CPU < 30% before AND watch mid-run); table per change.
- End card: richer background (not a flat block), no dead space on the solo card, remove the grey bar under the podium; player-name contrast in the result rows (dark gold on navy is unreadable).
- e2e real fight: a segment where the scripted human targets a bot (E2E_BOTS=3) and lands hits so hit ring, damage numbers, elim card and 'Popped!' are captured in real frames.
