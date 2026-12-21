# FIX PLAN (round 4): 60 fps on mixed hardware, online play, real building, movement, drop-in feel

User goals: playable at 60 fps (mixed hardware: weak laptops on Ultra-Fast at 60, strong PCs on Balanced/High), playable online with several friends via a FREE cloud
server (Render free tier: 0.1 CPU, 512 MB, sleeps when idle), gameplay + building fixed, falling/gliding experience, start UI, "can't run around the map",
and graphics more realistic and animated like Fortnite (stylised realism, ORIGINAL art only, no Epic assets/names).
Never delete project files. Backups of any file you edit first: copy to `C:\Users\thisi\.claude\jobs\9fc45d8a\tmp\<name>.before-r4.<ext>`.
node = `C:\Users\thisi\AppData\Local\node-portable\node-v26.13.1-win-x64\node.exe`. PowerShell. Use Start-Process with redirected output + timeouts, one test process at a time.
Test harness: `C:\Users\thisi\.claude\jobs\9fc45d8a\tmp\harness\` (lib.mjs, tilesTest*.mjs, lootTest, lagTest, botsTest, clientTiles, gliderTest, jitterProbe, arenaVisualsTest, gfxAFxTest, walkTest).
Run with: `node --import ./register.mjs <file>` for client/visual tests, plain `node <file>` for server tests. Ports: server agent 3720-3739, client agent 3740-3759, visuals agent 3760-3779.
Several agents edit the SAME big files in different regions at the same time: use ONLY exact-string `Edit` (never `Write` a whole existing file, never reformat, never move code you don't own),
Grep for the exact current text right before every edit, and keep edits small. If an Edit fails because text changed, re-Grep and retry. Do not touch regions owned by another agent.

## Measured facts (real run on this laptop's Intel UHD iGPU, headless Chrome, GPU on; probe: tmp\qa15\perf.mjs <port> <bots> <tiers>)
| tier | fps | frame p95 | render CPU ms p50 | notes |
|---|---|---|---|---|
| fast | 60 | 16.8 | 8-12 (!) | 300-480 draw calls, 80k-300k tris. CPU submit time leaves almost no headroom: a slower CPU drops under 60 |
| balanced | 35-46 | 33 | n/a | one 466 ms hitch while walking; composer (MSAA half-float + bloom + grade) + 8-tap PCF too heavy for this iGPU |
| high | 12-15 | 100 | n/a | only for strong PCs |
Heroes cost 21-29 meshes each (= ~150 draw calls for 6), plus ~8 hidden weapon groups per rig. Static map is 100% walkable (walkTest: connected, no sealed pockets, all ground chests reachable).

## Build levels contract (server.js + game.js MUST agree; the old y-chaining is replaced)
LEVEL = 3 m. Level L is an integer 0..8. Pieces are placed on the 4 m grid (GRID=4) as today, plus a level:
- Floor L: top surface y = 3L - 0.1, box [y-0.2, y]. Ramp L: base y = 3L - 0.1, rises 3 m toward dir (so its top meets Floor L+1). Wall L: box y0 = 3L - 0.25, y1 = y0 + 3.2. Pad: level 0 only.
- Build message client -> server: `build { kind, gx, gz, dir, mat, lvl }` (no `y`; server derives y from lvl; ignore a client `y`). Server broadcast: `build { key, kind, hp, by, dir, y, lvl, mat }`.
- Keys: wall `${c.gx},${c.gz},${c.d}@${lvl}`, ramp `${gx},${gz}|ramp@${lvl}`, floor `${gx},${gz}|floor@${lvl}`, pad `${gx},${gz}|pad`. Client `parseBuildKey` must understand them.
  A second ramp / floor / wall in the SAME cell at a DIFFERENT level is allowed (towers); S.ramps on the client must be keyed by gx,gz,lvl.
- Client chooses lvl: standing on the ground tile -> 0; standing on / inside the footprint of your own builds or a roof -> `lvl = clamp(Math.round((feetY + 0.1) / 3), 0, 8)`; for a ramp or floor aimed in front of you while you stand on a floor top, lvl is YOUR level (floor next to you), and a ramp built while you stand at the top of a ramp
  continues at the level where that ramp ends (its y + 3 => lvl + 1). Walls are placed at your level, in front of you, on the grid edge nearest your facing (as today). Ghost shows exactly that.
- Server validation: reach 7 m horizontal from the player to the piece centre and |pieceBaseY - feetY| <= 6 m; lvl > 0 requires the builder's feet y >= 3*lvl - 0.8 (you stand at that level) OR an existing piece directly below (same cell, level lvl-1 floor/ramp end, or a wall at lvl-1 on that edge);
  level 0 requires a solid tile under the cell centre (as today). Levels > 0 do NOT need a tile under them (you can bridge over the void to escape a collapsing tile). Piece `tk` = key of the tile under the cell centre if one exists, else null; pieces with a `tk` are removed (`unbuild`) when that tile drops (as today), pieces with `tk === null` persist.
  Overlap rules: not inside a solid box or another player's body (as today, but 3D with the new y). Cap 400 builds. Turbo-build token bucket unchanged. Costs unchanged.
- Server hitscan / collision: wall boxes, floor boxes, ramp planes use the new y. Bots (isBot) treat builds as solids by y as today.
- Client physics: ramps / floors / walls at any level collide and are walkable (groundAt over builds), at the new y values; `buildBlocked` uses the new y; the ghost turns red only for real reasons (no materials, occupied key, overlap, unsupported level, off-tile at level 0).
  Remove the spurious blocks: standing next to / in the doorway of your own build must not block placing a wall one cell away; a wall on the grid line you stand beside is allowed when your body (radius 0.4) does not intersect its box.

## Movement + joining the fight (client owns the fixes)
Goal: nothing stops a player running around. Audit and fix every reason WASD/sprint/jump could be ignored or feel stuck:
- Movement keys must work even when the pointer is not locked (Chrome denies a re-lock for ~1 s after Esc; some users never click the canvas). Mouse look needs lock; while unlocked allow right-mouse-drag look. A clear 'click to look around' hint, never a dead player.
- No corner snagging: sliding along walls, auto-step 0.45 m, pushing out of boxes; add `runAroundTest.mjs` (real game.js + real server tiles via a raw client for the `tiles` event) that autopilots the player through 30 random waypoints across an arena and asserts it reaches >= 90% of them and is never stuck > 1.5 s.
- Server move validation (server agent): replace the per-packet `dt`-based check with a movement BUDGET that tolerates jitter and bunching (budget += MAX_HORIZ_SPEED*1.25*realDt capped at 0.8 s worth, consume the real distance; reject only when the budget is exceeded; on reject send `correct` with a soft correction, never repeatedly). Test: packets delayed/bunched by up to 400 ms never produce a `correct`.

## Online (free cloud) contract
- Free Render: web service, `npm start`, PORT from env, health check `/health`. Provide `aidens-birthday-royale-UPLOAD/` ready to upload (GitHub or "upload files") with `render.yaml` (free plan, NODE_VERSION env var, healthCheckPath /health, autoDeploy off) and ONLINE.md step-by-step for a non-programmer (what to click, expected URL, cold start 30-60 s, 15-minute idle sleep, how friends join by URL, how to stop it). package.json stays untouched.
- Client uses WebSocket transport first (`transports: ['websocket']` with polling fallback) to cut latency; keeps the rtt/lag-compensation path.
- Server efficiency on 0.1 CPU: measure tick cost with 4 humans + 8 bots (`process.cpuUsage` + tick durations), snapshot bytes per second per client. Targets: tick work < 4 ms p95 at 20 Hz with 12 players, < 12 KB/s per client down. Apply cheap wins first (round numbers, drop unchanged rows / fields, `perMessageDeflate: false`, avoid per-tick allocations, skip bot AI work when no human is near, throttle bot think rate).
- `netTest.mjs`: 4 human raw clients through a jitter proxy (delay 60-250 ms, jitter 80 ms, 2% drop of volatile packets) + 8 bots play a whole match: no crash, no `correct` spam (< 1 per player per minute), tile/phase sync correct, snapshots arrive, end screen stats for all.
- Lobby roaming (pre-game): while the phase is LOBBY, humans run around the start tile; client sends `lpos {x,z,yaw,anim}` at 10 Hz, server relays `lobbyPos [[id,x,z,yaw,anim],...]` at 10 Hz to lobby clients only (clamped to the start tile +/- 11 m, ignore NaN/out-of-range). Not sent during matches.

## 60 fps contract (visuals.js + heroes.js owner)
Targets measured by tmp\qa15\perf.mjs on this laptop (real iGPU): Ultra-Fast >= 60 fps with render CPU p50 <= 5 ms; Balanced >= 58 fps avg, p95 <= 20 ms, NO hitch above 60 ms after the loading screen; High may stay heavier (strong PCs).
Techniques (pick by measurement): merge each hero into ONE SkinnedMesh (rigid skinning, groups become Bones; glow parts a second mesh) so a hero is 2 draws, not 25; don't create 8 hidden weapon groups per rig (create lazily / share templates + clone on equip);
cheaper composer (no MSAA on half-float target, half-res bloom, grade merged into the final pass, render scale), cheaper PCF (fewer taps) or shadow map update on alternate frames for distant parts; pre-warm shaders and tile materials with `renderer.compileAsync` before the loading screen ends (no first-use hitches: tile rise, particles, tier switch);
instancing for repeated props; fewer, merged per-tile meshes; frustum/distance culling of tile content beyond ~110 m; cap live particles. Adaptive quality governor (default setting 'Auto'): measure avg frame time over 1.5 s; if > 18.5 ms step the effective quality down one notch (render scale 1 -> 0.85 -> 0.7, then bloom off, then shadows off, then fast tier), if < 12 ms for 6 s step back up (never above the tier the user picked). Menu: Auto (default) / Ultra-Fast / Balanced / High; `?gfx=` URL override stays. Show the current effective level in the fps HUD text.
`game.js` hooks the governor only through a tiny API exported from visuals.js: `V.perf.tick(dtMs)` per frame, `V.getQuality()`, `V.setQuality(name)` (names now: 'auto','fast','balanced','high'); game.js owner adds the menu entry and calls tick.

## Drop-in / start UI (client owner, stage 2)
Fortnite-like start: lobby = big hero centre, party on the left, PLAY bottom-right, game-mode box, bots/colour/style in a drawer; pre-game roam on the plaza; countdown 'Match starting' with a map + bus route preview; on the bus: free-look orbit, clear jump prompt, 'bus leaves in N s'; dive: FOV widening, wind speed lines (CSS overlay), camera lag, steering feel; glider deploy with a clear pop, banking visual, closing/opening feedback; landing: flare + dust + camera dip (already) without shake.

## NEW ASSETS from the user (generated with Nano Banana; ORIGINAL designs, safe to use)
Processed (magenta keyed out, cropped) game-ready files are being produced by the lead in `public/img/` and `public/audio/` while you work; code defensively (image `onerror` -> hide / fall back) until they exist.
- `public/img/hero_<key>_<variant>.webp` (keys captain, nova, bolt, chef, kai, sparkle; variant 0 or 1): transparent full-body FRONT view, 320x480, feet on the bottom edge. Use for lobby hero cards, party list, end screen, kill feed portraits.
- `public/img/gun_<key>.webp` (pistol, ar, sg, smg, sniper, gold, arc): transparent side view, 384x192. Use for hotbar slots, pickup prompts, kill-feed glyphs (replaces text/inline-SVG glyphs where it looks better).
- `public/audio/theme.mp3`: the lobby theme, ONE seamless 115.2 s loop (1.76 MiB). Play with the Web Audio API (decodeAudioData + AudioBufferSourceNode loop=true, GainNode) for a gap-free loop on the existing AudioContext (`actx()` in game.js). Start on the first user gesture, default volume 0.5, persists in localStorage 'abr-music' ('0' off), plays in the lobby and the end screen, fades out over 1.5 s when the countdown starts and fades back in when the lobby returns. Music button in the lobby + 'Music: On/Off' in the Esc menu.
- Reference sheets for MODELLING (not shipped; view with the Read tool, they are 2048x2048 PNG with a magenta background): `C:\Users\thisi\Downloads\PROjects\Resources photo\new\`. A numbered contact sheet of all of them: `C:\Users\thisi\.claude\jobs\9fc45d8a\tmp\contact\sheet.jpg` (view that one first, it is cheap). Mapping: heroes hero_captain(_alt), hero_nova(_alt), hero_bolt(_alt), hero_chef(_alt), hero_kai (orange) + `Gemini_Generated_Image_grhdykgrhdykgrhd-clean.png` (kai mint), `..._rzfwpvrzfwpvrzfw (1)-clean.png` (sparkle white/rainbow) + `..._rzfwpvrzfwpvrzfw-clean.png` (sparkle galaxy); weapons: pistol `..._advahqadvahqadva`, assault rifle `..._tnw474tnw474tnw4`, shotgun `..._ik00z4ik00z4ik00`, SMG `..._y0njlqy0njlqy0nj` (and `..._xdd3cwxdd3cwxdd3` is a third chef variant, not a weapon), sniper `..._hc8vqhc8vqhc8vqh`, gold blaster `..._vgrq22vgrq22vgrq`, Arc Blaster `Futuristic Cyan Plasma Blaster.png`; props: piñata `..._9chztv9chztv9chz`, windmills `..._acbw06acbw06acbw`, party bus + balloon `..._eq0i4peq0i4peq0i`, chests `..._mxz0iomxz0iomxz0`, party drop crate `..._r0dl6or0dl6or0dl`.
