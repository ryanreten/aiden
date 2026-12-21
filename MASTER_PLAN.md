# MASTER PLAN: Aiden's Birthday Royale -> a polished, smooth, online-ready party game (written 2026-12-06)

## 0. Goal and "done" definition
A 4-player (+ bots) Fortnite-style party battle royale that (1) looks like the user's generated art (3D heroes from their own GLB files, their weapon art, desert arena), (2) runs smoothly (60 fps on Ultra-Fast/Auto on the user's Intel iGPU laptop, no popping, no stutter, no camera shake), (3) plays well online with friends in Malaysia and Kerala (Render Singapore or the free tunnel), (4) feels like a real game (controls, HUD, difficulty, awards, audio).
DONE = every item of the Release Checklist (section 6) is ticked with evidence, and the user has played one real match with friends.

## 1. What is true right now (2026-12-06)
Verified (lead, round 4): 22 test suites green (movement, building levels, network, lobby+music, lag, bots, visuals). Packaged: `dist\AidensBirthdayRoyale.zip` (round-4 build). NOT yet in the zip: round-5 work + checkOnline tools.
User feedback: "looks bad", hero images only on menus (they want 3D heroes like the art), glitchy (popping, stutter, shaking, wrong animation), must work abroad.
Open facts: real 60 fps not confirmed (a Windows ShellHost process sometimes eats a core during measurements); Render never deployed; user's GLB hero files do not exist yet; textures/sky/logo/HUD images not made yet.

## 2. Hard constraints (learned the hard way)
- Usage allowance: 5 parallel agents exhausted the 5-hour limit THREE times. Rule: at most 3 agents in flight after Phase A; each agent <= ~350k tokens; stop and resume after resets (agents keep their saved work).
- File conflicts: game.js / visuals.js / server.js are big and shared. One OWNER per region per phase; exact-string Edit only; never Write a whole existing file.
- Verification by the lead, not by trust: after every phase the lead re-runs the suites alone on a quiet machine, and reads real screenshots.
- Safety: work laptop: no tunnel here, no deploys/pushes for the user, never delete files, original art only, no private photos in the game.

## 3. Phases, owners, gates

### PHASE A (IN FLIGHT, 5 agents) = round 5
| Agent | Scope | Files | Exit evidence |
|---|---|---|---|
| H | load user's GLB heroes (public/heroes/*.glb) with clip mapping, fallback to procedural | visuals.js (hero branch), game.js (preload hook), index.html (hero card) | heroGlbTest + real-GPU screenshots with stand-ins |
| G1 | picture popping (explicit tiers fixed, Auto = measure once then hold, smooth resolution) + stutter timeline & fixes | visuals.js (governor/post/prewarm/bake), game.js (menu), index.html (menu text) | governorTest, before/after frame-time numbers |
| G2 | camera shake/jump measurement + fixes; hero animation / weapon-hold fixes | game.js (camera), heroes.js | deterministic camera tests, screenshots of poses |
| S | bot difficulty Easy/Normal/Hard, per-player stats, end-of-match awards | server.js | difficultyTest, awardsTest, regression |
| C | wheel weapon cycling, sens + SFX sliders, spectator HUD, difficulty UI, awards UI, compass, kill callouts, crosshair bloom, audio | game.js, index.html, sfx.js | featuresTest + screenshots |
Spec files: ROUND5_PLAN.md, FEATURES_R5.md. Lead already shipped: checkOnline.mjs + Check Online.bat, Singapore region + ONLINE.md part 2b, README update, HERO_MODELS_GUIDE.md, ASSET_PROMPTS.md.

### GATE A (lead, when >= 4 of 5 have reported)
1. Syntax: server.js, game.js, visuals.js, heroes.js, sfx.js. 2. Run ALL suites alone (list in section 5). 3. Quiet-machine real-GPU numbers (`qa15\perf.mjs`, `qa19\feel.mjs`; check CPU load first; 3 runs). 4. Real Chrome walkthrough screenshots: lobby, roam, countdown, bus, dive, glide, landing, ground fight, building tower, tile collapse, end screen with awards, pause menu. 5. Fix integration breakage (two agents touched game.js). 6. Sync + zip + boot test + checkpoint + report. 7. Ask the user to try it (Ctrl+F5) BEFORE Phase B starts: their reaction decides Phase B priorities.

### PHASE B (after Gate A, max 3 agents at once)
| Agent | Scope | Why |
|---|---|---|
| B1 draw-call diet | merge per-tile ground/slab/content meshes, instance repeated props, distance culling, fix the 200-270 ms hitch when tiles first draw at the countdown | Balanced is capped by CPU draw submission (300-650 calls); biggest remaining FPS lever |
| B2 art alignment | Party Bus, PARTY DROP crate, chest, piñata aligned to the user's reference sheets (sizes fixed by server boxes); apply user textures / sky / logo / HUD images when they exist (ASSET_PROMPTS.md); hero fidelity of the procedural fallback to the sheets | "looks like the art" |
| B3 abroad resilience | reconnect/rejoin mid-match (same name within 60 s keeps the hero and inventory), spectator late join, server snapshot-rate adaptation under CPU load (0.1 CPU Render), clock-skew tolerance, visible lag/connection indicator with colour, "reconnecting..." overlay, tab-hidden handling, protection against a stuck lobby when the host leaves (host migration) | friends abroad on bad connections |
Region ownership in Phase B: B1 = tile bake / world meshes in visuals.js; B2 = props/models/textures in visuals.js + index.html assets; B3 = server.js + connection code in game.js. If B1 and B2 would collide in visuals.js, run B2 after B1.

### GATE B (lead + independent review)
Same suites + quiet-machine fps + screenshots; PLUS an independent code review by a fresh agent that has not seen the work (diff of game.js / server.js / visuals.js vs the round-4 checkpoint `.checkpoints\20-round4`) looking for bugs, leaks (geometries/textures/listeners), races, security (input validation in socket handlers, no eval, no path traversal in static serving), and dead code; fixes by the owner agents.

### PHASE C (user-dependent, in parallel with A/B)
1. User makes hero GLBs (HERO_MODELS_GUIDE.md); sends "hero files are ready"; lead checks size / triangles / skeleton / clips and tunes heroes.json. 2. User generates textures / sky / logo / HUD images (ASSET_PROMPTS.md); lead converts + integrates (B2). 3. User tests online: easiest first = `Host Online.bat` on a personal PC + `Check Online.bat` for each friend; then Render (ONLINE.md, Singapore). Report ping numbers back; tune.
4. Optional second tool (Antigravity/Gemini): safe pattern = own files per tool, shared written plan (this file), tests as referee, put the project in git first.

### PHASE D (release)
Freeze, final suite + fps + screenshots, package, TESTER GUIDE + READ ME + ONLINE.md final, MORNING_REPORT honest gaps list, checkpoint, hand-off: what the user clicks to play, host, and update.

## 4. Agent roster and models
Implementation agents = Sonnet (cheap, fast, good at scoped edits). Independent review at Gate B = a fresh agent with different instructions (Opus only if the budget allows; otherwise Sonnet with a stricter checklist). Mechanical checks (file counts, link checks, syntax) = the lead or Haiku. The lead keeps: plans, contracts, verification, packaging, honest reporting.

## 5. The test ladder (run alone, quiet machine; harness `C:\Users\thisi\.claude\jobs\9fc45d8a\tmp\harness\`)
Server (`node X.mjs`): tilesTest 37, tilesTest2 30, lootTest 21, lagTest 11, botsTest 19, buildTest 46, moveJitterTest 13, lobbyRoamTest 16, netTest (ordering check flaky by design), renderCheck 9, arcLosTest 9, walkTest 3, orderCheck 6, difficultyTest, awardsTest. Client (`node --import ./register.mjs X.mjs [port]`): clientTiles 37, gliderTest 12, runAroundTest 44, buildClientTest 54, clientNetTest 38, dropTest 34, arenaVisualsTest 48, gfxAFxTest 11, governorTest, heroGlbTest, featuresTest, jitterDeterministic. Real GPU: perf.mjs, feel.mjs, e2eFull.mjs (new).

## 6. Release checklist (each needs evidence)
[ ] 60 fps on Ultra-Fast and Auto on the user's laptop (number, 3 runs, quiet machine) [ ] no frame > 60 ms after loading in a 3-minute match [ ] no picture popping (explicit tier fixed; Auto stable) [ ] camera steady (metrics) [ ] heroes: GLB loads or procedural fallback looks good [ ] weapons in hand correct [ ] building up in levels works with the server [ ] online: Check Online.bat result for a real remote friend [ ] reconnect works [ ] awards + difficulty + compass + callouts + wheel + sliders + spectator [ ] audio plays (user confirms) [ ] zip boots from its own runtime [ ] guides accurate [ ] honest gaps list.

## 7. Risks and mitigations
Usage limit (stagger agents, resume after reset, keep contracts in files) | noisy CPU (check load; 3 runs; report spread) | game.js conflicts (regions + exact edits + syntax check after every batch) | user assets late (procedural fallback always on) | Render free-tier CPU too slow (B3 adaptive snapshot rate; tunnel as plan B) | scope creep (anything not on this plan goes to the backlog list below).
Backlog (not planned): dedicated textures for all tiles, more maps, ranked stats, cosmetics shop, mobile touch controls.

## 8. VERSION 2.0 definition (added 2026-12-06 at the user's request: "increase the quality a lot, I want the next version")
Release name: **Aiden's Birthday Royale 2.0** (package `AidensBirthdayRoyale-2.0.zip`; version shown in the lobby corner and `READ ME FIRST.txt`; package.json stays untouched).
Quality bar (measurable, all checked at Gate B): (1) heroes: user's GLB models when present, otherwise the best procedural fallback; (2) world: textured surfaces (user textures or CC0 packs), richer props, animated; (3) feel: no popping / stutter / shake, 60 fps Ultra-Fast + Auto on the user's laptop; (4) game depth: round-5 features (awards, difficulty, compass, callouts, spectator, wheel, sliders, audio); (5) online: reconnect, lag indicator, Singapore/Render or tunnel, Check Online; (6) polish: consistent UI language, loading screen with tips, no dead UI, accurate guides.
2.0 additions beyond Phase A/B (queued for Phase B2/B4, max 3 agents at once):
- B4 "world quality": detail textures + normal-style shading on plaster/wood/rock/sand, richer house variety (balconies, awnings, shutters), more props per tile kind, better tile edges, sky/clouds from the user's images, AO baked everywhere. Source: user's generated textures/sky, or CC0 packs if the user allows downloads (see question to the user).
- B5 "hero quality": GLB heroes from the user; for any hero without a GLB, upgrade the procedural fallback toward the sheets (hats, faces, outfit colours).
- B6 "game feel": hit stop on eliminations, damage vignette, low-health pulse, better footsteps and weapon sounds, victory sequence, loading tips, lobby polish.
Version stamping and release notes are done by the lead at Gate B (edit index.html/game.js title + READ ME + a RELEASE_NOTES_2.0.md listing every change and every known gap).

## 9. ART DIRECTION (user, 2026-12-06: "high quality indie game, but also a Fortnite-style battle royale")
Single source of truth for the look: `ART_DIRECTION.md` (principles, colour script, materials, characters, VFX, UI, audio, asset intake rules, style audit). All agents (current and new) read it before touching visuals/UI/audio. Gate B adds the STYLE AUDIT (section 10 of that file): scored 1-5 on ten criteria with real-GPU screenshots compared to the user's sheets; average >= 4 to ship as 2.0; any score <= 2 blocks release. Phase B4 (world quality) and B5 (hero quality) are judged by that audit, and asset-pack choices by the intake rules (coherence over quantity).

## 10. Gate A hygiene checklist (added after agent H's report)
- Sync to dist / UPLOAD with an EXCLUDE list: `*_g2old.js`, `*.noH.js`, `*.before-*`, any `*_old*.js` or `*.bak` in public\. Verify the zip listing has no such files and no test models under public\heroes\ (the folder should exist and be empty except an optional README).
- Run the stale scratch check: `Get-ChildItem public -Recurse -File | ? Name -match 'old|\.noH|\.bak|before-'`.
- dropTest is load-sensitive (lobby never reached at ~100% CPU): run it alone on a quiet machine; a failure of the fake-audio gesture check on a loaded run is not a regression.
- arenaVisualsTest now reports 54 PASS (agents added checks): update the expected count in section 5 after Gate A.
