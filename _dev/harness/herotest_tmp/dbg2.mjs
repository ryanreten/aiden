import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import fs from "node:fs"; globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
const buf = fs.readFileSync('C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/models/Knight.glb');
const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
const sc = gltf.scene; sc.updateMatrixWorld(true);
const p = new THREE.Vector3();
sc.traverse(o => {
  if (o.isMesh) { const b = new THREE.Box3(); if (o.isSkinnedMesh) { o.computeBoundingBox(); b.copy(o.boundingBox).applyMatrix4(o.matrixWorld); } else { o.geometry.computeBoundingBox(); b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); } console.log(o.isSkinnedMesh ? 'SK ' : 'ST ', o.name.padEnd(20), o.visible, b.min.y.toFixed(2), b.max.y.toFixed(2), 'parent', o.parent && o.parent.name); }
  if (o.isBone && /^(root|hips|spine|chest|head|handr|upperarmr|lowerarmr|wristr)$/.test(o.name)) { o.getWorldPosition(p); console.log('bone', o.name, p.y.toFixed(3), 'scale', o.scale.x.toFixed(3)); }
});
console.log('scene scale', sc.scale.x, 'children', sc.children.map(c => c.name + ':' + c.type));
