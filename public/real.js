// real.js: the ONE shared look of the "stylised-realistic desert" direction (user decision 2026-12-07, replaces toy.js for new work).
// Every hero, building, prop, weapon and effect takes its materials from here so the world reads as one place.
// Owner: the lead. Agents may ADD exports at the end (tagged with their name); never change existing ones without asking the lead.
// Textures: ambientCG CC0 sets in /textures (credits: CREDITS-assets.md). The user may later drop AI-made replacements with the SAME file names.
import * as THREE from 'three';
import { paintSet, PAINT_SETS, PAINT_BASE } from './paint.js'; // S1: procedural hand-painted material layers (replaces the photo-scan grain)

// ------------------------------------------------------------------ palette (warm desert, deep blue sky, saturated but natural)
export const RPAL = {
  sand: 0xe8c48a, sandShade: 0xc99a5e, dryGrass: 0xc9b25a, sage: 0x8fa36a, leaf: 0x5f9a3c, leafDark: 0x3f7230, palmTrunk: 0x8a6a46,
  rock: 0xc4764a, rockDark: 0x8e4e32, plaster: 0xf0dcc0, plasterWarm: 0xe8b98c, adobe: 0xd99a6c, wood: 0xa8743e, woodDark: 0x6e4a2a,
  roof: 0xb4553a, metal: 0x9aa6b0, skyTop: 0x1f6fd6, skyHorizon: 0xa9d4f5, sun: 0xfff0d6, shadow: 0x4a5a8c,
  common: 0xb8bcc6, uncommon: 0x5fd14a, rare: 0x3fa0ff, epic: 0xb05cff, legendary: 0xffb02e, storm: 0x8a3cff,
};

// ------------------------------------------------------------------ textures (loaded once, shared)
const TEX = new Map();
const loader = new THREE.TextureLoader();
let ANISO = 8; // S1: mipmaps + 8x anisotropy on every material texture (the browser clamps to the GPU maximum)
export function setAnisotropy(n) { ANISO = n; TEX.forEach((t) => { t.anisotropy = n; t.needsUpdate = true; }); }
// S1: user / scan override (public/textures/world.json: { "scans": ["Plaster003", ...] | true }): those sets load /textures/<Set>_color_512.jpg + _normalGL_256.jpg as before
// (same names, so a folder of user-made replacements still works); every other set is the painted procedural layer (paint.js)
export const PAINT_CFG = { scans: [] };
const useScan = (set) => PAINT_CFG.scans === true || (Array.isArray(PAINT_CFG.scans) && PAINT_CFG.scans.includes(set));
try {
  if (typeof fetch === 'function' && typeof location !== 'undefined' && location.protocol && location.protocol.startsWith('http')) fetch('/textures/world.json').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.scans) PAINT_CFG.scans = j.scans; }).catch(() => {});
} catch (e) { /* optional */ }
function paintTex(set, normal) { // painted DataTexture (cached), mip-mapped; null when the set has no painted normal (flat sand / dirt / plaster)
  const key = 'paint:' + set + (normal ? ':n' : ':c');
  let t = TEX.get(key);
  if (t) return t;
  const p = paintSet(set); if (!p) return null;
  if (normal && !p.normal) return null;
  t = new THREE.DataTexture(normal ? p.normal : p.color, normal ? p.N : p.S, normal ? p.N : p.S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = ANISO; if (!normal) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  TEX.set(key, t);
  return t;
}
function tex(file, srgb) {
  let t = TEX.get(file);
  if (t) return t;
  t = loader.load('/textures/' + file);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = ANISO;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  TEX.set(file, t);
  return t;
}
// material kinds -> texture set, metres per texture repeat, roughness, metalness
export const KINDS = {
  sand:    { set: 'Ground093C',       m: 4.0, rough: 0.95, metal: 0, tint: RPAL.sand },
  sandAlt: { set: 'Ground109',        m: 3.0, rough: 0.95, metal: 0, tint: RPAL.sandShade },
  rock:    { set: 'Rock061',          m: 3.0, rough: 0.85, metal: 0, tint: RPAL.rock },
  plaster: { set: 'Plaster003',       m: 2.5, rough: 0.9,  metal: 0, tint: RPAL.plaster },
  adobe:   { set: 'Plaster003',       m: 2.5, rough: 0.92, metal: 0, tint: RPAL.adobe },
  wood:    { set: 'Planks037A',       m: 2.0, rough: 0.8,  metal: 0, tint: RPAL.wood },
  roof:    { set: 'RoofingTiles013A', m: 2.0, rough: 0.75, metal: 0, tint: RPAL.roof },
  metal:   { set: 'MetalPlates013',   m: 1.5, rough: 0.45, metal: 0.6, tint: RPAL.metal },
  brick:   { set: 'Bricks084',        m: 2.0, rough: 0.9,  metal: 0, tint: 0xd9a07a },
};

// realMat(kind, opt): cached. opt.tint (hex) overrides the kind tint; opt.lite = Lambert + colour map only (Ultra-Fast tier);
// opt.normal=false skips the normal map. Geometry needs world-scale UVs: call worldUV(geo, KINDS[kind].m) (see below) or set UVs yourself.
const MAT = new Map();
export function realMat(kind, opt = {}) {
  const K = KINDS[kind] || KINDS.plaster;
  const tint = opt.tint ?? K.tint, lite = !!opt.lite, normal = opt.normal !== false && !lite;
  const key = [kind, tint, lite ? 1 : 0, normal ? 1 : 0, opt.side || 0].join('|');
  let m = MAT.get(key);
  if (m) return m;
  const scan = useScan(K.set);
  const map = scan ? tex(K.set + '_color_512.jpg', true) : paintTex(K.set, false);
  const col = new THREE.Color(tint); if (!scan) col.multiplyScalar(1 / PAINT_BASE * 0.95); // painted layers are a relative pattern (mean ~PAINT_BASE): the tint is the average colour
  if (lite) m = new THREE.MeshLambertMaterial({ color: col, map, side: opt.side || THREE.FrontSide });
  else {
    m = new THREE.MeshStandardMaterial({ color: col, map, roughness: K.rough, metalness: K.metal, side: opt.side || THREE.FrontSide });
    const nm = normal ? (scan ? tex(K.set + '_normalGL_256.jpg', false) : paintTex(K.set, true)) : null;
    if (nm) { m.normalMap = nm; m.normalScale = scan ? new THREE.Vector2(0.8, 0.8) : new THREE.Vector2(1, 1); }
  }
  MAT.set(key, m);
  return m;
}
// plain (untextured) realistic surfaces: skin, cloth, plastic, painted metal, glass
export function plainMat(color, opt = {}) {
  const key = ['p', color, opt.rough ?? 0.7, opt.metal ?? 0, opt.lite ? 1 : 0, opt.emissive || 0, opt.transparent ? opt.opacity : 1].join('|');
  let m = MAT.get(key);
  if (m) return m;
  const base = { color, transparent: !!opt.transparent, opacity: opt.transparent ? (opt.opacity ?? 1) : 1 };
  if (opt.emissive) base.emissive = new THREE.Color(opt.emissive);
  m = opt.lite ? new THREE.MeshLambertMaterial(base) : new THREE.MeshStandardMaterial({ ...base, roughness: opt.rough ?? 0.7, metalness: opt.metal ?? 0 });
  MAT.set(key, m);
  return m;
}

// ------------------------------------------------------------------ world-scale UVs (box projection by face normal), in place; returns geo
// metresPerRepeat: one texture repeat covers this many metres. Works on any non-indexed or indexed BufferGeometry with normals.
export function worldUV(geo, metresPerRepeat = 2, offset = new THREE.Vector3()) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  if (!n) geo.computeVertexNormals();
  const N = geo.attributes.normal, uv = new Float32Array(p.count * 2), s = 1 / metresPerRepeat;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + offset.x, y = p.getY(i) + offset.y, z = p.getZ(i) + offset.z;
    const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i));
    if (ay >= ax && ay >= az) { uv[i * 2] = x * s; uv[i * 2 + 1] = z * s; }
    else if (ax >= az) { uv[i * 2] = z * s; uv[i * 2 + 1] = y * s; }
    else { uv[i * 2] = x * s; uv[i * 2 + 1] = y * s; }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// ------------------------------------------------------------------ foliage: procedural leaf-cluster texture for alpha-cutout leaf cards
let LEAF = null;
export function leafTexture() {
  if (LEAF) return LEAF;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) { // overlapping leaves of slightly varied green; light at the top, darker at the bottom
    const x = 20 + rnd() * 216, y = 20 + rnd() * 216, a = rnd() * Math.PI * 2, l = 22 + rnd() * 18, w = l * 0.45;
    const v = 0.75 + 0.35 * (1 - y / 256) + (rnd() - 0.5) * 0.15;
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = `rgb(${Math.round(80 * v)},${Math.round(140 * v)},${Math.round(55 * v)})`;
    g.beginPath(); g.moveTo(0, -l / 2); g.quadraticCurveTo(w, 0, 0, l / 2); g.quadraticCurveTo(-w, 0, 0, -l / 2); g.fill();
    g.strokeStyle = 'rgba(30,60,20,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -l / 2); g.lineTo(0, l / 2); g.stroke();
    g.restore();
  }
  LEAF = new THREE.CanvasTexture(c);
  LEAF.colorSpace = THREE.SRGBColorSpace;
  return LEAF;
}
// alpha-tested leaf material (double sided, casts shadows with alphaTest); opt.tint multiplies the texture (sage, dry, green)
export function leafMat(opt = {}) {
  const key = ['leaf', opt.tint ?? 0xffffff, opt.lite ? 1 : 0].join('|');
  let m = MAT.get(key);
  if (m) return m;
  const base = { map: leafTexture(), color: opt.tint ?? 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide };
  m = opt.lite ? new THREE.MeshLambertMaterial(base) : new THREE.MeshStandardMaterial({ ...base, roughness: 0.8 });
  MAT.set(key, m);
  return m;
}

// lighting recipe (world agent applies it in visuals.js): strong warm sun, blue sky fill, warm ground bounce, deep blue sky
export const RLIGHT = { sunColor: 0xfff0d6, sunIntensity: 3.0, hemiSky: 0x9cc8ff, hemiGround: 0xc99a6a, hemiIntensity: 1.0, fogColor: 0xbfdcf5, exposure: 1.0 };

// ================================================================== R2 (world agent): texture arrays + foliage atlas
// One merged tile mesh carries many materials: every vertex stores a material id (aFx.y in visuals.js) and the fragment shader samples ONE sampler2DArray
// (colour 512 px, normals 256 px, the ambientCG sets above, layer order = REAL_LAYERS). Until the images are decoded the layers are white / flat, so the world
// shows its vertex colours (never black). Optional + Node-safe: without Image / canvas (test harness) nothing is loaded.
export const REAL_LAYERS = ['Ground093C', 'Ground109', 'Rock061', 'Plaster003', 'Planks037A', 'RoofingTiles013A', 'MetalPlates013', 'Bricks084'];
let TARR = null;
export function realTexArrays() {
  if (TARR) return TARR;
  const N = REAL_LAYERS.length, SC = 512, SN = 256;
  const col = new Uint8Array(SC * SC * 4 * N).fill(255), nor = new Uint8Array(SN * SN * 4 * N);
  for (let i = 0; i < SN * SN * N; i++) { nor[i * 4] = 128; nor[i * 4 + 1] = 128; nor[i * 4 + 2] = 255; nor[i * 4 + 3] = 255; }
  const mk = (data, s, srgb) => {
    const t = new THREE.DataArrayTexture(data, s, s, N);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = srgb ? ANISO : 2;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  // alb[layer] = mean LINEAR colour of the layer (1,1,1 until decoded): the world shader divides by it, so a tint colour IS the average albedo and the texture only adds detail
  TARR = { color: mk(col, SC, true), normal: mk(nor, SN, false), ready: false, promise: null, alb: REAL_LAYERS.map(() => new THREE.Vector3(1, 1, 1)) };
  if (typeof Image === 'function' && typeof document !== 'undefined' && document.createElement) {
    const load = (url) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
    const put = (im, data, s, layer) => {
      const c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d');
      g.drawImage(im, 0, 0, s, s); data.set(g.getImageData(0, 0, s, s).data, layer * s * s * 4);
    };
    const yieldUi = () => new Promise((r) => setTimeout(r, 0));
    TARR.promise = (async () => {
      // S1: wait (briefly) for world.json so a user override list is known, then paint every layer (one layer per task so the loading screen never freezes) or load the scan
      try { await Promise.race([fetch('/textures/world.json').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.scans) PAINT_CFG.scans = j.scans; }), new Promise((r) => setTimeout(r, 600))]); } catch (e) { /* no config */ }
      for (let i = 0; i < N; i++) {
        const set = REAL_LAYERS[i];
        try {
          if (useScan(set)) {
            const [a, b] = await Promise.all([load('/textures/' + set + '_color_512.jpg'), load('/textures/' + set + '_normalGL_256.jpg')]);
            if (a) {
              put(a, col, SC, i);
              const lin = new Float32Array(256); for (let k = 0; k < 256; k++) lin[k] = Math.pow(k / 255, 2.2);
              let r = 0, g = 0, bl = 0, n = 0; const o = i * SC * SC * 4;
              for (let p = 0; p < SC * SC; p += 5) { r += lin[col[o + p * 4]]; g += lin[col[o + p * 4 + 1]]; bl += lin[col[o + p * 4 + 2]]; n++; }
              TARR.alb[i].set(Math.max(0.02, r / n), Math.max(0.02, g / n), Math.max(0.02, bl / n));
            }
            if (b) put(b, nor, SN, i);
          } else {
            await yieldUi();
            const p = paintSet(set, SC);
            if (p) {
              col.set(p.color, i * SC * SC * 4); TARR.alb[i].set(p.mean[0], p.mean[1], p.mean[2]);
              if (p.normal) nor.set(p.normal, i * SN * SN * 4);
            }
          }
        } catch (e) { /* keep the flat layer */ }
      }
      TARR.color.needsUpdate = true; TARR.normal.needsUpdate = true; TARR.ready = true;
    })().catch(() => {});
  }
  return TARR;
}

// foliage atlas 512 x 512 (alpha cut-out), four 256 cells drawn once: [0,0] leafy cluster, [1,0] sage (small grey-green leaves), [2] palm frond (horizontal feather), [3] agave / grass blades.
// Light at the top, darker low = a baked self-shadow so a single card already looks like a bush. Neutral to warm greens: tint with vertex colours.
let FOLI = null;
export const FOLIAGE_CELLS = { leaf: [0, 0.5, 0.5, 1], sage: [0.5, 0.5, 1, 1], frond: [0, 0.2, 0.5, 0.43], blade: [0.5, 0, 1, 0.5] }; // u0, v0, u1, v1 of each cell in the atlas (v up)
export function foliageAtlas() {
  if (FOLI) return FOLI;
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.clearRect(0, 0, S, S);
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rgb = (r, gr, b, v) => `rgb(${Math.round(r * v)},${Math.round(gr * v)},${Math.round(b * v)})`;
  const leaf = (x, y, a, l, w, col, rib, hi) => { // S1: painted two-tone leaf (a lighter half along the midrib instead of 1 px veins = chunky clumps, no speckle)
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col;
    g.beginPath(); g.moveTo(0, -l / 2); g.quadraticCurveTo(w, 0, 0, l / 2); g.quadraticCurveTo(-w, 0, 0, -l / 2); g.fill();
    if (hi) { g.fillStyle = hi; g.beginPath(); g.moveTo(0, -l / 2); g.quadraticCurveTo(w, 0, 0, l / 2); g.closePath(); g.fill(); }
    g.restore();
  };
  // cell A (0..256, 0..256 canvas px; canvas y runs down, so atlas v = 0.5..1 is the TOP half): style4 X2: a ROUNDED leaf cluster = a scalloped lump of plump overlapping lobes painted dark base / mid / light top,
  // with a few short plump leaves inside (was 74 loose long leaves: the sparse spikes read as near-black twigs against the sky)
  {
    const lobes = [], tone = (y, k) => 0.66 + 0.46 * (1 - y / 256) + k, lobe = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); };
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832 + (rnd() - 0.5) * 0.3, rad = 58 + rnd() * 12; lobes.push([128 + Math.cos(a) * rad, 130 + Math.sin(a) * rad * 0.92, 32 + rnd() * 8]); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832 + 0.5 + (rnd() - 0.5) * 0.4, rad = 28 + rnd() * 14; lobes.push([128 + Math.cos(a) * rad, 128 + Math.sin(a) * rad, 44 + rnd() * 10]); }
    lobes.push([128, 126, 54]);
    for (const [x, y, r] of lobes) lobe(x, y, r, rgb(78, 134, 50, tone(y, -0.06)));
    for (const [x, y, r] of lobes) lobe(x - r * 0.1, y - r * 0.14, r * 0.8, rgb(98, 160, 62, tone(y, 0)));
    for (const [x, y, r] of lobes) lobe(x - r * 0.22, y - r * 0.3, r * 0.5, rgb(126, 188, 78, tone(y, 0.05)));
    for (let i = 0; i < 26; i++) { const a = rnd() * 6.2832, d = Math.sqrt(rnd()) * 70, x = 128 + Math.cos(a) * d, y = 126 + Math.sin(a) * d * 0.92; leaf(x, y, rnd() * 6.2832, 22 + rnd() * 12, 8 + rnd() * 4, rgb(112, 176, 66, tone(y, 0.04)), false, rgb(142, 204, 86, tone(y, 0.1))); }
  }
  // cell B (256..512, 0..256): sage / sagebrush: 190 small silver-green leaves + a few woody stems
  g.strokeStyle = 'rgb(96,82,60)'; g.lineWidth = 3.5;
  for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(256 + 128 + (rnd() - 0.5) * 40, 250); g.lineTo(256 + 50 + rnd() * 156, 30 + rnd() * 110); g.stroke(); }
  for (let i = 0; i < 64; i++) {
    const x = 256 + 18 + rnd() * 220, y = 16 + rnd() * 224, v = 0.74 + 0.40 * (1 - y / 256) + (rnd() - 0.5) * 0.12;
    leaf(x, y, rnd() * 6.28, 28 + rnd() * 16, 7.5 + rnd() * 3.5, rgb(128, 156, 112, v), false, rgb(150, 178, 128, v));
  }
  // cell C (0..256, 256..400): palm frond, horizontal, rachis a little arched, leaflets both sides tapering to the tip
  g.strokeStyle = 'rgb(120,110,60)'; g.lineWidth = 3; g.beginPath(); g.moveTo(4, 350); g.quadraticCurveTo(128, 338, 252, 352); g.stroke();
  for (let i = 0; i < 34; i++) {
    const u = (i + 1) / 35, x = 6 + u * 244, yr = 350 - Math.sin(u * Math.PI) * 11 + u * 2, len = 74 * (1 - Math.pow(u, 2.2) * 0.75) * (0.5 + 0.5 * Math.min(1, u * 5));
    for (const sg of [-1, 1]) leaf(x + 3, yr + sg * len * 0.45, sg * (1.2 + u * 0.35), len, 5.2, rgb(78, 140, 54, 0.78 + 0.4 * (sg < 0 ? 1 : 0.7)), false);
  }
  // cell D (256..512, 256..512): agave / grass blades fanning from the bottom centre
  for (let i = 0; i < 11; i++) {
    const a = (i / 10 - 0.5) * 1.55 + (rnd() - 0.5) * 0.12, l = 190 + rnd() * 55, w = 11 + rnd() * 6, v = 0.8 + rnd() * 0.35;
    g.save(); g.translate(256 + 128, 506); g.rotate(a);
    g.fillStyle = rgb(86, 138, 92, v); g.beginPath(); g.moveTo(-w, 0); g.quadraticCurveTo(-w * 0.8, -l * 0.55, 0, -l); g.quadraticCurveTo(w * 0.8, -l * 0.55, w, 0); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(230,226,150,0.55)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-w, 0); g.quadraticCurveTo(-w * 0.8, -l * 0.55, 0, -l); g.stroke();
    g.restore();
  }
  try { // style4 X2: a straight-alpha DataTexture whose fully transparent texels carry the leaf green (a CanvasTexture stores them as black, so every leaf edge and every far mip level got a dark fringe = the near-black spikes)
    const id = g.getImageData ? g.getImageData(0, 0, S, S) : null;
    if (id && id.data && id.data.length === S * S * 4) {
      const src = id.data, out = new Uint8Array(S * S * 4);
      for (let y = 0; y < S; y++) {
        const fill = y < 256 ? [[94, 152, 58], [130, 160, 112]] : y < 400 ? [[82, 142, 58], [86, 140, 92]] : [[90, 140, 72], [86, 140, 92]], ro = (S - 1 - y) * S * 4;
        for (let x = 0; x < S; x++) {
          const i = (y * S + x) * 4, o = ro + x * 4, a = src[i + 3], f = fill[x < 256 ? 0 : 1], k = a >= 48 ? 1 : a / 48;
          out[o] = f[0] + (src[i] - f[0]) * k; out[o + 1] = f[1] + (src[i + 1] - f[1]) * k; out[o + 2] = f[2] + (src[i + 2] - f[2]) * k; out[o + 3] = a;
        }
      }
      FOLI = new THREE.DataTexture(out, S, S, THREE.RGBAFormat); FOLI.generateMipmaps = true; FOLI.minFilter = THREE.LinearMipmapLinearFilter; FOLI.magFilter = THREE.LinearFilter; FOLI.needsUpdate = true;
    }
  } catch (e) { FOLI = null; }
  if (!FOLI) FOLI = new THREE.CanvasTexture(c);
  FOLI.colorSpace = THREE.SRGBColorSpace; FOLI.anisotropy = 4; FOLI.wrapS = FOLI.wrapT = THREE.ClampToEdgeWrapping;
  return FOLI;
}
