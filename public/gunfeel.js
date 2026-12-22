// GUN FEEL: how each gun kicks the view, buffers a click and talks back. Pure numbers, no DOM and no three.js, so the harness can test it (gunFeelTest.mjs).
// Nothing here changes damage, fire rate or spread: the kick always settles back to where you aimed.
//
// kick   = peak upward view kick in radians          side = sideways pattern (repeats, so it can be learned), as a share of the kick
// w      = settle speed: the peak comes 1 / w seconds after the shot, the view is home after about 7 / w
// fov    = how far the lens punches open, degrees     shell = the case colour that flies out (null = none)
export const GUNS = {
  pistol: { kick: 0.016, w: 27, side: [0.25, -0.2], fov: 0.7, shell: 0xffd21f },
  smg:    { kick: 0.0085, w: 30, side: [0.5, 0.2, -0.4, -0.6, 0.1, 0.4], fov: 0.35, shell: 0xffd21f },
  ar:     { kick: 0.013, w: 25, side: [0.15, 0.4, 0.3, -0.2, -0.45, -0.25], fov: 0.55, shell: 0xffd21f },
  sg:     { kick: 0.052, w: 15, side: [0.2, -0.2], fov: 3.2, shell: 0xff3b30 },
  sniper: { kick: 0.06, w: 13.5, side: [0.12, -0.12], fov: 3.6, shell: null },
  gold:   { kick: 0.026, w: 20, side: [0.25, -0.3, 0.1], fov: 1.4, shell: 0xffb400 },
  arc:    { kick: 0.004, w: 32, side: [0.8, -0.8, 0.5, -0.6], fov: 0.2, shell: null },
};
export const MAX_KICK = 0.085; // rad: sustained fire never walks the view further than this
const E = Math.E;

export const newKick = () => ({ x: 0, vx: 0, y: 0, vy: 0, f: 0, vf: 0, w: 20, n: 0, at: -1e9 });

// one shot. k = 0..1 strength (aiming steadies the gun, reduced motion softens it)
export function kickShot(K, wk, now, k = 1) {
  const g = GUNS[wk] || GUNS.ar;
  if (now - K.at > 420) K.n = 0; // a pause restarts the pattern
  const s = g.side[K.n % g.side.length]; K.n++; K.at = now; K.w = g.w;
  // critically damped spring, started with the speed that peaks exactly at the wanted height; what is left of the last shot counts, so sprays climb gently and stay capped
  const room = Math.max(0.25, 1 - Math.abs(K.x) / MAX_KICK), v = E * g.w * k;
  K.vx += g.kick * v * room; K.vy += g.kick * s * v * room; K.vf += g.fov * v * room;
}
// exact solution per step: the same motion at 30, 60 or 144 fps
const step = (x, v, w, dt) => { const b = v + w * x, e = Math.exp(-w * dt); return [(x + b * dt) * e, (v - w * b * dt) * e]; };
export function kickStep(K, dt) {
  const w = K.w;
  [K.x, K.vx] = step(K.x, K.vx, w, dt); [K.y, K.vy] = step(K.y, K.vy, w, dt); [K.f, K.vf] = step(K.f, K.vf, w, dt);
  if (K.x > MAX_KICK) { K.x = MAX_KICK; K.vx = Math.min(0, K.vx); }
  if (Math.abs(K.x) + Math.abs(K.y) + Math.abs(K.f) * 0.01 < 1e-6 && Math.abs(K.vx) < 1e-5) { K.x = K.vx = K.y = K.vy = K.f = K.vf = 0; }
}

// A click just before the gun is ready is kept and fires the moment it is (it used to be thrown away: fast clicking felt like the gun ignored you).
export const CLICK_BUFFER_MS = 170;
// what to do with a waiting click: 'fire', 'wait' (keep it) or 'drop'
export function clickState(now, readyAt, clickedAt) { return now >= readyAt ? 'fire' : readyAt - clickedAt <= CLICK_BUFFER_MS ? 'wait' : 'drop'; }

// Held fire must not lose the wait for the next frame on every shot (at 60 fps an 11-per-second gun only managed 10): a shot that comes up to 40 ms late counts as fired on time.
export const shotStamp = (now, last, iv) => (now - (last + iv) < 40 && now >= last + iv ? last + iv : now);

// reload clicks, as a share of the reload time: magazine out, magazine in, ready. Same moments as the hand movement in animateCharacter.
export const RELOAD_BEATS = [0.38, 0.73, 0.97];
export const beatsBetween = (a, b) => RELOAD_BEATS.map((t, i) => (a < t && b >= t ? i : -1)).filter((i) => i >= 0);

// hits in a row climb in pitch: the ear counts them for you
export const hitChain = { n: 0, at: -1e9 };
export function nextHit(now) { hitChain.n = now - hitChain.at < 900 ? Math.min(8, hitChain.n + 1) : 0; hitChain.at = now; return hitChain.n; }
