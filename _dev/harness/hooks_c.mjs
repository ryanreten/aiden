// Node module resolve hooks: emulate the browser importmap for game.js / visuals.js.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const HERE = path.dirname(new URL(import.meta.url).pathname).replace(/^\/(\w:)/, '$1');
const PROJECT = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale';
export async function resolve(specifier, context, next) {
  if (specifier === 'three') return { url: pathToFileURL(path.join(HERE, 'three-shim.mjs')).href, shortCircuit: true };
  if (specifier === 'three-real') return { url: pathToFileURL(path.join(HERE, 'three/build/three.module.js')).href, shortCircuit: true };
  if (specifier.startsWith('three/addons/')) return { url: pathToFileURL(path.join(HERE, 'three/examples/jsm', specifier.slice('three/addons/'.length))).href, shortCircuit: true };
  if (specifier === '/socket.io/socket.io.esm.min.js') return { url: pathToFileURL(path.join(PROJECT, 'node_modules/socket.io/client-dist/socket.io.esm.min.js')).href, shortCircuit: true };
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (url.endsWith('/public/visuals.js')) { const r = await next(url, { ...context, format: 'module' }); let src = String(r.source); const before = src; src = src.replace('defs[i % 4]', 'defs[(((Math.floor(+i) || 0) % 4) + 4) % 4]'); console.error('HOOK visuals patched=' + (before !== src)); return { ...r, source: src, format: 'module', shortCircuit: true }; }
  // browser files are ES modules even though package.json says commonjs
  if (url.includes('/aidens-birthday-royale/public/') || url.includes('/skin-drafts/') || url.includes('/harness/') || url.includes('client-dist')) {
    const r = await next(url, { ...context, format: 'module' });
    return { ...r, format: 'module', shortCircuit: true };
  }
  return next(url, context);
}
