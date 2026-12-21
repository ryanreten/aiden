// Aiden's Birthday Royale: six original STYLISED-REALISTIC heroes (procedural Three.js meshes), real direction r1 (replaces the toy heroes).
// API (unchanged): HEROES, buildHeroBody(THREE, toon, addRim, key, variant, color, opts), animateHero(rig, role, state, dt)
// Look: ~6.7 heads tall (1.8 m), lofted anatomy (elliptical rings with Catmull-Rom smoothing), real face proportions (eyes with lids / iris / catch-light, brows, nose, lips, ears), hair shells,
// clothes as separate shells with seams, folds, belts, straps, pouches, boots. Every shape is baked into ONE smooth-skinned mesh (two bones per vertex at the joints, so elbows, knees,
// waist and neck bend without cracks) plus one small unlit mesh (glowing eyes, LEDs, visor glass, eye catch-lights), cached per hero/variant: a hero = 2 draw calls, <= 12,000 unique triangles.
// Material: ONE MeshStandardMaterial per rig (vertex colours + a per-vertex roughness / metalness attribute `surf`, so cloth, skin, leather and metal share one draw call); Ultra-Fast uses
// Lambert (same vertex colours, no specular). Vertex colour alpha: 1 = baked colour, 0 = "accent" = the player's colour (rimColor uniform, follows setRim / lobby recolouring).
// styleS2 (stylised pass): head bone x1.12, big expressive eyes (iris / pupil / catch-lights / eyelids), short soft nose, defined lips, skin with a warm wrapped terminator (surf.z = sss),
// hair = smooth cap + chunky locks, Bolt = glossy visor with emissive tilting eyes, and a distant LOD (THREE.LOD at LOD_DIST m: a second bake of the same builder, shared skeleton).

import { INK } from './ink.js';
import { initAnim, makeFK, bakeCodeClip, gaitPhaseFrame } from './heroAnim.js'; // style6 Z2: mocap retarget (tables are baked from the UAL clip pack by installHeroMocap)

export const HEROES = [
  { key: 'captain', name: 'Captain Confetti', blurb: 'Adventurer captain in a long burgundy coat, tricorn hat, baldric and tall boots.', variants: [{ id: 0, name: 'Classic' }, { id: 1, name: 'Midnight' }] },
  { key: 'nova', name: 'Nova', blurb: 'Astronaut in a pressure suit with the helmet visor raised and a life-support backpack.', variants: [{ id: 0, name: 'Orbit' }, { id: 1, name: 'Nebula' }] },
  { key: 'bolt', name: 'Bolt', blurb: 'Sleek combat robot: armour panels, glowing eyes and a humming power core.', variants: [{ id: 0, name: 'Copper' }, { id: 1, name: 'Arcade' }] },
  { key: 'chef', name: 'Chef Sizzle', blurb: 'Stocky chef in a double-breasted jacket, long apron, tall toque and heavy boots.', variants: [{ id: 0, name: 'Classic White' }, { id: 1, name: 'Spicy' }] },
  { key: 'kai', name: 'Kickflip Kai', blurb: 'Skater in a hoodie and cargo pants, cap on, board strapped to his back.', variants: [{ id: 0, name: 'Sunset' }, { id: 1, name: 'Mint' }] },
  { key: 'sparkle', name: 'Sparkle', blurb: 'Young woman in a unicorn hoodie, horn on the hood, leggings and chunky sneakers.', variants: [{ id: 0, name: 'Rainbow' }, { id: 1, name: 'Galaxy' }] },
];

// ================================================================== toolkit
let T = null, _m, _p, _q, _e, _s, _v, _n, _nm;
const GEO = new Map();
const COL = new Map();
function init(THREE) {
  if (T) return;
  T = THREE; _m = new T.Matrix4(); _p = new T.Vector3(); _q = new T.Quaternion(); _e = new T.Euler();
  _s = new T.Vector3(); _v = new T.Vector3(); _n = new T.Vector3(); _nm = new T.Matrix3();
}
const cached = (key, make) => { let g = GEO.get(key); if (!g) { g = make(); GEO.set(key, g); } return g; };
function cc(c) {
  if (typeof c !== 'number') return c;
  let r = COL.get(c); if (!r) { r = new T.Color(c); COL.set(c, r); } return r;
}
const num3 = (s) => (typeof s === 'number' ? [s, s, s] : s);
const sin = Math.sin, cos = Math.cos, max = Math.max, min = Math.min, abs = Math.abs, PI = Math.PI;
const cl = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const sgp = (c, e) => (c < 0 ? -1 : 1) * Math.pow(abs(c), e); // signed power: superellipse rings
const mixHex = (a, b, t) => { const A = new T.Color(a), B = new T.Color(b); return A.lerp(B, t).getHex(); };
const hash = (x) => { const r = sin(x * 127.1 + 311.7) * 43758.5453; return r - Math.floor(r); };
// styleS2: the head bone is scaled (after the bind) so the face reads at game distance; the distant LOD (> LOD_DIST m from the camera) is a second, cheaper bake that shares the skeleton
const HS = 1.5, HAND_S = 1.22, FOOT_S = 1.2, LOD_DIST = 24; // comic ink: big readable head, hands and shoes (scaled on the bones after the bind, so every animation still fits); // round 7 W2: head x1.12 -> x1.2 (toy proportions)
// round 7 W2 CHUNK: toy bodies. After the bake every vertex of a limb / the torso is pushed radially away from its bone axis (the rest pose is identical in every part frame, limbs hang along -y),
// so the same triangles read as thicker limbs and a rounder trunk; the hips / leg spacing in DIM was widened to match. leg / arm = radial factor, hand / foot = the fist / the shoe width,
// tx / tz = trunk width / depth (applies to the pelvis, the coat skirts and the apron too). Normals follow the stretch (n / s). LOD and the lite twin share the geometry, no triangle is added.
const CHUNK = {
  captain: { leg: 1.22, arm: 1.2, hand: 1.12, foot: 1.12, tx: 1.1, tz: 1.1, cloth: 1.17 },
  nova: { leg: 1.24, arm: 1.22, hand: 1.12, foot: 1.12, tx: 1.1, tz: 1.1, cloth: 1.15 },
  bolt: { leg: 1.34, arm: 1.3, hand: 1.14, foot: 1.12, tx: 1.14, tz: 1.14, cloth: 1.15 },
  chef: { leg: 1.14, arm: 1.14, hand: 1.1, foot: 1.1, tx: 1.05, tz: 1.05, cloth: 1.08 },
  kai: { leg: 1.22, arm: 1.2, hand: 1.12, foot: 1.12, tx: 1.1, tz: 1.1, cloth: 1.15 },
  sparkle: { leg: 1.26, arm: 1.24, hand: 1.12, foot: 1.12, tx: 1.13, tz: 1.12, cloth: 1.15 },
};
const CHUNK_ON = { v: 1 }; // 0 = the round-6 bodies (lab switch)

const SPH = [[6, 4], [8, 5], [12, 8], [16, 11], [10, 7], [18, 13], [5, 3]]; // 0 xs 1 lo 2 md 3 hi 4 eye 5 xhi 6 bead
const gSph = (q) => cached('sph' + q, () => new T.SphereGeometry(1, SPH[q][0], SPH[q][1]));
const gCap = (r, len, cs, rad) => cached(`cap${r},${len},${cs},${rad}`, () => new T.CapsuleGeometry(r, len, cs, rad));
const gCyl = (rt, rb, h, n, open) => cached(`cy${rt},${rb},${h},${n},${open ? 1 : 0}`, () => new T.CylinderGeometry(rt, rb, h, n, 1, !!open));
const gLathe = (prof, n) => cached('la' + n + JSON.stringify(prof), () => new T.LatheGeometry(prof.map((p) => new T.Vector2(p[0], p[1])), n));
const gTor = (R, r, rs, ts, arc) => cached(`to${R},${r},${rs},${ts},${arc}`, () => new T.TorusGeometry(R, r, rs, ts, arc));
function gPoly(pts, depth) {
  return cached('po' + depth + JSON.stringify(pts), () => {
    const sh = new T.Shape(); sh.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]); sh.closePath();
    if (!depth) return new T.ShapeGeometry(sh);
    const g = new T.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: depth * 0.4, bevelSize: depth * 0.4, bevelSegments: 1 }); g.translate(0, 0, -depth / 2); return g;
  });
}
const starPts = (n, R, r) => { const a = []; for (let i = 0; i < n * 2; i++) { const ang = PI / 2 + i * PI / n; const rr = i % 2 ? r : R; a.push([+(cos(ang) * rr).toFixed(4), +(sin(ang) * rr).toFixed(4)]); } return a; };

// ---- parametric surface: fn(u, v, out) writes out[0..2] = position and (optional) out[3] = brightness; u wraps when wrapU. Smooth normals from the shared grid; optional flat caps.
function surfGeo(nu, nv, fn, wrapU, capB, capT, flip) {
  const W = wrapU ? nu : nu + 1, pos = [], shd = [], out = [0, 0, 0, 1], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i < W; i++) { out[3] = 1; fn(i / nu, j / nv, out); pos.push(out[0], out[1], out[2]); shd.push(out[3]); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const i1 = wrapU ? (i + 1) % nu : i + 1, a = j * W + i, b = j * W + i1, c = (j + 1) * W + i, d = (j + 1) * W + i1;
    if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('shade', new T.Float32BufferAttribute(shd, 1)); g.setIndex(idx);
  g.computeVertexNormals();
  if (!capB && !capT) return g;
  // flat caps: duplicate the ring so the cap does not smooth into the wall
  const P = [...pos], N = Array.from(g.attributes.normal.array), S = [...shd], I = [...idx];
  const cap = (j, top0) => {
    const top = flip ? !top0 : top0, base = P.length / 3; let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < W; i++) { const k = (j * W + i) * 3; cx += pos[k]; cy += pos[k + 1]; cz += pos[k + 2]; P.push(pos[k], pos[k + 1], pos[k + 2]); S.push(shd[j * W + i] * 0.9); }
    P.push(cx / W, cy / W, cz / W); S.push(1);
    for (let i = 0; i < W; i++) { const k = (j * W + i) * 3; N.push(0, top ? 1 : -1, 0); }
    N.push(0, top ? 1 : -1, 0);
    for (let i = 0; i < nu; i++) { const a = base + i, b = base + (i + 1) % W; if (top) I.push(base + W, a, b); else I.push(base + W, b, a); }
  };
  if (capB) cap(0, false); if (capT) cap(nv, true);
  const g2 = new T.BufferGeometry();
  g2.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g2.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g2.setAttribute('shade', new T.Float32BufferAttribute(S, 1)); g2.setIndex(I);
  g.dispose(); return g2;
}

// ---- loft along an axis: sections {y, rx, rz, cx, cz, n (superellipse), k (brightness), tw}; Catmull-Rom between them (sub rows per segment); o.fold(theta, y, row) = radial multiplier (cloth folds)
// ax 'y' (default): ring x = cx + rx*sin, z = cz + rz*cos.  ax 'z': axis = z, rx = HALF HEIGHT (y), rz = HALF WIDTH (x), cx = y centre, cz = x centre.  ax 'x': axis = x, ring in (y, z).
function loftGeo(secs, o) {
  o = o || {};
  const nu = o.nu || 16, sub = o.sub || 1, S = secs.length, R = (S - 1) * sub;
  const sc = secs.map((s) => ({ y: s.y, rx: s.rx, rz: s.rz == null ? s.rx : s.rz, cx: s.cx || 0, cz: s.cz || 0, n: s.n || 2, k: s.k == null ? 1 : s.k, tw: s.tw || 0 }));
  const cr = (p0, p1, p2, p3, f) => 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f * f * f);
  const rows = [];
  for (let r = 0; r <= R; r++) {
    const t = r / sub, i1 = min(S - 2, Math.floor(t)), f = t - i1, i0 = max(0, i1 - 1), i2 = i1 + 1, i3 = min(S - 1, i1 + 2), A = sc[i0], B = sc[i1], C = sc[i2], D = sc[i3], row = {};
    for (const k of ['rx', 'rz', 'cx', 'cz', 'n', 'k', 'tw']) row[k] = sub === 1 ? lerp(B[k], C[k], f) : cr(A[k], B[k], C[k], D[k], f);
    row.y = lerp(B.y, C.y, f); rows.push(row);
  }
  const ax = o.ax || 'y';
  const geo = surfGeo(nu, R, (u, v, out) => {
    const row = rows[Math.round(v * R)], th = (o.a0 == null ? u * PI * 2 : o.a0 + u * (o.a1 - o.a0)) + row.tw, s = sin(th), c = cos(th), e = 2 / row.n;
    let x = row.rx * sgp(s, e), z = row.rz * sgp(c, e), k = row.k;
    if (o.fold) { const m = o.fold(th, row.y, Math.round(v * R)); x *= m; z *= m; k *= 1 + (m - 1) * (o.fk || 3) * 0.5; } // styleS2: broad soft folds, little fold shading (clean painted look)
    x += row.cx; z += row.cz;
    if (ax === 'y') { out[0] = x; out[1] = row.y; out[2] = z; }
    else if (ax === 'z') { out[0] = z; out[1] = x; out[2] = row.y; } // cyclic: width -> x, height -> y, axis -> z
    else { out[0] = row.y; out[1] = z; out[2] = x; }
    out[3] = k;
  }, o.a0 == null, !!o.cap && o.cap !== 't' && o.a0 == null, (o.cap === true || o.cap === 't') && o.a0 == null, sc[0].y > sc[S - 1].y);
  return geo;
}

// ---- sweep: a tube with an elliptical, tapering section along a Catmull-Rom path. rx / rz: number or array (per control point). up = reference direction of the rz axis. round: rounded ends
function sweepGeo(pts, rxA, rzA, o) {
  o = o || {};
  const curve = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(p[0], p[1], p[2])), false, 'centripetal');
  const N = o.ts || max(4, pts.length * 3), seg = o.rs || 6, up = new T.Vector3(...(o.up || [0, 0, 1]));
  const rf = (a, t) => { if (typeof a === 'number') return a; const f = t * (a.length - 1), i = min(a.length - 2, Math.floor(f)); return lerp(a[i], a[i + 1], f - i); };
  const rings = [];
  let Nv = null;
  for (let i = 0; i <= N; i++) {
    const t = i / N, P = curve.getPointAt(t), Tg = curve.getTangentAt(t).normalize();
    if (!Nv) { Nv = up.clone().sub(Tg.clone().multiplyScalar(up.dot(Tg))); if (Nv.lengthSq() < 1e-6) Nv.set(1, 0, 0).sub(Tg.clone().multiplyScalar(Tg.x)); Nv.normalize(); }
    else Nv.sub(Tg.clone().multiplyScalar(Nv.dot(Tg))).normalize();
    rings.push({ P, N: Nv.clone(), B: new T.Vector3().crossVectors(Tg, Nv), T: Tg, rx: rf(rxA, t), rz: rf(rzA, t) });
  }
  if (o.round) { // rounded ends: shrink the first / last rings into the tube
    const e0 = rings[0], e1 = rings[rings.length - 1], mk = (e, dir, k, off) => ({ P: e.P.clone().addScaledVector(e.T, dir * off * Math.max(e.rx, e.rz)), N: e.N, B: e.B, T: e.T, rx: e.rx * k, rz: e.rz * k });
    rings.unshift(mk(e0, -1, 0.03, 1.0), mk(e0, -1, 0.72, 0.62));
    rings.push(mk(e1, 1, 0.72, 0.62), mk(e1, 1, 0.03, 1.0));
  }
  const nv = rings.length - 1;
  return surfGeo(seg, nv, (u, v, out) => {
    const r = rings[Math.round(v * nv)], th = u * PI * 2, s = sin(th), c = cos(th);
    out[0] = r.P.x + r.N.x * r.rz * c + r.B.x * r.rx * s; out[1] = r.P.y + r.N.y * r.rz * c + r.B.y * r.rx * s; out[2] = r.P.z + r.N.z * r.rz * c + r.B.z * r.rx * s;
  }, true);
}
// ---- rounded block (superellipsoid), unit half sizes; n = squareness (2 = ellipsoid, 4 = soft box, 8 = tight box)
function superGeo(n, nu, nv) {
  const e = 2 / n;
  return surfGeo(nu, nv, (u, v, out) => {
    const th = u * PI * 2, ph = -PI / 2 + v * PI, cp = cos(ph), sp = sin(ph);
    out[0] = sgp(cp, e) * sgp(sin(th), e); out[1] = sgp(sp, e); out[2] = sgp(cp, e) * sgp(cos(th), e);
  }, true);
}

// ================================================================== baking parts
class Part {
  constructor(name, group, sk) { this.name = name; this.group = group; this.sl = {}; this.sk = sk; }
  slot(s) { return this.sl[s] || (this.sl[s] = { p: [], n: [], c: [], s: [], sb: [], sw: [], tris: 0 }); }
  // geo: indexed or not; pos/scl/rot place it in the part frame. o: slot, rough, metal, sh(x,y,z,nx,ny,nz) -> number | [r,g,b], bw(x,y,z) -> [boneGroup, weight]
  g(geo, pos, scl, rot, col, o) {
    if (this.sk && this.sk.skip) return this; // geometry for this hero/variant is already baked: only the bone hierarchy is rebuilt
    o = o || {};
    if (!o.bw && this.sk && this.group === this.sk.torso) o = Object.assign({}, o, { bw: bwTorsoLow(this.sk) }); // round 2: waist items blend to the hips bone below the waist
    if (this.sk && this.sk.lod && !o.keep) { // distant build: no detail-only items (o.d), no micro parts
      if (o.d) return this;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      if (geo.boundingSphere.radius * Math.max(abs(scl[0]), abs(scl[1]), abs(scl[2])) < 0.028) return this;
    }
    _e.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0); _q.setFromEuler(_e);
    _m.compose(_p.set(pos[0], pos[1], pos[2]), _q, _s.set(scl[0], scl[1], scl[2])); _nm.getNormalMatrix(_m);
    const A = this.slot(o.slot || 'm'), c = cc(col == null ? 0xffffff : col), ro = o.rough == null ? 0.8 : o.rough, me = o.metal || 0;
    const pa = geo.attributes.position, na = geo.attributes.normal, sh = geo.attributes.shade, ix = geo.index, cnt = ix ? ix.count : pa.count;
    for (let i = 0; i < cnt; i++) {
      const j = ix ? ix.getX(i) : i;
      _v.fromBufferAttribute(pa, j).applyMatrix4(_m); _n.fromBufferAttribute(na, j).applyMatrix3(_nm).normalize();
      let r = c.r, gg = c.g, b = c.b;
      if (sh) { const k = sh.getX(j); r *= k; gg *= k; b *= k; }
      if (o.sh) { const k = o.sh(_v.x, _v.y, _v.z, _n.x, _n.y, _n.z); if (typeof k === 'number') { r *= k; gg *= k; b *= k; } else { r *= k[0]; gg *= k[1]; b *= k[2]; } }
      A.p.push(_v.x, _v.y, _v.z); A.n.push(_n.x, _n.y, _n.z); A.c.push(r, gg, b); A.s.push(ro, me, o.sss || 0);
      if (o.bw) { const w = o.bw(_v.x, _v.y, _v.z); A.sb.push(w[0]); A.sw.push(w[1]); } else { A.sb.push(null); A.sw.push(0); }
    }
    A.tris += cnt / 3; return this;
  }
  get lo() { return !!(this.sk && this.sk.lod); }
  s(pos, size, col, o) { o = o || {}; const q = o.q == null ? 2 : o.q; return this.g(gSph(this.lo ? max(0, q - 1) : q), pos, num3(size), o.r, col, o); }
  cap(pos, r, len, col, o) { o = o || {}; return this.g(gCap(r, len, this.lo ? 1 : o.cs || 2, this.lo ? 5 : o.rad || 8), pos, o.sc || [1, 1, 1], o.r, col, o); }
  disc(pos, rx, ry, col, o) { o = o || {}; return this.g(cached('disc' + (o.n || 8), () => new T.CircleGeometry(1, o.n || 8)), pos, [rx, ry, 1], o.r, col, o); }
  box(pos, size, col, o) { o = o || {}; const nu = this.lo ? 6 : o.nu || 10, nv = this.lo ? 4 : o.nv || 6; return this.g(cached('sup' + (o.n || 4) + ',' + nu + ',' + nv, () => superGeo(o.n || 4, nu, nv)), pos, size, o.r, col, o); }
  c(pos, rt, rb, h, col, o) { o = o || {}; return this.g(gCyl(rt, rb, h, this.lo ? max(6, Math.round((o.n || 12) * 0.6)) : o.n || 12, o.open), pos, o.sc || [1, 1, 1], o.r, col, o); }
  l(pos, prof, col, o) { o = o || {}; return this.g(gLathe(prof, o.n || 16), pos, o.sc || [1, 1, 1], o.r, col, o); }
  t(pos, R, r, col, o) { o = o || {}; return this.g(gTor(R, r, this.lo ? 3 : o.rs || 4, this.lo ? max(8, Math.round((o.ts || 16) * 0.5)) : o.ts || 16, o.arc || PI * 2), pos, o.sc || [1, 1, 1], o.r, col, o); }
  poly(pos, pts, depth, col, o) { o = o || {}; return this.g(gPoly(pts, depth), pos, o.sc || [1, 1, 1], o.r, col, o); }
  dome(pos, size, col, o) {
    o = o || {}; const th = o.th || [0, PI], ph = o.ph || [0, PI * 2], n = o.n || [16, 8];
    return this.g(cached(`do${th}${ph}${n}`, () => new T.SphereGeometry(1, n[0], n[1], ph[0], ph[1], th[0], th[1])), pos, num3(size), o.r, col, o);
  }
  loft(secs, col, o) { // secs in the part frame; o.pos / o.rot / o.sc place the whole loft
    if (this.sk && this.sk.skip) return this; o = o || {};
    if (this.lo) { if (o.d) return this; o = Object.assign({}, o, { nu: max(8, Math.round((o.nu || 16) * 0.5)), sub: 1 }); }
    const geo = loftGeo(secs, o); this.g(geo, o.pos || [0, 0, 0], o.sc || [1, 1, 1], o.r, col, o); geo.dispose(); return this;
  }
  sweep(pts, rx, rz, col, o) {
    if (this.sk && this.sk.skip) return this; o = o || {};
    if (this.lo) { if (o.d) return this; if (!o.keep && Math.max(...[].concat(rx), ...[].concat(rz == null ? rx : rz)) < 0.0075) return this; o = Object.assign({}, o, { ts: max(3, Math.ceil((o.ts || max(4, pts.length * 3)) * 0.6)), rs: max(3, (o.rs || 6) - 1) }); } // seams / piping / thin cords: LOD0 only
    const geo = sweepGeo(pts, rx, rz == null ? rx : rz, o); this.g(geo, [0, 0, 0], [1, 1, 1], null, col, o); geo.dispose(); return this;
  }
  surf(nu, nv, fn, col, o) { // arbitrary parametric surface in the part frame
    if (this.sk && this.sk.skip) return this; o = o || {};
    if (this.lo) { if (o.d) return this; nu = max(6, Math.round(nu * 0.55)); nv = max(2, Math.ceil(nv * 0.6)); }
    const geo = surfGeo(nu, nv, fn, !!o.wrap, !!o.capB, !!o.capT); this.g(geo, o.pos || [0, 0, 0], o.sc || [1, 1, 1], o.r, col, o); geo.dispose(); return this;
  }
  // a prebuilt geometry (disposed here), for the face / hair builders
  geo(geo, col, o) { if (this.sk && this.sk.skip) { geo.dispose(); return this; } o = o || {}; this.g(geo, [0, 0, 0], [1, 1, 1], null, col, o); geo.dispose(); return this; }
  // a short ring band (belt, cuff, strap): y centre, radii, height h, thickness t
  band(y, rx, rz, h, t, col, o) {
    o = o || {}; const cz = o.cz || 0, cx = o.cx || 0;
    return this.loft([{ y: y - h / 2, rx, rz, cx, cz }, { y: y - h / 2 + 0.0015, rx: rx + t, rz: rz + t, cx, cz }, { y: y + h / 2 - 0.0015, rx: rx + t, rz: rz + t, cx, cz }, { y: y + h / 2, rx, rz, cx, cz }], col, { nu: o.nu || 20, ...o });
  }
}
const bwY = (group, y0, y1) => (x, y) => [group, sstep(y0, y1, y)];
const bwTorsoLow = (S) => S._bwTL || (S._bwTL = (x, y) => [S.hips, sstep(0.10, -0.12, y)]); // blend to a second bone between y0 (weight 0) and y1 (weight 1), in the part frame

// ------------------------------------------------------------------ skeleton (realistic 1.8 m proportions, 6.7 heads: hip joint 0.91 m, knee 0.48, shoulders 1.41, head bone at the ears 1.67)
const K = { foot: 0.08, th: 0.43, sh: 0.40, a1: 0.30, a2: 0.335, neck: 0.685, shY: 0.43, waist: 0.07 };
K.hip = K.foot + K.th + K.sh; // standing hip height 0.91
// per hero: height scale, half shoulder width, half hip width
const DIM = {
  captain: { s: 1.04, shX: 0.228, legX: 0.112 }, nova: { s: 0.96, shX: 0.2, legX: 0.108 }, bolt: { s: 1.07, shX: 0.25, legX: 0.126 },
  chef: { s: 0.97, shX: 0.236, legX: 0.116 }, kai: { s: 0.99, shX: 0.22, legX: 0.112 }, sparkle: { s: 0.95, shX: 0.198, legX: 0.108 },
}; // round 7 W2: shX / legX widened ~6 % / 13 % with the chunkier limbs (were captain .215/.098, nova .188/.093, bolt .232/.106, chef .226/.106, kai .206/.097, sparkle .184/.093)

function makeSkeleton(THREE, color, key, lod) {
  const D = DIM[key] || DIM.captain;
  const S = { parts: [], bones: [], eyes: [], sway: [], P: {}, glowMats: [], mats: [], glowHex: 0xffffff, headTop: 0.15, skullTop: 0.14, skip: false, color_: color, D, face: null, lite: false, lod: lod ? 1 : 0, emote: false, chunkCat: new Map() };
  const grp = (parent, x, y, z) => { const g = new THREE.Bone(); g.position.set(x, y, z); parent.add(g); S.bones.push(g); return g; };
  S.group = (parent, x, y, z) => { const g = grp(parent, x, y, z); if (parent === S.hips) S.chunkCat.set(g, 'cloth'); return g; }; // round 7 W2: sway groups on the hips = coat skirts / apron (chunk category 'cloth')
  S.part = (name, group) => { const p = new Part(name, group, S); S.parts.push(p); return p; };
  S.wrap = new THREE.Group();
  S.hips = grp(S.wrap, 0, K.hip, 0); S.torso = grp(S.hips, 0, K.waist, 0); S.head = grp(S.torso, 0, K.neck, 0);
  S.chunkCat.set(S.hips, 'trunk'); S.chunkCat.set(S.torso, 'trunk');
  S.P.hips = S.part('hips', S.hips); S.P.torso = S.part('torso', S.torso); S.P.head = S.part('head', S.head);
  S.arm = {}; S.leg = {};
  for (const s of [1, -1]) {
    const k = s > 0 ? 'L' : 'R';
    const sh = grp(S.torso, s * D.shX, K.shY, 0), el = grp(sh, 0, -K.a1, 0), hand = grp(el, 0, -K.a2, 0);
    sh.rotation.order = 'XZY'; // raise (x) and abduct (z) first, twist about the arm axis (y) last: lets the aim / glide IK place the elbow plane
    const th = grp(S.hips, s * D.legX, 0, 0), kn = grp(th, 0, -K.th, 0), ft = grp(kn, 0, -K.sh, 0);
    S.arm[k] = { sh, el, hand }; S.leg[k] = { th, kn, ft };
    S.chunkCat.set(sh, 'arm'); S.chunkCat.set(el, 'arm'); S.chunkCat.set(hand, 'hand'); S.chunkCat.set(th, 'leg'); S.chunkCat.set(kn, 'leg'); S.chunkCat.set(ft, 'foot');
    S.P['sh' + k] = S.part('sh' + k, sh); S.P['el' + k] = S.part('el' + k, el); S.P['hand' + k] = S.part('hand' + k, hand);
    S.P['th' + k] = S.part('th' + k, th); S.P['kn' + k] = S.part('kn' + k, kn); S.P['ft' + k] = S.part('ft' + k, ft);
  }
  S.addSway = (g, o) => { g.userData.sw = Object.assign({ bx: 0, bz: 0, ax: 0, az: 0, f: 2, fz: 1.7, p: 0, run: 0, air: 0 }, o); S.sway.push(g); };
  return S;
}

// ------------------------------------------------------------------ shading helpers
// cloth folds: zones [[yCentre, halfWidth, frequency]] -> radial multiplier fn(theta, y)
const foldFn = (zones, amp, seed) => (th, y) => {
  let m = 0;
  for (let i = 0; i < zones.length; i++) { const z = zones[i], w = Math.exp(-(((y - z[0]) / z[1]) ** 2)); if (w > 0.02) m += w * sin(z[2] * y + 1.9 * sin(th * 2 + i * 1.7 + (seed || 0)) + th * 1.0); }
  return 1 + amp * 0.7 * cl(m, -1.1, 1.1);
};
const checks = (c1, c2, size) => (x, y, z) => { const a = (Math.floor(x / size) + Math.floor(y / size) + Math.floor(z / size)) & 1; return a ? 1 : c2; };

// ------------------------------------------------------------------ the human head: a lofted skull (chin -> crown), superelliptic rings, features placed ON the surface
const HYS = 0.945;
const HEAD0 = [[-0.145, 0.004, 0.006, 0.060, 2], [-0.138, 0.022, 0.034, 0.050, 2.2], [-0.125, 0.040, 0.058, 0.036, 2.4], [-0.108, 0.058, 0.082, 0.020, 2.5], [-0.085, 0.072, 0.100, 0.008, 2.4],
  [-0.060, 0.083, 0.108, 0.002, 2.3], [-0.030, 0.090, 0.112, -0.003, 2.2], [0.000, 0.093, 0.114, -0.006, 2.15], [0.035, 0.093, 0.116, -0.010, 2.1], [0.070, 0.090, 0.112, -0.014, 2.05],
  [0.100, 0.078, 0.100, -0.018, 2.0], [0.122, 0.055, 0.075, -0.020, 2.0], [0.136, 0.028, 0.040, -0.020, 2.0], [0.142, 0.002, 0.003, -0.020, 2.0]];
function headRows(o) { // styleS2 round 2: chin (<1 = shorter lower face), cw (cheek fullness), rzK (depth): per-hero head shapes
  const f = o.f || 0, jw = o.jaw == null ? 0.5 : o.jaw, w = o.w || 1, ck = o.chin == null ? 1 : o.chin, cw = o.cw || 0, dk = o.rzK || 1;
  return HEAD0.map(([y, rx, rz, cz, n]) => {
    const low = cl((-0.02 - y) / 0.125, 0, 1), cheek = sstep(-0.12, -0.05, y) * (1 - sstep(-0.05, 0.02, y));
    return { y: (y < 0 ? y * ck : y) * HYS, rx: rx * w * (1 - f * 0.1 * low - (1 - jw) * 0.07 * low + f * 0.02 * cheek + cw * cheek), rz: rz * (1 - f * 0.03) * dk, cz: cz * (1 - f * 0.22 * low) * dk, n: n + jw * 0.45 * low };
  });
}
function ringAt(rows, y) {
  if (y <= rows[0].y) return rows[0];
  for (let i = 0; i < rows.length - 1; i++) {
    if (y <= rows[i + 1].y) { const A = rows[i], B = rows[i + 1], f = (y - A.y) / (B.y - A.y); return { y, rx: lerp(A.rx, B.rx, f), rz: lerp(A.rz, B.rz, f), cz: lerp(A.cz, B.cz, f), n: lerp(A.n, B.n, f) }; }
  }
  return rows[rows.length - 1];
}
function HF(rows, x, y) { // z of the front face surface at (x, y)
  const r = ringAt(rows, y), q = 1 - Math.pow(Math.min(0.999, abs(x) / r.rx), r.n);
  return r.cz + r.rz * Math.pow(max(q, 0), 1 / r.n);
}
const EY = -0.018; // styleS2 round 2: eye line lower (baby-schema proportions: more forehead, shorter lower face)
function faceTint(o) {
  const stub = o.stub || 0, tone = o.tone || [1, 1, 1], ey = o.ey == null ? EY : o.ey, bl = o.blush == null ? 1 : o.blush;
  if (INK.on) return (x, y) => { const k = stub ? 1 - 0.26 * stub * sstep(-0.062, -0.070, y) : 1; return [k, k, k * 1.02]; }; // print: flat skin, a crisp beard shadow, no airbrushed blush
  return (x, y, z, nx, ny, nz) => {
    let r = tone[0], g = tone[1], b = tone[2];
    if (z > 0.03) {
      const ax = abs(x), sock = Math.exp(-(((ax - 0.046) / 0.036) ** 2 + ((y - ey - 0.006) / 0.026) ** 2)), ch = Math.exp(-(((ax - 0.064) / 0.034) ** 2 + ((y - ey + 0.045) / 0.030) ** 2));
      r *= 1 - 0.03 * sock + 0.05 * ch * bl; g *= 1 - 0.07 * sock - 0.11 * ch * bl; b *= 1 - 0.05 * sock - 0.08 * ch * bl; // very soft eye-socket tone + a warm blush on the cheeks
      if (stub) { const sb = sstep(-0.045, -0.095, y) * sstep(0.02, 0.07, ax + (y < -0.1 ? 0.06 : 0)) * stub; r *= 1 - 0.2 * sb; g *= 1 - 0.17 * sb; b *= 1 - 0.1 * sb; }
    }
    const dn = max(0, -ny - 0.2); r *= 1 - 0.18 * dn; g *= 1 - 0.20 * dn; b *= 1 - 0.17 * dn;
    return [r, g, b];
  };
}
const eyeZ = (x, y, wS, hS, zr) => zr * Math.sqrt(max(0.04, 1 - (x / wS) * (x / wS) - (y / hS) * (y / hS))); // eyeball surface (local eye frame)
// a polar disc (iris / pupil): follows the eyeball surface; shade(v, y/r) -> brightness
function polarGeo(nu, nv, rad, zf, shade) {
  return surfGeo(nu, nv, (u, v, out) => { const a = u * PI * 2, r = v * rad, x = r * cos(a), y = r * sin(a); out[0] = x; out[1] = y; out[2] = zf(x, y, v); out[3] = shade ? shade(v, v ? sin(a) : 0) : 1; }, true, false, false, true);
}
// the eyes (blink bones), brows, nose, lips, ears. o: skin, iris, brow (hex), lash (0 none, 1 normal, 2 long), f, eyeS (size), eyeW / eyeH (shape), eyeX (spacing), eyeTilt (+ = outer corner up), lid (0.5..0.95 = how much of the
// eye the upper lid leaves open), irisK, browAng (+ = inner end down), browT, browY, browArch, browAsym, lip, smile (-0.5..1), smirk (+ = right side up), grin, ns (nose size), noseL (nose length), lf (lower-face scale), mouthW, mouthY, age, blush, earS
// styleS2 round 2 face: BIG open eyes (a lighter, barely-there lid, a large iris with a limbal ring + a bright lower half, a big and a small catch-light), raised friendly brows, a short soft nose, a clear smile; every hero passes his own
// head shape (chin / cw / w / jaw) and face parameters, so the six faces do not share one template
function headBuild(S, o) {
  const H = S.P.head, rows = headRows(o); S.face = { rows, o };
  const skin = o.skin, f = o.f || 0, es = (o.eyeS || 1) * 1.16, W = o.w || 1, ey = o.ey == null ? EY : o.ey, lf = o.lf == null ? 0.86 : o.lf;
  const skinD = mixHex(skin, 0x6a2a20, 0.2), lipC = o.lip || mixHex(skin, 0xa8443c, 0.30);
  H.loft(rows, skin, { nu: 24, sub: 2, sh: faceTint(o), rough: 0.58, sss: 1 });
  S.headTop = rows[rows.length - 1].y + 0.005; S.skullTop = S.headTop;
  const ex = (o.eyeX || 0.0465) * 1.04 * W;
  if (S.lod) for (const s of [1, -1]) H.s([s * ex, ey, HF(rows, s * ex, ey) + 0.001], [0.0155, 0.0125, 0.005], 0x1a1210, { q: 0, keep: 1 }); // distant LOD: two dark dots show where the hero faces
  // ---- eyes
  const iris = o.iris || 0x5a3a22, K1 = es * (1 + f * 0.05), eW = o.eyeW || 1, eH = (o.eyeH || 1) * 1.36; // tall comic eyes
  const wS = 0.0285 * K1 * eW, hS = 0.0188 * K1 * eH, zr = 0.0095, ri = hS * 0.9 * (o.irisK || 1), lashC = o.lashCol || 0x1c1410, lidK = (o.lid == null ? 0.9 : o.lid) * 0.74; // iris = 90 % of the eye opening; lid = fraction of the iris radius left open at the middle
  const lidY = (ph) => lidK * ri * Math.pow(max(0, sin(ph)), 0.8) + 0.0006;
  for (const s of [1, -1]) {
    const x = s * ex, z0 = HF(rows, x, ey), dz = (HF(rows, x + 0.004, ey) - HF(rows, x - 0.004, ey)) / 0.008, dzy = (HF(rows, x, ey + 0.004) - HF(rows, x, ey - 0.004)) / 0.008;
    const g = S.group(S.head, x, ey, z0 - 0.0014); g.rotation.order = 'YXZ'; g.rotation.y = Math.atan(-dz) * 0.62; /* follows the cheek less, so both eyes look the same way */ g.rotation.x = Math.atan(dzy) * 0.8; g.rotation.z = s * (o.eyeTilt || 0); g.userData.side = s; S.eyes.push(g);
    const E = S.part('eye' + s, g), ez = (px, py) => eyeZ(px, py, wS, hS, zr);
    E.s([0, 0, 0], [wS, hS, zr], 0xfbf7f0, { q: 2, rough: 0.25, d: 1, sh: (px, py) => 1 - 0.16 * sstep(0.55, 1, abs(px) / wS) - 0.1 * sstep(0.3, 1, py / hS) });
    E.geo(polarGeo(18, 3, ri, (px, py, v) => ez(px, py) + 0.0004 + 0.0008 * (1 - v * v), (v, yy) => (v < 0.3 ? 1.05 : lerp(1.05, 1.0, (v - 0.3) / 0.4)) * (1 - 0.62 * sstep(0.78, 1.0, v)) * (1.18 - 0.38 * (0.5 + 0.5 * yy))), iris, { rough: 0.2, d: 1 }); // darker under the lid, brighter in the lower half
    E.geo(polarGeo(12, 2, ri * 0.50, (px, py, v) => ez(px, py) + 0.0010 + 0.0008 * (1 - v * v)), 0x0b0809, { rough: 0.2, d: 1 });
    E.disc([-0.0058 * K1, 0.0072 * K1, ez(-0.0058 * K1, 0.0072 * K1) + 0.0023], 0.0054 * K1, 0.0054 * K1, 0xffffff, { slot: 'h', n: 12, d: 1 }); // big catch-light, upper left
    E.disc([0.0062 * K1, -0.0074 * K1, ez(0.0062 * K1, -0.0074 * K1) + 0.0020], 0.0024 * K1, 0.0024 * K1, 0xffffff, { slot: 'h', n: 8, d: 1 }); // small one, lower right
    // eyelid: a skin patch from the lash line up into the brow area; light (barely a shade off the skin) and set high, so the iris is open
    const lidP = (u, v, out) => { const ph = PI * (1 - u), cx = s * wS * 1.03 * cos(ph) * (1 - 0.06 * v), ly = lidY(ph), y = ly + v * 0.0150 * K1 * (0.4 + 0.6 * sin(ph)), zE = ez(cx * 0.98, ly) + 0.0011; out[0] = cx; out[1] = y; out[2] = lerp(zE, 0.0020, sstep(0, 1, v)); out[3] = 0.97 + 0.03 * v; };
    E.geo(surfGeo(14, 3, lidP, false, false, false, s < 0), mixHex(skin, 0xffe8d8, 0.07), { rough: 0.58, d: 1, sss: 1 });
    if (o.lash !== 0) {
      const lw = o.lash === 2 ? 0.0034 : 0.0029, /* a bold inked upper lid */ pts = [];
      for (let i = 0; i <= 8; i++) { const ph = PI * (1 - i / 8) * 0.97 + 0.015, px = s * wS * 1.0 * cos(ph), py = lidY(ph) + 0.0004; pts.push([px, py, ez(px * 0.98, py) + 0.0021]); }
      const fl = o.lash === 2 ? 0.0085 : 0.0035; pts.push([s * (wS + 0.0045), pts[8][1] + fl * 0.5, 0.0045], [s * (wS + 0.0085), pts[8][1] + fl, 0.0030]);
      E.sweep(pts, [lw * 0.5, lw * 1.0, lw * 1.35, lw * 1.2, lw * 0.8, lw * 0.15], [lw * 0.8, lw * 1.5, lw * 1.9, lw * 1.6, lw * 1.0, lw * 0.2], lashC, { ts: 8, rs: 4, rough: 0.45, d: 1 });
    }
    const low = [];
    for (let i = 0; i <= 5; i++) { const ph = PI + 0.5 + (i / 5) * (PI - 1.0), px = s * wS * 0.98 * cos(ph), py = hS * 0.9 * sin(ph); low.push([px, py, ez(px * 0.97, py * 0.97) + 0.0013]); }
    E.sweep(low, 0.0007, 0.0009, mixHex(skin, 0x3a1a14, 0.32), { ts: 5, rs: 3, rough: 0.6, d: 1 });
    // brow: thick, arched, tapered tail, set well above the eye (friendly, raised)
    const ba = (o.browAng || 0) + 0.55, /* confident, not worried */ bt = (o.browT || 1) * 1.45, arch = o.browArch == null ? 1 : o.browArch, asy = (o.browAsym || 0) * (s > 0 ? 1 : 0), bs = ex / (0.0435 * W), by0 = ey + hS + 0.0085 + (o.browY || 0) + asy;
    const bp = [[0.0095, 0.0110 + ba * 0.007], [0.0285, 0.0190 * arch + ba * 0.002], [0.0510, 0.0185 * arch - ba * 0.002], [0.0720, 0.0070 - ba * 0.006 + 0.002 * arch]].map(([bx, by]) => [s * bx * W * bs, by0 + by, HF(rows, s * bx * W * bs, by0 + by) + 0.0026]);
    H.sweep(bp, [0.0034 * bt, 0.0046 * bt, 0.0042 * bt, 0.0010], [0.0034 * bt, 0.0048 * bt, 0.0042 * bt, 0.0012], o.brow || 0x2a1c14, { ts: 6, rs: 4, up: [0, 0, 1], rough: 0.6, d: 1 });
  }
  // ---- nose: short and soft (bridge, ball tip, small wings, nostril shadows)
  const ns = o.ns || 1, nl = lf * (o.noseL || 1), nz = (y) => HF(rows, 0, y), nt = ey - 0.044 * nl;
  H.sweep([[0, ey - 0.002, nz(ey - 0.002) + 0.0008], [0, ey - 0.020 * nl, nz(ey - 0.020 * nl) + 0.0050], [0, ey - 0.034 * nl, nz(ey - 0.034 * nl) + 0.0098 * ns], [0, nt, nz(nt) + 0.0122 * ns]], [0.0040, 0.0056 * ns, 0.0076 * ns, 0.0084 * ns], [0.0034, 0.0050 * ns, 0.0066 * ns, 0.0072 * ns], skin, { ts: 6, rs: 6, up: [0, 0, 1], round: true, rough: 0.55, sss: 1, d: 1 });
  for (const s of [1, -1]) {
    H.s([s * 0.0082 * ns, ey - 0.0395 * nl, nz(ey - 0.0395 * nl) + 0.0078 * ns], [0.0056 * ns, 0.0050, 0.0054 * ns], skin, { q: 1, rough: 0.55, sss: 1, d: 1 });
    H.s([s * 0.0050 * ns, ey - 0.0462 * nl, nz(ey - 0.0462 * nl) + 0.0112 * ns], [0.0028, 0.0016, 0.0024], mixHex(skin, 0x2a0e0a, 0.62), { q: 0, d: 1 });
  }
  // ---- mouth
  const my = ey - 0.0775 * lf - (o.mouthY || 0), sm = o.smile == null ? 0.45 : o.smile, sk = o.smirk || 0, mw = (0.0285 + (o.mouthW || 0)) * W;
  const lp = (dy, k) => [-1, -0.5, 0, 0.5, 1].map((u) => { const x = u * mw, y = my + dy + sm * 0.0052 * u * u + sk * 0.0042 * u + (k && abs(u) < 0.6 ? k * (1 - abs(u) * 1.2) : 0); return [x, y, HF(rows, x, y) + 0.0010]; });
  if (o.grin) { // open smile: dark mouth, teeth
    const gy = my - 0.0026, gz = HF(rows, 0, gy);
    H.s([0, gy, gz - 0.0016], [mw * 0.88, 0.0090, 0.0036], 0x4a1612, { q: 1, d: 1 });
    H.s([0, my + 0.0018, gz - 0.0002], [mw * 0.74, 0.0036, 0.0030], 0xf6f2ea, { q: 1, rough: 0.3, d: 1 });
  }
  H.sweep(lp(0.0017, 0.0008), [0.0010, 0.0024, 0.0026, 0.0024, 0.0010], [0.0012, 0.0030, 0.0032, 0.0030, 0.0012], lipC, { ts: 6, rs: 4, round: true, rough: 0.4, d: 1 });
  H.sweep(lp(-0.0075, 0), [0.0010, 0.0028, 0.0034, 0.0028, 0.0010], [0.0012, 0.0034, 0.0040, 0.0034, 0.0012], mixHex(lipC, 0xffffff, 0.08), { ts: 6, rs: 4, round: true, rough: 0.34, d: 1 });
  H.sweep(lp(-0.0010, 0), [0.0008, 0.0022, 0.0025, 0.0022, 0.0008], [0.0030, 0.0040, 0.0046, 0.0040, 0.0030], 0x2a0f12, { ts: 8, rs: 4, d: 1 }); // the mouth is one inked stroke
  if (sm > 0.2) for (const s of [1, -1]) H.s([s * (mw + 0.0032), my + sm * 0.0052 + 0.0008 + sk * 0.0042 * s, HF(rows, s * (mw + 0.003), my) + 0.0002], [0.0022, 0.0030, 0.0014], mixHex(skin, 0x7a2e24, 0.28), { q: 0, d: 1 });
  if (o.age) for (const s of [1, -1]) { // character lines: nose wing -> mouth corner (laugh lines)
    const p0 = [s * 0.0215, ey - 0.036 * nl], p2 = [s * (mw + 0.0085), my + 0.0030], p1 = [(p0[0] + p2[0]) * 0.5 + s * 0.004, (p0[1] + p2[1]) * 0.5];
    H.sweep([p0, p1, p2].map(([x, y]) => [x, y, HF(rows, x, y) + 0.0007]), 0.0011 * o.age, 0.0012 * o.age, mixHex(skin, 0x5a2a20, 0.32), { ts: 5, rs: 3, rough: 0.6, d: 1 });
  }
  // ears
  const earS = (o.earS || 1) * 0.95;
  for (const s of [1, -1]) {
    const r = ringAt(rows, -0.03), px = s * (r.rx - 0.001);
    H.s([px, -0.030, r.cz - 0.004], [0.0085, 0.0215 * earS, 0.0135 * earS], skin, { q: 1, r: [0, s * 0.28, s * 0.08], rough: 0.58, sss: 1, d: 1 });
    H.s([px + s * 0.0035, -0.030, r.cz - 0.002], [0.0045, 0.0145 * earS, 0.0085 * earS], skinD, { q: 0, r: [0, s * 0.28, s * 0.08], rough: 0.6, d: 1 });
  }
  // neck (torso frame), blended to the head bone near the top so it follows nods
  const nk = o.neckR || 0.058 * (1 - f * 0.1), T_ = S.P.torso;
  T_.loft([{ y: 0.42, rx: nk * 1.1, rz: nk * 1.08, cz: -0.004, k: 0.9 }, { y: 0.50, rx: nk, rz: nk * 1.02, cz: 0.002 }, { y: 0.58, rx: nk * 0.95, rz: nk * 0.97, cz: 0.01 }, { y: 0.66, rx: nk * 0.94, rz: nk * 0.96, cz: 0.016, k: 0.78 }], skin, { nu: 14, bw: bwY(S.head, 0.54, 0.64), rough: 0.58, sss: 1 });
  return rows;
}
// a shell hugging the skull (hair, hood, helmet, cap): lower edge low(theta) (theta 0 = front, +pi/2 = the character's left), top y, scale sc, bulge vol, v exponent pw. o.streak(theta, v) -> brightness
function headShell(S, P, col, o) {
  const rows = S.face.rows, top = o.top == null ? rows[rows.length - 1].y - 0.0005 : o.top, nu = o.nu || 32, nv = o.nv || 8;
  const sc = o.sc || 1.05, st = o.streak, pw = o.pw || 0.85;
  P.surf(nu, nv, (u, v, out) => {
    const th = u * PI * 2, low = o.low(th), t = Math.pow(v, pw), y = lerp(low, o.topF ? o.topF(th) : top, t), r = ringAt(rows, y), vs = sc + (o.vol || 0) * sin(PI * Math.min(1, v * 1.1)) + (o.back ? o.back * max(0, -cos(th)) * sin(PI * v) : 0), e = 2 / r.n;
    out[0] = r.rx * vs * sgp(sin(th), e); out[1] = y * (o.ys || 1) + (o.lift || 0) * sin(PI * v); out[2] = r.cz + (o.sz || 1) * r.rz * vs * sgp(cos(th), e); out[3] = st ? st(th, v) : 1;
  }, col, { wrap: true, rough: o.rough == null ? 0.7 : o.rough, metal: o.metal || 0, sh: o.sh });
}
const hairStreak = (k, a) => (th, v) => 1 - a + a * (0.5 + 0.5 * sin(th * k + 4 * sin(v * 6 + th * 2))) * (0.75 + 0.5 * v);
const smoothPath = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
// ---- styleS2 hair: a smooth base cap + CHUNKY sculpted locks (rounded, tapering to a point) with a soft highlight band; no strands, no streaks
const hairSh = (x, y, z, nx, ny, nz) => 0.72 + 0.62 * Math.exp(-(((ny * 0.85 + nz * 0.5 - 0.62) / 0.30) ** 2)) - 0.12 * max(0, -ny); // highlight band where the normal tilts ~40 deg up / forward
function skp(rows, th, y, sc) { const r = ringAt(rows, y), e = 2 / r.n; return [r.rx * sc * sgp(sin(th), e), y, r.cz + r.rz * sc * sgp(cos(th), e)]; } // a point on a shell hugging the skull (th 0 = front, + = the character's left)
// one lock: root a, mid b, tip c = [theta, y, shell scale]; w = half width, t = half thickness; fl = tip flick [dx, dy, dz]. LOD0 only (the base cap carries the silhouette far away)
function lock(S, P, col, a, b, c, w, t, fl, o) {
  if (S.skip || S.lod) return;
  const rows = S.face.rows, p0 = skp(rows, a[0], a[1], a[2]), p1 = skp(rows, b[0], b[1], b[2]), p2 = skp(rows, c[0], c[1], c[2]);
  if (fl) { p2[0] += fl[0]; p2[1] += fl[1]; p2[2] += fl[2]; }
  w *= 1.18; t *= 1.12; // round 2: fuller clumps
  const tp = o && o.tip != null ? o.tip : 0.05;
  P.sweep([p0, p1, p2], [w * 0.55, w, w * 0.62, w * tp], [t * 0.85, t, t * 0.75, t * Math.max(0.12, tp * 0.8)], col, Object.assign({ ts: 5, rs: 5, up: [p1[0], p1[1] * 0.4, p1[2]], round: true, rough: 0.62, sh: hairSh, d: 1 }, o || {}));
}
// a fringe: n chunky locks across the forehead under a hat / cap rim; y0 = rim height (roots hidden under it), len = how far they hang, sw = sideways sweep, alternate colours
function fringe(S, P, cols, n, th0, th1, y0, len, sw, w) {
  for (let i = 0; i < n; i++) {
    const th = lerp(th0, th1, n === 1 ? 0.5 : i / (n - 1)), d = (i - (n - 1) / 2) * sw, l = len * (0.8 + 0.4 * ((i * 7) % 3) / 2);
    lock(S, P, cols[i % cols.length], [th, y0 + 0.004, 1.07], [th + d * 0.5, y0 - l * 0.45, 1.098], [th + d, y0 - l, 1.078], w, 0.0105, [0, 0, 0.004], { tip: 0.4 });
  }
}
// a rounded clump (curls, short hair)
const clump = (S, P, col, th, y, sc, r, q) => { if (S.skip || S.lod) return; const p = skp(S.face.rows, th, y, sc); P.s(p, [r, r * 0.9, r], col, { q: q == null ? 2 : q, rough: 0.42, sh: hairSh, d: 1 }); };

// ------------------------------------------------------------------ limbs
// round 8 V2: READABLE LOW-POLY HANDS WITH FINGER BONES. Palm + four separate chunky fingers (2 phalanges each, own bones) + a two-bone thumb on the thumb side (+z). The bones live under the hand
// bone (so the aim / glide IK, the wrist twist and the chunk bake are untouched) and are posed in animateHero (handPose): fist, grip (gun / glider bar), relaxed, open (spread). Rest pose = open hand.
// Frame (hand bone, y down the arm): the fingers hang along -y, palm side = +d * x (d = -s: the inner side), thumb on +z. Same triangle budget as the old mitten (~500 / hand; LOD1 keeps the palm only).
const FING = [ // index (thumb side) ... pinky: knuckle z, proximal / distal length, radius, spread weight
  { z: 0.0345, p: 0.038, d: 0.032, r: 0.0140, sp: 1.0 }, { z: 0.0118, p: 0.043, d: 0.035, r: 0.0145, sp: 0.35 }, { z: -0.0118, p: 0.040, d: 0.033, r: 0.0140, sp: -0.35 }, { z: -0.0335, p: 0.031, d: 0.027, r: 0.0126, sp: -1.0 }];
function handBuild(S, s, o) {
  const k = s > 0 ? 'L' : 'R', hd = S.P['hand' + k], hb = S.arm[k].hand, d = -s, col = o.glove || o.skin, ro = o.glove ? 0.7 : 0.6;
  const g = 1.14 * (1 + ((o.hs || 1) - 1) * 0.5), yK = -0.07 * g; // g = hand scale, yK = the knuckle line
  const H = { d, f: [], t: [] };
  // palm: wrist (inside the cuff) -> knuckle pad, closed by a rounded end
  hd.loft([{ y: 0.126, rx: 0.0180 * g, rz: 0.0300 * g }, { y: 0.074, rx: 0.0200 * g, rz: 0.0320 * g }, { y: 0.034 * g, rx: 0.0225 * g, rz: 0.0385 * g }, { y: -0.004 * g, rx: 0.0236 * g, rz: 0.0440 * g },
    { y: -0.040 * g, rx: 0.0228 * g, rz: 0.0462 * g }, { y: yK - 0.004, rx: 0.0200 * g, rz: 0.0440 * g }, { y: yK - 0.014, rx: 0.0130 * g, rz: 0.0300 * g }, { y: yK - 0.020, rx: 0.0030 * g, rz: 0.0060 * g }], col, { nu: 10, sub: 1, rough: ro });
  hd.s([d * 0.013 * g, -0.034 * g, 0.034 * g], [0.0185 * g, 0.034 * g, 0.0185 * g], col, { q: 0, rough: ro, d: 1 }); // thenar pad under the thumb
  for (let i = 0; i < 4; i++) {
    const F = FING[i], kb = S.group(hb, 0, yK, F.z * g), jb = S.group(kb, 0, -F.p * g, 0), r = F.r * g;
    kb.matrixAutoUpdate = jb.matrixAutoUpdate = false; kb.updateMatrix(); jb.updateMatrix(); // finger bones are only recomputed when the pose changes (handApply): the CPU cost of 20 extra bones per hero stays near zero while the hands rest
    H.f.push([kb, jb]);
    const pa = S.part('fa' + k + i, kb), pb = S.part('fb' + k + i, jb);
    pa.sweep([[0, 0, 0], [0, -F.p * g, 0]], [r * 0.94, r * 0.9], [r, r * 0.95], col, { ts: 1, rs: 5, up: [0, 0, 1], round: true, rough: ro, d: 1 });
    pb.sweep([[0, 0, 0], [0, -F.d * g, 0]], [r * 0.9, r * 0.74], [r * 0.95, r * 0.8], col, { ts: 1, rs: 5, up: [0, 0, 1], round: true, rough: ro, d: 1 });
  }
  { // thumb: base bone on the thumb side of the palm, splayed forward + toward the palm at rest
    const t1 = S.group(hb, d * 0.014 * g, -0.016 * g, 0.036 * g), L1 = 0.036 * g, L2 = 0.031 * g, t2 = S.group(t1, 0, -L1, 0);
    t1.rotation.set(-0.55, 0, d * 0.42); H.t = [t1, t2]; t1.matrixAutoUpdate = t2.matrixAutoUpdate = false; t1.updateMatrix(); t2.updateMatrix();
    S.part('ta' + k, t1).sweep([[0, 0, 0], [0, -L1, 0]], [0.0150 * g, 0.0135 * g], [0.0160 * g, 0.0140 * g], col, { ts: 1, rs: 5, up: [1, 0, 0], round: true, rough: ro, d: 1 });
    S.part('tb' + k, t2).sweep([[0, 0, 0], [0, -L2, 0]], [0.0135 * g, 0.0108 * g], [0.0142 * g, 0.0112 * g], col, { ts: 1, rs: 5, up: [1, 0, 0], round: true, rough: ro, d: 1 });
  }
  S.hands = S.hands || {}; S.hands[k] = H;
  if (o.cuffH) hd.band(0.085, 0.0345 * g, 0.0350 * g, Math.min(o.cuffH, 0.05), 0.0045, o.cuff || col, { cx: 0, nu: 14 }); // wrist band (round 8 V2: sized to sit just outside the arm skin; the palm is no longer offset from the arm axis)
}
// arm: sleeve / skin shells over the whole arm, smooth-blended at the elbow. o: skin, sleeve (hex | null), sleeveEnd (y, default the wrist), r (thickness), cuff (hex), cuffH, glove (hex), fa (fold amount), rolled, rough, metal
function armBuild(S, s, o) {
  const k = s > 0 ? 'L' : 'R', sh = S.P['sh' + k], el = S.P['el' + k], ar = o.r || 1, fem = o.fem ? 0.92 : 1, bw = bwY(S.arm[k].el, -0.265, -0.335), skin = o.skin;
  const sec = (e) => [{ y: 0.056, r: 0.012 }, { y: 0.047, r: 0.036 }, { y: 0.024, r: 0.052 }, { y: -0.03, r: 0.057 }, { y: -0.12, r: 0.051 }, { y: -0.23, r: 0.043 }, { y: -0.30, r: 0.041 }, { y: -0.39, r: 0.043 }, { y: -0.48, r: 0.035 }, { y: -0.565, r: 0.028 }].map((q) => { const fb = 1 + 0.13 * sstep(-0.24, -0.40, q.y); return { y: q.y, rx: (q.r * 0.95 * fb + e) * ar * fem, rz: (q.r * fb + e) * ar * fem }; });
  const end = o.sleeveEnd == null ? -0.56 : o.sleeveEnd;
  if (o.sleeve == null || end > -0.5) sh.loft(sec(0), skin, { nu: 12, sub: 1, bw, rough: 0.62, sh: o.skinSh, cap: 't' });
  if (o.sleeve != null) {
    const sc = sec(o.sT == null ? 0.0075 : o.sT).filter((q) => q.y >= end - 0.06);
    if (sc.length && end < 0.04) { const last = sc[sc.length - 1]; if (last.y > end) sc.push({ y: end, rx: last.rx * 0.9, rz: last.rz * 0.9 }); else last.y = end; }
    sh.loft(sc, o.sleeve, { cap: 't', nu: 14, sub: 1, bw, rough: o.sRough == null ? 0.85 : o.sRough, metal: o.sMetal || 0, fold: o.fa === 0 ? null : foldFn([[-0.30, 0.09, 55], [-0.05, 0.05, 35]], 0.04 * (o.fa == null ? 1 : o.fa), s), fk: 3, sh: o.sSh });
    if (o.cuffH) { const wy = max(end, -0.56) + o.cuffH * 0.5 - 0.004, q = sec(o.sT == null ? 0.0075 : o.sT); let rx = q[q.length - 1].rx, rz = q[q.length - 1].rz; for (let i = 0; i < q.length - 1; i++) if (wy <= q[i].y && wy >= q[i + 1].y) { const f = (q[i].y - wy) / (q[i].y - q[i + 1].y); rx = lerp(q[i].rx, q[i + 1].rx, f); rz = lerp(q[i].rz, q[i + 1].rz, f); } el.band(wy + K.a1, rx + 0.003, rz + 0.003, o.cuffH, o.cT || 0.0045, o.cuff || o.sleeve, { rough: 0.8, metal: o.cMetal || 0, nu: 24 }); }
  }
  handBuild(S, s, o);
}
// leg: trousers shell (thigh frame) blended to the knee bone and to the hips at the top. o: pant, skin (bare legs), r, fa, hem (y), baggy, rough, metal
function legBuild(S, s, o) {
  const k = s > 0 ? 'L' : 'R', th = S.P['th' + k], lr = o.r || 1, fem = o.fem ? 0.93 : 1, bg = o.baggy || 0;
  const bw = (x, y) => (y > -0.06 ? [S.hips, sstep(-0.06, 0.07, y)] : [S.leg[k].kn, sstep(-0.50, -0.58, y)]); // hips at the top, knee bone below the knee
  const base = [{ y: 0.08, r: 0.100, c: 0 }, { y: -0.10, r: 0.094 }, { y: -0.25, r: 0.082 }, { y: -0.43, r: 0.061, c: -0.002 }, { y: -0.56, r: 0.062, c: -0.008 }, { y: -0.70, r: 0.049 }, { y: -0.80, r: 0.041 }];
  const secs = (e, bgs) => base.map((q) => { const cf = 1 + 0.12 * sstep(-0.46, -0.64, q.y); return { y: q.y, rx: (q.r * cf + e + bgs * 0.012) * lr * fem, rz: (q.r * 1.03 * cf + e + bgs * 0.014) * lr * fem, cz: q.c || 0 }; });
  if (o.skin) th.loft(secs(0, 0), o.skin, { nu: 12, sub: 2, bw, rough: 0.62 });
  if (o.pant != null) {
    const end = o.hem == null ? -0.80 : o.hem, sc = secs(o.pT == null ? 0.007 : o.pT, bg).filter((q) => q.y >= end - 0.1);
    const last = sc[sc.length - 1]; if (last.y > end) sc.push({ y: end, rx: last.rx * 0.97, rz: last.rz * 0.97, cz: last.cz }); else last.y = end;
    th.loft(sc, o.pant, { nu: 14, sub: 2, bw, rough: o.rough == null ? 0.85 : o.rough, metal: o.metal || 0, fold: o.fa === 0 ? null : foldFn([[-0.43, 0.10, 60], [-0.62, 0.07, 48], [-0.1, 0.07, 36]], (0.045 + bg * 0.05) * (o.fa == null ? 1 : o.fa), s), fk: 3, sh: o.sh });
  }
}
// footwear. o: type 'sneaker' | 'boot' | 'heavy' | 'astro', col, sole, toe, lace, collar, shaft (y of the boot top in the knee frame), cuff
function shoeBuild(S, s, o) {
  const k = s > 0 ? 'L' : 'R', ft = S.P['ft' + k], kn = S.P['kn' + k], col = o.col, sole = o.sole || 0x1c1a1a, ty = o.type || 'sneaker', hv = ty === 'heavy' || ty === 'astro', st = (hv ? 0.04 : 0.032) * 1.25, fem = o.fem ? 0.93 : 1, sk = o.rough == null ? 0.8 : o.rough;
  const FW = 1.25, FL = 1.1, FH = 1.12; // styleS2 round 2: chunky boots / sneakers (+25 % wide, a little longer and taller, a thicker sole)
  const W = (hv ? 0.050 : 0.046) * fem * FW, sy = -0.08 + st / 2;
  ft.loft([{ y: -0.092 * FL, rz: 0.034 * fem * FW, rx: st / 2 - 0.004, cx: sy }, { y: -0.07 * FL, rz: W * 0.92, rx: st / 2, cx: sy }, { y: 0.0, rz: W, rx: st / 2, cx: sy }, { y: 0.12 * FL, rz: W * 1.0, rx: st / 2, cx: sy }, { y: 0.19 * FL, rz: W * 0.92, rx: st / 2, cx: sy }, { y: 0.235 * FL, rz: W * 0.6, rx: st / 2 - 0.003, cx: sy }, { y: 0.248 * FL, rz: 0.012, rx: 0.004, cx: sy }], sole, { ax: 'z', nu: 12, rough: 0.9 });
  const u0 = -0.08 + st - 0.004, toeH = (ty === 'boot' ? 0.026 : hv ? 0.034 : 0.03) * FH;
  ft.loft([{ y: -0.082 * FL, rz: 0.033 * fem * FW, rx: 0.052 * FH, cx: u0 + 0.032 }, { y: -0.05 * FL, rz: (W - 0.005) * 0.94, rx: 0.058 * FH, cx: u0 + 0.040 }, { y: 0.02 * FL, rz: (W - 0.004), rx: 0.052 * FH, cx: u0 + 0.030 }, { y: 0.10 * FL, rz: W - 0.004, rx: 0.040 * FH, cx: u0 + 0.014 }, { y: 0.17 * FL, rz: W - 0.010, rx: toeH, cx: u0 + 0.004 }, { y: 0.222 * FL, rz: W * 0.62, rx: toeH * 0.78, cx: u0 + 0.0 }, { y: 0.240 * FL, rz: 0.012, rx: 0.008, cx: u0 - 0.002 }], col, { ax: 'z', nu: 14, sub: 1, rough: sk, metal: o.metal || 0 });
  if (o.toe) ft.loft([{ y: 0.15 * FL, rz: W - 0.008, rx: toeH * 0.9, cx: u0 + 0.004 }, { y: 0.20 * FL, rz: W * 0.78, rx: toeH * 0.86, cx: u0 + 0.001 }, { y: 0.236 * FL, rz: W * 0.5, rx: toeH * 0.7, cx: u0 - 0.001 }], o.toe, { ax: 'z', nu: 12, rough: sk, metal: o.metal || 0 });
  if (ty === 'sneaker' || ty === 'heavy') { // collar + tongue + laces
    ft.s([0, 0.012, 0.038 * FL], [0.028 * fem * FW, 0.04 * FH, 0.02], mixHex(col, 0xffffff, 0.2), { q: 1, r: [0.5, 0, 0], rough: 0.9 });
    for (let i = 0; i < 4; i++) ft.cap([0, 0.036 - i * 0.013, (0.056 + i * 0.016) * FL], 0.0042, 0.056 * fem * FW, o.lace || 0xf0eee8, { cs: 1, rad: 4, r: [0, 0, PI / 2 + (i % 2 ? 0.2 : -0.2)], rough: 0.9, d: 1 });
    ft.t([0, -0.004, -0.004], 0.037 * fem * 1.18, 0.0088, o.collar || mixHex(col, 0x000000, 0.3), { rs: 3, ts: 12, r: [PI / 2 - 0.2, 0, 0], rough: 0.9 });
    if (o.heelTab) ft.box([0, 0.0, -0.067 * FL], [0.008, 0.026, 0.006], o.heelTab, { n: 3 });
  }
  if (ty === 'boot' || ty === 'astro') { // shaft in the shin frame
    const top = o.shaft == null ? -0.12 : o.shaft, bw = bwY(S.leg[k].ft, -0.36, -0.42), SW = 1.12;
    kn.loft([{ y: top, rx: 0.066 * fem * SW, rz: 0.068 * fem * SW, cz: -0.004 }, { y: top - 0.04, rx: 0.062 * fem * SW, rz: 0.064 * fem * SW, cz: -0.004 }, { y: (top - 0.40) * 0.5 - 0.04, rx: 0.056 * fem * SW, rz: 0.058 * fem * SW }, { y: -0.40, rx: 0.052 * fem * SW, rz: 0.056 * fem * SW, cz: 0.002 }], col, { nu: 14, sub: 2, rough: sk, metal: o.metal || 0, fold: foldFn([[top - 0.08, 0.06, 90], [-0.3, 0.07, 70]], 0.03, s), fk: 2 });
    if (o.cuff) kn.band(top - 0.012, 0.0655 * fem * SW, 0.068 * fem * SW, 0.05, 0.007, o.cuff, { cz: -0.004, rough: 0.7 });
    if (ty === 'boot') { kn.band(-0.30, 0.056 * fem * SW, 0.060 * fem * SW, 0.018, 0.004, sole, { rough: 0.7 }); }
  }
}
// a pelvis shell in the hips frame (trousers / suit): includes the seat; a belt on top
function pelvisBuild(S, col, o) {
  o = o || {}; const w = o.w || 1, fem = o.fem ? 1.04 : 1;
  const prow = [{ y: -0.105, rx: 0.115 * w, rz: 0.088 }, { y: -0.06, rx: 0.160 * w * fem, rz: 0.108, cz: -0.012 }, { y: 0.0, rx: 0.168 * w * fem, rz: 0.113, cz: -0.012 }, { y: 0.06, rx: 0.160 * w * fem, rz: 0.105, cz: -0.006 }, { y: 0.10, rx: 0.152 * w, rz: 0.099 }];
  S.P.hips.loft(o.top == null ? prow : prow.filter((q) => q.y <= o.top), col, // round 8 V2: o.top ends the shell lower (Sparkle: the trousers no longer poke through the hoodie hem)
    { nu: 18, sub: 1, rough: o.rough == null ? 0.85 : o.rough, metal: o.metal || 0, bw: bwY(S.torso, 0.06, 0.12) });
}
// torso sections (torso frame, y = 0 at the waist). o.w width, o.d depth, o.belly, o.bust, e (offset for garments)
function torsoSecs(o, e) {
  o = o || {}; e = e || 0; const w = o.w || 1, d = o.d || 1, b = o.belly || 0, bu = o.bust || 0, sh = o.sh == null ? 1 : o.sh;
  return [
    { y: -0.12, rx: 0.156 * w + e, rz: 0.100 * d + e }, { y: -0.06, rx: 0.158 * w + e, rz: 0.103 * d + b * 0.5 + e }, { y: 0.0, rx: 0.148 * w + e, rz: 0.098 * d + b + e },
    { y: 0.10, rx: 0.152 * w + e, rz: 0.100 * d + b * 0.85 + e }, { y: 0.20, rx: 0.172 * w + e, rz: 0.108 * d + b * 0.35 + bu * 0.4 + e, cz: bu * 0.008 },
    { y: 0.29, rx: 0.188 * w * sh + e, rz: 0.116 * d + bu + e, cz: bu * 0.014 }, { y: 0.36, rx: 0.197 * w * sh + e, rz: 0.108 * d + bu * 0.5 + e }, { y: 0.42, rx: 0.198 * w * sh + e, rz: 0.090 * d + e },
    { y: 0.475, rx: 0.125 * w + e * 0.6, rz: 0.075 * d + e * 0.6 }, { y: 0.515, rx: 0.07, rz: 0.066 },
  ];
}
function torsoBuild(S, col, o, e) {
  o = o || {};
  S.P.torso.loft(torsoSecs(o, e || 0), col, { nu: o.nu || 20, sub: 1, rough: o.rough == null ? 0.85 : o.rough, metal: o.metal || 0, bw: bwY(S.hips, 0.10, -0.12), fold: o.fold, fk: 3, sh: o.sh2, cap: 't' });
}

// ================================================================== outfit helpers
const tRing = (o, y, e) => { // interpolated torso ring at height y (torso frame)
  const sc = torsoSecs(o, e || 0);
  for (let i = 0; i < sc.length - 1; i++) if (y <= sc[i + 1].y) { const f = cl((y - sc[i].y) / (sc[i + 1].y - sc[i].y), 0, 1), a = sc[i], b = sc[i + 1]; return { rx: lerp(a.rx, b.rx, f), rz: lerp(a.rz, b.rz, f), cz: lerp(a.cz || 0, b.cz || 0, f) }; }
  const l = sc[sc.length - 1]; return { rx: l.rx, rz: l.rz, cz: l.cz || 0 };
};
const tZ = (o, x, y, e) => { const r = tRing(o, y, e), q = 1 - (x / r.rx) * (x / r.rx); return r.cz + r.rz * Math.sqrt(max(q, 0.0004)); }; // front surface z
const tEdge = (o, th, e, y0, y1, n) => smoothPath(n, (t) => { const y = lerp(y0, y1, t), r = tRing(o, y, e); return [r.rx * sin(th), y, r.cz + r.rz * cos(th)]; });
// hairline / lower edge by angle (0 = front): front, side (above the ear), back
const lowEdge = (front, side, back, a1, a2) => (th) => {
  const a = abs(((th + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI), A1 = a1 || 0.75, A2 = a2 || 1.8;
  return a < A1 ? lerp(front, side, sstep(A1 * 0.4, A1, a) * 0.5 + sstep(0, A1, a) * 0.5) : a < A2 ? lerp(side, back, sstep(A1, A2, a)) : back;
};
// a flared skirt / coat panel hanging from the hips (sway group). th0..th1 (0 = front), L length, (rx0, rz0) -> (rx1, rz1) flare, trim colour on the hem and the side edges
function panel(P, o) {
  const th0 = o.th0, th1 = o.th1, L = o.L, cz = o.cz || 0, fold = o.fold == null ? 0.014 : o.fold;
  const pos = (u, v) => { const th = lerp(th0, th1, u), f = Math.pow(v, 1.25), rx = lerp(o.rx0, o.rx1, f), rz = lerp(o.rz0, o.rz1, f), m = 1 + fold * sin(th * (o.fq || 9) + 2 * v) * v; return [rx * m * sin(th), o.y0 - v * L, cz + rz * m * cos(th)]; };
  P.surf(o.nu || 12, o.nvv || 6, (u, v, out) => { const p = pos(u, v); out[0] = p[0]; out[1] = p[1]; out[2] = p[2]; out[3] = 1 - 0.2 * v * v; }, o.col, { rough: o.rough == null ? 0.85 : o.rough, metal: o.metal || 0, bw: o.bw });
  // inner lining (visible from behind / the open side): same surface, flipped, a little inside
  P.surf(o.nu || 12, o.nvv || 6, (u, v, out) => { const p = pos(1 - u, v); out[0] = p[0] * 0.985; out[1] = p[1]; out[2] = p[2] * 0.985 + (cz ? 0 : 0); out[3] = 0.72; }, o.lining || mixHex(o.col, 0x000000, 0.35), { rough: 0.9, bw: o.bw });
  if (o.trim) {
    const hem = smoothPath(8, (t) => { const p = pos(t, 1); return [p[0], p[1] + 0.002, p[2]]; });
    P.sweep(hem, 0.0085, 0.0085, o.trim, { ts: 8, rs: 4, rough: o.trimRough || 0.55, metal: o.trimMetal || 0, bw: o.bw }); // (style3W1: the trim is skinned like the cloth, it no longer stays behind on the hips)
    if (o.edges) for (const u of [0, 1]) P.sweep(smoothPath(5, (t) => pos(u, t)), 0.006, 0.006, o.trim, { ts: 5, rs: 4, rough: o.trimRough || 0.55, metal: o.trimMetal || 0, bw: o.bw });
  }
}
// a small star decal (flat extruded poly), a ring of buttons, a strap that hugs the torso
const button = (P, p, r, col, o) => P.s(p, [r, r, r * 0.55], col, Object.assign({ q: 6, rough: 0.35, metal: 0.5 }, o || {}));
function strap(P, pts, w, th, col, o) { P.sweep(pts, w, th, col, Object.assign({ ts: pts.length + 2, rs: 4, up: [0, 0, 1], rough: 0.7 }, o || {})); }
// seam / piping line along a path
const seam = (P, pts, col, r, o) => P.sweep(pts, r || 0.0028, r || 0.0028, col, Object.assign({ ts: max(4, pts.length), rs: 3, rough: 0.8 }, o || {}));

// ================================================================== heroes
function heroCaptain(S, v) {
  const C = v ? { coat: 0x1f3a6e, trim: 0xc9d2e2, shirt: 0xe6e8ee, vest: 0x1d2330, pants: 0x2b2d38, boot: 0x2a2a32, leather: 0x4a3a30, hat: 0x20232c, feather: 0xf2f2f6, hair: 0x2c2c34, rope: 0xd8d0b8, lining: 0x121a34, sole: 0x18181c }
    : { coat: 0x8a2a34, trim: 0xd2a94a, shirt: 0xe9dfc8, vest: 0x2c2a30, pants: 0x3b343a, boot: 0x5a3a22, leather: 0x6a4426, hat: 0x2b2529, feather: 0x2fb8a8, hair: 0x3a2418, rope: 0xcfb98a, lining: 0x4a1218, sole: 0x24160e };
  const skin = 0xd7a07c, TO = { w: 1.03 }, T_ = S.P.torso, HD = S.P.head, rows0 = null;
  const rows = headBuild(S, { skin, f: 0, jaw: 0.9, w: 1.04, chin: 0.96, cw: 0.01, iris: 0x7a4c22, brow: C.hair, browT: 1.4, browAng: 0.04, browArch: 1.25, stub: 0.5, smile: 0.4, smirk: 0.45, ns: 1.1, noseL: 1.1, lash: 1, eyeS: 1.0, eyeH: 0.96, lid: 0.84, age: 1.0, blush: 0.6, tone: [1, 0.98, 0.97], earS: 1.0 });
  pelvisBuild(S, C.pants); torsoBuild(S, C.shirt, Object.assign({ nu: 14 }, TO), 0);
  // waistcoat, jabot, coat (open in front), stand collar, lapels
  T_.loft(torsoSecs(TO, 0.006).filter((q) => q.y >= -0.06 && q.y <= 0.42), C.vest, { a0: -1.05, a1: 1.05, nu: 10, sub: 1, rough: 0.8, bw: bwY(S.hips, 0.10, -0.12) });
  for (let i = 0; i < 6; i++) { const y = 0.34 - i * 0.07; button(T_, [0, y, tZ(TO, 0, y, 0.006) + 0.003], 0.0062, C.trim); }
  for (let i = 0; i < 4; i++) T_.s([0, 0.405 - i * 0.032, tZ(TO, 0, 0.405 - i * 0.032, 0.006) + 0.008], [0.032 - i * 0.004, 0.02, 0.016], mixHex(C.shirt, 0xffffff, 0.3), { q: 0, rough: 0.9 });
  T_.loft(torsoSecs(TO, 0.02), C.coat, { a0: 0.5, a1: PI * 2 - 0.5, nu: 16, sub: 1, rough: 0.88, bw: bwY(S.hips, 0.10, -0.12), fold: foldFn([[0.1, 0.1, 38], [0.36, 0.06, 50]], 0.02, 1), fk: 3 });
  for (const th of [0.5, PI * 2 - 0.5]) seam(T_, tEdge(TO, th, 0.021, -0.11, 0.425, 8), C.trim, 0.0042, { rough: 0.4, metal: 0.5 });
  T_.loft([{ y: 0.395, rx: 0.121, rz: 0.099 }, { y: 0.455, rx: 0.095, rz: 0.086 }, { y: 0.51, rx: 0.087, rz: 0.083 }], C.coat, { a0: 0.62, a1: PI * 2 - 0.62, nu: 16, sub: 2, rough: 0.88 });
  seam(T_, smoothPath(8, (t) => { const th = lerp(0.62, PI * 2 - 0.62, t); return [0.087 * sin(th), 0.512, -0.0 + 0.083 * cos(th)]; }), C.trim, 0.0048, { rough: 0.4, metal: 0.5 });
  for (const s of [1, -1]) {
    T_.s([s * 0.082, 0.35, tZ(TO, s * 0.082, 0.35, 0.02) - 0.003], [0.052, 0.105, 0.013], C.coat, { q: 1, r: [0, -s * 0.5, s * 0.34], rough: 0.88 });
    seam(T_, [[s * 0.045, 0.43, tZ(TO, s * 0.045, 0.43, 0.02) + 0.006], [s * 0.095, 0.34, tZ(TO, s * 0.095, 0.34, 0.02) + 0.01], [s * 0.124, 0.24, tZ(TO, s * 0.124, 0.24, 0.02) + 0.004]], C.trim, 0.0032, { rough: 0.4, metal: 0.4 });
    for (const y of [0.2, 0.09, -0.02]) { const r = tRing(TO, y, 0.02); button(T_, [s * r.rx * sin(0.5) * 0.96, y, r.cz + r.rz * cos(0.5) * 0.99 + 0.004], 0.0085, C.trim); }
  }
  // coat skirt: front-open panels on swaying groups (they stay outside the legs)
  const mk = (th0, th1, sw) => { const g = S.group(S.hips, 0, 0, 0), P = S.part('coat' + th0.toFixed(1), g); panel(P, { th0, th1, L: 0.5, y0: 0.025, rx0: 0.205, rz0: 0.132, rx1: 0.275, rz1: 0.215, cz: -0.012, col: C.coat, lining: C.lining, trim: C.trim, edges: false, nu: 7, nvv: 3, trimMetal: 0.5, trimRough: 0.4 }); S.addSway(g, sw); };
  mk(0.5, 2.15, { bx: 0.02, run: 0.28, air: 0.5, ax: 0.015, f: 2.6, kick: 0.75, lift: 0.5 }); mk(-2.15, -0.5, { bx: 0.02, run: 0.28, air: 0.5, ax: 0.015, f: 2.6, p: 1, kick: 0.75, lift: 0.5 });
  mk(2.2, 3.05, { bx: 0.04, run: 0.55, air: 0.8, ax: 0.03, f: 3.1, kick: 1.0 }); mk(3.23, 4.08, { bx: 0.04, run: 0.55, air: 0.8, ax: 0.03, f: 3.1, p: 2, kick: 1.0 });
  // belt, buckle, pouch, rope, baldric
  const br = tRing(TO, -0.045, 0.021); T_.band(-0.045, br.rx, br.rz, 0.055, 0.011, C.leather, { cz: br.cz, nu: 24, rough: 0.55 });
  T_.box([0, -0.045, br.cz + br.rz + 0.016], [0.032, 0.03, 0.007], C.trim, { n: 4, rough: 0.3, metal: 0.8 });
  T_.box([0, -0.045, br.cz + br.rz + 0.019], [0.019, 0.017, 0.006], C.coat, { n: 4, rough: 0.4 });
  T_.box([0.168, -0.07, 0.035], [0.034, 0.052, 0.04], C.leather, { n: 3.2, r: [0, 0.2, -0.08], rough: 0.6 }); T_.box([0.172, -0.045, 0.036], [0.036, 0.016, 0.042], mixHex(C.leather, 0x000000, 0.2), { n: 3, r: [0, 0.2, -0.08], rough: 0.6 });
  T_.t([-0.17, -0.07, 0.025], 0.042, 0.011, C.rope, { rs: 5, ts: 14, r: [0, PI / 2, 0.2], rough: 0.95 }); T_.t([-0.172, -0.07, 0.04], 0.035, 0.01, C.rope, { rs: 5, ts: 12, r: [0, PI / 2, 0.2], rough: 0.95 });
  strap(T_, smoothPath(6, (t) => { const x = lerp(-0.125, 0.165, t), y = lerp(0.425, -0.07, t); return [x, y, tZ(TO, x, y, 0.024) + 0.003]; }), 0.021, 0.0045, C.leather, { rough: 0.55 });
  strap(T_, smoothPath(6, (t) => { const x = lerp(0.125, -0.165, t), y = lerp(0.425, -0.07, t); const r = tRing(TO, y, 0.02); return [x, y, -(r.rz - r.cz) * Math.sqrt(max(0.0004, 1 - (x / r.rx) ** 2)) - 0.004]; }), 0.021, 0.0045, C.leather, { rough: 0.55, up: [0, 0, -1] });
  T_.box([0.162, -0.066, tZ(TO, 0.162, -0.066, 0.024) + 0.006], [0.015, 0.017, 0.006], C.trim, { n: 4, rough: 0.3, metal: 0.8 });
  // arms (coat sleeves, big turned-back cuffs), hands bare; legs: trousers + tall boots
  for (const s of [1, -1]) {
    armBuild(S, s, { skin, sleeve: C.coat, sT: 0.010, cuff: C.trim, cuffH: 0.07, r: 1.04, fa: 1, sRough: 0.88, cMetal: 0.4, hs: 1.04 });
    S.P['sh' + (s > 0 ? 'L' : 'R')].s([0, 0.055, 0], [0.056, 0.014, 0.058], C.trim, { q: 1, r: [0, 0, -s * 0.18], rough: 0.4, metal: 0.6 });
    for (let i = 0; i < 6; i++) S.P['sh' + (s > 0 ? 'L' : 'R')].cap([-0.026 + i * 0.0105, 0.012, 0.0], 0.0034, 0.04, C.trim, { cs: 1, rad: 4, sc: [1, 1, 1], r: [0, 0, s * 0.12], rough: 0.4, metal: 0.6 });
    legBuild(S, s, { pant: C.pants, r: 1.02, fa: 0.8 });
    shoeBuild(S, s, { type: 'boot', col: C.boot, cuff: C.leather, shaft: -0.07, sole: C.sole, rough: 0.6 });
  }
  // head: hair (long, tied back), beard, moustache, tricorn hat
  headShell(S, HD, mixHex(C.hair, 0x000000, 0.18), { sc: 1.04, low: lowEdge(0.072, -0.01, -0.1, 0.8, 1.9), vol: 0.012, back: 0.025, sh: hairSh, nu: 30, nv: 6, rough: 0.45 });
  { const hl = mixHex(C.hair, 0xd8b090, 0.26);
    for (const s of [1, -1]) {
      lock(S, HD, C.hair, [s * 1.05, 0.076, 1.06], [s * 1.45, 0.02, 1.09], [s * 1.70, -0.13, 1.065], 0.021, 0.011, [0, 0, -0.01]);
      lock(S, HD, hl, [s * 1.30, 0.07, 1.07], [s * 1.62, 0.0, 1.10], [s * 1.86, -0.12, 1.075], 0.017, 0.010);
      lock(S, HD, C.hair, [s * 2.35, 0.06, 1.07], [s * 2.62, -0.04, 1.095], [s * 2.88, -0.15, 1.075], 0.022, 0.012);
    }
    lock(S, HD, hl, [PI, 0.05, 1.075], [PI, -0.06, 1.105], [PI, -0.17, 1.085], 0.026, 0.013); }
  const chin =(th) => { const a = abs(((th + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI); return a < 1.5 ? -0.158 : lerp(-0.158, -0.04, sstep(1.5, 1.95, a)); };
  const btop = (th) => { const a = abs(((th + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI); return a < 0.4 ? -0.099 : a < 0.75 ? lerp(-0.099, -0.072, sstep(0.4, 0.75, a)) : a < 1.35 ? lerp(-0.072, -0.04, sstep(0.75, 1.35, a)) : -0.035; };
  headShell(S, HD, C.hair, { sc: 1.04, low: chin, topF: btop, vol: 0.006, sh: hairSh, nu: 26, nv: 4, rough: 0.5, pw: 1 });
  for (const s of [1, -1]) {
    const z = (x, y) => HF(rows, x, y) + 0.0045;
    HD.sweep([[s * 0.003, -0.056, z(0.003, -0.056)], [s * 0.019, -0.062, z(0.019, -0.062)], [s * 0.036, -0.071, z(0.036, -0.071) + 0.002], [s * 0.052, -0.062, z(0.052, -0.062) - 0.002]], [0.0062, 0.0070, 0.0056, 0.0014], [0.0076, 0.0086, 0.0064, 0.0018], C.hair, { ts: 8, rs: 5, rough: 0.5, sh: hairSh, d: 1 });
  }
  HD.sweep([[0, -0.03, -0.1], [0, -0.1, -0.15], [0, -0.2, -0.165], [0, -0.3, -0.14]], [0.026, 0.024, 0.02, 0.006], [0.03, 0.028, 0.02, 0.008], C.hair, { ts: 6, rs: 5, up: [1, 0, 0], round: true, rough: 0.55 });
  HD.band(-0.03, 0.028, 0.03, 0.012, 0.004, C.trim, { cz: -0.106, rough: 0.5, metal: 0.4 });
  const hg = S.group(S.head, 0, 0.082, -0.012); hg.rotation.x = -0.1; const HT = S.part('hat', hg);
  const Ro = (th) => 0.175 + 0.035 * cos(3 * th), lift = (th) => 0.075 * (0.5 - 0.5 * cos(3 * th));
  const bpos = (u, vv) => { const th = u * PI * 2, R = Ro(th), a = lerp(0.098, R * 1.02, vv), b = lerp(0.118, R * 1.12, vv); return [a * sin(th), lift(th) * Math.pow(vv, 1.5), b * cos(th) - 0.008 - 0.002 * vv]; };
  HT.surf(26, 3, (u, vv, out) => { const p = bpos(u, vv); out[0] = p[0]; out[1] = p[1]; out[2] = p[2]; out[3] = 1 - 0.1 * vv; }, C.hat, { wrap: true, rough: 0.92 });
  HT.surf(26, 3, (u, vv, out) => { const p = bpos(1 - u, vv); out[0] = p[0]; out[1] = p[1] - 0.006; out[2] = p[2]; out[3] = 0.7; }, mixHex(C.hat, 0x000000, 0.3), { wrap: true, rough: 0.92 });
  HT.sweep(smoothPath(30, (t) => bpos(t % 1, 1)).concat([bpos(0, 1)]).map((p) => [p[0], p[1] - 0.003, p[2]]), 0.0042, 0.0058, C.trim, { ts: 36, rs: 4, rough: 0.4, metal: 0.5 });
  HT.loft([{ y: -0.004, rx: 0.1, rz: 0.12, cz: -0.008 }, { y: 0.05, rx: 0.098, rz: 0.118, cz: -0.008 }, { y: 0.095, rx: 0.09, rz: 0.108, cz: -0.008 }, { y: 0.108, rx: 0.07, rz: 0.088, cz: -0.008 }, { y: 0.112, rx: 0.003, rz: 0.003, cz: -0.008 }], C.hat, { nu: 16, sub: 1, rough: 0.92 });
  HT.band(0.032, 0.0995, 0.1195, 0.036, 0.004, C.trim, { cz: -0.008, nu: 24, rough: 0.4, metal: 0.5 });
  const fp = bpos(0.34, 0.85), fg = S.group(hg, fp[0], fp[1], fp[2]), FP = S.part('plume', fg);
  FP.sweep([[0, 0, 0], [0.012, 0.07, -0.02], [0.03, 0.14, -0.07], [0.034, 0.17, -0.15], [0.02, 0.15, -0.23]], [0.006, 0.016, 0.019, 0.014, 0.001], [0.0035, 0.0035, 0.0035, 0.0035, 0.002], C.feather, { ts: 8, rs: 5, up: [1, 0, 0], round: true, rough: 0.8 });
  S.addSway(fg, { ax: 0.1, az: 0.07, f: 3.2, run: 0.25, air: 0.4 });
  S.headTop = 0.2;
}

function heroNova(S, v) {
  const C = v ? { suit: 0x4a4e86, suit2: 0x6a6fb2, p1: 0x36c8c0, p2: 0x23252e, pack: 0x30333f, glow: 0x57fff0, hair: 0x14121a, skin: 0x8a5a3e, iris: 0x2a1c12 }
    : { suit: 0xe6e9ee, suit2: 0xc4c9d2, p1: 0xe8742a, p2: 0x555b66, pack: 0xcfd4dc, glow: 0xffb04a, hair: 0x1c1410, skin: 0x8a5a3e, iris: 0x2a1c12 };
  S.glowHex = C.glow;
  const skin = C.skin, TO = { w: 0.94, d: 0.98, bust: 0.012, sh: 0.97 }, T_ = S.P.torso, HD = S.P.head;
  const rows = headBuild(S, { skin, f: 0.85, jaw: 0.35, w: 0.97, chin: 0.92, iris: C.iris, brow: C.hair, browT: 0.88, browAng: -0.12, browArch: 1.1, smile: 0.62, ns: 0.85, lf: 0.84, lash: 2, lip: mixHex(skin, 0xa83c46, 0.45), eyeS: 1.08, eyeH: 1.0, eyeTilt: 0.07, lid: 0.96, blush: 1.1, neckR: 0.056 });
  pelvisBuild(S, C.suit, { fem: true, w: 0.97, rough: 0.7 }); torsoBuild(S, C.suit, TO, 0.012);
  const fold = foldFn([[0.1, 0.1, 32], [0.36, 0.06, 40]], 0.012, 4);
  T_.loft(torsoSecs(TO, 0.016).filter((q) => q.y >= 0.18 && q.y <= 0.43), C.suit2, { nu: 22, sub: 1, rough: 0.65, fold, bw: bwY(S.hips, 0.10, -0.12), a0: -1.2, a1: 1.2 }); // chest plate
  T_.band(-0.045, tRing(TO, -0.045, 0.014).rx, tRing(TO, -0.045, 0.014).rz, 0.05, 0.012, C.p2, { cz: tRing(TO, -0.045, 0.014).cz, nu: 24, rough: 0.5, metal: 0.4 });
  T_.band(0.03, tRing(TO, 0.03, 0.013).rx, tRing(TO, 0.03, 0.013).rz, 0.012, 0.006, C.p1, { cz: tRing(TO, 0.03, 0.013).cz, nu: 24, rough: 0.55 });
  const cz0 = tZ(TO, 0, 0.3, 0.016);
  T_.box([0, 0.285, cz0 + 0.006], [0.062, 0.05, 0.014], C.p2, { n: 4, rough: 0.45, metal: 0.4 });
  for (const [x, c] of [[-0.03, 0xff5d4a], [0, 0x53e07a]]) T_.s([x, 0.296, cz0 + 0.0215], [0.008, 0.008, 0.004], c, { q: 0, slot: 'g' });
  T_.s([0.03, 0.296, cz0 + 0.0215], [0.008, 0.008, 0.004], C.glow, { q: 0, slot: 'g' });
  for (let i = 0; i < 3; i++) T_.box([-0.02 + i * 0.02, 0.268, cz0 + 0.0215], [0.007, 0.005, 0.003], 0x0a0a0c, { n: 3 });
  T_.poly([-0.095, 0.325, tZ(TO, -0.095, 0.325, 0.016) + 0.003], starPts(5, 0.026, 0.012), 0.006, C.p1, { rough: 0.5 });
  T_.s([-0.092, 0.265, tZ(TO, -0.092, 0.265, 0.016) + 0.002], [0.036, 0.014, 0.004], C.suit, { q: 0 }); // name tape
  T_.t([0, 0.462, 0.0], 0.086, 0.017, C.p2, { rs: 4, ts: 16, r: [PI / 2, 0, 0], rough: 0.4, metal: 0.55 }); // neck ring
  for (const s of [1, -1]) {
    const k = s > 0 ? 'L' : 'R', SH = S.P['sh' + k];
    armBuild(S, s, { skin, sleeve: C.suit, sT: 0.011, cuff: C.p2, cuffH: 0.032, glove: C.suit2, r: 0.97, fem: true, fa: 1.2, sRough: 0.7, hs: 1.12, cMetal: 0.5 });
    SH.t([0, 0.02, 0], 0.056, 0.014, C.p2, { rs: 5, ts: 16, r: [0, 0, PI / 2], rough: 0.4, metal: 0.5 });
    S.P['el' + k].t([0, -0.253, 0], 0.037, 0.0085, C.p1, { rs: 4, ts: 14, r: [PI / 2, 0, 0], rough: 0.5 });
    S.P['el' + k].s([0, -0.015, -0.04], [0.036, 0.04, 0.012], C.suit2, { q: 1, rough: 0.7 });
    S.P['hand' + k].t([0, 0.092, 0], 0.036, 0.011, C.p2, { rs: 4, ts: 14, r: [PI / 2, 0, 0], rough: 0.4, metal: 0.5 });
    legBuild(S, s, { pant: C.suit, r: 1.0, fem: true, fa: 1.2, rough: 0.7 });
    S.P['th' + k].box([s * 0.07, -0.26, 0.02], [0.04, 0.062, 0.016], C.suit2, { n: 3.4, rough: 0.7 }); S.P['th' + k].box([s * 0.07, -0.222, 0.027], [0.032, 0.006, 0.012], C.p1, { n: 3 });
    S.P['kn' + k].s([0, -0.015, 0.055], [0.054, 0.062, 0.03], C.p2, { q: 1, rough: 0.55, metal: 0.3 });
    shoeBuild(S, s, { type: 'astro', col: C.suit2, sole: C.p2, toe: C.p1, shaft: -0.15, cuff: C.p2, rough: 0.7 });
    S.P['kn' + k].t([0, -0.115, 0], 0.062, 0.012, C.p2, { rs: 4, ts: 14, r: [PI / 2, 0, 0], rough: 0.4, metal: 0.5 });
  }
  // life-support backpack
  T_.box([0, 0.2, -0.158], [0.152, 0.2, 0.062], C.pack, { n: 3.4, rough: 0.55, metal: 0.3 }); T_.box([0, 0.12, -0.2], [0.11, 0.13, 0.02], C.p2, { n: 3.4, rough: 0.5, metal: 0.4 });
  for (const s of [1, -1]) { T_.c([s * 0.062, 0.2, -0.236], 0.04, 0.04, 0.3, C.suit2, { n: 10, rough: 0.5, metal: 0.4 }); T_.c([s * 0.062, 0.355, -0.236], 0.032, 0.04, 0.03, C.p2, { n: 12, rough: 0.4, metal: 0.5 }); T_.s([s * 0.062, 0.05, -0.236], [0.04, 0.03, 0.04], C.suit2, { q: 1 }); T_.c([s * 0.062, 0.2, -0.236], 0.0415, 0.0415, 0.03, C.p1, { n: 10, rough: 0.5 }); }
  for (const s of [1, -1]) T_.sweep([[s * 0.045, 0.34, -0.2], [s * 0.1, 0.4, -0.14], [s * 0.1, 0.33, tZ(TO, s * 0.1, 0.33, 0.012) - 0.004], [s * 0.04, 0.29, cz0 + 0.004]], 0.0065, 0.0065, 0x1c1d22, { ts: 14, rs: 5, rough: 0.6 });
  T_.cap([0.07, 0.43, -0.2], 0.007, 0.15, C.p2, { cs: 1, rad: 5, r: [0, 0, -0.2], rough: 0.4, metal: 0.6 }); T_.s([0.092, 0.51, -0.2], [0.012, 0.012, 0.012], C.glow, { q: 0, slot: 'g' });
  // helmet, visor raised
  const edge = (th) => { const a = abs(((th + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI); return lerp(0.085, -0.125, sstep(0.9, 1.35, a)); };
  headShell(S, HD, C.suit, { sc: 1.32, sz: 1.04, low: edge, vol: 0.05, back: 0.03, nu: 28, nv: 7, rough: 0.5, metal: 0.1, pw: 0.9 });
  headShell(S, HD, C.hair, { sc: 1.12, low: lowEdge(0.082, -0.03, -0.08, 0.8, 1.9), vol: 0.035, back: 0.03, sh: hairSh, nu: 26, nv: 6, rough: 0.5 }); // a soft puff of curls inside the helmet
  { const hl = mixHex(C.hair, 0x7a78a0, 0.30);
    for (const s of [1, -1]) { clump(S, HD, hl, s * 1.35, 0.075, 1.12, 0.026, 1); clump(S, HD, C.hair, s * 1.9, 0.03, 1.12, 0.03, 1); } }
  const rimPts = (sc, y0) => smoothPath(24, (t) => { const th = lerp(-1.36, 1.36, t), y = edge(th), r = ringAt(rows, y); return [r.rx * sc * sin(th), y, r.cz + 1.04 * r.rz * sc * cos(th)]; });
  HD.sweep(rimPts(1.325), 0.0075, 0.0085, C.p2, { ts: 26, rs: 4, rough: 0.4, metal: 0.5 });
  HD.t([0, -0.122, -0.012], 0.128, 0.016, C.p2, { rs: 4, ts: 18, r: [PI / 2, 0, 0], sc: [0.92, 1.05, 1], rough: 0.4, metal: 0.55 });
  HD.t([0, -0.122, -0.012], 0.131, 0.007, C.p1, { rs: 3, ts: 18, r: [PI / 2, 0, 0], sc: [0.92, 1.05, 1], rough: 0.5 });
  for (const s of [1, -1]) { HD.c([s * 0.128, -0.02, 0.005], 0.026, 0.026, 0.025, C.p2, { n: 10, r: [0, 0, PI / 2], rough: 0.4, metal: 0.5 }); HD.s([s * 0.142, -0.02, 0.005], [0.006, 0.018, 0.018], C.glow, { q: 0, slot: 'g' }); }
  HD.box([0, 0.133, 0.03], [0.014, 0.012, 0.085], C.p2, { n: 3.4, rough: 0.45, metal: 0.4 }); HD.s([0, 0.141, 0.105], [0.016, 0.009, 0.016], C.glow, { q: 0, slot: 'g' });
  HD.dome([0, 0.0, 0.0], [0.134, 0.146, 0.17], 0xbfd6ff, { th: [0.42, 1.0], ph: [PI / 2 - 0.95, 1.9], n: [12, 3], slot: 'v' });
  for (const s of [1, -1]) { HD.c([s * 0.14, 0.09, 0.03], 0.012, 0.012, 0.02, C.p2, { n: 8, r: [0, 0, PI / 2], rough: 0.4, metal: 0.5 }); }
  S.headTop = 0.24;
}

function heroBolt(S, v) {
  const C = v ? { panel: 0xf1f2f7, panel2: 0x6b4eff, dark: 0x1d1b2e, glow: 0xff4fb8, trim: 0xffd45c, screen: 0x0d0b1a }
    : { panel: 0xc9693a, panel2: 0x9aa3ae, dark: 0x252a32, glow: 0x57e8ff, trim: 0xe8c090, screen: 0x0a1018 };
  S.glowHex = C.glow;
  const M = { rough: 0.36, metal: 0.55 }, M2 = { rough: 0.3, metal: 0.8 }, MD = { rough: 0.5, metal: 0.45 }, TO = { w: 0.92, d: 0.95 };
  const T_ = S.P.torso, HD = S.P.head, HI = S.P.hips;
  // ---- head: rounded armoured skull, dark visor with two glowing eyes, ear modules, crest, antenna
  const rows = headRows({ f: 0, jaw: 0.95, w: 0.98 }); S.face = { rows, o: {} };
  HD.loft(rows, C.panel, Object.assign({ nu: 24, sub: 2 }, M));
  S.headTop = rows[rows.length - 1].y + 0.02; S.skullTop = S.headTop;
  const wrapA = (th) => abs(((th + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI);
  const vtop = 0.064, vlow = (th) => { const a = wrapA(th); return a < 0.98 ? -0.074 : lerp(-0.074, 0.06, sstep(0.98, 1.22, a)); };
  // dark glass visor: deep navy with painted reflection stripes (a soft wide one and a thin bright one), a vertical gradient and a steel bezel: glossy, not a flat black plate
  headShell(S, HD, v ? 0x1c1650 : 0x103048, { sc: 1.016, vol: 0.006, low: vlow, top: vtop, nu: 28, nv: 6, rough: 0.1, metal: 0.85, pw: 1,
    sh: (x, y) => { const c = x * 0.75 + y, d1 = (c + 0.026) / 0.016, d2 = (c - 0.012) / 0.005; return (0.72 + 0.55 * (vtop - y) / 0.14) + 0.75 * Math.exp(-d1 * d1) + 1.5 * Math.exp(-d2 * d2); } });
  { const bz = [];
    for (let i = 0; i <= 14; i++) bz.push(skp(rows, lerp(-1.2, 1.2, i / 14), vtop + 0.001, 1.034));
    for (let i = 1; i <= 14; i++) { const th = lerp(1.2, -1.2, i / 14); bz.push(skp(rows, th, vlow(th) - 0.001, 1.034)); }
    HD.sweep(bz, 0.0040, 0.0046, C.panel2, Object.assign({ ts: 60, rs: 5, up: [0, 0, 1] }, M2)); }
  for (const s of [1, -1]) {
    const x = s * 0.043, z0 = HF(rows, x, -0.004) * 1.016 + 0.0105, dz = (HF(rows, x + 0.004, -0.004) - HF(rows, x - 0.004, -0.004)) / 0.008;
    const g = S.group(S.head, x, -0.004, z0); g.rotation.y = Math.atan(-dz); g.userData.side = s; S.eyes.push(g); S.emote = true;
    const E = S.part('ledeye' + s, g);
    E.box([0, 0, 0], [0.0315, 0.0262, 0.0032], 0xffffff, { n: 3.4, nu: 10, nv: 6, slot: 'g', keep: 1 });
    E.box([-0.0095, 0.0096, 0.0031], [0.0125, 0.0072, 0.002], 0xffffff, { n: 4, nu: 8, nv: 4, slot: 'h', d: 1 });
    HD.s([s * 0.1, -0.012, -0.004], [0.03, 0.036, 0.036], C.panel2, Object.assign({ q: 2, r: [0, 0, 0] }, M2));
    HD.s([s * 0.121, -0.012, -0.004], [0.006, 0.022, 0.022], C.glow, { q: 0, slot: 'g' });
  }
  // LED smile on the chin plate (dim, unlit)
  HD.sweep(smoothPath(8, (t) => { const x = lerp(-0.027, 0.027, t), y = -0.1 + 0.0085 * (x / 0.027) * (x / 0.027); return [x, y, HF(rows, x, y) + 0.0032]; }), 0.0017, 0.0019, mixHex(C.glow, 0x000000, 0.45), { ts: 8, rs: 4, slot: 'u', round: true });
  HD.box([0, 0.139, -0.01], [0.012, 0.02, 0.13], C.panel2, Object.assign({ n: 3.4 }, M2));
  HD.cap([0.075, 0.13, -0.05], 0.0045, 0.16, C.dark, Object.assign({ cs: 1, rad: 5, r: [0.1, 0, -0.12] }, MD)); HD.s([0.087, 0.226, -0.056], [0.009, 0.009, 0.009], C.glow, { q: 0, slot: 'g' });
  // ---- torso frame + armour plates + reactor
  pelvisBuild(S, C.dark, { w: 0.9, rough: 0.5, metal: 0.45 });
  torsoBuild(S, C.dark, { w: 0.84, d: 0.88 }, 0); T_.loft([{ y: 0.42, rx: 0.066, rz: 0.064 }, { y: 0.52, rx: 0.052, rz: 0.054 }, { y: 0.62, rx: 0.05, rz: 0.052, cz: 0.01 }], C.dark, { nu: 12, bw: bwY(S.head, 0.54, 0.64), rough: 0.5, metal: 0.45 });
  const chest = torsoSecs(TO, 0.016).filter((q) => q.y >= 0.12 && q.y <= 0.45);
  T_.loft(chest, C.panel, Object.assign({ nu: 16, sub: 1, a0: -1.35, a1: 1.35 }, M));
  T_.loft(torsoSecs(TO, 0.016).filter((q) => q.y >= 0.12 && q.y <= 0.45), C.panel, Object.assign({ nu: 12, sub: 1, a0: PI - 1.3, a1: PI + 1.3 }, M));
  for (let i = 0; i < 3; i++) { const y = 0.005 + i * 0.045, r = tRing(TO, y, 0.012); T_.band(y, r.rx, r.rz, 0.034, 0.008, i % 2 ? C.panel2 : C.dark, Object.assign({ cz: r.cz, nu: 22 }, M)); }
  const z0 = tZ(TO, 0, 0.29, 0.016);
  T_.t([0, 0.285, z0 + 0.002], 0.05, 0.0095, C.panel2, Object.assign({ rs: 6, ts: 22 }, M2)); T_.c([0, 0.285, z0 + 0.003], 0.04, 0.04, 0.012, C.glow, { n: 20, r: [PI / 2, 0, 0], slot: 'g' });
  T_.t([0, 0.285, z0 + 0.012], 0.028, 0.004, 0xffffff, { rs: 3, ts: 16, slot: 'h' });
  for (const s of [1, -1]) { T_.box([s * 0.105, 0.37, tZ(TO, s * 0.105, 0.37, 0.016) + 0.003], [0.03, 0.012, 0.004], C.dark, { n: 3 }); T_.box([s * 0.09, 0.2, tZ(TO, s * 0.09, 0.2, 0.016) + 0.004], [0.016, 0.01, 0.004], C.glow, { n: 3, slot: 'g' }); }
  // ---- arms: thin dark joints + armour on the upper arm and forearm, shoulders
  for (const s of [1, -1]) {
    const k = s > 0 ? 'L' : 'R', SH = S.P['sh' + k], EL = S.P['el' + k];
    armBuild(S, s, { skin: C.dark, r: 0.8, hs: 1.12, glove: mixHex(C.dark, 0x9aa4c4, 0.3), rough: 0.5 }); // round 8 V2: slate gloves so the finger groups read
    SH.s([0, 0.035, 0], [0.074, 0.056, 0.08], C.panel, Object.assign({ q: 1, r: [0, 0, -s * 0.2] }, M)); SH.t([0, 0.035, 0], 0.076, 0.008, C.panel2, Object.assign({ rs: 4, ts: 18, r: [PI / 2, 0, -s * 0.2], sc: [1, 1.04, 1] }, M2));
    SH.loft([{ y: -0.05, rx: 0.058, rz: 0.062 }, { y: -0.12, rx: 0.062, rz: 0.066 }, { y: -0.23, rx: 0.052, rz: 0.056 }], C.panel, Object.assign({ nu: 12, sub: 1 }, M));
    SH.band(-0.235, 0.05, 0.054, 0.014, 0.006, C.panel2, Object.assign({ nu: 12 }, M2)); SH.box([0, -0.12, 0.066], [0.014, 0.06, 0.006], C.glow, { n: 3, slot: 'g' });
    EL.s([0, 0.0, 0], 0.044, C.dark, { q: 1, rough: 0.5, metal: 0.45 });
    EL.loft([{ y: -0.045, rx: 0.046, rz: 0.05 }, { y: -0.11, rx: 0.056, rz: 0.062 }, { y: -0.2, rx: 0.052, rz: 0.058 }, { y: -0.262, rx: 0.044, rz: 0.048 }], C.panel, Object.assign({ nu: 12, sub: 1 }, M));
    EL.band(-0.258, 0.04, 0.045, 0.016, 0.007, C.panel2, Object.assign({ nu: 12 }, M2));
    legBuild(S, s, { skin: C.dark, r: 0.84, rough: 0.5, metal: 0.45 });
    const TH = S.P['th' + k], KN = S.P['kn' + k];
    TH.loft([{ y: -0.02, rx: 0.1, rz: 0.108 }, { y: -0.15, rx: 0.103, rz: 0.112 }, { y: -0.28, rx: 0.086, rz: 0.092 }, { y: -0.375, rx: 0.07, rz: 0.076 }], C.panel, Object.assign({ nu: 14, sub: 1 }, M));
    TH.box([0, -0.18, 0.108], [0.03, 0.12, 0.007], C.panel2, Object.assign({ n: 3.4 }, M2)); TH.box([0, -0.2, 0.113], [0.007, 0.07, 0.004], C.glow, { n: 3, slot: 'g' });
    KN.s([0, 0.0, 0.016], [0.07, 0.076, 0.068], C.panel2, Object.assign({ q: 1 }, M2));
    KN.loft([{ y: -0.075, rx: 0.06, rz: 0.066, cz: 0.002 }, { y: -0.17, rx: 0.066, rz: 0.074, cz: -0.004 }, { y: -0.3, rx: 0.058, rz: 0.066 }, { y: -0.372, rx: 0.046, rz: 0.054 }], C.panel, Object.assign({ nu: 14, sub: 1 }, M));
    KN.band(-0.368, 0.046, 0.054, 0.016, 0.008, C.panel2, Object.assign({ nu: 16 }, M2));
    shoeBuild(S, s, { type: 'heavy', col: C.panel2, sole: C.dark, toe: C.panel, rough: 0.34, metal: 0.65, collar: C.dark, lace: C.dark, heelTab: C.glow });
    HI.s([s * 0.15, 0.0, -0.01], [0.055, 0.06, 0.075], C.panel, Object.assign({ q: 1 }, M));
  }
  HI.band(0.035, 0.16, 0.112, 0.036, 0.01, C.panel2, Object.assign({ nu: 22, cz: -0.01 }, M2));
}

function heroChef(S, v) {
  const C = v ? { jacket: 0x2a2a30, pipe: 0xe0442e, pants: 0x8a4a42, check: 0.7, apron: 0xb82e28, hat: 0xf1eee8, band: 0xe0442e, scarf: 0xf0c040, boot: 0x3a2018, towel: 0xf0f0f0, btn: 0xe0442e }
    : { jacket: 0xf3f1ec, pipe: 0x23232a, pants: 0xbcc8de, check: 0.76, apron: 0x2e3038, hat: 0xf7f5f0, band: 0xe8e6e0, scarf: 0xc2362e, boot: 0x1f1d1f, towel: 0xc9d5ea, btn: 0x23232a };
  const skin = 0xcf9468, hair = 0x2a1c14, TO = { w: 1.12, d: 1.1, belly: 0.034, sh: 1.0 }, T_ = S.P.torso, HD = S.P.head, HI = S.P.hips;
  const rows = headBuild(S, { skin, f: 0, jaw: 0.5, w: 1.12, chin: 0.86, cw: 0.07, iris: 0x6a4422, brow: hair, browT: 1.4, browAng: -0.2, browArch: 1.2, stub: 0.28, smile: 0.9, grin: true, ns: 1.2, noseL: 0.85, lash: 1, eyeS: 0.94, eyeW: 0.96, eyeH: 0.96, lid: 0.8, mouthW: 0.01, age: 0.6, blush: 1.7, earS: 1.05, neckR: 0.068 });
  pelvisBuild(S, C.pants, { w: 1.08, rough: 0.85 }); torsoBuild(S, C.jacket, TO, 0.014);
  const fold = foldFn([[0.05, 0.1, 30], [0.3, 0.07, 40]], 0.014, 2);
  T_.loft(torsoSecs(TO, 0.018), C.jacket, { nu: 24, sub: 1, rough: 0.85, bw: bwY(S.hips, 0.10, -0.12), fold, fk: 3, a0: -0.9, a1: 0.55 }); // double-breasted overlap
  seam(T_, tEdge(TO, -0.9, 0.019, -0.1, 0.43, 8), C.pipe, 0.0036); seam(T_, tEdge(TO, 0.55, 0.019, -0.1, 0.43, 8), C.pipe, 0.0036);
  for (const c of [0.26, -0.36]) for (let i = 0; i < 3; i++) { const y = 0.34 - i * 0.12, r = tRing(TO, y, 0.019); button(T_, [r.rx * sin(c), y, r.cz + r.rz * cos(c) + 0.004], 0.0115, C.btn, { rough: 0.4, metal: 0.3 }); }
  T_.loft([{ y: 0.395, rx: 0.128, rz: 0.108 }, { y: 0.455, rx: 0.1, rz: 0.092 }, { y: 0.505, rx: 0.094, rz: 0.088 }], C.jacket, { nu: 18, sub: 2, rough: 0.85, a0: 0.5, a1: PI * 2 - 0.5 });
  T_.band(0.455, 0.083, 0.076, 0.046, 0.014, C.scarf, { nu: 16, rough: 0.8, cz: 0.004 }); T_.s([0, 0.43, 0.092], [0.03, 0.036, 0.018], C.scarf, { q: 1, rough: 0.8 });
  T_.s([-0.018, 0.382, 0.096], [0.014, 0.034, 0.008], C.scarf, { q: 0, r: [0, 0, 0.3], rough: 0.8 }); T_.s([0.018, 0.382, 0.096], [0.014, 0.034, 0.008], C.scarf, { q: 0, r: [0, 0, -0.3], rough: 0.8 });
  // apron: bib on the torso, neck strap, ties, two panels hanging from the belt and following the legs
  T_.loft(torsoSecs(TO, 0.026).filter((q) => q.y >= 0.0 && q.y <= 0.4), C.apron, { nu: 16, sub: 1, rough: 0.8, a0: -0.82, a1: 0.82, bw: bwY(S.hips, 0.10, -0.12), fold: foldFn([[0.12, 0.08, 40]], 0.012, 6), fk: 3 });
  seam(T_, tEdge(TO, -0.82, 0.027, 0.0, 0.4, 6), mixHex(C.apron, 0x000000, 0.3), 0.0035); seam(T_, tEdge(TO, 0.82, 0.027, 0.0, 0.4, 6), mixHex(C.apron, 0x000000, 0.3), 0.0035);
  for (const s of [1, -1]) strap(T_, [[s * 0.075, 0.395, tZ(TO, s * 0.075, 0.395, 0.026)], [s * 0.065, 0.46, 0.06], [s * 0.04, 0.495, 0.0], [s * 0.025, 0.48, -0.06]], 0.011, 0.004, mixHex(C.apron, 0x000000, 0.2), { rough: 0.8 });
  T_.box([0, 0.19, tZ(TO, 0, 0.19, 0.026) + 0.004], [0.062, 0.05, 0.007], mixHex(C.apron, 0xffffff, 0.08), { n: 3.2, rough: 0.8 });
  const r0 = tRing(TO, -0.075, 0.03), bR = { rx: max(r0.rx, 0.236), rz: max(r0.rz, 0.182) }; T_.band(-0.075, bR.rx, bR.rz, 0.095, 0.011, mixHex(C.apron, 0x000000, 0.25), { cz: r0.cz, nu: 22, rough: 0.7 }); // round 8 V2: the belt sits low and deep enough to cover the white jacket hem (it was a black strip over a white 'brief' panel)
  { const bz = (r0.cz || 0) - bR.rz - 0.016, by = -0.07, bc = mixHex(C.apron, 0xffffff, 0.14); // round 8 V2: the apron bow at the back of the belt
    for (const sd of [1, -1]) { T_.s([sd * 0.036, by, bz], [0.034, 0.024, 0.014], bc, { q: 1, rough: 0.8, r: [0, 0, sd * 0.3] }); T_.s([sd * 0.022, by - 0.055, bz - 0.004], [0.012, 0.052, 0.007], bc, { q: 0, rough: 0.8, r: [0, 0, sd * 0.14] }); }
    T_.s([0, by, bz - 0.004], [0.015, 0.017, 0.012], bc, { q: 1, rough: 0.8 }); }
  { // style3W1: ONE closed apron skirt. It was two thigh-skinned panels whose outer edges lay INSIDE the thighs and that tracked the legs more slowly than the trousers did, so in the stepped idle the
    // trousers poked through them (jagged, blotchy hem) and the hem trim stayed behind on the hips. Now: one front skirt (+-1.0 rad, wide enough to clear the thighs), each vertex follows the thigh on its
    // own side exactly like the trousers do (full below y = -0.06), the middle follows 45 % (no tear between the legs), and the hem trim is skinned the same way.
    const g = S.group(S.hips, 0, 0, 0), AP = S.part('apron', g);
    const bw = (x, y) => [S.leg[x >= 0 ? 'L' : 'R'].th, sstep(0.07, -0.06, y) * (0.45 + 0.55 * sstep(0, 0.07, abs(x)))];
    panel(AP, { th0: -1.0, th1: 1.0, L: 0.52, y0: 0.04, rx0: 0.238, rz0: 0.186, rx1: 0.243, rz1: 0.205, cz: 0.0, col: C.apron, lining: mixHex(C.apron, 0x000000, 0.4), fold: 0.006, nu: 20, nvv: 6, bw, trim: mixHex(C.apron, 0x000000, 0.25), edges: false });
  }
  for (const s of [1, -1]) {
    armBuild(S, s, { skin, sleeve: C.jacket, sleeveEnd: -0.3, sT: 0.018, cuff: C.jacket, cuffH: 0.06, cT: 0.011, r: 1.14, fa: 0.7, sRough: 0.85, hs: 1.1 });
    legBuild(S, s, { pant: C.pants, r: 1.09, fa: 0.8 });
    shoeBuild(S, s, { type: 'heavy', col: C.boot, sole: 0x151416, toe: mixHex(C.boot, 0xffffff, 0.12), lace: 0x2a2a2e, collar: 0x2a2a2e, rough: 0.55 });
  }
  T_.box([-0.125, -0.17, 0.188], [0.042, 0.092, 0.007], C.towel, { n: 3.4, r: [0, 0.3, 0.04], rough: 0.9, sh: (x, y) => (Math.floor(y / 0.016) & 1 ? 1 : 0.8) }); // style3W1: hangs in FRONT of the (now wider) apron skirt; it used to poke through it as a pale shard
  headShell(S, HD, hair, { sc: 1.04, low: lowEdge(0.075, -0.02, -0.07, 0.8, 1.9), vol: 0.008, sh: hairSh, nu: 26, nv: 5, rough: 0.45 });
  { const hl = mixHex(hair, 0xd0a888, 0.26);
    for (const s of [1, -1]) { lock(S, HD, hair, [s * 1.2, 0.07, 1.06], [s * 1.5, 0.03, 1.09], [s * 1.7, -0.04, 1.07], 0.018, 0.01); lock(S, HD, hl, [s * 2.3, 0.04, 1.07], [s * 2.55, -0.02, 1.095], [s * 2.8, -0.09, 1.075], 0.02, 0.011); }
    lock(S, HD, hl, [PI, 0.03, 1.075], [PI, -0.04, 1.1], [PI, -0.11, 1.08], 0.024, 0.012);
    fringe(S, HD, [hair, hl, hair, hl], 4, -0.5, 0.5, 0.082, 0.028, 0.05, 0.022); }
  for (const s of [1, -1]) {
    const z = (x, y) => HF(rows, x, y) + 0.0045;
    HD.sweep([[s * 0.004, -0.057, z(0.004, -0.057)], [s * 0.022, -0.063, z(0.022, -0.063)], [s * 0.04, -0.067, z(0.04, -0.067) + 0.002], [s * 0.056, -0.058, z(0.056, -0.058) - 0.003], [s * 0.066, -0.046, z(0.066, -0.046) - 0.01]], [0.0064, 0.0074, 0.0060, 0.0040, 0.0010], [0.0080, 0.0092, 0.0074, 0.0050, 0.0014], hair, { ts: 8, rs: 5, rough: 0.5, sh: hairSh, d: 1 });
  }
  const goat = (th) => { const a = abs(((th + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI); return a < 0.5 ? -0.155 : lerp(-0.155, -0.1, sstep(0.5, 0.75, a)); };
  headShell(S, HD, hair, { sc: 1.04, low: goat, topF: (th) => -0.1, nu: 16, nv: 3, rough: 0.5, pw: 1, sh: hairSh });
  // tall pleated toque
  const hg = S.group(S.head, 0, 0.086, -0.006), HT = S.part('hat', hg); hg.scale.set(1.0, 0.74, 0.96); /* the head is bigger now: a proud hat, not a chimney */
  const pleat = (th, y) => 1 + 0.03 * sin(th * 8 + y * 3) * sstep(0.07, 0.2, y) * (1 - sstep(0.31, 0.345, y));
  HT.loft([{ y: -0.004, rx: 0.1, rz: 0.121 }, { y: 0.075, rx: 0.101, rz: 0.122 }], C.band, { nu: 28, rough: 0.9 });
  HT.loft([{ y: 0.07, rx: 0.102, rz: 0.123 }, { y: 0.11, rx: 0.112, rz: 0.131 }, { y: 0.18, rx: 0.14, rz: 0.156 }, { y: 0.25, rx: 0.162, rz: 0.176 }, { y: 0.31, rx: 0.162, rz: 0.176 }, { y: 0.345, rx: 0.135, rz: 0.15 }, { y: 0.365, rx: 0.07, rz: 0.085 }, { y: 0.37, rx: 0.003, rz: 0.003 }], C.hat, { nu: 32, sub: 1, rough: 0.9, fold: pleat, fk: 4 });
  S.headTop = 0.46;
}

function heroKai(S, v) {
  const C = v ? { hood: 0x4dbd9c, hood2: 0x2f8c73, pants: 0x3c4358, pants2: 0x2a3042, cap: 0xece9df, shoe: 0xf2f1ec, sole: 0x4dbd9c, deck: 0xe9e4d6, deck2: 0x4dbd9c, wheel: 0xe8dcc0, hair: 0x1a1210, skin: 0xb68560 }
    : { hood: 0xe2692c, hood2: 0xb4501c, pants: 0x77765a, pants2: 0x5a5a44, cap: 0x262c48, shoe: 0xf0eee6, sole: 0xe2692c, deck: 0x2d3a58, deck2: 0xe2692c, wheel: 0xe6d8a8, hair: 0x1a1210, skin: 0xb68560 };
  const skin = C.skin, TO = { w: 1.05, d: 1.06, sh: 1.0 }, T_ = S.P.torso, HD = S.P.head, E_ = 0.026;
  const rows = headBuild(S, { skin, f: 0, jaw: 0.45, w: 0.96, chin: 1.0, cw: -0.01, iris: 0x5a3818, brow: C.hair, browT: 1.15, browAng: 0.0, browArch: 1.3, browAsym: 0.0035, stub: 0.1, smile: 0.5, smirk: 0.9, ns: 0.95, lash: 1, eyeS: 1.06, eyeH: 0.98, lid: 0.84, noseL: 0.85, blush: 0.8, tone: [1, 0.98, 0.97] });
  pelvisBuild(S, C.pants, { w: 1.06 }); torsoBuild(S, C.hood, TO, E_);
  const fold = foldFn([[0.05, 0.1, 28], [0.28, 0.08, 36]], 0.022, 3);
  T_.loft(torsoSecs(TO, E_ + 0.002).filter((q) => q.y >= -0.1), C.hood, { nu: 24, sub: 1, rough: 0.9, bw: bwY(S.hips, 0.10, -0.12), fold, fk: 3 });
  const hm = tRing(TO, -0.1, E_ + 0.008); T_.band(-0.105, hm.rx, hm.rz, 0.05, 0.008, C.hood2, { cz: hm.cz, nu: 24, rough: 0.95 });
  const pz = tZ(TO, 0, 0.05, E_ + 0.002);
  T_.box([0, 0.03, pz + 0.002], [0.115, 0.07, 0.014], C.hood2, { n: 3.4, rough: 0.92 });
  seam(T_, [[-0.11, 0.075, pz - 0.012], [-0.085, 0.01, pz + 0.006], [-0.07, -0.03, pz + 0.004]], mixHex(C.hood, 0x000000, 0.4), 0.0028); seam(T_, [[0.11, 0.075, pz - 0.012], [0.085, 0.01, pz + 0.006], [0.07, -0.03, pz + 0.004]], mixHex(C.hood, 0x000000, 0.4), 0.0028);
  T_.loft([{ y: 0.265, rx: 0.19, rz: 0.12 }, { y: 0.31, rx: 0.192, rz: 0.121 }], C.hood2, { nu: 20, a0: -1.25, a1: 1.25, rough: 0.9 }); // chest stripe
  T_.loft([{ y: 0.395, rx: 0.15, rz: 0.12, cz: -0.045 }, { y: 0.45, rx: 0.145, rz: 0.115, cz: -0.06 }, { y: 0.51, rx: 0.115, rz: 0.1, cz: -0.052 }, { y: 0.545, rx: 0.075, rz: 0.075, cz: -0.03 }], C.hood2, { nu: 22, sub: 2, a0: 0.75, a1: PI * 2 - 0.75, rough: 0.92, fold: foldFn([[0.46, 0.08, 40]], 0.06, 8), fk: 3 }); // bunched hood
  for (const s of [1, -1]) { strap(T_, [[s * 0.03, 0.455, 0.095], [s * 0.034, 0.37, tZ(TO, s * 0.034, 0.37, E_) + 0.006], [s * 0.04, 0.27, tZ(TO, s * 0.04, 0.27, E_) + 0.006]], 0.0035, 0.0028, 0xe8e6de, { rough: 0.8 }); T_.cap([s * 0.04, 0.262, tZ(TO, s * 0.04, 0.27, E_) + 0.007], 0.0045, 0.014, 0xcfd2d8, { cs: 1, rad: 5, rough: 0.3, metal: 0.7 }); }
  for (const s of [1, -1]) {
    const k = s > 0 ? 'L' : 'R', TH = S.P['th' + k], KN = S.P['kn' + k];
    armBuild(S, s, { skin, sleeve: C.hood, sT: 0.02, cuff: C.hood2, cuffH: 0.07, cT: 0.009, r: 1.1, fa: 1.9, sRough: 0.92, hs: 1.05 });
    legBuild(S, s, { pant: C.pants, baggy: 1.0, r: 1.04, fa: 1.5, hem: -0.775, rough: 0.9 });
    TH.box([s * 0.087, -0.22, 0.032], [0.037, 0.075, 0.034], C.pants, { n: 3.4, rough: 0.9, r: [0, 0, -s * 0.03] }); TH.box([s * 0.088, -0.168, 0.034], [0.04, 0.026, 0.037], C.pants2, { n: 3.4, rough: 0.9 });
    button(TH, [s * 0.088, -0.19, 0.073], 0.0075, 0xc8ccd4, { rough: 0.3 }); seam(TH, [[s * 0.05, -0.145, 0.07], [s * 0.088, -0.143, 0.072], [s * 0.126, -0.145, 0.07]], C.pants2, 0.0026);
    KN.s([0, -0.01, 0.062], [0.055, 0.058, 0.026], C.pants2, { q: 1, rough: 0.9 });
    KN.band(-0.33, 0.063, 0.068, 0.07, 0.014, C.pants, { nu: 16, rough: 0.92 });
    shoeBuild(S, s, { type: 'heavy', col: C.shoe, sole: mixHex(C.sole, 0xffffff, 0.15), toe: mixHex(C.shoe, 0x9a9a9a, 0.25), lace: C.sole, collar: C.hood2, rough: 0.7 });
  }
  // skateboard strapped diagonally across the back
  const bg = S.group(S.torso, 0.05, 0.15, -0.165); bg.rotation.set(0.12, 0, -0.42); const BP = S.part('board', bg);
  BP.box([0, 0, 0], [0.1, 0.4, 0.0085], C.deck, { n: 6, nu: 8, nv: 4, rough: 0.5 }); BP.box([0, 0.16, -0.0012], [0.1, 0.12, 0.0092], C.deck2, { n: 6, nu: 8, nv: 4, rough: 0.5 });
  for (const y of [0.395, -0.395]) BP.box([0, y, 0.008], [0.1, 0.07, 0.0085], C.deck, { n: 6, nu: 8, nv: 4, rough: 0.5 });
  for (const y of [0.255, -0.255]) { BP.box([0, y, -0.02], [0.044, 0.012, 0.012], 0xb8bec8, { n: 3.4, rough: 0.3, metal: 0.8 }); BP.c([0, y, -0.034], 0.007, 0.007, 0.176, 0xb8bec8, { n: 6, r: [0, 0, PI / 2], rough: 0.3, metal: 0.8 }); for (const s of [1, -1]) BP.c([s * 0.074, y, -0.034], 0.028, 0.028, 0.03, C.wheel, { n: 10, r: [0, 0, PI / 2], rough: 0.5 }); }
  strap(T_, smoothPath(6, (t) => { const x = lerp(-0.12, 0.17, t), y = lerp(0.41, -0.05, t); return [x, y, tZ(TO, x, y, E_ + 0.002) + 0.004]; }), 0.017, 0.004, 0x23232a, { rough: 0.7 });
  // head: hair, snapback cap with a curved peak
  headShell(S, HD, C.hair, { sc: 1.04, low: lowEdge(0.07, -0.03, -0.075, 0.8, 1.9), vol: 0.012, back: 0.02, sh: hairSh, nu: 28, nv: 5, rough: 0.45 });
  { const hl = mixHex(C.hair, 0xc8a080, 0.3);
    for (const s of [1, -1]) {
      lock(S, HD, C.hair, [s * 1.25, 0.03, 1.07], [s * 1.55, -0.02, 1.10], [s * 1.78, -0.085, 1.075], 0.017, 0.010, [0, 0, -0.006]);
      lock(S, HD, hl, [s * 2.2, 0.0, 1.075], [s * 2.5, -0.05, 1.10], [s * 2.72, -0.115, 1.08], 0.019, 0.011);
    }
    lock(S, HD, hl, [PI - 0.35, 0.0, 1.08], [PI - 0.15, -0.06, 1.105], [PI - 0.05, -0.125, 1.085], 0.02, 0.011);
    lock(S, HD, C.hair, [PI + 0.35, 0.0, 1.08], [PI + 0.15, -0.06, 1.105], [PI + 0.05, -0.125, 1.085], 0.02, 0.011);
    for (const sd of [1, -1]) { lock(S, HD, hl, [sd * 0.95, 0.044, 1.07], [sd * 1.08, 0.012, 1.10], [sd * 1.18, -0.032, 1.08], 0.017, 0.010, null, { tip: 0.35 }); lock(S, HD, C.hair, [sd * 1.18, 0.04, 1.07], [sd * 1.32, 0.0, 1.10], [sd * 1.42, -0.05, 1.08], 0.016, 0.010, null, { tip: 0.35 }); } }
  const cl_ = (th) => { const a = abs(((th + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI); return lerp(0.052, 0.02, sstep(0.3, 2.4, a)); };
  headShell(S, HD, C.cap, { sc: 1.085, low: cl_, vol: 0.02, ys: 1.03, nu: 26, nv: 6, rough: 0.85, pw: 0.95 });
  for (let i = 0; i < 6; i++) { const th = i * PI / 3; seam(HD, smoothPath(8, (t) => { const y = lerp(cl_(th) + 0.001, 0.135, Math.pow(t, 0.95)), r = ringAt(rows, y / 1.03); return [r.rx * (1.085 + 0.02 * sin(PI * t)) * sin(th), y + 0.002, r.cz + r.rz * (1.085 + 0.02 * sin(PI * t)) * cos(th)]; }), mixHex(C.cap, 0x000000, 0.35), 0.0022); }
  HD.s([0, 0.141, -0.019], [0.012, 0.007, 0.012], mixHex(C.cap, 0x808080, 0.15), { q: 0, rough: 0.8 });
  const pk = (u, vv, top) => { const a = lerp(-1.02, 1.02, u), R = lerp(0.118, 0.205, vv); return [lerp(0.098, 0.106, vv) * 1.07 * sin(a), 0.042 - vv * vv * 0.02 + (top ? 0 : -0.005), R * cos(a) - 0.002]; };
  HD.surf(12, 3, (u, vv, out) => { const p = pk(u, vv, true); out[0] = p[0]; out[1] = p[1]; out[2] = p[2]; out[3] = 1 - 0.1 * vv; }, C.cap, { rough: 0.8 });
  HD.surf(12, 3, (u, vv, out) => { const p = pk(1 - u, vv, false); out[0] = p[0]; out[1] = p[1]; out[2] = p[2]; out[3] = 0.7; }, mixHex(C.cap, 0x000000, 0.35), { rough: 0.8 });
  HD.sweep(smoothPath(14, (t) => { const p = pk(t, 1, true); return [p[0], p[1] + 0.001, p[2]]; }), 0.0035, 0.004, mixHex(C.cap, 0x000000, 0.2), { ts: 14, rs: 4, rough: 0.8 });
  HD.sweep(smoothPath(14, (t) => { const p = pk(t, 0.55, true); return [p[0], p[1] + 0.0015, p[2]]; }), 0.0016, 0.0016, mixHex(C.cap, 0x000000, 0.4), { ts: 12, rs: 3, rough: 0.8 });
  HD.poly([0, 0.07, HF(rows, 0, 0.07) * 1.1 + 0.005], starPts(5, 0.02, 0.009), 0.004, C.sole, { r: [-0.25, 0, 0], rough: 0.5 }); // cap badge
  S.headTop = 0.17;
}

function heroSparkle(S, v) {
  const C = v ? { hood: 0x2a3078, hood2: 0x4c56c8, lav: 0x8f7af0, legg: 0x3a2a88, shoe: 0x2a3070, sole: 0x5af2ff, hair: 0x5ae8f4, star: 0xffe27a, iris: 0xff5fd0, horn: [0xdcefff, 0x8adcff, 0xeed2ff], mane: [0x3f33a8, 0x6d44de, 0xc650dc, 0xff68b6, 0x3fd9ff, 0x66f2d5], skin: 0xe8bea0, ear: 0xc0a8ff }
    : { hood: 0xf3e6f4, hood2: 0xf4a0c8, lav: 0xb79af0, legg: 0x7a52c8, shoe: 0xf6f3f8, sole: 0xf4a0c8, hair: 0xffa8d4, star: 0xffe27a, iris: 0x8a5ae8, horn: [0xf8eaba, 0xf2cc82, 0xfbe6ee], mane: [0xff6a8a, 0xffa24a, 0xffe05a, 0x6ae09a, 0x5ab8ff, 0xa678ff], skin: 0xf0c8a8, ear: 0xf4a0c8 };
  const skin = C.skin, TO = { w: 0.88, d: 0.94, bust: 0.012, sh: 0.95 }, T_ = S.P.torso, HD = S.P.head, E_ = 0.016;
  const rows = headBuild(S, { skin, f: 1, jaw: 0.15, w: 0.98, chin: 0.84, cw: 0.025, iris: C.iris, irisK: 1.05, brow: mixHex(C.hair, 0x000000, 0.4), browT: 0.75, browArch: 1.25, browAng: -0.15, smile: 0.9, grin: true, ns: 0.78, lf: 0.82, lash: 2, lip: mixHex(skin, 0xe0607a, 0.5), eyeS: 1.12, eyeH: 1.08, eyeTilt: 0.09, lid: 1.0, blush: 1.5, neckR: 0.052, tone: [1, 1, 1] });
  pelvisBuild(S, C.legg, { fem: true, w: 0.94, rough: 0.45, top: 0.0 });
  const fold = foldFn([[0.05, 0.1, 30], [0.28, 0.07, 38]], 0.014, 5);
  torsoBuild(S, C.hood, Object.assign({}, TO, { fold, nu: 24, rough: 0.9 }), E_ + 0.002); // round 8 V2: ONE torso loft (the duplicate 2 mm shell z-fought with it: white specks and streaks)
  const hm = tRing(TO, -0.075, E_ + 0.008); T_.band(-0.08, hm.rx, hm.rz, 0.04, 0.007, C.hood2, { cz: hm.cz, nu: 24, rough: 0.95 });
  const pz = tZ(TO, 0, 0.04, E_ + 0.002); // (round 8 V2: the pink 'belly patch' box is gone)
  T_.loft([{ y: 0.405, rx: 0.15, rz: 0.115, cz: -0.025 }, { y: 0.465, rx: 0.13, rz: 0.11, cz: -0.035 }, { y: 0.53, rx: 0.1, rz: 0.1, cz: -0.025 }], C.hood, { nu: 20, sub: 2, a0: 0.9, a1: PI * 2 - 0.9, rough: 0.92, fold: foldFn([[0.46, 0.07, 36]], 0.03, 9), fk: 3 }); // hood drape
  T_.poly([0.0, 0.2, tZ(TO, 0, 0.2, E_ + 0.002) + 0.003], starPts(5, 0.052, 0.023), 0.008, C.star, { rough: 0.4, metal: 0.3 }); // round 8 V2: ONE big chest star (the thin straps and the scattered mini stars read as specks)
  for (const s of [1, -1]) {
    const k = s > 0 ? 'L' : 'R', TH = S.P['th' + k], KN = S.P['kn' + k];
    armBuild(S, s, { skin, sleeve: C.hood, sT: 0.011, cuff: C.hood2, cuffH: 0.06, cT: 0.007, r: 1.0, fem: true, fa: 1.1, sRough: 0.92, hs: 0.98 });
    legBuild(S, s, { pant: C.legg, r: 0.99, fem: true, fa: 0.5, rough: 0.42, metal: 0.05, pT: 0.003 });
    for (const [y, a] of [[-0.12, 0.2], [-0.27, -0.15]]) TH.poly([s * 0.066, y, 0.061], starPts(5, 0.034, 0.015), 0.004, C.star, { r: [0, s * 0.85, a], rough: 0.4, metal: 0.3 });
    KN.poly([s * 0.04, -0.1, 0.055], starPts(5, 0.026, 0.012), 0.004, C.star, { r: [0, s * 0.3, -a0(s)], rough: 0.4, metal: 0.3 });
    shoeBuild(S, s, { type: 'heavy', col: C.shoe, sole: C.sole, toe: mixHex(C.shoe, C.sole, 0.35), lace: mixHex(C.sole, 0xffffff, 0.5), collar: C.sole, fem: true, rough: 0.5 });
  }
  // unicorn hood (up): face opening, pink piping, ears, spiral horn, hair fringe and face-framing locks, rainbow mane
  const rimLow = (th) => { const a = abs(((th + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI); return lerp(0.074, -0.128, sstep(0.82, 1.32, a)); };
  const hoodS = { sc: 1.22, sz: 1.06, low: rimLow, vol: 0.05, back: 0.05, ys: 1.1, nu: 28, nv: 7, rough: 0.93, pw: 0.9 };
  headShell(S, HD, C.hood, Object.assign({ sh: (x, y, z, nx, ny) => 1 - 0.1 * max(0, -ny) }, hoodS));
  headShell(S, HD, mixHex(C.hair, 0x000000, 0.14), { sc: 1.03, low: lowEdge(0.035, -0.02, -0.07, 0.8, 1.9), vol: 0.008, sh: hairSh, nu: 24, nv: 4, rough: 0.4 });
  HD.sweep(smoothPath(26, (t) => { const th = lerp(-1.36, 1.36, t), y = rimLow(th) * 1.1, r = ringAt(rows, rimLow(th)); return [r.rx * 1.222 * sin(th), y, r.cz + 1.06 * r.rz * 1.222 * cos(th)]; }), 0.0085, 0.0095, C.hood2, { ts: 24, rs: 4, rough: 0.9 });
  for (const s of [1, -1]) {
    const ear = [{ y: 0, rx: 0.03, rz: 0.019 }, { y: 0.045, rx: 0.028, rz: 0.017 }, { y: 0.095, rx: 0.014, rz: 0.01 }, { y: 0.128, rx: 0.002, rz: 0.002 }];
    HD.loft(ear, C.hood, { nu: 12, sub: 2, pos: [s * 0.075, 0.125, 0.02], r: [0.1, 0, -s * 0.32], rough: 0.93 });
    HD.loft(ear.map((q) => ({ y: q.y + 0.004, rx: q.rx * 0.62, rz: q.rz * 0.8 })), C.ear, { nu: 10, sub: 2, pos: [s * 0.075, 0.125, 0.032], r: [0.1, 0, -s * 0.32], rough: 0.95 });
    // face-framing locks (chunky, down to the jaw) and a thicker lock behind them
    lock(S, HD, C.hair, [s * 0.98, 0.07, 1.07], [s * 1.36, -0.03, 1.11], [s * 1.44, -0.15, 1.09], 0.019, 0.011, [0, 0, -0.012]);
    lock(S, HD, mixHex(C.hair, 0xffffff, 0.16), [s * 1.5, 0.05, 1.08], [s * 1.7, -0.06, 1.12], [s * 1.85, -0.17, 1.10], 0.021, 0.012);
  }
  for (let k = 0; k < 6; k++) { const th = -0.65 + k * 0.26, sd = th < 0 ? -1 : 1; lock(S, HD, k % 2 ? C.hair : mixHex(C.hair, 0xffffff, 0.14), [th * 0.8, 0.098, 1.05], [th * 1.02, 0.074, 1.085], [th * 1.22 + sd * 0.08, 0.040 + 0.006 * abs(k - 2.5), 1.09], 0.0145, 0.0085, [0, 0, 0.004]); }
  const horn = (th, y) => 1 + 0.16 * sin(th * 2 - y * 75);
  HD.loft([{ y: 0, rx: 0.03, rz: 0.03 }, { y: 0.05, rx: 0.024, rz: 0.024 }, { y: 0.1, rx: 0.017, rz: 0.017 }, { y: 0.15, rx: 0.01, rz: 0.01 }, { y: 0.205, rx: 0.002, rz: 0.002 }], C.horn[0], { nu: 12, sub: 2, pos: [0, 0.118, 0.065], r: [0.42, 0, 0], rough: 0.3, metal: 0.25, fold: horn, fk: 3, sh: (x, y, z) => (y > 0.28 ? [1, 0.9, 0.72] : 1) });
  HD.band(0.12, 0.034, 0.034, 0.014, 0.0045, C.horn[1], { cx: 0, cz: 0.062, r: [0.42, 0, 0], rough: 0.3, metal: 0.5 });
  // rainbow mane down the back of the hood
  const mg = S.group(S.head, 0, 0, 0), MP = S.part('mane', mg);
  for (let i = 0; i < 6; i++) {
    const xi = (i - 2.5) * 0.04, len = [0.46, 0.52, 0.56, 0.56, 0.52, 0.46][i], h0 = 0.16 - Math.abs(i - 2.5) * 0.02;
    MP.sweep([[xi * 0.6, h0, -0.07], [xi * 0.95, 0.07, -0.158], [xi * 1.15, -0.1, -0.2], [xi * 1.28, -0.1 - len * 0.55, -0.205], [xi * 1.35, -0.1 - len, -0.185]], [0.019, 0.024, 0.026, 0.021, 0.003], [0.012, 0.016, 0.016, 0.012, 0.003], C.mane[i], { ts: 10, rs: 5, up: [0, 0, 1], round: true, rough: 0.45 });
  }
  S.addSway(mg, { bx: 0.04, ax: 0.04, az: 0.03, run: 0.55, air: 0.9, f: 3.0 });
  S.headTop = 0.3;
}
const a0 = (s) => 0.2 * s;

const BUILDERS = { captain: heroCaptain, nova: heroNova, bolt: heroBolt, chef: heroChef, kai: heroKai, sparkle: heroSparkle };
const MERGED = new Map(); // hero+variant -> { lit, glow, tris, trisAll, alpha } baked once, shared by every rig of that hero/variant

// Transform every Part's slot arrays into the wrap frame (rest pose) and merge them: lit slots (m a) -> one geometry, glow slots (g h v) -> another.
function bakeMerged(THREE, S, k, v) {
  const mk = () => ({ p: [], n: [], c: [], s: [], b: [], b2: [], w2: [] });
  const L = mk(), G = mk();
  let tris = 0, trisAll = 0, alpha = false;
  const mm = new THREE.Matrix4(), nm = new THREE.Matrix3(), pv = new THREE.Vector3(), nv = new THREE.Vector3();
  const glowC = cc(S.glowHex), visC = cc(0xbfeaff), bidx = new Map(S.bones.map((b, i) => [b, i]));
  let WARP = null, TORSO = false; // comic ink: height-dependent body shape, see shape()
  // the trousers used to be a wide tube around a narrower torso (a bucket at the waist). Legs now narrow into the hips, the trunk is a V (slim waist, broad chest) and the top's hem lies OVER the trousers.
  const hipY = K.hip, shape = () => {
    if (WARP === 'leg' && pv.y > hipY - 0.30) {
      const t = sstep(hipY - 0.30, hipY + 0.02, pv.y), lim = lerp(0.27, 0.164, t), sg = pv.x < 0 ? -1 : 1, ax = abs(pv.x), k0 = lim * 0.72;
      if (ax > k0) pv.x = sg * (k0 + (lim - k0) * Math.tanh((ax - k0) / (lim - k0)));
      pv.z *= lerp(1, 0.72, t);
    } else if (WARP === 'trunk') {
      const y = pv.y - hipY, ch = sstep(0.16, 0.42, y), ws = 1 - sstep(0.02, 0.10, abs(y - 0.14)), hem = TORSO ? 1 - sstep(0.02, 0.10, y) : 0, k1 = 1 + 0.09 * ch - 0.05 * ws + 0.10 * hem;
      pv.x *= k1; pv.z *= 1 + 0.04 * ch - 0.03 * ws + 0.10 * hem;
    }
  };
  let CK = null; // set per part below (round 7 W2 chunk)
  const emit = (A, D, bi, sn) => {
    const cnt = A.p.length / 3;
    for (let i = 0; i < cnt; i++) {
      pv.set(A.p[i * 3], A.p[i * 3 + 1], A.p[i * 3 + 2]).applyMatrix4(mm);
      nv.set(A.n[i * 3], A.n[i * 3 + 1], A.n[i * 3 + 2]).applyMatrix3(nm).normalize();
      if (CK) { pv.x = CK.cx + (pv.x - CK.cx) * CK.rs; pv.z *= CK.rz; nv.x /= CK.rs; nv.z /= CK.rz; nv.normalize(); }
      if (WARP) shape();
      D.p.push(pv.x, pv.y, pv.z); D.n.push(nv.x, nv.y, nv.z); D.b.push(bi);
      const sb = A.sb[i]; D.b2.push(sb ? bidx.get(sb) : bi); D.w2.push(sb ? A.sw[i] : 0);
      if (sn === 'a') { D.c.push(1, 1, 1, 0); D.s.push(A.s[i * 3], A.s[i * 3 + 1], A.s[i * 3 + 2]); }
      else if (sn === 'g') { D.c.push(glowC.r, glowC.g, glowC.b, 1); D.s.push(1, 0, 0); }
      else if (sn === 'h') { D.c.push(1, 1, 1, 1); D.s.push(1, 0, 0); }
      else if (sn === 'u') { D.c.push(A.c[i * 3], A.c[i * 3 + 1], A.c[i * 3 + 2], 1); D.s.push(1, 0, 0); } // unlit, the part's own colour (dim LEDs, screens)
      else if (sn === 'v') { D.c.push(visC.r, visC.g, visC.b, 0.3); D.s.push(1, 0, 0); }
      else { D.c.push(A.c[i * 3], A.c[i * 3 + 1], A.c[i * 3 + 2], 1); D.s.push(A.s[i * 3], A.s[i * 3 + 1], A.s[i * 3 + 2]); }
    }
  };
  const CH = CHUNK_ON.v ? CHUNK[k] : null, rootOf = (g) => { for (let o = g; o; o = o.parent) { if (S.chunkCat.has(o)) return S.chunkCat.get(o); } return null; };
  for (const part of S.parts) {
    const bi = bidx.get(part.group);
    mm.copy(part.group.matrixWorld); nm.getNormalMatrix(mm);
    const cat = CH ? rootOf(part.group) : null, cx0 = part.group.matrixWorld.elements[12];
    let rs = 1, rz = 1, cxA = 0; WARP = CH ? cat : null; TORSO = part.group === S.torso || part.name === 'torso';
    if (cat) { // radial factor about the limb axis (x = the bone's x, z = 0)
      if (cat === 'leg') { rs = rz = CH.leg; cxA = cx0; } else if (cat === 'arm') { rs = rz = CH.arm; cxA = cx0; } else if (cat === 'hand') { rs = rz = CH.hand; cxA = cx0; } else if (cat === 'foot') { rs = CH.foot; rz = 1; cxA = cx0; }
      else if (cat === 'trunk') { rs = CH.tx; rz = CH.tz; cxA = 0; } else if (cat === 'cloth') { rs = rz = CH.cloth; cxA = 0; }
    }
    const chunk = rs !== 1 || rz !== 1;
    for (const sn in part.sl) {
      const A = part.sl[sn]; if (!A.tris) continue;
      const glow = sn === 'g' || sn === 'h' || sn === 'v' || sn === 'u', D = glow ? G : L;
      if (sn === 'v') alpha = true;
      CK = chunk ? { cx: cxA, rs, rz } : null; emit(A, D, bi, sn); CK = null; trisAll += A.tris; tris += A.tris;
    }
  }
  const geo = (D) => {
    if (!D.p.length) return null;
    const n = D.p.length / 3, g = new THREE.BufferGeometry(), sw = new Float32Array(n * 4), si = new Uint16Array(n * 4);
    for (let i = 0; i < n; i++) { const w = D.w2[i]; sw[i * 4] = 1 - w; sw[i * 4 + 1] = w; si[i * 4] = D.b[i]; si[i * 4 + 1] = D.b2[i]; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(D.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(D.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(D.c, 4)); g.setAttribute('surf', new THREE.Float32BufferAttribute(D.s, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    return g;
  };
  const report = S.parts.map((p) => [p.name, Object.values(p.sl).reduce((a, x) => a + x.tris, 0)]).filter((r) => r[1]);
  return { lit: geo(L), glow: geo(G), tris, trisAll, alpha, report };
}

// the hero material: ONE material for cloth / skin / leather / metal (roughness + metalness come from the per-vertex `surf` attribute); vertex alpha 0 = the player's colour;
// a soft player-colour fresnel rim; metals get a cheap sky / ground tint (the scene has no environment map). lite = Lambert (Ultra-Fast): same vertex colours, no specular.
function heroMat(THREE, color, lite, uni) {
  const m = lite ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  m.userData = { rimColor: uni.rimColor, rimStrength: uni.rimStrength, real: true, lite };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rimColor = uni.rimColor; sh.uniforms.rimStrength = uni.rimStrength;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 surf;\nvarying vec3 vSurf;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
    let f = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 rimColor;\nuniform float rimStrength;\nvarying vec3 vSurf;')
      .replace('#include <color_fragment>', ['#if defined( USE_COLOR_ALPHA )', ' diffuseColor.rgb *= mix( rimColor, vColor.rgb, vColor.a );', '#elif defined( USE_COLOR )', ' diffuseColor.rgb *= vColor;', '#endif'].join('\n'));
    if (!lite) f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;');
    f = f.replace('#include <emissivemap_fragment>', ['#include <emissivemap_fragment>',
      '{ float nv = saturate(dot(normal, normalize(vViewPosition))); float pF = 1.0 - nv;',
      // style3W1: the player-colour rim drew a saturated magenta fringe along dark edges (hair, hats, helmets, coats): it now takes most of its hue from the surface it sits on and is weaker on dark surfaces
      '  float rimL = dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11)); vec3 rimC = mix(rimColor, diffuseColor.rgb * 1.2 + 0.02, 0.66);',
      '  totalEmissiveRadiance += rimC * pow(pF, 4.2) * rimStrength * (0.35 + 0.65 * smoothstep(0.04, 0.45, rimL));',
      '  vec3 wn = inverseTransformDirection(normal, viewMatrix);',
      '  vec3 env = mix(vec3(0.42, 0.33, 0.25), vec3(0.50, 0.66, 0.95), wn.y * 0.5 + 0.5);',
      '  totalEmissiveRadiance += env * diffuseColor.rgb * vSurf.y * (0.3 + 0.9 * pF * pF);',
      // styleS2: a soft sky-coloured edge light on every surface (bevels and silhouettes catch light) and a warm skin rim
      '  totalEmissiveRadiance += vec3(0.62, 0.76, 1.0) * diffuseColor.rgb * (1.0 - vSurf.y) * pow(pF, 3.0) * 0.14;',
      '  totalEmissiveRadiance += vec3(1.0, 0.56, 0.40) * diffuseColor.rgb * vSurf.z * pow(pF, 2.6) * 0.20; }'].join('\n'));
    // styleS2 skin: a wrapped, warm terminator (light bleeds a little past the shadow line, tinted red like skin); no self-shadowing on heroes, so this is exact
    f = f.replace('#include <lights_fragment_end>', ['#include <lights_fragment_end>', '#if NUM_DIR_LIGHTS > 0',
      'if (vSurf.z > 0.0) { vec3 wrp = vec3(0.0); for (int i = 0; i < NUM_DIR_LIGHTS; i++) { float nl = dot(normal, directionalLights[i].direction); float w = saturate((nl + 0.55) / 1.55); wrp += directionalLights[i].color * max(0.0, w * w - saturate(nl)); }',
      '  reflectedLight.directDiffuse += wrp * RECIPROCAL_PI * diffuseColor.rgb * vec3(1.0, 0.40, 0.26) * vSurf.z * 2.0; }', '#endif'].join('\n'));
    sh.fragmentShader = f;
  };
  if (INK.on) m.defines = { ...(m.defines || {}), INK_CEL: 1 };
  m.customProgramCacheKey = () => 'real-hero-v4' + (lite ? 'L' : 'S'); // v3 = style3W1 rim
  return uni.camFade ? uni.camFade(m, 'nearA') : m; // round 7 W2: smooth alpha fade (was the 'near' screen-door dither). style5 Y3: a camera pulled in against a wall dithers the hero (and its glove) away instead of filling the corner with black wedges
}

export function buildHeroBody(THREE, toon, addRim, key, variant, color, opts) {
  init(THREE);
  const v = variant === 1 ? 1 : 0, k = BUILDERS[key] ? key : 'captain', ck = k + v, lite = !!(opts && opts.lite);
  const S = makeSkeleton(THREE, color == null ? 0xffffff : color, k);
  let M = MERGED.get(ck);
  S.skip = !!M; // second and later rigs of the same hero/variant only rebuild the (cheap) bone hierarchy
  BUILDERS[k](S, v);
  S.wrap.updateMatrixWorld(true); // rest pose: bone matrices relative to the wrap (still at scale 1)
  if (!M) {
    M = bakeMerged(THREE, S, k, v);
    // styleS2: the distant LOD = the same builder run in `lod` mode (no face / fingers / micro parts, coarser lofts); same bone order, so it shares the skeleton
    const S1 = makeSkeleton(THREE, 0xffffff, k, true); BUILDERS[k](S1, v); S1.wrap.updateMatrixWorld(true);
    M.lod1 = bakeMerged(THREE, S1, k, v);
    MERGED.set(ck, M);
  }
  const uni = { rimColor: { value: new THREE.Color(S.color_) }, rimStrength: { value: 0.16 }, camFade: opts && opts.camFade };
  const std = heroMat(THREE, S.color_, false, uni), lam = heroMat(THREE, S.color_, true, uni); // per rig: the hit flash drives their emissive
  const skel = new THREE.Skeleton(S.bones);
  const I = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2.2);
  const mkMesh = (geo, mat, shadow, parent) => {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.castShadow = shadow; m.receiveShadow = false; m.raycast = () => {};
    m.boundingSphere = sphere; // fixed generous bound (feet to hat, arms out): no per-frame skinned bounds
    parent.add(m); m.bind(skel, I);
    return m;
  };
  const lod = new THREE.LOD(), g0 = new THREE.Group(), g1 = new THREE.Group();
  const litMesh = mkMesh(M.lit, lite ? lam : std, true, g0), lit1 = mkMesh(M.lod1.lit, lite ? lam : std, true, g1);
  S.mats.push(std, lam);
  let glowMesh = null;
  const mkGlow = (D, parent) => { if (!D.glow) return null; const gm = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: D.alpha, depthWrite: !D.alpha }); if (uni.camFade) uni.camFade(gm, 'nearA'); S.glowMats.push(gm); return mkMesh(D.glow, gm, false, parent); };
  glowMesh = mkGlow(M, g0); mkGlow(M.lod1, g1);
  lod.addLevel(g0, 0); lod.addLevel(g1, LOD_DIST, 0.1); S.wrap.add(lod);
  for (const k2 of ['L', 'R']) { S.arm[k2].hand.scale.setScalar(HAND_S); S.leg[k2].ft.scale.set(FOOT_S, 1, 1.12); }
  S.head.scale.setScalar(HS); // after the bind: the head (hair, hat, face, the top of the neck) is a little bigger than life: the face reads at game distance
  S.wrap.scale.setScalar(S.D.s); // after the bind: the whole hero is a little taller / shorter than 1.8 m
  const hand = S.arm.R.hand;
  const parts = {
    hips: S.hips, torso: S.torso, head: S.head,
    armL: { sh: S.arm.L.sh, el: S.arm.L.el, hand: S.arm.L.hand }, armR: { sh: S.arm.R.sh, el: S.arm.R.el, hand },
    legL: { th: S.leg.L.th, kn: S.leg.L.kn }, legR: { th: S.leg.R.th, kn: S.leg.R.kn },
    fingL: S.hands && S.hands.L, fingR: S.hands && S.hands.R, // round 8 V2: finger / thumb bones (handPose)
  };
  const gripY = (K.hip + K.waist + K.shY + 0.545) * S.D.s; // height of the glider handlebar in the character frame: both hands reach it with slightly bent elbows
  return {
    wrap: S.wrap, mats: S.mats, mixer: null, actions: null, hand, head: S.head, headTop: S.headTop * S.D.s * HS, parts,
    extras: { blink: S.eyes, glowMats: S.glowMats, sway: S.sway, ankleL: S.leg.L.ft, ankleR: S.leg.R.ft, skullTop: S.skullTop, tris: M.tris, trisAll: M.trisAll, tris1: M.lod1.tris, partTris: M.report, partTris1: M.lod1.report, key: k, variant: v, skeleton: skel,
      meshes: glowMesh ? [litMesh, glowMesh] : [litMesh], scale: S.D.s, gripY, shX: S.D.shX, emote: S.emote,
      lod: { object: lod, get level() { return lod.getCurrentLevel(); } },
      setLite: (on) => { const w = on ? lam : std; if (litMesh.material !== w) { litMesh.material = w; lit1.material = w; } } },
  };
}

// ================================================================== animation
const HDY = 0, HX = 1, HZ = 2, HRX = 3, HRY = 4, HRZ = 5, TRX = 6, TRY = 7, TRZ = 8, NRX = 9, NRY = 10, NRZ = 11,
  LSX = 12, LSY = 13, LSZ = 14, LE = 15, RSX = 16, RSY = 17, RSZ = 18, RE = 19, LTX = 20, LTY = 21, LTZ = 22, LK = 23, RTX = 24, RTY = 25, RTZ = 26, RK = 27, NCH = 28;
const AZ = 0.085; // arms hang a little away from the hips (shoulder abduction)
const REST = new Float32Array(NCH); REST[LSZ] = AZ; REST[RSZ] = -AZ; REST[LE] = -0.12; REST[RE] = -0.12; REST[LTZ] = 0.03; REST[RTZ] = -0.03;
const POSE = new Float32Array(NCH), TGT = new Float32Array(NCH);
const B_IDLE = 0, B_RUN = 1, B_JUMP = 2, B_FALL = 3, B_SKY = 4, B_GLIDE = 5, B_LAND = 6, B_CHEER = 7, B_DEAD = 8, B_BACK = 9, NB = 10; // B_BACK (style6 Z2): the procedural run, kept for back-pedalling while the mocap run drives forward / strafing

// styleS2 round 2: per-hero idle persona. ss = which leg carries the weight (+1 = the character's LEFT), st = stance depth, sway = how much the weight drifts, lean / nx / tilt = torso lean (- = chest out), head nod, head tilt,
// bob = bounce, gk = the knee that is up in the glide (+1 = left); hL / hR = optional hand targets in the TORSO frame [x, y, z, pole x, y, z] (hand on hip / in the pocket / on the strap), solved with the arm IK
const IDLE = {
  captain: { ss: -1, st: 1.0, sway: 1, lean: -0.035, nx: -0.07, tilt: 0.05, gk: -1, hR: [-0.240, -0.012, 0.035, -1, -0.25, -0.55] },
  nova: { ss: 1, st: 0.9, sway: 1, lean: -0.02, nx: -0.02, tilt: -0.07, gk: 1, hL: [0.125, 0.245, 0.150, 0.8, -0.6, -0.5] },
  bolt: { ss: -1, st: 0.6, sway: 0.4, lean: -0.03, nx: 0, tilt: 0, gk: -1 },
  chef: { ss: 1, st: 0.75, sway: 0.8, lean: -0.06, nx: -0.05, tilt: 0.03, gk: 1, hL: [0.262, -0.02, 0.05, 1, -0.2, -0.55], hR: [-0.262, -0.02, 0.05, -1, -0.2, -0.55] },
  kai: { ss: -1, st: 1.2, sway: 1, lean: 0.025, nx: -0.1, tilt: 0.1, bob: 1, gk: -1, hL: [0.150, 0.020, 0.108, 0.9, -0.7, -0.4], hR: [-0.150, 0.020, 0.108, -0.9, -0.7, -0.4] },
  sparkle: { ss: 1, st: 1.0, sway: 1.4, lean: -0.02, nx: -0.03, tilt: -0.1, gk: 1, hR: [-0.215, -0.005, 0.03, -1, -0.25, -0.55] },
};
// relaxed contrapposto: the hips shift over the loaded leg (that hip up), the shoulders tilt the other way, the free leg steps forward and out with a soft knee, arms hang with bent elbows (no A-pose)
function poseIdle(t, a) {
  const P = POSE, IS = a.IS || IDLE.captain, br = sin(t * 2.0), sh = sin(t * 0.5), lk = max(0, sin(t * 0.23 + 0.6)), look = sin(t * 1.1) * lk * lk * 0.55;
  const w = (IS.ss + 0.14 * sh * IS.sway) * IS.st, aw = abs(w), sd = IS.ss > 0 ? 1 : -1; // sd = the loaded side (+1 = left leg)
  P[HX] = w * 0.036; P[HRZ] = w * 0.065; P[HRY] = -w * 0.05; P[TRZ] = -w * 0.115 + sh * 0.01; P[TRY] = w * 0.08 + look * 0.1; P[TRX] = 0.012 + br * 0.01 + IS.lean;
  P[NRY] = look - w * 0.03; P[NRZ] = IS.tilt + w * 0.05; P[NRX] = 0.03 * br + IS.nx; P[HDY] = -0.004 * br - 0.008 * aw - (IS.bob ? 0.007 * (0.5 - 0.5 * cos(t * 4.4)) : 0);
  const fAb = 0.07 + 0.05 * aw, fFw = 0.12 + 0.05 * aw, fK = fFw * 1.7, fz = 0.03 + fAb;
  const extF = (K.th * cos(fFw) + K.sh * cos(fFw - fK)) * cos(fz); // vertical reach of the free leg (thigh forward -fFw, knee bends back by fK)
  const kS = Math.acos(cl((extF / cos(0.03) - K.th) / K.sh, cos(0.2), 1)); // the loaded knee flexes just enough that both soles are near the floor
  const hz = P[HRZ];
  if (sd > 0) { // left leg loaded
    P[LTX] = 0; P[LK] = kS; P[LTZ] = 0.03 - hz; P[LTY] = 0.1; P[RTX] = -fFw; P[RK] = fK; P[RTZ] = -0.03 - hz - fAb; P[RTY] = -0.22;
  } else {
    P[RTX] = 0; P[RK] = kS; P[RTZ] = -0.03 - hz; P[RTY] = -0.1; P[LTX] = -fFw; P[LK] = fK; P[LTZ] = 0.03 - hz + fAb; P[LTY] = 0.22;
  }
  P[LSX] = -0.06 + br * 0.014 + sh * 0.02 - (sd < 0 ? 0.05 : 0); P[RSX] = -0.06 + br * 0.014 - sh * 0.02 - (sd > 0 ? 0.05 : 0);
  P[LSZ] = AZ + 0.03 + br * 0.012; P[RSZ] = -AZ - 0.03 - br * 0.012; P[LE] = -0.36; P[RE] = -0.36;
}
// r5 g2: leg swing wave. Stance half (m in [pi, 2pi)): 1 -> -1 LINEAR, so the planted foot moves back over the ground at a constant speed (a sine has zero speed at touch-down and lift-off = the
// foot slides there); recovery half: -1 -> 1 eased (smoothstep). Continuous at both joins; the pose smoothing (30 /s) rounds the corner of the velocity step.
function stepWave(p) {
  const TWO = Math.PI * 2; let m = (p + Math.PI / 2) % TWO; if (m < 0) m += TWO;
  if (m < Math.PI) { const u = m / Math.PI; return -1 + 2 * u * u * (3 - 2 * u); }
  return 1 - 2 * (m - Math.PI) / Math.PI;
}
function poseRun(t, a) {
  // r5 g2: the step phase (a.ph) and the stride length follow the REAL ground speed (a.sp), so the planted foot stays planted (see animateHero for phase / cadence).
  // real r1: weight. The hips drop at mid-stance and rise between steps (double-frequency bob), roll over the planted foot, yaw against the torso; the shoulders counter-rotate; the head stays level.
  const P = POSE, ph = a.ph, f = a.f, s = a.s, ab = min(1, abs(f)), as = min(1, abs(s)), sg = f >= 0 ? 1 : -1;
  const stride = cl(0.42 + 0.1 * a.sp, 0.55, 1.12);
  const A = f >= 0 ? f * stride : f * stride * 0.78, An = A / 0.85;
  for (let i = 0; i < 2; i++) {
    const p = ph + i * Math.PI, sn = sin(p), cs = cos(p), rec = max(0, cs * sg);
    const th = -abs(A) * stepWave(sg > 0 ? p : p + Math.PI) - 0.12 * as * cs, kn = ab * (0.22 * max(0, -cs * sg) + 1.25 * Math.pow(rec, 1.3)) + as * (0.15 + 0.55 * max(0, cs));
    const tz_ = s * 0.5 * stepWave(p) + (i ? -0.035 : 0.035);
    if (i === 0) { P[LTX] = th; P[LK] = kn; P[LTZ] = tz_; } else { P[RTX] = th; P[RK] = kn; P[RTZ] = tz_; }
  }
  const sn = sin(ph), c2 = cos(ph * 2), bob = (0.55 + 0.45 * min(1, a.sp / 6));
  P[HDY] = -0.03 * ab * bob * (0.5 - 0.5 * c2) + 0.012 * ab; P[HRZ] = 0.06 * sn * ab - s * 0.03; P[HRY] = -0.14 * An * sn; P[HX] = 0.012 * sn * ab;
  P[TRY] = 0.26 * An * sn; P[TRX] = f > 0 ? 0.36 * f * (0.65 + 0.35 * min(1, a.sp / 6)) : 0.08 * f; P[HRX] = 0.06 * f; P[TRZ] = -0.05 * sn * ab - s * 0.1;
  P[NRX] = -0.88 * (P[TRX] + P[HRX]); P[NRY] = -0.7 * (P[TRY] + P[HRY]); P[NRZ] = -0.6 * (P[HRZ] + P[TRZ]);
  const sw = A * 1.3 + as * 0.35 * sin(ph * 0.5);
  P[LSX] = sw * sn; P[RSX] = -sw * sn; P[LSZ] = AZ + 0.07 * as; P[RSZ] = -AZ - 0.07 * as;
  P[LE] = -(0.25 + 0.75 * ab + 0.4 * ab * max(0, -sn * sg)); P[RE] = -(0.25 + 0.75 * ab + 0.4 * ab * max(0, sn * sg));
}
function poseJump(t) {
  const P = POSE, f = sin(t * 3) * 0.1;
  P[LSX] = -0.5; P[LSZ] = 1.0 + f; P[RSX] = -0.5; P[RSZ] = -1.0 - f; P[LE] = -0.5; P[RE] = -0.5;
  P[LTX] = -0.8; P[LK] = 1.2; P[RTX] = -0.35; P[RK] = 0.9; P[TRX] = 0.06; P[NRX] = -0.12; P[LTZ] = 0.1; P[RTZ] = -0.1;
}
function poseFall(t) {
  const P = POSE;
  P[LSX] = -0.9 + 0.5 * sin(t * 11); P[LSZ] = 1.25 + 0.5 * sin(t * 14); P[RSX] = -0.9 + 0.5 * sin(t * 11 + 2); P[RSZ] = -1.25 - 0.5 * sin(t * 14 + 1.5);
  P[LE] = -0.4 - 0.3 * sin(t * 12); P[RE] = -0.4 - 0.3 * sin(t * 12 + 1);
  P[LTX] = -0.25 + 0.3 * sin(t * 9); P[LK] = 0.5 + 0.4 * sin(t * 9 + 1); P[RTX] = -0.25 + 0.3 * sin(t * 9 + 3); P[RK] = 0.5 + 0.4 * sin(t * 9 + 4);
  P[LTZ] = 0.2; P[RTZ] = -0.2; P[TRX] = -0.05; P[TRZ] = 0.06 * sin(t * 6); P[NRX] = -0.15; P[HRZ] = 0.05 * sin(t * 6);
}
function poseSky(t) {
  const P = POSE, fl = sin(t * 20) * 0.05;
  P[LSZ] = 1.5 + fl; P[RSZ] = -1.5 - fl; P[LSX] = -0.2; P[RSX] = -0.2; P[LE] = -0.3; P[RE] = -0.3;
  P[LTZ] = 0.5 + fl; P[RTZ] = -0.5 - fl; P[LTX] = 0.3; P[RTX] = 0.3; P[LK] = 0.35 + fl; P[RK] = 0.35 - fl;
  P[TRX] = -0.22; P[NRX] = -0.85; P[HRX] = 0.1;
}
// glide: both hands hold the handlebar overhead (arms come from the IK in animateHero); the body hangs under it: legs relaxed and swaying, hips swing a little
function poseGlide(t, a) {
  const P = POSE, IS = a.IS || IDLE.captain, g = IS.gk || 1, sw = sin(t * 1.3), sw2 = sin(t * 0.9 + 1);
  P[LSZ] = 2.9; P[RSZ] = -2.9; P[LSX] = -0.1; P[RSX] = -0.1; P[LE] = -0.2; P[RE] = -0.2; // (fallback while the IK weight ramps in)
  // styleS2 round 2: asymmetric, sporty hang: ONE knee up (thigh forward, shin tucked), the other leg trails with a soft knee; the body banks a little, the torso twists, the head looks into the turn
  const ux = -0.95 - 0.07 * sw, uk = 1.5 + 0.1 * sw, dx = 0.26 + 0.05 * sw2, dk = 0.42 - 0.08 * sw2;
  if (g > 0) { P[LTX] = ux; P[LK] = uk; P[LTZ] = 0.16; P[LTY] = 0.1; P[RTX] = dx; P[RK] = dk; P[RTZ] = -0.1; }
  else { P[RTX] = ux; P[RK] = uk; P[RTZ] = -0.16; P[RTY] = -0.1; P[LTX] = dx; P[LK] = dk; P[LTZ] = 0.1; }
  P[HRZ] = g * (0.1 + 0.02 * sw2); P[TRZ] = -g * 0.05; P[TRY] = g * 0.1; P[TRX] = -0.04; P[NRY] = -g * 0.16 + 0.03 * sw2; P[NRZ] = g * 0.06 + 0.03 * sw; P[NRX] = -0.2; P[HRX] = 0.06; P[HDY] = 0.0;
}
function poseLand() {
  const P = POSE;
  P[LTX] = -0.8; P[RTX] = -0.8; P[LK] = 1.45; P[RK] = 1.45; P[LTZ] = 0.18; P[RTZ] = -0.18; P[TRX] = 0.32; P[NRX] = -0.3; P[HRX] = 0.1;
  P[LSZ] = 0.8; P[RSZ] = -0.8; P[LSX] = -0.35; P[RSX] = -0.35; P[LE] = -0.5; P[RE] = -0.5;
}
function poseCheer(t) {
  const P = POSE, u = t * Math.PI, s1 = sin(u), bt = t * Math.PI * 4, bn = 0.5 + 0.5 * sin(bt - Math.PI / 2), lu = max(0, s1), ru = max(0, -s1), pump = sin(bt);
  P[LK] = P[RK] = 0.3 + 0.5 * bn; P[LTX] = P[RTX] = -(0.15 + 0.3 * bn); P[LTZ] = 0.06 + 0.4 * lu; P[RTZ] = -0.06 - 0.4 * ru;
  P[HRZ] = s1 * 0.18; P[HX] = s1 * 0.05; P[HRY] = sin(t * Math.PI * 2) * 0.3; P[TRY] = -P[HRY] * 1.4; P[TRZ] = -s1 * 0.15; P[NRX] = 0.15 * pump; P[NRZ] = s1 * 0.15; P[NRY] = -P[HRY] * 0.4;
  P[LSZ] = 0.5 + 2.25 * lu + 0.2 * pump * lu; P[LSX] = -0.5 * (1 - lu) + 0.25 * pump * (1 - lu); P[LE] = -1.3 * (1 - lu) - 0.2 * lu;
  P[RSZ] = -(0.5 + 2.25 * ru + 0.2 * pump * ru); P[RSX] = -0.5 * (1 - ru) - 0.25 * pump * (1 - ru); P[RE] = -1.3 * (1 - ru) - 0.2 * ru;
}
function poseDead() {
  const P = POSE;
  P[LSZ] = 0.6; P[RSZ] = -0.6; P[LSX] = -0.2; P[RSX] = -0.2; P[LE] = -0.3; P[RE] = -0.3; P[LTZ] = 0.2; P[RTZ] = -0.2; P[LK] = 0.1; P[RK] = 0.1; P[NRX] = -0.2;
}
// ================================================================== style6 Z2: mocap on the code-built skeleton
// installHeroMocap(THREE, pack) bakes the UAL clips (heroAnim.js: world-space rotation deltas for hips / torso / head / legs, IK from the mocap hand + elbow for the arms) into one channel table
// per hero, ONCE (behind the loading screen). animateHero then samples the tables in place of poseRun / poseJump / poseFall / poseLand: everything else (idle personas, aim IK, glide IK, hit / shoot /
// jump overlays, sway, blink, fall-over) is unchanged, and every hero keeps its procedural poses as the fallback while no pack is installed (TUNE.mocap = 0 switches the tables off).
const MOC = new Map(); // hero key -> { walk, jog, sprint, jump, fall, land }
// round 7 W2: which UAL clip is each hero's idle and cheer (all CC0 Quaternius, retargeted by installHeroMocap). A missing name falls back to Idle_Loop / Dance_Loop.
const HERO_EMOTE = {
  // round 8 V2: every hero has its OWN victory move (style) on top of a mocap source clip (Dance_Loop for five, Punch_Jab for Kai; rate / mirror / stop-motion differ), and its own hands (hand: 'open' | 'fist' | 'mix').
  // styles: bow = captain's bow + hat-flourish (every 3.4 s), hop = nova's low-gravity jump with the arms in a V, robot = bolt's stop-motion dance + double pump, flex = chef's double-biceps flex, box = kai's shadow boxing + a hop, twirl = sparkle's pirouette with ballet arms.
  captain: { idle: 'Idle_Talking_Loop', cheer: 'Dance_Loop', crate: 0.85, style: 'bow', hand: 'mix' },
  nova: { idle: 'Idle_Loop', cheer: 'Dance_Loop', cmir: true, crate: 0.7, style: 'hop', hand: 'open' },
  bolt: { idle: 'Idle_No_Loop', cheer: 'Dance_Loop', crate: 1.2, quant: 7, style: 'robot', hand: 'fist', pump: 'both', pumpT: 1.4 },
  chef: { idle: 'Idle_Talking_Loop', imir: true, cheer: 'Dance_Loop', cmir: true, crate: 0.9, style: 'flex', hand: 'fist' },
  kai: { idle: 'Idle_FoldArms_Loop', cheer: 'Punch_Jab', crate: 1.15, style: 'box', hand: 'fist' },
  sparkle: { idle: 'Idle_TalkingPhone_Loop', imir: true, cheer: 'Dance_Loop', crate: 1.1, style: 'twirl', hand: 'open' },
};
const MC_CLIPS = { walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop', sprint: 'Sprint_Loop', jump: 'Jump_Start', fall: 'Jump_Loop', land: 'Jump_Land' };
const CHI = { HDY, HX, HZ, HRX, HRY, HRZ, TRX, TRY, TRZ, NRX, NRY, NRZ, LSX, LSY, LSZ, LE, RSX, RSY, RSZ, RE, LTX, LTY, LTZ, LK, RTX, RTY, RTZ, RK };
// write a channel row onto the bones (the one place the pose is applied; animateHero and the speed measurement share it)
function applyChannels(p, cur, gw, wl, wr, ex) {
  const rl = K.th * cos(cur[LTX]) * cos(cur[LTZ]) + K.sh * cos(cur[LTX] + cur[LK]) * cos(cur[LTZ]) + K.foot;
  const rr = K.th * cos(cur[RTX]) * cos(cur[RTZ]) + K.sh * cos(cur[RTX] + cur[RK]) * cos(cur[RTZ]) + K.foot;
  const hy = K.hip + (max(rl, rr) - K.hip) * gw + cur[HDY];
  p.hips.position.set(cur[HX], hy, cur[HZ]); p.hips.rotation.set(cur[HRX], cur[HRY], cur[HRZ]);
  p.torso.rotation.set(cur[TRX], cur[TRY], cur[TRZ]); p.head.rotation.set(cur[NRX], cur[NRY], cur[NRZ]);
  p.armL.sh.rotation.set(cur[LSX], cur[LSY], cur[LSZ]); p.armL.el.rotation.x = cur[LE]; p.armL.hand.rotation.y = wl;
  p.armR.sh.rotation.set(cur[RSX], cur[RSY], cur[RSZ]); p.armR.el.rotation.x = cur[RE]; p.armR.hand.rotation.y = wr;
  p.legL.th.rotation.set(cur[LTX], cur[LTY], cur[LTZ]); p.legL.kn.rotation.x = cur[LK];
  p.legR.th.rotation.set(cur[RTX], cur[RTY], cur[RTZ]); p.legR.kn.rotation.x = cur[RK];
  if (ex) {
    const flat = 0.3 + 0.6 * gw;
    if (ex.ankleL) ex.ankleL.rotation.x = -(cur[LTX] + cur[LK]) * flat;
    if (ex.ankleR) ex.ankleR.rotation.x = -(cur[RTX] + cur[RK]) * flat;
  }
}
// natural ground speed (m/s, world) of a gait table = how fast the planted ankle moves back: playing the table at (real speed / this) keeps the feet on the floor
function measureNat(hk, tbl) {
  const S = makeSkeleton(T, 0xffffff, hk, true), n = tbl.n, dt = tbl.period / n;
  const p = { hips: S.hips, torso: S.torso, head: S.head, armL: { sh: S.arm.L.sh, el: S.arm.L.el, hand: S.arm.L.hand }, armR: { sh: S.arm.R.sh, el: S.arm.R.el, hand: S.arm.R.hand }, legL: { th: S.leg.L.th, kn: S.leg.L.kn }, legR: { th: S.leg.R.th, kn: S.leg.R.kn } };
  const ex = { ankleL: S.leg.L.ft, ankleR: S.leg.R.ft }, pos = [[], []], v = new T.Vector3();
  for (let f = 0; f < n; f++) {
    applyChannels(p, tbl.ch.subarray(f * NCH, (f + 1) * NCH), 1, 0, 0, ex); S.wrap.updateMatrixWorld(true);
    S.leg.L.ft.getWorldPosition(v); pos[0].push([v.y, v.z]); S.leg.R.ft.getWorldPosition(v); pos[1].push([v.y, v.z]);
  }
  // support foot = the lower ankle of each frame (within 0.15 m of the lowest height) while it moves backward relative to the hips: its mean speed = the ground speed this table covers at x1
  const lo = Math.min(...pos[0].map((e) => e[0]), ...pos[1].map((e) => e[0]));
  let sum = 0, cnt = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, s0 = pos[0][i][0] <= pos[1][i][0] ? 0 : 1;
    if ((pos[0][j][0] <= pos[1][j][0] ? 0 : 1) !== s0) continue;
    const a = pos[s0][i], b = pos[s0][j]; if (a[0] > lo + 0.15 || b[0] > lo + 0.15) continue;
    const vz = (b[1] - a[1]) / dt; if (vz < -0.5) { sum += -vz; cnt++; }
  }
  return cnt ? (sum / cnt) * (DIM[hk] || DIM.captain).s : 0;
}
// mirror a baked channel table left <-> right (a cheer / idle played as its mirror image gives two heroes the same clip with the other lead hand)
function mirrorRows(ch, n) {
  const t = new Float32Array(NCH);
  for (let f = 0; f < n; f++) {
    const o = f * NCH; for (let i = 0; i < NCH; i++) t[i] = ch[o + i];
    ch[o + HX] = -t[HX]; ch[o + HRY] = -t[HRY]; ch[o + HRZ] = -t[HRZ]; ch[o + TRY] = -t[TRY]; ch[o + TRZ] = -t[TRZ]; ch[o + NRY] = -t[NRY]; ch[o + NRZ] = -t[NRZ];
    ch[o + LSX] = t[RSX]; ch[o + RSX] = t[LSX]; ch[o + LSY] = -t[RSY]; ch[o + RSY] = -t[LSY]; ch[o + LSZ] = -t[RSZ]; ch[o + RSZ] = -t[LSZ]; ch[o + LE] = t[RE]; ch[o + RE] = t[LE];
    ch[o + LTX] = t[RTX]; ch[o + RTX] = t[LTX]; ch[o + LTY] = -t[RTY]; ch[o + RTY] = -t[LTY]; ch[o + LTZ] = -t[RTZ]; ch[o + RTZ] = -t[LTZ]; ch[o + LK] = t[RK]; ch[o + RK] = t[LK];
  }
}
let _PK = null; // { pack, fk }: kept for the lab preview (previewClip) and the lazy emote bake
export function installHeroMocap(THREE, pack) {
  init(THREE); initAnim(THREE);
  const fk = makeFK(pack); _PK = { pack, fk };
  for (const h of HEROES) {
    const D = DIM[h.key], cfg = { K, D, ch: CHI, armIK, NCH, REST, shX: D.shX }, m = {};
    for (const role of Object.keys(MC_CLIPS)) {
      const clip = pack.clips.get(MC_CLIPS[role]); if (!clip) continue;
      const tbl = { n: clip.n, loop: clip.loop, period: clip.n / clip.fps, fps: clip.fps, ch: bakeCodeClip(pack, fk, clip, cfg), phase: 0, nat: 0 };
      if (role === 'walk' || role === 'jog' || role === 'sprint') { tbl.phase = ((gaitPhaseFrame(pack, fk, clip) % clip.n) + clip.n) % clip.n / clip.n; tbl.nat = measureNat(h.key, tbl); }
      m[role] = tbl;
    }
    // round 7 W2: per-hero idle + cheer clips (HERO_EMOTE), the hit flinch and the build slap (additive overlays), all retargeted exactly like the run
    const em = HERO_EMOTE[h.key] || {}, emT = (clip, loop, mir, narrow) => { const ch = bakeCodeClip(pack, fk, clip, cfg); if (mir) mirrorRows(ch, clip.n); if (narrow) for (let f = 0; f < clip.n; f++) for (const z of [LTZ, RTZ]) ch[f * NCH + z] = REST[z] + (ch[f * NCH + z] - REST[z]) * narrow; return { n: clip.n, loop, period: clip.n / clip.fps, fps: clip.fps, ch, phase: 0, nat: 0, rate: 1 }; };
    for (const [role, nm, def, mir, nar] of [['idle', em.idle, 'Idle_Loop', em.imir, 0.45], ['cheer', em.cheer, 'Dance_Loop', em.cmir, 0]]) { const clip = pack.clips.get(nm) || pack.clips.get(def); if (clip) { m[role] = emT(clip, true, mir, nar); m[role].rate = (role === 'cheer' && em.crate) || 1; if (role === 'cheer') m[role].quant = em.quant || 0; } }
    for (const [role, nm] of [['hit', 'Hit_Chest'], ['build', 'Interact']]) { const clip = pack.clips.get(nm); if (clip) m[role] = emT(clip, false); }
    if (m.walk && m.jog && m.sprint && m.jump && m.fall && m.land) MOC.set(h.key, m);
  }
  return MOC.size;
}
// LAB ONLY (round 7 W2): pose a rig straight from any clip of the pack (frame fr, looped), bypassing animateHero. Tables are baked on first use and cached.
const _PV = new Map();
export function previewClip(rig, name, fr) {
  if (!_PK || !rig.parts) return false;
  const key = rig.extras.key, ck = key + '|' + name; let tbl = _PV.get(ck);
  if (!tbl) { const clip = _PK.pack.clips.get(name); if (!clip) return false; const D = DIM[key]; tbl = { n: clip.n, loop: true, period: clip.n / clip.fps, ch: bakeCodeClip(_PK.pack, _PK.fk, clip, { K, D, ch: CHI, armIK, NCH, REST, shX: D.shX }) }; _PV.set(ck, tbl); }
  POSE.fill(0); mcAdd(tbl, fr, 1); applyChannels(rig.parts, POSE, 1, 0, 0, rig.extras); return true;
}
export function heroMocapInfo(key) { const m = MOC.get(key); return m ? { walk: m.walk.nat, jog: m.jog.nat, sprint: m.sprint.nat } : null; }
// add w x (table at frame fr) onto POSE (loop tables wrap, others clamp)
function mcAdd(tbl, fr, w) {
  const n = tbl.n; let f0, f1, k;
  if (tbl.loop) { fr = ((fr % n) + n) % n; f0 = Math.floor(fr); f1 = (f0 + 1) % n; k = fr - f0; } else { fr = fr < 0 ? 0 : fr > n - 1 ? n - 1 : fr; f0 = Math.floor(fr); f1 = f0 + 1 < n ? f0 + 1 : f0; k = fr - f0; }
  const c = tbl.ch, o0 = f0 * NCH, o1 = f1 * NCH;
  for (let i = 0; i < NCH; i++) POSE[i] += w * (c[o0 + i] + (c[o1 + i] - c[o0 + i]) * k);
}
// gait weights from the measured ground speed: walk below ~2.5 m/s (ADS / medkit pace), jog up to ~7, sprint above
function gaitW(v, out) { out[0] = 1 - sstep(1.9, 3.5, v); out[2] = sstep(6.9, 8.0, v); out[1] = max(0, 1 - out[0] - out[2]); }
const _gw = [0, 0, 0];
function mcRun(t, a) {
  const m = a.mc, P = POSE; P.fill(0);
  gaitW(max(a.sp, 0.9), _gw);
  if (_gw[0] > 0.002) mcAdd(m.walk, (a.gph + m.walk.phase) * m.walk.n, _gw[0]);
  if (_gw[1] > 0.002) mcAdd(m.jog, (a.gph + m.jog.phase) * m.jog.n, _gw[1]);
  if (_gw[2] > 0.002) mcAdd(m.sprint, (a.gph + m.sprint.phase) * m.sprint.n, _gw[2]);
  P[HDY] = 0; // grounded: animateHero derives the hips height from the legs
  // orientation warp: the legs run along the real movement direction (psi), the chest stays on the aim line
  P[HRY] += a.psi; P[TRY] -= a.psi * 0.9; P[NRY] -= a.psi * 0.1;
}
function mcIdle(t, a) { const tb = a.mc.idle; POSE.fill(0); mcAdd(tb, (a.it % tb.period) * tb.fps, 1); POSE[HDY] = 0; }
function mcCheer(t, a) { const tb = a.mc.cheer; POSE.fill(0); let ct = a.rt * tb.rate; if (tb.quant) ct = Math.floor(ct * tb.quant) / tb.quant; mcAdd(tb, (ct % tb.period) * tb.fps, 1); POSE[HDY] = 0; } // round 8 V2: quant = stop-motion steps per second (bolt)
// additive one-shot overlay (hit flinch, build slap): table(frame) - table(0) on the upper body channels HRX .. RE (never the legs or the hips translation)
function ovlAdd(tbl, fr, w) {
  const n = tbl.n; fr = fr < 0 ? 0 : fr > n - 1 ? n - 1 : fr; const f0 = Math.floor(fr), f1 = f0 + 1 < n ? f0 + 1 : f0, k = fr - f0, c = tbl.ch, o0 = f0 * NCH, o1 = f1 * NCH;
  for (let i = HRX; i <= RE; i++) TGT[i] += w * (c[o0 + i] + (c[o1 + i] - c[o0 + i]) * k - c[i]);
}
function mcJump(t, a) { POSE.fill(0); mcAdd(a.mc.jump, 6 + min(a.rt, 0.45) * 30 * 0.9, 1); POSE[HX] = POSE[HZ] = 0; POSE[HRY] += a.psi * 0.5; POSE[TRY] -= a.psi * 0.45; }
function mcFall(t, a) { POSE.fill(0); mcAdd(a.mc.fall, (a.rt / a.mc.fall.period) * a.mc.fall.n, 1); POSE[HX] = POSE[HZ] = 0; }
function mcLand(t, a) { POSE.fill(0); mcAdd(a.mc.land, 2 + min(a.rt, 0.5) * 30, 1); POSE[HDY] = 0; POSE[HX] = POSE[HZ] = 0; }
const wrapRun = (t, a) => (a.mc ? mcRun(t, a) : poseRun(t, a));
const POSES = [(t, a) => (a.mc && a.mc.idle ? mcIdle(t, a) : poseIdle(t, a)), wrapRun, (t, a) => (a.mc ? mcJump(t, a) : poseJump(t)), (t, a) => (a.mc ? mcFall(t, a) : poseFall(t)), poseSky, poseGlide, (t, a) => (a.mc ? mcLand(t, a) : poseLand()), (t, a) => (a.mc && a.mc.cheer ? mcCheer(t, a) : poseCheer(t)), poseDead, poseRun];
export const TUNE = { omF: 0.85, omMax: 17, mocap: 1, lock: 1, psiMax: 1.5, lockStrafe: 1 }; // r5 g2: cadence factor / cap of the speed-driven step phase (the QA lab sweeps these; see animateHero); style6 Z2: mocap 0 = procedural poses only

function newState() {
  return { cur: new Float32Array(NCH), w: new Float32Array(NB), f: 0, s: 0, aim: 0, spd: 0, gw: 1, air: 0, init: false, base: 0, prev: '', blinkT: -1, nextBlink: 1.5, open: 1,
    hitT: 0, shootT: 0, shootCd: 0, chopT: 1, lx: 0, lz: 0, hasPos: false, wasDead: false, stickyT: 0, stickyF: 0, stickyS: 0, stickyB: 0, ph: 0, om: 12, sp: 6, jumpT: 0, ikG: 0, wristL: 0, wristR: 0, mc: null, gph: 0, psi: 0, rt: 0, it: 0, rprev: '', th: 0, om2: 0, lean: 0 };
}

// ---- two-bone arm IK in the torso frame. The shoulder bones use Euler order XZY: R = Rx(b) * Rz(a) * Ry(c) (c = twist about the arm axis), so the arm axis (0,-1,0) points along
// d1 = (sin a, -cos a cos b, -cos a sin b); the elbow bends forward (local +z) by e. out = [rotX b, rotY c, rotZ a, elbow -e]
const IKO = [0, 0, 0, 0];
function armIK(sx, sy, sz, tx, ty, tz, px, py, pz, out) {
  const l1 = K.a1, l2 = K.a2, vx = tx - sx, vy = ty - sy, vz = tz - sz, D = Math.hypot(vx, vy, vz) || 1e-4, Dc = cl(D, 0.12, (l1 + l2) * 0.997), dx = vx / D, dy = vy / D, dz = vz / D;
  const ca = cl((l1 * l1 + Dc * Dc - l2 * l2) / (2 * l1 * Dc), -1, 1), al = Math.acos(ca), sa = sin(al);
  const pd = px * dx + py * dy + pz * dz; let ux = px - pd * dx, uy = py - pd * dy, uz = pz - pd * dz; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
  const d1x = dx * ca + ux * sa, d1y = dy * ca + uy * sa, d1z = dz * ca + uz * sa;
  const a = Math.asin(cl(d1x, -1, 1)), cA = cos(a), b = cA > 1e-4 ? Math.atan2(-d1z, -d1y) : 0;
  const ie = Math.acos(cl((l1 * l1 + l2 * l2 - Dc * Dc) / (2 * l1 * l2), -1, 1)), e = Math.PI - ie;
  // forearm world direction -> twist
  const ex = sx + l1 * d1x, ey = sy + l1 * d1y, ez = sz + l1 * d1z;
  let fx = tx - ex, fy = ty - ey, fz = tz - ez; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  const cb = cos(b), sb = sin(b), y1 = fy * cb + fz * sb, z1 = -fy * sb + fz * cb, x2 = fx * cA + y1 * sin(a);
  const c = sin(e) > 0.02 ? Math.atan2(x2, z1) : 0;
  out[0] = b; out[1] = c; out[2] = a; out[3] = -e;
}
// extra wrist twist (about the hand's own axis) that turns the palm normal (local +-x) toward the world / torso direction (nx, ny, nz); uses the hand's actual orientation
function wristTwist(rx, ry, rz, el, nsx, nx, ny, nz) {
  _e.set(rx, ry, rz, 'XZY'); _q.setFromEuler(_e);
  const qe = _qe.set(sin(el / 2), 0, 0, cos(el / 2)); _q.multiply(qe);
  const axv = _v.set(0, -1, 0).applyQuaternion(_q), ax = axv.x, ay = axv.y, az = axv.z;
  const pn = _n.set(nsx, 0, 0).applyQuaternion(_q);
  let pxn = pn.x - (pn.x * ax + pn.y * ay + pn.z * az) * ax, pyn = pn.y - (pn.x * ax + pn.y * ay + pn.z * az) * ay, pzn = pn.z - (pn.x * ax + pn.y * ay + pn.z * az) * az;
  const dd = nx * ax + ny * ay + nz * az, fxn = nx - dd * ax, fyn = ny - dd * ay, fzn = nz - dd * az;
  const crx = pyn * fzn - pzn * fyn, cry = pzn * fxn - pxn * fzn, crz = pxn * fyn - pyn * fxn;
  const ang = Math.atan2(crx * ax + cry * ay + crz * az, pxn * fxn + pyn * fyn + pzn * fzn);
  return -ang; // rotation about the hand's local +y = -(rotation about the arm axis)
}
const _qe = { set(x, y, z, w) { if (!this.q) this.q = new T.Quaternion(); return this.q.set(x, y, z, w); } };
const _mH = { m: null, r: null, i: null, t: null }; // scratch for the torso-frame transform

// ---- style6 Z2: FOOT LOCK. While a foot carries the weight (it is the lower one and sweeping backward relative to the body) its ankle is pinned to a point on the ground that stays put while the
// body moves over it: the leg channels are corrected (planar two-bone IK in the hips frame for fore-aft, thigh abduction for sideways), faded in / out in ~40 ms. Only the DIFFERENCE between the
// locked and the free ankle is applied, so an unlocked pose is reproduced exactly. Works on the procedural run as well as the mocap tables (TUNE.lock = 0 switches it off).
let _fA = null, _fR = null, _fq = null;
const _fv = [0, 0, 0], _fip = [0, 0];
function ankleAt(p, leg, ft, o) {
  if (!_fA) { _fA = new T.Matrix4(); _fR = new T.Matrix4(); _fq = new T.Quaternion(); }
  p.hips.updateMatrix(); leg.th.updateMatrix(); leg.kn.updateMatrix(); ft.updateMatrix();
  _fA.copy(p.hips.matrix).multiply(leg.th.matrix).multiply(leg.kn.matrix).multiply(ft.matrix);
  o[0] = _fA.elements[12]; o[1] = _fA.elements[13]; o[2] = _fA.elements[14];
}
function legPlane(y, z, o) { // thigh pitch a and knee flexion k that put the ankle at (y, z) in the leg plane (hips frame, thigh origin = 0): a = at - alpha, k = pi - beta
  const l1 = K.th, l2 = K.sh, D = cl(Math.hypot(y, z), 0.25, (l1 + l2) * 0.999);
  o[0] = Math.atan2(-z, -y) - Math.acos(cl((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1));
  o[1] = PI - Math.acos(cl((l1 * l1 + l2 * l2 - D * D) / (2 * l1 * l2), -1, 1));
}
const _fc = new Float32Array(NCH), _fAk = [[0, 0, 0], [0, 0, 0]], _fa0 = [0, 0], _fa1 = [0, 0];
function footLock(a, p, ex, cur, dt, vx, vz, yaw, sc) {
  const wl = a.fl || (a.fl = [{ on: false, x: 0, z: 0, w: 0, px: 0, pz: 0, ok: false }, { on: false, x: 0, z: 0, w: 0, px: 0, pz: 0, ok: false }]);
  const running = TUNE.lock && ex && ex.ankleL && a.hasPos && a.gw > 0.9 && a.sp > 1.0 && (a.w[B_RUN] + a.w[B_BACK]) > 0.5 && (TUNE.lockStrafe || abs(a.s) < 0.4); // not while strafing: the legs run along a warped direction there and a pinned foot would be dragged off its point
  if (!running && !wl[0].on && !wl[1].on && wl[0].w < 0.01 && wl[1].w < 0.01) { wl[0].ok = wl[1].ok = false; return cur; }
  _fc.set(cur); applyChannels(p, _fc, a.gw, a.wL, a.wR, ex); // the free pose -> bones
  const th = yaw + PI, c = cos(th), sn = sin(th), vcx = (c * vx - sn * vz) / sc, vcz = (sn * vx + c * vz) / sc, vl = Math.hypot(vcx, vcz) || 1;
  const legs = [p.legL, p.legR], fts = [ex.ankleL, ex.ankleR], ch = [[LTX, LTZ, LK], [RTX, RTZ, RK]];
  for (let i = 0; i < 2; i++) ankleAt(p, legs[i], fts[i], _fAk[i]);
  const eh = _fe || (_fe = new T.Euler()), qh = _fq;
  eh.set(_fc[HRX], _fc[HRY], _fc[HRZ]); qh.setFromEuler(eh).invert(); // hips frame
  for (let i = 0; i < 2; i++) {
    const A = _fAk[i], O = _fAk[1 - i], f = wl[i], hI = A[1] - K.foot, hO = O[1] - K.foot;
    const stance = hI <= hO + 0.012 && hI < 0.12;
    if (f.on || f.w > 0.01) { f.x -= vcx * dt; f.z -= vcz * dt; } // the pinned ground point stays put while the body moves over it (also while fading out)
    if (f.ok) { // backward relative to the body?
      const dxr = (A[0] - f.px) / dt, dzr = (A[2] - f.pz) / dt, back = (dxr * vcx + dzr * vcz) / vl;
      if (!f.on && running && stance && back < -0.25 * vl) { f.on = true; f.x = A[0]; f.z = A[2]; f.w = Math.max(f.w, 0.5); }
    }
    f.px = A[0]; f.pz = A[2]; f.ok = true;
    if (f.on && (!running || A[1] > O[1] + 0.03 || hI > 0.14 || Math.hypot(f.x - A[0], f.z - A[2]) > 0.34)) f.on = false;
    f.w += ((f.on ? 1 : 0) - f.w) * (1 - Math.exp(-(f.on ? 60 : 14) * dt)); // snaps on at touch-down, lets go over ~70 ms while the foot lifts
    if (f.w < 0.01) continue;
    // correction in the hips frame
    _v.set(f.x - A[0], 0, f.z - A[2]).applyQuaternion(qh); const dxh = _v.x, dyh = _v.y, dzh = _v.z;
    _v.set(A[0] - p.hips.position.x, A[1] - p.hips.position.y, A[2] - p.hips.position.z).applyQuaternion(qh); // ankle relative to the hips, in the hips frame
    const yh = _v.y, zh = _v.z, Dh = Math.hypot(yh, zh);
    legPlane(yh, zh, _fa0); legPlane(yh + dyh, zh + dzh, _fa1);
    const g = f.w, k = ch[i];
    _fc[k[0]] += cl(_fa1[0] - _fa0[0], -0.7, 0.7) * g; _fc[k[2]] += cl(_fa1[1] - _fa0[1], -0.9, 0.9) * g; _fc[k[1]] += cl(dxh / Math.max(Dh, 0.3), -0.35, 0.35) * g;
  }
  return _fc;
}
let _fe = null;

// ---- round 8 V2: HAND POSES (finger bones from handBuild). Per hand: c = finger curl 0..1, t = thumb curl 0..1, sp = finger spread 0..1, ix = extra index-finger curl (negative = straighter, the trigger finger).
const HPOSE = { open: [0.05, 0.0, 1.0, 0], relax: [0.42, 0.30, 0.1, -0.12], run: [0.64, 0.55, 0, -0.05], fist: [1.0, 1.0, 0, 0], grip: [0.86, 0.78, 0, -0.1], gripL: [0.78, 0.74, 0, 0], dead: [0.24, 0.2, 0.15, 0] };
const FCV = [0.92, 1.0, 1.05, 1.12];
function handApply(H, c, tc, sp, ix) {
  const d = H.d, Ls = H.last || (H.last = new Float32Array(4));
  if (abs(c - Ls[0]) < 0.004 && abs(tc - Ls[1]) < 0.004 && abs(sp - Ls[2]) < 0.004 && abs(ix - Ls[3]) < 0.004) return; // unchanged pose: nothing to recompute
  Ls[0] = c; Ls[1] = tc; Ls[2] = sp; Ls[3] = ix;
  for (let i = 0; i < 4; i++) {
    const cc = cl(c * FCV[i] + (i === 0 ? ix : 0), 0, 1.12), kb = H.f[i][0], jb = H.f[i][1];
    kb.rotation.set(-FING[i].sp * sp * 0.24, 0, d * cc * 1.42); jb.rotation.z = d * cc * 1.5; kb.updateMatrix(); jb.updateMatrix();
  }
  H.t[0].rotation.set(-(0.55 - 0.42 * tc + 0.3 * sp), 0, d * (0.42 + 0.62 * tc)); H.t[1].rotation.z = d * (0.08 + 1.0 * tc); H.t[0].updateMatrix(); H.t[1].updateMatrix();
}
const _hpT = [0, 0, 0, 0];
function handPose(rig, a, role, dt, t) {
  const p = rig.parts, ex = rig.extras; if (!p || !p.fingL || !ex) return;
  const sw = 1, w = a.w, hp = a.hp || (a.hp = [[0.42, 0.3, 0.1, -0.12], [0.42, 0.3, 0.1, -0.12]]), cur = a.cur;
  const wGl = w[B_GLIDE], wCh = w[B_CHEER], wAim = a.aim * (1 - wGl), em = HERO_EMOTE[ex.key] || {};
  const kk = 1 - Math.exp(-16 * dt);
  for (let i = 0; i < 2; i++) {
    const L = i === 0, T = hp[i];
    // base: relaxed, closing toward a loose fist while running
    for (let j = 0; j < 4; j++) _hpT[j] = HPOSE.relax[j] + (HPOSE.run[j] - HPOSE.relax[j]) * a.spd;
    // cheer: open hands (spread) while the arms are up / fists on the pump, per hero (HERO_EMOTE.hand)
    if (wCh > 0.01) {
      const up = cl((abs(L ? cur[LSZ] : cur[RSZ]) - 0.9) / 0.8, 0, 1), upF = cl((-(L ? cur[LSX] : cur[RSX]) - 1.2) / 0.7, 0, 1), u = max(up, upF), st = em.hand || 'open';
      const tg = st === 'fist' ? (u > 0.3 ? HPOSE.fist : HPOSE.relax) : st === 'mix' ? (u > 0.3 ? (L ? HPOSE.open : HPOSE.fist) : HPOSE.open) : (u > 0.3 ? HPOSE.open : [0.3, 0.2, 0.5, 0]);
      for (let j = 0; j < 4; j++) _hpT[j] += (tg[j] - _hpT[j]) * wCh;
    }
    // aim / chop / glide: grip (the weapon or the bar sits in the palm); the right index rests on the trigger and tightens with each shot
    const wGr = max(wAim, wGl, a.chopT < 1 ? 1 : 0);
    if (wGr > 0.01) {
      const g = L ? HPOSE.gripL : HPOSE.grip;
      for (let j = 0; j < 4; j++) _hpT[j] += (g[j] - _hpT[j]) * wGr;
      if (!L && wAim > 0.3) _hpT[3] += (-0.34 + 0.4 * a.shootT - _hpT[3]) * wAim * (1 - wGl);
    }
    if (a.hitT > 0.2 || a.buildT > 0) { const o = HPOSE.open, m = a.hitT > 0.2 ? 1 : 0.8; for (let j = 0; j < 4; j++) _hpT[j] += (o[j] - _hpT[j]) * m; }
    if (role === 'dead' || w[B_DEAD] > 0.5) for (let j = 0; j < 4; j++) _hpT[j] = HPOSE.dead[j];
    for (let j = 0; j < 4; j++) T[j] += (_hpT[j] - T[j]) * kk;
    if (!ex.lod || ex.lod.level === 0) handApply(L ? p.fingL : p.fingR, T[0], T[1], T[2], T[3]);
  }
}
export function animateHero(rig, role, state, dt) {
  const p = rig.parts; if (!p) return;
  dt = dt > 0.1 ? 0.1 : dt > 0 ? dt : 0;
  const a = rig._ha || (rig._ha = newState()), t = rig.t || 0, st = state || {};
  if (!a.IS) a.IS = IDLE[rig.extras && rig.extras.key] || IDLE.captain;
  const pit = cl(st.pitch || 0, -1.2, 1.2), yaw = st.yaw || 0;
  // root velocity (used for roles that do not say how we move)
  let vx = 0, vz = 0, speed = 0;
  const root = rig.root;
  if (root && root.position && dt > 0) {
    if (a.hasPos) { vx = (root.position.x - a.lx) / dt; vz = (root.position.z - a.lz) / dt; speed = Math.hypot(vx, vz); }
    a.lx = root.position.x; a.lz = root.position.z; a.hasPos = true;
  }
  let base = -1, tf = 0, ts = 0;
  switch (role) {
    case 'idle': base = B_IDLE; break;
    case 'run': case 'sprint': base = B_RUN; tf = 1; break; // style6 Z2: 'sprint' = run at sprint speed (the gait follows the measured speed)
    case 'strafeL': base = B_RUN; ts = 1; break;
    case 'strafeR': base = B_RUN; ts = -1; break;
    case 'back': base = B_RUN; tf = -1; break;
    case 'jump': base = B_JUMP; break;
    case 'fall': base = B_FALL; break;
    case 'sky': base = B_SKY; break;
    case 'glide': base = B_GLIDE; break;
    case 'land': base = B_LAND; break;
    case 'cheer': base = B_CHEER; break;
    case 'dead': base = B_DEAD; break;
    default: break;
  }
  const loco = base === B_RUN;
  if (loco) { a.stickyT = 0.6; a.stickyF = tf; a.stickyS = ts; }
  if (base < 0) { // aim / shoot / hit / chop: keep moving legs if we are moving
    if (root && a.hasPos) {
      if (speed > 1.2) {
        const fx = -sin(yaw), fzv = -cos(yaw), d = speed || 1;
        base = B_RUN; tf = (vx * fx + vz * fzv) / d; ts = (vx * fzv - vz * fx) / d;
        if (abs(tf) < 0.35 && abs(ts) < 0.35) tf = tf >= 0 ? 0.35 : -0.35;
      } else base = B_IDLE;
    } else if (a.stickyT > 0) { a.stickyT -= dt; base = B_RUN; tf = a.stickyF; ts = a.stickyS; } else base = B_IDLE;
  }
  // style6 Z2: mocap tables for this hero (null = the procedural poses), the role clock (jump / land poses play from the role's start), back-pedalling keeps the procedural run
  a.mc = TUNE.mocap ? (MOC.get(rig.extras && rig.extras.key) || null) : null;
  if (role !== a.rprev) { a.rt = 0; a.rprev = role; } else a.rt += dt;
  a.it += dt;
  if (a.mc && base === B_RUN && tf < -0.25) base = B_BACK;
  // weights
  const k = 1 - Math.exp(-(base === B_LAND || role === 'hit' ? 18 : 12) * dt);
  let sw = 0;
  for (let i = 0; i < NB; i++) {
    if (!a.init) a.w[i] = i === base ? 1 : 0; else a.w[i] += ((i === base ? 1 : 0) - a.w[i]) * k;
    sw += a.w[i];
  }
  a.f += (tf - a.f) * k; a.s += (ts - a.s) * k;
  {
    // r5 g2: ground speed (smoothed; 6 m/s until a position history exists) -> stride length and step cadence. cadence = the rate at which the planted foot moves back at the body speed:
    // half a stride of dz = 2 * 0.78 m * sin(swing) is covered in pi / omega seconds, so omega = 0.92 * pi * speed / dz (8 % under: a little slide beats a hurried shuffle); strafing has no fore-aft swing, so it uses a nominal 0.8 rad.
    a.sp += ((a.hasPos ? speed : 6) - a.sp) * (1 - Math.exp(-10 * dt));
    const strideNow = cl(0.42 + 0.1 * a.sp, 0.55, 1.12), swing = max(strideNow * min(1, abs(a.f)), 0.8 * min(1, abs(a.s)), 0.5);
    const omT = cl(TUNE.omF * (1 - 0.18 * max(0, -a.f)) * Math.PI * max(a.sp, 1.5) / (2 * (K.th + K.sh) * sin(min(1.15, swing))), 6, TUNE.omMax); // back-pedalling swings 0.78 x as far: 18 % slower steps
    a.om += (omT - a.om) * (1 - Math.exp(-8 * dt));
    const wRun = a.w[B_RUN], wBack = a.w[B_BACK];
    if (wRun + wBack > 0.02) a.ph += a.om * dt * min(1, (wRun + wBack) * 2);
    if (a.mc) { // style6 Z2: the mocap cycle runs at (speed / the gait's natural ground speed); the legs are turned to the real movement direction (orientation warp)
      const m = a.mc, v = max(a.sp, 0.9); gaitW(v, _gw);
      const rate = _gw[0] * v / (m.walk.nat * m.walk.period) + _gw[1] * v / (m.jog.nat * m.jog.period) + _gw[2] * v / (m.sprint.nat * m.sprint.period); // cycles per second
      a.gph = (a.gph + rate * dt * min(1, wRun * 2)) % 1;
      const pt = cl(Math.atan2(a.s, max(a.f, 0.02)), -TUNE.psiMax, TUNE.psiMax) * min(1, wRun * 2);
      a.psi += (pt - a.psi) * (1 - Math.exp(-10 * dt));
    } else a.psi = 0;
    // turn lean (both tracks): into the turn, proportional to speed x heading change rate, at most ~6 degrees
    if (a.hasPos && speed > 1.5) {
      const th = Math.atan2(vx, vz);
      if (a.thv) { let d = th - a.th; d -= 2 * PI * Math.round(d / (2 * PI)); a.om2 += (d / Math.max(dt, 1e-3) - a.om2) * (1 - Math.exp(-8 * dt)); }
      a.th = th; a.thv = true;
    } else { a.thv = false; a.om2 *= Math.exp(-8 * dt); }
    a.lean += (-cl(0.011 * Math.min(a.sp, 9) * a.om2, -0.1, 0.1) - a.lean) * (1 - Math.exp(-6 * dt));
  }
  TGT.fill(0);
  for (let i = 0; i < NB; i++) {
    const w = a.w[i] / (sw || 1); if (w < 0.003) continue;
    POSE.set(REST); POSES[i](t, a);
    for (let c = 0; c < NCH; c++) TGT[c] += w * POSE[c];
  }
  if (a.lean) { const ln = a.lean * min(1, a.spd * 1.5); TGT[TRZ] += ln * 0.65; TGT[HRZ] += ln * 0.35; }
  const w = a.w;
  a.air = w[B_JUMP] + w[B_FALL] + w[B_SKY] + w[B_GLIDE]; a.gw = 1 - cl(a.air, 0, 1);
  a.spd += ((w[B_RUN] + w[B_BACK]) * min(1, max(abs(a.f), abs(a.s))) - a.spd) * k;
  // aim overlay: the aim IK (below) places both hands on the weapon; this FK pose is the fallback / the blend source
  const alive = st.alive !== false;
  const aimT = st.weapon && alive && (w[B_IDLE] + w[B_RUN] + w[B_JUMP] + w[B_FALL] + w[B_LAND]) > 0.5 ? 1 : 0;
  a.aim += (aimT - a.aim) * k;
  if (a.aim > 0.001) {
    const ax = -1.3 - pit, br = sin(t * 2.0) * 0.008, bob = sin(t * 21) * 0.02 * a.spd, aw = a.aim;
    TGT[RSX] += (ax + br + bob - TGT[RSX]) * aw; TGT[RSZ] += (-0.12 - TGT[RSZ]) * aw; TGT[RSY] += (0.0 - TGT[RSY]) * aw; TGT[RE] += (-0.9 - TGT[RE]) * aw;
    TGT[LSX] += (ax + 0.1 + br - bob - TGT[LSX]) * aw; TGT[LSZ] += (-0.5 - TGT[LSZ]) * aw; TGT[LSY] += (0.0 - TGT[LSY]) * aw; TGT[LE] += (-0.5 - TGT[LE]) * aw;
    TGT[TRY] += -0.1 * aw; TGT[NRY] += 0.1 * aw;
    if (a.mc) { const d = 0.6 * aw * max(0, TGT[TRX]), dh = 0.4 * aw * max(0, TGT[HRX]); TGT[TRX] -= d; TGT[HRX] -= dh; TGT[NRX] += d * 0.8; } // style6 Z2: the mocap run leans forward ~25 degrees: while aiming the chest stands up so the weapon is not pushed into the face
  }
  // edge-triggered overlays
  const edge = a.prev !== role; a.prev = role;
  if (role === 'hit' && edge) a.hitT = 1;
  if (role === 'build' && edge) a.buildT = 1; // style6 Z2: build slap (chest dips, arms reach forward when no weapon IK is holding them)
  if (role === 'shoot') { a.shootCd -= dt; if (edge || a.shootCd <= 0) { a.shootT = 1; a.shootCd = 0.12; } }
  if (role === 'chop' && (edge || a.chopT >= 1) && a.chopT >= 1) a.chopT = 0;
  if (a.hitT > 0) { const hu = 1 - a.hitT, hm = a.mc && a.mc.hit, h = a.hitT * a.hitT * (hm ? 0.45 : 1); a.hitT = max(0, a.hitT - dt * 4.5); TGT[TRX] -= 0.45 * h; TGT[NRX] -= 0.35 * h; TGT[LSX] += 0.4 * h; TGT[RSX] += 0.4 * h; TGT[LSZ] += 0.3 * h; TGT[RSZ] -= 0.3 * h; TGT[TRZ] += 0.1 * h; TGT[HDY] -= 0.03 * h; if (hm) ovlAdd(a.mc.hit, hu * (a.mc.hit.n - 1), 1); } // round 7 W2: + the UAL Hit_Chest flinch
  if (a.buildT > 0) { const bu = 1 - a.buildT, b = Math.sin(Math.PI * bu) * (a.mc && a.mc.build ? 0.5 : 1); a.buildT = max(0, a.buildT - dt / 0.3); TGT[TRX] += 0.16 * b; TGT[NRX] += 0.08 * b; TGT[RSX] -= 0.9 * b; TGT[LSX] -= 0.6 * b; TGT[RE] -= 0.4 * b; if (a.mc && a.mc.build) ovlAdd(a.mc.build, 4 + bu * 26, Math.sin(Math.PI * Math.min(1, bu * 1.1)) * 0.9); } // round 7 W2: + the UAL Interact reach (frames 4-30)
  if (a.shootT > 0) { const s = a.shootT; a.shootT = max(0, a.shootT - dt * 9); TGT[TRX] -= 0.08 * s; TGT[RSX] += 0.12 * s; TGT[LSX] += 0.09 * s; TGT[NRX] += 0.05 * s; }
  // round 7 W2: cheer "pump": every pumpT seconds one or both arms swing overhead for ~0.7 s on top of the dance (per hero: HERO_EMOTE)
  if (a.mc && a.mc.cheer && role === 'cheer') {
    const em = HERO_EMOTE[rig.extras && rig.extras.key], wC = a.w[B_CHEER] / (sw || 1);
    if (em && em.pump && wC > 0.02) {
      const ph = (a.rt % em.pumpT) / em.pumpT, e = ph < 0.55 ? Math.pow(sin(PI * ph / 0.55), 0.6) * wC : 0;
      if (e > 0.001) {
        const up = (L) => { const ix = L ? LSX : RSX, iz = L ? LSZ : RSZ, ie = L ? LE : RE, iy = L ? LSY : RSY, sd = L ? 1 : -1; TGT[ix] += (-0.12 + 0.2 * sin(a.rt * 11 + sd) - TGT[ix]) * e; TGT[iz] += (sd * 2.7 - TGT[iz]) * e; TGT[ie] += (-0.3 - 0.25 * sin(a.rt * 11 + sd + 1.2) - TGT[ie]) * e; TGT[iy] += (0 - TGT[iy]) * e; };
        if (em.pump !== 'right') up(true); if (em.pump !== 'left') up(false);
        TGT[NRX] -= 0.25 * e;
      }
    }
  }
  if (role !== 'cheer') a.twOff = 0;
  // round 8 V2: per-hero victory moves on top of the cheer clip (HERO_EMOTE.style); weight = the cheer blend, so they fade in / out with the role
  if (role === 'cheer') {
    const em = HERO_EMOTE[rig.extras && rig.extras.key], wC = a.w[B_CHEER] / (sw || 1), rt = a.rt, sm = (x) => x * x * (3 - 2 * x);
    const toward = (i, v, e) => { TGT[i] += (v - TGT[i]) * e; };
    if (em && wC > 0.02) switch (em.style) {
      case 'bow': { // captain: sweeping bow, right arm out wide (hat flourish), left hand to the chest, every 3.4 s
        const ph = (rt % 3.4) / 3.4, e = ph < 0.5 ? Math.pow(sin(PI * ph / 0.5), 0.7) * wC : 0;
        if (e > 0.001) { TGT[TRX] += 0.62 * e; TGT[NRX] += 0.12 * e; TGT[LTX] -= 0.1 * e; TGT[RTX] -= 0.1 * e; toward(RSZ, -1.25, e); toward(RSX, -0.25, e); toward(RE, -0.35, e); toward(LSZ, 0.3, e); toward(LSX, -0.9, e); toward(LE, -1.9, e); toward(LSY, 0, e); toward(RSY, 0, e); }
        break; }
      case 'hop': { // nova: low-gravity hops (about 1.1 s), the arms in a V, knees tucked, a little crouch before take-off
        const u = (rt % 1.1) / 1.1, air = u < 0.72 ? Math.sin(PI * u / 0.72) : 0, cr = u >= 0.72 ? Math.sin(PI * (u - 0.72) / 0.28) : 0, e = Math.min(1, air * 2.2) * wC;
        TGT[HDY] += (0.3 * air - 0.07 * cr) * wC; TGT[LK] += (0.6 * air + 0.5 * cr) * wC; TGT[RK] += (0.6 * air + 0.5 * cr) * wC; TGT[LTX] -= (0.35 * air + 0.25 * cr) * wC; TGT[RTX] -= (0.35 * air + 0.25 * cr) * wC;
        toward(LSZ, 2.5, e); toward(RSZ, -2.5, e); toward(LSX, -0.1, e); toward(RSX, -0.1, e); toward(LE, -0.25, e); toward(RE, -0.25, e); toward(LSY, 0, e); toward(RSY, 0, e); TGT[NRX] -= 0.2 * air * wC;
        break; }
      case 'flex': { // chef: double-biceps flex held for ~0.8 s every 2.6 s, chest out, a happy head tilt
        const ph = (rt % 2.6) / 2.6, e = ph > 0.3 && ph < 0.8 ? sm(Math.min(1, (ph - 0.3) / 0.08)) * sm(Math.min(1, (0.8 - ph) / 0.08)) * wC : 0;
        if (e > 0.001) { toward(LSZ, 1.5, e); toward(RSZ, -1.5, e); toward(LSX, 0.1, e); toward(RSX, 0.1, e); toward(LE, -2.35, e); toward(RE, -2.35, e); toward(LSY, 1.45, e); toward(RSY, -1.45, e); TGT[TRX] -= 0.12 * e; TGT[NRZ] += 0.12 * e * sin(rt * 9) * 0.3 + 0.1 * e; TGT[LK] += 0.15 * e; TGT[RK] += 0.15 * e; }
        break; }
      case 'box': { // kai: the jab clip is the shadow boxing; every 2.4 s a hop with both fists up
        const u = (rt % 2.4) / 2.4, air = u > 0.7 && u < 0.88 ? Math.sin(PI * (u - 0.7) / 0.18) : 0;
        TGT[HDY] += 0.16 * air * wC; TGT[LK] += 0.4 * air * wC; TGT[RK] += 0.4 * air * wC;
        if (air > 0.01) { toward(LSZ, 2.2, air * wC); toward(RSZ, -2.2, air * wC); toward(LE, -0.4, air * wC); toward(RE, -0.4, air * wC); toward(LSX, -0.1, air * wC); toward(RSX, -0.1, air * wC); }
        break; }
      case 'twirl': { // sparkle: a pirouette every 3 s (the hips turn a full circle, so it loops without a snap), ballet arms
        const u = (rt % 3.0) / 3.0, sp = u < 0.4 ? sm(u / 0.4) : 1, e = u < 0.4 ? Math.sin(PI * u / 0.4) * wC : 0;
        { let raw = 2 * PI * (Math.floor(rt / 3.0) + sp) - (a.twOff || 0); if (raw > 6 * PI) { a.twOff = (a.twOff || 0) + 4 * PI; a.cur[HRY] -= 4 * PI; raw -= 4 * PI; } TGT[HRY] += raw * wC; } TGT[HDY] += 0.05 * e; // monotonic spin angle (the smoothing never unwinds it); wrapped by two turns at a time
        toward(LSZ, 2.3, e); toward(RSZ, -2.3, e); toward(LSX, -0.2, e); toward(RSX, -0.2, e); toward(LE, -0.5, e); toward(RE, -0.5, e); toward(LSY, 0, e); toward(RSY, 0, e); TGT[LTZ] *= 1 - e * 0.7; TGT[RTZ] *= 1 - e * 0.7;
        break; }
      default: break;
    }
  }
  // take-off (r5 g2, "anticipation"): the jump role starts when the feet have just left the ground, so the first ~0.15 s shows a quick crouch that springs into a stretch (knees, arms, torso)
  if (role === 'jump' && edge) a.jumpT = 1;
  if (a.jumpT > 0) {
    a.jumpT = max(0, a.jumpT - dt / 0.16); const s = 1 - a.jumpT;
    const cr = s < 0.35 ? s / 0.35 : max(0, 1 - (s - 0.35) / 0.3), stv = s > 0.3 ? sin(cl((s - 0.3) / 0.6, 0, 1) * Math.PI) : 0;
    TGT[LK] += 0.5 * cr - 0.3 * stv; TGT[RK] += 0.5 * cr - 0.3 * stv; TGT[LTX] -= 0.25 * cr; TGT[RTX] -= 0.25 * cr; TGT[TRX] += 0.1 * cr - 0.06 * stv;
    TGT[LSX] -= 0.5 * stv; TGT[RSX] -= 0.5 * stv; TGT[HDY] -= 0.08 * cr;
  }
  if (a.chopT < 1) {
    a.chopT = min(1, a.chopT + dt / 0.5); const c = a.chopT;
    const e = (x) => x * x * (3 - 2 * x);
    const L = c < 0.35 ? e(c / 0.35) : c < 0.6 ? 1 - e((c - 0.35) / 0.25) * 1.15 : -0.15 * (1 - e((c - 0.6) / 0.4));
    TGT[RSX] -= 1.5 * L; TGT[LSX] -= 1.5 * L; TGT[TRY] += -0.5 * cl(L, 0, 1) + 0.45 * sin(cl((c - 0.35) / 0.3, 0, 1) * Math.PI);
    TGT[TRX] += 0.3 * sin(cl((c - 0.3) / 0.4, 0, 1) * Math.PI); TGT[LK] += 0.25 * sin(c * Math.PI); TGT[RK] += 0.25 * sin(c * Math.PI); TGT[NRY] += 0.3 * cl(L, 0, 1);
  }
  TGT[NRX] += -pit * 0.5 * (role === 'sky' ? 0 : 1);
  // idle IK (round 2): hand on hip / hands in the pockets / hand on the strap, per hero; solved straight in the torso frame and blended by the idle weight (off while aiming, gliding or flinching)
  if (rig.extras && (a.IS.hL || a.IS.hR) && !(a.mc && a.mc.idle)) {
    const wI = (a.w[B_IDLE] / (sw || 1)) * (1 - a.aim) * (1 - min(1, a.hitT * 2)) * (role === 'chop' ? 0 : 1);
    if (wI > 0.01) for (const sd of [1, -1]) {
      const tg = sd > 0 ? a.IS.hL : a.IS.hR; if (!tg) continue;
      armIK(sd * (rig.extras.shX || 0.2), K.shY, 0, tg[0], tg[1], tg[2], tg[3], tg[4], tg[5], IKO);
      const L = sd > 0, ix = L ? LSX : RSX, iy = L ? LSY : RSY, iz = L ? LSZ : RSZ, ie = L ? LE : RE;
      TGT[ix] += (IKO[0] - TGT[ix]) * wI; TGT[iy] += (IKO[1] - TGT[iy]) * wI; TGT[iz] += (IKO[2] - TGT[iz]) * wI; TGT[ie] += (IKO[3] - TGT[ie]) * wI;
    }
  }
  // ---- arm IK (aim: both hands on the weapon; glide: both hands on the handlebar). Solved in the torso frame from the previous frame's hips / torso pose.
  const cur = a.cur, ex = rig.extras, scl = (ex && ex.scale) || 1, shX = (ex && ex.shX) || 0.2;
  const wGl = a.w[B_GLIDE] / (sw || 1), wAm = a.aim * (1 - wGl);
  a.ikG += ((wGl > 0.5 ? 1 : 0) - a.ikG) * (1 - Math.exp(-14 * dt));
  const wr = max(wGl, 0), wa = wAm * (role === 'chop' ? 0 : 1);
  let wristTarget = 0;
  if ((wr > 0.01 || wa > 0.01) && ex) {
    if (!_mH.m) { _mH.m = new T.Matrix4(); _mH.r = new T.Matrix4(); _mH.i = new T.Matrix4(); _mH.t = new T.Vector3(); }
    const hy0 = K.hip + (max(K.th * cos(cur[LTX]) * cos(cur[LTZ]) + K.sh * cos(cur[LTX] + cur[LK]) * cos(cur[LTZ]) + K.foot, K.th * cos(cur[RTX]) * cos(cur[RTZ]) + K.sh * cos(cur[RTX] + cur[RK]) * cos(cur[RTZ]) + K.foot) - K.hip) * a.gw + cur[HDY];
    _e.set(cur[HRX], cur[HRY], cur[HRZ]); _q.setFromEuler(_e); _m.compose(_p.set(cur[HX], hy0, cur[HZ]), _q, _s.set(1, 1, 1));
    _e.set(cur[TRX], cur[TRY], cur[TRZ]); _q.setFromEuler(_e); _mH.r.compose(_p.set(0, K.waist, 0), _q, _s.set(1, 1, 1)); _m.multiply(_mH.r);
    _mH.i.copy(_m).invert();
    const shY = K.shY, put = (X, Y, Z) => _mH.t.set(X, Y, Z).applyMatrix4(_mH.i);
    for (const sd of [1, -1]) {
      let X, Y, Z, wk;
      if (wr >= wa) { // glide: the bar is at gripY above the feet (character frame, scaled), hands 0.25 m either side of the centre
        X = sd * 0.25 / scl; Y = ex.gripY / scl; Z = 0.0; wk = wr;
      } else { // aim: right hand near the chest at the shoulder side, left hand 0.24 m along the aim direction under the weapon
        const small = st.weapon === 'pistol' || st.weapon === 'smg', cp = cos(pit), sp_ = sin(pit), rx = small ? -0.16 : -0.115, ry = (small ? -0.045 : -0.075) - 0.02 * (st.crouch ? 1 : 0), rz = small ? 0.37 : 0.3, cy = 1.36; // round 8 V2: small guns are held a little further out and higher (beside the body, not hidden behind it from the shoulder camera)
        const hrx = rx, hry = cy + ry * cp + rz * sp_, hrz = rz * cp - ry * sp_;
        if (sd < 0) { X = hrx; Y = hry; Z = hrz; } else { X = hrx + 0.085; Y = hry - 0.03 + 0.24 * sp_; Z = hrz + 0.24 * cp; }
        wk = wa;
      }
      put(X, Y, Z);
      const tx = _mH.t.x, ty = _mH.t.y, tz = _mH.t.z;
      armIK(sd * shX, shY, 0, tx, ty, tz, sd * 0.35, -0.9, -0.25, IKO);
      const L = sd > 0, ix = L ? LSX : RSX, iy = L ? LSY : RSY, iz = L ? LSZ : RSZ, ie = L ? LE : RE, kw = wk;
      TGT[ix] += (IKO[0] - TGT[ix]) * kw; TGT[iy] += (IKO[1] - TGT[iy]) * kw; TGT[iz] += (IKO[2] - TGT[iz]) * kw; TGT[ie] += (IKO[3] - TGT[ie]) * kw;
      if (wr >= wa) { // overhand grip: palms forward
        const wt = wristTwist(IKO[0], IKO[1], IKO[2], IKO[3], sd > 0 ? -1 : 1, 0, 0, 1);
        if (L) a.wristL = wt; else a.wristR = wt;
      }
    }
  }
  const wrW = wr >= wa ? wr : 0;
  a.wL = (a.wL || 0) + ((wrW * (a.wristL || 0)) - (a.wL || 0)) * (1 - Math.exp(-20 * dt)); a.wR = (a.wR || 0) + ((wrW * (a.wristR || 0)) - (a.wR || 0)) * (1 - Math.exp(-20 * dt));
  // smooth + apply
  if (!a.init) { cur.set(TGT); a.init = true; } else { const k2 = 1 - Math.exp(-30 * dt); for (let i = 0; i < NCH; i++) cur[i] += (TGT[i] - cur[i]) * k2; }
  applyChannels(p, footLock(a, p, ex, cur, dt, vx, vz, yaw, (ex && ex.scale) || 1), a.gw, a.wL, a.wR, ex); // style6 Z2: the bone writes moved into applyChannels (shared with the mocap speed measurement); footLock = stance foot pinned to the ground
  handPose(rig, a, role, dt, t); // round 8 V2: finger / thumb poses (fist / grip / relaxed / open)
  if (ex) {
    const sy = ex.sway, legBack = max(0, cur[LTX], cur[RTX]) * a.gw, legFwd = max(0, -cur[LTX], -cur[RTX]) * a.gw;
    if (sy) for (let i = 0; i < sy.length; i++) {
      const g = sy[i], u = g.userData.sw; if (!u) continue;
      g.rotation.x = u.bx + u.ax * sin(t * u.f + u.p) + u.run * a.spd + u.air * a.air + (u.kick ? u.kick * legBack : 0) - (u.lift ? u.lift * legFwd : 0); // round 7 W2: coat skirts are pushed out by a leg swinging back / lifted by a leg swinging forward (no more legs through the coat)
      g.rotation.z = u.bz + u.az * sin(t * u.fz + u.p * 2);
    }
    const gm = ex.glowMats;
    if (gm) for (let i = 0; i < gm.length; i++) { const gv = 1 + 0.12 * sin(t * 3 + i); if (gm[i].isMeshBasicMaterial) gm[i].color.setScalar(gv); else gm[i].emissiveIntensity = gv; }
    // blink
    const bl = ex.blink;
    if (bl && bl.length) {
      if (a.blinkT < 0) { if (t >= a.nextBlink) a.blinkT = 0; }
      else { a.blinkT += dt / 0.16; if (a.blinkT >= 1) { a.blinkT = -1; const r = sin(t * 127.1) * 43758.5453; const fr = r - Math.floor(r); a.nextBlink = t + (fr < 0.18 ? 0.2 : 1.6 + fr * 3.2); } }
      let open = a.blinkT >= 0 ? 1 - 0.92 * sin(Math.PI * a.blinkT) : 1;
      if (!alive || role === 'dead') open = 0.12; else if (a.hitT > 0.2) open = min(open, 0.4); else if (role === 'cheer') open = min(open, 0.78);
      a.open += (open - a.open) * (1 - Math.exp(-40 * dt));
      let sq = 1;
      if (ex.emote) { // Bolt: the visor eyes carry the expression (tilt = determined when aiming, soft / hurt when hit, happy squint when cheering)
        const em = role === 'cheer' ? -0.24 : a.hitT > 0.2 ? -0.32 : 0.12 + 0.2 * a.aim; if (a.em === undefined) a.em = 0.12;
        a.em += (em - a.em) * (1 - Math.exp(-12 * dt)); sq = 1 - 0.2 * a.aim - (role === 'cheer' ? 0.28 : 0);
        for (let i = 0; i < bl.length; i++) bl[i].rotation.z = (bl[i].userData.side || 1) * a.em;
      }
      for (let i = 0; i < bl.length; i++) bl[i].scale.y = a.open * sq;
    }
  }
  // dead: fall backwards over ~0.4 s
  if (role === 'dead') {
    rig.deadT = min(1, (typeof rig.deadT === 'number' ? rig.deadT : 0) + dt / 0.4); const e = rig.deadT, ee = 1 - Math.pow(1 - e, 2);
    rig.wrap.rotation.x = -Math.PI / 2 * ee; rig.wrap.position.y = 0.14 * ee; a.wasDead = true;
  } else {
    rig.deadT = 0;
    if (a.wasDead) { rig.wrap.rotation.x = 0; rig.wrap.position.y = 0; a.wasDead = false; }
  }
}
