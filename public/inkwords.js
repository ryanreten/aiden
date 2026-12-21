// COMIC INK word bursts: a jagged star with an ink contour, halftone fill and tilted lettering (all original, drawn in code).
// Each word is built once as an SVG string; a small pool of DOM elements (max 6 alive) replays it, animated with transform / opacity only.
// Every DOM use is guarded: game.js also runs in the Node test harness with a fake DOM.

const INK = '#14101f', PAPER = '#fff6df';
// word: [star fill, halftone dot colour, letter colour, size]
const WORDS = {
  'POW!': ['#ffd21f', '#ff3b30', PAPER, 1],
  'BAM!': ['#ff3b30', '#14101f', '#ffd21f', 1],
  'THWIP!': ['#1e9bff', '#5a3fd6', PAPER, 1],
  'BLAM!': ['#ff4fa3', '#5a3fd6', PAPER, 1.08],
  'BONK!': ['#ffd21f', '#ff3b30', '#ff3b30', 1.18],
  'KRAK!': ['#1e9bff', '#14101f', PAPER, 1.12],
  'POPPED!': ['#ff3b30', '#5a3fd6', '#ffd21f', 1.35],
  'CRUNCH!': ['#fff6df', '#16c7b0', '#ff3b30', 1.05],
};
const HIT_WORDS = ['POW!', 'BAM!', 'THWIP!'];
const MAX_ALIVE = 6, GAP_MS = 350, LIFE_MS = 450, FRESH_MS = 4000, HEAVY = 35;

const cache = new Map();
function burstSvg(word, uid) {
  let body = cache.get(word);
  if (!body) {
    const [fill, dot, letter] = WORDS[word];
    let seed = 0; for (let i = 0; i < word.length; i++) seed = (seed * 31 + word.charCodeAt(i)) % 9973;
    const rnd = () => (seed = (seed * 73 + 29) % 9973) / 9973;
    const N = 13, pts = [];
    for (let i = 0; i < N * 2; i++) {
      const a = (i / (N * 2)) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 0.90 + rnd() * 0.16 : 0.62 + rnd() * 0.07;
      pts.push((100 + Math.cos(a) * r * 92).toFixed(1) + ',' + (65 + Math.sin(a) * r * 56).toFixed(1));
    }
    const P = pts.join(' ');
    const size = word.length > 5 ? 38 : 46, len = Math.min(128, word.length * size * 0.46);
    body = `<polygon points="${P}" fill="${INK}" transform="translate(5 6)"/>`
      + `<polygon points="${P}" fill="${fill}"/>`
      + `<polygon points="${P}" fill="url(#UID)"/>`
      + `<polygon points="${P}" fill="none" stroke="${INK}" stroke-width="5" stroke-linejoin="miter"/>`
      + `<g transform="rotate(-8 100 65)" font-family="Bangers, 'Luckiest Guy', Impact, 'Arial Black', sans-serif" font-size="${size}" text-anchor="middle">`
      + `<text x="103" y="${65 + size * 0.36 + 3}" textLength="${len}" lengthAdjust="spacingAndGlyphs" fill="${INK}" stroke="${INK}" stroke-width="9" stroke-linejoin="round">${word}</text>`
      + `<text x="100" y="${65 + size * 0.36}" textLength="${len}" lengthAdjust="spacingAndGlyphs" fill="${letter}" stroke="${INK}" stroke-width="7" stroke-linejoin="round" paint-order="stroke">${word}</text>`
      + `</g>`;
    body = `<defs><pattern id="UID" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="4.5" cy="4.5" r="2.1" fill="${dot}" opacity=".42"/></pattern>`
      + `</defs>` + body;
    cache.set(word, body);
  }
  return `<svg viewBox="0 0 200 132" width="100%" height="100%" overflow="visible" aria-hidden="true">${body.split('UID').join(uid)}</svg>`;
}

const pool = [];
let layer = null, lastHit = -1e9, serial = 0, cycle = 0;
const seen = new Map(); // target id -> time of my last hit on it
const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const reduced = () => { try { return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };

function ensureLayer() {
  if (layer) return layer;
  const host = document.getElementById('hud') || document.body;
  if (!host || !host.appendChild) return null;
  layer = document.createElement('div');
  layer.id = 'inkWords';
  layer.setAttribute('aria-hidden', 'true');
  host.appendChild(layer);
  return layer;
}

function slot() {
  const t = now();
  let s = pool.find((p) => p.until <= t);
  if (!s && pool.length < MAX_ALIVE) {
    if (!ensureLayer()) return null;
    const el = document.createElement('div'); el.className = 'inkw';
    const art = document.createElement('div'); art.className = 'inkwArt';
    el.appendChild(art); layer.appendChild(el);
    s = { el, art, until: 0, anim: null, word: '', uid: 'ikw' + pool.length };
    pool.push(s);
  }
  return s || pool.reduce((a, b) => (a.until <= b.until ? a : b)); // all busy: reuse the oldest
}

// Screen position beside the hit: never over the crosshair, and clear of the damage number that rises from the hit point.
function place(x, y, w, h) {
  const W = (typeof innerWidth === 'number' && innerWidth) || 1280, H = (typeof innerHeight === 'number' && innerHeight) || 720;
  const cx = W / 2, cy = H / 2;
  const side = x > cx + 8 ? 1 : x < cx - 8 ? -1 : (serial % 2 ? 1 : -1);
  let px = x + side * (w * 0.5 + 40), py = y - h * 0.65;
  const keepX = w * 0.5 + 56, keepY = h * 0.5 + 56; // the crosshair's own room
  if (Math.abs(px - cx) < keepX && Math.abs(py - cy) < keepY) px = cx + side * keepX;
  if (py < 290 && px + w * 0.5 > W - 215) px = W - 215 - w * 0.5; // stay off the minimap column
  px = Math.max(w * 0.5 + 6, Math.min(W - w * 0.5 - 6, px));
  py = Math.max(h * 0.5 + 60, Math.min(H - h * 0.5 - 110, py));
  return [px, py];
}

function show(word, x, y) {
  const s = slot();
  if (!s) return false;
  const [, , , k] = WORDS[word];
  const base = Math.max(96, Math.min(150, ((typeof innerWidth === 'number' && innerWidth) || 1280) * 0.1));
  const w = Math.round(base * k), h = Math.round(w * 0.66);
  const [px, py] = place(x, y, w, h);
  serial++;
  if (s.word !== word) { s.art.innerHTML = burstSvg(word, s.uid); s.word = word; }
  s.el.style.width = w + 'px'; s.el.style.height = h + 'px';
  s.el.style.transform = `translate3d(${Math.round(px - w / 2)}px, ${Math.round(py - h / 2)}px, 0)`;
  s.until = now() + LIFE_MS;
  if (s.anim && s.anim.cancel) s.anim.cancel();
  const tilt = (serial % 2 ? 1 : -1) * 5;
  if (s.art.animate) {
    const at = (sc, r) => `scale(${sc}) rotate(${r}deg)`;
    s.anim = s.art.animate(reduced()
      ? [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
      : [{ opacity: 0, transform: at(0.35, tilt * 3) }, { opacity: 1, transform: at(1.14, tilt), offset: 0.2 }, { transform: at(1, tilt), offset: 0.28 },
        { opacity: 1, transform: at(1.02, tilt), offset: 0.74 }, { opacity: 0, transform: at(1.12, tilt) }],
    { duration: LIFE_MS, easing: 'ease-out', fill: 'both' });
  }
  return true;
}

// kind: 'hit' | 'head' | 'shield' (shield broke) | 'elim' | 'build'. x, y = screen position of the hit. o = { id, amt }.
// Returns the word shown, or null. Never throws.
export function inkWord(kind, x, y, o = {}) {
  try {
    if (typeof document === 'undefined' || !document.createElement || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const t = now();
    let word;
    if (kind === 'elim') word = 'POPPED!';
    else if (kind === 'shield') word = 'KRAK!';
    else if (kind === 'head') word = 'BONK!';
    else if (kind === 'build') word = 'CRUNCH!';
    else {
      const first = o.id == null || !(t - (seen.get(o.id) ?? -1e9) < FRESH_MS);
      if (o.id != null) { seen.set(o.id, t); if (seen.size > 40) seen.delete(seen.keys().next().value); }
      const heavy = (o.amt || 0) >= HEAVY;
      if (!first && !heavy) return null;
      word = heavy ? 'BLAM!' : HIT_WORDS[cycle++ % HIT_WORDS.length];
    }
    if (kind !== 'elim' && kind !== 'shield' && t - lastHit < GAP_MS) return null; // breaks and pops always read; the rest never pile up
    if (kind === 'elim' || kind === 'shield') for (const p of pool) if (p.until > t && p.word !== 'POPPED!') { p.until = 0; if (p.anim && p.anim.cancel) p.anim.cancel(); }
    if (!show(word, x, y)) return null;
    lastHit = t;
    return word;
  } catch (e) { return null; }
}
