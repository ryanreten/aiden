// Client tile-world test (NOT YET RUN: the client agent had no shell). Real game.js + visuals.js + real server connection (lobby only);
// tile/zone messages are injected through the socket listeners. Usage: node --import ./register.mjs clientTiles.mjs [port]
import { spawn } from 'node:child_process';
const PORT = Number(process.argv[2] || 3431);
const PROJECT = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale';
const errors = [];
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
process.on('uncaughtException', e => { errors.push('uncaught: ' + (e && e.stack || e)); console.log('FAIL uncaught ' + (e && e.stack || e)); process.exitCode = 1; setTimeout(() => process.exit(1), 100); });
process.on('unhandledRejection', e => errors.push('unhandled: ' + (e && e.stack || e)));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const srv = spawn(process.execPath, ['server.js'], { cwd: PROJECT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${PORT}/health`)).ok) break; } catch (e) { /* boot */ } await sleep(250); }

const els = new Map();
const ctx2d = () => new Proxy({}, { get(t, k) { if (k in t) return t[k]; if (k === 'measureText') return () => ({ width: 40 }); if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); return () => {}; }, set(t, k, v) { t[k] = v; return true; } });
function makeEl(tag = 'div', id = '') {
  const el = { id, tagName: tag.toUpperCase(), style: {}, dataset: {}, children: [], _l: {}, value: '', width: 170, height: 170, parentNode: null, _text: '',
    classList: { _s: new Set(), add(...c) { c.forEach(x => this._s.add(x)); }, remove(...c) { c.forEach(x => this._s.delete(x)); }, toggle(c, f) { const on = f === undefined ? !this._s.has(c) : !!f; if (on) this._s.add(c); else this._s.delete(c); return on; }, contains(c) { return this._s.has(c); } },
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }, set textContent(v) { this._text = String(v); this.children = []; },
    addEventListener(t, f) { (this._l[t] = this._l[t] || []).push(f); }, removeEventListener() {},
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }, append(...cs) { cs.forEach(c => this.appendChild(typeof c === 'string' ? Object.assign(makeEl('#text'), { _text: c }) : c)); }, prepend(c) { this.children.unshift(c); },
    remove() { if (this.parentNode) { const i = this.parentNode.children.indexOf(this); if (i >= 0) this.parentNode.children.splice(i, 1); } },
    get lastChild() { return this.children[this.children.length - 1] || null; },
    querySelector(s) { const k = '__q' + s; return this[k] || (this[k] = makeEl('div')); }, querySelectorAll() { return []; },
    setAttribute() {}, getAttribute() { return null; }, getContext() { return ctx2d(); }, focus() {}, click() { if (this.onclick) this.onclick({}); }, requestPointerLock() { return Promise.resolve(); } };
  return el;
}
const dl = {}; let rafCb = null;
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.location = new URL(`http://localhost:${PORT}/`);
globalThis.innerWidth = 1280; globalThis.innerHeight = 720; globalThis.devicePixelRatio = 1;
const store = new Map([['abr-bots', '0']]);
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
// run EVERY callback asked for (match loop + lobby portrait), see featEnv.mjs
const rafQ = []; const runRaf = (t) => { for (const cb of rafQ.splice(0)) cb(t); };
globalThis.requestAnimationFrame = (cb) => { rafQ.push(cb); rafCb = runRaf; return 1; };
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.document = { hidden: false, pointerLockElement: null, getElementById(id) { if (!els.has(id)) els.set(id, makeEl(id === 'game' || id === 'minimap' ? 'canvas' : 'div', id)); return els.get(id); },
  createElement: makeEl, createElementNS: (n, t) => makeEl(t), createTextNode: (t) => Object.assign(makeEl('#text'), { _text: String(t) }), querySelectorAll() { return []; }, querySelector() { return makeEl(); },
  addEventListener(t, f) { (dl[t] = dl[t] || []).push(f); }, removeEventListener() {}, exitPointerLock() {}, body: makeEl('body') };
const origErr = console.error; console.error = (...a) => errors.push('console.error: ' + a.join(' '));
const origWarn = console.warn; console.warn = () => {};
await import('file:///' + PROJECT + '/public/game.js');
const A = globalThis.__abr;
async function run(ms) { const end = performance.now() + ms; while (performance.now() < end) { if (rafCb) { const cb = rafCb; rafCb = null; try { cb(performance.now()); } catch (e) { errors.push('frame: ' + (e && e.stack || e)); rafCb = rafQ.length ? runRaf : rafCb; } } await sleep(16); } }
const emit = (ev, p) => A.socket.listeners(ev).forEach(f => f(p));
const until = async (fn, ms, l) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await run(50); } ok(false, 'timeout ' + l); console.log(errors.slice(0, 4).join(' --- ')); return false; };

await until(() => A.S.view === 'lobby', 90000, 'lobby');
const srvNow = () => Date.now() + A.S.srvOff;
const mk = (gx, gz, extra = {}) => ({ k: `${gx},${gz}`, gx, gz, kind: 'town', seed: 1, appearAt: 0, dropAt: 0, warnAt: 0, houses: [], solids: [], trees: [{ id: `t${gx}_${gz}_0`, x: gx * 24 + 3, z: gz * 24, s: 1 }], rocks: [], scrap: [], cacti: [], props: [], towers: [], chests: [{ id: `t${gx}_${gz}_c`, x: gx * 24 - 3, z: gz * 24, open: false }], ...extra });
const now0 = Date.now();
emit('tiles', { now: now0 + 5000, reset: true, add: [mk(0, 0), mk(1, 0), mk(0, 1, { appearAt: srvNow() + 100000 })], warn: [], drop: [], gone: [] });
// groundY is module-private: probe it through the physics instead of exporting, using the tile map + rule
const rule = (x, z) => { const t = A.S.tiles.get(Math.floor((x + 12) / 24) + ',' + Math.floor((z + 12) / 24)); return !t ? -999 : (t.dropAt && srvNow() >= t.dropAt) ? -999 : srvNow() < t.appearAt + 2500 ? -999 : 0; };
ok(Math.abs(A.S.srvOff - 5000) < 200, `tiles.now sets the clock offset (${A.S.srvOff})`);
ok(A.S.tiles.size === 3 && A.S.harvest.size === 3 && A.S.chestPos.size === 3, 'reset+add registers tiles, harvestables (by id) and chests');
ok(rule(0, 0) === 0 && rule(30, 0) === 0 && rule(0, 24) === -999 && rule(100, 0) === -999, 'ground rule: tile 0, rising tile void, missing tile void');

// put the local player in a match-like state and run the real physics against the injected tiles
const me = A.S.me;
A.S.view = 'match'; A.S.phase = 'PLAYING'; me.inMatch = true; me.alive = true; me.aboard = false; me.sky = null;
me.pos.set(0, 0, 0); me.vel.set(0, 0, 0); me.onGround = true;
await run(300);
ok(me.onGround && Math.abs(me.pos.y) < 0.01, 'stands on tile (0,0)');
A.S.keys.KeyW = true; me.yaw = -Math.PI / 2; // walk +x
await until(() => me.pos.x > 11.5, 8000, 'reach tile edge'); // tile 1,0 exists: keeps walking
ok(me.onGround, 'walking onto the neighbouring tile stays grounded');
me.pos.set(0, 0, 8); me.yaw = 0; me.onGround = true; // face -z... walk +z toward the rising (void) tile at (0,1)
me.yaw = Math.PI; // forward = +z
await until(() => me.pos.y < -4, 8000, 'fall off the edge');
ok(me.pos.y < -4 && !me.onGround, `walking off an edge falls (y ${me.pos.y.toFixed(1)})`);
await run(300);
ok(/FELL INTO THE VOID/.test(document.getElementById('banner').textContent) && Number(document.getElementById('voidFall').style.opacity) > 0, 'void banner + vignette while falling');
A.S.keys.KeyW = false;

// landing on a tile from the air
me.pos.set(12, 10, 0); me.vel.set(0, 0, 0); me.onGround = false; me.sky = null;
await until(() => me.onGround, 4000, 'land');
ok(me.onGround && Math.abs(me.pos.y) < 0.01, 'falling onto a tile lands on it');

// ============================== plan 2: REAL collision tests (real game.js physics + camera against injected boxes) ==============================
{
  const K = A.S.keys, SB = A.S.world.solidBoxes, camera = A.camera;
  const clearBoxes = () => { SB.length = 0; };
  const keysOff = () => { K.KeyW = K.Space = K.ShiftLeft = false; };
  const place = (x, y, z, yaw, onG = true) => { me.pos.set(x, y, z); me.vel.set(0, 0, 0); me.onGround = onG; me.sky = null; me.glideT = 0; me.yaw = yaw; me.airT = 0; };
  const inside = (b) => me.pos.x + 0.4 > b[0] + 0.005 && me.pos.x - 0.4 < b[3] - 0.005 && me.pos.z + 0.4 > b[2] + 0.005 && me.pos.z - 0.4 < b[5] - 0.005 && me.pos.y + 1.8 > b[1] + 0.005 && me.pos.y < b[4] - 0.005;
  async function runChk(ms, boxes) { let bad = 0; const end = performance.now() + ms; while (performance.now() < end) { await run(16); for (const b of boxes) if (inside(b)) bad++; } return bad; }
  keysOff(); clearBoxes();

  // 1. sprint into a 0.3 m thick wall
  const wall = [3, 0, -6, 3.3, 3, 6, -1]; SB.push(wall);
  place(-3, 0, 0, -Math.PI / 2); K.KeyW = true; K.ShiftLeft = true;
  let bad = await runChk(1800, [wall]);
  ok(me.pos.x < 2.62 && me.pos.x > 2.4 && bad === 0, `sprint into a 0.3 m wall stops at the face (x ${me.pos.x.toFixed(3)}, inside-frames ${bad})`);
  keysOff();
  // 1b. 40 m/s horizontal glide into the same wall (tall version)
  clearBoxes(); const tall = [3, 0, -6, 3.3, 14, 6, -1]; SB.push(tall);
  place(-2, 6, 0, -Math.PI / 2, false); me.sky = 'glide'; me.vel.set(40, 0, 0);
  bad = await runChk(300, [tall]);
  ok(me.pos.x < 2.62 && bad === 0, `40 m/s horizontal dive into a 0.3 m wall does not tunnel (x ${me.pos.x.toFixed(3)}, inside-frames ${bad})`);
  me.sky = null;

  // 2. fall at -30 m/s onto a 0.3 m roof slab
  clearBoxes(); const slab = [-4, 3.2, -4, 4, 3.5, 4, 'h1']; SB.push(slab);
  place(0, 14, 0, 0, false); me.vel.set(0, -30, 0);
  await until(() => me.onGround, 3000, 'land on slab');
  ok(me.onGround && Math.abs(me.pos.y - 3.5) < 0.01 && me.vel.y === 0, `falling at -30 m/s lands ON the 0.3 m roof slab (y ${me.pos.y.toFixed(3)})`);
  place(1, 100, 1, 0, false); me.vel.set(0, -70, 0);
  await until(() => me.onGround, 4000, 'land on slab fast');
  ok(Math.abs(me.pos.y - 3.5) < 0.01, `falling at -70 m/s still lands on the slab (y ${me.pos.y.toFixed(3)})`);
  await run(500);
  ok(me.onGround && Math.abs(me.pos.y - 3.5) < 0.001, 'stands steadily on the roof');

  // 3. walk off the roof edge: falls to the ground
  place(3, 3.5, 0, -Math.PI / 2); K.KeyW = true;
  await until(() => me.pos.x > 4.8 && me.pos.y < 3, 3000, 'leave roof');
  ok(me.pos.y < 3 && !me.onGround, `walking off the roof edge falls (y ${me.pos.y.toFixed(2)})`);
  await until(() => me.onGround, 3000, 'land after roof edge');
  ok(me.onGround && Math.abs(me.pos.y) < 0.01, `lands on the ground after the roof edge (y ${me.pos.y.toFixed(3)})`);
  keysOff();

  // 4. jump up a 4-step 0.8 m staircase (0.9 m runs) onto a roof whose slab top is 3.5
  clearBoxes();
  const steps = [];
  for (let i = 0; i < 4; i++) steps.push([6 + 0.9 * i, 0, -0.9, 6 + 0.9 * (i + 1), 0.8 * (i + 1), 0.9, 'st']);
  const roof = [9.6, 3.2, -4, 14, 3.5, 4, 'h2']; SB.push(...steps, roof);
  place(4, 0, 0, -Math.PI / 2); K.KeyW = true;
  await run(600);
  ok(me.pos.x < 5.6 && me.pos.y === 0, `walking into a 0.8 m step without jumping is blocked (x ${me.pos.x.toFixed(2)}, y ${me.pos.y.toFixed(2)})`);
  K.Space = true;
  bad = 0; for (let i = 0; i < 300 && !(me.pos.y > 3.45 && me.pos.x > 10.2); i++) bad += await runChk(16, [...steps, roof]); // body fully over the roof slab and above its top
  K.Space = false; K.KeyW = false; await run(600);
  ok(me.pos.y > 3.45 && me.pos.x > 9.6 && bad === 0, `jumping up the 4-step staircase reaches the roof (x ${me.pos.x.toFixed(2)}, y ${me.pos.y.toFixed(2)}, inside-frames ${bad})`);
  keysOff();

  // 5. cactus-sized box (0.7 x 2.3 x 0.7): walk into it
  clearBoxes(); const cactus = [-0.35, 0, -5.35, 0.35, 2.3, -4.65, -1]; SB.push(cactus);
  place(0, 0, 0, 0); K.KeyW = true; // walk -z
  bad = await runChk(1500, [cactus]);
  ok(me.pos.z > -4.65 + 0.39 && me.pos.z < -4.65 + 0.45 && bad === 0, `walking into a cactus box stops at its face (z ${me.pos.z.toFixed(3)})`);
  keysOff();

  // 6. ledges: 0.4 m is stepped, 0.6 m is not (until jumping)
  clearBoxes(); const l4 = [3, 0, -3, 6, 0.4, 3, -1]; SB.push(l4);
  place(0, 0, 0, -Math.PI / 2); K.KeyW = true;
  await until(() => me.pos.x > 4, 3000, 'cross 0.4 ledge');
  await run(100);
  ok(me.onGround && Math.abs(me.pos.y - 0.4) < 0.01, `auto-steps a 0.4 m ledge without jumping (y ${me.pos.y.toFixed(3)})`);
  await until(() => me.pos.x > 6.6, 3000, 'walk off 0.4 ledge');
  await run(100);
  ok(me.onGround && Math.abs(me.pos.y) < 0.01, `walks off the ledge and sticks to the ground (y ${me.pos.y.toFixed(3)})`);
  keysOff();
  clearBoxes(); const l6 = [3, 0, -3, 6, 0.6, 3, -1]; SB.push(l6);
  place(0, 0, 0, -Math.PI / 2); K.KeyW = true;
  await run(1500);
  ok(me.pos.x < 2.61 && me.pos.y === 0, `does NOT step up a 0.6 m ledge (x ${me.pos.x.toFixed(2)}, y ${me.pos.y.toFixed(2)})`);
  K.Space = true;
  for (let i = 0; i < 200 && !(me.pos.x > 3.3 && me.pos.y > 0.55); i++) await run(16);
  K.Space = false; K.KeyW = false; await run(600);
  ok(me.pos.x > 3 && Math.abs(me.pos.y - 0.6) < 0.01 && me.onGround, `jumping gets onto the 0.6 m ledge (x ${me.pos.x.toFixed(2)}, y ${me.pos.y.toFixed(2)})`);
  keysOff();

  // 7. never end inside a box: teleport into one (mostly above the top -> up, otherwise sideways)
  clearBoxes(); const blk = [-1, 0, 5, 1, 2, 7, -1]; SB.push(blk);
  place(0, 1.7, 6, 0, false); await run(100);
  ok(!inside(blk) && Math.abs(me.pos.y - 2) < 0.02 && me.onGround, `teleported mostly above a box is pushed up onto it (y ${me.pos.y.toFixed(2)})`);
  place(0.8, 0, 6, 0, true); await run(100);
  ok(!inside(blk) && me.pos.y === 0 && (me.pos.x >= 1.39 || me.pos.x <= -1.39 || me.pos.z <= 4.59 || me.pos.z >= 7.39), `teleported into a box side is pushed out along the smallest axis (x ${me.pos.x.toFixed(2)}, z ${me.pos.z.toFixed(2)})`);

  // 8. fuzz: random inputs around a cluster of boxes never end inside one
  clearBoxes();
  const cluster = [[2, 0, 2, 4, 1, 4], [5, 0.5, -2, 7, 1.3, 3], [-4, 0, -4, -3.7, 3, 3], [-2, 2, -2, 2, 2.3, 2], [8, 0, 0, 8.3, 4, 6], [-7, 0, 6, -5, 0.8, 8]].map(b => [...b, -1]);
  SB.push(...cluster);
  let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  place(0, 0, 0, 0); let fbad = 0;
  for (let it = 0; it < 90; it++) {
    K.KeyW = rnd() < 0.8; K.Space = rnd() < 0.4; K.ShiftLeft = rnd() < 0.5; K.KeyA = rnd() < 0.2; K.KeyD = rnd() < 0.2;
    me.yaw += (rnd() - 0.5) * 3;
    if (rnd() < 0.1) place(rnd() * 14 - 7, rnd() * 6, rnd() * 14 - 7, me.yaw, false);
    if (me.pos.y < -3 || Math.hypot(me.pos.x, me.pos.z) > 11) place(0, 0, 0, me.yaw);
    fbad += await runChk(110, cluster);
  }
  K.KeyA = K.KeyD = false; keysOff();
  ok(fbad === 0, `fuzz: ${fbad} frames ended inside a box (0 expected)`);

  // 9. camera: pulled in by a wall box between the pivot and the desired lens position; never inside a box
  clearBoxes(); keysOff();
  place(0, 0, 0, 0); me.pitch = -0.1; await run(500);
  const camFree = camera.position.z;
  ok(camFree > 3, `camera control: no box, lens ${camFree.toFixed(2)} m behind`);
  const cwall = [-4, 0, 1.5, 4, 4, 1.8, -1]; SB.push(cwall);
  await run(1500); // r5 g2: the lens is pulled in with an eased move (16 m/s cap, ~0.25 s of camera time) instead of snapping; a real-time run on a loaded machine needs the longer wait
  const cp = camera.position;
  const camIn = cp.x > cwall[0] && cp.x < cwall[3] && cp.y > cwall[1] && cp.y < cwall[4] && cp.z > cwall[2] && cp.z < cwall[5];
  ok(cp.z < 1.5 && !camIn, `camera is pulled in by the wall box (z ${cp.z.toFixed(2)} < 1.5, inside=${camIn})`);
  clearBoxes(); const ceil = [-6, 2.2, -6, 6, 2.6, 6, -1]; SB.push(ceil);
  place(0, 0, 0, 0); me.pitch = 0.9; await run(1500);
  const c2 = camera.position;
  ok(!(c2.x > ceil[0] && c2.x < ceil[3] && c2.y > ceil[1] && c2.y < ceil[4] && c2.z > ceil[2] && c2.z < ceil[5]), `camera is not inside an overhead slab (y ${c2.y.toFixed(2)})`);
  me.pitch = -0.1;
  clearBoxes(); keysOff();

  // 10. 3D interaction distance: a roof-deck chest (y 3.5) is not reachable from the street, is from the roof
  A.S.chestPos.set('roofchest', { x: 0, y: 3.5, z: 0, tk: '0,0' });
  A.S.chests.set('roofchest', { userData: { open: false } });
  A.S.locked = true;
  const sent = []; const origEmit = A.socket.emit; A.socket.emit = (...a) => { sent.push(a); return A.socket; };
  const pressE = () => { delete A.S.keys.KeyE; dl.keydown.forEach(f => f({ code: 'KeyE', preventDefault() {} })); dl.keyup && dl.keyup.forEach(f => f({ code: 'KeyE' })); };
  place(0, 0, 0, 0); pressE(); await run(50);
  const sentStreet = sent.filter(a => a[0] === 'interact' && a[1] && a[1].id === 'roofchest').length;
  place(0, 3.5, 0, 0); pressE(); await run(50);
  const sentRoof = sent.filter(a => a[0] === 'interact' && a[1] && a[1].id === 'roofchest').length;
  A.socket.emit = origEmit; A.S.chests.delete('roofchest'); A.S.chestPos.delete('roofchest'); A.S.locked = false;
  ok(sentStreet === 0 && sentRoof >= 1, `chest interaction uses 3D distance (street ${sentStreet} sends, roof ${sentRoof} sends)`);
  place(0, 0, 0, 0);

  // 11. build ghost turns red when the cell overlaps a solid box, blue when free
  const ghostHex = () => { let hex = null; A.scene.traverse(o => { if (o.visible && o.material && o.material.color && o.parent && A.scene.children.includes(o) && [0xff4a4a, 0x5cc8ff].includes(o.material.color.getHex())) hex = o.material.color.getHex(); }); return hex; };
  A.S.inv = { mats: 500, stone: 0, metal: 0, slots: [null, null, null, null], rar: [0, 0, 0, 0], mag: [0, 0, 0, 0], ammo: {} };
  A.S.buildMode = 'wall'; place(0, 0, 0, 0); A.S.buildMat = 'wood';
  await run(200);
  const freeHex = ghostHex();
  const blocker = [-12, 0, -12, 12, 3, -1, -1]; SB.push(blocker); await run(200);
  const blockedHex = ghostHex();
  clearBoxes(); await run(200);
  const freeAgain = ghostHex();
  ok(freeHex === 0x5cc8ff && blockedHex === 0xff4a4a && freeAgain === 0x5cc8ff /* realR3: ghost colours are clear blue / red again (was toyT3 mint / coral); old note: /* toyT3: the ghost is soft mint (fits) / coral (blocked) from the toy palette instead of blue / pink */, `build ghost: free blue (${freeHex && freeHex.toString(16)}), over a solid red (${blockedHex && blockedHex.toString(16)}), free blue again (${freeAgain && freeAgain.toString(16)})`);
  A.S.buildMode = null; A.S.inv = null;
}

// drop schedule: warn toast then ground disappears
const k = '0,0';
me.pos.set(0, 0, 0); me.vel.set(0, 0, 0); me.onGround = true;
emit('tiles', { now: Date.now() + A.S.srvOff, add: [], warn: [{ k, at: srvNow() + 100 }], drop: [{ k, at: srvNow() + 1500 }], gone: [] });
await run(500);
ok(/collapsing/i.test(document.getElementById('toast').textContent) && A.S.tiles.get(k).state === 'warn', 'collapsing-tile warning toast');
await run(1500);
ok(rule(0, 0) === -999 && me.pos.y < 0, `standing tile dropped: player falls (y ${me.pos.y.toFixed(1)})`);
emit('tiles', { now: Date.now() + A.S.srvOff, gone: ['1,0'] });
ok(!A.S.tiles.has('1,0') && !A.S.harvest.has('t1_0_0') && !A.S.chestPos.has('t1_0_c'), 'gone removes tile, harvestables and chests');

// moving zone labels
emit('snap', { alive: 2, phase: 'PLAYING', now: Date.now() + A.S.srvOff, pl: [], storm: { x: 10, z: -5, r: 60, nx: 20, nz: 0, nr: 50, phase: 2, name: 'Holding', endsAt: 0, tl: 12, dps: 1 } });
await run(200);
ok(/* style2V3: own wording, the violet wall is now 'the Gloom' (S3 had Storm shrinks in, before that Arena moving in) */ /Gloom closes in/.test(document.getElementById('stormInfo').textContent) && /0:1\d/.test(document.getElementById('stormInfo').textContent), `zone label "${document.getElementById('stormInfo').textContent}"`);
emit('snap', { alive: 2, phase: 'PLAYING', now: Date.now() + A.S.srvOff, pl: [], storm: { x: 14, z: -3, r: 58, nx: 20, nz: 0, nr: 50, phase: 3, name: 'Arena moving', endsAt: 0, tl: 30, dps: 3 } });
await run(200);
ok(A.S.storm.x === 14 && /Gloom closing/.test(document.getElementById('stormInfo').textContent), 'moving zone x/z follow the snapshot');
emit('elim', { victim: A.S.id, vname: 'me', w: 'void', p: [0, -30, 0], left: 1, by: null });
ok(/FELL INTO THE VOID/.test(document.getElementById('banner').textContent), 'elim w=void shows FELL INTO THE VOID');

console.error = origErr; console.warn = origWarn;
const real = errors.filter(e => !/Failed to load|models\]|fetch|Request|ERR_INVALID_URL|Invalid URL/i.test(e));
ok(real.length === 0, `no client errors (${real.length})`); if (real.length) console.log(real.slice(0, 5).join('\n---\n'));
A.socket.close(); srv.kill(); setTimeout(() => process.exit(), 200);

