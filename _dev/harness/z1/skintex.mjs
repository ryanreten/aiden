// Z1: skin texture for the UBC head/hands: colour grade to a target skin tone, smooth the face (no stubble / pores), then paint a FRIENDLY face
// (arched brows, grin with teeth, dimples, blush) by evaluating 3D face-space shapes per texel (the head triangles are rasterised into UV space to get a 3D position per texel).
import { decodePNG, downscale } from './png.mjs';
import { UBC_TEX } from './lib.mjs';
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex3 = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
let BASE = null;
export function baseTexture(N = 1024) { if (!BASE || BASE.w !== N) BASE = downscale(decodePNG(UBC_TEX + '/T_Superhero_Male_Ligh.png'), N, N); return { w: BASE.w, h: BASE.h, data: new Uint8ClampedArray(BASE.data) }; }

// 3D position of every texel covered by the given vertex group triangles
function bakePositions(B, W, H, groups) {
  const X = new Float32Array(W * H).fill(NaN), Y = new Float32Array(W * H), Z = new Float32Array(W * H);
  for (let t = 0; t < B.nT; t++) {
    const ia = B.idx[t * 3], ib = B.idx[t * 3 + 1], ic = B.idx[t * 3 + 2];
    if (!(groups.includes(B.vGroup[ia]) && groups.includes(B.vGroup[ib]) && groups.includes(B.vGroup[ic]))) continue;
    const u = [ia, ib, ic].map((v) => [B.uv[v * 2] * W, B.uv[v * 2 + 1] * H]);
    const minx = Math.max(0, Math.floor(Math.min(u[0][0], u[1][0], u[2][0]))), maxx = Math.min(W - 1, Math.ceil(Math.max(u[0][0], u[1][0], u[2][0])));
    const miny = Math.max(0, Math.floor(Math.min(u[0][1], u[1][1], u[2][1]))), maxy = Math.min(H - 1, Math.ceil(Math.max(u[0][1], u[1][1], u[2][1])));
    const d = (u[1][1] - u[2][1]) * (u[0][0] - u[2][0]) + (u[2][0] - u[1][0]) * (u[0][1] - u[2][1]); if (Math.abs(d) < 1e-9) continue;
    for (let py = miny; py <= maxy; py++) for (let px = minx; px <= maxx; px++) {
      const fx = px + 0.5, fy = py + 0.5, l0 = ((u[1][1] - u[2][1]) * (fx - u[2][0]) + (u[2][0] - u[1][0]) * (fy - u[2][1])) / d, l1 = ((u[2][1] - u[0][1]) * (fx - u[2][0]) + (u[0][0] - u[2][0]) * (fy - u[2][1])) / d, l2 = 1 - l0 - l1;
      if (l0 < -0.02 || l1 < -0.02 || l2 < -0.02) continue;
      const o = py * W + px; X[o] = l0 * B.pos[ia * 3] + l1 * B.pos[ib * 3] + l2 * B.pos[ic * 3]; Y[o] = l0 * B.pos[ia * 3 + 1] + l1 * B.pos[ib * 3 + 1] + l2 * B.pos[ic * 3 + 1]; Z[o] = l0 * B.pos[ia * 3 + 2] + l1 * B.pos[ib * 3 + 2] + l2 * B.pos[ic * 3 + 2];
    }
  }
  return { X, Y, Z };
}
function boxBlur(img, mask, r) { // separable box blur of RGB over masked texels (others ignored)
  const { w, h, data } = img, out = new Float32Array(w * h * 3), tmp = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) { let s = [0, 0, 0, 0]; for (let x = -r; x < w + r; x++) { const xi = x + r; if (xi >= 0 && xi < w) { const o = y * w + xi; if (mask[o]) { s[0] += data[o * 4]; s[1] += data[o * 4 + 1]; s[2] += data[o * 4 + 2]; s[3]++; } } const xo = x - r - 1; if (xo >= 0 && xo < w) { const o = y * w + xo; if (mask[o]) { s[0] -= data[o * 4]; s[1] -= data[o * 4 + 1]; s[2] -= data[o * 4 + 2]; s[3]--; } } if (x >= 0 && x < w) { const o = (y * w + x) * 4; tmp[o] = s[0]; tmp[o + 1] = s[1]; tmp[o + 2] = s[2]; tmp[o + 3] = s[3]; } } }
  for (let x = 0; x < w; x++) { let s = [0, 0, 0, 0]; for (let y = -r; y < h + r; y++) { const yi = y + r; if (yi >= 0 && yi < h) { const o = (yi * w + x) * 4; s[0] += tmp[o]; s[1] += tmp[o + 1]; s[2] += tmp[o + 2]; s[3] += tmp[o + 3]; } const yo = y - r - 1; if (yo >= 0 && yo < h) { const o = (yo * w + x) * 4; s[0] -= tmp[o]; s[1] -= tmp[o + 1]; s[2] -= tmp[o + 2]; s[3] -= tmp[o + 3]; } if (y >= 0 && y < h && s[3] > 0) { const o = (y * w + x) * 3; out[o] = s[0] / s[3]; out[o + 1] = s[1] / s[3]; out[o + 2] = s[2] / s[3]; } } }
  return out;
}
const segDist = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)); return [Math.hypot(px - ax - dx * t, py - ay - dy * t), t]; };

export function makeSkinTexture(B, o) {
  const N = o.size || 1024, img = baseTexture(N), { w, h, data } = img;
  const groups = ['head', 'neck', 'hand', 'torso', 'arm'];
  const pos = bakePositions(B, w, h, ['head', 'neck']), hands = bakePositions(B, w, h, ['hand']);
  const mask = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) if (!isNaN(pos.X[i])) mask[i] = 1;
  // 1) grade: scale the texture so its mean over the face / neck / hands matches the target tone
  const hm = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) if (mask[i] || !isNaN(hands.X[i])) hm[i] = 1;
  let sr = 0, sg = 0, sb = 0, n = 0; for (let i = 0; i < w * h; i++) if (hm[i]) { sr += data[i * 4]; sg += data[i * 4 + 1]; sb += data[i * 4 + 2]; n++; }
  const tgt = hex3(o.skin), k = [tgt[0] / (sr / n), tgt[1] / (sg / n), tgt[2] / (sb / n)];
  for (let i = 0; i < w * h * 4; i += 4) { data[i] = clamp(data[i] * k[0], 0, 255); data[i + 1] = clamp(data[i + 1] * k[1], 0, 255); data[i + 2] = clamp(data[i + 2] * k[2], 0, 255); }
  // 2) smooth the head (stubble, pores, harsh eye sockets) toward a blurred copy, keep some form shading
  const blur = boxBlur(img, mask, Math.round(N / 140)), blur2 = boxBlur(img, mask, Math.round(N / 60));
  for (let i = 0; i < w * h; i++) if (mask[i]) { const z = pos.Z[i], face = sstep(0.0, 0.05, z); const a = 0.62 * face + 0.3, bk = 0.25 * face; for (let c = 0; c < 3; c++) data[i * 4 + c] = data[i * 4 + c] * (1 - a) + blur[i * 3 + c] * a * (1 - bk) + blur2[i * 3 + c] * a * bk; }
  // 3) paint the friendly face by 3D coordinates
  const brow = hex3(o.brow), lip = hex3(o.lip || 0xb5503f), dark = hex3(0x5a1620), tongue = hex3(0xe0707e), teeth = hex3(0xfff6ea), blush = hex3(o.blush || 0xff8f7a);
  const over = (i, col, a) => { if (a <= 0) return; for (let c = 0; c < 3; c++) data[i * 4 + c] = data[i * 4 + c] * (1 - a) + col[c] * a; };
  const soft = 0.0009, thick = o.browThick || 1;
  const browPts = (s) => [[s * 0.010, 1.7255, 0.0042], [s * 0.021, 1.7345, 0.0058], [s * 0.034, 1.7385, 0.0066], [s * 0.046, 1.7325, 0.0052], [s * 0.055, 1.7225, 0.0036]];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i]) continue; const x = pos.X[i], y = pos.Y[i], z = pos.Z[i]; if (z < 0.035) continue;
    // brows
    for (const s of [-1, 1]) { const P = browPts(s); let sd = 9; for (let k2 = 0; k2 < P.length - 1; k2++) { const [d, t] = segDist(x, y, P[k2][0], P[k2][1], P[k2 + 1][0], P[k2 + 1][1]); sd = Math.min(sd, d - (P[k2][2] + (P[k2 + 1][2] - P[k2][2]) * t) * thick); } over(i, brow, 1 - sstep(-soft, soft, sd)); }
    // cheeks
    for (const s of [-1, 1]) { const d = Math.hypot((x - s * 0.047) / 0.022, (y - 1.655) / 0.014); over(i, blush, (1 - sstep(0.3, 1, d)) * 0.34 * (o.blushK ?? 1)); }
    // mouth: open grin with teeth
    const t = x / 0.0295, at = Math.abs(t);
    if (at < 1.18 && y > 1.605 && y < 1.66) {
      const yt = 1.6335 + 0.0095 * t * t, yb = yt - 0.0155 * Math.pow(Math.max(0, 1 - t * t), 0.7);
      const inside = at < 1 && y > yb && y < yt, sd = inside ? Math.min(yt - y, y - yb, (1 - at) * 0.0295) : -Math.min(Math.abs(y - yt), Math.abs(y - yb), 0.02);
      const ring = 1 - sstep(0.0, 0.0026, Math.abs(sd) - 0.0014 + (inside ? 0 : 0)) ; // lip outline band
      const lipA = (1 - sstep(0.0018, 0.0042, (inside ? -sd : -sd) )) ;
      if (inside) {
        let col = dark; const tb = (y - yb) / Math.max(1e-4, yt - yb);
        if (tb < 0.42 && at < 0.62) col = tongue; if (tb > 0.62 && at < 0.9) col = teeth;
        over(i, col, sstep(0.0, 0.0012, sd));
        over(i, lip, 1 - sstep(0.0012, 0.0034, sd)); // lip outline inside edge
      } else { over(i, lip, (1 - sstep(0.0, 0.0034, -sd)) * 0.9 * (at < 1.1 ? 1 : 0)); }
    }
    // dimples
    for (const s of [-1, 1]) { const d = Math.hypot(x - s * 0.0345, (y - 1.6455) * 1.4); over(i, hex3(0x7a3a2c), (1 - sstep(0.0016, 0.0032, d)) * 0.7); }
  }
  return img;
}
// the smile as geometry: lift the mouth corners and cheeks a few millimetres (positions are bind-pose, head space); returns a new Float32Array
export function smileMorph(pos, nVert, k = 1) {
  const out = new Float32Array(pos);
  for (let i = 0; i < nVert; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; if (z < 0.0 || y < 1.58 || y > 1.70) continue;
    let dy = 0, dz = 0, dx = 0;
    for (const s of [-1, 1]) {
      const dc = Math.hypot(x - s * 0.030, y - 1.642, (z - 0.088) * 0.8), wc = Math.max(0, 1 - dc / 0.03); const cw = wc * wc * (3 - 2 * wc);
      dy += 0.0060 * cw * k; dx += s * 0.0035 * cw * k; dz += 0.0008 * cw * k;
      const dk = Math.hypot(x - s * 0.047, y - 1.662, (z - 0.065) * 0.7), wk = Math.max(0, 1 - dk / 0.034), kw = wk * wk * (3 - 2 * wk);
      dy += 0.0042 * kw * k; dz += 0.0030 * kw * k;
    }
    out[i * 3] += dx; out[i * 3 + 1] += dy; out[i * 3 + 2] += dz;
  }
  return out;
}
