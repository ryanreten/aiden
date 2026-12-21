import * as X from './dbgFeatEnv.mjs';
const { A, advance, enterMatch, mkTile, emit, errors, realTime } = X;
const tiles = []; for (let gx = -1; gx <= 1; gx++) for (let gz = -3; gz <= 1; gz++) tiles.push(mkTile(gx, gz));
emit('tiles', { now: Date.now(), reset: true, add: tiles, warn: [], drop: [], gone: [] });
A.renderer.render = () => {}; let t0 = realTime(); advance(1000); console.log('lobby 60 frames ms', Math.round(realTime() - t0));
enterMatch(); t0 = realTime(); advance(1000); console.log('match 60 frames ms', Math.round(realTime() - t0));
console.log(errors.slice(0, 3).join('\n'));
X.finish();
