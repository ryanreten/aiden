// Z1: Kickflip Kai on the UBC base: oversized hoodie (hood, pouch, strings), cargo pants, chunky skate shoes, backwards snapback, messy hair, board on the back.
// Garments are analytic smooth shells (ring lofts) skinned to the UBC bones; the body only supplies bone positions and, where a ring is wide enough, skin weights.
import { THREE } from './lib.mjs';
import { Part, loft, addMesh, M4, lin, shade, mix3, lerp, clamp, smooth, v3, superR, tube } from './common.mjs';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const { Vector3: V3 } = THREE;
const _rbc = new Map();
export const roundBox = (w, h, d, r) => { const k = [w, h, d, r].join(); let g = _rbc.get(k); if (!g) { g = r > 0.008 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d); _rbc.set(k, g); } return g; };
const U = v3(1, 0, 0), UP = v3(0, 1, 0), FR = v3(0, 0, 1);

export const KAI_PAL = [
  { name: 'orange', hood: 0xf26d24, hoodDark: 0xcf5817, trim: 0xffd1a8, pants: 0x6a7640, pantsDark: 0x525c2d, pocket: 0x778447, shoe: 0x2a9bb0, shoeAcc: 0xfff4de, sole: 0xfff7e6, cap: 0x28407a, capBrim: 0x1b2d5c, hair: 0x2a1812, board: 0x37c3cc, boardB: 0xffd04a, strap: 0x3a2a22, skin: 0xa86a40 },
  { name: 'mint', hood: 0x69d9ba, hoodDark: 0x45b99c, trim: 0xeafff7, pants: 0xece5d4, pantsDark: 0xcbc2ad, pocket: 0xf6f0e0, shoe: 0xfbfbfb, shoeAcc: 0x69d9ba, sole: 0xd9f5ec, cap: 0xffffff, capBrim: 0x69d9ba, hair: 0x2a1812, board: 0xff8aa8, boardB: 0xffffff, strap: 0x34494a, skin: 0xa86a40 },
];

// superellipse ring with separate front / back depth
export const ring = (c, u, v, rx, rzF, rzB, n, col, w, extra = {}) => { const seg = extra.seg; const r = new Float32Array(seg); for (let s = 0; s < seg; s++) { const th = (s / seg) * Math.PI * 2; r[s] = superR(rx, Math.sin(th) >= 0 ? rzF : rzB, n, th) * (extra.k ? extra.k(th) : 1); } return { c, u, v, r, col, w, dp: extra.dp }; };

export function buildKai(H, pal) {
  const { B, S, swap } = H, P = new Part('cloth'), L = new Part('L');
  const C = (h) => lin(h), hood = C(pal.hood), hoodD = C(pal.hoodDark), trim = C(pal.trim), pants = C(pal.pants), pantsD = C(pal.pantsDark), pocketC = C(pal.pocket);
  const W = (list) => S.blend(list);

  // ---------------------------------------------------------------- hoodie body (hem -> shoulders)
  const wTorso = (y, th) => {
    if (y < 0.95) { const k = 0.4 * smooth(0.95, 0.83, y) * (0.35 + Math.abs(Math.sin(th))), sd = Math.cos(th) >= 0 ? 'l' : 'r'; return W([['pelvis', 1 - k], [`thigh_${sd}`, k]]); }
    if (y < 1.12) return W([['pelvis', smooth(1.0, 0.92, y)], ['spine_01', 1]]);
    if (y < 1.28) return W([['spine_01', smooth(1.22, 1.12, y)], ['spine_02', 1], ['spine_03', smooth(1.20, 1.28, y)]]);
    return y < 1.5 ? W([['spine_03', 1], ['spine_02', smooth(1.36, 1.28, y) * 0.5]]) : W([['spine_03', 0.5], ['neck_01', 0.5]]);
  };
  {
    const seg = 28, rows = [ // y, rx, rzF, rzB
      [0.832, 0.205, 0.158, 0.150], [0.846, 0.222, 0.168, 0.158], [0.90, 0.228, 0.172, 0.162], [0.99, 0.219, 0.166, 0.158], [1.09, 0.208, 0.160, 0.152], [1.19, 0.205, 0.158, 0.150], [1.28, 0.214, 0.158, 0.150], [1.35, 0.222, 0.160, 0.150],
      [1.40, 0.200, 0.150, 0.140], [1.455, 0.150, 0.125, 0.12], [1.50, 0.108, 0.10, 0.10], [1.535, 0.092, 0.09, 0.09]];
    const rings = rows.map(([y, rx, f, b], i) => {
      const hem = y < 0.85, t = (y - 0.83) / 0.7, pouch = smooth(0.92, 1.0, y) * (1 - smooth(1.12, 1.22, y));
      return ring(v3(0, y, -0.012), U, FR, rx, f, b, 2.5, () => (hem ? hoodD : mix3(shade(hood, 0.93), hood, smooth(0, 0.35, t))), (th) => wTorso(y, th), { seg, k: (th) => 1 + 0.07 * pouch * Math.max(0, Math.sin(th)) ** 3 });
    });
    loft(P, rings, seg, { capEnd: true });
  }
  // ---------------------------------------------------------------- sleeves (left; mirrored)
  {
    const seg = 18, ys = [], cx = [0.10, 0.15, 0.20, 0.27, 0.34, 0.41, 0.48, 0.55, 0.62, 0.675, 0.70, 0.725, 0.742, 0.752];
    const rad = (x) => { // sleeve radius profile
      const pts = [[0.10, 0.118], [0.17, 0.108], [0.25, 0.097], [0.34, 0.090], [0.46, 0.088], [0.56, 0.086], [0.63, 0.082], [0.675, 0.074], [0.70, 0.066], [0.74, 0.060], [0.752, 0.058]];
      for (let i = 0; i < pts.length - 1; i++) if (x <= pts[i + 1][0]) return lerp(pts[i][1], pts[i + 1][1], (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]));
      return pts[pts.length - 1][1];
    };
    const wArm = (x) => {
      if (x < 0.20) { const a = smooth(0.10, 0.22, x); return W([['spine_03', 0.45 * (1 - a)], ['clavicle_l', 0.3 * (1 - a)], ['upperarm_l', 0.25 + 0.75 * a]]); }
      if (x < 0.40) return W([['upperarm_l', 1]]);
      if (x < 0.53) { const a = smooth(0.40, 0.53, x); return W([['upperarm_l', 1 - a], ['lowerarm_l', a]]); }
      if (x < 0.70) return W([['lowerarm_l', 1]]);
      const a = smooth(0.70, 0.75, x); return W([['lowerarm_l', 1 - 0.5 * a], ['hand_l', 0.5 * a]]);
    };
    const rings = cx.map((x) => {
      const fold = 1 + 0.045 * Math.sin(x * 105) * smooth(0.42, 0.56, x) * (1 - smooth(0.67, 0.70, x)), cuff = x > 0.70;
      return ring(v3(x, 1.455, -0.068), UP, FR, rad(x) * fold, rad(x) * fold * 0.96, rad(x) * fold * 0.96, 2, () => (cuff ? hoodD : mix3(shade(hood, 0.92), hood, smooth(0.1, 0.4, x))), () => wArm(x), { seg, k: (th) => 1 });
    });
    loft(L, rings, seg, { capStart: true, capEnd: true });
  }
  // ---------------------------------------------------------------- cargo pants: legs (left; mirrored) + a pelvis block under the hem
  const wLeg = (y, sd) => {
    if (y > 0.94) return W([['pelvis', smooth(0.94, 1.02, y)], [`thigh_${sd}`, 1 - 0.0]]);
    if (y > 0.62) return W([[`thigh_${sd}`, 1]]);
    if (y > 0.46) { const a = smooth(0.62, 0.46, y); return W([[`thigh_${sd}`, 1 - a], [`calf_${sd}`, a]]); }
    if (y > 0.19) return W([[`calf_${sd}`, 1]]);
    const a = smooth(0.19, 0.08, y); return W([[`calf_${sd}`, 1 - a], [`foot_${sd}`, a]]);
  };
  {
    const seg = 18, rows = [[1.0, 0.122], [0.90, 0.121], [0.78, 0.114], [0.66, 0.107], [0.55, 0.101], [0.44, 0.097], [0.34, 0.095], [0.24, 0.095], [0.16, 0.100], [0.11, 0.108], [0.085, 0.108]];
    const rings = rows.map(([y, r]) => ring(v3(0.114, y, -0.034), U, FR, r, r * 0.97, r * 0.96, 2, () => (y < 0.16 ? pantsD : mix3(pants, shade(pants, 0.9), smooth(0.8, 0.2, y) * 0.8)), () => wLeg(y, 'l'), { seg, k: (th) => 1 + 0.012 * Math.sin(y * 85) * smooth(0.40, 0.15, y) }));
    loft(L, rings, seg, { capStart: true });
    // hem cuff rib (rolled), above the shoe
    const cuffRows = [[0.135, 0.112], [0.118, 0.118], [0.100, 0.118], [0.090, 0.111]];
    loft(L, cuffRows.map(([y, r]) => ring(v3(0.114, y, -0.034), U, FR, r, r, r, 2, () => pantsD, () => wLeg(y, 'l'), { seg })), seg, {});
    // cargo pocket on the outer thigh
    const pk = new THREE.BoxGeometry(0.05, 0.14, 0.12, 2, 2, 2);
    addMesh(L, roundBox(0.046, 0.13, 0.11, 0.014), M4([0.114 + 0.1185, 0.66, -0.026]), pocketC, (p) => wLeg(p.y, 'l'));
    addMesh(L, roundBox(0.05, 0.042, 0.116, 0.012), M4([0.114 + 0.1215, 0.715, -0.026]), shade(pocketC, 0.88), (p) => wLeg(p.y, 'l')); // flap
    addMesh(L, roundBox(0.012, 0.02, 0.02, 0.004), M4([0.114 + 0.1475, 0.695, -0.026]), trim, (p) => wLeg(p.y, 'l')); // button
  }
  loft(P, [1.045, 1.0, 0.93, 0.87, 0.84].map((y, i) => ring(v3(0, y, -0.012), U, FR, 0.198, 0.152, 0.146, 2.5, () => pants, (th) => wTorso(Math.min(y, 0.99), th), { seg: 24 })), 24, { capStart: true });
  // ---------------------------------------------------------------- skate shoes (left; mirrored): sole slab + upper + toe cap + laces strip
  {
    const seg = 16, sh = C(pal.shoe), acc = C(pal.shoeAcc), sole = C(pal.sole);
    const nearFoot = (p) => S.nearest(p, ['foot', 'calf'], 0.25);
    const zs = [-0.168, -0.15, -0.10, -0.03, 0.04, 0.10, 0.155, 0.185, 0.196];
    const half = (z) => { const k = (z + 0.168) / 0.364; return 0.034 + 0.034 * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.75) ** 0.6; };
    // sole
    const soleRings = zs.map((z) => { const w = half(z) * (z > 0.15 ? 0.85 : 1) + 0.006, c = v3(0.114, 0.0125, z); const r = new Float32Array(seg); for (let s = 0; s < seg; s++) { const th = (s / seg) * Math.PI * 2; r[s] = superR(w, 0.0205, 3.0, th); } return { c, u: U, v: UP, r, col: () => sole, w: (th, p) => nearFoot(p) }; });
    loft(L, soleRings, seg, { capStart: true, capEnd: true, flip: true });
    // upper
    const ups = [[-0.150, 0.046, 0.046], [-0.12, 0.070, 0.062], [-0.06, 0.092, 0.062], [0.0, 0.092, 0.060], [0.06, 0.076, 0.060], [0.11, 0.062, 0.056], [0.16, 0.050, 0.046], [0.19, 0.040, 0.030]];
    const upRings = ups.map(([z, yc, hw]) => { const hh = z < -0.03 ? 0.060 + 0.025 * smooth(-0.03, -0.12, z) : 0.046 + 0.026 * smooth(0.12, -0.03, z); const r = new Float32Array(seg); for (let s = 0; s < seg; s++) { const th = (s / seg) * Math.PI * 2; r[s] = superR(hw * 1.28, hh * (Math.sin(th) < 0 ? 0.45 : 1.0), 2.4, th); } const cap = z > 0.07; return { c: v3(0.114, yc + 0.018, z), u: U, v: UP, r, col: (th) => (cap && Math.sin(th) < 0.5 ? mix3(sh, acc, 0.0) : Math.sin(th) < -0.2 ? shade(sh, 0.9) : sh), w: (th, p) => nearFoot(p) }; });
    loft(L, upRings, seg, { capStart: true, capEnd: true, flip: true });
    // toe cap stripe + heel tab (accent colour)
    addMesh(L, roundBox(0.092, 0.012, 0.05, 0.005), M4([0.114, 0.0605, 0.123], [0.38, 0, 0]), acc, nearFoot);
    addMesh(L, roundBox(0.03, 0.05, 0.016, 0.006), M4([0.114, 0.082, -0.158], [-0.1, 0, 0]), acc, nearFoot);
  }
  P.append(L); P.append(L.mirrored(swap));
  // ---------------------------------------------------------------- hood bunched behind the neck + collar + drawstrings + pouch
  {
    const seg = 20, nb = (p) => W([['spine_03', 0.75], ['neck_01', 0.25]]);
    // rolled collar ring around the neck opening
    const collar = []; const pts = [];
    for (let i = 0; i <= 28; i++) { const a = (i / 28) * Math.PI * 2; const front = Math.sin(a) > 0 ? 1 : 0; pts.push(v3(Math.cos(a) * 0.098, 1.548 + 0.020 * Math.max(0, -Math.sin(a)) - 0.012 * Math.max(0, Math.sin(a)), -0.040 + Math.sin(a) * 0.098)); }
    tube(P, pts.slice(0, 28), 0.027, 7, hood, nb, { capStart: false, capEnd: false });
    // the hood sack: a flattened bag hanging down the back between the shoulder blades
    const sack = [0, 1, 2, 3, 4, 5, 6].map((i) => { const t = i / 6, y = 1.585 - t * 0.31; return ring(v3(0, y, -0.128 - 0.03 * Math.sin(t * Math.PI)), U, FR, 0.125 * (1 - 0.5 * t * t) + 0.012, 0.07 * Math.sin(Math.min(1, 0.3 + t * 1.1) * Math.PI * 0.62) + 0.014, 0.07 * Math.sin(Math.min(1, 0.3 + t * 1.1) * Math.PI * 0.62) + 0.014, 2, () => mix3(hoodD, shade(hood, 0.9), t * 0.6), () => nb(), { seg }); });
    loft(P, sack, seg, { capStart: false, capEnd: true });
    // kangaroo pouch
    addMesh(P, roundBox(0.25, 0.115, 0.05, 0.03), M4([0, 0.99, 0.175], [-0.0, 0, 0]), mix3(hoodD, hood, 0.45), (p) => W([['spine_01', 0.7], ['pelvis', 0.3]]));
    for (const sx of [-1, 1]) addMesh(P, roundBox(0.012, 0.085, 0.056, 0.005), M4([sx * 0.095, 0.995, 0.178], [0, 0, sx * 0.4]), hoodD, () => W([['spine_01', 0.7], ['pelvis', 0.3]]));
    // drawstrings with toggles
    for (const sx of [-1, 1]) { const pts2 = [v3(sx * 0.045, 1.50, 0.098), v3(sx * 0.052, 1.43, 0.150), v3(sx * 0.055, 1.35, 0.172), v3(sx * 0.058, 1.30, 0.178)]; tube(P, pts2, 0.0075, 6, trim, () => W([['spine_03', 1]]), { capStart: true, capEnd: true }); addMesh(P, roundBox(0.016, 0.026, 0.016, 0.006), M4([sx * 0.058, 1.285, 0.178]), trim, () => W([['spine_03', 1]])); }
  }
  // ---------------------------------------------------------------- snapback cap (worn backwards) + hair
  {
    const hw = (list) => S.rigid('Head');
    const cap = C(pal.cap), brim = C(pal.capBrim), hair = C(pal.hair), seg = 24, t = 0.22, d = v3(0, Math.cos(t), -Math.sin(t)), vv = v3(0, Math.sin(t), Math.cos(t)), c0 = v3(0, 1.705, -0.004);
    const hs = [0.022, 0.034, 0.048, 0.064, 0.080, 0.095, 0.106, 0.1135, 0.1165];
    const domeRing = (h, k = 1, col = cap, extra = 0) => { const f = Math.sqrt(Math.max(0, 1 - (h / 0.1165) ** 2)); return ring(c0.clone().addScaledVector(d, h), U, vv, (0.1 * f + 0.002) * k + extra, (0.115 * f + 0.002) * k + extra, (0.112 * f + 0.002) * k + extra, 2, () => col, () => hw(), { seg }); };
    loft(P, hs.map((h) => domeRing(h, 1.0)), seg, { capEnd: true });
    // underside lining ring (so the open rim is not see-through)
    loft(P, [domeRing(0.022, 1.0), domeRing(0.028, 0.93, shade(cap, 0.6))], seg, {});
    // brim at the back (flat, curved), button on top, front strap
    const brimPts = [], bs = 14, rs = 6;
    const bp = (u2, r2, up) => { const a = Math.PI + (u2 - 0.5) * 2.3, rr = 0.108 + r2 * 0.095 * Math.pow(Math.cos((u2 - 0.5) * 2.3 * 0.62), 0.9); const x = Math.sin(a) * rr, z = Math.cos(a) * rr * 1.04 - 0.004; const sag = 0.02 * r2 * r2 + 0.01 * Math.abs(u2 - 0.5) * r2; return [x, 1.700 - sag + up - 0.012 * Math.cos((u2 - 0.5) * 3.0) , z + 0.0]; };
    const top = new Part('b'), bot = new Part('b'); const gi = (i, j) => i * (rs + 1) + j;
    for (const [pp, up, col] of [[top, 0.0045, brim], [bot, -0.0045, shade(brim, 0.75)]]) {
      for (let i = 0; i <= bs; i++) for (let j = 0; j <= rs; j++) { const q = bp(i / bs, j / rs, up); pp.vert(q, col, [0.02, 0.02], S.rigid('Head')); }
      for (let i = 0; i < bs; i++) for (let j = 0; j < rs; j++) { const a = gi(i, j), b = gi(i + 1, j), c = gi(i, j + 1), e = gi(i + 1, j + 1); if (pp === top) { pp.tri(a, c, b); pp.tri(b, c, e); } else { pp.tri(a, b, c); pp.tri(b, e, c); } }
    }
    P.append(top); P.append(bot);
    // brim edge strip
    { const e = new Part('e'); for (let i = 0; i <= bs; i++) { const a = bp(i / bs, 1, 0.0045), b = bp(i / bs, 1, -0.0045); e.vert(a, brim, [0.02, 0.02], S.rigid('Head')); e.vert(b, brim, [0.02, 0.02], S.rigid('Head')); } for (let i = 0; i < bs; i++) { const a = i * 2; e.tri(a, a + 1, a + 2); e.tri(a + 1, a + 3, a + 2); } P.append(e); }
    addMesh(P, new THREE.SphereGeometry(0.014, 10, 8), M4([0, 1.705 + 0.1155 * Math.cos(t) + 0.004, -0.004 - 0.1155 * Math.sin(t)]), brim, hw);
    // hair shell under the cap: sides + nape (front fades into the head so the face stays clear)
    const hairRings = [-0.060, -0.040, -0.022, -0.008].map((h, i) => ring(c0.clone().addScaledVector(d, h), U, vv, 0.099 + 0.003 * i, 0.108, 0.114 + 0.002 * i, 2, () => hair, () => hw(), { seg: 20, k: (th) => 1 - 0.34 * smooth(-0.1, 0.55, Math.sin(th)) }));
    loft(P, hairRings, 20, { capStart: true });
    // locks: nape + sideburns + fringe (tapered tubes, skinned to the head)
    const lock = (p0, p1, p2, r0, r1, col = hair) => tube(P, [p0, new V3().lerpVectors(p0, p1, 0.5).add(p2.clone().multiplyScalar(0.01)), p1], (tt) => lerp(r0, r1, tt), 6, col, () => S.rigid('Head'), { capStart: false, capEnd: true });
    const nape = [-1.1, -0.65, -0.2, 0.25, 0.7, 1.15];
    nape.forEach((a, i) => { const x = Math.sin(a) * 0.085, z = -0.092 * Math.cos(a * 0.6); lock(v3(x, 1.676, z - 0.002), v3(x * 1.08, 1.610 - 0.012 * (i % 2), z - 0.026), v3(0, 0, -1), 0.022, 0.009); });
    for (const sx of [-1, 1]) { lock(v3(sx * 0.080, 1.710, 0.010), v3(sx * 0.088, 1.664, 0.026), v3(sx, 0, 0), 0.016, 0.0075); }
    [[-0.06, 0], [-0.03, 1], [0.0, 0], [0.028, 1], [0.056, 0], [0.078, 1]].forEach(([x, i]) => lock(v3(x, 1.768, 0.066), v3(x * 1.06 + 0.004, 1.738 - 0.007 * (i % 2), 0.106), v3(0, 0.3, 1), 0.0125, 0.0045));
  }
  // ---------------------------------------------------------------- skateboard strapped to the back
  {
    const deck = C(pal.board), under = C(pal.boardB), grip = [0.12, 0.12, 0.14], bw = (p) => W([['spine_02', 0.5], ['spine_03', 0.5]]);
    const ang = 1.12, ax = v3(Math.cos(ang), Math.sin(ang), 0), c0 = v3(-0.03, 1.22, -0.205), nrm = v3(0, 0, -1);
    const rings2 = []; const n = 14, len = 0.40;
    for (let i = 0; i <= n; i++) { const t = (i / n) * 2 - 1, c = c0.clone().addScaledVector(ax, t * len); const lift = 0.045 * smooth(0.55, 1.0, Math.abs(t)) ** 1.6; c.addScaledVector(nrm, -lift * 0.0 - 0); c.z += lift; const wd = 0.098 * Math.sqrt(1 - 0.0 * t * t) * (1 - 0.45 * smooth(0.88, 1.0, Math.abs(t))); const r = new Float32Array(12); const u2 = v3(-Math.sin(ang), Math.cos(ang), 0); for (let s = 0; s < 12; s++) { const th = (s / 12) * Math.PI * 2; r[s] = superR(wd, 0.0105, 3.2, th); } rings2.push({ c, u: u2, v: nrm.clone(), r, col: (th) => (Math.sin(th) > 0 ? under : deck), w: () => bw() }); }
    loft(P, rings2, 12, { capStart: true, capEnd: true });
    // trucks + wheels
    for (const t of [-0.30, 0.30]) { const c = c0.clone().addScaledVector(ax, t * 1.0); c.z += 0.0; const tr = M4([c.x, c.y, c.z - 0.032], [0, 0, ang - Math.PI / 2]); addMesh(P, roundBox(0.11, 0.024, 0.03, 0.008), tr, [0.78, 0.8, 0.84], bw); for (const sx of [-1, 1]) { const w = c.clone().addScaledVector(v3(-Math.sin(ang), Math.cos(ang), 0), sx * 0.062); addMesh(P, new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), M4([w.x, w.y, w.z - 0.044], [Math.PI / 2, 0, 0]), under, bw); } }
    // chest strap across the torso
    const sp = [v3(-0.14, 1.47, -0.075), v3(-0.17, 1.46, 0.0), v3(-0.125, 1.38, 0.150), v3(-0.02, 1.26, 0.186), v3(0.10, 1.14, 0.192), v3(0.20, 1.04, 0.14), v3(0.225, 1.00, 0.02)];
    tube(P, sp, 0.0105, 6, C(pal.strap), () => W([['spine_03', 0.6], ['spine_02', 0.4]]), { squash: 0.55 });
  }
  return { P };
}
