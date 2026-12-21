// Z1: software preview (no GPU, no Chrome): skins an assembled hero at the bind pose (+ bone scales, optional UAL clip time) and renders views to PNG.
import { THREE } from './lib.mjs';
import { encodePNG } from './png.mjs';
import fs from 'node:fs';
const { Matrix4, Vector3 } = THREE;

// meshes: [{ name, pos, nor, uv, col(lin rgb per vertex) | null, sIdx, sW, idx, tex: {w,h,data}|null, tint: [r,g,b] lin, doubleSided }]
export function poseMatrices(B, setup) { // setup(B) may change bone scales / run a mixer; returns bone skinning matrices (world * inverseBind)
  setup && setup(B);
  B.scene.updateMatrixWorld(true);
  const sk = B.skeleton, out = [];
  for (let i = 0; i < sk.bones.length; i++) out.push(new Matrix4().multiplyMatrices(sk.bones[i].matrixWorld, sk.boneInverses[i]));
  return out;
}
export function skinMesh(m, mats) {
  const n = m.pos.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3), v = new Vector3(), nn = new Vector3(), a = new Vector3(), b = new Vector3();
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0;
    for (let k = 0; k < 4; k++) {
      const w = m.sW[i * 4 + k]; if (!w) continue; const e = mats[m.sIdx[i * 4 + k]].elements;
      const px = m.pos[i * 3], py = m.pos[i * 3 + 1], pz = m.pos[i * 3 + 2];
      x += w * (e[0] * px + e[4] * py + e[8] * pz + e[12]); y += w * (e[1] * px + e[5] * py + e[9] * pz + e[13]); z += w * (e[2] * px + e[6] * py + e[10] * pz + e[14]);
      const qx = m.nor[i * 3], qy = m.nor[i * 3 + 1], qz = m.nor[i * 3 + 2];
      nx += w * (e[0] * qx + e[4] * qy + e[8] * qz); ny += w * (e[1] * qx + e[5] * qy + e[9] * qz); nz += w * (e[2] * qx + e[6] * qy + e[10] * qz);
    }
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; const l = Math.hypot(nx, ny, nz) || 1; N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
  }
  return { P, N };
}
const l2s = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const s2l = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
// views: [{ yaw, pitch, target:[x,y,z], dist, fov }]; returns RGBA image
export function render(meshes, mats, view, W, H, opt = {}) {
  const SS = opt.ss || 2, w = W * SS, h = H * SS, zb = new Float32Array(w * h).fill(1e9), cb = new Float32Array(w * h * 3);
  const bg = opt.bg || [0.5, 0.7, 0.92];
  for (let i = 0; i < w * h; i++) { cb[i * 3] = bg[0]; cb[i * 3 + 1] = bg[1]; cb[i * 3 + 2] = bg[2]; }
  const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch || 0), sp = Math.sin(view.pitch || 0);
  const eye = new Vector3(Math.sin(view.yaw) * cp, sp, Math.cos(view.yaw) * cp).multiplyScalar(view.dist).add(new Vector3(...view.target));
  const cam = new THREE.PerspectiveCamera(view.fov || 28, W / H, 0.05, 50); cam.position.copy(eye); cam.lookAt(new Vector3(...view.target)); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
  const vp = new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
  const L = new Vector3(...(opt.light || [-0.5, 0.75, 0.65])).normalize(), Lrim = new Vector3(0.6, 0.3, -0.7).normalize(), E = eye;
  const sky = opt.sky || [0.80, 0.88, 1.0], gnd = opt.gnd || [0.72, 0.62, 0.48], ambK = opt.amb ?? 0.62, keyK = opt.key ?? 1.05;
  for (const m of meshes) {
    const { P, N } = m.skinned;
    const n = P.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n), Wc = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], cy2 = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], cz = vp[2] * x + vp[6] * y + vp[10] * z + vp[14], cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      Wc[i] = cw; X[i] = (cx / cw * 0.5 + 0.5) * w; Y[i] = (1 - (cy2 / cw * 0.5 + 0.5)) * h; Z[i] = cz / cw;
    }
    // per-vertex shading
    const vc = new Float32Array(n * 3);
    const tex = m.tex;
    for (let t = 0; t < m.idx.length; t += 3) {
      const ia = m.idx[t], ib = m.idx[t + 1], ic = m.idx[t + 2];
      if (Wc[ia] <= 0 || Wc[ib] <= 0 || Wc[ic] <= 0) continue;
      const ax = X[ia], ay = Y[ia], bx = X[ib], by = Y[ib], cx = X[ic], cyy = Y[ic];
      const area = (bx - ax) * (cyy - ay) - (cx - ax) * (by - ay); if (Math.abs(area) < 1e-9) continue;
      const front = area < 0; // screen y is flipped: CCW in world = negative area here
      if (!front && !m.doubleSided) continue;
      const minx = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxx = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))), miny = Math.max(0, Math.floor(Math.min(ay, by, cyy))), maxy = Math.min(h - 1, Math.ceil(Math.max(ay, by, cyy)));
      const ids = [ia, ib, ic];
      // vertex lighting
      const shadeV = (i) => {
        let nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2]; if (!front) { nx = -nx; ny = -ny; nz = -nz; }
        const nl = Math.max(0, nx * L.x + ny * L.y + nz * L.z), hemi = ny * 0.5 + 0.5;
        const vx = E.x - P[i * 3], vy = E.y - P[i * 3 + 1], vz = E.z - P[i * 3 + 2], vl = Math.hypot(vx, vy, vz) || 1; const ndv = Math.max(0, (nx * vx + ny * vy + nz * vz) / vl);
        const rim = Math.pow(1 - ndv, 2.6) * 0.38, back = Math.max(0, nx * Lrim.x + ny * Lrim.y + nz * Lrim.z) * 0.22;
        const toon = nl < 0.02 ? 0 : nl; // soft
        const r = (sky[0] * hemi + gnd[0] * (1 - hemi)) * ambK + toon * keyK * 1.0 + back + rim, g = (sky[1] * hemi + gnd[1] * (1 - hemi)) * ambK + toon * keyK * 0.96 + back + rim, b = (sky[2] * hemi + gnd[2] * (1 - hemi)) * ambK + toon * keyK * 0.88 + back + rim * 1.1;
        return [r, g, b];
      };
      const sh = ids.map(shadeV), inv = 1 / area;
      for (let py = miny; py <= maxy; py++) for (let px = minx; px <= maxx; px++) {
        const fx = px + 0.5, fy = py + 0.5;
        const w0 = ((bx - fx) * (cyy - fy) - (cx - fx) * (by - fy)) * inv, w1 = ((cx - fx) * (ay - fy) - (ax - fx) * (cyy - fy)) * inv, w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * Z[ia] + w1 * Z[ib] + w2 * Z[ic]; const o = py * w + px; if (z >= zb[o]) continue;
        zb[o] = z;
        // perspective-correct-ish (affine is fine at this size)
        let r = w0 * sh[0][0] + w1 * sh[1][0] + w2 * sh[2][0], g = w0 * sh[0][1] + w1 * sh[1][1] + w2 * sh[2][1], b = w0 * sh[0][2] + w1 * sh[1][2] + w2 * sh[2][2];
        let br = m.tint[0], bg2 = m.tint[1], bb = m.tint[2];
        if (m.col) { br *= w0 * m.col[ia * 3] + w1 * m.col[ib * 3] + w2 * m.col[ic * 3]; bg2 *= w0 * m.col[ia * 3 + 1] + w1 * m.col[ib * 3 + 1] + w2 * m.col[ic * 3 + 1]; bb *= w0 * m.col[ia * 3 + 2] + w1 * m.col[ib * 3 + 2] + w2 * m.col[ic * 3 + 2]; }
        if (tex) { const u = w0 * m.uv[ia * 2] + w1 * m.uv[ib * 2] + w2 * m.uv[ic * 2], vv = w0 * m.uv[ia * 2 + 1] + w1 * m.uv[ib * 2 + 1] + w2 * m.uv[ic * 2 + 1]; const tx = Math.min(tex.w - 1, Math.max(0, Math.floor((u - Math.floor(u)) * tex.w))), ty = Math.min(tex.h - 1, Math.max(0, Math.floor((vv - Math.floor(vv)) * tex.h))); const ti = (ty * tex.w + tx) * 4; br *= s2l(tex.data[ti] / 255); bg2 *= s2l(tex.data[ti + 1] / 255); bb *= s2l(tex.data[ti + 2] / 255); }
        cb[o * 3] = br * r; cb[o * 3 + 1] = bg2 * g; cb[o * 3 + 2] = bb * b;
      }
    }
  }
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0; for (let sy2 = 0; sy2 < SS; sy2++) for (let sx = 0; sx < SS; sx++) { const o = ((y * SS + sy2) * w + x * SS + sx) * 3; r += cb[o]; g += cb[o + 1]; b += cb[o + 2]; }
    const k = SS * SS, tm = (c) => { c /= k; c = c / (1 + c * 0.18) * 1.12; return Math.round(255 * Math.min(1, Math.max(0, l2s(Math.min(1, c))))); };
    const o = (y * W + x) * 4; out[o] = tm(r); out[o + 1] = tm(g); out[o + 2] = tm(b); out[o + 3] = 255;
  }
  return { w: W, h: H, data: out };
}
export function sheet(images, cols = images.length) { // tile images into one
  const iw = images[0].w, ih = images[0].h, rows = Math.ceil(images.length / cols), out = new Uint8ClampedArray(iw * cols * ih * rows * 4);
  images.forEach((im, k) => { const ox = (k % cols) * iw, oy = Math.floor(k / cols) * ih; for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) { const s = (y * iw + x) * 4, d = ((oy + y) * iw * cols + ox + x) * 4; out[d] = im.data[s]; out[d + 1] = im.data[s + 1]; out[d + 2] = im.data[s + 2]; out[d + 3] = 255; } });
  return { w: iw * cols, h: ih * rows, data: out };
}
export const savePNG = (file, img) => fs.writeFileSync(file, encodePNG(img, true));
