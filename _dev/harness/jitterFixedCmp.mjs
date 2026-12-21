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
const dl = {}; let rafCb = null; let fakeTs = performance.now();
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
await import('file:///C:/Users/thisi/.claude/jobs/9fc45d8a/tmp/cmp/aidens-birthday-royale/public/game.js');
const A = globalThis.__abr;
async function run(ms) { const end = performance.now() + ms; while (performance.now() < end) { if (rafCb) { const cb = rafCb; rafCb = null; try { cb(fakeTs += 16.667); } catch (e) { errors.push('frame: ' + (e && e.stack || e)); rafCb = rafCb || cb; } } await sleep(16); } }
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

// ---------------- jitter probe: record the real camera + player every frame in 4 situations
const cam = A.camera;
const rec = [];
async function runRec(ms, label) {
  const out = [];
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (rafCb) { const cb = rafCb; rafCb = null; try { cb(fakeTs += 16.667); } catch (e) { errors.push('frame: ' + (e && e.stack || e)); rafCb = rafCb || cb; } }
    out.push([performance.now(), cam.position.x, cam.position.y, cam.position.z, A.S.shake || 0, me.pos.x, me.pos.y, me.pos.z, me.onGround ? 1 : 0, cam.fov]);
    await sleep(16);
  }
  // jitter metrics: second difference of camera position (frame-to-frame change of velocity), y oscillation, ground flips
  let j2 = 0, j2max = 0, jy = 0, flips = 0, shakeFrames = 0, py = [], fovJ = 0;
  for (let i = 2; i < out.length; i++) {
    const a = out[i - 2], b = out[i - 1], c = out[i];
    const ddx = (c[1] - b[1]) - (b[1] - a[1]), ddy = (c[2] - b[2]) - (b[2] - a[2]), ddz = (c[3] - b[3]) - (b[3] - a[3]);
    const m = Math.hypot(ddx, ddy, ddz); j2 += m; j2max = Math.max(j2max, m); jy += Math.abs(ddy);
    if (c[8] !== b[8]) flips++;
    if (c[4] > 0.002) shakeFrames++;
    fovJ = Math.max(fovJ, Math.abs((c[9] - b[9]) - (b[9] - a[9])));
    py.push(c[6]);
  }
  const n = Math.max(1, out.length - 2);
  const pyR = py.length ? (Math.max(...py) - Math.min(...py)) : 0;
  console.log(`JITTER ${label}: frames ${out.length}, cam jerk mean ${(j2 / n * 1000).toFixed(1)} mm, max ${(j2max * 1000).toFixed(1)} mm, y-jerk mean ${(jy / n * 1000).toFixed(1)} mm, player y range ${pyR.toFixed(3)} m, ground flips ${flips}, shake frames ${shakeFrames}, fov jerk ${fovJ.toFixed(2)}`);
  rec.push({ label, out });
  return { mean: j2 / n, max: j2max, flips, shakeFrames, pyR };
}
const press = (code, down) => (dl[down ? 'keydown' : 'keyup'] || []).forEach(f => f({ code, preventDefault() {} }));
A.S.locked = true; document.pointerLockElement = els.get('game') || document.getElementById('game');
me.yaw = 0; me.pitch = -0.1;
emit('tiles', { now: Date.now() + A.S.srvOff, reset: true, add: [-2,-1,0,1,2].flatMap(gx => [-2,-1,0,1,2].map(gz => mk(gx, gz))), warn: [], drop: [], gone: [] }); me.pos.set(0, 0, 20); me.vel.set(0,0,0); await run(300);
await runRec(3000, 'idle flat');
me.pos.set(0,0,20); press('KeyW', true); await runRec(3000, 'walk flat'); press('KeyW', false); await run(400);
me.pos.set(0,0,30); await run(200); press('ShiftLeft', true); press('KeyW', true); await runRec(3000, 'sprint flat'); press('KeyW', false); press('ShiftLeft', false); await run(400);
// a long wall right next to the path (house-wall thickness), and a roof slab to stand on
const wallTile = mk(0, 0, { solids: [[1.2, 0, -11, 1.5, 3.2, 11, 'w'], [-6, 3.2, -6, -2, 3.5, -2, 'roof']] });
emit('tiles', { now: Date.now() + A.S.srvOff, reset: true, add: [wallTile, mk(1, 0), mk(0, 1), mk(0, -1), mk(-1, 0)], warn: [], drop: [], gone: [] });
me.pos.set(0.6, 0, 8); me.vel.set(0, 0, 0); me.yaw = 0; await run(300);
press('KeyW', true); await runRec(3000, 'walk along wall'); press('KeyW', false); await run(400);
me.pos.set(-4, 3.6, -4); me.vel.set(0, 0, 0); await run(600);
await runRec(2500, 'idle on roof slab');
press('KeyW', true); await runRec(2000, 'walk off roof'); press('KeyW', false);
console.log('errors: ' + errors.length + (errors.length ? ' ' + errors.slice(0, 2).join(' | ').slice(0, 400) : ''));
srv.kill(); process.exit(0);
