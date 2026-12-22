// landmarks.js: the four birthday-party landmarks (geometry + map icon). The server (island.js) sends the PARTS in T.lm; the collision boxes are made from
// the same parts there. Everything solid is drawn within ~0.2 m of its boxes; trims are at most 0.15 m proud. No three.js import: the Bake helpers come from visuals.js,
// everything goes into the tile's merged content mesh (flat colour, no textures, no lights) + the tile's decal mesh.

const INKC = 0x14101f, PAPER = 0xfff6df, YELLOW = 0xffd21f, RED = 0xff3b30, BLUE = 0x1e9bff, TEAL = 0x16c7b0, PINK = 0xff4fa3, VIOLET = 0x5a3fd6;
const TAU = Math.PI * 2;
const SPRINKLE = [YELLOW, BLUE, TEAL, RED, VIOLET];

// surface of revolution from a list of [radius, y] points (normals from the profile)
function turn(B, x, z, pts, col, seg = 18) {
  for (let i = 0; i + 1 < pts.length; i++) { // one band per profile segment: hard edges stay hard (the ink pass draws them)
    const [r0, y0] = pts[i], [r1, y1] = pts[i + 1], dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1, n = [dy / l, -dr / l];
    B.rev([[r0, y0, n[0], n[1]], [r1, y1, n[0], n[1]]], seg, x, 0, z, col);
  }
}
const box = (B, TPL, x0, y0, z0, x1, y1, z1, col) => B.l(TPL.box, (x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, col);
// thing on the surface of a drum: at angle a, radius r
const around = (B, TPL, tpl, x, z, r, a, y, sx, sy, sz, col) => B.l(tpl, x + Math.cos(a) * r, y, z + Math.sin(a) * r, sx, sy, sz, col, -a);

const PART = {
  tier(B, T, p, x, z) { // a cake layer: sponge, a filling stripe, thick icing with drips, sprinkles, an ink line at the foot
    const { r, y0, y1 } = p, h = y1 - y0;
    turn(B, x, z, [[r, y0], [r, y1 - 0.5]], p.c);
    turn(B, x, z, [[r + 0.04, y0], [r + 0.04, y0 + 0.16]], INKC);
    turn(B, x, z, [[r + 0.03, y0 + h * 0.36], [r + 0.03, y0 + h * 0.5]], p.c === PAPER ? TEAL : VIOLET);
    turn(B, x, z, [[r, y1 - 0.55], [r + 0.13, y1 - 0.45], [r + 0.13, y1 - 0.1], [r, y1]], p.c2);
    turn(B, x, z, [[r, y1], [0.02, y1]], p.c2);
    const n = Math.round(r * 3);
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, len = 0.3 + ((i * 7) % 5) * 0.17;
      around(B, T.TPL, T.TPL.box, x, z, r + 0.02, a, y1 - 0.45 - len, 0.2, len, 0.3, p.c2);
      around(B, T.TPL, T.TPL.sphT, x, z, r + 0.02, a, y1 - 0.45 - len, 0.12, 0.14, 0.17, p.c2);
      if (i % 2 === 0) around(B, T.TPL, T.TPL.box, x, z, r + 0.03, a + 0.5 / n * TAU, y0 + h * (0.12 + ((i * 3) % 4) * 0.045), 0.06, 0.09, 0.3, SPRINKLE[i % 5]);
    }
  },
  candle(B, T, p, x0, z0, x1, z1) {
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0;
    box(B, T.TPL, x0, p.y0, z0, x1, p.y1, z1, p.c);
    for (let y = p.y0 + 0.25; y < p.y1 - 0.25; y += 0.55) B.l(T.TPL.box, x, y, z, w + 0.03, 0.2, w + 0.03, PAPER);
    B.l(T.TPL.box, x, p.y1, z, 0.07, 0.22, 0.07, INKC);
    B.l(T.TPL.sph, x, p.y1 + 0.55, z, 0.3, 0.42, 0.3, 0xff8a1f); B.l(T.TPL.cone, x, p.y1 + 0.72, z, 0.21, 0.55, 0.21, 0xff8a1f);
    B.l(T.TPL.sphT, x, p.y1 + 0.5, z, 0.34, 0.24, 0.34, YELLOW);
  },
  step(B, T, p, x0, z0, x1, z1) { // the wafer steps (cake) and the two little presents (jump up)
    if (p.c2 !== undefined) return PART.gift(B, T, p, x0, z0, x1, z1);
    box(B, T.TPL, x0, p.y0, z0, x1, p.y1 - 0.1, z1, p.c);
    box(B, T.TPL, x0 - 0.03, p.y1 - 0.1, z0 - 0.03, x1 + 0.03, p.y1, z1 + 0.03, PINK); // a pink tread you can read as "walk here"
  },
  gift(B, T, p, x0, z0, x1, z1) {
    const { y0, y1 } = p, x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, rw = Math.max(0.3, w * 0.16), lid = Math.min(0.55, (y1 - y0) * 0.24);
    box(B, T.TPL, x0, y0, z0, x1, y1 - 0.02, z1, p.c);
    box(B, T.TPL, x0 - 0.09, y1 - lid, z0 - 0.09, x1 + 0.09, y1, z1 + 0.09, p.c); // lid
    box(B, T.TPL, x0 - 0.1, y1 - lid - 0.09, z0 - 0.1, x1 + 0.1, y1 - lid, z1 + 0.1, INKC); // the ink line under the lid
    box(B, T.TPL, x0 - 0.03, y0, z0 - 0.03, x1 + 0.03, y0 + 0.14, z1 + 0.03, INKC);
    box(B, T.TPL, x - rw / 2, y0, z0 - 0.12, x + rw / 2, y1 + 0.03, z1 + 0.12, p.c2); // ribbon, both ways round
    box(B, T.TPL, x0 - 0.12, y0, z - rw / 2, x1 + 0.12, y1 + 0.035, z + rw / 2, p.c2);
    if (w > 2.5) for (let i = 0; i < 16; i++) { // paper pattern: confetti dots on the four faces
      const side = i % 4, u = (((i * 53) % 17) / 17 - 0.5) * (w - 0.7), yy = y0 + 0.4 + ((i * 29) % 13) / 13 * (y1 - y0 - lid - 0.9);
      if (Math.abs(u) < rw) continue;
      if (side < 2) B.l(T.TPL.sphT, x + u, yy, side ? z1 : z0, 0.19, 0.19, 0.03, PAPER);
      else B.l(T.TPL.sphT, side === 2 ? x1 : x0, yy, z + u * d / w, 0.03, 0.19, 0.19, PAPER);
    }
  },
  knot(B, T, p, x0, z0, x1, z1) { B.rl((x0 + x1) / 2, p.y0, (z0 + z1) / 2, x1 - x0, p.y1 - p.y0, z1 - z0, p.c, 0.18); },
  leg(B, T, p, x0, z0, x1, z1) { // candy-striped legs
    box(B, T.TPL, x0, p.y0, z0, x1, p.y1, z1, p.c);
    for (let y = p.y0 + 0.35; y < p.y1 - 0.5; y += 1.1) box(B, T.TPL, x0 - 0.04, y, z0 - 0.04, x1 + 0.04, y + 0.55, z1 + 0.04, p.c2);
    box(B, T.TPL, x0 - 0.12, p.y0, z0 - 0.12, x1 + 0.12, p.y0 + 0.3, z1 + 0.12, INKC);
  },
  brace(B, T, p, x0, z0, x1, z1) { box(B, T.TPL, x0, p.y0, z0, x1, p.y1, z1, p.c); },
  deck(B, T, p, x0, z0, x1, z1) {
    box(B, T.TPL, x0, p.y0, z0, x1, p.y1, z1, p.c);
    box(B, T.TPL, x0 - 0.04, p.y0, z0 - 0.04, x1 + 0.04, p.y0 + 0.13, z1 + 0.04, INKC);
  },
  wrapper(B, T, p, x, z) { // the pleated paper cup
    const { r, y0, y1 } = p;
    turn(B, x, z, [[0.02, y0], [r - 0.2, y0], [r, y1]], p.c);
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU, rm = r - 0.08, lean = Math.atan2(0.2, y1 - y0);
      B.l(T.TPL.box, x + Math.cos(a) * rm, y0, z + Math.sin(a) * rm, 0.07, y1 - y0, 0.44, p.c2, -a, 0, -lean);
    }
    turn(B, x, z, [[r - 0.16, y0], [r - 0.14, y0 + 0.16]], INKC);
    turn(B, x, z, [[r + 0.05, y1 - 0.16], [r + 0.05, y1]], INKC);
  },
  frost(B, T, p, x, z) { // one swirl of frosting: a fat soft ring with sprinkles
    const { r, y0, y1 } = p, h = y1 - y0;
    turn(B, x, z, [[r - 0.45, y0], [r - 0.08, y0 + h * 0.18], [r + 0.04, y0 + h * 0.45], [r - 0.1, y0 + h * 0.75], [r - 0.5, y1 - 0.04], [0.02, y1]], p.c);
    turn(B, x, z, [[r - 0.42, y0 + 0.02], [r - 0.2, y0 + 0.14]], INKC);
    const n = Math.round(r * 5);
    for (let i = 0; i < n; i++) around(B, T.TPL, T.TPL.box, x, z, r - 0.02, i / n * TAU + r, y0 + h * (0.28 + ((i * 3) % 4) * 0.1), 0.08, 0.11, 0.34, SPRINKLE[i % 5]);
  },
  cherry(B, T, p, x, z) {
    const R = p.r, y = (p.y0 + p.y1) / 2 - 0.1;
    B.l(T.TPL.sphH, x, y, z, R, R * 0.82, R, p.c);
    B.l(T.TPL.sphT, x + R * 0.45, y + R * 0.3, z + R * 0.45, R * 0.24, R * 0.2, R * 0.24, PAPER);
    B.l(T.TPL.box, x + 0.1, y + R * 0.7, z, 0.12, 0.85, 0.12, INKC, 0, 0, -0.45);
  },
  hat(B, T, p, x, z) { // the party hat: bold stripes, polka dots, a frilly brim
    const { r0, r1, y0, y1 } = p, n = 6, rad = (y) => r0 + (r1 - r0) * (y - y0) / (y1 - y0), h = (y1 - y0) / n;
    for (let i = 0; i < n; i++) turn(B, x, z, [[rad(y0 + i * h), y0 + i * h], [rad(y0 + (i + 1) * h), y0 + (i + 1) * h]], i % 2 ? p.c2 : p.c);
    for (let i = 0; i < n; i += 2) { // dots on the blue stripes
      const y = y0 + (i + 0.5) * h, rr = rad(y), m = Math.max(3, Math.round(rr * 1.8)), s = 0.24 + rr * 0.09;
      for (let k = 0; k < m; k++) around(B, T.TPL, T.TPL.sphT, x, z, rr - 0.03, k / m * TAU + i, y, 0.14, s, s, PINK);
    }
    turn(B, x, z, [[r0 + 0.04, y0], [r0 - 0.02, y0 + 0.18]], INKC);
    for (let k = 0; k < 24; k++) around(B, T.TPL, T.TPL.sphT, x, z, r0 - 0.16, k / 24 * TAU, y0 + 0.36, 0.34, 0.34, 0.42, k % 2 ? PAPER : PINK);
  },
  pom(B, T, p, x, z) {
    const y = (p.y0 + p.y1) / 2, R = p.r * 0.78;
    B.l(T.TPL.sphH, x, y, z, R, R, R, p.c);
    for (let i = 0; i < 14; i++) { // fluff: little balls on a golden spiral
      const v = 1 - 2 * (i + 0.5) / 14, q = Math.sqrt(1 - v * v), a = i * 2.39996;
      B.l(T.TPL.sph, x + Math.cos(a) * q * R * 0.86, y + v * R * 0.86, z + Math.sin(a) * q * R * 0.86, 0.34, 0.34, 0.34, i % 3 ? p.c : PAPER);
    }
  },
};

/** B: the tile's content Bake, D: its decal Bake; env = { TPL, MID, decSector, decCol } from visuals.js; (cx, cz) = tile centre. */
export function bakeLandmark(B, D, lm, cx, cz, env) {
  B.frame(0, 0, 0); B.mid = env.MID.flat;
  for (const p of (lm.parts || [])) {
    if (p.s === 'seg') { // tilted ribbon bar, centred on (x, y, z)
      const x = p.x - cx, z = p.z - cz, c = Math.cos(p.a), s = Math.sin(p.a), t = p.t / 2;
      if (p.ax === 'z') B.l(env.TPL.box, x, p.y - c * t, z + s * t, p.w, p.t, p.l, p.c, 0, -p.a, 0);
      else B.l(env.TPL.box, x + s * t, p.y - c * t, z, p.l, p.t, p.w, p.c, 0, 0, p.a);
    } else if (p.s === 'box') PART[p.d](B, env, p, p.x0 - cx, p.z0 - cz, p.x1 - cx, p.z1 - cz);
    else PART[p.d](B, env, p, p.x - cx, p.z - cz);
  }
  if (D && env.decSector) { // a painted sunburst around the foot: from the ground or the air the spot says "party here"
    // soft on purpose: mixed towards the sand, with bare ground between the rays, so players stay the loudest thing on it
    const mix = (h, k) => [16, 8, 0].reduce((o, sh) => o | Math.round(((h >> sh) & 255) * (1 - k) + ((0xffd97a >> sh) & 255) * k) << sh, 0);
    const hex = (lm.deco || [PINK, PAPER])[0], a = env.decCol(mix(hex, 0.62)), rim = env.decCol(mix(hex, 0.3)), F = env.MID.flat, x = lm.x - cx, z = lm.z - cz, ink = env.decCol(INKC);
    for (let i = 0; i < 24; i += 2) env.decSector(D, 0, 8.6, i / 24 * TAU, (i + 1) / 24 * TAU, 2, 0.055, a, 1, 1, F, x, z);
    env.decSector(D, 8.6, 8.75, 0, TAU, 48, 0.056, ink, 1, 1, F, x, z);
    env.decSector(D, 8.75, 9.2, 0, TAU, 48, 0.056, rim, 1, 1, F, x, z);
  }
  B.frame(0, 0, 0);
}

// ---------------- map icon: a small inked silhouette, centred on (x, y), s = half height in pixels
export function mapIcon(ctx, x, y, type, s = 8) {
  const k = s / 8;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  ctx.lineWidth = 1.8; ctx.strokeStyle = '#14101f'; ctx.lineJoin = 'round';
  const rect = (rx, ry, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(rx, ry, w, h); ctx.strokeRect(rx, ry, w, h); };
  const dot = (cx, cy, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill(); ctx.stroke(); };
  if (type === 'cake') { rect(-7, 2, 14, 5, '#ff4fa3'); rect(-5, -3, 10, 5, '#fff6df'); rect(-1.5, -8, 3, 5, '#ffd21f'); }
  else if (type === 'presents') { rect(-7, -2, 14, 9, '#ff3b30'); rect(-1.5, -2, 3, 9, '#ffd21f'); dot(-3, -5, 2.8, '#ff3b30'); dot(3, -5, 2.8, '#ff3b30'); }
  else if (type === 'cupcake') { rect(-4.5, 1, 9, 6, '#1e9bff'); dot(0, -1, 5.5, '#ff4fa3'); dot(0, -6.5, 2, '#ff3b30'); }
  else { ctx.fillStyle = '#1e9bff'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(7, 7); ctx.lineTo(-7, 7); ctx.closePath(); ctx.fill(); ctx.stroke(); rect(-4, 1, 8, 2.5, '#ffd21f'); dot(0, -7, 2.4, '#ff4fa3'); }
  ctx.restore();
}
