import * as THREE from 'three';
globalThis.window = globalThis; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
const mkCanvas = () => { const c = { width: 64, height: 64, getContext() { return new Proxy({}, { get(t, k) { if (k === 'canvas') return c; if (k in t) return t[k]; if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); if (k === 'measureText') return () => ({ width: 10 }); return () => {}; }, set(t, k, v) { t[k] = v; return true; } }); } }; return c; };
globalThis.document = { createElement: () => mkCanvas(), createElementNS: () => mkCanvas() };
globalThis.addEventListener = () => {};
const V = await import('file:///C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/visuals.js');
const P = V.perf;
V.setQuality('auto'); P.forget();
for (let t = 0; t < 40000; t += 16.7) P.tick(16.7, 2);
console.log(JSON.stringify(P.state()));
for (let t = 0; t < 12000; t += 25) { P.tick(25, 0); if (t % 1000 < 25) console.log((t/1000).toFixed(1), JSON.stringify({ bad: P.state().bad, steps: P.state().steps, idx: P.state().idx, avg: P.state().avg, settle: 0, mode: P.state().mode, pending: P.state().pending })); }
