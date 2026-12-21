// realR1: the glider. An ORIGINAL handlebar glider held overhead with both hands: a curved wing panel in the player's colour (white racing stripes, dark underside, leading-edge spar),
// a horizontal bar with rubber grips at the hands (x = +-0.25), four struts, two thruster pods with glowing nozzles. Origin = the middle of the bar (the hero's hands are IK-placed there,
// heroes.js `extras.gripY`), nose = +Z, +Y up. ~1.6k triangles in 5 meshes (one per material). Materials from real.js (plainMat; lite = Lambert for Ultra-Fast).
import { plainMat } from './real.js';

let SHARED = null;
function build(THREE) {
  const { BufferGeometry, Float32BufferAttribute, CylinderGeometry, CapsuleGeometry, Vector3, CatmullRomCurve3 } = THREE;
  // parametric surface (u wraps or not), indexed with smooth normals; v1 / v0 pick the airfoil half
  const surf = (nu, nv, fn, flip) => {
    const W = nu + 1, pos = [], idx = [], o = [0, 0, 0];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { fn(i / nu, j / nv, o); pos.push(o[0], o[1], o[2]); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * W + i, b = a + 1, c = a + W, d = c + 1; if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g.toNonIndexed();
  };
  const SPAN = 1.25, wingY = 0.52;
  const chord = (x) => 0.98 - 0.3 * Math.pow(Math.abs(x) / SPAN, 1.6);
  const arch = (x) => -0.2 * (x / SPAN) * (x / SPAN);
  const sweep = (x) => -0.3 * Math.pow(Math.abs(x) / SPAN, 1.7);
  const thick = (x) => 0.082 * (1 - 0.72 * Math.pow(Math.abs(x) / SPAN, 2));
  // airfoil point at span position x, angle phi (0 = leading edge, pi = trailing): returns [x, y, z]
  const af = (x, phi, off) => {
    const c = chord(x), t = thick(x), cz = sweep(x) + 0.04, cp = Math.cos(phi), sp = Math.sin(phi);
    const z = cz + (c / 2) * cp, upper = sp >= 0 ? 1 : 0.5;
    const y = wingY + arch(x) + (t / 2) * sp * upper * (0.42 + 0.58 * (cp * 0.5 + 0.5)) + (off || 0) * Math.sign(sp || 1);
    return [x, y, z];
  };
  const wing = (phi0, phi1, u0, u1, nu, off) => surf(nu, 8, (u, v, o) => { const x = (u0 + (u1 - u0) * u) * 2 * SPAN - SPAN, p = af(x, phi0 + (phi1 - phi0) * v, off); o[0] = p[0]; o[1] = p[1]; o[2] = p[2]; });
  const tube = (pts, r0, r1, seg) => {
    const cur = new CatmullRomCurve3(pts.map((p) => new Vector3(...p))), N = Math.max(3, pts.length * 2), ring = seg || 6, pos = [], idx = [];
    const fr = cur.computeFrenetFrames(N, false);
    for (let i = 0; i <= N; i++) { const P = cur.getPointAt(i / N), r = r0 + (r1 - r0) * (i / N); for (let k = 0; k < ring; k++) { const a = k / ring * Math.PI * 2, n = fr.normals[i], b = fr.binormals[i]; pos.push(P.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * r, P.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * r, P.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * r); } }
    for (let i = 0; i < N; i++) for (let k = 0; k < ring; k++) { const a = i * ring + k, b = i * ring + (k + 1) % ring, c = a + ring, d = b + ring; idx.push(a, b, c, b, d, c); }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g.toNonIndexed();
  };
  const cyl = (r, len, n, x, y, z, rot) => { const g = new CylinderGeometry(r, r, len, n, 1).toNonIndexed(); g.deleteAttribute('uv'); if (rot === 'x') g.rotateZ(Math.PI / 2); if (rot === 'z') g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; };
  const cone = (r0, r1, len, n, x, y, z) => { const g = new CylinderGeometry(r1, r0, len, n, 1, true).toNonIndexed(); g.deleteAttribute('uv'); g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; };
  const caps = (r, len, x, y, z) => { const g = new CapsuleGeometry(r, len, 2, 8).toNonIndexed(); g.deleteAttribute('uv'); g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; };
  const G = { paint: [], white: [], dark: [], metal: [], glow: [], grip: [] };
  // wing: top (player colour) and underside (graphite), racing stripes on top, leading-edge spar
  // style3W1: the underside is a PAINTED panel (player colour lifted toward cream, soft gradient, the same racing stripes as the top, a gentle self-glow), no longer graphite: seen from below
  // (the dive / glide camera) the wing reads as a pink / blue / etc. canopy, never as a black sliver. Built per player colour (vertex colours, one shared material), see underGeo().
  G.paint.push(wing(0, Math.PI, 0, 1, 24, 0)); G._under = wing(Math.PI, Math.PI * 2, 0, 1, 24, 0); G._underStripes = [];
  for (const [c, w] of [[0.5, 0.034], [0.31, 0.012], [0.69, 0.012]]) { G.white.push(wing(0.02, Math.PI * 0.92, c - w, c + w, 2, 0.004)); G._underStripes.push(wing(Math.PI * 1.08, Math.PI * 1.98, c - w, c + w, 2, 0.004)); }
  G._geom = { chord, sweep, SPAN };
  G.dark.push(tube(Array.from({ length: 9 }, (_, i) => { const x = (i / 8 * 2 - 1) * (SPAN - 0.02), p = af(x, 0.02, 0); return [p[0], p[1] - 0.012, p[2] + 0.005]; }), 0.017, 0.017, 6));
  // handlebar, grips, struts, hub keel
  G.dark.push(cyl(0.0165, 0.96, 8, 0, 0, 0, 'x'));
  for (const s of [1, -1]) {
    G.grip.push(cyl(0.0245, 0.125, 10, s * 0.25, 0, 0, 'x'));
    G.metal.push(cyl(0.026, 0.03, 8, s * 0.40, 0, 0, 'x'));
    const top = af(s * 0.44, 1.6, 0), top2 = af(s * 0.5, 1.9, 0);
    G.dark.push(tube([[s * 0.40, 0.0, 0.02], [s * 0.42, 0.22, 0.03], [top[0], top[1] - 0.03, top[2] + 0.05]], 0.0125, 0.012, 5));
    G.dark.push(tube([[s * 0.40, 0.0, 0.0], [s * 0.45, 0.2, -0.16], [top2[0], top2[1] - 0.03, top2[2] - 0.12]], 0.0115, 0.011, 5));
    // thruster pod under the wing, with a nozzle and a glowing ring
    const px = s * 0.66, py = wingY + arch(0.66) - 0.15, pz = -0.04;
    G.metal.push(caps(0.062, 0.3, px, py, pz)); G.dark.push(cone(0.05, 0.068, 0.12, 12, px, py, pz - 0.265));
    G.glow.push(cyl(0.045, 0.012, 12, px, py, pz - 0.335, 'z')); G.dark.push(cyl(0.012, 0.15, 5, px, py + 0.11, pz, null));
    G.dark.push(tube([[s * 0.42, 0.18, 0.04], [s * 0.54, 0.26, 0.04], [px, py - 0.04, pz + 0.12]], 0.009, 0.009, 4));
  }
  G.metal.push(caps(0.045, 0.34, 0, wingY + arch(0) - 0.085, -0.02)); // keel / hub
  G.dark.push(tube([[0.0, wingY - 0.12, 0.0], [0.0, 0.2, 0.0], [0.0, 0.02, 0.0]], 0.008, 0.008, 4));
  return G;
}

export function makeGliderR1(THREE, color, lite) {
  const col = new THREE.Color(color).getHex();
  if (!SHARED) SHARED = build(THREE);
  const keep = (m) => { m.dispose = () => {}; return m; }; // shared materials survive disposeCharacter
  const mats = {
    paint: keep(plainMat(col, { rough: 0.45, metal: 0.08, lite })), white: keep(plainMat(0xf4f4f6, { rough: 0.5, lite })), dark: keep(plainMat(0x2b2e36, { rough: 0.5, metal: 0.45, lite })),
    metal: keep(plainMat(0xb8c0cc, { rough: 0.32, metal: 0.65, lite })), glow: keep(plainMat(0x7df9ff, { rough: 0.4, emissive: 0x4fe8ff, lite })), grip: keep(plainMat(col, { rough: 0.85, lite })),
  };
  const g = new THREE.Group(); g.name = 'glider'; let tris = 0;
  for (const k of ['paint', 'white', 'dark', 'metal', 'glow', 'grip']) {
    if (!SHARED[k].length) continue;
    let geo = SHARED['_m' + k];
    if (!geo) { geo = mergeGeo(THREE, SHARED[k]); SHARED['_m' + k] = geo; }
    const m = new THREE.Mesh(geo, mats[k]); m.castShadow = k !== 'glow' && k !== 'grip'; m.raycast = () => {}; g.add(m); tris += geo.attributes.position.count / 3;
  }
  { // painted underside (per player colour geometry, one shared material per tier)
    const ug = underGeo(THREE, col), um = underMat(THREE, !!lite), m = new THREE.Mesh(ug, um); m.castShadow = false; m.raycast = () => {}; g.add(m); tris += ug.attributes.position.count / 3;
  }
  g.position.y = 2.2; g.userData.tris = tris; g.userData.gripX = 0.25;
  return g;
}
// style3W1: the wing underside. Vertex colours carry the player colour (lifted 32 % toward warm cream) with a soft gradient (brighter in the middle and toward the leading edge, a little deeper at
// the tips and the trailing edge) and cream racing stripes; the material adds a gentle self-glow (the underside only gets ground bounce light, so a plain lit material would turn dark again).
function underGeo(THREE, col) {
  const cache = SHARED._ug || (SHARED._ug = new Map());
  let out = cache.get(col); if (out) return out;
  const { chord, sweep, SPAN } = SHARED._geom, base = new THREE.Color(col).lerp(new THREE.Color(0xfff2e4), 0.32), cream = new THREE.Color(0xfff4e8), list = [SHARED._under, ...SHARED._underStripes];
  let n = 0; for (const q of list) n += q.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
  list.forEach((q, gi) => {
    const pa = q.attributes.position, na = q.attributes.normal;
    P.set(pa.array, o * 3); N.set(na.array, o * 3);
    for (let i = 0; i < pa.count; i++) {
      let r, gg, b;
      if (gi === 0) { // the painted panel
        const x = pa.getX(i), z = pa.getZ(i), t = Math.min(1, Math.abs(x) / SPAN), q2 = (z - (sweep(x) + 0.04)) / (chord(x) / 2); // q2: +1 leading edge, -1 trailing edge
        const k = (1.0 - 0.17 * Math.pow(t, 1.5)) * (0.92 + 0.08 * Math.max(-1, Math.min(1, q2)));
        r = base.r * k; gg = base.g * k; b = base.b * k * (1 + 0.05 * t); // the tips pick up a touch of sky blue
      } else { r = cream.r; gg = cream.g; b = cream.b; }
      C[(o + i) * 3] = r; C[(o + i) * 3 + 1] = gg; C[(o + i) * 3 + 2] = b;
    }
    o += pa.count;
  });
  out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3)); out.computeBoundingSphere();
  cache.set(col, out); return out;
}
function underMat(THREE, lite) {
  const key = lite ? '_umL' : '_umS';
  if (SHARED[key]) return SHARED[key];
  const m = lite ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * 0.52;'); };
  m.customProgramCacheKey = () => 'r1glider-under' + (lite ? 'L' : 'S');
  m.dispose = () => {}; // shared: survives disposeCharacter
  SHARED[key] = m; return m;
}
function mergeGeo(THREE, list) { // non-indexed position + normal only
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3); let o = 0;
  for (const g of list) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.computeBoundingSphere(); return out;
}
