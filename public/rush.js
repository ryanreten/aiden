// PARTY GOALS: three small goals are always open, they are filled in by normal play, and a finished one is replaced by a harder one of the same kind.
// Why: a short match needs a reason for the next one even when you lose. Nothing here changes a weapon, a stat or a match; it is a personal score kept in this browser only.
// Every DOM use is guarded: game.js also runs in the Node test harness with a fake DOM.
const KEY = 'abr-goals-v1';
// kind: [label for a target n, targets in rising order, mode]. mode 'sum' adds up over matches, 'best' must happen inside one match
const KINDS = {
  elim: [(n) => `Pop ${n} rival${n > 1 ? 's' : ''}`, [1, 3, 6, 10, 15, 25], 'sum'],
  chest: [(n) => `Open ${n} chest${n > 1 ? 's' : ''}`, [2, 5, 8, 12, 20], 'sum'],
  dmg: [(n) => `Deal ${n} damage in one match`, [100, 250, 400, 600, 900], 'best'],
  build: [(n) => `Place ${n} build pieces`, [5, 15, 30, 60, 100], 'sum'],
  head: [(n) => `Land ${n} headshot${n > 1 ? 's' : ''}`, [1, 4, 8, 15, 30], 'sum'],
  streak: [(n) => `Pop ${n} rivals within 12 seconds of each other`, [2, 3, 4], 'best'],
  top: [(n) => (n === 1 ? 'Win a match' : `Finish in the top ${n}`), [3, 2, 1, 1, 1], 'place'],
};
const ORDER = ['elim', 'chest', 'top', 'dmg', 'head', 'build', 'streak'];
const RANKS = ['Doodle', 'Sketch', 'Inker', 'Colourist', 'Cover Star', 'Legend of the Party']; // one rank per 5 stars
const PER = 5;

let st = null, lastFlash = 0, hideAt = 0, fresh = [];
function load() {
  if (st) return st;
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* storage unavailable or damaged */ }
  if (!s || typeof s !== 'object' || !Array.isArray(s.open)) s = {};
  st = { stars: Math.max(0, s.stars | 0), lv: {}, open: [], next: Math.max(0, s.next | 0) % ORDER.length };
  for (const k of ORDER) st.lv[k] = Math.max(0, (s.lv && s.lv[k]) | 0);
  for (const g of (s.open || []).slice(0, 3)) if (g && KINDS[g.k] && !st.open.some((o) => o.k === g.k)) st.open.push({ k: g.k, v: Math.max(0, Number(g.v) || 0) });
  refill();
  return st;
}
function refill() { for (let i = 0; i < ORDER.length && st.open.length < 3; i++) { const k = ORDER[st.next]; st.next = (st.next + 1) % ORDER.length; if (!st.open.some((o) => o.k === k)) st.open.push({ k, v: 0 }); } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* storage unavailable */ } }
const target = (k) => { const t = KINDS[k][1]; return t[Math.min(st.lv[k], t.length - 1)]; };
export const goalText = (k) => KINDS[k][0](target(k));
export function rankOf(stars) { const i = Math.min(RANKS.length - 1, Math.floor(stars / PER)); return { name: RANKS[i], next: RANKS[i + 1] || null, have: i === RANKS.length - 1 ? PER : stars % PER, need: PER }; }
export const goalState = () => { load(); return { stars: st.stars, open: st.open.map((g) => ({ ...g, text: goalText(g.k), target: target(g.k) })), done: fresh.slice(), rank: rankOf(st.stars) }; };

// a new match: 'one match' goals start again from zero
export function goalsStart() { load(); fresh = []; for (const g of st.open) if (KINDS[g.k][2] !== 'sum') g.v = 0; save(); draw(); show(9000); }
// something happened: k = kind, n = amount ('sum' and 'dmg' add up, 'streak' and 'top' pass the value itself). Returns the text of a goal this finished, or null
export function goal(k, n = 1) {
  load();
  const g = st.open.find((o) => o.k === k); if (!g || !(n > 0)) return null;
  const T = target(k), mode = KINDS[k][2];
  if (k === 'streak') g.v = Math.max(g.v, n); else if (mode === 'place') g.v = n; else g.v += n;
  const ok = mode === 'place' ? n <= T : g.v >= T;
  let text = null;
  if (ok) { text = goalText(k); st.stars++; st.lv[k]++; fresh.push(text); st.open.splice(st.open.indexOf(g), 1); refill(); }
  if (ok || k !== 'dmg') save();
  draw(text); if (ok) show(4200); else if (mode === 'sum') show(1800);
  return text;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const el = (cls, text, tag) => { const d = document.createElement(tag || 'div'); d.className = cls; if (text != null) d.textContent = text; return d; };
function row(g) {
  const T = target(g.k), place = KINDS[g.k][2] === 'place', d = el('goal'), bar = el('gBar'), fill = el('', null, 'i');
  if (fill.style) fill.style.width = (place ? 0 : Math.min(100, (g.v / T) * 100)).toFixed(0) + '%';
  bar.appendChild(fill);
  d.append(el('gT', goalText(g.k)));
  if (!place) d.append(el('gN', `${Math.min(T, Math.round(g.v))}/${T}`), bar); // a placing has no progress to show
  return d;
}
function draw(done) {
  const box = document.getElementById('goals'); if (!box || !box.append) return;
  box.textContent = '';
  if (done) { box.append(el('goal done', '★ ' + done)); lastFlash = now(); }
  for (const g of st.open) box.append(row(g));
}
function show(ms) { const box = document.getElementById('goals'); if (!box || !box.classList) return; hideAt = Math.max(hideAt, now() + ms); box.classList.add('on'); }
export function goalsTick(t) { if (hideAt && t > hideAt) { hideAt = 0; const box = document.getElementById('goals'); if (box && box.classList) box.classList.remove('on'); } }

// the end card: what you finished, your rank and the goal that is closest to done
export function goalsEnd() {
  const box = document.getElementById('goalsEnd'); if (!box || !box.append) return;
  load(); box.textContent = '';
  const r = rankOf(st.stars), L = el('gRank'), stars = el('gStars');
  for (let i = 0; i < r.need; i++) stars.append(el(i < r.have ? 'on' : '', '★', 'i'));
  L.append(el('gName', r.name, 'b'), stars, el('gSub', r.next ? `${r.need - r.have} to ${r.next}` : 'Top rank'));
  const R = el('gList');
  for (const t of fresh.slice(-2)) R.append(el('goal done', '★ ' + t));
  const near = st.open.slice().sort((a, b) => b.v / target(b.k) - a.v / target(a.k)).slice(0, 3 - Math.min(2, fresh.length));
  for (const g of near) R.append(row(g));
  box.append(L, R);
}
