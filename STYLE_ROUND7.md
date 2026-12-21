# ROUND 7 (lead, 2026-12-14) from _dev\REVIEW_2026-12-14.md (avg 4.15; only Animation moved to 4.5)
Goal: every area >= 4.5, heroes + run professional, Ultra-Fast AND Balanced steady 60 fps on a quiet machine. Current build = .checkpoints\28-style6 (dist zip). Backups: _dev\backups-before-style7\.
Rules (all agents): Sonnet; strict file/region ownership below; Grep before each edit, exact-string edits, `node --check` after each batch; CHROME LOCK (_dev\chrome.lock, one headless Chrome at a time, wait if < 15 min old and not yours, never overwrite another agent's lock) + MEMORY (>= 800 MB free before Chrome); never delete project files; original art only (Photos\ = style target only); keep all 31 suites green (_dev\runall6.ps1 names) - run the ones you touch, each alone; BEFORE/AFTER real-GPU shots to _dev\reference-shots\style7-<agent>-*.png; ARENA_NOTES.md section 'style7<agent>'; honest final report (verified vs not). No frame-time regression: Ultra-Fast must stay >= 58 fps p95 <= 17 ms (e2eFull fast, E2E_BOTS=0 E2E_STORM=1 E2E_GROUND=50, CPU < 30% before).

## W1 WORLD LOOK (public/visuals.js world/material/bake regions, paint.js, real.js, r3props.js) - review items 1, 4, 5, 6
- Ground: crisp painted tile/sand layer instead of flat rust, narrower decal edges, cheap instanced grass tufts (respect tiers).
- Shadows: hue-preserving multiplicative tint (no navy smear), soft edge, fade past ~35 m.
- Walls/containers: weathering band, stucco decals, container doors + handles; NO collider-less props (code review: wall props without colliders - fix by making them flat decor or adding solids with W3's agreement via server.js? -> make them flat decor).
- Check the 'stepped teal house' at fast-20261214-0001\fast-10 (x 800-1130): ruin or bug; fix if bug.
- Must not cost fps (measure Ultra-Fast + Balanced before/after).

## W2 HEROES (public/heroes.js, public/heroAnim.js, toy.js hero 'near' fade only) - review items 2, 3
- Bodies less slim/stiff: thicker limbs/torso volume, chunkier toy proportions, fix coat/skirt cutting through legs. Keep tri budget + LOD + lite twin.
- Per-hero idle + cheer/emote from the UAL mocap pack (ual-pack.bin; add clips there if needed, CC0) retargeted like run; build/hit one-shots polish.
- Close-hero camera fade: replace screen-door dots with a smooth alpha fade (or snap) for heroes only.
- Strafe: reduce strafe foot slide (e.g. mirrored/sidestep synthesis from Walk/Jog, or procedural crossover) - measure with _dev\harness\z2\footLab.mjs.
- Side-by-side BEFORE/AFTER lineup + idle/cheer/run strips for all six heroes.

## W3 PERF + HUD/FEEL (public/game.js, public/index.html, visuals.js ONLY render-pipeline regions: post/DYN/shadow-map/governor/applyPostTier - coordinate in ARENA_NOTES; NOT material/bake code) - Balanced 60 + review items 7-10
- Balanced steady 60 on a quiet machine (now 54.2 fps, p95 33.3): profile with GPU timer queries (see ARENA_NOTES 'style5-bisect' probe), then cheaper path (static world shadow map refreshed rarely, fewer draws, DYN floor, cheaper content shader variant for Balanced). Report numbers per change.
- HUD: Gloom title must not overlap the compass; guard 'UNDEFINED LEFT' in the elim card (game.js ~4423); pause key list >= 13 px; podium not clipped by end card, hero foot not over the '1'.
- Build-edit grid: bright tile outlines, clear cut-tile fill, confirm effect.
- Combat VFX: bigger muzzle flash/tracer/impact readability; add a 2-bot fight segment option to _dev\e2e (E2E_BOTS=2) and show fight shots.
- Restore weakened tests where cheap (CODE_REVIEW_round5 list), without making them flaky.
