# Aiden's Birthday Royale — PLAN (Phase 1, verified 2026-11-28)

## 1. Verified Dependencies & Importmap
- Runtime: Node >= 20 (tested with v26.13.1 LTS). `npm install` done: `express@^5.3.0`, `socket.io@^4.8.4`.
- Three.js **0.187.0** (npm `latest`). All URLs below returned HTTP 200 on jsDelivr and unpkg.
```html
<script type="importmap">
{ "imports": {
    "three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js",
    "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/"
} }
</script>
<script type="module" src="/game.js"></script>
```
- Usage: `import * as THREE from 'three'`; `import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'`
  (GLTFLoader imports `../utils/BufferGeometryUtils.js` + `../utils/SkeletonUtils.js`; both verified 200).
- Fallback CDN (swap the prefix only): `https://unpkg.com/three@0.187.0/...`
- Socket.io client (served by the server itself, verified in package): `import { io } from '/socket.io/socket.io.esm.min.js'`
- API gotchas: `THREE.Clock` is **deprecated in r187**, so use `THREE.Timer` (`timer.update(ts); timer.getDelta()`).
  Avoid `Matrix3.rotate/scale/translate`. Express 5: no bare `'*'` routes (use `/{*splat}`) and only `express.static`.
- Static caching: `app.use('/models', express.static('public/models', { maxAge: '1d' }))` **before** `app.use(express.static('public'))`,
  so laptops download the 14.3 MB once a day (if a model changes, bump `?v=N` on its URL). HTML/JS keep default caching for quick fixes.
- Render free tier: one instance, so in-memory state is fine. Use `process.env.PORT`. The instance sleeps when idle;
  open the URL about 1 min before the party.

## 2. Hard 5-File Architecture
| File | Owns | Must NOT contain |
|---|---|---|
| `package.json` | deps, `"start": "node server.js"`, engines | — |
| `server.js` | Express static `/public`; Socket.io; **MAP data** (landmarks, house wall AABBs, chest spots, spawn ring) sent in `welcome`; match state machine `LOBBY→COUNTDOWN→PLAYING→ENDED`; 20 Hz tick; HP/shield/damage; hitscan vs player capsules + wall AABBs; inventory/ammo/mats; build grid; chests; storm; supply drop; scores | rendering, DOM |
| `public/index.html` | importmap, CSS, HUD DOM (HP/shield bars, mats, ammo, hotbar, killfeed, crosshair, hit-marker, banner), `<canvas id=minimap>`, lobby/name/color/ready screen, end screen | game logic |
| `public/visuals.js` | renderer/scene/sky/lights/fog; `buildWorld(map)`; `loadModels()` with per-model procedural fallback; CanvasTexture factory; articulated character rig + animation; weapons, chests, cake, crown, walls, pads, storm wall; FX (tracers, sparks, confetti, damage numbers); `drawMinimap()` | sockets, input |
| `public/game.js` | boot, socket wiring, input (pointer lock, WASD/Space/Shift + locked keys below), client movement + AABB collision, 3rd-person camera, 100 ms snapshot interpolation of remote players, firing requests, build ghost, HUD updates, spectator | mesh construction details |
- Single source of truth: `server.js` owns the map, and the client only renders what `welcome.map` says. No shared module needed.
- **Locked controls:** `1` AR · `2` Shotgun · `3` Gold Blaster · `Q` Wood Wall · `F` Launch Pad · `E` Interact (chests = tap;
  Cake Drop = hold 2 s with a client progress ring, server re-checks range at the end) · `R` Reload · LMB fire · Esc release mouse.
- Exports in visuals.js (contract): `initRenderer, buildWorld, loadModels, makeCharacter(color), animateCharacter(rig, state, dt),
  makeWall, makePad, makeChest, makeCake, makeCrown, makeStorm, fx.{tracer,sparks,confetti,dmgNumber}, drawMinimap`.

## 3. Asset Manifest
**Downloaded to `public/models/`** (total 14.3 MB; no per-file size cap. Each laptop loads it once behind a loading bar, then the browser caches it).
Kenney (textures embedded; Khronos gltf-validator: 0 errors/0 warnings; ~280 KB):
| File | Size | Tris | Use |
|---|---|---|---|
| `blaster-repeater.glb` | 75.6 KB | ~700 | Assault Rifle |
| `blaster.glb` | 68.8 KB | ~624 | Shotgun (scale 1.15); Golden Party Blaster = same mesh + gold `MeshStandardMaterial` override (metalness .9, emissive #6b4a00) |
| `tree.glb` | 44.5 KB | ~330 | Round tree, InstancedMesh ×60 |
| `grass-trees-tall.glb` | 57.1 KB | ~472 | Tree cluster tile, InstancedMesh ×25 |
| `cloud.glb` | 33.1 KB | ~204 | Sky clouds ×12, slow drift |
KayKit, CC0 (GLB header + length checked; each character has a 41-joint skin and 76 clips):
| File | Size | Use |
|---|---|---|
| `Knight.glb` `Barbarian.glb` `Mage.glb` `Rogue.glb` | ~3.5 MB each | one distinct character per player (lobby pick, unique). Clips used: `Idle`, `Running_A`, `Running_Strafe_Left/Right`, `Walking_Backwards`, `Jump_Start/Idle/Land`, `2H_Ranged_Aiming`, `2H_Ranged_Shooting`, `Hit_A`, `Death_A`, `Cheer`. Hide the non-skinned prop meshes (sword/shield/staff) and attach the Kenney blaster to the right-hand slot bone (name containing `handslot` + `r`). Normalize to 1.8 m via bbox, with a player-color rim + name tag. |
| `chest.glb` / `chest_gold.glb` | 80 / 137 KB | 8 loot chests / Cake Drop pedestal. 2 meshes (body + lid): rotate the lid on open. |
KayKit character rules: clone per player with `SkeletonUtils.clone(gltf.scene)` (never `.clone()`, which breaks skin bindings). Build an
`AnimationMixer` per clone. On load, auto-map roles → actual clip names by case-insensitive match (`idle`→/^idle$/, `run`→/running_a/,
`jump`→/jump_idle/, `shoot`→/2h_ranged_shoot/, `death`→/death_a$/, `cheer`→/cheer/), falling back to clip 0 and logging misses.
Blaster: attach to the bone whose name matches /handslot.*r|hand.*r/i. If none is found, parent it to the root at offset `(0.25, 1.1, 0.35)`.
Credits/licensing are in `public/models/CREDITS.md`. Load all via `Promise.allSettled`. Each failure is logged and swapped for its procedural fallback (box/cone primitives).

**Procedural (CanvasTexture + primitives, no files):**
- Ground: 150×150 grass (noise-speckle canvas 256², repeat 24), sand ring r 75–85, water plane (animated UV offset). Play area is flat at y=0.
- Houses (×5, 1–2 per landmark): wall segments as boxes (plank texture), door gap 1.6 m, 2 window holes, prism roof
  (shingle stripes), pastel per landmark. Every wall box = one AABB in `map.solids`, so collision and hitscan are trivial.
- Fallback character rig (used only if a KayKit GLB fails/times out after 8 s; same `setAnim()` API): `root→hips→{torso→{head(+party-hat cone), armL/R(upper→lower→hand)}, legL/R(thigh→shin)}`;
  rounded boxes; player color + white trim; sine walk/run, aim pose (arms to weapon), jump/glide pose, hit flash, death = ragdoll-tip + confetti.
- Chest fallback: box + hinged lid, wood texture + gold trim, glow sprite while closed (glow also on the GLB). Opened lid stays open.
- Birthday Cake drop: 3 stacked cylinders (frosting-drip canvas), 5 candles (emissive flame sprites), 3 balloons + strings while falling.
- Birthday Crown: open cylinder + 5 cone spikes, gold standard material; sits on the winner's head.
- Wood Wall: 4×3×0.25 box, plank texture; ghost = same mesh, blue 40% opacity. Launch Pad: 2.4 m disc with an arrow/balloon canvas, bounce anim.
- Storm: open cylinder r=storm.r, h=60, purple shader (scrolling stripes + Fresnel alpha, `depthWrite:false`) + purple screen tint when outside.
- Minimap: 2D canvas 160²: island, landmark labels, current/next circle, self arrow, drop icon.

## 4. Socket.io Event Contract (server-authoritative; positions as `[x,y,z]` rounded to 0.01)
Client → Server
| Event | Payload | Server rule |
|---|---|---|
| `join` | `{name, color, char}` | name ≤12 chars; `char` ∈ knight/barbarian/mage/rogue, unique (server reassigns if taken); max 4 players, extras = spectators |
| `ready` | `{ready}` | host (first joiner) may `start` when all joined are ready, **including 1 player** |
| `start` | `{}` | host only → COUNTDOWN 5 s. 1 player = `solo:true` test mode |
| `move` | `{p:[x,y,z], yaw, pitch, anim, slot}` @20 Hz | speed clamp (≤ 1.3× max incl. pad launch); else snap back |
| `shoot` | `{slot, o:[x,y,z], d:[x,y,z]}` | fire-rate + ammo check; server raycasts players + walls |
| `reload` / `slot` | `{}` / `{slot}` | timers on server |
| `build` | `{kind:'wall'\|'pad', gx, gz, dir:0-3}` | 4 m grid; cost 10/20 mats; cell free; within 6 m of player |
| `interact` | `{id, hold?}` | chest (tap) or drop (`hold:'start'\|'end'`, server enforces ≥ 2 s and stays ≤ 2.5 m); first come wins |
| `rematch` | `{}` | from ENDED: all humans vote or host forces |

Server → Client
| Event | Payload |
|---|---|
| `welcome` | `{id, hostId, map:{size:150, landmarks:[{name,x,z}], solids:[[x0,y0,z0,x1,y1,z1]], chests:[{id,x,z,open}], spawns:[[x,z]], trees:[[x,z,scale,kind]]}, phase}` |
| `lobby` | `{players:[{id,name,color,char,ready,wins}], hostId}` |
| `matchStart` | `{t0, solo, spawns:{[id]:[x,z]}}` |
| `snap` @20 Hz | `{t, pl:[[id,x,y,z,yaw,pitch,anim,slot,hp,sh,alive,crown]], storm:{x,z,r,nx,nz,nr,phase,endsAt}}` |
| `inv` (to owner) | `{slots:[w,w,w], ammo:{ar,sg,gold}, mats, mag:[n,n,n]}` |
| `shot` | `{by, w, o, e}` (tracer; `e` = server hit point) |
| `dmg` | `{to, by, amt, hp, sh}` → hit marker + damage number |
| `elim` | `{victim, by, w, left}` |
| `build` / `unbuild` | `{key:"gx,gz,dir\|pad", kind, hp}` / `{key}` |
| `chest` | `{id, by}` (loot arrives via `inv`) |
| `drop` | `{state:'incoming'\|'landed'\|'claimed', x, z, by}` |
| `end` | `{winner, stats:[{id,kills,dmg,place}], next:'lobby'}` |

- `map.trees`: server generates once per server boot (seeded RNG, ~85 entries, ≥ 6 m from houses/chests/spawns) so all 4 players see identical foliage.
  `kind` 0 = `tree.glb`, 1 = `grass-trees-tall.glb`. Each tree also adds a trunk AABB (0.8×4×0.8 m × scale) to `solids` for collision + hitscan.
- End rule: normal match ends when ≤ 1 player is alive. `solo` test mode never auto-ends on "1 alive". It ends only on the player's death,
  storm P3 finishing, or host pressing `Esc → End test`.

Tuning (server constants): HP 100 + Shield 0–100. AR 18 dmg, 6 rps, mag 30. Shotgun 8×11 dmg, falloff after 8 m, 1.1 s, mag 5.
Gold Blaster 45 dmg, 3 rps, mag 12. Wall HP 150. Pad = +20 m/s up, then 3 s glide. **Spawn loadout:** AR + Shotgun, both mags full + 1 reserve mag each, **100 wood mats**
(slot 3 empty until the Cake). Chest = reserve ammo for both + **50 mats** (+50 shield 50% of the time).
Storm: 60 s grace → P1 shrink to r 50 over 40 s (1 dmg/s) → hold 35 s → P2 r 22 (3/s) → hold 25 s → P3 r 0 over 45 s (6/s). Round about 5 min.
Supply drop: announced at the end of P1 shrink, falls 15 s to a random point inside the next circle, hold E 2 s → full HP/Shield, Crown, Golden Blaster.

## 5. Recommended Upgrades (high impact, low code)
1. **Spectate + Instant Rematch loop** (~80 LOC): on `elim`, the camera follows the killer and click cycles through alive players.
   `end` shows a podium with stats, then 10 s back to LOBBY with a session scoreboard (`wins`, kills) kept in server memory, so the next round is one click away.
2. **Zero-asset Game Juice** (~120 LOC): hit markers, floating damage numbers (white = shield, yellow = HP), killfeed, confetti burst on elimination,
   and WebAudio-synthesized SFX (oscillator "pew", noise "boom", chime for chest/drop). This is the biggest feel upgrade per line of code.
3. **Toon Party Look** (~60 LOC): `MeshToonMaterial` with a 3-step gradient CanvasTexture, inverted-hull black outlines **only on chests
   and the Birthday Cake** (never on the skinned KayKit characters, where the hull would desync from skeletal animation, nor on
   instanced trees, walls or pads, to protect 60 FPS; characters get the player-color Fresnel rim instead),
   hemisphere light + one warm sun (`PCFShadowMap`, 2048 map following the player), exponential fog, gradient sky dome. Perf: pixelRatio ≤ 1.5, InstancedMesh foliage, < 150 draw calls.

## 6. Approved Decisions (2026-11-28)
1. **Movement: A**. The client moves itself and the server clamps speed and owns all combat/loot/builds.
2. **Rounds: A**. Single life, about 5 min rounds + instant rematch (1-player solo test allowed, see End rule).
3. **Aiden perk: A**. Cosmetic only (gold party hat + name sparkle, by name match).
4. **Characters**: KayKit animated GLBs (4 distinct), procedural rig as fallback only; no per-file size cap.
5. **Upgrades**: all 3 above approved. Project lives in `PROjects\aidens-birthday-royale\` (the root-level copy is not used).
