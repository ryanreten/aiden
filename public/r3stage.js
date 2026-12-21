// r3stage.js: style2V3 lobby stage set dressing (NEW file, V3). The stage group itself (backdrop, pads) is built by visuals.js buildStage; this adds the party set around it:
// two swags of bunting, a "HAPPY BIRTHDAY" flag banner, a field of soft out-of-focus lights (depth), and two clusters of balloons with strings at the sides.
// Everything is cheap (a few draw calls, no per-frame work) and is disposed through the returned dispose().
import * as THREE from 'three';

const COLS = [0xff4fa3, 0x18d6c0, 0xffd23f, 0x8a4dff, 0xff9a1f, 0x5fb8ff];
const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

export function dressStage(g, o) { // o = { R (backdrop radius), z0 (arc centre z), canvasTex }
  const R = o.R, Z0 = o.z0, rnd = rng(20261208);
  const geos = [], mats = [], texs = [];
  const arc = (th, r) => [r * Math.cos(th), -r * Math.sin(th) + Z0];
  const own = (x, list) => { list.push(x); return x; };
  // ---- bunting: 2 strings of 3 swags each with triangular flags (one merged mesh) + the strings (line segments)
  const P = [], C = [], L = [], c = new THREE.Color();
  [[7.1, 0.6, R - 0.9], [5.7, 0.5, R - 0.5]].forEach(([y0, sag, r], k) => {
    const N = 24, pt = (i) => { const t = i / N, th = Math.PI * (0.14 + 0.72 * t), f = (t * 3) % 1, [x, z] = arc(th, r); return [x, y0 - sag * (1 - Math.pow(2 * f - 1, 2)) * 1.0 + (k ? 0.0 : 0.0), z]; };
    for (let i = 0; i < N; i++) {
      const a = pt(i), b = pt(i + 1), m = [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 0.62, (a[2] + b[2]) / 2];
      P.push(...a, ...b, ...m); c.setHex(COLS[(i + k * 2) % COLS.length]); for (let q = 0; q < 3; q++) C.push(c.r, c.g, c.b);
      L.push(...a, ...b);
    }
  });
  const fg = own(new THREE.BufferGeometry(), geos); fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  const fm = own(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }), mats);
  const flags = new THREE.Mesh(fg, fm); flags.raycast = () => {}; g.add(flags);
  const lg = own(new THREE.BufferGeometry(), geos); lg.setAttribute('position', new THREE.Float32BufferAttribute(L, 3));
  const lines = new THREE.LineSegments(lg, own(new THREE.LineBasicMaterial({ color: 0x2a1a4a, fog: false }), mats)); lines.raycast = () => {}; g.add(lines);
  // ---- flag banner "HAPPY BIRTHDAY" (canvas texture on a plane, facing the lobby camera)
  if (o.canvasTex) {
    const tex = own(o.canvasTex(1024, 128, (cx, w, h) => {
      const text = 'HAPPY BIRTHDAY', n = text.length, cell = w / n;
      cx.font = '700 84px Oswald, Impact, "Arial Narrow", sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.lineJoin = 'round';
      for (let i = 0; i < n; i++) {
        if (text[i] === ' ') continue;
        const x = cell * (i + 0.5), col = '#' + COLS[i % COLS.length].toString(16).padStart(6, '0');
        cx.fillStyle = col; cx.beginPath(); cx.moveTo(x - cell * 0.46, 8); cx.lineTo(x + cell * 0.46, 8); cx.lineTo(x + cell * 0.46, h - 36); cx.lineTo(x, h - 6); cx.lineTo(x - cell * 0.46, h - 36); cx.closePath(); cx.fill();
        cx.lineWidth = 5; cx.strokeStyle = 'rgba(40,10,90,.55)'; cx.stroke();
        cx.fillStyle = '#fff'; cx.fillText(text[i], x, h * 0.42);
      }
    }), texs);
    const bm = own(new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, side: THREE.DoubleSide }), mats);
    const bn = new THREE.Mesh(own(new THREE.PlaneGeometry(9.5, 1.2), geos), bm); bn.position.set(0, 7.9, Z0 - (R - 1.1)); bn.raycast = () => {}; g.add(bn);
    // ---- soft out-of-focus lights (additive discs) spread over the backdrop for depth
    const dot = own(o.canvasTex(64, 64, (cx, w, h) => { const gr = cx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, w, h); }), texs);
    for (let i = 0; i < 34; i++) {
      const th = Math.PI * (0.1 + 0.8 * rnd()), r = R - 0.4 - rnd() * 1.4, [x, z] = arc(th, r), y = 1.2 + rnd() * 6.8, s = 0.7 + rnd() * 1.9;
      const sm = own(new THREE.SpriteMaterial({ map: dot, color: COLS[i % COLS.length], transparent: true, opacity: 0.26 + rnd() * 0.22, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), mats);
      const spr = new THREE.Sprite(sm); spr.position.set(x, y, z); spr.scale.set(s, s, 1); spr.raycast = () => {}; g.add(spr);
    }
  }
  // ---- balloon clusters on both sides (shared geometry, one material per colour) with strings down to the floor
  const bg = own(new THREE.SphereGeometry(0.52, 14, 10), geos), kg = own(new THREE.ConeGeometry(0.09, 0.14, 6), geos);
  const bmats = COLS.map((hex) => own(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.32, metalness: 0.0 }), mats));
  const sp = [];
  for (const side of [-1, 1]) for (let i = 0; i < 7; i++) {
    const th = Math.PI * (side < 0 ? 0.80 + 0.07 * rnd() : 0.13 + 0.07 * rnd()), r = R - 2.0 - rnd() * 1.6, [x, z] = arc(th, r), y = 2.2 + rnd() * 3.2 + (i % 3) * 0.5;
    const m = new THREE.Mesh(bg, bmats[(i + (side < 0 ? 0 : 3)) % COLS.length]); m.position.set(x, y, z); m.scale.y = 1.16; m.castShadow = false; m.raycast = () => {}; g.add(m);
    const k = new THREE.Mesh(kg, m.material); k.position.set(x, y - 0.62, z); k.rotation.x = Math.PI; k.raycast = () => {}; g.add(k);
    sp.push(x, y - 0.68, z, x + (rnd() - 0.5) * 0.5, 0.05, z + (rnd() - 0.5) * 0.4);
  }
  const sg = own(new THREE.BufferGeometry(), geos); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const strings = new THREE.LineSegments(sg, own(new THREE.LineBasicMaterial({ color: 0xe8dcff, fog: false }), mats)); strings.raycast = () => {}; g.add(strings);
  return { dispose() { for (const x of geos) x.dispose(); for (const x of mats) x.dispose(); for (const x of texs) x.dispose(); } };
}
