// Packs the needed Quaternius UAL clips (CC0) into ONE compact binary: public/anim/ual-pack.bin (agent Z2, round 6).
// Format: 'UALP' | u32 jsonLen | json (utf8, padded to 4) | binary. json = {fps, bones:[names], parent:[idx], bindQ:[[x,y,z,w]], bindP:[[x,y,z]], clips:[{name, n (frames), loop, qOff, pOff, speedHint}]}
// Quaternion data: Int16 x4 per bone per frame (v/32767), pelvis translation: Float32 x3 per frame (clips whose pelvis moves).
import fs from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '')), '..', '..', '..');
const AH = path.join(ROOT, '_dev', 'assets-heroes');
const SRC = [
  path.join(AH, 'quaternius-ual-standard', 'Universal Animation Library[Standard]', 'Unreal-Godot', 'UAL1_Standard.glb'),
  path.join(AH, 'quaternius-ual2-standard', 'Universal Animation Library 2[Standard]', 'Unreal-Godot', 'UAL2_Standard.glb'),
];
const WANT = (process.env.CLIPS || 'Idle_Loop,Walk_Loop,Jog_Fwd_Loop,Sprint_Loop,Jump_Start,Jump_Loop,Jump_Land,Pistol_Aim_Neutral,Pistol_Aim_Up,Pistol_Aim_Down,Pistol_Idle_Loop,Pistol_Shoot,Pistol_Reload,Interact,Dance_Loop,Hit_Chest,Hit_Head,Death01,Crouch_Idle_Loop,Crouch_Fwd_Loop,Sword_Attack,Punch_Jab,Roll,A_TPose,Idle_Talking_Loop,Idle_FoldArms_Loop,Idle_No_Loop,Idle_TalkingPhone_Loop').split(',');
const OUT = path.join(ROOT, 'public', 'anim', 'ual-pack.bin');
const CT = { 5126: [Float32Array, 4], 5123: [Uint16Array, 2], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5120: [Int8Array, 1] };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function readGlb(f) {
  const b = fs.readFileSync(f); const jl = b.readUInt32LE(12); const json = JSON.parse(b.slice(20, 20 + jl).toString());
  const bo = 20 + jl + 8; // BIN chunk data
  const acc = (i) => { const a = json.accessors[i], bv = json.bufferViews[a.bufferView], [C, sz] = CT[a.componentType], n = NC[a.type];
    const off = bo + (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * sz; const out = new Float32Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = a.componentType === 5126 ? b.readFloatLE(off + k * stride + c * 4) : b.readInt16LE(off + k * stride + c * 2) / 32767;
    return out; };
  return { json, acc };
}
const files = SRC.map(readGlb);
const j0 = files[0].json, sk = j0.skins[0];
const bones = sk.joints.map((i) => j0.nodes[i].name), idxOfNode = new Map(sk.joints.map((n, i) => [n, i]));
const parent = sk.joints.map((n) => { const p = j0.nodes.findIndex((x) => x.children && x.children.includes(n)); return idxOfNode.has(p) ? idxOfNode.get(p) : -1; });
const bindQ = sk.joints.map((n) => j0.nodes[n].rotation || [0, 0, 0, 1]), bindP = sk.joints.map((n) => j0.nodes[n].translation || [0, 0, 0]);
const bi = new Map(bones.map((n, i) => [n, i]));
const clips = [], qchunks = [], pchunks = []; let qLen = 0, pLen = 0;
for (const name of WANT) {
  let found = null;
  for (const f of files) { const a = f.json.animations.find((x) => x.name === name); if (a) { found = { a, f }; break; } }
  if (!found) { console.log('missing clip', name); continue; }
  const { a, f } = found; const times = {}, rot = {}, pos = {};
  for (const ch of a.channels) {
    const nm = f.json.nodes[ch.target.node].name; if (!bi.has(nm)) continue; const s = a.samplers[ch.sampler];
    if (ch.target.path === 'rotation') { rot[nm] = f.acc(s.output); times.t = f.acc(s.input); } else if (ch.target.path === 'translation' && nm === 'pelvis') pos[nm] = f.acc(s.output);
  }
  const t = times.t; let n = t.length; const fps = 30;
  // the last frame of a loop clip duplicates the first: drop it
  const loop = /_Loop$/.test(name) && n > 2; let nn = n;
  const same = (k0, k1) => { let m = 0; for (const nm in rot) for (let c = 0; c < 4; c++) m = Math.max(m, Math.abs(rot[nm][k0 * 4 + c] - rot[nm][k1 * 4 + c])); return m; };
  if (loop && same(0, n - 1) < 2e-3) nn = n - 1;
  const q = new Int16Array(nn * bones.length * 4);
  for (let k = 0; k < nn; k++) for (let b = 0; b < bones.length; b++) {
    const r = rot[bones[b]]; const o = (k * bones.length + b) * 4;
    let x, y, z, w;
    if (r) { x = r[k * 4]; y = r[k * 4 + 1]; z = r[k * 4 + 2]; w = r[k * 4 + 3]; } else { [x, y, z, w] = bindQ[b]; }
    if (k > 0) { const p = o - bones.length * 4; if (x * q[p] + y * q[p + 1] + z * q[p + 2] + w * q[p + 3] < 0) { x = -x; y = -y; z = -z; w = -w; } else if (false) { /**/ } }
    // dot against the previous QUANTIZED frame (they are int16 here: scale)
    if (k > 0) { const p = o - bones.length * 4; if ((x * q[p] + y * q[p + 1] + z * q[p + 2] + w * q[p + 3]) < 0) { x = -x; y = -y; z = -z; w = -w; } }
    q[o] = Math.round(x * 32767); q[o + 1] = Math.round(y * 32767); q[o + 2] = Math.round(z * 32767); q[o + 3] = Math.round(w * 32767);
  }
  let pOff = -1;
  if (pos.pelvis) { const p = new Float32Array(nn * 3); for (let i = 0; i < nn * 3; i++) p[i] = pos.pelvis[i]; pOff = pLen; pchunks.push(p); pLen += p.byteLength; }
  clips.push({ name, n: nn, loop, qOff: qLen, pOff, dur: (loop ? nn : nn - 1) / fps });
  qchunks.push(q); qLen += q.byteLength;
  console.log(name.padEnd(22), 'frames', nn, 'dur', ((loop ? nn : nn - 1) / fps).toFixed(3), loop ? 'loop' : 'once', pos.pelvis ? 'pelvisPos' : '');
}
const hdr = Buffer.from(JSON.stringify({ fps: 30, bones, parent, bindQ, bindP, clips, qBytes: qLen, pBytes: pLen }));
const pad = (4 - (hdr.length % 4)) % 4, jb = Buffer.concat([hdr, Buffer.alloc(pad, 0x20)]);
const head = Buffer.alloc(8); head.write('UALP', 0, 'ascii'); head.writeUInt32LE(jb.length, 4);
const out = Buffer.concat([head, jb, ...qchunks.map((q) => Buffer.from(q.buffer, q.byteOffset, q.byteLength)), ...pchunks.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength))]);
fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, out);
console.log('wrote', OUT, (out.length / 1024).toFixed(0), 'KB;', clips.length, 'clips;', bones.length, 'bones');
