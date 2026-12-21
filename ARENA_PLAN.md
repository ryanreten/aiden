# ARENA PLAN: "Desert Arena" rebuild (contract for server / visuals / client agents)

The user asked to REPLACE the island with a Fortnite-creative-style minigame: last player standing wins; the playable map is made of
floating sand TILES that rise ahead of a moving, shrinking circle and crumble into the void behind it. Look = BRIGHT stylised desert town
(reference photos in `../Resources photo/`: sand floor, adobe houses with flat roofs + wooden decks + stairs, joshua trees, cacti, red rock
mesas, bell/water towers, tall colourful striped buildings with lit yellow windows, saturated cyan sky) with NEON glow only on the circle wall,
tile edges and crumbling tiles. UI = bright blue gradient "locker" look (big italic headings, rounded tile buttons). ALL ART ORIGINAL (no Epic
assets/names). Everything else (weapons, loot, bots, building, pickaxe, blimp drop, glider, consumables, lag comp) STAYS and must keep working.
Checkpoint of the old island game: `.checkpoints/16-before-arena/`. NEVER delete files. Each agent edits ONLY its own files.

## Ownership
- server-builder: `server.js` only.
- visuals-builder: `public/visuals.js` only (may add new files under `public/` ONLY if needed, tell the lead).
- client-builder: `public/game.js` + `public/index.html` only.
Syntax checks: `node --check server.js`; for browser files `node --input-type=module --check < public/game.js`.
Tests live in `C:\Users\thisi\.claude\jobs\9fc45d8a\tmp\harness\` and `verify.mjs`; the lead updates them AFTER you finish. You may write your own scratch
tests there under a new filename (e.g. `tilesTest.mjs`, port 3400-3499). Run node with `C:\Users\thisi\AppData\Local\node-portable\node-v26.13.1-win-x64\node.exe`.

## World model (shared truth)
- `TILE = 24` m. Tile (gx,gz) has centre (gx*24, gz*24), covers x,z within +-12 of the centre. Key string `"gx,gz"`.
- Ground is FLAT at y = 0 on every existing tile and VOID everywhere else.
  `groundY(x,z)` = 0 if the tile under (x,z) exists and `now < its dropAt`, else `-999`. (Replaces getTerrainY/rayTerrain/plateaus/hills.)
  Server and client use the same rule. Server ignores tiny clock skew: it keeps a tile solid until `dropAt + 800 ms`.
- Falling into the void: a participant whose y < -25 is eliminated with weapon tag `'void'` (server). Bots avoid walking off tiles.
- Server never trusts the lower bound of client y (there is no floor in the void): `move` handler: drop the `np[1] > getTerrainY-2` rule; keep speed/up limits;
  radius rule replaced by "within 140 m of the circle centre horizontally and y < 140".
- Shots: bullets collide with solids/builds/players only (no terrain ray); a bullet that hits no tile does not stop (range limit as now).
  Builds (walls/ramps/floors/pads) may only be placed where a tile exists under the target cell centre.

## Tiles, circle and timeline (server owns it; times are server `Date.now()` ms)
Circle phases (`STORM_SPEED` env still scales durations): 
| idx | name | dur s | dps | circle |
|---|---|---|---|---|
| 0 | Grace | 45 | 0 | fixed C0=(0,0) R=72 |
| 1 | Arena moving | 40 | 1 | C0,R72 -> C1,R54 (C1 within 40 m of C0) |
| 2 | Holding | 25 | 1 | C1,R54 |
| 3 | Arena moving | 35 | 3 | C1,R54 -> C2,R38 (C2 within 30 m of C1) |
| 4 | Holding | 20 | 3 | C2,R38 |
| 5 | Arena moving | 35 | 5 | C2,R38 -> C3,R22 (within 20 m) |
| 6 | Holding | 15 | 5 | C3,R22 |
| 7 | Final circle | 40 | 8 | C3,R22 -> C4,R7 (within 10 m) |
| 8 | Finished | inf | 8 | C4,R7 (solo mode ends here as today) |
Zone payload in snapshots keeps the existing field names (`x,z,r,nx,nz,nr,phase,name,endsAt,tl,dps`) so the HUD keeps working, but now x/z move too.
Next circle (nx,nz,nr) is chosen when the previous phase starts (as today). Clamp so the circle never needs tiles farther than 150 m from the origin.

Tile set rule: tile needed by circle (C,R) iff `hypot(tileCentre - C) < R + 14`.
- At match start: tiles needed by circle 0 exist (about 30 tiles), all `state=solid`.
- When a "moving" phase begins, the server immediately creates every tile needed by the TARGET circle that does not exist yet (nearest-to-target first, staggered:
  `appearAt = now + 400 ms * rank`, capped at +9 s). New tiles are `rising`: visually they rise from y=-40 to 0 over 2.5 s, are walkable once `now >= appearAt + 2500`.
- For every existing tile compute `dropAt` during the moving phase = time at which the interpolated circle stops needing it (scan 50 samples of the phase,
  drop when `hypot(tile - C(t)) >= R(t) + 14`); `warnAt = dropAt - 4000`. Tiles never needed again get dropAt inside the phase; tiles still needed stay.
  Guarantee: the tile under the circle centre and every tile within R of the final target never drop. Tiles with a player on them still drop (that is the game).
- Content (houses, trees...) belongs to its tile: removed on the client when the tile is removed; server removes its solids, chests, loot spawns, builds (walls etc.
  on a dropped tile are deleted with `unbuild`), harvestables. Loot lying on a dropped tile is deleted (`lootGone`).
- A tile in state `warn` shakes + flashes neon; at `dropAt` it falls away visually (fall over 1.2 s) and is gone.

## Tile content (server generates deterministically from `hash(matchSeed, gx, gz)`; client receives it ready-made)
Tile `kind` (mix): `town` (2-3 adobe houses), `plaza` (water tower, well, crates, chest), `mesa` (red rock formation + boulders + cacti), `grove` (joshua trees + cacti + boulders + chest),
`yard` (rusty trucks, container stack, barrels, chest), `canyon` (a strip of TALL striped buildings 22-34 m high along one tile edge, cacti), `start` (centre tile (0,0): plain plaza
with the lobby characters' pads; no solids except a low fountain).
First ring around (0,0) must contain at least 2 `town` tiles and 1 `plaza`; every kind appears; ~35% of tiles are `town`.
Tile payload `T` (JSON):
```
{ k:"gx,gz", gx, gz, kind, seed, appearAt, dropAt (0 if unknown), warnAt (0 if unknown),
  houses:[{id,x,z,w,d,h,doorN,color,roof}],          // adobe, flat roof; color from ['#f1ead9','#c9553d','#3e78c2','#e3b64a','#8c9f5b'], roof 'deck'|'plain'
  solids:[[x0,y0,z0,x1,y1,z1,ownerId]],              // collision boxes (same format as today incl. door/window gaps for houses). ownerId = house id or -1
  trees:[{id,x,z,s}],     // joshua trees: harvest wood
  rocks:[{id,x,z,s}],     // red boulders: harvest stone
  scrap:[{id,x,z,s}],     // barrels / wrecks: harvest metal
  cacti:[{x,z,s}],        // decoration only (no collision)
  props:[{t:"tower"|"well"|"crate"|"truck"|"container"|"fountain"|"bell",x,z,rot,s}], // decoration, collision already in solids
  towers:[{x,z,w,d,h,rot,c1,c2}],   // tall striped buildings (collision in solids)
  chests:[{id,x,z,open:false}] }
```
All content ids are globally unique strings (`t<gx>_<gz>_<n>`). Harvest events/messages refer to `id` (not array index). Chest `id`s likewise.
Houses keep today's layout idea (walls with a door gap and window gap, roof not walkable) but ARE adobe style (visuals decides the look from color/roof).

## Network protocol changes
- `welcome.map` = `{ size:300, tile:24, seed, landmarks:[], spawns:[], tiles:[T...] , terrain:null }` (current tile set; landmarks may be empty -> minimap hides labels).
  `welcome.chests` removed (chests live inside tiles); keep `builds`, `loot`, `bots`, `drop`, `lobby`.
- NEW event `tiles` (server -> all): `{ now, reset?:true, add:[T...], warn:[{k,at}], drop:[{k,at}], gone:[k...] }`.
  `reset:true` = clear every tile and builds on the client, then add. Sent at match start (after `resetForMatch`) and when returning to the lobby (initial arena again).
  `warn`/`drop` announce schedules ahead of time (as soon as they are computed, i.e. at the start of each moving phase) so clients can render them without guessing;
  `gone` = hard removal (also used when the server removes a tile early). `now` is the server clock for offset estimation.
- Client clock: `S.srvOff = msg.now - Date.now()` (client Date.now()), refreshed from every `tiles` event and from `snap.now` if present (server adds `now` to each snapshot).
- Snapshot rows stay `[id,x,y,z,yaw,pitch,anim,slot,hp,sh,alive,crown,pick,aboard,wk]`; snapshot adds `now` and the moving zone (as above).
- `elim` event: weapon tag `'void'` for falls (client shows "fell into the void"). `chest`, `harvest`, `lootAdd` etc unchanged except ids.
- Spawn: players ride the blimp as today; `match.bus` line passes within 20 m of the arena centre at y=85; ejected players glide down onto tiles. Bots same.
- Minimap payload for visuals: `st = { tiles:[{gx,gz,state}], storm, chests, loot, me, players... }` (client assembles; `state` in 'solid'|'rising'|'warn').

## Server-side adaptation checklist (server-builder)
Remove hills/plateaus/ISLAND_R logic; add tile table `match.tiles: Map<key, {T, state, appearAt, dropAt, warnAt}>` and `groundY`; per-tick scheduler (rising -> solid, warn, drop, void fall elimination,
cleanup of solids/chests/loot/builds/harvestables); content generator per kind (hash-seeded, no overlaps, 1.5 m margin to tile edge, chests reachable); bots: spawn/blimp unchanged, ground = 0,
walk only onto points with a tile (treat void as blocked), flee to the circle centre, loot/chest finding across tiles, drop inventories on void death; supply drop lands inside the CURRENT circle on
an existing tile; storm damage uses the moving circle; `harvest` by id; `build` requires tile; `unbuild` when its tile drops; lag-comp/hist untouched; health endpoint unchanged; verify `node --check`.
Keep ALL previously working socket events/behaviours; anything you must rename, write in `ARENA_NOTES.md` (append a section "server").

## Visuals checklist (visuals-builder), keep exports used by game.js unless listed
- New world API (replace buildWorld's static map build with an incremental one but keep the function name `buildWorld(scene, map, opts)` returning `world`):
  `world.addTile(T)`, `world.removeTile(k)`, `world.setTileSchedule(k, warnAtMs, dropAtMs)` (ms in SERVER clock), `world.update(dt, srvNowMs)` (animates rising / warn shake + neon flash / falling),
  `world.clearTiles()`, `world.solidBoxes` (array of boxes `[x0,y0,z0,x1,y1,z1,ownerId]`, kept in sync: addTile appends T.solids, removeTile removes them),
  `world.tileAt(x,z)` -> tile record or null, `world.fadeTrees` equivalent for joshua trees if cheap (or drop it and say so), `world.chests` Map id->mesh as today.
  `buildWorld` must add the initial `map.tiles`. Everything per tile goes in ONE Group per tile (so remove/animate is cheap); use shared geometries/materials and instancing where possible.
- Look: bright cyan-to-pale sky gradient + soft clouds, warm sun, sand ground (subtle ripple/noise canvas texture) with a 5 m thick rock/sand slab under each tile (darker orange, stratified)
  and a thin glowing cyan/magenta edge strip along tile borders that have no neighbour (the arena outline). Pale blue haze far below (the void): fog tuned so tiles look floating.
  Adobe houses (white/red/blue/yellow/olive plaster, flat roof with raised parapet + wooden deck patch + stairs outside, blue window frames, door gap), joshua trees (trunk + spiky
  leaf clusters, harvestable), saguaro cacti, red rock mesa / boulders (stratified orange toon), water tower, well, crates, rusty trucks, containers, barrels, bell tower, fountain,
  TALL striped buildings (blue/olive/red/cream/grey vertical stripes with glowing yellow windows, like the reference photo). All procedural, toon-lit with the existing outline/rim look.
- Circle: replace the storm wall with a NEON zone cylinder (cyan->magenta gradient, additive, scrolling hex/scanline texture, bright base ring) for the moving circle, plus a thin dashed next-circle ring.
  `updateStorm`-style function keeps its signature (reads x,z,r which now move).
- Lobby backdrop: bright arena plaza with 4 glowing circular launch pads (cyan beam) where the 4 character previews stand, as in `Resources photo/73b19ad7...jpg`.
- Loot refresh to look like the item sheet (original designs): medkit = white box red cross; shield = big blue-teal jug with metal bands + small potion jar for the small one; supply drop = 
  balloon + blue wooden crate (replaces the cake; keep the same API/hold-E mechanic); chest stays; optional: "party piñata" purple/blue striped animal prop in tiles (decor).
- Minimap: `drawMinimap(ctx, map, st)` draws sand-coloured squares for `st.tiles` (state colours: rising lighter, warn pulsing orange), neon circle, chests/loot dots as today; scale to fit
  a 160 m radius around the circle centre or arena centre.
- Keep `fx`, weapons, characters, outfits, bus/blimp, builds visuals working. Performance: ~150 tiles worst case over a match but only ~35 alive at once; dispose geometry of removed tiles.

## Client checklist (client-builder)
- `S.tiles` Map k -> {gx,gz,state,appearAt,warnAt,dropAt}; `groundY(x,z)` per the rule above replaces getTerrainY everywhere (movement, landing, glide flare, camera ground clamp,
  build placement, shadows). Falling off: player keeps falling; below y=-25 the server eliminates; show a vignette + "FELL INTO THE VOID".
- Handle `welcome.map.tiles`, `tiles` event (add/warn/drop/gone/reset), `snap.now` clock offset, new zone movement (HUD arrow/prompt uses live x,z), new elim text for 'void',
  harvest/chest by id, loot beams as before. Wire `world.addTile/removeTile/setTileSchedule/update`.
- Zone HUD labels: "Arena moving in 0:12", "Stay inside the glowing circle", warning toast when your tile starts to warn ("This tile is collapsing! Move!").
- UI re-skin to the "locker" reference (`Resources photo/Charachter hud.jpg`): bright blue gradient background (#0a4bd0 -> #1a8cff -> #0b2d8f), italic heavy headings (CHARACTER / OUTFIT / BOTS),
  rounded translucent-white square option buttons with a bright selected outline, big white-outlined PLAY/READY button, character preview on the right, top nav strip look. Keep every element id
  and handler used by game.js and the tests. HUD: keep layout but give it the same bright, rounded style; hotbar contrast fix already in place.
- Remove island-only assumptions (ISLAND_R, radius checks, 'Party Plaza' landmark labels) and update the tester-facing texts ("island" -> "arena").
- Keep window.__abr = { S, scene, camera, socket, renderer } for the tests.
