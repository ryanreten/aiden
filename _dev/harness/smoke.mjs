// Node-only client smoke test: real game.js + visuals.js + three r187 + socket.io browser client,
// fake WebGL renderer + minimal fake DOM, real server child process. No browser involved.
// Usage: node --import ./register.mjs smoke.mjs [port]
import { spawn } from 'node:child_process';
import * as THREE from 'three';
const PORT = Number(process.argv[2] || 3131);
const PROJECT = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale';
const NODE = process.execPath;
const errors = [];
const results = [];
const ok = (c, m) => { const l = (c ? 'PASS ' : 'FAIL ') + m; results.push(l); console.log(l); if (!c) process.exitCode = 1; };
process.on('uncaughtException', e => { errors.push('uncaught: ' + (e && e.stack || e)); });
process.on('unhandledRejection', e => { errors.push('unhandled: ' + (e && e.stack || e)); });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ---------------- server
const srv = spawn(NODE, ['server.js'], { cwd: PROJECT, env: { ...process.env, PORT: String(PORT), STORM_SPEED: process.env.SMOKE_STORM || '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let srvErr = '';
srv.stderr.on('data', d => { srvErr += d; });
for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://localhost:${PORT}/health`); if (r.ok) break; } catch (e) { /* booting */ } await sleep(250); }

// ---------------- fake DOM
const els = new Map();
function ctx2d() {
  return new Proxy({}, { get(t, k) { if (k in t) return t[k]; if (k === 'measureText') return () => ({ width: 40 }); if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); if (k === 'canvas') return t.__canvas; return () => {}; }, set(t, k, v) { t[k] = v; return true; } });
}
function makeEl(tag = 'div', id = '') {
  const el = {
    id, tagName: tag.toUpperCase(), style: {}, dataset: {}, children: [], _l: {}, value: '', disabled: false, parentNode: null,
    width: 170, height: 170, offsetWidth: 0, onclick: null, onload: null, _text: '',
    classList: { _s: new Set(), add(...c) { c.forEach(x => this._s.add(x)); }, remove(...c) { c.forEach(x => this._s.delete(x)); }, toggle(c, f) { const on = f === undefined ? !this._s.has(c) : !!f; if (on) this._s.add(c); else this._s.delete(c); return on; }, contains(c) { return this._s.has(c); } },
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); },
    set textContent(v) { this._text = String(v); this.children = []; },
    addEventListener(t, f) { (this._l[t] = this._l[t] || []).push(f); }, removeEventListener() {},
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }, append(...cs) { cs.forEach(c => this.appendChild(typeof c === 'string' ? Object.assign(makeEl('#text'), { _text: c }) : c)); },
    prepend(c) { c.parentNode = this; this.children.unshift(c); },
    remove() { if (this.parentNode) { const i = this.parentNode.children.indexOf(this); if (i >= 0) this.parentNode.children.splice(i, 1); this.parentNode = null; } },
    get lastChild() { return this.children[this.children.length - 1] || null; },
    querySelector(sel) { const k = '__q' + sel; return this[k] || (this[k] = makeEl('div')); }, querySelectorAll() { return []; },
    setAttribute(k, v) { this['attr_' + k] = v; }, getAttribute(k) { return this['attr_' + k] ?? null; },
    getContext() { const c = ctx2d(); c.__canvas = el; return c; }, focus() {}, click() { if (this.onclick) this.onclick({}); (this._l.click || []).forEach(f => f({})); },
    requestPointerLock() { return Promise.resolve(); },
  };
  return el;
}
const docListeners = {};
globalThis.window = globalThis;
globalThis.self = globalThis;
globalThis.location = new URL(`http://localhost:${PORT}/`);
globalThis.innerWidth = 1280; globalThis.innerHeight = 720; globalThis.devicePixelRatio = 1;
const store = new Map();
store.set('abr-bots', '0'); // this script drives a solo test round; the lobby's default of 5 hard bots would kill the scripted player
globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
let rafCb = null;
globalThis.requestAnimationFrame = (cb) => { rafCb = cb; return 1; };
const winListeners = {};
globalThis.addEventListener = (t, f) => { (winListeners[t] = winListeners[t] || []).push(f); };
globalThis.removeEventListener = () => {};
globalThis.document = {
  hidden: false, pointerLockElement: null,
  getElementById(id) { if (!els.has(id)) els.set(id, makeEl(id === 'game' || id === 'minimap' ? 'canvas' : 'div', id)); return els.get(id); },
  createElement(tag) { return makeEl(tag); }, createElementNS(ns, tag) { return makeEl(tag); },
  createTextNode(txt) { return Object.assign(makeEl('#text'), { _text: String(txt) }); },
  querySelectorAll() { return []; }, querySelector() { return makeEl(); },
  addEventListener(t, f) { (docListeners[t] = docListeners[t] || []).push(f); }, removeEventListener() {},
  exitPointerLock() { globalThis.document.pointerLockElement = null; },
  body: makeEl('body'),
};
const fire = (t, ev) => (docListeners[t] || []).forEach(f => f({ preventDefault() {}, button: 0, movementX: 0, movementY: 0, ...ev }));
const key = async (code, holdMs = 0) => { fire('keydown', { code }); if (holdMs) await run(holdMs); fire('keyup', { code }); };
const click = () => { fire('mousedown', { button: 0 }); fire('mouseup', { button: 0 }); };

// ---------------- boot the real client
const origWarn = console.warn; const warns = [];
console.warn = (...a) => { warns.push(a.join(' ')); };
const origErr = console.error;
console.error = (...a) => { errors.push('console.error: ' + a.map(x => x && x.stack || x).join(' ')); };
await import('file:///' + PROJECT + '/public/game.js');
const A = globalThis.__abr; globalThis.__t0 = Date.now();
const camera_fov = () => A.camera.fov;
let simT = performance.now();
async function run(ms) {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    simT = performance.now();
    if (rafCb) { const cb = rafCb; rafCb = null; try { cb(simT); } catch (e) { errors.push('frame: ' + (e && e.stack || e)); rafCb = rafCb || cb; } }
    await sleep(16);
  }
}
const until = async (fn, ms, label) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await run(50); } ok(false, 'timeout: ' + label); return false; };

const emits = [];
const origEmit = A.socket.emit.bind(A.socket);
A.socket.emit = (ev, d) => { emits.push([ev, d]); return origEmit(ev, d); };

await until(() => A.S.view === 'lobby', 20000, 'lobby view');
ok(A.S.view === 'lobby' && !!A.S.world, `client booted to lobby, world built (${A.scene.children.length} scene children)`);
const nameEl = document.getElementById('nameInput');
nameEl.value = 'Aiden'; (nameEl._l.input || []).forEach(f => f({}));
const skinCards = document.getElementById('skins').children;
const banana = skinCards.find(c => c.dataset.skin === 'banana-buddy');
if (banana) banana.click();
await run(500);
ok(A.S.profile.skin === 'banana-buddy' && A.S.lobby.players.find(p => p.id === A.S.id).skin === 'banana-buddy', `outfit picker: Banana Buddy selected and relayed (${skinCards.length} cards)`);
document.getElementById('readyBtn').click();
await until(() => A.S.lobby && A.S.lobby.players.some(p => p.id === A.S.id && p.ready), 3000, 'ready');
document.getElementById('startBtn').click();
await until(() => A.S.phase === 'COUNTDOWN', 4000, 'countdown');
ok(A.S.view === 'match' && A.S.me.inMatch, 'match view, local player in match');
globalThis.document.pointerLockElement = document.getElementById('game');
fire('pointerlockchange', {});
await until(() => A.S.phase === 'PLAYING', 9000, 'PLAYING');
ok(A.S.phase === 'PLAYING', 'phase PLAYING');
const myR = A.S.players.get(A.S.id).rig;
ok(myR.skin === 'banana-buddy' && !!myR.skinHead && !!myR.skinBack, 'my character wears the Banana Buddy outfit (head + back pieces attached)');
let corrections = 0;
const corrLog = [];
A.socket.on('correct', (m) => { corrections++; corrLog.push({ t: Date.now() % 100000, srv: m.p.map(v => +v.toFixed(1)), cli: [A.S.me.pos.x, A.S.me.pos.y, A.S.me.pos.z].map(v => +v.toFixed(1)), sky: A.S.me.sky }); });
// ---- Party Blimp: aboard -> Space jumps -> dive (steered at the island) -> Space opens glider -> flare -> soft landing
await run(400);
ok(A.S.me.aboard === true && !!A.S.bus && A.S.bus.y === 85, `starts aboard the Party Blimp (bus y ${A.S.bus && A.S.bus.y}, ${A.S.bus && A.S.bus.dur} ms flight)`);
const busMesh = A.scene.children.find(o => o.isGroup && o.userData && typeof o.userData.update === 'function' && o.position.y > 80);
ok(!!busMesh, 'blimp model is in the scene at flight altitude');
ok(!document.getElementById('busPrompt').classList.contains('hidden'), `jump prompt visible: "${document.getElementById('busPrompt').textContent.slice(0, 70)}"`);
const jumpsBefore = emits.filter(e => e[0] === 'jump').length;
fire('keydown', { code: 'Space' }); await run(120); fire('keyup', { code: 'Space' });
await run(300);
ok(emits.filter(e => e[0] === 'jump').length === jumpsBefore + 1 && A.S.me.aboard === false && A.S.me.sky === 'dive', `Space jumps from the blimp (sky ${A.S.me.sky}, y ${A.S.me.pos.y.toFixed(1)})`);
A.S.me.yaw = Math.atan2(A.S.me.pos.x, A.S.me.pos.z); // face the island centre
fire('keydown', { code: 'KeyW' });
await run(800);
const vyDive = A.S.me.vel.y;
fire('keydown', { code: 'Space' }); await run(150); fire('keyup', { code: 'Space' });
await run(600);
const myRig = A.S.players.get(A.S.id).rig;
ok(A.S.me.sky === 'glide' && myRig.glider.visible && A.S.me.anim === 'glide', `Space opens the glider (dive vy ${vyDive.toFixed(1)} -> glide vy ${A.S.me.vel.y.toFixed(1)}, glider mesh visible=${myRig.glider.visible})`);
let lastVy = 0;
await until(() => { if (!A.S.me.onGround) { lastVy = A.S.me.vel.y; A.S.me.yaw = Math.atan2(A.S.me.pos.x, A.S.me.pos.z); } return A.S.me.onGround; }, 40000, 'landed after gliding'); // keep steering at the island centre
fire('keyup', { code: 'KeyW' });
ok(A.S.me.sky === null && A.S.me.onGround, `landed from the blimp drop at y=${A.S.me.pos.y.toFixed(2)}`);
ok(lastVy > -3.2, `soft touchdown: vertical speed just before landing ${lastVy.toFixed(2)} m/s (flare; an unflared glide is -5)`);
ok(Math.hypot(A.S.me.pos.x, A.S.me.pos.z) < 86, `landed on the island (radius ${Math.hypot(A.S.me.pos.x, A.S.me.pos.z).toFixed(1)} m)`);
if (corrLog.length) console.log('CORRECTIONS', JSON.stringify(corrLog));
ok(corrections === 0, `no server snap-backs during blimp jump, dive, glide and landing (${corrections})`);

// movement: the random landing spot may face a house/tree, so try up to 4 headings (a stuck player fails all 4)
let p0 = A.S.me.pos.clone(), moved = 0;
for (let h = 0; h < 4 && moved <= 3; h++) {
  A.S.me.yaw = h * Math.PI / 2;
  p0 = A.S.me.pos.clone();
  await key('KeyW', 1200);
  await run(200);
  moved = Math.hypot(A.S.me.pos.x - p0.x, A.S.me.pos.z - p0.z);
}
const inBoxes = (p) => A.S.world.solidBoxes.filter(b => p.x + 0.4 > b[0] && p.x - 0.4 < b[3] && p.z + 0.4 > b[2] && p.z - 0.4 < b[5] && p.y + 1.8 > b[1] && p.y < b[4]);
const nearBoxes = (p) => A.S.world.solidBoxes.filter(b => p.x + 1.5 > b[0] && p.x - 1.5 < b[3] && p.z + 1.5 > b[2] && p.z - 1.5 < b[5]).map(b => b.map(v => v.toFixed(2)).join(','));
if (process.env.SMOKE_DEBUG) console.log(`  W-move: from (${p0.x.toFixed(2)},${p0.y.toFixed(2)},${p0.z.toFixed(2)}) to (${A.S.me.pos.x.toFixed(2)},${A.S.me.pos.y.toFixed(2)},${A.S.me.pos.z.toFixed(2)}) yaw ${A.S.me.yaw.toFixed(2)} overlapping=${inBoxes(A.S.me.pos).length} near=[${nearBoxes(A.S.me.pos).join(' | ')}]`);
ok(moved > 3, `W moves the player ${moved.toFixed(2)} m on the ground (y=${A.S.me.pos.y.toFixed(2)})`);
// aim + shoot
fire('mousemove', { movementX: 120, movementY: 30 });
await run(200);
const nShots0 = emits.filter(e => e[0] === 'shoot').length;
click(); await run(300); // starter pistol
const SM = (A.S.inv && A.S.inv.slots) || [];
ok(SM[0] === 'pistol' && SM[1] === null && A.S.inv.mag[0] <= 12, `starts with the pistol only: ${JSON.stringify(SM)}`);
A.socket.listeners('inv').forEach(f => f({ ...A.S.inv, slots: ['pistol', 'sg', null, null], mag: [A.S.inv.mag[0], 5, 0, 0], rar: [0, 0, 0, 0], ammo: { ...A.S.inv.ammo, sg: 10 } })); // pretend a shotgun was picked up
await key('Digit2'); await run(200); click(); await run(400);
const shots = emits.filter(e => e[0] === 'shoot').slice(nShots0);
ok(shots.length >= 2 && shots.some(s => s[1].ds && s[1].ds.length === 8), `fired pistol + shotgun (${shots.length} shoot events)`);
// aim down sights (right mouse): zoom + camera pulls in, then releases
{
  const fov0 = camera_fov();
  fire('mousedown', { button: 2 }); await run(1200);
  const kOn = A.S.adsK, fovOn = camera_fov(), xhOn = document.getElementById('crosshair').classList.contains('ads');
  fire('mouseup', { button: 2 }); await run(2500);
  ok(kOn > 0.8 && fovOn < fov0 - 5 && A.S.adsK < 0.1, `right mouse aims down sights (adsK ${kOn.toFixed(2)}, fov ${fov0.toFixed(0)} -> ${fovOn.toFixed(0)}, crosshair class ${xhOn}), released (adsK ${A.S.adsK.toFixed(2)}, fov ${camera_fov().toFixed(0)})`);
}
// build wall + pad
await key('Digit1');
await key('KeyQ'); await run(200); click(); await run(600);
await key('KeyQ');
fire('mousemove', { movementX: 400 }); await run(100);
await key('KeyF'); await run(200); click(); await run(600); await key('KeyF');
const kinds = [...A.S.builds.values()].map(b => b.kind);
ok(kinds.includes('wall') && kinds.includes('pad'), `built: ${kinds.join(', ')}`);
// ramp: V + click in front, then walk forward up it (wait until grounded so the ramp is a ground ramp)
await until(() => A.S.me.onGround && !A.S.me.sky, 15000, 'grounded before ramp');
A.S.me.yaw = Math.round(A.S.me.yaw / (Math.PI / 2)) * (Math.PI / 2); // face straight along the grid so the ramp is dead ahead
await run(100);
await key('KeyV'); await run(200);
const ghostRampVisible = A.scene.children.some(o => o.isMesh && o.visible && o.geometry && o.geometry.parameters && o.geometry.parameters.depth === 5 && o.material && o.material.opacity === 0.4);
click(); await run(700); await key('KeyV');
const ramp = [...A.S.builds.values()].find(b => b.kind === 'ramp');
ok(!!ramp, `ramp built (${ramp ? `dir ${ramp.dir}, base y ${ramp.y}` : 'none'}), ghost preview shown=${ghostRampVisible}`);
if (ramp) {
  // face up the ramp and walk
  const yawFor = [Math.PI, -Math.PI / 2, 0, Math.PI / 2][ramp.dir]; // forward (-sin,-cos) along +z,+x,-z,-x
  A.S.me.yaw = yawFor;
  let maxLift = 0;
  fire('keydown', { code: 'KeyW' });
  for (let i = 0; i < 20; i++) {
    await run(60);
    const p = A.S.me.pos;
    const ground = (() => { const S = A.S; return S.map ? p.y - 0 : 0; })();
    const cx = ramp.gx * 4, cz = ramp.gz * 4;
    if (p.x >= cx && p.x <= cx + 4 && p.z >= cz && p.z <= cz + 4) maxLift = Math.max(maxLift, p.y - ramp.y);
    if (process.env.SMOKE_DEBUG) console.log(`  step ${i}: pos (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}) cell [${cx}..${cx + 4}, ${cz}..${cz + 4}] onGround=${A.S.me.onGround} anim=${A.S.me.anim} yaw=${A.S.me.yaw.toFixed(2)} vel=(${A.S.me.vel.x.toFixed(1)},${A.S.me.vel.z.toFixed(1)}) rampsMap=${[...A.S.ramps.keys()].join('|')}`);
  }
  fire('keyup', { code: 'KeyW' });
  ok(maxLift > 1.0, `walking forward climbs the ramp (max ${maxLift.toFixed(2)} m above its base)`);
}
// pickaxe: walk to the nearest tree, X, swing
const trees = A.S.map.trees;
const nearestTree = () => { let b = 0, bd = Infinity; trees.forEach((t, i) => { const d = Math.hypot(t[0] - A.S.me.pos.x, t[1] - A.S.me.pos.z); if (d < bd) { bd = d; b = i; } }); return [b, bd]; };
let [ti] = nearestTree();
fire('keydown', { code: 'KeyW' });
for (let i = 0; i < 320; i++) {
  const t = trees[ti];
  if (!A.S.me.onGround) { await run(50); continue; } // bounced by a launch pad: wait to land, then keep walking
  A.S.me.yaw = Math.atan2(-(t[0] - A.S.me.pos.x), -(t[1] - A.S.me.pos.z));
  await run(50);
  if (A.S.me.onGround && Math.hypot(t[0] - A.S.me.pos.x, t[1] - A.S.me.pos.z) < 0.4 * t[2] + 1.6) break;
}
fire('keyup', { code: 'KeyW' });
if (process.env.SMOKE_DEBUG) { const t = trees[ti], p = A.S.me.pos; console.log(`  tree ${ti} at (${t[0]},${t[1]}) s=${t[2]} kind=${t[3]}; player (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}) onGround=${A.S.me.onGround}; overlapping boxes=${inBoxes(p).length}; trunk boxes near: ${A.S.world.solidBoxes.filter(b => Math.abs((b[0] + b[3]) / 2 - t[0]) < 0.01 && Math.abs((b[2] + b[5]) / 2 - t[1]) < 0.01).map(b => b.join(',')).join(' ; ')}`); }
const matsBefore = A.S.inv.mats;
let harvested = null;
A.socket.on('harvest', (m) => { harvested = m; });
await key('KeyX'); await run(150);
click(); await run(700);
ok(!!harvested && harvested.amt === 10 && A.S.inv.mats === matsBefore + 10, `pickaxe harvest: ${harvested ? `+${harvested.amt} wood (${matsBefore} -> ${A.S.inv.mats})` : 'no harvest reply'}, dist to tree ${nearestTree()[1].toFixed(2)} m`);
ok(!!A.S.weakRing && A.S.weakRing.visible, 'glowing weak-point ring appears on the tree');
ok(A.S.players.get(A.S.id).rig.weaponKey === 'pick', 'local character holds the pickaxe');
await key('Digit1'); await run(100);
// ---- boulder harvesting with the pickaxe (stone)
{
  const rocks = A.S.map.rocks || [];
  ok(rocks.length >= 12 && (A.S.map.scrap || []).length >= 6, `map has ${rocks.length} boulders and ${(A.S.map.scrap || []).length} scrap piles`);
  let ri = 0, bd = Infinity;
  rocks.forEach((t, i) => { const d = Math.hypot(t[0] - A.S.me.pos.x, t[1] - A.S.me.pos.z); if (d < bd) { bd = d; ri = i; } });
  fire('keydown', { code: 'KeyW' });
  for (let i = 0; i < 400; i++) {
    const t = rocks[ri];
    if (!A.S.me.onGround) { await run(50); continue; }
    A.S.me.yaw = Math.atan2(-(t[0] - A.S.me.pos.x), -(t[1] - A.S.me.pos.z));
    await run(50);
    if (A.S.me.onGround && Math.hypot(t[0] - A.S.me.pos.x, t[1] - A.S.me.pos.z) < 1.0 * t[2] + 1.9) break;
  }
  fire('keyup', { code: 'KeyW' });
  await key('KeyX'); await run(250);
  let hv = null; const hl = (m) => { hv = m; }; A.socket.on('harvest', hl);
  const st0 = A.S.inv.stone || 0;
  click(); await run(1000);
  A.socket.off('harvest', hl);
  ok(!!hv && hv.kind === 'rock' && hv.mat === 'stone' && (A.S.inv.stone || 0) === st0 + 10, `pickaxe mines a boulder: ${hv ? `+${hv.amt} ${hv.mat}` : 'no harvest reply'}, stone ${st0} -> ${A.S.inv.stone} (dist ${bd.toFixed(1)} m start)`);
  await key('Digit1'); await run(100);
}
// ---- Arc Blaster (legendary): feed the client the server's messages to exercise every client path
const emitLocal = (ev, payload) => A.socket.listeners(ev).forEach(f => f(payload));
emitLocal('inv', { slots: ['ar', 'sg', null, 'arc'], mag: [30, 5, 0, 40], ammo: { ar: 60, sg: 10, gold: 0, arc: 80 }, mats: 200, reloading: -1 });
await key('Digit4'); await run(1200); // let the equip animation finish (frames are slow in this harness)
const rigArc = A.S.players.get(A.S.id).rig;
ok(A.S.slot === 3 && rigArc.weaponKey === 'arc' && rigArc.weapons.arc && rigArc.weapons.arc.visible, `key 4 equips the Arc Blaster (slot ${A.S.slot}, weapon ${rigArc.weaponKey})`);
{
  A.S.me.pitch = 0.45; await run(700); // look up at open sky: the earlier test builds put a wall ~1 m ahead, which makes the aim point (and the barrel parallax) very close
  const w = rigArc.weapons.arc; w.updateMatrixWorld(true);
  const mz = w.localToWorld(w.userData.muzzle.clone());
  const fwdDir = w.getWorldDirection(new THREE.Vector3());
  const toAim = A.S.aimPoint.clone().sub(mz).normalize();
  ok(fwdDir.angleTo(toAim) < 0.2,`Arc Blaster barrel points at the crosshair target (angle ${(fwdDir.angleTo(toAim) * 57.3).toFixed(2)} deg, aim point ${mz.distanceTo(A.S.aimPoint).toFixed(1)} m from the muzzle)`);
}
const sh0 = emits.filter(e => e[0] === 'shoot').length;
fire('mousedown', { button: 0 }); await run(500); fire('mouseup', { button: 0 });
const arcShots = emits.filter(e => e[0] === 'shoot').slice(sh0).filter(e => e[1].slot === 3);
ok(arcShots.length >= 1, `Arc Blaster fires on hold (${arcShots.length} shoot events on slot 3)`);
{
  const me3 = A.S.me.pos; let drew = true;
  try {
    emitLocal('shot', { by: A.S.id, w: 'arc', o: [me3.x, me3.y + 1.4, me3.z], e: [me3.x + 3, me3.y + 1, me3.z], ch: [[me3.x + 5, me3.y + 1, me3.z + 1]] });
    emitLocal('shot', { by: 'other-player', w: 'arc', o: [me3.x - 4, me3.y + 1.4, me3.z], e: [me3.x - 1, me3.y + 1, me3.z], ch: [[me3.x + 1, me3.y + 1, me3.z + 2]] });
    emitLocal('shot', { by: 'other-player', w: 'arc', o: [me3.x - 4, me3.y + 1.4, me3.z], e: [me3.x - 1, me3.y + 1, me3.z], ch: [] });
    await run(250);
  } catch (e) { drew = false; errors.push('arc shot: ' + (e && e.stack || e)); }
  ok(drew, 'arc bolts and chain lightning draw for own, remote and no-chain shots without errors');
  emitLocal('chest', { id: A.S.map.chests[0].id, by: A.S.id, shield: false, arc: true });
  await run(150);
  ok(/BIRTHDAY GOLD|LEGENDARY/.test(document.getElementById('banner').textContent) /* style2V3: top rarity tier renamed */, `legendary chest banner shown: "${document.getElementById('banner').textContent.slice(0, 40)}"`);
}
// ---- floors + turbo building
if (process.env.SMOKE_SLOW) await run(Number(process.env.SMOKE_SLOW)); // push the rest of the run past the 60 s storm change to reproduce late-run failures
console.log(`  state before floors: phase ${A.S.phase}, alive ${A.S.me.alive}, locked ${A.S.locked}, hp ${A.S.me.hp}, t+${Math.round((Date.now() - globalThis.__t0) / 1000)}s, keys ${JSON.stringify(Object.entries(A.S.keys || {}).filter(([, v]) => v).map(([k]) => k))}, storm ${A.S.storm && A.S.storm.name}`);
await key('Digit1'); await run(100);
emitLocal('inv', { slots: ['ar', 'sg', null, 'arc'], mag: [30, 5, 0, 40], ammo: { ar: 60, sg: 10, gold: 0, arc: 80 }, mats: 300, reloading: -1 });
await key('KeyC'); await run(250);
ok(A.S.buildMode === 'floor', `C selects floor build mode (phase ${A.S.phase}, alive ${A.S.me.alive}, locked ${A.S.locked}, aboard ${A.S.me.aboard}, hp ${A.S.me.hp}, keysC ${A.S.keys && A.S.keys.KeyC}, t+${Math.round((Date.now() - globalThis.__t0) / 1000)}s)`);
{
  const b0 = emits.filter(e => e[0] === 'build').length;
  fire('mousedown', { button: 0 });
  for (let i = 0; i < 8; i++) { A.S.me.yaw += Math.PI / 4; await run(110); } // turn on the spot: a new target cell each time
  fire('mouseup', { button: 0 });
  const tb = emits.filter(e => e[0] === 'build').slice(b0);
  ok(tb.length >= 4 && tb.every(e => e[1].kind === 'floor' && typeof e[1].y === 'number'), `holding the mouse turbo-builds floors continuously (${tb.length} builds in ~0.7 s)`);
  await run(500);
  const floors = [...A.S.builds.values()].filter(b => b.kind === 'floor');
  ok(floors.length >= 1 && floors.every(f => f.mesh && f.box && f.box[4] > f.box[1]), `server-confirmed floors exist on the client with a solid box (${floors.length})`);
}
await key('KeyC'); await run(100);
// ---- materials: Z cycles wood -> stone -> metal, HUD pills, builds carry the material
emitLocal('inv', { slots: ['ar', 'sg', null, 'arc'], mag: [30, 5, 0, 40], ammo: { ar: 60, sg: 10, gold: 0, arc: 80 }, mats: 300, stone: 120, metal: 60, reloading: -1 });
await run(200);
await key('KeyZ'); await run(250);
ok(A.S.buildMat === 'stone' && document.getElementById('matStone').classList.contains('sel'), `Z selects stone (buildMat ${A.S.buildMat}; phase ${A.S.phase}, alive ${A.S.me.alive}, locked ${A.S.locked}, hp ${A.S.me.hp}, keysZ ${A.S.keys && A.S.keys.KeyZ})`);
await key('KeyZ'); await run(250);
ok(A.S.buildMat === 'metal' && document.getElementById('matMetal').classList.contains('sel') && !document.getElementById('matStone').classList.contains('sel'), `Z again selects metal (buildMat ${A.S.buildMat})`);
ok(/300/.test(document.getElementById('matWood').textContent) && /120/.test(document.getElementById('matStone').textContent) && /60/.test(document.getElementById('matMetal').textContent), `HUD shows all three counts: ${document.getElementById('matWood').textContent}/${document.getElementById('matStone').textContent}/${document.getElementById('matMetal').textContent}`);
await key('KeyQ'); await run(250);
{
  const mb0 = emits.filter(e => e[0] === 'build').length;
  click(); await run(500);
  const mb = emits.filter(e => e[0] === 'build').slice(mb0);
  ok(mb.length >= 1 && mb[0][1].mat === 'metal' && mb[0][1].kind === 'wall', `wall build message carries the selected material (${mb[0] ? mb[0][1].mat : 'none'})`);
}
await key('KeyQ'); await run(100);
await key('KeyZ'); await run(200);
ok(A.S.buildMat === 'wood', 'Z wraps back to wood');
// ui paths: graphics toggle
document.getElementById('gfxBtn').click(); await run(100);
const fastOn = A.renderer._pr === 0.75 && /Ultra-Fast/.test(document.getElementById('gfxBtn').textContent);
document.getElementById('gfxBtn').click(); await run(100);
ok(fastOn && A.renderer._pr === 1 && /Balanced/.test(document.getElementById('gfxBtn').textContent), 'graphics toggle switches Balanced <-> Ultra-Fast');
await run(300);
ok(A.renderer.renders > 50, `frames rendered: ${A.renderer.renders}, draw-ish calls last frame: ${A.renderer.info.render.calls}`);
// end
A.socket.emit('endTest', {});
await until(() => A.S.phase === 'ENDED', 4000, 'ENDED');
await run(2500);
ok(!!A.S.endInfo, 'end screen data received');

console.warn = origWarn; console.error = origErr;
const realErrors = errors.filter(e => !/Failed to load|models\]|fetch|Request|ERR_INVALID_URL|Invalid URL/i.test(e));
ok(realErrors.length === 0, `no client runtime errors (${realErrors.length})`);
if (realErrors.length) console.log(realErrors.slice(0, 6).join('\n---\n'));
ok(!srvErr, `server stderr empty ${srvErr ? srvErr.slice(0, 300) : ''}`);
console.log('model warnings (expected, GLBs cannot load in Node):', warns.filter(w => /models/.test(w)).length);
A.socket.close();
srv.kill();
setTimeout(() => process.exit(), 200);

