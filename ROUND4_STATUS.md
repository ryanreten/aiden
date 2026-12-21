# Round 4 status (updated 2026-12-04 ~11:30)

Contracts / notes: FIX_PLAN.md, ARENA_NOTES.md ('server4', 'clientA4', 'clientB4', 'visuals4a', 'visuals4b').
Last PACKAGED build: dist\AidensBirthdayRoyale.zip (12-03 22:00). The project folder now holds round 4 (all 5 agents finished; lead verification + packaging in progress).

## What each agent delivered (their own reported numbers; lead re-verification pending)
- Server: build levels (lvl 0..8, y derived from lvl, support / reach rules, over-void pieces persist), jitter-tolerant move budget (0 false corrections vs 23 before), lobby roam relay (lpos / lobbyPos 10 Hz), hitscan limited to tiles the ray crosses, perMessageDeflate off, bandwidth about halved (958 -> 460-560 B per snapshot), Render package (render.yaml + ONLINE.md in aidens-birthday-royale-UPLOAD), arc-chain-through-walls fix. Tick p95 target (< 4 ms) met in only 3 of 7 runs on a shared machine.
- Client A: movement works without pointer lock + corner slip + stuck fixes, build levels client (buildReason mirrors server), websocket-first, snapshot interpolation (adaptive 100-250 ms), soft `correct`, graphics tier cycle (Auto/Ultra-Fast/Balanced/High).
- Client B: new Fortnite-style lobby with hero images, theme music loop (Web Audio), pre-game roam, countdown overlay, dive/glider feel, end-screen podium, weapon images in the hotbar. Known issue: prompt box overlaps the hero in bus/dive/glide.
- Visuals 1: skinned heroes (2 draws each), no-MSAA post chain, bake queue, pre-warm, Auto governor. Ultra-Fast 60 fps in game; Balanced ~57 fps best case on a contended machine. Not done: tile merging / instancing / LOD, hero fidelity vs the reference sheets, countdown hitch 200-270 ms.
- Visuals 2: GPU wind/sway, smooth shading ramp, AO, 7 new toy-gun models, birds, light shafts, cloud shadows. Not done: bus / crate / chest / pinata alignment to the user's sheets.

## Lead steps
1. [running] full regression on a quiet machine (tmp\runall3.ps1 -> tmp\r8-*.txt).
2. Real-GPU FPS (tmp\qa15\perf.mjs) per tier on a quiet machine.
3. End-to-end check of the new lobby + build levels against the live server in headless Chrome (real GPU).
4. Sync public/ + server.js to dist\AidensBirthdayRoyale and aidens-birthday-royale-UPLOAD (UPLOAD copy of server.js/public is stale: re-sync before anyone uploads), rezip with --exclude, boot unzipped copy with bundled node, update TESTER GUIDE.txt (CRLF) + MORNING_REPORT.md, checkpoint 20.
Never delete files; never run the tunnel on the work laptop; do not deploy for the user.

## 2026-12-04 12:30 FINAL: all 5 agents finished, lead verified (see MORNING_REPORT.md), package dist\AidensBirthdayRoyale.zip rebuilt and boot-tested, UPLOAD folder synced. Open items: real 60 fps confirmation on a quiet machine, tile merging, countdown hitch, hero fidelity, bus/crate/chest alignment, textures/sky/logo images.
