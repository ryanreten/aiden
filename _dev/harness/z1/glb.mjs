// Z1: GLB writer for a skinned hero: armature (UBC 65 bones, chunky bone scales in the rest pose), skinned meshes, embedded PNG textures, retargeted clips (int16 quaternions)
import fs from 'node:fs';
import { THREE } from './lib.mjs';

class Bin {
  constructor() { this.chunks = []; this.len = 0; this.views = []; this.accessors = []; }
  view(buf, target) { const pad = (4 - (this.len % 4)) % 4; if (pad) { this.chunks.push(Buffer.alloc(pad)); this.len += pad; } const v = { buffer: 0, byteOffset: this.len, byteLength: buf.length }; if (target) v.target = target; this.chunks.push(buf); this.len += buf.length; this.views.push(v); return this.views.length - 1; }
  acc(typedArray, type, componentType, opt = {}) {
    const buf = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength), bv = this.view(buf, opt.target);
    const a = { bufferView: bv, componentType, count: opt.count, type };
    if (opt.min) a.min = opt.min; if (opt.max) a.max = opt.max; if (opt.normalized) a.normalized = true;
    this.accessors.push(a); return this.accessors.length - 1;
  }
}
const FLOAT = 5126, USHORT = 5123, UINT = 5125, SHORT = 5122;

export function writeHeroGLB(file, { B, scales, meshes, materials, textures, clips, name = 'hero', extras = {} }) {
  const bin = new Bin(), nodes = [], json = { asset: { version: '2.0', generator: 'Z1 hero builder (Quaternius UBC base, CC0)' }, scene: 0, scenes: [{ nodes: [] }], nodes, meshes: [], skins: [], materials: [], textures: [], images: [], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }], animations: [], accessors: bin.accessors, bufferViews: bin.views, buffers: [] };
  // ---- armature (rest pose = the base's own local transforms, chunky scales on top)
  const bones = B.bones, jointNode = new Map();
  nodes.push({ name: 'Armature' }); const armIdx = 0;
  bones.forEach((b) => { const r = B.restLocal[b.name]; const n = { name: b.name, translation: r.p.toArray(), rotation: r.q.toArray() }; const k = scales[b.name]; const s = r.s.toArray(); if (k) { s[0] *= k; s[1] *= k; s[2] *= k; } if (Math.abs(s[0] - 1) > 1e-6 || Math.abs(s[1] - 1) > 1e-6 || Math.abs(s[2] - 1) > 1e-6) n.scale = s; jointNode.set(b.name, nodes.length); nodes.push(n); });
  bones.forEach((b) => { const pn = b.parent && b.parent.isBone ? nodes[jointNode.get(b.parent.name)] : nodes[armIdx]; (pn.children = pn.children || []).push(jointNode.get(b.name)); });
  json.scenes[0].nodes.push(armIdx);
  // inverse bind matrices (base bind pose)
  const ibm = new Float32Array(bones.length * 16); B.skeleton.boneInverses.forEach((m, i) => ibm.set(m.elements, i * 16));
  const ibmAcc = bin.acc(ibm, 'MAT4', FLOAT, { count: bones.length });
  json.skins.push({ inverseBindMatrices: ibmAcc, joints: bones.map((b) => jointNode.get(b.name)), skeleton: jointNode.get('root') });
  // ---- textures
  const texIndex = {};
  for (const [k, buf] of Object.entries(textures)) { const bv = bin.view(buf); json.images.push({ bufferView: bv, mimeType: 'image/png', name: k }); json.textures.push({ source: json.images.length - 1, sampler: 0, name: k }); texIndex[k] = json.textures.length - 1; }
  const matIndex = {};
  for (const [k, m] of Object.entries(materials)) {
    const pm = { baseColorFactor: [...(m.color || [1, 1, 1]), 1], metallicFactor: 0, roughnessFactor: m.roughness ?? 0.75 };
    if (m.map) pm.baseColorTexture = { index: texIndex[m.map] };
    const o = { name: k, pbrMetallicRoughness: pm, doubleSided: !!m.doubleSided };
    if (m.alphaCutoff) { o.alphaMode = 'MASK'; o.alphaCutoff = m.alphaCutoff; }
    json.materials.push(o); matIndex[k] = json.materials.length - 1;
  }
  // ---- meshes
  const sidx = json.skins.length - 1;
  for (const m of meshes) {
    const n = m.pos.length / 3, attrs = {}; let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], m.pos[i * 3 + k]); mx[k] = Math.max(mx[k], m.pos[i * 3 + k]); }
    attrs.POSITION = bin.acc(m.pos, 'VEC3', FLOAT, { count: n, min: mn, max: mx, target: 34962 });
    attrs.NORMAL = bin.acc(m.nor, 'VEC3', FLOAT, { count: n, target: 34962 });
    attrs.TEXCOORD_0 = bin.acc(m.uv, 'VEC2', FLOAT, { count: n, target: 34962 });
    if (m.col) attrs.COLOR_0 = bin.acc(m.col, 'VEC3', FLOAT, { count: n, target: 34962 });
    attrs.JOINTS_0 = bin.acc(new Uint16Array(m.sIdx), 'VEC4', USHORT, { count: n, target: 34962 });
    attrs.WEIGHTS_0 = bin.acc(m.sW, 'VEC4', FLOAT, { count: n, target: 34962 });
    const idx = n < 65535 ? new Uint16Array(m.idx) : new Uint32Array(m.idx);
    const ia = bin.acc(idx, 'SCALAR', n < 65535 ? USHORT : UINT, { count: idx.length, target: 34963 });
    json.meshes.push({ name: m.name, primitives: [{ attributes: attrs, indices: ia, material: matIndex[m.material], mode: 4 }] });
    nodes.push({ name: m.name, mesh: json.meshes.length - 1, skin: sidx }); json.scenes[0].nodes.push(nodes.length - 1);
  }
  // ---- animations
  const timeAcc = new Map();
  const getTime = (times) => { const key = times.length + ':' + times[0] + ':' + times[times.length - 1] + ':' + times[times.length >> 1]; let a = timeAcc.get(key); if (a === undefined) { const f = new Float32Array(times); a = bin.acc(f, 'SCALAR', FLOAT, { count: f.length, min: [f[0]], max: [f[f.length - 1]] }); timeAcc.set(key, a); } return a; };
  for (const clip of clips) {
    const samplers = [], channels = [];
    for (const t of clip.tracks) {
      const dot = t.name.lastIndexOf('.'), bone = t.name.slice(0, dot), prop = t.name.slice(dot + 1), node = jointNode.get(bone); if (node === undefined) continue;
      let times = Array.from(t.times), vals = t.values;
      const stride = prop === 'quaternion' ? 4 : 3, nk = times.length;
      let constant = true; for (let i = 1; i < nk && constant; i++) for (let k = 0; k < stride; k++) if (Math.abs(vals[i * stride + k] - vals[k]) > 1e-4) { constant = false; break; }
      if (constant && nk > 2) { times = [times[0], times[nk - 1]]; vals = Float32Array.from([...vals.slice(0, stride), ...vals.slice(0, stride)]); }
      const input = getTime(times);
      let output;
      if (prop === 'quaternion') { const q = new Int16Array(times.length * 4); for (let i = 0; i < times.length; i++) { // keep the hemisphere continuous, normalise, quantise
        let x = vals[i * 4], y = vals[i * 4 + 1], z = vals[i * 4 + 2], w = vals[i * 4 + 3]; const l = Math.hypot(x, y, z, w) || 1; x /= l; y /= l; z /= l; w /= l; q[i * 4] = Math.round(x * 32767); q[i * 4 + 1] = Math.round(y * 32767); q[i * 4 + 2] = Math.round(z * 32767); q[i * 4 + 3] = Math.round(w * 32767); }
        output = bin.acc(q, 'VEC4', SHORT, { count: times.length, normalized: true }); }
      else output = bin.acc(new Float32Array(vals), 'VEC3', FLOAT, { count: times.length });
      samplers.push({ input, output, interpolation: 'LINEAR' }); channels.push({ sampler: samplers.length - 1, target: { node, path: prop === 'quaternion' ? 'rotation' : 'translation' } });
    }
    json.animations.push({ name: clip.name, samplers, channels });
  }
  if (!json.animations.length) delete json.animations;
  json.buffers.push({ byteLength: 0 });
  // ---- pack
  const binBuf = Buffer.concat(bin.chunks); json.buffers[0].byteLength = binBuf.length;
  Object.assign(json, extras);
  const jb = Buffer.from(JSON.stringify(json), 'utf8'), jp = Buffer.concat([jb, Buffer.alloc((4 - (jb.length % 4)) % 4, 0x20)]), bp = Buffer.concat([binBuf, Buffer.alloc((4 - (binBuf.length % 4)) % 4)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jp.length + 8 + bp.length, 8);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(jp.length, 0); c1.writeUInt32LE(0x4e4f534a, 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(bp.length, 0); c2.writeUInt32LE(0x004e4942, 4);
  const out = Buffer.concat([head, c1, jp, c2, bp]); fs.writeFileSync(file, out);
  return { bytes: out.length, bin: binBuf.length, clips: (json.animations || []).length };
}
