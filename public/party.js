// party.js: code-built scenery and markers for the named places, downed players and the Grapple Ribbon. Everything here is decoration:
// nothing collides and nothing is hit by shots.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const PLACES = ['Candle Town', 'Balloon Fair', 'Cake Quarry', 'Present Depot'];

// ---- landmarks: one merged, vertex-coloured mesh per place (plus an unlit one for flames), all of it thin below 4 m
const MAT = { body: null, glow: null };
const GEO = new Map();
function kit() {
  const body = [], glow = [], c = new THREE.Color();
  const add = (list) => (g, hex, x, y, z, rx = 0, rz = 0) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    n.deleteAttribute('uv');
    if (rx) n.rotateX(rx);
    if (rz) n.rotateZ(rz);
    n.translate(x, y, z);
    c.set(hex);
    const count = n.attributes.position.count, col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    n.setAttribute('color', new THREE.BufferAttribute(col, 3));
    list.push(n);
  };
  return { a: add(body), lit: add(glow), body, glow };
}
const cyl = (rt, rb, h, seg = 14) => new THREE.CylinderGeometry(rt, rb, h, seg);
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const ball = (r, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
const BRIGHT = [0xff4f81, 0x3fa9f5, 0xffd45c, 0x52d273, 0xa66cff, 0xff7a3d];

const BUILD = {
  'Candle Town'(k) { // three giant birthday candles on thin sticks
    [[0, 0, 9, 0xff5a8a], [-3.4, 1.8, 6.5, 0x4aa9ff], [3.2, -1.6, 7.5, 0x52d273]].forEach(([x, z, h, hex]) => {
      k.a(cyl(0.18, 0.22, 5), 0xfff3e0, x, 2.5, z);
      k.a(cyl(0.95, 0.95, h), hex, x, 5 + h / 2, z);
      for (let y = 5.8; y < 5 + h - 0.5; y += 1.5) k.a(cyl(0.99, 0.99, 0.4), 0xfff3e0, x, y, z, 0, 0.16);
      k.a(cyl(0.1, 0.1, 0.6, 6), 0x3b3458, x, 5 + h + 0.3, z);
      k.lit(ball(0.62), 0xffa23a, x, 5 + h + 1.1, z);
      k.lit(new THREE.ConeGeometry(0.55, 1.4, 12), 0xffd45c, x, 5 + h + 1.95, z);
    });
  },
  'Balloon Fair'(k) { // two balloon bunches on poles joined by bunting
    for (const side of [-1, 1]) {
      const px = side * 5;
      k.a(cyl(0.14, 0.18, 6.4, 8), 0xfff3e0, px, 3.2, 0);
      [[0, 3.8, 0], [-1.4, 2.6, 0.6], [1.4, 2.8, -0.5], [0.5, 2.0, 1.4], [-0.6, 2.2, -1.4], [0, 1.2, 0]].forEach(([dx, dy, dz], i) => {
        const g = ball(1.15, 14, 10);
        g.scale(1, 1.22, 1);
        k.a(g, BRIGHT[(i + (side > 0 ? 3 : 0)) % 6], px + dx, 6.6 + dy, dz);
        k.a(cyl(0.02, 0.02, dy + 0.4, 4), 0xffffff, px + dx * 0.5, 6.2 + dy * 0.5, dz * 0.5);
      });
    }
    for (let i = 0; i <= 12; i++) {
      const u = i / 12, x = -5 + u * 10, y = 6.2 - Math.sin(u * Math.PI) * 1.1;
      const flag = new THREE.ConeGeometry(0.38, 0.8, 3);
      flag.scale(1, 1, 0.15);
      k.a(flag, BRIGHT[i % 6], x, y - 0.42, 0, Math.PI);
      if (i < 12) {
        const y2 = 6.2 - Math.sin((i + 1) / 12 * Math.PI) * 1.1;
        k.a(box(Math.hypot(10 / 12, y2 - y), 0.07, 0.07), 0xffffff, x + 5 / 12, (y + y2) / 2, 0, 0, Math.atan2(y2 - y, 10 / 12));
      }
    }
  },
  'Cake Quarry'(k) { // a giant three-layer cake held high on four thin posts
    for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) k.a(cyl(0.16, 0.2, 5.2, 8), 0xfff3e0, x, 2.6, z);
    k.a(cyl(5, 5, 0.35, 24), 0xdfe8f6, 0, 5.3, 0);
    [[4.5, 2.2, 0xc9743c, 6.55], [3.3, 2.0, 0xff8fb8, 8.65], [2.1, 1.8, 0xfff0c8, 10.55]].forEach(([r, h, hex, y]) => {
      k.a(cyl(r, r, h, 24), hex, 0, y, 0);
      k.a(cyl(r + 0.14, r + 0.14, 0.34, 24), 0xfff8ee, 0, y + h / 2, 0);
      for (let i = 0; i < 12; i++) { const t = i / 12 * Math.PI * 2; k.a(ball(0.28, 8, 6), BRIGHT[i % 6], Math.cos(t) * r, y - 0.1, Math.sin(t) * r); }
    });
    k.a(cyl(0.22, 0.22, 1.5, 10), 0x4aa9ff, 0, 12.2, 0);
    k.lit(ball(0.34), 0xffa23a, 0, 13.2, 0);
    k.lit(new THREE.ConeGeometry(0.3, 0.8, 10), 0xffd45c, 0, 13.65, 0);
  },
  'Present Depot'(k) { // a tower of wrapped presents on a thin pole
    k.a(cyl(0.3, 0.36, 5, 10), 0x5e6e9c, 0, 2.5, 0);
    let y = 5;
    [[5.4, 0xff4f81, 0xffd45c, 0.1], [4.2, 0x3fa9f5, 0xffffff, -0.35], [3.1, 0x52d273, 0xff5aa8, 0.5], [2.1, 0xa66cff, 0xffd45c, -0.2]].forEach(([w, hex, rib, turn]) => {
      const h = w * 0.62;
      for (const [g, col] of [[box(w, h, w), hex], [box(w + 0.08, h + 0.08, w * 0.18), rib], [box(w * 0.18, h + 0.08, w + 0.08), rib]]) { g.rotateY(turn); k.a(g, col, 0, y + h / 2, 0); }
      y += h + 0.05;
    });
    for (const s of [-1, 1]) k.a(new THREE.TorusGeometry(0.6, 0.18, 8, 16), 0xffd45c, s * 0.55, y + 0.4, 0, 0, s * 0.7);
  },
};

export function makeLandmark(place) {
  if (!BUILD[place]) return null;
  if (!MAT.body) { MAT.body = new THREE.MeshLambertMaterial({ vertexColors: true }); MAT.glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); }
  let geo = GEO.get(place);
  if (!geo) {
    const k = kit();
    BUILD[place](k);
    geo = { body: mergeGeometries(k.body), glow: k.glow.length ? mergeGeometries(k.glow) : null };
    for (const g of k.body.concat(k.glow)) g.dispose();
    GEO.set(place, geo);
  }
  const root = new THREE.Group();
  const add = (g, m) => { const mesh = new THREE.Mesh(g, m); mesh.raycast = () => {}; root.add(mesh); return mesh; };
  add(geo.body, MAT.body).castShadow = true;
  if (geo.glow) add(geo.glow, MAT.glow);
  return root;
}

// ---- the marker over a downed player: a heart-cross badge with the bleed-out meter. Teammates' markers show through walls.
export function makeDownedMarker() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  sprite.scale.set(1.1, 0.82, 1);
  sprite.raycast = () => {};
  let shown = '';
  sprite.userData.set = (hp, mate) => {
    const h = Math.round(Math.max(0, Math.min(100, hp)) / 4) * 4, key = h + (mate ? 'm' : 'e');
    if (key === shown) return;
    shown = key;
    sprite.material.depthTest = !mate;
    sprite.renderOrder = mate ? 31 : 6;
    const c = canvas.getContext('2d');
    if (!c) return;
    c.clearRect(0, 0, 128, 96);
    c.fillStyle = mate ? '#2bd66a' : '#ff5a5f';
    c.strokeStyle = '#ffffff';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(64, 36, 30, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.fillStyle = '#ffffff';
    c.fillRect(57, 19, 14, 34);
    c.fillRect(47, 29, 34, 14);
    c.fillStyle = 'rgba(42,33,64,.9)';
    c.fillRect(14, 74, 100, 16);
    c.fillStyle = h > 30 ? '#ffd45c' : '#ff5a5f';
    c.fillRect(17, 77, 94 * h / 100, 10);
    tex.needsUpdate = true;
  };
  sprite.userData.dispose = () => { tex.dispose(); sprite.material.dispose(); };
  return sprite;
}

// ---- the ribbon between a hand and its anchor: a flat two-sided strip with a gentle wave
const RIBBON_N = 16;
export function makeRibbon() {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(RIBBON_N * 2 * 3), index = [];
  for (let i = 0; i < RIBBON_N - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff5aa8, side: THREE.DoubleSide, toneMapped: false }));
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.userData.set = (from, to, t) => {
    const dx = to.x - from.x, dz = to.z - from.z, flat = Math.hypot(dx, dz) || 1, sx = -dz / flat, sz = dx / flat;
    for (let i = 0; i < RIBBON_N; i++) {
      const u = i / (RIBBON_N - 1), wave = Math.sin(u * 14 - t * 18) * 0.16 * Math.sin(u * Math.PI);
      const x = from.x + dx * u, y = from.y + (to.y - from.y) * u + wave, z = from.z + dz * u;
      pos.set([x + sx * 0.02, y + 0.07, z + sz * 0.02, x - sx * 0.02, y - 0.07, z - sz * 0.02], i * 6);
    }
    geo.attributes.position.needsUpdate = true;
  };
  mesh.userData.dispose = () => { geo.dispose(); mesh.material.dispose(); };
  return mesh;
}
