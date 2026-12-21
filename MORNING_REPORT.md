# Aiden's Birthday Royale: status report (Round 4, 2026-12-04)

## Round 4 in one paragraph
Movement, building levels, online play, a new lobby with theme music, a smoother drop-in, a much cheaper renderer and an automatic quality setting. The package is `dist\AidensBirthdayRoyale.zip` (59.9 MiB); the free-hosting folder is `..\aidens-birthday-royale-UPLOAD` (render.yaml + ONLINE.md; deploying is YOUR step from a personal device).

## What changed
- **Movement:** keys now work without clicking to lock the mouse (this was the "can't run around" cause: the keydown handler returned unless the pointer was locked, and Esc made it worse). Corner snagging fixed; a stuck-player bug when the bus message is lost fixed. Test: autopilot reaches 30/30 waypoints over 3 real arenas, never stuck > 0.23 s.
- **Building:** real levels (3 m each, up to 8): stack walls, floors and ramps into towers or bridge over the void. Server + client rules match (reach, support, overlap), preview turns red only for real reasons, "Level N" chip, pop-in animation.
- **Online:** WebSocket first; remote players drawn from an interpolation buffer (0 backwards steps, <= 0.007 m error under 80 ms jitter + 2% loss); one soft `correct`; server move budget tolerant of lag (0 false corrections vs 23 before); snapshot size about halved; hitscan only walks tiles the ray crosses; Arc Blaster chain no longer goes through walls; Render free-tier files + step-by-step ONLINE.md.
- **Lobby + drop-in:** Fortnite-style locker lobby using your hero images, run around the plaza before the match, theme music (your song, one seamless 115 s loop), MATCH STARTING overlay, bus prompt, wide-FOV dive with speed lines, glider pop and banking, podium end screen with heroes, weapon pictures in the hotbar.
- **Graphics + speed:** heroes cost 2 draw calls instead of 21-29; no-MSAA post chain (MSAA cost about 13 ms/frame on this iGPU); tile baking spread over frames; shader pre-warm; Auto quality governor (default); GPU-animated wind (trees, cacti, awnings, bunting, pennants), softer lighting ramp, ambient occlusion, birds, light shafts, cloud shadows; 7 new toy-gun models matching your images.

## Verified by me on this laptop (final code, run one at a time)
tilesTest 37, tilesTest2 30, lootTest 21, lagTest 11, botsTest 19, buildTest 46 (2 fluke failures on one run that passed 46/46 twice on rerun: they depend on the random arena), moveJitterTest 13, lobbyRoamTest 16 (after I fixed its 600 ms wait), netTest 22-23 of 24 (the failing check is the test's own delay proxy reordering two same-moment messages; a direct client confirmed the server order is tiles reset -> matchStart -> PLAYING -> end -> tiles reset -> LOBBY over 3 matches, 6/6), renderCheck 9, arcLos 9, walkTest 3, arenaVisuals 48, gfxAFx 11, governor 38, clientTiles 37, glider 12, runAround 44, buildClient 54, clientNet 38, dropTest 34. Unzipped package boots with its bundled node: page, scripts, theme, hero images, health all 200, stderr empty.

## NOT verified / honest gaps
- **60 fps is not confirmed.** The performance agent measured Ultra-Fast 60 fps in a match and Balanced about 57 (best runs). My own checks this morning gave 41-48 fps on every tier because a Windows shell process (ShellHost) was using a full core of this laptop's CPU; the Auto governor then lowered quality. Judge it yourself: open the game, look at the small text at the top (frames per second + quality), use Esc > Graphics.
- Camera shaking: the numeric fix (frame-rate-independent smoothing) is tested at a fixed 60 fps clock (< 2 mm); the wall-clock probe reads 16-50 mm because it measures frame-timing noise, not shake. I have not watched it on your screen.
- Music, wind and whoosh sounds were never played in a real browser, only through stand-ins. Ask a tester to confirm the theme starts after the first click and loops without a gap.
- Not done: tile merging / instancing to cut draw calls further, a 200-270 ms hitch when the first tiles draw at the countdown, hero fidelity vs your reference sheets, aligning the bus / crate / chest / piñata to your sheets, textures + sky + logo + HUD images (prompts in ASSET_PROMPTS.md).
- Online: nothing has run on a real Render instance (0.1 CPU is untested); the client + server build/lobby messages were tested separately, not end to end in a browser. The `ONLINE.md` claim that an active match keeps the free service awake is an assumption.
- Server tick time p95 < 4 ms was met in 3 of 7 runs on a shared machine; Windows timers give ~15 snapshots/s, Linux (Render) should give 20.
- Old tests arcTest.mjs and smoke.mjs are for the island and not maintained.

## Files
- Play: `dist\AidensBirthdayRoyale.zip`. Older builds kept next to it (`.v3-shake-glider.zip`, `.v2-heroes.zip`, `.arena-v1.zip`, `.island-bots.zip`, `.prev.zip`).
- Snapshots: `.checkpoints\19-shake-glider-shadows`, `20-round4`. Plans: FIX_PLAN.md, ARENA_NOTES.md, ROUND4_STATUS.md, ASSET_PROMPTS.md.
- Run: `npm start` in the project, or `Start Party.bat` in the package, then http://localhost:3000 (press Ctrl+F5 once so the browser drops old cached files).

---
(Previous report below)
# Aiden's Birthday Royale: status report (Desert Arena v2, 2026-12-03)

## Latest round (shaking, glider, shadows)
- **Shaking fixed at the cause:** the camera's smoothing spring (added in the HUD pass) went numerically unstable below ~45 fps and threw the
  camera back and forth up to 0.45 m every frame. Replaced with a frame-rate-independent critically damped smoother. Measured camera jerk per frame:
  walking 1.79 m -> ~6 mm, sprinting 1.81 m -> ~9 mm, along a wall 1.78 m -> ~7 mm (jitterProbe.mjs, real game.js).
- **Glider:** SPACE opens or closes it above 35 m (closed = fast dive again); at 35 m it opens by itself and stays open; holding SPACE never flickers it.
  An on-screen line shows the control and your height. gliderTest.mjs 12/12.
- **Shadows + materials (Sonnet agent, checked by me):** soft PCF shadows that no longer crawl when walking (shadow camera snapped to light-space texels),
  cool blue shadow fill instead of olive-grey mud, baked contact darkening at wall bases / around props / under parapets, contact shadows under chests and
  characters, plaster / wood / strata detail texture, richer sand and cliff sides. New Graphics tier cycle: Ultra-Fast -> Balanced -> High
  (High = 4096 shadow map over a bigger area + half-res ambient occlusion). `?gfx=fast` in the address bar always resets a too-heavy setting.

## What changed since the first arena build
- **Solid world:** every visible thing has a collision box that matches the model: house walls, roof slabs and parapets, cacti, fences, sandbags,
  market stalls, billboards, windmills, barrel stacks, benches, lamps, rock arches, crates and the landed supply crate. Deck houses have outside stairs
  (4 x 0.8 m steps, jump up them) and ~40% of deck roofs carry an extra chest. Client physics sub-steps every move (no tunnelling even at 70 m/s),
  lands on box tops, auto-steps 0.45 m ledges, and the camera never goes inside a wall. Builds that would overlap a solid or a player are refused.
- **Better map:** new `market` tile kind (stalls, string lights, street), richer towns / plazas / yards (fences, lamps, billboards, windmills, sandbags,
  barrel stacks, benches), mesa arches, a fountain plaza on the start tile, dirt streets, pebbles and dry grass, no identical neighbour tiles.
- **Party Bus:** an original yellow + coral retro bus with a roof deck (railing, bunting, speakers, disco ball) under a candy-striped balloon.
- **Loot containers:** chunky wooden chest (gold variant for the Arc Blaster chest), an original party piÃ±ata donkey (rare), and a pink "PARTY DROP"
  supply crate under a balloon that pops on landing. The reference photos were used for concept and proportions only; lettering and the star emblem are ours.
- **Six new heroes** (procedural, original designs, 2 colour styles each): Captain Confetti, Nova, Bolt, Chef Sizzle, Kickflip Kai, Sparkle.
  Chunky stylised proportions, expressive faces, new animation set (run cycle with counter-swing, aim while running, skydive spread, glide, land squash,
  hit flinch, fall-back death, dance emote). Lobby picker + "Style" toggle; bots pick random heroes. The old 14 MB of character models are no longer downloaded.
- **Graphics:** Neutral tone mapping fixed the purple cast (tan sand, cyan sky). Balanced mode adds soft bloom (neon, windows, flashes), colour grading,
  cloud layers, a cloud sea below the tiles, distant floating islands and dust motes. Pooled particles: landing / sprint dust, bullet impacts,
  harvest chips, tile-collapse dust and debris, elimination bursts, muzzle flashes. Ultra-Fast skips all extras (no composer is even loaded).
- **Feel + HUD:** sprint FOV kick, small decaying camera shake (hard landing, hits, nearby tile collapse; none while aiming), smoother follow,
  animated damage numbers (headshots yellow), hit marker + red X on eliminations, kill feed with weapon glyphs, "ELIMINATED <name>" banner,
  health / shield bars with a drain trail, a pulsing zone timer under 10 s, hero initial portraits, victory confetti; fixed clipping at 1024x600.

## Verified on this laptop (final build)
| Suite | Result |
|---|---|
| arenaVisualsTest (tile world, props at contract sizes, stairs, chest variants, bus, crate) | 44 / 44 |
| clientTiles (real game.js: ground rule, void, solid physics, stairs, roof landing, camera, build blocking) | 37 / 37 |
| tilesTest (tiles, circle, rise / warn / drop, void, harvest + chest by id, bots, lobby reset) | 37 / 37 |
| tilesTest2 (roofs, parapets, stairs, prop boxes, market, adjacency, piÃ±atas, roof chests + loot, build rejection, drop box, bots) | 30 / 30 |
| lootTest (rarity, pickups, headshots, consumables, chest spill, drops) | 21 / 21 (twice) |
| lagTest | 11 / 11 |
| botsTest (1 human + 5 hard bots, whole match) | 19 / 19 |
| gfxAFxTest (particles, caps, quality modes) | 11 / 11 |
| Real Chrome: lobby with 6 heroes, Party Bus, arena overview + town in both quality modes, a real match with 3 bots | no console errors, server stderr empty |
| Unzipped package with its bundled node.exe | boots clean, 0.0.0.0, page + heroes.js + health 200 |
One defect found in the real match and fixed: the muzzle-flash glow was up to 2.8 m wide and whited out the shooter; it is now barrel-sized.

## Not verified / known gaps
- Real GPU frame rate (headless Chrome here runs 1-10 fps in software); bloom strength and the MSAA composer on a weak laptop. If it is slow, use Esc > Graphics: Ultra-Fast.
- Sounds; a real multi-laptop session over the tunnel (do it on a personal PC, not this work laptop).
- The "ELIMINATED" banner + red X and the new effect hooks were seen in scripted / partial runs, not in a long real fight.
- Bots do not climb stairs or loot roof chests; Hard bots can shoot you while you glide.
- Heroes are low-poly up close (about 3,000 triangles each); the captain's tricorn reads a bit like a cowboy hat.
- When the camera presses against the zone wall its glow washes the view a little.
- At 10:01 today something moved the package files into `dist/AidensBirthdayRoyale/AidensBirthdayRoyale/`. Nothing was lost; I copied them back up a level
  (no deletions). The nested folder is still there and excluded from the zip.
- `smoke.mjs` (the old island client test) was not updated for the arena.

## Files
- Play: `dist/AidensBirthdayRoyale.zip` (57.4 MiB, Node + tunnel tool included). Older builds kept: `AidensBirthdayRoyale.v2-heroes.zip`, `.arena-v1.zip`, `.island-bots.zip`, `.prev.zip`.
- Tester guide: `dist/AidensBirthdayRoyale/TESTER GUIDE.txt` (updated: heroes, Party Bus, solid buildings, stairs, roof chests).
- Render folder `../aidens-birthday-royale-UPLOAD/` synced (not deployed). Snapshots: `.checkpoints/16-before-arena`, `17-arena`, `18-heroes-gfx`, `19-shake-glider-shadows`.
- Design notes: `ARENA_PLAN.md`, `ARENA_PLAN2.md`, `GRAPHICS_PLAN.md`, `ARENA_NOTES.md`.
- Run: `npm start` here, or `Start Party.bat` in the package, then http://localhost:3000.
