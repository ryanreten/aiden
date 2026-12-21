// node --import ./register.mjs governorTest.mjs : unit test of the quality governor (V.perf, r5 rules) with fake frame times, no GPU
// r5 rules: explicit tiers are FIXED (no governor, 100% scale); Auto = benchmark in the first seconds of the lobby, then hold; later changes only after > 4 s sustained over budget,
// at most one per 30 s, features before resolution, resolution never below 0.85 unless fps < 30 for 6 s, smooth transitions, nothing in the countdown / within 3 s of combat.
import * as THREE from 'three';
globalThis.window = globalThis; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
const mkCanvas = () => { const c = { width: 64, height: 64, getContext() { return new Proxy({}, { get(t, k) { if (k === 'canvas') return c; if (k in t) return t[k]; if (k === 'createRadialGradient' || k === 'createLinearGradient') return () => ({ addColorStop() {} }); if (k === 'measureText') return () => ({ width: 10 }); return () => {}; }, set(t, k, v) { t[k] = v; return true; } }); } }; return c; };
globalThis.document = { createElement: () => mkCanvas(), createElementNS: () => mkCanvas() };
globalThis.addEventListener = () => {};
const V = await import('file:///C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/public/visuals.js');
let pass = 0, fail = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (c) pass++; else { fail++; process.exitCode = 1; } };
const P = V.perf, FL = { CD: P.F_COUNTDOWN, LOBBY: P.F_LOBBY, COMBAT: P.F_COMBAT };
const NAMES = { fast: 'Ultra-Fast', balanced: 'Balanced', high: 'High' };
// feed `seconds` of frames of `dt` ms (optional per-frame render cost [cpu, gpu]) with context flags; returns the labels seen at each change
const run = (seconds, dt, cost, flags) => { const seen = []; let last = P.label; for (let t = 0; t < seconds * 1000; t += dt) { if (cost) P.noteCost(cost[0], cost[1]); P.tick(dt, flags || 0); if (P.label !== last) { last = P.label; seen.push(last); } } return seen; };
// runs until the level changes (or maxSec); returns the seconds it took, or -1
const untilChange = (dt, maxSec, flags, cost) => { const st0 = P.state().steps; for (let t = 0; t < maxSec * 1000; t += dt) { if (cost) P.noteCost(cost[0], cost[1]); P.tick(dt, flags || 0); if (P.state().steps !== st0) return t / 1000; } return -1; };
const fresh = () => { V.setQuality('auto'); P.forget(); }; // a fresh Auto: the benchmark memory is dropped
const toHold = (flags = FL.LOBBY) => { run(40, 16.7, null, flags); return P.state(); }; // finishes the lobby benchmark on a healthy 60 fps machine (no change expected)

// ---- names and defaults
ok(V.setQuality('whatever') === 'auto' && V.getQuality() === 'auto', "unknown value -> 'auto'");
ok(V.setQuality(undefined) === 'auto', "undefined -> 'auto'");
for (const n of ['fast', 'balanced', 'high', 'auto']) ok(V.setQuality(n) === n && V.getQuality() === n, `setQuality('${n}') returns and stores the picked name`);

// ---- 1. EXPLICIT TIERS ARE FIXED: no governor at all, scale 100% (Ultra-Fast keeps its own fixed 0.75 ratio), label is exactly the tier name
for (const pick of ['fast', 'balanced', 'high']) {
  V.setQuality(pick);
  const s0 = P.state();
  ok(P.label === NAMES[pick] && s0.mode === 'fixed' && s0.tier === pick && s0.scale === 1 && s0.bloom && s0.shadows && s0.applied === (pick === 'fast' ? 0.75 : 1), `'${pick}' starts fixed: label "${P.label}", tier ${s0.tier}, scale ${s0.scale}`);
  let changes = 0, bad = false, last = P.label;
  const feed = (sec, dt, fl, cost) => { for (let t = 0; t < sec * 1000; t += dt) { if (cost) P.noteCost(cost[0], cost[1]); P.tick(dt, fl); if (P.label !== last) { changes++; last = P.label; } if (/%|no |Auto|test/i.test(P.label)) bad = true; } };
  feed(120, 80, 0);                       // 12 fps for two minutes
  feed(60, 40, FL.LOBBY);                 // 25 fps in the lobby
  feed(60, 33, FL.COMBAT);                // 30 fps in combat
  feed(60, 8, 0, [2, 2]);                 // very fast
  feed(30, 120, 0);                       // hitches
  const s1 = P.state();
  ok(changes === 0 && !bad && s1.steps === 0 && s1.tier === pick && s1.scale === 1 && s1.bloom && s1.shadows && s1.applied === s0.applied, `'${pick}' never changes under 5 minutes of 12 / 25 / 30 / 125 fps (changes ${changes}, steps ${s1.steps}, label "${P.label}")`);
}

// ---- 2. AUTO: benchmark in the first seconds of the lobby, then hold
fresh();
ok(P.label === 'Auto: Balanced (testing)' && P.state().mode === 'bench' && P.state().tier === 'balanced' && P.state().scale === 1, 'auto starts as "' + P.label + '" (Balanced, benchmark pending)');
{ // a healthy 60 fps machine keeps Balanced and the benchmark is over within ~4 s
  let t = 0; const steps0 = P.state().steps;
  while (P.state().mode === 'bench' && t < 20000) { P.tick(16.7, FL.LOBBY); t += 16.7; }
  ok(P.state().mode === 'hold' && P.state().benchDone && P.state().steps === steps0 && P.label === 'Auto: Balanced' && t < 6000, `healthy 60 fps: benchmark ends after ${(t / 1000).toFixed(1)} s with no change -> "${P.label}"`);
}
let seen = run(120, 16.7, null, 0);
ok(seen.length === 0 && P.label === 'Auto: Balanced', 'steady 16.7 ms frames in a match: no change in 2 minutes');

// ---- benchmark on a slow machine: features first (bloom + particles, shadows, Ultra-Fast features), resolution last, never below 0.85
fresh();
{ const idxs = [], scales = []; let t = 0, last = -1;
  while (P.state().mode === 'bench' && t < 120000) { P.tick(25, FL.LOBBY); t += 25; const s = P.state(); if (s.idx !== last) { last = s.idx; idxs.push(s.idx); scales.push(s.scale); } }
  const s = P.state();
  ok(JSON.stringify(idxs) === JSON.stringify([1, 2, 3, 4, 5]), `25 ms (40 fps) lobby: benchmark visits levels ${idxs.join(' > ')} (features first, resolution last)`);
  ok(Math.min(...scales) >= 0.85 && s.scale === 0.85 && s.mode === 'hold' && t < 25000, `benchmark ends at "${P.label}" scale ${s.scale} after ${(t / 1000).toFixed(1)} s (never below 0.85 in the benchmark)`);
  ok(s.tier === 'fast' && s.shadows === false && s.bloom === false, 'bottom of the non-emergency ladder: Ultra-Fast features, no bloom, no shadows');
}
fresh();
{ const idxs = []; let t = 0, last = -1; // far over budget (30 ms): skips levels but keeps the order
  while (P.state().mode === 'bench' && t < 120000) { P.tick(30, FL.LOBBY); t += 30; const s = P.state(); if (s.idx !== last) { last = s.idx; idxs.push(s.idx); } }
  ok(idxs[0] === 1 && idxs[idxs.length - 1] === 5 && idxs.every((v, i) => i === 0 || v > idxs[i - 1]) && idxs.includes(4), `30 ms lobby: levels ${idxs.join(' > ')} (monotone, Ultra-Fast features before resolution)`);
}
// a machine with lots of headroom: Balanced is measured, then High is TRIED; it stays when it holds ...
fresh();
{ let t = 0; while (P.state().mode === 'bench' && t < 60000) { P.noteCost(3, 3); P.tick(16.7, FL.LOBBY); t += 16.7; }
  ok(P.state().tier === 'high' && P.state().idx === 0 && P.label === 'Auto: High', `vsync-capped 60 fps with a 3 ms render cost: benchmark trials High and keeps it (${P.label}, ${(t / 1000).toFixed(1)} s)`); }
// ... and falls back to Balanced (and never tries again) when it does not
fresh();
{ let t = 0, hi = false; while (P.state().mode === 'bench' && t < 60000) { const lvl = P.state().idx; P.noteCost(lvl === 0 ? 12 : 3, lvl === 0 ? 12 : 3); P.tick(16.7, FL.LOBBY); if (lvl === 0) hi = true; t += 16.7; }
  ok(hi && P.state().tier === 'balanced' && P.state().hiBan && P.state().minIdx === 1, `High trial with a 12 ms render cost fails: back to ${P.label}, High banned`); }
// a match that starts before the benchmark ends freezes the current level (no visible change at the start of a match)
fresh();
{ const l0 = P.label.replace(' (testing)', ''); run(0.5, 16.7, null, FL.LOBBY); const st = P.state().steps; run(20, 40, null, FL.CD); ok(P.state().mode === 'hold' && P.state().steps === st && P.label === l0, `leaving the lobby ends the benchmark without a change ("${P.label}")`); }

// ---- 3. HOLD rules: > 4 s sustained, at most one change per 30 s, never in the countdown / 3 s after combat, features before resolution, smooth transitions
fresh(); toHold();
ok(P.state().mode === 'hold' && P.state().idx === 1, 'hold phase starts at Balanced');
seen = run(3.4, 25, null, 0);
ok(seen.length === 0, 'only 3.4 s over budget (25 ms): no change');
run(1.6, 16.7, null, 0); // a calm spell resets the sustained counter
seen = run(3.4, 25, null, 0);
ok(seen.length === 0, 'a calm spell resets the counter: another 3.4 s over budget still changes nothing');
run(1.6, 16.7, null, 0);
let tt = untilChange(25, 12, 0);
ok(tt > 4 && tt <= 7.6 && P.state().idx === 2 && /no bloom/.test(P.label), `sustained over-budget (> 4 s) drops bloom + particles first after ${tt.toFixed(1)} s: "${P.label}"`);
ok(P.state().scale === 1 && P.state().shadows === true && P.state().lite === true, 'resolution untouched, shadows still on, particles reduced');
// rate limit: still over budget, the next change waits until 30 s after the previous one
tt = untilChange(25, 60, 0);
ok(tt >= 25 && tt <= 35, `still slow: the next change comes ${tt.toFixed(1)} s after the last one (>= ~30 s)`);
ok(P.state().idx === 3 && P.state().shadows === false && P.state().scale === 1, `second drop = shadows ("${P.label}"), scale still 1`);
// smooth fade of the bloom strength
fresh(); toHold();
{ const vals = []; let t = 0; const st0 = P.state().steps;
  while (P.state().steps === st0 && t < 20000) { P.tick(25, 0); t += 25; }
  for (let i = 0; i < 100; i++) { vals.push(P.state().bk); P.tick(16.7, 0); }
  const maxStep = Math.max(...vals.map((v, i) => (i ? vals[i - 1] - v : 0)));
  ok(vals[0] > 0.9 && vals[vals.length - 1] === 0 && vals.every((v, i) => i === 0 || v <= vals[i - 1] + 1e-9) && maxStep < 0.03, `bloom strength fades 1 -> 0 smoothly (first ${vals[0].toFixed(2)}, max step ${maxStep.toFixed(3)}, zero after ${vals.findIndex((v) => v === 0)} frames)`); }
// walk the whole ladder at a steady 25 ms in a match
fresh(); toHold();
{ const rows = []; let t = 0, lastIdx = P.state().idx; const changes = [];
  for (; t < 400000; t += 25) { P.tick(25, 0); const s = P.state(); rows.push([t, s.applied, s.idx, s.si]); if (s.idx !== lastIdx) { changes.push([t, s.idx]); lastIdx = s.idx; } }
  const gaps = changes.slice(1).map((c, i) => (c[0] - changes[i][0]) / 1000);
  ok(changes.length === 4 && changes.map((c) => c[1]).join() === '2,3,4,5', `25 ms for ~6.6 min: levels ${changes.map((c) => c[1]).join(' > ')} (never past 5 = 0.85 without the emergency rule)`);
  ok(gaps.every((g) => g >= 29.5), `at most one change per 30 s (gaps ${gaps.map((g) => g.toFixed(1)).join(', ')} s)`);
  const sc = rows.map((r) => r[1]); const mn = Math.min(...sc);
  ok(Math.abs(mn - 0.85) < 1e-9, `render scale bottoms at ${mn.toFixed(2)} (>= 0.85)`);
  // the move 1 -> 0.85 happens in 0.05 steps, 0.5 s apart
  const i0 = rows.findIndex((r) => r[2] === 5); let j = i0; while (j < rows.length && rows[j][1] > 0.85 + 1e-9) j++;
  const steps = []; for (let k = i0 + 1; k <= j; k++) if (Math.abs(rows[k][1] - rows[k - 1][1]) > 1e-9) steps.push([rows[k][0], rows[k][1] - rows[k - 1][1]]);
  const dur = (rows[j][0] - rows[i0][0]) / 1000;
  ok(steps.every((s) => Math.abs(s[1]) <= 0.0501) && dur >= 0.9 && dur <= 2.1 && steps.length >= 2, `1 -> 0.85 is a smooth transition: ${steps.length + 1} steps of <= 0.05 over ${dur.toFixed(2)} s (not one jump)`);
  // the shadow strength fades 1 -> 0 over ~1 s at the level-3 change instead of switching off at once
  const k3 = rows.findIndex((r) => r[2] === 3); const sis = rows.slice(k3, k3 + 80).map((r) => r[3]);
  ok(sis[0] > 0.9 && sis[sis.length - 1] === 0 && sis.every((v, i) => i === 0 || v <= sis[i - 1] + 1e-9) && sis.every((v, i) => i === 0 || sis[i - 1] - v < 0.04), `shadow strength fades out smoothly (${sis[0].toFixed(2)} -> ${sis[sis.length - 1].toFixed(2)} in ${(80 * 25 / 1000).toFixed(1)} s)`); }
// emergency rule: below 0.85 only when fps < 30 for 6 s
fresh(); toHold();
{ let minScale = 1; for (let t = 0; t < 400000; t += 25) { P.tick(25, 0); minScale = Math.min(minScale, P.state().applied); }
  ok(minScale >= 0.85 - 1e-9, '40 fps for 6.6 min never goes below 0.85 (min ' + minScale.toFixed(2) + ')'); }
fresh(); toHold();
{ const sc = []; let last = P.state().scale; for (let t = 0; t < 600000; t += 40) { P.tick(40, 0); const s = P.state().scale; if (s !== last) { sc.push([t / 1000, s]); last = s; } }
  ok(P.state().scale === 0.55 && sc.map((x) => x[1]).join() === '1,0.85,0.7,0.55'.split(',').slice(1).join(), `25 fps (40 ms): only then the emergency steps ${sc.map((x) => x[1] + '@' + x[0].toFixed(0) + 's').join(' > ')}`); }
// not during the countdown (it waits and is applied right after); not within 3 s after firing / damage
fresh(); toHold();
{ const st0 = P.state().steps; run(40, 25, null, FL.CD);
  ok(P.state().steps === st0 && P.state().pending === true, `40 s over budget during the countdown: no change (pending=${P.state().pending})`);
  const tc = untilChange(25, 5, 0); ok(tc >= 0 && tc < 0.2, `the pending change is applied right after the countdown (${tc.toFixed(2)} s)`); }
fresh(); toHold();
{ const st0 = P.state().steps; for (let t = 0; t < 40000; t += 25) P.tick(25, FL.COMBAT); // continuous combat for 40 s while slow
  ok(P.state().steps === st0, `continuous combat for 40 s: no change (steps ${P.state().steps})`);
  P.tick(25, FL.COMBAT); let tq = 0; const s1 = P.state().steps; for (; tq < 5000; tq += 25) { P.tick(25, 0); if (P.state().steps !== s1) break; }
  ok(tq >= 2900 && tq <= 3200, `after the last combat frame the change waits 3 s (${(tq / 1000).toFixed(2)} s)`); }
// climbing: only in the lobby, after 8 s of calm; never in a match
fresh(); toHold(); untilChange(25, 12, 0);
ok(P.state().idx === 2, 'setup: level 2');
run(60, 8, null, 0);
ok(P.state().idx === 2, 'a calm 60 s inside a match never climbs back');
tt = untilChange(8, 40, FL.LOBBY);
ok(tt >= 8 && tt < 14 && P.state().idx === 1, `calm in the lobby climbs one level after ${tt.toFixed(1)} s ("${P.label}")`);
// a climb that fails is never repeated
run(2, 8, null, FL.LOBBY); run(3, 16.7, null, 0);
{ tt = untilChange(25, 40, 0); ok(tt > 0 && P.state().idx === 2 && P.state().minIdx === 2, `the climbed level fails in the match (-> level 2, minIdx ${P.state().minIdx})`);
  const st1 = P.state().steps; run(120, 8, null, FL.LOBBY); ok(P.state().steps === st1 && P.state().idx === 2, 'and it is never tried again (no flapping) even after 2 minutes of calm in the lobby'); }

// ---- spikes / pauses must not count
fresh(); toHold(FL.LOBBY);
{ const before = P.label;
  for (let i = 0; i < 2000; i++) P.tick(i % 90 === 0 ? 300 : 16.7, 0);   // one 300 ms hitch in each 90 frames: clamped to 100 ms -> avg 17.6 ms < 18.5
  ok(P.label === before, 'a 300 ms hitch every 90 frames does not lower quality (' + P.label + ')');
  for (let i = 0; i < 20; i++) P.tick(2500, 0);                           // tab was hidden: ignored
  P.tick(0); P.tick(-5); P.tick(NaN);
  ok(P.label === before, 'frames >= 1 s, zero and NaN are ignored'); }
// loading bursts (several 100+ ms frames in one window) are skipped, but only 3 windows in a row
fresh(); toHold();
{ const burst = () => { for (let i = 0; i < 60; i++) P.tick(i % 10 === 0 ? 180 : 20, 0); }; // 6 frames of 180 ms + 54 of 20 ms: a burst window
  const l0 = P.label; burst(); burst(); burst();
  ok(P.label === l0 && P.state().skips >= 2, 'windows with 2+ hitch frames (loading bursts) are skipped: ' + P.label + ' skips=' + P.state().skips);
  for (let k = 0; k < 40; k++) burst();
  ok(P.label !== l0, 'but sustained hitchy windows (a really slow machine) still step down after 3 skips: ' + P.label); }
// vsync-capped display: frame time stuck at 16.7 ms, the measured render cost decides about climbing (lobby only)
fresh(); toHold(); untilChange(25, 12, 0);
{ const low = P.state().idx; run(40, 16.7, [12, 12], FL.LOBBY); ok(P.state().idx === low, 'at 16.7 ms with a 12 ms render cost there is no climb (' + P.label + ')');
  run(40, 16.7, [4, 4], FL.LOBBY); ok(P.state().idx === low - 1, 'at 16.7 ms with a 4 ms render cost it climbs (' + P.label + ')'); }

// ---- invariants
fresh(); toHold();
{ const names = new Set(); for (let i = 0; i < 60; i++) { run(5, 25, null, 0); names.add(P.label); }
  ok([...names].every((x) => /^Auto: (Balanced|Ultra-Fast)/.test(x)), 'auto never shows High while it is slow: ' + [...names].join(' | ')); }
V.setQuality('balanced'); run(300, 40, null, 0); ok(!/%/.test(P.label) && P.label === 'Balanced', 'explicit Balanced after 300 s of 25 fps still reads "' + P.label + '"');
V.setQuality('fast'); run(300, 40, null, 0); ok(!/%/.test(P.label) && P.label === 'Ultra-Fast', 'explicit Ultra-Fast after 300 s of 25 fps still reads "' + P.label + '" (the 70% label is gone)');
console.log(`\n${pass} passed, ${fail} failed`);
