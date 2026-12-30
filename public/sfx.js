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

export function actx() {
  if (!AC.ctx) {
    try {
      AC.ctx = new (window.AudioContext || window.webkitAudioContext)();
      AC.master = AC.ctx.createGain();
      AC.master.gain.value = MASTER_BASE * AC.level;
      AC.master.connect(AC.ctx.destination);
    } catch (e) { return null; }
  }
  if (AC.ctx.state === 'suspended') AC.ctx.resume();
  return AC.ctx;
}
// r5 (stutter): the first click (Ready / Start) used to pay 300-500 ms on the main thread for creating the AudioContext (audio device start-up on Windows). Create it (suspended) 300 ms after the
// page starts: the loading screen is up for several seconds, so the ~200-300 ms of device start-up + the wind / noise buffers land under it (a 1.5 s delay fired AFTER the loading screen: a hitch in the lobby);
// the first click then only resumes it.
try { const t = setTimeout(() => { if (!AC.ctx) { try { AC.ctx = new (window.AudioContext || window.webkitAudioContext)(); AC.master = AC.ctx.createGain(); AC.master.gain.value = MASTER_BASE * AC.level; AC.master.connect(AC.ctx.destination); } catch (e) { /* no audio device */ } } if (AC.ctx) { try { ensureWind(AC.ctx); noiseBuf(AC.ctx); } catch (e) { /* warm-up is optional */ } } }, 300); if (t && t.unref) t.unref(); } catch (e) { /* no window (tests) */ }

function tone(freq, dur, type = 'square', vol = 0.25, slide = 0, delay = 0) {
  const c = actx(); if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(AC.master); o.start(t); o.stop(t + dur + 0.02);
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
  ar(v = 1) { tone(900, 0.08, 'square', 0.14 * v, -520); noise(0.05, 0.12 * v, 3000); },
  pistol(v = 1) { tone(760, 0.08, 'square', 0.14 * v, -430); noise(0.05, 0.14 * v, 2600); },
  smg(v = 1) { tone(1100, 0.05, 'square', 0.1 * v, -600); noise(0.04, 0.1 * v, 3500); },
  sniper(v = 1) { noise(0.35, 0.5 * v, 1400); tone(200, 0.3, 'sawtooth', 0.28 * v, -140); },
  sg(v = 1) { noise(0.28, 0.55 * v, 900); tone(120, 0.2, 'sine', 0.35 * v, -60); },
  gold(v = 1) { tone(1320, 0.12, 'triangle', 0.2 * v, -500); tone(1980, 0.12, 'sine', 0.1 * v, -700, 0.02); },
  hit() { tone(1700, 0.05, 'square', 0.1); noise(0.025, 0.22, 6500); tone(520, 0.05, 'triangle', 0.12, -200); },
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
  empty() { tone(320, 0.04, 'square', 0.1); },
  reload() { tone(500, 0.05, 'square', 0.1); tone(760, 0.05, 'square', 0.1, 0, 0.14); },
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
  zap(v = 1) { noise(0.05, 0.09 * v, 5000); tone(1600 + Math.random() * 400, 0.07, 'sawtooth', 0.05 * v, -1100); },
  pop() { tone(420, 0.09, 'sine', 0.16, 520); tone(1200, 0.05, 'triangle', 0.08, 0, 0.05); },
  head() { tone(2300, 0.06, 'square', 0.1); tone(3100, 0.12, 'triangle', 0.14, 0, 0.04); },
  thump() { tone(95, 0.15, 'sine', 0.45, -45); tone(78, 0.13, 'sine', 0.3, -35, 0.2); noise(0.06, 0.1, 240); },
  use() { tone(440, 0.14, 'sine', 0.14, 260); tone(660, 0.12, 'sine', 0.08, 200, 0.1); },
  useDone() { [660, 880, 1320].forEach((f, i) => tone(f, 0.16, 'triangle', 0.18, 0, i * 0.07)); },
  horn() { tone(140, 0.5, 'sawtooth', 0.13, -35); tone(105, 0.55, 'sawtooth', 0.11, -25, 0.28); },
};
sfx.popper = (v = 1) => { noise(0.3, 0.55 * v, 1100); tone(150, 0.22, 'sine', 0.4 * v, -80); tone(900, 0.12, 'triangle', 0.14 * v, 500, 0.03); };
sfx.ribbon = (v = 1) => { tone(300, 0.28, 'triangle', 0.18 * v, 700); noise(0.12, 0.1 * v, 2400); };
sfx.arc = sfx.zap;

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
  s.connect(f); f.connect(g); g.connect(AC.master);
  s.onended = () => { try { s.disconnect(); f.disconnect(); g.disconnect(); } catch (e) { /* already gone */ } };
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
