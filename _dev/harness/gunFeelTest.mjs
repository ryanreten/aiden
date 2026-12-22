// Gun feel numbers (public/gunfeel.js): kick shape, frame-rate independence, spray cap, click buffer, reload beats. node gunFeelTest.mjs
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../../public/gunfeel.js', import.meta.url), 'utf8'); // (the project is CommonJS for Node, so the browser module is loaded from its text)
const { GUNS, MAX_KICK, newKick, kickShot, kickStep, clickState, CLICK_BUFFER_MS, shotStamp, beatsBetween, nextHit } = await import('data:text/javascript,' + encodeURIComponent(src));
let bad = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) bad++; };
const RATE = { pistol: 4, ar: 6, sg: 1 / 1.1, gold: 3, arc: 9, smg: 11, sniper: 0.9 }; // = WEAPONS[].rate in server.js
const single = (wk, hz) => { const K = newKick(); kickShot(K, wk, 0); let peak = 0, at = 0, t = 0, rest = 0; for (; t < 1.2; t += 1 / hz) { if (K.x > peak) { peak = K.x; at = t; } if (K.x > 0.02 * peak) rest = t; kickStep(K, 1 / hz); } return { peak, at, rest, end: Math.abs(K.x) + Math.abs(K.y) }; };
ok(Object.keys(RATE).every(k => GUNS[k]), 'every gun has a profile');
for (const wk of Object.keys(RATE)) {
  const a = single(wk, 240);
  ok(Math.abs(a.peak - GUNS[wk].kick) < GUNS[wk].kick * 0.02 && a.at > 0.02 && a.at < 0.1, `${wk}: kick peaks at ${(a.peak * 57.3).toFixed(2)} deg after ${(a.at * 1000).toFixed(0)} ms (rises, no one-frame jump)`);
  ok(a.end < 1e-5 && a.rest < 0.55, `${wk}: the view is home again after ${(a.rest * 1000).toFixed(0)} ms`);
}
const at = (hz, T) => { const K = newKick(); kickShot(K, 'ar', 0); for (let i = 0; i < Math.round(T * hz); i++) kickStep(K, 1 / hz); return K.x; };
ok(Math.abs(at(30, 0.1) - at(240, 0.1)) < 1e-9, 'the same motion at 30 and 240 fps');
for (const wk of ['smg', 'ar', 'arc', 'gold']) { // what the NEXT bullet still feels after 3 s of holding fire
  const K = newKick(); let next = 0, left = 0, top = 0; for (let t = 0; t < 3; t += 1 / 120) { if (t >= next) { left = Math.hypot(K.x, K.y); kickShot(K, wk, t * 1000); next += 1 / RATE[wk]; } kickStep(K, 1 / 120); top = Math.max(top, K.x); }
  ok(top <= MAX_KICK && left < 0.012, `${wk}: 3 s of fire tops out at ${(top * 57.3).toFixed(2)} deg, ${(left * 57.3).toFixed(2)} deg left when the next bullet goes`);
}
{ const K = newKick(); kickShot(K, 'sg', 0, 0.35); let p = 0; for (let i = 0; i < 60; i++) { kickStep(K, 1 / 60); p = Math.max(p, K.x); } ok(p < GUNS.sg.kick * 0.36, 'reduced motion softens the kick'); }
ok(clickState(1000, 900, 990) === 'fire', 'a ready gun fires at once');
ok(clickState(800, 900, 800) === 'wait' && clickState(900, 900, 800) === 'fire', 'a click 100 ms early waits, then fires');
ok(clickState(500, 900, 500) === 'drop', `a click more than ${CLICK_BUFFER_MS} ms early is dropped (no ghost shots)`);
for (const hz of [30, 60, 144]) { // hold fire for 10 s
  const out = ['smg', 'arc', 'ar'].map(wk => { const iv = 1000 / RATE[wk]; let last = -1e4, n = 0; for (let f = 0; f < 10 * hz; f++) { const t = f * 1000 / hz; if (t >= last + iv) { last = shotStamp(t, last, iv); n++; } } return [wk, n / 10, RATE[wk]]; });
  ok(out.every(([, got, want]) => got <= want + 0.11 && got >= want - 0.11), `held fire keeps the listed rate at ${hz} fps (${out.map(o => o.slice(0, 2).join(' ')).join(', ')})`);
}
{ const seen = []; for (let u = 0, q = 0; u <= 1.0001; u += 1 / 90) { seen.push(...beatsBetween(q, u)); q = u; } ok(seen.join() === '0,1,2', `each reload click plays once, in order (${seen})`); }
ok([nextHit(0), nextHit(200), nextHit(400), nextHit(3000)].join() === '0,1,2,0', 'hits in a row climb, a pause resets');
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.exitCode = bad ? 1 : 0;
