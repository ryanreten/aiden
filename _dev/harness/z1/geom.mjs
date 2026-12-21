// Z1: garment geometry kit. Everything is built in the UBC bind pose (metres, y up, +z = front, +x = the character's left) and skinned to the UBC bone indices.
import { THREE } from './lib.mjs';
const { Vector3: V3 } = THREE;
export const v3 = (x, y, z) => new V3(x, y, z);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export const lin = (h) => hex(h).map(s2l); // sRGB hex -> linear rgb (vertex colours in glTF are linear)
export const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// ---------------------------------------------------------------- the part collector: one flat mesh (positions, colours, uvs, skin) that every garment appends to
export class Part {
  constructor(name) { this.name = name; this.pos = []; this.col = []; this.uv = []; this.sIdx = []; this.sW = []; this.idx = []; this.n = 0; }
  get tris() { return this.idx.length / 3; }
  vert(p, c, uv, w) { this.pos.push(p[0], p[1], p[2]); this.col.push(c[0], c[1], c[2]); this.uv.push(uv[0], uv[1]); this.sIdx.push(...w.i); this.sW.push(...w.w); return this.n++; }
  tri(a, b, c) { this.idx.push(a, b, c); }
  append(o) { const base = this.n; for (const k of ['pos', 'col', 'uv', 'sIdx', 'sW']) for (const x of o[k]) this[k].push(x); for (const i of o.idx) this.idx.push(i + base); this.n += o.n; return this; }
  // mirror across x (left piece -> right piece): flips winding, swaps *_l <-> *_r bone indices through `swap` (array old -> new)
  mirrored(swap) {
    const m = new Part(this.name);
    for (let i = 0; i < this.n; i++) m.pos.push(-this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
    m.col = this.col.slice(); m.uv = this.uv.slice(); m.sW = this.sW.slice(); m.sIdx = this.sIdx.map((j) => swap[j]); m.n = this.n;
    for (let i = 0; i < this.idx.length; i += 3) m.idx.push(this.idx[i], this.idx[i + 2], this.idx[i + 1]);
    return m;
  }
  normals() { // smooth normals, welded by position (so ring seams / caps blend)
    const n = new Float32Array(this.n * 3), key = (i) => `${Math.round(this.pos[i * 3] * 3000)},${Math.round(this.pos[i * 3 + 1] * 3000)},${Math.round(this.pos[i * 3 + 2] * 3000)}`;
    const acc = new Map(), a = new V3(), b = new V3(), c = new V3(), e1 = new V3(), e2 = new V3();
    for (let i = 0; i < this.idx.length; i += 3) {
      a.fromArray(this.pos, this.idx[i] * 3); b.fromArray(this.pos, this.idx[i + 1] * 3); c.fromArray(this.pos, this.idx[i + 2] * 3);
      e1.subVectors(b, a); e2.subVectors(c, a); const f = new V3().crossVectors(e1, e2);
      for (let k = 0; k < 3; k++) { const kk = key(this.idx[i + k]); const s = acc.get(kk) || new V3(); s.add(f); acc.set(kk, s); }
    }
    for (let i = 0; i < this.n; i++) { const s = acc.get(key(i)).clone().normalize(); n[i * 3] = s.x; n[i * 3 + 1] = s.y; n[i * 3 + 2] = s.z; }
    return n;
  }
}

// ---------------------------------------------------------------- skin weight sources
export class Skinner {
  constructor(B) {
    this.B = B; this.cell = 0.03; this.grid = new Map();
    for (let v = 0; v < B.nV; v++) { const k = this.key(B.pos[v * 3], B.pos[v * 3 + 1], B.pos[v * 3 + 2]); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(v); }
  }
  key(x, y, z) { const c = this.cell; return `${Math.floor(x / c)},${Math.floor(y / c)},${Math.floor(z / c)}`; }
  // weights of the nearest body vertex (optionally restricted to vertex groups)
  nearest(p, groups = null, maxR = 0.3) {
    const B = this.B, c = this.cell; let best = -1, bd = 1e9;
    const cx = Math.floor(p.x / c), cy = Math.floor(p.y / c), cz = Math.floor(p.z / c), R = Math.ceil(maxR / c);
    for (let r = 0; r <= R; r++) {
      if (best >= 0 && (r - 1) * c > Math.sqrt(bd)) break;
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) !== r) continue;
        const L = this.grid.get(`${cx + dx},${cy + dy},${cz + dz}`); if (!L) continue;
        for (const v of L) { if (groups && !groups.includes(B.vGroup[v])) continue; const d = (B.pos[v * 3] - p.x) ** 2 + (B.pos[v * 3 + 1] - p.y) ** 2 + (B.pos[v * 3 + 2] - p.z) ** 2; if (d < bd) { bd = d; best = v; } }
      }
    }
    if (best < 0) return this.rigid('pelvis');
    return { i: [B.sIdx[best * 4], B.sIdx[best * 4 + 1], B.sIdx[best * 4 + 2], B.sIdx[best * 4 + 3]], w: [B.sW[best * 4], B.sW[best * 4 + 1], B.sW[best * 4 + 2], B.sW[best * 4 + 3]] };
  }
  rigid(boneName) { return { i: [this.B.boneIdx[boneName], 0, 0, 0], w: [1, 0, 0, 0] }; }
  blend(list) { const s = list.reduce((a, b) => a + b[1], 0); const i = [0, 0, 0, 0], w = [0, 0, 0, 0]; list.slice(0, 4).forEach(([n, x], k) => { i[k] = this.B.boneIdx[n]; w[k] = x / s; }); return { i, w }; }
}
// ray casting against a triangle subset of the body
export class Caster {
  constructor(B, tris) { this.B = B; this.tris = tris; }
  hit(o, d, maxT = 1) { // nearest hit with t > 0 -> {t, tri, b:[b0,b1,b2]} (Moller-Trumbore, double sided)
    const B = this.B, P = B.pos; let bt = maxT, bi = -1, bu = 0, bv = 0;
    for (const t of this.tris) {
      const i0 = B.idx[t * 3] * 3, i1 = B.idx[t * 3 + 1] * 3, i2 = B.idx[t * 3 + 2] * 3;
      const e1x = P[i1] - P[i0], e1y = P[i1 + 1] - P[i0 + 1], e1z = P[i1 + 2] - P[i0 + 2], e2x = P[i2] - P[i0], e2y = P[i2 + 1] - P[i0 + 1], e2z = P[i2 + 2] - P[i0 + 2];
      const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-12) continue;
      const inv = 1 / det, tx = o.x - P[i0], ty = o.y - P[i0 + 1], tz = o.z - P[i0 + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d.x * qx + d.y * qy + d.z * qz) * inv; if (v < 0 || u + v > 1) continue;
      const tt = (e2x * qx + e2y * qy + e2z * qz) * inv; if (tt > 1e-5 && tt < bt) { bt = tt; bi = t; bu = u; bv = v; }
    }
    return bi < 0 ? null : { t: bt, tri: bi, b: [1 - bu - bv, bu, bv] };
  }
  weightsOf(h) { // interpolated skin weights of a hit (top 4 influences)
    const B = this.B, acc = new Map();
    for (let k = 0; k < 3; k++) { const v = B.idx[h.tri * 3 + k]; for (let j = 0; j < 4; j++) { const w = B.sW[v * 4 + j] * h.b[k]; if (w > 0) acc.set(B.sIdx[v * 4 + j], (acc.get(B.sIdx[v * 4 + j]) || 0) + w); } }
    const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4), s = top.reduce((a, b) => a + b[1], 0), i = [0, 0, 0, 0], w = [0, 0, 0, 0];
    top.forEach(([bi, x], k) => { i[k] = bi; w[k] = x / s; }); return { i, w };
  }
}

// radius of a superellipse (half axes rx along u, rz along v, exponent n) in direction theta
export function superR(rx, rz, n, th) { const c = Math.abs(Math.cos(th)) + 1e-9, s = Math.abs(Math.sin(th)) + 1e-9; return Math.pow(Math.pow(c / rx, n) + Math.pow(s / rz, n), -1 / n); }

// ---------------------------------------------------------------- loft: a tube / skirt / belt made of rings
// ring = { c: Vector3, u, v: Vector3 (dir(theta) = u cos + v sin), r: Array(seg) radii  OR  rx, rz, n (superellipse), col: [r,g,b] | fn(theta), w: fn(theta, point) -> {i,w}, dp: optional fn(theta) -> Vector3 }
export function loft(part, rings, seg, opt = {}) {
  const base = part.n, R = rings.length;
  const uvOf = opt.uv || (() => [0.02, 0.02]);
  for (let k = 0; k < R; k++) {
    const rg = rings[k];
    for (let s = 0; s < seg; s++) {
      const th = (s / seg) * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th);
      const r = rg.r ? rg.r[s] : superR(rg.rx, rg.rz, rg.n || 2.4, th);
      const p = new V3().copy(rg.c).addScaledVector(rg.u, ct * r).addScaledVector(rg.v, st * r);
      if (rg.dp) p.add(rg.dp(th));
      part.vert([p.x, p.y, p.z], typeof rg.col === 'function' ? rg.col(th) : rg.col, uvOf(k / (R - 1), s / seg, rg, th), rg.w(th, p));
    }
  }
  for (let k = 0; k < R - 1; k++) for (let s = 0; s < seg; s++) {
    const a = base + k * seg + s, b = base + k * seg + (s + 1) % seg, c = base + (k + 1) * seg + s, d = base + (k + 1) * seg + (s + 1) % seg;
    if (opt.flip) { part.tri(a, b, c); part.tri(b, d, c); } else { part.tri(a, c, b); part.tri(b, c, d); }
  }
  const cap = (k, end) => {
    const rg = rings[k], ci = part.vert([rg.c.x, rg.c.y, rg.c.z], typeof rg.col === 'function' ? rg.col(0) : rg.col, uvOf(k / (R - 1), 0, rg, 0), rg.w(0, rg.c));
    for (let s = 0; s < seg; s++) { const a = base + k * seg + s, b = base + k * seg + (s + 1) % seg; if (end !== !!opt.flip) part.tri(ci, b, a); else part.tri(ci, a, b); }
  };
  if (opt.capStart) cap(0, false);
  if (opt.capEnd) cap(R - 1, true);
  return base;
}

// ---------------------------------------------------------------- small solids
// a THREE.BufferGeometry transformed by Matrix4 xf, skinned by wfn(point, i), coloured by col (array or fn(point, i))
export function addMesh(part, geo, xf, col, wfn, uv = [0.02, 0.02]) {
  const pos = geo.attributes.position, base = part.n, p = new V3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(xf);
    part.vert([p.x, p.y, p.z], typeof col === 'function' ? col(p, i) : col, uv === 'geo' && geo.attributes.uv ? [geo.attributes.uv.getX(i), geo.attributes.uv.getY(i)] : (Array.isArray(uv) ? uv : [0.02, 0.02]), wfn(p, i));
  }
  if (geo.index) for (let i = 0; i < geo.index.count; i += 3) part.tri(base + geo.index.getX(i), base + geo.index.getX(i + 1), base + geo.index.getX(i + 2));
  else for (let i = 0; i < pos.count; i += 3) part.tri(base + i, base + i + 1, base + i + 2);
  return base;
}
export const M4 = (pos, rot = [0, 0, 0], scl = [1, 1, 1]) => new THREE.Matrix4().compose(new V3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ')), new V3(...scl));
// round tube along a polyline with per-point radius, domed ends optional
export function tube(part, pts, radii, seg, col, wfn, opt = {}) {
  const rings = [], n = pts.length;
  for (let k = 0; k < n; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(n - 1, k + 1)], d = new V3().subVectors(b, a).normalize();
    let u = opt.refU ? new V3().copy(opt.refU).addScaledVector(d, -opt.refU.dot(d)).normalize() : new V3().crossVectors(d, Math.abs(d.y) > 0.9 ? new V3(1, 0, 0) : new V3(0, 1, 0)).normalize();
    const v = new V3().crossVectors(d, u).normalize(), t = k / (n - 1), r = typeof radii === 'function' ? radii(t) : typeof radii === 'number' ? radii : radii[k];
    rings.push({ c: pts[k], u, v, rx: r, rz: r * (opt.squash || 1), n: 2, col: typeof col === 'function' ? col(t) : col, w: (th, p) => wfn(p, t) });
  }
  return loft(part, rings, seg, { capStart: opt.capStart !== false, capEnd: opt.capEnd !== false, flip: opt.flip });
}
