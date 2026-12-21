import * as THREE from 'three';
globalThis.window = globalThis; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
const mkCanvas = () => ({ width: 64, height: 64, getContext() { return new Proxy({}, { get(t, k) { if (k in t) return t[k]; return () => ({ addColorStop() {} }); }, set(t, k, v) { t[k] = v; return true; } }); } });
globalThis.document = { createElement: () => mkCanvas(), createElementNS: () => mkCanvas() };
globalThis.addEventListener = () => {};
const V = await import('file:///C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/visuals.js');
const P = V.perf; V.setQuality('balanced'); 
let n = 0, last = P.label;
for (let i = 0; i < 12; i++) { for (const [sec, dt] of [[7, 8], [3, 25]]) { for (let t = 0; t < sec * 1000; t += dt) { P.tick(dt); if (P.label !== last) { n++; last = P.label; console.log((i * 10) + 's', last); } } } }
console.log(P.state().log.join('\n'));
