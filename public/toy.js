// toy.js: the ONE shared look of the "smooth toy" art direction (user decision 2026-12-06). Every hero, prop, building, weapon, pickup and
// effect builds its materials and rounded shapes from here, so the whole game reads as one family of soft vinyl toys.
// Owner: the lead. Agents may ADD exports at the end (marked with their name); never change the existing ones without asking the lead.
import { INK } from './ink.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ------------------------------------------------------------------ palette (soft, slightly pastel, warm; nothing harsher than the hero accents)
export const PAL = {
  sand: 0xf3d9a4, sandDark: 0xe2bd7f, sandLight: 0xfbe9c4,
  cream: 0xfff3dc, coral: 0xff8a7a, peach: 0xffb48a, sun: 0xffd45c, mint: 0x8fe3c0, teal: 0x4fc3c8,
  sky: 0x8fd3ff, lilac: 0xb9a6ff, pink: 0xff9ec7, berry: 0xd9548f, leaf: 0x7fcf6a, leafDark: 0x4fa65a,
  wood: 0xd99a5b, woodDark: 0xb87440, rock: 0xe59a6a, rockDark: 0xc9744c, metal: 0xb9c6d6, ink: 0x3b3458, white: 0xffffff,
  // rarity (fixed meaning, softened)
  common: 0xc9ccd6, uncommon: 0x7fd96a, rare: 0x5fb4ff, epic: 0xb57cff, legendary: 0xffc24a,
};

// ------------------------------------------------------------------ material: soft glossy vinyl
// Blinn-Phong (one directional light + hemisphere, receives shadows, cheap on an Intel iGPU) with a soft wide highlight, a fresnel rim that
// lifts silhouettes, and a cool tint in the shadowed side. Cached per (colour, options) so the scene shares programs and materials.
const MAT_CACHE = new Map();
const RIM = { value: new THREE.Color(0xffffff) };
export function toyMat(color, opt = {}) {
  const gloss = opt.gloss ?? 0.55, rim = opt.rim ?? 0.35, emissive = opt.emissive ?? 0, flat = !!opt.flat, side = opt.side ?? THREE.FrontSide;
  const key = [color, gloss, rim, emissive, flat, side, opt.vertexColors ? 1 : 0, opt.transparent ? opt.opacity : 1].join('|');
  let m = MAT_CACHE.get(key);
  if (m) return m;
  m = new THREE.MeshPhongMaterial({
    color, flatShading: flat, side,
    shininess: 18 + gloss * 60,                                   // wide soft highlight, never a pin-prick
    specular: new THREE.Color(0xffffff).multiplyScalar(0.08 + gloss * 0.22),
    emissive: new THREE.Color(color).multiplyScalar(emissive),
    vertexColors: !!opt.vertexColors,
    transparent: !!opt.transparent, opacity: opt.transparent ? (opt.opacity ?? 1) : 1,
  });
  m.userData.toy = { rim };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uToyRim = { value: rim };
    sh.uniforms.uToyRimColor = RIM;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uToyRim;\nuniform vec3 uToyRimColor;')
      .replace('#include <dithering_fragment>',
        '{ vec3 tv = normalize(vViewPosition); float tf = pow(1.0 - saturate(dot(normal, tv)), 2.6);\n' +
        '  ' + (INK.on ? '' : 'gl_FragColor.rgb += uToyRimColor * tf * uToyRim * 0.55;') + ' }\n#include <dithering_fragment>');
  };
  m.customProgramCacheKey = () => 'toy' + (opt.vertexColors ? 'v' : '') + (flat ? 'f' : '');
  MAT_CACHE.set(key, m);
  return m;
}

// ------------------------------------------------------------------ rounded shapes (cached geometry; never mutate a returned geometry: clone it first)
const GEO_CACHE = new Map();
const cached = (key, make) => { let g = GEO_CACHE.get(key); if (!g) { g = make(); GEO_CACHE.set(key, g); } return g; };
const q = (v) => Math.round(v * 1000) / 1000;
// rounded box: radius is clamped to half the smallest side; segments 2 = soft bevel (cheap), 4 = pebble-smooth (heroes, close props)
export const rBox = (w, h, d, r = 0.12, seg = 2) => cached(`b${q(w)},${q(h)},${q(d)},${q(r)},${seg}`, () => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2) * 0.999));
export const capsule = (radius, length, cap = 6, radial = 12) => cached(`c${q(radius)},${q(length)},${cap},${radial}`, () => new THREE.CapsuleGeometry(radius, length, cap, radial));
export const sphere = (radius, w = 16, h = 12) => cached(`s${q(radius)},${w},${h}`, () => new THREE.SphereGeometry(radius, w, h));
export const cyl = (rt, rb, h, radial = 16) => cached(`y${q(rt)},${q(rb)},${q(h)},${radial}`, () => new THREE.CylinderGeometry(rt, rb, h, radial));
// a soft "gumdrop": cylinder with a rounded top edge (cacti arms, posts, pillars), built by lathe
export const gumdrop = (radius, height, round = 0.35, radial = 14) => cached(`g${q(radius)},${q(height)},${q(round)},${radial}`, () => {
  const r = Math.min(round, 1) * radius, pts = [new THREE.Vector2(0, 0), new THREE.Vector2(radius, 0)];
  pts.push(new THREE.Vector2(radius, height - r));
  for (let i = 1; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; pts.push(new THREE.Vector2(radius - r + Math.cos(a) * r, height - r + Math.sin(a) * r)); }
  pts.push(new THREE.Vector2(0, height));
  return new THREE.LatheGeometry(pts, radial);
});

// convenience: a toy mesh in one call (casts + receives shadows by default)
export function toyMesh(geo, color, opt = {}) {
  const m = new THREE.Mesh(geo, toyMat(color, opt));
  m.castShadow = opt.cast ?? true; m.receiveShadow = opt.receive ?? true;
  return m;
}

// lighting recipe for the toy look (world agent applies it in visuals.js): warm key, soft sky/ground fill, cool shadow side
export const LIGHT = { keyColor: 0xfff1dc, keyIntensity: 2.2, hemiSky: 0xcfe9ff, hemiGround: 0xf6d7a8, hemiIntensity: 1.6, shadowTint: 0x8a86c9, fogColor: 0xcfe8ff };

// ---- T2 (world agent): an UNCACHED toy material with the same recipe as toyMat(); the tile world adds its own shader injections (wind sway, ground contact, sand gradient) to its
// materials, which must not leak into the shared cached ones. clone() drops onBeforeCompile / the program cache key, so they are copied back.
export function toyMatNew(color, opt = {}) {
  const src = toyMat(color, opt), m = src.clone();
  m.userData = { toy: { ...src.userData.toy } };
  m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey;
  return m;
}

// ---- style5 Y3: CAMERA FADE (review d #5). A dithered "screen-door" fade, injected into a material's onBeforeCompile with addCamFade(sh, mode):
//   'near' (heroes, held guns): fragments closer to the lens than ~1.1 m fade out completely at ~0.4 m (the camera pulled in against a wall no longer shows a glove / pistol stack filling the corner);
//   'occ'  (foliage cards, tile props): the same near fade over a wider range (0.8 -> 2.4 m = a camera standing inside a crown sees through it) PLUS everything between the lens and the hero
//          (a thin cylinder of radius 0.55 m solid / 1.35 m gone around the lens -> hero-chest line, only the part more than 0.3 m in front of the hero) dithers out.
// No extra geometry or pass: one varying (view-space position) + a few ALU per fragment. CAMFADE.occ is filled by game.js each frame: xyz = the hero chest in VIEW space, w = 1 (0 = off).
export const CAMFADE = { occ: { value: new THREE.Vector4(0, 0, -1, 0) } };
// round 7 W2: mode 'nearA' (HEROES ONLY) = a smooth alpha fade instead of the screen-door dots: opacity = smoothstep(0.30, 1.10, distance to the lens), fully discarded below ~0.33 m. Needs a transparent
// material (withCamFade sets it; depth write stays on, so a hero is still drawn in one depth-correct pass and looks identical at full opacity).
export function addCamFade(sh, mode = 'near') {
  if (mode === 'nearA') {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCfP;').replace('#include <project_vertex>', '#include <project_vertex>\nvCfP = mvPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCfP;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat cfK = smoothstep( 0.30, 1.10, length( vCfP ) );\nif ( cfK < 0.03 ) discard;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= cfK;\n#include <opaque_fragment>');
    return sh;
  }
  // lead (round-5 gate): narrow dither bands for 'occ' (was 0.8->2.4 m and 0.55->1.35 m): foliage now switches from solid to gone over a short range, so far less of a crown shows the speckled half-dithered state
  const occ = mode === 'occ', n0 = occ ? '1.5' : '0.4', n1 = occ ? '2.0' : '1.15';
  sh.uniforms.uCfOcc = CAMFADE.occ;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCfP;').replace('#include <project_vertex>', '#include <project_vertex>\nvCfP = mvPosition.xyz;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCfP; uniform vec4 uCfOcc;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  {
    float cfA = 1.0 - smoothstep( ${n0}, ${n1}, length( vCfP ) );
    ${occ ? `if ( uCfOcc.w > 0.5 ) {
      float cfL = max( length( uCfOcc.xyz ), 0.001 ), cfAl = dot( vCfP, uCfOcc.xyz ) / cfL;
      float cfSd = length( vCfP - uCfOcc.xyz * ( cfAl / cfL ) );
      cfA = max( cfA, ( 1.0 - smoothstep( 0.8, 1.05, cfSd ) ) * ( 1.0 - smoothstep( cfL - 1.0, cfL - 0.3, cfAl ) ) * step( 0.0, cfAl ) );
    }` : ''}
    if ( cfA > 0.003 ) { float cfN = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); if ( cfN < cfA ) discard; }
  }`);
  return sh;
}
// chains addCamFade after a material's existing onBeforeCompile and extends its program key (so the world / hero / gun programs differ from the unfaded ones)
export function withCamFade(m, mode = 'near') {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
  if (mode === 'nearA') m.transparent = true; // before the first compile: the program drops its OPAQUE define
  m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m, sh, r); addCamFade(sh, mode); };
  m.customProgramCacheKey = () => (key ? key.call(m) : '') + '|cf' + mode;
  return m;
}
