// Z1: Captain Confetti on the UBC base: long coat with swinging skirt panels (gold trim, confetti lining), cream jabot + shirt, belts + baldric, tall boots, tricorn with a feather, beard + curled moustache, short hair
import { THREE } from './lib.mjs';
import { Part, loft, addMesh, M4, lin, shade, mix3, lerp, clamp, smooth, v3, superR, tube } from './common.mjs';
import { ring, roundBox } from './kai.mjs';
const { Vector3: V3 } = THREE;
const U = v3(1, 0, 0), UP = v3(0, 1, 0), FR = v3(0, 0, 1);

export const CAP_PAL = [
  { name: 'burgundy', coat: 0xa81f33, coatDark: 0x82172a, trim: 0xf3c34d, lining: 0xfff1d6, dots: [0xff6fa3, 0x3fc6c9, 0xffd34d, 0x8f6bff], shirt: 0xfff6e6, pants: 0x2d2a38, boot: 0x5a331f, bootCuff: 0x7a4a2b, sole: 0x2a1a12, belt: 0x6b4226, hat: 0x1d1b24, feather: [0x2ec4c9, 0xffd34d, 0xff6fa3], hair: 0x1f130f, skin: 0xa86a40 },
  { name: 'midnight', coat: 0x1c2d78, coatDark: 0x14205a, trim: 0xd6dcec, lining: 0xe9efff, dots: [0xffd34d, 0x8fd0ff, 0xff8fb8, 0xbda6ff], shirt: 0xf4f6ff, pants: 0x1a1a26, boot: 0x2f3550, bootCuff: 0x4a5275, sole: 0x151820, belt: 0x3a3f5c, hat: 0x12141f, feather: [0x8fd0ff, 0xd6dcec, 0xffd34d], hair: 0x1f130f, skin: 0xa86a40 },
];

// a (u, v) surface patch: rows = [{ v, col }] (equal consecutive v = a hard colour edge), pos(u, v) -> [x, y, z]
function patch(part, nu, rows, pos, wfn, colFn, flip = false) {
  const base = part.n, nr = rows.length;
  for (let r = 0; r < nr; r++) for (let i = 0; i <= nu; i++) { const u = i / nu, p = pos(u, rows[r].v); part.vert(p, colFn ? colFn(u, rows[r]) : rows[r].col, [0.02, 0.02], wfn(p, u, rows[r].v)); }
  for (let r = 0; r < nr - 1; r++) { if (rows[r].v === rows[r + 1].v) continue; for (let i = 0; i < nu; i++) { const a = base + r * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (flip) { part.tri(a, b, c); part.tri(b, d, c); } else { part.tri(a, c, b); part.tri(b, c, d); } } }
  return base;
}
const orient = (n) => { const m = new THREE.Matrix4(); const z = n.clone().normalize(), x = new V3().crossVectors(Math.abs(z.y) > 0.9 ? new V3(1, 0, 0) : new V3(0, 1, 0), z).normalize(), y = new V3().crossVectors(z, x); return m.makeBasis(x, y, z); };

export function buildCaptain(H, pal) {
  const { B, S, swap } = H, P = new Part('cloth'), L = new Part('L');
  const C = (h) => lin(h), coat = C(pal.coat), coatD = C(pal.coatDark), trim = C(pal.trim), lining = C(pal.lining), shirt = C(pal.shirt), pants = C(pal.pants), boot = C(pal.boot), bootCuff = C(pal.bootCuff), sole = C(pal.sole), belt = C(pal.belt), hat = C(pal.hat), hair = C(pal.hair);
  const W = (list) => S.blend(list), HEAD = () => S.rigid('Head');
  const wTorso = (y, th) => {
    if (y < 1.12) return W([['pelvis', smooth(1.02, 0.95, y)], ['spine_01', 1]]);
    if (y < 1.28) return W([['spine_01', smooth(1.22, 1.12, y)], ['spine_02', 1], ['spine_03', smooth(1.20, 1.28, y)]]);
    return y < 1.5 ? W([['spine_03', 1], ['spine_02', smooth(1.36, 1.28, y) * 0.5]]) : W([['spine_03', 0.5], ['neck_01', 0.5]]);
  };
  const wLeg = (y, sd) => {
    if (y > 0.94) return W([['pelvis', smooth(0.94, 1.02, y)], [`thigh_${sd}`, 1]]);
    if (y > 0.62) return W([[`thigh_${sd}`, 1]]);
    if (y > 0.46) { const a = smooth(0.62, 0.46, y); return W([[`thigh_${sd}`, 1 - a], [`calf_${sd}`, a]]); }
    if (y > 0.19) return W([[`calf_${sd}`, 1]]);
    const a = smooth(0.19, 0.08, y); return W([[`calf_${sd}`, 1 - a], [`foot_${sd}`, a]]);
  };
  // ---------------------------------------------------------------- coat body
  {
    const seg = 28, rows = [[1.0, 0.184, 0.140, 0.134], [1.08, 0.176, 0.132, 0.127], [1.17, 0.172, 0.130, 0.125], [1.26, 0.182, 0.134, 0.129], [1.34, 0.202, 0.141, 0.133], [1.40, 0.19, 0.134, 0.128], [1.455, 0.14, 0.115, 0.11], [1.50, 0.10, 0.095, 0.095], [1.535, 0.086, 0.086, 0.086]];
    loft(P, rows.map(([y, rx, f, b]) => ring(v3(0, y, -0.012), U, FR, rx, f, b, 2.5, () => (y > 1.38 ? mix3(coat, shade(coat, 1.05), 0.5) : coat), (th) => wTorso(y, th), { seg })), seg, { capEnd: true });
  }
  // ---------------------------------------------------------------- skirt panels (left built, mirrored): swing with the legs
  {
    const nu = 14, th0 = -1.50, th1 = 1.42, rowsO = [{ v: 0, col: coat }, { v: 0.25, col: coat }, { v: 0.5, col: shade(coat, 0.96) }, { v: 0.75, col: shade(coat, 0.93) }, { v: 0.915, col: shade(coat, 0.9) }, { v: 0.915, col: trim }, { v: 1.0, col: trim }];
    const skirtPos = (inset) => (u, v) => {
      const th = lerp(th0, th1, u), vv = Math.pow(v, 1.15), rx = lerp(0.202, 0.30, vv) - inset, rz = (Math.sin(th) > 0 ? lerp(0.140, 0.24, vv) : lerp(0.134, 0.235, vv)) - inset;
      const r = superR(rx, rz, 2.6, th), wave = 0.022 * Math.sin(th * 3.0 + 0.6) * smooth(0.55, 1, v);
      return [Math.cos(th) * r, lerp(1.0, 0.535, v) + wave * v, -0.012 + Math.sin(th) * r];
    };
    const wS = (p) => { const k = smooth(1.0, 0.56, p.y ?? p[1]) * 0.62, sd = (p.x ?? p[0]) >= 0 ? 'l' : 'r'; return W([['pelvis', 1 - k], [`thigh_${sd}`, k]]); };
    const wf = (p) => wS({ x: p[0], y: p[1] });
    patch(L, nu, rowsO, skirtPos(0), wf, null, false);
    patch(L, nu, rowsO.map((r) => ({ v: r.v, col: r.v >= 0.915 ? shade(trim, 0.9) : lining })), skirtPos(0.007), wf, null, true);
    // hem + front-edge trim strips (outer edge to inner edge)
    for (const u of [0, 1]) { const rs = [0, 0.25, 0.5, 0.75, 1.0]; const b0 = L.n; rs.forEach((v) => { L.vert(skirtPos(0)(u, v), trim, [0.02, 0.02], wf(skirtPos(0)(u, v))); L.vert(skirtPos(0.007)(u, v), trim, [0.02, 0.02], wf(skirtPos(0.007)(u, v))); }); for (let i = 0; i < rs.length - 1; i++) { const a = b0 + i * 2; L.tri(a, a + 2, a + 1); L.tri(a + 1, a + 2, a + 3); } }
    // confetti dots on the lining (faces inward)
    const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    for (let i = 0; i < 9; i++) { const u = 0.08 + rnd() * 0.84, v = 0.25 + rnd() * 0.6, p = skirtPos(0.0105)(u, v), pn = skirtPos(0.0105)(u + 0.01, v), pv = skirtPos(0.0105)(u, v + 0.01), nrm = new V3().crossVectors(new V3(...pn).sub(new V3(...p)), new V3(...pv).sub(new V3(...p))).normalize(); if (nrm.x * p[0] + nrm.z * (p[2] + 0.012) > 0) nrm.negate(); const m = orient(nrm).setPosition(p[0], p[1], p[2]); addMesh(L, new THREE.BoxGeometry(0.018 + rnd() * 0.008, 0.018 + rnd() * 0.008, 0.0035), m, C(pal.dots[i % 4]), () => wf(p)); }
  }
  // ---------------------------------------------------------------- sleeves with turned-back cuffs + ruffles
  {
    const seg = 18, wArm = (x) => {
      if (x < 0.20) { const a = smooth(0.10, 0.22, x); return W([['spine_03', 0.45 * (1 - a)], ['clavicle_l', 0.3 * (1 - a)], ['upperarm_l', 0.25 + 0.75 * a]]); }
      if (x < 0.40) return W([['upperarm_l', 1]]);
      if (x < 0.53) { const a = smooth(0.40, 0.53, x); return W([['upperarm_l', 1 - a], ['lowerarm_l', a]]); }
      if (x < 0.70) return W([['lowerarm_l', 1]]);
      const a = smooth(0.70, 0.75, x); return W([['lowerarm_l', 1 - 0.5 * a], ['hand_l', 0.5 * a]]);
    };
    const prof = [[0.10, 0.098], [0.17, 0.088], [0.25, 0.077], [0.34, 0.070], [0.46, 0.067], [0.56, 0.063], [0.60, 0.060]];
    const rad = (x) => { for (let i = 0; i < prof.length - 1; i++) if (x <= prof[i + 1][0]) return lerp(prof[i][1], prof[i + 1][1], (x - prof[i][0]) / (prof[i + 1][0] - prof[i][0])); return 0.06; };
    const xs = [0.10, 0.15, 0.20, 0.27, 0.34, 0.41, 0.48, 0.55, 0.60];
    loft(L, xs.map((x) => ring(v3(x, 1.455, -0.068), UP, FR, rad(x), rad(x) * 0.96, rad(x) * 0.96, 2, () => coat, () => wArm(x), { seg })), seg, { capStart: true });
    const cuff = [[0.598, 0.084, trim], [0.612, 0.088, trim], [0.612, 0.088, lining], [0.66, 0.090, lining], [0.675, 0.09, lining], [0.675, 0.09, trim], [0.69, 0.086, trim]];
    loft(L, cuff.map(([x, r, c]) => ring(v3(x, 1.455, -0.068), UP, FR, r, r, r, 2, () => c, () => wArm(x), { seg })), seg, {});
    // confetti dots round the cuff
    const rnd = (() => { let s = 21; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    for (let i = 0; i < 5; i++) { const th = rnd() * Math.PI * 2, x = 0.62 + rnd() * 0.04, r = 0.0915, p = [x, 1.455 + Math.cos(th) * r, -0.068 + Math.sin(th) * r * 0.96], nrm = new V3(0, Math.cos(th), Math.sin(th)); addMesh(L, new THREE.BoxGeometry(0.014, 0.014, 0.0035), orient(nrm).setPosition(p[0], p[1], p[2]), C(pal.dots[i % 4]), () => wArm(x)); }
    loft(L, [[0.688, 0.054, 0], [0.70, 0.066, 0.1], [0.716, 0.062, 0.2], [0.73, 0.056, 0.3], [0.745, 0.050, 0.4]].map(([x, r, ph]) => ring(v3(x, 1.455, -0.068), UP, FR, r, r, r, 2, () => shirt, () => wArm(x), { seg: 20, k: (th) => 1 + 0.11 * Math.sin(th * 10 + ph * 20) })), 20, { capEnd: true });
  }
  // ---------------------------------------------------------------- breeches + tall boots (left, mirrored)
  {
    const seg = 18, legRows = [[1.0, 0.074], [0.9, 0.073], [0.78, 0.073], [0.66, 0.074], [0.52, 0.078]];
    loft(L, legRows.map(([y, r]) => ring(v3(0.114, y, -0.034), U, FR, r, r * 0.97, r * 0.96, 2, () => pants, () => wLeg(y, 'l'), { seg })), seg, { capStart: true });
    const bootRows = [[0.585, 0.095, bootCuff], [0.56, 0.108, bootCuff], [0.52, 0.104, bootCuff], [0.517, 0.088, boot], [0.44, 0.080, boot], [0.34, 0.074, boot], [0.22, 0.073, boot], [0.14, 0.080, boot], [0.095, 0.088, boot]];
    loft(L, bootRows.map(([y, r, c]) => ring(v3(0.114, y, -0.036), U, FR, r, r * 0.97, r * 0.95, 2, () => c, () => wLeg(y, 'l'), { seg })), seg, {});
    const nearFoot = (p) => S.nearest(p, ['foot', 'calf'], 0.25), seg2 = 16, zs = [-0.168, -0.15, -0.10, -0.03, 0.04, 0.10, 0.155, 0.185, 0.196];
    const half = (z) => { const k = (z + 0.168) / 0.364; return 0.034 + 0.034 * Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.75) ** 0.6; };
    loft(L, zs.map((z) => { const w = half(z) * (z > 0.15 ? 0.85 : 1) + 0.006, r = new Float32Array(seg2); for (let s = 0; s < seg2; s++) r[s] = superR(w, 0.0205, 3.0, (s / seg2) * Math.PI * 2); return { c: v3(0.114, 0.0125, z), u: U, v: UP, r, col: () => sole, w: (th, p) => nearFoot(p) }; }), seg2, { capStart: true, capEnd: true, flip: true });
    const ups = [[-0.150, 0.046, 0.046], [-0.12, 0.070, 0.062], [-0.06, 0.092, 0.062], [0.0, 0.092, 0.060], [0.06, 0.076, 0.060], [0.11, 0.062, 0.056], [0.16, 0.050, 0.046], [0.19, 0.040, 0.030]];
    loft(L, ups.map(([z, yc, hw]) => { const hh = z < -0.03 ? 0.060 + 0.025 * smooth(-0.03, -0.12, z) : 0.046 + 0.026 * smooth(0.12, -0.03, z), r = new Float32Array(seg2); for (let s = 0; s < seg2; s++) { const th = (s / seg2) * Math.PI * 2; r[s] = superR(hw * 1.28, hh * (Math.sin(th) < 0 ? 0.45 : 1.0), 2.4, th); } return { c: v3(0.114, yc + 0.018, z), u: U, v: UP, r, col: () => (z > 0.1 ? shade(boot, 1.25) : boot), w: (th, p) => nearFoot(p) }; }), seg2, { capStart: true, capEnd: true, flip: true });
    addMesh(L, roundBox(0.082, 0.03, 0.05, 0.005), M4([0.114, 0.012, -0.12]), sole, nearFoot); // heel block
    addMesh(L, roundBox(0.03, 0.012, 0.03, 0.004), M4([0.114 + 0.086, 0.30, 0.0]), C(pal.trim), (p) => wLeg(p.y, 'l')); // little gold buckle
  }
  P.append(L); P.append(L.mirrored(swap));
  // ---------------------------------------------------------------- belts, buttons, lapels, shirt + jabot, collar
  {
    loft(P, [[0.985, brownAdj(belt, 0.8)], [0.99, belt], [1.045, belt], [1.05, brownAdj(belt, 0.8)]].map(([y, c]) => ring(v3(0, y, -0.012), U, FR, 0.192, 0.147, 0.141, 2.5, () => c, (th) => wTorso(y, th), { seg: 28 })), 28, { capStart: false });
    addMesh(P, roundBox(0.05, 0.048, 0.014, 0.005), M4([0, 1.018, 0.158]), trim, () => W([['pelvis', 0.5], ['spine_01', 0.5]]));
    addMesh(P, roundBox(0.03, 0.03, 0.016, 0.004), M4([0, 1.018, 0.161]), brownAdj(belt, 0.7), () => W([['pelvis', 0.5], ['spine_01', 0.5]]));
    for (let i = 0; i < 3; i++) addMesh(P, new THREE.SphereGeometry(0.0105, 6, 4), M4([0, 1.09 + i * 0.062, 0.1465]), trim, () => W([['spine_01', 0.6], ['spine_02', 0.4]]));
    const ws = () => W([['spine_02', 0.5], ['spine_03', 0.5]]);
    addMesh(P, roundBox(0.075, 0.2, 0.012, 0.006), M4([0.062, 1.325, 0.128], [0, 0, -0.30]), coatD, ws);
    addMesh(P, roundBox(0.075, 0.2, 0.012, 0.006), M4([-0.062, 1.325, 0.128], [0, 0, 0.30]), coatD, ws);
    addMesh(P, roundBox(0.01, 0.2, 0.014, 0.004), M4([0.094, 1.327, 0.131], [0, 0, -0.30]), trim, ws);
    addMesh(P, roundBox(0.01, 0.2, 0.014, 0.004), M4([-0.094, 1.327, 0.131], [0, 0, 0.30]), trim, ws);
    addMesh(P, roundBox(0.085, 0.2, 0.02, 0.008), M4([0, 1.31, 0.121]), shirt, ws);
    [[1.40, 0.034], [1.355, 0.031], [1.31, 0.029], [1.27, 0.026]].forEach(([y, r], i) => addMesh(P, new THREE.SphereGeometry(r, 9, 6), M4([i % 2 ? 0.006 : -0.006, y, 0.142], [0, 0, i * 0.4], [1.35, 0.55, 0.8]), shirt, ws));
    // standing collar + piping
    const ring2 = (R, y, dz) => { const pts = []; for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; pts.push(v3(Math.cos(a) * R, y + 0.012 * Math.max(0, -Math.sin(a)), -0.04 + Math.sin(a) * R + dz)); } return pts; };
    tube(P, ring2(0.094, 1.545, 0), 0.022, 7, coat, () => W([['spine_03', 0.7], ['neck_01', 0.3]]), { capStart: false, capEnd: false });
    tube(P, ring2(0.094, 1.572, 0), 0.0085, 5, trim, () => W([['spine_03', 0.5], ['neck_01', 0.5]]), { capStart: false, capEnd: false });
    // baldric + pouch
    tube(P, [v3(0.14, 1.47, -0.075), v3(0.16, 1.46, 0.0), v3(0.115, 1.38, 0.118), v3(0.02, 1.26, 0.168), v3(-0.10, 1.14, 0.178), v3(-0.19, 1.04, 0.12), v3(-0.21, 1.00, 0.02)], 0.011, 6, belt, ws, { squash: 0.55 });
    addMesh(P, roundBox(0.03, 0.03, 0.012, 0.004), M4([0.045, 1.225, 0.18]), trim, ws);
    addMesh(P, roundBox(0.085, 0.075, 0.045, 0.012), M4([-0.205, 0.97, 0.03]), belt, () => W([['pelvis', 0.7], ['thigh_r', 0.3]]));
  }
  // ---------------------------------------------------------------- hair, beard, moustache
  {
    const seg = 20, t = 0.12, d = v3(0, Math.cos(t), -Math.sin(t)), vv = v3(0, Math.sin(t), Math.cos(t)), c0 = v3(0, 1.705, -0.004);
    loft(P, [-0.040, -0.024, -0.008, 0.014, 0.038, 0.062, 0.084, 0.10].map((h, i) => ring(c0.clone().addScaledVector(d, h), U, vv, 0.0985 * Math.sqrt(Math.max(0.05, 1 - (h / 0.112) ** 2)) + 0.004 * (i < 3), 0.108 * Math.sqrt(Math.max(0.05, 1 - (h / 0.112) ** 2)) + 0.004, 0.113 * Math.sqrt(Math.max(0.05, 1 - (h / 0.112) ** 2)) + 0.004, 2, () => hair, () => HEAD(), { seg, k: (th) => (h < 0.03 ? 1 - 0.34 * smooth(-0.1, 0.55, Math.sin(th)) : 1) })), seg, { capStart: true, capEnd: true });
    for (const sx of [-1, 1]) tube(P, [v3(sx * 0.082, 1.715, 0.012), v3(sx * 0.087, 1.675, 0.026), v3(sx * 0.080, 1.645, 0.040)], (tt) => lerp(0.014, 0.007, tt), 6, hair, HEAD, { capStart: false });
    // beard: the jaw's own triangles pushed out along their normals (soft falloff at the edge)
    const wv = new Float32Array(B.nV);
    for (let v = 0; v < B.nV; v++) {
      if (B.vGroup[v] !== 'head' && B.vGroup[v] !== 'neck') continue;
      const x = B.pos[v * 3], y = B.pos[v * 3 + 1], z = B.pos[v * 3 + 2];
      let w = smooth(1.614, 1.600, y) * smooth(1.575, 1.592, y) * smooth(-0.02, 0.03, z) * smooth(0.09, 0.07, Math.abs(x));
      w = Math.max(w, smooth(1.68, 1.662, y) * smooth(0.043, 0.056, Math.abs(x)) * smooth(-0.03, 0.02, z) * smooth(1.595, 1.625, y) * 0.9); // jaw strip + sideburns (the mouth stays free)
      const mouth = 0;
      wv[v] = w * (1 - mouth);
    }
    const idxMap = new Map(); const bp = new Part('beard');
    for (let t2 = 0; t2 < B.nT; t2++) { const a = B.idx[t2 * 3], b = B.idx[t2 * 3 + 1], c = B.idx[t2 * 3 + 2]; if (wv[a] < 0.04 || wv[b] < 0.04 || wv[c] < 0.04) continue; const m = [a, b, c].map((v) => { let k = idxMap.get(v); if (k === undefined) { const o = 0.0065 * wv[v] + 0.0008; k = bp.vert([B.pos[v * 3] + B.nor[v * 3] * o, B.pos[v * 3 + 1] + B.nor[v * 3 + 1] * o, B.pos[v * 3 + 2] + B.nor[v * 3 + 2] * o], hair, [0.02, 0.02], { i: [B.sIdx[v * 4], B.sIdx[v * 4 + 1], B.sIdx[v * 4 + 2], B.sIdx[v * 4 + 3]], w: [B.sW[v * 4], B.sW[v * 4 + 1], B.sW[v * 4 + 2], B.sW[v * 4 + 3]] }); idxMap.set(v, k); } return k; }); bp.tri(m[0], m[1], m[2]); }
    P.append(bp);
    // curled moustache (two tapered tubes with an upturned tip)
    for (const sx of [-1, 1]) tube(P, [v3(sx * 0.003, 1.652, 0.114), v3(sx * 0.022, 1.646, 0.112), v3(sx * 0.042, 1.640, 0.104), v3(sx * 0.056, 1.644, 0.094), v3(sx * 0.061, 1.655, 0.088), v3(sx * 0.057, 1.664, 0.088)], (tt) => lerp(0.0105, 0.0035, tt ** 1.2), 6, hair, HEAD, { capStart: true });
  }
  // ---------------------------------------------------------------- tricorn hat + feather
  {
    const seg = 24, t = 0.10, d = v3(0, Math.cos(t), -Math.sin(t)), vv = v3(0, Math.sin(t), Math.cos(t)), c0 = v3(0, 1.752, -0.010), hc = (h) => c0.clone().addScaledVector(d, h);
    const crown = [[0, 1.0], [0.012, 1.0], [0.045, 0.985], [0.075, 0.95], [0.092, 0.86], [0.100, 0.62], [0.103, 0.3], [0.104, 0.05]];
    loft(P, crown.map(([h, k]) => ring(hc(h), U, vv, 0.106 * k, 0.123 * k, 0.120 * k, 2, () => hat, () => HEAD(), { seg })), seg, { capEnd: true });
    loft(P, [[0.014, 1.0], [0.034, 1.0]].map(([h, k]) => ring(hc(h), U, vv, 0.1075, 0.1245, 0.1215, 2, () => trim, () => HEAD(), { seg })), seg, {});
    const brimPos = (up, inset) => (u, v) => { const th = u * Math.PI * 2, Rr = 0.185 + 0.062 * Math.cos(3 * (th - Math.PI / 2)), r = lerp(0.12, Rr, v), curl = 0.052 * smooth(0.35, 1.0, v) * (0.28 + 0.72 * (1 - Math.cos(3 * (th - Math.PI / 2))) / 2) ** 0.9, x = Math.cos(th) * r * 0.98, z = Math.sin(th) * r * 1.02; return [x, 1.742 + curl + up - z * 0.10 * 0, -0.010 + z]; };
    const rowsB = [{ v: 0, col: hat }, { v: 0.5, col: hat }, { v: 0.93, col: hat }, { v: 0.93, col: trim }, { v: 1, col: trim }];
    patch(P, 36, rowsB, brimPos(0.004), HEAD, null, false);
    patch(P, 36, rowsB.map((r) => ({ v: r.v, col: shade(hat, 0.6) })), brimPos(-0.004), HEAD, null, true);
    const edge = new Part('e'); for (let i = 0; i <= 36; i++) { const a = brimPos(0.004)(i / 36, 1), b = brimPos(-0.004)(i / 36, 1); edge.vert(a, trim, [0.02, 0.02], HEAD()); edge.vert(b, trim, [0.02, 0.02], HEAD()); } for (let i = 0; i < 36; i++) { const a = i * 2; edge.tri(a, a + 2, a + 1); edge.tri(a + 1, a + 2, a + 3); } P.append(edge);
    // plume: a curved flat feather from the right side of the hat, three colours along its length
    const fe = pal.feather.map(C), pts = [], n = 12;
    for (let i = 0; i < n; i++) { const s = i / (n - 1); pts.push(v3(-0.10 - 0.11 * s, 1.80 + 0.19 * Math.sin(s * Math.PI * 0.85), -0.03 - 0.17 * s)); }
    tube(P, pts, (s) => 0.004 + 0.036 * Math.sin(Math.min(1, s * 1.0 + 0.1) * Math.PI) ** 0.8 * (1 - 0.35 * s), 8, (s) => (s < 0.34 ? fe[0] : s < 0.67 ? fe[1] : fe[2]), HEAD, { squash: 0.22, refU: v3(0, 0, 1), capStart: true, capEnd: true });
    // hat jewel / confetti pins
    addMesh(P, new THREE.SphereGeometry(0.013, 8, 6), M4([-0.094, 1.775, 0.04]), C(pal.dots[0]), HEAD);
  }
  return { P };
}
function brownAdj(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }
