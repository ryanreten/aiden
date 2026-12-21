import * as THREE from 'three';
globalThis.window = globalThis; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
const mkCanvas = () => { const c = { width: 64, height: 64, getContext() { return new Proxy({}, { get(t, k) { if (k === 'canvas') return c; if (k in t) return t[k]; if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); if (k === 'measureText') return () => ({ width: 10 }); return () => {}; }, set(t, k, v) { t[k] = v; return true; } }); } }; return c; };
globalThis.document = { createElement: () => mkCanvas(), createElementNS: () => mkCanvas() };
globalThis.addEventListener = () => {};
const V = await import('file:///C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/visuals.js');
const P = V.perf; V.setQuality('auto'); P.forget();
for (let t = 0; t < 40000; t += 16.7) P.tick(16.7, 2);
let last = 1, lastIdx = P.state().idx;
for (let t = 0; t < 400000; t += 25) { P.tick(25, 0); const s = P.state(); if (s.applied !== last || s.idx !== lastIdx) { console.log((t / 1000).toFixed(2), 'idx', s.idx, 'applied', s.applied, 'prT?', s.scale); last = s.applied; lastIdx = s.idx; } }
