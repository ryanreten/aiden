import fs from 'node:fs';
const f = process.argv[2];
const b = fs.readFileSync(f);
const jl = b.readUInt32LE(12); const json = JSON.parse(b.slice(20, 20 + jl).toString());
console.log('nodes', json.nodes.length, 'anims', json.animations.length, 'skins', (json.skins||[]).length, 'meshes', (json.meshes||[]).length, 'scenes', json.scenes.length);
const sk = json.skins && json.skins[0];
if (sk) console.log('joints', sk.joints.length, sk.joints.slice(0, 6).map(i => json.nodes[i].name));
const a0 = json.animations.find(a => a.name === 'Jog_Fwd_Loop');
console.log('first anims', json.animations.slice(0, 5).map(a => a.name + ':' + a.channels.length));
if (a0) {
  const ch = a0.channels.slice(0, 6).map(c => `${json.nodes[c.target.node].name}.${c.target.path}`);
  console.log('jog channels', a0.channels.length, ch);
  const s = a0.samplers[a0.channels[0].sampler]; const acc = json.accessors[s.input]; console.log('time accessor', acc.count, acc.min, acc.max);
  const outacc = json.accessors[s.output]; console.log('out', outacc.type, outacc.componentType, outacc.count);
  // check all samplers share times
  const sets = new Set(a0.samplers.map(s => s.input)); console.log('distinct input accessors', sets.size);
}
const roots = json.scenes[0].nodes.map(i => json.nodes[i].name); console.log('scene roots', roots);
const n = json.nodes.find(n => n.name === 'pelvis'); console.log('pelvis', JSON.stringify(n));
const n2 = json.nodes.find(n => n.name === 'root'); console.log('root', JSON.stringify(n2));
