// r3bus.js (style3W3): the PARTY BLIMP, our own drop vehicle: a giant gift-wrapped airship (pink wrapping paper with cream polka dots, gold ribbon bands + a big bow on top,
// teal tail fins, trailing streamers) carrying a three-tier birthday cake as its gondola (candles, bunting, round windows) with two striped birthday-candle engines
// (spinning candy propellers in front, a candle flame as the exhaust at the back). <= 6,000 tris. Replaces the old "bus under a hot-air balloon".
// Nose +Z, gondola floor y = 0, envelope axis y = 8.2, ~13 m long (+3 m of streamers). game.js moves / turns the group and calls userData.update(dt) every frame.
import * as THREE from 'three';
import { Kit, bevBox, box, cylZ, cylY, sph, tor, prof, gunMat, glowMat, triOf } from './r3.js';
import { ropeMesh } from './r3props.js';

export const BUS_WZ = [3.1, -4.4]; // kept for visuals.js (old wheel z positions; the airship has no wheels, nothing reads it for placement)
const PAINT = (hex, r = 0.34, m = 0.04) => [hex, r, m, 0];
const C = { pink: 0xff7fb8, pink2: 0xff6aa8, rose: 0xff9ec7, cream: 0xfff0d6, gold: 0xf6bb2e, teal: 0x1fa89a, coral: 0xe5484d, mint: 0x8fe3c0, lilac: 0xb9a6ff, sky: 0x2b6fd0, sponge: 0xf3cf8e, ink: 0x2a2140 };
const CANDY = [C.coral, C.gold, C.teal, C.lilac, C.rose, C.sky];
const AXY = 8.2, R0 = 3.3, HL = 6.3; // envelope axis height, radius, half length (ellipsoid)
const _col = new THREE.Color(), _M = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _P = new THREE.Vector3(), _S = new THREE.Vector3(1, 1, 1), _UP = new THREE.Vector3(0, 1, 0), _N = new THREE.Vector3();

// per-face painting of a non-indexed geometry: fn(cx, cy, cz) -> [hex, roughness, metalness]; adds the 'color' + 'aMR' attributes the shared PBR material reads
function paintGeo(g, fn) {
  g = g.index ? g.toNonIndexed() : g; if (g.attributes.uv) g.deleteAttribute('uv');
  const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), mr = new Float32Array(n * 3);
  for (let t = 0; t < n; t += 3) {
    const f = fn((p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3, (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3, (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3);
    _col.set(f[0]);
    for (let k = 0; k < 3; k++) { const o = (t + k) * 3; col[o] = _col.r; col[o + 1] = _col.g; col[o + 2] = _col.b; mr[o] = f[1] == null ? 0.34 : f[1]; mr[o + 1] = f[2] == null ? 0.04 : f[2]; mr[o + 2] = 0; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMR', new THREE.BufferAttribute(mr, 3));
  return g;
}
// place a geometry (clone) at (x, y, z) with its +Y axis along the normal (nx, ny, nz)
function onSurface(geo, x, y, z, nx, ny, nz) {
  const g = geo.clone();
  _Q.setFromUnitVectors(_UP, _N.set(nx, ny, nz).normalize());
  g.applyMatrix4(_M.compose(_P.set(x, y, z), _Q, _S));
  return g;
}

// the gift envelope: an ellipsoid (smooth analytic normals) painted per face: pink paper in two tones, gold ribbon bands (two rings + one strip over the top and under the belly), teal end caps
const NR = 20, NS = 28, BAND_ROWS = [5, 14];
function envelopeGeo() {
  const P = [], N = [], Col = [], MR = [];
  const vtx = (i, j) => {
    const t = i / NR * Math.PI, z = -HL * Math.cos(t), r = R0 * Math.sin(t), a = (j - 0.5) / NS * Math.PI * 2, x = Math.sin(a) * r, y = Math.cos(a) * r;
    const nx = x / (R0 * R0), ny = y / (R0 * R0), nz = z / (HL * HL), l = Math.hypot(nx, ny, nz) || 1;
    return [x, AXY + y, z, nx / l, ny / l, nz / l];
  };
  const hex = (i, j) => {
    const jj = ((j % NS) + NS) % NS;
    if (jj === 0 || jj === NS / 2) return C.gold;                 // ribbon over the top / under the belly
    if (BAND_ROWS.includes(i)) return C.gold;                      // ribbon rings
    if ((i <= 3 || i >= NR - 4) && jj % (NS / 4) === 0) return C.gold; // the four ribbons meet in a cross at the nose and the tail, like a wrapped present
    if (i === 0 || i === NR - 1) return C.gold;                    // the knot of the cross
    return ((jj >> 1) & 1) ? C.pink2 : C.pink;                      // two-tone wrapping paper
  };
  for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) {
    const a = vtx(i, j), b = vtx(i + 1, j), c = vtx(i, j + 1), d = vtx(i + 1, j + 1);
    _col.set(hex(i, j));
    const gold = hex(i, j) === C.gold;
    for (const v of [a, b, c, c, b, d]) { P.push(v[0], v[1], v[2]); N.push(v[3], v[4], v[5]); Col.push(_col.r, _col.g, _col.b); MR.push(gold ? 0.22 : 0.3, gold ? 0.35 : 0.0, 0); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(Col, 3)); g.setAttribute('aMR', new THREE.Float32BufferAttribute(MR, 3));
  return g;
}

let BUS = null;
function busShared() {
  if (BUS) return BUS;
  const K = new Kit(), a = K.add.bind(K), push = (g, cls) => K.body.push(K.tint(g, cls)), raw = (g) => K.body.push(g); // push: one colour; raw: already painted per face
  const cone = (r, h, seg) => { const g = new THREE.ConeGeometry(r, h, seg, 1).toNonIndexed(); g.deleteAttribute('uv'); return g; };
  raw(envelopeGeo());
  // cream polka dots on the paper (flat discs standing 8 cm proud), in five rings along the hull, never on the ribbons or the belly
  const dotG = new THREE.CylinderGeometry(0.3, 0.34, 0.16, 6, 1).toNonIndexed(); dotG.deleteAttribute('uv');
  [-5.2, -2.4, 0, 2.4, 5.0].forEach((z, ri) => {
    const r = R0 * Math.sqrt(Math.max(0, 1 - (z / HL) * (z / HL))), n = Math.max(5, Math.floor(Math.PI * 2 * r / 1.55));
    for (let k = 0; k < n; k++) {
      const an = (k + 0.5 * (ri % 2)) / n * Math.PI * 2, ca = Math.cos(an);
      if (ca > 0.955 || ca < -0.35) continue;                         // top ribbon / belly stay clear
      const x = Math.sin(an) * r, y = ca * r, nx = x / (R0 * R0), ny = y / (R0 * R0), nz = z / (HL * HL);
      push(onSurface(dotG, x, AXY + y, z, nx, ny, nz), PAINT(C.cream, 0.4, 0));
    }
  });
  // the bow on top: knot, four ring loops (two big, two small), two tails
  const GOLDM = [C.gold, 0.22, 0.35, 0], TOP = AXY + R0;
  a(sph(0.52, 8, 6), GOLDM, 0, TOP + 0.1, 0);
  for (const s of [-1, 1]) {
    a(tor(1.0, 0.27, 12, 5), GOLDM, s * 1.25, TOP + 0.85, 0, 0, 0, -s * 0.3, 1, 1.15, 1);
    a(tor(0.62, 0.2, 10, 4), GOLDM, s * 0.55, TOP + 1.5, 0, 0, 0, -s * 0.12, 1, 1.1, 1);
    a(bevBox(0.62, 0.09, 2.3, 0.025), GOLDM, s * 0.5, TOP - 0.01, s * 1.1, s * 0.17, s * 0.32, 0);   // tails lying on the paper
  }
  // tail fins: a swept cruciform in teal with a coral tip stripe
  const fin = (sgn) => [[-3.4, 2.0 * sgn], [-4.6, 3.3 * sgn], [-6.4, 3.3 * sgn], [-6.4, 0.3 * sgn]];
  const finTip = (sgn) => [[-5.4, 3.3 * sgn], [-6.4, 3.3 * sgn], [-6.4, 2.35 * sgn], [-5.6, 2.35 * sgn]];
  for (const sg of [1, -1]) {
    a(prof(fin(sg), 0.16, 0.03), PAINT(C.teal), 0, AXY, 0); a(prof(finTip(sg), 0.2, 0.02), PAINT(C.coral), 0, AXY, 0);
    a(prof(fin(sg), 0.16, 0.03), PAINT(C.teal), 0, AXY, 0, 0, 0, sg * Math.PI / 2); a(prof(finTip(sg), 0.2, 0.02), PAINT(C.coral), 0, AXY, 0, 0, 0, sg * Math.PI / 2);
  }

  // ---------------------------------------------------------------- the cake gondola (floor y = 0): board, three painted tiers, frosting rings, candles, round windows, bunting
  const tier = (r, h, y0, rows, fn) => raw(paintGeo(new THREE.CylinderGeometry(r * 0.985, r, h, 28, rows).translate(0, y0 + h / 2, 0), (cx, cy, cz) => fn(Math.min(rows - 1, Math.max(0, Math.floor((cy - y0) / h * rows))), cy - y0 > h - 0.001)));
  a(cylY(2.75, 2.75, 0.16, 28), PAINT(C.cream, 0.45, 0.02), 0, 0.08, 0); a(tor(2.74, 0.1, 20, 4).rotateX(Math.PI / 2), PAINT(C.gold, 0.3, 0.4), 0, 0.12, 0);
  tier(2.2, 1.35, 0.16, 3, (row, top) => top ? [C.cream, 0.5, 0] : row === 0 ? [C.rose, 0.45, 0] : [C.sponge, 0.55, 0]);                 // bottom tier: pink piped band + sponge
  a(tor(2.2, 0.2, 28, 4).rotateX(Math.PI / 2), PAINT(C.cream, 0.45, 0), 0, 1.5, 0);
  tier(1.65, 1.1, 1.51, 2, (row, top) => top ? [C.cream, 0.5, 0] : row === 0 ? [C.cream, 0.45, 0] : [C.rose, 0.45, 0]);                 // middle tier: strawberry pink
  a(tor(1.65, 0.17, 24, 4).rotateX(Math.PI / 2), PAINT(C.cream, 0.45, 0), 0, 2.6, 0);
  tier(1.1, 0.9, 2.61, 2, (row, top) => top ? [C.cream, 0.5, 0] : row === 0 ? [C.cream, 0.45, 0] : [C.mint, 0.45, 0]);                  // top tier: mint
  a(tor(1.1, 0.14, 20, 4).rotateX(Math.PI / 2), PAINT(C.cream, 0.45, 0), 0, 3.5, 0);
  for (let i = 0; i < 5; i++) { const an = i / 5 * Math.PI * 2; a(sph(0.17, 6, 4), PAINT(C.coral, 0.25, 0.1), Math.sin(an) * 0.72, 3.66, Math.cos(an) * 0.72); } // cherries
  for (let i = 0; i < 5; i++) { // candles + flames (the little flames are glow geometry)
    const an = i / 5 * Math.PI * 2 + 0.3, x = Math.sin(an) * 0.4, z = Math.cos(an) * 0.4;
    a(cylY(0.06, 0.06, 0.75, 6), PAINT(CANDY[i % 6], 0.4, 0), x, 3.95, z); K.lit(cone(0.075, 0.26, 6), 0xffc94a, 1.6, x, 4.45, z);
  }
  a(cylY(0.07, 0.07, 0.9, 6), PAINT(C.cream, 0.4, 0), 0, 4.05, 0); K.lit(cone(0.09, 0.3, 6), 0xffc94a, 1.7, 0, 4.65, 0);
  for (let i = 0; i < 6; i++) { // round windows on the bottom tier (gold rim, sky-blue pane)
    const an = (i + 0.5) / 6 * Math.PI * 2;
    a(cylZ(0.36, 0.36, 0.06, 8), PAINT(C.gold, 0.3, 0.4), Math.sin(an) * 2.2, 0.8, Math.cos(an) * 2.2, 0, an, 0);
    K.lit(cylZ(0.29, 0.29, 0.06, 8), 0x8cc8f2, 0.75, Math.sin(an) * 2.215, 0.8, Math.cos(an) * 2.215, 0, an, 0);
  }
  // candle engines: a striped birthday candle on each side, held by two arms; spinner cone in front, wick at the back
  const ENG_Z = 0, ENG_X = 3.9, ENG_Y = 1.2, EL = 3.2;
  for (const sx of [-1, 1]) {
    raw(paintGeo(new THREE.CylinderGeometry(0.5, 0.5, EL, 10, 6).rotateX(Math.PI / 2).translate(sx * ENG_X, ENG_Y, ENG_Z), (cx, cy, cz) => {
      const row = Math.floor((cz - (ENG_Z - EL / 2)) / EL * 6);
      return cz > ENG_Z + EL / 2 - 0.001 || cz < ENG_Z - EL / 2 + 0.001 ? [C.cream, 0.45, 0] : row % 2 ? [C.cream, 0.4, 0] : [C.rose, 0.4, 0];
    }));
    a(cylZ(0.05, 0.5, 0.55, 10), PAINT(C.gold, 0.28, 0.4), sx * ENG_X, ENG_Y, ENG_Z + EL / 2 + 0.27);
    a(cylZ(0.05, 0.05, 0.3, 5), PAINT(C.ink, 0.6, 0), sx * ENG_X, ENG_Y, ENG_Z - EL / 2 - 0.15);
    for (const sz of [-1, 1]) a(box(1.55, 0.14, 0.18), PAINT(C.teal), sx * 2.78, ENG_Y, sz * 0.85);
  }
  const body = K.done(0, 1);

  // ---------------------------------------------------------------- animated parts (own meshes)
  const PR = new Kit(), pr = PR.add.bind(PR);
  pr(cylZ(0.15, 0.15, 0.22, 6), PAINT(C.cream, 0.3, 0.3), 0, 0, 0);
  for (let k = 0; k < 3; k++) pr(box(0.5, 1.45, 0.06).rotateY(0.35).translate(0, 0.9, 0), PAINT(CANDY[(k * 2) % 6], 0.35, 0.05), 0, 0, 0, 0, 0, k * Math.PI * 2 / 3);
  const prop = PR.done(0, 1);
  const FL = new Kit();
  FL.lit(cylZ(0.27, 0.0, 0.95, 8).translate(0, 0, -0.475), 0xff9a2e, 1.5, 0, 0, 0); FL.lit(cylZ(0.13, 0.0, 0.6, 6).translate(0, 0, -0.3), 0xfff3a0, 1.8, 0, 0, 0.02);
  const flame = FL.done(0, 1);
  const BF = new Kit(), bf = BF.add.bind(BF); // bunting around the bottom tier (own mesh, flutters)
  const flagG = new THREE.ConeGeometry(0.17, 0.36, 3, 1).toNonIndexed(); flagG.deleteAttribute('uv');
  for (let i = 0; i < 22; i++) { const an = i / 22 * Math.PI * 2, sag = 0.06 * Math.sin(i * 1.9); bf(flagG, PAINT([C.coral, C.gold, C.teal, C.sky, C.rose, C.cream][i % 6], 0.7, 0), Math.sin(an) * 2.27, 1.28 - sag, Math.cos(an) * 2.27, 0, an, Math.PI); }
  const flags = BF.done(0, 1);
  BUS = { body, prop, flame, flags };
  BUS.tris = triOf(body.body) + triOf(body.glow) + 2 * triOf(prop.body) + 2 * triOf(flame.glow) + triOf(flags.body) + 8 * 20 + STREAM.length * 10 * 2; // + 8 rope cylinders (20 tris) + 6 streamers (10 quads)
  return BUS;
}

// trailing streamers: 6 ribbons from the tail and the fin tips, waved on the CPU (22 vertices each)
const STREAM = [[0, AXY + 3.1, -6.1, C.coral], [0, AXY - 3.1, -6.1, C.gold], [3.1, AXY, -6.1, C.sky], [-3.1, AXY, -6.1, C.lilac], [0.25, AXY + 0.2, -6.4, C.teal], [-0.25, AXY - 0.2, -6.4, C.rose]];
function streamerMesh() {
  const M = 10, pos = new Float32Array(STREAM.length * (M + 1) * 2 * 3), col = new Float32Array(pos.length), idx = [];
  STREAM.forEach((s, si) => {
    const base = si * (M + 1) * 2;
    for (let i = 0; i <= M; i++) { _col.set(s[3]); const k = 1.08 - 0.22 * (i % 2); /* unlit ribbon: alternate light / slightly deeper bands to hold the form */ for (let v = 0; v < 2; v++) { const o = (base + i * 2 + v) * 3; col[o] = _col.r * k; col[o + 1] = _col.g * k; col[o + 2] = _col.b * k; } }
    for (let i = 0; i < M; i++) { const a0 = base + i * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, Object.assign(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }), { dispose() {} }));
  m.frustumCulled = false; m.raycast = () => {};
  const wave = (t) => {
    STREAM.forEach((s, si) => {
      for (let i = 0; i <= M; i++) {
        const k = i / M, L = k * 3.1, ox = Math.sin(t * 2.6 + si * 1.7 - k * 6.0) * 0.5 * k, oy = Math.sin(t * 2.1 + si * 0.9 - k * 5.0) * 0.32 * k - 0.45 * k * k;
        const ph = k * 4.5 + si * 1.3 + t * 1.6, wx = Math.cos(ph) * 0.27, wy = Math.sin(ph) * 0.27; // the ribbon twists along its length, so it shows its face from any side
        for (let v = 0; v < 2; v++) { const o = ((si * (M + 1) + i) * 2 + v) * 3, sg = v ? 1 : -1; pos[o] = s[0] + ox + wx * sg; pos[o + 1] = s[1] + oy + wy * sg; pos[o + 2] = s[2] - L; }
      }
    });
    g.attributes.position.needsUpdate = true;
  };
  wave(0);
  return { mesh: m, wave };
}

let BUSC = null;
export function buildBus() {
  if (BUSC) return BUSC;
  const S = busShared(), g = new THREE.Group(), air = new THREE.Group(); g.add(air); // `air` sways gently inside the group game.js moves and turns
  const body = new THREE.Mesh(S.body.body, gunMat()); body.castShadow = true; body.receiveShadow = true; air.add(body);
  if (S.body.glow) air.add(new THREE.Mesh(S.body.glow, glowMat()));
  const flags = new THREE.Mesh(S.flags.body, gunMat()); air.add(flags);
  const props = [], flames = [];
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(S.prop.body, gunMat()); p.position.set(sx * 3.9, 1.2, 2.02); p.castShadow = true; air.add(p); props.push(p);
    const f = new THREE.Mesh(S.flame.glow, glowMat()); f.position.set(sx * 3.9, 1.2, -1.9); air.add(f); flames.push(f);
  }
  { // style5 Y3: an inverted-hull RIM around the envelope (the ellipsoid scaled up 15 cm, back faces only, flat deep violet): the airship reads against the pale sky haze and the cloud sea
    const rim = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.MeshBasicMaterial({ color: 0x3c2f86, side: THREE.BackSide }));
    rim.scale.set(R0 + 0.15, R0 + 0.15, HL + 0.15); rim.position.y = AXY; rim.castShadow = false; rim.receiveShadow = false; air.add(rim);
  }
  const ropes = []; // rigging from the board rim up to the envelope flank
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const d of [-0.35, 0.35]) {
    const z = sz * (1.9 + d * 0.6), r = R0 * Math.sqrt(1 - (z / HL) * (z / HL)), x = sx * 2.2, y = AXY - Math.sqrt(Math.max(0.1, r * r - x * x));
    ropes.push([new THREE.Vector3(sx * 2.35, 0.3, sz * 1.5 + d * 1.2), new THREE.Vector3(x, y + 0.1, z)]);
  }
  air.add(ropeMesh(ropes, 0.05, 5));
  const st = streamerMesh(); air.add(st.mesh);
  g.traverse((o) => { o.raycast = () => {}; });
  g.userData.tris = S.tris;
  let t = 0;
  g.userData.update = (dt) => {
    t += dt;
    props[0].rotation.z += dt * 16; props[1].rotation.z -= dt * 16;
    flames.forEach((f, i) => { const k = 0.88 + 0.16 * Math.sin(t * 17 + i * 2.1) + 0.06 * Math.sin(t * 31 + i); f.scale.set(0.92 + 0.1 * Math.sin(t * 23 + i), 0.92 + 0.1 * Math.cos(t * 19 + i), k); });
    flags.rotation.y = Math.sin(t * 3.2) * 0.012; flags.position.y = Math.sin(t * 7) * 0.012;
    st.wave(t);
    air.rotation.z = Math.sin(t * 0.7) * 0.018; air.rotation.x = Math.sin(t * 0.5 + 1) * 0.01; air.position.y = Math.sin(t * 0.9) * 0.1;
  };
  return (BUSC = g);
}
