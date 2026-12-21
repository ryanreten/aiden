# ARENA PLAN 2: solid world, better map, Party Bus + loot box models (contract; read after ARENA_PLAN.md and ARENA_NOTES.md)

User asks: (1) make the map better, (2) 3D models for the battle bus and the loot box based on the item sheet `../Resources photo/download (1).png`
(and the llama photo `../Resources photo/Sky plus llama.jpg`), (3) every 3D model must be REAL: you can never walk, jump, fall, shoot or have the camera pass through
anything that looks solid. ALL ART ORIGINAL (take inspiration from the sheet, do not copy Epic designs/names): the bus is an original "PARTY BUS" (rusty blue school-bus-like
bus with yellow wheels, hung under a striped party balloon); the loot box is a chunky wooden treasure chest with riveted metal bands and a padlock plate; plus an original
purple/pink/teal paper-fringe "party piñata" donkey as a rarer loot container (NOT a Fortnite llama).
Ownership: server agent = `server.js` only. visuals agent = `public/visuals.js` only. client agent = `public/game.js` + `public/index.html` only. Never delete files.
Backups first (copy to `C:\Users\thisi\.claude\jobs\9fc45d8a\tmp\*.before-plan2.*`). Use PowerShell; node is `C:\Users\thisi\AppData\Local\node-portable\node-v26.13.1-win-x64\node.exe`.
You HAVE a shell this time: run syntax checks and your tests, one process at a time, ports 3500-3599. Append deviations to `ARENA_NOTES.md` under your heading ("server2" / "visuals2" / "client2").
Be efficient: grep, don't re-read whole files, batch edits, report as soon as checks pass.

## Payload additions (tile payload T from ARENA_PLAN.md)
- `chests[i]` gains `variant: 'chest' | 'pinata'` (about 30% of NON-house chests are pinatas; house chests are always chests). Same open/E mechanic, same ids.
- `cacti[i]` gains `id` and now COLLIDES (server adds a solid box half-size 0.35*s, height 2.3*s, owner -1).
- Houses: EVERY house gets a solid roof slab box `[x0, h, z0, x1, h+0.3, z1, houseId]` (h=3.2) over the full footprint so nothing can fall or jump through the roof,
  plus 0.5 m tall parapet boxes on the roof edge (`[.., h+0.3, .., h+0.8, ..]`, owner houseId) on all four sides, with a 1.6 m gap at the stair end for `deck` houses.
  Houses with `roof:'deck'` also get a walkable staircase: `T.stairs: [{ id, x, z, dir, n, w, run, rise, house }]` where dir 0=+x,1=+z,2=-x,3=-z is the ASCENDING direction,
  (x,z) is the centre of the LOWEST step, n=4 steps, w=1.8 width, run=0.9 depth per step, rise=0.8 height per step (4*0.8 = 3.2 = roof level). Stairs run along a side wall and end flush at the
  roof edge. The server adds one solid box per step: step i (0-based) occupies run-axis [x0+i*run, x0+(i+1)*run], y from 0 to (i+1)*rise (full column, so no tunnelling under steps).
  Players climb by walking + jumping (step-up/jump physics are the client's job). Roof-deck chests/loot are allowed: put 1 extra chest on ~40% of deck roofs (id from nid(), y is implicit: client/visuals place it at y=3.5).
  Chest objects on roofs carry `y: 3.5` (others omit y = 0). Loot spawned for them uses that y.
- New prop types in `props[]` (all COLLIDE with a box that matches their visual; visuals must draw them at exactly these sizes):
  `fence` 3.0x0.3x1.2 (long axis along rot), `sandbags` 2.2x0.9x0.9, `stall` 3.2 wide x 1.6 deep, counter box h 1.1 (visual awning above is non-solid at 2.4+), `billboard` post 0.5x0.5 h 7 (panel above is a
  decorative box 6x0.4x3 at y 5.5-8.5: ALSO a solid box), `windmill` 1.6x1.6 h 9 (blades decorative), `barrelstack` 1.4x1.4x1.6, `bench` 1.6x0.5x0.5, `lamp` 0.3x0.3 h 4.5.
  Existing props keep their boxes. Prop objects: `{ t, x, z, rot, s }` with rot in radians; box dimensions above are for rot=0 (long axis = x) and swap for rot=PI/2.
- New tile kind `market` (about 10% weight): 3-4 stalls in two rows with a street between, crates, benches, lamps, a chest, a pinata chance. Also give `town` tiles: a dirt street strip is visual only
  (visuals draws it from the house positions), 1-2 fence runs between houses, 1 lamp, sometimes a billboard; `plaza`: bell tower + well + benches + fences; `yard`: sandbag corners + barrel stacks;
  `canyon`: unchanged; `start` tile: ring of 8 sandbag/fence pieces with gaps and the fountain (lobby characters stand on the 4 pads inside).
- Variety rule: no two adjacent tiles may be the same kind unless `grove` or `mesa`; first ring still guarantees 2 towns and 1 plaza.
- Rocks (mesa boulders) keep harvest ids; mesas get 1 large "arch" prop `t:'arch'` made of two pillars (box 1.2x1.2 h 5 each, 5 m apart) + a lintel box (6.4x1.2 from y 5 to 6.2): all solid.

## Collision rules (server + client must agree)
- All boxes are `[x0,y0,z0,x1,y1,z1,owner]` in match.solids and in each tile's `solids` (sent to clients). Server must never emit a visible model without a box.
- Client physics must: collide horizontally with every box overlapping the body capsule (radius ~0.4, height ~1.8) for any y, land ON TOP of boxes (roofs, steps, crates, deck chests' boxes are NOT solid), not tunnel at high fall/glide speed
  (sub-step the move so no step exceeds 0.3 m; verify with a test that falls at -30 m/s onto a roof slab and that a 20 m/s run into a wall stops), auto-step up ledges <= 0.45 m, allow jump (apex >= 1.3 m) to climb 0.8 m steps,
  keep the camera from clipping into solids (pull the third-person camera in when a box is between pivot and desired position), keep bullets blocked (server) and impact decals/sparks (visual) on boxes.
- Builds (walls/ramps/floors) must not be placeable overlapping a house/prop solid or a player (server rejects; client ghost turns red) and building floors must be walkable (already).
- Bots (server): treat boxes as blocked in 3D using their y (a bot at y=0 is not blocked by a roof slab at y=3.2, but is blocked by walls, cacti, props, stairs lower steps); bots do not climb.

## Party Bus (visuals owns the model, client owns text + camera, server unchanged)
`makeBus()` keeps its signature/`userData.update(t)` (see how game.js uses it: `V.makeBus()` then positioned/rotated along the flight line; keep the model's forward axis the same as the old one, ~12-16 m long,
hung ~9 m below a big striped balloon; propeller/rear fan optional). Look: bright but weathered blue school-bus body with a lighter belly stripe, rows of dark windows with a few glowing ones, yellow rims and tyres,
front grille + round headlights + side mirrors, roof rack with a couple of crates and a bunting string of coloured flags, "PARTY BUS" lettering on the side (canvas texture), rust patches. Visible, readable
silhouette from the player seat (camera orbits it while aboard) and from the ground at 60-100 m (the balloon + bus must read from the island). Texts: "All aboard the Party Bus!", "The bus leaves the arena in Ns".

## Loot containers (visuals)
`world.chests` meshes (created in addTile from `T.chests`, positions y = chest.y || 0): `variant 'chest'` = chunky brown wooden chest, domed lid, gold-brown planks, riveted dark-steel corner brackets + two straps,
big padlock plate with a keyhole and a faint glowing seam; lid hinges open on `open` (animation as today: whatever `userData` the client already drives, keep it). `variant 'pinata'` = original party donkey piñata
(purple/pink/teal fringe layers, little ears, spindly legs, cargo box on the back) that bursts into confetti on open. Both need a bright minimap/loot-ring cue that already exists (keep). Gold chest variant for ARC_CHANCE stays.

## Map visuals (visuals)
Draw all new props/stairs/roof parapets exactly at the contract sizes; adobe houses get the stairs, parapet and awnings; add dirt-street strips (darker sand decals) following house door lines on `town` tiles, scattered
pebbles/dry-grass tufts, wooden fences with posts, painted market stalls with striped awnings, billboards (canvas text like "PARTY ARENA", "SUPPLY HERE", "BIRTHDAY GRILL"), windmills with slowly turning blades (animate in world.update),
string lights between lamps on market tiles (cheap emissive dots). Keep performance: per-tile baked mesh as now; animated bits (windmill blades, string lights) as tiny separate meshes only on tiles that have them.
Tile edge cliffs and sky as they are (user liked the look).

## REFERENCE UPDATE (supersedes the Party Bus / supply-crate wording above; user added two images)
Look at `../Resources photo/Battle bus.jpg` (unfolded bus: build the 3D bus from it) and `../Resources photo/Loot drop.jpg` (unfolded supply crate + balloon). Do NOT copy the designer watermark; keep our own lettering ("PARTY BUS", "DROP").
- BUS (visuals `makeBus`): blue school-bus body (bright saturated blue with a lighter glossy roof sheen and slight painted wear), long roof with a dark octagonal roof HATCH plate with a round
  badge in the centre and two dark cross-straps over the roof; 9 tall dark side windows per side with thin red-lit seams, a big dark rounded windshield with two smaller side panes and a dark grille/bumper block at the front,
  amber headlights with silver trim, round red tail lights (2 per side) and a rear panel with the name plate; FOUR WHEELS on silver swing-out arms (each wheel on a pivoting arm extending outward from the body,
  black tyre + silver hub, as in the net), small silver mirrors near the front. Hang it under a big striped party balloon (gold/cream like the drop balloon is fine) with 4 ropes. Same size/axes/`userData.update(t)` API as the old makeBus;
  slow wheel spin + arm sway + balloon bob in update. Text on the bus: "PARTY BUS" on the rear plate and one side stripe.
- SUPPLY DROP (visuals `makeCake` replacement keeps its name + userData shape): the BLUE wooden crate from the sheet: chunky cube-ish crate (about 1.6 x 1.3 x 1.6 m), diagonal plank pattern (blue, wood grain, gold edge highlights, rust spots),
  dark bolted corner frame on every face, yellow stencil "DROP" on each side face (canvas texture), plus the big gold/cream vertically striped balloon (bulb shape with black rope outline, a round gold chevron emblem), two rope pairs to the crate.
  It descends under the balloon, then the balloon pops/deflates and the crate sits landed (existing hold-E mechanic). Make the landed crate solid on the server: box 1.6 x 1.3 x 1.6 centred on the drop (server adds/removes it with the drop).
- CHEST (visuals): chunky wooden treasure chest from the item sheet (brown planks, domed lid, dark riveted brackets and straps, padlock plate); gold variant for the Arc Blaster chest. PINATA (visuals) stays as the rare container variant.