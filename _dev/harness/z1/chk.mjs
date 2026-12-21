import { THREE, parseGltf, ROOT } from './lib.mjs';
const g = await parseGltf(process.argv[2] || ROOT + '/tmp/z1/out/kai_0.glb');
let tris = 0; const names = [];
g.scene.traverse(o => { if (o.isSkinnedMesh) { tris += o.geometry.index.count / 3; names.push(o.name + ':' + o.geometry.index.count / 3 + ':' + (o.material.vertexColors ? 'vc' : '') + ':' + o.material.side); } });
console.log('tris', tris, names.join(' '), 'clips', g.animations.length, 'tracks Jog', g.animations.find(a => a.name === 'Jog_Fwd_Loop').tracks.length, g.animations.map(a => a.name + '=' + a.duration.toFixed(2)).slice(0, 6).join(' '));
const sm = []; g.scene.traverse(o => { if (o.isSkinnedMesh) sm.push(o); });
console.log('bones', sm[0].skeleton.bones.length, 'head scale', sm[0].skeleton.bones.find(b => b.name === 'Head').scale.x);
