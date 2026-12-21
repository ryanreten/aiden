// r3build.js: R3 build pieces (wood = framed planks, stone = stone blocks, metal = riveted plates) with real.js materials, the placement ghost, the launch pad.
// Geometry is per material (so wood gets its frame, metal its rivets); getBuildGeo(kind, edit, mat) hands out the shared geometry (game.js swaps it when a piece is edited).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { D, bevBox, box, cylY, cylZ, tor, triOf, getEnv } from './r3.js';
import { realMat, worldUV } from './real.js';

// style2V3 (review #8): chunkier, warmer, two-tone pieces. The material carries the average colour; every geometry carries per-vertex colours (white = the base tint, trims / caps / rivets = a second painted colour)
// so a wall reads as bold colour blocks (planks + honey beams, terracotta stone + cream quoins and a rust cap, steel-blue plates + navy frame + brass rivets) instead of one flat tint. Bigger bevels, bigger blocks (per-kind texture repeat), bigger rivets.
const SPEC = { // kind of real.js material + tint, bevel, texture repeat (metres) and the second colours
  wood: { kind: 'wood', tint: 0xc4864d, bevel: 0.05, env: 0.5, uvm: 2.4, trim: 0xf3bd68, dark: 0x8a4825 },
  stone: { kind: 'brick', tint: 0xa38770, bevel: 0.075, env: 0.4, uvm: 3.8, trim: 0xf3dfba, cap: 0xcc684b },
  metal: { kind: 'metal', tint: 0x6d86ab, bevel: 0.05, env: 0.7, metal: 0.4, rough: 0.38, uvm: 3.0, trim: 0x37497a, rivet: 0xf4bb3c },
};
const norm = (m) => (m === 'stone' || m === 'metal' ? m : 'wood');
const _cc = new THREE.Color(), _ct = new THREE.Color();
function paint(g, k, role) { // per-vertex colour = (target colour) / (material tint), so the shaded result IS the target colour
  const S = SPEC[k], n = g.attributes.position.count, col = new Float32Array(n * 3);
  let r = 1, gg = 1, b = 1;
  if (role) { _cc.set(S[role]); _ct.set(S.tint); r = Math.min(3, _cc.r / _ct.r); gg = Math.min(3, _cc.g / _ct.g); b = Math.min(3, _cc.b / _ct.b); }
  for (let i = 0; i < n; i++) { col[i * 3] = r; col[i * 3 + 1] = gg; col[i * 3 + 2] = b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const MATC = new Map();
export function buildMat(mat) {
  const k = norm(mat), fast = D.QUALITY.mode === 'fast', key = k + (fast ? 'L' : 'S');
  let m = MATC.get(key);
  if (!m) {
    const S = SPEC[k];
    try { m = realMat(S.kind, { tint: S.tint, lite: fast }).clone(); }
    catch (e) { m = new THREE.MeshStandardMaterial({ color: S.tint, roughness: 0.8 }); } // node harness: no image loader
    m.vertexColors = true; m.dispose = () => {}; // own copy (the realMat one is shared and its geometries have no colours); shared by every piece of this kind
    MATC.set(key, m);
  }
  if (!fast && !m.envMap) { const t = getEnv(); if (t) { m.envMap = t; m.envMapIntensity = SPEC[k].env; if (SPEC[k].metal !== undefined) { m.metalness = SPEC[k].metal; m.roughness = SPEC[k].rough; } m.needsUpdate = true; } }
  return m;
}
// placement ghost: translucent clear blue-tinted shell with a faint grid; game.js tints it (blue = fits, red = blocked) through material.color
let GRID = null;
export function ghostMat() {
  if (!GRID) GRID = D.canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(0,40,90,0.5)'; c.lineWidth = 3; c.strokeRect(1.5, 1.5, w - 3, h - 3); c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.moveTo(0, h / 2); c.lineTo(w, h / 2); c.lineWidth = 1.2; c.stroke(); });
  return new THREE.MeshBasicMaterial({ color: 0x5cc8ff, map: GRID, transparent: true, opacity: 0.5, depthWrite: false, fog: false, toneMapped: false });
}

function merge(parts, k) {
  const gs = parts.map((p) => { let g = p.isBufferGeometry ? p : p[0]; return g; });
  const m = mergeGeometries(gs, false); for (const g of gs) g.dispose();
  m.deleteAttribute('uv'); worldUV(m, SPEC[k].uvm);
  m.computeBoundingSphere(); m.computeBoundingBox();
  return m;
}
const T = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); return g.translate(x, y, z); };
function details(k, w, h, d) { // proud frame / quoins / rivets on a w x h slab of thickness d (both faces); every part is painted
  const out = [], p = d / 2 + 0.035, P = (g, role) => paint(g, k, role);
  if (k === 'wood') {
    for (const y of [-(h / 2 - 0.11), h / 2 - 0.11]) out.push(T(P(bevBox(w + 0.06, 0.22, d + 0.1, 0.04), 'trim'), 0, y, 0));
    for (const x of [-(w / 2 - 0.11), 0, w / 2 - 0.11]) out.push(T(P(bevBox(0.22, h - 0.24, d + 0.1, 0.04), 'trim'), x, 0, 0));
    out.push(T(P(bevBox(0.15, Math.hypot(w - 0.4, h - 0.4) * 0.55, d + 0.07, 0.03), 'dark'), -w * 0.25, 0, 0, 0, 0, Math.atan2(w - 0.4, h - 0.4) * -0.9)); // brace
  } else if (k === 'stone') {
    const rows = Math.max(1, Math.floor(h / 0.75));
    for (const sx of [-1, 1]) for (let i = 0; i < rows; i++) out.push(T(P(bevBox(0.55 + (i % 2) * 0.28, 0.4, d + 0.08, 0.05), 'trim'), sx * (w / 2 - 0.3 - (i % 2) * 0.1), -h / 2 + 0.4 + i * 0.75, 0)); // big alternating quoin blocks
    out.push(T(P(bevBox(w + 0.04, 0.2, d + 0.1, 0.045), 'cap'), 0, h / 2 - 0.1, 0)); // painted cap course
  } else {
    for (const y of [-(h / 2 - 0.08), h / 2 - 0.08]) out.push(T(P(bevBox(w, 0.16, d + 0.07, 0.04), 'trim'), 0, y, 0));
    for (const x of [-(w / 2 - 0.08), w / 2 - 0.08]) out.push(T(P(bevBox(0.16, h - 0.16, d + 0.07, 0.04), 'trim'), x, 0, 0));
    if (h > 1.4) out.push(T(P(bevBox(w - 0.3, 0.14, d + 0.06, 0.03), 'trim'), 0, 0, 0)); // mid bar: two big panels
    const nx = Math.max(2, Math.floor(w / 0.8));
    for (let i = 0; i < nx; i++) for (const y of [-(h / 2 - 0.3), h / 2 - 0.3]) for (const sg of [-1, 1]) out.push(T(P(box(0.15, 0.15, 0.08), 'rivet'), -w / 2 + (w / nx) * (i + 0.5), y, sg * p)); // big brass rivets
  }
  return out;
}
function slab(k, w, h, d, fancy) {
  const bv = SPEC[k].bevel, parts = [paint(bevBox(w, h, d, bv), k, null)];
  if (fancy) parts.push(...details(k, w, h, d));
  return parts;
}
const WG = new Map();
function wallParts(k, edit) { // sub-boxes [w, h, d, x, y, z] of each wall shape (matches the collision boxes in game.js)
  if (edit === 1) return [[1.2, 3, 0.25, -1.4, 0, 0], [1.2, 3, 0.25, 1.4, 0, 0], [1.6, 0.75, 0.25, 0, 1.125, 0]];                  // doorway
  if (edit === 2) return [[4, 1.05, 0.25, 0, -0.975, 0], [1.2, 1.1, 0.25, -1.4, 0.1, 0], [1.2, 1.1, 0.25, 1.4, 0.1, 0], [4, 0.85, 0.25, 0, 1.075, 0]]; // window
  if (edit === 3) return [[4, 1.25, 0.25, 0, -0.875, 0]];                                                                          // low wall
  return null;
}
export function wallGeo(edit = 0, mat = 'wood') {
  const k = norm(mat), e = edit | 0, key = k + '|' + e;
  if (WG.has(key)) return WG.get(key);
  let parts = [];
  const shape = wallParts(k, e);
  if (!shape) { parts = slab(k, 4, 3, 0.25, true); }
  else for (const [w, h, d, x, y, z] of shape) for (const g of slab(k, w, h, d, k !== 'wood' || h > 1.5 ? true : false)) parts.push(T(g, x, y, z));
  const g = merge(parts, k); WG.set(key, g); g.userData.tris = triOf(g); return g;
}
export function floorGeo(edit = 0, mat = 'wood') {
  const k = norm(mat), e = edit | 0, key = 'f' + k + e;
  if (WG.has(key)) return WG.get(key);
  const parts = [], bv = SPEC[k].bevel, half = e === 1, P = (g, role) => paint(g, k, role);
  const d = half ? 2 : 4, z0 = half ? -1 : 0;
  parts.push(T(P(bevBox(4, 0.2, d, bv), null), 0, 0, z0));
  if (k === 'wood') { for (const x of [-1.3, 0, 1.3]) parts.push(T(P(bevBox(0.2, 0.16, d + 0.04, 0.03), 'trim'), x, -0.15, z0)); parts.push(T(P(bevBox(4.04, 0.09, 0.22, 0.03), 'trim'), 0, 0.12, z0 + d / 2 - 0.11), T(P(bevBox(4.04, 0.09, 0.22, 0.03), 'trim'), 0, 0.12, z0 - d / 2 + 0.11)); }
  else if (k === 'stone') { for (const sz of [-1, 1]) parts.push(T(P(bevBox(4.04, 0.08, 0.26, 0.03), 'trim'), 0, 0.11, z0 + sz * (d / 2 - 0.13))); for (const sx of [-1, 1]) parts.push(T(P(bevBox(0.26, 0.08, d - 0.4, 0.03), 'cap'), sx * 1.87, 0.11, z0)); }
  else { for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(T(P(box(0.2, 0.07, 0.2), 'rivet'), sx * 1.86, 0.12, z0 + sz * (d / 2 - 0.14))); parts.push(T(P(bevBox(4, 0.08, 0.16, 0.03), 'trim'), 0, 0.12, z0)); }
  const g = merge(parts, k); WG.set(key, g); g.userData.tris = triOf(g); return g;
}
// ---- style6 Z3: tile-mask variants. mask bit (row * 3 + col) set = that tile of the 3x3 grid is cut out. Wall: col along the wall, row 0 = bottom (the mesh is 4 x 3 m, game.js scales it to 3.2 m high);
// floor: col = x, row = z. The solid tiles are merged into rectangles exactly like maskRects in server.js / game.js, one slab per rectangle; geometry is cached per material + mask (at most 3 x 511 x 2, built on demand).
export function maskRects(mask) {
  const out = [];
  for (let r = 0; r < 3; r++) {
    let c = 0;
    while (c < 3) {
      if ((mask >> (r * 3 + c)) & 1) { c++; continue; }
      let e = c;
      while (e < 3 && !((mask >> (r * 3 + e)) & 1)) e++;
      const up = out.find(q => q[0] === c && q[1] === e && q[3] === r);
      if (up) up[3] = r + 1; else out.push([c, e, r, r + 1]);
      c = e;
    }
  }
  return out;
}
export function wallMaskGeo(mask, mat = 'wood') {
  const k = norm(mat), m = mask | 0, key = 'm' + k + m;
  if (!m) return wallGeo(0, mat);
  if (WG.has(key)) return WG.get(key);
  const parts = [], tw = 4 / 3, rects = maskRects(m);
  if (!rects.length) { const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3)); WG.set(key, e); return e; } // every tile cut (only ever a live preview; the server refuses it)
  for (const [c0, c1, r0, r1] of rects) {
    const w = (c1 - c0) * tw, h = r1 - r0, x = -2 + (c0 + c1) / 2 * tw, y = -1.5 + (r0 + r1) / 2;
    for (const g of slab(k, w, h, 0.25, k !== 'wood' || h > 1.5)) parts.push(T(g, x, y, 0));
  }
  const g = merge(parts, k); WG.set(key, g); g.userData.tris = triOf(g); return g;
}
export function floorMaskGeo(mask, mat = 'wood') {
  const k = norm(mat), m = mask | 0, key = 'fm' + k + m;
  if (!m) return floorGeo(0, mat);
  if (WG.has(key)) return WG.get(key);
  const parts = [], tw = 4 / 3, P = (g, role) => paint(g, k, role), bv = SPEC[k].bevel, rects = maskRects(m);
  if (!rects.length) { const e = new THREE.BufferGeometry(); e.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3)); WG.set(key, e); return e; }
  for (const [c0, c1, r0, r1] of rects) {
    const w = (c1 - c0) * tw, d = (r1 - r0) * tw, x = -2 + (c0 + c1) / 2 * tw, z = -2 + (r0 + r1) / 2 * tw;
    parts.push(T(P(bevBox(w, 0.2, d, bv), null), x, 0, z));
    parts.push(T(P(bevBox(w > d ? w - 0.16 : 0.18, 0.08, w > d ? 0.18 : d - 0.16, 0.025), k === 'metal' ? 'rivet' : k === 'stone' ? 'cap' : 'trim'), x, 0.12, z)); // one painted bar on top of every solid block
  }
  const g = merge(parts, k); WG.set(key, g); g.userData.tris = triOf(g); return g;
}
let RAMP = {};
export function rampGeo(mat = 'wood') {
  const k = norm(mat);
  if (RAMP[k]) return RAMP[k];
  const bv = SPEC[k].bevel, P = (g, role) => paint(g, k, role), parts = [P(bevBox(4, 0.2, 5, bv), null)];
  for (const sx of [-1, 1]) parts.push(T(P(bevBox(0.2, 0.16, 5.04, 0.03), 'trim'), sx * 1.9, 0.12, 0));
  if (k === 'wood') for (const z of [-1.8, 0, 1.8]) parts.push(T(P(bevBox(4.04, 0.09, 0.2, 0.03), 'dark'), 0, 0.12, z)); // cleats
  if (k === 'stone') for (const z of [-1.7, 0, 1.7]) parts.push(T(P(bevBox(3.5, 0.07, 0.2, 0.03), 'cap'), 0, 0.12, z));
  if (k === 'metal') for (const z of [-1.8, -0.6, 0.6, 1.8]) for (const sx of [-1, 1]) parts.push(T(P(box(0.14, 0.07, 0.14), 'rivet'), sx * 1.5, 0.12, z));
  const g = mergeGeometries(parts, false); for (const p of parts) p.dispose();
  g.rotateX(-Math.atan2(3, 4)); g.translate(0, 1.5, 0); g.deleteAttribute('uv'); worldUV(g, SPEC[k].uvm); g.computeBoundingSphere(); g.computeBoundingBox();
  return (RAMP[k] = g);
}

// ------------------------------------------------------------------ launch pad: dark steel disc with an orange chevron deck and a glowing rim
let PAD = null;
export function makePad(ghost = false) {
  const g = new THREE.Group();
  if (!PAD) {
    PAD = { geo: new THREE.CylinderGeometry(1.15, 1.25, 0.2, 32), rim: new THREE.TorusGeometry(1.2, 0.07, 8, 32).rotateX(Math.PI / 2),
      tex: D.canvasTex(256, 256, (c, w, h) => {
        c.fillStyle = '#30353d'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#ff9a2a'; c.lineJoin = 'round';
        for (const y of [168, 124, 80]) { c.beginPath(); c.moveTo(w * 0.22, y + 38); c.lineTo(w * 0.5, y - 6); c.lineTo(w * 0.78, y + 38); c.lineTo(w * 0.78, y + 62); c.lineTo(w * 0.5, y + 18); c.lineTo(w * 0.22, y + 62); c.closePath(); c.fill(); }
      }) };
  }
  let top, side, rimM;
  if (ghost) top = side = rimM = new THREE.MeshBasicMaterial({ color: 0x5cc8ff, transparent: true, opacity: 0.45, depthWrite: false, fog: false });
  else {
    top = new THREE.MeshStandardMaterial({ map: PAD.tex, roughness: 0.55, metalness: 0.35 });
    side = new THREE.MeshStandardMaterial({ color: 0x5a616c, roughness: 0.4, metalness: 0.6 });
    rimM = new THREE.MeshBasicMaterial({ color: 0xffa83a, toneMapped: false, fog: false });
  }
  const disc = new THREE.Mesh(PAD.geo, [side, top, side]);
  disc.position.y = 0.1; disc.receiveShadow = !ghost; g.add(disc);
  if (!ghost) { const rim = new THREE.Mesh(PAD.rim, rimM); rim.position.y = 0.1; disc.add(rim); rim.position.y = 0.1; }
  g.userData.disc = disc; g.userData.bounce = 0;
  return g;
}
