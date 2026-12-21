// Client tile-world test (NOT YET RUN: the client agent had no shell). Real game.js + visuals.js + real server connection (lobby only);
// tile/zone messages are injected through the socket listeners. Usage: node --import ./register.mjs clientTiles.mjs [port]
import { spawn } from 'node:child_process';
const PORT = Number(process.argv[2] || 3431);
const PROJECT = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale';
const errors = [];
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
process.on('uncaughtException', e => errors.push('uncaught: ' + (e && e.stack || e)));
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
globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.document = { hidden: false, pointerLockElement: null, getElementById(id) { if (!els.has(id)) els.set(id, makeEl(id === 'game' || id === 'minimap' ? 'canvas' : 'div', id)); return els.get(id); },
  createElement: makeEl, createElementNS: (n, t) => makeEl(t), createTextNode: (t) => Object.assign(makeEl('#text'), { _text: String(t) }), querySelectorAll() { return []; }, querySelector() { return makeEl(); },
  addEventListener(t, f) { (dl[t] = dl[t] || []).push(f); }, removeEventListener() {}, exitPointerLock() {}, body: makeEl('body') };
const origErr = console.error; console.error = (...a) => errors.push('console.error: ' + a.join(' '));
const origWarn = console.warn; console.warn = () => {};
await import('file:///' + PROJECT + '/public/game.js');
const A = globalThis.__abr;
async function run(ms) { const end = performance.now() + ms; while (performance.now() < end) { if (rafCb) { const cb = rafCb; rafCb = null; try { cb(performance.now()); } catch (e) { errors.push('frame: ' + (e && e.stack || e)); rafCb = rafCb || cb; } } await sleep(16); } }
const emit = (ev, p) => A.socket.listeners(ev).forEach(f => f(p));
const until = async (fn, ms, l) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await run(50); } ok(false, 'timeout ' + l); return false; };

await until(() => A.S.view === 'lobby', 20000, 'lobby');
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
ok(/Arena moving in/.test(document.getElementById('stormInfo').textContent) && /0:1\d/.test(document.getElementById('stormInfo').textContent), `zone label "${document.getElementById('stormInfo').textContent}"`);
emit('snap', { alive: 2, phase: 'PLAYING', now: Date.now() + A.S.srvOff, pl: [], storm: { x: 14, z: -3, r: 58, nx: 20, nz: 0, nr: 50, phase: 3, name: 'Arena moving', endsAt: 0, tl: 30, dps: 3 } });
await run(200);
ok(A.S.storm.x === 14 && /Arena moving/.test(document.getElementById('stormInfo').textContent), 'moving zone x/z follow the snapshot');
emit('elim', { victim: A.S.id, vname: 'me', w: 'void', p: [0, -30, 0], left: 1, by: null });
ok(/FELL INTO THE VOID/.test(document.getElementById('banner').textContent), 'elim w=void shows FELL INTO THE VOID');

console.error = origErr; console.warn = origWarn;
const real = errors.filter(e => !/Failed to load|models\]|fetch|Request|ERR_INVALID_URL|Invalid URL/i.test(e));
ok(real.length === 0, `no client errors (${real.length})`); if (real.length) console.log(real.slice(0, 5).join('\n---\n'));
A.socket.close(); srv.kill(); setTimeout(() => process.exit(), 200);
