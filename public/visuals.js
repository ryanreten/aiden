// Aiden's Birthday Royale - everything you can see.
// Renderer, sky, lights, world, models (with procedural fallbacks), characters, props, FX, minimap.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TOYJS from './toy.js'; // T2: the shared smooth-toy look (PAL, toyMat, LIGHT)

import { HEROES, buildHeroBody, animateHero, installHeroMocap, heroMocapInfo, TUNE as HERO_TUNE } from './heroes.js';
import { initAnim as initHeroAnim, fetchAnimPack, makeFK, gaitPhaseFrame, isUbcSkeleton, ubcNat, UbcCtl } from './heroAnim.js'; // style6 Z2: the UAL clip pack (mocap for the code-built heroes + the UBC heroes)
import { makeGliderR1 } from './r1glider.js'; // realR1: the handlebar glider
import * as TOY3 from './toy.js'; // toyT3: the shared toy look (PAL, toyMat, rounded shapes) used by the item / VFX regions
import { RPAL, RLIGHT, realTexArrays, foliageAtlas, FOLIAGE_CELLS } from './real.js'; // R2: the realistic world look (texture arrays, foliage atlas, palette, light recipe)
import * as R3 from './r3.js'; // realR3: shared kit + deps for the stylised-realistic items (init at the end of this file)
import * as R3G from './r3guns.js'; // realR3: guns + pickaxe
import * as R3P from './r3props.js'; // realR3: loot props, chests, present box, Party Drop crate, balloon
import * as R3B from './r3bus.js'; // realR3: Party Blimp
import * as R3U from './r3build.js'; // realR3: build pieces, ghost, launch pad
import { bakeLandmark, mapIcon } from './landmarks.js'; // birthday landmarks (parts come from the server, T.lm)
import * as R3S from './r3stage.js'; // style2V3: lobby stage set dressing (bunting, banner, bokeh lights, balloons)

// Playable roster: six original procedural heroes, 2 colour variants each (public/heroes.js)
import { INK, INK_SURFACE, INK_GROUND, INK_SKY, INK_LINES, INK_LINES_DECL } from './ink.js';
import { GUNS } from './gunfeel.js';
export { HEROES };
export const CHAR_KEYS = HEROES.map(h => h.key);
export const CHAR_NAMES = Object.fromEntries(HEROES.map(h => [h.key, h.name]));
const HERO_SET = new Set(CHAR_KEYS);
// Network animation codes (index = code sent in move/snap).
export const ANIMS = ['aim', 'run', 'strafeL', 'strafeR', 'back', 'jump', 'fall', 'glide', 'dead', 'cheer', 'idle', 'sky', 'chop', 'sprint']; // style6 Z2: 'sprint' appended (network index 13; the server clamps anim to 0..15)

const UP = new THREE.Vector3(0, 1, 0);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _m1 = new THREE.Matrix4();
const _q2 = new THREE.Quaternion(), _xAxis = new THREE.Vector3(1, 0, 0);
const _q3 = new THREE.Quaternion(), _eu = new THREE.Euler(), _mossC = new THREE.Color();

// ------------------------------------------------------------------ gfxC: tinted toon shadows
// Every directional-light shadow lookup is captured (gSunShadow, gSunDir) so MeshToonMaterial can add a cool blue-violet fill where the sun does
// not reach (cast shadows AND faces turned away from the sun). Patched once, globally, before the first program compiles; no extra shadow lookups.
const SH_Q = (() => { try { const m = new URLSearchParams(location.search).get('sh'); return m ? m.split(';') : null; } catch (e) { return null; } })(); // ?sh=viol;floor;bounce = QA override of the three shade vectors
const SH_VIOL = (SH_Q && SH_Q[0]) || '0.028, 0.030, 0.115', SH_FLOOR = (SH_Q && SH_Q[1]) || '0.075, 0.080, 0.130', SH_BOUNCE = (SH_Q && SH_Q[2]) || '0.150, 0.190, 0.385'; // style4 X1: shade tuning (blue-violet add, dark-albedo floor, cool bounce); since style5 Y1 these three only fill faces turned AWAY from the sun
const SH_CAST = (SH_Q && SH_Q[3]) || '0.58, 0.63, 0.84'; // style5 Y1 (review #1, brief 0.62 / 0.66 / 0.86, a touch stronger after the first look so the shadow still reads on rust): a CAST shadow = the lit colour x this (multiplicative, hue-preserving, never darker than 0.58 of lit); QA: ?sh=viol;floor;bounce;cast
const SHADOW_TINT = 'vec3( 0.12, 0.13, 0.30 )'; // multiplied by the albedo: keeps the colour of the surface, shifts it to a cool violet-blue
const PCF_N = (() => { try { const v = Number(new URLSearchParams(location.search).get('pcf')); return v >= 2 && v <= 12 ? v | 0 : 6; } catch (e) { return 6; } })(); // PCF taps (?pcf=N is a QA override). style2 V2: 8 -> 6 taps (about -0.8 ms per Balanced frame on the UHD; the shadow map is texel-snapped so the 6-level edge is invisible after FXAA)
(function patchShadowChunks() {
  try {
    const SC = THREE.ShaderChunk;
    if (!SC || !SC.lights_fragment_begin || SC.lights_fragment_begin.includes('gSunShadow')) return;
    let b = SC.lights_fragment_begin;
    b = b.replace('IncidentLight directLight;', 'IncidentLight directLight;\nfloat gSunShadow = 1.0;\nvec3 gSunDir = vec3( 0.0, 1.0, 0.0 );\nvec3 gSunCol = vec3( 0.0 );\nvec2 gSunUV = vec2( 0.5 );'); // style5 Y1: + the unshadowed sun colour and the shadow-map uv (fades cast shadows out towards the frustum edge)
    b = b.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); if ( dot( directLight.color, vec3( 1.0 ) ) > dot( gSunCol, vec3( 1.0 ) ) ) { gSunDir = directLight.direction; gSunCol = directLight.color; }');
    b = b.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap\[ i \][^;]*?) : 1\.0;/, (m, g1) => 'gSunShadow = ( directLight.visible && receiveShadow ) ? ' + g1 + ' : 1.0; ' + (g1.includes('vDirectionalShadowCoord[ i ]') ? 'gSunUV = vDirectionalShadowCoord[ i ].xy; ' : '') + 'directLight.color *= gSunShadow;');
    if (!b.includes('gSunShadow = (') || !b.includes('gSunDir = directLight')) { console.warn('[gfx] shadow tint chunk patch did not match this three.js build; shadows stay untinted'); return; }
    SC.lights_fragment_begin = b;
    // 5 Vogel taps give only 6 shadow levels, so edges read as stair steps at texel size; 8 taps with the same disk hide that for a few extra compare-fetches
    if (SC.shadowmap_pars_fragment) {
      const pc = SC.shadowmap_pars_fragment.replace(/shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \)[\s\S]*?\) \* 0\.2;/, `float sa = 0.0; for ( int i = 1; i < ${PCF_N}; i += 2 ) sa += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${PCF_N}, phi ) * radius, shadowCoord.z ) ); if ( sa > 0.001 && sa < ${PCF_N >> 1}.0 - 0.001 ) { for ( int i = 0; i < ${PCF_N}; i += 2 ) sa += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${PCF_N}, phi ) * radius, shadowCoord.z ) ); shadow = sa * ${(1 / PCF_N).toFixed(6)}; } else shadow = sa * ${(1 / (PCF_N >> 1)).toFixed(6)};`); // style5 Y2: the three outer taps decide first; only a fragment inside the penumbra (mixed result) pays for the other three (about half of the shadow fetches on lit / fully shadowed surfaces)
      if (pc !== SC.shadowmap_pars_fragment) SC.shadowmap_pars_fragment = pc; else console.warn('[gfx] 8-tap PCF patch did not match; keeping the stock 5 taps');
    }
    if (INK.on && SC.opaque_fragment) SC.opaque_fragment = SC.opaque_fragment.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', INK_SURFACE + 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );'); // comic ink: every lit material
    if (!INK.on) SC.lights_fragment_end += `
#if defined( TOON ) || defined( PHONG )
  { float sunVis = gSunShadow * smoothstep( -0.05, 0.30, dot( normal, gSunDir ) );
    reflectedLight.indirectDiffuse += mix( diffuseColor.rgb, vec3( 0.55 ), 0.12 ) * ${SHADOW_TINT} * ( 1.0 - sunVis ) + diffuseColor.rgb * vec3( 0.09, 0.05, 0.0 ) * ( 1.0 - sunVis ); }
#endif
#if ( defined( STANDARD ) || defined( LAMBERT ) ) && !defined( TOON ) && !defined( PHONG )
  { float nSun = dot( normal, gSunDir );   // R2: cool sky bounce where the sun does not reach, warm kiss at the terminator. style2 V2: LIGHTER blue shadows (no ink-black), a wider terminator ramp and the bounce follows the up direction (no neon blue line on side bevels / roof edges)
    float tS = smoothstep( -0.22, 0.40, nSun );   // 1 = the face looks at the sun, 0 = turned away (style5 Y1: the cast-shadow part is handled separately at the end of this block)
    float upD = clamp( 0.5 + 0.5 * dot( normal, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ), 0.0, 1.0 );
    float upK = 0.40 + 0.60 * upD;
    // style3 W2: pale plaster in shade was a flat grey-lilac (the blue bounce multiplied into a warm cream cancels its chroma). The lower / sideways faces now also get a warm sand bounce (from a slightly
    // saturated copy of the albedo), so shaded walls stay a muted warm / cool version of their own colour (same chunk in Ultra-Fast and Balanced)
    vec3 shA = max( vec3( 0.0 ), mix( vec3( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), diffuseColor.rgb, 1.45 ) );
    float shd = 1.0 - tS, lumA = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
    // style4 X1 (review #2): cast shadows on sand were grey-taupe (a warm albedo times a blue bounce cancels its chroma). Shade now also gets an albedo-independent soft blue-violet light (less on bright albedos)
    // and a floor for dark albedos (no wall / container goes near-black): same chunk in Balanced and Ultra-Fast
    vec3 viol = vec3( ${SH_VIOL} ) * smoothstep( 0.10, 0.42, lumA ) * ( 1.0 - 0.5 * smoothstep( 0.45, 0.9, lumA ) ) * ( 0.25 + 0.75 * upD * upD * upD );
    vec3 flr = diffuseColor.rgb * vec3( ${SH_FLOOR} ) * ( 1.0 - smoothstep( 0.04, 0.22, lumA ) );
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3( ${SH_BOUNCE} ) * upK * shd + shA * vec3( 0.215, 0.125, 0.050 ) * ( 1.0 - upD ) * shd + diffuseColor.rgb * vec3( 0.050, 0.022, 0.0 ) * shd * smoothstep( -0.3, 0.1, nSun ) + ( viol + flr ) * shd;
    // style5 Y1 (review #1: plum slabs / teal ponds): a CAST shadow (a sun-facing surface the shadow map darkens) is now MULTIPLICATIVE and HUE-PRESERVING: shaded = lit x SH_CAST, where lit = ambient + the unshadowed sun term.
    // The fill is only ever ADDED (never darker than SH_CAST x lit; a surface that is already brighter stays), so rust stays rust, grass stays green and decals / ground paint keep their contrast inside the shadow.
    // Cast shadows fade out over the last ~18 % towards the shadow-map edge (no hard seam where the map ends). Ultra-Fast has no sun shadow map (gSunShadow = 1): nothing changes there.
#if ( NUM_DIR_LIGHT_SHADOWS > 0 )   // review #4: no sun shadow map (Ultra-Fast) = gSunShadow is 1 = the block would add nothing
    float cw = ( 1.0 - gSunShadow ) * tS * ( 1.0 - smoothstep( 0.80, 0.97, 2.0 * max( abs( gSunUV.x - 0.5 ), abs( gSunUV.y - 0.5 ) ) ) ) * ( 1.0 - smoothstep( 24.0, 38.0, length( vViewPosition ) ) ); // style7 W1: cast shadows also fade out between 24 and 38 m from the camera (a distant shadow edge is a hard dark scribble, never a soft shape)
    vec3 dFull = gSunCol * ( saturate( nSun ) * RECIPROCAL_PI ) * material.diffuseColor;
    vec3 litC = reflectedLight.indirectDiffuse + dFull;
    reflectedLight.indirectDiffuse += max( litC * mix( vec3( 1.0 ), vec3( ${SH_CAST} ), cw ) - ( reflectedLight.indirectDiffuse + dFull * gSunShadow ), vec3( 0.0 ) );
#endif
  }
#endif`;
  } catch (e) { console.warn('[gfx] shadow tint unavailable', e && e.message); }
})();

// tileable value-noise texture shared by every tile: R plaster / rock blotches, G wood grain (bands along v), B fine grit
let DETAIL_TEX = null;
const DETAIL_ON = { value: 1 }; // 0 in Ultra-Fast: the detail fetches are skipped
function detailTex() {
  if (DETAIL_TEX) return DETAIL_TEX;
  const N = 128, d = new Uint8Array(N * N * 4);
  const mk = (seed, f, g) => { const r = rngFrom(seed), L = new Float32Array(f * g); for (let i = 0; i < L.length; i++) L[i] = r(); return { L, f, g }; };
  const sm = (t) => t * t * (3 - 2 * t);
  const vn = (o, x, y) => {
    const px = x * o.f, py = y * o.g, ix = Math.floor(px), iy = Math.floor(py), tx = sm(px - ix), ty = sm(py - iy), f = o.f, g = o.g, L = o.L;
    const a = L[(iy % g) * f + (ix % f)], b = L[(iy % g) * f + ((ix + 1) % f)], c = L[((iy + 1) % g) * f + (ix % f)], e = L[((iy + 1) % g) * f + ((ix + 1) % f)];
    return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + e * tx * ty;
  };
  const A1 = mk(11, 6, 6), A2 = mk(12, 14, 14), A3 = mk(13, 30, 30), G1 = mk(14, 2, 40), G2 = mk(15, 4, 17), B1 = mk(16, 64, 64), rr = rngFrom(99);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = (y * N + x) * 4;
    const r = 0.5 * vn(A1, u, v) + 0.32 * vn(A2, u, v) + 0.18 * vn(A3, u, v);
    const gr = 0.7 * vn(G1, u, v) + 0.3 * vn(G2, u, v);
    const grit = 0.6 * vn(B1, u, v) + 0.4 * rr();
    d[i] = Math.max(0, Math.min(255, (r - 0.5) * 1.5 * 255 + 128));
    d[i + 1] = Math.max(0, Math.min(255, (gr - 0.5) * 2 * 255 + 128));
    d[i + 2] = Math.max(0, Math.min(255, (grit - 0.5) * 1.6 * 255 + 128));
    d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return (DETAIL_TEX = t);
}
// visuals4b: GPU wind. Per-vertex aFx.x (sway weight, x 0.25 m) and aFx.w (flutter weight) come from the tile bake; phase travels with the gust front over world x+z so a whole
// tree / awning moves coherently and neighbours roll in waves. No CPU work per frame (the shared WIND clock is advanced once in world.update).
const SWAY_GLSL = `
{
  float swW = aFx.x, flW = aFx.w;
  if ( swW + flW > 0.0 ) {
    vec3 tp = modelMatrix[ 3 ].xyz + position;
    float ph = ( tp.x + tp.z ) * 0.13;
    float gu = sin( uWind * 1.7 + ph ) * 0.55 + sin( uWind * 2.9 + ph * 1.7 + 1.3 ) * 0.3 + sin( uWind * 0.55 + ph * 0.4 ) * 0.35;
    float kk = swW * 0.25;
    transformed.x += gu * kk;
    transformed.z += gu * kk * 0.5 + cos( uWind * 1.3 + ph ) * kk * 0.25;
    transformed.y -= abs( gu ) * kk * 0.18;
    float fl = sin( uWind * 8.0 + tp.x * 2.3 + tp.z * 1.7 + position.y * 3.0 ) + 0.5 * sin( uWind * 13.0 + tp.x * 5.0 );
    transformed += vec3( 0.6, 0.35, 0.7 ) * fl * flW * 0.045;
  }
}`;
// the same sway for a plain vertex-coloured basic material (string-light bulbs)
function addSwayBasic(mat) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uWind = WIND;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFx; uniform float uWind;').replace('#include <begin_vertex>', '#include <begin_vertex>' + SWAY_GLSL);
  };
  mat.customProgramCacheKey = () => 'swayBasic';
  return mat;
}
// neon tile-edge flow: a pulse of light that travels along every glowing tile edge (world-space phase, GPU only)
function addEdgeFlow(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEW = ( modelMatrix * vec4( position, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vEW; uniform float uWind;').replace('#include <color_fragment>', `#include <color_fragment>
      { float fl = 0.5 + 0.5 * sin( ( vEW.x + vEW.z ) * 0.55 - uWind * 3.2 );
        diffuseColor.rgb *= 0.7 + 1.1 * fl * fl; }`);
  };
  mat.customProgramCacheKey = () => 'edgeFlow';
  return mat;
}
// Adds to a vertex-coloured material (tile content / cliff slab / street decal) or the sand (T2 toy version): soft ground-contact darkening on vertical faces (tile-local y = height above the sand),
// a warm bounce on the lower walls, slow soft cloud shadows; the sand gets a smooth world-space gradient (warm light centre, peach rim, faint dune undulation) with no texture. cfg: { ground, sand, sway }.
function addDetail(mat, cfg = {}) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.tDetail = { value: detailTex() };
    sh.uniforms.uDetail = DETAIL_ON;
    sh.uniforms.uWind = WIND;
    const sw = !!cfg.sway; // tile content also carries aFx (wind sway / flutter / baked AO per vertex)
    let vs = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLP; varying vec3 vLN; varying vec3 vWP;' + (sw ? '\nattribute vec4 aFx; varying vec4 vFx; uniform float uWind;' : ''));
    vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position; vLN = normal;\n{ vec4 wp4 = vec4( position, 1.0 );\n#ifdef USE_INSTANCING\n wp4 = instanceMatrix * wp4;\n#endif\n vWP = ( modelMatrix * wp4 ).xyz; }' + (sw ? '\nvFx = aFx;\n' + SWAY_GLSL : ''));
    sh.vertexShader = vs;
    let fs = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tDetail; uniform float uDetail; uniform float uWind; varying vec3 vLP; varying vec3 vLN; varying vec3 vWP;' + (sw ? '\nvarying vec4 vFx;' : ''));
    if (cfg.sand) {
      fs = fs.replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec2 w = vWP.xz;
          float rr = clamp( length( w ) / 150.0, 0.0, 1.3 );
          float dune = 0.5 * sin( w.x * 0.045 + sin( w.y * 0.021 ) * 2.0 ) + 0.5 * sin( w.y * 0.037 - w.x * 0.012 + 1.7 );
          vec3 tint = mix( vec3( 1.03, 1.015, 0.98 ), vec3( 1.0, 0.95, 0.90 ), smoothstep( 0.25, 1.1, rr ) );   // warm light in the middle, softer peach towards the rim
          tint *= 1.0 + dune * 0.045;
          tint = mix( tint, tint * vec3( 0.965, 0.975, 1.0 ), smoothstep( 0.2, 0.9, dune * 0.5 + 0.5 ) * 0.5 );    // a faint cool breath in the low spots
          diffuseColor.rgb *= tint;
          if ( uDetail > 0.5 ) {
            float cs = smoothstep( 0.52, 0.76, texture2D( tDetail, w * 0.0072 + vec2( uWind * 0.0105, uWind * 0.0048 ) ).r );
            diffuseColor.rgb *= 1.0 - 0.10 * cs;                                                                   // slow soft cloud shadows
          }
        }`);
    } else {
      fs = fs.replace('#include <color_fragment>', `#include <color_fragment>
        {
          float top = smoothstep( 0.55, 0.85, abs( vLN.y ) );
          ${cfg.ground ? 'float gc = 1.0 - smoothstep( 0.0, 1.1, vLP.y ); diffuseColor.rgb *= 1.0 - 0.26 * gc * ( 1.0 - top ); diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.06, 1.0, 0.9 ), ( 1.0 - smoothstep( 0.0, 2.2, vLP.y ) ) * ( 1.0 - top ) * 0.5 );' : ''}
          if ( uDetail > 0.5 ) {
            float cs = smoothstep( 0.52, 0.76, texture2D( tDetail, vWP.xz * 0.0072 + vec2( uWind * 0.0105, uWind * 0.0048 ) ).r );
            diffuseColor.rgb *= 1.0 - 0.09 * cs * ( 0.35 + 0.65 * top );
          }
          ${sw ? 'diffuseColor.rgb *= vFx.z;' : ''}
        }`);
    }
    sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => prevKey + '|det' + (cfg.ground ? 'g' : '') + (cfg.sand ? 's' : '') + (cfg.sway ? 'w' : '');
  return mat;
}

// ================================================================== R2: realistic world materials (texture-array PBR for Balanced / High, lite Lambert for Ultra-Fast)
// A merged tile mesh carries many materials at once: per-vertex material id (aFx.y, 0..255) -> layer / scale / roughness / metalness below; the fragment shader samples the
// ambientCG arrays of real.js with an object-space box projection (top + one side axis, continuous gradients so there are no mip seams), world-scale texels.
// Vertex colour = the tint (RPAL style), aFx.x / aFx.w = GPU wind sway / flutter, aFx.z = baked AO.
const MID = { flat: 0, sand: 1, dirt: 2, rock: 3, plaster: 4, wood: 5, roof: 6, metal: 7, brick: 8, glass: 9, cloth: 10, stone: 11, water: 12, plant: 13, paint: 14, stage: 15 };
// per id: [array layer (-1 = none), metres per texture repeat, roughness, metalness, normal strength]
// S1 (style round): the layers are now HAND-PAINTED procedural patterns (paint.js), so the repeats are larger (broad soft variation, no micro grain) and the normal strengths belong to painted
// shape-normals (plank / tile / brick / plate bevels; sand, dirt, plaster are flat painted = 0). 'stone' (cut blocks) uses the painted block layer instead of the rock strata.
const MTAB = [[-1, 1, 0.9, 0, 0], [0, 12, 0.95, 0, 0], [1, 6, 0.95, 0, 0], [2, 6, 0.9, 0, 0.5], [3, 4, 0.92, 0, 0], [4, 2.4, 0.78, 0, 1.0], [5, 2.0, 0.7, 0, 1.0], [6, 1.5, 0.62, 0.12, 0.7],
  [7, 2, 0.9, 0, 1.0], [-1, 1, 0.1, 0.15, 0], [-1, 1, 0.95, 0, 0], [7, 2.4, 0.82, 0, 0.9], [-1, 1, 0.05, 0, 0], [-1, 1, 0.65, 0, 0], [-1, 1, 0.5, 0.12, 0], [-1, 1, 0.28, 0.25, 0]];
const REAL_LAYER_N = 8; // = REAL_LAYERS.length (real.js)
const WALB = 0.84; // global albedo scale of the textured world (tints are authored as true average colours)
const mtabGL = (name, i) => `const float ${name}[${MTAB.length}] = float[${MTAB.length}](${MTAB.map((r) => Number(r[i]).toFixed(3)).join(', ')});`;
const R_TABLES = [mtabGL('R_LAY', 0), mtabGL('R_MET', 1), mtabGL('R_ROU', 2), mtabGL('R_MTL', 3), mtabGL('R_NS', 4)].join('\n');
const R_COMMON = `uniform sampler2DArray tWC; uniform sampler2DArray tWN; uniform sampler2D tDetail; uniform float uDetail; uniform float uWind; uniform vec3 uAlb[${REAL_LAYER_N}];
varying vec4 vFx; varying vec3 vOP; varying vec3 vON; varying vec3 vWP;
${R_TABLES}`;
// style5 Y1: ground-shader helpers. smoothNoise = the detail texture's R channel with a smoothstep (C1) interpolation between texels (the iso-contours of a bilinear fetch are kinked polygons once the edge is crisp);
// brushDab = one random capsule "brush dab" per grid cell (signed +1 light / -1 dark, anti-aliased by the pixel footprint)
// (value noise has a square lattice: the pale / dirt patches came out as hard-cornered PLATES, review #9. The field is now read from mip level 1 (the finest octave is averaged away), domain-warped by a slow sine so no
// contour is a straight lattice line, and interpolated with a smoothstep between texels)
const GROUND_FNS = `float smoothNoise( vec2 uv ) { uv += 0.03 * sin( uv.yx * 62.0 + vec2( 1.3, 4.1 ) ); vec2 f = uv * 64.0, i = floor( f ), u = f - i; u = u * u * ( 3.0 - 2.0 * u ); return textureLod( tDetail, ( i + u + 0.5 ) / 64.0, 1.0 ).r; }
float hash21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vnoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash21( i ), hash21( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash21( i + vec2( 0.0, 1.0 ) ), hash21( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
float brushDab( vec2 w, float cell, float seed ) {
  vec2 q = w / cell, ci = floor( q ), f = fract( q ) - 0.5;
  float h1 = hash21( ci + seed ), h2 = hash21( ci + seed + 17.3 ), h3 = hash21( ci + seed + 41.9 );
  float a = h1 * 3.14159;
  vec2 dr = vec2( cos( a ), sin( a ) ), p = f - ( vec2( h2, h3 ) - 0.5 ) * 0.30;
  float d = length( vec2( max( abs( dot( p, dr ) ) - 0.19, 0.0 ), dot( p, vec2( -dr.y, dr.x ) ) ) ) - 0.075;
  float aa = max( length( fwidth( q ) ), 0.004 );
  return ( 1.0 - smoothstep( -aa, aa, d ) ) * ( hash21( ci + seed + 73.7 ) > 0.5 ? 1.0 : -1.0 );
}`;
// style2 V2 (Ultra-Fast parity): Ultra-Fast draws straight to the canvas, so the final-pass grade (saturation, S-curve, warm highlights, blue shadows) never touched it = grey-lilac plaster.
// The lite world materials (and the sky) now apply the SAME grade themselves; uGradeOn is 1 only while the frame is drawn without the post chain (set in the render wrapper).
const GRADE_ON = { value: 1 };
const GRADE_DECL = 'uniform float uGradeOn;';
const GRADE_GLSL = `
    if ( uGradeOn > 0.5 ) { vec3 gc = gl_FragColor.rgb; float gl0 = dot( gc, vec3( 0.299, 0.587, 0.114 ) );
      gc = mix( vec3( gl0 ), gc, 1.17 ); gc = mix( gc, gc * gc * ( 3.0 - 2.0 * gc ), 0.28 );
      gc += vec3( 0.016, 0.008, -0.010 ) * smoothstep( 0.55, 1.0, gl0 ); gc += vec3( -0.012, 0.004, 0.030 ) * ( 1.0 - smoothstep( 0.0, 0.5, gl0 ) );
      gl_FragColor.rgb = clamp( gc, 0.0, 1.0 ); }`;
const gradeLite = (sh, fs) => { sh.uniforms.uGradeOn = GRADE_ON; return fs.replace('#include <common>', '#include <common>\n' + GRADE_DECL).replace('#include <colorspace_fragment>', '#include <colorspace_fragment>' + GRADE_GLSL); };
const PEB_GLSL = `            float pk = ( 1.0 - 0.9 * grassP ) * ( 1.0 - smoothstep( 0.035, 0.1, max( fwidth( w.x ), fwidth( w.y ) ) ) );
            if ( pk > 0.02 ) {
              vec2 pc = w / 1.6, pci = floor( pc ), pf = fract( pc );
              if ( hash21( pci + 91.0 ) > 0.55 ) {
                vec2 ctr = 0.27 + 0.46 * vec2( hash21( pci + 5.1 ), hash21( pci + 9.7 ) );
                float hr = hash21( pci + 2.9 ), rad = ( 0.05 + 0.06 * hr * hr ) / 1.6, ap2 = max( fwidth( pc.x ), fwidth( pc.y ) ), pa = hash21( pci + 21.7 ) * 3.14159;
                mat2 pm = mat2( cos( pa ), -sin( pa ), sin( pa ), cos( pa ) );
                vec2 d = pm * ( pf - ctr ) * vec2( 0.78, 1.0 );
                float body = 1.0 - smoothstep( rad - ap2, rad + ap2, length( d ) );
                float shd = 1.0 - smoothstep( rad * 0.9 - ap2, rad * 1.3 + ap2, length( ( pf - ctr ) - vec2( 0.035, -0.03 ) * ( rad / 0.04 ) ) );
                float hl = 1.0 - smoothstep( 0.0, rad * 0.8, length( d - vec2( -0.3, 0.3 ) * rad ) );
                float tone = 0.68 + 0.5 * hash21( pci + 13.3 );
                diffuseColor.rgb *= 1.0 - pk * 0.26 * shd * ( 1.0 - body );
                diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.93, 0.9, 0.87 ) * tone * ( 1.0 + 0.22 * hl ), body * pk );
              }
            }
`; // style8 V1: the pebble scatter (Balanced / High only: Ultra-Fast gets the ripples + tone patches without it)
// kind: 'content' (tile content / slab / edge / decal: vertex colours + ids) | 'ground' (the sand plane, world-space texturing). cfg: { contact, lite, noSway }
function worldMat(kind, cfg = {}) {
  const lite = !!cfg.lite, TA = realTexArrays();
  const base = kind === 'ground' ? { color: RPAL.sand } : { color: 0xffffff, vertexColors: true, ...(cfg.alphaFx ? { transparent: true, depthWrite: false } : {}) }; // alphaFx (street decals): the vertex alpha lives in aFx.w, so decal edges fade out softly
  const m = lite ? new THREE.MeshLambertMaterial(base) : new THREE.MeshStandardMaterial({ ...base, roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tWC = { value: TA.color }; sh.uniforms.tWN = { value: TA.normal }; sh.uniforms.uAlb = { value: TA.alb }; sh.uniforms.tDetail = { value: detailTex() }; sh.uniforms.uDetail = DETAIL_ON; sh.uniforms.uWind = WIND;
    if (kind === 'ground') {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = ( modelMatrix * vec4( position, 1.0 ) ).xyz;');
      let fs = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2DArray tWC; uniform sampler2DArray tWN; uniform sampler2D tDetail; uniform float uDetail; uniform float uWind; uniform vec3 uAlb[' + REAL_LAYER_N + ']; varying vec3 vWP;\n' + GROUND_FNS);
      if (INK.on) fs = fs.replace('#include <color_fragment>', INK_GROUND); else
      fs = fs.replace('#include <color_fragment>', `#include <color_fragment>
        vec2 w = vWP.xz;
        // style2 V2: PAINTED COLOUR PATCHES 6-20 m (warm sand base, pale cream sand, rust packed dirt with a darker rim, dry-grass straw) from two soft low-frequency fetches of the detail
        // noise (no micro grain); the sand layer is ONE fetch (the old second rotated fetch is gone), the dirt layer is fetched only inside rust patches
        // style5 Y1 (review #2): the patch edges were wide airbrush smears (0.034 of noise = 2-7 m). The same two fields are now sampled with a SMOOTH (C1) interpolation and thresholded with a ONE-PIXEL anti-aliased
        // edge (a crisp painted shape), with a thin darker outline on the outer side of the rust patches (about 2 px, fades with distance); same cost (two fetches), no new texture
        vec2 uv1 = w * 0.0063, uv2 = w * 0.0049 + vec2( 0.37, 0.71 );
        float n1 = smoothNoise( uv1 ), n2 = smoothNoise( uv2 );
        float aw1 = max( fwidth( n1 ) * 0.9, 0.0010 ), aw2 = max( fwidth( n2 ) * 0.9, 0.0010 );
        float dirt = smoothstep( 0.615 - aw1, 0.615 + aw1, n1 );
        float rimD = ( 1.0 - smoothstep( 0.0, max( fwidth( n1 ) * 2.4, 0.0016 ), 0.615 - n1 ) ) * ( 1.0 - dirt );
        float pale = smoothstep( 0.5725 - aw2, 0.5725 + aw2, n2 ) * ( 1.0 - dirt );
        float grassP = ( 1.0 - smoothstep( 0.36 - aw2, 0.36 + aw2, n2 ) ) * ( 1.0 - dirt ) * ( 1.0 - pale );
        float nearK = 1.0 - smoothstep( 24.0, 85.0, length( vWP - cameraPosition ) );
        vec3 cc = texture( tWC, vec3( w * ${(1 / MTAB[1][1]).toFixed(4)}, 0.0 ) ).rgb / uAlb[0];
        ${lite ? '' : `if ( dirt > 0.01 ) cc = mix( cc, texture( tWC, vec3( w * ${(1 / MTAB[2][1]).toFixed(4)} + 0.37, 1.0 ) ).rgb / uAlb[1], dirt );`}
        diffuseColor.rgb *= cc * ${WALB.toFixed(2)};
        {
          vec3 pt = mix( mix( mix( vec3( 1.0 ), vec3( 1.10, 1.18, 1.40 ), pale ), vec3( 0.56, 0.93, 0.60 ), grassP ), vec3( 0.74, 0.52, 0.47 ), dirt );
          pt = max( vec3( 0.08 ), vec3( 1.0 ) + ( pt - 1.0 ) * ( 1.0 + 0.3 * nearK ) );
          diffuseColor.rgb *= pt * ( 1.0 - 0.22 * rimD * ( 0.4 + 0.6 * nearK ) );
        }
        { // style5 Y1 (review #2): a painted BRUSH layer (1.6 m and 2.5 m cells, one capsule dab each, +-7 % light / dark, crisp anti-aliased edges, fades out beyond ~70 m): the flat colour between the decals reads as hand-painted strokes
          float bk = 1.0 - smoothstep( 26.0, 70.0, length( vWP - cameraPosition ) );
          if ( bk > 0.01 ) diffuseColor.rgb *= 1.0 + ( 0.10 - 0.05 * ( 1.0 - dirt ) * ( 1.0 - grassP ) ) * bk * ( brushDab( w, 1.6, 0.0 ) + 0.8 * brushDab( w + vec2( 11.3, 4.7 ), 2.5, 5.0 ) ); // style7 W1: +-10 % (was 7.5)
        }
        { // style7 W1 (review #1, flat rust / sand): a CRISP painted layer at 1-2 m. Rust dirt = cracked clay PLATES (brick-bonded 1.5 x 0.9 m, a per-plate tone, a lighter plate centre, a thin dark crack that
          // anti-aliases by the pixel footprint and fades out when a pixel is wider than ~4 cm); sand next to the dirt = broken wind-ripple lines (dark crest + light lee, dashes ~2.6 m). No texture fetch, ~35 ALU, branch-skipped elsewhere.
          vec2 fw = fwidth( w ); float aa = max( fw.x, fw.y );
          float tk = 1.0 - smoothstep( 0.035, 0.11, aa );
          if ( tk > 0.01 ) {
            if ( dirt > 0.02 ) {
              vec2 q = vec2( w.x * 0.9239 - w.y * 0.3827, w.x * 0.3827 + w.y * 0.9239 );
              q += 0.10 * sin( q.yx * 2.1 + vec2( 0.7, 2.3 ) );
              vec2 qq = q / vec2( 1.5, 0.9 ); float row = floor( qq.y ); qq.x += 0.5 * mod( row, 2.0 ) + 0.37 * hash21( vec2( row, 3.0 ) );
              vec2 ci = floor( qq ), fq = fract( qq );
              float e = min( min( fq.x, 1.0 - fq.x ) * 1.5, min( fq.y, 1.0 - fq.y ) * 0.9 );
              float hh = hash21( ci + 7.0 );
              float crack = 1.0 - smoothstep( 0.012, 0.028 + 1.6 * aa, e );
              diffuseColor.rgb *= 1.0 + dirt * tk * ( ( hh - 0.5 ) * 0.22 - 0.36 * crack + 0.08 * smoothstep( 0.02, 0.2, e ) - 0.04 );
            }
          }
        }
        { // style8 V1 (review #1, flat sand / path fields): SAND = crisp painted layers, no texture fetch. (a) tone patches 2-4 m (sun-bleached / damp) with a one-pixel edge, (b) wind ripples inside dune zones
          // (a dark crest + a pale lee, tapered dashes) faded by the fwidth of the ripple PHASE (so they stay legible at grazing angles out to ~25 m), (c) a scatter of pebbles (stone, offset shadow, highlight) within a few metres.
          float sk = ( 1.0 - dirt ) * ( 1.0 - 0.85 * grassP );
          float dcam = length( vWP - cameraPosition );
          if ( dcam < 60.0 ) {
            float dk = 1.0 - smoothstep( 30.0, 60.0, dcam );
            if ( sk > 0.03 ) {
              float tp = vnoise( w / 3.7 + 11.0 ), tw = max( fwidth( tp ) * 1.1, 0.002 );
              float bleach = smoothstep( 0.60 - tw, 0.60 + tw, tp ), damp = 1.0 - smoothstep( 0.27 - tw, 0.27 + tw, tp );
              diffuseColor.rgb *= 1.0 + sk * dk * ( bleach * vec3( 0.075, 0.06, 0.03 ) - damp * vec3( 0.085, 0.09, 0.075 ) );
              float zone = smoothstep( 0.32 - tw, 0.32 + tw, tp ) * ( 1.0 - 0.7 * bleach ); // ripples everywhere except the damp / bleached patches (one value-noise less than the separate dune-zone field)
              if ( zone > 0.01 ) {
                float ang = 0.55 + 1.5 * n2, ca = cos( ang ), sa = sin( ang );
                float al = dot( w, vec2( -sa, ca ) ), pd = dot( w, vec2( ca, sa ) );
                float cell = al / 1.5, cid = floor( cell );
                float ph = ( pd + 0.22 * sin( al * 0.3 + 0.5 * sin( pd * 0.17 ) ) ) / 0.55 + 0.55 * hash21( vec2( cid, 7.3 ) );
                float ap = max( fwidth( ph ), 0.0001 ), rk = 1.0 - smoothstep( 0.25, 0.6, ap );
                if ( rk > 0.01 ) {
                  float v = fract( ph ), dd = abs( fract( ph + 0.5 ) - 0.5 );
                  float amp = step( 0.46, hash21( vec2( floor( ph + 0.5 ), cid ) + 31.0 ) ) * smoothstep( 0.04, 0.5, sin( 3.14159 * fract( cell ) ) );
                  float crest = 1.0 - smoothstep( 0.035, 0.065 + ap, dd ), lee = smoothstep( 0.07, 0.11 + ap, v ) * ( 1.0 - smoothstep( 0.30, 0.40 + ap, v ) );
                  diffuseColor.rgb *= 1.0 + sk * zone * rk * dk * amp * ( -0.18 * crest + 0.07 * lee );
                }
              }
            }
${lite ? '' : PEB_GLSL}
          }
        }
        {
          float rr = clamp( length( w ) / 150.0, 0.0, 1.3 );
          float dune = 0.5 * sin( w.x * 0.045 + sin( w.y * 0.021 ) * 2.0 ) + 0.5 * sin( w.y * 0.037 - w.x * 0.012 + 1.7 );
          vec3 tint = mix( vec3( 1.03, 1.0, 0.97 ), vec3( 1.0, 0.93, 0.86 ), smoothstep( 0.25, 1.1, rr ) );
          tint *= 1.0 + dune * 0.07;
          diffuseColor.rgb *= tint;
          // style5 Y1: the cloud shadows were sampled with the plain bilinear fetch: straight-edged, hard-cornered pale PLATES (the "rectangular plates" under rocks / cacti of review #9); the smooth (C1) sample gives round soft clouds
          if ( uDetail > 0.5 ) { float cs = smoothstep( 0.52, 0.76, smoothNoise( w * 0.0072 + vec2( uWind * 0.0105, uWind * 0.0048 ) ) ); diffuseColor.rgb *= 1.0 - 0.13 * cs; }
        }`);
      if (!lite && !INK.on) {
        fs = fs.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.93 - 0.14 * dirt;');
      }
      if (lite) fs = gradeLite(sh, fs);
      sh.fragmentShader = fs;
      return;
    }
    let vs = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFx; uniform float uWind; varying vec4 vFx; varying vec3 vOP; varying vec3 vON; varying vec3 vWP;');
    vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFx = aFx; vOP = position; vON = normal; vWP = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\n' + (cfg.noSway ? '' : SWAY_GLSL));
    sh.vertexShader = vs;
    let fs = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + R_COMMON);
    fs = fs.replace('#include <color_fragment>', `#include <color_fragment>
      int mid = int( vFx.y * 255.0 + 0.5 );
      float lay = R_LAY[ mid ];
      vec3 aN = abs( vON );
      float wTop = smoothstep( 0.5, 0.85, aN.y );
      bool sideX = aN.x > aN.z;
      float rep = 1.0 / R_MET[ mid ];
      vec3 dpx = dFdx( vOP ), dpy = dFdy( vOP );
      vec2 uvT = vOP.xz * rep, uvS = ( sideX ? vOP.zy : vOP.xy ) * rep;
      vec2 dxT = dpx.xz * rep, dyT = dpy.xz * rep, dxS = ( sideX ? dpx.zy : dpx.xy ) * rep, dyS = ( sideX ? dpy.zy : dpy.xy ) * rep;
      float bl = 0.5;
      vec3 albI = lay > -0.5 ? ${WALB.toFixed(2)} / uAlb[ int( lay + 0.5 ) ] : vec3( 1.0 );
      ${lite ? `if ( lay > -0.5 ) { bool tp = aN.y > max( aN.x, aN.z ); diffuseColor.rgb *= textureGrad( tWC, vec3( tp ? uvT : uvS, lay ), tp ? dxT : dxS, tp ? dyT : dyS ).rgb * albI; }` :
      `if ( lay > -0.5 ) { // style2 V2: one fetch on flat faces (top OR side); both only inside the narrow bevel band (about half the texture fetches of the old code, same picture)
        vec3 cc;
        if ( wTop > 0.999 ) cc = textureGrad( tWC, vec3( uvT, lay ), dxT, dyT ).rgb;
        else if ( wTop < 0.001 ) cc = textureGrad( tWC, vec3( uvS, lay ), dxS, dyS ).rgb;
        else cc = mix( textureGrad( tWC, vec3( uvS, lay ), dxS, dyS ).rgb, textureGrad( tWC, vec3( uvT, lay ), dxT, dyT ).rgb, wTop );
        diffuseColor.rgb *= cc * albI;
      }
      { float pw = 0.5 + 0.5 * sin( vOP.x * 0.31 + sin( vOP.z * 0.23 + vOP.y * 0.4 ) * 1.7 ); diffuseColor.rgb *= 0.955 + 0.09 * pw; }`}
      {
        float topF = smoothstep( 0.55, 0.85, aN.y );
        ${cfg.contact ? 'float gc = 1.0 - smoothstep( 0.0, 1.1, vOP.y ); diffuseColor.rgb *= 1.0 - 0.28 * gc * ( 1.0 - topF ); diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.07, 1.0, 0.88 ), ( 1.0 - smoothstep( 0.0, 2.2, vOP.y ) ) * ( 1.0 - topF ) * 0.5 );' : ''}
        if ( uDetail > 0.5 ) { float cs = smoothstep( 0.52, 0.76, texture2D( tDetail, vWP.xz * 0.0072 + vec2( uWind * 0.0105, uWind * 0.0048 ) ).r ); diffuseColor.rgb *= 1.0 - 0.10 * cs * ( 0.35 + 0.65 * topF ); }
        diffuseColor.rgb *= vFx.z;
        ${cfg.alphaFx ? 'diffuseColor.a *= vFx.w;' : ''}
      }`);
    if (!lite) {
      fs = fs.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( R_ROU[ mid ] + ( bl - 0.5 ) * 0.12, 0.03, 1.0 );');
      fs = fs.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = R_MTL[ mid ];');
      fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if ( lay > -0.5 && R_NS[ mid ] > 0.001 ) { // style2 V2: the painted normals fade out at grazing view angles and with distance (roof-tile moire), and only the needed fetch runs
          float nsK = R_NS[ mid ] * smoothstep( 0.06, 0.32, abs( dot( normalize( vViewPosition ), normal ) ) ) * ( 1.0 - smoothstep( 24.0, 60.0, length( vViewPosition ) ) );
          if ( nsK > 0.01 ) {
            vec3 pT = vec3( 0.0 ), pS = vec3( 0.0 );
            if ( wTop > 0.001 ) { vec3 nT = textureGrad( tWN, vec3( uvT, lay ), dxT, dyT ).xyz * 2.0 - 1.0; pT = vec3( nT.x, 0.0, nT.y ); }
            if ( wTop < 0.999 ) { vec3 nS = textureGrad( tWN, vec3( uvS, lay ), dxS, dyS ).xyz * 2.0 - 1.0; pS = sideX ? vec3( 0.0, nS.y, nS.x ) : vec3( nS.x, nS.y, 0.0 ); }
            vec3 nO = normalize( normalize( vON ) + mix( pS, pT, wTop ) * nsK );
            normal = normalize( ( viewMatrix * vec4( nO, 0.0 ) ).xyz );
          }
        }`);
    }
    if (lite) fs = gradeLite(sh, fs);
    sh.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => 'rw-' + kind + (lite ? 'L' : 'S') + (cfg.contact ? 'c' : '') + (cfg.noSway ? 'n' : '') + (cfg.alphaFx ? 'a' : '');
  return m;
}
// foliage cards: atlas alpha cut-out, vertex tints, baked soft normals (radial from the cluster centre) used on BOTH faces, GPU wind (aFx)
function worldLeafMat(lite) {
  const base = { map: foliageAtlas(), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide };
  if (lite && QUALITY.canvasAA) base.alphaToCoverage = true; // style2 V2: Ultra-Fast has an MSAA canvas, so the leaf-card edge is anti-aliased by coverage instead of a hard cut-out (no blocky leaf cards)
  const m = lite ? new THREE.MeshLambertMaterial(base) : new THREE.MeshStandardMaterial({ ...base, roughness: 0.82, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFx; uniform float uWind;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY_GLSL + '\nif ( aFx.y > 0.5 ) transformed.y *= 1.0 - smoothstep( 16.0, 30.0, distance( ( modelMatrix * vec4( position, 1.0 ) ).xyz, cameraPosition ) );'); // style5 Y1: ground tufts (aFx.y = 1) only grow out of the ground within ~16-30 m of the camera (beyond, their tops collapse onto the base: no pixels, no popping)
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * ( gl_FrontFacing ? 0.26 : 0.44 );'); // style4 X2: a bright emissive floor, brighter on the back faces (backlit leaves glow, never near-black)
    if (lite) sh.fragmentShader = gradeLite(sh, sh.fragmentShader);
  };
  if (INK.on) m.defines = { ...(m.defines || {}), INK_LEAF: 1 };
  m.customProgramCacheKey = () => 'rleaf' + (lite ? 'L' : 'S') + (base.alphaToCoverage ? 'a' : '');
  return m;
}
const WORLDS = new Set(); // every built world (the tier hook swaps lite / standard materials)
let _tierLite = null;
function tierWorld(fast) { _tierLite = fast; for (const w of WORLDS) if (w.setLite) w.setLite(fast); }

// ------------------------------------------------------------------ toon helpers
function makeGradient() {
  // r4 (visuals4b): soft painterly light ramp instead of the hard 3-step cel ramp: 64 texels, linear filtered, smoothstep from a cool-ish shade floor to full light,
  // with a faint 6-band posterise mixed in so curved surfaces (cacti, heroes, barrels) keep a hint of toy-like banding without a hard terminator
  const N = 64, data = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const d = (i / (N - 1)) * 2 - 1, u = Math.max(0, Math.min(1, (d + 0.68) / 1.2)), s = u * u * (3 - 2 * u);
    const v = 0.36 + 0.64 * s, q = 0.36 + 0.64 * (Math.round(s * 6) / 6);
    data[i] = Math.round(255 * (v * 0.78 + q * 0.22));
  }
  const t = new THREE.DataTexture(data, N, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}
const GRADIENT = makeGradient();

export function toon(params = {}) {
  return new THREE.MeshToonMaterial({ gradientMap: GRADIENT, ...params });
}

function toonFrom(mat) {
  const m = toon({
    map: mat.map || null, color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
    transparent: mat.transparent, alphaTest: mat.alphaTest || 0, side: mat.side,
  });
  m.name = mat.name;
  return m;
}

// Player-colour Fresnel rim injected into a toon material.
function addRim(m, color, strength = 0.42) {
  m.userData.rimColor = { value: new THREE.Color(color) };
  m.userData.rimStrength = { value: strength };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rimColor = m.userData.rimColor;
    sh.uniforms.rimStrength = m.userData.rimStrength;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimColor;\nuniform float rimStrength;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rimF = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += rimColor * pow(rimF, 3.4) * rimStrength;`);
  };
  m.customProgramCacheKey = () => 'rim-v1';
  return m;
}

// Shared wind clock (advanced in world.update) + vertex-shader sway for grass and trees.
const WIND = { value: 0 };
const FXQ = { value: 1 }; // visuals4b: 0 Ultra-Fast / 1 Balanced / 2 High, refreshed every world.update (gates the High-only bump)
function addWind(mat, amp) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 ip = instanceMatrix[3].xyz;
        #else
          vec3 ip = vec3(0.0);
        #endif
        float wk = max(position.y, 0.0) * ${amp.toFixed(4)};
        transformed.x += sin(uWind*1.6 + ip.x*0.35 + ip.z*0.21) * wk;
        transformed.z += cos(uWind*1.3 + ip.z*0.31) * wk * 0.6;`);
  };
  mat.customProgramCacheKey = () => 'wind' + amp;
  return mat;
}

// Inverted-hull outline (chests + cake only).
function addOutline(mesh, thickness = 0.035) {
  const m = new THREE.MeshBasicMaterial({ color: 0x1d1033, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>\n transformed += normalize(normal) * ${thickness.toFixed(4)};`);
  };
  m.customProgramCacheKey = () => 'outline' + thickness;
  const o = new THREE.Mesh(mesh.geometry, m);
  o.raycast = () => {};
  o.castShadow = false;
  mesh.add(o);
  return o;
}

// ------------------------------------------------------------------ canvas textures
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
}
function speckle(base, dots, n) {
  return (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      g.fillStyle = dots[i % dots.length];
      const s = 1 + Math.random() * 3;
      g.fillRect(Math.random() * w, Math.random() * h, s, s * (1 + Math.random() * 2));
    }
  };
}
const TEX = {};
function textures() {
  if (TEX.detail) return TEX;
  // neutral 128px speckle: multiplies the terrain's vertex colours to give grass/sand grain
  TEX.detail = canvasTex(128, 128, speckle('#f4f4f0', ['#d9dccf', '#ffffff', '#c9cdbf', '#e8eadf'], 700), 48);
  TEX.water = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#2bb3d9'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3;
    for (let i = 0; i < 18; i++) {
      const x = Math.random() * w, y = Math.random() * h;
      g.beginPath(); g.arc(x, y, 10 + Math.random() * 14, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    }
  }, 60);
  TEX.planks = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = `rgba(120,80,40,${0.05 + Math.random() * 0.08})`; g.fillRect(0, i * 32, w, 32);
      g.fillStyle = 'rgba(80,50,20,.35)'; g.fillRect(0, i * 32, w, 3);
      g.fillStyle = 'rgba(80,50,20,.25)'; g.fillRect(Math.random() * w, i * 32, 3, 32);
    }
  });
  TEX.planks.wrapS = TEX.planks.wrapT = THREE.RepeatWrapping;
  TEX.wood = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#c98a4b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? '#b97a3d' : '#d89a58'; g.fillRect(0, i * 32 + 2, w, 28);
      g.fillStyle = '#7a4a22'; g.fillRect(0, i * 32, w, 3);
      for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(90,50,20,.25)'; g.fillRect(Math.random() * w, i * 32 + 6 + Math.random() * 20, 18 + Math.random() * 30, 2); }
    }
    g.fillStyle = '#7a4a22'; g.fillRect(w / 2 - 2, 0, 4, h);
  });
  TEX.shingles = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#e8506f'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      g.fillStyle = (r + c) % 3 === 0 ? '#ff6f8c' : '#d9405f';
      g.beginPath(); g.arc(c * 16 + (r % 2) * 8, r * 16 + 16, 8, Math.PI, 0); g.fill();
    }
  });
  TEX.shingles.wrapS = TEX.shingles.wrapT = THREE.RepeatWrapping;
  TEX.frosting = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#ffb3cf'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, 14);
    for (let x = 0; x < w; x += 16) { const d = 10 + Math.random() * 22; g.beginPath(); g.ellipse(x + 8, 12, 7, d, 0, 0, Math.PI * 2); g.fill(); }
    const cols = ['#ff4f81', '#3fa9f5', '#ffc533', '#52d273', '#a66cff'];
    for (let i = 0; i < 60; i++) { g.fillStyle = cols[i % 5]; g.fillRect(Math.random() * w, 30 + Math.random() * 30, 6, 2); }
  });
  TEX.pad = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ffc533'; g.beginPath(); g.arc(128, 128, 128, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ff4f81'; g.beginPath(); g.arc(128, 128, 110, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(128, 40); g.lineTo(196, 120); g.lineTo(152, 120); g.lineTo(152, 200); g.lineTo(104, 200); g.lineTo(104, 120); g.lineTo(60, 120); g.closePath(); g.fill();
    const bc = ['#3fa9f5', '#52d273', '#ffc533'];
    [[60, 190], [196, 190], [128, 228]].forEach(([x, y], i) => { g.fillStyle = bc[i]; g.beginPath(); g.ellipse(x, y - 14, 11, 14, 0, 0, Math.PI * 2); g.fill(); });
  });
  TEX.glow = canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,230,140,1)'); gr.addColorStop(0.35, 'rgba(255,200,60,.55)'); gr.addColorStop(1, 'rgba(255,180,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  });
  TEX.flame = canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 36, 0, 32, 36, 30);
    gr.addColorStop(0, 'rgba(255,255,220,1)'); gr.addColorStop(0.4, 'rgba(255,170,40,.9)'); gr.addColorStop(1, 'rgba(255,80,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  return TEX;
}

// ------------------------------------------------------------------ renderer
// Graphics: the PICKED name is 'auto' (default) | 'fast' (Ultra-Fast) | 'balanced' | 'high' (getQuality / setQuality). QUALITY.mode is the EFFECTIVE tier ('fast' | 'balanced' | 'high')
// chosen by the adaptive governor below (V.perf), together with a render scale and bloom / shadows switches. Other code only ever reads QUALITY.mode.
//  Ultra-Fast: no shadow map, blob shadows, direct rendering (MSAA canvas), pixel ratio 0.75.
//  Balanced:   1536 shadow map refreshed every 2nd frame, cheap post chain (RenderPass -> dual-filter bloom -> final pass: tone map + grade + FXAA). No MSAA on the HDR target.
//  High:       4096 shadow over a wider area, GTAO at half resolution, same post chain with a stronger bloom.
const QUALITY = { mode: 'balanced', pick: 'auto', scale: 1, bloomOn: true, shadowOn: true, lite: false, pr: 1, prT: 1, prWait: 0, bk: 1, bkT: 1, si: 1, siT: 1, canvasAA: false, renderer: null, sun: null, extras: [], noAO: [], scene: null, camera: null, frame: 0 };
const TIER = {
  fast: { ratio: 0.75, map: 1024, half: 32, fwd: 0, radius: 1, bias: -0.0006, nbias: 0.04, every: 1 },
  balanced: { ratio: 1, map: 1216, half: 24, fwd: 14, /* style8 V3: was 1408 / 28 (same ~4 cm texel): the cast shadows already fade out between 24 and 38 m from the camera, so a 56 m box wasted a third of the refresh frame; probe: refresh frame -0.6..-0.7 ms */ radius: 4.0 /* style7 W3: was 2.4 (review #4: hard-edged shadows); probe: 4.0 vs 2.4 = +0.0..0.2 ms, edge about 1.7x softer, no banding with the 6-tap disk */, bias: -0.00028, nbias: 0.05, every: 2 }, // style2 V2: 1536 / 32 -> 1408 / 28 (same 4 cm texel, ~25% fewer shadow casters and texels per refresh)
  high: { ratio: 1, map: 4096, half: 56, fwd: 26, radius: 5.0, bias: -0.00014, nbias: 0.045, every: 1 },
};
// gfxC: post chain (RenderPass -> [GTAO in High] -> bloom -> final pass). Loaded lazily, never touched when Ultra-Fast renders straight to an MSAA canvas.
// style5 Y2: Balanced is GPU-bound in dense views (timer queries: 19-24 ms at eye level in a house street; the fragment cost scales with the pixel count). The scene is therefore drawn into the lower-left DYN.s x DYN.s part of the
// (fixed size) HDR target and the final pass upsamples that part (no render target is ever re-allocated, so the scale can ramp smoothly): DYN.s follows the measured GPU time (timer queries, ~1 per frame) with a slow ramp,
// only while the 93rd percentile of the GPU time per frame is over DYN.hi (17 ms), 1 down to 0.85 (a ramp of ~9 % of the size per second), and back up slowly when it sits under 15 ms. (Tuned after the e2e: with 16 ms / 0.78 it sat at the floor most of a dense match and the picture was visibly softer for no measurable fps gain.) Without the timer-query extension nothing changes. Balanced only (High / Ultra-Fast are untouched).
// style7 W3: SHADOW-PASS TRIANGLE LOD. The merged tile content meshes are 60 % sub-100 cm2 triangles (bevels, bricks, small trim: area histogram of the 57 tiles = 660 k tris, 59 % below 0.01 m2 which hold 1 % of the surface),
// and the Balanced shadow refresh (every 2nd frame) draws ~100 k of them per refresh (+4 ms GPU on the iGPU, the frame that misses vsync). shadowLod() re-orders each tile's index buffer ONCE (stable partition: triangles with
// area >= SHL.thr first, the small ones after; the main pass draws all of them, only the order changes) and the shadow pass draws only the big prefix (onBeforeShadow sets the draw range, onAfterShadow restores it).
export const __perfTest = { get shadowLod() { return shadowLod; }, get SHL() { return SHL; }, get shBefore() { return shBefore; }, get shAfter() { return shAfter; }, get QUALITY() { return QUALITY; }, get DYN() { return DYN; }, get POST() { return POST; }, dynSample: (ms) => dynSample(ms) }; // style7 W3: y2PerfTest drives the shadow-pass triangle LOD directly
const SHL = { on: true, thr: 0.01, edges: [0.3, 0.1, 0.05, 0.03, 0.02, 0.01], minTris: 3000, tris: 0, kept: 0, tiles: 0, ms: 0 };
function shBefore(r, o, c, sc, g) { if (SHL.on) g.setDrawRange(0, o.userData.shC[SHL.k]); }
function shAfter(r, o, c, sc, g) { g.setDrawRange(0, Infinity); }
// (style7 W3 tried a MAIN-PASS triangle LOD for far tiles on the same sorted index buffer: no visible difference (1-2 % of pixels changed, mean abs 1-2.6 / 255) but also no measurable GPU gain in the A/B probe (house 14.11 -> 14.06 ms, town 7.64 -> 8.03, street 11.14 -> 11.09), so it was removed again)
SHL.k = SHL.edges.indexOf(SHL.thr);
function shadowLod(m) {
  try {
    const g = m.geometry, ix = g && g.index, pos = g && g.attributes && g.attributes.position;
    const nv = pos ? pos.count : 0, n = ix ? (ix.count / 3) | 0 : (nv / 3) | 0;
    if (!pos || n < SHL.minTris || m.userData.shC !== undefined) return;
    const t0 = performance.now(), I = ix ? ix.array : null, P = pos.array, E = SHL.edges, ne = E.length, bk = new Uint8Array(n), cnt = new Int32Array(ne + 1);
    for (let i = 0, j = 0; i < n; i++, j += 3) { // bucket 0 = biggest (area >= E[0]) ... bucket ne = smaller than E[ne - 1]
      const a = (I ? I[j] : j) * 3, b = (I ? I[j + 1] : j + 1) * 3, c = (I ? I[j + 2] : j + 2) * 3;
      const ax = P[b] - P[a], ay = P[b + 1] - P[a + 1], az = P[b + 2] - P[a + 2], bx = P[c] - P[a], by = P[c + 1] - P[a + 1], bz = P[c + 2] - P[a + 2];
      const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, a2 = 0.25 * (cx * cx + cy * cy + cz * cz); // area^2
      let k = 0; while (k < ne && a2 < E[k] * E[k]) k++;
      bk[i] = k; cnt[k]++;
    }
    const cum = new Int32Array(ne), start = new Int32Array(ne + 1); let acc = 0;
    for (let k = 0; k <= ne; k++) { start[k] = acc; acc += cnt[k]; if (k < ne) cum[k] = acc * 3; } // cum[k] = vertices drawn when only triangles with area >= E[k] are kept
    if (cum[SHL.k] > 0.9 * n * 3 || cum[SHL.k] < 0.05 * n * 3) return; // nothing to gain (or a mesh made only of detail: keep it whole)
    const pos2 = start.slice();
    if (I) { const out = new I.constructor(I.length); for (let i = 0, j = 0; i < n; i++, j += 3) { const d = pos2[bk[i]]++ * 3; out[d] = I[j]; out[d + 1] = I[j + 1]; out[d + 2] = I[j + 2]; } I.set(out); ix.needsUpdate = true; }
    else for (const name in g.attributes) { // non-indexed (the baked tile meshes): permute every attribute by whole triangles (stable counting sort, biggest first)
      const at = g.attributes[name], A = at.array, k3 = at.itemSize * 3, out = new A.constructor(A.length), p2 = start.slice();
      for (let i = 0, j = 0; i < n; i++, j += k3) { const d = p2[bk[i]]++ * k3; for (let e = 0; e < k3; e++) out[d + e] = A[j + e]; }
      A.set(out); at.needsUpdate = true;
    }
    m.userData.shC = cum; m.onBeforeShadow = shBefore; m.onAfterShadow = shAfter;
    SHL.tris += n; SHL.kept += cum[SHL.k] / 3; SHL.tiles++; SHL.ms += performance.now() - t0;
  } catch (e) { /* the full mesh keeps casting */ }
}
const DYN = { on: true, s: 1, min: 0.85, hi: 15.8, lo: 14.0, p: 0.95, q: 0, n: 0 }; // style7 W3: was min 0.85 / hi 17 / lo 15 / p 0.93 (a 93rd-percentile target of 17 ms leaves 7 % of the frames over the 16.7 ms vsync step = p95 33 ms). Now the 95th percentile of the GPU ms is held at 15.8 (the compositor needs ~1 ms) and the floor stays 0.85 (floor 0.70 / 0.78 trials sat on the floor in dense town views, the GPU p95 stayed ~20 ms and vsync was still missed: the picture went softer for no measured fps gain; the remaining GPU cost is not resolution)
function dynApply() {
  const c = POST.composer, fin = POST.fin; if (!c || !fin || !c.renderTarget1) return;
  const W = c.renderTarget1.width, H = c.renderTarget1.height, s = QUALITY.mode === 'balanced' && POST.on ? DYN.s : 1;
  const vw = Math.max(2, Math.round(W * s)), vh = Math.max(2, Math.round(H * s));
  c.renderTarget1.viewport.set(0, 0, vw, vh); c.renderTarget2.viewport.set(0, 0, vw, vh);
  const sx = vw / W, sy = vh / H, px = 1 / W, py = 1 / H;
  fin.uniforms.uSub.value.set(sx, sy); fin.uniforms.uPx.value.set(px / sx, py / sy); fin.uniforms.uLo.value.set(0.5 * px, 0.5 * py); fin.uniforms.uHi.value.set(sx - 0.5 * px, sy - 0.5 * py);
  if (POST.bloom) POST.bloom.mDown0.uniforms.uSub.value.set(sx, sy);
}
function dynSample(ms) {
  if (!DYN.on || QUALITY.mode !== 'balanced' || !POST.on || !POST.ready || QUALITY.force || QUALITY.compiling || !(ms < 45)) return; // (hitches: shader links / tile bakes are not a slow GPU)
  if (DYN.n === 0) DYN.q = ms; else DYN.q += 0.12 * (ms > DYN.q ? DYN.p : DYN.p - 1); // running 93rd percentile of the GPU ms per frame: the metric that decides whether 60 fps holds
  DYN.n++;
  if (DYN.n < 120) return;
  let s = DYN.s;
  if (DYN.q > DYN.hi && s > DYN.min) s = Math.max(DYN.min, s - 0.0015 * Math.min(4, 1 + (DYN.q - DYN.hi) * 0.5)); // down: 0.15 % of the size per frame (~9 % per second), faster when far over
  else if (DYN.q < DYN.lo && s < 1) s = Math.min(1, s + 0.0006);                                                  // up: 0.06 % per frame, only while the percentile sits well under the limit
  if (s === DYN.s) return;
  DYN.q *= 0.35 + 0.65 * (s / DYN.s) * (s / DYN.s); DYN.s = s; dynApply(); // (about 35 % of the frame is fixed cost: shadow map, post; the rest scales with the pixels)
}
const POST = { on: false, ready: false, loading: false, promise: null, busy: false, composer: null, rp: null, bloom: null, fin: null, ao: null, aoLoading: false };

// ---- quality governor (r5). Explicit picks (Ultra-Fast / Balanced / High) are FIXED: no governor, render scale 100%, nothing is ever switched while playing.
// 'Auto' (the default) works in two phases:
//  1) BENCHMARK in the first seconds of the lobby (after the loading screen): starts at Balanced and measures ~2.7 s per level; over budget -> one level down (two when far over), lots of headroom -> a trial of High.
//  2) HOLD: afterwards the level changes only after > 4 s of sustained over-budget windows, at most once per 30 s, never during the countdown nor within 3 s of firing / taking damage (it waits).
//     Features (bloom + particles, then shadows, then the Ultra-Fast feature set) are dropped BEFORE resolution; resolution goes 1 -> 0.85 and only below 0.85 when fps < 30 for 6 s.
//     Climbing back up is only tried in the lobby (calm for 8 s); a climb that fails is never repeated this session.
// Every change is applied smoothly (transTick): bloom and shadow strength fade over 1 s, the render scale moves in 0.05 steps 0.5 s apart (1 -> 0.85 takes 1.5 s).
const GOV_NAMES = { fast: 'Ultra-Fast', balanced: 'Balanced', high: 'High' };
const LAD = [ // Auto ladder, best first. nb = no bloom, ns = no shadows, np = fewer particles
  { t: 'high', s: 1 },
  { t: 'balanced', s: 1 },
  { t: 'balanced', s: 1, nb: 1, np: 1 },
  { t: 'balanced', s: 1, nb: 1, ns: 1, np: 1 },
  { t: 'fast', s: 1, nb: 1, ns: 1, np: 1 },
  { t: 'fast', s: 0.85, nb: 1, ns: 1, np: 1 },
  { t: 'fast', s: 0.7, nb: 1, ns: 1, np: 1, em: 1 },  // emergency levels: only after fps < 30 for 6 s
  { t: 'fast', s: 0.55, nb: 1, ns: 1, np: 1, em: 1 },
];
const LAD_SOFT = 5; // last level reachable without the emergency rule
const F_COUNTDOWN = 1, F_LOBBY = 2, F_COMBAT = 4; // flags game.js passes to V.perf.tick(dtMs, flags)
const GOV = {
  mode: 'bench', idx: 1, minIdx: 0, hiBan: false,
  DOWN: 18.5, UP: 11, HOLD: 17.8, COST_UP: 6, HI: 9, COST_HI: 4.5, HI_COST: 10, WIN_B: 1000, WIN_H: 1000, SUSTAIN: 5000, EMERG: 33.3, EMERG_MS: 6000, GAP: 30000, QUIET: 3000, UP_MS: 9000,
  clock: 0, lastChange: -1e9, combatAt: -1e9, flags: 0, bad: 0, vbad: 0, good: 0, pending: false, upAt: -1e9, upTo: -1,
  accT: 0, accN: 0, busyT: 0, busyN: 0, gpuT: 0, gpuN: 0, gpuLast: 0, buf: new Float32Array(400), big: 0, load: false, skipRun: 0, skips: 0,
  bench: null, benchDone: false, benchIdx: -1, steps: 0, settle: 1, lastAvg: 0, lastCost: null, log: [],
};
const SLOW = { n: -1, maxId: -1, log: [] }; // slow render() calls (see the renderer.render wrapper); exposed as window.__abrSlow
try { window.__abrSlow = SLOW.log; } catch (e) { /* no window (node harness) */ }
function govSet() {
  if (GOV.mode === 'fixed') { QUALITY.mode = QUALITY.pick; QUALITY.scale = 1; QUALITY.bloomOn = true; QUALITY.shadowOn = true; QUALITY.lite = false; return; }
  const lv = LAD[GOV.idx];
  QUALITY.mode = lv.t; QUALITY.scale = lv.s; QUALITY.bloomOn = !lv.nb; QUALITY.shadowOn = !lv.ns; QUALITY.lite = !!lv.np;
}
function govReset() {
  GOV.mode = QUALITY.pick === 'auto' ? 'bench' : 'fixed';
  GOV.idx = GOV.benchDone && GOV.benchIdx > 1 ? GOV.benchIdx : 1; GOV.minIdx = GOV.hiBan ? 1 : 0;
  GOV.accT = GOV.accN = GOV.busyT = GOV.busyN = GOV.gpuT = GOV.gpuN = GOV.good = GOV.bad = GOV.vbad = 0;
  GOV.settle = 1; GOV.upAt = -1e9; GOV.upTo = -1; GOV.pending = false; GOV.big = 0; GOV.load = false; GOV.skipRun = 0; GOV.steps = 0;
  GOV.bench = GOV.mode === 'bench' ? { started: false, quiet: 0, wait: 0, skip: 1, avgs: [], costs: [], trialHigh: false } : null;
  govSet();
}
function govMove(to, why) {
  GOV.log.push(`${GOV.clock | 0}ms ${GOV.idx}->${to} ${why}`); if (GOV.log.length > 40) GOV.log.shift();
  GOV.idx = to; GOV.lastChange = GOV.clock; GOV.good = GOV.bad = GOV.vbad = 0; GOV.settle = 1; GOV.steps++; GOV.pending = false;
  govSet(); applyTier(true);
}
function benchFinish() {
  GOV.mode = 'hold'; GOV.benchDone = true; GOV.benchIdx = GOV.idx; GOV.bench = null; GOV.settle = 1; GOV.good = GOV.bad = GOV.vbad = 0;
  GOV.log.push(`${GOV.clock | 0}ms bench done at level ${GOV.idx}`);
}
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
// one benchmark measurement = two 1 s windows at one level (the first window after a change is skipped)
function benchEval(avg, cost) {
  const B = GOV.bench;
  GOV.lastAvg = avg; GOV.lastCost = cost;
  if (B.skip > 0) { B.skip--; return; }
  B.avgs.push(avg); if (cost !== null) B.costs.push(cost);
  if (B.avgs.length < 2) return;
  const a = mean(B.avgs), c = B.costs.length ? mean(B.costs) : null;
  B.avgs = []; B.costs = []; B.skip = 1;
  if (B.trialHigh) { // level 0 (High) on trial
    B.trialHigh = false;
    // the lobby is lighter than a match: High must hold 60 fps here AND leave headroom in the measured render cost
    if (a > GOV.HOLD || (c !== null && c > GOV.HI_COST)) { GOV.hiBan = true; GOV.minIdx = 1; govMove(1, 'bench: High over budget avg=' + a.toFixed(1) + ' cost=' + (c === null ? '-' : c.toFixed(1))); } // back to Balanced, which was measured fine
    benchFinish(); return;
  }
  if (a > GOV.DOWN) { // over budget: features first (levels 2-4), resolution last (level 5, never lower in the benchmark); far over -> skip a level
    if (GOV.idx < LAD_SOFT) { govMove(Math.min(GOV.idx < 4 ? 4 : LAD_SOFT, GOV.idx + (a > 26 ? 2 : 1)), 'bench: over avg=' + a.toFixed(1)); return; }
    benchFinish(); return;
  }
  if (GOV.idx === 1 && !GOV.hiBan && GOV.minIdx === 0 && (a < GOV.HI || (a <= GOV.HOLD && c !== null && c < GOV.COST_HI))) { B.trialHigh = true; govMove(0, 'bench: trial High avg=' + a.toFixed(1)); return; }
  benchFinish();
}
function holdEval(avg, cost, win) {
  GOV.lastAvg = avg; GOV.lastCost = cost;
  if (GOV.settle > 0) { GOV.settle--; return; } // the window right after a change (resize, shader compile, first frames) is not trusted
  GOV.bad = avg > GOV.DOWN ? GOV.bad + win : 0;
  GOV.vbad = avg > GOV.EMERG ? GOV.vbad + win : 0;
  const calm = avg < GOV.UP || (avg <= GOV.HOLD && cost !== null && cost < GOV.COST_UP);
  GOV.good = (GOV.flags & F_LOBBY) && calm ? GOV.good + win : 0; // climbing is only ever tried in the lobby
}
function govAct() { // runs every frame in the hold phase: a due change waits for a quiet moment
  const quiet = GOV.clock - GOV.lastChange >= GOV.GAP && !(GOV.flags & F_COUNTDOWN) && GOV.clock - GOV.combatAt >= GOV.QUIET;
  if (GOV.bad >= GOV.SUSTAIN) {
    const maxIdx = GOV.vbad >= GOV.EMERG_MS ? LAD.length - 1 : LAD_SOFT;
    if (GOV.idx >= maxIdx) { GOV.pending = false; return; }
    if (!quiet) { GOV.pending = true; return; }
    if (GOV.upTo === GOV.idx && GOV.clock - GOV.upAt < 240000) GOV.minIdx = Math.max(GOV.minIdx, GOV.idx + 1); // the level we climbed to did not hold: never again
    if (GOV.idx === 0) { GOV.hiBan = true; GOV.minIdx = Math.max(GOV.minIdx, 1); }
    govMove(GOV.idx + 1, 'down: ' + (GOV.vbad >= GOV.EMERG_MS ? 'emergency ' : '') + 'over budget ' + (GOV.bad / 1000).toFixed(1) + ' s avg=' + GOV.lastAvg.toFixed(1));
  } else {
    GOV.pending = false;
    if (GOV.good >= GOV.UP_MS && GOV.idx > Math.max(GOV.minIdx, 1) && quiet) { GOV.upAt = GOV.clock; GOV.upTo = GOV.idx - 1; govMove(GOV.idx - 1, 'up (lobby calm) avg=' + GOV.lastAvg.toFixed(1)); }
  }
}
export const perf = {
  // call once per frame with the frame time in ms and the context flags (game.js: F_COUNTDOWN 1, F_LOBBY 2 = not in a match, F_COMBAT 4 = firing / taking damage this frame);
  // render cost / GPU time are measured inside the renderer.render wrapper
  F_COUNTDOWN, F_LOBBY, F_COMBAT,
  tick(dtMs, flags) {
    if (!(dtMs > 0)) return;
    if (dtMs > 1000) { GOV.accT = GOV.accN = GOV.busyT = GOV.busyN = GOV.gpuT = GOV.gpuN = 0; return; } // tab was hidden / debugger pause
    const d = dtMs > 100 ? 100 : dtMs; // a single long hitch must not count as a slow machine
    GOV.flags = flags | 0; GOV.clock += d;
    if (GOV.flags & F_COMBAT) GOV.combatAt = GOV.clock;
    transTick(d);
    if (GOV.mode === 'fixed') return; // explicit picks: nothing is measured, nothing ever changes
    if (dtMs > 100) GOV.big++;
    if (GOV.mode === 'bench') {
      const B = GOV.bench;
      if (!(GOV.flags & F_LOBBY)) benchFinish(); // the match began before the benchmark ended: keep the current level
      else if (!B.started) { // wait for the loading burst (programs linking, world build, first frames) to pass: 20 quiet frames in a row
        B.wait += d; B.quiet = dtMs < 60 && !GOV.load ? B.quiet + 1 : 0; GOV.load = false;
        if ((B.quiet >= 20 && (QUALITY.warmed || !QUALITY.renderer)) || B.wait > 25000) { B.started = true; GOV.accT = GOV.accN = GOV.busyT = GOV.busyN = GOV.gpuT = GOV.gpuN = 0; GOV.big = 0; } else return;
      }
    }
    if (GOV.accN < GOV.buf.length) GOV.buf[GOV.accN] = d;
    GOV.accT += d; GOV.accN++;
    const win = GOV.mode === 'bench' ? GOV.WIN_B : GOV.WIN_H;
    if (GOV.accT < win) { if (GOV.mode === 'hold') govAct(); return; }
    let avg = GOV.accT / GOV.accN;
    { // trimmed mean: the worst 5% of the window's frames (hitches from a tile bake / shader link / GC) do not make the machine look slow
      const n = Math.min(GOV.accN, GOV.buf.length), cut = Math.floor(n * 0.05);
      if (cut > 0 && n >= 20) { const a = Array.prototype.slice.call(GOV.buf, 0, n).sort((x, y) => x - y); let sum = 0; for (let i = 0; i < n - cut; i++) sum += a[i]; avg = sum / (n - cut); }
    }
    const busy = GOV.busyN ? GOV.busyT / GOV.busyN : null, gpu = GOV.gpuN ? GOV.gpuT / GOV.gpuN : null;
    const cost = busy === null && gpu === null ? null : Math.max(busy || 0, gpu || 0);
    GOV.accT = GOV.accN = GOV.busyT = GOV.busyN = GOV.gpuT = GOV.gpuN = 0;
    // a window full of 100+ ms frames, or one in which tile content was still being baked / programs compiled, is a loading burst (new arena, match start), not a slow GPU:
    // it is skipped (at most 3 windows in a row, so a machine that is really that slow still steps down)
    const burst = GOV.big >= 2 || GOV.load; GOV.big = 0; GOV.load = false;
    if (burst && GOV.skipRun < 3) { GOV.skipRun++; GOV.skips++; return; }
    GOV.skipRun = 0;
    if (GOV.mode === 'bench') benchEval(avg, cost); else holdEval(avg, cost, win);
    if (GOV.mode === 'hold') govAct();
  },
  get label() {
    if (GOV.mode === 'fixed') return GOV_NAMES[QUALITY.pick]; // an explicit pick always reads exactly its own name (no %, no 'no bloom')
    const lv = LAD[GOV.idx];
    return 'Auto: ' + GOV_NAMES[lv.t] + (lv.s < 1 ? ' ' + Math.round(lv.s * 100) + '%' : '') + (lv.nb && lv.t !== 'fast' ? ', no bloom' : '') + (lv.ns && lv.t !== 'fast' ? ', no shadows' : '') + (GOV.mode === 'bench' ? ' (testing)' : '');
  },
  state() { return { pick: QUALITY.pick, mode: GOV.mode, tier: QUALITY.mode, scale: QUALITY.scale, applied: QUALITY.pr, bk: QUALITY.bk, si: QUALITY.si, bloom: QUALITY.bloomOn, shadows: QUALITY.shadowOn, lite: !!QUALITY.lite, idx: GOV.idx, minIdx: GOV.minIdx, steps: GOV.steps, avg: GOV.lastAvg, cost: GOV.lastCost, bad: GOV.bad, vbad: GOV.vbad, good: GOV.good, pending: GOV.pending, skips: GOV.skips, hiBan: GOV.hiBan, benchDone: GOV.benchDone, clock: GOV.clock, lastChange: GOV.lastChange, log: GOV.log.slice() }; },
  reset() { govReset(); applyTier(false); },
  forget() { GOV.benchDone = false; GOV.benchIdx = -1; GOV.hiBan = false; GOV.lastChange = -1e9; GOV.skips = 0; GOV.log.length = 0; govReset(); applyTier(false); }, // drops what the benchmark learned (tests; a fresh start)
  noteCost(busyMs, gpuMs) { if (busyMs > 0) { GOV.busyT += busyMs; GOV.busyN++; } if (gpuMs > 0) { GOV.gpuT += gpuMs; GOV.gpuN++; } }, // what the renderer wrapper reports per frame (also usable by tests)
};
(function initialPick() { // ?gfx= and the saved 'abr-gfx' are honoured even before game.js calls setQuality; anything unknown means 'auto'
  try {
    const q = new URLSearchParams(location.search).get('gfx') || localStorage.getItem('abr-gfx');
    if (q === 'fast' || q === 'balanced' || q === 'high') QUALITY.pick = q;
  } catch (e) { /* no window (node harness) */ }
  govReset();
})();

function syncPost() {
  const r = QUALITY.renderer;
  if (!POST.composer || !r) return;
  // style2 V2 (Balanced fps): the HDR scene target is drawn at 0.9 of the canvas size (the final pass upsamples + FXAA), about -1.5 ms on the Intel UHD; the renderer's own pixel ratio (reported by the governor) stays 1
  POST.composer.setPixelRatio(r.getPixelRatio() * (QUALITY.mode === 'balanced' ? 0.9 : 1));
  POST.composer.setSize(window.innerWidth, window.innerHeight);
}
function applyPostTier() {
  const hi = QUALITY.mode === 'high', k = QUALITY.mode === 'fast' || INK.on ? 0 : QUALITY.bk, /* print has no glow */ bl = k > 0.001; // bk: bloom strength factor 0..1 (fades over 1 s when the governor switches it)
  // threshold > 1.25 keeps sunlit cream walls/sand out of the bloom while letting HDR sun / neon / muzzle glow
  if (POST.bloom) { POST.bloom.enabled = bl; POST.bloom.strength = (hi ? 0.27 : 0.22) * k; POST.bloom.threshold = 1.28; }
  if (POST.fin) POST.fin.uniforms.uBloom.value = bl ? POST.bloom.strength : 0;
  if (POST.ao) POST.ao.enabled = hi;
  else if (hi && POST.ready && !INK.on) loadAO(); // soft AO does not belong in a flat print
  if (POST.composer && POST.composer.renderTarget1) { // S1: High = 4x MSAA scene target (geometry edges / foliage / rails stay still when the camera moves); Balanced = FXAA + sub-pixel pass
    const want = hi ? 4 : 0, c = POST.composer; if (QUALITY.mode !== 'balanced' && DYN.s !== 1) { DYN.s = 1; DYN.n = 0; DYN.q = 0; } dynApply(); /* review #2: a stale Balanced sub-viewport must not survive a switch to High / Ultra-Fast */
    if (c.renderTarget1.samples !== want) { c.renderTarget1.samples = want; c.renderTarget2.samples = want; c.renderTarget1.dispose(); c.renderTarget2.dispose(); }
  }
}
function loadAO() {
  if (POST.ao || POST.aoLoading || !POST.ready) return;
  POST.aoLoading = true;
  import('three/addons/postprocessing/GTAOPass.js').then((G) => {
    const w = window.innerWidth, h = window.innerHeight;
    const ao = new G.GTAOPass(QUALITY.scene, QUALITY.camera, Math.max(2, w >> 1), Math.max(2, h >> 1));
    const setSize0 = ao.setSize.bind(ao);
    ao.setSize = (a, b) => setSize0(Math.max(2, a >> 1), Math.max(2, b >> 1)); // half-resolution G-buffer + AO
    ao.blendIntensity = 0.62;
    try { ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.6, thickness: 1.1, scale: 1.0, samples: 16, distanceFallOff: 1.0, screenSpaceRadius: false }); } catch (e) { /* defaults */ }
    const render0 = ao.render.bind(ao);
    let aoFrame = 0, aoSkip = [];
    ao.render = (...a) => { // keep transparent / additive things (sky puffs, cloud sea, storm wall, beams, decals, sprites) out of the normal pass
      if ((aoFrame++ % 90) === 0) {
        aoSkip = QUALITY.extras.concat(QUALITY.noAO);
        QUALITY.scene.traverse((o) => { if ((o.isMesh && o.material && !Array.isArray(o.material) && (o.material.transparent || o.material.blending === THREE.AdditiveBlending)) || o.isSprite) aoSkip.push(o); });
      }
      const hid = [], sh = QUALITY.sun && QUALITY.sun.shadow, au = sh ? sh.autoUpdate : true, nu = sh ? sh.needsUpdate : false;
      for (const o of aoSkip) if (o.visible) { o.visible = false; hid.push(o); }
      if (sh) { sh.autoUpdate = false; sh.needsUpdate = false; } // the main pass just rendered the shadow map: do not redo it for the normal pass
      try { render0(...a); } finally { for (const o of hid) o.visible = true; if (sh) { sh.autoUpdate = au; sh.needsUpdate = nu; } }
    };
    POST.composer.insertPass(ao, 1);
    syncPost();
    ao.enabled = QUALITY.mode === 'high';
    POST.ao = ao; POST.aoLoading = false;
  }).catch((e) => { POST.aoLoading = false; console.warn('[gfx] GTAO unavailable, High runs without it', e && e.message); });
}

const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BLOOM_HP = `vec3 hp(vec3 c){ float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return c * smoothstep(uThr, uThr + 0.25, l); }`;
const BLOOM_DOWN = (first) => `uniform sampler2D tSrc; uniform vec2 uPx; ${first ? 'uniform float uThr; uniform vec2 uSub; ' + BLOOM_HP : 'vec3 hp(vec3 c){ return c; }'} varying vec2 vUv;
  void main(){
    vec2 q = ${first ? 'vUv * uSub' : 'vUv'}; // style5 Y2: the first stage reads only the part of the HDR target that the scene was drawn into (DYN.s)
    vec3 c = hp(texture2D(tSrc, q).rgb) * 4.0;
    c += hp(texture2D(tSrc, q + uPx * vec2(-1.0, -1.0)).rgb); c += hp(texture2D(tSrc, q + uPx * vec2(1.0, -1.0)).rgb);
    c += hp(texture2D(tSrc, q + uPx * vec2(-1.0, 1.0)).rgb); c += hp(texture2D(tSrc, q + uPx * vec2(1.0, 1.0)).rgb);
    gl_FragColor = vec4(c * 0.125, 1.0);
  }`;
const BLOOM_UP = `uniform sampler2D tSrc; uniform vec2 uPx; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tSrc, vUv + uPx * vec2(-2.0, 0.0)).rgb + texture2D(tSrc, vUv + uPx * vec2(2.0, 0.0)).rgb + texture2D(tSrc, vUv + uPx * vec2(0.0, -2.0)).rgb + texture2D(tSrc, vUv + uPx * vec2(0.0, 2.0)).rgb;
    c += 2.0 * (texture2D(tSrc, vUv + uPx * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uPx * vec2(1.0, -1.0)).rgb + texture2D(tSrc, vUv + uPx * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uPx * vec2(1.0, 1.0)).rgb);
    gl_FragColor = vec4(c / 12.0, 1.0);
  }`;
// final pass: + bloom, FXAA (on the HDR colour, luma in a perceptual curve), Neutral tone mapping + sRGB (renderer chunks, same as the sky shader), grade + vignette
const FINAL_FRAG = `uniform sampler2D tDiffuse; uniform sampler2D tBloom; uniform vec2 uPx; uniform float uBloom; uniform vec2 uSub; uniform vec2 uLo; uniform vec2 uHi; varying vec2 vUv;
  ${INK.on ? INK_LINES_DECL + ' uniform float uHit;' : ''}
  float lm(vec3 c){ c = sqrt(c / (1.0 + c)); return dot(c, vec3(0.299, 0.587, 0.114)); }
  vec4 S4(vec2 uv){ return texture2D(tDiffuse, clamp(uv * uSub, uLo, uHi)); }
  vec3 S(vec2 uv){ return texture2D(tDiffuse, clamp(uv * uSub, uLo, uHi)).rgb; } // style5 Y2: uSub = the part of the target the scene was drawn into (1 = all); uPx is already divided by uSub
  void main(){
    vec4 m4 = S4(vUv), n1 = S4(vUv + uPx * vec2(-1.0, 1.0)), n2 = S4(vUv + uPx * vec2(1.0, 1.0)), n3 = S4(vUv + uPx * vec2(-1.0, -1.0)), n4 = S4(vUv + uPx * vec2(1.0, -1.0));
    vec3 m = m4.rgb, nw = n1.rgb, ne = n2.rgb, sw = n3.rgb, se = n4.rgb; float inkMask = min(m4.a, min(min(n1.a, n2.a), min(n3.a, n4.a)));
    float lM = lm(m), lNW = lm(nw), lNE = lm(ne), lSW = lm(sw), lSE = lm(se);
    float lmin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lmax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    vec3 col = m;
    if (lmax - lmin > max(0.03, lmax * 0.11)) {
      vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNE + lSE) - (lNW + lSW));
      float red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
      dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), vec2(-6.0), vec2(6.0)) * uPx;
      vec3 a = 0.5 * (S(vUv + dir * (1.0 / 3.0 - 0.5)) + S(vUv + dir * (2.0 / 3.0 - 0.5)));
      vec3 b = a * 0.5 + 0.25 * (S(vUv - dir * 0.5) + S(vUv + dir * 0.5));
      float lb = lm(b);
      col = (lb < lmin || lb > lmax) ? a : b;
      // S1: sub-pixel pass (FXAA 3.11 idea): thin features and isolated bright / dark pixels (fence rails, foliage cards, glints) are pulled towards their 3x3 average = no crawling sparkle
      vec3 nn = S(vUv + uPx * vec2(0.0, 1.0)), sn = S(vUv + uPx * vec2(0.0, -1.0)), ee = S(vUv + uPx * vec2(1.0, 0.0)), wv = S(vUv + uPx * vec2(-1.0, 0.0));
      vec3 avg = (m + nn + sn + ee + wv + nw + ne + sw + se) * (1.0 / 9.0);
      float sp = clamp(abs(lm(avg) - lM) / (lmax - lmin + 0.0001), 0.0, 1.0);
      col = mix(col, avg, sp * sp * 0.55);
    }
    ${INK.on ? '' : 'col += texture2D(tBloom, vUv).rgb * uBloom;'}
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 c = gl_FragColor.rgb;                                   // tone-mapped + sRGB
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 1.17);                                   // R2 + S1: saturated, clean colours
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);                   // gentle S-curve
    c += vec3(0.016, 0.008, -0.010) * smoothstep(0.55, 1.0, l);  // warm highlights
    c += vec3(-0.012, 0.004, 0.030) * (1.0 - smoothstep(0.0, 0.5, l)); // S1: soft blue shadows
${INK.on ? INK_LINES + `
    if (uHit > 0.0) { // impact frame: the drawing drops to ink, paper and one spot colour for a few frames
      float hl = dot(c, vec3(0.299, 0.587, 0.114)); vec2 hq = (vUv - 0.5) * vec2(1.7, 1.0); float hr = length(hq), ha = atan(hq.y, hq.x);
      float ray = step(0.80, fract(sin(floor(ha * 22.0) * 12.9898) * 43758.5453)) * step(0.46 + 0.1 * fract(floor(ha * 22.0) * 0.37), hr);
      vec3 pr = hl < 0.30 ? vec3(0.078, 0.063, 0.122) : hl < 0.62 ? vec3(1.0, 0.824, 0.122) : vec3(1.0, 0.965, 0.875);
      c = mix(c, mix(pr, vec3(0.078, 0.063, 0.122), ray), uHit);
    }` : ''}
    float d = length(vUv - 0.5) * 1.3;
    ${INK.on ? '' : 'c *= 1.0 - 0.17 * smoothstep(0.38, 1.0, d);'}                  // vignette
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;
// the one loud effect of the game, kept for MY eliminations: about 0.1 s, at most once every 1.5 s (well under the 3 flashes a second limit), off with 'reduce motion'
const HIT = { at: -1e9, k: 0.85 };
export function inkImpact() {
  const t = performance.now(); if (t - HIT.at < 1500) return;
  try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) { /* no window (node harness) */ }
  HIT.at = t;
}
function loadPost() {
  if (POST.ready || POST.loading || !QUALITY.renderer || !QUALITY.scene) return;
  POST.loading = true;
  const base = 'three/addons/postprocessing/';
  POST.promise = Promise.all([import(base + 'EffectComposer.js'), import(base + 'RenderPass.js'), import(base + 'ShaderPass.js'), import(base + 'Pass.js')]).then(([E, R, S, P]) => {
    const r = QUALITY.renderer;
    const w = window.innerWidth, h = window.innerHeight;
    // r4: no MSAA on the half-float target (2x MSAA there cost ~13 ms per frame on an Intel iGPU); the final pass does FXAA instead
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 0 });
    if (INK.on) rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); // the ink lines read it
    const composer = new E.EffectComposer(r, rt);
    composer.setPixelRatio(r.getPixelRatio());
    composer.setSize(w, h);
    const rp = new R.RenderPass(QUALITY.scene, QUALITY.camera);
    // dual-filter bloom: 4 half-float mips (1/2 .. 1/16), threshold on the way down, additive tent upsample back to 1/2 resolution (8 tiny passes instead of 11 UnrealBloom passes)
    class BloomPass extends P.Pass {
      constructor() {
        super();
        this.needsSwap = false; this.strength = 0.22; this.threshold = 1.28; this.rts = [];
        const mk = (frag, extra) => new THREE.ShaderMaterial({ uniforms: Object.assign({ tSrc: { value: null }, uPx: { value: new THREE.Vector2() } }, extra), vertexShader: FS_VERT, fragmentShader: frag, depthTest: false, depthWrite: false, toneMapped: false });
        this.mDown0 = mk(BLOOM_DOWN(true), { uThr: { value: 1.28 }, uSub: { value: new THREE.Vector2(1, 1) } });
        this.mDown = mk(BLOOM_DOWN(false));
        this.mUp = mk(BLOOM_UP);
        this.mUp.blending = THREE.CustomBlending; this.mUp.blendEquation = THREE.AddEquation; this.mUp.blendSrc = THREE.OneFactor; this.mUp.blendDst = THREE.OneFactor;
        this.quad = new P.FullScreenQuad(this.mDown0);
        this.px = new THREE.Vector2();
      }
      setSize(w, h) {
        for (let i = 0; i < 4; i++) {
          const rw = Math.max(2, w >> (i + 1)), rh = Math.max(2, h >> (i + 1));
          if (!this.rts[i]) this.rts[i] = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType, depthBuffer: false });
          else this.rts[i].setSize(rw, rh);
        }
        this.texture = this.rts[0].texture;
        this.srcW = w; this.srcH = h;
      }
      render(renderer, writeBuffer, readBuffer) {
        const ac = renderer.autoClear; renderer.autoClear = false;
        const q = this.quad, rts = this.rts;
        this.mDown0.uniforms.uThr.value = this.threshold;
        for (let i = 0; i < rts.length; i++) {
          const src = i === 0 ? readBuffer : rts[i - 1];
          const m = i === 0 ? this.mDown0 : this.mDown;
          m.uniforms.tSrc.value = src.texture; m.uniforms.uPx.value.set(1 / src.width, 1 / src.height);
          q.material = m; renderer.setRenderTarget(rts[i]); q.render(renderer);
        }
        for (let i = rts.length - 1; i > 0; i--) {
          this.mUp.uniforms.tSrc.value = rts[i].texture; this.mUp.uniforms.uPx.value.set(1 / rts[i].width, 1 / rts[i].height);
          q.material = this.mUp; renderer.setRenderTarget(rts[i - 1]); q.render(renderer);
        }
        renderer.autoClear = ac;
      }
      dispose() { for (const t of this.rts) t.dispose(); this.mDown0.dispose(); this.mDown.dispose(); this.mUp.dispose(); this.quad.dispose(); }
    }
    const bloom = new BloomPass();
    const fin = new S.ShaderPass({
      uniforms: { tDiffuse: { value: null }, tBloom: { value: null }, uPx: { value: new THREE.Vector2(1 / w, 1 / h) }, uBloom: { value: 0.22 }, uSub: { value: new THREE.Vector2(1, 1) }, uLo: { value: new THREE.Vector2(0, 0) }, uHi: { value: new THREE.Vector2(1, 1) }, tDepth: { value: null }, uNF: { value: new THREE.Vector2(0.1, 700) }, uInkW: { value: 1 }, uHit: { value: 0 }, uPx0: { value: new THREE.Vector2(1 / w, 1 / h) } },
      vertexShader: FS_VERT, fragmentShader: FINAL_FRAG,
    });
    fin.setSize = (pw, ph) => { fin.uniforms.uPx.value.set(1 / pw, 1 / ph); POST.fin = fin; POST.bloom = bloom; dynApply(); };
    if (INK.on) { const rr = rp.render.bind(rp); rp.render = (gl, wb, rb, ...a) => { rr(gl, wb, rb, ...a); const u = fin.uniforms, cam = rp.camera; { const t = performance.now() - HIT.at; u.uHit.value = t < 55 ? HIT.k : t < 130 ? HIT.k * (1 - (t - 55) / 75) : 0; } u.tDepth.value = rb.depthTexture; u.uNF.value.set(cam.near, cam.far); u.uPx0.value.set(1 / rb.width, 1 / rb.height); u.uInkW.value = Math.max(0.8, rb.height / 760); }; } // the buffers swap every frame: remember the one that holds the scene; line width follows the resolution
    composer.addPass(rp); composer.addPass(bloom); composer.addPass(fin);
    fin.uniforms.tBloom.value = bloom.texture;
    POST.composer = composer; POST.rp = rp; POST.bloom = bloom; POST.fin = fin; POST.ready = true; POST.loading = false; syncPost(); try { window.__abrPost = POST; } catch (e) { /* no window (node harness) */ } // QA hook (S1): AA cost probes toggle composer.renderTarget1.samples
    POST.on = QUALITY.mode !== 'fast' || !QUALITY.canvasAA;
    if (POST.on) { QUALITY.seen = null; QUALITY.nChildren = -1; } // programs for the render-target context are new: compile them before drawing
    applyPostTier();
  }).catch((e) => { POST.loading = false; console.warn('[gfx] post-processing unavailable, rendering directly', e && e.message); });
}
// applies the EFFECTIVE tier (QUALITY.mode + scale / bloom / shadows switches set by the governor or by setQuality)
// smooth = true (governor changes while playing): bloom + shadow strength fade over 1 s and the render scale moves in 0.05 steps 0.5 s apart (transTick), so nothing pops.
// smooth = false (menu pick / reset / first call): everything is applied at once.
function applyTier(smooth) {
  const fast = QUALITY.mode === 'fast', T = TIER[QUALITY.mode], R = QUALITY.renderer;
  const shadowOn = !fast && QUALITY.shadowOn;
  QUALITY.prT = (QUALITY.pick === 'auto' ? 1 : T.ratio) * QUALITY.scale; // Auto's Ultra-Fast levels run at the full scale of the ladder; an explicit Ultra-Fast pick has its own fixed 0.75
  QUALITY.bkT = QUALITY.bloomOn && !fast ? 1 : 0; QUALITY.siT = shadowOn ? 1 : 0;
  if (smooth) QUALITY.prWait = 500; // the render scale starts moving half a second after the features changed
  if (!smooth || (R && QUALITY.sized !== true)) { QUALITY.pr = QUALITY.prT; QUALITY.bk = QUALITY.bkT; QUALITY.si = QUALITY.siT; }
  if (R) {
    if (Math.abs(R.getPixelRatio() - QUALITY.pr) > 1e-4 || QUALITY.sized !== true) { R.setPixelRatio(QUALITY.pr); R.setSize(window.innerWidth, window.innerHeight, false); QUALITY.sized = true; }
  }
  if (QUALITY.sun) {
    const sun = QUALITY.sun, sh = sun.shadow, sc = sh.camera;
    sun.castShadow = shadowOn || QUALITY.si > 0; sh.intensity = QUALITY.si; // while fading out the light still casts (at a falling strength)
    if (sh.mapSize.x !== T.map) { sh.mapSize.set(T.map, T.map); if (sh.map) { sh.map.dispose(); sh.map = null; } }
    sh.radius = T.radius; sh.bias = T.bias; sh.normalBias = T.nbias;
    if (sc.right !== T.half) { sc.left = -T.half; sc.right = T.half; sc.top = T.half; sc.bottom = -T.half; sc.near = 1; sc.far = 220; sc.updateProjectionMatrix(); }
    sh.autoUpdate = true; sh.needsUpdate = true;
  }
  DETAIL_ON.value = fast ? 0 : 1;
  tierWorld(fast); // R2: lite Lambert world materials in Ultra-Fast, PBR + normal maps otherwise
  if (_blobM) _blobM.opacity = fast ? 1 : 0.6;
  for (const o of QUALITY.extras) o.visible = !fast;
  if (typeof fx !== 'undefined' && fx.setCaps) fx.setCaps(fast, QUALITY.lite);
  if (R) {
    const was = POST.on;
    if (fast && QUALITY.canvasAA) POST.on = false; // Ultra-Fast with an MSAA canvas: straight to the screen
    else if (POST.ready) { POST.on = true; syncPost(); applyPostTier(); } else loadPost();
    if (POST.on !== was) { QUALITY.seen = null; QUALITY.nChildren = -1; } // other render-target context: other programs
  }
}
const stepTo = (v, to, s) => (Math.abs(to - v) <= s + 1e-6 ? to : v + Math.sign(to - v) * s);
// per frame (V.perf.tick): moves the applied bloom / shadow strength and the render scale towards their targets
function transTick(dt) {
  const R = QUALITY.renderer;
  if (QUALITY.bk !== QUALITY.bkT) { QUALITY.bk = stepTo(QUALITY.bk, QUALITY.bkT, dt / 1000); applyPostTier(); }
  if (QUALITY.si !== QUALITY.siT) {
    QUALITY.si = stepTo(QUALITY.si, QUALITY.siT, dt / 1000);
    if (QUALITY.sun) { QUALITY.sun.shadow.intensity = QUALITY.si; QUALITY.sun.castShadow = QUALITY.si > 0 || QUALITY.siT > 0; }
  }
  if (Math.abs(QUALITY.pr - QUALITY.prT) > 1e-4) {
    QUALITY.prWait -= dt;
    if (QUALITY.prWait <= 0) {
      QUALITY.pr = stepTo(QUALITY.pr, QUALITY.prT, 0.05); QUALITY.prWait = 500;
      if (R) { R.setPixelRatio(QUALITY.pr); R.setSize(window.innerWidth, window.innerHeight, false); syncPost(); }
    }
  }
}
// picked name: 'auto' (default: benchmark in the first seconds of the lobby, then hold) | 'fast' | 'balanced' | 'high' (fixed, no governor); anything else means 'auto'
// r5b (stutter): a menu switch OUT of an Ultra-Fast session (MSAA canvas, no post chain) into another tier used to freeze the game for 0.8-1.5 s: the whole scene's programs had to be linked a second
// time for the render-target context (+ the post chain modules to download) on the first frame after the switch. Now the switch is PREPARED while the old tier keeps rendering: post chain loaded,
// every program of the scene compiled in parallel for the new context (compileAsync), and only then applied; the scene is marked as seen so no second compile pass follows.
// The pick is reported at once (menu label), the visible change follows ~0.5-1.5 s later.
let SWITCH = null; // { pick, token } while a prepared switch is pending
function sceneSeenAll() { // everything in the scene has programs in the context that is active NOW
  const scene = QUALITY.scene; if (!scene) return;
  QUALITY.seen = new WeakSet(); const ms = new WeakSet(); MSEEN.set(QUALITY.seen, ms);
  for (const ch of scene.children) { QUALITY.seen.add(ch); ch.traverse((o) => { const m = o.material; if (m) for (const x of (Array.isArray(m) ? m : [m])) ms.add(x); }); }
  QUALITY.nChildren = scene.children.length;
}
// the post chain's own programs, linked in parallel: the bloom passes draw into half-float targets, the final pass draws to the canvas
async function compilePostChain() {
  const R = QUALITY.renderer, scene = QUALITY.scene, camera = QUALITY.camera;
  if (!R || !POST.ready || !POST.bloom || !R.compileAsync) return;
  const geo = new THREE.PlaneGeometry(1, 1), mk = (m) => { const o = new THREE.Mesh(geo, m); o.frustumCulled = false; return o; };
  const prev = R.getRenderTarget(), ps = [];
  try { R.setRenderTarget(POST.bloom.rts[0]); for (const m of [POST.bloom.mDown0, POST.bloom.mDown, POST.bloom.mUp]) ps.push(R.compileAsync(mk(m), camera, scene)); } finally { R.setRenderTarget(prev); }
  ps.push(R.compileAsync(mk(POST.fin.material), camera, scene));
  try { await Promise.all(ps); } finally { geo.dispose(); }
}
async function prepareSwitch(pick, token) {
  const R = QUALITY.renderer, scene = QUALITY.scene, camera = QUALITY.camera;
  const target = pick === 'auto' ? 'balanced' : pick;
  const needRT = !(target === 'fast' && QUALITY.canvasAA);
  try {
    if (needRT && !POST.ready) { loadPost(); if (POST.promise) await POST.promise; }
    if (SWITCH && SWITCH.token === token && needRT && POST.ready && R.compileAsync) {
      const prev = R.getRenderTarget(), sun = QUALITY.sun, cast0 = sun ? sun.castShadow : false;
      let p; // the programs depend on the light/shadow state: compile them as the new tier will draw them (Balanced / High / Auto: the sun casts shadows)
      try { if (sun) sun.castShadow = true; R.setRenderTarget(POST.composer.readBuffer); p = R.compileAsync(scene, camera); } finally { R.setRenderTarget(prev); if (sun) sun.castShadow = cast0; }
      await p;
      await compilePostChain();
    }
  } catch (e) { console.warn('[gfx] prepare failed, switching directly', e && e.message); }
  if (!SWITCH || SWITCH.token !== token) return; // a newer pick replaced this one
  SWITCH = null;
  QUALITY.pick = pick; govReset(); applyTier(false);
  if (needRT && POST.ready) sceneSeenAll();
}
export function setQuality(mode) {
  const pick = mode === 'fast' || mode === 'balanced' || mode === 'high' ? mode : 'auto';
  if (QUALITY.warmed && QUALITY.renderer && QUALITY.canvasAA && QUALITY.pick === 'fast' && pick !== 'fast' && QUALITY.scene && !POST.on) { // the one expensive direction: MSAA canvas -> render-target context
    SWITCH = { pick, token: (SWITCH ? SWITCH.token : 0) + 1 };
    prepareSwitch(pick, SWITCH.token);
    return pick;
  }
  SWITCH = null;
  QUALITY.pick = pick;
  govReset(); applyTier(false);
  return QUALITY.pick;
}
export function getQuality() { return SWITCH ? SWITCH.pick : QUALITY.pick; }


// style2 V2: PAINTED cumulus layer (was R2's 4-octave streaky cirrus, the noisiest surface on screen): a few big soft-edged clouds, TWO tones only (white top, pale blue-grey underside) with a
// soft painted transition, no fibres. CPU-baked once, tileable: a handful of round puffs per cloud (smooth metaball sum, so no kinks), a gentle warp of the outline. RGBA, alpha = cloud cover.
function skyCloudTex() {
  const N = 384, data = new Uint8Array(N * N * 4);
  const lat = (seed, f, g) => { const r = rngFrom(seed), L = new Float32Array(f * g); for (let i = 0; i < L.length; i++) L[i] = r(); return { L, f, g }; };
  const sm = (t) => t * t * (3 - 2 * t);
  const vn = (o, u, v) => {
    const px = (((u % 1) + 1) % 1) * o.f, py = (((v % 1) + 1) % 1) * o.g, ix = Math.floor(px), iy = Math.floor(py), tx = sm(px - ix), ty = sm(py - iy), f = o.f, g = o.g, L = o.L;
    const a = L[(iy % g) * f + (ix % f)], b = L[(iy % g) * f + ((ix + 1) % f)], c = L[((iy + 1) % g) * f + (ix % f)], e = L[((iy + 1) % g) * f + ((ix + 1) % f)];
    return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + e * tx * ty;
  };
  const W1 = lat(61, 3, 3), W2 = lat(62, 7, 7), r = rngFrom(77), blobs = [];
  for (const [cx, cy, sz] of [[0.18, 0.30, 0.17], [0.66, 0.22, 0.14], [0.45, 0.72, 0.19], [0.88, 0.78, 0.10], [0.08, 0.80, 0.09]]) { // cloud centres + sizes (tile units)
    const n = 9 + ((r() * 4) | 0);
    for (let k = 0; k < n; k++) { const a = (k / (n - 1) - 0.5) * 2; blobs.push([cx + a * sz * 1.15, cy + (r() - 0.35) * sz * 0.42 - Math.abs(a) * sz * 0.10 + (1 - Math.abs(a)) * sz * 0.18, sz * 1.25 * (0.26 + 0.34 * (1 - Math.abs(a)) + r() * 0.22)]); }
  }
  const dens = (u, v) => {
    const wu = (vn(W1, u, v) - 0.5) * 0.045 + (vn(W2, u + 0.3, v) - 0.5) * 0.02, wv = (vn(W1, u + 0.5, v + 0.2) - 0.5) * 0.04 + (vn(W2, u, v + 0.6) - 0.5) * 0.02;
    let d = 0;
    for (const [bx, by, br] of blobs) {
      let du = Math.abs(u + wu - bx), dv = v + wv - by; du = Math.min(du, 1 - du); dv = ((dv + 0.5) % 1 + 1) % 1 - 0.5;
      const q = Math.max(0, 1 - (du * du + dv * dv) / (br * br)); d += q * q;
    }
    return d;
  };
  const ss = (a, b, x) => sm(Math.max(0, Math.min(1, (x - a) / (b - a))));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, d0 = dens(u, v), a = ss(0.30, 0.46, d0);
    const i = (y * N + x) * 4;
    if (a <= 0) { data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; data[i + 3] = 0; continue; }
    const d1 = dens(u + 0.012, v - 0.05), d2 = dens(u + 0.006, v - 0.022), lightRaw = 0.46 + ((d0 - d1) * 2.4 + (d0 - d2) * 1.6) + (d0 - 0.6) * 0.20, lit = ss(0.34, 0.74, lightRaw);
    data[i] = Math.round(176 + 79 * lit); data[i + 1] = Math.round(193 + 59 * lit); data[i + 2] = Math.round(226 + 21 * lit); data[i + 3] = Math.round(255 * a);
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export function initRenderer(canvas) {
  QUALITY.canvasAA = QUALITY.pick === 'fast' && !INK.on; /* comic ink: Ultra-Fast needs the depth buffer for its lines, so it goes through the (bloom-less) post chain instead of an MSAA canvas */ // an MSAA canvas only pays off for the direct-rendering Ultra-Fast tier; the post chain does its own FXAA
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: QUALITY.canvasAA, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); // i3 / Intel UHD target: never render above 1x
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; // Khronos PBR Neutral: ACES skewed saturated cyan/blue towards lilac and sand towards pink
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.matrixAutoUpdate = false; // style5 Y2: the scene never moves; with auto-update on, updateMatrixWorld FORCED a matrix multiply on every node of the scene every frame (~2.4 ms of the Balanced frame in the CDP profile)
  scene.background = new THREE.Color(RPAL.skyHorizon); // R2: the sky dome covers it
  scene.fog = new THREE.FogExp2(RLIGHT.fogColor, 0.0024); // R2: gentle blue-white haze (distant tiles melt into the horizon)

  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 700);
  camera.position.set(0, 20, 40);

  const hemi = new THREE.HemisphereLight(RLIGHT.hemiSky, RLIGHT.hemiGround, RLIGHT.hemiIntensity); scene.add(hemi); // R2: blue sky fill from above, warm sand bounce from below
  const sun = new THREE.DirectionalLight(RLIGHT.sunColor, RLIGHT.sunIntensity); // R2: strong warm key (real.js RLIGHT)
  sun.castShadow = true;
  sun.shadow.mapSize.set(QUALITY.mode === 'fast' ? 1024 : 2048, QUALITY.mode === 'fast' ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -32; sc.right = 32; sc.top = 32; sc.bottom = -32; sc.near = 1; sc.far = 220;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const sunOffset = new THREE.Vector3(78, 54, 46); // ~28 deg elevation: long soft shadows
  QUALITY.renderer = renderer;
  QUALITY.sun = sun;

  // R2 sky dome (not fogged): deep blue gradient (RPAL skyTop -> skyHorizon), painterly streaky clouds from a baked tileable texture projected on a sky plane
  // (perspective streaks towards the horizon, drifting with the wind), warm sun haze, a pale cloud-sea haze below the horizon. An optional equirect panorama replaces all of it.
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(500, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: sunOffset.clone().normalize() }, cTop: { value: new THREE.Color(RPAL.skyTop) }, cHor: { value: new THREE.Color(RPAL.skyHorizon) }, tCloud: { value: skyCloudTex() }, tPano: { value: null }, uPano: { value: 0 }, uT: WIND, uGradeOn: GRADE_ON },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `uniform vec3 sunDir; uniform vec3 cTop; uniform vec3 cHor; uniform sampler2D tCloud; uniform sampler2D tPano; uniform float uPano; uniform float uT; uniform float uGradeOn; varying vec3 vDir;
        void main(){
${INK.on ? INK_SKY : `          vec3 d = normalize(vDir);
          float h = d.y, s = max(dot(d, sunDir), 0.0);
          float t = pow(clamp(h, 0.0, 1.0), 0.55);
          vec3 c = mix(cHor, cTop, smoothstep(0.0, 0.85, t));
          c = mix(c, cTop * vec3(0.78, 0.86, 1.0), smoothstep(0.55, 1.0, t) * 0.55);                // deeper blue near the zenith
          c += vec3(1.0, 0.62, 0.30) * pow(s, 5.0) * 0.20 * (1.0 - smoothstep(0.0, 0.55, h));       // warm haze around the sun
          vec2 cuv = d.xz / (max(h, 0.0) + 0.24) * 0.58 + vec2(uT * 0.0016, uT * 0.0004);                // style2 V2: bigger, fewer clouds, slow drift
          vec4 cl = texture2D(tCloud, cuv);
          vec3 cc = cl.rgb * (1.0 + pow(s, 6.0) * 0.14);                                            // faint brightening towards the sun
          c = mix(c, cc, cl.a * smoothstep(0.012, 0.2, h) * 0.96);
          c = mix(c, pow(vec3(0.84, 0.90, 0.97), vec3(2.2)), smoothstep(0.0, -0.2, h));              // below the tiles: soft pale cloud haze
          float sg = 1.0 - s;                                                                       // style3 W2: the sun is a SOFT GLOW (white-hot core that rolls off smoothly, wide warm halo); the hard disc edge read as a cream pellet
          c += vec3(1.0, 0.88, 0.66) * (pow(s, 90.0) * 0.34 + pow(s, 14.0) * 0.09 + exp(-sg * 700.0) * 0.55) + vec3(1.0, 0.95, 0.80) * (exp(-sg * 4200.0) * 1.5 + exp(-sg * 22000.0) * 1.2);
`}          if (uPano > 0.5) c = texture2D(tPano, vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5)).rgb;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          ${GRADE_GLSL}
        }`,
    }));
  sky.frustumCulled = false;
  // style3 W2 (THE GLOOM): while the camera is OUTSIDE the safe circle the world shifts towards a cool indigo, softly and by depth: the fog (distant things lose their warmth first), the sky gradient and the
  // hemisphere fill. Only uniform values change (no pass, no shader variant), so Ultra-Fast / Balanced cost nothing; the screen-edge vignette is the #stormTint CSS layer. window.__abrGloom(k | null) forces it (QA).
  const GLB = { fog: new THREE.Color(RLIGHT.fogColor), top: sky.material.uniforms.cTop.value.clone(), hor: sky.material.uniforms.cHor.value.clone(), hemi: hemi.color.clone(), hi: RLIGHT.hemiIntensity,
    tFog: new THREE.Color(0x4d4fb4), tTop: new THREE.Color(0x2a2f9a), tHor: new THREE.Color(0x7d7fd6), tHemi: new THREE.Color(0x7c8cf0), k: 0, kA: -1, last: 0, force: null };
  function gloomApply(k) {
    GLB.kA = k;
    scene.fog.color.copy(GLB.fog).lerp(GLB.tFog, 0.45 * k); scene.fog.density = 0.0024 * (1 + 0.4 * k); // style4 X1: 0.55 -> 0.45 / 0.40: distant houses keep their shapes
    sky.material.uniforms.cTop.value.copy(GLB.top).lerp(GLB.tTop, 0.42 * k); sky.material.uniforms.cHor.value.copy(GLB.hor).lerp(GLB.tHor, 0.5 * k);
    hemi.color.copy(GLB.hemi).lerp(GLB.tHemi, 0.3 * k); hemi.intensity = GLB.hi * (1 - 0.06 * k);
    if (scene.background) scene.background.copy(GLB.hor).lerp(GLB.tHor, 0.5 * k);
  }
  function gloomTick() {
    const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - GLB.last) / 1000)); GLB.last = now;
    const m = GLOOM.mesh, cam = QUALITY.camera;
    let kT = 0;
    if (GLB.force !== null) kT = GLB.force; else if (m && m.visible && cam && m.scale.x > 0.5) kT = sstep(m.scale.x - 3, m.scale.x + 9, Math.hypot(cam.position.x - m.position.x, cam.position.z - m.position.z));
    let k = GLB.force !== null ? kT : GLB.k + (kT - GLB.k) * (1 - Math.exp(-dt * 2.2));
    if (Math.abs(k - kT) < 0.003) k = kT;
    GLB.k = k;
    if (Math.abs(k - GLB.kA) > 0.002 || (k === 0 && GLB.kA !== 0)) gloomApply(k);
  }
  try { window.__abrGloom = (k) => { GLB.force = k === null || k === undefined ? null : k; }; } catch (e) { /* no window (node harness) */ }
  sky.renderOrder = 50; // style2 V2: drawn AFTER the opaque world (its depth is 1.0, so early-Z skips every pixel the world already covers instead of shading the whole screen first); transparents still blend over it
  scene.add(sky);
  try { // optional: textures/world.json { "skyPanorama": true } + textures/sky_panorama.jpg (equirectangular) replaces the procedural sky (no request, so no 404, unless the flag is set)
    if (typeof fetch === 'function' && typeof location !== 'undefined' && location.protocol && location.protocol.startsWith('http')) fetch('/textures/world.json').then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (j && j.skyPanorama) new THREE.TextureLoader().load('/textures/sky_panorama.jpg', (t) => { t.colorSpace = THREE.SRGBColorSpace; sky.material.uniforms.tPano.value = t; sky.material.uniforms.uPano.value = 1; });
    }).catch(() => {});
  } catch (e) { /* optional */ }

  function onResize() {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    syncPost();
  }
  window.addEventListener('resize', onResize);

  // gfxC: the shadow frustum follows the player, biased towards where the camera looks, and its centre is snapped to whole shadow-map texels IN LIGHT SPACE
  // (the old snap was in world x/z, which is not the light's axes, so edges crawled). Same lattice every frame = no shimmer while walking or turning.
  const _sc = new THREE.Vector3(), _slx = new THREE.Vector3(), _sly = new THREE.Vector3(), _slz = new THREE.Vector3(), _sf = new THREE.Vector3();
  let fwdX = 0, fwdZ = 0;
  _slz.copy(sunOffset).normalize(); _slx.set(0, 1, 0).cross(_slz).normalize(); _sly.crossVectors(_slz, _slx);
  function followSun(pos) {
    const T = TIER[QUALITY.mode];
    camera.getWorldDirection(_sf); _sf.y = 0;
    const l = _sf.length();
    if (l > 0.3) _sf.multiplyScalar(1 / l); else _sf.set(0, 0, 0);
    fwdX += (_sf.x - fwdX) * 0.06; fwdZ += (_sf.z - fwdZ) * 0.06;
    _sc.set(pos.x + fwdX * T.fwd, pos.y, pos.z + fwdZ * T.fwd);
    const texel = 2 * T.half / sun.shadow.mapSize.x;
    const a = _sc.dot(_slx), b = _sc.dot(_sly);
    _sc.addScaledVector(_slx, Math.round(a / texel) * texel - a).addScaledVector(_sly, Math.round(b / texel) * texel - b);
    sun.target.position.copy(_sc);
    sun.position.copy(_sc).add(sunOffset);
    sky.position.copy(camera.position);
  }
  QUALITY.scene = scene; QUALITY.camera = camera;
  try { window.__abrFollowSun = followSun; } catch (e) { /* no window (node harness) */ } // QA hook: look-pass scripts position the shadow frustum
  try { // r4 perf QA hook: toggles + governor state for the perf probe (not used by the game)
    window.__abrDbg = {
      post: POST, quality: QUALITY, gov: GOV, dyn: DYN, dynApply,
      perf, setQuality(n) { return setQuality(n); },
      bloom(on) { QUALITY.bloomOn = on; QUALITY.bk = QUALITY.bkT = on ? 1 : 0; applyPostTier(); },
      passEnabled(i, on) { if (POST.composer && POST.composer.passes[i]) POST.composer.passes[i].enabled = on; },
      composer(on) { POST.on = on; },
      shadows(on) { sun.castShadow = on; },
      shLod(on, thr) { SHL.on = !!on; if (thr) { const k = SHL.edges.indexOf(thr); if (k >= 0) SHL.k = k; } }, shl: SHL,
      detail(on) { DETAIL_ON.value = on ? 1 : 0; },
      extras(on) { for (const o of QUALITY.extras) o.visible = on; },
      shadowSize(n, half) { const sh = sun.shadow; sh.mapSize.set(n, n); if (sh.map) { sh.map.dispose(); sh.map = null; } if (half) { const c = sh.camera; c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.updateProjectionMatrix(); } },
      radius(r) { sun.shadow.radius = r; },
      every(n) { TIER[QUALITY.mode].every = n; },
      ratio(r) { renderer.setPixelRatio(r); renderer.setSize(window.innerWidth, window.innerHeight, false); syncPost(); },
      collectGpu(on) { GOV.gpuLog = on ? [] : null; },
      info() { return { passes: POST.composer ? POST.composer.passes.map((p) => p.constructor.name + ':' + p.enabled) : null, pr: renderer.getPixelRatio(), shadow: sun.castShadow, map: sun.shadow.mapSize.x, tier: QUALITY.mode, label: perf.label, post: POST.on }; },
    };
  } catch (e) { /* no window */ }
  // gfxA: route renderer.render(scene, camera) through the composer (game.js and the QA harness keep calling renderer.render).
  // r4: also measures the CPU render cost + (when the browser exposes EXT_disjoint_timer_query_webgl2) the GPU time for the governor, and refreshes the Balanced shadow map every 2nd frame.
  const origRender = renderer.render.bind(renderer);
  let gl2 = null, gpuExt = null; const gpuQ = [];
  try { gl2 = renderer.getContext(); gpuExt = gl2.getExtension('EXT_disjoint_timer_query_webgl2'); } catch (e) { gpuExt = null; }
  const gpuBegin = () => { if (!gpuExt || gpuQ.length >= 4) return null; try { const q = gl2.createQuery(); gl2.beginQuery(gpuExt.TIME_ELAPSED_EXT, q); return q; } catch (e) { return null; } };
  const gpuEnd = (q) => {
    try {
      if (q) { gl2.endQuery(gpuExt.TIME_ELAPSED_EXT); gpuQ.push(q); }
      while (gpuQ.length) {
        const e = gpuQ[0];
        if (!gl2.getQueryParameter(e, gl2.QUERY_RESULT_AVAILABLE)) break;
        const dis = gl2.getParameter(gpuExt.GPU_DISJOINT_EXT), ns = gl2.getQueryParameter(e, gl2.QUERY_RESULT);
        gl2.deleteQuery(e); gpuQ.shift();
        if (!dis && ns > 0) { const ms = ns / 1e6; GOV.gpuT += ms; GOV.gpuN++; GOV.gpuLast = ms; if (GOV.gpuLog) GOV.gpuLog.push(ms); dynSample(ms); }
      }
    } catch (e) { gpuExt = null; }
  };
  renderer.render = (s, c) => {
    if (s !== scene || POST.busy) return origRender(s, c); // nested composer passes and anything that is not the main scene
    gloomTick(); // style3 W2
    if (!QUALITY.force && QUALITY.compiling) { if (performance.now() - QUALITY.compileT0 < 3000) return; QUALITY.compiling = false; } // new materials are still compiling in parallel: keep the last frame instead of stalling on the link
    if (!QUALITY.force && scene.children.length !== QUALITY.nChildren && compileNew()) return;
    const t0 = performance.now(), sh = sun.shadow, every = TIER[QUALITY.mode].every;
    if (sun.castShadow && every > 1) { sh.autoUpdate = false; sh.needsUpdate = !sh.map || (QUALITY.frame++ % every) === 0; } else if (!sh.autoUpdate) sh.autoUpdate = true;
    const WLD = !QUALITY.force && !QUALITY.compiling && QUALITY.world && QUALITY.world.cull ? QUALITY.world : null; // style5 Y2: tiles outside the view (and the shadow box) are skipped by the scene walks for this call only
    const culled = WLD ? WLD.cull(c, sun.castShadow && (sh.needsUpdate || sh.autoUpdate)) : null;
    const q = gpuBegin();
    try { // review #5: the culled tiles come back even when a render call throws
    GRADE_ON.value = POST.on && POST.ready ? 0 : 1; // the lite world / sky grade themselves only when the post chain's final pass is not drawing
    if (POST.on && POST.ready) {
      POST.busy = true;
      // style2 V2 (Balanced fps): the frame that refreshes the shadow map is the expensive one (+2.5 ms), the others are cheap, so with a 16.7 ms budget every second frame missed vsync (44 fps, p95 33 ms).
      // The bloom texture is a soft half-resolution blur: on the refresh frame the bloom passes are skipped and the previous bloom is reused (one frame stale = invisible), which evens the two frame types out.
      const skipBloom = !!(POST.bloom && POST.bloom.enabled && sh.needsUpdate && every > 1 && sun.castShadow && POST.bloomN > 3);
      if (skipBloom) POST.bloom.enabled = false;
      try { POST.rp.camera = c; POST.composer.render(); }
      catch (e) { POST.on = false; console.warn('[gfx] composer failed, rendering directly', e && e.message); origRender(s, c); }
      finally { POST.busy = false; if (skipBloom) POST.bloom.enabled = true; else if (POST.bloom && POST.bloom.enabled) POST.bloomN = (POST.bloomN | 0) + 1; }
    } else origRender(s, c);
    } finally { if (culled) WLD.uncull(culled); }
    gpuEnd(q);
    const rdt = performance.now() - t0;
    GOV.busyT += rdt; GOV.busyN++;
    // r5b stutter diagnostics: a render call that took > 50 ms is logged with the programs that were created during it (what linked on the main thread) -> window.__abrSlow (bounded)
    const progs = renderer.info.programs;
    if (progs && progs.length !== SLOW.n) {
      if (rdt > 50 && SLOW.log.length < 40) { const nw = progs.filter((p) => p.id > SLOW.maxId).map((p) => (p.type || '?') + ':' + String(p.cacheKey || '').slice(0, 60)); SLOW.log.push({ t: Math.round(t0), ms: Math.round(rdt), progs: progs.length, added: nw.slice(0, 50), kids: scene.children.length }); }
      SLOW.n = progs.length; for (const p of progs) if (p.id > SLOW.maxId) SLOW.maxId = p.id;
    } else if (rdt > 50 && SLOW.log.length < 40) SLOW.log.push({ t: Math.round(t0), ms: Math.round(rdt), progs: progs ? progs.length : -1, added: [], kids: scene.children.length });
  };
  fx.cam = camera; fx.renderer = renderer;
  fx.init(scene);
  setQuality(QUALITY.pick); // applies the picked tier (pixel ratio, shadows, post) even when it was chosen before the renderer existed
  return { renderer, scene, camera, sun, followSun };
}

// ------------------------------------------------------------------ shader warm-up (r4)
// Programs are compiled in parallel (KHR_parallel_shader_compile) for every object that enters the scene BEFORE its first draw: the first draw of an unseen program would stall the frame
// for 50-400 ms on an iGPU. compileNew() runs when the scene's child count changes (world root, rigs, effects); while new programs are still linking the scene is not redrawn (the last frame stays).
// warmUp() (called at the end of loadModels, under the loading screen) builds every hero / weapon / prop once, compiles them in the render-target context that is really used and draws one throwaway frame.
// r5 (stutter / CPU): three.js draws a transparent DOUBLE-SIDED material in two passes (back faces, front faces) and sets material.needsUpdate = true before each of them, so every such object
// went through getProgram() / getParameters() twice per frame (~20% of the CPU time of a ground frame with loot on the floor: 5 s of 28 s in the profile). Additive / flat decal materials look the
// same in one pass: forceSinglePass keeps the one DoubleSide program and removes the per-frame program lookups.
function singlePass(root) {
  root.traverse((o) => {
    const m = o.material; if (!m) return;
    for (const x of (Array.isArray(m) ? m : [m])) if (x.transparent && x.side === THREE.DoubleSide && !x.forceSinglePass && (x.blending === THREE.AdditiveBlending || x.userData.flatDecal)) x.forceSinglePass = true;
  });
}
// r5: a child whose materials were all prepared for an earlier child (100 loot items at match start share ~10 materials) is not compiled again: compileAsync costs ~1-3 ms per call even when every program exists.
const MSEEN = new WeakMap(); // QUALITY.seen set -> WeakSet of materials already prepared in that render context (a new seen set = a new context = empty)
function compileNew() {
  const R = QUALITY.renderer, scene = QUALITY.scene, camera = QUALITY.camera;
  QUALITY.nChildren = scene.children.length;
  if (!R || !camera || !R.compileAsync) return false;
  if (!QUALITY.seen) QUALITY.seen = new WeakSet();
  let ms = MSEEN.get(QUALITY.seen); if (!ms) { ms = new WeakSet(); MSEEN.set(QUALITY.seen, ms); }
  const list = [];
  for (const ch of scene.children) {
    if (QUALITY.seen.has(ch)) continue;
    QUALITY.seen.add(ch); singlePass(ch);
    let fresh = false;
    ch.traverse((o) => { const m = o.material; if (!m) return; for (const x of (Array.isArray(m) ? m : [m])) if (!ms.has(x)) { ms.add(x); fresh = true; } });
    if (fresh) list.push(ch);
  }
  if (!list.length) return false;
  const before = R.info.programs ? R.info.programs.length : 0, prev = R.getRenderTarget(), ps = [];
  try {
    if (POST.on && POST.ready) R.setRenderTarget(POST.composer.readBuffer); // programs depend on the target (tone mapping / colour space are applied only when drawing to the canvas)
    for (const ch of list) ps.push(R.compileAsync(ch, camera, scene));
  } catch (e) { return false; } finally { R.setRenderTarget(prev); }
  if (!(R.info.programs && R.info.programs.length > before)) return false;
  QUALITY.compiling = true; QUALITY.compileT0 = performance.now(); GOV.load = true;
  const done = () => { QUALITY.compiling = false; };
  Promise.all(ps).then(done, done);
  return true;
}
// Draws the scene once in every render context the governor can switch to, so that a step down never has to link new programs mid-game (that cost 150-700 ms and made the
// governor cascade down the ladder): the post chain with the sun shadow on AND off (a different light/shadow program set), synchronously, under the loading screen.
function warmFrames(scene, camera) {
  const R = QUALITY.renderer, sun = QUALITY.sun; if (!R || !sun) return;
  const post0 = POST.on, cast0 = sun.castShadow, sh = sun.shadow;
  singlePass(scene);
  QUALITY.force = true; QUALITY.compiling = false;
  try {
    R.render(scene, camera); // the current context
    if (POST.ready && POST.on) { // the other shadow state in the same (post chain) context
      sun.castShadow = !cast0; sh.needsUpdate = true; R.render(scene, camera);
    }
  } catch (e) { console.warn('[warm] context frame failed', e && e.message); }
  finally { QUALITY.force = false; POST.on = post0; sun.castShadow = cast0; sh.needsUpdate = true; }
}
async function warmUp(models) {
  // 1) CPU side: bake the merged hero geometry (12 variants) and the weapon templates so the first rig / equip never pays for it
  for (const h of HEROES) for (const v of [0, 1]) { try { disposeCharacter(makeCharacter(models, h.key, '#ffffff', { variant: v })); } catch (e) { console.warn('[warm] hero', h.key, e && e.message); } }
  for (const k of WEAPON_KEYS) { try { rigWeapon(models, k); } catch (e) { console.warn('[warm] weapon', k, e && e.message); } }
  // 2) GPU side
  const R = QUALITY.renderer, scene = QUALITY.scene, camera = QUALITY.camera;
  if (!R || !scene || !camera || QUALITY.warmed) return;
  QUALITY.warmed = true;
  if (POST.promise) { try { await POST.promise; } catch (e) { /* post chain unavailable: direct rendering */ } }
  const g = new THREE.Group(); g.name = 'warmup';
  const put = (f) => { try { const o = f(); if (o) g.add(o); } catch (e) { console.warn('[warm]', e && e.message); } };
  for (const [k, v] of [['nova', 1], ['captain', 0]]) {
    put(() => {
      const r = makeCharacter(models, k, '#ff4f81', { name: 'Warm', variant: v });
      for (const w of WEAPON_KEYS) ensureWeapon(r, w).visible = true;
      r.crown.visible = true; r.glider = makeGlider('#ff4f81'); r.glider.visible = true; r.facing.add(r.glider); r.blob.visible = true; r.contact.visible = true;
      return r.root;
    });
  }
  put(() => makeChest(models, false, 'chest')); put(() => makeChest(models, true, 'pinata'));
  for (const it of [{ k: 'heal' }, { k: 'shield' }, { k: 'shield', small: true }, { k: 'ammo', w: 'ar' }, { k: 'weapon', w: 'ar', rar: 2 }, { k: 'weapon', w: 'sniper', rar: 4 }]) put(() => makeLoot(it));
  for (const m of ['wood', 'brick', 'metal']) { put(() => makeWall(false, m)); put(() => makeFloor(false, m)); put(() => makeRamp(false, m)); }
  put(() => makeWall(true)); put(() => makeFloor(true)); put(() => makeRamp(true)); put(() => makePad(false)); put(() => makePad(true));
  put(() => makeBus()); put(() => makeCake(models)); put(() => makeWeakRing()); put(() => makeStorm());
  g.traverse((o) => { o.frustumCulled = false; });
  singlePass(g);
  camera.updateMatrixWorld(true);
  g.position.copy(camera.position).add(_v1.set(0, 0, -6).applyQuaternion(camera.quaternion));
  scene.add(g);
  if (!QUALITY.seen) QUALITY.seen = new WeakSet();
  QUALITY.seen.add(g); QUALITY.nChildren = scene.children.length;
  const prev = R.getRenderTarget();
  let p = null;
  try { if (POST.on && POST.ready) R.setRenderTarget(POST.composer.readBuffer); p = R.compileAsync(g, camera, scene); } finally { R.setRenderTarget(prev); }
  try { await p; } catch (e) { /* ignore */ }
  // r5b: link the OTHER sun-shadow variant of every program and the post chain's own programs in parallel too, so the synchronous warm frames below find them linked (their first use otherwise blocked ~1 s)
  if (POST.on && POST.ready && QUALITY.sun) {
    const sun = QUALITY.sun, cast0 = sun.castShadow;
    try {
      let p2; try { sun.castShadow = !cast0; R.setRenderTarget(POST.composer.readBuffer); p2 = R.compileAsync(g, camera, scene); } finally { R.setRenderTarget(prev); sun.castShadow = cast0; }
      await p2; await compilePostChain();
    } catch (e) { /* the warm frames below still cover it */ }
  }
  QUALITY.compiling = false;
  warmFrames(scene, camera); // shadow depth variants + post-chain programs, shadow on and off
  scene.remove(g);
  for (const ch of scene.children) QUALITY.seen.add(ch); // everything in the scene was just drawn, so its programs exist
  QUALITY.nChildren = scene.children.length;
  QUALITY.warm = g; // keep the objects (and so their programs) alive
}

// ------------------------------------------------------------------ model loading
const MODEL_FILES = { // the old KayKit characters are no longer downloaded: the heroes are procedural (heroes.js)
  repeater: 'blaster-repeater.glb', blaster: 'blaster.glb',
  tree: 'tree.glb', grassTrees: 'grass-trees-tall.glb', cloud: 'cloud.glb',
  chest: 'chest.glb', chestGold: 'chest_gold.glb',
};
const MODEL_SIZE_HINT = {
  knight: 3659532, barbarian: 3613268, mage: 3589240, rogue: 3616284, repeater: 75560, blaster: 68848,
  tree: 44500, grassTrees: 57144, cloud: 33084, chest: 81412, chestGold: 140140,
};
const MODEL_VERSION = 1;
const STALL_MS = 45000; // slow laptops / busy CPUs can go quiet for a long time; only give up when truly stuck

// Resolves {chars:{knight..}, repeater, blaster, tree, grassTrees, cloud, chest, chestGold}; failures are null.
export async function loadModels(onProgress = () => {}) {
  const loader = new GLTFLoader();
  const keys = Object.keys(MODEL_FILES);
  const loaded = {}, total = {};
  keys.forEach(k => { loaded[k] = 0; total[k] = MODEL_SIZE_HINT[k]; });
  const report = (label) => {
    const l = keys.reduce((s, k) => s + Math.min(loaded[k], total[k]), 0);
    const t = keys.reduce((s, k) => s + total[k], 0);
    onProgress(l / t, label);
  };
  // One shared watchdog: give up only when NO model has made progress for STALL_MS. Per-file timers
  // misfire on slow Wi-Fi, where files wait in the browser's ~6-connections-per-host queue.
  const pending = new Map(); // key -> reject
  let lastAny = performance.now(), lastTick = lastAny;
  const watchdog = setInterval(() => {
    const now = performance.now();
    if (now - lastTick > 700) lastAny = now; // the page itself was busy (parsing/rendering), not the network
    lastTick = now;
    if (pending.size && now - lastAny > STALL_MS) {
      for (const [k, rej] of pending) rej(new Error(`${MODEL_FILES[k]}: no download progress for ${STALL_MS / 1000}s`));
      pending.clear();
    }
  }, 500);
  const tasks = keys.map(k => new Promise((resolve, reject) => {
    pending.set(k, reject);
    const settle = () => { lastAny = performance.now(); return pending.delete(k); }; // false if already given up
    loader.load(`/models/${MODEL_FILES[k]}?v=${MODEL_VERSION}`, (gltf) => {
      if (!settle()) return;
      loaded[k] = total[k];
      report(`Loaded ${MODEL_FILES[k]}`);
      resolve(gltf);
    }, (xhr) => {
      lastAny = performance.now();
      if (xhr.total) total[k] = xhr.total;
      loaded[k] = xhr.loaded;
      report(`Downloading ${MODEL_FILES[k]}…`);
    }, (err) => {
      if (!settle()) return;
      reject(err instanceof Error ? err : new Error(String(err && err.message || err)));
    });
  }));
  const results = await Promise.allSettled(tasks);
  clearInterval(watchdog);
  const out = { chars: {} };
  results.forEach((r, i) => {
    const k = keys[i];
    let v = null;
    if (r.status === 'fulfilled') {
      try { v = CHAR_KEYS.includes(k) ? prepCharTemplate(r.value, k) : r.value; }
      catch (e) { console.warn(`[models] ${k} failed to prepare, using fallback`, e); v = null; }
    } else {
      console.warn(`[models] ${MODEL_FILES[k]} failed, using procedural fallback:`, r.reason && r.reason.message);
    }
    loaded[k] = total[k];
    if (CHAR_KEYS.includes(k)) out.chars[k] = v; else out[k] = v;
  });
  report('Warming up…');
  try { await Promise.race([warmUp(out), new Promise((r) => setTimeout(r, 12000))]); } catch (e) { console.warn('[warm] skipped', e && e.message); }
  report('Ready!');
  return out;
}

// ------------------------------------------------------------------ KayKit character template
const PROP_RE = /sword|shield|axe|mug|spellbook|wand|staff|crossbow|knife|throwable/i;
const HAT_RE = /hat|helmet/i;
const ROLE_RE = {
  idle: /^idle$/i, aim: /^2h_ranged_aiming$/i, run: /^running_a$/i,
  strafeL: /^running_strafe_left$/i, strafeR: /^running_strafe_right$/i, back: /^walking_backwards$/i,
  jump: /^jump_start$/i, fall: /^jump_idle$/i, glide: /^jump_idle$/i, sky: /^jump_idle$/i, land: /^jump_land$/i,
  chop: /^1h_melee_attack_chop$/i,
  shoot: /^2h_ranged_shoot$/i, hit: /^hit_a$/i, dead: /^death_a$/i, cheer: /^cheer$/i,
};

function prepCharTemplate(gltf, key) {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3(), tmp = new THREE.Box3();
  let hand = null, head = null;
  scene.traverse(o => {
    if (o.isBone || o.type === 'Object3D' || o.isObject3D) {
      if (!hand && /handslot.*r|hand.*r/i.test(o.name) && /slot/i.test(o.name)) hand = o.name;
      if (!head && /^head$/i.test(o.name)) head = o.name;
    }
    if (o.isMesh) {
      if (!o.isSkinnedMesh && PROP_RE.test(o.name)) o.visible = false;
      if (o.isSkinnedMesh && o.visible) {
        o.computeBoundingBox();
        tmp.copy(o.boundingBox).applyMatrix4(o.matrixWorld);
        box.union(tmp);
      }
    }
  });
  if (!hand) scene.traverse(o => { if (!hand && /hand.*r/i.test(o.name)) hand = o.name; });
  const height = Math.max(0.5, box.max.y - box.min.y);
  const scale = 1.8 / height;
  const clips = {};
  for (const [role, re] of Object.entries(ROLE_RE)) {
    const c = gltf.animations.find(a => re.test(a.name));
    if (c) clips[role] = c;
    else { console.warn(`[models] ${key}: no clip for "${role}", using clip 0`); clips[role] = gltf.animations[0]; }
  }
  let headTop = 0.35;
  if (head) {
    const hb = scene.getObjectByName(head);
    if (hb) headTop = Math.max(0.15, box.max.y - hb.getWorldPosition(_v1).y) * scale;
  }
  return { key, scene, clips, scale, yOffset: -box.min.y * scale, hand, head, headTop };
}

// ================================================================== heroH5: the user's hero models (public/heroes/<key>_<variant>.glb, guide: HERO_MODELS_GUIDE.md)
// A GLB dropped into public/heroes/ replaces the procedural hero (heroes.js), which stays the automatic fallback: a missing file is normal and silent, a corrupt file logs ONE warning.
// One template per file (parsed once: height normalised, feet on y = 0, centred, clip roles mapped by fuzzy name, root motion stripped, bones found by regex). Every rig is a
// SkeletonUtils.clone that SHARES the geometry and the textures; per rig only the skeleton, the mixer and the (toon) materials exist, so the hit flash lights just that rig.
// The rig is API compatible with the procedural / KayKit rigs (root, facing, wrap, mats, hand, head, headTop, mixer, actions) so animateCharacter / play / triggerAnim keep working.
let HERO_BASE = '/heroes/';
const HERO_VER = 2;
const HERO_TPL = new Map(); // 'captain0' -> template
const HERO_ST = new Map(); // 'captain0' -> 'loading' | 'custom' | 'missing' | 'failed'
export function setHeroModelBase(url) { // tests point this at their own folder; the game uses the default /heroes/
  HERO_BASE = /\/$/.test(url) ? url : url + '/';
  HERO_TPL.clear(); HERO_ST.clear();
}
function heroTplFor(key, v) {
  const t = HERO_TPL.get(key + (v === 1 ? 1 : 0)) || (v === 1 ? HERO_TPL.get(key + 0) : null) || null; // variant 1 falls back to variant 0
  return t && !t.broken ? t : null;
}
// 'custom' (a model is used for this hero/variant) | 'loading' | 'builtin' (the procedural hero)
export function heroModelStatus(key, variant = 0) {
  if (heroTplFor(key, variant === 1 ? 1 : 0)) return 'custom';
  const a = HERO_ST.get(key + 0), b = HERO_ST.get(key + 1);
  return a === 'loading' || (variant === 1 && b === 'loading') ? 'loading' : 'builtin';
}
export function heroModelCounts() { // {custom, loading, failed, missing} over the 12 candidate files
  const c = { custom: 0, loading: 0, failed: 0, missing: 0 };
  for (const s of HERO_ST.values()) c[s] = (c[s] || 0) + 1;
  return c;
}

// ---- clip role mapping (fuzzy, case-insensitive). Roles are the network anim codes (ANIMS) plus the one-shots land / shoot / hit.
const HERO_ROLES = ['idle', 'aim', 'run', 'strafeL', 'strafeR', 'back', 'jump', 'fall', 'glide', 'land', 'shoot', 'hit', 'dead', 'cheer', 'chop', 'sky', 'sprint'];
const HERO_ONE_SHOT = ['jump', 'land', 'shoot', 'hit', 'dead', 'chop'];
// [role, include tiers (first tier with a candidate wins), exclude, prefer]; assigned in this order, a clip serves one role only
const HERO_RULES = [
  ['dead', [/death|dying|\bdie\b|\bdead\b|defeat|knock ?out|\bko\b|killed/], /pose|idle|getting up|get up|stand up/, /death|dying/],
  ['strafeL', [/strafe.*\bleft\b|\bleft\b.*strafe|strafe ?l\b|(run|walk|jog|move|side|step)\w* ?left|left ?(run|walk|jog|side|step)|^left$/], /dodge|roll|turn|punch|attack|hit|death|dying/, /run|strafe/],
  ['strafeR', [/strafe.*\bright\b|\bright\b.*strafe|strafe ?r\b|(run|walk|jog|move|side|step)\w* ?right|right ?(run|walk|jog|side|step)|^right$/], /dodge|roll|turn|punch|attack|hit|death|dying/, /run|strafe/],
  ['back', [/back(ward)?s?\b|reverse|retreat/], /strafe|dodge|flip|hit|death|dying|fall|stand|get up|attack|react|lie|jump/, /walk|run|jog/],
  ['land', [/\bland(ing)?\b|touch ?down/], /death|dying/, /jump|hard/],
  ['jump', [/jump|leap|\bhop\b/], /land|idle|loop|fall|\bair\b|full|down|dodge|dance|flip|attack|joy/, /start|\bup\b|^jump$/],
  ['shoot', [/shoot|\bfir(e|ing)\b|gun ?play|attack ?ranged|ranged ?attack|recoil|\bblast/], /aim|idle|reload|walk|run|strafe|death|hit|react|stand|crouch|fall|spell/, /2h|rifle|gun/],
  ['chop', [/chop|swing|slash|slice|strike|punch|attack|melee|pick ?axe|\baxe\b|swipe|smash|hack/], /ranged|shoot|spin|idle|dual|block|unarmed|kick|reload|hit|death|run|walk|jump/, /chop|swing|slash|attack/],
  ['hit', [/\bhit\b|hit ?[a-z]\b|react|damage|hurt|impact|flinch|pain|stagger/], /attack|chop|shoot|block|dodge|death|dying|dead|pose|ranged|melee|punch|kick|slash|slice|swing/, /hit|react/],
  ['cheer', [/cheer|danc|victory|emote|celebrat|wave|taunt|samba|happy|\bwin\b|salute|clap|\bjoy|hip ?hop|thriller|gangnam|flair/], /pose|death|sad|angry/, /cheer|victory|danc/],
  ['sky', [/sky ?div|skydiv|\bsky\b|free ?fall|\bdiv(e|ing)\b/], /dodge|roll|attack|death/, /sky/],
  ['glide', [/glid|float|\bfly|flying|hover|parachute/], /dodge|attack|death/, /glid/],
  ['fall', [/fall|\bair(borne)?\b|jump ?(idle|loop|air)/], /hit|death|dying|dead|land|get up|stand|knock|back|roll|attack|react|sky|dive|diving/, /idle|loop|fall/],
  ['aim', [/\baim|rifle ?(idle|stand|aim)|shoot(ing)? ?idle|ranged ?idle|gun ?(idle|stand)|(idle|stand) ?(with|holding)? ?(rifle|gun)|pistol ?idle|holding ?(rifle|gun)/], /fire|firing|reload|walk|run|strafe|death|hit|react/, /2h|rifle/],
  ['run', [/\brun|running|jog|sprint/, /walk|move/], /strafe|back|left|right|jump|stop|turn|slide|\bto\b|start|death|attack|hit/, /^run|fast|forward|\ba$/],
  ['idle', [/\bidle\b|breath/, /stand|wait|neutral|\brest\b/], /aim|ranged|rifle|jump|fall|melee|sit|lie|crouch|block|2h|1h|unarmed|dual|pose|spell|dance|happy|sad|angry|weapon|sword|death|dying|walk|run|attack|hit|react|look|talk|yawn/, /idle/],
];
const HERO_FB = { // role -> fallback roles (first one that exists); one-shots without a clip simply play nothing
  aim: ['idle'], run: ['idle'], strafeL: ['run', 'idle'], strafeR: ['run', 'idle'], fall: ['sky', 'idle'], sky: ['fall'], sprint: ['run', 'idle'], glide: ['fall', 'sky'], jump: ['fall'], cheer: ['idle'], dead: ['idle'],
};
function heroClipName(name) { // 'Armature|mixamo.com|Layer0' -> a name worth matching; camelCase split; lower case; words
  const segs = String(name || '').split('|').filter((s) => !/^(layer\d*|mixamo\.?com|armature|action|nla.*)$/i.test(s.trim()));
  const s = (segs.length ? segs[segs.length - 1] : String(name || '')).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return s;
}
// clips: AnimationClip[]; over: {role: 'clip name' | null} from heroes.json. Returns {role: clip} for the roles that have their OWN clip (no fallbacks).
function mapHeroClips(clips, over = {}) {
  const items = clips.map((clip) => { const n = heroClipName(clip.name); return { clip, n, words: n.split(' ').length, raw: String(clip.name).toLowerCase() }; });
  const out = {}, claimed = new Set();
  const byName = (v) => { const q = String(v).toLowerCase(); return items.find((i) => i.raw === q) || items.find((i) => i.n === heroClipName(v)) || items.find((i) => i.raw.includes(q)) || null; };
  for (const role of Object.keys(over || {})) { // explicit overrides first
    const v = over[role]; if (!HERO_ROLES.includes(role)) continue;
    if (v === null || v === false || v === '') { claimed.add(role); continue; } // role disabled: it uses its fallback
    const it = byName(v);
    if (it) { out[role] = claimed.has(it.clip) || Object.values(out).includes(it.clip) ? it.clip.clone() : it.clip; claimed.add(it.clip); claimed.add(role); }
    else console.warn(`[heroes] heroes.json: no clip named "${v}" for ${role}`);
  }
  for (const [role, tiers, ex, pref] of HERO_RULES) {
    if (out[role] || claimed.has(role)) continue;
    let pick = null;
    for (const inc of tiers) {
      let bs = -1e9;
      for (const it of items) {
        if (claimed.has(it.clip) || !inc.test(it.n) || ex.test(it.n)) continue;
        const s = (it.words <= 2 ? 3 : 0) + (pref.test(it.n) ? 2 : 0) - it.n.length * 0.01;
        if (s > bs) { bs = s; pick = it; }
      }
      if (pick) break;
    }
    if (pick) { out[role] = pick.clip; claimed.add(pick.clip); }
  }
  if (!out.idle && !claimed.has('idle')) { const it = items.find((i) => !claimed.has(i.clip) && !/pose/.test(i.n)); if (it) out.idle = it.clip; } // last resort: any unclaimed clip
  return out;
}
// the role -> {clip, rev, alias} table of one template: own clips + fallbacks (private clones where an action must not be shared: reversed run, aliased one-shots)
function heroRoleTable(direct) {
  const T = {};
  for (const r of HERO_ROLES) if (direct[r]) T[r] = { clip: direct[r], rev: false, alias: false };
  for (const r of ['aim', 'run', 'strafeL', 'strafeR', 'fall', 'sky', 'glide', 'jump', 'cheer', 'dead', 'sprint']) {
    if (T[r]) continue;
    for (const f of HERO_FB[r]) if (T[f]) { T[r] = { clip: HERO_ONE_SHOT.includes(r) ? T[f].clip.clone() : T[f].clip, rev: false, alias: true }; break; }
  }
  if (!T.back && direct.run) T.back = { clip: direct.run.clone(), rev: true, alias: true }; // walking backwards = the run clip played in reverse
  return T;
}
// root motion: the hips / root bones keep their height (y) and rotation, but x / z stay where frame 0 puts them, so a hero never slides away from (or drifts off) its rig root
function heroStripRootMotion(clip, names) {
  if (clip.userData && clip.userData.rmStripped) return 0;
  let n = 0;
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.');
    if (dot < 0 || t.name.slice(dot + 1) !== 'position' || !names.has(t.name.slice(0, dot)) || t.values.length < 6) continue;
    const v = t.values, x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
    n++;
  }
  clip.userData = clip.userData || {}; clip.userData.rmStripped = true;
  return n;
}
const HERO_BONE_RE = {
  hand: [[/righthand$/, /(handr|rhand|handright)$/], /slot|ik|end|twist|thumb|index|middle|ring|pinky|finger|prop|weapon/],
  handL: [[/lefthand$/, /(handl|lhand|handleft)$/], /slot|ik|end|twist|thumb|index|middle|ring|pinky|finger|prop|weapon/],
  head: [[/^(mixamorig|bip0*1|bip)?head$/, /head$/], /top|end|tip|nub|ik|fore|ahead/],
  spine: [[/(upperchest|spine2|spine02|spine3|spine03)$/, /chest$/, /(spine1|spine01)$/, /spine$/], /ik|twist/],
  hips: [[/(hips|pelvis)$/], /ik/],
};
function heroFindBone(nodes, which, byName) {
  if (byName) { const q = String(byName).toLowerCase().replace(/[^a-z0-9]/g, ''); const i = nodes.findIndex((o) => !o.isMesh && o.name.toLowerCase().replace(/[^a-z0-9]/g, '') === q); if (i >= 0) return i; }
  const [tiers, ex] = HERO_BONE_RE[which];
  for (const bonesOnly of [true, false]) for (const re of tiers) for (let i = 0; i < nodes.length; i++) {
    const o = nodes[i];
    if (o.isMesh || o.isLight || o.isCamera || (bonesOnly && !o.isBone)) continue;
    const n = o.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (re.test(n) && !ex.test(n)) return i;
  }
  return -1;
}
// skinned parts that share a material and a skeleton (head / body / arms exported as separate meshes) become ONE skinned mesh = one draw call
function heroMergeSkins(scene, hide) {
  scene.updateMatrixWorld(true);
  const groups = new Map();
  scene.traverse((o) => {
    if (!o.isSkinnedMesh || Array.isArray(o.material) || (hide && hide.test(o.name)) || !o.skeleton) return;
    const k = [o.material.uuid, o.skeleton.uuid, o.parent ? o.parent.uuid : '', o.bindMatrix.elements.join(','), o.matrix.elements.join(','), o.geometry.index ? 1 : 0, o.geometry.morphTargetsRelative ? 1 : 0].join('|');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(o);
  });
  let merged = 0;
  for (const list of groups.values()) {
    if (list.length < 2 || list.some((m) => Object.keys(m.geometry.morphAttributes).length)) continue;
    try {
      const g = mergeGeometries(list.map((m) => m.geometry), false);
      if (!g) continue;
      list[0].geometry = g;
      for (let i = 1; i < list.length; i++) list[i].removeFromParent();
      merged += list.length - 1;
    } catch (e) { /* keep the parts separate */ }
  }
  return merged;
}
// natural ground speed of a locomotion clip = how fast the planted foot moves back (stance = lowest part of the foot's height range): playing the clip at (real speed / this)
// keeps the feet on the ground instead of sliding. Measured on a scratch clone, 24 samples per clip.
function heroClipSpeeds(tpl, clips) {
  const body = SkeletonUtils.clone(tpl.scene), holder = new THREE.Group(), nodes = [];
  holder.rotation.y = tpl.yaw; holder.scale.setScalar(tpl.scale); holder.add(body); body.traverse((o) => nodes.push(o));
  const nm = (o) => o.name.toLowerCase().replace(/[^a-z0-9]/g, '');
  const feet = nodes.filter((o) => o.isBone && /(foot|ankle)/.test(nm(o)) && !/toe|end|ik|twist|slot|heel/.test(nm(o))).slice(0, 4);
  const out = new Map();
  if (!feet.length) return out;
  const mixer = new THREE.AnimationMixer(body), p = new THREE.Vector3();
  for (const clip of clips) {
    if (out.has(clip)) continue;
    mixer.stopAllAction(); mixer.clipAction(clip).play();
    const N = 24, dt = clip.duration / N, pos = feet.map(() => []);
    for (let i = 0; i <= N; i++) { mixer.setTime(i * dt); holder.updateMatrixWorld(true); feet.forEach((f, k) => { f.getWorldPosition(p); pos[k].push([p.x, p.y, p.z]); }); }
    let sum = 0, n = 0;
    pos.forEach((P) => {
      const ys = P.map((v) => v[1]), lo = Math.min(...ys), hi = Math.max(...ys), thr = lo + 0.35 * (hi - lo);
      for (let i = 1; i < P.length; i++) if (P[i][1] <= thr && P[i - 1][1] <= thr) { sum += Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]) / dt; n++; }
    });
    out.set(clip, n ? sum / n : 0);
  }
  mixer.stopAllAction(); mixer.uncacheRoot(body);
  return out;
}
function prepHeroTemplate(gltf, key, variant, cfg) {
  const scene = gltf.scene || (gltf.scenes && gltf.scenes[0]);
  if (!scene) throw new Error('the file has no scene');
  const name = `${key}_${variant}`, hide = cfg.hide ? new RegExp(cfg.hide, 'i') : null;
  const merged = heroMergeSkins(scene, hide);
  const nodes = []; let tris = 0, skinned = 0;
  scene.traverse((o) => {
    nodes.push(o);
    if (!o.isMesh) return;
    if (hide && hide.test(o.name)) { o.visible = false; return; }
    const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    if (o.isSkinnedMesh) skinned++;
  });
  if (!tris) throw new Error('the file has no visible mesh');
  // normalise: bounding box of the rest pose (after the yaw override), feet to y = 0, x / z centre to 0, height to cfg.height (default 1.9 m)
  const yaw = Number(cfg.yaw) || 0, holder = new THREE.Group();
  holder.rotation.y = yaw; holder.add(scene); holder.updateMatrixWorld(true);
  const box = new THREE.Box3(), tmp = new THREE.Box3();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    for (let p = o; p; p = p.parent) if (!p.visible) return;
    if (o.isSkinnedMesh) { o.computeBoundingBox(); tmp.copy(o.boundingBox); } else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); tmp.copy(o.geometry.boundingBox); }
    box.union(tmp.applyMatrix4(o.matrixWorld));
  });
  const h = box.max.y - box.min.y;
  if (!(h > 0.01) || !isFinite(h)) { holder.remove(scene); throw new Error('the model has no size'); }
  const height = Number(cfg.height) > 0 ? Number(cfg.height) : 1.9;
  const scale = (height / h) * (Number(cfg.scale) > 0 ? Number(cfg.scale) : 1);
  const pos = [-((box.min.x + box.max.x) / 2) * scale, -box.min.y * scale, -((box.min.z + box.max.z) / 2) * scale];
  scene.traverse((o) => { // fixed, generous culling sphere (the pose moves the vertices): shared by every clone
    if (o.isSkinnedMesh) { o.computeBoundingSphere(); o.boundingSphere.radius = o.boundingSphere.radius * 1.6 + 0.01; }
    if (o.isMesh) for (const m of (Array.isArray(o.material) ? o.material : [o.material])) for (const k of ['map', 'normalMap']) if (m[k]) m[k].anisotropy = 4;
  });
  const idx = { hand: heroFindBone(nodes, 'hand', cfg.hand), head: heroFindBone(nodes, 'head', cfg.head), spine: heroFindBone(nodes, 'spine', cfg.spine), hips: heroFindBone(nodes, 'hips', cfg.hips), handL: heroFindBone(nodes, 'handL', cfg.handL) };
  if (idx.hips < 0) idx.hips = nodes.findIndex((o) => o.isBone && !(o.parent && o.parent.isBone));
  const headTop = idx.head >= 0 ? Math.min(1, Math.max(0.08, (box.max.y - nodes[idx.head].getWorldPosition(_v1).y) * scale)) : height * 0.07;
  const boneNames = new Set(); let shY = 0, pelLen = 0; // style6 Z2: the UBC (Quaternius Universal Base Characters) skeleton is animated by the layered controller (heroAnim.js UbcCtl) from the shared clip pack
  for (const o of nodes) { if (o.isBone) boneNames.add(o.name); if (o.name === 'upperarm_l') shY = o.getWorldPosition(_v1).y; if (o.name === 'pelvis') pelLen = o.position.length(); }
  const ual = isUbcSkeleton(boneNames) && cfg.ual !== false;
  holder.remove(scene);
  // clips
  const clips = (gltf.animations || []).filter((c) => c.tracks.length && c.duration > 0.01);
  const direct = mapHeroClips(clips, cfg.clips || {});
  const rm = new Set();
  nodes.forEach((o, i) => { if ((o.isBone && !(o.parent && o.parent.isBone)) || i === idx.hips || /^(root|armature|reference|motion|cog|master|bip0*1)$/i.test(o.name)) rm.add(o.name); });
  for (const c of Object.values(direct)) heroStripRootMotion(c, rm);
  const table = heroRoleTable(direct);
  const tplRef = { scene, yaw, scale, idx };
  const loco = ['run', 'strafeL', 'strafeR', 'back'].filter((r) => table[r] && !table[r].rev).map((r) => table[r].clip), sp = loco.length ? heroClipSpeeds(tplRef, loco) : new Map();
  const spd = (r) => { const e = table[r] ? sp.get(table[r].clip) : 0; return e > 0 ? Math.min(9, Math.max(1, e)) : 0; };
  const cfgRun = Number(cfg.runSpeed) > 0 ? Number(cfg.runSpeed) : 0, runRef = cfgRun || spd('run') || 5;
  const ref = { run: runRef, strafeL: cfgRun || spd('strafeL') || runRef, strafeR: cfgRun || spd('strafeR') || runRef, back: cfgRun || spd('back') || runRef };
  const mapped = HERO_ROLES.filter((r) => direct[r]), missing = HERO_ROLES.filter((r) => !direct[r]);
  const spineName = idx.spine >= 0 ? nodes[idx.spine].name : null;
  const spineAnimated = !!spineName && Object.values(table).some((e) => e.clip.tracks.some((t) => t.name.startsWith(spineName + '.')));
  const nm = (i) => (i >= 0 ? nodes[i].name : 'NOT FOUND');
  console.log(`[heroes] ${name}.glb: ${Math.round(tris)} tris, ${skinned} skinned mesh${skinned === 1 ? '' : 'es'}${merged ? ` (${merged} merged)` : ''}, ${clips.length} clip${clips.length === 1 ? '' : 's'}; mapped ${mapped.length}: ${mapped.map((r) => `${r}=${direct[r].name}`).join(', ') || 'none'}; missing ${missing.length}: ${missing.map((r) => r + (table[r] ? '(fallback)' : '')).join(', ') || 'none'}; run speed ${runRef.toFixed(1)} m/s${cfgRun ? ' (heroes.json)' : spd('run') ? ' (measured)' : ' (default)'}; hand ${nm(idx.hand)}, head ${nm(idx.head)}, spine ${nm(idx.spine)}`);
  const wo = Array.isArray(cfg.weaponOffset) && cfg.weaponOffset.length === 3 ? cfg.weaponOffset.map(Number) : null;
  return { key, variant, name, scene, table, direct, mapped, missing, yaw, scale, pos, height: height * (Number(cfg.scale) > 0 ? Number(cfg.scale) : 1), headTop, idx, tris, skinned, clipCount: clips.length,
    spineAnimated, ref, runSpeed: runRef, runAuto: !cfgRun && !!spd('run'), wofs: wo, armIK: cfg.armIK !== false, hasAim: !!direct.aim, broken: false, ual, pelLen, gripY: ual ? pos[1] + scale * shY + 0.5 : 0 };
}
// per-rig toon copy of a glTF material: same texture objects (shared), the rim light takes the player colour, emissive is free for the hit flash
function heroToon(src, color) {
  const m = toon({ map: src.map || null, color: src.color ? src.color.clone() : new THREE.Color(0xffffff), transparent: !!src.transparent, opacity: src.opacity === undefined ? 1 : src.opacity,
    alphaTest: src.alphaTest || 0, side: src.side, vertexColors: !!src.vertexColors, alphaMap: src.alphaMap || null, normalMap: src.normalMap || null });
  if (src.normalMap && src.normalScale) m.normalScale.copy(src.normalScale);
  m.name = src.name;
  return TOY3.withCamFade(addRim(m, color, 0.4), 'near'); // same rim light as the world (procedural hero 0.45); style6 Z1: + the round-5 camera fade (heroMat does the same for the procedural heroes)
}
function buildGlbHeroBody(tpl, color) {
  const body = SkeletonUtils.clone(tpl.scene);
  const nodes = []; body.traverse((o) => nodes.push(o));
  const mats = [], cache = new Map(), skins = [];
  const conv = (m) => { let t = cache.get(m); if (!t) { t = heroToon(m, color); cache.set(m, t); mats.push(t); } return t; };
  for (const o of nodes) {
    if (!o.isMesh) continue;
    if (o.isSkinnedMesh) skins.push(o);
    if (!o.visible) continue;
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
    o.castShadow = true; o.receiveShadow = false; o.raycast = () => {};
  }
  const wrap = new THREE.Group(), holder = new THREE.Group();
  holder.rotation.y = tpl.yaw; holder.scale.setScalar(tpl.scale); holder.position.set(tpl.pos[0], tpl.pos[1], tpl.pos[2]);
  holder.add(body); wrap.add(holder);
  const mixer = new THREE.AnimationMixer(body), actions = {};
  for (const role of HERO_ROLES) {
    const e = tpl.table[role]; if (!e) continue;
    const a = mixer.clipAction(e.clip);
    if (HERO_ONE_SHOT.includes(role)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    if (e.rev) a._rev = true;
    actions[role] = a;
  }
  let ctl = null, cb = null;
  if (tpl.ual && ANIM_PACK) { try { ctl = makeUbcCtl(tpl, mixer); const fb = (n) => body.getObjectByName(n); cb = { pelvis: fb('pelvis'), sp: [fb('spine_01'), fb('spine_02'), fb('spine_03'), fb('neck_01')] }; } catch (e) { ctl = null; console.warn('[anim] ' + tpl.name + ': the animation controller could not be built (' + (e && e.message) + '); using the embedded clips'); } }
  const at = (i) => (i >= 0 ? nodes[i] : null);
  let head = at(tpl.idx.head);
  if (!head) { head = new THREE.Object3D(); head.position.set(0, tpl.height * 0.93, 0); wrap.add(head); }
  const hand = at(tpl.idx.hand), spine = at(tpl.idx.spine);
  // arm chain for the IK: forearm / upper arm found by name between the hand and the shoulder (wrist and twist bones in between are fine), else the two parents of the hand
  const nn = (o) => o.name.toLowerCase().replace(/[^a-z0-9]/g, ''), FORE = /(forearm|lowerarm|lowarm|elbow)(r|l|right|left)?$/, UPPER = /(upperarm|uparm|arm)(r|l|right|left)?$/;
  const arm = (h) => {
    if (!h) return null;
    let f = null, u = null;
    for (let p = h.parent, n = 0; p && p.isBone && n < 4 && !f; p = p.parent, n++) if (FORE.test(nn(p))) f = p;
    if (f) for (let p = f.parent, n = 0; p && p.isBone && n < 3 && !u; p = p.parent, n++) if (UPPER.test(nn(p)) && !FORE.test(nn(p))) u = p;
    if (!f || !u) { f = h.parent && h.parent.isBone ? h.parent : null; u = f && f.parent && f.parent.isBone ? f.parent : null; }
    return u && f ? { u, f, h } : null;
  };
  return { wrap, mats, mixer, actions, hand, head, headTop: tpl.headTop,
    glb: { tpl, body, holder, skins, spine, spineQ: spine ? spine.quaternion.clone() : null, armR: arm(hand), armL: arm(at(tpl.idx.handL)), lx: null, lz: null, spd: 0, aimK: 0, ikK: 0, dT: 0, ctl, cb, glK: 0 } };
}
function disposeHeroRig(rig) {
  const g = rig.glb;
  for (const m of g.skins) if (m.skeleton) m.skeleton.dispose(); // bone textures; the geometry and the textures belong to the template
  if (rig.mixer) { rig.mixer.stopAllAction(); rig.mixer.uncacheRoot(g.body); }
}
// ---- style6 Z2: the layered controller of a UBC hero (shared clip pack): natural gait speeds are measured once per template from the planted ball bone of the mannequin
let _UFK = null;
function makeUbcCtl(tpl, mixer) {
  const pack = ANIM_PACK; if (!_UFK || _UFK.pack !== pack) _UFK = { pack, fk: makeFK(pack) };
  const fk = _UFK.fk;
  if (!tpl.ualInfo) {
    const pi = pack.idx.get('pelvis'), mp = Math.hypot(pack.bindP[pi * 3], pack.bindP[pi * 3 + 1], pack.bindP[pi * 3 + 2]), nat = {}, phase = {};
    for (const [g, c] of [['walk', 'Walk_Loop'], ['jog', 'Jog_Fwd_Loop'], ['sprint', 'Sprint_Loop']]) { const cl = pack.clips.get(c); nat[g] = Math.max(0.3, ubcNat(pack, fk, cl) * tpl.scale); phase[g] = (((gaitPhaseFrame(pack, fk, cl) % cl.n) + cl.n) % cl.n) / cl.n; }
    tpl.ualInfo = { posScale: tpl.pelLen > 0 ? tpl.pelLen / mp : 1, nat, phase };
  }
  return new UbcCtl(pack, mixer, tpl.ualInfo);
}
const _CTL_ROLES = new Set(['jump', 'fall', 'glide', 'sky', 'land', 'cheer', 'dead']);
function heroCtlStep(rig, state, role, dt) {
  const g = rig.glb, p = rig.root.position, c = g.ctl;
  let vx = 0, vz = 0, has = false;
  if (g.lx === null) { g.lx = p.x; g.lz = p.z; }
  if (dt > 0) { vx = (p.x - g.lx) / dt; vz = (p.z - g.lz) / dt; has = true; g.spd += (Math.min(14, Math.hypot(vx, vz)) - g.spd) * Math.min(1, dt * 8); }
  g.lx = p.x; g.lz = p.z;
  const yaw = state.yaw || 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw), d = Math.hypot(vx, vz) || 1;
  const cr = _CTL_ROLES.has(role) ? role : 'ground';
  const aim = state.alive !== false && cr === 'ground' && !!state.weapon && role !== 'chop';
  c.update(dt, { role: cr, speed: g.spd, fwd: (vx * fx + vz * fz) / d, left: (vx * fz - vz * fx) / d, aim, pitch: state.pitch || 0, hasPos: has && g.spd > 0.4, th: Math.atan2(vx, vz) });
  rig.wrap.rotation.z = c.lean;
}
const _yq = new THREE.Quaternion(), _yaxis = new THREE.Vector3(0, 1, 0);
function heroYawBone(b, ang) { // rotate a bone about the world up axis and keep its local quaternion consistent
  if (!b || !b.parent) return;
  b.getWorldQuaternion(_q2); _q2.premultiply(_yq.setFromAxisAngle(_yaxis, ang)); b.quaternion.copy(b.parent.getWorldQuaternion(_q3).invert()).multiply(_q2); b.updateMatrixWorld(true);
}

// ---- per-frame hero hooks (called from animateCharacter around mixer.update)
// run / strafe / back clips play at the speed the hero really moves (feet do not slide); the reference is the clip's natural ground speed (measured from its planted foot, heroes.json runSpeed overrides)
function heroGlbSpeed(rig, role, dt) {
  const g = rig.glb, p = rig.root.position;
  if (g.lx === null) { g.lx = p.x; g.lz = p.z; }
  if (dt > 0) { const inst = Math.min(14, Math.hypot(p.x - g.lx, p.z - g.lz) / dt); g.spd += (inst - g.spd) * Math.min(1, dt * 8); }
  g.lx = p.x; g.lz = p.z;
  if (role !== 'run' && role !== 'sprint' && role !== 'strafeL' && role !== 'strafeR' && role !== 'back') return;
  const a = rig.actions[role]; if (!a) return;
  a.setEffectiveTimeScale((a._rev ? -1 : 1) * (g.spd > 0.4 ? Math.min(2, Math.max(0.5, g.spd / (g.tpl.ref[role] || g.tpl.runSpeed))) : 1)); // (style6 Z2: 'sprint' = the run clip at sprint speed)
}
// rotate `bone` (world delta from curDir to newDir) and keep its local quaternion consistent
function heroTurnBone(bone, curDir, newDir, k) {
  _q1.setFromUnitVectors(curDir, newDir);
  bone.getWorldQuaternion(_q2).premultiply(_q1);
  if (bone.parent) _q2.premultiply(bone.parent.getWorldQuaternion(_q3).invert());
  if (k < 1) bone.quaternion.slerp(_q2, k); else bone.quaternion.copy(_q2);
  bone.updateMatrixWorld(true);
}
const _ikS = new THREE.Vector3(), _ikE = new THREE.Vector3(), _ikH = new THREE.Vector3(), _ikA = new THREE.Vector3(), _ikP = new THREE.Vector3(), _ikN = new THREE.Vector3(), _ikD = new THREE.Vector3(), _ikD2 = new THREE.Vector3();
// two-bone arm IK in world space (bone axes do not matter: the bone direction is the vector to its child), pole = where the elbow points
function heroArmIK(arm, T, pole, k) {
  arm.u.getWorldPosition(_ikS); arm.f.getWorldPosition(_ikE); arm.h.getWorldPosition(_ikH);
  const L1 = _ikS.distanceTo(_ikE), L2 = _ikE.distanceTo(_ikH);
  if (L1 < 1e-4 || L2 < 1e-4) return;
  _ikA.subVectors(T, _ikS); const d = _ikA.length(); if (d < 1e-4) return;
  const dm = Math.min(d, (L1 + L2) * 0.995); _ikA.divideScalar(d);
  const a = (L1 * L1 - L2 * L2 + dm * dm) / (2 * dm), hh = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _ikP.copy(pole).addScaledVector(_ikA, -pole.dot(_ikA)); if (_ikP.lengthSq() < 1e-6) _ikP.set(0, -1, 0); _ikP.normalize();
  _ikN.copy(_ikS).addScaledVector(_ikA, a).addScaledVector(_ikP, hh); // new elbow
  heroTurnBone(arm.u, _ikD.subVectors(_ikE, _ikS).normalize(), _ikD2.subVectors(_ikN, _ikS).normalize(), k);
  arm.f.getWorldPosition(_ikE); arm.h.getWorldPosition(_ikH);
  _ikN.copy(_ikS).addScaledVector(_ikA, dm); // the reachable target
  heroTurnBone(arm.f, _ikD.subVectors(_ikH, _ikE).normalize(), _ikD2.subVectors(_ikN, _ikE).normalize(), k);
}
const _gunKeys = new Set(['ar', 'sg', 'smg', 'sniper', 'gold', 'arc', 'pistol']);
const _ikT = new THREE.Vector3(), _ikPole = new THREE.Vector3(), _ikDir = new THREE.Vector3(), _ikLat = new THREE.Vector3();
// after mixer.update: aim pitch follows on the spine, arms hold the gun when a gun is equipped, procedural fall-over when the model has no death clip
function heroGlbAfter(rig, state, role, dt) {
  const g = rig.glb, alive = state.alive !== false;
  const aimRole = alive && role !== 'dead' && role !== 'sky' && role !== 'glide' && role !== 'cheer';
  const gun = aimRole && !!state.weapon && _gunKeys.has(state.weapon);
  g.aimK += (((aimRole && state.weapon) ? 1 : 0) - g.aimK) * Math.min(1, dt * 10);
  g.ikK += ((gun && g.tpl.armIK && g.armR && g.tpl.clipCount > 0 ? 1 : 0) - g.ikK) * Math.min(1, dt * 12);
  const ctl = g.ctl, pitching = g.spine && g.aimK > 0.01 && !ctl, ik = g.ikK > 0.01 && !(ctl && ctl.ov.build);
  if (ctl && Math.abs(ctl.psi) > 0.01) { rig.root.updateMatrixWorld(true); heroYawBone(g.cb.pelvis, ctl.psi); g.cb.sp.forEach((b, i) => heroYawBone(b, -ctl.psi * [0.35, 0.3, 0.25, 0.1][i])); } // orientation warp: legs along the movement, chest on the aim line
  if (pitching || ik) rig.root.updateMatrixWorld(true);
  if (pitching) {
    const sp = g.spine;
    if (!g.tpl.spineAnimated) sp.quaternion.copy(g.spineQ); // a bone no clip drives would accumulate the offset
    _ikLat.set(1, 0, 0).applyQuaternion(rig.facing.getWorldQuaternion(_q2)); // the hero's lateral axis (model faces +Z inside facing)
    _ikLat.applyQuaternion(sp.parent.getWorldQuaternion(_q3).invert());
    sp.quaternion.premultiply(_q1.setFromAxisAngle(_ikLat, -Math.max(-1.1, Math.min(1.1, state.pitch || 0)) * 0.42 * g.aimK));
    sp.updateMatrixWorld(true);
  }
  if (ik) {
    const A = g.armR, yaw = state.yaw || 0, cp = Math.cos(state.pitch || 0);
    A.u.getWorldPosition(_ikS);
    if (state.aimPoint) _ikDir.subVectors(state.aimPoint, _ikS).normalize();
    else _ikDir.set(-Math.sin(yaw) * cp, Math.sin(state.pitch || 0), -Math.cos(yaw) * cp);
    _ikLat.set(Math.cos(yaw), 0, -Math.sin(yaw)); // the hero's right-hand side (yaw 0 looks toward -Z, right = +X)
    const reach = _ikS.distanceTo(A.f.getWorldPosition(_ikE)) + _ikE.distanceTo(A.h.getWorldPosition(_ikH));
    if (reach > g.tpl.height * 0.08 && reach < g.tpl.height * 0.7) { // a plausible arm (else the bone detection picked something odd: leave the animation alone)
      const one = state.weapon === 'pistol';
      _ikT.copy(_ikS).addScaledVector(_ikDir, reach * (one ? 0.9 : 0.78)).addScaledVector(_ikLat, one ? 0.03 : -0.1); _ikT.y -= 0.12;
      _ikPole.set(0, -1, 0).addScaledVector(_ikLat, 0.9);
      heroArmIK(A, _ikT, _ikPole, g.ikK);
      if (g.armL && !one) { // the left hand holds the front of the gun, ahead of the right hand
        _ikT.addScaledVector(_ikDir, reach * 0.36); _ikT.y += 0.02;
        _ikPole.set(0, -1, 0).addScaledVector(_ikLat, -0.9);
        heroArmIK(g.armL, _ikT, _ikPole, g.ikK);
      }
    }
  }
  // no death clip: topple backwards like the procedural hero
  if (ctl) { // glide hold: both hands on the glider bar (mocap legs + torso, the arms are solved onto the grips)
    g.glK += ((role === 'glide' && rig.glider && rig.glider.visible && g.armR && g.armL ? 1 : 0) - g.glK) * Math.min(1, dt * 9);
    if (g.glK > 0.01) {
      rig.root.updateMatrixWorld(true); rig.glider.updateMatrixWorld(true);
      _ikLat.set(1, 0, 0).applyQuaternion(rig.facing.getWorldQuaternion(_q2));
      rig.glider.localToWorld(_ikT.set(-0.25, 0, 0)); _ikPole.set(0, -0.8, 0).addScaledVector(_ikLat, 0.6); heroArmIK(g.armR, _ikT, _ikPole, g.glK); // hero right = model -X
      rig.glider.localToWorld(_ikT.set(0.25, 0, 0)); _ikPole.set(0, -0.8, 0).addScaledVector(_ikLat, -0.6); heroArmIK(g.armL, _ikT, _ikPole, g.glK);
    }
  }
  const proc = role === 'dead' && !g.tpl.direct.dead && !ctl;
  if (proc) { g.dT = Math.min(1, g.dT + dt / 0.4); const e = 1 - Math.pow(1 - g.dT, 2); rig.wrap.rotation.x = -Math.PI / 2 * e; rig.wrap.position.y = 0.16 * e; }
  else if (g.dT > 0) { g.dT = 0; rig.wrap.rotation.x = 0; rig.wrap.position.y = 0; }
}

// ---- style6 Z2: the animation pack (public/anim/ual-pack.bin, ~0.5 MB, CC0 Quaternius UAL 1 + 2, 24 clips). Loaded once behind the loading screen; the code-built heroes get their mocap tables baked from it
// (heroes.js installHeroMocap, ~0.1 s for all six), the UBC heroes bind its clips by bone name (heroAnim.js ubcClip). A missing / broken pack is silent: everything stays procedural.
let ANIM_PACK = null, ANIM_PACK_P = null;
export function getAnimPack() { return ANIM_PACK; }
export function loadAnimPack(url = '/anim/ual-pack.bin') {
  if (ANIM_PACK_P) return ANIM_PACK_P;
  ANIM_PACK_P = (async () => {
    try {
      initHeroAnim(THREE);
      const pack = await fetchAnimPack(url + '?v=1');
      installHeroMocap(THREE, pack);
      ANIM_PACK = pack;
      return pack;
    } catch (e) { console.warn('[anim] animation pack not available; procedural animation stays (' + String(e && e.message || e).slice(0, 100) + ')'); return null; }
  })();
  return ANIM_PACK_P;
}
export { HERO_TUNE, heroMocapInfo };

// ---- loading: public/heroes/<key>_<variant>.glb (12 candidates, fetched in parallel, parsed one after the other so the page never freezes for long)
export async function loadHeroModels(onProgress = null, onHero = null) {
  const jobs = [];
  for (const k of CHAR_KEYS) for (const v of [0, 1]) { jobs.push({ k, v, id: k + v, name: `${k}_${v}`, f: 0 }); HERO_ST.set(k + v, 'loading'); }
  const base = HERO_BASE;
  const report = (label) => { if (onProgress) { try { onProgress(jobs.reduce((s, j) => s + j.f, 0) / jobs.length, label); } catch (e) { /* UI only */ } } };
  const cfgP = (async () => {
    try {
      const r = await fetch(`${base}heroes.json?v=${HERO_VER}`);
      if (!r.ok) return {};
      const txt = await r.text();
      if (/^\s*</.test(txt)) return {};
      try { const j = JSON.parse(txt); return j && typeof j === 'object' ? j : {}; } catch (e) { console.warn('[heroes] heroes.json is not valid JSON; ignoring it'); return {}; }
    } catch (e) { return {}; }
  })();
  const read = async (res, j) => { // streams the body for the progress bar
    const tot = Number(res.headers.get('content-length')) || 0;
    if (!res.body || !res.body.getReader || !tot) return new Uint8Array(await res.arrayBuffer());
    const rd = res.body.getReader(), out = new Uint8Array(tot); let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; if (got + value.length > out.length) return new Uint8Array(await new Blob([out.subarray(0, got), value]).arrayBuffer()); out.set(value, got); got += value.length; j.f = Math.min(0.9, (got / tot) * 0.9); report(`Hero ${j.name}`); }
    return got === tot ? out : out.subarray(0, got);
  };
  const fetchOne = async (j) => { // null = not there (normal)
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(`${base}${j.name}.glb?v=${HERO_VER}`);
        if (!res.ok || /text\/html/i.test(res.headers.get('content-type') || '')) return null;
        const bytes = await read(res, j);
        return bytes.length && bytes[0] !== 0x3c ? bytes : null; // empty body or an HTML page (a server that answers every path with index.html) = not there
      } catch (e) { if (attempt === 0) await new Promise((r) => setTimeout(r, 1200)); }
    }
    return null;
  };
  const loader = new GLTFLoader();
  let chain = Promise.resolve();
  const finish = (j, bytes) => chain = chain.then(async () => {
    try {
      const cfg = (await cfgP)[j.name] || {};
      const ab = bytes.buffer.byteLength === bytes.length && bytes.byteOffset === 0 ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
      const gltf = await new Promise((res, rej) => loader.parse(ab, base, res, rej));
      const tpl = prepHeroTemplate(gltf, j.k, j.v, cfg && typeof cfg === 'object' ? cfg : {});
      HERO_TPL.set(j.id, tpl); HERO_ST.set(j.id, 'custom');
      if (onHero) { try { onHero(j.k, j.v, tpl); } catch (e) { console.warn('[heroes] onHero', e && e.message); } }
    } catch (e) {
      HERO_ST.set(j.id, 'failed');
      console.warn(`[heroes] ${j.name}.glb is not usable (${String(e && e.message || e).slice(0, 140)}); using the built-in hero. Plain GLB only: no Draco / Meshopt / KTX2.`);
    }
    j.f = 1; report(`Hero ${j.name}`);
    await new Promise((r) => setTimeout(r, 0)); // let the page breathe between two parses
  });
  await Promise.all(jobs.map(async (j) => {
    const bytes = await fetchOne(j);
    if (!bytes) { HERO_ST.set(j.id, 'missing'); j.f = 1; report(`Hero ${j.name}`); return; }
    await finish(j, bytes);
  }));
  report('Hero models ready');
  return heroModelCounts();
}
// frees the shared geometry and textures of every loaded template (the game never calls this; tests and a future "reload models" do)
export function disposeHeroModels() {
  for (const t of HERO_TPL.values()) {
    const seen = new Set();
    t.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
        for (const k in m) { const v = m[k]; if (v && v.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); if (v.image && v.image.close) { try { v.image.close(); } catch (e) { /* already closed */ } } } }
        m.dispose();
      }
    });
    t.broken = true;
  }
  HERO_TPL.clear();
  for (const k of [...HERO_ST.keys()]) if (HERO_ST.get(k) === 'custom') HERO_ST.set(k, 'missing');
}
export const __heroTest = { mapHeroClips, heroRoleTable, heroStripRootMotion, heroClipName, ROLES: HERO_ROLES };

// ------------------------------------------------------------------ weapons
const WEAPON_SPEC = {
  ar:   { model: 'repeater', scale: 0.36, grip: [0, 0.25, -0.2], muzzle: [0, 0.45, 1.18] },
  sg:   { model: 'blaster',  scale: 0.45, grip: [0, 0.25, -0.2], muzzle: [0, 0.45, 0.90] },
  gold: { model: 'blaster',  scale: 0.40, grip: [0, 0.25, -0.2], muzzle: [0, 0.45, 0.90], gold: true },
  pistol: { model: 'blaster', scale: 0.30, grip: [0, 0.25, -0.2], muzzle: [0, 0.45, 0.90] }, // starter sidearm: the blaster model, small
};
const GOLD_MAT = new THREE.MeshStandardMaterial({ color: 0xffc533, metalness: 0.9, roughness: 0.28, emissive: 0x6b4a00 });

// Party pickaxe (toyT3): chunky wooden handle along +Z from the grip, a fat pink capsule head across the far end with gold ball tips.
function makePickaxe() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(bakeToy([
    [TOY3.capsule(0.04, 0.78, 3, 8), P3.wood, 0, 0, 0.32, Math.PI / 2, 0, 0],
    [TOY3.capsule(0.075, 0.38, 4, 10), P3.pink, 0, 0.04, 0.7],
    [TOY3.sphere(0.085, 8, 6), P3.sun, 0, 0.36, 0.7], [TOY3.sphere(0.085, 8, 6), P3.sun, 0, -0.28, 0.7],
    [TOY3.sphere(0.06, 8, 6), P3.woodDark, 0, 0, -0.1],
  ]), vcMat());
  m.castShadow = true; g.add(m);
  g.userData.muzzle = new THREE.Vector3(0, 0.3, 0.7);
  g.userData.key = 'pick';
  g.userData.dispose = () => {}; // opts out of the rig weapon-template re-merge (it would drop the vertex colours); geometry + material are shared
  return g;
}

// Glider (toyT3): a soft puffy dome canopy in the player's colour with a white centre stripe and a rounded lip, hung on four cream ropes. ~700 tris. Nose toward +Z.
let _glG = null;
function makeGlider(color) {
  // realR1: the handlebar glider (public/r1glider.js): origin = the middle of the bar, which the hero's two hands hold (heroes.js extras.gripY); the old toy dome is gone
  return makeGliderR1(THREE, color, QUALITY.mode === 'fast');
}

// Arc Blaster (legendary): gold housing, steel rear block, copper coil rings round a glowing cyan core, tesla prongs.
// Procedural, ~650 triangles. Grip at origin, barrel along +Z, muzzle at the prong tips.
const ARC_CYAN = new THREE.Color(0x7df9ff);
let ARC_SHARED = null;
function arcShared() {
  if (ARC_SHARED) return ARC_SHARED;
  const bx = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  const cy = (r, h, s = 8) => new THREE.CylinderGeometry(r, r, h, s).rotateX(Math.PI / 2); // axis along Z
  ARC_SHARED = {
    gold: new THREE.MeshStandardMaterial({ color: 0xffc533, metalness: 0.85, roughness: 0.3, emissive: 0x5a3a00 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x2c3140, metalness: 0.8, roughness: 0.45 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xc8733a, metalness: 0.9, roughness: 0.35, emissive: 0x2a1000 }),
    slit: new THREE.MeshBasicMaterial({ color: 0x05060a }),
    housing: bx(0.11, 0.12, 0.26), shroud: bx(0.08, 0.09, 0.1), rear: bx(0.12, 0.13, 0.14), vent: bx(0.13, 0.012, 0.09),
    grip: bx(0.045, 0.13, 0.055), core: cy(0.024, 0.36), collar: cy(0.032, 0.03), ring: new THREE.TorusGeometry(0.055, 0.011, 5, 12),
    prong: bx(0.014, 0.014, 0.12), tip: new THREE.IcosahedronGeometry(0.014, 0), tank: cy(0.03, 0.16, 10),
    gbar: bx(0.01, 0.05, 0.01), gbot: bx(0.01, 0.01, 0.07), trig: bx(0.008, 0.03, 0.01),
  };
  return ARC_SHARED;
}

function makeArcBlaster() {
  const S = arcShared();
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, shadow = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; g.add(m); return m;
  };
  const Y = 0.09;
  add(S.housing, S.gold, 0, Y, 0.04);
  add(S.shroud, S.gold, 0, Y, 0.21);
  add(S.rear, S.steel, 0, Y, -0.14);
  for (let i = 0; i < 3; i++) add(S.vent, S.slit, 0, Y - 0.035 + i * 0.035, -0.14, false);
  const grip = add(S.grip, S.steel, 0, -0.01, -0.01); grip.rotation.x = 0.18;
  add(S.gbar, S.steel, 0, 0.0, 0.075); add(S.gbot, S.steel, 0, -0.026, 0.04); add(S.trig, S.steel, 0, 0.002, 0.025);
  add(S.collar, S.steel, 0, Y, 0.19); add(S.collar, S.steel, 0, Y, 0.52);
  // glowing core tube (additive, per-instance material so it can pulse)
  const coreMat = new THREE.MeshBasicMaterial({ color: ARC_CYAN.clone(), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const core = add(S.core, coreMat, 0, Y, 0.355, false);
  const rings = [0.27, 0.355, 0.44].map(z => add(S.ring, S.copper, 0, Y, z));
  // tesla prongs + glowing tips
  const tipMat = new THREE.MeshBasicMaterial({ color: ARC_CYAN.clone(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const tipL = new THREE.Vector3(-0.032, Y, 0.645), tipR = new THREE.Vector3(0.032, Y, 0.645);
  const pl = add(S.prong, S.steel, -0.036, Y, 0.58); pl.rotation.y = -0.1;
  const pr = add(S.prong, S.steel, 0.036, Y, 0.58); pr.rotation.y = 0.1;
  add(S.tip, tipMat, tipL.x, tipL.y, tipL.z, false); add(S.tip, tipMat, tipR.x, tipR.y, tipR.z, false);
  // side energy tank (translucent cyan)
  const tankMat = new THREE.MeshBasicMaterial({ color: 0x5fe8ff, transparent: true, opacity: 0.45, depthWrite: false, fog: false });
  add(S.tank, tankMat, 0.09, 0.075, 0.03, false);
  // muzzle glow sprite (shares the glow texture; tinted via material.color)
  const glowMat = new THREE.SpriteMaterial({ map: textures().glow, color: ARC_CYAN.clone(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0.5 });
  const glow = new THREE.Sprite(glowMat);
  glow.position.set(0, Y, 0.66); glow.scale.set(0.26, 0.26, 1); glow.userData.sharedMap = true; glow.renderOrder = 11;
  g.add(glow);
  // idle electricity between the prongs: 2 small jittery line arcs
  const lineMat = new THREE.LineBasicMaterial({ color: 0xcaffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const arcs = [0, 1].map(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const l = new THREE.Line(geo, lineMat); l.frustumCulled = false; g.add(l); return l;
  });
  g.traverse(o => { o.raycast = () => {}; });
  g.userData.muzzle = new THREE.Vector3(0, Y, 0.66);
  g.userData.key = 'arc';
  const st = { t: Math.random() * 10, fire: 0, at: 0 };
  g.userData.update = (dt, firing) => {
    st.t += dt;
    st.fire += ((firing ? 1 : 0) - st.fire) * Math.min(1, dt * 14);
    const spd = 2.5 + st.fire * 14;
    rings[0].rotation.z += dt * spd; rings[1].rotation.z -= dt * spd * 1.25; rings[2].rotation.z += dt * spd * 0.8;
    let k = 0.8 + 0.2 * Math.sin(st.t * 5) + st.fire * (Math.random() * 0.7 - 0.2);
    k = Math.max(0.35, k);
    coreMat.color.copy(ARC_CYAN).multiplyScalar(k);
    tipMat.color.copy(ARC_CYAN).multiplyScalar(0.7 + k * 0.5);
    glowMat.opacity = Math.min(1, 0.32 + 0.12 * Math.sin(st.t * 7) + st.fire * (0.3 + Math.random() * 0.35));
    const gs = 0.24 + st.fire * 0.1 * (0.6 + Math.random() * 0.8);
    glow.scale.set(gs, gs, 1);
    st.at -= dt;
    if (st.at <= 0) {
      st.at = 0.06;
      for (const l of arcs) {
        l.visible = st.fire > 0.3 || Math.random() < 0.55;
        const p = l.geometry.attributes.position.array;
        for (let i = 0; i < 4; i++) {
          const f = i / 3, j = i === 0 || i === 3 ? 0 : 0.018;
          p[i * 3] = tipL.x + (tipR.x - tipL.x) * f + (Math.random() - 0.5) * 0.01;
          p[i * 3 + 1] = tipL.y + (Math.random() - 0.5) * j * 2;
          p[i * 3 + 2] = tipL.z + (Math.random() - 0.5) * j * 2;
        }
        l.geometry.attributes.position.needsUpdate = true;
      }
    }
  };
  g.userData.dispose = () => {
    coreMat.dispose(); tipMat.dispose(); tankMat.dispose(); glowMat.dispose(); lineMat.dispose();
    for (const l of arcs) l.geometry.dispose();
  };
  return g;
}

// Rapid SMG (teal + dark steel) and Long Shot sniper (olive + steel). Procedural, shared geometry/materials, well under 700 tris each.
let WSHARED = null;
function wShared() {
  if (WSHARED) return WSHARED;
  const bx = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  const cy = (r, h, s = 8) => new THREE.CylinderGeometry(r, r, h, s).rotateX(Math.PI / 2); // axis along Z
  WSHARED = {
    teal: toon({ color: 0x16b8a6 }), olive: toon({ color: 0x6f7d3c }),
    dark: new THREE.MeshStandardMaterial({ color: 0x262b38, metalness: 0.75, roughness: 0.45 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x9aa3b5, metalness: 0.85, roughness: 0.35 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x1a2a4a, emissive: 0x2a7ab0, metalness: 0.3, roughness: 0.2 }),
    smgBody: bx(0.07, 0.095, 0.3), smgCover: bx(0.05, 0.02, 0.22), smgShroud: cy(0.026, 0.16, 8), smgBarrel: cy(0.013, 0.1, 6), smgBrake: cy(0.02, 0.03, 6),
    smgMag: bx(0.04, 0.22, 0.06), smgMagBase: bx(0.044, 0.02, 0.065), smgGrip: bx(0.042, 0.12, 0.05), guardB: bx(0.01, 0.008, 0.07), guardF: bx(0.01, 0.03, 0.008),
    smgStock: bx(0.04, 0.04, 0.14), smgButt: bx(0.045, 0.08, 0.02), sight: bx(0.012, 0.025, 0.012), handle: bx(0.02, 0.016, 0.03),
    snRecv: bx(0.06, 0.09, 0.3), snBarrel: cy(0.014, 0.62, 8), snBrake: cy(0.022, 0.07, 8), snGuard: bx(0.05, 0.06, 0.24),
    snStock: bx(0.05, 0.1, 0.28), snCheek: bx(0.045, 0.04, 0.14), snPad: bx(0.052, 0.12, 0.02), snGrip: bx(0.045, 0.12, 0.05), snMag: bx(0.04, 0.07, 0.07),
    scope: cy(0.03, 0.26, 12), scopeF: cy(0.04, 0.06, 12), scopeR: cy(0.034, 0.05, 12), scopeLens: cy(0.026, 0.006, 12), mount: bx(0.02, 0.05, 0.03),
    boltRod: bx(0.012, 0.012, 0.045), boltKnob: new THREE.IcosahedronGeometry(0.014, 0), leg: bx(0.008, 0.008, 0.18),
  };
  return WSHARED;
}

function makeSmg() {
  const S = wShared();
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m;
  };
  const Y = 0.075;
  add(S.smgBody, S.teal, 0, Y, 0.1);
  add(S.smgCover, S.dark, 0, Y + 0.057, 0.1);
  add(S.smgShroud, S.dark, 0, Y, 0.34);
  add(S.smgBarrel, S.steel, 0, Y, 0.44);
  add(S.smgBrake, S.dark, 0, Y, 0.49);
  add(S.smgMag, S.dark, 0, -0.085, 0.14, 0.15);
  add(S.smgMagBase, S.teal, 0, -0.197, 0.155, 0.15);
  add(S.smgGrip, S.dark, 0, -0.035, -0.015, 0.2);
  add(S.guardB, S.dark, 0, -0.01, 0.05); add(S.guardF, S.dark, 0, 0.004, 0.083);
  add(S.smgStock, S.dark, 0, Y, -0.17);
  add(S.smgButt, S.teal, 0, Y - 0.01, -0.25);
  add(S.sight, S.dark, 0, Y + 0.075, 0.22); add(S.sight, S.dark, 0, Y + 0.07, -0.02);
  add(S.handle, S.steel, 0.045, Y + 0.02, 0.0);
  g.traverse(o => { o.raycast = () => {}; });
  g.userData.muzzle = new THREE.Vector3(0, Y, 0.51);
  g.userData.key = 'smg';
  return g;
}

function makeSniper() {
  const S = wShared();
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, rx = 0, parent = g) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; parent.add(m); return m;
  };
  const Y = 0.08;
  add(S.snRecv, S.olive, 0, Y, 0.06);
  add(S.snBarrel, S.steel, 0, Y + 0.005, 0.52);
  add(S.snBrake, S.dark, 0, Y + 0.005, 0.85);
  add(S.snGuard, S.dark, 0, Y - 0.01, 0.38);
  add(S.snStock, S.olive, 0, Y - 0.015, -0.23, -0.04);
  add(S.snCheek, S.dark, 0, Y + 0.06, -0.2);
  add(S.snPad, S.dark, 0, Y - 0.03, -0.375);
  add(S.snGrip, S.dark, 0, -0.03, -0.04, 0.25);
  add(S.snMag, S.dark, 0, Y - 0.075, 0.07);
  add(S.scope, S.dark, 0, Y + 0.095, 0.08);
  add(S.scopeF, S.dark, 0, Y + 0.095, 0.22);
  add(S.scopeR, S.dark, 0, Y + 0.095, -0.07);
  add(S.scopeLens, S.lens, 0, Y + 0.095, 0.253);
  add(S.mount, S.dark, 0, Y + 0.055, 0.0); add(S.mount, S.dark, 0, Y + 0.055, 0.16);
  const l1 = add(S.leg, S.steel, 0.03, Y - 0.07, 0.52, 0.12); l1.rotation.z = -0.15;
  const l2 = add(S.leg, S.steel, -0.03, Y - 0.07, 0.52, 0.12); l2.rotation.z = 0.15;
  // bolt handle: slides back and forward in update (see animateCharacter)
  const bolt = new THREE.Group();
  bolt.position.set(0, Y + 0.03, -0.02);
  add(S.boltRod, S.steel, 0.04, 0, 0, 0, bolt);
  add(S.boltKnob, S.steel, 0.07, -0.004, 0, 0, bolt);
  g.add(bolt);
  g.traverse(o => { o.raycast = () => {}; });
  g.userData.muzzle = new THREE.Vector3(0, Y + 0.005, 0.89);
  g.userData.key = 'sniper';
  g.userData.bolt = bolt;
  g.userData.boltZ = bolt.position.z;
  return g;
}

// ------------------------------------------------------------------ toy blasters (visuals4b)
// All seven guns follow the user's reference art: chunky rounded toy blasters in bright colours. Each gun is baked ONCE into merged vertex-coloured geometry (one body
// mesh, plus one emissive mesh when it has glowing parts), shared by every rig and loot item, so a held gun costs 1-3 draw calls (the old SMG / sniper were 14 / 20).
// Frame: origin = the hand (pistol grip centre), barrel along +Z, up = +Y, metres. Moving parts: sniper `userData.bolt` (+ `boltZ`), shotgun pump (own update).
const TOY = { geo: {}, mats: null };
function toyMats() {
  if (TOY.mats) return TOY.mats;
  TOY.mats = {
    body: TOY3.toyMat(0xffffff, { vertexColors: true, gloss: 0.7, rim: 0.45 }), // toyT3: glossy vinyl (was a cel-shaded toon + rim)
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }),
  };
  return TOY.mats;
}
// rounded box: 2x2x2 segments, corners pulled onto a sphere of radius r, normals partly smoothed (soft plastic look); r = 0 gives a plain 12-triangle box
function toyBox(sx, sy, sz, r = 0.012) {
  if (r <= 0) return new THREE.BoxGeometry(sx, sy, sz);
  r = Math.min(r * 1.45, sx * 0.49, sy * 0.49, sz * 0.49); // toyT3: puffier corners
  const g = new THREE.BoxGeometry(sx, sy, sz, 2, 2, 2), p = g.attributes.position, n = g.attributes.normal;
  const hx = sx / 2 - r, hy = sy / 2 - r, hz = sz / 2 - r, v = new THREE.Vector3(), q = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); o.fromBufferAttribute(n, i);
    q.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
    v.sub(q);
    const l = v.length();
    if (l > 1e-6) { v.multiplyScalar(1 / l); p.setXYZ(i, q.x + v.x * r, q.y + v.y * r, q.z + v.z * r); o.lerp(v, 0.6).normalize(); n.setXYZ(i, o.x, o.y, o.z); }
  }
  return g;
}
const toyCyl = (rt, rb, len, seg = 10) => new THREE.CylinderGeometry(rt, rb, len, seg, 1).rotateX(Math.PI / 2); // axis along Z, radius rt at +Z
const toyCylX = (r, len, seg = 12) => new THREE.CylinderGeometry(r, r, len, seg, 1).rotateZ(Math.PI / 2); // axis along X (drums, side lights)
const toySph = (r, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h);
const TOY_DEF = {
  // chunky revolver-style toy blaster: teal barrel + grip cap, yellow chamber / hammer / guard, coral grip + handguard pad
  pistol(a) {
    a(toyBox(0.062, 0.15, 0.072, 0.02), 0xff6f5e, 0, 0, 0, 0.2);
    a(toyBox(0.07, 0.03, 0.08, 0.014), 0x139a9a, 0, -0.083, -0.016, 0.2);
    a(toyBox(0.076, 0.078, 0.17, 0.02), 0x1fc4c0, 0, 0.1, 0.03);
    a(toyCyl(0.062, 0.062, 0.07, 12), 0xffc83a, 0, 0.128, 0.02);
    a(toyCyl(0.05, 0.05, 0.19, 12), 0x1fc4c0, 0, 0.128, 0.2);
    a(toyCyl(0.056, 0.056, 0.03, 12), 0x5fe3dc, 0, 0.128, 0.292);
    a(toyCyl(0.034, 0.034, 0.004, 10), 0x12263a, 0, 0.128, 0.309);
    a(toySph(0.026), 0xffc83a, 0, 0.19, -0.04);
    a(toyBox(0.014, 0.012, 0.08, 0), 0xffc83a, 0, 0.04, 0.045);
    a(toyBox(0.014, 0.045, 0.014, 0), 0xffc83a, 0, 0.062, 0.082);
    a(toyBox(0.012, 0.032, 0.012, 0), 0xff6f5e, 0, 0.06, 0.028);
    a(toyBox(0.052, 0.03, 0.08, 0.012), 0xff6f5e, 0, 0.078, 0.21);
    return [0, 0.128, 0.315];
  },
  // coral / cream / teal toy assault rifle with a curved teal magazine
  ar(a) {
    a(toyBox(0.056, 0.14, 0.07, 0.02), 0xff6b5a, 0, 0, 0, 0.32);
    a(toyBox(0.076, 0.1, 0.36, 0.025), 0xff6b5a, 0, 0.1, 0.1);
    a(toyBox(0.06, 0.026, 0.28, 0.012), 0xf6dfb8, 0, 0.163, 0.11);
    a(toyBox(0.03, 0.03, 0.04, 0), 0xff6b5a, 0, 0.19, -0.04);
    a(toyBox(0.016, 0.05, 0.016, 0), 0x1fb5a9, 0, 0.17, 0.5);
    a(toyBox(0.088, 0.1, 0.26, 0.03), 0xf6dfb8, 0, 0.095, 0.41);
    a(toyBox(0.09, 0.02, 0.2, 0), 0x1fb5a9, 0, 0.152, 0.41);
    a(toyBox(0.09, 0.028, 0.22, 0), 0x1fb5a9, 0, 0.05, 0.41);
    a(toyCyl(0.02, 0.02, 0.16, 8), 0x168a82, 0, 0.105, 0.62);
    a(toyCyl(0.034, 0.034, 0.07, 8), 0xf6dfb8, 0, 0.105, 0.7);
    a(toyCyl(0.024, 0.024, 0.04, 8), 0xff6b5a, 0, 0.105, 0.75);
    a(toyBox(0.062, 0.11, 0.24, 0.03), 0xf6dfb8, 0, 0.07, -0.27, -0.1);
    a(toyBox(0.068, 0.12, 0.03, 0.012), 0xff6b5a, 0, 0.055, -0.405, -0.1);
    a(toyBox(0.046, 0.13, 0.07, 0.015), 0x1fb5a9, 0, -0.012, 0.15, -0.15);
    a(toyBox(0.046, 0.1, 0.07, 0.015), 0x1fb5a9, 0, -0.1, 0.19, -0.5);
    a(toyBox(0.012, 0.012, 0.09, 0), 0xff6b5a, 0, 0.035, 0.06);
    return [0, 0.105, 0.775];
  },
  // orange pump shotgun: wooden stock + pump, steel receiver, orange barrel on a steel magazine tube
  sg(a, part) {
    const pump = part('pump');
    a(toyBox(0.056, 0.13, 0.07, 0.02), 0xc98a45, 0, -0.005, 0, 0.3);
    a(toyBox(0.07, 0.1, 0.2, 0.02), 0x748a96, 0, 0.1, 0.04);
    a(toyBox(0.066, 0.035, 0.19, 0.012), 0xf0642a, 0, 0.155, 0.045);
    a(toyBox(0.062, 0.12, 0.3, 0.03), 0xc98a45, 0, 0.05, -0.22, -0.14);
    a(toyCyl(0.04, 0.04, 0.54, 10), 0xf0642a, 0, 0.125, 0.4);
    a(toyCyl(0.024, 0.024, 0.42, 8), 0x748a96, 0, 0.07, 0.36);
    a(toyCyl(0.046, 0.046, 0.022, 10), 0x748a96, 0, 0.125, 0.25);
    a(toyCyl(0.046, 0.046, 0.022, 10), 0x748a96, 0, 0.125, 0.6);
    a(toyCyl(0.042, 0.042, 0.03, 10), 0x33424d, 0, 0.125, 0.675);
    a(toyBox(0.012, 0.012, 0.08, 0), 0x748a96, 0, 0.03, 0.04);
    a(toyBox(0.02, 0.03, 0.025, 0), 0x33424d, 0, 0.185, -0.05);
    pump(toyBox(0.075, 0.065, 0.17, 0.025), 0xc98a45, 0, 0.074, 0.33);
    return [0, 0.125, 0.695];
  },
  // white / yellow / purple SMG with a drum magazine
  smg(a) {
    a(toyBox(0.05, 0.13, 0.06, 0.018), 0xe6e9f1, 0, 0, 0, 0.22);
    a(toyBox(0.045, 0.1, 0.05, 0.018), 0xe6e9f1, 0, -0.015, 0.2);
    a(toyBox(0.078, 0.1, 0.32, 0.03), 0xe6e9f1, 0, 0.09, 0.09);
    a(toyBox(0.07, 0.04, 0.2, 0.014), 0xffc531, 0, 0.145, 0.07);
    a(toyBox(0.06, 0.09, 0.14, 0.025), 0xffc531, 0, 0.09, -0.14);
    a(toyBox(0.065, 0.12, 0.03, 0.012), 0xe6e9f1, 0, 0.085, -0.22);
    a(toyCyl(0.032, 0.032, 0.1, 10), 0x7a4bd6, 0, 0.09, 0.31);
    a(toyCyl(0.024, 0.024, 0.03, 8), 0x5a34b0, 0, 0.09, 0.375);
    a(toyCylX(0.075, 0.05, 14), 0xffc531, 0, -0.02, 0.12);
    a(toyCylX(0.045, 0.054, 10), 0x7a4bd6, 0, -0.02, 0.12);
    a(toyBox(0.084, 0.02, 0.04, 0), 0x3a56b8, 0, 0.1, 0.14);
    a(toyBox(0.03, 0.025, 0.06, 0.01), 0xe6e9f1, 0, 0.17, 0.2);
    a(toyBox(0.012, 0.012, 0.07, 0), 0xe6e9f1, 0, 0.035, 0.05);
    return [0, 0.09, 0.39];
  },
  // wooden stock, teal receiver + scope with a glowing lens, cream barrel with a flared teal muzzle, bolt handle that slides
  sniper(a, part) {
    const bolt = part('bolt');
    a(toyBox(0.05, 0.12, 0.06, 0.018), 0xd28a3f, 0, 0, 0, 0.3);
    a(toyBox(0.065, 0.14, 0.34, 0.03), 0xd28a3f, 0, 0.06, -0.26, -0.1);
    a(toyBox(0.07, 0.15, 0.03, 0.012), 0x2fa3a5, 0, 0.045, -0.435, -0.1);
    a(toyBox(0.08, 0.1, 0.3, 0.025), 0x2fa3a5, 0, 0.1, 0.06);
    a(toyCyl(0.022, 0.022, 0.56, 8), 0xf0e0bc, 0, 0.115, 0.52);
    a(toyCyl(0.046, 0.024, 0.1, 10), 0x2fa3a5, 0, 0.115, 0.84);
    a(toyBox(0.048, 0.09, 0.06, 0.015), 0x1d7f82, 0, 0.03, 0.07);
    a(toyBox(0.012, 0.012, 0.09, 0), 0x2fa3a5, 0, 0.04, 0.05);
    a(toyCyl(0.034, 0.034, 0.28, 10), 0x2fa3a5, 0, 0.2, 0.08);
    a(toyCyl(0.048, 0.036, 0.07, 10), 0x2fa3a5, 0, 0.2, 0.255);
    a(toyCyl(0.04, 0.04, 0.01, 10), 0x7df9ff, 0, 0.2, 0.292, 0, 0, 0, 1.5);
    a(toyCyl(0.04, 0.034, 0.05, 10), 0x1d7f82, 0, 0.2, -0.08);
    a(toyBox(0.026, 0.045, 0.04, 0), 0xf0e0bc, 0, 0.16, 0.0);
    a(toyBox(0.026, 0.045, 0.04, 0), 0xf0e0bc, 0, 0.16, 0.16);
    bolt(toyBox(0.05, 0.012, 0.012, 0), 0xf0e0bc, 0.045, 0.12, -0.01);
    bolt(toySph(0.017, 7, 5), 0x2fa3a5, 0.077, 0.12, -0.01);
    return [0, 0.115, 0.89];
  },
  // ornate golden revolver-blaster with pearl panels and a glowing orange chamber window
  gold(a) {
    a(toyBox(0.058, 0.15, 0.075, 0.02), 0xf2b52a, 0, 0, 0, 0.3);
    a(toyBox(0.064, 0.1, 0.05, 0.015), 0xf3efe4, 0, -0.012, -0.012, 0.3);
    a(toyBox(0.08, 0.09, 0.2, 0.025), 0xf2b52a, 0, 0.1, 0.03);
    a(toyCyl(0.07, 0.07, 0.1, 12), 0xf3efe4, 0, 0.128, 0.14);
    a(toyBox(0.158, 0.05, 0.05, 0), 0xff7a3a, 0, 0.128, 0.14, 0, 0, 0, 1.7);
    a(toyCyl(0.056, 0.056, 0.17, 12), 0xf2b52a, 0, 0.128, 0.265);
    a(toyCyl(0.066, 0.062, 0.03, 12), 0xffd25a, 0, 0.128, 0.35);
    a(toyCyl(0.04, 0.04, 0.004, 10), 0x3a2008, 0, 0.128, 0.368);
    a(toyBox(0.03, 0.032, 0.3, 0.01), 0xffd25a, 0, 0.2, 0.16);
    a(toySph(0.026), 0xffd25a, 0, 0.19, -0.045);
    a(toyBox(0.05, 0.03, 0.12, 0.012), 0xf3efe4, 0, 0.07, 0.25);
    a(toyBox(0.014, 0.012, 0.08, 0), 0xf2b52a, 0, 0.045, 0.04);
    a(toyBox(0.014, 0.04, 0.012, 0), 0xf2b52a, 0, 0.065, 0.08);
    return [0, 0.128, 0.375];
  },
  // purple / grey plasma blaster with a glowing cyan window and three glowing coils
  arc(a) {
    a(toyBox(0.056, 0.15, 0.07, 0.02), 0x6a3fd0, 0, 0, 0, 0.3);
    a(toyBox(0.065, 0.03, 0.08, 0.012), 0x6c7385, 0, -0.08, -0.016, 0.3);
    a(toyBox(0.062, 0.008, 0.02, 0), 0x4de8ff, 0, 0.0, -0.01, 0.3, 0, 0, 1.6);
    a(toyBox(0.062, 0.008, 0.02, 0), 0x4de8ff, 0, -0.026, -0.018, 0.3, 0, 0, 1.6);
    a(toyBox(0.082, 0.11, 0.26, 0.03), 0x6a3fd0, 0, 0.105, 0.03);
    a(toyBox(0.09, 0.03, 0.13, 0.012), 0xb9bfcc, 0, 0.17, -0.01);
    a(toyCylX(0.03, 0.09, 10), 0x4de8ff, 0, 0.11, -0.02, 0, 0, 0, 1.7);
    a(toyCyl(0.05, 0.05, 0.2, 10), 0x4a2a9a, 0, 0.12, 0.3);
    a(toyBox(0.106, 0.046, 0.14, 0), 0x4de8ff, 0, 0.12, 0.29, 0, 0, 0, 1.25);
    for (const z of [0.44, 0.495, 0.55]) a(toyCyl(0.064, 0.064, 0.016, 12), 0x4de8ff, 0, 0.12, z, 0, 0, 0, 1.9);
    a(toyCyl(0.04, 0.04, 0.2, 10), 0x4a2a9a, 0, 0.12, 0.5);
    a(toyCyl(0.056, 0.056, 0.045, 10), 0xb9bfcc, 0, 0.12, 0.605);
    a(toyCyl(0.03, 0.03, 0.01, 8), 0x4de8ff, 0, 0.12, 0.632, 0, 0, 0, 2.0);
    return [0, 0.12, 0.64];
  },
};
function toyGun(key) {
  if (TOY.geo[key]) return TOY.geo[key];
  const mk = () => ({ body: [], glow: [] });
  const main = mk(), parts = {}, mq = new THREE.Quaternion(), me = new THREE.Euler(), mm = new THREE.Matrix4(), ms = new THREE.Vector3(1, 1, 1), mc = new THREE.Color();
  const adder = (L) => (geo, hex, x, y, z, rx = 0, ry = 0, rz = 0, gl = 0) => {
    geo.deleteAttribute('uv');
    if (rx || ry || rz) { me.set(rx, ry, rz, 'YXZ'); mq.setFromEuler(me); } else mq.identity();
    geo.applyMatrix4(mm.compose(_v1.set(x, y, z), mq, ms));
    mc.set(hex); const k = gl || 1, n = geo.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = mc.r * k; c[i * 3 + 1] = mc.g * k; c[i * 3 + 2] = mc.b * k; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    (gl ? L.glow : L.body).push(geo);
  };
  const part = (name) => adder(parts[name] || (parts[name] = mk()));
  const muzzle = TOY_DEF[key](adder(main), part);
  const merge = (L) => { const o = { body: L.body.length ? mergeGeometries(L.body) : null, glow: L.glow.length ? mergeGeometries(L.glow) : null }; for (const g of L.body.concat(L.glow)) g.dispose(); return o; };
  const KS = key === 'pistol' ? 1.62 : 1.35, KX = 1.12 * KS, KZ = KS; /* style7 W3: the starter pistol is ~20 % bigger (review #7: tiny in third person) */ // toyT3: the toy heroes are bigger and rounder, so the blasters grow with them (x1.35) and get chunkier (x/y x1.12)
  const m = merge(main), G = { body: m.body, glow: m.glow, muzzle: [muzzle[0] * KX, muzzle[1] * KX, muzzle[2] * KZ], parts: {}, tris: 0 };
  for (const k in parts) G.parts[k] = merge(parts[k]).body;
  for (const g of [G.body, G.glow, ...Object.values(G.parts)]) if (g) g.scale(KX, KX, KZ);
  const tri = (g) => g ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0;
  G.tris = tri(G.body) + tri(G.glow) + Object.values(G.parts).reduce((s, g) => s + tri(g), 0);
  return (TOY.geo[key] = G);
}
function makeToyGun(key) {
  const T = toyGun(key), M = toyMats(), g = new THREE.Group();
  const body = new THREE.Mesh(T.body, M.body); body.castShadow = true; g.add(body);
  let glowMat = M.glow;
  if (key === 'arc') glowMat = M.glow.clone(); // pulses per gun
  if (T.glow) g.add(new THREE.Mesh(T.glow, glowMat));
  g.userData.muzzle = new THREE.Vector3(T.muzzle[0], T.muzzle[1], T.muzzle[2]);
  g.userData.key = key;
  g.userData.dispose = () => {}; // opts out of the rig weapon-template re-merge (it would drop the vertex colours); geometry + materials are already shared and merged
  if (T.parts.bolt) { // sniper bolt handle: animateCharacter slides bolt.position.z from boltZ
    const bolt = new THREE.Mesh(T.parts.bolt, M.body);
    g.add(bolt); g.userData.bolt = bolt; g.userData.boltZ = bolt.position.z;
  }
  if (T.parts.pump) { // shotgun pump racks back and forward after each shot
    const pump = new THREE.Mesh(T.parts.pump, M.body); pump.castShadow = true; g.add(pump);
    const st = { was: false, t: 9 };
    g.userData.update = (dt, firing) => {
      if (firing && !st.was) st.t = 0;
      st.was = firing; st.t += dt;
      const ph = (st.t - 0.2) / 0.4;
      pump.position.z = ph > 0 && ph < 1 ? -0.1 * Math.sin(ph * Math.PI) : 0;
    };
  }
  if (key === 'arc') { // pulsing core + coils, muzzle glow sprite that flares while firing
    const glowS = new THREE.SpriteMaterial({ map: textures().glow, color: ARC_CYAN.clone(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0.5 });
    const spr = new THREE.Sprite(glowS);
    spr.position.set(0, 0.2, 0.88); spr.scale.set(0.34, 0.34, 1); spr.userData.sharedMap = true; spr.renderOrder = 11;
    g.add(spr);
    const st = { t: Math.random() * 10, fire: 0 };
    g.userData.update = (dt, firing) => {
      st.t += dt;
      st.fire += ((firing ? 1 : 0) - st.fire) * Math.min(1, dt * 14);
      glowMat.color.setScalar(Math.max(0.55, 0.88 + 0.16 * Math.sin(st.t * 5) + st.fire * (Math.random() * 0.8 - 0.1)));
      glowS.opacity = Math.min(1, 0.3 + 0.12 * Math.sin(st.t * 7) + st.fire * (0.3 + Math.random() * 0.35));
      const gs = 0.24 + st.fire * 0.1 * (0.6 + Math.random() * 0.8);
      spr.scale.set(gs, gs, 1);
    };
    g.userData.dispose = () => { glowMat.dispose(); glowS.dispose(); };
  }
  g.traverse(o => { o.raycast = () => {}; });
  return g;
}

export function makeWeapon(models, key) {
  if (key === 'pick') return R3G.makePickaxe(); // realR3
  if (R3G.hasGun(key)) return R3G.makeGun(key);
  const spec = WEAPON_SPEC[key] || WEAPON_SPEC.ar;
  const g = new THREE.Group();
  const src = models && models[spec.model];
  let mesh;
  if (src) {
    mesh = src.scene.clone(true);
    mesh.traverse(o => {
      if (o.isMesh) {
        o.material = spec.gold ? GOLD_MAT : toonFrom(o.material);
        o.castShadow = true;
      }
    });
  } else {
    // fallback blaster: body + barrel + grip
    mesh = new THREE.Group();
    const mat = spec.gold ? GOLD_MAT : toon({ color: key === 'ar' ? 0x4a5bd4 : 0xff7a3d });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.35, 1.1), mat); body.position.set(0, 0.45, 0.1);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.6, 10), toon({ color: 0x333344 }));
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.45, spec.muzzle[2] - 0.3);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.4, 0.2), mat); grip.position.set(0, 0.15, -0.2);
    mesh.add(body, barrel, grip);
    mesh.traverse(o => { if (o.isMesh) o.castShadow = true; });
  }
  const s = spec.scale;
  mesh.scale.setScalar(s);
  mesh.position.set(-spec.grip[0] * s, -spec.grip[1] * s, -spec.grip[2] * s);
  g.add(mesh);
  g.userData.muzzle = new THREE.Vector3((spec.muzzle[0] - spec.grip[0]) * s, (spec.muzzle[1] - spec.grip[1]) * s, (spec.muzzle[2] - spec.grip[2]) * s);
  g.userData.key = key;
  return g;
}

// ------------------------------------------------------------------ characters
// style3W3: readable nameplate: a cream pill with dark ink lettering inside a dark outline (it works on sky, sand and shadow), a dot in the player's colour (a gold star for the birthday boy)
function nameTag(name, color, aiden) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.font = '700 58px Oswald, "Arial Narrow", "Roboto Condensed", Impact, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const label = String(name).toUpperCase(), sw = 74;
  const w = Math.min(492, g.measureText(label).width + 40 + sw), h = 84, y0 = 22, x0 = 256 - w / 2;
  g.fillStyle = 'rgba(42,33,64,.92)'; g.beginPath(); g.roundRect(x0 - 5, y0 - 5, w + 10, h + 10, h / 2 + 5); g.fill();
  g.fillStyle = '#fff8ea'; g.beginPath(); g.roundRect(x0, y0, w, h, h / 2); g.fill();
  const cx = x0 + 44, cy = 64;
  if (aiden) { // gold star badge with an ink outline
    g.beginPath();
    for (let i = 0; i < 10; i++) { const an = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 12 : 27; g.lineTo(cx + Math.cos(an) * rr, cy + 2 + Math.sin(an) * rr); }
    g.closePath(); g.fillStyle = '#ffc928'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#2a2140'; g.lineJoin = 'round'; g.stroke();
  } else {
    g.fillStyle = color; g.beginPath(); g.arc(cx, cy, 22, 0, Math.PI * 2); g.fill();
    g.lineWidth = 4; g.strokeStyle = '#2a2140'; g.stroke();
  }
  g.fillStyle = '#2a2140';
  g.fillText(label, x0 + sw + (w - sw - 14) / 2, 67);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.scale.set(1.9, 0.475, 1);
  s.renderOrder = 5;
  return s;
}

// toyT3: weapon icons for the hotbar, rendered once from the real 3D toy weapons (no image files). Returns a PNG data URL ('' while the renderer is not ready).
const WICON = { map: new Map(), rt: null, scene: null, cam: null };
export function weaponIcon(key) {
  if (WICON.map.has(key)) return WICON.map.get(key);
  let url = '';
  try { url = renderWeaponIcon(key); } catch (e) { url = ''; }
  if (url) WICON.map.set(key, url);
  return url;
}
function renderWeaponIcon(key) {
  const R = QUALITY.renderer;
  if (!R || !(key === 'pick' || R3G.hasGun(key))) return '';
  const W = 256, H = 128;
  if (!WICON.rt) {
    WICON.rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, depthBuffer: true });
    WICON.rt.texture.colorSpace = THREE.SRGBColorSpace;
    WICON.scene = new THREE.Scene();
    WICON.scene.add(new THREE.HemisphereLight(0xdff0ff, 0xf6d7a8, 1.5));
    const key3 = new THREE.DirectionalLight(0xfff1dc, 2.6); key3.position.set(-2, 3, 2.5); WICON.scene.add(key3, key3.target);
    WICON.cam = new THREE.OrthographicCamera(-1, 1, 0.5, -0.5, 0.1, 20);
  }
  const w = makeWeapon(null, key);
  WICON.scene.add(w); WICON.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(w), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
  const cam = WICON.cam, dir = new THREE.Vector3(-1, 0.24, 0.38).normalize(); // seen from the weapon's left, a touch from the muzzle side: +Z (barrel) points to screen right
  cam.position.copy(c).addScaledVector(dir, 5); cam.up.set(0, 1, 0); cam.lookAt(c);
  cam.updateMatrixWorld(true);
  // fit: project the box corners into the camera frame
  let hx = 0.01, hy = 0.01; const v = new THREE.Vector3(), inv = cam.matrixWorldInverse;
  for (let i = 0; i < 8; i++) { v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv); hx = Math.max(hx, Math.abs(v.x - 0)); hy = Math.max(hy, Math.abs(v.y)); }
  const half = Math.max(hx * 1.0, hy * 2.0) * 1.12; // aspect 2:1
  cam.left = -half; cam.right = half; cam.top = half / 2; cam.bottom = -half / 2; cam.updateProjectionMatrix();
  const prevRT = R.getRenderTarget(), prevCol = R.getClearColor(new THREE.Color()), prevA = R.getClearAlpha(), prevAuto = R.autoClear;
  R.autoClear = true;
  R.setRenderTarget(WICON.rt); R.setClearColor(0xfff7e6, 0); R.clear();
  R.render(WICON.scene, cam);
  const px = new Uint8Array(W * H * 4); R.readRenderTargetPixels(WICON.rt, 0, 0, W, H, px);
  R.setRenderTarget(prevRT); R.setClearColor(prevCol, prevA); R.autoClear = prevAuto;
  WICON.scene.remove(w);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), id = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) id.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
  ctx.putImageData(id, 0, 0);
  return cv.toDataURL('image/png');
}

function partyHat(gold) {
  const g = new THREE.Group();
  const tex = canvasTex(64, 64, (c) => {
    c.fillStyle = gold ? '#ffc533' : '#ff4f81'; c.fillRect(0, 0, 64, 64);
    c.fillStyle = gold ? '#fff2b0' : '#ffffff';
    for (let i = -64; i < 64; i += 16) { c.save(); c.translate(i, 0); c.rotate(0.6); c.fillRect(0, -10, 6, 120); c.restore(); }
  });
  const mat = gold ? new THREE.MeshStandardMaterial({ map: tex, metalness: 0.7, roughness: 0.3, emissive: 0x553300 }) : toon({ map: tex });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 16), mat);
  cone.position.y = 0.21; cone.castShadow = true;
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), toon({ color: 0xffffff }));
  pom.position.y = 0.44;
  g.add(cone, pom);
  return g;
}

// Titan Knight helmet plume: gold base + 3 stacked cones, swept back.
function makePlume() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffc533, metalness: 0.8, roughness: 0.3 }));
  g.add(base);
  const tilt = new THREE.Group();
  tilt.rotation.x = -0.5; // model faces +Z, so tip leans toward -Z (back)
  const cols = [0xff4f81, 0xd9304f, 0xffc533];
  cols.forEach((c, i) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.09 - i * 0.015, 0.16, 8), toon({ color: c }));
    cone.position.y = 0.08 + i * 0.12;
    tilt.add(cone);
  });
  g.add(tilt);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.raycast = () => {}; } });
  return g;
}

export function makeCrown() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffc533, metalness: 0.9, roughness: 0.25, emissive: 0x5a3c00, side: THREE.DoubleSide });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 20, 1, true), mat);
  band.position.y = 0.06;
  g.add(band);
  const gemCols = [0xff4f81, 0x3fa9f5, 0x52d273, 0xa66cff, 0xff7a3d];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), mat);
    spike.position.set(Math.cos(a) * 0.19, 0.19, Math.sin(a) * 0.19);
    const gem = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshStandardMaterial({ color: gemCols[i], emissive: gemCols[i], emissiveIntensity: 0.5 }));
    gem.position.set(Math.cos(a) * 0.205, 0.06, Math.sin(a) * 0.205);
    g.add(spike, gem);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function buildKayKitBody(tpl, color, aiden) {
  const body = SkeletonUtils.clone(tpl.scene);
  const mats = [];
  const cache = new Map();
  body.traverse(o => {
    if (!o.isMesh) return;
    if (!o.isSkinnedMesh && PROP_RE.test(o.name)) { o.visible = false; return; }
    if (aiden && !o.isSkinnedMesh && HAT_RE.test(o.name)) { o.visible = false; return; }
    const convert = (m) => {
      if (!cache.has(m)) { const t = addRim(toonFrom(m), color); cache.set(m, t); mats.push(t); }
      return cache.get(m);
    };
    o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material);
    o.castShadow = true;
    o.frustumCulled = false;
  });
  const wrap = new THREE.Group();
  const big = tpl.key === 'knight' ? 1.18 : 1;
  body.scale.setScalar(tpl.scale * big);
  body.position.y = tpl.yOffset * big;
  wrap.add(body);
  const mixer = new THREE.AnimationMixer(body);
  const actions = {};
  for (const [role, clip] of Object.entries(tpl.clips)) {
    if (!clip) continue;
    const a = mixer.clipAction(clip);
    if (['jump', 'land', 'shoot', 'hit', 'dead', 'chop'].includes(role)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    actions[role] = a;
  }
  return {
    wrap, mats, mixer, actions,
    hand: tpl.hand ? body.getObjectByName(tpl.hand) : null,
    head: tpl.head ? body.getObjectByName(tpl.head) : null,
    headTop: tpl.headTop * big,
  };
}

// Articulated primitive rig used only when a KayKit GLB is missing.
function buildFallbackBody(color) {
  const mats = [];
  const main = addRim(toon({ color: new THREE.Color(color) }), color, 0.5); mats.push(main);
  const trim = addRim(toon({ color: 0xffffff }), color, 0.5); mats.push(trim);
  const skin = addRim(toon({ color: 0xffd9b8 }), color, 0.4); mats.push(skin);
  const box = (w, h, d, m) => { const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); me.castShadow = true; return me; };
  const wrap = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.9; wrap.add(hips);
  const torso = new THREE.Group(); hips.add(torso);
  const chest = box(0.5, 0.6, 0.3, main); chest.position.y = 0.32; torso.add(chest);
  const belt = box(0.52, 0.08, 0.32, trim); belt.position.y = 0.04; torso.add(belt);
  const head = new THREE.Group(); head.position.y = 0.72; torso.add(head);
  const skull = box(0.36, 0.36, 0.34, skin); skull.position.y = 0.16; head.add(skull);
  const hat = partyHat(false); hat.position.y = 0.32; head.add(hat);
  const mkArm = (side) => {
    const sh = new THREE.Group(); sh.position.set(0.33 * side, 0.56, 0); torso.add(sh);
    const up = box(0.14, 0.32, 0.14, main); up.position.y = -0.16; sh.add(up);
    const el = new THREE.Group(); el.position.y = -0.32; sh.add(el);
    const lo = box(0.12, 0.28, 0.12, skin); lo.position.y = -0.14; el.add(lo);
    const hand = new THREE.Group(); hand.position.y = -0.3; el.add(hand);
    return { sh, el, hand };
  };
  const mkLeg = (side) => {
    const th = new THREE.Group(); th.position.set(0.13 * side, 0, 0); hips.add(th);
    const t = box(0.18, 0.42, 0.18, main); t.position.y = -0.21; th.add(t);
    const kn = new THREE.Group(); kn.position.y = -0.42; th.add(kn);
    const s = box(0.16, 0.42, 0.16, trim); s.position.y = -0.21; kn.add(s);
    return { th, kn };
  };
  const armL = mkArm(1), armR = mkArm(-1), legL = mkLeg(1), legR = mkLeg(-1);
  const parts = { hips, torso, head, armL, armR, legL, legR };
  return { wrap, mats, mixer: null, actions: null, hand: armR.hand, head, headTop: 0.4, parts };
}

// rig API: {root, play(role), trigger(role), setColor, getMuzzle(out), ...}
// Original outfit: tint the body, glow (optional), head piece follows the head bone, back piece rides on the body.
function applySkin(rig, skinId, color) {
  const s = SKIN_BUILDERS[skinId](THREE, toon, color);
  if (s.tint !== null && s.tint !== undefined) { const t = new THREE.Color(s.tint); for (const m of rig.mats) m.color.multiply(t); }
  rig.baseEmissive = s.emissive !== null && s.emissive !== undefined ? new THREE.Color(s.emissive) : null;
  if (s.hideHat) {
    rig.wrap.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && HAT_RE.test(o.name)) o.visible = false; });
    if (rig.plume) rig.plume.visible = false;
    if (rig.hat) rig.hat.visible = false;
  }
  const scale = rig.charKey === 'knight' ? 1.18 : 1;
  if (s.head) { s.head.scale.setScalar(scale); rig.skinHead = s.head; rig.root.add(s.head); }
  if (s.back) { s.back.scale.setScalar(scale); s.back.position.set(0, 1.05 * scale, -0.08 * scale); rig.skinBack = s.back; rig.facing.add(s.back); }
  rig.skin = skinId;
}

// ------------------------------------------------------------------ weapon rig attachment (r4 perf): built lazily, templates shared between rigs, static meshes merged per material
// An idle rig used to carry 8 hidden weapon groups (about 60 meshes). Now a weapon is created the first time it is equipped; the merged geometry/materials come from one
// template per weapon (sniper bolt = its own animated sub-group, Arc Blaster keeps its per-instance animated parts and is built per rig).
const WEAPON_KEYS = ['ar', 'sg', 'smg', 'sniper', 'gold', 'arc', 'pick', 'pistol'];
const WEAPON_SET = new Set(WEAPON_KEYS);
const WTPL = new Map();
const matSig = (m) => [m.type, m.map ? m.map.uuid : '', m.color ? m.color.getHex() : 0, m.emissive ? m.emissive.getHex() : 0, m.metalness || 0, m.roughness || 0, m.transparent ? 1 : 0, m.opacity, m.side, m.alphaTest || 0, m.blending].join('|');
function bakeWeaponTemplate(src) {
  if (src.userData.update || src.userData.dispose) return null; // animated parts live in closures: not bakeable
  src.updateMatrixWorld(true);
  const bolt = src.userData.bolt || null, inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const buckets = new Map();
  let ok = true;
  src.traverse((o) => {
    if (!ok || o === src) return;
    for (let p = o; p; p = p.parent) if (p === bolt) return;
    if (o.isGroup) return;
    if (!o.isMesh || Array.isArray(o.material) || !o.geometry.attributes.position) { ok = false; return; }
    const m = o.material, geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', geo.attributes.position); g.setAttribute('normal', geo.attributes.normal);
    if (m.map && geo.attributes.uv) g.setAttribute('uv', geo.attributes.uv);
    g.applyMatrix4(_m1.copy(inv).multiply(o.matrixWorld));
    const key = matSig(m) + '|' + (o.castShadow ? 1 : 0) + '|' + (g.attributes.uv ? 1 : 0);
    let b = buckets.get(key); if (!b) { b = { mat: m, shadow: o.castShadow, geos: [] }; buckets.set(key, b); }
    b.geos.push(g);
  });
  if (!ok) return null;
  const parts = [];
  for (const b of buckets.values()) { const geo = mergeGeometries(b.geos, false); if (!geo) return null; geo.computeBoundingSphere(); parts.push({ geo, mat: b.mat, shadow: b.shadow }); }
  return { parts, bolt, boltZ: src.userData.boltZ, muzzle: src.userData.muzzle.clone(), key: src.userData.key };
}
function rigWeapon(models, k) {
  const spec = WEAPON_SPEC[k];
  const tk = k + (spec && models && models[spec.model] ? 'g' : 'p');
  let t = WTPL.get(tk);
  if (t === undefined) { t = bakeWeaponTemplate(makeWeapon(models, k)); WTPL.set(tk, t); }
  if (!t) return makeWeapon(models, k);
  const g = new THREE.Group();
  for (const b of t.parts) { const m = new THREE.Mesh(b.geo, b.mat); m.castShadow = b.shadow; m.raycast = () => {}; g.add(m); }
  if (t.bolt) { const bolt = t.bolt.clone(true); bolt.traverse((o) => { o.raycast = () => {}; }); g.add(bolt); g.userData.bolt = bolt; g.userData.boltZ = t.boltZ; }
  g.userData.muzzle = t.muzzle.clone(); g.userData.key = t.key;
  return g;
}
function ensureWeapon(rig, k) {
  let w = rig._wm[k];
  if (!w) { w = rigWeapon(rig._models, k); w.visible = false; rig.root.add(w); rig._wm[k] = w; }
  return w;
}

export function makeCharacter(models, charKey, color, opts = {}) {
  const hero = HERO_SET.has(charKey);
  const tpl = !hero && models && models.chars ? models.chars[charKey] : null;
  const aiden = /aiden/i.test(opts.name || '');
  let gb = null, gtpl = hero ? heroTplFor(charKey, opts.variant === 1 ? 1 : 0) : null; // heroH5: the user's GLB hero, else the procedural one
  if (gtpl) { try { gb = buildGlbHeroBody(gtpl, color); } catch (e) { gtpl.broken = true; gtpl = null; console.warn(`[heroes] ${charKey}: the model could not be built (${e && e.message}); using the built-in hero`); } }
  const b = gb || (hero ? buildHeroBody(THREE, toon, addRim, charKey, opts.variant === 1 ? 1 : 0, color, { lite: QUALITY.mode === 'fast', camFade: TOY3.withCamFade })
    : tpl ? buildKayKitBody(tpl, color, aiden) : buildFallbackBody(color));
  const root = new THREE.Group();
  const facing = new THREE.Group(); // rotated by yaw; model faces +Z inside
  facing.rotation.order = 'YXZ'; // yaw first, then lean forward/back in the character's own frame
  root.add(facing);
  facing.add(b.wrap);
  if (!tpl && !hero && charKey === 'knight') b.wrap.scale.setScalar(1.18);
  const rig = {
    root, facing, ...b, kaykit: !!tpl, hero, heroAnim: hero && !gb ? animateHero : null, charKey, variant: opts.variant === 1 ? 1 : 0, custom: !!gb, wofs: gtpl ? gtpl.wofs : null, color, aiden,
    cur: null, oneShot: null, oneShotT: 0, flash: 0, recoil: 0, shotT: 9, reloadT: 0, reloadK: 0, equipT: 0, swing: 0, lean: 0, t: Math.random() * 10, deadT: 0,
    weapons: {}, weaponKey: null, tag: null, crown: null, hat: null, sparkleT: 0, glider: null,
  };
  // the glider wing is built the first time the rig glides (see animateCharacter); its program is compiled by the warm-up pass
  // gfxA: soft blob shadow, only shown in Ultra-Fast (where the shadow map is off)
  rig.blob = new THREE.Mesh(blobGeo(), blobMat());
  rig.blob.rotation.set(-Math.PI / 2, 0, 1.039); rig.blob.scale.set(0.86, 2.3, 1); rig.blob.position.set(-0.69, 0.04, -0.41); rig.blob.renderOrder = 1; rig.blob.raycast = () => {}; rig.blob.visible = false; // style2 V2 (Ultra-Fast hero shadow): a soft ellipse stretched away from the sun (azimuth of RLIGHT's sun offset), covering the feet, so it reads as a cast shadow, not a smudge
  root.add(rig.blob);
  rig.contact = new THREE.Mesh(blobGeo(), blobMat()); // gfxC: contact shadow for the shadow-mapped tiers
  rig.contact.rotation.x = -Math.PI / 2; rig.contact.position.y = 0.04; rig.contact.scale.setScalar(1.15); rig.contact.renderOrder = 1; rig.contact.raycast = () => {}; rig.contact.visible = false;
  root.add(rig.contact);
  rig.squash = 0; rig.airT = 0; rig.wasAir = false; rig.trailT = 0;
  if (models) LAST_MODELS = models;
  rig._wm = {}; rig._models = models; // weapons are built on first equip (ensureWeapon); rig.weapons[k] still works through lazy getters
  for (const k of WEAPON_KEYS) Object.defineProperty(rig.weapons, k, { get: () => ensureWeapon(rig, k), enumerable: true, configurable: true });
  if (opts.name) {
    rig.tag = nameTag(opts.name, color, aiden);
    rig.tag.position.y = gb ? gtpl.height + 0.5 : hero ? 2.5 : 2.25; // heroes' hats / antennae reach ~2.2 m (a GLB hero: the measured height)
    rig.tag.visible = !opts.isLocal;
    root.add(rig.tag);
  }
  rig.crown = makeCrown();
  rig.crown.visible = false;
  root.add(rig.crown);
  if (aiden && rig.kaykit) { rig.hat = partyHat(true); root.add(rig.hat); }
  if (charKey === 'knight' && !rig.hat) { rig.plume = makePlume(); root.add(rig.plume); }
  if (opts.skin && SKIN_BUILDERS[opts.skin]) applySkin(rig, opts.skin, color);
  play(rig, opts.anim || 'aim', 0);
  return rig;
}

let _blobG = null, _blobM = null;
function blobGeo() { return _blobG || (_blobG = new THREE.PlaneGeometry(1.25, 1.25)); }
function blobMat() {
  if (_blobM) return _blobM;
  // style7 W1 (review #4, the navy smear under heroes in Ultra-Fast): the blob was an opaque navy (26,44,104) alpha gradient = a blue-black wedge on rust / sand / grass. It now MULTIPLIES the ground like the cast shadows do
  // (dst x (1 - a x (1 - SH_CAST)), blend factors DstColor / OneMinusSrcAlpha with a premultiplied colour = a x SH_CAST): rust stays rust, sand stays sand, never darker than the Balanced cast shadow (0.58 / 0.63 / 0.84 of lit).
  const tex = canvasTex(64, 64, (g, w, h) => {
    const sc = SH_CAST.split(',').map((x) => Math.round(255 * Number(x))), col = (a) => 'rgba(' + sc[0] + ',' + sc[1] + ',' + sc[2] + ',' + a + ')';
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, col(0.95)); gr.addColorStop(0.3, col(0.78)); gr.addColorStop(0.62, col(0.26)); gr.addColorStop(1, col(0));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  tex.colorSpace = THREE.NoColorSpace; // raw multiplier values (the Balanced HDR target multiplies linear light by exactly SH_CAST; the canvas path encodes it like the lit ground)
  _blobM = new THREE.MeshBasicMaterial({ map: tex, transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    opacity: QUALITY.mode === 'fast' ? 1 : 0.6, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  // drawn straight to the canvas (uGradeOn = 1, Ultra-Fast) the multiplier is sRGB-encoded after this shader, so it is raised to 2.2 first: the shadow darkens the DISPLAYED ground by SH_CAST (probe: 0.80 -> 0.58 at the centre)
  _blobM.onBeforeCompile = (sh) => { sh.uniforms.uGradeOn = GRADE_ON; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GRADE_DECL).replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix( diffuseColor.rgb, pow( diffuseColor.rgb, vec3( 2.2 ) ), uGradeOn );'); };
  _blobM.customProgramCacheKey = () => 'blobMul';
  return _blobM;
}

function play(rig, role, fade = 0.18) {
  if (rig.cur === role) return;
  if (rig.actions) {
    const next = rig.actions[role] || rig.actions.idle;
    const prev = rig.cur ? rig.actions[rig.cur] : null;
    if (!next) return;
    if (prev === next) { rig.cur = role; return; }
    next.reset();
    next.setEffectiveTimeScale(next._rev ? -1 : 1).setEffectiveWeight(1); // _rev: a hero's back-pedal = its run clip played in reverse
    if (prev && fade > 0) next.crossFadeFrom(prev, fade, false);
    else if (prev) prev.stop();
    next.play();
  }
  rig.cur = role;
}

export function triggerAnim(rig, role) {
  if (role === 'hit') rig.flash = 0.14;
  if (role === 'shoot') { rig.recoil = 1; rig.shotT = 0; }
  if (role === 'chop') rig.swing = 1;
  if (rig.glb && rig.glb.ctl) { // style6 Z2: UBC hero overlays
    const c = rig.glb.ctl;
    if (role === 'land') { rig.oneShot = 'land'; rig.oneShotT = 0.42; } else if (role === 'hit') c.fire('hit', 0.45, 0.85); else if (role === 'shoot') c.fire('shoot', 0.22, 0.75); else if (role === 'chop') c.fire('chop', 0.55, 1); else if (role === 'build') c.fire('build', 0.5, 0.9); else if (role === 'reload') c.fire('reload', 1.6, 0.6);
    return;
  }
  if (!rig.actions && rig.heroAnim && (role === 'land' || role === 'hit' || role === 'shoot' || role === 'build')) { rig.oneShot = role; rig.oneShotT = role === 'land' ? 0.4 : role === 'hit' || role === 'build' ? 0.3 : 0.2; return; } // style6 Z2: the code-built heroes have land / hit / shoot poses in animateHero too
  if (!rig.actions || !rig.actions[role]) return;
  rig.oneShot = role;
  rig.oneShotT = role === 'shoot' ? 0.32 : role === 'chop' ? 0.5 : Math.min(0.6, rig.actions[role].getClip().duration);
}

export function disposeCharacter(rig) {
  if (rig.glb) disposeHeroRig(rig); // heroH5: per-rig skeletons / mixer (geometry + textures are shared with the template)
  else if (rig.mixer) rig.mixer.stopAllAction();
  rig.root.removeFromParent();
  rig.root.traverse(o => {
    if (o.isSprite) { if (o.material.map && !o.userData.sharedMap) o.material.map.dispose(); o.material.dispose(); }
  });
  for (const k in rig._wm) { const d = rig._wm[k].userData.dispose; if (d) d(); }
  rig.mats.forEach(m => m.dispose());
  if (rig.extras && rig.extras.glowMats) rig.extras.glowMats.forEach(m => m.dispose());
  if (rig.extras && rig.extras.skeleton) rig.extras.skeleton.dispose(); // frees the bone texture (geometry is shared by every rig of that hero)
  if (rig.glider) { rig.glider.traverse(o => { if (o.isMesh) o.material.dispose(); }); }
}

export function getMuzzle(rig, out) {
  const w = rig._wm[rig.weaponKey];
  if (!w || !w.visible) return rig.root.localToWorld(out.set(0.2, 1.4, 0.5));
  return w.localToWorld(out.copy(w.userData.muzzle));
}

// state: {anim, yaw, pitch, aimPoint?, weapon, alive, crown}
export function animateCharacter(rig, state, dt) {
  rig.t += dt;
  rig.facing.rotation.y = state.yaw + Math.PI; // yaw 0 looks toward -Z; model faces +Z
  // ----- base animation choice
  let role = state.alive === false ? 'dead' : (state.anim || 'aim');
  if (role === 'sprint' && !rig.heroAnim && !(rig.actions && rig.actions.sprint)) role = 'run'; // style6 Z2: rigs without a sprint clip run
  if (role === 'idle' && state.weapon) role = 'aim';
  const baseRole = role;
  if (rig.extras && rig.extras.setLite) rig.extras.setLite(QUALITY.mode === 'fast'); // realR1: Ultra-Fast uses the Lambert hero material
  if (rig.oneShot && role !== 'dead') {
    rig.oneShotT -= dt;
    const baseStill = role === 'aim' || role === 'idle';
    if (rig.oneShotT <= 0 || ((rig.oneShot === 'shoot' || rig.oneShot === 'chop' || rig.oneShot === 'land') && !baseStill)) rig.oneShot = null;
    else role = rig.oneShot;
  }
  // skydive = belly-down lean, glide = slight lean under the glider wing
  const leanTarget = role === 'sky' ? 1.15 : role === 'glide' ? 0.3 : 0;
  rig.lean += (leanTarget - rig.lean) * Math.min(1, dt * 6);
  rig.facing.rotation.x = rig.lean;
  rig.facing.position.y = rig.lean * 0.7;
  // glider opens (~0.25 s) / folds away (~0.2 s)
  const gk0 = rig.gliderK || 0;
  const gk = role === 'glide' ? Math.min(1, gk0 + dt / 0.25) : Math.max(0, gk0 - dt / 0.2);
  rig.gliderK = gk;
  if (!rig.glider && gk > 0.02) { rig.glider = makeGlider(rig.color); rig.glider.visible = false; rig.facing.add(rig.glider); if (rig.glb) rig.glider.position.y = rig.glb.tpl.gripY || rig.glb.tpl.height + 0.7; else if (rig.extras && rig.extras.gripY) rig.glider.position.y = rig.extras.gripY; }
  if (rig.glider) {
    rig.glider.visible = gk > 0.02;
    if (rig.glider.visible) rig.glider.scale.setScalar(gk * gk * (3 - 2 * gk));
  }
  // ----- gfxA feel: landing squash-and-stretch, Ultra-Fast blob shadow, skydive streaks
  {
    const alive = state.alive !== false;
    const air = baseRole === 'fall' || baseRole === 'jump' || baseRole === 'glide' || baseRole === 'sky';
    if (air) rig.airT += dt;
    else { if (rig.wasAir && alive && rig.airT > 0.18) { rig.squash = 0.001; rig.squashPow = Math.min(1, 0.35 + rig.airT * 0.8); } rig.airT = 0; }
    rig.wasAir = air;
    if (rig.squash > 0) { // damped wobble over ~0.34 s: squash first, then a small stretch overshoot
      rig.squash += dt;
      const t = rig.squash / 0.34;
      if (t >= 1) { rig.squash = 0; rig.facing.scale.set(1, 1, 1); }
      else {
        const s = Math.sin(t * Math.PI * 2.1) * Math.exp(-t * 3.0), k = ((rig._ha && rig._ha.mc) || (rig.glb && rig.glb.ctl) ? 0.07 : 0.17) * rig.squashPow; // style6 Z2: the mocap legs already carry the landing, so the squash is subtle there
        rig.facing.scale.set(1 + k * 0.6 * s, 1 - k * s, 1 + k * 0.6 * s);
      }
    }
    rig.blob.visible = QUALITY.mode === 'fast' && alive && !air;
    rig.contact.visible = QUALITY.mode !== 'fast' && alive && !air; // gfxC: same soft contact shadow under the feet in Balanced / High (the shadow map has no contact term)
    if (baseRole === 'sky' && alive) {
      rig.trailT -= dt;
      if (rig.trailT <= 0) {
        rig.trailT = QUALITY.mode === 'fast' ? 0.14 : 0.07;
        if (!fx.cam || fx.cam.position.distanceToSquared(rig.root.position) < 6400) fx.skyStreak(rig.root.position);
      }
    }
  }
  if (rig.glb && rig.glb.ctl) { // style6 Z2: UBC hero = layered controller (no crossFade actions: the controller owns every weight)
    heroCtlStep(rig, state, role, dt);
    rig.mixer.update(dt);
    heroGlbAfter(rig, state, role, dt);
  } else if (rig.actions) {
    play(rig, role, role === 'dead' ? 0.1 : 0.25);
    if (rig.glb) heroGlbSpeed(rig, role, dt);
    rig.mixer.update(dt);
    if (rig.glb) heroGlbAfter(rig, state, role, dt); // spine pitch, arm IK for guns, procedural fall-over
  } else (rig.heroAnim || animateFallback)(rig, role, state, dt);

  // ----- hit flash
  rig.flash = Math.max(0, rig.flash - dt);
  const fl = rig.flash > 0 ? 0.65 : 0;
  for (const m of rig.mats) {
    if (fl > 0) m.emissive.setScalar(fl);
    else if (rig.baseEmissive) m.emissive.copy(rig.baseEmissive); // outfit glow (e.g. Iron Guardian)
    else m.emissive.setScalar(0);
    if (state.shield && fl === 0 && !rig.baseEmissive) m.emissive.setRGB(0.03, 0.17, 0.27).multiplyScalar(0.7 + 0.3 * Math.sin(rig.t * 4.2)); // optional: pass state.shield
  }

  rig.root.updateMatrixWorld(true);

  // ----- weapon in hand, pointed at the aim target
  const wk = state.alive === false ? null : state.weapon;
  if (wk !== rig.weaponKey) {
    for (const k in rig._wm) rig._wm[k].visible = k === wk;
    rig.weaponKey = wk;
    rig.equipT = wk ? 1 : 0;
  }
  const w = wk && WEAPON_SET.has(wk) ? ensureWeapon(rig, wk) : null;
  if (w && !w.visible) w.visible = true; // just built
  if (w) {
    const handPos = _v1;
    if (rig.hand) rig.hand.getWorldPosition(handPos);
    else rig.root.localToWorld(handPos.set(0.25, 1.1, 0.35));
    const target = _v2;
    if (state.aimPoint) target.copy(state.aimPoint);
    else {
      const cp = Math.cos(state.pitch || 0);
      target.set(-Math.sin(state.yaw) * cp, Math.sin(state.pitch || 0), -Math.cos(state.yaw) * cp).multiplyScalar(60).add(handPos);
    }
    if (target.distanceToSquared(handPos) < 0.25) target.add(_v3.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw)));
    _m1.lookAt(target, handPos, UP); // +Z of the weapon points at the target
    _q1.setFromRotationMatrix(_m1);
    rig.recoil = Math.max(0, rig.recoil - dt * 9);
    rig.shotT += dt;
    if (wk === 'pick') {
      // held angled up; a swing raises it high then strikes down past level
      rig.swing = Math.max(0, rig.swing - dt * 2.4);
      const ang = rig.swing > 0 ? -1.3 + (1 - rig.swing) * 2.1 : -0.5;
      _q1.multiply(_q2.setFromAxisAngle(_xAxis, ang));
    }
    // ----- extra weapon motion in the aim frame (offset ox/oy/oz, rotation rx pitch / ry yaw / rz roll)
    let ox = rig.wofs ? rig.wofs[0] : 0, oy = rig.wofs ? rig.wofs[1] : 0, oz = rig.wofs ? rig.wofs[2] : 0, rx = 0, ry = 0, rz = 0; // wofs: heroes.json weaponOffset (aim frame)
    const rc = rig.recoil;
    if (wk === 'ar') { oz -= 0.05 * rc; rx -= 0.05 * rc; }
    else if (wk === 'sg') {
      oz -= 0.16 * rc; rx -= 0.22 * rc;
      const ph = (rig.shotT - 0.2) / 0.4; // pump: slide back and forward
      if (ph > 0 && ph < 1) { const s = Math.sin(ph * Math.PI); oz -= 0.07 * s; rx += 0.1 * s; }
    } else if (wk === 'gold') { oz -= 0.1 * rc; rx -= 0.12 * rc; }
    else if (wk === 'smg') { oz -= 0.035 * rc; rx -= 0.045 * rc; rz += 0.01 * rc; }
    else if (wk === 'pistol') { oz -= 0.07 * rc; rx -= 0.1 * rc; }
    else if (wk === 'sniper') {
      oz -= 0.2 * rc; rx -= 0.28 * rc;
      const slow = Math.max(0, 1 - rig.shotT / 0.5); // slower settling kick
      oz -= 0.05 * slow * slow; rx -= 0.06 * slow * slow;
      const ph = (rig.shotT - 0.5) / 0.7; // bolt cycle: bob + bolt handle slides back and forward
      let bs = 0;
      if (ph > 0 && ph < 1) { bs = Math.sin(ph * Math.PI); oz -= 0.04 * bs; oy += 0.02 * bs; rx += 0.07 * bs; rz += 0.05 * bs; }
      const bolt = w.userData.bolt;
      if (bolt) bolt.position.z = w.userData.boltZ - 0.09 * bs;
    }
    else if (wk === 'arc') {
      oz -= 0.012 * rc;
      if (rc > 0.1) { ox += (Math.random() - 0.5) * 0.014; oy += (Math.random() - 0.5) * 0.014; rz += (Math.random() - 0.5) * 0.04; rx += (Math.random() - 0.5) * 0.02; }
    }
    // reload: dip, roll ~35 deg, slightly back, magazine-swap bobs at 40% / 75%
    if (state.reloading && wk !== 'pick') rig.reloadT += dt; else rig.reloadT = 0;
    rig.reloadK += ((state.reloading && wk !== 'pick' ? 1 : 0) - rig.reloadK) * Math.min(1, dt * 9);
    if (rig.reloadK > 0.002) {
      const K = rig.reloadK, u = rig.reloadT / (state.reloadDur || 2);
      let bob = 0;
      if (Math.abs(u - 0.4) < 0.07) bob += Math.sin((u - 0.4) / 0.07 * Math.PI) * 0.06;
      if (Math.abs(u - 0.75) < 0.07) bob += Math.sin((u - 0.75) / 0.07 * Math.PI) * 0.045;
      oy += -0.2 * K + bob; oz -= 0.08 * K; rz += 0.61 * K; rx += 0.3 * K;
    }
    // equip: rises from low/behind with a slight spin
    if (rig.equipT > 0) {
      rig.equipT = Math.max(0, rig.equipT - dt / 0.3);
      const e = rig.equipT * rig.equipT;
      oy -= 0.35 * e; oz -= 0.25 * e; rx += 0.5 * e; ry += 0.9 * e;
    }
    // idle breathing sway while standing
    const still = (role === 'aim' || role === 'idle') ? 1 : 0.3;
    oy += Math.sin(rig.t * 1.7) * 0.006 * still; ox += Math.sin(rig.t * 0.9) * 0.004 * still; rx += Math.sin(rig.t * 1.7 + 0.5) * 0.01 * still;
    // convert world -> root local (root only has translation + no rotation)
    const rootQ = rig.root.getWorldQuaternion(_q3).invert();
    const back = _v3.set(ox, oy, oz).applyQuaternion(_q1);
    _q1.multiply(_q2.setFromEuler(_eu.set(rx, ry, rz)));
    w.quaternion.copy(rootQ).multiply(_q1);
    w.position.copy(rig.root.worldToLocal(handPos.add(back)));
    w.updateMatrixWorld(true);
    if (w.userData.update) w.userData.update(dt, rig.recoil > 0.1);
  }

  // ----- crown / gold party hat follow the head
  let headLocal = null;
  if (rig.head) {
    rig.head.getWorldPosition(_v1);
    headLocal = rig.root.worldToLocal(_v1);
  }
  const top = headLocal ? headLocal.y + rig.headTop : 1.85;
  const hx = headLocal ? headLocal.x : 0, hz = headLocal ? headLocal.z : 0;
  rig.crown.visible = !!state.crown;
  if (rig.crown.visible) { rig.crown.position.set(hx, top - 0.06 + (rig.hat ? 0.4 : 0), hz); rig.crown.rotation.y += dt * 0.8; }
  if (rig.hat) rig.hat.position.set(hx, top - 0.12, hz);
  if (rig.plume) { rig.plume.position.set(hx, top - 0.15, hz); rig.plume.rotation.y = rig.facing.rotation.y; }
  if (rig.skinHead) { rig.skinHead.position.set(hx, top, hz); rig.skinHead.rotation.y = rig.facing.rotation.y; }
  if (rig.tag) rig.tag.position.y = Math.max(2.2, top + 0.45) - (state.alive === false ? 1.2 : 0);

  if (rig.aiden && state.alive !== false) {
    rig.sparkleT -= dt;
    if (rig.sparkleT <= 0 && rig.tag) {
      rig.sparkleT = 0.18;
      rig.tag.getWorldPosition(_v1);
      fx.sparkle(_v1);
    }
  }
}

function animateFallback(rig, role, state, dt) {
  const p = rig.parts;
  const t = rig.t;
  const run = role === 'run' || role === 'strafeL' || role === 'strafeR' || role === 'back';
  const sw = run ? Math.sin(t * 11) : 0;
  const air = role === 'jump' || role === 'fall' || role === 'glide' || role === 'sky';
  p.legL.th.rotation.x = air ? -0.5 : sw * 0.8;
  p.legR.th.rotation.x = air ? 0.3 : -sw * 0.8;
  p.legL.kn.rotation.x = air ? 0.8 : Math.max(0, -sw) * 1.0;
  p.legR.kn.rotation.x = air ? 0.4 : Math.max(0, sw) * 1.0;
  p.hips.position.y = 0.9 + (run ? Math.abs(Math.cos(t * 11)) * 0.06 : Math.sin(t * 2) * 0.01);
  // arms forward holding the weapon
  const aimX = -1.35 - (state.pitch || 0);
  p.armR.sh.rotation.set(state.weapon ? aimX : sw * 0.6, 0, 0);
  p.armL.sh.rotation.set(state.weapon ? aimX + 0.15 : -sw * 0.6, 0, state.weapon ? -0.45 : 0);
  p.armL.el.rotation.x = state.weapon ? -0.2 : -0.3;
  p.armR.el.rotation.x = state.weapon ? -0.1 : -0.3;
  if (role === 'glide') { p.armL.sh.rotation.set(0, 0, 2.6); p.armR.sh.rotation.set(state.weapon ? aimX : 0, 0, state.weapon ? 0 : -2.6); }
  if (role === 'cheer') { const c = Math.sin(t * 8) * 0.3; p.armL.sh.rotation.set(0, 0, 2.8 + c); p.armR.sh.rotation.set(0, 0, -2.8 - c); }
  if (role === 'dead') {
    rig.deadT = Math.min(1, rig.deadT + dt * 2.5);
    rig.wrap.rotation.x = -Math.PI / 2 * rig.deadT;
    rig.wrap.position.y = 0.15 * rig.deadT;
  } else { rig.deadT = 0; rig.wrap.rotation.x = 0; rig.wrap.position.y = 0; }
  p.torso.rotation.x = role === 'shoot' ? -0.08 : 0;
}

// ------------------------------------------------------------------ original outfit skins
// Each builder returns { id, name, tint, emissive, head, back, hideHat } (head origin = top of head, back origin = upper back).
const skin_bananaBuddy = (() => {
// Banana Buddy: a cheerful kid in an original banana-peel hood.
function buildSkin(THREE, toon, color) {
  const peelOut = toon({ color: 0xffd83a });
  const peelIn = toon({ color: 0xe6b800 });
  const stemMat = toon({ color: 0x6b4a1f });
  peelIn.side = THREE.DoubleSide;
  peelOut.side = THREE.DoubleSide;

  const prep = (o) => {
    o.castShadow = true;
    o.raycast = () => {};
    return o;
  };

  // ---------- HEAD: peel hood ----------
  const head = new THREE.Group();
  head.name = 'banana-buddy-hood';

  // Crown cap hugging the top of the head (origin = top of head).
  const cap = prep(new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 14, 4, 0, Math.PI * 2, 0, Math.PI / 3), peelOut));
  cap.position.y = -0.28;
  cap.scale.set(1, 1, 1.02);
  head.add(cap);

  // Four drooping petals framing the head (side-front and side-back pairs).
  const sphereGeo = new THREE.SphereGeometry(1, 10, 6);
  const angles = [0.95, -0.95, 2.35, -2.35];
  const R = 0.31;
  angles.forEach((phi, i) => {
    const g = new THREE.Group();
    g.position.set(Math.sin(phi) * R, -0.25, Math.cos(phi) * R);
    g.rotation.order = 'YXZ';
    g.rotation.y = phi;
    g.rotation.x = -0.14; // bottom flares outward a little
    const w = i < 2 ? 0.14 : 0.15;
    const outer = prep(new THREE.Mesh(sphereGeo, peelOut));
    outer.scale.set(w, 0.21, 0.035);
    g.add(outer);
    const inner = prep(new THREE.Mesh(sphereGeo, peelIn));
    inner.scale.set(w * 0.82, 0.19, 0.03);
    inner.position.set(0, -0.005, -0.022);
    g.add(inner);
    head.add(g);
  });

  // Brown stem tip pointing up at the very top.
  const stem = prep(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.034, 0.09, 8), stemMat));
  stem.position.set(0, 0.06, 0);
  stem.rotation.z = 0.12;
  head.add(stem);
  const stemTip = prep(new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.035, 8), stemMat));
  stemTip.position.set(-0.006, 0.122, 0);
  stemTip.rotation.z = 0.12;
  head.add(stemTip);

  // ---------- BACK: small peel-tail cape ----------
  const back = new THREE.Group();
  back.name = 'banana-buddy-tail';
  const tail = new THREE.Group();
  tail.position.set(0, -0.2, -0.1);
  tail.rotation.x = 0.18; // bottom swings back a bit
  const tOut = prep(new THREE.Mesh(sphereGeo, peelOut));
  tOut.scale.set(0.15, 0.3, 0.03);
  tOut.position.z = -0.012;
  tail.add(tOut);
  const tIn = prep(new THREE.Mesh(sphereGeo, peelIn));
  tIn.scale.set(0.12, 0.27, 0.025);
  tIn.position.set(0, -0.01, 0.012);
  tail.add(tIn);
  back.add(tail);

  return {
    id: 'banana-buddy',
    name: 'Banana Buddy',
    tint: 0xffe14d,
    emissive: null,
    head,
    back,
    hideHat: true,
  };
}
return buildSkin;
})();
const skin_nightReaper = (() => {
// Night Reaper skin: a deep dusk-purple hood with glowing cyan eyes and a strapped crescent scythe.
// Original folklore-style design. Under ~1300 triangles, primitives only, no textures.
function buildSkin(THREE, toon, color) {
  const PI = Math.PI;

  const mk = (geo, mat, glow) => {
    const o = new THREE.Mesh(geo, mat);
    if (!glow) o.castShadow = true;
    o.raycast = () => {};
    return o;
  };

  // ---------- materials ----------
  const hoodMat = toon({ color: 0x2a2540, side: THREE.DoubleSide });
  const veilMat = toon({ color: 0x120f1f });
  const woodMat = toon({ color: 0x3b2a1e });
  const metalMat = toon({ color: 0x6f7a93 });
  const strapMat = toon({ color: color });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x7df9ff });

  // ---------- HEAD: deep hood (origin = top of head) ----------
  const head = new THREE.Group();
  head.name = 'night-reaper-head';
  const headCY = -0.28; // approximate centre of the round head

  // open-front hood shell: gap faces +Z (phi = PI/2), hangs down to about y = -0.55
  const gap = 0.72;
  const shell = mk(
    new THREE.SphereGeometry(0.34, 16, 10, PI / 2 + gap, 2 * PI - 2 * gap, 0, 2.5),
    hoodMat
  );
  shell.position.set(0, headCY, 0);
  head.add(shell);

  // dark shadowy face veil so the eyes pop (slightly larger than the head)
  const veil = mk(
    new THREE.SphereGeometry(0.29, 8, 6, PI / 2 - 0.62, 1.24, 0.95, 1.35),
    veilMat
  );
  veil.position.set(0, headCY, 0);
  head.add(veil);

  // pointed hood tip, flopping back and drooping at the end
  const tipA = mk(new THREE.CylinderGeometry(0.04, 0.11, 0.4, 10, 1), hoodMat);
  tipA.position.set(0, 0.09, -0.384);
  tipA.rotation.x = -0.8;
  head.add(tipA);

  const tipB = mk(new THREE.ConeGeometry(0.04, 0.2, 8, 1), hoodMat);
  tipB.position.set(0, 0.17, -0.61);
  tipB.rotation.x = -2.2;
  head.add(tipB);

  // little player-colour bead on the end of the tip
  const bead = mk(new THREE.SphereGeometry(0.03, 6, 5), strapMat);
  bead.position.set(0, 0.11, -0.69);
  head.add(bead);

  // glowing eyes
  for (const sx of [-1, 1]) {
    const eye = mk(new THREE.SphereGeometry(0.035, 6, 5), glowMat, true);
    eye.position.set(sx * 0.08, -0.26, 0.285);
    eye.scale.set(1, 1.3, 0.7);
    head.add(eye);
  }

  // ---------- BACK: short cape + diagonal scythe (origin = upper back) ----------
  const back = new THREE.Group();
  back.name = 'night-reaper-back';

  // short open cape draped behind the shoulders
  const cape = mk(
    new THREE.CylinderGeometry(0.2, 0.24, 0.8, 12, 1, true, PI - 1.1, 2.2),
    hoodMat
  );
  cape.position.set(0, -0.25, 0.04);
  back.add(cape);

  // scythe assembled in its own local frame (shaft along +Y), then tilted ~40 degrees
  const scythe = new THREE.Group();
  scythe.position.set(0, -0.1, -0.25);
  scythe.rotation.z = -0.7;
  back.add(scythe);

  const shaft = mk(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 8, 1), woodMat);
  scythe.add(shaft);

  // end cap at the bottom
  const cap = mk(new THREE.SphereGeometry(0.03, 8, 6), metalMat);
  cap.position.set(0, -0.6, 0);
  scythe.add(cap);

  // leather straps wrapped round the shaft (player colour)
  for (const y of [-0.28, 0.02]) {
    const strap = mk(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10, 1), strapMat);
    strap.position.set(0, y, 0);
    scythe.add(strap);
  }

  // curved blade: flattened torus arc sweeping out and back down from the shaft top
  const R = 0.32;
  const bladeCY = 0.6 - R;
  const blade = mk(new THREE.TorusGeometry(R, 0.035, 6, 16, 1.9), metalMat);
  blade.position.set(0, bladeCY, 0);
  blade.rotation.z = -0.3;
  blade.scale.set(1, 1, 0.3);
  scythe.add(blade);

  // glowing cutting edge on the inner (concave) side
  const edge = mk(new THREE.TorusGeometry(R - 0.035, 0.009, 4, 16, 1.9), glowMat, true);
  edge.position.set(0, bladeCY, 0);
  edge.rotation.z = -0.3;
  edge.scale.set(1, 1, 0.4);
  scythe.add(edge);

  // pointed blade tip
  const bladeTip = mk(new THREE.ConeGeometry(0.035, 0.12, 8, 1), metalMat);
  bladeTip.position.set(0.288, 0.129, 0);
  bladeTip.rotation.z = 2.84;
  bladeTip.scale.set(1, 1, 0.3);
  scythe.add(bladeTip);

  // collar where the blade meets the shaft
  const collar = mk(new THREE.CylinderGeometry(0.032, 0.032, 0.06, 8, 1), metalMat);
  collar.position.set(0, 0.57, 0);
  scythe.add(collar);

  return {
    id: 'night-reaper',
    name: 'Night Reaper',
    tint: 0x4a4466,
    emissive: null,
    head,
    back,
    hideHat: true,
  };
}
return buildSkin;
})();
const skin_ironGuardian = (() => {
// Iron Guardian: original friendly silver-and-teal robot-armour skin.
function buildSkin(THREE, toon, color) {
  const SILVER = 0xd5dde4, TEAL = 0x2bb8a8, GLOW = 0x3ff5e0, DARK = 0x4a5a66;

  const metal = new THREE.MeshStandardMaterial({ color: SILVER, metalness: 0.85, roughness: 0.3 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: DARK, metalness: 0.8, roughness: 0.4 });
  const tealMat = toon({ color: TEAL });
  const glowMat = new THREE.MeshBasicMaterial({ color: GLOW, side: THREE.DoubleSide });

  function add(parent, geo, mat, x, y, z, opts) {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    if (opts) {
      if (opts.rot) o.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
      if (opts.scale) o.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
    }
    o.castShadow = mat !== glowMat;
    o.raycast = () => {};
    parent.add(o);
    return o;
  }

  // ---------- HEAD (origin = top of head) ----------
  const head = new THREE.Group();
  head.name = 'iron-guardian-head';

  // dome helmet (~250 tris; lowered from 20x14 to stay under the 1500-triangle skin budget)
  add(head, new THREE.SphereGeometry(0.33, 14, 10), metal, 0, -0.27, 0);

  // glowing visor band across the front (partial cylinder, ~32 tris)
  const arc = Math.PI * 0.62;
  add(head, new THREE.CylinderGeometry(0.338, 0.338, 0.085, 16, 1, true, -arc / 2, arc), glowMat, 0, -0.28, 0);

  // dark trim strips above and below the visor
  const trimArc = Math.PI * 0.66;
  add(head, new THREE.CylinderGeometry(0.336, 0.336, 0.018, 16, 1, true, -trimArc / 2, trimArc), darkMetal, 0, -0.22, 0);
  add(head, new THREE.CylinderGeometry(0.336, 0.336, 0.018, 16, 1, true, -trimArc / 2, trimArc), darkMetal, 0, -0.34, 0);

  // ear pods (teal discs on the sides)
  for (const s of [-1, 1]) {
    add(head, new THREE.CylinderGeometry(0.07, 0.07, 0.05, 14), tealMat, s * 0.325, -0.3, -0.02, { rot: [0, 0, Math.PI / 2] });
    add(head, new THREE.CylinderGeometry(0.04, 0.04, 0.054, 12), metal, s * 0.327, -0.3, -0.02, { rot: [0, 0, Math.PI / 2] });
  }

  // two swept-back teal fins on top
  for (const s of [-1, 1]) {
    add(head, new THREE.ConeGeometry(0.045, 0.24, 8), tealMat, s * 0.07, 0.01, -0.1, {
      rot: [-Math.PI / 2 + 0.55, 0, s * -0.18],
      scale: [1, 1, 0.6],
    });
  }

  // small antenna bobble at the back of the dome
  add(head, new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: GLOW }), 0, -0.02, -0.2);

  // ---------- BACK (jetpack; origin = mid upper back) ----------
  const back = new THREE.Group();
  back.name = 'iron-guardian-back';

  // rounded box body: box + half-round top and bottom caps
  add(back, new THREE.BoxGeometry(0.35, 0.32, 0.18), metal, 0, 0, -0.15);
  add(back, new THREE.CylinderGeometry(0.09, 0.09, 0.35, 14, 1, false, 0, Math.PI * 2), metal, 0, 0.16, -0.15, {
    rot: [0, 0, Math.PI / 2], scale: [1, 1, 1],
  });
  // teal accent stripe + dark panel on the back face
  add(back, new THREE.BoxGeometry(0.2, 0.025, 0.012), tealMat, 0, 0.06, -0.246);
  add(back, new THREE.BoxGeometry(0.26, 0.14, 0.01), darkMetal, 0, -0.06, -0.243);
  // little strap bracket toward the spine
  add(back, new THREE.BoxGeometry(0.12, 0.28, 0.03), darkMetal, 0, 0, -0.045);

  // twin thrusters underneath
  for (const s of [-1, 1]) {
    const x = s * 0.095;
    add(back, new THREE.CylinderGeometry(0.06, 0.075, 0.16, 14), metal, x, -0.24, -0.15);
    add(back, new THREE.CylinderGeometry(0.078, 0.078, 0.025, 14), darkMetal, x, -0.165, -0.15);
    // glowing teal ring at the nozzle
    add(back, new THREE.TorusGeometry(0.068, 0.012, 6, 16), glowMat, x, -0.322, -0.15, { rot: [Math.PI / 2, 0, 0] });
    // inner glow disc
    add(back, new THREE.CircleGeometry(0.06, 12), glowMat, x, -0.318, -0.15, { rot: [Math.PI / 2, 0, 0] });
  }

  return {
    id: 'iron-guardian', name: 'Iron Guardian',
    tint: 0xc9d3dc,
    emissive: 0x0f4a46,
    head,
    back,
    hideHat: true,
  };
}
return buildSkin;
})();
const skin_partyHero = (() => {
// Party Hero skin: polka-dot party bandana, streamer popper, backpack with a floating balloon.
function buildSkin(THREE, toon, color) {
  const pc = new THREE.Color(color);
  const darker = pc.clone().multiplyScalar(0.7);

  const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.rotation.set(rx, ry, rz);
    o.scale.set(sx, sy, sz);
    o.castShadow = true;
    o.raycast = () => {};
    parent.add(o);
    return o;
  };

  // ---------------- HEAD ----------------
  const head = new THREE.Group();
  const bandMat = toon({ color: pc });
  bandMat.side = THREE.DoubleSide;
  const whiteMat = toon({ color: 0xffffff });

  // band
  add(head, new THREE.CylinderGeometry(0.3, 0.3, 0.08, 24, 1, true), bandMat, 0, -0.12, 0);

  // polka dots (skip the back where the knot sits)
  const dotGeo = new THREE.SphereGeometry(0.026, 6, 4);
  const dotCount = 9;
  for (let i = 0; i < dotCount; i++) {
    const t = -Math.PI * 0.78 + (i / (dotCount - 1)) * Math.PI * 1.56;
    const r = 0.301;
    const yy = -0.12 + (i % 2 === 0 ? 0.012 : -0.014);
    add(head, dotGeo, whiteMat, Math.sin(t) * r, yy, Math.cos(t) * r, 0, t, 0, 1, 1, 0.35);
  }

  // knot at the back + two tails angled down
  add(head, new THREE.SphereGeometry(0.052, 8, 6), bandMat, 0, -0.12, -0.31);
  add(head, new THREE.ConeGeometry(0.036, 0.15, 6), bandMat, 0.055, -0.205, -0.33, 0.25, 0, Math.PI + 0.38);
  add(head, new THREE.ConeGeometry(0.036, 0.15, 6), bandMat, -0.055, -0.205, -0.33, 0.25, 0, Math.PI - 0.38);

  // party popper streamer curl (side, +x)
  const coneGeo = new THREE.ConeGeometry(0.03, 0.12, 8);
  const sCols = [0xffd23f, 0x3ddc97, 0xff7a3d];
  for (let i = 0; i < 3; i++) {
    const m = toon({ color: sCols[i] });
    add(head, coneGeo, m, 0.3 + i * 0.045, -0.02 + i * 0.07, 0.07 - i * 0.02, 0.2 * i, 0, -0.9 + i * 0.9);
  }

  // ---------------- BACK ----------------
  const back = new THREE.Group();
  const packMat = toon({ color: pc });
  const strapMat = toon({ color: darker });

  // body of the pack + rounded top
  add(back, new THREE.BoxGeometry(0.36, 0.4, 0.2), packMat, 0, 0, -0.17);
  add(back, new THREE.CylinderGeometry(0.1, 0.1, 0.36, 16), packMat, 0, 0.2, -0.17, 0, 0, Math.PI / 2);
  // white front pocket (outer face, -z)
  add(back, new THREE.BoxGeometry(0.24, 0.16, 0.04), whiteMat, 0, -0.08, -0.28);
  // straps on the spine side
  add(back, new THREE.BoxGeometry(0.05, 0.36, 0.03), strapMat, 0.11, 0, -0.065);
  add(back, new THREE.BoxGeometry(0.05, 0.36, 0.03), strapMat, -0.11, 0, -0.065);

  // balloon on a thin string: top at y = +0.9
  const balloonMat = toon({ color: 0xff4f81 });
  const stringMat = toon({ color: 0xf2f2f2 });
  add(back, new THREE.CylinderGeometry(0.004, 0.004, 0.6, 5), stringMat, 0, 0.28, -0.17);
  add(back, new THREE.SphereGeometry(0.16, 14, 10), balloonMat, 0, 0.716, -0.17, 0, 0, 0, 1, 1.15, 1);
  add(back, new THREE.ConeGeometry(0.025, 0.04, 6), balloonMat, 0, 0.52, -0.17, 0, 0, Math.PI);

  return {
    id: 'party-hero',
    name: 'Party Hero',
    tint: 0xbfd9ff,
    emissive: null,
    head,
    back,
    hideHat: true,
  };
}
return buildSkin;
})();
const SKIN_BUILDERS = { 'banana-buddy': skin_bananaBuddy, 'night-reaper': skin_nightReaper, 'iron-guardian': skin_ironGuardian, 'party-hero': skin_partyHero };
export const SKINS = [{ id: 'none', name: 'Classic' }, { id: 'banana-buddy', name: 'Banana Buddy' }, { id: 'night-reaper', name: 'Night Reaper' }, { id: 'iron-guardian', name: 'Iron Guardian' }, { id: 'party-hero', name: 'Party Hero' }];

// ------------------------------------------------------------------ props
// ------------------------------------------------------------------ toyT3: shared helpers + build pieces (soft rounded panels per material)
// Every gameplay object below is rounded parts baked into ONE vertex-coloured geometry and drawn with toyMat (glossy vinyl). Source geometries come from toy.js (cached) and are cloned, never mutated.
const P3 = TOY3.PAL;
let _vcm = null;
const keepMat = (m) => { m.dispose = () => {}; return m; }; // shared toy materials survive disposeCharacter (it disposes every mesh material of a rig: that would drop the shared programs)
const vcMat = () => _vcm || (_vcm = TOY3.toyMat(0xffffff, { vertexColors: true, gloss: 0.62, rim: 0.4 }));
const _bpE = new THREE.Euler(), _bpQ = new THREE.Quaternion(), _bpM = new THREE.Matrix4(), _bpP = new THREE.Vector3(), _bpS = new THREE.Vector3(), _bpC = new THREE.Color();
// parts: [geometry, hex, x, y, z, rx, ry, rz, sx, sy, sz] -> merged, vertex-coloured, uv-less geometry
function bakeToy(parts) {
  const out = [];
  for (const p of parts) {
    let g = p[0].clone(); if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); // rBox is non-indexed, spheres / capsules are indexed: merge needs one kind
    _bpE.set(p[5] || 0, p[6] || 0, p[7] || 0, 'YXZ'); _bpQ.setFromEuler(_bpE);
    g.applyMatrix4(_bpM.compose(_bpP.set(p[2] || 0, p[3] || 0, p[4] || 0), _bpQ, _bpS.set(p[8] ?? 1, p[9] ?? 1, p[10] ?? 1)));
    _bpC.set(p[1]); const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = _bpC.r; c[i * 3 + 1] = _bpC.g; c[i * 3 + 2] = _bpC.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    out.push(g);
  }
  const m = mergeGeometries(out, false); for (const g of out) g.dispose();
  return m;
}
const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
// a toy mesh from baked parts (vertex colours, shared glossy material)
const toyBaked = (parts, shadow = true) => { const m = new THREE.Mesh(bakeToy(parts), vcMat()); m.castShadow = shadow; return m; };

// ---- build pieces (realR3): wood = framed planks, stone = stone blocks, metal = riveted plates (real.js materials, r3build.js). getBuildGeo(kind, edit, mat): the 3rd argument picks the per-material detail.
// style6 Z3: the optional 4th argument `mask` (3x3 tile mask, bit row * 3 + col = tile cut out) selects the tile-edit variant; mask 0 / undefined = the legacy `edit` preset geometry.
export function getBuildGeo(kind, edit = 0, mat = 'wood', mask = 0) { return kind === 'wall' ? (mask ? R3U.wallMaskGeo(mask, mat) : R3U.wallGeo(edit, mat)) : kind === 'floor' ? (mask ? R3U.floorMaskGeo(mask, mat) : R3U.floorGeo(edit, mat)) : R3U.rampGeo(mat); }
export function makeWall(ghost = false, mat = 'wood', edit = 0, mask = 0) {
  const m = new THREE.Mesh(mask ? R3U.wallMaskGeo(mask, mat) : R3U.wallGeo(edit, mat), ghost ? R3U.ghostMat() : R3U.buildMat(mat));
  m.castShadow = !ghost; m.receiveShadow = !ghost;
  return m;
}
// Floor slab: 4 x 0.2 x 4 (game.js sets position.y = surface y - 0.1).
export function makeFloor(ghost = false, mat = 'wood', edit = 0, mask = 0) {
  const m = new THREE.Mesh(mask ? R3U.floorMaskGeo(mask, mat) : R3U.floorGeo(edit, mat), ghost ? R3U.ghostMat() : R3U.buildMat(mat));
  m.castShadow = !ghost; m.receiveShadow = !ghost;
  return m;
}
// Ramp over one 4 m cell rising 3 m toward local +Z (game.js rotates it per direction).
export function makeRamp(ghost = false, mat = 'wood') {
  const m = new THREE.Mesh(R3U.rampGeo(mat), ghost ? R3U.ghostMat() : R3U.buildMat(mat));
  m.castShadow = !ghost; m.receiveShadow = !ghost;
  return m;
}

// ------------------------------------------------------------------ shared canvas helpers (bus / drop)
function rrectPath(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function cylBetween(a, b, r, mat, seg = 6) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

// Party balloon (toyT3): soft pastel candy stripes on a smooth bulb (unit: max radius 1, height 2.08) + a gold star emblem. Used by the bus and the supply drop. ~900 tris.
const BALLOON = {};
function balloonShared() {
  if (BALLOON.geo) return BALLOON;
  const prof = [[0.1, 0], [0.2, 0.1], [0.44, 0.32], [0.72, 0.58], [0.92, 0.84], [1.0, 1.12], [0.94, 1.4], [0.78, 1.66], [0.52, 1.88], [0.24, 2.02], [0.001, 2.08]];
  const curve = new THREE.SplineCurve(prof.map(p => new THREE.Vector2(p[0], p[1])));
  BALLOON.geo = new THREE.LatheGeometry(curve.getPoints(14), 20);
  BALLOON.tex = canvasTex(512, 256, (c, w, h) => {
    const cols = ['#ff9ec7', '#fff3dc', '#8fe3c0', '#fff3dc', '#ffd45c', '#fff3dc', '#b9a6ff', '#fff3dc'];
    const n = cols.length;
    for (let k = 0; k < n; k++) c.fillStyle = cols[k], c.fillRect((k / n) * w, 0, w / n + 1, h);
    for (const u of [0.25, 0.75]) { // emblem: a gold star on a white disc
      const cx = u * w, cy = h * 0.5;
      c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(cx, cy, 34, 44, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ffd45c'; c.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 0.5 : 1; c.lineTo(cx + Math.cos(a) * 24 * rr, cy + 3 + Math.sin(a) * 28 * rr); }
      c.closePath(); c.fill();
    }
  });
  BALLOON.tex.wrapS = THREE.RepeatWrapping;
  const base = TOY3.toyMat(0xffffff, { gloss: 0.8, rim: 0.45 });
  BALLOON.mat = base.clone(); BALLOON.mat.map = BALLOON.tex; BALLOON.mat.color.setHex(0xffffff); BALLOON.mat.onBeforeCompile = base.onBeforeCompile; BALLOON.mat.customProgramCacheKey = () => 'toyMap';
  BALLOON.ringMat = TOY3.toyMat(P3.ink);
  BALLOON.ropeMat = keepMat(TOY3.toyMat(P3.cream, { gloss: 0.2, rim: 0.1 }));
  return BALLOON;
}
// returns a group whose origin is the neck (bottom) of the balloon; `r` = max radius in metres
function makeBalloonMesh(r) {
  const B = balloonShared();
  const g = new THREE.Group();
  const m = new THREE.Mesh(B.geo, B.mat); m.scale.setScalar(r); m.castShadow = true;
  g.add(m);
  const ring = new THREE.Mesh(TOY3.rBox(0.4, 0.2, 0.4, 0.09, 1), B.ringMat); ring.scale.setScalar(r * 0.5 + 0.4); ring.position.y = 0.02 * r;
  g.add(ring);
  g.userData.env = m;
  return g;
}
// one merged mesh of thin rope cylinders (a single draw call)
function ropeMesh(pairs, r, seg = 5) {
  const gs = pairs.map(([a, b]) => {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
    g.applyMatrix4(new THREE.Matrix4().compose(a.clone().addScaledVector(d, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
    return g;
  });
  const m = mergeGeometries(gs, false); for (const g of gs) g.dispose();
  return new THREE.Mesh(m, balloonShared().ropeMat);
}

// ------------------------------------------------------------------ Party Blimp (realR3): our own birthday airship: a gift-wrapped blimp carrying a three-tier cake gondola with candle engines (r3bus.js, one shared instance reused for every match)
const BUS_WZ = R3B.BUS_WZ;
export function makeBus() { const g = R3B.buildBus(); g.visible = true; return g; }

// Glowing blue pickaxe weak-point ring (depth-tested: the trunk hides it once you walk around the tree).
export function makeWeakRing() {
  const tex = canvasTex(64, 64, (c) => {
    c.strokeStyle = 'rgba(120,220,255,1)'; c.lineWidth = 7;
    c.beginPath(); c.arc(32, 32, 22, 0, Math.PI * 2); c.stroke();
    c.fillStyle = 'rgba(190,240,255,.95)'; c.beginPath(); c.arc(32, 32, 5, 0, Math.PI * 2); c.fill();
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthTest: true, depthWrite: false, transparent: true }));
  s.scale.set(0.55, 0.55, 1);
  s.renderOrder = 15;
  s.raycast = () => {};
  return s;
}

// Launch pad (toyT3): a soft mint trampoline with three white up-chevrons and a puffy coral rim. game.js tints the ghost through disc.material[*].color.
export function makePad(ghost = false) { return R3U.makePad(ghost); } // realR3: dark steel pad with an orange chevron deck + glowing rim (r3build.js)
export function bouncePad(pad) { pad.userData.bounce = 1; }

// ------------------------------------------------------------------ loot containers (realR3): planked chest with iron bands + gold lock (gold-plated for the Arc Blaster) and a birthday present box ('pinata' variant).
// Geometry / materials live in r3props.js; this keeps the same group + userData contract (lid, glow, open, lidAngle, lidVel, wasOpen, t, variant, gold, wpos) updateProps / buildWorld use.
export function makeChest(models, gold = false, variant = 'chest') {
  const { g, lid } = R3P.makeChestGroup(gold, variant);
  const farSmall = g.children.filter((c) => c.isMesh && c.material && c.material.isMeshBasicMaterial && c !== g.userData.seam); // style4 X2: hidden for far chests (updateProps)
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures().glow, color: gold ? 0xffd25a : 0xffe08a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  glow.scale.set(2.4, 2.4, 1); glow.position.y = 0.7; glow.raycast = () => {};
  g.add(glow);
  { const cb = new THREE.Mesh(blobGeo(), blobMat()); cb.rotation.x = -Math.PI / 2; cb.position.y = 0.03; cb.scale.setScalar(1.8); cb.renderOrder = 1; cb.raycast = () => {}; g.add(cb); farSmall.push(cb); } // gfxC contact shadow
  Object.assign(g.userData, { farSmall, isFar: false, lid, glow, open: false, lidAngle: 0, lidVel: 0, wasOpen: false, t: Math.random() * 6, variant, gold, head: null, rig: null, pop: 0 });
  return g;
}
export function setChestOpen(chest, open) { chest.userData.open = open; }

// ------------------------------------------------------------------ ground loot (toyT3): toy pickups on a soft rarity ring + beam (rarity colours come from the shared palette)
export const RARITY = [{ name: 'Plain', color: '#ece8f6' }, { name: 'Fancy', color: '#4fe3b0' }, { name: 'Sparkly', color: '#4db4ff' }, { name: 'Wild', color: '#ff4fb4' }, { name: 'Birthday Gold', color: '#ffc21f' }]; // style2V3: own tier names + hues (paper white / mint / sky / magenta / gold); was Common / Uncommon / Rare / Epic / Legendary in grey / green / blue / purple / gold
let LAST_MODELS = null; // remembered from makeCharacter so loot weapons can use the loaded gun models
const LOOT = { sh: null, mats: new Map(), tpl: new Map() };
const BEAM_OP = [0.26, 0.32, 0.38, 0.44, 0.52];
const AMMO_COL = { ar: 0x6fb8ff, sg: 0xff8a7a, smg: 0xffd45c, sniper: 0xf4f0ff };

function lootShared() {
  if (LOOT.sh) return LOOT.sh;
  const grad = canvasTex(4, 64, (g, w, h) => { // alpha ramp: transparent at the top of the beam, solid at the ground (used as alphaMap: the green channel is the alpha)
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#000000'); gr.addColorStop(0.5, '#4a4a4a'); gr.addColorStop(1, '#ffffff');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  LOOT.sh = {
    grad,
    ring: new THREE.RingGeometry(0.54, 0.7, 32).rotateX(-Math.PI / 2),
    disc: new THREE.CircleGeometry(0.72, 28).rotateX(-Math.PI / 2),
    beam: new THREE.CylinderGeometry(0.08, 0.2, 4.0, 14, 1, true).translate(0, 2.0, 0),
    glow: new THREE.SpriteMaterial({ map: textures().glow, color: 0x7fd0ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.7 }),
  };
  return LOOT.sh;
}

// Shared (never disposed) materials per colour/opacity: plain alpha blending (additive disappears on a light world); the beam fades out with its alphaMap.
function lootMat(kind, hex, op) {
  const key = kind + hex + op;
  let m = LOOT.mats.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, fog: false, forceSinglePass: true });
    if (kind === 'beam') m.alphaMap = lootShared().grad;
    LOOT.mats.set(key, m);
  }
  return m;
}

function lootTemplate(item) {
  const S = lootShared();
  const small = item.k === 'shield' && (item.small || item.w === 'small' || (item.amt && item.amt <= 25));
  const key = item.k === 'weapon' ? 'w' + item.w + (LAST_MODELS ? 1 : 0) : item.k === 'ammo' ? 'a' + item.w : small ? 'shieldS' : item.k;
  let t = LOOT.tpl.get(key);
  if (t) return t;
  t = new THREE.Group();
  const R = TOY3.rBox, C = TOY3.capsule, Sp = TOY3.sphere;
  const solid = (parts) => { const m = new THREE.Mesh(bakeToy(parts), vcMat()); m.castShadow = true; t.add(m); return m; };
  if (item.k === 'weapon') {
    const w = makeWeapon(LAST_MODELS, item.w);
    const box = new THREE.Box3().setFromObject(w), c = box.getCenter(new THREE.Vector3());
    t.add(w);
    w.position.sub(c); // centred on the pivot
  } else {
    t.add(R3P.lootProp(item, small)); // realR3: ammo crate with rounds / medkit / shield potion (r3props.js)
  }
  // styleS3: a gun group keeps its sniper bolt Mesh in userData.bolt; Object3D.clone() JSON-serialises userData, which walked that Mesh's material + env map
  // CubeTexture ('THREE.Texture: Unable to serialize Texture.' x6 per session) and was slow. Loot never animates the bolt, so drop the reference from the template.
  t.traverse(o => { o.raycast = () => {}; if (o.userData && o.userData.bolt) o.userData.bolt = null; });
  LOOT.tpl.set(key, t);
  return t;
}

// item: { k:'weapon'|'ammo'|'heal'|'shield', w?, rar }. Returns a Group at the item's ground point; group.userData.update(dt).
// realR3: a rarity-coloured ground ring + pool of light, a soft outer beam with a bright thin core, an additive halo behind the floating, slowly turning item.
export function makeLoot(item) {
  const S = lootShared();
  if (!S.beam2) S.beam2 = new THREE.CylinderGeometry(0.02, 0.05, 4.4, 10, 1, true).translate(0, 2.2, 0);
  const rar = Math.max(0, Math.min(4, item.rar | 0));
  const hex = item.k === 'weapon' ? RARITY[rar].color : item.k === 'ammo' ? '#ffcf4a' : item.k === 'heal' ? '#ff7fb8' : '#5fc2ff';
  const g = new THREE.Group();
  const bop = item.k === 'weapon' ? BEAM_OP[rar] : 0.4;
  const ring = new THREE.Mesh(S.ring, lootMat('ring', hex, 0.95));
  const disc = new THREE.Mesh(S.disc, lootMat('disc', hex, 0.3));
  const beam = new THREE.Mesh(S.beam, lootMat('beam', hex, bop));
  const core = new THREE.Mesh(S.beam2, lootMat('beam', '#ffffff', Math.min(0.9, bop * 1.5)));
  ring.position.y = disc.position.y = beam.position.y = core.position.y = -0.1;
  ring.renderOrder = disc.renderOrder = 3; beam.renderOrder = 4; core.renderOrder = 5;
  g.add(disc, ring, beam, core);
  const hk = 'halo' + hex;
  const halo = new THREE.Sprite(LOOT.mats.get(hk) || (LOOT.mats.set(hk, new THREE.SpriteMaterial({ map: textures().glow, color: new THREE.Color(hex), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.6, fog: false })), LOOT.mats.get(hk)));
  halo.scale.set(item.k === 'weapon' ? 1.9 : 1.2, item.k === 'weapon' ? 1.9 : 1.2, 1); halo.renderOrder = 6; halo.userData.sharedMap = true; g.add(halo);
  const obj = lootTemplate(item).clone(true);
  const pivot = new THREE.Group();
  const baseY = item.k === 'weapon' ? 0.95 : item.k === 'ammo' ? 0.5 : 0.6;
  pivot.position.y = baseY; halo.position.y = baseY;
  obj.scale.setScalar(item.k === 'weapon' ? 1.3 : 1.35); // readable from a distance
  pivot.add(obj);
  g.add(pivot);
  let glow = null;
  obj.traverse(o => { if (o.userData && o.userData.glow) glow = o; });
  g.traverse(o => { o.raycast = () => {}; });
  const phase = Math.random() * 6.28;
  let t = phase;
  g.userData.item = item;
  g.userData.update = (dt) => {
    t += dt;
    pivot.rotation.y += dt * (item.k === 'weapon' ? 1.2 : 0.9);
    const bob = Math.sin(t * 2.2) * 0.07;
    pivot.position.y = baseY + bob; halo.position.y = baseY + bob;
    const p = 1 + Math.sin(t * 3) * 0.06;
    ring.scale.set(p, 1, p); disc.scale.set(p, 1, p);
    const bw = 1 + Math.sin(t * 4.3) * 0.08;
    beam.scale.set(bw, 1, bw); core.scale.set(1 + Math.sin(t * 6.1) * 0.12, 1, 1 + Math.sin(t * 6.1) * 0.12);
    halo.material.opacity = 0.5 + Math.sin(t * 3.4) * 0.12;
    if (glow) { const s = 0.85 + Math.sin(t * 4) * 0.15; glow.scale.set(s, s, 1); }
    if (item.k === 'weapon' && rar > 0 && QUALITY.mode !== 'fast' && fx.soft && Math.random() < dt * (0.5 + rar * 0.4)) { // rarity-coloured sparkles rising off better loot (Balanced+)
      const c = fx.cam, p = g.position;
      if (c && Math.abs(c.position.x - p.x) < 40 && Math.abs(c.position.z - p.z) < 40) {
        _fc.set(RARITY[rar].color);
        fx.soft.spawn(p.x + (Math.random() - 0.5) * 0.8, p.y + baseY + (Math.random() - 0.3) * 0.5, p.z + (Math.random() - 0.5) * 0.8, 0, 0.5, 0, 1.0, 0.3, 0.05, _fc.r, _fc.g, _fc.b, 0.95, -0.15, 0.4, 1, false);
      }
    }
  };
  return g;
}

// All loot geometry and materials are shared; only the Group needs detaching.
export function disposeLoot(group) {
  if (!group) return;
  group.removeFromParent();
  group.userData.update = null;
}

const _cu = { v: 0 };
export function updateProps(dt, chests, pads, cake) {
  _cu.v += dt;
  R3P.chestPulse(_cu.v);
  for (const ch of chests) {
    const u = ch.userData;
    u.t += dt;
    const target = u.open ? -1.95 : 0; // the lid swings open on a damped spring (sub-stepped: stable for any frame time)
    for (let r = dt; r > 1e-6; r -= 0.016) { const h = Math.min(r, 0.016); u.lidVel = (u.lidVel || 0) + (target - u.lidAngle) * 90 * h; u.lidVel *= Math.exp(-8 * h); u.lidAngle += u.lidVel * h; }
    if (u.open && !u.wasOpen && u.wpos) { if (fx.chestOpen) fx.chestOpen(_v1.set(u.wpos.x, u.wpos.y + 0.7, u.wpos.z), !!u.gold, u.variant === 'pinata'); else if (fx.pop) fx.pop(_v1.set(u.wpos.x, u.wpos.y + 0.7, u.wpos.z), u.gold ? 0xffd45c : 0xfff3c0); }
    u.wasOpen = u.open;
    if (u.lid && u.lid.rotation.x !== u.lidAngle) { u.lid.rotation.x = u.lidAngle; u.lid.updateMatrix(); } // style5 Y2: (frozen chests: the lid is recomputed only while it moves)
    if (u.glow) { u.glow.visible = !u.open; u.glow.material.opacity = 0.5 + Math.sin(u.t * 3) * 0.2; }
    if (!u.open && u.wpos && fx.glow && QUALITY.mode !== 'fast' && Math.random() < dt * 1.6) { // golden shimmer: glints drifting up off a closed chest near the camera (Balanced+)
      const c = fx.cam;
      if (c && Math.abs(c.position.x - u.wpos.x) < 34 && Math.abs(c.position.z - u.wpos.z) < 34) {
        const gold = u.gold || u.variant === 'gold' || Math.random() < 0.6;
        fx.glow.spawn(u.wpos.x + (Math.random() - 0.5) * 1.1, u.wpos.y + 0.55 + Math.random() * 0.5, u.wpos.z + (Math.random() - 0.5) * 0.8, 0, 0.3, 0, 0.9, 0.22, 0.04, 1, gold ? 0.82 : 0.9, gold ? 0.3 : 0.55, 0.55, -0.1, 0.4, 1, false);
      }
    }
    if (u.farSmall && u.wpos && fx.cam) { const cp = fx.cam.position, ddx = cp.x - u.wpos.x, ddz = cp.z - u.wpos.z, far = ddx * ddx + ddz * ddz > 3025; if (far !== u.isFar) { u.isFar = far; for (const m of u.farSmall) m.visible = !far; } const far2 = ddx * ddx + ddz * ddz > 8100; if (far2 !== u.isFar2) { u.isFar2 = far2; if (u.bodyMesh) u.bodyMesh.visible = !far2; if (u.lid) u.lid.visible = !far2; } }
    if (u.seam) u.seam.visible = !u.open && !u.isFar;
  }
  for (const p of pads) {
    const u = p.userData;
    u.bounce = Math.max(0, u.bounce - dt * 3);
    const s = 1 + Math.sin(u.bounce * Math.PI * 3) * 0.25 * u.bounce;
    u.disc.scale.set(1, s, 1);
  }
  if (cake) updateDrop(dt, cake);
}

// ------------------------------------------------------------------ FX
const MAX_P = 2500;
// Lightning bolt pool helpers: base points + per-point amplitude -> two jittered chains (colour + white core braid).
const LB_MAX = 48;
const _lbC = new THREE.Color(), _lbW = new THREE.Color(), _lbWhite = new THREE.Color(0xffffff), _lbCyan = new THREE.Color(0x7df9ff);
const _lbA = new Float32Array(LB_MAX * 3), _lbB = new Float32Array(LB_MAX * 3);
function buildBolt(b) {
  const n = b.n, base = b.base, amp = b.amp, p = b.pos, w = b.w;
  for (let i = 0; i < n; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
    let dx = base[i1 * 3] - base[i0 * 3], dy = base[i1 * 3 + 1] - base[i0 * 3 + 1], dz = base[i1 * 3 + 2] - base[i0 * 3 + 2];
    const rx = Math.random() - 0.5, ry = Math.random() - 0.5, rz = Math.random() - 0.5;
    let px = dy * rz - dz * ry, py = dz * rx - dx * rz, pz = dx * ry - dy * rx;
    const pl = Math.hypot(px, py, pz) || 1;
    px /= pl; py /= pl; pz /= pl;
    const m = amp[i] * (0.3 + Math.random() * 0.7) * (Math.random() < 0.5 ? -1 : 1);
    const m2 = amp[i] > 0 ? m + (Math.random() - 0.5) * w * 3 : 0;
    _lbA[i * 3] = base[i * 3] + px * m; _lbA[i * 3 + 1] = base[i * 3 + 1] + py * m; _lbA[i * 3 + 2] = base[i * 3 + 2] + pz * m;
    _lbB[i * 3] = base[i * 3] + px * m2; _lbB[i * 3 + 1] = base[i * 3 + 1] + py * m2; _lbB[i * 3 + 2] = base[i * 3 + 2] + pz * m2;
  }
  let o = 0;
  for (let c = 0; c < 2; c++) {
    const src = c ? _lbB : _lbA;
    for (let i = 0; i < n - 1; i++) {
      p[o++] = src[i * 3]; p[o++] = src[i * 3 + 1]; p[o++] = src[i * 3 + 2];
      p[o++] = src[i * 3 + 3]; p[o++] = src[i * 3 + 4]; p[o++] = src[i * 3 + 5];
    }
  }
  b.m.geometry.attributes.position.needsUpdate = true;
}
// ------------------------------------------------------------------ gfxA: pooled soft-sprite particles (no per-frame allocation)
// Two typed-array pools drawn as round/star/streak point sprites: `soft` (normal blend: dust, debris) and `glow` (additive: sparks, flashes).
// Caps: Balanced 420 + 180 = 600 live particles, Ultra-Fast 140 + 60 = 200.
const PS_VERT = `attribute vec3 aCol; attribute vec3 aAux; uniform float uScale; uniform float uGain; varying vec3 vC; varying float vA; varying float vS;
  void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vC = aCol * uGain; vA = aAux.y; vS = aAux.z;
    gl_PointSize = min(aAux.x * uScale / max(-mv.z, 0.3), 96.0); gl_Position = projectionMatrix * mv; }`;
const PS_FRAG = `varying vec3 vC; varying float vA; varying float vS;
  void main(){
    vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; float a;
    if (vS < 0.5) a = smoothstep(1.0, 0.25, r);                                                                                   // 0 soft puff
    else if (vS < 1.5) a = clamp(exp(-r * r * 7.0) + 0.9 * (exp(-abs(p.x) * 30.0 - abs(p.y) * 3.0) + exp(-abs(p.y) * 30.0 - abs(p.x) * 3.0)), 0.0, 1.5); // 1 sparkle
    else if (vS < 2.5) { vec2 q = abs(p) * 2.0 - 0.32; a = 1.0 - smoothstep(-0.04, 0.04, length(max(q, 0.0)) - 0.3); }          // 2 rounded chip
    else if (vS < 3.5) a = exp(-abs(p.x) * 26.0) * smoothstep(0.5, 0.05, abs(p.y));                                              // 3 vertical streak
    else if (vS < 4.5) a = smoothstep(0.55, 0.7, r) * (1.0 - smoothstep(0.88, 0.98, r));                                         // 4 ring
    else if (vS < 5.5) { float an = atan(p.y, p.x) - 1.5708; float edge = 0.56 + 0.4 * (0.5 + 0.5 * cos(5.0 * an)); a = 1.0 - smoothstep(edge - 0.07, edge, r); } // 5 chubby star
    else if (vS > 6.9) { float an = (atan(p.y, p.x) + (vS - 7.0) * 6.2832) * 1.5915; float k = abs(fract(an) - 0.5) * 2.0; float edge = mix(0.42, 0.78 + 0.2 * sin(mod(floor(an + 0.5), 10.0) * 2.4), k * k); a = 1.0 - smoothstep(edge - 0.05, edge, r); } // 7..7.99 jagged ink burst, the fraction turns it
    else a = 1.0 - smoothstep(0.82, 0.96, r);                                                                                     // 6 disc
    a *= vA;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vC, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
class PSys {
  constructor(n, additive, gain) {
    this.n = n; this.cap = n; this.head = 0; this.dirty = false;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.aux = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.pos[i * 3 + 1] = -1000;
    this.d = new Float32Array(n * 11); // life, max, vx, vy, vz, grav, drag, s0, s1, a0, collide
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAux', new THREE.BufferAttribute(this.aux, 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 500 }, uGain: { value: gain } }, vertexShader: PS_VERT, fragmentShader: PS_FRAG,
      transparent: true, depthWrite: false, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.pts = new THREE.Points(g, this.mat);
    this.pts.frustumCulled = false; this.pts.raycast = () => {}; this.pts.renderOrder = additive ? 15 : 14;
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav, drag, shape, collide) {
    const i = this.head = (this.head + 1) % this.cap, k = i * 3, d = this.d, o = i * 11;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.col[k] = r; this.col[k + 1] = g; this.col[k + 2] = b;
    this.aux[k] = s0; this.aux[k + 1] = 0; this.aux[k + 2] = shape;
    d[o] = life; d[o + 1] = life; d[o + 2] = vx; d[o + 3] = vy; d[o + 4] = vz; d[o + 5] = grav; d[o + 6] = drag; d[o + 7] = s0; d[o + 8] = s1; d[o + 9] = a; d[o + 10] = collide ? 1 : 0;
    this.dirty = true;
  }
  update(dt, ground) {
    if (!this.dirty) return;
    const d = this.d, pos = this.pos, aux = this.aux;
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * 11;
      if (d[o] <= 0) continue;
      const k = i * 3;
      d[o] -= dt;
      if (d[o] <= 0) { pos[k + 1] = -1000; aux[k] = 0; aux[k + 1] = 0; continue; }
      alive++;
      d[o + 3] -= d[o + 5] * dt;
      const dr = Math.max(0, 1 - d[o + 6] * dt);
      d[o + 2] *= dr; d[o + 4] *= dr;
      if (d[o + 6]) d[o + 3] *= dr;
      pos[k] += d[o + 2] * dt; pos[k + 1] += d[o + 3] * dt; pos[k + 2] += d[o + 4] * dt;
      if (d[o + 10]) {
        const gy = (ground ? ground(pos[k], pos[k + 2]) : 0) + 0.03;
        if (pos[k + 1] < gy) { pos[k + 1] = gy; d[o + 3] = 0; d[o + 2] *= 0.5; d[o + 4] *= 0.5; }
      }
      const t = 1 - d[o] / d[o + 1];
      aux[k] = d[o + 7] + (d[o + 8] - d[o + 7]) * t;
      aux[k + 1] = Math.min(1, d[o + 9] * Math.min(1, t * 10) * (1 - t)); // a > 1 = ink: solid until the last moment, then gone
    }
    const a = this.pts.geometry.attributes;
    a.position.needsUpdate = true; a.aCol.needsUpdate = true; a.aAux.needsUpdate = true;
    this.dirty = alive > 0;
  }
}
const _fc = new THREE.Color(), _fc2 = new THREE.Color();
const DUST_COLS = [0xdcc08e, 0xcfae78, 0xe9d6ae];   // realR3: desert sand family
const MUZ = { ar: [1, 0.74, 0.34, 0.95, 26], smg: [1, 0.76, 0.4, 0.8, 20], pistol: [1, 0.78, 0.45, 0.78, 14], sg: [1, 0.6, 0.25, 1.35, 40], sniper: [1, 0.86, 0.5, 1.25, 34], gold: [1, 0.74, 0.22, 1.15, 30], arc: [0.5, 0.88, 1, 0.9, 22] }; // style7 W3: flash sizes ~x1.7 (review #7: the flash was a few pixels at third-person distance) // [r, g, b, size, light intensity] (realR3)
const CHIP_COLS = { wood: [0x9a6a3a, 0x7a4f28, 0xb98a55], stone: [0xb9b0a2, 0x8e867c, 0xd3cabc], metal: [0xd8dde4, 0xaab2bd, 0xf1e7c8], plaster: [0xe3cba4, 0xd5b58a, 0xefe0c4] };
const ROCK_COLS = [0xb8663f, 0x9c5232, 0xc98660, 0xa65f3a, 0xd9b784]; // realR3: red-rock chips
const CONF_COLS = [0xff9ec7, 0x5fb4ff, 0xffd45c, 0x8fe3c0, 0xb9a6ff, 0xffffff].map(c => new THREE.Color(c));
const _tmpDir = new THREE.Vector3();

export const fx = {
  scene: null, tracers: [], bolts: [], nums: [], pts: null, pdata: null, n: 0, numCache: new Map(), ground: null,
  soft: null, glow: null, motes: null, beams: [], cam: null, renderer: null, fast: false, throttle: new Map(), gtime: 0,
  setCaps(fast, lite) { // lite = Auto's 'fewer particles' step (half caps) that comes before shadows are dropped
    this.fast = !!fast;
    if (this.soft) { this.soft.cap = fast ? 140 : lite ? 210 : 420; this.glow.cap = fast ? 60 : lite ? 90 : 180; }
  },
  init(scene) {
    this.scene = scene;
    this.fast = QUALITY.mode === 'fast';
    this.soft = new PSys(420, false, 1.0);
    this.glow = new PSys(180, true, 1.8);
    this.setCaps(this.fast);
    scene.add(this.soft.pts, this.glow.pts);
    this.lights = [];
    // style8 V3: no THREE.PointLight any more (every lit fragment of the Balanced world paid the point-light loop for it, even at intensity 0: -0.6..-0.8 ms measured); flashLight() draws a soft additive light-pool sprite instead
    // drifting dust motes around the camera: pure GPU wrap-around, zero CPU (Balanced only, in QUALITY.extras)
    {
      const N = 56, p = new Float32Array(N * 3);
      for (let i = 0; i < N * 3; i++) p[i] = Math.random();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      const m = new THREE.ShaderMaterial({
        uniforms: { uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uScale: { value: 500 } },
        transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
        vertexShader: `uniform vec3 uCam; uniform float uT; uniform float uScale; varying float vA;
          void main(){
            vec3 box = vec3(34.0, 16.0, 34.0);
            vec3 base = position * box + vec3(sin(uT * 0.21 + position.x * 9.0) * 1.6, uT * -0.05 + sin(uT * 0.33 + position.z * 7.0) * 0.5, cos(uT * 0.17 + position.z * 9.0) * 1.6);
            vec3 q = mod(base - uCam, box) - box * 0.5;
            vec4 mv = viewMatrix * vec4(uCam + q, 1.0);
            vA = (1.0 - smoothstep(6.0, 15.0, length(q))) * (0.45 + 0.55 * sin(uT * 1.7 + position.y * 40.0));
            gl_PointSize = clamp(0.075 * uScale / max(-mv.z, 0.5), 1.5, 7.0); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying float vA;
          void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.1, r) * vA * 0.55; if (a < 0.01) discard;
            gl_FragColor = vec4(vec3(1.0, 0.92, 0.74), a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      this.motes = new THREE.Points(g, m);
      this.motes.frustumCulled = false; this.motes.raycast = () => {}; this.motes.renderOrder = 16;
      this.motes.visible = QUALITY.mode !== 'fast';
      scene.add(this.motes); QUALITY.extras.push(this.motes);
    }
    // elimination light beams (pool of 3)
    {
      const bt = canvasTex(4, 64, (g, w, h) => { const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
      const bg = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0);
      for (let i = 0; i < 3; i++) {
        const m = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: bt, color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
        m.visible = false; m.raycast = () => {}; m.frustumCulled = false; m.renderOrder = 13;
        scene.add(m);
        this.beams.push({ m, life: 0, max: 1.1 });
      }
    }
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(MAX_P * 3).fill(0);
    const col = new Float32Array(MAX_P * 3).fill(1);
    for (let i = 0; i < MAX_P; i++) pos[i * 3 + 1] = -1000;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    const ptsMat = new THREE.PointsMaterial({ size: 0.16, vertexColors: true, sizeAttenuation: true, fog: true });
    // a particle right in front of the camera would grow into a huge square: cap its on-screen size
    ptsMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <logdepthbuf_vertex>', 'gl_PointSize = min(gl_PointSize, 20.0);\n#include <logdepthbuf_vertex>');
      sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (length(gl_PointCoord - 0.5) > 0.5) discard;'); // toyT3: round dots, not squares
    };
    ptsMat.customProgramCacheKey = () => 'ptsClamp';
    this.pts = new THREE.Points(geo, ptsMat);
    this.pts.frustumCulled = false;
    this.pts.raycast = () => {};
    scene.add(this.pts);
    this.pdata = Array.from({ length: MAX_P }, () => ({ life: 0, vx: 0, vy: 0, vz: 0, g: 0, drag: 0 }));
    const tg = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    tg.rotateX(Math.PI / 2); tg.translate(0, 0, 0.5); // unit length along +Z from origin
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: (this._trTex || (this._trTex = canvasTex(4, 64, (c) => { const gr = c.createLinearGradient(0, 64, 0, 0); gr.addColorStop(0, '#000000'); gr.addColorStop(0.55, '#3a3a3a'); gr.addColorStop(1, '#ffffff'); c.fillStyle = gr; c.fillRect(0, 0, 4, 64); }))), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false })); // realR3: glowing streak
      m.visible = false; m.raycast = () => {}; m.frustumCulled = false;
      scene.add(m);
      this.tracers.push({ m, life: 0, max: 0.12 });
    }
    for (let i = 0; i < 8; i++) {
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array((LB_MAX - 1) * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      bg.setAttribute('color', new THREE.BufferAttribute(new Float32Array((LB_MAX - 1) * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      bg.setDrawRange(0, 0);
      const m = new THREE.LineSegments(bg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.visible = false; m.raycast = () => {}; m.frustumCulled = false; m.renderOrder = 12;
      scene.add(m);
      this.bolts.push({ m, pos: bg.attributes.position.array, col: bg.attributes.color.array, base: new Float32Array(LB_MAX * 3), amp: new Float32Array(LB_MAX), n: 0, life: 0, max: 0.14, jt: 0, w: 0.06 });
    }
    // pooled flat ground rings (fx.ring): unit-radius geometry scaled per frame
    const rg = new THREE.RingGeometry(0.8, 1, 32);
    rg.rotateX(-Math.PI / 2);
    this.rings = [];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.visible = false; m.raycast = () => {}; m.frustumCulled = false; m.renderOrder = 11;
      scene.add(m);
      this.rings.push({ m, life: 0, max: 0.45 });
    }
  },
  emit(p, color, vx, vy, vz, life, g, drag) {
    if (this.glow) { this.glow.spawn(p.x, p.y, p.z, vx, vy, vz, Math.min(life, 0.9), 0.09, 0.025, color.r, color.g, color.b, 0.95, g, drag, 1, false); return; } // realR3: pooled glow sparkles instead of the old square-ish point cloud
    const i = this.n = (this.n + 1) % MAX_P;
    const pos = this.pts.geometry.attributes.position.array, col = this.pts.geometry.attributes.color.array;
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b;
    const d = this.pdata[i];
    d.life = life; d.vx = vx; d.vy = vy; d.vz = vz; d.g = g; d.drag = drag;
  },
  tracer(from, to, color = 0xfff3a0, width = 0.035) {
    const tr = this.tracers.find(t => t.life <= 0) || this.tracers[0];
    const len = from.distanceTo(to);
    if (len < 0.05) return;
    tr.m.position.copy(from);
    tr.m.lookAt(to);
    tr.m.scale.set(width * 1.9, width * 1.9, len); // style7 W3: ~2x thicker, brighter and a little longer lived so the shot reads in a third-person frame
    tr.m.material.color.set(color);
    tr.m.material.opacity = 0.95;
    tr.m.visible = true;
    tr.life = tr.max = 0.07 + Math.min(0.09, len * 0.0011); tr.len = len; (tr.a = tr.a || new THREE.Vector3()).copy(from); (tr.b = tr.b || new THREE.Vector3()).copy(to);
  },
  sparks(p, color = 0xffe08a, n = 12) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) this.emit(p, c, (Math.random() - 0.5) * 6, Math.random() * 5, (Math.random() - 0.5) * 6, 0.25 + Math.random() * 0.2, 14, 1);
  },
  // Jagged electric bolt along a polyline (array of Vector3, >= 2) for ~0.14 s. Pooled LineSegments, no per-call geometry.
  lightning(points, color = 0x7df9ff, width = 0.06) {
    if (!this.bolts.length || !points || points.length < 2) return;
    let b = null;
    for (const x of this.bolts) { if (x.life <= 0) { b = x; break; } if (!b || x.life < b.life) b = x; }
    const K = Math.min(points.length, 8);
    let L = 0;
    for (let i = 1; i < K; i++) L += points[i].distanceTo(points[i - 1]);
    if (L < 0.05) return;
    const target = Math.max(K - 1, Math.min(LB_MAX - 1, Math.ceil(L / 0.4)));
    const amp0 = 0.12 * (width / 0.06);
    const base = b.base, amp = b.amp;
    let n = 0;
    base[0] = points[0].x; base[1] = points[0].y; base[2] = points[0].z; amp[0] = 0; n = 1;
    for (let i = 1; i < K; i++) {
      const a = points[i - 1], c = points[i];
      let sub = Math.max(1, Math.round(target * a.distanceTo(c) / L));
      if (n + sub > LB_MAX) sub = LB_MAX - n;
      if (sub <= 0) break;
      for (let j = 1; j <= sub; j++) {
        const f = j / sub;
        base[n * 3] = a.x + (c.x - a.x) * f; base[n * 3 + 1] = a.y + (c.y - a.y) * f; base[n * 3 + 2] = a.z + (c.z - a.z) * f;
        amp[n] = j === sub ? 0 : amp0 * (0.4 + 0.6 * Math.sin(Math.PI * f));
        n++;
      }
    }
    b.n = n; b.w = width;
    _lbC.set(color);
    _lbW.copy(_lbC).lerp(_lbWhite, 0.75);
    const col = b.col;
    for (let i = 0; i < (n - 1) * 2; i++) {
      const k = i < n - 1 ? _lbC : _lbW;
      col[i * 6] = col[i * 6 + 3] = k.r; col[i * 6 + 1] = col[i * 6 + 4] = k.g; col[i * 6 + 2] = col[i * 6 + 5] = k.b;
    }
    b.m.geometry.attributes.color.needsUpdate = true;
    b.m.geometry.setDrawRange(0, (n - 1) * 4);
    b.life = b.max = 0.14; b.jt = 0.035;
    b.m.material.opacity = 1;
    b.m.visible = true;
    buildBolt(b);
  },
  zapSparks(p) {
    for (let i = 0; i < 10; i++) {
      this.emit(p, i % 3 === 0 ? _lbWhite : _lbCyan, (Math.random() - 0.5) * 5, Math.random() * 4, (Math.random() - 0.5) * 5, 0.18 + Math.random() * 0.2, 10, 1);
    }
  },
  sparkle(p) {
    const c = new THREE.Color(Math.random() < 0.5 ? 0xffd966 : 0xffffff);
    this.emit(_v3.set(p.x + (Math.random() - 0.5) * 1.6, p.y + (Math.random() - 0.5) * 0.4, p.z + (Math.random() - 0.5) * 0.3), c, 0, 0.6, 0, 0.6, 0, 0);
  },
  // ---- toyT3 VFX (all safe before init(): they do nothing). Short, shape-based and pooled: puffs, stars, rings, rounded chips, confetti. All in the toy palette, plain alpha blending (reads on a light world).
  star(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav, drag) { if (this.soft) this.soft.spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav, drag, 5, false); },
  // a pretty pop (ring + stars): chest opening, pickups
  pop(p, color = 0xffffff) {
    if (!this.soft) return;
    _fc.set(color);
    this.soft.spawn(p.x, p.y, p.z, 0, 0, 0, 0.35, 0.3, 1.7, _fc.r, _fc.g, _fc.b, 0.9, 0, 0, 4, false);
    for (let i = 0, m = this.fast ? 4 : 8; i < m; i++) {
      const a = Math.random() * 6.2832, sp = 1.6 + Math.random() * 2.4, k = CONF_COLS[i % 6];
      this.soft.spawn(p.x, p.y, p.z, Math.cos(a) * sp, 2 + Math.random() * 2.2, Math.sin(a) * sp, 0.7 + Math.random() * 0.4, 0.3, 0.1, k.r, k.g, k.b, 1, 6, 0.8, 5, false);
    }
  },
  // Sand puff. strength 0..1.5 (landing ~1, sprint ~0.25); `true` = 1, `false`/undefined = 0.45 (old boolean signature still works).
  dust(p, strength) {
    if (!this.soft) return;
    const s = strength === true ? 1 : typeof strength === 'number' ? Math.max(0.05, strength) : 0.45;
    const n = Math.max(2, Math.round((3 + 8 * s) * (this.fast ? 0.5 : 1)));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.2832, sp = (0.7 + 1.9 * s) * (0.4 + Math.random() * 0.6);
      _fc.setHex(DUST_COLS[i % 3]);
      this.soft.spawn(p.x + Math.cos(a) * 0.25, p.y + 0.08, p.z + Math.sin(a) * 0.25, Math.cos(a) * sp, 0.3 + Math.random() * (0.5 + s), Math.sin(a) * sp,
        0.5 + Math.random() * 0.4, 0.3 + 0.25 * s, 0.9 + 1.0 * s, _fc.r, _fc.g, _fc.b, 0.6, -0.4, 3.2, 0, true);
    }
  },
  // Bullet impact by surface (realR3). kind: 'ground' (sand dust + pebbles), 'wood' (splinters), 'stone' (grey chips + dust), 'metal' (sparks), 'player' (hit sparks), anything else = plaster / adobe (tan dust + chips). normal optional.
  impact(p, n, kind) {
    if (!this.soft) return;
    const nx = n ? n.x : 0, ny = n ? n.y : 1, nz = n ? n.z : 0, k = this.fast ? 0.5 : 1, soft = this.soft, glow = this.glow;
    if (glow && kind !== 'player') glow.spawn(p.x + nx * 0.06, p.y + ny * 0.06, p.z + nz * 0.06, 0, 0, 0, 0.12, 0.3, 0.95, 1, 0.9, 0.62, 1, 0, 0, 1, false); // style7 W3: a bright hit flash on every surface (the dust alone was hard to see against sand)
    const puff = (cols, m, size, a, up) => { for (let i = 0; i < m; i++) { _fc.setHex(cols[i % cols.length]); soft.spawn(p.x + nx * 0.05, p.y + ny * 0.05, p.z + nz * 0.05, nx * 0.6 + (Math.random() - 0.5) * 0.9, ny * 0.6 + up + Math.random() * 0.5, nz * 0.6 + (Math.random() - 0.5) * 0.9, 0.5 + Math.random() * 0.3, size * 0.5, size * (1.2 + Math.random() * 0.6), _fc.r, _fc.g, _fc.b, a, -0.25, 2.6, 0, false); } };
    const chips = (cols, m, sp, size) => { for (let i = 0; i < m; i++) { _fc.setHex(cols[i % cols.length]); soft.spawn(p.x, p.y, p.z, nx * sp + (Math.random() - 0.5) * sp, ny * sp + (Math.random() - 0.3) * sp + 1, nz * sp + (Math.random() - 0.5) * sp, 0.4 + Math.random() * 0.25, size, size * 0.8, _fc.r, _fc.g, _fc.b, 1, 14, 0, 2, true); } };
    if (kind === 'ground') { puff(DUST_COLS, Math.max(2, Math.round(4 * k)), 0.5, 0.55, 0.5); chips(ROCK_COLS, Math.round(5 * k), 3, 0.065); return; }
    if (kind === 'wood') { puff(CHIP_COLS.plaster, Math.max(1, Math.round(2 * k)), 0.3, 0.35, 0.2); chips(CHIP_COLS.wood, Math.max(3, Math.round(8 * k)), 3.6, 0.075); return; }
    if (kind === 'stone') { puff(CHIP_COLS.stone, Math.max(2, Math.round(3 * k)), 0.45, 0.5, 0.2); chips(CHIP_COLS.stone, Math.max(3, Math.round(7 * k)), 3.4, 0.07); return; }
    if (kind === 'metal') {
      glow.spawn(p.x + nx * 0.05, p.y + ny * 0.05, p.z + nz * 0.05, 0, 0, 0, 0.08, 0.28, 0.5, 1, 0.85, 0.5, 1, 0, 0, 1, false);   // flash
      for (let i = 0, m = Math.max(3, Math.round(10 * k)); i < m; i++) { const sp = 3 + Math.random() * 5; glow.spawn(p.x, p.y, p.z, nx * sp + (Math.random() - 0.5) * 5, ny * sp + (Math.random() - 0.5) * 5 + 1, nz * sp + (Math.random() - 0.5) * 5, 0.2 + Math.random() * 0.25, 0.13, 0.03, 1, 0.7 + Math.random() * 0.3, 0.3, 1, 12, 0.6, 1, false); }
      puff([0x9a9a9a], 1, 0.22, 0.25, 0.1); return;
    }
    if (kind === 'player') {
      glow.spawn(p.x + nx * 0.05, p.y + ny * 0.05, p.z + nz * 0.05, 0, 0, 0, 0.07, 0.3, 0.55, 1, 0.9, 0.7, 0.9, 0, 0, 1, false);
      for (let i = 0, m = Math.max(2, Math.round(4 * k)); i < m; i++) { const sp = 2 + Math.random() * 3; glow.spawn(p.x, p.y, p.z, nx * sp + (Math.random() - 0.5) * 3, ny * sp + (Math.random() - 0.5) * 3 + 0.5, nz * sp + (Math.random() - 0.5) * 3, 0.16 + Math.random() * 0.14, 0.1, 0.03, 1, 0.8, 0.45, 0.9, 10, 0.5, 1, false); }
      puff([0xb7aea0], 1, 0.26, 0.3, 0.1); return;
    }
    puff(CHIP_COLS.plaster, Math.max(2, Math.round(4 * k)), 0.45, 0.5, 0.2); chips(CHIP_COLS.plaster, Math.max(2, Math.round(5 * k)), 3.2, 0.065);
  },
  // Harvest chips flying off a wall/rock/crate. mat: 'wood' | 'stone' | 'metal' (realR3).
  chips(p, mat) {
    if (!this.soft) return;
    const cols = CHIP_COLS[mat] || CHIP_COLS.wood, n = this.fast ? 5 : 10;
    for (let i = 0; i < n; i++) {
      _fc.setHex(cols[i % 3]);
      this.soft.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 5, 2 + Math.random() * 3.5, (Math.random() - 0.5) * 5, 0.6 + Math.random() * 0.35, 0.05 + Math.random() * 0.05, 0.04, _fc.r, _fc.g, _fc.b, 1, 16, 0, 2, true);
    }
    if (mat === 'metal' && this.glow) for (let i = 0, m = this.fast ? 4 : 9; i < m; i++) this.glow.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 6, 1 + Math.random() * 4, (Math.random() - 0.5) * 6, 0.2 + Math.random() * 0.2, 0.07, 0.02, 1, 0.7 + Math.random() * 0.25, 0.3, 1, 12, 0.5, 1, false);
    if (!this.fast && this.soft) { _fc.setHex(mat === 'metal' ? 0x9a9a9a : mat === 'stone' ? 0xb9b0a2 : 0xcdb88c); this.soft.spawn(p.x, p.y + 0.1, p.z, 0, 0.5, 0, 0.5, 0.2, 0.7, _fc.r, _fc.g, _fc.b, 0.4, -0.2, 2, 0, false); }
  },
  // Ring of dust puffs creeping out from a tile edge (tile is about to collapse). Throttled per tile, so it is fine to call every frame.
  tileWarn(c, size) {
    if (!this.soft || !c) return;
    if (!this._thr(c, 0.35)) return;
    this._dustRing(c, size || 24, this.fast ? 8 : 20, 0.9, 0.55);
  },
  // Collapse: rounded rock chips + sand puffs tumbling down with the tile and a bigger dust ring. Throttled per tile.
  tileFall(c, size) {
    if (!this.soft || !c) return;
    if (!this._thr(c, 0.6)) return;
    const sz = size || 24, h = sz * 0.45;
    for (let i = 0, m = this.fast ? 6 : 14; i < m; i++) {
      _fc.setHex(ROCK_COLS[i % 5]);
      this.soft.spawn(c.x + (Math.random() * 2 - 1) * h, c.y + 0.3, c.z + (Math.random() * 2 - 1) * h, (Math.random() - 0.5) * 3, -1 + Math.random() * 1.5, (Math.random() - 0.5) * 3,
        1.1 + Math.random() * 0.4, 0.6 + Math.random() * 0.8, 0.5, _fc.r, _fc.g, _fc.b, 1, 6, 0.3, 2, false);
    }
    for (let i = 0, m = this.fast ? 4 : 10; i < m; i++) {
      _fc.setHex(DUST_COLS[i % 3]);
      this.soft.spawn(c.x + (Math.random() * 2 - 1) * h, c.y + 0.4, c.z + (Math.random() * 2 - 1) * h, (Math.random() - 0.5) * 2, -0.5 + Math.random(), (Math.random() - 0.5) * 2,
        1.1, 1.2 + Math.random() * 1.2, 2.8, _fc.r, _fc.g, _fc.b, 0.6, 3, 0.4, 0, false);
    }
    this._dustRing(c, sz, this.fast ? 8 : 18, 2.4, 0.55);
  },
  _thr(c, gap) { // true if this centre has not fired in the last `gap` seconds
    const key = Math.round(c.x / 4) * 4096 + Math.round(c.z / 4), now = this.gtime, last = this.throttle.get(key);
    if (last !== undefined && now - last < gap) return false;
    if (this.throttle.size > 64) this.throttle.clear();
    this.throttle.set(key, now);
    return true;
  },
  _dustRing(c, size, n, out, alpha) {
    const h = size * 0.5;
    for (let i = 0; i < n; i++) {
      const t = Math.random() * 4, side = Math.floor(t), u = (t - side) * 2 - 1;
      const px = side < 2 ? u * h : (side === 2 ? h : -h), pz = side < 2 ? (side === 0 ? h : -h) : u * h;
      const ox = side < 2 ? 0 : (side === 2 ? 1 : -1), oz = side < 2 ? (side === 0 ? 1 : -1) : 0;
      _fc.setHex(DUST_COLS[i % 3]);
      this.soft.spawn(c.x + px, c.y + 0.2, c.z + pz, ox * out * (0.5 + Math.random()) + (Math.random() - 0.5) * 0.6, 0.4 + Math.random() * 0.8, oz * out * (0.5 + Math.random()) + (Math.random() - 0.5) * 0.6,
        0.9 + Math.random() * 0.5, 1.0, 2.8 + out * 0.4, _fc.r, _fc.g, _fc.b, alpha, -0.3, 1.8, 0, false);
    }
  },
  // Elimination (realR3, original): a bright flash + shock ring in the player's colour, a spiral of rising motes, a short light column, a little birthday confetti.
  elimBurst(p, color) {
    if (!this.soft) return;
    _fc.set(color === undefined ? 0xffffff : color);
    const r = _fc.r, g = _fc.g, b = _fc.b;
    this.glow.spawn(p.x, p.y + 1, p.z, 0, 0, 0, 0.28, 0.9, 3.4, r, g, b, 0.9, 0, 0, 0, false);
    this.glow.spawn(p.x, p.y + 1, p.z, 0, 0, 0, 0.12, 0.6, 1.4, 1, 1, 1, 0.9, 0, 0, 1, false);
    this.soft.spawn(p.x, p.y + 0.9, p.z, 0, 0, 0, 0.45, 0.6, 4.4, 1, 1, 1, 0.55, 0, 0, 4, false);
    for (let i = 0, m = this.fast ? 8 : 18; i < m; i++) {
      const a = (i / m) * 6.2832 * 2, rad = 0.3 + (i / m) * 0.7;
      _fc2.setRGB(r, g, b).lerp(_lbWhite, 0.25 + Math.random() * 0.4);
      this.glow.spawn(p.x + Math.cos(a) * rad, p.y + 0.15 + Math.random() * 0.9, p.z + Math.sin(a) * rad, Math.cos(a + 1.57) * 0.9, 1.4 + Math.random() * 2.4, Math.sin(a + 1.57) * 0.9, 0.8 + Math.random() * 0.6, 0.2, 0.04, _fc2.r, _fc2.g, _fc2.b, 0.9, -0.6, 0.5, 1, false);
    }
    this.confetti(p, this.fast ? 8 : 20);
    this.ring(p, _fc.getHex());
    this.flashLight(p, _fc.getHex(), 30, 0.25);
    let bm = null;
    for (const x of this.beams) { if (x.life <= 0) { bm = x; break; } if (!bm || x.life < bm.life) bm = x; }
    if (bm) {
      bm.m.position.set(p.x, p.y, p.z); bm.m.scale.set(0.4, 42, 0.4);
      bm.m.material.color.setRGB(r, g, b).lerp(_lbWhite, 0.25);
      bm.m.material.opacity = 0.4; bm.m.visible = true; bm.life = bm.max = 1.1;
    }
  },
  // short warm point light (pooled, max 2 live; none in Ultra-Fast)
  flashLight(p, hex, peak, dur = 0.07) { // style8 V3: a big soft additive glow sprite (the 'light pool' of a flash) in place of the old PointLight
    if (!this.glow || this.fast || (this.cam && this.cam.position.distanceToSquared(p) > 2500)) return;
    _fc.setHex(hex); const s = Math.min(6, 1.6 + peak * 0.1);
    this.glow.spawn(p.x, p.y, p.z, 0, 0, 0, dur * 1.3, s, s * 1.35, _fc.r, _fc.g, _fc.b, Math.min(0.5, 0.12 + peak * 0.011), 0, 0, 0, false);
  },
  // Muzzle flash (realR3): additive star + hot core, forward sparks, a little smoke, and a short point light (weaponKey: ar smg pistol sg sniper gold arc).
  muzzle(p, dir, wk) {
    if (!this.soft || wk === 'pick') return;
    const m = MUZ[wk] || MUZ.ar, dx = dir ? dir.x : 0, dy = dir ? dir.y : 0, dz = dir ? dir.z : 0;
    const x = p.x + dx * 0.1, y = p.y + dy * 0.1, z = p.z + dz * 0.1, s = m[3];
    this.glow.spawn(x, y, z, 0, 0, 0, 0.065, s * 0.9, s * 1.6, m[0], m[1], m[2], 1, 0, 0, 1, false);
    this.glow.spawn(x, y, z, 0, 0, 0, 0.045, s * 0.3, s * 0.55, 1, 0.95, 0.8, 1, 0, 0, 0, false);
    this.glow.spawn(x + dx * 0.32, y + dy * 0.32, z + dz * 0.32, 0, 0, 0, 0.05, s * 0.5, s * 1.05, m[0], m[1], m[2], 0.7, 0, 0, 1, false); // style7 W3: a second, forward blob makes the flash a cone, not a dot
    if (!this.fast) {
      for (let i = 0, n = wk === 'sg' ? 6 : 3; i < n; i++) { const sp = 9 + Math.random() * 8; this.glow.spawn(x, y, z, dx * sp + (Math.random() - 0.5) * 3, dy * sp + (Math.random() - 0.5) * 3, dz * sp + (Math.random() - 0.5) * 3, 0.09 + Math.random() * 0.07, 0.05, 0.015, m[0], m[1] * 0.9, m[2] * 0.7, 1, 4, 0, 1, false); }
      this.soft.spawn(x + dx * 0.25, y + dy * 0.25, z + dz * 0.25, dx * 1.2, dy * 1.2 + 0.4, dz * 1.2, 0.55, 0.1, 0.55, 0.78, 0.76, 0.72, 0.28, -0.2, 2.2, 0, false);
    }
    this.inkStar(x + dx * 0.12, y + dy * 0.12, z + dz * 0.12, s * 0.58, wk === 'arc' ? 0x7df9ff : 0xffd21f, 0.05);
    this.flashLight(_tmpDir.set(x, y, z), (m[0] > 0.9 && m[2] > 0.9) ? 0x80e0ff : 0xffb060, m[4]);
  },
  // comic layer of the flash: an ink star with a coloured star on it, two frames long (reads on bright sand, where an additive glow does not)
  inkStar(x, y, z, size, hex, life) {
    if (!INK.on || !this.soft) return;
    const sh = 7 + Math.random() * 0.95;
    this.soft.spawn(x, y, z, 0, 0, 0, life, size * 1.3, size * 1.38, 0.008, 0.005, 0.015, 9, 0, 0, sh, false);
    _fc.setHex(hex); this.soft.spawn(x, y, z, 0, 0, 0, life, size * 0.9, size, _fc.r, _fc.g, _fc.b, 9, 0, 0, sh, false);
  },
  // my bullet landed on somebody: an ink star at the hit point and a spray of flat paint drops towards the camera. kind 'hp' | 'shield' | 'head'
  inkHit(p, eye, kind) {
    if (!this.soft) return;
    const hex = kind === 'shield' ? 0x1e9bff : kind === 'head' ? 0xffd21f : 0xff3b30, n = (kind === 'head' ? 12 : 7) >> (this.fast ? 1 : 0);
    let dx = eye.x - p.x, dy = eye.y - p.y, dz = eye.z - p.z; const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
    const x = p.x + dx * 0.45, y = p.y + dy * 0.45, z = p.z + dz * 0.45, far = Math.min(2.2, 0.75 + L * 0.022); // in front of the body, and still readable far away
    this.inkStar(x, y, z, (kind === 'head' ? 0.85 : 0.55) * far, kind === 'hp' ? 0xfff6df : hex, 0.09);
    _fc.setHex(hex);
    for (let i = 0; i < n; i++) this.soft.spawn(x, y, z, dx * 2 + (Math.random() - 0.5) * 6, 1.4 + Math.random() * 3.2, dz * 2 + (Math.random() - 0.5) * 6, 0.4 + Math.random() * 0.25, 0.16 * far, 0.06, _fc.r, _fc.g, _fc.b, 5, 13, 0.6, 6, true);
  },
  // an empty case hops out of the gun to the right and bounces on the ground
  shell(p, dir, wk) {
    const hex = GUNS[wk] && GUNS[wk].shell; if (!hex || !this.soft || this.fast) return;
    const rx = -dir.z, rz = dir.x; _fc.setHex(hex);
    this.soft.spawn(p.x - dir.x * 0.45 + rx * 0.05, p.y, p.z - dir.z * 0.45 + rz * 0.05, rx * (1.6 + Math.random()), 2.4 + Math.random(), rz * (1.6 + Math.random()), 0.9, wk === 'sg' ? 0.1 : 0.065, wk === 'sg' ? 0.1 : 0.065, _fc.r, _fc.g, _fc.b, 5, 12, 0.3, 2, true);
  },
  // medkit / shield potion use: rising green crosses-sparkles / a blue swirl + a ring on the ground (call every ~0.12 s while using)
  heal(p) {
    if (!this.glow) return;
    for (let i = 0; i < 2; i++) this.glow.spawn(p.x + (Math.random() - 0.5) * 0.9, p.y + 0.15 + Math.random() * 0.7, p.z + (Math.random() - 0.5) * 0.9, 0, 1.0 + Math.random() * 0.9, 0, 0.9, 0.24, 0.05, 0.3, 1, 0.45, 0.9, -0.3, 0.3, 1, false);
  },
  shield(p) {
    if (!this.glow) return;
    const a = (this.gtime * 5) % 6.2832;
    for (let i = 0; i < 2; i++) { const t = a + i * 3.1416; this.glow.spawn(p.x + Math.cos(t) * 0.7, p.y + 0.1 + Math.random() * 0.4, p.z + Math.sin(t) * 0.7, Math.sin(t) * 0.6, 1.2 + Math.random(), -Math.cos(t) * 0.6, 0.9, 0.22, 0.05, 0.35, 0.7, 1, 0.9, -0.2, 0.3, 1, false); }
    if (Math.random() < 0.25) this.glow.spawn(p.x, p.y + 0.06, p.z, 0, 0, 0, 0.5, 0.4, 1.9, 0.35, 0.7, 1, 0.6, 0, 0, 4, false);
  },
  // chest / present opens: a warm flare, golden glints flying up, a dust puff (gift: confetti), and a short golden light
  chestOpen(p, gold, gift) {
    if (!this.glow) return;
    const r = gold ? 1 : 1, g = gold ? 0.78 : 0.82, b = gold ? 0.25 : 0.4;
    this.glow.spawn(p.x, p.y, p.z, 0, 0, 0, 0.35, 0.6, 2.4, r, g, b, 0.8, 0, 0, 0, false);
    for (let i = 0, m = this.fast ? 8 : 18; i < m; i++) { const a = Math.random() * 6.2832, sp = 0.8 + Math.random() * 1.8; this.glow.spawn(p.x, p.y, p.z, Math.cos(a) * sp, 2.4 + Math.random() * 3, Math.sin(a) * sp, 0.7 + Math.random() * 0.5, 0.2, 0.04, 1, 0.8 + Math.random() * 0.15, 0.3, 1, 7, 0.4, 1, false); }
    if (this.soft) { _fc.setHex(0xe4cfa4); this.soft.spawn(p.x, p.y - 0.1, p.z, 0, 0.4, 0, 0.7, 0.4, 1.6, _fc.r, _fc.g, _fc.b, 0.4, -0.2, 1.5, 0, false); }
    this.ring(p, gold ? 0xffd25a : 0xfff0b0);
    if (gift) this.confetti(p, this.fast ? 14 : 36);
    this.flashLight(p, 0xffc860, 24, 0.3);
  },
  // vertical speed streak for skydivers (called from animateCharacter)
  skyStreak(p) {
    if (!this.soft) return;
    this.soft.spawn(p.x + (Math.random() - 0.5) * 1.1, p.y + 0.6 + Math.random() * 0.6, p.z + (Math.random() - 0.5) * 1.1, 0, 0, 0, 0.4 + Math.random() * 0.15, 1.9, 1.3, 1, 1, 1, 0.5, 0, 0, 3, false);
  },
  // confetti: rounded chips, discs and stars in the party colours (capped; lands on the ground and rests)
  confetti(p, n = 140) {
    if (!this.soft) return;
    const m = Math.min(n, this.fast ? 20 : 56);
    for (let i = 0; i < m; i++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 4.5, k = CONF_COLS[i % CONF_COLS.length], shape = i % 3 === 0 ? 6 : i % 3 === 1 ? 2 : 5;
      this.soft.spawn(p.x, p.y, p.z, Math.cos(a) * s, 4 + Math.random() * 6, Math.sin(a) * s, 1.8 + Math.random() * 1.2, 0.16 + Math.random() * 0.08, 0.14, k.r, k.g, k.b, 1, 8, 1.4, shape, true);
    }
  },
  dmgNumber(p, amt, kind = 'hp') {
    const head = kind === 'head';
    const color = head ? '#ffc24a' : kind === 'shield' ? '#d6efff' : kind === 'wall' ? '#f0c79c' : '#ffe08a';
    const text = head ? `${amt}!` : String(amt);
    const cw = head ? 160 : 128;
    const key = kind + '|' + text + '|' + color;
    let tex = this.numCache.get(key);
    if (!tex) {
      const c = document.createElement('canvas'); c.width = cw; c.height = 64;
      const g = c.getContext('2d');
      g.font = '52px "Lilita One", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = 'rgba(59,52,88,.92)'; g.strokeText(text, cw / 2, 34);
      g.fillStyle = color; g.fillText(text, cw / 2, 34);
      tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      if (this.numCache.size > 300) this.numCache.clear();
      this.numCache.set(key, tex);
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    s.renderOrder = 20;
    s.position.set(p.x + (Math.random() - 0.5) * 0.6, p.y, p.z + (Math.random() - 0.5) * 0.6);
    // head: 1.35x glyph size (x also x1.25 because the head texture is 160 wide instead of 128)
    if (head) s.scale.set(0.9 * 1.35 * 1.25, 0.45 * 1.35, 1); else s.scale.set(0.9, 0.45, 1);
    this.scene.add(s);
    this.nums.push({ s, life: 0.9, vy: 1.6 });
  },
  // Expanding ground ring (0.3 -> 1.6 m over 0.45 s, additive, fading). Pool of 6 reusable meshes, no per-call allocation.
  ring(p, color = 0xffffff) {
    if (!this.rings || !this.rings.length) return;
    let r = null;
    for (const x of this.rings) { if (x.life <= 0) { r = x; break; } if (!r || x.life < r.life) r = x; }
    r.m.position.set(p.x, p.y + 0.06, p.z);
    r.m.material.color.set(color);
    r.m.material.opacity = 1;
    r.m.scale.set(0.3, 0.3, 0.3);
    r.m.visible = true;
    r.life = r.max = 0.45;
  },
  update(dt) {
    this.gtime += dt;
    if (this.lights) for (const l of this.lights) { if (l.life > 0) { l.life -= dt; l.L.intensity = l.life > 0 ? l.peak * (l.life / l.max) : 0; } }
    if (this.soft) {
      const cam = this.cam, scale = cam && this.renderer ? this.renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360)) : 500;
      this.soft.mat.uniforms.uScale.value = scale; this.glow.mat.uniforms.uScale.value = scale;
      this.soft.update(dt, this.ground); this.glow.update(dt, this.ground);
      if (this.motes && this.motes.visible && cam) { const u = this.motes.material.uniforms; u.uCam.value.copy(cam.position); u.uT.value = this.gtime; u.uScale.value = scale; }
      for (const b of this.beams) {
        if (b.life <= 0) continue;
        b.life -= dt;
        if (b.life <= 0) { b.m.visible = false; continue; }
        const t = 1 - b.life / b.max;
        b.m.material.opacity = 0.42 * (1 - t) * (1 - t);
        b.m.scale.x = b.m.scale.z = 0.4 * (1 - 0.6 * t);
      }
    }
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (t.life <= 0) { t.m.visible = false; continue; }
      if (!t.a) { t.m.material.opacity = t.life / t.max; continue; }
      const q = 1 - t.life / t.max, back = q * q * (3 - 2 * q); // the tail chases the head: the shot TRAVELS instead of a line that fades
      t.m.position.lerpVectors(t.a, t.b, back); t.m.scale.z = Math.max(0.05, t.len * (1 - back)); t.m.material.opacity = 0.95;
    }
    for (const b of this.bolts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) { b.m.visible = false; continue; }
      b.jt -= dt;
      if (b.jt <= 0) { b.jt = 0.035; buildBolt(b); }
      b.m.material.opacity = Math.min(1, b.life / b.max * 1.6) * (0.65 + Math.random() * 0.35);
    }
    if (this.rings) {
      for (const r of this.rings) {
        if (r.life <= 0) continue;
        r.life -= dt;
        if (r.life <= 0) { r.m.visible = false; continue; }
        const f = 1 - r.life / r.max, sc = 0.3 + 1.3 * (1 - (1 - f) * (1 - f));
        r.m.scale.set(sc, sc, sc);
        r.m.material.opacity = 1 - f;
      }
    }
    const pos = this.pts.geometry.attributes.position.array;
    let any = false;
    for (let i = 0; i < MAX_P; i++) {
      const d = this.pdata[i];
      if (d.life <= 0) continue;
      any = true;
      d.life -= dt;
      if (d.life <= 0) { pos[i * 3 + 1] = -1000; continue; }
      d.vy -= d.g * dt;
      const k = Math.max(0, 1 - d.drag * dt);
      d.vx *= k; d.vz *= k; if (d.drag) d.vy = Math.max(d.vy, -2.2);
      pos[i * 3] += d.vx * dt; pos[i * 3 + 1] += d.vy * dt; pos[i * 3 + 2] += d.vz * dt;
      const gy = (this.ground ? this.ground(pos[i * 3], pos[i * 3 + 2]) : 0) + 0.02;
      if (pos[i * 3 + 1] < gy) { pos[i * 3 + 1] = gy; d.vx = d.vz = 0; }
    }
    if (any) { this.pts.geometry.attributes.position.needsUpdate = true; this.pts.geometry.attributes.color.needsUpdate = true; }
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i];
      n.life -= dt;
      n.s.position.y += n.vy * dt;
      n.s.material.opacity = Math.min(1, n.life * 2.5);
      if (n.life <= 0) { this.scene.remove(n.s); n.s.material.dispose(); this.nums.splice(i, 1); }
    }
  },
};

// ------------------------------------------------------------------ minimap
// ================================================================== DESERT ARENA: tile world
const TILE = 24, RISE_MS = 2500, FALL_MS = 1200;
const nkey = (gx, gz) => gx * 4096 + gz;
function rngFrom(seed) {
  let s = (seed | 0) ^ 0x9e3779b9;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const _bm = new THREE.Matrix4(), _bn = new THREE.Matrix3(), _bp = new THREE.Vector3(), _bq = new THREE.Quaternion(), _bs = new THREE.Vector3();
const _be = new THREE.Euler(), _bc = new THREE.Color(), _bv = new THREE.Vector3(), _bt = new THREE.Vector3();

// Unit templates (non-indexed, base at y=0) baked into one merged vertex-coloured geometry per tile.
const TPL = {};
function tplFrom(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  return { pos: g.attributes.position.array, nor: g.attributes.normal.array, n: g.attributes.position.count };
}
function tpls() {
  if (TPL.box) return TPL;
  TPL.box = tplFrom(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  TPL.cyl = tplFrom(new THREE.CylinderGeometry(1, 1, 1, 10, 1).translate(0, 0.5, 0));
  TPL.cylH = tplFrom(new THREE.CylinderGeometry(1, 1, 1, 28, 1).translate(0, 0.5, 0));
  TPL.cone = tplFrom(new THREE.ConeGeometry(1, 1, 6, 1).translate(0, 0.5, 0));
  TPL.sph = tplFrom(new THREE.SphereGeometry(1, 8, 6));
  TPL.sphL = TPL.sph; // T2: 8 x 6 small blobs
  TPL.sphH = tplFrom(new THREE.SphereGeometry(1, 12, 8)); // T2: smooth rocks / tree puffs / domes (168 tris)
  TPL.sphT = tplFrom(new THREE.SphereGeometry(1, 6, 4)); // T2: tiny fruit / bulbs (36 tris)
  TPL.rock = tplFrom(new THREE.DodecahedronGeometry(1, 0));
  TPL.quad = tplFrom(new THREE.PlaneGeometry(1, 1));
  return TPL;
}

// r5: growable typed buffers for the Bake vertex streams, pooled between bakes. The old JS arrays (push of boxed doubles) left ~10 MB of garbage per tile: 55 tiles at match start = several
// major GCs. A pooled buffer is taken at new Bake() and handed back by build(); out() is the one trimmed copy that becomes the geometry attribute.
class GBuf {
  constructor(T) { this.T = T; this.a = new T(16384); this.length = 0; }
  grow(need) { let c = this.a.length; while (c < need) c *= 2; const b = new this.T(c); b.set(this.a.subarray(0, this.length)); this.a = b; }
  push3(x, y, z) { const n = this.length; if (n + 3 > this.a.length) this.grow(n + 3); const a = this.a; a[n] = x; a[n + 1] = y; a[n + 2] = z; this.length = n + 3; }
  push4(x, y, z, w) { const n = this.length; if (n + 4 > this.a.length) this.grow(n + 4); const a = this.a; a[n] = x; a[n + 1] = y; a[n + 2] = z; a[n + 3] = w; this.length = n + 4; }
  out() { return this.a.slice(0, this.length); }
}
const GBUF_POOL = [], EMPTY_GBUF = Object.freeze({ length: 0, push3() { throw new Error('Bake already built'); }, push4() { throw new Error('Bake already built'); } });
class Bake {
  // visuals4b: every vertex also carries aFx (4 bytes, normalized): x = wind sway weight (x 0.25 m), y = glass flag, z = baked AO (255 = open), w = flutter weight.
  // swf = optional fn(x, y, z) -> sway weight 0..1 for the vertices of the NEXT l() calls (null = rigid); glass / flut are 0..255 for the next calls.
  constructor() { const sc = GBUF_POOL.pop() || { p: new GBuf(Float32Array), n: new GBuf(Float32Array), c: new GBuf(Float32Array), f: new GBuf(Uint8Array) }; sc.p.length = sc.n.length = sc.c.length = sc.f.length = 0; this.sc = sc; this.p = sc.p; this.n = sc.n; this.c = sc.c; this.f = sc.f; this.ao = []; this.aoS = []; this.aoW = []; this.aoE = []; this.aoH = []; this.fx = 0; this.fz = 0; this.fy = 0; this.swf = null; this.glass = 0; this.flut = 0; }
  frame(x, z, yaw) { this.fx = x; this.fz = z; this.fy = yaw; return this; }
  // tpl placed in the current frame: (ax,ay,az) offset, size, colour (hex/string or fn(worldY)->hex), extra yaw/tilts
  l(tpl, ax, ay, az, sx, sy, sz, col, ryaw = 0, rx = 0, rz = 0) {
    const c = Math.cos(this.fy), s = Math.sin(this.fy);
    _be.set(rx, this.fy + ryaw, rz, 'YXZ');
    _bq.setFromEuler(_be);
    _bm.compose(_bp.set(this.fx + ax * c + az * s, ay, this.fz - ax * s + az * c), _bq, _bs.set(sx, sy, sz));
    _bn.getNormalMatrix(_bm);
    if (ay < 0.06 && sy > 0.3 && !rx && !rz && (tpl === TPL.box || tpl === TPL.cyl || tpl === TPL.cylH)) { // gfxC: ground contact fringe
      const wx = this.fx + ax * c + az * s, wz = this.fz - ax * s + az * c;
      if (tpl === TPL.box) this.aoRec(wx, wz, 0, sx / 2, sz / 2, this.fy + ryaw, sy); else this.aoRec(wx, wz, 1, sx, sz, this.fy + ryaw, sy);
    }
    const fn = typeof col === 'function';
    if (!fn) _bc.set(col);
    const P = this.p, N = this.n, C = this.c, F = this.f, sf = this.swf, gl = this.glass, fl = this.flut;
    for (let i = 0; i < tpl.n; i++) {
      _bv.set(tpl.pos[i * 3], tpl.pos[i * 3 + 1], tpl.pos[i * 3 + 2]).applyMatrix4(_bm);
      P.push3(_bv.x, _bv.y, _bv.z);
      _bt.set(tpl.nor[i * 3], tpl.nor[i * 3 + 1], tpl.nor[i * 3 + 2]).applyMatrix3(_bn).normalize();
      N.push3(_bt.x, _bt.y, _bt.z);
      if (fn) _bc.set(col(_bv.y));
      C.push3(_bc.r, _bc.g, _bc.b);
      F.push4(sf ? Math.max(0, Math.min(255, Math.round(sf(_bv.x, _bv.y, _bv.z) * 255))) : 0, gl, 255, fl);
    }
    this.q = _bq;
  }
  // gfxC contact AO: every ground-standing box / cylinder leaves a soft dark fringe on the sand (and on rooftops beside parapets). One merged transparent mesh per tile.
  // kind 0 = box fringe, 1 = ellipse fringe, 2 = filled rectangle (shade under an awning); am scales the darkness; soft = only drawn when the tile already has an AO mesh (no extra draw call)
  aoRec(wx, wz, kind, hx, hz, yaw, sy, am = 1, soft = false) {
    if (Math.min(hx, hz) < 0.1) return;
    (soft ? this.aoS : this.ao).push([wx, wz, kind, hx, hz, yaw, sy, am]);
  }
  // visuals4b: vertical soft-shadow strip hugging a wall in the current frame (under ledges / awnings): local x/z span, y from yTop (alpha a) fading to 0 at yBot, outward normal (nx, nz)
  wl(ax0, az0, ax1, az1, yTop, yBot, nx, nz, a) {
    const c = Math.cos(this.fy), s = Math.sin(this.fy), ox = (nx * c + nz * s) * 0.03, oz = (-nx * s + nz * c) * 0.03;
    this.aoW.push([this.fx + ax0 * c + az0 * s + ox, this.fz - ax0 * s + az0 * c + oz, this.fx + ax1 * c + az1 * s + ox, this.fz - ax1 * s + az1 * c + oz, yTop, yBot, a]);
  }
  edgeAO(x0, z0, x1, z1, y, cx, cz, spread, a) { this.aoE.push([x0, z0, x1, z1, y, cx, cz, spread, a]); }
  buildAO() {
    if (!this.ao.length && !this.aoE.length && !this.aoH.length) return null;
    const P = [], C = [], Y = 0.03;
    const V = (x, z, a, y) => { P.push(x, y, z); C.push(0.15, 0.10, 0.19, a); };
    const quad = (a, b, c, d, y) => { for (const v of [a, b, c, a, c, d]) V(v[0], v[1], v[2], y); };
    for (const [wx, wz, kind, hx, hz, yaw, sy, am = 1] of (this.ao.length || this.aoE.length ? this.ao.concat(this.aoS) : this.ao)) {
      const s = Math.min(0.95, 0.30 + 0.11 * sy), a = Math.min(0.34, 0.19 + 0.04 * sy) * am;
      const cs = Math.cos(yaw), sn = Math.sin(yaw);
      const T = (lx, lz, al) => [wx + lx * cs + lz * sn, wz - lx * sn + lz * cs, al];
      if (kind === 0 || kind === 2) { // box footprint (2 = filled)
        const i = [T(-hx, -hz, a), T(hx, -hz, a), T(hx, hz, a), T(-hx, hz, a)];
        const o = [T(-hx - s, -hz - s, 0), T(hx + s, -hz - s, 0), T(hx + s, hz + s, 0), T(-hx - s, hz + s, 0)];
        if (kind === 2) quad(i[0], i[1], i[2], i[3], Y);
        for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; quad(i[k], i[k2], o[k2], o[k], Y); }
      } else if (kind === 4) { // style5 Y1 (review #9): a soft ROUND contact blob (rocks, cacti, trees): 20 sides, 3 rings, alpha falls smoothly from the footprint to 0 at +s (was a 14-sided hard-cornered ring / plate)
        const seg = 20, RG = [[0, 1], [0.5, 0.8], [0.78, 0.42], [1, 0]], ex = hx + s * 0.9, ez = hz + s * 0.9;
        for (let k = 0; k < seg; k++) {
          const t0 = k / seg * Math.PI * 2, t1 = (k + 1) / seg * Math.PI * 2;
          const P0 = (j, ring) => T(Math.cos(j) * ex * RG[ring][0], Math.sin(j) * ez * RG[ring][0], a * RG[ring][1]);
          for (const v of [P0(t0, 0), P0(t0, 1), P0(t1, 1)]) V(v[0], v[1], v[2], Y);
          for (let q = 1; q < 3; q++) quad(P0(t0, q), P0(t1, q), P0(t1, q + 1), P0(t0, q + 1), Y);
        }
      } else { // ellipse footprint
        const seg = 14;
        for (let k = 0; k < seg; k++) {
          const t0 = k / seg * Math.PI * 2, t1 = (k + 1) / seg * Math.PI * 2;
          if (kind === 3) for (const v of [T(0, 0, a), T(Math.cos(t0) * hx, Math.sin(t0) * hz, a), T(Math.cos(t1) * hx, Math.sin(t1) * hz, a)]) V(v[0], v[1], v[2], Y); // style2 V2: kind 3 = FILLED soft disc (thin plants: the old ring left a lighter beige disc under the prickly pear)
          quad(T(Math.cos(t0) * hx, Math.sin(t0) * hz, a), T(Math.cos(t1) * hx, Math.sin(t1) * hz, a), T(Math.cos(t1) * (hx + s), Math.sin(t1) * (hz + s), 0), T(Math.cos(t0) * (hx + s), Math.sin(t0) * (hz + s), 0), Y);
        }
      }
    }
    for (const [x0, z0, x1, z1, y, cx, cz, sp, a] of this.aoE) { // one-sided strip on the side of the box that faces (cx, cz)
      if (x1 - x0 >= z1 - z0) {
        const z = (z0 + z1) / 2 < cz ? z1 : z0, o = (z0 + z1) / 2 < cz ? sp : -sp;
        quad([x0, z, a], [x1, z, a], [x1, z + o, 0], [x0, z + o, 0], y);
      } else {
        const x = (x0 + x1) / 2 < cx ? x1 : x0, o = (x0 + x1) / 2 < cx ? sp : -sp;
        quad([x, z0, a], [x, z1, a], [x + o, z1, 0], [x + o, z0, 0], y);
      }
    }
    for (const [x0, z0, x1, z1, yt, yb, a] of this.aoW) { // wall strips: dark at the top (under the overhang), fading to nothing below
      const W = (x, y, z, al) => { P.push(x, y, z); C.push(0.15, 0.10, 0.19, al); };
      W(x0, yt, z0, a); W(x1, yt, z1, a); W(x1, yb, z1, 0); W(x0, yt, z0, a); W(x1, yb, z1, 0); W(x0, yb, z0, 0);
    }
    for (const [hx, hy, hz, nx, ny, nz, r, cr, cg, cb, a] of this.aoH) { // style4 X1: soft light disc (3 rings, alpha falls to 0 at the rim) in the plane with normal (nx, ny, nz): a lamp's glow on the wall / the ground under it
      let ux, uy, uz; if (Math.abs(ny) > 0.9) { ux = 1; uy = 0; uz = 0; } else { const l = Math.hypot(nx, nz) || 1; ux = nz / l; uy = 0; uz = -nx / l; }
      const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux, N = 14, ring = [[0, a], [0.42, a * 0.5], [0.78, a * 0.16], [1, 0]];
      const pt = (k, j) => { const t = j / N * Math.PI * 2, c = Math.cos(t) * ring[k][0] * r, s = Math.sin(t) * ring[k][0] * r; P.push(hx + ux * c + vx * s + nx * 0.02, hy + uy * c + vy * s + ny * 0.02, hz + uz * c + vz * s + nz * 0.02); C.push(cr, cg, cb, ring[k][1]); };
      for (let j = 0; j < N; j++) {
        pt(0, j); pt(1, j); pt(1, j + 1);
        for (let k = 1; k < 3; k++) { pt(k, j); pt(k + 1, j); pt(k + 1, j + 1); pt(k, j); pt(k + 1, j + 1); pt(k, j + 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4));
    g.computeBoundingSphere();
    return g;
  }
  // style4 X1: halo(ax, ay, az, nx, ny, nz, r, [r, g, b], alpha) in the current frame (normal given in the frame too); recorded in tile-local world coordinates
  halo(ax, ay, az, nx, ny, nz, r, col, a) {
    const c = Math.cos(this.fy), s = Math.sin(this.fy);
    this.aoH.push([this.fx + ax * c + az * s, ay, this.fz - ax * s + az * c, nx * c + nz * s, ny, -nx * s + nz * c, r, col[0], col[1], col[2], a]);
  }
  box(x0, y0, z0, x1, y1, z1, col) { this.l(TPL.box, (x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, col); }
  build() {
    const sc = this.sc; if (!sc) return null; // already built (the buffers went back to the pool)
    let g = null;
    if (this.p.length) {
      g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(this.p.out(), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(this.n.out(), 3));
      g.setAttribute('color', new THREE.BufferAttribute(this.c.out(), 3));
      g.setAttribute('aFx', new THREE.BufferAttribute(this.f.out(), 4, true));
      g.computeBoundingSphere();
    }
    this.sc = null; this.p = this.n = this.c = this.f = EMPTY_GBUF; GBUF_POOL.push(sc);
    return g;
  }
}

const AR = { ready: false };
// ================================================================== toy world helpers (T2): rounded-box template, surfaces of revolution, colour helpers
// Rounded box: cube lattice G = [-1, -e, e, 1] on every face (3 x 3 quads per face = 108 tris). A lattice point p gives sign s = sign(p) and direction n = normalize(p);
// the vertex is  s * (half - r) + r * n  (a box shrunk by r, then inflated by a sphere of radius r), the normal is n. So the bevel radius is a world-space constant
// (not stretched by the box size), the shading is analytically smooth, and the whole box is 108 triangles.
let RB_T = null;
function rbTemplate() {
  if (RB_T) return RB_T;
  const E = 1e-3, G = [-1, -E, E, 1], out = [];
  const vert = (p) => { const n = Math.hypot(p[0], p[1], p[2]); out.push(Math.sign(p[0]), Math.sign(p[1]), Math.sign(p[2]), p[0] / n, p[1] / n, p[2] / n); };
  for (let ax = 0; ax < 3; ax++) for (const sg of [1, -1]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3;
    const q = (iu, iv) => { const p = [0, 0, 0]; p[ax] = sg; p[u] = G[iu]; p[v] = G[iv]; return p; };
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const a = q(i, j), b = q(i + 1, j), c = q(i + 1, j + 1), d = q(i, j + 1);
      for (const p of (sg > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c])) vert(p);
    }
  }
  return (RB_T = new Float32Array(out));
}
// LQ variant: only the face-corner vertices (normal = the face normal); the bevel is a 1-segment chamfer whose smooth shading comes from interpolating the two face normals (44 tris)
let RB_LQ = null;
function rbTemplateLQ() {
  if (RB_LQ) return RB_LQ;
  const out = [], r = 0.25;
  const ax = (a, sg) => { const n = [0, 0, 0]; n[a] = sg; return n; };
  const pos = (v) => [0, 1, 2].map((i) => v.sg[i] * (1 - r) + r * v.n[i]);
  const tri = (a, b, c) => {
    const p1 = pos(a), p2 = pos(b), p3 = pos(c), e1 = [p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]], e2 = [p3[0] - p1[0], p3[1] - p1[1], p3[2] - p1[2]];
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const nm = [a.n[0] + b.n[0] + c.n[0], a.n[1] + b.n[1] + c.n[1], a.n[2] + b.n[2] + c.n[2]];
    const vs = (cr[0] * nm[0] + cr[1] * nm[1] + cr[2] * nm[2]) >= 0 ? [a, b, c] : [a, c, b];
    for (const v of vs) out.push(v.sg[0], v.sg[1], v.sg[2], v.n[0], v.n[1], v.n[2]);
  };
  const V = (a, sa, sg3) => ({ sg: sg3, n: ax(a, sa) });
  for (let a = 0; a < 3; a++) for (const sa of [1, -1]) { // faces
    const b = (a + 1) % 3, c = (a + 2) % 3, q = (sb, sc) => { const sg = [0, 0, 0]; sg[a] = sa; sg[b] = sb; sg[c] = sc; return V(a, sa, sg); };
    tri(q(-1, -1), q(1, -1), q(1, 1)); tri(q(-1, -1), q(1, 1), q(-1, 1));
  }
  for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) { // edges
    const c = 3 - a - b;
    for (const sa of [1, -1]) for (const sb of [1, -1]) {
      const mk = (sc) => { const sg = [0, 0, 0]; sg[a] = sa; sg[b] = sb; sg[c] = sc; return [V(a, sa, sg), V(b, sb, sg)]; };
      const [A0, B0] = mk(-1), [A1, B1] = mk(1);
      tri(A0, B0, B1); tri(A0, B1, A1);
    }
  }
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) { // corners
    const sg = [sx, sy, sz];
    tri(V(0, sx, sg), V(1, sy, sg), V(2, sz, sg));
  }
  return (RB_LQ = new Float32Array(out));
}
const REV_TAB = new Map();
function revTab(seg) {
  let t = REV_TAB.get(seg);
  if (!t) { const c = new Float32Array(seg + 1), s = new Float32Array(seg + 1); for (let j = 0; j <= seg; j++) { c[j] = Math.cos(j / seg * Math.PI * 2); s[j] = Math.sin(j / seg * Math.PI * 2); } t = { c, s }; REV_TAB.set(seg, t); }
  return t;
}
// B.rl(ax, ay, az, sx, sy, sz, col, r, ryaw, rx, rz): rounded box, base centre at (ax, ay, az) like B.l(TPL.box, ...); r = bevel radius in metres (< 0.012 falls back to a plain box)
Bake.prototype.rl = function (ax, ay, az, sx, sy, sz, col, r = 0.1, ryaw = 0, rx = 0, rz = 0) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  r = Math.min(r, hx, hy, hz) * 0.999;
  if (r < 0.012) return this.l(TPL.box, ax, ay, az, sx, sy, sz, col, ryaw, rx, rz);
  const c = Math.cos(this.fy), s = Math.sin(this.fy);
  _be.set(rx, this.fy + ryaw, rz, 'YXZ'); _bq.setFromEuler(_be);
  const wx = this.fx + ax * c + az * s, wz = this.fz - ax * s + az * c;
  _bm.compose(_bp.set(wx, ay, wz), _bq, _bs.set(1, 1, 1)); _bn.getNormalMatrix(_bm);
  if (ay < 0.06 && sy > 0.3 && !rx && !rz) this.aoRec(wx, wz, 0, hx, hz, this.fy + ryaw, sy); // gfxC ground contact fringe
  const T = r > 0.17 ? rbTemplate() : rbTemplateLQ(), n = T.length / 6, fn = typeof col === 'function';
  if (!fn) _bc.set(col);
  const P = this.p, N = this.n, C = this.c, F = this.f, sf = this.swf, gl = this.glass, fl = this.flut, ix = hx - r, iy = hy - r, iz = hz - r;
  for (let i = 0; i < n; i++) {
    const o = i * 6, nx = T[o + 3], ny = T[o + 4], nz = T[o + 5];
    _bv.set(T[o] * ix + r * nx, T[o + 1] * iy + r * ny + hy, T[o + 2] * iz + r * nz).applyMatrix4(_bm);
    P.push3(_bv.x, _bv.y, _bv.z);
    _bt.set(nx, ny, nz).applyMatrix3(_bn).normalize();
    N.push3(_bt.x, _bt.y, _bt.z);
    if (fn) _bc.set(col(_bv.y));
    C.push3(_bc.r, _bc.g, _bc.b);
    F.push4(sf ? Math.max(0, Math.min(255, Math.round(sf(_bv.x, _bv.y, _bv.z) * 255))) : 0, gl, 255, fl);
  }
};
// B.rbox(x0, y0, z0, x1, y1, z1, col, r): rounded box from two corners (current frame)
Bake.prototype.rbox = function (x0, y0, z0, x1, y1, z1, col, r = 0.1) { this.rl((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, col, r); };
// B.rev(prof, seg, ax, ay, az, col, ryaw, rx, rz): surface of revolution about the local y axis; prof = [[r, y, nr, ny], ...] (outward normal in the r-y plane), gets smooth normals
Bake.prototype.rev = function (prof, seg, ax, ay, az, col, ryaw = 0, rx = 0, rz = 0) {
  const c = Math.cos(this.fy), s = Math.sin(this.fy);
  _be.set(rx, this.fy + ryaw, rz, 'YXZ'); _bq.setFromEuler(_be);
  const wx = this.fx + ax * c + az * s, wz = this.fz - ax * s + az * c;
  _bm.compose(_bp.set(wx, ay, wz), _bq, _bs.set(1, 1, 1)); _bn.getNormalMatrix(_bm);
  const tb = revTab(seg), fn = typeof col === 'function';
  if (!fn) _bc.set(col);
  const P = this.p, N = this.n, C = this.c, F = this.f, sf = this.swf, gl = this.glass, fl = this.flut;
  const emit = (q, j) => {
    _bv.set(q[0] * tb.c[j], q[1], q[0] * tb.s[j]).applyMatrix4(_bm); P.push3(_bv.x, _bv.y, _bv.z);
    _bt.set(q[2] * tb.c[j], q[3], q[2] * tb.s[j]).applyMatrix3(_bn).normalize(); N.push3(_bt.x, _bt.y, _bt.z);
    if (fn) _bc.set(col(_bv.y));
    C.push3(_bc.r, _bc.g, _bc.b);
    F.push4(sf ? Math.max(0, Math.min(255, Math.round(sf(_bv.x, _bv.y, _bv.z) * 255))) : 0, gl, 255, fl);
  };
  for (let k = 0; k < prof.length - 1; k++) {
    const p0 = prof[k], p1 = prof[k + 1];
    for (let j = 0; j < seg; j++) {
      if (p1[0] > 1e-6) { emit(p0, j); emit(p1, j); emit(p1, j + 1); }
      if (p0[0] > 1e-6) { emit(p0, j); emit(p1, j + 1); emit(p0, j + 1); }
    }
  }
};
const PROF = new Map();
// gumdrop: a cylinder with a rounded top edge (cacti, posts, trunks, discs); round = bevel radius as a fraction of R; bottom = add an underside cap
function gumProf(R, H, round = 0.4, bottom = false, arcN = 4) {
  const key = `g${R.toFixed(3)},${H.toFixed(3)},${round},${bottom ? 1 : 0},${arcN}`;
  let p = PROF.get(key); if (p) return p;
  const rr = Math.max(0.001, Math.min(round * R, H * 0.5)); p = [];
  if (bottom) { p.push([0, 0, 0, -1]); p.push([R, 0, 0, -1]); }
  p.push([R, 0, 1, 0]); p.push([R, H - rr, 1, 0]);
  for (let i = 1; i <= arcN; i++) { const a = i / arcN * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a); p.push([R - rr + ca * rr, H - rr + sa * rr, ca, sa]); }
  p.push([0, H, 0, 1]);
  PROF.set(key, p); return p;
}
// ring: outer wall up, round lip, inner wall down to yIn (basins, wells)
function ringProf(Ro, Ri, H, yIn, arcN = 4) {
  const key = `r${Ro},${Ri},${H},${yIn}`; let p = PROF.get(key); if (p) return p;
  const rc = (Ro + Ri) / 2, rr = (Ro - Ri) / 2; p = [[Ro, 0, 1, 0], [Ro, H - rr, 1, 0]];
  for (let i = 1; i <= arcN * 2; i++) { const a = i / (arcN * 2) * Math.PI, ca = Math.cos(a), sa = Math.sin(a); p.push([rc + ca * rr, H - rr + sa * rr, ca, sa]); }
  p.push([Ri, yIn, -1, 0]);
  PROF.set(key, p); return p;
}
function barrelProf(R, H) {
  const key = `b${R},${H}`; let p = PROF.get(key); if (p) return p;
  const rs = [0.84, 0.95, 1.0, 0.95, 0.84], ys = [0, 0.16, 0.5, 0.84, 1];
  p = [[0, 0, 0, -1], [R * rs[0], 0, 0, -1]];
  for (let i = 0; i < 5; i++) { const sl = (i - 2) * 0.16; p.push([R * rs[i], H * ys[i], 1, -sl]); }
  p.push([R * rs[4] * 0.86, H, 0, 1], [0, H, 0, 1]);
  PROF.set(key, p); return p;
}
const _lc1 = new THREE.Color(), _lc2 = new THREE.Color();
const mixHex = (a, b, t) => _lc1.set(a).lerp(_lc2.set(b), t).getHex();
const gradY = (y0, y1, a, b) => (y) => mixHex(a, b, Math.max(0, Math.min(1, (y - y0) / (y1 - y0))));

// ================================================================== R2: realistic desert world (stylised-realistic: adobe houses with vigas, red sandstone strata, leaf-card foliage, ribbed cacti, weathered props)
const WPAL = TOYJS.PAL; // legacy name
const COL = { wood: 0xa8743e, woodD: 0x5a3c22, woodL: 0xc9a06a, grey: 0x8c8479, steel: 0x8f9aa3, rust: 0x8a4a2e, cream: 0xe6d8bc, ink: 0x2b2a33, stone: 0xcdb48a, dirt: 0xc9a77a };
const RS = [0xc4764a, 0xb5653d, 0xd08a5a, 0xa85a38, 0xdaa273, 0x9c5236]; // red sandstone strata tints (they multiply the Rock061 texture)
// style2 V2: a wider, brighter palette so one street is not one hue. Door / shutter accents: teal, sky blue, sage green, soft pink, mustard, terracotta, navy, leaf green, cream, brown.
const ACCENTS = [0x2f9c95, 0x4d94d1, 0x7fae7a, 0xe58fa0, 0xe3b23c, 0xc9553d, 0x35507a, 0x5f8f5a, 0xf3ead2, 0x8a5a3a];
const ROOFC = [0xb4553a, 0xc2643f, 0xa94a33, 0xbb5e3a, 0xa35038, 0xc9553d, 0x3b8d96, 0x4b86b4]; // clay terracotta mostly, one in four a teal or blue glaze
const shadeHex = (hex, k) => new THREE.Color(hex).multiplyScalar(k).getHex();
const hashStr = (s) => { let a = 7; s = String(s); for (let i = 0; i < s.length; i++) a = (a * 31 + s.charCodeAt(i)) | 0; return Math.abs(a); };
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const HOUSE_TONE = { '#f1ead9': 0xf2e8d2, '#c9553d': 0xdc9a74, '#3e78c2': 0xa9c0cf, '#e3b64a': 0xe8c98e, '#8c9f5b': 0xc4c9a0 }; // server colours -> whitewash / terracotta adobe / faded blue wash / ochre / sage plaster
// style2 V2: every server colour is a FAMILY of wall tones (cream / terracotta + salmon + soft pink / sky + teal / ochre + butter / sage + mint); 2 houses in 5 borrow another family, so a street gets 3+ hues
const HOUSE_FAM = {
  '#f1ead9': [0xf4ead2, 0xf8f1e2, 0xf1dbb4],
  '#c9553d': [0xdc9a74, 0xe3a58a, 0xe8aaa2, 0xd98b63],
  '#3e78c2': [0x74b5e2, 0x62c6b8, 0x8cc2ea],
  '#e3b64a': [0xe8c98e, 0xf0d58f, 0xe2bb7a],
  '#8c9f5b': [0xb9c79a, 0xcad6a8, 0xa8bf92],
};
const FAM_KEYS = Object.keys(HOUSE_FAM);
const FRESH_FAM = [[0x62c6b8, 0x4fb5a8, 0x7ed0c4], [0xf0a3b9, 0xf4b3c4, 0xe58fa8], [0xaedcc4, 0x9fd3b8, 0xc2e6d0], [0x74b5e2, 0x8cc2ea], [0x62c6b8, 0x7ed0c4], [0xf0a3b9, 0xf6b9ca], [0xaedcc4, 0xc2e6d0]]; // style3 W2: teal x2, pink x2, mint-sage x2, sky
const houseTone = (c, hs = 0) => {
  let fam = HOUSE_FAM[String(c).toLowerCase()];
  if (!fam) return mixHex(new THREE.Color(c).getHex(), 0xe9d8bc, 0.5);
  if (((hs >> 3) % 10) < 6) fam = FRESH_FAM[(hs >> 5) % FRESH_FAM.length]; // style3 W2: 3 houses in 5 (was 2 in 5 borrowing any family, so typical streets read orange / ochre)
  return fam[hs % fam.length];
};
const rgbDist = (a, b) => { const x = new THREE.Color(a), y = new THREE.Color(b); return Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b); };
const houseAccent = (hs, tone) => { let i = (hs >> 2) % ACCENTS.length; for (let k = 0; k < ACCENTS.length && rgbDist(ACCENTS[i], tone) < 0.2; k++) i = (i + 3) % ACCENTS.length; return ACCENTS[i]; };
// banded red sandstone: hard-ish strata with soft transitions, drifting with height (seed varies per formation)
const strataC = (seed, k = 0.9) => (y) => { const t = y / k + Math.sin(y * 1.7 + seed) * 0.25 + Math.sin(y * 0.43 + seed * 2) * 0.4, i = Math.floor(t), f = t - i; return mixHex(RS[Math.abs((i * 7 + seed) | 0) % RS.length], RS[Math.abs(((i + 1) * 7 + seed) | 0) % RS.length], sstep(0.8, 1.0, f)); };
Object.defineProperty(Bake.prototype, 'mid', { get() { return this.glass; }, set(v) { this.glass = v; } }); // material id for the next parts (aFx.y)
// ribbed surface of revolution (saguaro / palm trunk): r(theta) = R * (1 + amp * cos(ribs * theta)); valleys are darker, normals follow the ribs
const _bc2 = new THREE.Color();
Bake.prototype.revR = function (prof, seg, ax, ay, az, col, ribs = 8, amp = 0.09, ryaw = 0, rx = 0, rz = 0, crest = -1, crestK = 0.5) { // style4 X2: crest >= 0 = a pale colour on the rib crests (+ deeper valleys), like the lit ridge of a saguaro
  const c = Math.cos(this.fy), s = Math.sin(this.fy);
  _be.set(rx, this.fy + ryaw, rz, 'YXZ'); _bq.setFromEuler(_be);
  const wx = this.fx + ax * c + az * s, wz = this.fz - ax * s + az * c;
  _bm.compose(_bp.set(wx, ay, wz), _bq, _bs.set(1, 1, 1)); _bn.getNormalMatrix(_bm);
  const tb = revTab(seg), fn = typeof col === 'function';
  if (!fn) _bc.set(col);
  const P = this.p, N = this.n, C = this.c, F = this.f, sf = this.swf, gl = this.glass, fl = this.flut;
  const emit = (q, j) => {
    const th = j / seg * Math.PI * 2, cr = Math.cos(ribs * th), k = 1 + amp * cr, sl = amp * ribs * Math.sin(ribs * th) / k, cc = tb.c[j], ss = tb.s[j];
    _bv.set(q[0] * k * cc, q[1], q[0] * k * ss).applyMatrix4(_bm); P.push3(_bv.x, _bv.y, _bv.z);
    _bt.set(q[2] * (cc - sl * ss), q[3], q[2] * (ss + sl * cc)).applyMatrix3(_bn).normalize(); N.push3(_bt.x, _bt.y, _bt.z);
    if (fn) _bc.set(col(_bv.y));
    if (crest >= 0) { const cs = (cr + 1) * 0.5, hk = cs * cs * cs * crestK, dk = 0.62 + 0.38 * cs; _bc2.set(crest); C.push3(_bc.r * dk * (1 - hk) + _bc2.r * hk, _bc.g * dk * (1 - hk) + _bc2.g * hk, _bc.b * dk * (1 - hk) + _bc2.b * hk); }
    else { const sh = 0.78 + 0.22 * (cr + 1) * 0.5; C.push3(_bc.r * sh, _bc.g * sh, _bc.b * sh); }
    F.push4(sf ? Math.max(0, Math.min(255, Math.round(sf(_bv.x, _bv.y, _bv.z) * 255))) : 0, gl, 255, fl);
  };
  for (let k = 0; k < prof.length - 1; k++) {
    const p0 = prof[k], p1 = prof[k + 1];
    for (let j = 0; j < seg; j++) {
      if (p1[0] > 1e-6) { emit(p0, j); emit(p1, j); emit(p1, j + 1); }
      if (p0[0] > 1e-6) { emit(p0, j); emit(p1, j + 1); emit(p0, j + 1); }
    }
  }
};
const tapProf = (R0, R1, H, cap = true) => (cap ? [[R0, 0, 1, (R0 - R1) / H], [R1, H, 1, (R0 - R1) / H], [0, H, 0, 1]] : [[R0, 0, 1, (R0 - R1) / H], [R1, H, 1, (R0 - R1) / H]]);
function tplsR() { // R2 templates: 7-sided posts, a jittered icosphere for rocks (flat facets, base at y = 0)
  tpls();
  if (TPL.rockR) return TPL;
  TPL.cyl7 = tplFrom(new THREE.CylinderGeometry(1, 1, 1, 7, 1).translate(0, 0.5, 0));
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position; // (already non-indexed)
  const hh = (x, y, z) => { const v = Math.sin(Math.round(x * 50) * 12.9898 + Math.round(y * 50) * 78.233 + Math.round(z * 50) * 37.719) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.8 + 0.3 * hh(x, y, z); p.setXYZ(i, x * k, y < -0.2 ? -0.2 + (y + 0.2) * 0.3 : y * k * 0.85, z * k); }
  g.computeVertexNormals(); g.translate(0, 0.28, 0);
  TPL.rockR = tplFrom(g);
  { // style4 X2: SMOOTH boulder lump (indexed icosphere, low-frequency lumps, shared vertices = smooth normals; flat base), used by boulders / canyon rubble. The pebbles keep the cheap faceted rockR.
    const smoothRock = (detail) => { const g2 = new THREE.IcosahedronGeometry(1, detail); g2.deleteAttribute('uv'); g2.deleteAttribute('normal');
    const m2 = mergeVertices(g2, 1e-4), p2 = m2.attributes.position;
    for (let i = 0; i < p2.count; i++) { const x = p2.getX(i), y = p2.getY(i), z = p2.getZ(i), k = 0.9 + 0.12 * Math.sin(x * 3.3 + y * 1.9 + 0.7) + 0.09 * Math.sin(z * 4.1 - y * 2.3 + 2.1) + 0.05 * Math.sin(x * 7.1 + z * 5.3); p2.setXYZ(i, x * k, y < -0.2 ? -0.2 + (y + 0.2) * 0.3 : y * k * 0.85, z * k); }
    m2.computeVertexNormals(); m2.translate(0, 0.28, 0); return tplFrom(m2); };
    TPL.rockB = smoothRock(2); TPL.rockC = smoothRock(1); // 180 / 80 triangles
  }
  return TPL;
}
// ---- foliage cards (separate alpha-cut mesh per tile). A card is a quad with atlas cell UVs, a baked tint (dark base, light top) and a radial soft normal.
class Leaf {
  constructor() { this.cards = []; }
  // base centre (x, y, z), facing yaw, pitch (lean outward), size w x h, cell [u0, v0, u1, v1], tint, sway weight 0..1, priority 0..1 (lowest kept in Ultra-Fast), cluster centre (kx, ky, kz) for the normal
  card(x, y, z, yaw, pitch, w, h, cell, col, sw, pr, kx, ky, kz, near = false) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    const rx = cy * w / 2, rz = -sy * w / 2, ux = sy * sp * h, uy = cp * h, uz = cy * sp * h;
    let nx = x + ux * 0.5 - kx, ny = y + uy * 0.5 - ky + 0.15, nz = z + uz * 0.5 - kz; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny = ny / nl * 0.8 + 0.35; nz /= nl;
    this.cards.push({ p: [x - rx, y, z - rz, x + rx, y, z + rz, x + rx + ux, y + uy, z + rz + uz, x - rx + ux, y + uy, z - rz + uz], n: [nx, ny, nz], cell, col, sw, pr, near });
  }
  quad(p, n, cell, col, sw, pr) { this.cards.push({ p, n, cell, col, sw, pr }); }
  build() {
    const cs = this.cards; if (!cs.length) return null;
    cs.sort((a, b) => (a.near ? 2 : 0) + a.pr - ((b.near ? 2 : 0) + b.pr)); // style5 Y1: ground-tuft cards (near) sort last, so Ultra-Fast (the first half of the BASE cards) never draws them
    { // style7 W1 (review #1, cheap grass tufts in every tier): order = the first half of the base cards, then every 3rd ground tuft, then the rest; Ultra-Fast draws the first two groups (a third of the tufts, which only grow within ~16-30 m of the camera), Balanced / High draw everything
      const nb = cs.filter((k) => !k.near), nr = cs.filter((k) => k.near), nh = Math.ceil(nb.length * 0.5), tA = nr.filter((k, i) => i % 3 === 0), tB = nr.filter((k, i) => i % 3 !== 0);
      cs.length = 0; for (const k of nb.slice(0, nh)) cs.push(k); for (const k of tA) cs.push(k); for (const k of nb.slice(nh)) cs.push(k); for (const k of tB) cs.push(k); this._liteN = nh + tA.length;
    }
    const N = cs.length, pos = new Float32Array(N * 12), nor = new Float32Array(N * 12), uv = new Float32Array(N * 8), col = new Float32Array(N * 12), fx = new Uint8Array(N * 16), idx = new Uint32Array(N * 6), c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const k = cs[i]; c.set(k.col);
      const [u0, v0, u1, v1] = k.cell, us = [u0, u1, u1, u0], vs = [v0, v0, v1, v1], sh = [0.76, 0.76, 1.1, 1.1], sw = [0.12, 0.12, 1, 1];
      for (let v = 0; v < 4; v++) {
        const o = i * 4 + v; pos.set([k.p[v * 3], k.p[v * 3 + 1], k.p[v * 3 + 2]], o * 3); nor.set(k.n, o * 3); uv[o * 2] = us[v]; uv[o * 2 + 1] = vs[v];
        col.set([c.r * sh[v], c.g * sh[v], c.b * sh[v]], o * 3); fx.set([Math.round(k.sw * sw[v] * 255), k.near ? 255 : 0, 255, Math.round(k.sw * sw[v] * 70)], o * 4);
      }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aFx', new THREE.BufferAttribute(fx, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    let nBase = 0; for (let i = 0; i < N; i++) if (!cs[i].near) nBase++;
    g.userData.liteIdx = Math.max(6, (this._liteN === undefined ? Math.ceil(nBase * 0.5) : this._liteN) * 6); // Ultra-Fast draws the first (highest priority) half of the base cards (+ a third of the ground tufts, style7 W1)
    g.computeBoundingSphere();
    return g;
  }
}
const FC = FOLIAGE_CELLS;
// a rosette / bush of cards around (x, z): n cards at the given radius, leaning outward by `lean` (rad), size w x h
function bush(L, x, y, z, n, rad, w, h, cell, col, r, lean, sw = 0.5, prBase = 0) {
  const ky = y + h * 0.35;
  for (let i = 0; i < n; i++) {
    const a = (i + r() * 0.8) / n * Math.PI * 2, rr = rad * (0.4 + r() * 0.6), yaw = a + (r() - 0.5) * 0.6;
    L.card(x + Math.sin(a) * rr, y + r() * 0.08, z + Math.cos(a) * rr, yaw, lean * (0.6 + r() * 0.7), w * (0.75 + r() * 0.5), h * (0.75 + r() * 0.5), cell, col, sw, prBase + (i % 2) * 0.4 + r() * 0.2, x, ky, z);
  }
}

// the tile underside: a rounded keel of layered red sandstone (indexed, smooth normals): the top ring is the exact tile square, deeper rings round off
function makeSlabGeo() {
  const rings = [[0, 12, 40], [-1.2, 11.85, 16], [-3.2, 11.2, 8], [-5.8, 9.8, 4.5], [-8.8, 6.6, 3], [-11.4, 3.0, 2.2], [-12.8, 0.0, 2]];
  const cols = [0xd8a572, 0xc98d5c, 0xb97a50, 0xa86544, 0x965538, 0x84472f, 0x6e3a28];
  const SEG = 32, p = [], c = [], idx = [], col = new THREE.Color();
  const sq = (a, n) => Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 2 / n);
  const sz = (a, n) => Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 2 / n);
  for (let i = 0; i < rings.length; i++) {
    const [y, h, n] = rings[i];
    for (let j = 0; j <= SEG; j++) { const a = j / SEG * Math.PI * 2; p.push(sq(a, n) * h, y, sz(a, n) * h); col.set(cols[i]).multiplyScalar(0.92 + 0.14 * Math.sin(j * 2.3 + i)); c.push(col.r, col.g, col.b); }
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < SEG; j++) { const a = i * (SEG + 1) + j, b = a + 1, d = a + SEG + 1, e = d + 1; idx.push(a, b, d, b, e, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const fx = new Uint8Array(p.length / 3 * 4); for (let i = 0; i < p.length / 3; i++) { fx[i * 4 + 1] = MID.rock; fx[i * 4 + 2] = 255; }
  g.setAttribute('aFx', new THREE.BufferAttribute(fx, 4, true));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function arenaShared() {
  if (AR.ready) return AR;
  tplsR();
  AR.ready = true;
  AR.groundGeo = new THREE.PlaneGeometry(TILE, TILE).rotateX(-Math.PI / 2);
  AR.slabGeo = makeSlabGeo();
  const mkSet = (lite) => {
    const decal = worldMat('content', { lite: true, noSway: true, alphaFx: true }); decal.polygonOffset = true; decal.polygonOffsetFactor = 0; decal.polygonOffsetUnits = -4; /* style5 Y1: the slope-scaled factor (-3) pulled the decal toward the camera by tens of cm at grazing eye-level views, so a rust-dirt decal was painted OVER the foot of cacti / rocks with a scalloped edge (review #9 "orange scalloped foot"); the decals sit 2.6 cm above the ground, so a constant unit offset is enough */ // style4 X2: flat painted ground marks use the cheap Lambert program in every tier (about half the fragment cost of the PBR one)
    const slab = worldMat('content', { lite, noSway: true });
    const glass = lite ? new THREE.MeshLambertMaterial({ color: 0xbfd8e8, transparent: true, opacity: 0.22, depthWrite: false }) : new THREE.MeshStandardMaterial({ color: 0xb4d4e8, transparent: true, opacity: 0.3, roughness: 0.06, metalness: 0.4, depthWrite: false });
    // perf-bisect (style5): `content` is the PLAIN program; `contentF` = the same material with the 'occ' camera fade, used only by a tile whose trees may touch the fade volume (world.camFadeGate). The fade compiled into the big tile
    // content program cost ~2 ms of Ultra-Fast GPU time per frame everywhere (probe: house 16.0 -> 14.1 ms, street 16.6 -> 14.8 ms when it is gone) and pushed the iGPU over the 16.7 ms vsync edge (25 fps instead of 59).
    return { content: worldMat('content', { lite, contact: true }), contentF: TOY3.withCamFade(worldMat('content', { lite, contact: true }), 'occ'), slab, edge: slab, decal, ground: worldMat('ground', { lite }), leaf: TOY3.withCamFade(worldLeafMat(lite), 'occ'), glass }; // style5 Y3: foliage + tile props dither out when they sit between the lens and the hero / around the lens
  };
  AR.M = (lite) => (lite ? (AR.mL || (AR.mL = mkSet(true))) : (AR.mS || (AR.mS = mkSet(false))));
  AR.aoMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4 }); // style5 Y1: constant offset only (the slope-scaled -2 drew contact AO up the foot of cacti / rocks at grazing angles)
  AR.glowMat = addSwayBasic(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })); AR.glowMat.color.setScalar(1.8); // HDR glow (lanterns, bulbs, the plaza inlays) blooms a little
  AR.edgeWarn = new THREE.MeshBasicMaterial({ color: 0xff7a3a, toneMapped: false });
  AR.flashMat = new THREE.MeshBasicMaterial({ color: 0xff8a5a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  AR.billGeo = new THREE.PlaneGeometry(5.6, 2.6);
  AR.unitBox = new THREE.BoxGeometry(1, 1, 1);
  AR.hidden = new THREE.MeshBasicMaterial({ visible: false });
  return AR;
}

// ---------------- content builders (all coordinates are tile-local: world minus tile centre)
// which wall (+1 = +z, -1 = -z) carries the door: the lintel box (y0 >= 2.2, below the roof) else doorN
function houseDoorSide(h, T) {
  let doorZ = h.doorN ? -1 : 1;
  for (const s of (T.solids || [])) if (s[6] === h.id && s[1] >= 2.2 && s[1] < h.h - 0.05) doorZ = ((s[2] + s[5]) / 2 > h.z) ? 1 : -1;
  return doorZ;
}
// ---- style5 Y1 (review #4): painted wall wear. All of it is DECALS in the tile's existing decal mesh (vertex alpha, flat colours, no new draw call) plus one small merged prop per long wall.
function decWTri(D, p, q, r, n, col, ap, aq, ar) { // a decal triangle in a wall plane (outward normal n), wound to face outwards
  const ax = q[0] - p[0], ay = q[1] - p[1], az = q[2] - p[2], bx = r[0] - p[0], by = r[1] - p[1], bz = r[2] - p[2];
  if ((ay * bz - az * by) * n[0] + (az * bx - ax * bz) * n[1] + (ax * by - ay * bx) * n[2] < 0) { const t = q; q = r; r = t; const u = aq; aq = ar; ar = u; }
  const vs = [p, q, r], as = [ap, aq, ar];
  for (let i = 0; i < 3; i++) { D.p.push3(vs[i][0], vs[i][1], vs[i][2]); D.n.push3(n[0], n[1], n[2]); D.c.push3(col.r, col.g, col.b); D.f.push4(0, MID.flat, 255, Math.round(Math.max(0, Math.min(1, as[i])) * 255)); }
}
// wall-plane point: u along the face, y up; the face plane is x / z = fc (aX: the wall runs along x, so z = fc)
const wallPt = (aX, fc, u, y) => (aX ? [u, y, fc] : [fc, y, u]);
function wallBand(D, aX, out, fc, u0, u1, yb, col, aMax, seed) { // the foot weathering band: a splash along the foot, strongest at the plinth, a wavy top edge about 0.9-1.2 m up, faded at both ends
  const n = aX ? [0, 0, out] : [out, 0, 0], N = Math.max(2, Math.round((u1 - u0) / 0.45)), RW = [[0, 1], [0.35, 0.72], [0.7, 0.3], [1, 0]];
  for (let j = 0; j < N; j++) {
    const ua = u0 + (u1 - u0) * j / N, ub = u0 + (u1 - u0) * (j + 1) / N;
    const ht = (u) => 0.95 + 0.26 * Math.sin(u * 2.1 + seed) + 0.1 * Math.sin(u * 5.3 + seed * 2), ek = (u) => Math.max(0, Math.min(1, (u - u0) / 0.3, (u1 - u) / 0.3));
    for (let k = 0; k < 3; k++) {
      const pa0 = [ua, yb + ht(ua) * RW[k][0], aMax * RW[k][1] * ek(ua)], pa1 = [ua, yb + ht(ua) * RW[k + 1][0], aMax * RW[k + 1][1] * ek(ua)], pb0 = [ub, yb + ht(ub) * RW[k][0], aMax * RW[k][1] * ek(ub)], pb1 = [ub, yb + ht(ub) * RW[k + 1][0], aMax * RW[k + 1][1] * ek(ub)];
      decWTri(D, wallPt(aX, fc, pa0[0], pa0[1]), wallPt(aX, fc, pa1[0], pa1[1]), wallPt(aX, fc, pb1[0], pb1[1]), n, col, pa0[2], pa1[2], pb1[2]);
      decWTri(D, wallPt(aX, fc, pa0[0], pa0[1]), wallPt(aX, fc, pb1[0], pb1[1]), wallPt(aX, fc, pb0[0], pb0[1]), n, col, pa0[2], pb1[2], pb0[2]);
    }
  }
}
function wallBlot(D, aX, out, fc, uc, yc, rad, sq, rot, col, aC, r) { // a soft hand-painted stucco blotch: irregular 12-gon, full alpha inside 45 % of the radius, fading to 0 at the rim
  const n = aX ? [0, 0, out] : [out, 0, 0], ph1 = r() * 6.28, ph2 = r() * 6.28, cr = Math.cos(rot), sr = Math.sin(rot), NS = 12;
  const pt = (k, f) => { const a = k / NS * Math.PI * 2, rr = rad * f * (1 + 0.16 * Math.sin(k * 2.1 + ph1) + 0.1 * Math.sin(k * 3.7 + ph2)), px = Math.cos(a) * rr, py = Math.sin(a) * rr * sq; return wallPt(aX, fc, uc + px * cr - py * sr, yc + px * sr + py * cr); };
  const c0 = wallPt(aX, fc, uc, yc);
  for (let k = 0; k < NS; k++) { const i0 = pt(k, 0.45), i1 = pt(k + 1, 0.45), o0 = pt(k, 1), o1 = pt(k + 1, 1); decWTri(D, c0, i0, i1, n, col, aC, aC, aC); decWTri(D, i0, o0, o1, n, col, aC, 0, 0); decWTri(D, i0, o1, i1, n, col, aC, 0, aC); }
}
// style8 V1 (review #6, grey blotches read as blur): the soft 12-gon blotches are replaced by CRISP wall wear: wallPatch = a hard-edged plaster repair (a slightly rotated, irregular quad with a thin darker rim and a dark lower lip, flat alpha
// to the edge) and wallStreak = a narrow rain streak running down from the roofline (full alpha at the top, sides hard, the length fades). Same signature as wallBlot (rad = half size, sq = aspect, rot = small tilt), own rng (no change to the other layouts).
function wallPatch(D, aX, out, fc, uc, yc, rad, sq, rot, col, aC) {
  const n = aX ? [0, 0, out] : [out, 0, 0], q = rngFrom((Math.round(uc * 100) * 7919 + Math.round(yc * 100) * 104729 + 71) >>> 0), hw = rad * 0.8 * (0.8 + 0.5 * sq), hh = rad * 0.6 * (0.7 + 0.5 * sq), tilt = (q() - 0.5) * 0.1 + (rot - 1.5) * 0.02;
  const cr = Math.cos(tilt), sr = Math.sin(tilt), base = [[-1, -1], [-0.3, -1.02], [0.45, -0.98], [1, -1], [1.02, -0.2], [0.98, 0.5], [1, 1], [0.2, 1.03], [-0.5, 0.97], [-1, 1], [-1.03, 0.3], [-0.98, -0.45]];
  const jit = base.map(([x, y]) => [x * hw * (1 + (q() - 0.5) * 0.16), y * hh * (1 + (q() - 0.5) * 0.2)]);
  const at = (p, k) => { const x = p[0] * k, y = p[1] * k; return wallPt(aX, fc, uc + x * cr - y * sr, yc + x * sr + y * cr); };
  const rim = decCol(mixHex(col.getHex(), 0x2e241c, 0.45)), c0 = wallPt(aX, fc, uc, yc);
  for (let k = 0; k < jit.length; k++) { const p0 = at(jit[k], 1.06), p1 = at(jit[(k + 1) % jit.length], 1.06); decWTri(D, c0, p0, p1, n, rim, aC * 0.7, aC * 0.7, aC * 0.7); } // thin darker rim (the same shape 6 % wider, drawn first)
  for (let k = 0; k < jit.length; k++) { const p0 = at(jit[k], 1), p1 = at(jit[(k + 1) % jit.length], 1); decWTri(D, c0, p0, p1, n, col, aC, aC, aC); } // the hard-edged patch
  { const lip = decCol(mixHex(col.getHex(), 0x2e241c, 0.6)), yb = yc - hh * 1.0; // dark lower lip = the patch is a few mm proud
    const a0 = wallPt(aX, fc, uc - hw * 0.97, yb - 0.004), a1 = wallPt(aX, fc, uc + hw * 0.97, yb - 0.004), b0 = wallPt(aX, fc, uc - hw * 0.97, yb + 0.03), b1 = wallPt(aX, fc, uc + hw * 0.97, yb + 0.03);
    decWTri(D, a0, a1, b1, n, lip, aC * 0.75, aC * 0.75, aC * 0.75); decWTri(D, a0, b1, b0, n, lip, aC * 0.75, aC * 0.75, aC * 0.75); }
}
function wallStreak(D, aX, out, fc, uc, yTop, len, wd, col, aMax, r) {
  const n = aX ? [0, 0, out] : [out, 0, 0], N = 6, ph = r() * 6.28, sw = (r() - 0.5) * 0.12, pt = (j) => { const t = j / N, w = wd * (1 - 0.45 * t) * (1 + 0.18 * Math.sin(j * 1.9 + ph)); return [uc + sw * t + 0.02 * Math.sin(j * 2.3 + ph), yTop - len * t, w, aMax * (j === 0 ? 0.55 : 1 - Math.pow(t, 1.4))]; };
  for (let j = 0; j < N; j++) {
    const p = pt(j), q = pt(j + 1), a0 = wallPt(aX, fc, p[0] - p[2], p[1]), a1 = wallPt(aX, fc, p[0] + p[2], p[1]), b0 = wallPt(aX, fc, q[0] - q[2], q[1]), b1 = wallPt(aX, fc, q[0] + q[2], q[1]);
    decWTri(D, a0, a1, b1, n, col, p[3], p[3], q[3]); decWTri(D, a0, b1, b0, n, col, p[3], q[3], q[3]);
  }
}
// style7 W1 (code review: wall props without colliders): the benches / crates / barrels / pots stood 0.3-0.6 m proud of the wall with NO collision box, so a player walked through them. They are FLAT WALL DECOR now:
// everything is at most 0.14 m proud of the face (a sign, a wagon wheel, a window box, a hanging banner), well inside the step-up / push-out tolerance, merged into the tile content. local +z = away from the wall (z = 0 is the wall face), local x along it.
function wallProp(B, kind, r) {
  const WD = [0xa8814f, 0x9a7444, 0xb89460], wood = WD[(r() * 3) | 0], dk = 0x4e3320;
  if (kind === 0) { // a shop sign hanging on two iron arms
    B.mid = MID.wood; B.rl(0, 1.5, 0.07, 1.34, 0.56, 0.05, wood, 0.02); B.rl(0, 1.54, 0.115, 1.14, 0.46, 0.02, mixHex(wood, 0xf2e2bc, 0.45), 0.012);
    for (const sx of [-1, 1]) B.rl(sx * 0.58, 2.06, 0.05, 0.035, 0.18, 0.05, 0x2a2826, 0.008);
    B.rl(0, 2.2, 0.05, 1.3, 0.04, 0.06, 0x2a2826, 0.01);
    B.mid = MID.flat; B.l(TPL.sphH, -0.3, 1.78, 0.14, 0.13, 0.13, 0.025, [0xd9a63a, 0xc8613a, 0x5a8a8a][(r() * 3) | 0]); B.rl(0.18, 1.7, 0.135, 0.5, 0.06, 0.012, dk, 0.004); B.rl(0.1, 1.84, 0.135, 0.34, 0.06, 0.012, dk, 0.004);
  } else if (kind === 1) { // a wagon wheel hung on the wall
    B.mid = MID.wood; B.l(TPL.cyl7, 0, 1.2, 0.07, 0.54, 0.07, 0.54, dk, 0, Math.PI / 2, 0); B.l(TPL.cyl7, 0, 1.2, 0.095, 0.42, 0.05, 0.42, mixHex(wood, 0x2a1c12, 0.55), 0, Math.PI / 2, 0);
    for (let k = 0; k < 4; k++) B.rl(0, 1.2 - 0.0, 0.12, 0.05, 0.84, 0.03, wood, 0.01, 0, 0, k * Math.PI / 4 + 0.2);
    B.l(TPL.cyl7, 0, 1.2, 0.1, 0.12, 0.05, 0.12, 0x6a6a68, 0, Math.PI / 2, 0);
  } else if (kind === 2) { // a window box full of flowers under a sill-high shelf
    B.mid = MID.wood; B.rl(0, 0.92, 0.07, 1.4, 0.24, 0.12, wood, 0.025); B.rl(0, 0.88, 0.045, 1.52, 0.05, 0.1, dk, 0.012);
    B.mid = MID.flat;
    for (let i = 0; i < 7; i++) { const x = -0.58 + i * 0.193 + (r() - 0.5) * 0.05; B.l(TPL.sphH, x, 1.14, 0.1, 0.1, 0.09, 0.09, [0x5b8a3c, 0x6fae4c, 0x4f8a3c][i % 3]); B.l(TPL.sphT, x + (r() - 0.5) * 0.06, 1.25 + r() * 0.07, 0.13, 0.05, 0.05, 0.05, [0xff8fb0, 0xffd84a, 0xfff6e6, 0xc4a8ff, 0xff9a6a][(r() * 5) | 0]); }
  } else { // a hanging banner on a pole
    const c = [[0xc8412f, 0xf2e2bc], [0x3f7f8a, 0xf2e2bc], [0xd8a030, 0x5a3c22], [0x5a7a4a, 0xf2e2bc]][(r() * 4) | 0];
    B.mid = MID.wood; B.rl(0, 2.1, 0.06, 1.0, 0.045, 0.045, dk, 0.012);
    B.mid = MID.cloth; B.rl(0, 1.02, 0.075, 0.72, 1.1, 0.025, c[0], 0.01); B.rl(0, 1.22, 0.092, 0.5, 0.1, 0.012, c[1], 0.004); B.rl(0, 1.06, 0.092, 0.5, 0.1, 0.012, c[1], 0.004);
    B.l(TPL.sphT, 0, 1.72, 0.095, 0.2, 0.2, 0.02, c[1]);
  }
}
// adobe / plaster house: textured walls with a darker base course, timber vigas under the roofline, flat terracotta roof (or a planked deck) with parapets + clay coping, timber door
// frame with an open leaf, a tiled lean-to canopy on corbels, framed windows with glass, open shutters. Collision solids are exactly the server's boxes.
function bakeHouse(B, G, W, h, T, cx, cz, D) {
  const lx = h.x - cx, lz = h.z - cz, w = h.w, d = h.d, H = h.h, hs = hashStr(h.id);
  const tone = houseTone(h.color || '#f1ead9', hs), foot = mixHex(tone, 0x8a6a4a, 0.26), trim = houseAccent(hs, tone), roofC = ROOFC[(hs >> 4) % ROOFC.length], woodC = 0x8a6038, woodDk = 0x4e3320;
  const wallC = () => tone; // style4 X1: FLAT tone. The bake interpolates a colour function linearly over a whole box face (vertices only at the bevels), so the old foot gradient / tan top band / red parapet coping smeared across 0.5-3 m (the dirty walls + the red roof-cap smear); bands are separate boxes now
  const cream = mixHex(tone, 0xfff6e4, 0.62), plinthC = mixHex(tone, 0x76624f, 0.36), rimC = mixHex(tone, roofC, 0.5);
  B.frame(0, 0, 0);
  // style7 W1 (review #6, the "stepped teal house"): the server gives every stair step box the house id, so each step was baked as a house WALL (the 3 lower steps matched the window test = frames, shutters, glass and sill lines floating on the stairs; the top step got plinth / quoins / panel frames). The steps are drawn by bakeStairs: skip them here.
  const stepBoxes = [];
  for (const st of (T.stairs || [])) if (st.house === h.id) { const dr = (st.dir | 0) & 3, sux = [1, 0, -1, 0][dr], suz = [0, 1, 0, -1][dr]; for (let i = 0; i < (st.n || 4); i++) stepBoxes.push([st.x + sux * i * (st.run || 0.9), st.z + suz * i * (st.run || 0.9)]); }
  const isStep = (s) => stepBoxes.some(q => Math.abs((s[0] + s[3]) / 2 - q[0]) < 0.08 && Math.abs((s[2] + s[5]) / 2 - q[1]) < 0.08);
  const mine = (T.solids || []).filter(s => s[6] === h.id && !isStep(s));
  const slabs = [], paras = [], walls = [];
  for (const s of mine) {
    if (s[1] >= H - 0.02 && s[4] <= H + 0.34) slabs.push(s);
    else if (s[1] >= H + 0.28) paras.push(s);
    else walls.push(s);
  }
  const doorZ = houseDoorSide(h, T);
  const wallFrame = (px, pz, nx, nz) => B.frame(px, pz, Math.atan2(nx, nz)); // local +z = outward normal of that wall, local x runs along it
  const doors = [], windows = [];
  B.mid = MID.plaster;
  for (const s of walls) {
    const alongX = (s[3] - s[0]) >= (s[5] - s[2]);
    const full = s[1] <= 0.01 && s[4] >= H - 0.01, partial = !full;
    const ex = partial ? 0.04 : 0;
    let x0 = s[0] - cx, x1 = s[3] - cx, z0 = s[2] - cz, z1 = s[5] - cz;
    if (alongX) { x0 -= ex; x1 += ex; } else { z0 -= ex; z1 += ex; }
    { // style5 Y1 (review #4): neighbouring faces differ by a few percent (lighter / darker plaster per face; the same face keeps one tone, so window sills never show a seam)
      const wc = alongX ? (s[2] + s[5]) / 2 - cz : (s[0] + s[3]) / 2 - cx, fo = wc < (alongX ? lz : lx) ? -1 : 1, vk = ((hs >>> ((alongX ? 0 : 2) * 4 + (fo < 0 ? 0 : 4))) & 15) / 15 - 0.5, wt = mixHex(tone, vk > 0 ? 0xfff2dc : 0xa89c88, Math.abs(vk) * 0.1);
      B.rl((x0 + x1) / 2, s[1], (z0 + z1) / 2, x1 - x0, s[4] - s[1], z1 - z0, () => wt, 0.05);
    }
    if (s[1] >= 2.2 && s[4] >= H - 0.01) doors.push({ alongX, c: alongX ? (s[0] + s[3]) / 2 - cx : (s[2] + s[5]) / 2 - cz, len: (alongX ? s[3] - s[0] : s[5] - s[2]), w: alongX ? (s[2] + s[5]) / 2 - cz : (s[0] + s[3]) / 2 - cx });
    else if (s[1] <= 0.01 && s[4] < H - 0.01 && s[4] > 0.5) windows.push({ alongX, c: alongX ? (s[0] + s[3]) / 2 - cx : (s[2] + s[5]) / 2 - cz, len: alongX ? s[3] - s[0] : s[5] - s[2], w: alongX ? (s[2] + s[5]) / 2 - cz : (s[0] + s[3]) / 2 - cx, top: s[4] });
  }
  if (!walls.length) B.rl(lx, 0, lz, w, H, d, wallC, 0.08);
  B.frame(0, 0, 0);
  // style4 X1 (review #1): the street-level walls were blank flat slabs. A stone plinth course with a lighter lip, four cream corner quoins and painted panel lines on the long blank faces;
  // window / door surrounds are added below. Everything is merged into the tile's content mesh (no new draw call); the plinth stays 0.08 m proud, so collision (the server boxes) is untouched.
  if (walls.length) {
    const wx0 = lx - w / 2, wx1 = lx + w / 2, wz0 = lz - d / 2, wz1 = lz + d / 2, PH = 0.36, PT = 0.1, plipC = mixHex(plinthC, 0xfff0d8, 0.4), lineC = mixHex(tone, 0xfff6e4, 0.74); // style5 Y1: stronger cream frame lines (was 0.5)
    B.mid = MID.stone;
    for (const alongX of [true, false]) for (const out of [-1, 1]) {
      const face = alongX ? (out < 0 ? wz0 : wz1) : (out < 0 ? wx0 : wx1);
      let spans = alongX ? [[wx0 - PT + 0.02, wx1 + PT - 0.02]] : [[wz0 + 0.02, wz1 - 0.02]];
      for (const dr of doors) if (dr.alongX === alongX && Math.abs(dr.w - (face - out * 0.15)) < 0.5) {
        const g0 = dr.c - dr.len / 2, g1 = dr.c + dr.len / 2, nx = [];
        for (const [a, b] of spans) { if (g1 <= a || g0 >= b) nx.push([a, b]); else { if (g0 - a > 0.1) nx.push([a, g0]); if (b - g1 > 0.1) nx.push([g1, b]); } }
        spans = nx;
      }
      for (const [a, b] of spans) {
        const mid = (a + b) / 2, len = b - a, pz = face + out * (PT / 2 - 0.02);
        if (alongX) { B.rl(mid, 0.06, pz, len, PH, PT, plinthC, 0.03); B.rl(mid, 0.06 + PH - 0.02, face + out * (PT / 2 - 0.005), len + 0.02, 0.07, PT + 0.03, plipC, 0.025); }
        else { B.rl(pz, 0.06, mid, PT, PH, len, plinthC, 0.03); B.rl(face + out * (PT / 2 - 0.005), 0.06 + PH - 0.02, mid, PT + 0.03, 0.07, len + 0.02, plipC, 0.025); }
      }
    }
    B.mid = MID.plaster; const Q = 0.34;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.rl(lx + sx * (w / 2 - Q / 2 + 0.05), 0.42, lz + sz * (d / 2 - Q / 2 + 0.05), Q, H - 0.42, Q, (y) => mixHex(cream, tone, 0.12 * sstep(H - 0.5, H - 0.1, y)), 0.045);
    for (const s of walls) { // painted panel frames on the long full-height faces (4 thin boxes each, nothing like noise: crisp hand-painted lines)
      if (!(s[1] <= 0.01 && s[4] >= H - 0.01)) continue;
      const aX = (s[3] - s[0]) >= (s[5] - s[2]), wc = aX ? (s[2] + s[5]) / 2 - cz : (s[0] + s[3]) / 2 - cx, out = wc < (aX ? lz : lx) ? -1 : 1;
      const p0 = aX ? s[0] - cx : s[2] - cz, p1 = aX ? s[3] - cx : s[5] - cz, b0 = aX ? wx0 : wz0, b1 = aX ? wx1 : wz1;
      const endM = (e) => (Math.abs(e - b0) < 0.45 || Math.abs(e - b1) < 0.45 ? 0.62 : doors.some(dr => dr.alongX === aX && (Math.abs(e - (dr.c - dr.len / 2)) < 0.1 || Math.abs(e - (dr.c + dr.len / 2)) < 0.1)) ? 1.5 : 1.2);
      const a = p0 + endM(p0), b = p1 - endM(p1);
      if (b - a < 1.2) { // style7 W1 (review #5, fast-08): a short full-height piece (the side walls beside the window hole, a corner stub) got no panel frame AND no weathering = a flat slab filling the screen; it gets the foot band + one blotch
        if (D && p1 - p0 > 0.8) {
          const rs = rngFrom((hs ^ (aX ? 0x1357 : 0x2468) ^ (out > 0 ? 0x77 : 0x11) ^ Math.round((p0 + 50) * 10) ^ 0x5151) >>> 0), fs2 = (aX ? (out < 0 ? wz0 : wz1) : (out < 0 ? wx0 : wx1)) + out * 0.01;
          wallBand(D, aX, out, fs2, p0 + 0.12, p1 - 0.12, 0.47, decCol(mixHex(tone, 0x3a2c22, 0.78)), 0.8, rs() * 6.28);
          if (BAKE_LITE) wallBlot(D, aX, out, fs2, (p0 + p1) / 2 + (rs() - 0.5) * 0.3, 1.5 + rs() * 0.8, 0.38 + rs() * 0.2, 0.7 + rs() * 0.2, rs() * 3, decCol(rs() < 0.5 ? mixHex(tone, 0xfff3dc, 0.72) : mixHex(tone, 0x5a4838, 0.6)), 0.55, rs);
          else wallPatch(D, aX, out, fs2, (p0 + p1) / 2 + (rs() - 0.5) * 0.3, 1.5 + rs() * 0.8, 0.3 + rs() * 0.16, 0.7 + rs() * 0.2, rs() * 3, decCol(rs() < 0.5 ? mixHex(tone, 0xfff3dc, 0.5) : mixHex(tone, 0x5a4838, 0.34)), 0.9); // style8 V1: a crisp repair patch (was a soft blotch)
          if (!BAKE_LITE && p1 - p0 > 1.0) wallStreak(D, aX, out, fs2, (p0 + p1) / 2 + (rs() - 0.5) * 0.4, H - 0.2, 0.8 + rs() * 0.8, 0.055 + rs() * 0.04, decCol(mixHex(tone, 0x2e2620, 0.55)), 0.62, rs);
        }
        continue;
      }
      const nP = Math.max(1, Math.floor((b - a + 0.45) / 2.45)), pw = (b - a - 0.45 * (nP - 1)) / nP, face = (aX ? (out < 0 ? wz0 : wz1) : (out < 0 ? wx0 : wx1)) + out * 0.014, y0 = 0.72, y1 = 2.38, LW = 0.13, LD = 0.045; // style5 Y1: the panel frames are about twice as thick (0.07 x 0.028 -> 0.13 x 0.045)
      B.mid = MID.plaster;
      for (let k = 0; k < nP; k++) {
        const c0 = a + k * (pw + 0.45), c1 = c0 + pw, cm = (c0 + c1) / 2;
        if (aX) { B.l(TPL.box, cm, y0, face, pw, LW, LD, lineC); B.l(TPL.box, cm, y1 - LW, face, pw, LW, LD, lineC); B.l(TPL.box, c0 + LW / 2, y0, face, LW, y1 - y0, LD, lineC); B.l(TPL.box, c1 - LW / 2, y0, face, LW, y1 - y0, LD, lineC); }
        else { B.l(TPL.box, face, y0, cm, LD, LW, pw, lineC); B.l(TPL.box, face, y1 - LW, cm, LD, LW, pw, lineC); B.l(TPL.box, face, y0, c0 + LW / 2, LD, y1 - y0, LW, lineC); B.l(TPL.box, face, y0, c1 - LW / 2, LD, y1 - y0, LW, lineC); }
      }
      if (D) { // style5 Y1 (review #4): foot weathering band + soft stucco blotches (decals) and one small prop per long wall (merged into the content mesh)
        const rr = rngFrom((hs ^ (aX ? 0x1357 : 0x2468) ^ (out > 0 ? 0x77 : 0x11) ^ Math.round((p0 + 50) * 10)) >>> 0), fc = face - out * 0.004;
        wallBand(D, aX, out, fc, p0 + 0.42, p1 - 0.42, 0.47, decCol(mixHex(tone, 0x3a2c22, 0.78)), 0.8, rr() * 6.28); // style7 W1: band alpha 0.66 -> 0.8
        const nB = b - a >= 3.2 ? 3 : 2;
        for (let k = 0; k < nB; k++) {
          const light = (k + (rr() < 0.5 ? 1 : 0)) % 2 === 0, uc = a + (b - a) * (k + 0.5) / nB + (rr() - 0.5) * 0.4;
          if (BAKE_LITE) wallBlot(D, aX, out, fc, uc, 1.1 + rr() * 1.1, 0.5 + rr() * 0.4, 0.6 + rr() * 0.3, rr() * 3, decCol(light ? mixHex(tone, 0xfff3dc, 0.72) : mixHex(tone, 0x5a4838, 0.6)), light ? 0.62 : 0.52, rr);
          else wallPatch(D, aX, out, fc, uc, 1.1 + rr() * 1.1, 0.34 + rr() * 0.3, 0.6 + rr() * 0.3, rr() * 3, decCol(light ? mixHex(tone, 0xfff3dc, 0.42) : mixHex(tone, 0x5a4838, 0.3)), 0.85); // style8 V1: a crisp hard-edged repair patch (light or dark) instead of a soft grey blotch
          if (!BAKE_LITE) { const rq = rngFrom((Math.round(uc * 100) * 31337 + hs) >>> 0); for (let sI = 0; sI < 2; sI++) wallStreak(D, aX, out, fc, uc + (rq() - 0.5) * 1.8 + (sI ? 0.5 : -0.5), H - 0.2, 0.8 + rq() * 1.2, 0.055 + rq() * 0.045, decCol(mixHex(tone, 0x2e2620, 0.55)), 0.62, rq); } // rain streaks from the roofline // style7 W1: blotch alpha 0.55 / 0.45 -> 0.62 / 0.52
        }
        const hasDoor = doors.some(dr => dr.alongX === aX && Math.abs(dr.w - ((aX ? (out < 0 ? wz0 : wz1) : (out < 0 ? wx0 : wx1)) - out * 0.15)) < 0.5);
        if (!hasDoor && (aX ? w : d) >= 6 && b - a >= 2.2 && !h.noProp) {
          const uc = (a + b) / 2 + (rr() - 0.5) * Math.max(0, b - a - 2.0) * 0.6, pl = (aX ? (out < 0 ? wz0 : wz1) : (out < 0 ? wx0 : wx1)); // style7 W1: flat decor ON the wall face (z = 0 is the face), no more props standing 0.55 m out without a collider
          const gx = (aX ? uc : pl) + cx, gz = (aX ? pl : uc) + cz;
          const free = !(T.solids || []).some(q => q[6] !== h.id && gx > q[0] - 0.7 && gx < q[3] + 0.7 && gz > q[2] - 0.7 && gz < q[5] + 0.7)
            && !(T.stairs || []).some(st => Math.hypot(st.x - gx, st.z - gz) < 2.6);
          if (free) { wallFrame(aX ? uc : pl, aX ? pl : uc, aX ? 0 : out, aX ? out : 0); wallProp(B, ((hs >>> 3) + (aX ? 0 : 1) + (out > 0 ? 2 : 0)) % 4, rr); B.frame(0, 0, 0); }
        }
      }
    }
  }
  B.mid = MID.wood; B.l(TPL.box, lx, 0, lz, w - 0.6, 0.07, d - 0.6, 0xb8946a); // floor (inside)
  if (slabs.length) {
    for (const s of slabs) {
      const x0 = s[0] - cx - 0.05, z0 = s[2] - cz - 0.05, x1 = s[3] - cx + 0.05, z1 = s[5] - cz + 0.05;
      if (h.roof === 'deck') {
        B.mid = MID.plaster; B.rl((x0 + x1) / 2, s[1], (z0 + z1) / 2, x1 - x0, s[4] - s[1], z1 - z0, tone, 0.05);
        B.rl((x0 + x1) / 2, s[4] - 0.1, (z0 + z1) / 2, x1 - x0 + 0.05, 0.085, z1 - z0 + 0.05, rimC, 0.02); // thin painted rim line
        B.mid = MID.wood; const dx0 = x0 + 0.5, dx1 = x1 - 0.5, dz0 = z0 + 0.5, dz1 = z1 - 0.5;
        B.rl((dx0 + dx1) / 2, s[4] - 0.01, (dz0 + dz1) / 2, dx1 - dx0, 0.06, dz1 - dz0, 0xa9885f, 0.02);
      } else {
        B.mid = MID.plaster; B.rl((x0 + x1) / 2, s[1], (z0 + z1) / 2, x1 - x0, s[4] - s[1] - 0.02, z1 - z0, tone, 0.04); // style4 X1: flat wall + a thin painted rim line (was a 0.3 m red gradient smear)
        B.rl((x0 + x1) / 2, s[4] - 0.1, (z0 + z1) / 2, x1 - x0 + 0.05, 0.085, z1 - z0 + 0.05, rimC, 0.02);
        B.mid = MID.roof; B.rl((x0 + x1) / 2, s[4] - 0.07, (z0 + z1) / 2, x1 - x0 - 0.04, 0.07, z1 - z0 - 0.04, roofC, 0.02);
      }
    }
    B.mid = MID.plaster;
    for (const s of paras) {
      const x0 = s[0] - cx, z0 = s[2] - cz, x1 = s[3] - cx, z1 = s[5] - cz;
      B.rl((x0 + x1) / 2, s[1], (z0 + z1) / 2, x1 - x0, s[4] - s[1], z1 - z0, tone, 0.035);
      B.rl((x0 + x1) / 2, s[4] - 0.07, (z0 + z1) / 2, x1 - x0 + 0.05, 0.09, z1 - z0 + 0.05, rimC, 0.02); // coping: its own box (a gradient on the 0.5 m parapet was the red smear)
      B.edgeAO(x0, z0, x1, z1, s[1] + 0.02, lx, lz, 0.5, 0.28);
    }
  } else {
    B.mid = MID.roof; B.rl(lx, H, lz, w + 0.4, 0.3, d + 0.4, roofC, 0.05);
    B.mid = MID.plaster;
    B.rl(lx, H + 0.3, lz - d / 2 - 0.05, w + 0.4, 0.55, 0.3, tone, 0.05); B.rl(lx, H + 0.3, lz + d / 2 + 0.05, w + 0.4, 0.55, 0.3, tone, 0.05);
    B.rl(lx - w / 2 - 0.05, H + 0.3, lz, 0.3, 0.55, d - 0.2, tone, 0.05); B.rl(lx + w / 2 + 0.05, H + 0.3, lz, 0.3, 0.55, d - 0.2, tone, 0.05);
  }
  if (T.stairs === undefined && h.roof === 'deck') { // legacy stairs (only when the payload has no T.stairs at all)
    B.mid = MID.plaster;
    const bz = -doorZ, n = 7, run = 0.7, zin = lz + bz * (d / 2 + 0.2), zout = lz + bz * (d / 2 + 1.4), sx1 = lx + w / 2 - 0.4;
    for (let i = 0; i < n; i++) B.rbox(sx1 - (n - i) * run, 0, Math.min(zin, zout), sx1, (i + 1) * (H + 0.1) / n, Math.max(zin, zout), tone, 0.04);
  }
  // vigas: round timber beam ends poking out under the roofline on all four sides
  B.mid = MID.wood; B.frame(0, 0, 0);
  const vy = H - 0.3, VR = 0.065, VL = 0.46;
  for (let x = lx - w / 2 + 0.6; x <= lx + w / 2 - 0.5; x += 0.82) {
    B.l(TPL.cyl7, x, vy, lz + d / 2 - 0.16, VR, VL, VR, woodC, 0, Math.PI / 2, 0);
    B.l(TPL.cyl7, x, vy, lz - d / 2 + 0.16, VR, VL, VR, woodC, 0, -Math.PI / 2, 0);
  }
  for (let z = lz - d / 2 + 0.6; z <= lz + d / 2 - 0.5; z += 0.82) {
    B.l(TPL.cyl7, lx + w / 2 - 0.16, vy, z, VR, VL, VR, woodC, Math.PI / 2, Math.PI / 2, 0);
    B.l(TPL.cyl7, lx - w / 2 + 0.16, vy, z, VR, VL, VR, woodC, -Math.PI / 2, Math.PI / 2, 0);
  }
  // doors: timber frame, a plank leaf standing open inside the wall (the opening stays free), tiled lean-to canopy on corbels, lantern + doorstep
  const wf = (b, px, pz, nx, nz) => b.frame(px, pz, Math.atan2(nx, nz));
  for (const dr of doors) {
    const nz = doorZ, wz = dr.w;
    wf(B, dr.c, wz + nz * 0.15, 0, nz); wf(G, dr.c, wz + nz * 0.15, 0, nz);
    B.mid = MID.wood;
    for (const sx of [-1, 1]) B.rl(sx * (dr.len / 2 + 0.04), 0, 0.03, 0.14, 2.24, 0.2, woodDk, 0.025);
    B.rl(0, 2.16, 0.03, dr.len + 0.32, 0.22, 0.2, woodDk, 0.025);
    const lw = dr.len - 0.12, th = 1.2; // leaf swung ~70 deg inwards, hinged at -x
    B.rl(-dr.len / 2 + 0.06 + Math.cos(th) * lw / 2, 0.02, -0.26 - Math.sin(th) * lw / 2, lw, 2.12, 0.05, trim, 0.02, th);
    B.mid = MID.stone; B.rl(0, 0, 0.5, dr.len + 0.5, 0.1, 0.9, 0xb5a283, 0.03); // doorstep (an auto-step ledge)
    B.mid = MID.roof; B.rl(0, 2.48, 0.65, dr.len + 1.3, 0.1, 1.3, roofC, 0.03, 0, 0.2, 0); // lean-to tile canopy (front edge lower)
    B.mid = MID.wood;
    for (const sx of [-1, 1]) { B.rl(sx * (dr.len / 2 + 0.38), 2.05, 0.03, 0.1, 0.4, 0.06, woodDk, 0.02); B.rl(sx * (dr.len / 2 + 0.38), 2.42, 0.38, 0.08, 0.07, 0.7, woodC, 0.02); }
    B.mid = MID.plaster; for (const sx of [-1, 1]) B.l(TPL.box, sx * (dr.len / 2 + 0.2), 0.05, 0.012, 0.18, 2.34, 0.024, cream); B.l(TPL.box, 0, 2.38, 0.012, dr.len + 0.66, 0.15, 0.024, cream); // style4 X1: plaster surround + lintel line
    { const lxp = dr.len / 2 + 0.58, iron = 0x2d2c30; // style4 X1: a hanging cage lantern (was a bare octagon bulb on a black stub) with a soft warm glow on the wall
      B.mid = MID.metal;
      B.l(TPL.box, lxp, 1.8, 0.0, 0.09, 0.34, 0.04, iron); B.l(TPL.box, lxp, 2.12, 0.0, 0.035, 0.035, 0.32, iron);
      B.rev([[0.13, 0, 0.7, 0.7], [0, 0.12, 0, 1]], 8, lxp, 2.0, 0.3, iron); B.rev(gumProf(0.095, 0.03, 0.4, true, 2), 8, lxp, 1.97, 0.3, iron); B.rev(gumProf(0.085, 0.04, 0.5, true, 2), 8, lxp, 1.77, 0.3, iron);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.l(TPL.box, lxp + sx * 0.085, 1.8, 0.3 + sz * 0.085, 0.022, 0.18, 0.022, iron);
      G.l(TPL.sphH, lxp, 1.89, 0.3, 0.068, 0.085, 0.068, 0xffd890);
      B.halo(lxp, 1.9, 0, 0, 0, 1, 0.95, [1.0, 0.82, 0.5], 0.42);
    }
    B.mid = MID.roof; B.rev(gumProf(0.2, 0.34, 0.2, true, 3), 9, -(dr.len / 2 + 0.55), 0, 0.5, 0xb4553a); // clay pot
    B.mid = MID.flat; B.l(TPL.sphH, -(dr.len / 2 + 0.55), 0.55, 0.5, 0.2, 0.2, 0.2, 0x5b8a3c);
    B.frame(0, 0, 0); G.frame(0, 0, 0);
    B.aoRec(dr.c, wz + nz * 0.65, 2, 1.5, 0.65, 0, 0.6, 0.45, true);
    B.wl(dr.c - 1.5, wz, dr.c + 1.5, wz, 2.62, 1.7, 0, nz, 0.26);
  }
  // windows: timber frame + mullions, stone sill, open shutters; the glass pane goes into the transparent mesh
  for (const wd of windows) {
    const out = (wd.alongX ? (wd.w < lz ? -1 : 1) : (wd.w < lx ? -1 : 1));
    const fr = (b) => (wd.alongX ? b.frame(wd.c, wd.w + out * 0.15, 0 + (out < 0 ? Math.PI : 0)) : b.frame(wd.w + out * 0.15, wd.c, Math.atan2(out, 0)));
    fr(B); fr(W);
    const hl = wd.len / 2, oh = 1.0;
    B.mid = MID.stone; B.rl(0, wd.top - 0.04, 0.06, wd.len + 0.34, 0.09, 0.28, 0xc2ae8c, 0.025);
    B.mid = MID.wood;
    for (const sx of [-1, 1]) B.rl(sx * (hl + 0.03), wd.top, 0.03, 0.09, oh, 0.1, woodDk, 0.02);
    B.rl(0, wd.top + oh - 0.02, 0.03, wd.len + 0.2, 0.1, 0.12, woodDk, 0.02);
    B.rl(0, wd.top + oh * 0.5 - 0.02, -0.02, wd.len, 0.04, 0.05, woodDk, 0.012); B.rl(0, wd.top, -0.02, 0.04, oh, 0.05, woodDk, 0.012);
    for (const sx of [-1, 1]) B.rl(sx * (hl + 0.35), wd.top, 0.06, 0.52, oh, 0.05, trim, 0.02); // shutters, folded open against the wall
    B.mid = MID.plaster; B.l(TPL.box, 0, wd.top + oh + 0.08, 0.012, wd.len + 1.5, 0.16, 0.024, cream); B.l(TPL.box, 0, wd.top - 0.3, 0.012, wd.len + 0.5, 0.22, 0.024, cream); // style4 X1: plaster lintel + apron lines
    W.mid = MID.glass; W.l(TPL.box, 0, wd.top, -0.1, wd.len, oh, 0.02, 0xa8cfe6);
    B.frame(0, 0, 0); W.frame(0, 0, 0);
  }
  B.frame(0, 0, 0);
}
function bakeStairs(B, st, T, cx, cz) {
  const h = (T.houses || []).find(x => x.id === st.house);
  const tone = houseTone((h && h.color) || '#e8d8b4', h ? hashStr(h.id) : 0);
  const n = st.n || 4, run = st.run || 0.9, rise = st.rise || 0.8, w = st.w || 1.8, dir = (st.dir | 0) & 3;
  const ux = [1, 0, -1, 0][dir], uz = [0, 1, 0, -1][dir];
  B.frame(0, 0, 0); B.mid = MID.plaster;
  for (let i = 0; i < n; i++) {
    const c0x = st.x - cx + ux * i * run, c0z = st.z - cz + uz * i * run;
    const hx = ux ? run / 2 : w / 2, hz = uz ? run / 2 : w / 2, top = (i + 1) * rise;
    B.rl(c0x, 0, c0z, hx * 2, top - 0.06, hz * 2, tone, 0.05); // style4 X1: flat tone + a cream tread cap + a stone foot (the gradient smeared a brown-grey slab up the whole side face)
    B.rl(c0x, top - 0.07, c0z, hx * 2 + 0.05, 0.07, hz * 2 + 0.05, mixHex(tone, 0xfff6e4, 0.6), 0.025);
    B.mid = MID.stone; B.rl(c0x, 0.06, c0z, hx * 2 + 0.1, 0.34, hz * 2 + 0.1, mixHex(tone, 0x76624f, 0.36), 0.03); B.mid = MID.plaster;
  }
}

// canyon buttes (the server's two tall towers per canyon tile, inside the same w x d x h collision box). style2 V2: FOUR different silhouettes instead of one repeated stack of pancakes
// (type = seed mod 4, and the two towers of a tile get consecutive seeds, so they never match): 0 stepped butte (2-3 thick tiers, wide ledges, slight tilt), 1 tapered spire (smooth taper,
// painted strata only, no ledges), 2 hoodoo (narrow neck, wide overhanging cap, flared foot), 3 twin spires (a tall column, a shorter one, a stump, one base mass). Every part stays inside the box.
function bakeTower(B, G, t, cx, cz, seed, L) {
  const lx = t.x - cx, lz = t.z - cz, w = t.w, d = t.d, H = t.h, rot = t.rot || 0, r = rngFrom(seed), type = (seed >>> 0) % 4;
  B.frame(lx, lz, rot); B.mid = MID.rock;
  const band = strataC(seed, type === 1 ? 1.5 : 1.1), ledge = (yy) => mixHex(band(yy), 0xe8b890, 0.25);
  const bw = w - 0.4, bd = d - 0.4; // widest allowed body
  const col = (px, pz, sx, sy, sz, y0, rr, tilt = 0) => B.rl(px, y0, pz, sx, sy, sz, band, rr, (r() - 0.5) * 0.08, (r() - 0.5) * tilt, (r() - 0.5) * tilt);
  const spire = (px, pz, R0, hs, rTop, y0, tilt) => { // tapered surface of revolution from y0 up to y0 + hs - y0 (the top of the box is H)
    const top = H - y0, K = Math.max(7, Math.round(top / 1.1)), prof = [];
    for (let i = 0; i <= K; i++) { const u = i / K; prof.push([R0 * (1 - (1 - rTop / R0) * Math.pow(u, 1.15)) * (1 + 0.04 * Math.sin(i * 1.9 + seed)), Math.min(top, hs - y0) * u]); }
    for (let i = 0; i <= K; i++) { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(K, i + 1)], dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; prof[i].push(dy / l, -dr / l); }
    prof.push([0, prof[K][1], 0, 1]);
    B.rev(prof, 16, px, y0, pz, band, (r() - 0.5) * 6, (r() - 0.5) * tilt, (r() - 0.5) * tilt);
  };
  if (type === 0) { // stepped butte
    const nT = 2 + (r() < 0.55 ? 1 : 0); let y = 0;
    for (let i = 0; i < nT; i++) {
      const last = i === nT - 1, th = last ? H - y : H / nT * (0.8 + r() * 0.4), f = 1 - i * (0.17 + r() * 0.08), top = Math.min(H, y + th + 0.001);
      col((r() - 0.5) * 0.3, (r() - 0.5) * 0.3, bw * f - 0.3, top - y, bd * f - 0.3, y, 0.55, 0.02);
      if (!last) B.rl(0, top - 0.55, 0, bw * f + 0.1, 0.75, bd * f + 0.1, ledge, 0.3);
      y = top;
    }
  } else if (type === 1) { // tapered spire: ONE smooth surface of revolution (no ledges), the strata are only painted (vertex bands + the rock layer)
    spire(0, 0, Math.min(bw, bd) * 0.5 - 0.15, H, Math.min(bw, bd) * 0.17, 0, 0.02);
  } else if (type === 2) { // hoodoo: flared foot, narrow neck, overhanging cap
    const capH = H * 0.2, neckTop = H - capH * 0.9;
    col(0, 0, bw * 0.92, H * 0.17, bd * 0.92, 0, 0.6);
    col(0.15, 0.1, bw * 0.5, neckTop * 0.62, bd * 0.52, H * 0.12, 0.5, 0.012);
    col(-0.1, -0.05, bw * 0.44, neckTop * 0.5, bd * 0.46, H * 0.12 + neckTop * 0.55, 0.45, 0.012);
    B.rl(0, H - capH, 0, bw * 0.98, capH * 0.82, bd * 0.98, ledge, 0.9);
    B.rl(0, H - capH * 0.3, 0, bw * 0.8, capH * 0.3 + 0.001, bd * 0.8, band, 0.35);
  } else { // twin spires: a tall column, a shorter one and a stump on one low base mass (all tapered, smooth)
    const m = Math.min(bw, bd);
    col(0, 0, bw * 0.92, H * 0.12, bd * 0.92, 0, 0.6);
    spire(-m * 0.12, m * 0.06, m * 0.29, H, m * 0.1, H * 0.1, 0.015);
    spire(m * 0.3, -m * 0.08, m * 0.2, H * 0.68, m * 0.09, H * 0.1, 0.015);
    spire(m * 0.02, -m * 0.32, m * 0.15, H * 0.42, m * 0.07, H * 0.1, 0.01);
  }
  for (let i = 0; i < 5; i++) { const a2 = r() * 6.28, rr = 0.25 + r() * 0.5, sz = 0.7 + r() * 0.7; B.l(TPL.rockC, Math.cos(a2) * (w / 2 - 1.3) * rr * 1.6, 0, Math.sin(a2) * (d / 2 - 1.3) * rr * 1.6, sz, sz * 0.8, sz, band, r() * 3); } // boulder skirt
  for (let i = 0; i < 3; i++) { const a2 = r() * 6.28, rr = 0.15 + r() * 0.4; B.l(TPL.rockC, Math.cos(a2) * (w / 2 - 1.2) * rr * 1.2, H - 0.25, Math.sin(a2) * (d / 2 - 1.2) * rr * 1.2, 0.5 + r() * 0.4, 0.45, 0.5 + r() * 0.4, band, r() * 3); } // cap rubble
  { const nb = type === 1 ? 1 : 3; for (let i = 0; i < nb; i++) { const a2 = r() * 6.28, rr = r() * 0.35; bush(L, lx + Math.cos(a2) * (w / 2 - 1.6) * rr, H - 0.2, lz + Math.sin(a2) * (d / 2 - 1.6) * rr, 5, 0.3, 0.7, 0.55, FC.sage, 0xdce6bc, r, 0.5, 0.2, 0.6); } }
  B.frame(0, 0, 0);
}

// desert willow (slender curved trunks, drooping leaf clusters, pink blooms) and date palm (ringed trunk, arched fronds): collision box half 0.4*s, height 4*s = the trunk only
function bakeTree(B, L, lx, lz, s, seed, palm) {
  const r = rngFrom(seed), yaw0 = r() * 6.28;
  B.frame(lx, lz, yaw0); B.mid = MID.flat;
  B.aoRec(lx, lz, 4, 0.5 * s, 0.5 * s, 0, 2.2 * s, 0.7, true); // style5 Y1: soft round blob (was a hard 14-sided ring)
  if (palm) {
    const Hh = (3.3 + r() * 0.8) * s;
    B.swf = (x, y) => Math.pow(Math.max(0, y - Hh * 0.7) / (Hh * 0.3), 1.5) * 0.12;
    const ring = (y) => (Math.floor(y / (0.17 * s)) % 2 ? 0x8a6c48 : 0x75583a);
    B.revR(tapProf(0.2 * s, 0.14 * s, Hh, true), 10, 0, 0, 0, ring, 5, 0.05);
    B.swf = null;
    const N = 11;
    for (let i = 0; i < N; i++) { // arched fronds: a rising half and a drooping tip, each a feather card
      const a = i / N * Math.PI * 2 + r() * 0.4, lift = 0.5 + r() * 0.5, len1 = (1.2 + r() * 0.3) * s, len2 = (1.15 + r() * 0.3) * s, wd = 0.62 * s;
      const dx = Math.sin(a), dz = Math.cos(a), P0 = [lx, Hh - 0.1 * s, lz];
      const mid = [P0[0] + dx * len1 * 0.9, P0[1] + lift * len1 * 0.5, P0[2] + dz * len1 * 0.9], tip = [mid[0] + dx * len2 * 0.85, mid[1] - len2 * (0.55 + r() * 0.3), mid[2] + dz * len2 * 0.85];
      const rx = dz * wd / 2, rz = -dx * wd / 2, tint = mixHex(0xe2f2c2, 0xfffbe0, r() * 0.5); // style4 X2: near-white tint (the atlas holds the greens; the old dark tint multiplied them to near-black)
      L.quad([P0[0] - rx * 0.4, P0[1], P0[2] - rz * 0.4, P0[0] + rx * 0.4, P0[1], P0[2] + rz * 0.4, mid[0] + rx, mid[1], mid[2] + rz, mid[0] - rx, mid[1], mid[2] - rz], [dx * 0.3, 0.9, dz * 0.3], [0, 0.2, 0.25, 0.43], tint, 0.35, r() * 0.5);
      L.quad([mid[0] - rx, mid[1], mid[2] - rz, mid[0] + rx, mid[1], mid[2] + rz, tip[0] + rx * 0.2, tip[1], tip[2] + rz * 0.2, tip[0] - rx * 0.2, tip[1], tip[2] - rz * 0.2], [dx * 0.5, 0.6, dz * 0.5], [0.25, 0.2, 0.5, 0.43], tint, 0.95, 0.5 + r() * 0.5);
    }
    B.frame(lx, lz, 0); B.mid = MID.flat; for (let i = 0; i < 5; i++) { const a = i * 1.3; B.l(TPL.sphT, Math.cos(a) * 0.13 * s, Hh - 0.4 * s, Math.sin(a) * 0.13 * s, 0.07 * s, 0.09 * s, 0.07 * s, 0x6a3f22); }
  } else {
    const Hh = (2.1 + r() * 0.4) * s;
    B.swf = (x, y) => Math.pow(Math.max(0, y - Hh * 0.6) / (Hh * 0.8), 1.4) * 0.2;
    const bark = gradY(0, Hh + 1.2 * s, 0x6b5238, 0x8a7152);
    B.rev(tapProf(0.2 * s, 0.1 * s, Hh, false), 8, 0, 0, 0, bark); // main trunk
    const nb = 4 + ((r() * 2) | 0), tips = [];
    for (let i = 0; i < nb; i++) { // branches
      const a = i / nb * Math.PI * 2 + r() * 0.6, tilt = 0.5 + r() * 0.45, len = (1.0 + r() * 0.7) * s, by = Hh * (0.72 + r() * 0.25);
      B.rev(tapProf(0.075 * s, 0.03 * s, len, true), 6, 0, by, 0, bark, a, tilt, 0);
      const yw = a + B.fy;
      tips.push([lx + Math.sin(yw) * Math.sin(tilt) * len, by + Math.cos(tilt) * len, lz + Math.cos(yw) * Math.sin(tilt) * len]);
    }
    B.swf = null; B.frame(lx, lz, 0);
    const cxw = lx, czw = lz, ky = Hh + 0.9 * s;
    for (const [tx, ty, tz] of tips) {
      { // style4 X2: each branch tip carries a smooth painted leaf PUFF (a lit sphere, deep green below / lime on top) wrapped in a few BIG rounded leaf-cluster cards: a round toy crown instead of 9 spiky cards
        B.mid = MID.flat; const pr = (0.4 + r() * 0.12) * s;
        B.l(TPL.sph, tx - lx, ty + 0.3 * s, tz - lz, pr, pr * 0.88, pr, (y) => mixHex(0x58923c, 0xa6d668, sstep(ty - 0.2 * s, ty + 0.8 * s, y)), r() * 3);
        for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28 + r() * 0.7, rr = pr * (0.5 + r() * 0.5); L.card(tx + Math.sin(a) * rr, ty - 0.3 * s + r() * 0.4 * s, tz + Math.cos(a) * rr, a, -0.1 + r() * 0.5, (1.7 + r() * 0.6) * s, (1.4 + r() * 0.5) * s, FC.leaf, mixHex(0xe4f4c4, 0xfffff0, r()), 0.7, (k % 2) * 0.4 + r() * 0.2, cxw, ky, czw); }
      }
      if (r() < 0.8) { B.mid = MID.flat; for (let k = 0; k < 3; k++) B.l(TPL.sphT, tx - lx + (r() - 0.5) * 0.5 * s, ty - 0.3 * s + r() * 0.4 * s, tz - lz + (r() - 0.5) * 0.5 * s, 0.07 * s, 0.07 * s, 0.07 * s, 0xd98cb4); }
    }
  }
  B.swf = null; B.frame(0, 0, 0);
}

// saguaro (ribbed trunk + upturned arms) or prickly pear (stacked pads with fruit): collision box half 0.35*s, height 2.3*s; trunk R <= 0.3*s, arms within ~0.65*s
function bakeCactus(B, lx, lz, s, seed) {
  const r = rngFrom(seed), H = (1.7 + r() * 0.25) * s;
  B.frame(lx, lz, r() * 6.28); B.mid = MID.flat;
  B.aoRec(lx, lz, 4, 0.3 * s, 0.3 * s, 0, 1.6 * s, 0.7, true); // style5 Y1: soft round blob (was a hard-cornered disc plate)
  if (r() < 0.62) { // saguaro. style4 X2: lighter sunny greens, 10 ribs with PALE crests and deeper valleys (a lit ridge you can see), pink blooms on the arm tips
    B.swf = (x, y) => Math.pow(Math.max(0, y - H * 0.55) / (H * 0.65), 1.4) * 0.12;
    const body = gradY(0, H, 0x5f9a4c, 0x92c460), arm = gradY(0, H, 0x66a652, 0x9acb66), CR = 0xeaf4b4;
    const tr = [[0.25 * s, 0, 1, 0], [0.3 * s, 0.25 * s, 1, 0], [0.3 * s, H - 0.2 * s, 1, 0], [0.24 * s, H - 0.06 * s, 0.7, 0.7], [0.1 * s, H, 0.3, 0.95], [0, H + 0.01, 0, 1]];
    B.revR(tr, 30, 0, 0, 0, body, 10, 0.12, 0, 0, 0, CR, 0.55);
    for (const sg of [-1, 1]) {
      if (r() < 0.25) continue;
      const ay = H * (0.34 + r() * 0.22), reach = 0.5 * s, up = (0.45 + r() * 0.4) * s;
      B.revR([[0.12 * s, 0, 1, 0], [0.12 * s, reach, 1, 0], [0.09 * s, reach + 0.04 * s, 0.6, 0.8], [0, reach + 0.06 * s, 0, 1]], 18, 0, ay, 0, arm, 6, 0.12, 0, 0, sg * -Math.PI / 2, CR, 0.5);
      B.revR([[0.115 * s, 0, 1, 0], [0.115 * s, up, 1, 0], [0.09 * s, up + 0.05 * s, 0.6, 0.8], [0, up + 0.08 * s, 0, 1]], 18, sg * reach, ay - 0.1 * s, 0, arm, 6, 0.12, 0, 0, 0, CR, 0.5);
      B.l(TPL.sphT, sg * reach, ay - 0.1 * s + up + 0.085 * s, 0, 0.06 * s, 0.045 * s, 0.06 * s, 0xff9fbe); // pink bloom on the arm tip
    }
    B.l(TPL.sphT, 0.0, H + 0.02 * s, 0, 0.09 * s, 0.05 * s, 0.09 * s, 0xfff0d0); // pale crown blossom
  } else { // prickly pear. style4 X2: lighter pads with a yellow-lime lit top, red fruit
    B.swf = (x, y) => Math.pow(Math.max(0, y - H * 0.5) / (H * 0.5), 1.4) * 0.1;
    const pad = (x, y, z, sx, sy, yaw, tilt, col) => B.l(TPL.sphH, x, y, z, sx, sy, 0.055 * s, (yy) => mixHex(col, 0xd6ec8e, sstep(y - sy, y + sy, yy) * 0.42), yaw, tilt);
    const g1 = 0x66a45e, g2 = 0x78b062;
    pad(0, 0.34 * s, 0, 0.3 * s, 0.36 * s, 0, 0, g1);
    pad(0.18 * s, 0.84 * s, 0.02 * s, 0.26 * s, 0.31 * s, 0.7, 0.2, g2); pad(-0.22 * s, 0.78 * s, -0.02 * s, 0.24 * s, 0.29 * s, -0.5, -0.25, g1);
    pad(0.34 * s, 1.28 * s, 0.0, 0.22 * s, 0.26 * s, 1.0, 0.1, g2); pad(-0.1 * s, 1.34 * s, 0.05 * s, 0.22 * s, 0.27 * s, -0.2, -0.05, g1);
    pad(-0.26 * s, 1.2 * s, 0.0, 0.2 * s, 0.24 * s, -1.0, 0.15, g2);
    for (const [x, y, z] of [[0.36, 1.58, 0.0], [-0.1, 1.64, 0.05], [0.46, 1.34, 0.04], [-0.3, 1.0, 0.0]]) B.l(TPL.sphT, x * s, y * s, z * s, 0.075 * s, 0.1 * s, 0.075 * s, 0xe0486a); // fruit
  }
  B.swf = null; B.frame(0, 0, 0);
}
// boulders / rock stacks: faceted red sandstone lumps with strata; collision box half s, height 1.3*s (the drawn lumps stay inside)
function bakeBoulder(B, x, z, s) {
  const f = x * 3.1 + z; B.frame(x, z, f); B.mid = MID.rock;
  B.aoRec(x, z, 4, 0.95 * s, 0.8 * s, f + 0.4, 1.2 * s, 1.1); // style5 Y1 (review #9): a soft round contact blob under the rock, not a hard ring / plate
  // style4 X2: SMOOTH lumps (rockB: shared vertices, smooth normals) with a PAINTED look: soft strata bands (wide blends, no hard stripes), a lit warm top, a darker flank, a deep foot
  const sd = Math.abs((x * 13 + z * 7) | 0) % 11, kb = 0.5;
  const strata = (y) => { const t = y / kb + Math.sin(y * 1.7 + sd) * 0.25 + Math.sin(y * 0.43 + sd * 2) * 0.4, i = Math.floor(t), fr = t - i; return mixHex(RS[Math.abs((i * 7 + sd) | 0) % RS.length], RS[Math.abs(((i + 1) * 7 + sd) | 0) % RS.length], sstep(0.45, 1.0, fr)); };
  const paint = (top) => (y) => { const up = sstep(top * 0.3, top * 0.95, y), ft = 1 - sstep(0, top * 0.2, y); return mixHex(mixHex(strata(y), 0x7e3f30, ft * 0.4), 0xf8c690, up * 0.4); };
  B.l(TPL.rockB, 0, 0, 0, 0.98 * s, 0.9 * s, 0.9 * s, paint(1.0 * s), 0.4);
  B.l(TPL.rockC, 0.55 * s, 0, -0.46 * s, 0.46 * s, 0.4 * s, 0.42 * s, paint(0.45 * s), 1.2);
  if (s > 1.5) B.l(TPL.rockB, -0.1 * s, 0.7 * s, 0.05 * s, 0.6 * s, 0.5 * s, 0.56 * s, paint(1.5 * s), 2.1);
}
// legacy un-owned mesa solids (older payloads): stacked eroded sandstone tiers + scree
function bakeMesaBlock(B, b, cx, cz) {
  const x0 = b[0] - cx, y0 = b[1], z0 = b[2] - cz, x1 = b[3] - cx, y1 = b[4], z1 = b[5] - cz;
  const tiers = Math.max(3, Math.min(8, Math.round((y1 - y0) / 1.1))), th = (y1 - y0) / tiers, band = strataC(Math.abs((x0 * 7 + z0 * 3) | 0) % 13, 0.8);
  B.frame(0, 0, 0); B.mid = MID.rock;
  for (let i = 0; i < tiers; i++) { const ins = (i % 2) * 0.1 + (i === tiers - 1 ? 0.06 : 0); B.rbox(x0 + ins, y0 + i * th, z0 + ins, x1 - ins, y0 + (i + 1) * th + 0.001, z1 - ins, band, Math.min(0.5, th * 0.45)); }
}
// scrap pile: rusty oil drums + a weathered crate
function bakeScrap(B, x, z, s, seed) {
  const r = rngFrom(seed);
  B.frame(x, z, r() * 6.28);
  const bc = [0x8a3f2c, 0x3f5f7a, 0x6a6f4a, 0x7a4a2a];
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1, ox = Math.cos(a) * 0.52 * s, oz = Math.sin(a) * 0.52 * s, col = bc[(r() * 4) | 0];
    B.mid = MID.metal; B.rev(barrelProf(0.3 * s, 0.9 * s), 10, ox, 0, oz, (y) => mixHex(col, 0x3a2a20, sstep(0.0, 0.5 * s, 0.4 * s - y) * 0.3));
    B.rev([[0.305 * s, 0.25 * s, 1, 0], [0.305 * s, 0.29 * s, 1, 0]], 10, ox, 0, oz, 0x2a2420); B.rev([[0.305 * s, 0.6 * s, 1, 0], [0.305 * s, 0.64 * s, 1, 0]], 10, ox, 0, oz, 0x2a2420);
  }
  B.mid = MID.wood; B.rl(-0.2 * s, 0, 0.1 * s, 1.1 * s, 0.4 * s, 0.7 * s, 0x8a6a45, 0.03, 0.5);
}

// props: each one is drawn inside (or within centimetres of) EXACTLY its collision box (contract sizes, rot = 0 long axis = x); weathered wood / steel / sandstone
function bakeProp(B, G, p, cx, cz, seed, X) {
  const T = TPL, s = p.s || 1, lx = p.x - cx, lz = p.z - cz, hsh = Math.abs(Math.round(lx * 7 + lz * 3)), iron = 0x3a3836;
  B.frame(lx, lz, p.rot || 0);
  switch (p.t) {
    case 'crate': { // 1.2 x 1.2 x 1.2 (server box): planked body, dark corner posts + bands
      const base = [0xb08a58, 0xa07c4c, 0xb89868][hsh % 3];
      B.mid = MID.wood;
      B.rl(0, 0.02, 0, 1.16, 1.16, 1.16, base, 0.02);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.rl(sx * 0.555, 0, sz * 0.555, 0.09, 1.2, 0.09, 0x5a3c22, 0.02);
      for (const y of [0, 1.11]) { B.rl(0, y, 0, 1.2, 0.09, 1.2, 0x5a3c22, 0.02); }
      B.rl(0, 0.5, 0.0, 1.2, 0.09, 1.2, 0x6a4a2a, 0.02);
      break;
    }
    case 'truck': { // 5.4 x 2.4 x 2.6: a weathered old pickup. style8 V1 (review #8): real tyres (rounded sidewall, tread bands, steel rim, hub cap + lug bolts), wheel wells + fender flares, a shaped cab (windscreen, door windows, rear window, roof cap, door seams + handles, mirrors), a slatted grille, round headlights, chrome bumpers, tail lights
      if (BAKE_LITE) { // Ultra-Fast: the round-7 body (few boxes) + a rounded tyre and a rim disc per wheel
        const paint = [0x9a4b36, 0x4a7a86, 0xb89a52][hsh % 3], dk = 0x27262a;
        B.mid = MID.metal; B.rl(0, 0.36, 0, 5.2, 0.3, 1.9, dk, 0.05);
        B.mid = MID.paint;
        B.rl(1.45, 0.52, 0, 1.8, 1.48, 2.1, paint, 0.12); B.rl(2.3, 0.52, 0, 0.8, 0.82, 2.0, paint, 0.1);
        for (const sz of [-1, 1]) B.rl(-1.05, 0.7, sz * 0.99, 3.1, 0.64, 0.1, paint, 0.03); B.rl(-2.6, 0.7, 0, 0.1, 0.64, 2.0, paint, 0.03);
        B.mid = MID.glass; B.rl(1.5, 1.32, 0, 1.15, 0.62, 2.14, 0x273945, 0.08);
        B.mid = MID.wood; B.rl(-1.05, 0.64, 0, 3.1, 0.1, 2.0, 0x7a5a3a, 0.02);
        B.mid = MID.metal; B.rl(2.64, 0.32, 0, 0.1, 0.18, 2.0, 0x8f9aa3, 0.04); B.rl(-2.64, 0.32, 0, 0.1, 0.18, 2.0, 0x8f9aa3, 0.04);
        for (const wx of [-1.7, 1.55]) for (const wz of [-1, 1]) {
          const sg = wz > 0 ? 1 : -1;
          B.mid = MID.flat; B.rev([[0.3, -0.14, -0.3, -0.95], [0.4, -0.17, 0.2, -0.98], [0.49, -0.12, 0.8, -0.6], [0.505, -0.08, 1, -0.2], [0.505, 0.08, 1, 0.2], [0.49, 0.12, 0.8, 0.6], [0.4, 0.17, 0.2, 0.98], [0.3, 0.14, -0.3, 0.95]], 12, wx, 0.5, wz * 1.02, 0x34312f, 0, Math.PI / 2, 0);
          B.mid = MID.metal; B.rev(sg > 0 ? [[0.33, 0.176, 0, 1], [0, 0.176, 0, 1]] : [[0, -0.176, 0, -1], [0.33, -0.176, 0, -1]], 12, wx, 0.5, wz * 1.02, 0xb4bcc2, 0, Math.PI / 2, 0);
        }
        B.mid = MID.flat; B.l(T.sphT, 2.69, 0.95, 0.65, 0.04, 0.1, 0.1, 0xefe6c4); B.l(T.sphT, 2.69, 0.95, -0.65, 0.04, 0.1, 0.1, 0xefe6c4);
        break;
      }
      const paint = [0x9a4b36, 0x4a7a86, 0xb89a52][hsh % 3], dk = 0x27262a, roofC = mixHex(paint, 0xf2e8d0, 0.32), trimC = mixHex(paint, 0x2a2420, 0.45), chrome = 0xc3cbd1, glassC = 0x273945;
      B.mid = MID.metal; B.rl(0, 0.36, 0, 5.2, 0.3, 1.9, dk, 0.05);
      B.mid = MID.paint;
      B.rl(1.45, 0.52, 0, 1.8, 1.48, 2.1, paint, 0.12); B.rl(2.3, 0.52, 0, 0.8, 0.82, 2.0, paint, 0.1);
      B.rl(1.45, 1.92, 0, 1.92, 0.1, 2.16, roofC, 0.05); // roof cap
      B.rl(2.3, 1.3, 0, 0.84, 0.05, 2.04, mixHex(paint, 0xffffff, 0.12), 0.02); // hood top crease
      for (const sz of [-1, 1]) B.rl(-1.05, 0.7, sz * 0.99, 3.1, 0.64, 0.1, paint, 0.03); B.rl(-2.6, 0.7, 0, 0.1, 0.64, 2.0, paint, 0.03);
      B.mid = MID.glass; // windscreen + rear window + two door windows
      B.rl(2.31, 1.36, 0, 0.05, 0.54, 1.8, glassC, 0.015); B.rl(0.55, 1.34, 0, 0.05, 0.5, 1.5, glassC, 0.015);
      for (const sz of [-1, 1]) { B.rl(1.62, 1.3, sz * 1.045, 0.82, 0.58, 0.05, glassC, 0.015); B.rl(0.95, 1.3, sz * 1.045, 0.26, 0.58, 0.05, glassC, 0.015); }
      B.mid = MID.paint;
      for (const sz of [-1, 1]) { B.rl(1.22, 1.28, sz * 1.05, 0.07, 0.64, 0.06, paint, 0.012); B.rl(1.45, 0.54, sz * 1.06, 0.035, 0.76, 0.035, trimC, 0.008); B.rl(1.45, 0.98, sz * 1.063, 1.78, 0.07, 0.02, roofC, 0.008); } // B pillar, door seam, a cream flank stripe
      B.mid = MID.metal;
      for (const sz of [-1, 1]) { B.rl(1.9, 0.86, sz * 1.075, 0.16, 0.05, 0.04, chrome, 0.01); B.rl(2.06, 1.4, sz * 1.18, 0.06, 0.2, 0.16, dk, 0.02); B.rl(2.06, 1.48, sz * 1.1, 0.04, 0.04, 0.1, dk, 0.008); } // door handle + mirror on an arm
      B.mid = MID.wood; B.rl(-1.05, 0.64, 0, 3.1, 0.1, 2.0, 0x7a5a3a, 0.02);
      B.mid = MID.metal;
      B.rl(2.78, 0.26, 0, 0.14, 0.2, 2.2, chrome, 0.05); B.rl(-2.78, 0.26, 0, 0.14, 0.2, 2.2, chrome, 0.05); B.rl(2.74, 0.46, 0, 0.06, 0.06, 2.1, dk, 0.012); // bumpers
      B.rl(2.72, 0.62, 0, 0.06, 0.56, 1.34, 0x2a2a2c, 0.02); // grille
      for (let i = 0; i < 4; i++) B.rl(2.755, 0.7 + i * 0.12, 0, 0.03, 0.05, 1.2, chrome, 0.012);
      for (const sz of [-1, 1]) B.rl(2.7, 0.52, sz * 0.62, 0.04, 0.04, 0.5, dk, 0.01);
      B.mid = MID.flat;
      for (const sz of [-1, 1]) { B.l(TPL.sphH, 2.76, 0.94, sz * 0.82, 0.06, 0.13, 0.13, 0xfff1c4); B.l(TPL.sphT, -2.82, 0.95, sz * 0.72, 0.05, 0.1, 0.12, 0xd13a2c); } // headlights, tail lights
      const dsc = (r, y, sg) => (sg > 0 ? [[r, y, 0, 1], [0, y, 0, 1]] : [[0, y, 0, -1], [r, y, 0, -1]]); // a flat disc facing +y (sg > 0: the profile runs inwards) or -y (outwards), like the old wheel caps
      for (const wx of [-1.7, 1.55]) for (const wz of [-1, 1]) {
        const sg = wz > 0 ? 1 : -1, tyre = 0x34312f;
        B.mid = MID.flat; B.rev(dsc(0.64, 0.0, sg), 18, wx, 0.5, wz * 1.07, 0x161514, 0, Math.PI / 2, 0); // wheel well (a dark disc on the body flank, a dark ring around the tyre)
        B.mid = MID.paint; B.rl(wx, 0.98, wz * 1.0, 1.3, 0.14, 0.34, paint, 0.05); // fender flare over the tyre
        B.mid = MID.flat;
        B.rev([[0.3, -0.14, -0.3, -0.95], [0.4, -0.17, 0.2, -0.98], [0.48, -0.14, 0.75, -0.65], [0.505, -0.08, 1, -0.2], [0.505, 0.08, 1, 0.2], [0.48, 0.14, 0.75, 0.65], [0.4, 0.17, 0.2, 0.98], [0.3, 0.14, -0.3, 0.95]], 16, wx, 0.5, wz * 1.02, tyre, 0, Math.PI / 2, 0); // tyre
        B.rev([[0.508, -0.07, 1, 0], [0.508, -0.035, 1, 0]], 16, wx, 0.5, wz * 1.02, 0x4a4643, 0, Math.PI / 2, 0); B.rev([[0.508, 0.035, 1, 0], [0.508, 0.07, 1, 0]], 16, wx, 0.5, wz * 1.02, 0x4a4643, 0, Math.PI / 2, 0); // tread bands
        B.mid = MID.metal;
        B.rev(dsc(0.33, sg * 0.176, sg), 16, wx, 0.5, wz * 1.02, 0xb4bcc2, 0, Math.PI / 2, 0); // steel rim disc + lip
        B.rev(dsc(0.11, sg * 0.196, sg), 12, wx, 0.5, wz * 1.02, 0x8a9399, 0, Math.PI / 2, 0); // hub cap
        for (let k = 0; k < 5; k++) { const ang = k / 5 * Math.PI * 2 + 0.3; B.l(TPL.sphT, wx + Math.cos(ang) * 0.2, 0.5 + Math.sin(ang) * 0.2, wz * 1.02 + sg * 0.185, 0.028, 0.028, 0.028, 0x4a5056); } // lug bolts
      }
      break;
    }
    case 'container': { // 6 x 2.6 x 2.6: corrugated steel shipping container
      const col = [0xe0674f, 0xe9b43c, 0x37a69e, 0x5f9fdc][hsh % 4], deep = 0x6a4636, rust = 0x9a4a2c; // style4 X1: coral / mustard / teal / sky (were near-black red, blue, green)
      B.mid = MID.metal;
      B.rl(0, 0.0, 0, 5.96, 2.6, 2.46, mixHex(col, deep, 0.06), 0.03);
      for (const sz of [-1, 1]) for (let i = -12; i <= 12; i++) B.l(T.box, i * 0.226, 0.1, sz * 1.265, 0.11, 2.4, 0.07, (y) => mixHex(col, deep, sstep(1.2, 2.5, y) * 0.12 + sstep(0.5, 0.0, y) * 0.2));
      for (const sz of [-1, 1]) { B.l(T.box, 0, 1.12, sz * 1.31, 5.9, 0.34, 0.02, 0xf6eedc); B.l(T.box, 0, 1.52, sz * 1.31, 5.9, 0.05, 0.02, 0xf6eedc); for (const sx of [-1, 1]) B.l(T.box, sx * 2.5, 0.04, sz * 1.31, 0.8, 0.42, 0.02, rust); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.rl(sx * 2.94, 0, sz * 1.22, 0.12, 2.6, 0.12, mixHex(col, deep, 0.55), 0.02);
      { // style7 W1 (review #5): the door end was a flat face with 5 hairlines. Two real door leaves (raised, a dark centre seam, two inset panels each), locking rods with cam handles + keepers, hinges, a rust foot and one repainted patch + a stencil plate on each long side
        const dcol = mixHex(col, deep, 0.2), pnl = mixHex(col, deep, 0.38), steel = 0x8f9aa3, dsteel = 0x3b3d40;
        for (const sz of [-1, 1]) {
          B.rl(2.99, 0.1, sz * 0.585, 0.045, 2.4, 1.14, dcol, 0.012);
          B.rl(3.012, 0.3, sz * 0.585, 0.02, 0.84, 0.9, pnl, 0.01); B.rl(3.012, 1.3, sz * 0.585, 0.02, 0.9, 0.9, pnl, 0.01);
          B.rev(gumProf(0.024, 2.3, 0.5, false, 2), 6, 3.05, 0.14, sz * 0.46, steel); B.rev(gumProf(0.024, 2.3, 0.5, false, 2), 6, 3.05, 0.14, sz * 0.82, steel);
          for (const y of [0.3, 2.2]) for (const zz of [0.46, 0.82]) B.rl(3.055, y, sz * zz, 0.05, 0.08, 0.1, dsteel, 0.01);
          B.rl(3.085, 1.0, sz * 0.46, 0.05, 0.05, 0.3, dsteel, 0.012); B.rl(3.085, 1.0, sz * 0.82, 0.05, 0.05, 0.2, dsteel, 0.012); // cam handles
          for (const y of [0.4, 1.2, 2.0]) B.rl(3.03, y, sz * 1.19, 0.05, 0.13, 0.1, dsteel, 0.01); // hinges
        }
        B.rl(3.02, 0.1, 0, 0.035, 2.4, 0.04, 0x241e1a, 0.008); // the centre seam
        B.rl(2.995, 0, 0, 0.04, 0.34, 2.36, mixHex(rust, deep, 0.15), 0.012); // rusty foot of the door end
        const sg = hsh & 1 ? 1 : -1;
        B.l(T.box, -1.05, 0.38, sg * 1.3, 1.1, 0.72, 0.018, mixHex(col, 0xffffff, 0.2)); // a repainted patch on one long side
        B.l(T.box, 1.9, 1.78, -sg * 1.31, 0.95, 0.24, 0.02, 0xf6eedc); for (let k = 0; k < 5; k++) B.l(T.box, 1.55 + k * 0.17, 1.82, -sg * 1.325, 0.07, 0.15, 0.012, 0x2b2622); // a stencil plate: dark digits on cream
      }
      break;
    }
    case 'fountain': { // 3.2 x 3.2 x 0.9 (s ignored): a round sandstone basin, water, a tiered spout
      B.mid = MID.stone;
      B.rev(gumProf(1.58, 0.14, 0.9), 28, 0, 0, 0, 0xcdb48a);
      B.rev(ringProf(1.58, 1.2, 0.68, 0.3), 28, 0, 0, 0, gradY(0, 0.7, 0xb9a07a, 0xd9c8a4));
      B.rev(gumProf(0.4, 0.58, 0.25), 14, 0, 0.12, 0, 0xc9b088);
      B.rev(ringProf(0.78, 0.46, 0.2, 0.08), 18, 0, 0.62, 0, 0xd4c09a);
      B.mid = MID.water; B.rev([[0, 0.52, 0, 1], [1.2, 0.52, 0, 1]], 28, 0, 0, 0, 0x3f8fa0); B.rev([[0, 0.7, 0, 1], [0.5, 0.7, 0, 1]], 14, 0, 0, 0, 0x4a9bac);
      B.mid = MID.stone; B.l(T.sphH, 0, 0.78, 0, 0.17, 0.11, 0.17, 0xd4c09a);
      break;
    }
    case 'well': { // 1.8 x 1.8 x 1.0: stone curb, timber frame with a roller + bucket, little plank roof
      B.mid = MID.stone; B.rev(ringProf(0.86, 0.6, 0.98, 0.5), 20, 0, 0, 0, gradY(0, 1.0, 0xb59c76, 0xd2c09a));
      B.mid = MID.water; B.rev([[0, 0.68, 0, 1], [0.62, 0.68, 0, 1]], 20, 0, 0, 0, 0x2f6f80);
      B.mid = MID.wood;
      for (const sg of [-1, 1]) B.rl(sg * 0.8, 0.9, 0, 0.1, 1.55, 0.1, 0x5a3c22, 0.02);
      B.rev(gumProf(0.06, 1.7, 0.4, false, 2), 8, 0, 1.78, 0, 0x6a4a2a, 0, 0, Math.PI / 2);
      for (const sg of [-1, 1]) B.rl(sg * 0.45, 2.3, 0, 0.9, 0.05, 1.3, 0x7a5a3a, 0.015, 0, 0, sg * 0.52);
      B.mid = MID.metal; B.rev(gumProf(0.12, 0.2, 0.3, true, 2), 9, 0.15, 1.2, 0, 0x6a6a6a); B.l(T.box, 0.15, 1.38, 0, 0.012, 0.4, 0.012, 0x6a5a40);
      break;
    }
    case 'tower': { // water tower 3.4 x 3.4 x 8: braced timber legs under a riveted steel tank with a conical roof
      B.mid = MID.wood;
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.rl(a * 1.2, 0, b * 1.2, 0.2, 4.7, 0.2, 0x6a4a2a, 0.03);
      for (const y of [1.5, 3.1]) for (const [px, pz, rw, rd] of [[0, 1.2, 2.4, 0.1], [0, -1.2, 2.4, 0.1], [1.2, 0, 0.1, 2.4], [-1.2, 0, 0.1, 2.4]]) B.rl(px, y, pz, rw, 0.12, rd, 0x5a3c22, 0.02);
      for (const sg of [-1, 1]) { B.rl(0, 0.3, sg * 1.22, 0.08, 3.4, 0.08, 0x5a3c22, 0.02, 0, 0, 0.62); B.rl(0, 0.3, sg * 1.22, 0.08, 3.4, 0.08, 0x5a3c22, 0.02, 0, 0, -0.62); }
      B.rl(0, 4.6, 0, 3.1, 0.24, 3.1, 0x5a3c22, 0.04);
      B.mid = MID.metal;
      B.rev(gumProf(1.5, 2.3, 0.08, true, 2), 24, 0, 4.84, 0, gradY(4.8, 7.2, 0x78858a, 0x8a969a));
      for (const y of [5.3, 6.1, 6.9]) B.rev([[1.53, 0, 1, 0], [1.53, 0.07, 1, 0]], 24, 0, y, 0, 0x4a4a48);
      B.rev([[1.6, 0, 0.5, 0.8], [0, 1.0, 0, 1]], 24, 0, 7.05, 0, 0x6a4a3a); B.rev(gumProf(0.07, 0.2, 0.9, false, 2), 6, 0, 7.98, 0, 0x4a4a48);
      B.rl(1.62, 0.5, 0, 0.05, 6.4, 0.08, 0x4a4a48, 0.02); for (let i = 0; i < 9; i++) B.rl(1.58, 0.6 + i * 0.7, 0, 0.04, 0.05, 0.4, 0x4a4a48, 0.01); // ladder
      break;
    }
    case 'bell': { // clock tower: server box 1.6 x 1.6 x 5 -> stucco shaft, belfry arches, a clock face, a terracotta pyramid cap
      B.mid = MID.stone; B.rl(0, 0, 0, 1.5, 0.5, 1.5, 0xb59c76, 0.05);
      B.mid = MID.plaster; B.rl(0, 0.45, 0, 1.2, 4.0, 1.2, gradY(0.45, 4.4, 0xe0cfae, 0xefe2c6), 0.04); B.rl(0, 4.4, 0, 1.4, 0.18, 1.4, 0xd6c19a, 0.04);
      B.mid = MID.flat; for (let k = 0; k < 4; k++) B.rl(Math.sin(k * Math.PI / 2) * 0.595, 4.6, Math.cos(k * Math.PI / 2) * 0.595, 0.5, 0.36, 0.03, 0x1d1712, 0.02, k * Math.PI / 2);
      B.mid = MID.plaster; B.rl(0, 4.58, 0, 1.2, 0.5, 1.2, 0xe9dcc0, 0.04);
      B.mid = MID.metal; B.rev(gumProf(0.2, 0.3, 0.4, true, 3), 10, 0, 4.64, 0, 0x9a7a3a);
      B.mid = MID.flat; B.rev([[0.42, 0, 0, 1], [0, 0, 0, 1]], 18, 0, 3.4, 0.62, 0xece3cc, 0, Math.PI / 2, 0);
      B.rl(0.0, 3.4, 0.64, 0.04, 0.3, 0.02, 0x1d1712, 0.01); B.rl(0.07, 3.4, 0.64, 0.2, 0.04, 0.02, 0x1d1712, 0.01);
      B.mid = MID.roof; B.rev([[0.98, 0, 0.7, 0.7], [0, 1.0, 0, 1]], 4, 0, 5.08, 0, 0xb4553a, Math.PI / 4); B.mid = MID.metal; B.rev(gumProf(0.04, 0.4, 0.9, false, 2), 6, 0, 6.05, 0, 0x4a4a48);
      break;
    }
    case 'fence': { // 3.0 x 0.3 x 1.2: weathered ranch fence
      B.mid = MID.wood; const gw = 0x8a7660;
      for (const x of [-1.4, 0, 1.4]) B.rl(x, 0, 0, 0.13, 1.18, 0.14, mixHex(gw, 0x4a3a28, 0.3), 0.025);
      [0.28, 0.62, 0.96].forEach((y, i) => B.rl(0, y, 0.095, 2.98, 0.14, 0.04, mixHex(gw, 0xb09878, i * 0.2), 0.012, 0, 0, (i - 1) * 0.006));
      break;
    }
    case 'sandbags': { // 2.2 x 0.9 x 0.9. style8 V1 (review #9, soft loaves): each sack = a rounded body + a crowned (domed) top, a dark stitched seam along the top, a sewn crease at both ends, the outer ends gathered into a tied neck (a small cone + a rope band), a darker belly, a slight yaw per bag
      if (BAKE_LITE) { // Ultra-Fast: rounded bodies only (no dome / seams / necks)
        const cols = [0xb7a07a, 0xa8926d, 0xc2ad86, 0xb09874];
        B.mid = MID.cloth;
        for (let row = 0; row < 3; row++) { const n = row === 1 ? 2 : 3, w = 2.2 / n; for (let i = 0; i < n; i++) B.rl(-1.1 + w * (i + 0.5), row * 0.29, ((i + row) % 2 - 0.5) * 0.06, w - 0.01, 0.29, 0.84, cols[(i + row + hsh) % 4], 0.09); }
        break;
      }
      const cols = [0xb7a07a, 0xa8926d, 0xc2ad86, 0xb09874], seamC = 0x5e4a32, creaseC = 0x7d6747, ropeC = 0x4a3a28;
      B.mid = MID.cloth;
      for (let row = 0; row < 3; row++) {
        const n = row === 1 ? 2 : 3, w = 2.2 / n, y0 = row * 0.29;
        for (let i = 0; i < n; i++) {
          const k = (i + row + hsh) % 4, lo = i === 0 ? 0.1 : 0, hi = i === n - 1 ? 0.1 : 0, bw = w - 0.02 - lo - hi, cx0 = -1.1 + w * (i + 0.5) + (lo - hi) / 2, cz0 = ((i + row) % 2 - 0.5) * 0.06, yaw = (((i * 3 + row * 5 + hsh) % 7) - 3) * 0.02, col = cols[k], lite = mixHex(col, 0xe6d2a8, 0.3);
          B.rl(cx0, y0, cz0, bw, 0.25, 0.8, (y) => mixHex(col, 0x5a4630, 0.34 * sstep(y0 + 0.16, y0 + 0.0, y)), 0.11, yaw);
          B.l(TPL.sphH, cx0, y0 + 0.19, cz0, bw * 0.46, 0.13, 0.34, lite, yaw); // crowned top (a stuffed pillow)
          B.rl(cx0, y0 + 0.315, cz0, bw * 0.7, 0.014, 0.024, seamC, 0.006, yaw); // stitched seam along the top
          for (let t = -2; t <= 2; t++) B.rl(cx0 + t * bw * 0.15, y0 + 0.312, cz0, 0.016, 0.014, 0.08, seamC, 0.005, yaw); // stitch ticks
          for (const sx of [-1, 1]) {
            const ex = cx0 + sx * (bw / 2 - 0.02);
            B.rl(ex, y0 + 0.02, cz0, 0.02, 0.22, 0.05, creaseC, 0.008, yaw); B.rl(ex, y0 + 0.02, cz0, 0.016, 0.05, 0.5, creaseC, 0.006, yaw); // the sewn end seam (a short vertical line + a lip)
            if ((sx < 0 && i === 0) || (sx > 0 && i === n - 1)) { // the tied neck on the outer ends
              B.l(TPL.cone, ex + sx * 0.02, y0 + 0.13, cz0, 0.075, 0.1, 0.075, mixHex(col, 0x6a5538, 0.25), yaw, 0, -sx * Math.PI / 2);
              B.l(TPL.cyl, ex + sx * 0.035, y0 + 0.13, cz0, 0.05, 0.022, 0.05, ropeC, yaw, 0, -sx * Math.PI / 2);
            }
          }
        }
      }
      break;
    }
    case 'stall': { // 3.2 wide x 1.6 deep, counter height 1.1; striped cloth canopy above 2.4 m
      const themes = [[0xa8412f, 0xe6d8bc], [0x3f6f8a, 0xe6d8bc], [0xc99a3a, 0xe6d8bc], [0x5a7a4a, 0xe6d8bc]], th = themes[hsh % themes.length];
      B.mid = MID.wood;
      B.rl(0, 0, 0.1, 3.2, 1.02, 1.3, 0x8a6a45, 0.03); B.rl(0, 0.98, 0, 3.3, 0.1, 1.6, 0xb08a58, 0.02);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.rl(sx * 1.52, 1.05, sz * 0.72, 0.1, sz > 0 ? 1.4 : 1.8, 0.1, 0x5a3c22, 0.02);
      const kind = hsh % 3;
      B.mid = MID.flat;
      for (let i = 0; i < 3; i++) {
        const x = -1.0 + i * 1.0;
        if (kind === 0) { for (let k = 0; k < 4; k++) B.l(T.sphH, x - 0.24 + k * 0.16, 1.22 + (k % 2) * 0.08, 0.3, 0.1, 0.1, 0.1, [0xc8412f, 0xe08a2e, 0xb23a2a, 0xd8a030][(k + i) % 4]); }
        else if (kind === 1) { B.l(T.sphH, x, 1.3, 0.25, 0.22, 0.2, 0.22, [0x6a9a4a, 0x8aaa4a, 0x5a8a3a][i]); B.l(T.sphH, x + 0.34, 1.24, 0.4, 0.15, 0.14, 0.15, [0xd8a030, 0xc8613a][i % 2]); }
        else { for (let k = 0; k < 3; k++) B.l(T.sphH, x - 0.15 + k * 0.15, 1.18, 0.3, 0.09, 0.07, 0.17, 0xd8c08a, 0.2 * k); }
      }
      B.mid = MID.cloth; B.swf = () => 0.28; B.flut = 110;
      for (let i = 0; i < 8; i++) B.rl(-1.575 + i * 0.45, 2.78, 0.1, 0.45, 0.05, 2.1, i % 2 ? th[1] : th[0], 0.015, 0, 0.28, 0);
      for (let i = 0; i < 8; i++) B.l(T.sphT, -1.575 + i * 0.45, 2.5, 1.07, 0.225, 0.13, 0.05, i % 2 ? th[1] : th[0]);
      B.swf = null; B.flut = 0;
      { const sn = Math.sin(B.fy), cs = Math.cos(B.fy); B.aoRec(lx + 0.1 * sn, lz + 0.1 * cs, 2, 1.7, 1.0, B.fy, 0.8, 0.4, true); }
      B.swf = (x, y) => Math.max(0, Math.min(1, (2.5 - y) / 0.5)) * 0.5; B.mid = MID.wood;
      B.l(T.box, -0.3, 2.3, 1.0, 0.02, 0.2, 0.02, 0x3a3836); B.l(T.box, 0.3, 2.3, 1.0, 0.02, 0.2, 0.02, 0x3a3836); B.rl(0, 2.0, 1.0, 0.8, 0.3, 0.05, 0xd6c49a, 0.02);
      B.swf = null;
      break;
    }
    case 'billboard': { // post 0.5 x 0.5 h 5.5 (+ inside the panel); panel 6 x 0.4 x 3 at y 5.5..8.5 (both solid)
      B.mid = MID.wood; B.rl(0, 0, 0, 0.46, 5.6, 0.46, gradY(0, 5.5, 0x4a3524, 0x6a4a2a), 0.04);
      B.mid = MID.metal; B.rl(0, 5.5, 0, 6, 3, 0.36, 0x6a6e70, 0.04);
      B.rl(0, 5.45, 0, 6.0, 0.1, 0.4, 0x3a3836, 0.02); B.rl(0, 8.42, 0, 6.0, 0.1, 0.4, 0x3a3836, 0.02);
      if (X) X.boards.push({ x: lx, z: lz, rot: p.rot || 0, text: typeof p.text === 'string' && p.text ? p.text : Math.abs(Math.round(lx * 3 + lz * 5) + (seed | 0)) });
      break;
    }
    case 'windmill': { // 1.6 x 1.6 h 9: braced steel lattice tower, gear housing + tail vane; the wheel (bladeGeo) is a separate turning mesh
      B.mid = MID.metal; const th = Math.atan2(0.42, 7.2), leg = 0x77797a;
      for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) B.l(T.box, a * 0.72, 0, b * 0.72, 0.08, 7.22, 0.08, leg, 0, -b * th, a * th);
      for (const y of [0, 1.8, 3.6, 5.4]) { const k = 1 - y / 7.2 * 0.58, e = 0.72 * k; for (const sg of [-1, 1]) { B.l(T.box, 0, y + 0.02, sg * e, e * 2, 0.05, 0.05, 0x77797a); B.l(T.box, sg * e, y + 0.02, 0, 0.05, 0.05, e * 2, 0x77797a); } }
      B.rl(0, 7.2, 0, 1.0, 0.1, 1.0, 0x4a4a48, 0.02);
      B.mid = MID.paint; B.rl(0, 7.3, 0.1, 0.5, 0.7, 0.9, 0x5a6a72, 0.06);
      B.mid = MID.metal; B.rl(0, 7.9, -0.62, 0.04, 0.5, 0.36, 0x9a4b36, 0.01); B.rev(gumProf(0.035, 1.0, 0.9, false, 2), 6, 0, 7.95, 0, 0x4a4a48); B.l(T.sphT, 0, 8.94, 0, 0.06, 0.06, 0.06, 0x4a4a48); // tail fin + mast with a finial (top at 9.0)
      if (X) X.mills.push({ x: lx, z: lz, rot: p.rot || 0 });
      break;
    }
    case 'barrelstack': { // 1.4 x 1.4 x 1.6
      const bar = (x, y, z, c) => { B.mid = MID.wood; B.rev(barrelProf(0.32, 0.8), 10, x, y, z, c); B.mid = MID.metal; for (const yy of [0.12, 0.62]) B.rev([[0.325 + (yy > 0.4 ? 0.01 : 0), yy, 1, 0], [0.325 + (yy > 0.4 ? 0.01 : 0), yy + 0.035, 1, 0]], 10, x, y, z, 0x2a2826); };
      [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]].forEach(([x, z], i) => bar(x, 0, z, [0x8b5a2f, 0x7a4e2a, 0x946236, 0x82552c][(i + hsh) % 4]));
      bar(0, 0.8, 0, 0x8b5a2f);
      break;
    }
    case 'bench': { // 1.6 x 0.5 x 0.5
      B.mid = MID.wood; for (let i = 0; i < 3; i++) B.rl(0, 0.38, -0.17 + i * 0.17, 1.6, 0.05, 0.14, 0xa07c4c, 0.015);
      B.mid = MID.wood; for (const sx of [-1, 1]) { B.rl(sx * 0.7, 0, -0.17, 0.07, 0.4, 0.07, 0x6a4a2e, 0.02); B.rl(sx * 0.7, 0, 0.17, 0.07, 0.4, 0.07, 0x6a4a2e, 0.02); B.rl(sx * 0.7, 0.14, 0, 0.06, 0.06, 0.4, 0x7a5a3a, 0.015); } // style8 V1: two timber legs + a rail per end (was a black slab that read as a hole)
      B.rl(0, 0.18, 0, 1.4, 0.05, 0.05, 0x7a5a3a, 0.012);
      break;
    }
    case 'lamp': { // 0.3 x 0.3 h 4.5: cast-iron street lamp with a glowing lantern
      B.mid = MID.metal; const ir = 0x2d2c2c;
      B.rl(0, 0, 0, 0.3, 0.5, 0.3, ir, 0.04); B.rev(gumProf(0.065, 3.6, 0.9, false, 2), 8, 0, 0.45, 0, ir);
      B.rev(gumProf(0.11, 0.1, 0.4, true, 2), 10, 0, 3.95, 0, ir);
      B.rl(0, 4.0, 0, 0.26, 0.05, 0.26, ir, 0.01); B.rl(0, 4.22, 0, 0.22, 0.04, 0.22, ir, 0.01); B.rev([[0.17, 0, 0.7, 0.7], [0, 0.18, 0, 1]], 6, 0, 4.26, 0, ir);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.rl(sx * 0.11, 4.03, sz * 0.11, 0.025, 0.2, 0.025, ir, 0.005);
      G.frame(lx, lz, p.rot || 0); G.l(TPL.sphH, 0, 4.12, 0, 0.085, 0.1, 0.085, 0xffd48e); G.frame(0, 0, 0); // style4 X1: in the PROP frame (it floated at the tile centre before) + a smooth bulb
      B.halo(0, 0.05, 0, 0, 1, 0, 2.3, [1.0, 0.8, 0.46], 0.24); // soft warm light pool on the ground under the lamp
      break;
    }
    case 'arch': { // two pillars 1.2 x 1.2 h 5 (5 m apart) + lintel 6.4 x 1.2 from y 5 to 6.2: stacked red sandstone
      B.mid = MID.rock; const band = strataC(hsh % 9 + 2, 0.7);
      for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) { const y0 = i * 5 / 3, hh = 5 / 3 + (i < 2 ? 0.2 : 0), wd = 1.2 - (i === 1 ? 0.1 : 0); B.rl(sx * 2.5 + (i === 1 ? sx * 0.03 : 0), y0, 0, wd, hh, wd, band, 0.22); }
      B.rl(0, 5, 0, 6.4, 1.2, 1.2, band, 0.3);
      break;
    }
    default:
      B.mid = MID.wood; B.rl(0, 0, 0, 1.5 * s, 1.5 * s, 1.5 * s, 0xa8885a, 0.04);
  }
}

// ---------------- style3 W2: painted ground decals (flat triangles with a per-vertex alpha in aFx.w, drawn by the street-decal material; colours are exact vertex colours, MID.flat = matte)
const DECY = 0.026;
const decCol = (hex) => new THREE.Color(hex);
function decTri(D, p, q, r, y, col, ap, aq, ar, mid) { // p, q, r = [x, z]; ap / aq / ar = vertex alpha 0..1; the face is flipped to point up
  if ((q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]) < 0) { let t = q; q = r; r = t; t = aq; aq = ar; ar = t; }
  const vs = [p, q, r], as = [ap, aq, ar];
  for (let i = 0; i < 3; i++) { D.p.push3(vs[i][0], y, vs[i][1]); D.n.push3(0, 1, 0); D.c.push3(col.r, col.g, col.b); D.f.push4(0, mid, 255, Math.round(Math.max(0, Math.min(1, as[i])) * 255)); }
}
// annulus sector r0..r1, angles a0..a1, centre (cx, cz); alpha aIn at r0 and aOut at r1 (r0 = 0: a fan)
function decSector(D, r0, r1, a0, a1, segs, y, col, aIn, aOut, mid, cx = 0, cz = 0) {
  for (let i = 0; i < segs; i++) {
    const t0 = a0 + (a1 - a0) * i / segs, t1 = a0 + (a1 - a0) * (i + 1) / segs, c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
    const o0 = [cx + c0 * r1, cz + s0 * r1], o1 = [cx + c1 * r1, cz + s1 * r1];
    if (r0 < 1e-5) decTri(D, [cx, cz], o0, o1, y, col, aIn, aOut, aOut, mid);
    else { const i0 = [cx + c0 * r0, cz + s0 * r0], i1 = [cx + c1 * r0, cz + s1 * r0]; decTri(D, i0, o0, o1, y, col, aIn, aOut, aOut, mid); decTri(D, i0, o1, i1, y, col, aIn, aOut, aIn, mid); }
  }
}
// irregular soft blob: radius rad (squashed by sq across the direction rot), n sides, outer edge alpha aE, inner alpha aC from (1 - feather) x radius inwards
function decBlob(D, x, z, rad, y, col, aC, aE, r, mid, sq = 1, rot = 0, n = 10, feather = 0) {
  const ph1 = r() * 6.28, ph2 = r() * 6.28, cr = Math.cos(rot), sr = Math.sin(rot), pt = (k, f) => {
    const a = k / n * Math.PI * 2, rr = rad * f * (1 + 0.15 * Math.sin(k * 2.1 + ph1) + 0.09 * Math.sin(k * 3.7 + ph2)), px = Math.cos(a) * rr, pz = Math.sin(a) * rr * sq;
    return [x + px * cr - pz * sr, z + px * sr + pz * cr];
  };
  for (let k = 0; k < n; k++) {
    const o0 = pt(k, 1), o1 = pt(k + 1, 1);
    if (feather > 0.001) { const i0 = pt(k, 1 - feather), i1 = pt(k + 1, 1 - feather); decTri(D, [x, z], i0, i1, y, col, aC, aC, aC, mid); decTri(D, i0, o0, o1, y, col, aC, aE, aE, mid); decTri(D, i0, o1, i1, y, col, aC, aE, aC, mid); }
    else decTri(D, [x, z], o0, o1, y, col, aC, aC, aC, mid);
  }
}
// feathered ribbon along pts [[x, z, alphaMul?]]: full alpha a inside hw, fading to 0 over fr on both sides
function decRibbon(D, pts, hw, fr, y, col, a, mid) {
  const secs = pts.map((p, i) => {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)]; let dx = p1[0] - p0[0], dz = p1[1] - p0[1]; const l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, k = p[2] === undefined ? 1 : p[2];
    return [[p[0] + nx * (hw + fr), p[1] + nz * (hw + fr), 0], [p[0] + nx * hw, p[1] + nz * hw, a * k], [p[0] - nx * hw, p[1] - nz * hw, a * k], [p[0] - nx * (hw + fr), p[1] - nz * (hw + fr), 0]];
  });
  for (let i = 0; i < secs.length - 1; i++) for (let k = 0; k < 3; k++) {
    const a0 = secs[i][k], a1 = secs[i][k + 1], b0 = secs[i + 1][k], b1 = secs[i + 1][k + 1];
    decTri(D, a0, a1, b1, y, col, a0[2], a1[2], b1[2], mid); decTri(D, a0, b1, b0, y, col, a0[2], b1[2], b0[2], mid);
  }
}
// a painted grass tuft: 4-7 thin blades fanning out on the ground (soft tips)
function decTuft(D, x, z, sc, y, cols, r, mid) {
  const n = 4 + ((r() * 4) | 0), th = r() * 6.28;
  for (let i = 0; i < n; i++) {
    const a = th + (i - (n - 1) / 2) * 0.34 + (r() - 0.5) * 0.2, L = (0.22 + 0.2 * r()) * sc, w = 0.04 * sc, ca = Math.cos(a), sa = Math.sin(a);
    decTri(D, [x - sa * w, z + ca * w], [x + sa * w, z - ca * w], [x + ca * L, z + sa * L], y, cols[(r() * cols.length) | 0], 0.95, 0.95, 0.45, mid);
  }
}
const DEC_PEB = [0xb9a58a, 0xa7937b, 0xcdbb9f, 0x9b8a78].map(decCol), DEC_PEB_SH = decCol(0x7d6a5a), DEC_PEB_HI = decCol(0xe8dcc4);
function decPebbles(D, x, z, rad, n, y, r) { // painted pebble cluster: a soft shadow, the stone and a small highlight each
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * rad, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, sz = 0.05 + r() * 0.09;
    decBlob(D, px - 0.035, pz - 0.035, sz * 1.3, y, DEC_PEB_SH, 0.5, 0, r, MID.flat, 0.8, r() * 3, 7, 0.6);
    decBlob(D, px, pz, sz, y + 0.001, DEC_PEB[(r() * DEC_PEB.length) | 0], 1, 1, r, MID.flat, 0.78, r() * 3, 7, 0);
    decBlob(D, px + sz * 0.22, pz + sz * 0.22, sz * 0.45, y + 0.002, DEC_PEB_HI, 0.8, 0.8, r, MID.flat, 0.8, r() * 3, 6, 0);
  }
}
const DEC_FLOWER = [0xff8fb0, 0xffd84a, 0xfff6e6, 0xc4a8ff, 0xff9a6a].map(decCol), DEC_GRN = [0x5f9a42, 0x6fae4c, 0x4f8a3c].map(decCol), DEC_FRINGE = [0x5a9a3c, 0x66a846, 0x4e8c38].map(decCol);
// style5 Y1 (review #2): small UPRIGHT grass tufts (2-3 crossed ~0.28 m cards each, merged into the tile's leaf mesh = no extra draw call). They only grow out of the ground within ~16-30 m of the camera
// (worldLeafMat collapses their tops beyond that) and sort after every base card, so Ultra-Fast never draws them. DEC_LEAF = the tile's Leaf while scatterDecals runs.
let DEC_LEAF = null;
let BAKE_LITE = false; // style8 V1: set at the start of every tile bake from the tier (Ultra-Fast): the round-8 extras that cost vertices / fragments (wall patches + streaks, truck detail, sandbag seams + necks, meadow fringe) are skipped
const TUFT_GRN = [0x8cc65a, 0x7db25a, 0x9ccd6c, 0x6fae4c], TUFT_DRY = [0xe0d27a, 0xc8c870, 0xd8c978, 0xb8c066];
function groundTuft(L, x, z, r, cols) {
  const h = 0.15 + r() * 0.17, col = cols[(r() * cols.length) | 0], n = 2 + (r() < 0.5 ? 1 : 0), y0 = r() * 3;
  for (let k = 0; k < n; k++) L.card(x + (r() - 0.5) * 0.06, 0, z + (r() - 0.5) * 0.06, y0 + k * Math.PI / n, 0.18 + r() * 0.2, 0.26 + r() * 0.1, h, FC.blade, col, 0.7, 0.9, x, 0.05, z, true);
}
function bedTufts(L, x, z, rad) {
  const r = rngFrom((Math.round(x * 91) * 7919 + Math.round(z * 57) * 104729 + Math.round(rad * 33)) >>> 0), n = Math.min(64, 7 + Math.round(rad * rad * 7));
  for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * rad * 0.95; groundTuft(L, x + Math.cos(a) * d, z + Math.sin(a) * d, r, TUFT_GRN); }
}
// style5 Y1 (review #2): a CRISP painted patch: a thin darker outline blob (the same shape, 7 % wider, drawn first) under the patch whose edge fades over only ~4 % of the radius (about 6 cm): no airbrush smear.
// Consumes exactly 2 r() calls (the same as the decBlob it replaces), so the layout of everything painted after it is unchanged.
// style8 V1 (review #10, "hard polygon cut-out with a halo"): the outline is now a SMOOTH blob (three low harmonics, 24-48 segments so no straight facets on a 3 m patch) instead of a 22-gon with +-15 % per-vertex jitter,
// and decPatch returns edgePt(angle, factor) so decBed can plant a short grass FRINGE along the true edge. Still exactly 2 r() calls.
function decPatch(D, x, z, rad, y, col, rim, aC, r, mid, sq, rot, n = 22) {
  const p1 = r(), p2 = r(), N = BAKE_LITE ? n : Math.max(n, Math.min(48, Math.round(rad * 16))), cr = Math.cos(rot), sr = Math.sin(rot);
  const edgePt = (a, f) => { const rr = rad * f * (1 + 0.11 * Math.sin(2 * a + p1 * 6.28) + 0.07 * Math.sin(3 * a + p2 * 6.28) + 0.035 * Math.sin(5 * a + (p1 + p2) * 6.28)), px = Math.cos(a) * rr, pz = Math.sin(a) * rr * sq; return [x + px * cr - pz * sr, z + px * sr + pz * cr]; };
  const c0 = [x, z], fe = 0.045;
  for (let k = 0; k < N; k++) { const a0_ = k / N * Math.PI * 2, a1_ = (k + 1) / N * Math.PI * 2, o0 = edgePt(a0_, 1.07), o1 = edgePt(a1_, 1.07); decTri(D, c0, o0, o1, y - 0.0004, rim, aC * 0.6, aC * 0.6, aC * 0.6, mid); } // thin darker outline
  for (let k = 0; k < N; k++) { const a0_ = k / N * Math.PI * 2, a1_ = (k + 1) / N * Math.PI * 2, o0 = edgePt(a0_, 1), o1 = edgePt(a1_, 1), i0 = edgePt(a0_, 1 - fe), i1 = edgePt(a1_, 1 - fe); decTri(D, c0, i0, i1, y, col, aC, aC, aC, mid); decTri(D, i0, o0, o1, y, col, aC, 0, 0, mid); decTri(D, i0, o1, i1, y, col, aC, 0, aC, mid); }
  return edgePt;
}
// a short grass fringe along a patch edge: blades fanning OUTWARDS from the rim (own rng, so no layout changes), 3 blades per tuft, soft tips
function decFringe(D, edgePt, rad, y, cols, mid) {
  const q = rngFrom((Math.round(edgePt(0, 1)[0] * 97) * 7919 + Math.round(edgePt(0, 1)[1] * 61) * 104729 + 5) >>> 0), nT = Math.max(8, Math.min(40, Math.round(rad * 9)));
  for (let i = 0; i < nT; i++) {
    const a = (i + q() * 0.7) / nT * Math.PI * 2, p = edgePt(a, 0.97 + q() * 0.05), nx = Math.cos(a), nz = Math.sin(a), sc = 0.8 + q() * 0.6, col = cols[(q() * cols.length) | 0];
    for (let b = -1; b <= 1; b++) {
      const ab = a + b * 0.42 + (q() - 0.5) * 0.18, L = (0.14 + 0.16 * q()) * sc * (b === 0 ? 1.2 : 0.9), w = 0.035 * sc, ca = Math.cos(ab), sa = Math.sin(ab);
      decTri(D, [p[0] - sa * w, p[1] + ca * w], [p[0] + sa * w, p[1] - ca * w], [p[0] + ca * L, p[1] + sa * L], y, col, 0.95, 0.95, 0.4, mid);
    }
  }
}
function decBed(D, x, z, rad, y, r) { // a painted grass bed: a crisp green patch with a darker outline, a lighter inner patch, blade tufts and a few flower dots
  const ep = decPatch(D, x, z, rad, y, decCol([0x7db25a, 0x86b85a, 0x74ac62][(r() * 3) | 0]), decCol(0x4f8a3c), 0.92, r, MID.flat, 0.8 + r() * 0.2, r() * 3, 22);
  if (!BAKE_LITE) decFringe(D, ep, rad, y + 0.0015, DEC_FRINGE, MID.flat); // style8 V1: a short grass fringe along the edge (one edge style, no halo)
  decBlob(D, x + rad * 0.12, z + rad * 0.1, rad * 0.62, y + 0.001, decCol(0x9ccd6c), 0.5, 0, r, MID.flat, 0.85, r() * 3, 12, 0.5);
  for (let i = 0, n = 6 + ((r() * 7) | 0); i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * rad * 0.78; decTuft(D, x + Math.cos(a) * d, z + Math.sin(a) * d, 0.9 + r() * 0.5, y + 0.002, DEC_GRN, r, MID.flat); }
  for (let i = 0, n = 4 + ((r() * 6) | 0); i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * rad * 0.7, c = DEC_FLOWER[(r() * DEC_FLOWER.length) | 0], fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d; decBlob(D, fx, fz, 0.07 + r() * 0.04, y + 0.003, c, 1, 1, r, MID.flat, 1, 0, 6, 0); }
  if (DEC_LEAF) bedTufts(DEC_LEAF, x, z, rad); // style5 Y1: + small upright tufts on the bed
}
// per-tile painted ground detail (yard / grove / plaza / town / market): pebble clusters, grass beds with flowers, loose tufts, wheel tracks (towns and markets get ruts along their street in bakeStreet)
const DEC_STRAW = [0xcdbf6a, 0xd8c978, 0xb8b45e].map(decCol), DEC_DIRT = [0xcd8a5e, 0xc4805a, 0xd49668].map(decCol), DEC_DIRT_DK = decCol(0x9a5c3e), DEC_CRACK = decCol(0x6e4030), DEC_MEADOW = [0x93c569, 0x8cc062, 0x9ccb6e].map(decCol);
const DEC_CONF = [0xff8fb0, 0xffd84a, 0x5fc4b2, 0xc4a8ff, 0xfff6e6, 0xff9a6a].map(decCol);
function decDirt(D, x, z, rad, y, r) { // style4 X2: a painted rust-dirt patch (soft edge, a darker inner patch, a few pebbles)
  decPatch(D, x, z, rad, y, DEC_DIRT[(r() * 3) | 0], DEC_DIRT_DK, 0.88, r, MID.dirt, 0.8 + r() * 0.2, r() * 3, 22); // style5 Y1: crisp edge + darker outline
  decBlob(D, x + rad * 0.1, z - rad * 0.08, rad * 0.55, y + 0.001, DEC_DIRT_DK, 0.16, 0, r, MID.dirt, 0.8, r() * 3, 10, 0.5);
  { // style7 W1 (review #1, the "oil stain"): a dry-clay look = thin dark cracks wandering out from the middle (own rng: the layout of everything else in the tile is unchanged)
    const q = rngFrom((Math.round(x * 53) * 7919 + Math.round(z * 31) * 104729 + 17) >>> 0), nC = 4 + ((q() * 3) | 0);
    for (let k = 0; k < nC; k++) {
      let a = q() * 6.28; const pts = [];
      for (let t = 0; t < 5; t++) { a += (q() - 0.5) * 0.7; const rr = rad * (0.1 + t * 0.19); pts.push([x + Math.cos(a) * rr, z + Math.sin(a) * rr, t === 4 ? 0.3 : 1]); }
      decRibbon(D, pts, 0.012, 0.016, y + 0.0015, DEC_CRACK, 0.85, MID.dirt);
    }
  }
  decPebbles(D, x, z, rad * 0.6, 2 + ((r() * 3) | 0), y + 0.002, r);
}
function decFleck(D, x, z, y, r) { // a party fleck: a tiny confetti rectangle lying on the ground
  const rot = r() * 3.14, cr = Math.cos(rot), sr = Math.sin(rot), w = 0.07 + r() * 0.05, h = 0.03, c = DEC_CONF[(r() * DEC_CONF.length) | 0];
  const a = [x - cr * w + sr * h, z - sr * w - cr * h], b = [x + cr * w + sr * h, z + sr * w - cr * h], d = [x + cr * w - sr * h, z + sr * w + cr * h], e = [x - cr * w - sr * h, z - sr * w + cr * h];
  decTri(D, a, b, d, y, c, 1, 1, 1, MID.flat); decTri(D, a, d, e, y, c, 1, 1, 1, MID.flat);
}
// per-tile painted ground detail. style3 W2: pebble clusters, grass beds with flowers, loose tufts, wheel tracks (towns and markets get ruts along their street in bakeStreet).
// style4 X2 (review: "no empty tan within 25 m"): a SECOND pass with its own rng (so the first pass keeps its layout): wide soft meadow patches, more grass beds, rust-dirt patches with pebbles, straw tufts, party flecks;
// canyon / mesa tiles get a light set (dirt, pebbles, straw, rarely a bed). Everything is flat vertex-alpha decals inside the tile's ONE decal mesh (no extra draw call on tiles that already have it).
function scatterDecals(D, T, cx, cz, seed, blocked) {
  const kd = T.kind, rock = kd === 'canyon' || kd === 'mesa';
  if (!(kd === 'town' || kd === 'market' || kd === 'plaza' || kd === 'yard' || kd === 'grove' || rock)) return;
  const r = rngFrom(seed ^ 0x7a31c5), st = D.street, town = kd === 'town' || kd === 'market', lush = kd === 'grove' ? 1.0 : kd === 'yard' ? 0.8 : kd === 'plaza' ? 0.6 : rock ? 0.25 : 0.4;
  const okAt = (x, z, m) => !blocked(x, z, m + (town ? 1.8 : 0.3)) && !(st && Math.abs((st.alongX ? z : x) - st.c) < st.hw + m * 0.5) && Math.abs(x) < 10.8 && Math.abs(z) < 10.8;
  const spot = (m) => { for (let k = 0; k < 10; k++) { const x = (r() - 0.5) * 21, z = (r() - 0.5) * 21; if (okAt(x, z, m)) return [x, z]; } return null; };
  if (!rock) {
    for (let i = 0, n = (r() < 0.45 + lush * 0.4 ? 1 : 0) + (r() < lush * 0.55 ? 1 : 0); i < n; i++) { const rad = 1.3 + r() * 1.7, p = spot(rad); if (p) decBed(D, p[0], p[1], rad, DECY, r); }
    for (let i = 0, n = 1 + ((r() * 2) | 0); i < n; i++) { const p = spot(0.8); if (p) decPebbles(D, p[0], p[1], 0.7 + r() * 0.5, 8 + ((r() * 8) | 0), DECY, r); }
    for (let i = 0, n = Math.round((4 + r() * 5) * lush); i < n; i++) { const p = spot(0.3); if (p) decTuft(D, p[0], p[1], 1 + r() * 0.6, DECY, DEC_GRN, r, MID.flat); }
    if (!town && r() < 0.55) { // a wheel track crossing the tile: a pale dirt band with two darker ruts, kept clear of every solid
      for (let at = 0; at < 4; at++) {
        const ang = r() * Math.PI, ox = (r() - 0.5) * 9, oz = (r() - 0.5) * 9, dx = Math.cos(ang), dz = Math.sin(ang), wob = r() * 6, pts = []; let ok = true;
        for (let t = -12; t <= 12.01 && ok; t += 1.5) { const w = Math.sin(t * 0.33 + wob) * 0.55, x = ox + dx * t - dz * w, z = oz + dz * t + dx * w; if (Math.abs(x) < 11 && Math.abs(z) < 11 && blocked(x, z, 1.0)) ok = false; pts.push([x, z, Math.max(0, Math.min(1, (11.5 - Math.abs(t)) / 3.5)), -dz, dx]); }
        if (!ok) continue;
        decRibbon(D, pts, 0.7, 0.12, DECY, decCol(0xcfae82), 0.6, MID.dirt); // style5 Y1: crisp ~12 cm edge (was a 0.55 m airbrushed fade)
        for (const sd of [-1, 1]) decRibbon(D, pts.map((p) => [p[0] + p[3] * sd * 0.5, p[1] + p[4] * sd * 0.5, p[2]]), 0.09, 0.13, DECY + 0.002, decCol(0x7a5a3c), 0.45, MID.dirt);
        break;
      }
    }
  }
  const r2 = rngFrom(seed ^ 0x3c91e7), spot2 = (m) => { for (let k = 0; k < 12; k++) { const x = (r2() - 0.5) * 21, z = (r2() - 0.5) * 21; if (okAt(x, z, m)) return [x, z]; } return null; };
  if (!rock) {
    for (let i = 0, n = town ? (r2() < 0.5 ? 1 : 0) : 1 + (r2() < lush * 0.6 ? 1 : 0); i < n; i++) { const rad = 2.4 + r2() * 1.8, p = spot2(rad * 0.7); if (p) { r2(); r2(); r2(); r2(); r2(); } } // style8 V1 (review #10): the wide soft meadow wash (a pale translucent halo around the crisp patches) is gone; its 5 r2() draws are still consumed so the tile layout is unchanged
    for (let i = 0, n = (town ? 0 : 1) + (r2() < lush ? 1 : 0) + (r2() < 0.35 ? 1 : 0); i < n; i++) { const rad = 1.2 + r2() * 1.3, p = spot2(rad); if (p) decBed(D, p[0], p[1], rad, DECY, r2); }
  } else if (r2() < 0.3) { const rad = 1.0 + r2() * 1.0, p = spot2(rad); if (p) decBed(D, p[0], p[1], rad, DECY, r2); }
  for (let i = 0, n = (r2() < (rock ? 0.7 : 0.65) ? 1 : 0) + (r2() < 0.3 ? 1 : 0); i < n; i++) { const rad = 1.0 + r2() * 1.0, p = spot2(rad); if (p) decDirt(D, p[0], p[1], rad, DECY, r2); }
  if (rock) for (let i = 0, n = 1 + ((r2() * 2) | 0); i < n; i++) { const p = spot2(0.8); if (p) decPebbles(D, p[0], p[1], 0.7 + r2() * 0.5, 5 + ((r2() * 4) | 0), DECY, r2); }
  for (let i = 0, n = Math.round((4 + r2() * 5) * (0.5 + lush * 0.8)); i < n; i++) { const p = spot2(0.3); if (p) decTuft(D, p[0], p[1], 1.1 + r2() * 0.7, DECY, i % 3 ? DEC_STRAW : DEC_GRN, r2, MID.flat); }
  for (let i = 0, n = rock ? 5 : 10 + ((r2() * 12) | 0); i < n; i++) { const p = spot2(0.2); if (p) decFleck(D, p[0], p[1], DECY + 0.003, r2); }
}

// ---------------- the lobby plaza. style3 W2: a PAINTED cake-top floor (was one flat violet slab with orange ticks): pink icing border, teal / cream polar tiles, a lilac band with a ring of small bulbs, a cream / mint
// checker, a butter / pink rosette, confetti inlay, and a soft light pool (warm centre glow, darker rim). All decals are flat (<= 0.07 m: heroes stand on it).
const STAGE_PADS = [-3.3, -1.1, 1.1, 3.3]; // x of the four hero pedestals (z = 6.2 where the lobby spawns the roaming heroes)
function bakeStart(B, G, D) {
  B.frame(0, 0, 0); B.mid = MID.stone;
  B.rev(gumProf(9.5, 0.03, 0.6), 48, 0, 0, 0, 0xcdb48a);
  B.mid = MID.flat; B.rev(gumProf(8.9, 0.045, 0.6), 48, 0, 0, 0, 0xcbb8d8); B.rev(gumProf(6.0, 0.055, 0.6), 48, 0, 0, 0, 0xdccde6); // base = the grout colour between the painted tiles
  const Y = 0.064, TAU = Math.PI * 2, F = MID.flat, r = rngFrom(0x5eed77), C = decCol;
  const TEAL = C(0x5fc4b2), CREAM = C(0xf8ead0), PINK = C(0xf49bb7), LILAC = C(0xb5a1e4), BUTTER = C(0xf8d268), MINT = C(0xa4e0cd), WHITE = C(0xffffff);
  decSector(D, 8.52, 8.88, 0, TAU, 64, Y, PINK, 1, 1, F); // icing border
  { const N = 48, m = 0.012; for (let i = 0; i < N; i++) decSector(D, 7.55, 8.42, i / N * TAU + m, (i + 1) / N * TAU - m, 2, Y, i % 2 ? CREAM : TEAL, 1, 1, F); } // teal / cream tiles
  decSector(D, 6.95, 7.45, 0, TAU, 64, Y, LILAC, 1, 1, F); // lilac band (the bulbs sit on it)
  { const N = 24, m = 0.02; for (let ring = 0; ring < 2; ring++) for (let i = 0; i < N; i++) decSector(D, 5.12 + ring * 0.95, 5.96 + ring * 0.95, i / N * TAU + m, (i + 1) / N * TAU - m, 2, Y, (i + ring) % 2 ? CREAM : MINT, 1, 1, F); } // cream / mint checker
  decSector(D, 4.9, 5.06, 0, TAU, 64, Y, PINK, 1, 1, F);
  decSector(D, 0, 4.8, 0, TAU, 64, Y, CREAM, 1, 1, F); // cake top
  decSector(D, 3.55, 3.8, 0, TAU, 64, Y, BUTTER, 1, 1, F); decSector(D, 2.3, 2.5, 0, TAU, 64, Y, LILAC, 1, 1, F);
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; decBlob(D, Math.cos(a) * 1.25, Math.sin(a) * 1.25, 0.6, Y, i % 2 ? BUTTER : PINK, 1, 1, r, F, 0.5, a, 12, 0); } // rosette petals
  decBlob(D, 0, 0, 0.72, Y, PINK, 1, 1, r, F, 1, 0, 14, 0); decBlob(D, 0, 0, 0.34, Y, CREAM, 1, 1, r, F, 1, 0, 12, 0);
  const cf = [PINK, BUTTER, TEAL, LILAC, WHITE, MINT]; // confetti inlay
  for (let i = 0; i < 120; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * 8.3, x = Math.cos(a) * d, z = Math.sin(a) * d, c = cf[(r() * cf.length) | 0], rot = r() * 3.14;
    if (r() < 0.5) decBlob(D, x, z, 0.07 + r() * 0.04, Y, c, 1, 1, r, F, 1, 0, 6, 0);
    else { const cr = Math.cos(rot), sr = Math.sin(rot), w = 0.1 + r() * 0.06, h = 0.035; decTri(D, [x - cr * w - -sr * h, z - sr * w - cr * h], [x + cr * w - -sr * h, z + sr * w - cr * h], [x + cr * w + -sr * h, z + sr * w + cr * h], Y, c, 1, 1, 1, F); decTri(D, [x - cr * w - -sr * h, z - sr * w - cr * h], [x + cr * w + -sr * h, z + sr * w + cr * h], [x - cr * w + -sr * h, z - sr * w + cr * h], Y, c, 1, 1, 1, F); }
  }
  decSector(D, 3.8, 8.9, 0, TAU, 64, Y, C(0x5a4a96), 0, 0.3, F); // soft light pool: the rim falls off into a cool shade ...
  decSector(D, 0, 5.4, 0, TAU, 48, Y, C(0xfff2cf), 0.32, 0, F);   // ... and a warm glow in the middle
  G.mid = MID.flat;
  for (let k = 0; k < 32; k++) { const a = k / 32 * TAU; G.l(TPL.sphH, Math.cos(a) * 7.2, 0.03, Math.sin(a) * 7.2, 0.1, 0.075, 0.1, k % 2 ? 0xffd9a0 : 0xff9ec8); } // a ring of small bulbs (was 24 orange ticks + orange / pink rings)
}
// stage dressing, visible only in the lobby (world.setLobbyStage): a curved dark-blue backdrop behind the heroes, a glowing cyan pedestal under each hero spot, soft spotlight cones
function buildStage(cx, cz, pads) {
  const g = new THREE.Group(); g.name = 'lobbyStage';
  const R = 10.6, H = 8.5, NA = 28, NY = 6, P = [], C = [], I = [];
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NA; i++) {
    const th = Math.PI * (0.1 + 0.8 * i / NA), x = R * Math.cos(th), z = -R * Math.sin(th) + 1.5, y = H * j / NY, v = y / H;
    P.push(x, y, z);
    const glow = Math.exp(-Math.pow(x / 6.0, 2)) * Math.pow(1 - v, 1.4), edge = Math.exp(-Math.pow((y - 0.05) / 0.12, 2));
    C.push(0.06 + 0.24 * Math.pow(1 - v, 1.5) + 0.55 * glow + edge * 0.1, 0.035 + 0.05 * (1 - v) + 0.17 * glow + edge * 0.05, 0.19 + 0.3 * (1 - v) + 0.3 * glow + edge * 0.15); // style2V3: indigo -> violet -> rose glow behind the heroes (was a flat navy curtain)
  }
  for (let j = 0; j < NY; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + 1, c = a + NA + 1, d = c + 1; I.push(a, b, c, b, d, c); }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); bg.setIndex(I);
  const back = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
  back.raycast = () => {}; g.add(back);
  const fadeTex = canvasTex(8, 64, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#000'); gr.addColorStop(0.55, '#4d4d4d'); gr.addColorStop(1, '#fff'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
  const beamMat = (col, op) => new THREE.MeshBasicMaterial({ color: col, alphaMap: fadeTex, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const colGeo = new THREE.CylinderGeometry(0.62, 0.95, 4.2, 20, 1, true).translate(0, 2.1, 0), coneGeo = new THREE.CylinderGeometry(0.05, 1.5, 9, 20, 1, true).translate(0, 4.5, 0);
  const glowG = new Bake(); glowG.frame(0, 0, 0);
  const padPoolTex = canvasTex(128, 128, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
  const padPoolGeo = new THREE.PlaneGeometry(4.8, 4.8).rotateX(-Math.PI / 2), padPoolMat = [0xff7fc4, 0x6fd8ff, 0xffd45a, 0x9af0b0].map((col) => new THREE.MeshBasicMaterial({ map: padPoolTex, color: col, transparent: true, opacity: 0.5, depthWrite: false, fog: false, toneMapped: false }));
  const bm1 = beamMat(0xff8fd0, 0.14), bm2 = beamMat(0xcfeeff, 0.035); // style2V3: warm pink light columns (were cyan)
  for (const p of pads) {
    const x = p.x - cx, z = p.z - cz;
    glowG.rev([[0.98, 0.05, 0, 1], [1.12, 0.05, 0, 1]], 40, x, 0, z, 0xffb347); // outer halo ring
    glowG.rev([[0.0, 0.052, 0, 1], [0.9, 0.052, 0, 1]], 40, x, 0, z, 0xff7ac0);   // lit disc
    glowG.rev([[0.62, 0.054, 0, 1], [0.7, 0.054, 0, 1]], 40, x, 0, z, 0xfff0c0);  // bright inner ring
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; glowG.l(TPL.sphH, x + Math.cos(a) * 1.3, 0.04, z + Math.sin(a) * 1.3, 0.07, 0.055, 0.07, k % 2 ? 0xffc27a : 0xff8fc0); } // style3 W2: small bulbs (were orange ticks)
    // style4 X3: no more translucent light columns / cones (additive pink on the pale plaza read as grey dirty glass over the sandbags and the floor): a soft COLOURED light pool under each hero pad instead (alpha radial gradient, normal blending)
    const pl = new THREE.Mesh(padPoolGeo, padPoolMat[pads.indexOf(p) % padPoolMat.length]); pl.position.set(x, 0.038, z); pl.raycast = () => {}; pl.renderOrder = 3; g.add(pl);
  }
  const poolTex = canvasTex(128, 128, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.45, '#8c8c8c'); gr.addColorStop(1, '#000000'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
  { // style3 W2: a soft round LIGHT POOL under the four heroes (additive radial gradient) instead of a flat dark floor
    const xs = pads.map((p) => p.x - cx), zs = pads.map((p) => p.z - cz), mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2, wx = Math.max(...xs) - Math.min(...xs);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: poolTex, color: 0xffc4a8, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    pool.scale.set(wx + 6.5, 1, 5.2); pool.position.set(mx, 0.066, mz); pool.raycast = () => {}; pool.renderOrder = 4; g.add(pool);
  }
  const gm = glowG.build(); if (gm) { const gmat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); gmat.color.setScalar(2.2); /* HDR: the pedestals bloom */ const m = new THREE.Mesh(gm, gmat); m.raycast = () => {}; g.add(m); }
  let drs = null; try { drs = R3S.dressStage(g, { R, z0: 1.5, canvasTex }); } catch (e) { drs = null; } // style2V3: bunting, HAPPY BIRTHDAY banner, bokeh lights, balloons
  g.userData.dispose = () => { bg.dispose(); fadeTex.dispose(); poolTex.dispose(); colGeo.dispose(); coneGeo.dispose(); padPoolTex.dispose(); padPoolGeo.dispose(); padPoolMat.forEach((m) => m.dispose()); if (gm) gm.dispose(); if (drs) drs.dispose(); };
  return g;
}

// ---------------- dirt streets (decals), pebbles / sagebrush / agave / grass tufts, string lights, billboards, windmill wheel
function bakeStreet(D, T, cx, cz, seed) {
  const pts = [];
  if (T.kind === 'market') { for (const p of (T.props || [])) if (p.t === 'stall') pts.push([p.x - cx, p.z - cz, p.x - cx, p.z - cz]); }
  else if (T.kind === 'town') for (const h of (T.houses || [])) { const dz = houseDoorSide(h, T); pts.push([h.x - cx, h.z - cz + dz * (h.d / 2 + 0.3), h.x - cx, h.z - cz + dz * (h.d / 2 + 2.2)]); }
  if (!pts.length) return;
  const xs = pts.map(p => p[2]), zs = pts.map(p => p[3]);
  const alongX = (Math.max(...xs) - Math.min(...xs)) >= (Math.max(...zs) - Math.min(...zs));
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const c = Math.max(-6.5, Math.min(6.5, alongX ? mean(zs) : mean(xs)));
  // style2 V2: the street / door paths are smooth ribbons with FEATHERED edges (vertex alpha in aFx.w, transparent decal material) instead of stepped boxes = no cut-paper stair edges
  const COLR = 0xa98058, Y = 0.02, wdt = T.kind === 'market' ? 3.6 : 2.7, FR = 0.16, col = new THREE.Color(COLR); // style5 Y1: FR 0.7 -> 0.16: a crisp painted street edge, not an airbrush smear
  D.frame(0, 0, 0); D.mid = MID.dirt;
  const tri = (p, q, r) => {
    if ((q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]) < 0) { const t = q; q = r; r = t; } // keep the face pointing up
    for (const v of [p, q, r]) { D.p.push3(v[0], Y, v[1]); D.n.push3(0, 1, 0); D.c.push3(col.r, col.g, col.b); D.f.push4(0, MID.dirt, 255, v[2]); }
  };
  const strip = (secs) => { for (let i = 0; i < secs.length - 1; i++) for (let k = 0; k < 3; k++) { const a0 = secs[i][k], a1 = secs[i][k + 1], b0 = secs[i + 1][k], b1 = secs[i + 1][k + 1]; tri(a0, a1, b1); tri(a0, b1, b0); } };
  { const secs = [], SEG = 24, A0 = -12, A1 = 12; // main street along its axis: gentle wobble, slowly varying width, soft fade over the last metre at both tile edges
    for (let i = 0; i <= SEG; i++) {
      const al = A0 + (A1 - A0) * i / SEG, o = Math.sin(al * 0.31 + seed) * 0.3, hw = wdt / 2 + 0.2 * Math.sin(al * 0.7 + seed * 1.3), t0 = c + o, k = i === 0 || i === SEG ? 0 : (i === 1 || i === SEG - 1 ? 0.6 : 1);
      const P = (t, a) => (alongX ? [al, t, a * k] : [t, al, a * k]);
      secs.push([P(t0 - hw - FR, 0), P(t0 - hw, 255), P(t0 + hw, 255), P(t0 + hw + FR, 0)]);
    }
    strip(secs);
    for (const sd of [-1, 1]) { // style3 W2: two thin darker wheel ruts along the street (feathered)
      const rp = [];
      for (let i = 0; i <= SEG; i++) { const al = A0 + (A1 - A0) * i / SEG, o = Math.sin(al * 0.31 + seed) * 0.3, t = c + o + sd * 0.62, m = i === 0 || i === SEG ? 0 : (i === 1 || i === SEG - 1 ? 0.55 : 1); rp.push(alongX ? [al, t, m] : [t, al, m]); }
      decRibbon(D, rp, 0.1, 0.14, Y + 0.004, decCol(0x7a5a3c), 0.42, MID.dirt);
    }
    D.street = { alongX, c, hw: wdt / 2 + 1.0 };
  }
  for (const p of pts) { // a short path from each door (or stall) to the street
    const hw = 0.72, A = alongX ? p[3] : p[2], B = c, lat = alongX ? p[2] : p[3];
    if (Math.abs(A - B) < 0.25) continue;
    const secs = [];
    for (let i = 0; i <= 3; i++) {
      const al = A + (B - A) * i / 3;
      const P = (l, a) => (alongX ? [lat + l, al, a] : [al, lat + l, a]);
      secs.push([P(-hw - FR * 0.8, 0), P(-hw, 255), P(hw, 255), P(hw + FR * 0.8, 0)]);
    }
    strip(secs);
  }
}
function bakeScatter(B, L, T, cx, cz, seed, D) {
  if (T.kind === 'start') return;
  const r = rngFrom(seed ^ 0x51ed), sol = T.solids || [];
  const blocked = (x, z, m) => sol.some(s => x > s[0] - cx - m && x < s[3] - cx + m && z > s[2] - cz - m && z < s[5] - cz + m);
  const lush = { grove: 2.0, canyon: 0.45, mesa: 0.6, yard: 1.2 }[T.kind] ?? 1.0;
  B.mid = MID.rock;
  for (let i = 0; i < 12; i++) { // pebbles + a few flat stones
    const x = (r() - 0.5) * 22, z = (r() - 0.5) * 22; if (blocked(x, z, 0.3)) continue;
    const s = 0.1 + r() * 0.18; B.frame(x, z, r() * 6.28);
    B.l(TPL.rockR, 0, -0.02, 0, s * 1.2, s * 0.8, s, [0xc9a77a, 0xb88c64, 0xd2b48a, 0xa97d58][(r() * 4) | 0], r() * 3);
  }
  B.frame(0, 0, 0);
  const free = (m) => { for (let k = 0; k < 8; k++) { const x = (r() - 0.5) * 22, z = (r() - 0.5) * 22; if (!blocked(x, z, m)) return [x, z]; } return null; };
  const nS = Math.round((4 + r() * 3) * lush), sages = [0xffffff, 0xe8f0d8, 0xf2ecd2];
  for (let i = 0; i < nS; i++) { const p = free(0.7); if (p) bush(L, p[0], 0, p[1], 7, 0.3, 0.95, 0.85, FC.sage, sages[(r() * 3) | 0], r, 0.55, 0.45, 0); }
  const nG = Math.round((7 + r() * 5) * lush);
  for (let i = 0; i < nG; i++) { // dry grass tufts: crossed blade cards
    const p = free(0.4); if (!p) continue;
    const dry = mixHex(0xf0e290, 0xc8d27c, r() * 0.5), h = 0.5 + r() * 0.35;
    for (let k = 0; k < 3; k++) L.card(p[0] + (r() - 0.5) * 0.12, 0, p[1] + (r() - 0.5) * 0.12, k * Math.PI / 3 + r(), 0.12, 0.7, h, FC.blade, dry, 0.95, 0.15 + r() * 0.7, p[0], 0.2, p[1]);
  }
  if (T.kind !== 'canyon') for (let i = 0, n = (r() < 0.6 ? 1 : 0) + (T.kind === 'yard' || T.kind === 'plaza' ? 1 : 0); i < n; i++) { const p = free(0.9); if (p) bush(L, p[0], 0, p[1], 12, 0.14, 0.55, 1.05, FC.blade, 0xd8eedc, r, 0.9, 0.2, 0.1); } // agave rosettes
  { // style5 Y1: loose upright tufts across the tile (more on lush tiles), straw-coloured on dry ground
    const rt = rngFrom(seed ^ 0x2b7e15), nT = Math.round(52 * lush) + ((rt() * 16) | 0);
    for (let i = 0; i < nT; i++) { const x = (rt() - 0.5) * 21.5, z = (rt() - 0.5) * 21.5; if (blocked(x, z, 0.3)) continue; groundTuft(L, x, z, rt, rt() < 0.45 * Math.min(1, lush) ? TUFT_GRN : TUFT_DRY); }
  }
  DEC_LEAF = L;
  try { if (D) scatterDecals(D, T, cx, cz, seed, blocked); } finally { DEC_LEAF = null; } // style3 W2: painted pebbles / grass beds / tufts / tracks (own rng, after the 3D scatter so its layout is unchanged)
  B.swf = null;
}
function bakeLights(B, G, T, cx, cz) {
  const lamps = (T.props || []).filter(p => p.t === 'lamp').map(p => [p.x - cx, p.z - cz]);
  if (lamps.length < 2) return;
  const cols = [0xffd9a0, 0xffc477, 0xffe4b8, 0xffcf8a, 0xffd0a0];
  const done = new Set();
  let ci = 0;
  B.mid = MID.metal;
  lamps.forEach((a, i) => {
    const near = lamps.map((b, j) => [j, Math.hypot(a[0] - b[0], a[1] - b[1])]).filter(([j, d]) => j !== i && d < 15).sort((u, v) => u[1] - v[1]).slice(0, 2);
    for (const [j, d] of near) {
      const key = Math.min(i, j) + '-' + Math.max(i, j); if (done.has(key)) continue; done.add(key);
      const b = lamps[j], N = 16;
      B.frame(0, 0, 0); G.frame(0, 0, 0);
      for (let k = 0; k <= N; k++) {
        const u = k / N, x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u, y = 4.15 - Math.sin(u * Math.PI) * Math.min(0.9, 0.25 + d * 0.04);
        const sw = Math.sin(u * Math.PI) * 0.8; B.swf = G.swf = () => sw;
        B.l(TPL.box, x, y, z, 0.03, 0.03, 0.03, 0x2a2826);
        if (k % 2 === 1) G.l(TPL.sphT, x, y - 0.1, z, 0.06, 0.08, 0.06, cols[(ci++) % 5]);
      }
    }
  });
  B.swf = G.swf = null;
}
// billboard faces (6 x 3 m panel, 5.6 x 2.6 drawn area): sun-faded painted boards with a worn finish
const BILL = { tex: {}, geo: null, mats: {} };
function billKey(key) { return typeof key === 'string' && key ? 's:' + key.slice(0, 24) : ((((Number(key) || 0) | 0) % 4) + 4) % 4; }
function billTexture(key) {
  const i = billKey(key);
  if (BILL.tex[i]) return i;
  const defs = [['PARTY ARENA', '#9a3b2a', '#ecdcb8', 'ONE CROWN, ONE WINNER'], ['SUPPLY HERE', '#2f5d73', '#ecdcb8', 'DROPS EVERY MINUTE'], ['BIRTHDAY GRILL', '#b5772c', '#ecdcb8', 'CAKE - FIRE - FUN'], ['HAPPY BIRTHDAY!', '#4a6b52', '#ecdcb8', 'AIDEN\'S ARENA']];
  const [t1, bg, fg, t2] = typeof i === 'string' ? [key.slice(0, 24).toUpperCase(), '#3f6a62', '#ecdcb8', 'BIRTHDAY ROYALE'] : defs[i];
  BILL.tex[i] = canvasTex(1024, 480, (c, w, h) => {
    c.fillStyle = '#6b4c2e'; c.fillRect(0, 0, w, h);
    c.fillStyle = bg; c.fillRect(22, 22, w - 44, h - 44);
    c.strokeStyle = fg; c.lineWidth = 6; c.strokeRect(46, 46, w - 92, h - 92);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    let fs = 132; c.font = `900 ${fs}px Impact, "Arial Black", sans-serif`;
    while (c.measureText(t1).width > w - 170 && fs > 40) { fs -= 6; c.font = `900 ${fs}px Impact, "Arial Black", sans-serif`; }
    c.fillStyle = 'rgba(20,12,6,0.55)'; c.fillText(t1, w / 2 + 5, h * 0.42 + 6);
    c.fillStyle = fg; c.fillText(t1, w / 2, h * 0.42);
    c.font = '800 48px "Arial Black", Impact, sans-serif'; c.fillStyle = fg; c.fillText(t2, w / 2, h * 0.78);
    for (let k = 0; k < 520; k++) { c.fillStyle = k % 3 ? 'rgba(235,215,180,0.12)' : 'rgba(40,25,12,0.16)'; c.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 16, 1 + Math.random() * 2); } // weathering
  });
  BILL.mats[i] = new THREE.MeshBasicMaterial({ map: BILL.tex[i], color: 0xd8d2c8 });
  return i;
}
// windmill wheel: 24 pitched steel blades between a hub and two rims (a separate mesh that turns around its z axis)
function bladeGeo() {
  if (AR.blade) return AR.blade;
  const parts = [], m4 = new THREE.Matrix4(), mr = new THREE.Matrix4(), mt = new THREE.Matrix4(), cc = new THREE.Color();
  const dress = (g, hex, id = MID.metal) => { const n = g.attributes.position.count, c = new Float32Array(n * 3), f = new Uint8Array(n * 4); cc.set(hex); for (let i = 0; i < n; i++) { c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; f[i * 4 + 1] = id; f[i * 4 + 2] = 255; } g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aFx', new THREE.BufferAttribute(f, 4, true)); return g; };
  for (let k = 0; k < 24; k++) {
    const g = new THREE.BoxGeometry(0.26, 1.1, 0.025); mr.makeRotationY(0.5); mt.makeTranslation(0, 1.12, 0); m4.makeRotationZ(k / 24 * Math.PI * 2).multiply(mt).multiply(mr); g.applyMatrix4(m4);
    parts.push(dress(g, k % 2 ? 0x9aa3a8 : 0x858d92));
  }
  parts.push(dress(new THREE.TorusGeometry(1.72, 0.028, 4, 36), 0x6a6e70), dress(new THREE.TorusGeometry(0.58, 0.03, 4, 20), 0x6a6e70));
  parts.push(dress(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12).rotateX(Math.PI / 2), 0x4a4a48));
  { const g = new THREE.BoxGeometry(0.03, 3.4, 0.03); for (let k = 0; k < 4; k++) { const gg = g.clone(); gg.applyMatrix4(new THREE.Matrix4().makeRotationZ(k * Math.PI / 4)); parts.push(dress(gg, 0x6a6e70)); } }
  AR.blade = mergeGeometries(parts); AR.blade.computeBoundingSphere();
  return AR.blade;
}

// r5: a GENERATOR, one yield per item, so the live game can bake a tile in ~3 ms slices over several frames (world.update) instead of one 8-18 ms frame per tile;
// buildTileContent() below drives it to the end for the synchronous callers (loading screen, tests).
function bakeSlab(B) { // the red-sandstone keel under the tile, merged into the content mesh (flat arrays of the shared slab geometry)
  if (!AR.slabT) { const g = AR.slabGeo.toNonIndexed(); AR.slabT = { p: g.attributes.position.array, n: g.attributes.normal.array, c: g.attributes.color.array, k: g.attributes.position.count }; }
  const S = AR.slabT, P = B.p, N = B.n, C = B.c, F = B.f;
  for (let i = 0; i < S.k; i++) { P.push3(S.p[i * 3], S.p[i * 3 + 1], S.p[i * 3 + 2]); N.push3(S.n[i * 3], S.n[i * 3 + 1], S.n[i * 3 + 2]); C.push3(S.c[i * 3], S.c[i * 3 + 1], S.c[i * 3 + 2]); F.push4(0, MID.rock, 255, 0); }
}
function* buildTileContentGen(T, cx, cz) {
  BAKE_LITE = _tierLite !== null ? !!_tierLite : QUALITY.mode === 'fast';
  const B = new Bake(), G = new Bake(), D = new Bake(), W = new Bake(), L = new Leaf();
  bakeSlab(B);
  const X = { boards: [], mills: [] };
  const seed = (T.seed | 0) ^ (T.gx * 73856093) ^ (T.gz * 19349663);
  if (T.kind === 'start') { bakeStart(B, G, D); yield; }
  for (const h of (T.houses || [])) { bakeHouse(B, G, W, h, T, cx, cz, D); yield; }
  for (const st of (T.stairs || [])) { bakeStairs(B, st, T, cx, cz); yield; }
  if (T.lm) { bakeLandmark(B, D, T.lm, cx, cz, { TPL, MID, decSector, decCol }); yield; }
  { const a = T.towers || []; for (let i = 0; i < a.length; i++) { bakeTower(B, G, a[i], cx, cz, seed + i, L); yield; } }
  { const a = T.props || []; for (let i = 0; i < a.length; i++) { bakeProp(B, G, a[i], cx, cz, seed + i, X); yield; } }
  { const a = T.trees || [], oasis = T.kind === 'plaza' || T.kind === 'market' || T.kind === 'yard'; for (let i = 0; i < a.length; i++) { bakeTree(B, L, a[i].x - cx, a[i].z - cz, a[i].s || 1, seed + i * 7, oasis ? hashStr(T.k + ':' + i) % 2 === 0 : hashStr(T.k + ':' + i) % 6 === 0); yield; } }
  { const a = T.cacti || []; for (let i = 0; i < a.length; i++) { bakeCactus(B, a[i].x - cx, a[i].z - cz, a[i].s || 1, seed + i * 13); yield; } }
  { const a = T.rocks || []; for (let i = 0; i < a.length; i++) { bakeBoulder(B, a[i].x - cx, a[i].z - cz, a[i].s || 1); yield; } }
  { const a = T.scrap || []; for (let i = 0; i < a.length; i++) { bakeScrap(B, a[i].x - cx, a[i].z - cz, a[i].s || 1, seed + i * 5); yield; } }
  if (T.kind === 'mesa') { // un-owned solid boxes that no prop/tree/rock explains are the red rock formation
    const marks = [...(T.rocks || []), ...(T.trees || []), ...(T.scrap || []), ...(T.props || []), ...(T.towers || []).map(t => ({ x: t.x, z: t.z, s: Math.hypot(t.w, t.d) / 2 }))];
    for (const s of (T.solids || [])) {
      if (s[6] !== -1 && s[6] !== undefined) continue;
      const mx = (s[0] + s[3]) / 2, mz = (s[2] + s[5]) / 2;
      if (marks.some(m => Math.hypot(m.x - mx, m.z - mz) < (m.s || 1) * 1.6 + 0.6)) continue;
      bakeMesaBlock(B, s, cx, cz);
      yield;
    }
  }
  bakeStreet(D, T, cx, cz, seed); yield;
  bakeScatter(B, L, T, cx, cz, seed, D); yield;
  if (T.kind === 'market') { bakeLights(B, G, T, cx, cz); yield; }
  const geo = B.build(); yield;
  const glow = G.build(), decal = D.build(), glass = W.build(), leaf = L.build(); yield;
  return { geo, glow, decal, glass, leaf, ao: B.buildAO(), extras: X };
}
function buildTileContent(T, cx, cz) {
  const it = buildTileContentGen(T, cx, cz); let r;
  do { r = it.next(); } while (!r.done);
  return r.value;
}

function edgeGeometry(sides) { // low sandstone curb blocks along the open edges of a tile
  const B = new Bake(); B.frame(0, 0, 0); B.mid = MID.rock;
  const segs = 6, sl = TILE / segs, band = strataC(5, 0.12);
  for (const side of sides) {
    for (let i = 0; i < segs; i++) {
      const a = -TILE / 2 + i * sl + 0.05, b = a + sl - 0.1, hh = 0.2 + ((i * 5 + side * 3) % 4) * 0.025;
      if (side === 0) B.rbox(a, 0, 11.5, b, hh, 12.0, band, 0.07);
      else if (side === 1) B.rbox(a, 0, -12.0, b, hh, -11.5, band, 0.07);
      else if (side === 2) B.rbox(11.5, 0, a, 12.0, hh, b, band, 0.07);
      else B.rbox(-12.0, 0, a, -11.5, hh, b, band, 0.07);
    }
  }
  return B.build();
}

function disposeChestMesh(m) {
  m.traverse(o => { if (o.isSprite && o.material) o.material.dispose(); }); // geometry + other materials are shared by every chest
}

// style5 Y2: a node that never moves stops recomputing its local + world matrix each frame (three.js only skips a node when matrixAutoUpdate is off and nothing above it changed). The next
// updateMatrixWorld still computes it ONCE (updateMatrix() flags matrixWorldNeedsUpdate). Nodes with userData.dyn stay animated; anything that moves a frozen node later must call node.updateMatrix().
function freezeTree(o) {
  if (!(o.userData && o.userData.dyn)) { o.updateMatrix(); o.matrixAutoUpdate = false; }
  for (let i = 0; i < o.children.length; i++) freezeTree(o.children[i]);
  return o;
}
export function buildWorld(scene, map, opts) {
  const A = arenaShared();
  const models = (opts && (opts.models || opts)) || {};
  const root = new THREE.Group();
  root.matrixAutoUpdate = false; // style5 Y2: the tile root sits at the origin for good
  scene.add(root);
  const world = {
    root, tiles: new Map(), list: [], solidBoxes: [], solidVer: 0, colliders: [], chests: new Map(), clouds: [], water: null, time: 0,
    lobbyPads: STAGE_PADS.map((x) => ({ x, z: 6.2 })), lite: _tierLite !== null ? _tierLite : QUALITY.mode === 'fast', stageOn: true,
  };
  const byNum = new Map(), pending = new Map(), bakeQ = [];
  const BAKE = { ms: 0, n: 0 };
  { // perf-bisect (style5): a hidden 1-triangle mesh carrying the fading content material, so compile / compileAsync (world warm-up, tier switches) links that program up front instead of at the first frame a camera meets a tree
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9), 3)); g.setAttribute('aFx', new THREE.BufferAttribute(new Uint8Array(12), 4, true));
    const w = new THREE.Mesh(g, A.M(world.lite).contentF); w.raycast = () => {}; w.visible = false; w.name = 'camFade warm-up (hidden)'; root.add(w); world.warmFade = w; // (noRay is declared further down: not usable here)
  }
  world.bakeStats = BAKE; world.bakeQueue = bakeQ;
  world.flushBake = () => { world.curBake = null; while (bakeQ.length) bakeQ.pop().bake(); };
  const exists = (gx, gz) => { const t = byNum.get(nkey(gx, gz)); return !!t && !t.falling; };
  const noRay = (m) => { m.raycast = () => {}; return m; };

  function refreshEdges(t) {
    if (t.edge) { t.group.remove(t.edge); t.edge.geometry.dispose(); t.edge = null; }
    const sides = [];
    if (!exists(t.gx, t.gz + 1)) sides.push(0);
    if (!exists(t.gx, t.gz - 1)) sides.push(1);
    if (!exists(t.gx + 1, t.gz)) sides.push(2);
    if (!exists(t.gx - 1, t.gz)) sides.push(3);
    const g = sides.length ? edgeGeometry(sides) : null;
    if (g) { t.edge = noRay(new THREE.Mesh(g, A.M(world.lite).edge)); t.edge.userData.wk = 'edge'; t.edge.castShadow = false; t.edge.receiveShadow = true; t.group.add(freezeTree(t.edge)); }
  }
  let bulkClear = false; // r5: set while clearTiles() drops everything: no neighbour edge strips are rebuilt for tiles that are about to vanish too
  function refreshNeighbours(gx, gz) {
    if (bulkClear) return;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = byNum.get(nkey(gx + dx, gz + dz)); if (n) refreshEdges(n); }
  }
  function dropSolids(t) {
    if (t.solidsGone) return;
    t.solidsGone = true;
    if (t.solids.length) { const set = new Set(t.solids); let j = 0; for (let i = 0; i < world.solidBoxes.length; i++) if (!set.has(world.solidBoxes[i])) world.solidBoxes[j++] = world.solidBoxes[i]; world.solidBoxes.length = j; world.solidVer++; }
    if (t.colliders.length) { const set = new Set(t.colliders); let j = 0; for (let i = 0; i < world.colliders.length; i++) if (!set.has(world.colliders[i])) world.colliders[j++] = world.colliders[i]; world.colliders.length = j; }
  }

  function addPads(t, cx, cz) { // R2: the lobby stage (dark-blue backdrop, glowing cyan pedestals, spotlight cones); hidden in a match (world.setLobbyStage)
    const stage = buildStage(cx, cz, world.lobbyPads);
    stage.visible = world.stageOn; t.group.add(stage); t.pads = stage;
  }

  world.addTile = (T) => {
    if (!T || !T.k) return;
    if (world.tiles.has(T.k)) world.removeTile(T.k);
    const cx = T.gx * TILE, cz = T.gz * TILE;
    const group = new THREE.Group();
    group.position.set(cx, 0, cz); group.updateMatrix(); group.matrixAutoUpdate = false; // style5 Y2: a tile only recomputes its matrix when world.update moves it (rise / warn shake / fall)
    const t = { k: T.k, gx: T.gx, gz: T.gz, kind: T.kind, T, group, cx, cz, state: 'solid', appearAt: T.appearAt || 0, warnAt: T.warnAt || 0, dropAt: T.dropAt || 0,
      solids: [], colliders: [], chestIds: [], geos: [], edge: null, pads: null, falling: false, solidsGone: false, vis0: true,
      ph: Math.random() * 6.28, tx: Math.random() < 0.5 ? -1 : 1, tz: Math.random() < 0.5 ? -1 : 1 };
    const sch = pending.get(T.k);
    if (sch) { t.warnAt = sch[0]; t.dropAt = sch[1]; pending.delete(T.k); }
    const M0 = A.M(world.lite);
    const ground = noRay(new THREE.Mesh(A.groundGeo, M0.ground)); ground.receiveShadow = true; ground.userData.wk = 'ground'; ground.renderOrder = 1; // style5 Y2: drawn AFTER every other opaque mesh (renderOrder 0), so early-Z skips the ground fragments hidden behind houses / props / heroes (same picture, less fragment work)
    const slab = new THREE.Group(); slab.name = 'slab (merged into the content mesh)';
    const flash = noRay(new THREE.Mesh(A.groundGeo, A.flashMat)); flash.position.y = 0.04; flash.visible = false;
    group.add(freezeTree(ground), freezeTree(slab), freezeTree(flash));
    t.flash = flash;
    const bakeContent = (built) => {
    const MC = A.M(world.lite);
    if (built.geo) { const m = noRay(new THREE.Mesh(built.geo, MC.content)); m.userData.wk = 'content'; m.castShadow = true; m.receiveShadow = true; group.add(m); t.geos.push(built.geo); t.contentMesh = m; /* perf-bisect: material swapped by world.camFadeGate */ shadowLod(m); /* style7 W3: shadow-pass triangle LOD (render pipeline, see shadowLod) */ }
    t.hasTrees = !!(T.trees && T.trees.length);
    if (built.leaf) { const m = noRay(new THREE.Mesh(built.leaf, MC.leaf)); m.userData.wk = 'leaf'; t.leafMesh = m; QUALITY.noAO.push(m); /* the GTAO normal pass has no alpha cut-out: keep the cards out of it */ m.castShadow = !world.lite && t.hasTrees; m.receiveShadow = true; if (world.lite) built.leaf.setDrawRange(0, built.leaf.userData.liteIdx); group.add(m); t.geos.push(built.leaf); }
    if (built.glass) { const m = noRay(new THREE.Mesh(built.glass, MC.glass)); m.userData.wk = 'glass'; m.renderOrder = 3; group.add(m); t.geos.push(built.glass); t.glassMesh = m; }
    t.farMeshes = t.glassMesh ? [t.glassMesh] : [];
    if (built.glow) { const m = noRay(new THREE.Mesh(built.glow, A.glowMat)); group.add(m); t.geos.push(built.glow); t.farMeshes.push(m); }
    if (built.ao) { const m = noRay(new THREE.Mesh(built.ao, A.aoMat)); m.renderOrder = 1; group.add(m); t.aoGeo = built.ao; t.farMeshes.push(m); }
    if (built.decal) { const m = noRay(new THREE.Mesh(built.decal, MC.decal)); m.userData.wk = 'decal'; m.receiveShadow = true; group.add(m); t.geos.push(built.decal); t.farMeshes.push(m); }
    for (const b of built.extras.boards) { // billboard faces (canvas text), one tiny mesh each side
      const bk = billTexture(b.text);
      const bg = new THREE.Group(); bg.position.set(b.x, 7.0, b.z); bg.rotation.y = b.rot;
      const f = noRay(new THREE.Mesh(A.billGeo, BILL.mats[bk])); f.position.z = 0.205;
      const k = noRay(new THREE.Mesh(A.billGeo, BILL.mats[bk])); k.position.z = -0.205; k.rotation.y = Math.PI;
      bg.add(f, k); group.add(bg);
    }
    for (const w of built.extras.mills) { // windmill blades: one merged mesh that turns slowly
      const hg = new THREE.Group(); hg.position.set(w.x, 7.7, w.z); hg.rotation.y = w.rot;
      const hub = new THREE.Group(); hub.position.z = 0.98; hub.userData.dyn = true; // turns every frame (world.update)
      const bl = noRay(new THREE.Mesh(bladeGeo(), MC.slab)); bl.userData.wk = 'slab'; bl.castShadow = true; hub.add(bl); hg.add(hub); group.add(hg);
      t.mills.push({ hub, ph: Math.random() * 6.28 });
    }
    };
    t.baked = false; t.mills = [];
    const finishBake = (built) => {
      t.baked = true; t.gen = null; const a = performance.now(), n0 = group.children.length; bakeContent(built);
      for (let i = n0; i < group.children.length; i++) freezeTree(group.children[i]); // style5 Y2: baked content never moves
      if (n0 > 3) { const added = group.children.splice(n0, group.children.length - n0); group.children.splice(3, 0, ...added); } // keep the child order of a synchronous build (content right after ground / slab / flash)
      BAKE.ms += performance.now() - a; BAKE.n++; if (t.group.parent) refreshEdges(t);
      if (t.hideUntilBaked) { t.hideUntilBaked = false; t.revealT0 = performance.now(); } // the finished tile rises into place (see update) instead of popping in
    };
    // r5: the bake runs in slices (buildTileContentGen yields once per house / prop / tree ...): bakeStep(ms) works for about ms and returns true when the tile is complete
    t.bake = () => { if (t.baked) return; if (!t.gen) t.gen = buildTileContentGen(T, cx, cz); let r; do { r = t.gen.next(); } while (!r.done); finishBake(r.value); };
    t.bakeStep = (ms) => {
      if (t.baked) return true;
      if (!t.gen) t.gen = buildTileContentGen(T, cx, cz);
      const a = performance.now(); let r;
      do { r = t.gen.next(); } while (!r.done && performance.now() - a < ms);
      BAKE.ms += performance.now() - a;
      if (!r.done) return false;
      finishBake(r.value); return true;
    };
    // r4: in the live game (update() has run) a tile's merged content (8-18 ms each) is baked in the background, nearest first, instead of 20 tiles in one frame; the loading-screen build and tests bake in place.
    // r5: a queued tile that is not right next to the camera stays hidden until its content is baked (no bare sand tile that gets its houses a moment later) and then rises in over 450 ms.
    if (world.deferBake !== false && world.time > 0 && T.kind !== 'start') {
      const cam = QUALITY.camera;
      t.hideUntilBaked = !cam || Math.hypot(cx - cam.position.x, cz - cam.position.z) > TILE * 1.5;
      bakeQ.push(t);
    } else t.bake();
    for (const s of (T.solids || [])) {
      world.solidBoxes.push(s); world.solidVer++; t.solids.push(s);
      const m = new THREE.Mesh(A.unitBox, A.hidden);
      m.position.set((s[0] + s[3]) / 2, (s[1] + s[4]) / 2, (s[2] + s[5]) / 2);
      m.scale.set(s[3] - s[0], s[4] - s[1], s[5] - s[2]);
      m.updateMatrix(); m.matrixWorld.copy(m.matrix);
      m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false;
      m.userData.solid = true; m.userData.tile = T.k; m.userData.sb = s; // style5 Y2: its box, for the ray pre-filter in game.js rayTargets
      world.colliders.push(m); t.colliders.push(m);
    }
    for (const c of (T.chests || [])) {
      const m = makeChest(models, !!(c.gold || c.variant === 'gold'), c.variant === 'pinata' ? 'pinata' : 'chest');
      m.position.set(c.x - cx, c.y || 0, c.z - cz); // tile-local; world position is in userData.wpos
      m.userData.wpos = { x: c.x, y: c.y || 0, z: c.z };
      m.rotation.y = Math.atan2(-c.x, -c.z);
      if (c.open) m.userData.open = true;
      group.add(freezeTree(m)); // style5 Y2: only the lid moves (updateProps calls lid.updateMatrix() while it swings)
      world.chests.set(c.id, m); t.chestIds.push(c.id);
    }
    if (T.kind === 'start') addPads(t, cx, cz);
    root.add(group);
    world.tiles.set(T.k, t); world.list.push(t); byNum.set(nkey(T.gx, T.gz), t);
    refreshEdges(t); refreshNeighbours(T.gx, T.gz);
    if (t.appearAt) { group.position.y = -40; group.updateMatrix(); } // first update() animates it
    return t;
  };
  world.removeTile = (k) => {
    const t = world.tiles.get(k);
    if (!t) { pending.delete(k); return; }
    t.baked = true; { const qi = bakeQ.indexOf(t); if (qi >= 0) bakeQ.splice(qi, 1); } // a tile that was never baked has no content to free
    dropSolids(t);
    root.remove(t.group);
    for (const g of t.geos) g.dispose();
    if (t.aoGeo) t.aoGeo.dispose();
    if (t.edge) t.edge.geometry.dispose();
    if (t.pads && t.pads.userData.dispose) t.pads.userData.dispose();
    if (t.leafMesh) { const qi = QUALITY.noAO.indexOf(t.leafMesh); if (qi >= 0) QUALITY.noAO.splice(qi, 1); }
    for (const id of t.chestIds) { const m = world.chests.get(id); if (m) { disposeChestMesh(m); world.chests.delete(id); } }
    world.tiles.delete(k); byNum.delete(nkey(t.gx, t.gz));
    const i = world.list.indexOf(t); if (i >= 0) world.list.splice(i, 1);
    refreshNeighbours(t.gx, t.gz);
  };
  world.setTileSchedule = (k, warnAt, dropAt) => {
    const t = world.tiles.get(k);
    if (t) { t.warnAt = warnAt || 0; t.dropAt = dropAt || 0; } else pending.set(k, [warnAt || 0, dropAt || 0]);
  };
  world.clearTiles = () => {
    for (const t of world.list) t.solidsGone = true; // r5: everything goes, the solids / colliders arrays are emptied below: no O(tiles x solids) filtering per tile
    bulkClear = true;
    try { for (const k of [...world.tiles.keys()]) world.removeTile(k); } finally { bulkClear = false; }
    pending.clear(); world.solidBoxes.length = 0; world.solidVer++; world.colliders.length = 0; world.chests.clear();
  };
  world.tileAt = (x, z) => byNum.get(nkey(Math.round(x / TILE), Math.round(z / TILE))) || null;
  world.setLobbyPads = (list) => {
    if (list && list.length) world.lobbyPads = list;
    for (const t of world.list) if (t.kind === 'start') { if (t.pads) { t.group.remove(t.pads); t.pads = null; } addPads(t, t.cx, t.cz); }
  };
  world.fadeTrees = () => {}; // trees are baked into the tile mesh now (no per-tree fade)
  // R2: Ultra-Fast uses lite Lambert world materials + half the foliage cards, every other tier the PBR set (normal maps, shadows); swapped live by the tier hook (applyTier)
  world.setLite = (lite) => {
    if (lite === world.lite) return;
    world.lite = lite; const M = A.M(lite); if (world.warmFade) world.warmFade.material = M.contentF; // perf-bisect: (world.camFadeGate re-picks content / contentF per tile every frame)
    for (const t of world.list) t.group.traverse((o) => {
      const k = o.userData && o.userData.wk; if (!o.isMesh || !k) return;
      if (o === t.edge && t.state === 'warn') { /* keeps the warning colour until update() resets it */ } else o.material = M[k];
      if (k === 'leaf') { o.castShadow = !lite && !!t.hasTrees; o.geometry.setDrawRange(0, lite ? o.geometry.userData.liteIdx : Infinity); }
      if (k === 'edge') o.castShadow = false;
    });
    QUALITY.seen = null; QUALITY.nChildren = -1; // new programs (the other lighting model): compile them in parallel, keep the last frame meanwhile
  };
  world.setLobbyStage = (on) => { world.stageOn = !!on; for (const t of world.list) if (t.pads) t.pads.visible = !!on; };
  WORLDS.add(world);

  // clouds: a few high puffs plus soft banks far below the tiles (sells the floating look)
  const puff = (r, x, y, z) => new THREE.SphereGeometry(r, 12, 8).translate(x, y, z);
  const cloudGeo = mergeGeometries([puff(0.36, 0, 0.32, 0), puff(0.3, -0.32, 0.22, 0.05), puff(0.3, 0.32, 0.22, -0.04), puff(0.22, -0.58, 0.14, 0), puff(0.22, 0.58, 0.14, 0.02), puff(0.27, 0.1, 0.52, 0.05), puff(0.2, -0.22, 0.5, -0.1), puff(0.18, 0.36, 0.48, 0.08)]);
  const cloudCount = 0; // R2: no puffs (the painterly streaky clouds live in the sky dome texture); gfxA: three drifting layers above (y ~48 / 69 / 90) + a few banks below; Balanced only
  const clouds = new THREE.InstancedMesh(cloudGeo, TOYJS.toyMat(0xe9eef7, { gloss: 0.08, rim: 0.1 }) /* T2: soft white puffs, kept under the bloom threshold */, cloudCount);
  clouds.frustumCulled = false; clouds.raycast = () => {};
  for (let i = 0; i < cloudCount; i++) {
    const a = i * 2.4, low = i % 3 === 2, layer = i % 3, rad = low ? 30 + (i * 17) % 140 : 85 + (i * 23) % 140;
    world.clouds.push({ pos: new THREE.Vector3(Math.cos(a) * rad, low ? -35 - (i % 4) * 9 : 48 + layer * 21 + (i % 4) * 3, Math.sin(a) * rad),
      scale: new THREE.Vector3(14 + (i % 3) * 4 + layer * 4, 6 + (i % 2) * 2, 12 + (i % 4) * 2 + layer * 3), speed: (0.5 + (i % 5) * 0.22) * (1 + layer * 0.35) });
  }
  root.add(clouds); QUALITY.extras.push(clouds);
  if (QUALITY.mode === 'fast') clouds.visible = false;
  // gfxA: scrolling cloud sea far below the floating tiles (two alpha layers following the camera; world-space UVs so they never swim)
  const seaTex = canvasTex(256, 256, (g, w, h) => {
    const r = rngFrom(31);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 70; i++) {
      const x = r() * w, y = r() * h, rad = 14 + r() * 26;
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
        const yy = y + dy + (pass === 0 ? 5 : 0), gr = g.createRadialGradient(x + dx, yy, 0, x + dx, yy, rad);
        gr.addColorStop(0, pass === 0 ? 'rgba(214,206,238,.55)' : 'rgba(255,248,250,.85)'); gr.addColorStop(0.6, pass === 0 ? 'rgba(214,206,238,.25)' : 'rgba(255,248,250,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(x + dx - rad, yy - rad, rad * 2, rad * 2);
      }
    }
  }, 1);
  seaTex.wrapS = seaTex.wrapT = THREE.RepeatWrapping;
  const seaGeo = new THREE.PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2);
  const mkSea = (y, scale, speed, alpha) => {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { map: { value: seaTex }, uT: { value: 0 }, uScale: { value: scale }, uSpeed: { value: speed }, uAlpha: { value: alpha } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: `uniform sampler2D map; uniform float uT, uScale, uAlpha; uniform vec2 uSpeed; varying vec3 vW;
        void main(){
          vec4 t = texture2D(map, vW.xz * uScale + uSpeed * uT);
          float d = length(vW.xz - cameraPosition.xz);
          float a = t.a * uAlpha * (1.0 - smoothstep(240.0, 620.0, d));
          if (a < 0.01) discard;
          gl_FragColor = vec4(t.rgb * vec3(0.88, 0.87, 0.93), a); // kept under the bloom threshold: a bright cloud sea would bloom into a white blob
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(seaGeo, mat);
    m.position.y = y; m.frustumCulled = false; m.raycast = () => {}; m.renderOrder = -5;
    root.add(m); QUALITY.extras.push(m);
    if (QUALITY.mode === 'fast') m.visible = false;
    return m;
  };
  const seas = [mkSea(-78, 0.0042, new THREE.Vector2(0.0016, 0.0007), 0.95), mkSea(-58, 0.0071, new THREE.Vector2(-0.0024, 0.0011), 0.7)];
  // gfxA: a handful of very low-poly floating rock islands around the arena edge (one instanced draw, Balanced only)
  const isleGeo = (() => { // T2: soft rounded floating islets: a grassy dome on a rounded keel, two little capsule mesas
    const hh = (x, y, z) => { const q = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return q - Math.floor(q); };
    const rough = (g, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = hh(Math.round(x * 40), Math.round(y * 40), Math.round(z * 40)); p.setXYZ(i, x * (1 + (r - 0.5) * k), y + (r - 0.5) * k * 0.4, z * (1 + (hh(Math.round(z * 40), Math.round(x * 40), Math.round(y * 40)) - 0.5) * k)); } const f = g.toNonIndexed(); f.deleteAttribute('uv'); f.computeVertexNormals(); return f; };
    const top = rough(new THREE.CylinderGeometry(1, 0.96, 0.14, 11, 1).translate(0, 0.05, 0), 0.12);
    const under = rough(new THREE.CylinderGeometry(0.96, 0.06, 1.9, 11, 5).translate(0, -0.95, 0), 0.3);
    const mesa = rough(new THREE.CylinderGeometry(0.16, 0.2, 0.42, 7, 2).translate(0.25, 0.28, 0.1), 0.2);
    const mesa2 = rough(new THREE.CylinderGeometry(0.1, 0.13, 0.26, 7, 2).translate(-0.35, 0.2, -0.2), 0.2);
    const tint = (g, hex) => {
      const pa = g.attributes.position, ca = new Float32Array(pa.count * 3), c = new THREE.Color();
      for (let i = 0; i < pa.count; i++) { c.setHex(typeof hex === 'function' ? hex(pa.getY(i)) : hex); ca[i * 3] = c.r; ca[i * 3 + 1] = c.g; ca[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
      return g;
    };
    tint(top, 0x7ba84f); tint(under, (y) => y > -0.3 ? 0xd08a5a : y > -0.8 ? 0xbd6c43 : y > -1.4 ? 0xa4573a : 0x874630); tint(mesa, 0xdb9264); tint(mesa2, 0xc87a50); // style2 V2: green grassy top on a warm sandstone underside (was a flat grey-olive disc on dull brown)
    return mergeGeometries([top, under, mesa, mesa2]);
  })();
  const isleN = 5, isles = new THREE.InstancedMesh(isleGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), isleN);
  isles.frustumCulled = false; isles.raycast = () => {};
  const isleData = [];
  for (let i = 0; i < isleN; i++) {
    const a = 0.7 + i * (Math.PI * 2 / isleN) + Math.sin(i * 3.1) * 0.3, rad = 215 + (i * 41) % 90;
    isleData.push({ x: Math.cos(a) * rad, y: -8 + ((i * 29) % 50), z: Math.sin(a) * rad, sx: 16 + (i * 7) % 14, sy: 14 + (i * 5) % 12, rot: i * 1.7, ph: i * 1.3 });
  }
  const placeIsles = (tm) => {
    for (let i = 0; i < isleN; i++) {
      const d = isleData[i];
      dummy.position.set(d.x, d.y + Math.sin(tm * 0.25 + d.ph) * 1.2, d.z); dummy.rotation.set(0, d.rot + tm * 0.01, 0); dummy.scale.set(d.sx, d.sy, d.sx); dummy.updateMatrix();
      isles.setMatrixAt(i, dummy.matrix);
    }
    dummy.rotation.set(0, 0, 0);
    isles.instanceMatrix.needsUpdate = true;
  };
  root.add(isles); QUALITY.extras.push(isles);
  if (QUALITY.mode === 'fast') isles.visible = false;
  const dummy = new THREE.Object3D();
  const placeClouds = () => {
    for (let i = 0; i < cloudCount; i++) { const c = world.clouds[i]; dummy.position.copy(c.pos); dummy.scale.copy(c.scale); dummy.updateMatrix(); clouds.setMatrixAt(i, dummy.matrix); }
    clouds.instanceMatrix.needsUpdate = true;
  };
  placeClouds(); placeIsles(0);
  // visuals4b: soft additive light shafts (open cones, fresnel-faded, slanting along the sun direction; Balanced 3 / High 6) and a few distant birds circling over the arena
  // (one instanced draw; flight path and wing flap are computed in the vertex shader from the shared WIND clock, so no per-frame CPU). Both are QUALITY.extras (hidden in Ultra-Fast).
  const shafts = [];
  const shaftGrp = new THREE.Group();
  {
    const sd = new THREE.Vector3(68, 64, 42).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), sd);
    const geo = new THREE.CylinderGeometry(6, 9, 150, 14, 1, true);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { uT: WIND },
      vertexShader: 'varying float vV; varying vec3 vN; varying vec3 vP; varying float vPh; void main(){ vV = uv.y; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vP = mv.xyz; vPh = modelMatrix[3].x * 0.13 + modelMatrix[3].z * 0.07; gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform float uT; varying float vV; varying vec3 vN; varying vec3 vP; varying float vPh;
        void main(){
          float f = abs(dot(normalize(vN), normalize(-vP)));
          float len = smoothstep(0.0, 0.3, vV) * (1.0 - smoothstep(0.55, 1.0, vV));   // vV: 0 = ground end, 1 = sun end
          float a = pow(f, 2.4) * len * ( 0.07 + 0.035 * sin(uT * 0.35 + vPh) );
          if (a < 0.002) discard;
          gl_FragColor = vec4(vec3(1.0, 0.88, 0.62), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    [].forEach(([x, z, k]) => {
      const m = new THREE.Mesh(geo, mat);
      m.quaternion.copy(q); m.position.set(x, 0, z).addScaledVector(sd, 70); m.scale.set(k, 1, k);
      m.raycast = () => {}; m.renderOrder = 6; shafts.push(m); shaftGrp.add(m);
    });
  }
  root.add(shaftGrp); QUALITY.extras.push(shaftGrp);
  if (QUALITY.mode === 'fast') shaftGrp.visible = false;
  const birds = (() => {
    const N = 9, g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.35, 0, 0, -0.3, -1.1, 0, -0.1, 0, 0, 0.35, 1.1, 0, -0.1, 0, 0, -0.3], 3));
    g.setAttribute('aTip', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 0], 1));
    const a1 = new Float32Array(N * 4), a2 = new Float32Array(N * 4), flocks = [[-18, 12, 46], [34, -26, 74], [6, 44, 58]];
    for (let i = 0; i < N; i++) {
      const f = (i / 3) | 0, fl = flocks[f];
      a1.set([fl[0], fl[1], fl[2], i * 0.32 + f * 1.9], i * 4);
      a2.set([34 + f * 11 + (i % 3) * 2.2, 6.5 + f * 0.7, 1.15, 8.5 + (i % 4)], i * 4);
    }
    g.setAttribute('aBird', new THREE.InstancedBufferAttribute(a1, 4)); g.setAttribute('aBird2', new THREE.InstancedBufferAttribute(a2, 4));
    g.instanceCount = N;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, fog: false, uniforms: { uT: WIND },
      vertexShader: `attribute vec4 aBird; attribute vec4 aBird2; attribute float aTip; uniform float uT; varying float vD;
        void main(){
          float a = aBird.w + uT * aBird2.y / aBird.z;
          vec2 pos = aBird.xy + aBird.z * vec2(cos(a), sin(a)), dir = vec2(-sin(a), cos(a));
          vec3 lp = position * aBird2.z;
          lp.y += aTip * sin(uT * aBird2.w + aBird.w * 5.0) * 0.55 * aBird2.z;
          vec3 wp = vec3(lp.x * dir.y + lp.z * dir.x, lp.y, -lp.x * dir.x + lp.z * dir.y) + vec3(pos.x, aBird2.x + sin(uT * 0.6 + aBird.w * 3.0) * 1.5, pos.y);
          vD = length(wp - cameraPosition);
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: `varying float vD;
        void main(){
          gl_FragColor = vec4(mix(vec3(0.23, 0.20, 0.35), vec3(0.78, 0.84, 0.95), smoothstep(70.0, 260.0, vD)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    m.frustumCulled = false; m.raycast = () => {};
    return m;
  })();
  root.add(birds); QUALITY.extras.push(birds);
  if (QUALITY.mode === 'fast') birds.visible = false;

  // style5 Y2 (Balanced CPU): the scene-graph walks (projectObject for the camera, renderObject for the sun shadow map) visit every object of all 57 tiles (~3000 nodes) even though only a few tiles
  // are in front of the camera. For the duration of one render() call a tile whose bounding sphere is outside the camera frustum (and, on a shadow-refresh frame, outside the shadow box) is hidden as a
  // whole; renderer.render restores the flags right after (uncull), so nothing else ever sees a culled tile. A tile column is ~24 m wide and up to ~28 m tall: sphere radius 30 m around (x, y + 11, z).
  const _cf = new THREE.Frustum(), _cm = new THREE.Matrix4(), _cs = new THREE.Sphere(), _cL = new THREE.Vector3(), _cX = new THREE.Vector3(), _cY = new THREE.Vector3(), _cD = new THREE.Vector3(), _cUp = new THREE.Vector3(0, 1, 0);
  const CULL_R = 30, CULLED = [];
  world.cull = (cam, shadowNow) => {
    CULLED.length = 0;
    if (world.list.length < 8) return null;
    cam.updateMatrixWorld();
    _cm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _cf.setFromProjectionMatrix(_cm);
    const sun = QUALITY.sun; let half = 0, tx = 0, ty = 0, tz = 0;
    if (shadowNow && sun) { // light-space basis exactly as followSun / the shadow camera build it: z = towards the sun, x = up x z, y = z x x
      _cL.copy(sun.position).sub(sun.target.position).normalize(); _cX.crossVectors(_cUp, _cL).normalize(); _cY.crossVectors(_cL, _cX);
      half = sun.shadow.camera.right + CULL_R; tx = sun.target.position.x; ty = sun.target.position.y; tz = sun.target.position.z;
    }
    for (const tl of world.list) {
      const g = tl.group; if (!tl.vis0 || !g.visible || tl.pads) continue; // not drawn anyway / the lobby stage is never culled
      _cs.center.set(g.position.x, g.position.y + 11, g.position.z); _cs.radius = CULL_R;
      if (_cf.intersectsSphere(_cs)) continue;
      if (shadowNow && sun) { _cD.set(_cs.center.x - tx, _cs.center.y - ty, _cs.center.z - tz); if (Math.abs(_cD.dot(_cX)) <= half && Math.abs(_cD.dot(_cY)) <= half) continue; } // a caster outside the view can still shade the view
      g.visible = false; CULLED.push(tl);
    }
    return CULLED;
  };
  world.uncull = (list) => { for (let i = 0; i < list.length; i++) list[i].group.visible = true; list.length = 0; }
  // perf-bisect (style5): the camera fade ('occ', toy.js) is NOT compiled into the normal tile content program any more (measured +2 ms of Ultra-Fast GPU time per frame, see ARENA_NOTES 'style5-bisect'). A tile that has trees
  // draws its content with the fading program (M.contentF) only while the fade volume (lens -> hero-chest segment, radius ~2.1 m + a sampling margin) can reach one of its trees (crown radius <= 3.6 s, height <= 6 s: the
  // solid leaf puffs + trunk live in the content mesh, the leaf CARDS always fade, they are alpha-tested anyway and the fade is free there); everything else keeps the plain program. Called every frame by game.js setCamFade (on = false: bus / lobby).
  world.camFadeGate = (cam, hx, hy, hz, on) => {
    const M = A.M(world.lite), plain = M.content, fade = M.contentF;
    const dx = on ? hx - cam.x : 0, dy = on ? hy - cam.y : 0, dz = on ? hz - cam.z : 0, nSeg = on ? Math.max(2, Math.min(16, Math.ceil(Math.hypot(dx, dy, dz) / 0.5))) : 0; // review #1: samples every ~0.5 m (was 5 samples)
    for (let i = 0; i < world.list.length; i++) {
      const tl = world.list[i], m = tl.contentMesh;
      if (!m || !tl.hasTrees) continue;
      let need = false;
      if (on && Math.abs(tl.cx - cam.x) < 44 && Math.abs(tl.cz - cam.z) < 44) {
        const tr = tl.T.trees;
        for (let a = 0; a < tr.length && !need; a++) {
          const s = tr[a].s || 1, Rl = 2.6 * s + 2.3, Rs = 2.6 * s + 1.3, H = 5.0 * s + 1.4; // review #1: content reach (trunk / branches / leaf puffs) 2.6 s + the fade radius (2.0 m at the lens, 1.05 m on the line) + a margin; the crown CARDS always fade (leaf material)
          for (let k = 0; k <= nSeg; k++) {
            const f = k / nSeg, px = cam.x + dx * f - tr[a].x, pz = cam.z + dz * f - tr[a].z, py = cam.y + dy * f, R = k === 0 ? Rl : Rs;
            if (px * px + pz * pz <= R * R && py > -1.5 && py < H + (k === 0 ? 1.0 : 0)) { need = true; break; }
          }
        }
      }
      const want = need ? fade : plain;
      if (m.material !== want) m.material = want;
    }
  };;
  if (QUALITY.scene === scene) QUALITY.world = world;
  world.update = (dt, now, quiet) => {
    const t = now === undefined ? Date.now() : now;
    world.time += dt; WIND.value += dt;
    if (bakeQ.length) { GOV.load = true; // r5: budgeted tile bake, ~3.5 ms of slices per frame (a whole tile is 8-18 ms), nearest to the camera first; the tile in progress is finished before the next one starts
      const cam = QUALITY.camera, px = cam ? cam.position.x : 0, pz = cam ? cam.position.z : 0, t0 = performance.now(), budget = QUALITY.mode === 'fast' ? 2.5 : 3.5;
      const pick = () => { if (bakeQ.length > 1) bakeQ.sort((a, b) => ((b.cx - px) * (b.cx - px) + (b.cz - pz) * (b.cz - pz)) - ((a.cx - px) * (a.cx - px) + (a.cz - pz) * (a.cz - pz))); return bakeQ[bakeQ.length - 1]; }; // farthest first, the last one is the nearest
      if (!world.curBake || world.curBake.baked) world.curBake = pick();
      do {
        const cur = world.curBake;
        if (cur.bakeStep(Math.max(0.5, budget - (performance.now() - t0)))) { const qi = bakeQ.lastIndexOf(cur); if (qi >= 0) bakeQ.splice(qi, 1); world.curBake = bakeQ.length ? pick() : null; }
      } while (world.curBake && performance.now() - t0 < budget);
    }
    FXQ.value = QUALITY.mode === 'high' ? 2 : QUALITY.mode === 'fast' ? 0 : 1;
    const tm = world.time;
    const pulse = 0.85 + 0.3 * Math.sin(tm * 2.2);
    A.edgeWarn.color.setRGB(1, 0.35 + 0.3 * Math.sin(tm * 18), 0.1);
    A.flashMat.opacity = 0.18 + 0.2 * Math.sin(tm * 18);
    { // r4: small detail meshes (contact-AO fringe, street decals, string-light glow) are not drawn for far tiles (95 m, 60 m in Ultra-Fast): ~3 draws per tile
      const cam = QUALITY.camera, lim = QUALITY.mode === 'fast' ? 11025 : 10000; // style4 X2: Balanced 160 m -> 120 m (the fringe / decals / glow of far tiles are invisible there, and every tile costs 2-3 draw calls) // r5: 105 m (Ultra-Fast) / 160 m: beyond the whole arena in Balanced, so the fringe / decals / glow never pop in at normal play distance (they used to vanish at 95 m / 60 m)
      const dx0 = (tl) => { const dx = tl.cx - cam.position.x, dz = tl.cz - cam.position.z; return dx * dx + dz * dz; };
      if (cam) for (const tl of world.list) {
        if (tl.leafMesh) { const lf = dx0(tl) > (QUALITY.mode === 'fast' ? 6400 : 10000); if (lf !== tl.leafFar) { tl.leafFar = lf; tl.leafMesh.visible = !lf; } } // foliage cards: hidden beyond 130 m (80 m in Ultra-Fast)
        const fm = tl.farMeshes; if (!fm || !fm.length) continue;
        const dx = tl.cx - cam.position.x, dz = tl.cz - cam.position.z, far = dx * dx + dz * dz > lim;
        if (far === tl.farHidden) continue;
        tl.farHidden = far; for (const m of fm) m.visible = !far;
      }
    }
    for (let i = world.list.length - 1; i >= 0; i--) {
      const tl = world.list[i], g = tl.group;
      if (tl.appearAt && t < tl.appearAt) { g.visible = false; tl.vis0 = false; continue; }
      if (tl.hideUntilBaked) { g.visible = false; tl.vis0 = false; continue; } // r5: unbaked tiles are not drawn (no bare tile that gets its content later)
      g.visible = true; tl.vis0 = true;
      let y = 0, warn = false, shake = 0;
      if (tl.appearAt && t < tl.appearAt + RISE_MS) { const k = (t - tl.appearAt) / RISE_MS; y = -40 * Math.pow(1 - k, 3); tl.state = 'rising'; } else tl.state = 'solid';
      if (tl.revealT0) { const k = (performance.now() - tl.revealT0) / 450; if (k >= 1) tl.revealT0 = 0; else { const e = 1 - k; y -= 7 * e * e * e; } } // finished tile rises 7 m into place
      if (tl.dropAt && t >= tl.dropAt) {
        const f = (t - tl.dropAt) / 1000;
        if (!tl.falling) { tl.falling = true; dropSolids(tl); refreshNeighbours(tl.gx, tl.gz); }
        if (f * 1000 >= FALL_MS) { world.removeTile(tl.k); continue; }
        y = -f * f * 40; tl.state = 'falling';
        g.rotation.set(tl.tx * f * 0.35, 0, tl.tz * f * 0.3);
        warn = true; shake = 0.2;
      } else if (tl.warnAt && t >= tl.warnAt) {
        warn = true; tl.state = 'warn';
        const k = tl.dropAt > tl.warnAt ? Math.min(1, (t - tl.warnAt) / (tl.dropAt - tl.warnAt)) : 1;
        shake = 0.04 + 0.2 * k;
      }
      { // style5 Y2: the tile matrix (and with it every frozen child) is recomputed only when the pose really changed
        const px = tl.cx + (shake ? Math.sin(tm * 47 + tl.ph) * shake : 0), pz = tl.cz + (shake ? Math.cos(tm * 41 + tl.ph) * shake : 0);
        if (tl.pY === undefined || px !== tl.pX || y !== tl.pY || pz !== tl.pZ || tl.state === 'falling') { g.position.set(px, y, pz); g.updateMatrix(); tl.pX = px; tl.pY = y; tl.pZ = pz; }
      }
      tl.flash.visible = warn;
      if (tl.mills && tl.mills.length) for (const m of tl.mills) m.hub.rotation.z = tm * 0.55 + m.ph;
      if (tl.edge) tl.edge.material = warn ? A.edgeWarn : A.M(world.lite).edge;
    }
    if (quiet) return;
    if (QUALITY.mode === 'fast') return; // clouds, cloud sea and islands are hidden in Ultra-Fast: skip their per-frame work too
    { const hi = QUALITY.mode === 'high'; for (let i = 0; i < shafts.length; i++) shafts[i].visible = hi || i < 3; } // light shafts: 3 in Balanced, 6 in High
    for (const c of world.clouds) { c.pos.x += c.speed * dt; if (c.pos.x > 190) c.pos.x = -190; }
    placeClouds(); placeIsles(tm);
    const cam = fx.cam;
    for (const s of seas) { s.material.uniforms.uT.value = tm; if (cam) s.position.set(cam.position.x, s.position.y, cam.position.z); }
  };

  fx.ground = (x, z) => (world.tileAt(x, z) ? 0 : -60);
  for (const T of (map && map.tiles) || []) world.addTile(T);
  // r4: one throwaway frame with culling off uploads every tile geometry / texture and compiles the post + shadow programs while the loading screen is still up
  // (the first real frame used to take 180-500 ms). Only in the browser with a real renderer.
  // r5b: with a real renderer the world's programs are first linked IN PARALLEL (compileAsync, both sun-shadow variants) and only then drawn once; the old synchronous draw blocked the main thread for
  // ~1.1 s while ~40 programs linked one after another. buildWorld returns at once; world.ready resolves when the warm frame is done (game.js keeps the loading screen up until then).
  const warmWorld = () => {
    const R = QUALITY.renderer, cam = QUALITY.camera;
    if (!(R && cam && QUALITY.scene === scene && typeof R.render === 'function')) return;
    const meshes = []; root.traverse((o) => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; meshes.push(o); } });
    root.updateMatrixWorld(true);
    try { warmFrames(scene, cam); } finally { for (const o of meshes) o.frustumCulled = true; } // one synchronous draw: uploads geometry / textures, compiles the shadow depth programs
    if (!QUALITY.seen) QUALITY.seen = new WeakSet();
    for (const ch of scene.children) QUALITY.seen.add(ch);
    QUALITY.nChildren = scene.children.length;
  };
  try {
    const R0 = QUALITY.renderer, cam0 = QUALITY.camera;
    if (R0 && cam0 && QUALITY.scene === scene && typeof R0.compileAsync === 'function' && typeof R0.render === 'function') {
      world.ready = (async () => {
        try { const TA = realTexArrays(); if (TA.promise && !TA.ready) await Promise.race([TA.promise, new Promise((r) => setTimeout(r, 4000))]); } catch (e) { /* textures are optional */ }
        try {
          const sun = QUALITY.sun, rt = POST.on && POST.ready ? POST.composer.readBuffer : null, cast0 = sun ? sun.castShadow : false;
          root.updateMatrixWorld(true);
          for (const flip of rt && sun ? [false, true] : [false]) { // current shadow state first, then the other one (the governor can switch it)
            const prev = R0.getRenderTarget(); let p;
            try { if (sun && flip) sun.castShadow = !cast0; if (rt) R0.setRenderTarget(rt); p = R0.compileAsync(root, cam0, scene); } finally { R0.setRenderTarget(prev); if (sun) sun.castShadow = cast0; }
            await p;
          }
          if (rt) await compilePostChain();
        } catch (e) { /* the synchronous draw below still compiles whatever is missing */ }
        try { QUALITY.compiling = false; warmWorld(); } catch (e) { console.warn('[warm] world upload frame failed', e && e.message); }
      })();
    } else warmWorld();
  } catch (e) { console.warn('[warm] world upload frame failed', e && e.message); }
  return world;
}

// ---------------- neon zone cylinder (moving circle) + dashed next-circle ring
const GLOOM = { mesh: null }; // style3 W2: the storm wall mesh (read by the Gloom hue shift in initRenderer)
export function makeStorm() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, // T2 toy: a soft readable wall (no hex grid): coral-pink at the foot fading to lilac and into the sky, a glowing ring on the ground
    uniforms: { t: { value: 0 }, tN: { value: detailTex() } },
    vertexShader: `varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying float vR; varying float vD;
      void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal);
        vR = length(modelMatrix[0].xyz); vec4 mv = viewMatrix * wp; vD = length(mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float t; uniform sampler2D tN; varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying float vR; varying float vD;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
      float fbm2(vec2 p){ return 0.5 + ( texture2D( tN, p * 0.1667 ).r - 0.5 ) * 0.8; }
      float fbm3(vec2 p){ return 0.5 + ( texture2D( tN, p * 0.1667 + vec2( 0.31, 0.57 ) ).r - 0.5 ) * 0.8; }
      void main(){
        float y = vW.y;
        float ang = vUv.x * 6.2831853 * vR / 30.0;                                       // ~30 m wide features around the wall
        vec2 q = vec2(ang + y * 0.035 + t * 0.07, y * 0.04 - t * 0.12);                  // the lookup swirls with height and time
        vec2 w = vec2(fbm2(q * 1.3 + vec2(0.0, t * 0.05)), fbm2(q * 1.3 + vec2(5.2, 1.3) - t * 0.04));
        float n = fbm3(q * 1.15 + w * 1.8);
        float bands = smoothstep(0.35, 0.8, n);
        vec3 V = normalize(cameraPosition - vW);
        float ndv = abs(dot(normalize(vN), V)); float fres = pow(1.0 - ndv, 1.5);                  // style3 W2: ndv also fades the wall out where it is seen edge-on (no hard vertical seam at its silhouette)
        vec3 col = mix(vec3(0.045, 0.040, 0.31), vec3(0.15, 0.13, 0.80), bands);                // style3 W2: cool indigo / periwinkle (was magenta-violet / pink)
        col = mix(col, vec3(0.50, 0.52, 1.0), smoothstep(0.7, 1.0, n) * 0.55 + fres * 0.2);
        float vein = 0.0; if (n > 0.55) vein = pow(vn(vec2(ang * 2.0 + 3.0, y * 0.12 - t * 1.4)), 6.0) * smoothstep(0.55, 0.9, n);   // flickering lightning veins
        col += vec3(0.55, 0.62, 1.0) * vein * 1.2;
        float body = (0.035 + 0.15 * bands) * (1.0 - smoothstep(4.0, 48.0, y)) + 0.06 * (0.55 + 0.9 * n) * (1.0 - smoothstep(0.0, 6.0, y)) + fres * 0.03; // style4 X1: thinner foot haze, broken up by the noise (was a flat lilac bank) // style3 W2: even subtler (style2 V2: 0.07 + 0.25 / 0.22 / 0.04): the wall is a soft curtain, the world behind it stays readable
        float ring = exp(-pow((y - 0.7) / 1.15, 2.0));   // style4 X1: a thinner bright foot (was 1.5 m: a lilac bank when seen along the wall)                                    // bright edge where the wall meets the ground
        float a = body + ring * 0.68 * (0.8 + 0.4 * n);
        a *= smoothstep(-12.0, 0.0, y);
        a *= smoothstep(4.0, 22.0, vD);                                                  // fades out when the camera is close so the wall never blocks the view
        a *= smoothstep(0.0, 0.5, ndv);                                                  // style3 W2: soft silhouette
        col = mix(col, vec3(0.58, 0.55, 1.0), ring * 0.55);
        col *= 1.0 + ring * 0.5;
        gl_FragColor = vec4(col, clamp(a, 0.0, 0.85));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 72, 96, 1, true).translate(0, -4, 0), mat); // world y -12..60 when positioned at y=28
  m.position.y = 28;
  m.renderOrder = 2; m.frustumCulled = false; m.raycast = () => {};
  const dash = canvasTex(64, 8, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, 0, w * 0.55, h); });
  dash.wrapS = THREE.RepeatWrapping; dash.repeat.set(72, 1);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 3, 144, 1, true).translate(0, 1.5, 0),
    new THREE.MeshBasicMaterial({ color: 0xe6d8ff, map: dash, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, opacity: 0.8 }));
  ring.visible = false; ring.frustumCulled = false; ring.raycast = () => {}; ring.renderOrder = 3;
  m.add(ring);
  m.userData.nextRing = ring;
  QUALITY.noAO.push(m); GLOOM.mesh = m;
  return m;
}
// st: { x, z, r, nx?, nz?, nr? } (the zone payload). Safe to call every frame.
export function updateStorm(mesh, st, nowMs) {
  if (!mesh) return;
  if (!st || !(st.r > 0.5)) { mesh.visible = false; return; }
  mesh.visible = true;
  const now = nowMs === undefined ? performance.now() : nowMs;
  mesh.position.set(st.x, 28, st.z);
  mesh.scale.set(st.r, 1, st.r);
  mesh.material.uniforms.t.value = now / 1000;
  const ring = mesh.userData.nextRing;
  if (!ring) return;
  const show = st.nr !== undefined && st.nr > 0.5 && (Math.abs(st.nx - st.x) > 0.5 || Math.abs(st.nz - st.z) > 0.5 || Math.abs(st.nr - st.r) > 0.5);
  ring.visible = show;
  if (show) { ring.position.set((st.nx - st.x) / st.r, -28, (st.nz - st.z) / st.r); const k = st.nr / st.r; ring.scale.set(k, 1, k); ring.material.map.offset.x = now * 0.00004; }
}

// ---------------- supply drop: original "PARTY DROP" crate (pink planks, teal frame, confetti stencil, star emblem) under a striped party balloon.
// Same name + userData shape as the old cake.
const DROPX = {};
function dropShared() {
  if (DROPX.ready) return DROPX;
  DROPX.ready = true;
  const star = (c, x, y, r, fill) => { c.fillStyle = fill; c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.5 : r; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.closePath(); c.fill(); };
  const face = (kind) => canvasTex(256, 256, (c, w, h) => { // soft candy-pink panel with a big gold star (sides) / a pale star (top)
    c.fillStyle = '#ff9ec7'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffb6d6'; c.fillRect(0, 0, w, h * 0.5);
    c.fillStyle = '#ffffff'; c.globalAlpha = 0.9;
    for (const [x, y] of [[40, 52], [210, 80], [70, 200], [190, 214], [128, 40]]) { c.beginPath(); c.arc(x, y, 7, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
    if (kind === 'side') { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(w / 2, h * 0.46, 76, 0, Math.PI * 2); c.fill(); star(c, w / 2, h * 0.48, 58, '#ffd45c'); }
    else star(c, w / 2, h / 2, 78, '#fff3dc');
  });
  DROPX.side = face('side'); DROPX.top = face('top');
  const mk = (map) => { const base = TOY3.toyMat(0xffffff, { gloss: 0.7, rim: 0.4 }), m = base.clone(); m.map = map; m.color.setHex(0xffffff); m.onBeforeCompile = base.onBeforeCompile; m.customProgramCacheKey = () => 'toyMap'; return m; };
  DROPX.sideMat = mk(DROPX.side); DROPX.plainMat = mk(DROPX.top);
  // frame: 4 corner posts + rim bars on all faces in soft teal, flush with the 1.6 x 1.3 x 1.6 collision box (rounded), plus gold studs
  const R = TOY3.rBox, P = 0.2, parts = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push([R(P, 1.3, P, 0.08, 1), P3.teal, sx * (0.8 - P / 2), 0.65, sz * (0.8 - P / 2)]);
  for (const y of [0.09, 1.21]) {
    for (const sz of [-1, 1]) parts.push([R(1.6, 0.18, P, 0.07, 1), P3.teal, 0, y, sz * (0.8 - P / 2)]);
    for (const sx of [-1, 1]) parts.push([R(P, 0.18, 1.6, 0.07, 1), P3.teal, sx * (0.8 - P / 2), y, 0]);
  }
  // (no protruding studs: the visual stays inside the 1.6 x 1.3 x 1.6 collision box)
  DROPX.frameGeo = bakeToy(parts);
  DROPX.beamTex = canvasTex(4, 64, (c) => { // soft sky-blue column, fading upward
    const gr = c.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, '#000000'); gr.addColorStop(0.7, '#555555'); gr.addColorStop(1, '#ffffff');
    c.fillStyle = gr; c.fillRect(0, 0, 4, 64);
  });
  DROPX.tris = 0;
  return DROPX;
}
export function makeCake(models) { return R3P.makeDropCrate(models); } // realR3: original supply crate under a balloon (r3props.js)
// per-frame drop animation: balloon sway, and the pop (confetti + deflate onto the crate) when the client hides the balloon
function updateDrop(dt, cake) {
  const u = cake.userData;
  u.t += dt;
  if (u.halo) u.halo.material.opacity = 0.6 + Math.sin(u.t * 3) * 0.25;
  const up = u.balloons.visible;
  if (up) {
    const b = u.balloons.children[0];
    b.rotation.z = Math.sin(u.t * 1.3) * 0.05; b.rotation.x = Math.cos(u.t * 1.1) * 0.04;
    b.position.y = u.NECK + Math.sin(u.t * 2) * 0.05;
    u.remnant.visible = false; u.popT = -1;
    u.seen = true;
  } else if (u.wasUp) {
    u.popT = 0; u.remnant.visible = true;
    const p = cake.localToWorld(new THREE.Vector3(0, u.NECK + u.R, 0));
    if (fx.pts) fx.confetti(p, 60);
  } else if (!u.seen && u.popT < 0) { u.popT = 1.4; u.remnant.visible = true; } // first seen already landed: show the deflated cloth, no pop
  u.wasUp = up;
  if (u.popT >= 0) {
    u.popT = Math.min(1.4, u.popT + dt);
    const k = Math.min(1, u.popT / 1.2), e = k * k * (3 - 2 * k), r = u.remnant;
    r.position.set(0, u.NECK * (1 - e) + 1.3 * e, 0);
    r.scale.set(u.R * (1 - 0.55 * e), u.R * (1 - 0.94 * e), u.R * (1 - 0.55 * e));
    r.rotation.y = e * 0.8;
  }
}

// ---------------- minimap (tile based). st: { tiles:[{gx,gz,state}], storm, chests, loot, drop, bus, me }
export function drawMinimap(ctx, map, st) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  const s = st.storm;
  const cx = s ? s.x : 0, cz = s ? s.z : 0;
  const R = s ? Math.max(48, Math.min(160, s.r * 1.2 + 20)) : 110, k = (W / 2) / R;
  const X = x => W / 2 + (x - cx) * k, Y = z => H / 2 + (z - cz) * k;
  const now = Date.now();
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip(); // realR3: a square map like the reference layout (the storm circle is drawn inside it)
  ctx.fillStyle = '#2a68c8'; ctx.fillRect(0, 0, W, H);
  const ts = TILE * k;
  for (const t of (st.tiles || [])) {
    const x = X(t.gx * TILE - TILE / 2), y = Y(t.gz * TILE - TILE / 2);
    if (t.state === 'warn') ctx.fillStyle = (now % 500 < 250) ? '#ff8a7a' : '#ffd45c';
    else if (t.state === 'rising') ctx.fillStyle = '#fff3cf';
    else ctx.fillStyle = '#d8b785';
    ctx.fillRect(x, y, ts + 0.6, ts + 0.6);
    ctx.strokeStyle = 'rgba(120,76,40,.35)'; ctx.lineWidth = 0.6; ctx.strokeRect(x, y, ts, ts);
  }
  if (s) {
    ctx.fillStyle = 'rgba(140,60,255,.46)';
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(X(s.x), Y(s.z), Math.max(0, s.r) * k, 0, Math.PI * 2, true); ctx.fill('evenodd');
    ctx.strokeStyle = '#d8b0ff'; ctx.lineWidth = 2.5; ctx.shadowColor = '#b05cff'; ctx.shadowBlur = 5;
    ctx.beginPath(); ctx.arc(X(s.x), Y(s.z), Math.max(0, s.r) * k, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
    if (s.nr !== undefined && (s.nr < s.r - 0.5 || Math.abs(s.nx - s.x) > 0.5 || Math.abs(s.nz - s.z) > 0.5)) {
      ctx.setLineDash([4, 3]); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(X(s.nx), Y(s.nz), Math.max(0.5, s.nr * k), 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  if (map && map.landmarks && map.landmarks.length) {
    ctx.font = '800 9px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 3;
    for (const l of map.landmarks) ctx.fillText(l.name, X(l.x), Y(l.z) - 6);
    ctx.shadowBlur = 0;
  }
  for (const t of (st.tiles || [])) if (t.lm) mapIcon(ctx, X(t.gx * TILE), Y(t.gz * TILE), t.lm, 8);
  if (st.chests) {
    ctx.fillStyle = '#ffd45c'; ctx.strokeStyle = '#3b3458'; ctx.lineWidth = 1;
    for (let i = 0; i < st.chests.length; i++) { const c = st.chests[i], x = X(c.x) - 1.5, y = Y(c.z) - 1.5; ctx.fillRect(x, y, 3, 3); ctx.strokeRect(x - 0.5, y - 0.5, 4, 4); }
  }
  if (st.loot) {
    ctx.strokeStyle = '#3b3458'; ctx.lineWidth = 1;
    for (let i = 0; i < st.loot.length; i++) { const l = st.loot[i]; ctx.fillStyle = l.color || '#ffffff'; ctx.beginPath(); ctx.arc(X(l.x), Y(l.z), 2.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  }
  if (st.drop && st.drop.state !== 'claimed') {
    ctx.fillStyle = '#5fb4ff'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(X(st.drop.x) - 4, Y(st.drop.z) - 4, 8, 8); ctx.fill(); ctx.stroke();
  }
  if (st.bus) {
    const b = st.bus;
    ctx.save();
    // styleS3: a route that reads on any tile colour (dark underlay + bright dashes + direction chevrons ahead of the bus) and a bigger bus marker with a pulsing ring
    const hd = Math.atan2(b.ez - b.sz, b.ex - b.sx), bx = X(b.x), by = Y(b.z);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(8, 24, 64, .55)'; ctx.lineWidth = 4.5; ctx.beginPath(); ctx.moveTo(X(b.sx), Y(b.sz)); ctx.lineTo(X(b.ex), Y(b.ez)); ctx.stroke();
    ctx.setLineDash([6, 4]); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(X(b.sx), Y(b.sz)); ctx.lineTo(X(b.ex), Y(b.ez)); ctx.stroke();
    ctx.setLineDash([]);
    const rl = Math.hypot(X(b.ex) - X(b.sx), Y(b.ez) - Y(b.sz)), ahead = Math.hypot(X(b.ex) - bx, Y(b.ez) - by);
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(8, 24, 64, .8)'; ctx.lineWidth = 1;
    for (let d = 26; d < ahead - 8; d += 30) { // chevrons only on the part still to fly
      ctx.save(); ctx.translate(bx + Math.cos(hd) * d, by + Math.sin(hd) * d); ctx.rotate(hd);
      ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-3, -4.5); ctx.lineTo(-1, 0); ctx.lineTo(-3, 4.5); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    ctx.translate(bx, by); ctx.rotate(hd);
    ctx.strokeStyle = 'rgba(255, 216, 90, .9)'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(0, 0, 11 + Math.sin(Date.now() / 240) * 1.5, 0, Math.PI * 2); ctx.stroke();
    // style3W3: the Party Blimp from above: pink envelope, gold ribbons, teal tail fins (nose = +x)
    ctx.fillStyle = '#1fa89a'; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-13, -5.5); ctx.lineTo(-10, 0); ctx.lineTo(-13, 5.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff7fb8'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.ellipse(0, 0, 10.5, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f6bb2e'; ctx.fillRect(-9, -0.6, 18, 1.2); ctx.fillRect(3, -4.6, 1.6, 9.2); ctx.fillRect(-4.2, -4.6, 1.6, 9.2);
    ctx.restore();
  }
  if (st.me) {
    const ang = Math.atan2(-Math.cos(st.me.yaw), -Math.sin(st.me.yaw));
    ctx.translate(X(st.me.x), Y(st.me.z)); ctx.rotate(ang);
    ctx.fillStyle = st.me.color || '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-6, 5); ctx.lineTo(-3, 0); ctx.lineTo(-6, -5); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}



// realR3: hand the shared helpers to the item builders (everything above is defined by now)
R3.init({ QUALITY, canvasTex, textures, fx, blobGeo, blobMat });
