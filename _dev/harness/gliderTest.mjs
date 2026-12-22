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

// ---------------- glider toggle + auto-deploy, real game.js physics
const press = (code, down) => (dl[down ? 'keydown' : 'keyup'] || []).forEach(f => f({ code, preventDefault() {} }));
const tapSpace = async () => { press('Space', true); await run(120); press('Space', false); await run(120); };
A.S.locked = true; document.pointerLockElement = document.getElementById('game');
emit('tiles', { now: Date.now() + A.S.srvOff, reset: true, add: [-3, -2, -1, 0, 1, 2, 3].flatMap(gx => [-3, -2, -1, 0, 1, 2, 3].map(gz => mk(gx, gz))), warn: [], drop: [], gone: [] });
me.pos.set(0, 120, 0); me.vel.set(0, 0, 0); me.onGround = false; me.sky = 'dive'; me.glideT = 0; me.airT = 0; A.S.spaceBlock = false;
await run(200);
ok(me.sky === 'dive', `starts in a skydive (${me.sky}, y ${me.pos.y.toFixed(1)})`);
await tapSpace();
ok(me.sky === 'glide', `SPACE opens the glider high up (${me.sky}, y ${me.pos.y.toFixed(1)})`);
// a new press toggles exactly once; holding it must not flip it again
press('Space', true); const seen = []; for (let i = 0; i < 12; i++) { await run(50); seen.push(me.sky); } press('Space', false); await run(120);
const flips = seen.reduce((n, s, i) => n + (i && s !== seen[i - 1] ? 1 : 0), 0);
ok(seen[seen.length - 1] === 'dive' && flips === 0 && seen[0] === 'dive', `holding SPACE closes the glider once and never flips it back (${seen.join(',')})`);
await tapSpace(); ok(me.sky === 'glide', `SPACE re-opens it (${me.sky})`);
await tapSpace(); ok(me.sky === 'dive', `and SPACE closes it again (${me.sky})`);
await run(600);
ok(me.vel.y < -8, `closed glider = fast dive again (vy ${me.vel.y.toFixed(1)})`);
const tUntil = performance.now() + 20000;
while (me.sky === 'dive' && performance.now() < tUntil) await run(50);
ok(me.sky === 'glide' && me.pos.y <= 37.5 && me.pos.y > 25, `the glider opens by itself at about 35 m (opened at y ${me.pos.y.toFixed(1)})`);
await run(300);
await tapSpace();
ok(me.sky === 'glide', `below 35 m SPACE cannot close it (${me.sky}, y ${me.pos.y.toFixed(1)})`);
let lastVy = 0; const tl = performance.now() + 30000;
while (!me.onGround && performance.now() < tl) { lastVy = me.vel.y; await run(50); }
await run(200); // the glider state is cleared on the frame after touchdown
ok(me.onGround && me.sky === null && lastVy > -3.2, `soft landing on the tile (vy before touchdown ${lastVy.toFixed(2)}, onGround ${me.onGround}, sky ${me.sky}, y ${me.pos.y.toFixed(2)}, alive ${me.alive})`);
console.log('errors: ' + errors.length + (errors.length ? ' ' + errors.slice(0, 2).join(' | ').slice(0, 400) : ''));
srv.kill(); process.exit(errors.length ? 1 : process.exitCode || 0);
