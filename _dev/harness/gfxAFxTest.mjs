// node --import ./register.mjs gfxAFxTest.mjs : smoke test of the gfxA effects (no GPU)
import * as THREE from 'three';
globalThis.window = globalThis; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
const mkCanvas = () => { const c = { width: 64, height: 64, getContext() { return new Proxy({}, { get(t, k) { if (k === 'canvas') return c; if (k in t) return t[k]; if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); if (k === 'measureText') return () => ({ width: 10 }); return () => {}; }, set(t, k, v) { t[k] = v; return true; } }); } }; return c; };
globalThis.document = { createElement: () => mkCanvas(), createElementNS: () => mkCanvas() };
globalThis.addEventListener = () => {};
const V = await import('file:///C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/visuals.js');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const fx = V.fx;
// safe before init
for (const f of ['dust', 'impact', 'chips', 'tileWarn', 'tileFall', 'elimBurst', 'muzzle', 'skyStreak']) { try { fx[f](new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 'solid'); } catch (e) { ok(false, f + ' before init: ' + e.message); } }
ok(true, 'effects are no-ops before init');
const scene = new THREE.Scene();
fx.cam = new THREE.PerspectiveCamera(70, 1.7, 0.1, 700); fx.cam.position.set(0, 10, 20);
V.setQuality('balanced');
fx.init(scene);
const P = new THREE.Vector3(3, 0, 4), N = new THREE.Vector3(0, 0, 1), D = new THREE.Vector3(0, 0, -1);
const run = (label) => {
  fx.dust(P, 1); fx.dust(P, true); fx.dust(P); fx.dust(P, 0.2);
  for (const k of ['solid', 'ground', 'player', undefined]) fx.impact(P, N, k); fx.impact(P, null, 'solid');
  for (const m of ['wood', 'stone', 'metal', 'zzz']) fx.chips(P, m);
  fx.tileWarn(P, 24); fx.tileWarn(P, 24); fx.tileFall(P, 24); fx.tileFall(new THREE.Vector3(48, 0, 0));
  fx.elimBurst(P, 0xff4f81); fx.elimBurst(P, '#3fa9f5'); fx.elimBurst(P, new THREE.Color(1, 0, 0)); fx.elimBurst(P);
  for (const w of ['ar', 'smg', 'pistol', 'sg', 'sniper', 'gold', 'arc', 'pick', undefined]) fx.muzzle(P, D, w);
  fx.muzzle(P, null, 'ar');
  for (let i = 0; i < 90; i++) fx.update(1 / 60);
  ok(true, label + ': spawn + 90 updates');
};
run('balanced');
const live = (s) => { let n = 0; for (let i = 0; i < s.n; i++) if (s.d[i * 11] > 0) n++; return n; };
for (let i = 0; i < 40; i++) { fx.dust(P, 1); fx.tileFall(new THREE.Vector3(i * 30, 0, 0)); fx.elimBurst(P, 0xffffff); fx.update(1 / 60); }
ok(live(fx.soft) <= 420 && live(fx.glow) <= 180, 'balanced caps hold: ' + live(fx.soft) + ' soft, ' + live(fx.glow) + ' glow (<= 600 total)');
V.setQuality('fast');
for (let i = 0; i < 200; i++) fx.update(1 / 60);
for (let i = 0; i < 40; i++) { fx.dust(P, 1); fx.tileFall(new THREE.Vector3(i * 30, 0, 0)); fx.elimBurst(P, 0xffffff); fx.muzzle(P, D, 'sg'); fx.update(1 / 60); }
ok(live(fx.soft) <= 140 && live(fx.glow) <= 60, 'fast caps hold: ' + live(fx.soft) + ' soft, ' + live(fx.glow) + ' glow (<= 200 total)');
run('fast');
// characters: squash / blob / streaks do not throw, API unchanged
const rig = V.makeCharacter(null, V.CHAR_KEYS[0], '#ff4f81', { name: 'T', anim: 'idle' });
ok(!!rig.blob && rig.blob.visible === false, 'blob exists, hidden at construction');
const st = (anim) => ({ anim, yaw: 0, pitch: 0, alive: true, weapon: 'ar' });
rig.root.position.set(0, 50, 0);
for (let i = 0; i < 40; i++) V.animateCharacter(rig, st('sky'), 1 / 60);
for (let i = 0; i < 40; i++) V.animateCharacter(rig, st('fall'), 1 / 60);
V.animateCharacter(rig, st('aim'), 1 / 60);
ok(rig.squash > 0, 'landing starts squash');
let minY = 9; for (let i = 0; i < 40; i++) { V.animateCharacter(rig, st('aim'), 1 / 60); minY = Math.min(minY, rig.facing.scale.y); }
ok(minY < 0.95 && Math.abs(rig.facing.scale.y - 1) < 0.01, 'squash dips to ' + minY.toFixed(3) + ' and settles to 1');
ok(rig.blob.visible === true, 'blob visible in fast when grounded');
V.setQuality('balanced'); V.animateCharacter(rig, st('aim'), 1 / 60);
ok(rig.blob.visible === false, 'blob hidden in balanced');
V.animateCharacter(rig, { ...st('aim'), shield: true }, 1 / 60);
ok(true, 'shield pulse path');
