'use strict';
// Birthday-party landmarks on the classic / INK RUSH island (arena mode never calls this).
// The server is the single source of truth: every landmark is a list of PARTS; the collision boxes are made from the parts here and
// public/landmarks.js draws the very same parts (they travel in the tile payload as T.lm), so what you see is what you stand on / shoot.
// Own RNG streams only (seeded from the arena seed): other tiles' layouts are untouched.

const TILE = 24;
const TYPES = ['cake', 'presents', 'cupcake', 'hat'];
const NAMES = { cake: 'The Leaning Cake', presents: 'Present Peak', cupcake: 'Cupcake Tower', hat: 'Party Hat Point' };
const r2 = (v) => Math.round(v * 100) / 100;
// palette (COMIC_STYLE.md)
const INKC = 0x14101f, PAPER = 0xfff6df, YELLOW = 0xffd21f, RED = 0xff3b30, BLUE = 0x1e9bff, TEAL = 0x16c7b0, PINK = 0xff4fa3, VIOLET = 0x5a3fd6;

// ---------------- local-space part lists (+x = the "front": stairs / chest side). chest / prize = loot on top of the climbable ones.
function cake() {
  const P = [];
  P.push({ s: 'drum', d: 'tier', x: 0, z: 0, r: 4.2, y0: 0, y1: 3.2, c: PINK, c2: PAPER });
  P.push({ s: 'drum', d: 'tier', x: -0.7, z: 0.1, r: 2.7, y0: 3.2, y1: 6.4, c: PAPER, c2: PINK });
  P.push({ s: 'drum', d: 'tier', x: -1.3, z: 0.2, r: 1.7, y0: 6.4, y1: 9.2, c: TEAL, c2: YELLOW });
  [[-2.05, 0.2, YELLOW, 11.4], [-0.95, -0.45, BLUE, 11.0], [-0.95, 0.85, RED, 10.8]].forEach(([x, z, c, y1]) =>
    P.push({ s: 'box', d: 'candle', x0: x - 0.22, y0: 9.2, z0: z - 0.22, x1: x + 0.22, y1, z1: z + 0.22, c }));
  for (let k = 0; k < 8; k++) { // 8 walkable wafer steps of 0.4 m (auto-step), the top one flush with the first tier
    const i = 7 - k, x0 = 3.9 + i * 0.7;
    P.push({ s: 'box', d: 'step', x0, y0: 0, z0: -1.1, x1: x0 + 0.7, y1: (k + 1) * 0.4, z1: 1.1, c: k % 2 ? YELLOW : PAPER });
  }
  return { parts: P, chest: [1.85, 3.2, 2.65], prize: [1.85, 3.2, -2.65], deco: [PINK, PAPER] };
}
function bow(P, cx, cz, y, c) { // two ribbon loops (small tilted bars) + a knot: the silhouette that says "present"
  for (const side of [-1, 1]) {
    const pts = [[0.25, 0.15], [1.0, 0.25], [1.65, 0.7], [1.85, 1.35], [1.5, 1.85], [0.9, 1.7], [0.45, 1.05], [0.2, 0.35]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = (b[0] - a[0]) * side, dy = b[1] - a[1], len = Math.hypot(dx, dy) + 0.2, n = Math.ceil(len / 0.55);
      for (let j = 0; j < n; j++) { // cut into short pieces so the axis-aligned boxes hug the slope
        const u = (j + 0.5) / n - 0.5;
        P.push({ s: 'seg', d: 'bow', x: cx + mx * side + u * dx, y: y + my + u * dy, z: cz, l: len / n + 0.08, t: 0.34, w: 1.1, a: Math.atan2(dy, dx), ax: 'x', c });
      }
    }
  }
  P.push({ s: 'box', d: 'knot', x0: cx - 0.5, y0: y, z0: cz - 0.65, x1: cx + 0.5, y1: y + 0.75, z1: cz + 0.65, c });
}
function presents() {
  const P = [];
  const gift = (x, z, hw, y0, y1, c, rib, d = 'gift') => P.push({ s: 'box', d, x0: x - hw, y0, z0: z - hw, x1: x + hw, y1, z1: z + hw, c, c2: rib });
  gift(0, 0, 4, 0, 3.3, RED, YELLOW);
  gift(-1.4, -0.4, 2.2, 3.3, 6.3, BLUE, PINK);
  gift(-1.2, -0.2, 1.5, 6.3, 8.7, YELLOW, RED);
  bow(P, -1.2, -0.2, 8.7, RED);
  gift(5.05, 2.6, 1.0, 0, 1.1, TEAL, PAPER, 'step'); // jump 1.1 -> 2.2 -> 3.3 onto the big red one
  gift(5.05, 0.6, 1.0, 0, 2.2, PINK, PAPER, 'step');
  return { parts: P, chest: [2.6, 3.3, -2.4], prize: [2.7, 3.3, 2.4], deco: [RED, YELLOW] };
}
function cupcake() {
  const P = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.push({ s: 'box', d: 'leg', x0: sx * 2.3 - 0.35, y0: 0, z0: sz * 2.3 - 0.35, x1: sx * 2.3 + 0.35, y1: 5.6, z1: sz * 2.3 + 0.35, c: PAPER, c2: RED });
  for (const s of [-1, 1]) {
    P.push({ s: 'box', d: 'brace', x0: -1.95, y0: 3, z0: s * 2.3 - 0.12, x1: 1.95, y1: 3.26, z1: s * 2.3 + 0.12, c: INKC });
    P.push({ s: 'box', d: 'brace', x0: s * 2.3 - 0.12, y0: 3, z0: -1.95, x1: s * 2.3 + 0.12, y1: 3.26, z1: 1.95, c: INKC });
  }
  P.push({ s: 'box', d: 'deck', x0: -2.85, y0: 5.6, z0: -2.85, x1: 2.85, y1: 6.0, z1: 2.85, c: YELLOW });
  P.push({ s: 'drum', d: 'wrapper', x: 0, z: 0, r: 2.8, y0: 6.0, y1: 8.9, c: BLUE, c2: TEAL });
  P.push({ s: 'drum', d: 'frost', x: 0, z: 0, r: 3.25, y0: 8.9, y1: 10.2, c: PINK });
  P.push({ s: 'drum', d: 'frost', x: 0, z: 0, r: 2.45, y0: 10.2, y1: 11.4, c: PINK });
  P.push({ s: 'drum', d: 'frost', x: 0, z: 0, r: 1.55, y0: 11.4, y1: 12.5, c: PINK });
  P.push({ s: 'drum', d: 'cherry', x: 0, z: 0, r: 0.85, y0: 12.5, y1: 13.9, c: RED });
  return { parts: P, chest: null, prize: null, deco: [BLUE, PAPER] };
}
function hat() {
  const P = [{ s: 'cone', d: 'hat', x: 0, z: 0, r0: 4.0, r1: 0.35, y0: 0, y1: 11.2, c: BLUE, c2: YELLOW }];
  P.push({ s: 'drum', d: 'pom', x: 0, z: 0, r: 1.15, y0: 11.0, y1: 13.2, c: PINK });
  return { parts: P, chest: null, prize: null, deco: [VIOLET, YELLOW] };
}
const MAKE = { cake, presents, cupcake, hat };

// ---------------- collision boxes from parts
// A round body as n axis boxes with their corners on a slightly larger circle: the union stays within ~0.2 m of the drawn circle.
function discBoxes(x, z, r, y0, y1, out) {
  const n = r > 3.3 ? 9 : r > 2.2 ? 7 : r > 1.0 ? 5 : 3, th = (i) => (i + 0.5) * Math.PI / 2 / n;
  let notch = 1;
  for (let i = 0; i + 1 < n; i++) notch = Math.min(notch, Math.hypot(Math.cos(th(i + 1)), Math.sin(th(i))));
  const k = 2 / (notch + Math.cos(th(0))) * r;
  for (let i = 0; i < n; i++) out.push([x - k * Math.cos(th(i)), y0, z - k * Math.sin(th(i)), x + k * Math.cos(th(i)), y1, z + k * Math.sin(th(i))]);
}
function partBoxes(p, out) {
  if (p.s === 'box') out.push([p.x0, p.y0, p.z0, p.x1, p.y1, p.z1]);
  else if (p.s === 'drum') discBoxes(p.x, p.z, p.r, p.y0, p.y1, out);
  else if (p.s === 'cone') {
    const n = Math.round((p.y1 - p.y0) / 0.7), h = (p.y1 - p.y0) / n;
    for (let i = 0; i < n; i++) discBoxes(p.x, p.z, p.r0 + (p.r1 - p.r0) * (i + 0.5) / n, p.y0 + i * h, p.y0 + (i + 1) * h, out);
  } else if (p.s === 'seg') { // bounding box of the tilted bar
    const c = Math.abs(Math.cos(p.a)), s = Math.abs(Math.sin(p.a)), hr = (p.l * c + p.t * s) / 2, hy = (p.l * s + p.t * c) / 2;
    const hx = p.ax === 'x' ? hr : p.w / 2, hz = p.ax === 'x' ? p.w / 2 : hr;
    out.push([p.x - hx, p.y - hy, p.z - hz, p.x + hx, p.y + hy, p.z + hz]);
  }
  return out;
}

// ---------------- quarter turns + move to the tile centre
const rotXZ = (q, x, z) => (q === 0 ? [x, z] : q === 1 ? [-z, x] : q === 2 ? [-x, -z] : [z, -x]);
function place(p, q, cx, cz) {
  const o = Object.assign({}, p);
  if (p.s === 'box') {
    const a = rotXZ(q, p.x0, p.z0), b = rotXZ(q, p.x1, p.z1);
    o.x0 = r2(cx + Math.min(a[0], b[0])); o.x1 = r2(cx + Math.max(a[0], b[0])); o.z0 = r2(cz + Math.min(a[1], b[1])); o.z1 = r2(cz + Math.max(a[1], b[1]));
    o.y0 = r2(p.y0); o.y1 = r2(p.y1);
  } else {
    const a = rotXZ(q, p.x, p.z);
    o.x = r2(cx + a[0]); o.z = r2(cz + a[1]);
    if (p.s === 'seg') { o.y = r2(p.y); o.l = r2(p.l); if (q & 1) o.ax = 'z'; o.a = r2(q >= 2 ? Math.PI - p.a : p.a); }
  }
  return o;
}

// ---------------- which tiles get one (list = newArena's tiles with .kind set). mini: 3 on the ring around the start; classic: 4, mid map.
function pickLandmarks(list, seed, mode) {
  const rnd = mulberry32((seed ^ 0x1a4d3a2b) >>> 0), mini = mode === 'mini';
  const count = new Map();
  for (const t of list) count.set(t.kind, (count.get(t.kind) || 0) + 1);
  const cand = list.filter(t => {
    const ring = Math.max(Math.abs(t.gx), Math.abs(t.gz));
    return t.kind !== 'start' && (mini ? ring === 1 : ring >= 2 && t.d <= 60); // classic: inside the first storm circle (72 m)
  });
  const rest = TYPES.slice(2); // mini: both climbable ones + one of the other two
  const types = mini ? ['cake', 'presents', rest[Math.floor(rnd() * 2)]] : TYPES.slice();
  for (let i = types.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [types[i], types[j]] = [types[j], types[i]]; }
  // compare whole sets, not one tile at a time (a greedy pick could leave no room for the last one): far apart first, then a little luck.
  // The last tile of a kind is only used up when nothing else fits.
  for (const t of cand) t.lmLuck = rnd() * 8 - (t.kind === 'town' ? 3 : 0);
  let best = null, bs = -Infinity;
  const pick = [], walk = (from, md, luck) => {
    if (pick.length === types.length) {
      const used = new Map(); let last = 0;
      for (const t of pick) { const n = (used.get(t.kind) || 0) + 1; used.set(t.kind, n); if (n === count.get(t.kind)) last++; }
      const score = Math.min(md, 3 * TILE) + (md >= 2 * TILE - 0.1 ? 60 : 0) + luck - last * 40;
      if (score > bs) { bs = score; best = pick.slice(); }
      return;
    }
    for (let i = from; i < cand.length; i++) {
      const t = cand[i]; let d = md;
      for (const c of pick) d = Math.min(d, Math.hypot(c.gx - t.gx, c.gz - t.gz) * TILE);
      if (d < TILE + 1) continue; // never next door
      pick.push(t); walk(i + 1, d, luck + t.lmLuck); pick.pop();
    }
  };
  walk(0, 1e9, 0);
  const out = new Map();
  if (best) types.forEach((type, i) => out.set(best[i], type));
  for (const t of cand) delete t.lmLuck;
  return out;
}

// ---------------- the whole landmark tile (same shape as genTile's result, kind 'party')
function landmarkTile(gx, gz, type, tseed, appearAt) {
  const rnd = mulberry32((tseed ^ 0x6c616e64) >>> 0);
  const cx = gx * TILE, cz = gz * TILE;
  const q = Math.abs(cx) >= Math.abs(cz) ? (cx > 0 ? 2 : 0) : (cz > 0 ? 3 : 1); // the front faces the island centre
  const T = {
    k: gx + ',' + gz, gx, gz, kind: 'party', seed: tseed, appearAt, dropAt: 0, warnAt: 0,
    houses: [], solids: [], trees: [], rocks: [], scrap: [], cacti: [], props: [], towers: [], chests: [], stairs: [],
  };
  let n = 0;
  const nid = () => `t${gx}_${gz}_${n++}`;
  const def = MAKE[type](), parts = def.parts.map(p => place(p, q, cx, cz)), boxes = [];
  for (const p of parts) partBoxes(p, boxes);
  for (const b of boxes) T.solids.push([r2(b[0]), r2(b[1]), r2(b[2]), r2(b[3]), r2(b[4]), r2(b[5]), 'lm']);
  const foot = [1e9, 1e9, -1e9, -1e9]; // ground footprint (bots walk around it)
  for (const b of boxes) if (b[1] < 1.8) { foot[0] = Math.min(foot[0], b[0]); foot[1] = Math.min(foot[1], b[2]); foot[2] = Math.max(foot[2], b[3]); foot[3] = Math.max(foot[3], b[5]); }
  const at = (x, z) => { const a = rotXZ(q, x, z); return [r2(cx + a[0]), r2(cz + a[1])]; };
  T.lm = { t: type, name: NAMES[type], x: cx, z: cz, q, deco: def.deco, parts, foot: foot.map(r2), prize: null };
  if (def.chest) {
    const [x, z] = at(def.chest[0], def.chest[2]);
    T.chests.push({ id: nid(), x, z, y: def.chest[1], open: false, variant: 'gold' });
    const [px, pz] = at(def.prize[0], def.prize[2]);
    T.lm.prize = [px, def.prize[1], pz];
  }
  { const [x, z] = at(-8.2, rnd() < 0.5 ? 7.6 : -7.6); T.chests.push({ id: nid(), x, z, open: false, variant: 'chest' }); }
  const solid = (x, z, hw, h) => T.solids.push([r2(x - hw), 0, r2(z - hw), r2(x + hw), r2(h), r2(z + hw), -1]);
  // a little cover around the foot: crates, scrap heaps (building material) and two cacti, in the tile corners
  for (const [lx, lz] of [[7.8, 7.8], [-8.6, 2.2], [1.5, -8.7]]) { const [x, z] = at(lx + rnd() * 0.6, lz + rnd() * 0.6); T.props.push({ t: 'crate', x, z, rot: 0, s: 1 }); solid(x, z, 0.6, 1.2); }
  for (const [lx, lz] of [[7.8, -7.8], [-2, 8.6]]) { const [x, z] = at(lx, lz), s = r2(0.9 + rnd() * 0.3); T.scrap.push({ id: nid(), x, z, s }); solid(x, z, 0.9 * s, s); }
  for (const [lx, lz] of [[-9.4, -2.8], [5, 9.4]]) { const [x, z] = at(lx, lz), s = r2(0.8 + rnd() * 0.5); T.cacti.push({ id: nid(), x, z, s }); solid(x, z, 0.35 * s, 2.3 * s); }
  return T;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------- bot routing: if the straight way to the goal crosses a landmark, head for the best corner of its footprint first.
function segRect(ax, az, bx, bz, r) { // does the segment a-b cross rect [x0,z0,x1,z1]?
  let t0 = 0, t1 = 1;
  for (const [o, d, lo, hi] of [[ax, bx - ax, r[0], r[2]], [az, bz - az, r[1], r[3]]]) {
    if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) return false; continue; }
    let u = (lo - o) / d, v = (hi - o) / d; if (u > v) [u, v] = [v, u];
    if (u > t0) t0 = u; if (v < t1) t1 = v;
    if (t0 >= t1) return false;
  }
  return true;
}
function detour(foot, px, pz, gx, gz) {
  const R = [foot[0] - 0.6, foot[1] - 0.6, foot[2] + 0.6, foot[3] + 0.6];
  const inside = (x, z) => x > R[0] && x < R[2] && z > R[1] && z < R[3];
  if (inside(px, pz) || inside(gx, gz) || !segRect(px, pz, gx, gz, R)) return null;
  const C = [];
  for (const [x, z] of [[0, 1], [2, 1], [2, 3], [0, 3]]) C.push([foot[x] + (x ? 1.1 : -1.1), foot[z] + (z === 3 ? 1.1 : -1.1)]);
  // shortest way from each corner to the goal (straight if it sees the goal, else along the sides), so the choice never flips back and forth
  const D = C.map(c => (segRect(c[0], c[1], gx, gz, R) ? Infinity : Math.hypot(gx - c[0], gz - c[1])));
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 4; i++) for (const j of [(i + 1) % 4, (i + 3) % 4]) D[i] = Math.min(D[i], D[j] + Math.hypot(C[i][0] - C[j][0], C[i][1] - C[j][1]));
  let best = null, bd = Infinity;
  for (let i = 0; i < 4; i++) {
    const a = Math.hypot(C[i][0] - px, C[i][1] - pz);
    if (a < 0.35 || segRect(px, pz, C[i][0], C[i][1], R)) continue;
    if (a + D[i] < bd) { bd = a + D[i]; best = C[i]; }
  }
  return best;
}

module.exports = { TYPES, NAMES, pickLandmarks, landmarkTile, partBoxes, detour };
