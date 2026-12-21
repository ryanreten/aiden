// node --import ./register.mjs arenaVisualsTest.mjs   (run inside the harness dir)
import * as THREE from 'three';
globalThis.window = globalThis; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
const mkCanvas = () => { const c = { width: 64, height: 64, getContext() { return new Proxy({}, { get(t, k) { if (k === 'canvas') return c; if (k in t) return t[k]; if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); if (k === 'measureText') return () => ({ width: 10 }); return () => {}; }, set(t, k, v) { t[k] = v; return true; } }); } }; return c; };
globalThis.document = { createElement: () => mkCanvas(), createElementNS: () => mkCanvas() };
globalThis.addEventListener = () => {};
const V = await import('file:///C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/visuals.js');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const mk = (gx, gz, kind, extra = {}) => ({ k: gx + ',' + gz, gx, gz, kind, seed: 5, appearAt: 0, dropAt: 0, warnAt: 0, houses: [], solids: [], trees: [], rocks: [], scrap: [], cacti: [], props: [], towers: [], chests: [], ...extra });
const cx = 24, cz = 0;
const tiles = [
  mk(0, 0, 'start'),
  mk(1, 0, 'town', { houses: [{ id: 't1_0_0', x: cx, z: cz, w: 9, d: 8, h: 3.2, doorN: true, color: '#c9553d', roof: 'deck' }], solids: [[cx - 4.5, 0, cz - 4, cx + 4.5, 3.2, cz - 3.7, 't1_0_0'], [cx - 4.5, 0, cz + 3.7, cx - 0.8, 3.2, cz + 4, 't1_0_0'], [cx - 0.8, 2.3, cz + 3.7, cx + 0.8, 3.2, cz + 4, 't1_0_0']], chests: [{ id: 't1_0_c', x: cx + 2, z: cz + 1, open: false }], cacti: [{ x: cx + 8, z: cz + 8, s: 1 }] }),
  mk(2, 0, 'grove', { trees: [{ id: 'a', x: 48, z: 3, s: 1.2 }], rocks: [{ id: 'b', x: 52, z: -4, s: 1 }], scrap: [{ id: 'c', x: 44, z: 6, s: 1 }] }),
  mk(0, 1, 'plaza', { props: ['tower', 'well', 'crate', 'truck', 'container', 'fountain', 'bell'].map((t, i) => ({ t, x: -8 + i * 2, z: 24 + i, rot: i, s: 1 })) }),
  mk(0, -1, 'canyon', { towers: [{ x: 0, z: -34, w: 20, d: 8, h: 28, rot: 0, c1: '#2b4a8a', c2: '#c9553d' }], solids: [[-10, 0, -38, 10, 28, -30, -1]] }),
  mk(-1, 0, 'mesa', { solids: [[-30, 0, -4, -22, 9, 4, -1]], appearAt: Date.now() + 1000 }),
];
const scene = new THREE.Scene();
const world = V.buildWorld(scene, { tiles: [tiles[0], tiles[1]] }, {});
for (const t of tiles.slice(2)) world.addTile(t);
ok(world.tiles.size === 6, 'six tiles added');
ok(world.solidBoxes.length === 5 && world.colliders.length === 5, 'solids synced');
ok(world.tileAt(25, 3) && world.tileAt(25, 3).k === '1,0' && !world.tileAt(500, 0), 'tileAt');
ok(world.chests.has('t1_0_c'), 'chest created');
world.setTileSchedule('2,0', Date.now() + 100, Date.now() + 600);
world.update(0.016, Date.now());
await new Promise(r => setTimeout(r, 700)); world.update(0.016, Date.now());
await new Promise(r => setTimeout(r, 1300)); world.update(0.016, Date.now());
ok(!world.tiles.has('2,0'), 'tile fell and removed itself');
world.removeTile('1,0');
ok(world.solidBoxes.length === 2 && !world.chests.has('t1_0_c'), 'removeTile cleans up');
// r4: once the world is live (update has run) tile content is baked a few tiles per frame, nearest first
{ const q0 = world.bakeQueue.length; const ts = [mk(11, 0, 'yard'), mk(12, 0, 'yard'), mk(13, 0, 'grove', { trees: [{ id: 'q', x: 312, z: 3, s: 1.2 }] })]; for (const t of ts) world.addTile(t);
  ok(world.tiles.size >= 3 && world.bakeQueue.length === q0 + 3 && world.tiles.get('13,0').geos.length === 0 && world.tiles.get('13,0').baked === false, 'live tile adds queue their content bake (solids/colliders stay synchronous)');
  { const ms0 = world.bakeStats.ms; world.update(0.016, Date.now()); ok(world.bakeStats.ms > ms0 && world.bakeQueue.length <= q0 + 3 && world.bakeQueue.length >= q0, 'r5: update makes baking progress inside its ~3.5 ms time budget (slices of a tile, not the whole queue)'); }
  for (let i = 0; i < 12; i++) world.update(0.016, Date.now()); ok(world.bakeQueue.length === 0 && world.tiles.get('13,0').geos.length >= 1 && world.tiles.get('13,0').baked, 'the queue drains over a few frames');
  world.addTile(mk(14, 0, 'yard')); world.removeTile('14,0'); ok(world.bakeQueue.length === 0 && !world.tiles.has('14,0'), 'removing a queued tile cancels its bake');
  // r5: sliced bake + no bare tiles: a queued tile stays hidden until its content exists, then rises in over 450 ms
  { const t = world.addTile(mk(15, 0, 'grove', { trees: [{ id: 'r5a', x: 360 + 3, z: 3, s: 1.2 }, { id: 'r5b', x: 360 - 4, z: -2, s: 1 }, { id: 'r5c', x: 360 + 1, z: -5, s: 0.9 }] }));
    ok(t.hideUntilBaked === true && t.baked === false, 'r5: a queued far tile is flagged hidden-until-baked');
    world.update(0.016, Date.now());
    let vis = null; for (let i = 0; i < 60 && !t.baked; i++) { world.update(0.016, Date.now()); if (!t.baked) vis = t.group.visible; }
    ok(vis === false || vis === null, 'r5: while its bake is unfinished the tile is not drawn (visible=' + vis + ')');
    ok(t.baked && t.hideUntilBaked === false && t.revealT0 > 0, 'r5: finished tile starts its reveal');
    world.update(0.016, Date.now()); ok(t.group.visible === true && t.group.position.y < -1, 'r5: the revealed tile rises into place (y=' + t.group.position.y.toFixed(2) + ')');
    while (performance.now() - t.revealT0 < 470) { /* wait out the 450 ms reveal */ }
    world.update(0.016, Date.now()); ok(t.group.position.y === 0 && !t.revealT0, 'r5: after 450 ms it sits at y = 0');
    const t2 = world.addTile(mk(16, 0, 'grove', { trees: [{ id: 'r5d', x: 384 + 3, z: 3, s: 1.2 }, { id: 'r5e', x: 384 - 4, z: -2, s: 1 }] })); let slices = 0; while (!t2.bakeStep(0)) slices++;
    ok(slices >= 2 && t2.baked && t2.geos.length >= 1, 'r5: bakeStep(0) advances one generator step at a time (' + (slices + 1) + ' steps) and completes the tile'); } }
world.setTileSchedule('9,9', 1, 2); world.addTile(mk(9, 9, 'yard'));
world.clearTiles();
ok(world.tiles.size === 0 && world.solidBoxes.length === 0, 'clearTiles');
for (const item of [{ k: 'heal' }, { k: 'shield' }, { k: 'shield', small: true }, { k: 'ammo', w: 'ar' }, { k: 'weapon', w: 'ar', rar: 2 }]) { const m = V.makeLoot(item); m.userData.update(0.016); }
ok(true, 'makeLoot kinds');
const storm = V.makeStorm(); V.updateStorm(storm, { x: 1, z: 2, r: 60, nx: 5, nz: 5, nr: 40 }, 1000); V.updateStorm(storm, null);
const cake = V.makeCake({}); V.updateProps(0.016, [], [], cake);
const ctx = mkCanvas().getContext('2d'); ctx.canvas = { width: 170, height: 170 };
V.drawMinimap(ctx, { landmarks: [] }, { tiles: [{ gx: 0, gz: 0, state: 'solid' }, { gx: 1, gz: 0, state: 'warn' }, { gx: 0, gz: 1, state: 'rising' }], storm: { x: 0, z: 0, r: 72, nx: 10, nz: 0, nr: 54 }, chests: [{ x: 1, z: 1 }], loot: [{ x: 2, z: 2, color: '#fff' }], me: { x: 0, z: 0, yaw: 0 } });
ok(true, 'storm, cake, minimap');

const part2 = await import("./arenaVisuals2Part.mjs"); await part2.default(V, ok, mk);
