// r3.js: R3 (items + effects) builders for the stylised-realistic look (user decision 2026-12-07).
// Guns, pickaxe, loot props, chests, present box, Party Drop crate, Party Blimp (r3bus.js), build-piece materials / geometry.
// Owner: R3. visuals.js calls this module through thin hooks; it hands over what it owns with R3.init({ QUALITY, canvasTex, textures, fx, blobGeo, blobMat }).
// Materials come from real.js (realMat / plainMat) or from the per-vertex PBR gun material below (one mesh per gun, <= 2,000 tris each).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { realMat, plainMat, worldUV, RPAL } from './real.js';
import { withCamFade as camFadeMat } from './toy.js'; // style5 Y3: dithered near-lens fade for the held gun (a camera pushed against a wall no longer shows a giant black pistol in the corner)
export { camFadeMat };

export const D = { QUALITY: { mode: 'balanced', renderer: null }, canvasTex: null, textures: null, fx: null, blobGeo: null, blobMat: null };
export function init(deps) { Object.assign(D, deps); }
const isFast = () => D.QUALITY.mode === 'fast';
export const HOLD_Y = -0.045; // the fist centre sits about 4.5 cm below the wrist bone (hero rig.hand): every gun is built around its grip centre, then moved down by this
export const GUN_SCALE = { pistol: 1.35, smg: 1.0, ar: 1.04, sg: 0.96, sniper: 0.86, gold: 1.1, arc: 1.0, pick: 1 }; // per gun: about life size x1.1 so the silhouette reads from the third-person camera

// ------------------------------------------------------------------ small geometry kit (everything non-indexed, flat normals unless noted)
const _v = new THREE.Vector3(), _q = new THREE.Vector3(), _e = new THREE.Euler(), _qq = new THREE.Quaternion(), _m4 = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
const clampN = (x, a, b) => Math.max(a, Math.min(b, x));
// chamfered box: 2 x 2 x 2 cells, edges pulled onto a radius-r round (crisp machined look, 48 triangles)
export function bevBox(sx, sy, sz, r = 0.005) {
  r = Math.min(r, sx * 0.49, sy * 0.49, sz * 0.49);
  let g = new THREE.BoxGeometry(sx, sy, sz, 2, 2, 2);
  const p = g.attributes.position, hx = sx / 2 - r, hy = sy / 2 - r, hz = sz / 2 - r;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i); _q.set(clampN(_v.x, -hx, hx), clampN(_v.y, -hy, hy), clampN(_v.z, -hz, hz)); _v.sub(_q);
    const l = _v.length(); if (l > 1e-6) { _v.multiplyScalar(r / l); p.setXYZ(i, _q.x + _v.x, _q.y + _v.y, _q.z + _v.z); }
  }
  g = g.toNonIndexed(); g.deleteAttribute('uv'); g.computeVertexNormals();
  return g;
}
export const box = (sx, sy, sz) => { const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed(); g.deleteAttribute('uv'); return g; };
// cylinder along +Z (radius rt at +Z, rb at -Z), smooth side normals
export function cylZ(rt, rb, len, seg = 12) { let g = new THREE.CylinderGeometry(rt, rb, len, seg, 1).rotateX(Math.PI / 2).toNonIndexed(); g.deleteAttribute('uv'); return g; }
export function cylX(r, len, seg = 12) { let g = new THREE.CylinderGeometry(r, r, len, seg, 1).rotateZ(Math.PI / 2).toNonIndexed(); g.deleteAttribute('uv'); return g; }
export function cylY(rt, rb, len, seg = 12) { let g = new THREE.CylinderGeometry(rt, rb, len, seg, 1).toNonIndexed(); g.deleteAttribute('uv'); return g; }
export function sph(r, w = 10, h = 7) { const g = new THREE.SphereGeometry(r, w, h).toNonIndexed(); g.deleteAttribute('uv'); return g; }
export function tor(R, r, a = 12, b = 6, arc = Math.PI * 2) { const g = new THREE.TorusGeometry(R, r, b, a, arc).toNonIndexed(); g.deleteAttribute('uv'); return g; }
// side-profile extrusion: points are [z, y] (forward, up) in metres, extruded across X by width w, centred, with a small bevel (flat shading)
export function prof(pts, w, b = 0.003) {
  const sh = new THREE.Shape(pts.map((q) => new THREE.Vector2(q[0], q[1])));
  const d = Math.max(0.002, w - 2 * b);
  let g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b * 0.8, bevelSegments: 1, curveSegments: 4 });
  g.translate(0, 0, -d / 2); g.rotateY(-Math.PI / 2);
  g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.computeVertexNormals();
  return g;
}
// place a geometry (clone) with Euler rotation (rx, ry, rz, order XYZ) then translation, optional non-uniform scale
function xf(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = geo.clone();
  _e.set(rx, ry, rz, 'XYZ'); _qq.setFromEuler(_e);
  g.applyMatrix4(_m4.compose(_p.set(x, y, z), _qq, _s.set(sx, sy, sz)));
  return g;
}

// ------------------------------------------------------------------ gun material: ONE mesh per gun, per-vertex colour + roughness + metalness
// classes: steel / dark (metals), poly (polymer furniture), wood, gold, brass, copper, rubber
export const MC = {
  steel: [0xa9b2bf, 0.32, 0.55], dark: [0x434a56, 0.38, 0.5], gun: [0x69717f, 0.36, 0.5], poly: [0x3d424b, 0.62, 0.04], olive: [0x626b47, 0.62, 0.04], tan: [0xb59d72, 0.58, 0.04],
  wood: [0x8b5a2e, 0.52, 0.0], woodDk: [0x5f3b1e, 0.55, 0.0], gold: [0xf6bb2e, 0.24, 0.72], brass: [0xc79a3b, 0.32, 0.65], copper: [0xc8733a, 0.3, 0.7], rubber: [0x1b1c20, 0.85, 0.0],
  white: [0xe9e6de, 0.45, 0.02], red: [0xc43a2b, 0.55, 0.0],
};
const _c = new THREE.Color();
export class Kit { // collects tinted parts, merges to one body geometry (+ one unlit glow geometry)
  constructor(uv = 0) { this.body = []; this.glow = []; this.parts = {}; this.uv = uv; } // uv > 0: box-projected world UVs, metres per texture repeat (for textured kits)
  tint(g, cls, k = 1) {
    const [hex, rough, metal, mix] = typeof cls === 'string' ? MC[cls] : cls;
    _c.set(hex); const n = g.attributes.position.count, col = new Float32Array(n * 3), mr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r * k; col[i * 3 + 1] = _c.g * k; col[i * 3 + 2] = _c.b * k; mr[i * 3] = rough; mr[i * 3 + 1] = metal; mr[i * 3 + 2] = mix || 0; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aMR', new THREE.BufferAttribute(mr, 3));
    if (this.uv) worldUV(g, this.uv);
    return g;
  }
  add(geo, cls, x, y, z, rx, ry, rz, sx, sy, sz) { this.body.push(this.tint(xf(geo, x, y, z, rx, ry, rz, sx, sy, sz), cls)); }
  lit(geo, hex, k, x, y, z, rx, ry, rz, sx, sy, sz) { // emissive / unlit (lens, cyan core, status lights)
    const g = xf(geo, x, y, z, rx, ry, rz, sx, sy, sz); _c.set(hex); const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r * k; col[i * 3 + 1] = _c.g * k; col[i * 3 + 2] = _c.b * k; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); this.glow.push(g);
  }
  part(name) { const o = this.parts[name] || (this.parts[name] = new Kit(this.uv)); return o; } // an animated sub-part (pump, bolt)
  done(shiftY, k, chunk = 1) { // style2V3: chunk = extra x / y thickness (barrels, stocks and grips fatter, length untouched), applied before the grip shift so the fist position does not move
    const fin = (list, isBody) => {
      if (!list.length) return null;
      for (const g of list) { if (chunk !== 1) g.scale(chunk, chunk, 1); g.translate(0, shiftY, 0); g.scale(k, k, k); }
      const m = mergeGeometries(list, false); for (const g of list) g.dispose();
      if (isBody) m.computeBoundingSphere();
      return m;
    };
    const out = { body: fin(this.body, true), glow: fin(this.glow, false), parts: {} };
    for (const nme in this.parts) { out.parts[nme] = fin(this.parts[nme].body, true); out.parts[nme + 'Glow'] = fin(this.parts[nme].glow, false); }
    return out;
  }
}
export const triOf = (g) => g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0;

// PBR body material (shared): vertex colours + per-vertex roughness / metalness (aMR) + a small sky/sand environment map so metal has something to reflect
const ENV = { tex: undefined };
export function getEnv() {
  if (ENV.tex) return ENV.tex;
  const R = D.QUALITY.renderer; if (!R || !R.capabilities || typeof THREE.PMREMGenerator !== 'function') return null;
  try {
    const sc = new THREE.Scene();
    sc.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vD; void main(){ float h = vD.y; vec3 top = vec3(0.16, 0.34, 0.8), hor = vec3(0.95, 0.88, 0.76), gnd = vec3(0.5, 0.36, 0.22);
        vec3 c = h > 0.0 ? mix(hor, top, pow(h, 0.55)) : mix(hor, gnd, smoothstep(0.0, -0.45, h));
        float s = max(dot(vD, normalize(vec3(0.6, 0.5, 0.45))), 0.0); c += vec3(1.0, 0.9, 0.7) * (pow(s, 24.0) * 1.2 + pow(s, 120.0) * 5.0);
        gl_FragColor = vec4(c, 1.0); }`,
    })));
    const pm = new THREE.PMREMGenerator(R); ENV.tex = pm.fromScene(sc, 0.02, 0.1, 50).texture; pm.dispose();
  } catch (e) { ENV.tex = null; }
  return ENV.tex;
}
const PBR = new Map();
let GLOW_MAT = null;
// pbrMat(map): shared standard material, vertex colour x (optional texture, mixed in per vertex by aMR.z), per-vertex roughness (aMR.x) and metalness (aMR.y)
export function pbrMat(map = null) {
  const key = map ? map.uuid : 'plain';
  let m = PBR.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3, envMapIntensity: 1.25, map: map || null });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aMR; varying vec3 vMR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = aMR;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMR;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMR.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMR.y;');
      if (map) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'vec4 sampledDiffuseColor = texture2D( map, vMapUv ); diffuseColor.rgb *= mix(vec3(1.0), sampledDiffuseColor.rgb * 0.46, vMR.z); // S1: painted plank layer is a relative pattern (mean ~0.7); 0.46 keeps the chests warm brown, not tan');
    };
    m.customProgramCacheKey = () => 'r3pbr' + (map ? 1 : 0);
    camFadeMat(m, 'near');
    m.dispose = () => {}; // shared: disposeCharacter disposes every material of a rig
    PBR.set(key, m);
  }
  if (!m.envMap) { const t = getEnv(); if (t) { m.envMap = t; m.needsUpdate = true; } }
  return m;
}
export const gunMat = () => pbrMat(null);
export function glowMat() { return GLOW_MAT || (GLOW_MAT = Object.assign(camFadeMat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }), 'near'), { dispose() {} })); }
