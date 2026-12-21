// Z1: shared setup for the hero builders (body, skinner, zone casters, fitted tubes)
import { THREE } from './lib.mjs';
import { loadBody } from './body.mjs';
import { Part, Skinner, Caster, loft, lerp, clamp, smooth, v3, lin, shade, mix3, superR } from './geom.mjs';
export * from './geom.mjs';
const { Vector3: V3 } = THREE;

export async function setup() {
  const B = await loadBody('Male');
  const S = new Skinner(B);
  const G = (...names) => (a, b, c) => names.includes(B.vGroup[a]) && names.includes(B.vGroup[b]) && names.includes(B.vGroup[c]);
  const tris = (pred) => { const o = []; for (let t = 0; t < B.nT; t++) if (pred(B.idx[t * 3], B.idx[t * 3 + 1], B.idx[t * 3 + 2])) o.push(t); return o; };
  const side = (s) => (a, b, c) => B.vSide[a] === s && B.vSide[b] === s && B.vSide[c] === s;
  const both = (p, q) => (a, b, c) => p(a, b, c) && q(a, b, c);
  const Z = {
    torso: new Caster(B, tris(G('torso', 'neck'))),
    torsoLegs: new Caster(B, tris(G('torso', 'thigh'))),
    armL: new Caster(B, tris(both(G('arm'), side(1)))), armR: new Caster(B, tris(both(G('arm'), side(-1)))),
    armHandL: new Caster(B, tris(both(G('arm', 'hand'), side(1)))), armHandR: new Caster(B, tris(both(G('arm', 'hand'), side(-1)))),
    legL: new Caster(B, tris(both(G('thigh', 'calf'), side(1)))), legR: new Caster(B, tris(both(G('thigh', 'calf'), side(-1)))),
    legFootL: new Caster(B, tris(both(G('thigh', 'calf', 'foot'), side(1)))), legFootR: new Caster(B, tris(both(G('thigh', 'calf', 'foot'), side(-1)))),
    footL: new Caster(B, tris(both(G('foot', 'calf'), side(1)))), footR: new Caster(B, tris(both(G('foot', 'calf'), side(-1)))),
    head: new Caster(B, tris(G('head', 'neck'))),
  };
  // bone swap table for mirroring (name _l <-> _r)
  const swap = B.bones.map((b, i) => { const m = /_l$/.test(b.name) ? b.name.replace(/_l$/, '_r') : /_r$/.test(b.name) ? b.name.replace(/_r$/, '_l') : /^(.*)_(l|r)_/.test(b.name) ? null : b.name; return m ? B.boneIdx[m] : i; });
  return { B, S, Z, swap, tris, G };
}

// rays from c in the (u,v) plane: radii + skin weights of the body along each ray (misses are filled from the neighbours; weights fall back to the nearest body vertex)
export function bodyRing(H, caster, c, u, v, seg, maxR = 0.4, groups = null, smoothPasses = 2) {
  const rad = new Float32Array(seg).fill(NaN), wts = new Array(seg), dir = new V3();
  for (let s = 0; s < seg; s++) {
    const th = (s / seg) * Math.PI * 2; dir.set(0, 0, 0).addScaledVector(u, Math.cos(th)).addScaledVector(v, Math.sin(th));
    const h = caster.hit(c, dir, maxR);
    if (h) { rad[s] = h.t; wts[s] = caster.weightsOf(h); }
  }
  const good = []; for (let s = 0; s < seg; s++) if (!isNaN(rad[s])) good.push(s);
  if (!good.length) { rad.fill(0.1); } else {
    for (let s = 0; s < seg; s++) if (isNaN(rad[s])) { // nearest good neighbours
      let a = s, b = s, da = 0, db = 0; while (isNaN(rad[((a % seg) + seg) % seg])) { a--; da++; } while (isNaN(rad[b % seg])) { b++; db++; }
      const ra = rad[((a % seg) + seg) % seg], rb = rad[b % seg]; rad[s] = (ra * db + rb * da) / (da + db); wts[s] = wts[da <= db ? ((a % seg) + seg) % seg : b % seg];
    }
  }
  for (let p = 0; p < smoothPasses; p++) { const cp = rad.slice(); for (let s = 0; s < seg; s++) rad[s] = (cp[(s + seg - 1) % seg] + 2 * cp[s] + cp[(s + 1) % seg]) / 4; }
  for (let s = 0; s < seg; s++) if (!wts[s]) wts[s] = H.S.nearest(c);
  return { rad, wts };
}

// a tube fitted around a straight limb / body axis: from point A to point B, `n` rings, radius = bodyRadius * mul(t) + add(t) (>= body + minGap), colours by t.
// frame: u, v perpendicular to the axis. caster: body triangles of that limb. opts: seg, col(t, th), mulFn(t, th), addFn(t, th), flip, capStart, capEnd, minGap, dpFn(t, th) -> Vector3, wOverride(t, th, ringWeight)
export function fitTube(H, part, caster, A, Bp, u, v, n, mulFn, addFn, colFn, opt = {}) {
  const seg = opt.seg || 20, rings = [];
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1), c = new V3().lerpVectors(A, Bp, t);
    if (opt.centre) c.add(opt.centre(t));
    const br = bodyRing(H, caster, c, u, v, seg, 0.4, null, opt.smooth ?? 2), r = new Float32Array(seg);
    for (let s = 0; s < seg; s++) { const th = (s / seg) * Math.PI * 2; r[s] = Math.max(br.rad[s] * mulFn(t, th) + addFn(t, th), br.rad[s] + (opt.minGap ?? 0.006)); }
    const ring = { c, u, v, r, col: (th) => colFn(t, th), w: (th, p) => { const s = Math.round((th / (Math.PI * 2)) * seg) % seg; return opt.wFn ? opt.wFn(t, th, br.wts[s], p) : br.wts[s]; } };
    if (opt.dpFn) ring.dp = (th) => opt.dpFn(t, th);
    rings.push(ring);
  }
  loft(part, rings, seg, { capStart: opt.capStart, capEnd: opt.capEnd, flip: opt.flip });
  return rings;
}
