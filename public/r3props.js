// r3props.js: R3 stylised-realistic loot props (style3W3: Patch Pack = candy bandage roll, Fizz Can = fizzy soda can), chests, present box, Party Drop crate + balloon (the Party Blimp is in r3bus.js). Kit / materials live in r3.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { D, Kit, bevBox, box, cylZ, cylX, cylY, sph, tor, prof, pbrMat, gunMat, glowMat, triOf } from './r3.js';
import { realMat } from './real.js';

const woodMap = () => { try { return realMat('wood').map; } catch (e) { return null; } }; // the shared plank texture (null in the node harness)
const KEEP = (m) => { m.dispose = () => {}; return m; }; // shared materials survive disposeCharacter / disposeLoot
const mesh = (geo, mat, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow; return m; };
const WOOD = (hex, k = 1) => [hex, 0.62, 0.0, k];       // textured wood: texture x vertex colour (mix 1)
const PAINT = (hex, r = 0.38, m = 0.18) => [hex, r, m, 0]; // painted metal / lacquer
const IRON = [0x3a3f48, 0.5, 0.55, 0];
const GOLD = [0xf6bb2e, 0.26, 0.7, 0];
const BRASS = [0xc79a3b, 0.32, 0.65, 0];

// ------------------------------------------------------------------ loot props (ammo crate with rounds, medkit, shield potions). Each template is a Group with a glow sprite marked userData.glow
let LP = null;
function lootShared() {
  if (LP) return LP;
  LP = {
    glass: KEEP(new THREE.MeshStandardMaterial({ color: 0xa8dcff, transparent: true, opacity: 0.42, roughness: 0.08, metalness: 0, envMapIntensity: 1.6, depthWrite: false })),
    liquid: new THREE.MeshBasicMaterial({ color: 0x36a8ff, toneMapped: false, fog: false }),
    glowSpr: (hex, op) => new THREE.SpriteMaterial({ map: D.textures().glow, color: hex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: op, fog: false }),
  };
  return LP;
}
const ROUND = { // [casing, tip] colours per ammo type
  ar: [0xc79a3b, 0xc8733a], smg: [0xc79a3b, 0xd6d0c4], sniper: [0xd7dbe0, 0x2b2f37], sg: [0xc43a2b, 0xc79a3b], pistol: [0xc79a3b, 0xd6d0c4],
};
function ammoGroup(w) {
  const K = new Kit(1.2), a = K.add.bind(K), t = new THREE.Group();
  a(bevBox(0.46, 0.2, 0.3, 0.014), WOOD(0xd0a070), 0, 0.1, 0);                      // crate
  a(bevBox(0.4, 0.02, 0.24, 0.006), [0x15161a, 0.9, 0, 0], 0, 0.205, 0);          // dark interior
  for (const sx of [-1, 1]) { a(bevBox(0.05, 0.205, 0.31, 0.008), IRON, sx * 0.205, 0.1, 0); a(bevBox(0.46, 0.04, 0.05, 0.008), IRON, 0, 0.19, sx * 0.125); }
  for (const sx of [-1, 1]) a(tor(0.045, 0.006, 8, 4, Math.PI), IRON, sx * 0.1, 0.205, 0.0, 0, 0, 0);   // rope handles
  const [cas, tip] = ROUND[w] || ROUND.ar, n = w === 'sg' ? 4 : 6, big = w === 'sniper' ? 1.3 : w === 'sg' ? 1.25 : 1;
  for (let i = 0; i < n; i++) {
    const x = -0.14 + (i % 3) * 0.14, z = i < 3 ? -0.05 : 0.06, h = w === 'smg' || w === 'pistol' ? 0.075 : 0.13 * big;
    a(cylY(0.0235 * big, 0.0245 * big, h, 8), [cas, 0.3, 0.7, 0], x, 0.2 + h / 2, z);
    a(cylY(0.0115 * big, 0.0235 * big, h * 0.5, 8), [tip, 0.3, 0.6, 0], x, 0.2 + h + h * 0.25, z);
    if (w === 'sg') a(cylY(0.0252, 0.0252, 0.03, 8), [0xc79a3b, 0.3, 0.7, 0], x, 0.215, z);
  }
  K.lit(box(0.1, 0.012, 0.02), 0xffd24a, 1.0, 0, 0.12, 0.151);                          // stencil label glow strip
  const G = K.done(0, 1), m = mesh(G.body, pbrMat(woodMap())); t.add(m);
  if (G.glow) t.add(new THREE.Mesh(G.glow, glowMat()));
  return t;
}
// style3W3: both consumables redrawn so they no longer echo the genre's white case with a red cross and the blue potion bottle.
// PATCH PACK = a candy-striped roll of bandage tape (a peppermint-style ring with a loose tail and a gold star sticker), FIZZ CAN = a fizzy soda can (teal body, cream label with a blue star, silver rims, pull tab, striped straw, bubbles).
function paintMesh(g, fn) { // per-face painting of a non-indexed geometry (vertex colour + aMR for the shared PBR material)
  g = g.index ? g.toNonIndexed() : g; if (g.attributes.uv) g.deleteAttribute('uv');
  const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3), mr = new Float32Array(n * 3), c = new THREE.Color();
  for (let t = 0; t < n; t += 3) {
    const f = fn((p.getX(t) + p.getX(t + 1) + p.getX(t + 2)) / 3, (p.getY(t) + p.getY(t + 1) + p.getY(t + 2)) / 3, (p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2)) / 3);
    c.set(f[0]);
    for (let k = 0; k < 3; k++) { const o = (t + k) * 3; col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b; mr[o] = f[1]; mr[o + 1] = f[2]; mr[o + 2] = 0; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMR', new THREE.BufferAttribute(mr, 3));
  return g;
}
const PINK = 0xff7fb8, CREAM = 0xfff0d6, TEAL = 0x24c2b4, SKYB = 0x2b6fd0;
function patchGroup() {
  const K = new Kit(), a = K.add.bind(K), t = new THREE.Group();
  // the roll stands on its edge like a wheel: a rounded ring (lathe) with 20 pink / cream wedges and a cardboard core, axis along z
  const pts = [[0.07, -0.06], [0.16, -0.06], [0.175, -0.045], [0.175, 0.045], [0.16, 0.06], [0.07, 0.06], [0.07, -0.06]].map((q) => new THREE.Vector2(q[0] * 1.15, q[1] * 1.3));
  const roll = paintMesh(new THREE.LatheGeometry(pts, 20), (cx, cy, cz) => {
    if (Math.abs(Math.hypot(cx, cz) - 0.0805) < 0.005) return [0xc9a57a, 0.8, 0];                    // cardboard core
    const w = Math.floor(((Math.atan2(cz, cx) / (Math.PI * 2) + 1) % 1) * 20);
    return w % 2 ? [CREAM, 0.5, 0] : [PINK, 0.42, 0];
  });
  roll.rotateX(Math.PI / 2).translate(0, 0.03, 0); K.body.push(roll);
  // the loose tail: strips pulled out along the bottom with a gentle droop, a gold star sticker at the end
  for (let i = 0; i < 6; i++) a(bevBox(0.08, 0.014, 0.12, 0.004), PAINT(i % 2 ? CREAM : PINK, 0.45, 0), 0.07 + i * 0.077, -0.172 - i * 0.003 - i * i * 0.0022, 0, 0, 0, -0.03 - i * 0.045);
  a(starGeo(0.065, 0.01), GOLD, 0.52, -0.205, 0, -Math.PI / 2, 0, 0);
  const G = K.done(0, 1); t.add(mesh(G.body, gunMat()));
  return t;
}
function fizzGroup(big) {
  const s = big ? 1.3 : 0.95, K = new Kit(), a = K.add.bind(K), t = new THREE.Group();
  // profile vertices sit exactly on the colour changes (teal / cream label / teal / silver), so every band is whole rows of faces
  const pts = [[0.001, -0.14], [0.07, -0.14], [0.085, -0.126], [0.095, -0.1], [0.095, -0.045], [0.095, 0.04], [0.095, 0.09], [0.085, 0.116], [0.07, 0.126], [0.07, 0.14], [0.001, 0.14]].map((q) => new THREE.Vector2(q[0], q[1]));
  K.body.push(paintMesh(new THREE.LatheGeometry(pts, 16), (cx, cy) => {
    if (cy > 0.0899 || cy < -0.0999) return [0xd7dde6, 0.22, 0.8];                                     // silver rims, top and base
    if (cy > -0.045 && cy < 0.04) return [CREAM, 0.5, 0.0];                                            // label band
    return [TEAL, 0.28, 0.12];                                                                         // body
  }));
  for (const sz of [-1, 1]) a(starGeo(0.05, 0.008), PAINT(SKYB, 0.4, 0.05), 0, -0.002, sz * 0.0955, 0, sz > 0 ? 0 : Math.PI, 0);   // label stars (front / back)
  a(bevBox(0.05, 0.01, 0.03, 0.004), [0xd7dde6, 0.25, 0.8, 0], 0.012, 0.146, 0.0); a(tor(0.017, 0.005, 8, 4).rotateX(Math.PI / 2), [0xd7dde6, 0.25, 0.8, 0], 0.036, 0.146, 0.0);
  const STR = [PINK, CREAM], seg = (x0, y0, x1, y1, i) => { // the straw: striped pieces up and over
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    a(cylY(0.012, 0.012, len, 6), PAINT(STR[i % 2], 0.4, 0), (x0 + x1) / 2, (y0 + y1) / 2, 0.0, 0, 0, -Math.atan2(dx, dy));
  };
  seg(-0.03, 0.12, -0.034, 0.19, 0); seg(-0.034, 0.19, -0.03, 0.26, 1); seg(-0.03, 0.26, -0.005, 0.305, 0); seg(-0.005, 0.305, 0.04, 0.325, 1);
  for (const [x, y, z, r] of [[0.1, 0.2, 0.05, 0.022], [0.14, 0.27, -0.03, 0.016], [-0.1, 0.24, 0.04, 0.018], [0.05, 0.36, 0.03, 0.013]]) a(sph(r, 6, 4), [0xe6fbff, 0.15, 0, 0], x, y, z);   // bubbles
  const G = K.done(-0.08, s); t.add(mesh(G.body, gunMat()));
  const glow = new THREE.Sprite(lootShared().glowSpr(0x5fc2ff, 0.85)); glow.scale.set(big ? 1.0 : 0.7, big ? 1.0 : 0.7, 1); glow.userData.glow = true; glow.renderOrder = 11; t.add(glow);
  return t;
}
// item: { k:'ammo'|'heal'|'shield', w?, small? } -> a Group centred on its own pivot, ~0.4 m
export function lootProp(item, small) {
  let t;
  if (item.k === 'ammo') { t = ammoGroup(item.w); const g = new THREE.Sprite(lootShared().glowSpr(0xffd25a, 0.55)); g.scale.set(0.95, 0.95, 1); g.position.y = 0.12; g.userData.glow = true; g.renderOrder = 11; t.add(g); }
  else if (item.k === 'heal') { t = patchGroup(); const g = new THREE.Sprite(lootShared().glowSpr(0xff8fc0, 0.5)); g.scale.set(0.9, 0.9, 1); g.userData.glow = true; g.renderOrder = 11; t.add(g); }
  else t = fizzGroup(!small);
  t.traverse((o) => { o.raycast = () => {}; });
  return t;
}

// ------------------------------------------------------------------ chests: planked body, iron bands, brass lock, dome lid on a hinge, gold treasure inside, light leaking from the seam
const CH = {};
const CHEST_PAL = {
  chest: { wood: 0xcaa070, band: IRON, rivet: BRASS, lock: GOLD, rim: IRON },
  gold: { wood: 0x9a5a40, band: GOLD, rivet: BRASS, lock: [0xff4a3a, 0.2, 0.2, 0], rim: GOLD },
};
function domePts(zl, h, n = 14, grow = 0) { // lid cross-section: hinge at z = 0, front at z = zl, height h
  const pts = [[-grow, 0]];
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; pts.push([zl / 2 - (zl / 2 + grow) * Math.cos(a), (h + grow) * Math.sin(a)]); }
  return pts;
}
function chestGeos(kind) {
  if (CH[kind]) return CH[kind];
  const P = CHEST_PAL[kind], gold = kind === 'gold';
  const B = new Kit(1.0), a = B.add.bind(B);
  a(bevBox(1.3, 0.5, 0.86, 0.03), WOOD(P.wood), 0, 0.31, 0);
  a(bevBox(1.36, 0.1, 0.92, 0.02), WOOD(P.wood, 1), 0, 0.05, 0);
  a(bevBox(1.36, 0.045, 0.92, 0.012), P.rim, 0, 0.595, 0);                                    // top rim
  for (const sx of [-1, 1]) {
    a(bevBox(0.12, 0.56, 0.9, 0.012), P.band, sx * 0.42, 0.31, 0);
    for (const sz of [-1, 1]) for (const y of [0.15, 0.45]) a(box(0.026, 0.026, 0.02), P.rivet, sx * 0.42, y, sz * 0.46);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) a(bevBox(0.1, 0.1, 0.1, 0.016), P.rim, sx * 0.62, 0.55, sz * 0.4); // corner caps
  a(bevBox(0.21, 0.25, 0.04, 0.012), P.lock, 0, 0.4, 0.45);                                   // lock plate
  a(box(0.025, 0.06, 0.012), [0x15161a, 0.6, 0.2, 0], 0, 0.4, 0.472);                        // keyhole
  a(bevBox(1.1, 0.012, 0.7, 0.004), [0x15100c, 0.95, 0, 0], 0, 0.6, 0);                       // cavity (visible when the lid is open)
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 14; i++) { // gold coins heaped in the cavity
    const x = (rnd() - 0.5) * 0.9, z = (rnd() - 0.5) * 0.5, y = 0.616 + rnd() * 0.05;
    a(cylY(0.07, 0.07, 0.014, 10), GOLD, x, y, z, (rnd() - 0.5) * 0.7, rnd() * 3, (rnd() - 0.5) * 0.7);
  }
  B.lit(sph(0.05, 6, 4), gold ? 0xff6a40 : 0xffe08a, 1.3, 0.3, 0.64, 0.12); B.lit(sph(0.04, 6, 4), 0x5fe0ff, 1.2, -0.28, 0.635, -0.1); // gems
  const L = new Kit(1.0), l = L.add.bind(L);
  l(prof(domePts(0.86, 0.3), 1.3, 0.012), WOOD(P.wood), 0, 0, 0);
  for (const sx of [-1, 1]) l(prof(domePts(0.86, 0.3, 14, 0.014), 0.12, 0.008), P.band, sx * 0.42, 0, 0);
  l(prof(domePts(0.86, 0.3, 14, 0.016), 0.06, 0.006), P.rim, 0, 0, 0);                          // centre ridge band
  l(bevBox(0.14, 0.14, 0.035, 0.01), P.lock, 0, 0.065, 0.872);                                  // hasp
  const geos = { body: B.done(0, 1), lid: L.done(0, 1) };
  geos.tris = triOf(geos.body.body) + triOf(geos.body.glow) + triOf(geos.lid.body);
  return (CH[kind] = geos);
}
function giftGeos() { // 'pinata' variant = a wrapped birthday present: teal paper, gold satin ribbon, bow on the lid
  if (CH.gift) return CH.gift;
  const paper = PAINT(0x1f8fa8, 0.3, 0.05), rib = [0xf3b72a, 0.22, 0.45, 0];
  const B = new Kit(), a = B.add.bind(B);
  a(bevBox(1.12, 0.6, 0.9, 0.04), paper, 0, 0.3, 0);
  a(bevBox(0.15, 0.62, 0.92, 0.012), rib, 0, 0.31, 0); a(bevBox(1.14, 0.62, 0.15, 0.012), rib, 0, 0.31, 0);
  a(bevBox(1.0, 0.012, 0.76, 0.004), [0x0f1a22, 0.95, 0, 0], 0, 0.6, 0);
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 10; i++) a(cylY(0.07, 0.07, 0.014, 10), GOLD, (rnd() - 0.5) * 0.8, 0.614 + rnd() * 0.04, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.7, rnd() * 3, (rnd() - 0.5) * 0.7);
  B.lit(sph(0.05, 6, 4), 0xff7ad0, 1.2, 0.25, 0.64, 0.1);
  const L = new Kit(), l = L.add.bind(L);
  l(bevBox(1.2, 0.2, 1.0, 0.05), paper, 0, 0.1, 0.5);
  l(bevBox(0.16, 0.22, 1.02, 0.012), rib, 0, 0.1, 0.5); l(bevBox(1.22, 0.22, 0.16, 0.012), rib, 0, 0.1, 0.5);
  l(sph(0.1, 10, 7), rib, 0, 0.24, 0.5);                                                       // knot
  for (const s of [-1, 1]) { l(tor(0.15, 0.04, 14, 6), rib, s * 0.17, 0.29, 0.5, 0, 0.0, s * 0.5, 1, 1.3, 0.5); l(bevBox(0.05, 0.03, 0.22, 0.008), rib, s * 0.07, 0.2, 0.68, 0, -s * 0.25, 0); } // bow loops + tails
  const geos = { body: B.done(0, 1), lid: L.done(0, 1) };
  geos.tris = triOf(geos.body.body) + triOf(geos.body.glow) + triOf(geos.lid.body);
  return (CH.gift = geos);
}
function chestSeam() {
  if (!CH.seamMat) {
    CH.seamMat = KEEP(new THREE.MeshBasicMaterial({ color: 0xffd25a, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    CH.seamGeo = box(1.34, 0.03, 0.88).translate(0, 0.615, 0);
  }
  return CH;
}
// variant: 'chest' | 'pinata' (a gift box). gold: gold-plated chest (Arc Blaster).
export function makeChestGroup(gold = false, variant = 'chest') {
  chestSeam();
  const gift = variant === 'pinata', G = gift ? giftGeos() : chestGeos(gold ? 'gold' : 'chest');
  const g = new THREE.Group(), mat = pbrMat(woodMap());
  const body = mesh(G.body.body, mat); g.add(body);
  if (G.body.glow) { const gl = new THREE.Mesh(G.body.glow, glowMat()); gl.raycast = () => {}; g.add(gl); }
  const seam = new THREE.Mesh(CH.seamGeo, CH.seamMat); seam.raycast = () => {}; g.add(seam);
  const lid = new THREE.Group(); lid.position.set(0, 0.6, -0.45); lid.add(mesh(G.lid.body, mat)); g.add(lid);
  g.userData.seam = seam; g.userData.bodyMesh = body;
  return { g, lid, glowY: 0.62 };
}

// ------------------------------------------------------------------ balloon (shared by the bus and the supply drop): glossy gored envelope, basket ring, rigging
const BAL = {};
function balloonShared() {
  if (BAL.geo) return BAL;
  const prof2 = [[0.1, 0], [0.22, 0.1], [0.46, 0.34], [0.74, 0.6], [0.94, 0.86], [1.0, 1.12], [0.95, 1.4], [0.8, 1.66], [0.54, 1.88], [0.25, 2.02], [0.001, 2.08]];
  let g = new THREE.LatheGeometry(new THREE.SplineCurve(prof2.map((p) => new THREE.Vector2(p[0], p[1]))).getPoints(12), 16).toNonIndexed();
  // gore colours baked per face (no texture: robust everywhere): coral / cream / teal / cream / gold / cream / blue / cream, darker toward the neck
  const cols = [0xe5484d, 0xfff0d6, 0x1fa89a, 0xfff0d6, 0xf6bb2e, 0xfff0d6, 0x2b6fd0, 0xfff0d6].map((h) => new THREE.Color(h));
  const uv = g.attributes.uv, pos = g.attributes.position, n = pos.count, col = new Float32Array(n * 3), mr = new Float32Array(n * 3);
  for (let t = 0; t < n; t += 3) {
    const u = (uv.getX(t) + uv.getX(t + 1) + uv.getX(t + 2)) / 3, c = cols[Math.min(7, Math.floor(u * 8))];
    for (let k = 0; k < 3; k++) { const sh = 0.72 + 0.28 * Math.min(1, pos.getY(t + k) / 1.4); const o = (t + k) * 3; col[o] = c.r * sh; col[o + 1] = c.g * sh; col[o + 2] = c.b * sh; mr[o] = 0.3; mr[o + 1] = 0.0; mr[o + 2] = 0; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMR', new THREE.BufferAttribute(mr, 3)); g.deleteAttribute('uv'); // keep the lathe's smooth normals
  BAL.geo = g;
  BAL.mat = pbrMat(null); // same PBR vertex-colour material as the guns and the bus
  BAL.rope = KEEP(new THREE.MeshStandardMaterial({ color: 0xcdb98f, roughness: 0.85 }));
  return BAL;
}
export function balloonMat() { return balloonShared().mat; }
export function balloonGeo() { return balloonShared().geo; }
export function makeBalloonMesh(r) { // origin = neck (bottom); r = max radius (m)
  const B = balloonShared(), g = new THREE.Group();
  const m = new THREE.Mesh(B.geo, B.mat); m.scale.setScalar(r); m.castShadow = true; g.add(m);
  const rk = new Kit(); rk.add(tor(0.5, 0.06, 14, 6).rotateX(Math.PI / 2), IRON, 0, 0.0, 0); const rg = rk.done(0, 1); const ringM = mesh(rg.body, gunMat()); ringM.scale.setScalar(r * 0.42 + 0.2); g.add(ringM);
  g.userData.env = m;
  return g;
}
export function ropeMesh(pairs, r, seg = 5) {
  const gs = pairs.map(([a, b]) => { const d = new THREE.Vector3().subVectors(b, a), len = d.length(); const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
    g.applyMatrix4(new THREE.Matrix4().compose(a.clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))); return g.toNonIndexed(); });
  for (const g of gs) g.deleteAttribute('uv');
  const m = mergeGeometries(gs, false); for (const g of gs) g.dispose();
  return new THREE.Mesh(m, balloonShared().rope);
}

// ------------------------------------------------------------------ Party Drop crate (1.6 x 1.3 x 1.6 collision box): teal painted crate, planked panels, steel frame, gold star plates
function starGeo(r, depth) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.46 : r; i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
  let g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: depth * 0.4, bevelSize: r * 0.04, bevelSegments: 1 }); g.deleteAttribute('uv'); g.computeVertexNormals();
  return g;
}
let DROP = null;
function dropGeo() {
  if (DROP) return DROP;
  const K = new Kit(1.0), a = K.add.bind(K), TEAL = PAINT(0x24968a, 0.45, 0.1), CREAM = PAINT(0xf3e6c8, 0.5, 0.05);
  a(bevBox(1.5, 1.18, 1.5, 0.03), TEAL, 0, 0.65, 0);                                          // painted body (inside the frame)
  for (const s of [-1, 1]) { // plank grooves + diagonal braces + star plates on the four sides
    for (let i = 1; i < 6; i++) { a(box(1.52, 0.014, 0.014), [0x0f4a44, 0.8, 0, 0], 0, 0.07 + i * 0.185, s * 0.752); a(box(0.014, 0.014, 1.52), [0x0f4a44, 0.8, 0, 0], s * 0.752, 0.07 + i * 0.185, 0); }
    a(bevBox(1.3, 0.1, 0.03, 0.01), IRON, 0, 0.65, s * 0.77, 0, 0, 0.62); a(bevBox(1.3, 0.1, 0.03, 0.01), IRON, 0, 0.65, s * 0.77, 0, 0, -0.62);
    a(bevBox(0.03, 0.1, 1.3, 0.01), IRON, s * 0.77, 0.65, 0, 0.62, 0, 0); a(bevBox(0.03, 0.1, 1.3, 0.01), IRON, s * 0.77, 0.65, 0, -0.62, 0, 0);
    a(starGeo(0.34, 0.02), GOLD, 0, 0.65, s * 0.755, 0, s > 0 ? 0 : Math.PI, 0); a(starGeo(0.34, 0.02), GOLD, s * 0.755, 0.65, 0, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
  }
  a(bevBox(1.52, 0.05, 1.52, 0.012), CREAM, 0, 1.275, 0); a(starGeo(0.4, 0.012), GOLD, 0, 1.292, 0, -Math.PI / 2, 0, 0); // lid + star (everything stays inside the 1.6 x 1.3 x 1.6 collision box)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    a(bevBox(0.18, 1.3, 0.18, 0.02), IRON, sx * 0.71, 0.65, sz * 0.71);                        // corner posts
    for (const y of [0.1, 1.2]) a(box(0.04, 0.04, 0.04), BRASS, sx * 0.71, y, sz * 0.78);
  }
  for (const y of [0.08, 1.22]) { for (const sz of [-1, 1]) a(bevBox(1.6, 0.14, 0.14, 0.015), IRON, 0, y, sz * 0.73); for (const sx of [-1, 1]) a(bevBox(0.14, 0.14, 1.6, 0.015), IRON, sx * 0.73, y, 0); }
  DROP = K.done(0, 1); DROP.tris = triOf(DROP.body);
  return DROP;
}
// style3W3: the supply-drop light column. Front faces only, alpha = |N.V|^1.7 (so the silhouette edges feather out instead of ending in a hard vertical edge), faded at the foot and the top,
// and faded out while the camera is within ~9 m of the axis (fully gone inside 1.5 m): standing next to the drop can never fill the screen with a flat additive slab. The cylinder is 0.5-0.8 m
// wide and the peak alpha is capped at 0.42 (it was a 1.0-1.4 m plane at 0.5 + alphaMap, additive, double-sided).
let BEAMM = null, BEAMG = null;
const beamGeo = () => BEAMG || (BEAMG = new THREE.CylinderGeometry(0.42, 0.62, 60, 20, 1, true));
function beamMat() {
  if (BEAMM) return BEAMM;
  BEAMM = KEEP(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uColor: { value: new THREE.Color(0x8fd6ff) }, uOp: { value: 0.42 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vH; varying vec2 vAx;
      void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); vH = position.y / 60.0 + 0.5;
        vAx = modelMatrix[3].xz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOp; varying vec3 vN; varying vec3 vV; varying float vH; varying vec2 vAx;
      void main() { float f = pow(abs(dot(normalize(vN), normalize(vV))), 1.7);
        float vert = smoothstep(0.0, 0.07, vH) * (1.0 - smoothstep(0.5, 1.0, vH));
        float near = smoothstep(1.5, 9.0, length(cameraPosition.xz - vAx));
        gl_FragColor = vec4(uColor, f * vert * near * uOp); }`,
  }));
  return BEAMM;
}
export function makeDropCrate(models) {
  const D0 = dropGeo(), g = new THREE.Group(), crate = new THREE.Group();
  const body = mesh(D0.body, pbrMat(null)); crate.add(body); g.add(crate);
  const balloons = new THREE.Group(), R = 2.0, NECK = 4.9;
  const bal = makeBalloonMesh(R); bal.position.y = NECK; balloons.add(bal);
  balloons.add(ropeMesh([-1, 1].flatMap((sz) => [-1, 1].map((sx) => [new THREE.Vector3(sx * 0.7, 1.32, sz * 0.7), new THREE.Vector3(sx * 0.12, NECK, sz * 0.2)])), 0.028, 4));
  g.add(balloons);
  const rem = new THREE.Mesh(balloonGeo(), balloonMat()); rem.visible = false; rem.castShadow = true; g.add(rem);
  const beam = new THREE.Mesh(beamGeo(), beamMat()); // style3W3: soft feathered column (see beamMat), never fills the screen
  beam.position.y = 30; beam.raycast = () => {}; beam.renderOrder = 8; g.add(beam);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: D.textures().glow, color: 0x9fdcff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  halo.scale.set(3.2, 3.2, 1); halo.position.y = 1.2; g.add(halo);
  // style3W3: the glow behind the crate fades out as the camera comes close (it was a flat 3 m white-blue pad over the screen when looting next to the drop)
  const _hv = new THREE.Vector3();
  halo.onBeforeRender = (rr, sc, cam) => { halo.getWorldPosition(_hv); const k = Math.max(0, Math.min(1, (cam.position.distanceTo(_hv) - 2) / 6)); halo.material.opacity = (0.6 + Math.sin(g.userData.t * 3) * 0.25) * (0.12 + 0.88 * k * k * (3 - 2 * k)); };
  g.traverse((o) => { if (o !== body) o.raycast = () => {}; });
  g.userData = { pedestal: crate, balloons, flames: [], beam, halo, t: 0, remnant: rem, popT: -1, wasUp: false, seen: false, R, NECK };
  return g;
}

export function chestPulse(t) { if (CH.seamMat) CH.seamMat.opacity = 0.5 + Math.sin(t * 2.4) * 0.2; } // light leaking from the lid seam of closed chests
