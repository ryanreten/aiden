// WebAudio synthesized SFX for Aiden's Birthday Royale.
const AC = { ctx: null, master: null, level: 1 };
const MASTER_BASE = 0.32; // the baseline master gain; the player's SFX Volume slider (0..1) scales it

// SFX volume (0..1): master gain = 0.32 * level. Safe to call before the AudioContext exists (the level is applied when it is created).
export function setSfxVolume(level) {
  const l = Number(level);
  AC.level = Math.max(0, Math.min(1, Number.isFinite(l) ? l : 1));
  if (AC.master) AC.master.gain.value = MASTER_BASE * AC.level;
  return AC.level;
}
export function getSfxVolume() { return AC.level; }

// master gain -> gentle compressor (many shots at once stay loud without crackling) -> trim (undoes the compressor's automatic make-up gain) -> speakers
function openCtx() {
  const c = AC.ctx = new (window.AudioContext || window.webkitAudioContext)();
  AC.master = c.createGain();
  AC.master.gain.value = MASTER_BASE * AC.level;
  if (!c.createDynamicsCompressor) { AC.master.connect(c.destination); return; }
  const d = c.createDynamicsCompressor(), g = c.createGain();
  d.threshold.value = -9; d.knee.value = 8; d.ratio.value = 4; d.attack.value = 0.002; d.release.value = 0.12; g.gain.value = 0.72;
  AC.master.connect(d); d.connect(g); g.connect(c.destination);
}
let OUT = null; // while set, tone() and burst() play into this node instead of the master (panned shots)
export function actx() {
  if (!AC.ctx) {
    try {
      openCtx();
    } catch (e) { return null; }
  }
  if (AC.ctx.state === 'suspended') AC.ctx.resume();
  return AC.ctx;
}
// r5 (stutter): the first click (Ready / Start) used to pay 300-500 ms on the main thread for creating the AudioContext (audio device start-up on Windows). Create it (suspended) 300 ms after the
// page starts: the loading screen is up for several seconds, so the ~200-300 ms of device start-up + the wind / noise buffers land under it (a 1.5 s delay fired AFTER the loading screen: a hitch in the lobby);
// the first click then only resumes it.
try { const t = setTimeout(() => { if (!AC.ctx) { try { openCtx(); } catch (e) { /* no audio device */ } } if (AC.ctx) { try { ensureWind(AC.ctx); noiseBuf(AC.ctx); } catch (e) { /* warm-up is optional */ } } }, 300); if (t && t.unref) t.unref(); } catch (e) { /* no window (tests) */ }

function tone(freq, dur, type = 'square', vol = 0.25, slide = 0, delay = 0) {
  const c = actx(); if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(OUT || AC.master); o.start(t); o.stop(t + dur + 0.02);
  o.onended = () => { try { o.disconnect(); g.disconnect(); } catch (e) { /* already gone */ } };
}

function noise(dur, vol = 0.4, freq = 1200, delay = 0) {
  const c = actx(); if (!c) return;
  const t = c.currentTime + delay;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = c.createBufferSource(); s.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = c.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(AC.master); s.start(t);
}

export const sfx = {
  shieldBreak() {
    noise(0.14, 0.38, 4200);
    tone(2100, 0.12, 'triangle', 0.2, -1350);
    tone(1450, 0.16, 'sine', 0.18, -950, 0.04);
  },
  kill() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'triangle', 0.22, 0, i * 0.08)); },
  chime() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.22, 'sine', 0.2, 0, i * 0.07)); },
  pickup() { tone(660, 0.07, 'triangle', 0.2); tone(990, 0.1, 'triangle', 0.2, 0, 0.06); },
  autoPickup() { tone(840, 0.045, 'sine', 0.11, 240); },
  equip() { tone(520, 0.035, 'triangle', 0.09, 180); },
  edit() { tone(680, 0.045, 'triangle', 0.16, 260); tone(1020, 0.06, 'sine', 0.12, 0, 0.03); },
  tile() { tone(1180, 0.03, 'triangle', 0.1, 160); }, // style6 Z3: a tile flips in the edit grid
  rare() { [988, 1319, 1568, 1976, 2349].forEach((f, i) => tone(f, 0.2, 'sine', 0.18, 0, i * 0.06)); },
  hurt() { tone(240, 0.16, 'sawtooth', 0.18, -90); },
  build() { noise(0.09, 0.35, 450); tone(150, 0.09, 'square', 0.14); },
  boing() { tone(180, 0.38, 'sine', 0.35, 760); },
  storm() { tone(85, 0.25, 'sawtooth', 0.1); },
  beep() { tone(660, 0.12, 'triangle', 0.25); },
  go() { tone(990, 0.35, 'triangle', 0.3); tone(1320, 0.35, 'sine', 0.15, 0, 0.05); },
  fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.22, 0, i * 0.12)); },
  swing() { noise(0.12, 0.12, 1800); },
  chop() { noise(0.07, 0.4, 600); tone(190, 0.08, 'square', 0.12, -60); },
  crit() { [880, 1175, 1568].forEach((f, i) => tone(f, 0.16, 'sine', 0.2, 0, i * 0.06)); },
  glider() { tone(300, 0.25, 'triangle', 0.18, 300); },
  pound() { noise(0.35, 0.6, 400); tone(70, 0.35, 'sine', 0.45, -30); },
  thud() { noise(0.12, 0.25, 500); },
  pop() { tone(420, 0.09, 'sine', 0.16, 520); tone(1200, 0.05, 'triangle', 0.08, 0, 0.05); },
  thump() { tone(95, 0.15, 'sine', 0.45, -45); tone(78, 0.13, 'sine', 0.3, -35, 0.2); noise(0.06, 0.1, 240); },
  use() { tone(440, 0.14, 'sine', 0.14, 260); tone(660, 0.12, 'sine', 0.08, 200, 0.1); },
  useDone() { [660, 880, 1320].forEach((f, i) => tone(f, 0.16, 'triangle', 0.18, 0, i * 0.07)); },
  horn() { tone(140, 0.5, 'sawtooth', 0.13, -35); tone(105, 0.55, 'sawtooth', 0.11, -25, 0.28); },
};

// r4 drop-in sounds. whoosh: glider deploy (up = true: rising sweep + canopy thump) / close (falling sweep).
sfx.whoosh = function (v = 1, up = true) {
  const c = actx(); if (!c) return;
  const t = c.currentTime, dur = 0.55, n = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(); s.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
  f.frequency.setValueAtTime(up ? 400 : 1800, t); f.frequency.exponentialRampToValueAtTime(up ? 2600 : 330, t + dur * 0.85);
  const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.55 * v, t + 0.09); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(AC.master); s.start(t);
  tone(up ? 170 : 130, 0.18, 'sine', 0.3 * v, up ? 110 : -50);
};
// wind: one looping noise source, band-passed; level 0..1 follows the fall speed (0 = silent). Cheap no-op until a level > 0 is requested.
const WIND = { src: null, g: null, f: null };
function ensureWind(c) { // r5: also called from the idle warm-up below (the 2 s noise buffer used to be generated on the first dive frame: a 30+ ms hitch)
  if (WIND.src) return;
  const n = c.sampleRate * 2, buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < n; i++) { b = b * 0.92 + (Math.random() * 2 - 1) * 0.08; d[i] = b * 3.2; }
  for (let i = 0; i < 2048; i++) { const k = i / 2048; d[n - 2048 + i] = d[n - 2048 + i] * (1 - k) + d[i] * k; } // crossfade the loop seam
  WIND.src = c.createBufferSource(); WIND.src.buffer = buf; WIND.src.loop = true;
  WIND.f = c.createBiquadFilter(); WIND.f.type = 'bandpass'; WIND.f.Q.value = 0.6; WIND.f.frequency.value = 500;
  WIND.g = c.createGain(); WIND.g.gain.value = 0;
  WIND.src.connect(WIND.f); WIND.f.connect(WIND.g); WIND.g.connect(AC.master); WIND.src.start(0);
}
sfx.wind = function (level) {
  if (!WIND.src && !(level > 0.01)) return;
  const c = actx(); if (!c) return;
  ensureWind(c);
  const t = c.currentTime, l = Math.max(0, Math.min(1, level));
  WIND.g.gain.setTargetAtTime(l * 0.42, t, 0.15);
  WIND.f.frequency.setTargetAtTime(380 + l * 1900, t, 0.15);
};

// ---- r5 audio polish: material impacts, footsteps, kill chimes, victory fanfare. All synthesized (no samples); every sound is a handful of
// oscillator / filtered-noise nodes that disconnect themselves when they end. Noise comes from ONE shared buffer (no allocation per sound).
const NZ = { buf: null, ctx: null };
function noiseBuf(c) {
  if (NZ.ctx !== c || !NZ.buf) {
    const n = Math.floor(c.sampleRate * 0.6), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    NZ.buf = b; NZ.ctx = c;
  }
  return NZ.buf;
}
// filtered noise burst: type lowpass | bandpass | highpass, cutoff glides f0 -> f1 over dur, exponential decay (source + filter + gain)
function burst(dur, vol, type, f0, f1 = f0, delay = 0, q = 1) {
  const c = actx(); if (!c) return;
  const t = c.currentTime + delay;
  const s = c.createBufferSource(); s.buffer = noiseBuf(c);
  const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(OUT || AC.master);
  s.onended = () => { try { s.disconnect(); f.disconnect(); g.disconnect(); } catch (e) { /* already gone */ } };
  s.loop = dur > 0.2; // the shared noise is 0.6 s long: longer tails wrap around
  s.start(t, Math.random() * 0.35, dur + 0.02);
}
// placing a piece: wood = hollow knock, stone = dull heavy thud with grit, metal = bright ringing clank. v = volume (0..1, e.g. distance falloff)
sfx.buildImpact = function (mat, v = 1) {
  if (mat === 'stone') {
    tone(95, 0.17, 'sine', 0.42 * v, -45);
    burst(0.1, 0.34 * v, 'lowpass', 900, 480);
    burst(0.03, 0.14 * v, 'highpass', 3200, 3200, 0.004);
  } else if (mat === 'metal') {
    tone(1180, 0.34, 'triangle', 0.14 * v, -90);
    tone(1770, 0.26, 'sine', 0.1 * v, -120, 0.004);
    tone(210, 0.1, 'square', 0.1 * v, -80);
    burst(0.035, 0.16 * v, 'highpass', 4500);
  } else {
    tone(210, 0.1, 'triangle', 0.34 * v, -120);
    burst(0.05, 0.26 * v, 'bandpass', 1100, 700, 0, 1.4);
    tone(420, 0.05, 'sine', 0.08 * v, -200, 0.01);
  }
};
// breaking / chipping a piece: wood = splintering crack, stone = low crumble, metal = clanging crash. Pass a small v for a single hit.
sfx.breakImpact = function (mat, v = 1) {
  if (mat === 'stone') {
    burst(0.38, 0.6 * v, 'lowpass', 1400, 260);
    tone(72, 0.32, 'sine', 0.48 * v, -34);
    burst(0.06, 0.3 * v, 'bandpass', 1300, 700, 0.12, 2);
  } else if (mat === 'metal') {
    burst(0.12, 0.4 * v, 'highpass', 3600);
    tone(780, 0.5, 'triangle', 0.16 * v, -120);
    tone(1230, 0.42, 'sine', 0.12 * v, -160, 0.012);
    tone(130, 0.18, 'square', 0.16 * v, -60);
  } else {
    burst(0.2, 0.5 * v, 'bandpass', 2400, 500, 0, 0.9);
    tone(150, 0.2, 'sawtooth', 0.2 * v, -80);
    burst(0.04, 0.3 * v, 'highpass', 2600, 2600, 0.07);
  }
};
// footstep: two alternating feet (slightly different pitch); sprint = a firmer, crisper step. v = volume (remote players fade with distance)
let FOOT = 0;
sfx.step = function (sprint = false, v = 1) {
  FOOT ^= 1;
  const k = FOOT ? 1 : 0.88;
  burst(sprint ? 0.07 : 0.055, (sprint ? 0.17 : 0.11) * v, 'bandpass', (sprint ? 760 : 560) * k, (sprint ? 430 : 330) * k, 0, 0.9);
  tone((sprint ? 96 : 82) * k, 0.07, 'sine', (sprint ? 0.13 : 0.09) * v, -28);
};
// elimination chime: a rising major arpeggio that starts two semitones higher for every elimination in the streak (n = 1, 2, 3 ...), more notes as it grows
const CHIME_STEPS = [0, 4, 7, 12, 16];
sfx.killChime = function (n = 1) {
  n = Math.max(1, Math.min(8, n | 0));
  const base = 523.25 * Math.pow(2, (n - 1) * 2 / 12), count = Math.min(5, n + 2);
  for (let i = 0; i < count; i++) tone(base * Math.pow(2, CHIME_STEPS[i] / 12), 0.2 + i * 0.015, 'triangle', 0.16 + Math.min(0.06, n * 0.01), 0, i * 0.065);
  if (n >= 3) tone(base * 4, 0.34, 'sine', 0.07, 0, count * 0.065);
};
// Birthday champion fanfare: three quick pick-ups, a leap, a held major chord over a bass note and a bright cymbal wash
sfx.victory = function () {
  [[523.25, 0, 0.13], [523.25, 0.15, 0.13], [523.25, 0.3, 0.13], [659.25, 0.45, 0.22], [783.99, 0.7, 0.16], [1046.5, 0.9, 0.9]]
    .forEach(([f, t, d]) => tone(f, d, 'triangle', 0.23, 0, t));
  [261.63, 329.63, 392].forEach((f) => tone(f, 0.95, 'sawtooth', 0.07, 0, 0.9));
  tone(130.81, 1.0, 'sine', 0.3, 0, 0.9);
  burst(0.7, 0.2, 'highpass', 5200, 5200, 0.9);
};
// short sting for everyone who did not win (match over)
sfx.sting = function () {
  [392, 494, 587].forEach((f, i) => tone(f, 0.2, 'triangle', 0.17, 0, i * 0.09));
  tone(196, 0.4, 'sine', 0.2, 0, 0.18);
};

// ---- guns: every shot = four layers. crack (the first 10 ms: tells you it fired), body (the character of the gun), thump (weight) and tail (the space around it).
// c: crack [vol, Hz]  b: body [dur, vol, from Hz, to Hz, Q]  t: thump [from Hz, to Hz, dur, vol]  r: tail [dur, vol, Hz]  z: a bright 'comic' note [Hz, slide, dur, vol] or null
const GUN = {
  pistol: { c: [0.5, 3800], b: [0.085, 0.85, 2300, 620, 0.8], t: [210, 62, 0.11, 0.62], r: [0.2, 0.16, 1100], z: [920, -560, 0.045, 0.1] },
  smg:    { c: [0.42, 4600], b: [0.055, 0.68, 2900, 900, 0.9], t: [230, 85, 0.07, 0.42], r: [0.13, 0.1, 1500], z: [1250, -700, 0.03, 0.07] },
  ar:     { c: [0.58, 3600], b: [0.095, 0.9, 2000, 480, 0.75], t: [185, 52, 0.12, 0.72], r: [0.26, 0.2, 950], z: [760, -480, 0.045, 0.08] },
  sg:     { c: [0.7, 2600], b: [0.2, 1.25, 1500, 210, 0.55], t: [135, 34, 0.26, 1.05], r: [0.5, 0.34, 620], z: null },
  sniper: { c: [0.95, 4200], b: [0.16, 1.15, 2600, 300, 0.6], t: [165, 36, 0.24, 0.95], r: [0.8, 0.36, 780], z: [1700, -1350, 0.07, 0.1] },
  gold:   { c: [0.5, 5200], b: [0.09, 0.7, 2600, 700, 0.9], t: [190, 55, 0.14, 0.7], r: [0.28, 0.16, 1400], z: [1320, -520, 0.16, 0.2] },
  arc:    { c: [0.3, 6000], b: [0.05, 0.4, 5200, 1900, 1.6], t: [150, 80, 0.05, 0.2], r: [0.08, 0.05, 2600], z: [1750, -1200, 0.065, 0.1] },
};
// v = volume, far = 0 (in your hands) .. 1 (across the map: the crack goes, the boom and the tail stay), pan = -1 left .. 1 right
sfx.gun = function (key, v = 1, far = 0, pan = 0) {
  const c = actx(); if (!c) return;
  v *= 1.9; // level measured against the rest of the mix
  const g = GUN[key] || GUN.ar, k = 0.95 + Math.random() * 0.1, near = 1 - far, o = Math.abs(pan) > 0.05 && c.createStereoPanner ? c.createStereoPanner() : null;
  if (o) { o.pan.value = Math.max(-0.85, Math.min(0.85, pan)); o.connect(AC.master); OUT = o; setTimeout(() => { try { o.disconnect(); } catch (e) { /* already gone */ } }, 1600); }
  try {
    if (near > 0.15) burst(0.014, 1.7 * g.c[0] * v * near, 'highpass', g.c[1] * k, g.c[1] * k, 0, 0.7);
    burst(g.b[0] * (1 + far * 0.5), g.b[1] * v, 'bandpass', g.b[2] * k * (1 - far * 0.6), g.b[3] * k, 0, g.b[4]);
    tone(g.t[0] * k, g.t[2] * (1 + far * 0.4), 'sine', g.t[3] * v, g.t[1] - g.t[0]);
    burst(g.r[0] * (1 + far), g.r[1] * v * (1 + far * 0.8), 'lowpass', g.r[2] * (1 - far * 0.4), 140, 0.015, 0.5);
    if (g.z && far < 0.5) tone(g.z[0] * k, g.z[2], 'triangle', g.z[3] * v * near, g.z[1]);
    if (key === 'gold' && far < 0.6) tone(2640 * k, 0.22, 'sine', 0.07 * v, 0, 0.015);
  } finally { OUT = null; }
};
for (const key in GUN) sfx[key] = (v = 1, far = 0, pan = 0) => sfx.gun(key, v, far, pan);
sfx.zap = sfx.arc;
const clack = (f, v, d = 0) => { burst(0.022, 1.5 * v, 'bandpass', f, f * 0.8, d, 3); tone(f * 0.32, 0.03, 'square', 0.12 * v, -f * 0.1, d); }; // a small metal part snapping home
sfx.empty = () => { clack(2400, 0.8); };
sfx.pump = (d = 0.2) => { clack(1500, 0.95, d); clack(1950, 1.1, d + 0.2); };       // shotgun: back, forward (same moments as the arm movement)
sfx.bolt = (d = 0.55) => { clack(2300, 0.7, d); clack(1500, 0.85, d + 0.16); clack(1900, 1, d + 0.42); };
sfx.reload = (beat = 0, key = 'ar') => { const m = key === 'smg' || key === 'pistol' ? 1.25 : key === 'sniper' || key === 'sg' ? 0.8 : 1; if (beat === 0) { clack(1300 * m, 0.8); burst(0.07, 0.12, 'bandpass', 900 * m, 500, 0.02, 1); } else if (beat === 1) { clack(1050 * m, 1.15); tone(120 * m, 0.06, 'sine', 0.3, -40); } else { clack(2100 * m, 1); clack(2700 * m, 0.7, 0.05); } };
// my shot landed. n = hits in a row (each one a semitone higher), kind 'hp' | 'shield' | 'head'
sfx.hit = (n = 0, kind = 'hp') => {
  const k = Math.pow(2, Math.min(8, n) / 12);
  if (kind === 'shield') { tone(1900 * k, 0.09, 'triangle', 0.34, -260); tone(2850 * k, 0.06, 'sine', 0.18, 0, 0.008); burst(0.02, 0.4, 'highpass', 5200); return; }
  if (kind === 'head') { burst(0.03, 0.9, 'bandpass', 2600, 1800, 0, 1.2); tone(1560 * k, 0.05, 'square', 0.15, 0); tone(2340 * k, 0.2, 'triangle', 0.32, 0, 0.03); tone(3510 * k, 0.16, 'sine', 0.09, 0, 0.045); return; }
  burst(0.035, 1.1, 'bandpass', 1500, 800, 0, 1.3); tone(620 * k, 0.06, 'triangle', 0.6, -200); tone(1240 * k, 0.045, 'square', 0.12);
};
sfx.head = (n = 0) => sfx.hit(n, 'head');
