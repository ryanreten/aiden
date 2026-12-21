// node --import ./register.mjs arenaVisualsTest.mjs   (run inside the harness dir)
import * as THREE from 'three';
globalThis.window = globalThis; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
const mkCanvas = () => { const c = { width: 64, height: 64, getContext() { return new Proxy({}, { get(t, k) { if (k === 'canvas') return c; if (k in t) return t[k]; if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); if (k === 'measureText') return () => ({ width: 10 }); return () => {}; }, set(t, k, v) { t[k] = v; return true; } }); } }; return c; };
globalThis.document = { createElement: () => mkCanvas(), createElementNS: () => mkCanvas() };
globalThis.addEventListener = () => {};
const V = await import('file:///C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/visuals.js');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const mk = (gx, gz, kind, extra = {}) => ({ k: gx + ',' + gz, gx, gz, kind, seed: 5, appearAt: 0, dropAt: 0, warnAt: 0, houses: [], solids: [], trees: [], rocks: [], scrap: [], cacti: [], props: [], towers: [], chests: [], ...extra });
// style5 Y2: scene-graph freeze (static matrices), tile culling for the render walks, collider pre-filter data
V.setGfx && 0;
const scene = new THREE.Scene(); scene.matrixAutoUpdate = false;
const tl = [];
for (let i = 0; i < 10; i++) tl.push(mk(i + 1, 0, i === 1 ? 'town' : 'yard', i === 1 ? { houses: [{ id: 'y2h', x: 48, z: 0, w: 9, d: 8, h: 3.2, doorN: true, color: '#c9553d', roof: 'deck' }], solids: [[43.5, 0, -4, 52.5, 3.2, -3.7, 'y2h']], chests: [{ id: 'y2c', x: 50, z: 4, y: 0 }] } : {}));
const world = V.buildWorld(scene, { tiles: tl }, {});
world.update(0.016, Date.now());
scene.updateMatrixWorld();
const t1 = world.tiles.get('2,0');
ok(t1 && t1.baked, 'tile 2,0 baked');
const cont = t1.group.children.find((o) => o.userData && o.userData.wk === 'content');
ok(cont && cont.matrixAutoUpdate === false && t1.group.matrixAutoUpdate === false && scene.matrixAutoUpdate === false, 'static tile content, tile group and scene have matrixAutoUpdate off');
{ const e = cont.matrixWorld.elements; ok(Math.abs(e[12] - 48) < 1e-6 && Math.abs(e[13]) < 1e-6 && Math.abs(e[14]) < 1e-6, 'frozen content mesh sits at its tile (x=48) after the first updateMatrixWorld'); }
const chest = world.chests.get('y2c');
ok(chest && chest.matrixAutoUpdate === false, 'world chest is frozen');
{ const lid = chest.userData.lid; chest.userData.open = true; for (let i = 0; i < 40; i++) V.updateProps(0.016, [chest], [], null); scene.updateMatrixWorld();
  ok(lid.rotation.x < -0.5 && Math.abs(lid.matrixWorld.elements[6] - (lid.parent.matrixWorld.elements[6] * Math.cos(lid.rotation.x) + lid.parent.matrixWorld.elements[5] * Math.sin(lid.rotation.x))) < 1.5, 'the chest lid swings open and its world matrix follows (lid.rotation.x=' + lid.rotation.x.toFixed(2) + ')');
  const w0 = lid.matrixWorld.elements.slice(); for (let i = 0; i < 20; i++) V.updateProps(0.016, [chest], [], null); scene.updateMatrixWorld(); ok(lid.matrixWorld.elements.every((v, k) => Math.abs(v - w0[k]) < 0.2), 'a settled lid stays put'); }
// a moving tile drags its frozen children along (rise from below + fall)
{ const tr = mk(20, 0, 'yard', { appearAt: Date.now() + 100000 }); const t = world.addTile(tr); world.update(0.016, Date.now()); scene.updateMatrixWorld();
  ok(t.group.visible === false && Math.abs(t.group.matrix.elements[13] + 40) < 1e-6, 'a tile waiting to appear sits 40 m down (matrix updated)');
  tr.appearAt = Date.now() - 100; t.appearAt = tr.appearAt; world.update(0.016, Date.now()); world.update(0.016, Date.now()); scene.updateMatrixWorld();
  const gm = t.group.children.find((o) => o.userData && o.userData.wk === 'ground'); ok(gm && Math.abs(gm.matrixWorld.elements[13] - t.group.position.y) < 1e-6 && t.group.position.y > -45 && t.group.position.y < -30, 'the ground mesh follows the rising tile (y=' + t.group.position.y.toFixed(2) + ')'); }
// tile culling: camera at the first tile looking +x: tiles far behind are hidden for the call only, then restored
{ const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 700); cam.position.set(24 * 4, 2, 0); cam.lookAt(24 * 4 + 50, 2, 0); cam.updateMatrixWorld(true);
  const vis0 = world.list.map((t) => t.group.visible); const culled = world.cull(cam, false);
  const behind = world.tiles.get('1,0'), ahead = world.tiles.get('8,0');
  ok(culled && culled.length >= 2 && behind.group.visible === false && ahead.group.visible === true, 'cull: tiles behind the camera are hidden (' + (culled ? culled.length : 0) + '), tiles in front stay');
  world.uncull(culled); ok(world.list.every((t, i) => t.group.visible === vis0[i]), 'uncull restores every tile'); }
// collider boxes for the game.js ray pre-filter
ok(world.colliders.length === world.solidBoxes.length && world.colliders.every((m) => Array.isArray(m.userData.sb)), 'every collider carries its box (userData.sb)');
ok(typeof world.solidVer === 'number', 'solidVer exists');
{ const v0 = world.solidVer; world.addTile(mk(30, 0, 'town', { solids: [[720, 0, 0, 724, 3, 4, 'y2x']] })); const v1 = world.solidVer; world.removeTile('30,0'); ok(v1 > v0 && world.solidVer > v1, 'solidVer bumps when boxes are added / removed'); }
// ---- style7 W3 (CODE_REVIEW_round5 #7: coverage the first y2 test did not have) + the shadow-pass triangle LOD
{
  const { shadowLod, SHL, shBefore, shAfter, QUALITY, DYN } = V.__perfTest;
  const n = 4000, pos = new Float32Array(n * 9), col = new Float32Array(n * 9), big0 = [];
  for (let i = 0; i < n; i++) { const sz = i % 3 === 0 ? 1.0 : 0.03; if (i % 3 === 0) big0.push(i); pos.set([i, 0, 0, i + sz, 0, 0, i, sz, 0], i * 9); for (let k = 0; k < 9; k++) col[i * 9 + k] = i / n; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
  shadowLod(mesh);
  const nbig = big0.length, area = (j) => { const p = geo.attributes.position.array, ax = p[j * 9 + 3] - p[j * 9], ay = p[j * 9 + 4] - p[j * 9 + 1], bx = p[j * 9 + 6] - p[j * 9], by = p[j * 9 + 7] - p[j * 9 + 1]; return 0.5 * Math.abs(ax * by - ay * bx); };
  ok(Array.isArray(mesh.userData.shC) || mesh.userData.shC instanceof Int32Array, 'shadowLod: a non-indexed content-like mesh (4000 tris, a third of them large) gets a per-threshold draw count');
  ok(mesh.userData.shC[SHL.k] === nbig * 3, 'shadowLod: the shadow draw count at thr 0.01 is exactly the large triangles (' + mesh.userData.shC[SHL.k] + ' vertices = ' + nbig + ' triangles)');
  let sortedOk = true; for (let j = 0; j < n; j++) { const a = area(j); if (j < nbig ? a < SHL.thr : a >= SHL.thr) { sortedOk = false; break; } }
  ok(sortedOk, 'shadowLod: the first nbig triangles are all >= 0.01 m2, the rest all smaller');
  { const keyOf = (j) => geo.attributes.position.array[j * 9].toFixed(1) + '/' + (geo.attributes.color.array[j * 9] * n).toFixed(0); const seen = new Set(); let same = true; for (let j = 0; j < n; j++) { seen.add(keyOf(j)); if (Math.abs(geo.attributes.position.array[j * 9] - geo.attributes.color.array[j * 9] * n) > 1e-3) same = false; }
    ok(seen.size === n && same, 'shadowLod: every triangle is kept exactly once and its other attributes (colour) travel with it (' + seen.size + ' of ' + n + ')'); }
  const wasOn = SHL.on; SHL.on = true; shBefore(null, mesh, null, null, geo); const c1 = geo.drawRange.count; shAfter(null, mesh, null, null, geo); const c2 = geo.drawRange.count;
  ok(c1 === nbig * 3 && c2 === Infinity, 'shadow pass draw range = the large prefix, restored to Infinity after the object (main pass draws everything)');
  SHL.on = false; shBefore(null, mesh, null, null, geo); ok(geo.drawRange.count === Infinity, 'SHL.on = false leaves the draw range alone'); SHL.on = wasOn;
  const m2 = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(300 * 9).fill(0.0), 3)), new THREE.MeshBasicMaterial()); shadowLod(m2); ok(m2.userData.shC === undefined, 'shadowLod: a small mesh (< 3000 triangles) is left untouched');
}
{ // cull: the shadow-box branch (a tile outside the view but inside the sun shadow box must stay visible on a shadow-refresh frame)
  const { QUALITY } = V.__perfTest;
  const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 700); cam.position.set(24 * 6, 2, 0); cam.lookAt(24 * 6 + 50, 2, 0); cam.updateMatrixWorld(true);
  const sun0 = QUALITY.sun; QUALITY.sun = { position: new THREE.Vector3(24 * 6 + 20, 60, 20), target: { position: new THREE.Vector3(24 * 6, 0, 0) }, shadow: { camera: { right: 40 } } };
  const behind = world.tiles.get('4,0'), far = world.tiles.get('1,0');
  const c1 = world.cull(cam, false); const hiddenNoShadow = behind.group.visible === false; world.uncull(c1);
  const c2 = world.cull(cam, true); const keptWithShadow = behind.group.visible === true, farHidden = far.group.visible === false; world.uncull(c2);
  QUALITY.sun = sun0;
  ok(hiddenNoShadow && keptWithShadow && farHidden, 'cull(cam, shadowNow=true): a tile behind the camera but inside the shadow box stays visible, a tile far outside still hides (without shadow it hides)');
}
{ // DYN: the scale only moves while the running 96th percentile of the GPU ms is over hi / under lo, and stays inside [min, 1]
  const { DYN, QUALITY, POST, dynSample } = V.__perfTest;
  ok(DYN.p === 0.95 && DYN.hi < 16.5 && DYN.min >= 0.8 && DYN.min <= 0.9, 'DYN targets the 95th percentile under 16.5 ms with the 0.85 floor (p ' + DYN.p + ', hi ' + DYN.hi + ', min ' + DYN.min + ')');
  const keep = { mode: QUALITY.mode, force: QUALITY.force, comp: QUALITY.compiling, on: POST.on, ready: POST.ready, s: DYN.s, q: DYN.q, n: DYN.n, don: DYN.on };
  QUALITY.mode = 'balanced'; QUALITY.force = false; QUALITY.compiling = false; POST.on = true; POST.ready = true; DYN.on = true;
  let rng = 777; const rnd = () => (rng = (rng * 1664525 + 1013904223) >>> 0) / 4294967296; const feed = (n, f) => { for (let i = 0; i < n; i++) dynSample(f()); };
  DYN.n = 0; DYN.s = 1; DYN.q = 0; feed(400, () => 20); ok(DYN.s < 1 && DYN.s >= DYN.min, 'a slow GPU (20 ms) lowers the scale after the 120-sample warm-up (s = ' + DYN.s.toFixed(3) + ')');
  feed(30000, () => 20); ok(Math.abs(DYN.s - DYN.min) < 1e-9, 'and it stops at the floor ' + DYN.min + ' (s = ' + DYN.s.toFixed(3) + ')');
  feed(40000, () => 9); ok(DYN.s === 1, 'a fast GPU (9 ms) brings it back to 1');
  DYN.n = 0; DYN.s = 0.9; DYN.q = 0; feed(6000, () => 9.5 + rnd() * 5.3); { const s0 = DYN.s; ok(Math.abs(s0 - 0.9) < 0.02, 'a 96th percentile inside the band (about 14.6 ms, between lo and hi) leaves the scale alone (s = ' + s0.toFixed(3) + ')'); }
  DYN.n = 0; DYN.s = 1; DYN.q = 0; feed(6000, () => 11 + rnd() * 8); ok(DYN.s < 0.9, 'a 96th percentile of ~18.7 ms pulls the scale down (s = ' + DYN.s.toFixed(3) + ')');
  feed(300, () => 80); const s80 = DYN.s; DYN.n = 0; DYN.s = 1; DYN.q = 0; feed(500, () => 80); ok(DYN.s === 1, 'hitch samples (> 45 ms: shader links / bakes) are ignored');
  QUALITY.mode = 'fast'; DYN.n = 0; DYN.s = 1; feed(2000, () => 25); ok(DYN.s === 1, 'outside Balanced nothing moves');
  QUALITY.mode = keep.mode; QUALITY.force = keep.force; QUALITY.compiling = keep.comp; POST.on = keep.on; POST.ready = keep.ready; DYN.s = keep.s; DYN.q = keep.q; DYN.n = keep.n; DYN.on = keep.don;
}
