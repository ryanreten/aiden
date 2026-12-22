// Drop-in / lobby feel test (client agent B, round 4). Real game.js + visuals.js + a real server connection (lobby only); tiles are injected.
// Frames are driven with a FIXED synthetic timestep (1/60 s) so the camera-jerk numbers measure the algorithm, not the machine's timer jitter.
// Usage: node --import ./register.mjs dropTest.mjs [port]
import { spawn } from 'node:child_process';
const PORT = Number(process.argv[2] || 3807);
const PROJECT = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale';
const errors = [];
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (c) passes++; else { fails++; process.exitCode = 1; } };
process.on('uncaughtException', e => { errors.push('uncaught: ' + (e && e.stack || e)); console.log('FAIL uncaught ' + (e && e.stack || e)); process.exitCode = 1; setTimeout(() => process.exit(1), 100); });
process.on('unhandledRejection', e => errors.push('unhandled: ' + (e && e.stack || e)));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const srv = spawn(process.execPath, ['server.js'], { cwd: PROJECT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${PORT}/health`)).ok) break; } catch (e) { /* boot */ } await sleep(250); }

// ---- fake Web Audio + a fetch stub for the theme (the music engine is exercised end to end)
const audio = { ctxs: [], gains: [], sources: [], decoded: 0 };
class FakeGain { constructor() { this.gain = { value: 1, ramps: [], cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v, t) { this.ramps.push({ v, t }); this.target = v; }, exponentialRampToValueAtTime() {}, setTargetAtTime(v) { this.target = v; } }; audio.gains.push(this); } connect() {} }
class FakeCtx {
  constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; this.sampleRate = 44100; audio.ctxs.push(this); }
  resume() { return Promise.resolve(); }
  createGain() { return new FakeGain(); }
  createBufferSource() { const s = { loop: false, buffer: null, started: false, connect() {}, start() { this.started = true; } }; audio.sources.push(s); return s; }
  createBuffer(n) { return { getChannelData: () => new Float32Array(n) }; }
  createBiquadFilter() { return { type: '', Q: { value: 0 }, frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} }, connect() {} }; }
  createOscillator() { return { type: '', frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }; }
  decodeAudioData(bytes, okCb) { audio.decoded++; const buf = { duration: 115.2 }; setTimeout(() => okCb(buf), 5); return Promise.resolve(buf); }
}
globalThis.AudioContext = FakeCtx;
const realFetch = globalThis.fetch; let themeFetched = 0;
globalThis.fetch = (url, ...rest) => { if (String(url).includes('/audio/theme.mp3')) { themeFetched++; return Promise.resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(16) }); } return realFetch(url, ...rest); };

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
    setAttribute() {}, getAttribute() { return null; }, getContext() { return ctx2d(); }, focus() {}, blur() {}, click() { if (this.onclick) this.onclick({}); }, requestPointerLock() { return Promise.resolve(); } };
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
console.error = (...a) => errors.push('console.error: ' + a.join(' '));
console.warn = () => {};
await import('file:///' + PROJECT + '/public/game.js');
const A = globalThis.__abr, S = A.S, me = S.me, cam = A.camera, M = S.music || null;
let ts = performance.now();
const DT = 1000 / 60;
async function frames(n) { for (let i = 0; i < n; i++) { if (rafCb) { const cb = rafCb; rafCb = null; ts += DT; try { cb(ts); } catch (e) { errors.push('frame: ' + (e && e.stack || e)); rafCb = rafQ.length ? runRaf : rafCb; } } if (i % 25 === 24) await sleep(0); } }
const emit = (ev, p) => A.socket.listeners(ev).forEach(f => f(p));
const press = (code, down) => (dl[down ? 'keydown' : 'keyup'] || []).forEach(f => f({ code, preventDefault() {}, repeat: false }));
const until = async (fn, ms, l) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await frames(6); await sleep(10); } ok(false, 'timeout ' + l); console.log(errors.slice(0, 4).join(' --- ')); return false; };

await until(() => S.view === 'lobby', 90000, 'lobby');
await frames(30);
const emitted = [];
const origEmit = A.socket.emit.bind(A.socket);
A.socket.emit = (ev, ...rest) => { emitted.push(ev); return origEmit(ev, ...rest); };
const M2 = S.music;

// ================= 1. music: lazy fetch, gapless loop node, gain follows the button / the screens
ok(!!M2 && M2.on === true && M2.vol === 0.5, `music defaults: on, volume 0.5 (${M2 && M2.on}, ${M2 && M2.vol})`);
ok(themeFetched >= 1, `theme.mp3 is fetched lazily once the loading screen is gone (${themeFetched} fetch)`);
// the idle warm-up in sfx.js (r5) creates a SUSPENDED context and a looping wind source at gain 0 before any gesture (silent); the theme itself must not exist yet
ok(!audio.sources.some(s => s.buffer && s.buffer.duration === 115.2), 'the theme does not play before the first user gesture');
press('KeyH', true); press('KeyH', false); // first user gesture (keydown reaches the capture listener)
await sleep(120); await frames(10);
const ms = audio.sources.find(s => s.loop && s.buffer && s.buffer.duration === 115.2);
ok(!!ms && ms.started && ms.buffer && ms.buffer.duration === 115.2, 'after the first gesture the decoded theme loops through an AudioBufferSourceNode (loop = true, started)');
const mg = M2.gain;
ok(!!mg && mg.gain.target === 0.5, `in the lobby the music gain ramps to 0.5 (target ${mg && mg.gain.target})`);
document.getElementById('musicBtn').onclick();
ok(M2.on === false && mg.gain.target === 0 && store.get('abr-music') === '0', `the lobby speaker button mutes (gain target ${mg.gain.target}, abr-music ${store.get('abr-music')})`);
ok(document.getElementById('musicBtn2').textContent === 'Music: Off', `Esc menu button reads "${document.getElementById('musicBtn2').textContent}"`);
document.getElementById('musicBtn2').onclick();
ok(M2.on === true && mg.gain.target === 0.5 && store.get('abr-music') === '1', `the Esc menu button turns it back on (gain target ${mg.gain.target}, abr-music ${store.get('abr-music')})`);

// ================= 2. pre-game roam: WASD moves the hero on the plaza, lpos goes out at ~10 Hz, others come from lobbyPos
await frames(30);
ok(S.roam && S.roam.on === true, 'roam is active in the lobby (the stage rigs are the roaming heroes)');
const z0 = me.pos.z, x0 = me.pos.x;
const nL0 = emitted.filter(e => e === 'lpos').length;
const tR0 = performance.now();
press('KeyW', true); for (let i = 0; i < 110; i++) { await frames(1); await sleep(15); } press('KeyW', false);
const tR = (performance.now() - tR0) / 1000;
ok(z0 - me.pos.z > 3 && me.pos.z >= -10.6, `W runs the hero across the plaza (z ${z0.toFixed(1)} -> ${me.pos.z.toFixed(1)}, clamped to the plaza)`);
const nL = emitted.filter(e => e === 'lpos').length - nL0;
const frameHz = 110 / tR, expHz = Math.min(10, frameHz);
ok(nL / tR >= expHz * 0.6 && nL / tR <= 11, `lpos is sent at 10 Hz or once per frame when slower (${nL} packets in ${tR.toFixed(1)} s = ${(nL / tR).toFixed(1)} Hz at ${frameHz.toFixed(1)} frames/s)`);
press('KeyA', true); await frames(60); press('KeyA', false); await frames(30);
if (Math.abs(me.pos.x - x0) < 1) { press('KeyD', true); await frames(60); press('KeyD', false); await frames(30); } // a prop may block one side
ok(Math.abs(me.pos.x - x0) > 1 && Math.abs(me.pos.x) <= 10.6, `A / D strafe (x ${x0.toFixed(1)} -> ${me.pos.x.toFixed(1)})`);
// another player appears in lobbyPos: their stage rig follows the packet
const other = 'zz1';
S.lobby.players.push({ id: other, name: 'Zed', color: '#3fa9f5', char: S.lobby.players.find(p => p.id === S.id).char === 'nova' ? 'bolt' : 'nova', variant: 0, ready: false, wins: 0 });
const ochar = S.lobby.players[S.lobby.players.length - 1].char;
emit('lobby', S.lobby); await frames(10);
for (let i = 0; i < 9; i++) { emit('lobbyPos', [[other, 4, -3, 1.2, 1]]); await frames(10); }
const orig = S.stage.find(s => s.key === ochar).rig.root.position;
ok(Math.abs(orig.x - 4) < 0.2 && Math.abs(orig.z + 3) < 0.2, `a remote hero is drawn from lobbyPos (${orig.x.toFixed(2)}, ${orig.z.toFixed(2)})`);
emit('lobbyPos', [[other, NaN, 'x', 0, 0]]); await frames(5);
ok(isFinite(S.stage.find(s => s.key === ochar).rig.root.position.x), 'NaN lobbyPos entries are ignored');
S.lobby.players.pop(); emit('lobby', S.lobby);

// ================= 3. countdown: roaming stops, music fades out over 1.5 s, the overlay shows
const nBefore = emitted.filter(e => e === 'lpos').length;
const t0 = Date.now();
emit('matchStart', { t0: t0 + 5000, now: t0, solo: true, mode: 'arena', spawns: { [S.id]: [0, 20] }, chests: [], loot: [], bots: [] });
await frames(20);
ok(S.view === 'match' && S.phase === 'COUNTDOWN', `matchStart enters the match view (${S.view}, ${S.phase})`);
ok(mg.gain.target === 0 && M2.fadeS === 1.5, `the theme fades out over 1.5 s at the countdown (target ${mg.gain.target}, fade ${M2.fadeS})`);
await frames(60);
ok(emitted.filter(e => e === 'lpos').length === nBefore, 'lpos stops with the countdown');
await sleep(250);
ok(!document.getElementById('countdown').classList.contains('hidden'), 'the Match starting overlay is visible during the countdown');
ok(/^[1-5]$/.test(document.getElementById('cdNum').textContent), `the big number shows (${document.getElementById('cdNum').textContent})`);

// ================= 4. dive / glider feel (fixed 1/60 s steps)
const mk = (gx, gz) => ({ k: `${gx},${gz}`, gx, gz, kind: 'town', seed: 1, appearAt: 0, dropAt: 0, warnAt: 0, houses: [], solids: [], trees: [], rocks: [], scrap: [], cacti: [], props: [], towers: [], chests: [] });
emit('tiles', { now: Date.now() + S.srvOff, reset: true, add: [-3, -2, -1, 0, 1, 2, 3].flatMap(gx => [-3, -2, -1, 0, 1, 2, 3].map(gz => mk(gx, gz))), warn: [], drop: [], gone: [] });
S.phase = 'PLAYING'; S.locked = true; document.pointerLockElement = document.getElementById('game');
me.inMatch = true; me.alive = true; me.aboard = false; me.pos.set(0, 130, 0); me.vel.set(0, 0, 0); me.onGround = false; me.sky = 'dive'; me.glideT = 0; me.airT = 0; me.yaw = 0; me.pitch = -0.2; S.spaceBlock = false;
S.keys = {}; await frames(30);
const cams = [], fovs = [], phases = [];
let maxFov = 0, minFovAfter = 999, popMax = 0, bankMax = 0, deployY = null, deployFrame = -1;
async function recFrames(n, tag) {
  for (let i = 0; i < n; i++) {
    await frames(1);
    cams.push([cam.position.x, cam.position.y, cam.position.z, tag, me.pos.y, me.vel.y, S.dipT, me.onGround ? 1 : 0, me.sky, S.shake]); fovs.push(cam.fov);
    if (tag === 'dive') maxFov = Math.max(maxFov, cam.fov);
    popMax = Math.max(popMax, S.popK); bankMax = Math.max(bankMax, Math.abs(S.bank));
    if (me.sky === 'glide' && deployY === null) { deployY = me.pos.y; deployFrame = cams.length; }
  }
}
const jerk = (tag, from = 0) => { let s = 0, mx = 0, n = 0; for (let i = Math.max(2, from); i < cams.length; i++) { if (cams[i][3] !== tag) continue; const a = cams[i - 2], b = cams[i - 1], c = cams[i]; const m = Math.hypot((c[0] - b[0]) - (b[0] - a[0]), (c[1] - b[1]) - (b[1] - a[1]), (c[2] - b[2]) - (b[2] - a[2])); s += m; mx = Math.max(mx, m); n++; } return { mean: n ? s / n : 0, max: mx, n }; };
press('KeyD', true); // steer right for the first 1.5 s of the dive: the bank must follow
await recFrames(90, 'dive'); press('KeyD', false);
console.log(`INFO after 1.5 s: vy ${me.vel.y.toFixed(2)} skyK ${S.skyK.toFixed(3)} fovBase ${S.fovBase.toFixed(2)} fov ${cam.fov.toFixed(2)} y ${me.pos.y.toFixed(1)} cam.y ${cam.position.y.toFixed(1)} sky ${me.sky}`);
let guard = 0;
while (me.sky === 'dive' && guard++ < 40) await recFrames(15, 'dive');
await recFrames(1, 'glide');
ok(deployY !== null && deployY <= 37.5 && deployY > 25, `the glider auto-deploys at about 35 m (opened at y ${deployY && deployY.toFixed(1)})`);
ok(maxFov > 84, `the FOV widens with dive speed (max ${maxFov.toFixed(1)} deg, base 70)`);
ok(popMax > 0.4, `the deploy pop fires (pop ${popMax.toFixed(2)})`);
ok(bankMax > 0.15 && bankMax <= 0.55, `the bank follows steering (max ${bankMax.toFixed(2)} rad with D held)`);
let guard2 = 0; while (!me.onGround && guard2++ < 80) await recFrames(15, 'glide');
await recFrames(150, 'ground');
ok(me.onGround && me.sky === null, `landed (y ${me.pos.y.toFixed(2)})`);
const fEnd = cam.fov;
ok(Math.abs(fEnd - 70) < 0.6, `the FOV returns to 70 after landing (${fEnd.toFixed(2)})`);
ok(Math.abs(S.bank) < 0.02, `the bank returns to 0 (${S.bank.toFixed(3)})`);
const jd = jerk('dive', 60), jg = jerk('glide');
{ const gi = []; for (let i = 2; i < cams.length; i++) { if (cams[i][3] !== 'glide') continue; const a1 = cams[i - 2], b1 = cams[i - 1], c1 = cams[i]; gi.push([Math.hypot((c1[0] - b1[0]) - (b1[0] - a1[0]), (c1[1] - b1[1]) - (b1[1] - a1[1]), (c1[2] - b1[2]) - (b1[2] - a1[2])), i, c1[1]]); } gi.sort((x, y) => y[0] - x[0]); console.log('INFO worst glide frames (mm, idx, cam y): ' + gi.slice(0, 5).map(g => `${(g[0] * 1000).toFixed(1)}@${g[1]} y${g[2].toFixed(1)} ctx[${[-2, -1, 0, 1].map(d => { const c = cams[g[1] + d]; return c ? `py${c[4].toFixed(2)} vy${c[5].toFixed(2)} dip${c[6].toFixed(2)} g${c[7]} ${c[8]} sh${(c[9] || 0).toFixed(3)}` : '-'; }).join(' / ')}]`).join(' | ') + ` | deployFrame ${deployFrame} of ${cams.length}`); }
{ let bi = -1, bm = 0; for (let i = 62; i < cams.length; i++) { if (cams[i][3] !== 'dive') continue; const a = cams[i - 2], b = cams[i - 1], c = cams[i]; const m = Math.hypot((c[0] - b[0]) - (b[0] - a[0]), (c[1] - b[1]) - (b[1] - a[1]), (c[2] - b[2]) - (b[2] - a[2])); if (m > bm) { bm = m; bi = i; } } console.log('INFO worst dive frame', bi, bm.toFixed(3), JSON.stringify(cams[bi - 2]), JSON.stringify(cams[bi - 1]), JSON.stringify(cams[bi])); }
console.log(`INFO dive jerk mean ${(jd.mean * 1000).toFixed(2)} mm, max ${(jd.max * 1000).toFixed(1)} mm (${jd.n} frames); glide jerk mean ${(jg.mean * 1000).toFixed(2)} mm, max ${(jg.max * 1000).toFixed(1)} mm (${jg.n} frames)`);
ok(jd.n > 100 && jd.mean < 0.020 && jd.max < 0.020, `camera jerk in the dive stays below 20 mm mean / 20 mm max (${(jd.mean * 1000).toFixed(2)} / ${(jd.max * 1000).toFixed(1)} mm)`);
ok(jg.n > 60 && jg.mean < 0.020 && jg.max < 0.020, `camera jerk under the glider (deploy, flare, touchdown) stays below 20 mm mean / 20 mm max (${(jg.mean * 1000).toFixed(2)} / ${(jg.max * 1000).toFixed(1)} mm)`);
let fj = 0, fs1 = 0; for (let i = 2; i < fovs.length; i++) { fj = Math.max(fj, Math.abs((fovs[i] - fovs[i - 1]) - (fovs[i - 1] - fovs[i - 2]))); fs1 = Math.max(fs1, Math.abs(fovs[i] - fovs[i - 1])); }
ok(fs1 < 2.0 && fj < 1.5, `the FOV never jumps within a frame (max step ${fs1.toFixed(2)} deg/frame, max acceleration ${fj.toFixed(2)} deg/frame^2)`);

// ================= 5. the prompt box: bus and glider texts
S.bus = { sx: -50, sz: 0, ex: 50, ez: 0, y: 60, dur: 30000, t0Local: performance.now() - 5000 };
me.aboard = true; me.sky = null; await frames(5);
const bpTxt = document.getElementById('busPrompt').textContent;
ok(/Jump/.test(bpTxt) && /leaves the arena in/.test(bpTxt), `the bus prompt says: ${bpTxt}`);
me.aboard = false; S.bus = null;

// ================= 6. back to the lobby: roaming and the music return, the sky state is clean
emit('phase', { phase: 'LOBBY' }); await frames(20);
ok(S.view === 'lobby' && S.roam.on === true, 'phase LOBBY brings the roaming lobby back');
ok(mg.gain.target === 0.5 && M2.fadeS === 1.2, `the theme fades back in (target ${mg.gain.target}, fade ${M2.fadeS})`);
ok(Math.abs(cam.fov - 70) < 0.1 && S.popK === 0 && S.skyK === 0, `the camera state is clean in the lobby (fov ${cam.fov.toFixed(2)})`);
console.log('errors: ' + errors.length + (errors.length ? ' ' + errors.slice(0, 3).join(' | ').slice(0, 600) : ''));
ok(errors.length === 0, 'no client errors');
console.log(fails ? `\n${fails} check(s) FAILED, ${passes} passed` : `\nALL ${passes} CHECKS PASSED`);
srv.kill(); process.exit(fails ? 1 : 0);
