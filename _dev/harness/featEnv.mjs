// r5 client features env (copy of clientEnv.mjs): + window listeners captured (wl), exported localStorage map, a recording fake Web Audio, a theme fetch stub.
// Shared client-test environment (round 4, clientA4): real game.js + visuals.js in Node with DOM stubs, a real server connection (lobby only)
// and a FAKE clock (performance.now) so frames can be fast-forwarded deterministically.
// Usage in a test:  import E from './clientEnv.mjs'  (run with: node --import ./register.mjs <test>.mjs <port>)
import { spawn } from 'node:child_process';
export const PORT = Number(process.argv[2] || 3900);
export const PROJECT = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale';
export const errors = [];
export let passes = 0, fails = 0;
export const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (c) passes++; else { fails++; process.exitCode = 1; } };
export const note = (m) => console.log('NOTE ' + m);
process.on('uncaughtException', e => { errors.push('uncaught: ' + (e && e.stack || e)); console.log('FAIL uncaught ' + (e && e.stack || e)); process.exitCode = 1; try { srv.kill(); } catch (er) { /* gone */ } setTimeout(() => process.exit(1), 100); });
process.on('unhandledRejection', e => errors.push('unhandled: ' + (e && e.stack || e)));
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
export const srv = spawn(process.execPath, ['server.js'], { cwd: PROJECT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://localhost:${PORT}/health`)).ok) break; } catch (e) { /* boot */ } await sleep(250); }

// ---- recording fake Web Audio (the music engine and sfx.js both run against it)
export const audio = { ctxs: [], oscs: [], bursts: [], nodes: 0, masters: [] };
class Param { constructor(v = 0) { this.value = v; this.ev = []; } setValueAtTime(v, t) { this.value = v; this.ev.push(['set', v, t]); return this; } exponentialRampToValueAtTime(v, t) { this.ev.push(['exp', v, t]); return this; } linearRampToValueAtTime(v, t) { this.ev.push(['lin', v, t]); this.target = v; return this; } setTargetAtTime(v) { this.target = v; return this; } cancelScheduledValues() { return this; } }
class FNode { constructor(kind) { audio.nodes++; this.kind = kind; this.out = null; this.disc = 0; } connect(n) { this.out = n; return n; } disconnect() { this.disc++; } }
class FGain extends FNode { constructor() { super('gain'); this.gain = new Param(1); } }
class FOsc extends FNode { constructor() { super('osc'); this.type = ''; this.frequency = new Param(440); this.t0 = 0; audio.oscs.push(this); } start(t) { this.t0 = t || 0; } stop() {} }
class FFilter extends FNode { constructor() { super('filter'); this.type = ''; this.Q = new Param(1); this.frequency = new Param(350); } }
class FSrc extends FNode { constructor() { super('src'); this.loop = false; this.buffer = null; audio.bursts.push(this); } start(t, off, dur) { this.t0 = t; this.off = off; this.dur = dur; } stop() {} }
class FakeCtx {
  constructor() { this.currentTime = 0; this.state = 'running'; this.destination = new FNode('dest'); this.sampleRate = 44100; audio.ctxs.push(this); }
  resume() { return Promise.resolve(); }
  createGain() { const g = new FGain(); if (!audio.masters.length) audio.masters.push(g); return g; }
  createOscillator() { return new FOsc(); } createBiquadFilter() { return new FFilter(); } createBufferSource() { return new FSrc(); }
  createBuffer(c, n) { audio.buffers = (audio.buffers || 0) + 1; return { length: n, getChannelData: () => new Float32Array(n) }; }
  decodeAudioData(bytes, okCb) { const buf = { duration: 115.2 }; setTimeout(() => okCb(buf), 5); return Promise.resolve(buf); }
}
globalThis.AudioContext = FakeCtx;
const realFetch = globalThis.fetch;
globalThis.fetch = (url, ...rest) => (String(url).includes('/audio/theme.mp3') ? Promise.resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(16) }) : realFetch(url, ...rest));
const els = new Map();
const ctx2d = () => new Proxy({}, { get(t, k) { if (k in t) return t[k]; if (k === 'measureText') return () => ({ width: 40 }); if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); return () => {}; }, set(t, k, v) { t[k] = v; return true; } });
function makeEl(tag = 'div', id = '') {
  const el = { id, tagName: tag.toUpperCase(), style: {}, dataset: {}, children: [], _l: {}, value: '', width: 170, height: 170, parentNode: null, _text: '',
    classList: { _s: new Set(), add(...c) { c.forEach(x => this._s.add(x)); }, remove(...c) { c.forEach(x => this._s.delete(x)); }, toggle(c, f) { const on = f === undefined ? !this._s.has(c) : !!f; if (on) this._s.add(c); else this._s.delete(c); return on; }, contains(c) { return this._s.has(c); } },
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }, set textContent(v) { this._text = String(v); this.children = []; },
    addEventListener(t, f) { (this._l[t] = this._l[t] || []).push(f); }, removeEventListener() {},
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }, append(...cs) { cs.forEach(c => this.appendChild(typeof c === 'string' ? Object.assign(makeEl('#text'), { _text: c }) : c)); }, prepend(c) { c.parentNode = this; this.children.unshift(c); },
    remove() { if (this.parentNode) { const i = this.parentNode.children.indexOf(this); if (i >= 0) this.parentNode.children.splice(i, 1); } },
    get lastChild() { return this.children[this.children.length - 1] || null; },
    querySelector(s) { const k = '__q' + s; return this[k] || (this[k] = makeEl('div')); }, querySelectorAll() { return []; },
    setAttribute() {}, getAttribute() { return null; }, getContext() { return ctx2d(); }, focus() {}, blur() {}, click() { if (this.onclick) this.onclick({}); }, requestPointerLock() { return Promise.resolve(); } };
  return el;
}
export const dl = {}; let rafCb = null;
globalThis.window = globalThis; globalThis.self = globalThis; globalThis.location = new URL(`http://localhost:${PORT}/`);
globalThis.innerWidth = 1280; globalThis.innerHeight = 720; globalThis.devicePixelRatio = 1;
export const store = new Map([['abr-bots', '5'], ['abr-sens', '1.7'], ['abr-sfx', '0.5'], ['abr-diff', 'hard']]); // preseeded: the test checks they are applied on load
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
// a browser runs EVERY callback asked for: the game has two loops (match and lobby portrait); keeping only the last one starved the other at random
const rafQ = []; const runRaf = (t) => { for (const cb of rafQ.splice(0)) cb(t); };
globalThis.requestAnimationFrame = (cb) => { rafQ.push(cb); rafCb = runRaf; return 1; };
export const wl = {}; globalThis.addEventListener = (t, f) => { (wl[t] = wl[t] || []).push(f); }; globalThis.removeEventListener = () => {};
globalThis.document = { hidden: false, pointerLockElement: null, getElementById(id) { if (!els.has(id)) els.set(id, makeEl(id === 'game' || id === 'minimap' ? 'canvas' : 'div', id)); return els.get(id); },
  createElement: makeEl, createElementNS: (n, t) => makeEl(t), createTextNode: (t) => Object.assign(makeEl('#text'), { _text: String(t) }), querySelectorAll() { return []; }, querySelector() { return makeEl(); },
  addEventListener(t, f) { (dl[t] = dl[t] || []).push(f); }, removeEventListener() {}, exitPointerLock() {}, body: makeEl('body'), activeElement: null };
export const el = (id) => document.getElementById(id);
const origErr = console.error; console.error = (...a) => errors.push('console.error: ' + a.join(' '));
const origWarn = console.warn; console.warn = () => {};
export const restoreConsole = () => { console.error = origErr; console.warn = origWarn; };

// fake clock: every frame / run() advances performance.now by a fixed step, nothing depends on real elapsed time
export const clock = { t: performance.now() };
const realNow = performance.now.bind(performance);
performance.now = () => clock.t;
export const realTime = realNow;

await import('file:///' + (process.env.GAME_JS || (PROJECT + '/public/game.js'))); // r5 g2: GAME_JS lets a test run an older copy of game.js (A/B)
export const A = globalThis.__abr;
export const FRAME_MS = 1000 / 60;
let lastErr = '';
// advance the game by `ms` of fake time in ~60 Hz frames (no real waiting); calls `each(frameIndex)` before every frame
export function advance(ms, each) {
  const n = Math.max(1, Math.round(ms / FRAME_MS));
  for (let i = 0; i < n; i++) {
    clock.t += FRAME_MS;
    if (each) each(i);
    if (rafCb) { const cb = rafCb; rafCb = null; try { cb(clock.t); } catch (e) { const s = String(e && e.stack || e); if (s !== lastErr) errors.push('frame: ' + s); lastErr = s; rafCb = rafQ.length ? runRaf : rafCb; } }
  }
}
// one frame of exactly ms of fake time (variable frame times)
export function stepFrame(ms) { clock.t += ms; if (rafCb) { const cb = rafCb; rafCb = null; try { cb(clock.t); } catch (e) { const s = String(e && e.stack || e); if (s !== lastErr) errors.push('frame: ' + s); lastErr = s; rafCb = rafQ.length ? runRaf : rafCb; } } }
export const emit = (ev, p) => A.socket.listeners(ev).forEach(f => f(p));
export async function untilReal(fn, ms, label) {
  const t0 = realNow();
  while (realNow() - t0 < ms) { if (fn()) return true; advance(50); await sleep(30); }
  ok(false, 'timeout ' + label); console.log(errors.slice(0, 4).join(' --- ')); return false;
}
// real keyboard events through the registered document listeners (what the browser would deliver)
export const keyEvent = (type, code, extra = {}) => (dl[type] || []).forEach(f => f({ code, preventDefault() {}, ...extra }));
export const press = (code, extra) => keyEvent('keydown', code, extra);
export const release = (code, extra) => keyEvent('keyup', code, extra);
export const mouseEvent = (type, extra) => (dl[type] || []).forEach(f => f({ preventDefault() {}, ...extra }));

await untilReal(() => A.S.view === 'lobby', 300000, 'lobby'); // generous: the machine is shared and the real game.js import is CPU heavy
export const srvNow = () => Date.now() + A.S.srvOff;
// hand-built tile (all fields the client reads); appearAt 0 = already risen
export const mkTile = (gx, gz, extra = {}) => ({ k: `${gx},${gz}`, gx, gz, kind: 'plaza', seed: 1, appearAt: 0, dropAt: 0, warnAt: 0, houses: [], solids: [], trees: [], rocks: [], scrap: [], cacti: [], props: [], towers: [], chests: [], ...extra });
// put the local player into a match-like state
export function enterMatch() {
  const me = A.S.me;
  A.S.view = 'match'; A.S.phase = 'PLAYING'; me.inMatch = true; me.alive = true; me.aboard = false; me.sky = null;
  me.pos.set(0, 0, 0); me.vel.set(0, 0, 0); me.onGround = true;
  A.S.inv = { mats: 999, stone: 999, metal: 999, slots: [null, null, null, null], rar: [0, 0, 0, 0], mag: [0, 0, 0, 0], ammo: {}, heal: 0, shield: 0 };
  return me;
}
export const finish = () => {
  restoreConsole();
  const real = errors.filter(e => !/Failed to load|models\]|fetch|Request|ERR_INVALID_URL|Invalid URL/i.test(e));
  ok(real.length === 0, `no client errors (${real.length})`); if (real.length) console.log(real.slice(0, 5).join('\n---\n'));
  console.log(fails ? `\n${fails} check(s) FAILED, ${passes} passed` : `\nALL ${passes} CHECKS PASSED`);
  try { A.socket.close(); } catch (e) { /* closed */ }
  try { srv.kill(); } catch (e) { /* gone */ }
  setTimeout(() => process.exit(fails ? 1 : 0), 200);
};
