import { THREE, parseGltf, UBC_BASE, HAIR, UAL1 } from './lib.mjs';
const g = await parseGltf(UBC_BASE + '/Superhero_Male_FullBody.gltf');
g.scene.updateMatrixWorld(true);
const meshes = [];
g.scene.traverse(o => { if (o.isMesh) meshes.push(o); });
for (const m of meshes) { const geo = m.geometry; console.log(m.name, m.isSkinnedMesh, 'verts', geo.attributes.position.count, 'tris', (geo.index ? geo.index.count : 0) / 3, 'attrs', Object.keys(geo.attributes).join(','), 'mat', m.material.name); geo.computeBoundingBox(); console.log('  bbox', geo.boundingBox.min.toArray().map(v=>v.toFixed(3)), geo.boundingBox.max.toArray().map(v=>v.toFixed(3))); }
const sk = meshes.find(m => m.isSkinnedMesh).skeleton;
console.log('bones', sk.bones.length);
const p = new THREE.Vector3(), q = new THREE.Quaternion();
for (const b of sk.bones) { b.getWorldPosition(p); console.log(b.name.padEnd(16), (b.parent && b.parent.isBone ? b.parent.name : '-').padEnd(12), p.toArray().map(v => v.toFixed(3)).join(' '), 'local', b.position.toArray().map(v=>v.toFixed(3)).join(' ')); }
console.log('scene children', g.scene.children.map(c => c.name + ':' + c.type), 'scene scale', g.scene.scale.toArray());
meshes.forEach(m => console.log(m.name, 'mesh matrix', m.matrixWorld.elements.map(v=>+v.toFixed(3)).join(',')));
