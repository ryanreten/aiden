// Z1 (round 6): Node-side tools for building the UBC-based heroes. Run with: node --import file:///.../_dev/harness/register.mjs z1/<script>.mjs
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three-real';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
globalThis.self = globalThis; globalThis.window = globalThis;
globalThis.createImageBitmap = async () => ({ width: 4, height: 4, close() {} });
export { THREE };
export const ROOT = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale';
export const AH = ROOT + '/_dev/assets-heroes';
export const UBC = AH + '/quaternius-ubc-standard/Universal Base Characters[Standard]';
export const UBC_BASE = UBC + '/Base Characters/Godot - UE';
export const UBC_TEX = UBC + '/Base Characters/Textures';
export const HAIR = UBC + '/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)';
export const UAL1 = AH + '/quaternius-ual-standard/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb';
export const UAL2 = AH + '/quaternius-ual2-standard/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb';
const pad4 = (n) => (n + 3) & ~3;
// read a .gltf (external bin) or .glb -> { json, bin(Buffer) }
export function readGltf(file) {
  if (file.endsWith('.glb')) {
    const b = fs.readFileSync(file); const jl = b.readUInt32LE(12);
    const json = JSON.parse(b.subarray(20, 20 + jl).toString('utf8')); const off = 20 + jl;
    const bin = off < b.length ? b.subarray(off + 8, off + 8 + b.readUInt32LE(off)) : Buffer.alloc(0);
    return { json, bin };
  }
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bin = fs.readFileSync(path.join(path.dirname(file), json.buffers[0].uri));
  return { json, bin };
}
// parse with stock GLTFLoader, images / textures stripped (no decoder in Node)
export function parseGltf(file) {
  const { json, bin } = readGltf(file);
  delete json.images; delete json.textures; delete json.samplers;
  for (const m of json.materials || []) { for (const k of Object.keys(m)) if (/Texture$/.test(k)) delete m[k]; if (m.pbrMetallicRoughness) for (const k of Object.keys(m.pbrMetallicRoughness)) if (/Texture$/.test(k)) delete m.pbrMetallicRoughness[k]; }
  json.buffers = [{ byteLength: bin.length }];
  const jb = Buffer.from(JSON.stringify(json), 'utf8'), jp = Buffer.concat([jb, Buffer.alloc(pad4(jb.length) - jb.length, 0x20)]);
  const bp = Buffer.concat([bin, Buffer.alloc(pad4(bin.length) - bin.length)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jp.length + 8 + bp.length, 8);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(jp.length, 0); c1.writeUInt32LE(0x4e4f534a, 4);
  const c2 = Buffer.alloc(8); c2.writeUInt32LE(bp.length, 0); c2.writeUInt32LE(0x004e4942, 4);
  const all = Buffer.concat([head, c1, jp, c2, bp]);
  const ab = all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
  return new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));
}
