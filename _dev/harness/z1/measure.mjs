import { loadBody } from './body.mjs';
const B = await loadBody();
const cnt = {}; for (let v = 0; v < B.nV; v++) cnt[B.vGroup[v]] = (cnt[B.vGroup[v]] || 0) + 1; console.log('vertex groups', cnt);
const tc = {}; for (let t = 0; t < B.nT; t++) { const g = B.vGroup[B.idx[t*3]]; tc[g] = (tc[g]||0)+1; } console.log('tri by first-vertex group', tc);
const ext = (filter) => { let m = [1e9,1e9,1e9], M = [-1e9,-1e9,-1e9], n = 0; for (let v = 0; v < B.nV; v++) { if (!filter(v)) continue; n++; for (let k = 0; k < 3; k++) { m[k] = Math.min(m[k], B.pos[v*3+k]); M[k] = Math.max(M[k], B.pos[v*3+k]); } } return n ? `n=${n} x[${m[0].toFixed(3)},${M[0].toFixed(3)}] y[${m[1].toFixed(3)},${M[1].toFixed(3)}] z[${m[2].toFixed(3)},${M[2].toFixed(3)}]` : 'none'; };
console.log('head', ext(v => B.vGroup[v] === 'head'));
console.log('neck', ext(v => B.vGroup[v] === 'neck'));
console.log('hand L', ext(v => B.vGroup[v] === 'hand' && B.vSide[v] > 0));
console.log('foot L', ext(v => B.vGroup[v] === 'foot' && B.vSide[v] > 0));
for (let y = 0.0; y < 1.85; y += 0.08) {
  // torso+legs slices: vertices within |dy|<0.012 and |x|<0.3 (exclude arms)
  const sel = []; for (let v = 0; v < B.nV; v++) { if (Math.abs(B.pos[v*3+1] - y) < 0.012 && Math.abs(B.pos[v*3]) < 0.26 && (y < 1.4 || B.vGroup[v] !== 'arm')) sel.push(v); }
  if (!sel.length) continue;
  const xs = sel.map(v => B.pos[v*3]), zs = sel.map(v => B.pos[v*3+2]);
  // per-leg for y<0.97
  console.log('y', y.toFixed(2), 'n', sel.length, 'x', Math.min(...xs).toFixed(3), Math.max(...xs).toFixed(3), 'z', Math.min(...zs).toFixed(3), Math.max(...zs).toFixed(3));
}
// arm radius slices along x
for (let x = 0.2; x < 0.95; x += 0.06) { const sel = []; for (let v = 0; v < B.nV; v++) if (Math.abs(B.pos[v*3] - x) < 0.01 && B.pos[v*3+1] > 1.3) sel.push(v); if (!sel.length) continue; const ys = sel.map(v => B.pos[v*3+1]), zs = sel.map(v => B.pos[v*3+2]); console.log('arm x', x.toFixed(2), 'y', Math.min(...ys).toFixed(3), Math.max(...ys).toFixed(3), 'z', Math.min(...zs).toFixed(3), Math.max(...zs).toFixed(3)); }
// legs slices (one leg x>0)
for (let y = 0.0; y < 1.0; y += 0.07) { const sel = []; for (let v = 0; v < B.nV; v++) if (Math.abs(B.pos[v*3+1] - y) < 0.01 && B.pos[v*3] > 0.0 && B.pos[v*3] < 0.3) sel.push(v); if (!sel.length) continue; const xs = sel.map(v => B.pos[v*3]), zs = sel.map(v => B.pos[v*3+2]); console.log('leg y', y.toFixed(2), 'x', Math.min(...xs).toFixed(3), Math.max(...xs).toFixed(3), 'z', Math.min(...zs).toFixed(3), Math.max(...zs).toFixed(3)); }
