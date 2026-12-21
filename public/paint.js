// paint.js (S1 SURFACES, style round 2026-12-07): procedural HAND-PAINTED material layers.
// Why: photo-scanned ambientCG textures tiled at 2-4 m with normal maps read as "sandpaper" (high-frequency grain that shimmers in motion).
// The stylised painted look is the opposite: broad soft value changes, crisp SHAPES (plank seams, brick outlines, roof tile rows, rock strata bands),
// no micro noise. Every layer here is pure JS (no canvas, Node-safe), tileable, 512 px colour + 256 px normal, soft-edged and anti-aliased so the mip chain
// stays clean (no shimmer). Layer / set names are the ambientCG names of real.js REAL_LAYERS so the rest of the code does not change.
// Output colour = a relative pattern (mean about 1.0 x BASE) in sRGB: the world shader divides by the measured mean, so a vertex tint IS the average colour.
const TAU = Math.PI * 2;
export const PAINT_BASE = 0.70; // linear value of a pattern value of 1.0 (leaves head-room for highlights up to ~1.8)
export const PAINT_SETS = ['Ground093C', 'Ground109', 'Rock061', 'Plaster003', 'Planks037A', 'RoofingTiles013A', 'MetalPlates013', 'Bricks084'];

// ---- tiny deterministic helpers
const imul = Math.imul;
function hash(ix, iy, seed) { // integer lattice hash -> [0, 1)
  let h = imul(ix | 0, 374761393) ^ imul(iy | 0, 668265263) ^ imul(seed | 0, 1274126177);
  h = imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = imul(a ^ (a >>> 15), 1 | a); t = (t + imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const sm = (t) => t * t * (3 - 2 * t);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => sm(clamp01((x - a) / (b - a)));
const mix = (a, b, t) => a + (b - a) * t;
// tileable value noise: (x, y) in unit coordinates, px / py = integer cell counts across one tile
function vn(x, y, px, py, seed) {
  const fx = x * px, fy = y * py, ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy);
  const x0 = ((ix % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((iy % py) + py) % py, y1 = (y0 + 1) % py;
  const a = hash(x0, y0, seed), b = hash(x1, y0, seed), c = hash(x0, y1, seed), d = hash(x1, y1, seed);
  return mix(mix(a, b, tx), mix(c, d, tx), ty);
}
// soft anisotropic brush strokes splatted into a field with wrap-around (gaussian along + across, so nothing has a hard edge)
function strokes(f, S, o) {
  const r = mulberry(o.seed || 1), n = o.n;
  for (let k = 0; k < n; k++) {
    const cx = r() * S, cy = r() * S, ang = o.angle + (r() - 0.5) * 2 * (o.jitter || 0), len = mix(o.len[0], o.len[1], r()), wid = mix(o.wid[0], o.wid[1], r());
    const amp = o.amp * (o.signed === false ? 1 : (r() < 0.5 ? -1 : 1)) * (0.5 + 0.5 * r());
    const ca = Math.cos(ang), sa = Math.sin(ang), sl = len * 0.4, sw = wid * 0.5, K = 9, kk = Math.sqrt(K); // cut-off at e = 4.5 (1 % of the peak): loop only the tight box of that ellipse
    const ex = Math.ceil(kk * Math.sqrt(sl * sl * ca * ca + sw * sw * sa * sa)), ey = Math.ceil(kk * Math.sqrt(sl * sl * sa * sa + sw * sw * ca * ca));
    const il = 1 / (2 * sl * sl), iw = 1 / (2 * sw * sw), ix = Math.floor(cx), iy = Math.floor(cy);
    for (let dy = -ey; dy <= ey; dy++) {
      const y = (iy + dy) & (S - 1) | 0;
      for (let dx = -ex; dx <= ex; dx++) {
        const u = dx * ca + dy * sa, t = -dx * sa + dy * ca, e = u * u * il + t * t * iw;
        if (e > 4.5) continue;
        f[y * S + ((ix + dx) & (S - 1))] += amp * Math.exp(-e);
      }
    }
  }
}
// linear -> sRGB byte table
const LUT = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) { const c = i / 4096; LUT[i] = Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)); }
const enc = (lin) => LUT[(clamp01(lin) * 4096) | 0];

// ---- layer painters. Each fills v (pattern value ~1), w (warmth, +warm / -cool, tiny) and h (height for the painted normal map) at S x S.
// u = x / S, vv = y / S (v up in the texture). All patterns are periodic in u and v.
const P = {};
// SAND: broad soft wash + a few long, soft wind strokes. Nothing finer than ~30 cm at 12 m per repeat.
P.Ground093C = (S, f) => {
  strokes(f.s, S, { seed: 31, n: 70, angle: 0.32, jitter: 0.18, len: [150, 300], wid: [14, 34], amp: 0.045 });
  strokes(f.s, S, { seed: 32, n: 24, angle: 0.30, jitter: 0.1, len: [260, 420], wid: [30, 60], amp: 0.05 });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x;
    const lf = (vn(u, v, 3, 3, 5) - 0.5) * 0.9 + (vn(u, v, 6, 6, 6) - 0.5) * 0.6;
    f.v[i] = 1 + 0.14 * lf + f.s[i]; f.w[i] = lf * 0.9; f.h[i] = 0;
  }
};
// DIRT / dry packed earth (street decals, patches in the sand): a bit more contrast, slightly cooler brown
P.Ground109 = (S, f) => {
  strokes(f.s, S, { seed: 41, n: 80, angle: 1.35, jitter: 0.5, len: [110, 260], wid: [14, 34], amp: 0.06 });
  strokes(f.s, S, { seed: 42, n: 20, angle: 0.2, jitter: 0.2, len: [240, 420], wid: [30, 56], amp: 0.05 });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x;
    const lf = (vn(u, v, 4, 4, 15) - 0.5) * 0.9 + (vn(u, v, 8, 8, 16) - 0.5) * 0.5;
    f.v[i] = 1 + 0.13 * lf + f.s[i]; f.w[i] = lf * 0.7; f.h[i] = 0;
  }
};
// ROCK: broad painted sandstone strata (wavy horizontal bands of different value, light top / dark underside inside each band, a thin dark seam + lit lip between bands),
// a few chunky vertical cracks and soft weathering streaks.
P.Rock061 = (S, f) => {
  const NB = 8;
  strokes(f.s, S, { seed: 51, n: 26, angle: Math.PI / 2, jitter: 0.12, len: [120, 300], wid: [10, 24], amp: 0.05 });          // soft vertical weathering streaks
  strokes(f.c, S, { seed: 52, n: 14, angle: Math.PI / 2, jitter: 0.22, len: [50, 120], wid: [2.4, 4.2], amp: 0.34, signed: false }); // chunky cracks (darken)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x;
    const wob = (vn(u, v, 3, NB, 61) - 0.5) * 0.9 + (vn(u, v, 7, NB * 2, 62) - 0.5) * 0.35;
    const bv = v * NB + wob, id = Math.floor(bv), fr = bv - id, bi = ((id % NB) + NB) % NB;
    const base = 0.80 + 0.36 * hash(bi, 3, 63) + 0.05 * (vn(u, v, 2, 2, 64) - 0.5);
    let val = base * (0.90 + 0.20 * Math.pow(fr, 0.8));                       // lit top, shaded underside
    val *= mix(0.62, 1, ss(0.0, 0.06, fr));                                       // thin dark seam under each band
    val *= 1 + 0.10 * ss(0.90, 0.99, fr) * (1 - ss(0.99, 1.0, fr));              // lit lip on top of the band
    f.v[i] = val * (1 + f.s[i]) * (1 - clamp01(f.c[i])); f.w[i] = (base - 1) * 1.5 + f.s[i] * 2;
    f.h[i] = ss(0.0, 0.5, fr) * 0.5 + ss(0.0, 0.08, fr) * 0.3 - clamp01(f.c[i]) * 0.9;
  }
};
// PLASTER (whitewash / adobe wash): almost flat, a very soft hand-trowelled mottling, no grain
P.Plaster003 = (S, f) => {
  // style7 W1 (review #5: "a long wall is one tone"): stronger hand-trowelled mottling (broad washes 0.03 -> 0.06, + short trowel arcs 0.035, cloud mottling 0.06 -> 0.10) and a few hairline cracks; still no grain
  strokes(f.s, S, { seed: 71, n: 46, angle: 0.5, jitter: 1.2, len: [140, 320], wid: [26, 60], amp: 0.06 });
  strokes(f.s, S, { seed: 75, n: 90, angle: 0.2, jitter: 0.45, len: [60, 150], wid: [8, 18], amp: 0.035 });
  strokes(f.c, S, { seed: 76, n: 8, angle: Math.PI / 2, jitter: 0.5, len: [40, 100], wid: [1.6, 2.8], amp: 0.3, signed: false });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x;
    const lf = (vn(u, v, 2, 2, 72) - 0.5) * 0.8 + (vn(u, v, 4, 4, 73) - 0.5) * 0.6;
    f.v[i] = (1 + 0.10 * lf + f.s[i]) * (1 - 0.55 * clamp01(f.c[i])); f.w[i] = lf * 0.8; f.h[i] = 0;
  }
};
// WOOD PLANKS: 8 chunky planks (horizontal), each with its own tone, a lit top lip, a dark seam, one staggered end joint, soft painted grain streaks
P.Planks037A = (S, f) => {
  const NP = 8, PW = S / NP;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x;
    const r = Math.floor(v * NP), t = v * NP - r;                                  // t: 0 bottom .. 1 top of the plank
    const j0 = hash(r, 9, 81) * S, ph = (((x - j0) % S) + S) % S, seg = ph < S * 0.5 ? 0 : 1, pm = ph % (S * 0.5), dj = Math.min(pm, S * 0.5 - pm); // two end joints per tile (1.2 m boards): distance to the nearest (px) + which board
    const base = 0.78 + 0.42 * hash(r, seg, 82);
    const grain = (vn(u, v * NP, 2, NP * 6, 83 + r) - 0.5) * 0.30 + (vn(u, v * NP, 3, NP * 3, 84) - 0.5) * 0.12;
    let val = base * (0.90 + 0.17 * Math.pow(t, 1.3)) * (1 + grain);
    const seamH = ss(0.0, 3.2, t * PW);                                            // dark groove at the bottom of every plank
    val *= mix(0.42, 1, seamH);
    val *= 1 + 0.12 * ss(0.92, 0.985, t) * (1 - ss(0.985, 1.0, t));               // lit top lip
    val *= mix(0.40, 1, ss(2.4, 4.6, dj));                                         // end joint
    f.v[i] = val; f.w[i] = (base - 1) * 1.2 + grain * 2;
    f.h[i] = Math.sqrt(Math.max(0, Math.sin(Math.PI * clamp01(t)))) * 0.7 * ss(0.0, 0.12, t) * mix(0.5, 1, ss(1.2, 5, dj)) - (1 - seamH) * 0.5;
  }
};
// ROOF TILES: 5 rows of barrel clay tiles (style2 V2: bigger, softer tiles: 8 x 8 aliased into a checker / moire pattern at grazing angles), alternate rows offset, a lit centre ridge on every tile, shadow under the overlap, per-tile clay tone
P.RoofingTiles013A = (S, f) => {
  const NR = 5, NT = 5;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x;
    const r = Math.floor(v * NR), tv = v * NR - r, uu = u * NT + (r & 1) * 0.5, ti = Math.floor(uu), tu = uu - ti, tn = ((ti % NT) + NT) % NT;
    const base = 0.80 + 0.36 * hash(tn, r, 91) + 0.06 * (vn(u, v, 3, 3, 92) - 0.5);
    const barrel = Math.sin(Math.PI * clamp01(tu));
    let val = base * (0.78 + 0.40 * Math.pow(barrel, 1.4));
    val *= mix(1, 0.72, ss(0.70, 1.0, tv));                                        // the row above overlaps here: shadow
    val *= 1 + 0.10 * (1 - ss(0.0, 0.07, tv)) * ss(0.0, 0.015, tv);                // lit lower lip
    val *= mix(0.62, 1, ss(0.0, 0.09, Math.min(tu, 1 - tu)));                     // gap between tiles
    f.v[i] = val; f.w[i] = (base - 1) * 1.4;
    f.h[i] = barrel * 0.6 - ss(0.74, 1.0, tv) * 0.6 + (1 - ss(0.0, 0.07, tv)) * 0.15;
  }
};
// METAL PLATES: 2 x 2 riveted panels with a groove + lit bevel border, soft per-panel tone and diagonal sheen, rivets
P.MetalPlates013 = (S, f) => {
  const N = 2, PS = S / N;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x;
    const px = Math.floor(u * N), py = Math.floor(v * N), lx = (x % PS), ly = (y % PS);
    const e = Math.min(lx, PS - 1 - lx, ly, PS - 1 - ly);
    const base = 0.92 + 0.14 * hash(px, py, 101);
    let val = base * (1 + 0.07 * ((lx + ly) / PS - 1) + 0.04 * (vn(u, v, 3, 3, 102) - 0.5));
    val *= mix(0.38, 1, ss(2.5, 5.5, e));                                           // groove
    val *= 1 + 0.16 * ss(4.5, 6.0, e) * (1 - ss(8.0, 12.0, e));                    // lit inner bevel
    let h = ss(2.0, 9.0, e) * 0.5, rv = 0, ring = 0;
    for (let k = 0; k < 4; k++) {                                                    // rivets in the panel corners
      const rx = (k & 1 ? PS - 28 : 28), ry = (k & 2 ? PS - 28 : 28), d = Math.hypot(lx - rx, ly - ry);
      rv = Math.max(rv, 1 - ss(6.5, 8.5, d)); ring = Math.max(ring, ss(6.5, 8.5, d) * (1 - ss(9.5, 13.0, d)));
    }
    val *= (1 - 0.30 * ring) * (1 + 0.16 * rv); h = Math.max(h, 0.9 * rv);
    f.v[i] = val; f.w[i] = (base - 1) * 0.5; f.h[i] = h;
  }
};
// BRICK / CUT STONE BLOCKS: 8 courses of chunky blocks, soft mortar lines, rounded block faces lit from the top left, per-block tone
P.Bricks084 = (S, f) => {
  const NC = 8, NB = 4, BH = S / NC, BW = S / NB;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = y * S + x;
    const r = Math.floor(y / BH), ty = y - r * BH, xo = (x + (r & 1) * BW * 0.5) % S, bi = Math.floor(xo / BW), tx = xo - bi * BW;
    const e = Math.min(tx, BW - 1 - tx, ty, BH - 1 - ty);
    const base = 0.80 + 0.36 * hash(bi, r, 111) + 0.05 * (vn(u, v, 3, 3, 112) - 0.5);
    let val = base * (0.92 + 0.14 * (ty / BH) - 0.05 * (tx / BW));
    val *= mix(0.42, 1, ss(3.0, 5.5, e));                                            // mortar
    val *= 1 + 0.12 * (1 - ss(5.5, 10.0, BH - 1 - ty)) * ss(5.5, 6.5, e) - 0.12 * (1 - ss(5.5, 11.0, ty)) * ss(5.5, 6.5, e); // lit top lip, shaded underside
    f.v[i] = val; f.w[i] = (base - 1) * 1.0;
    f.h[i] = ss(3.0, 14.0, e) * 0.8;
  }
};

const CACHE = new Map();
// paintSet(set, S): { color: Uint8Array RGBA (sRGB), normal: Uint8Array RGBA (S / 2) | null, S, N, mean: [r, g, b] linear, nStrength }
// normal strength per set is baked here (painted normals are smooth, so they can be a lot stronger than a scan's); null = none (sand, dirt, plaster: flat painted)
const NORM = { Rock061: 2.2, Planks037A: 3.0, RoofingTiles013A: 2.0, MetalPlates013: 3.2, Bricks084: 3.2 };
export function paintSet(set, S = 512) {
  const key = set + ':' + S;
  let r = CACHE.get(key);
  if (r) return r;
  const fn = P[set]; if (!fn) return null;
  const n = S * S, f = { v: new Float32Array(n), w: new Float32Array(n), h: new Float32Array(n), s: new Float32Array(n), c: new Float32Array(n) };
  fn(S, f);
  const color = new Uint8Array(n * 4); let mr = 0, mg = 0, mb = 0;
  for (let i = 0; i < n; i++) {
    const v = Math.max(0, f.v[i]), w = f.w[i], lr = Math.min(1, PAINT_BASE * v * (1 + 0.05 * w)), lg = Math.min(1, PAINT_BASE * v), lb = Math.min(1, PAINT_BASE * v * (1 - 0.07 * w));
    color[i * 4] = enc(lr); color[i * 4 + 1] = enc(lg); color[i * 4 + 2] = enc(lb); color[i * 4 + 3] = 255;
    mr += lr; mg += lg; mb += lb;
  }
  let normal = null; const N = S >> 1, k = NORM[set];
  if (k) { // height (2 x 2 box average) -> tangent-space normal, OpenGL convention (green = +v), wrap-around
    const hh = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) hh[y * N + x] = (f.h[(2 * y) * S + 2 * x] + f.h[(2 * y) * S + 2 * x + 1] + f.h[(2 * y + 1) * S + 2 * x] + f.h[(2 * y + 1) * S + 2 * x + 1]) * 0.25;
    normal = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const xl = (x + N - 1) % N, xr = (x + 1) % N, yd = (y + N - 1) % N, yu = (y + 1) % N;
      const dx = (hh[y * N + xr] - hh[y * N + xl]) * 0.5 * k * 6, dy = (hh[yu * N + x] - hh[yd * N + x]) * 0.5 * k * 6, il = 1 / Math.sqrt(dx * dx + dy * dy + 1), o = (y * N + x) * 4;
      normal[o] = Math.round((-dx * il * 0.5 + 0.5) * 255); normal[o + 1] = Math.round((-dy * il * 0.5 + 0.5) * 255); normal[o + 2] = Math.round((il * 0.5 + 0.5) * 255); normal[o + 3] = 255;
    }
  }
  r = { color, normal, S, N, mean: [Math.max(0.02, mr / n), Math.max(0.02, mg / n), Math.max(0.02, mb / n)] };
  CACHE.set(key, r);
  return r;
}
