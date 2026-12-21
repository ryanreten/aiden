// usage: node inspect.mjs <file.glb|file.gltf>   -> prints skeleton, meshes, tri counts, clips (with root motion check)
import fs from 'node:fs';
import path from 'node:path';
const f = process.argv[2];
let json, bin;
if (f.endsWith('.glb')) {
  const b = fs.readFileSync(f);
  const jl = b.readUInt32LE(12);
  json = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'));
  const off = 20 + jl;
  if (off < b.length) { const bl = b.readUInt32LE(off); bin = b.subarray(off + 8, off + 8 + bl); }
} else {
  json = JSON.parse(fs.readFileSync(f, 'utf8'));
  const uri = json.buffers[0].uri;
  bin = fs.readFileSync(path.join(path.dirname(f), uri));
}
console.log('extensionsUsed', json.extensionsUsed, 'extensionsRequired', json.extensionsRequired);
console.log('asset', JSON.stringify(json.asset));
console.log('nodes', json.nodes.length, 'meshes', (json.meshes || []).length, 'skins', (json.skins || []).length, 'anims', (json.animations || []).length, 'materials', (json.materials || []).length, 'images', (json.images || []).length);
let tris = 0;
for (const [i, n] of json.nodes.entries()) {
  if (n.mesh === undefined) continue;
  const m = json.meshes[n.mesh];
  let t = 0, v = 0;
  for (const p of m.primitives) {
    const idx = p.indices !== undefined ? json.accessors[p.indices].count : json.accessors[p.attributes.POSITION].count;
    t += idx / 3; v += json.accessors[p.attributes.POSITION].count;
  }
  tris += t;
  console.log(`  mesh node "${n.name}" skin=${n.skin} prims=${m.primitives.length} tris=${t} verts=${v} mats=${m.primitives.map(p => json.materials?.[p.material]?.name).join(',')} morph=${m.primitives[0].targets ? m.primitives[0].targets.length : 0}`);
}
console.log('TOTAL TRIS', tris);
for (const s of json.skins || []) console.log('skin joints', s.joints.length, 'skeleton', s.skeleton);
if (json.skins && json.skins[0]) {
  const J = json.skins[0].joints;
  console.log('joint names:', J.map(j => json.nodes[j].name).join(' '));
}
const anims = json.animations || [];
if (anims.length) {
  function read(acc) {
    const a = json.accessors[acc]; const bv = json.bufferViews[a.bufferView];
    const o = (bv.byteOffset || 0) + (a.byteOffset || 0);
    const comp = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
    const arr = new Float32Array(bin.buffer.slice(bin.byteOffset + o, bin.byteOffset + o + a.count * comp * 4));
    return { arr, count: a.count, comp };
  }
  const rows = [];
  for (const an of anims) {
    let dur = 0, rootTravel = 0, rootName = '';
    for (const ch of an.channels) {
      const s = an.samplers[ch.sampler];
      const inp = json.accessors[s.input];
      if (inp.max) dur = Math.max(dur, inp.max[0]);
      const nn = json.nodes[ch.target.node].name;
      if (ch.target.path === 'translation' && /^(root|hips|pelvis)$/i.test(nn)) {
        const o = read(s.output); const n = o.count;
        const dx = o.arr[(n - 1) * 3] - o.arr[0], dz = o.arr[(n - 1) * 3 + 2] - o.arr[2];
        const d = Math.hypot(dx, dz);
        if (d > rootTravel) { rootTravel = d; rootName = nn; }
      }
    }
    rows.push(`${an.name.padEnd(34)} ${dur.toFixed(2).padStart(6)}s  ch=${String(an.channels.length).padStart(3)}  rootXZ(${rootName || '-'})=${rootTravel.toFixed(3)}`);
  }
  console.log(rows.join('\n'));
}
