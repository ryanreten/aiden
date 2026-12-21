// Makes a TEXTURE-FREE test GLB of the Quaternius UBC male (CC0) for animation tests only (not shipped): ubcdata/captain_0.glb + heroes.json
import fs from 'node:fs';
import path from 'node:path';
const D = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/_dev/assets-heroes/quaternius-ubc-standard/Universal Base Characters[Standard]/Base Characters/Godot - UE';
const g = JSON.parse(fs.readFileSync(path.join(D, 'Superhero_Male_FullBody.gltf'), 'utf8')), bin = fs.readFileSync(path.join(D, 'Superhero_Male_FullBody.bin'));
delete g.images; delete g.textures; delete g.samplers;
const cols = [[0.78, 0.55, 0.42, 1], [0.1, 0.1, 0.12, 1], [0.2, 0.12, 0.08, 1], [0.8, 0.2, 0.2, 1]];
(g.materials || []).forEach((m, i) => { const pbr = m.pbrMetallicRoughness || (m.pbrMetallicRoughness = {}); delete pbr.baseColorTexture; delete pbr.metallicRoughnessTexture; delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture; pbr.baseColorFactor = /eye/i.test(m.name || '') ? [0.95, 0.95, 0.95, 1] : /brow/i.test(m.name || '') ? [0.15, 0.1, 0.07, 1] : [0.2 + 0.1 * (i % 3), 0.45, 0.8, 1]; pbr.roughnessFactor = 0.8; pbr.metallicFactor = 0; });
g.buffers = [{ byteLength: bin.length }];
const js = Buffer.from(JSON.stringify(g)); const jp = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]); const bp = Buffer.concat([bin, Buffer.alloc((4 - bin.length % 4) % 4, 0)]);
const head = Buffer.alloc(12); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jp.length + 8 + bp.length, 8);
const c1 = Buffer.alloc(8); c1.writeUInt32LE(jp.length, 0); c1.write('JSON', 4); const c2 = Buffer.alloc(8); c2.writeUInt32LE(bp.length, 0); c2.write('BIN\0', 4);
fs.writeFileSync('ubcdata/captain_0.glb', Buffer.concat([head, c1, jp, c2, bp]));
fs.writeFileSync('ubcdata/heroes.json', JSON.stringify({ captain_0: { height: 1.82, hide: 'xxxx' } }));
console.log('glb', fs.statSync('ubcdata/captain_0.glb').size, 'materials', (g.materials || []).map((m) => m.name).join(','), 'skins', g.skins.length, 'joints', g.skins[0].joints.length);
