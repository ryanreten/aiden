// r3guns.js: R3 stylised-realistic guns + pickaxe (one mesh per gun, <= 2,000 tris each). Kit / material live in r3.js.
import * as THREE from 'three';
import { D, Kit, bevBox, box, cylZ as _cylZ, cylX as _cylX, cylY, sph, tor, prof, gunMat as _gunMat, glowMat as _glowMat, triOf, HOLD_Y, GUN_SCALE } from './r3.js';
import { withCamFade } from './toy.js';
// round 8 V2: held guns (and loot guns) use the SMOOTH 'nearA' alpha fade of the heroes (toy.js addCamFade) instead of the r3.js dither: the pbr / glow materials are rebuilt here with the same shader
// injection as r3.js pbrMat (own program key), so r3.js stays untouched. One shared material per kind; the env map is borrowed from the r3.js material as soon as it exists.
let HELD = null, HELD_GLOW = null;
function gunMat() {
  const base = _gunMat();
  if (!HELD) {
    HELD = base.clone();
    HELD.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aMR; varying vec3 vMR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMR = aMR;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMR;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMR.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMR.y;');
    };
    HELD.customProgramCacheKey = () => 'r3pbrA';
    withCamFade(HELD, 'nearA');
    HELD.dispose = () => {}; // shared
  }
  if (base.envMap && HELD.envMap !== base.envMap) { HELD.envMap = base.envMap; HELD.needsUpdate = true; }
  return HELD;
}
const glowBase = () => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
function glowMat() { return HELD_GLOW || (HELD_GLOW = Object.assign(withCamFade(glowBase(), 'nearA'), { dispose() {} })); }

// ---- style2V3: chunky painted toy look (review #8). Fatter bodies (CHUNK scales x / y of the whole gun, length untouched), rounder bevels (2.4x), 12+ side cylinders, a saturated painted palette and one big colour block per gun.
const fat = (x, y, z, r = 0.005) => bevBox(x, y, z, r * 2.4 + 0.0015);
const cylZ = (rt, rb, len, seg = 12) => _cylZ(rt, rb, len, Math.max(12, seg));
const cylX = (r, len, seg = 12) => _cylX(r, len, Math.max(12, seg));
const GP = { // class -> [hex, roughness, metalness]; replaces the grey-blue realistic palette in r3.js MC for guns only
  steel: [0xdfe8f6, 0.3, 0.4], dark: [0x2b3354, 0.42, 0.3], gun: [0x5e6e9c, 0.4, 0.32], poly: [0x353a54, 0.5, 0.05], olive: [0x2fa56f, 0.48, 0.05], tan: [0xf3a63a, 0.48, 0.04],
  wood: [0xb9682c, 0.5, 0.0], woodDk: [0x7a3b1a, 0.55, 0.0], gold: [0xffc62e, 0.24, 0.7], brass: [0xe8ab3a, 0.32, 0.6], copper: [0xdf7a3c, 0.3, 0.65], rubber: [0x24252e, 0.8, 0.0],
  white: [0xfff3e0, 0.4, 0.02], red: [0xea4331, 0.5, 0.0], coral: [0xff6b4b, 0.45, 0.05], teal: [0x14c4ae, 0.42, 0.1], yellow: [0xffd02e, 0.48, 0.04], pink: [0xff5aa8, 0.44, 0.04], sky: [0x4aa9ff, 0.44, 0.05],
};
const THEME = { pistol: { poly: GP.coral }, smg: {}, ar: {}, sg: {}, sniper: {}, gold: {}, arc: {}, popper: {}, ribbon: {} }; // per-gun class overrides (pistol: coral frame + grip)
const BOOST = { pistol: 1.15, smg: 1.1, popper: 1.05, ribbon: 1.15 }; // round 8 V2: extra scale for the small guns (about the grip centre, so the hand and the aim IK keep their place)
const CHUNK = { pistol: 1.42, smg: 1.3, ar: 1.28, sg: 1.26, sniper: 1.26, gold: 1.12, arc: 1.12, popper: 1.15, ribbon: 1.2 };
class GKit extends Kit { // maps class names through the painted palette (and the per-gun theme); animated sub-parts use the same palette
  constructor(theme = {}) { super(0); this.theme = theme; }
  add(geo, cls, ...r) { super.add(geo, typeof cls === 'string' ? (this.theme[cls] || GP[cls] || cls) : cls, ...r); }
  part(name) { return this.parts[name] || (this.parts[name] = new GKit(this.theme)); }
}
const ACC_TEAL = GP.teal;
const GUN_DEF = {
  popper(K) { // Confetti Popper: a chunky striped party cannon with a gold bell mouth
    const R = fat, a = K.add.bind(K);
    a(R(0.04, 0.11, 0.055, 0.008), 'teal', 0, -0.022, -0.02, 0.3);          // grip
    a(box(0.007, 0.024, 0.008), 'gold', 0, 0.012, 0.028, 0.25); a(box(0.009, 0.007, 0.055), 'gold', 0, -0.012, 0.042); // trigger + guard
    a(R(0.05, 0.035, 0.16, 0.006), 'dark', 0, 0.045, 0.04);                  // cradle
    a(sph(0.07, 12, 9), 'gold', 0, 0.115, -0.07);                            // rounded breech
    for (let i = 0; i < 6; i++) a(cylZ(0.074 + i * 0.004, 0.07 + i * 0.004, 0.06, 14), i % 2 ? 'white' : 'pink', 0, 0.115, -0.04 + i * 0.06); // striped barrel
    a(cylZ(0.125, 0.095, 0.07, 14), 'gold', 0, 0.115, 0.34);                  // bell mouth
    a(cylZ(0.085, 0.085, 0.012, 14), 'dark', 0, 0.115, 0.38);
    for (const [x, y, c] of [[-0.035, 0.14, 'sky'], [0.04, 0.13, 'yellow'], [0.0, 0.08, 'coral']]) a(sph(0.028, 8, 6), c, x, y, 0.385); // confetti peeking out
    return [0, 0.115, 0.41];
  },
  ribbon(K) { // Grapple Ribbon: a fat ribbon spool with a hook on the nose
    const R = fat, a = K.add.bind(K);
    a(R(0.038, 0.11, 0.052, 0.008), 'sky', 0, -0.022, -0.02, 0.3);
    a(box(0.007, 0.024, 0.008), 'gold', 0, 0.012, 0.028, 0.25); a(box(0.009, 0.007, 0.055), 'gold', 0, -0.012, 0.042);
    a(R(0.05, 0.06, 0.2, 0.008), 'white', 0, 0.06, 0.05);                    // body
    a(cylX(0.062, 0.055, 16), 'pink', 0, 0.115, -0.01);                      // wound ribbon
    a(cylX(0.078, 0.012, 16), 'gold', 0.034, 0.115, -0.01); a(cylX(0.078, 0.012, 16), 'gold', -0.034, 0.115, -0.01); // spool cheeks
    a(cylZ(0.022, 0.022, 0.14, 10), 'teal', 0, 0.075, 0.2);                   // barrel
    a(sph(0.03, 8, 6), 'gold', 0, 0.075, 0.28);
    for (const sx of [-1, 1]) a(box(0.012, 0.012, 0.07), 'gold', sx * 0.028, 0.075, 0.305, 0, -sx * 0.7, 0); // hook prongs
    a(box(0.008, 0.012, 0.1), 'pink', 0, 0.11, 0.1, 0.35);                    // ribbon run to the nose
    return [0, 0.075, 0.33];
  },
  pistol(K) { // semi-auto pistol: graphite slide, polymer frame, orange front sight
    const R = fat, a = K.add.bind(K);
    a(R(0.03, 0.038, 0.25, 0.005), 'sky', 0, 0.067, 0.07);                  // slide: round 8 V2 = longer (+25 %), bright sky blue (it was graphite: invisible against sand / shadow from behind)
    for (let i = 0; i < 4; i++) a(box(0.0325, 0.024, 0.0035), 'steel', 0, 0.064, -0.05 + i * 0.011); // rear serrations
    a(R(0.028, 0.03, 0.22, 0.004), 'poly', 0, 0.032, 0.055);                  // frame (longer with the slide)
    a(R(0.036, 0.12, 0.05, 0.006), 'poly', 0, -0.006, -0.012, 0.2);          // grip (panels)
    a(R(0.031, 0.124, 0.046, 0.005), 'dark', 0, -0.006, -0.012, 0.2);
    a(R(0.036, 0.01, 0.058, 0.004), 'steel', 0, -0.07, -0.04, 0.2);           // magazine floor plate
    a(box(0.009, 0.026, 0.008), 'poly', 0, 0.014, 0.062);                     // trigger guard front
    a(box(0.009, 0.007, 0.052), 'poly', 0, 0.0, 0.037);                       // trigger guard bottom
    a(box(0.007, 0.024, 0.008), 'steel', 0, 0.02, 0.026, 0.25);               // trigger
    a(box(0.007, 0.016, 0.012), 'white', 0, 0.093, 0.185);                    // front sight (taller, cream)
    a(box(0.007, 0.009, 0.011), 'steel', 0.009, 0.088, -0.05); a(box(0.007, 0.009, 0.011), 'steel', -0.009, 0.088, -0.05); // rear sight
    a(cylZ(0.0105, 0.0105, 0.016, 10), 'steel', 0, 0.067, 0.196);             // barrel crown
    K.lit(cylZ(0.0118, 0.0118, 0.008, 10), 0xffd23a, 1.1, 0, 0.067, 0.2085);       // round 8 V2: bright muzzle ring (unlit): the barrel end reads from the third-person camera
    a(box(0.0035, 0.015, 0.04), 'steel', 0.0152, 0.07, 0.02);                 // ejection port
    a(box(0.013, 0.004, 0.235), 'yellow', 0, 0.0885, 0.07);                  // style2V3: painted racing stripe (longer)
    a(fat(0.034, 0.012, 0.03, 0.003), 'yellow', 0, 0.097, 0.0);              // style2V3: chunky rear block
    K.lit(sph(0.0042, 6, 4), 0xff9a3a, 1.2, 0, 0.1035, 0.185);                // orange sight dot
    return [0, 0.067, 0.215];
  },
  ar(K) { // assault rifle: tan furniture, black receivers, rails, optic, curved magazine
    const R = fat, a = K.add.bind(K);
    a(R(0.036, 0.105, 0.05, 0.006), 'tan', 0, -0.02, -0.025, 0.35);           // pistol grip
    a(box(0.009, 0.024, 0.008), 'dark', 0, 0.0, 0.07); a(box(0.009, 0.007, 0.05), 'dark', 0, -0.014, 0.046); a(box(0.007, 0.022, 0.008), 'steel', 0, 0.012, 0.028, 0.25); // guard + trigger
    a(R(0.038, 0.06, 0.2, 0.005), 'dark', 0, 0.045, 0.04);                    // lower receiver
    a(prof([[0.08, 0.02], [0.13, 0.02], [0.136, -0.05], [0.13, -0.12], [0.108, -0.19], [0.074, -0.215], [0.05, -0.208], [0.06, -0.12], [0.07, -0.04]], 0.03, 0.002), 'dark'); // curved mag
    a(R(0.034, 0.012, 0.075, 0.003), 'tan', 0, -0.206, 0.062, -0.3);
    a(R(0.04, 0.047, 0.26, 0.005), 'gun', 0, 0.092, 0.06);                    // upper receiver
    a(R(0.0125, 0.012, 0.06, 0.003), 'steel', 0, 0.103, -0.06);               // charging handle
    a(cylZ(0.0275, 0.0275, 0.31, 10), 'tan', 0, 0.078, 0.34);                 // handguard
    for (const z of [0.25, 0.33, 0.41]) { a(box(0.058, 0.012, 0.05), 'dark', 0, 0.078, z); a(box(0.012, 0.058, 0.05), 'dark', 0, 0.078, z); }
    a(R(0.02, 0.008, 0.52, 0.0015), 'steel', 0, 0.12, 0.2);                   // top rail
    for (let i = 0; i < 11; i++) a(box(0.024, 0.005, 0.01), 'dark', 0, 0.1255, -0.04 + i * 0.049);
    a(cylZ(0.0085, 0.0085, 0.2, 8), 'dark', 0, 0.078, 0.55);                  // barrel
    a(cylZ(0.0335, 0.0335, 0.05, 12), 'teal', 0, 0.078, 0.31); a(cylZ(0.0335, 0.0335, 0.03, 12), 'teal', 0, 0.078, 0.44); // style2V3: painted bands on the handguard
    a(R(0.04, 0.05, 0.09, 0.005), 'coral', 0, 0.045, 0.0);                   // style2V3: coral receiver block
    a(R(0.018, 0.026, 0.03, 0.003), 'steel', 0, 0.095, 0.5);                  // gas block
    a(R(0.008, 0.045, 0.008, 0.002), 'steel', 0, 0.12, 0.52);                 // front sight post
    a(cylZ(0.014, 0.014, 0.06, 8), 'dark', 0, 0.078, 0.655);                  // flash hider
    a(box(0.004, 0.012, 0.03), 'steel', 0.011, 0.078, 0.655); a(box(0.004, 0.012, 0.03), 'steel', -0.011, 0.078, 0.655);
    a(cylZ(0.0185, 0.0185, 0.19, 10), 'gun', 0, 0.06, -0.21);                 // buffer tube
    a(prof([[-0.15, 0.072], [-0.25, 0.082], [-0.43, 0.097], [-0.44, -0.04], [-0.34, -0.034], [-0.24, 0.0], [-0.15, 0.03]], 0.038, 0.003), 'tan'); // stock (wedge)
    a(R(0.04, 0.1, 0.012, 0.003), 'rubber', 0, 0.045, -0.425);
    a(R(0.036, 0.012, 0.075, 0.003), 'dark', 0, 0.134, 0.1);                  // optic base
    a(R(0.038, 0.048, 0.075, 0.006), 'dark', 0, 0.162, 0.1);                  // optic body
    K.lit(box(0.028, 0.034, 0.0025), 0x2a4a6a, 0.9, 0, 0.166, 0.0615);        // lens glass (rear)
    K.lit(box(0.003, 0.003, 0.003), 0xff3a2a, 2.2, 0, 0.17, 0.0605);
    return [0, 0.078, 0.685];
  },
  smg(K) { // compact SMG: black body, teal accents, vertical grip, long muzzle device, red dot
    const R = fat, a = K.add.bind(K);
    a(R(0.034, 0.1, 0.048, 0.006), 'poly', 0, -0.025, -0.02, 0.25);          // pistol grip
    a(box(0.009, 0.024, 0.008), 'dark', 0, 0.002, 0.07); a(box(0.009, 0.007, 0.05), 'dark', 0, -0.012, 0.046); a(box(0.007, 0.022, 0.008), 'steel', 0, 0.014, 0.03, 0.25);
    a(R(0.046, 0.074, 0.31, 0.006), 'dark', 0, 0.05, 0.08);                  // receiver
    a(R(0.038, 0.012, 0.28, 0.003), 'gun', 0, 0.092, 0.08);                  // top cover
    a(R(0.028, 0.2, 0.046, 0.005), 'dark', 0, -0.068, 0.07, -0.07);          // long magazine
    a(R(0.03, 0.012, 0.05, 0.003), ACC_TEAL, 0, -0.168, 0.062, -0.07);
    a(box(0.029, 0.01, 0.047), ACC_TEAL, 0, -0.04, 0.073, -0.07);            // teal band
    a(cylZ(0.0215, 0.0215, 0.13, 10), 'gun', 0, 0.062, 0.305);               // barrel shroud
    for (let i = 0; i < 5; i++) { a(box(0.046, 0.006, 0.014), 'dark', 0, 0.062, 0.26 + i * 0.024); a(box(0.006, 0.046, 0.014), 'dark', 0, 0.062, 0.26 + i * 0.024); }
    a(cylZ(0.0185, 0.0185, 0.09, 10), 'dark', 0, 0.062, 0.415);              // muzzle device
    a(cylZ(0.021, 0.021, 0.01, 10), 'steel', 0, 0.062, 0.37);
    a(R(0.028, 0.078, 0.034, 0.005), 'poly', 0, 0.01, 0.235);                // foregrip
    a(R(0.03, 0.01, 0.04, 0.003), ACC_TEAL, 0, -0.03, 0.235);
    a(box(0.006, 0.006, 0.17), 'steel', 0.019, 0.075, -0.2); a(box(0.006, 0.006, 0.17), 'steel', -0.019, 0.075, -0.2); // folding stock wires
    a(R(0.04, 0.075, 0.014, 0.003), 'poly', 0, 0.058, -0.292);
    a(R(0.036, 0.012, 0.06, 0.003), 'dark', 0, 0.103, 0.12); a(R(0.034, 0.036, 0.055, 0.005), 'dark', 0, 0.126, 0.12);   // red dot
    K.lit(box(0.025, 0.026, 0.0025), 0x3a1a1a, 0.9, 0, 0.128, 0.0925); K.lit(box(0.003, 0.003, 0.003), 0xff3030, 2.4, 0, 0.13, 0.0915);
    a(R(0.008, 0.025, 0.008, 0.002), 'steel', 0, 0.105, 0.38);               // front sight
    a(R(0.052, 0.082, 0.085, 0.005), ACC_TEAL, 0, 0.05, 0.17);               // style2V3: big painted teal band round the receiver
    a(R(0.032, 0.09, 0.05, 0.005), ACC_TEAL, 0, -0.1, 0.07, -0.07);          // style2V3: teal magazine panel
    a(R(0.018, 0.014, 0.03, 0.003), 'steel', 0.027, 0.075, -0.02);           // charging handle
    return [0, 0.062, 0.462];
  },
  sg(K) { // pump shotgun: walnut stock + pump, blued steel, red shells on the stock
    const R = fat, a = K.add.bind(K), pump = K.part('pump');
    a(prof([[-0.46, 0.01], [-0.47, 0.09], [-0.4, 0.1], [-0.22, 0.078], [-0.1, 0.072], [-0.1, -0.005], [-0.2, -0.025], [-0.3, -0.05], [-0.4, -0.04]], 0.04, 0.003), 'wood'); // stock + wrist
    a(R(0.042, 0.105, 0.012, 0.003), 'rubber', 0, 0.045, -0.47);
    for (let i = 0; i < 4; i++) { a(cylZ(0.0088, 0.0088, 0.045, 8), 'red', 0.0235, 0.034 + (i % 2) * 0.019, -0.34 + (i >> 1) * 0.05); a(cylZ(0.0092, 0.0092, 0.012, 8), 'brass', 0.0235, 0.034 + (i % 2) * 0.019, -0.34 + (i >> 1) * 0.05 - 0.0225); }
    a(R(0.046, 0.072, 0.21, 0.005), 'dark', 0, 0.048, 0.03);                 // receiver
    a(box(0.0035, 0.02, 0.07), 'steel', 0.0235, 0.058, 0.03);                // ejection port
    a(R(0.04, 0.012, 0.1, 0.003), 'steel', 0, 0.01, 0.02);                   // loading gate
    a(box(0.009, 0.028, 0.008), 'dark', 0, -0.005, 0.085); a(box(0.009, 0.007, 0.08), 'dark', 0, -0.018, 0.048); a(box(0.007, 0.024, 0.008), 'steel', 0, 0.01, 0.028, 0.25);
    a(cylZ(0.0165, 0.0165, 0.62, 12), 'dark', 0, 0.068, 0.47);               // barrel
    a(R(0.009, 0.006, 0.52, 0.002), 'steel', 0, 0.088, 0.45);                // vent rib
    a(cylZ(0.0135, 0.0135, 0.5, 10), 'gun', 0, 0.036, 0.42);                 // magazine tube
    for (const z of [0.28, 0.64]) a(cylZ(0.0215, 0.0215, 0.016, 12), 'steel', 0, 0.052, z);
    a(cylZ(0.0145, 0.0145, 0.02, 10), 'steel', 0, 0.036, 0.675);
    a(sph(0.0055, 6, 4), 'brass', 0, 0.092, 0.76);                           // bead sight
    a(cylZ(0.0215, 0.0215, 0.05, 12), 'red', 0, 0.068, 0.7);                 // style2V3: red muzzle band
    a(R(0.05, 0.078, 0.05, 0.005), 'yellow', 0, 0.048, 0.1);                 // style2V3: yellow receiver band
    pump.add(R(0.054, 0.05, 0.17, 0.007), 'wood', 0, 0.034, 0.36);           // pump forend (animated)
    for (let i = 0; i < 5; i++) pump.add(box(0.056, 0.036, 0.0045), 'woodDk', 0, 0.034, 0.3 + i * 0.03);
    return [0, 0.068, 0.785];
  },
  sniper(K) { // bolt-action sniper: olive polymer stock, long barrel, big scope with a blue lens, sliding bolt
    const R = fat, a = K.add.bind(K), bolt = K.part('bolt');
    a(prof([[-0.54, -0.01], [-0.54, 0.1], [-0.42, 0.108], [-0.2, 0.088], [0.0, 0.082], [0.22, 0.07], [0.42, 0.062], [0.42, 0.02], [0.22, 0.012], [0.06, 0.006], [-0.02, -0.045], [-0.1, -0.052], [-0.16, -0.03], [-0.22, -0.02], [-0.3, -0.046], [-0.44, -0.04]], 0.044, 0.003), 'olive'); // stock + wrist + forend
    a(R(0.036, 0.035, 0.15, 0.005), 'poly', 0, 0.118, -0.34);                // cheek riser
    a(R(0.046, 0.108, 0.014, 0.003), 'rubber', 0, 0.045, -0.545);
    a(cylZ(0.0245, 0.0245, 0.34, 12), 'gun', 0, 0.098, 0.07);                // receiver
    a(R(0.034, 0.03, 0.12, 0.004), 'dark', 0, 0.088, 0.0);
    a(R(0.036, 0.074, 0.075, 0.005), 'dark', 0, 0.036, 0.1);                 // magazine
    a(box(0.009, 0.028, 0.008), 'dark', 0, -0.01, 0.07); a(box(0.009, 0.007, 0.07), 'dark', 0, -0.024, 0.04); a(box(0.007, 0.022, 0.008), 'steel', 0, 0.0, 0.028, 0.25);
    a(cylZ(0.0165, 0.0155, 0.72, 12), 'dark', 0, 0.098, 0.7);                // barrel
    a(cylZ(0.0215, 0.0215, 0.08, 10), 'dark', 0, 0.098, 1.06);               // muzzle brake
    a(box(0.047, 0.006, 0.012), 'steel', 0, 0.098, 1.05); a(box(0.047, 0.006, 0.012), 'steel', 0, 0.098, 1.08);
    a(cylZ(0.0285, 0.0285, 0.05, 12), 'dark', 0, 0.098, 0.4);                // barrel nut
    a(box(0.008, 0.008, 0.22), 'steel', 0.022, 0.06, 0.62, 0, 0, 0.18); a(box(0.008, 0.008, 0.22), 'steel', -0.022, 0.06, 0.62, 0, 0, -0.18); // folded bipod
    a(cylZ(0.0205, 0.0205, 0.3, 14), 'dark', 0, 0.162, 0.09);                // scope tube
    a(cylZ(0.0315, 0.0205, 0.07, 14), 'dark', 0, 0.162, 0.275);              // objective bell
    a(cylZ(0.0205, 0.028, 0.055, 14), 'dark', 0, 0.162, -0.09);              // eyepiece
    a(cylY(0.0115, 0.0115, 0.024, 10), 'steel', 0, 0.188, 0.07); a(cylX(0.0115, 0.024, 10), 'steel', 0.03, 0.162, 0.07);
    a(R(0.02, 0.04, 0.03, 0.004), 'steel', 0, 0.128, 0.0); a(R(0.02, 0.04, 0.03, 0.004), 'steel', 0, 0.128, 0.19);
    a(cylZ(0.0235, 0.0235, 0.022, 14), 'yellow', 0, 0.162, 0.2); a(cylZ(0.0235, 0.0235, 0.022, 14), 'yellow', 0, 0.162, -0.02); // style2V3: painted scope bands
    a(cylZ(0.0195, 0.0195, 0.04, 14), 'yellow', 0, 0.098, 0.62);              // style2V3: barrel band
    a(R(0.05, 0.016, 0.16, 0.004), 'yellow', 0, 0.026, -0.3);                 // style2V3: stock stripe
    K.lit(cylZ(0.0285, 0.0285, 0.004, 14), 0x5aa8ff, 0.85, 0, 0.162, 0.311);  // front lens
    K.lit(cylZ(0.0215, 0.0215, 0.004, 12), 0x16243a, 0.8, 0, 0.162, -0.118);  // rear lens
    bolt.add(cylX(0.0065, 0.056, 8), 'steel', 0.03, 0.104, -0.03);           // bolt handle (slides back / forward)
    bolt.add(sph(0.0145, 8, 6), 'dark', 0.062, 0.104, -0.03);
    bolt.add(R(0.02, 0.02, 0.04, 0.004), 'steel', 0, 0.104, -0.03);
    return [0, 0.098, 1.1];
  },
  gold(K) { // golden hand cannon: gold-plated revolver, pearl grips, brass bands, ruby
    const R = fat, a = K.add.bind(K);
    a(prof([[-0.062, 0.05], [-0.01, 0.062], [0.0, 0.0], [-0.012, -0.06], [-0.05, -0.082], [-0.082, -0.066], [-0.072, 0.0]], 0.031, 0.003), 'white'); // pearl grip
    a(cylX(0.0125, 0.0365, 12), 'gold', 0, -0.012, -0.045);                  // medallion
    a(R(0.036, 0.062, 0.15, 0.006), 'gold', 0, 0.062, 0.03);                 // frame
    a(cylZ(0.0375, 0.0375, 0.07, 18), 'gold', 0, 0.065, 0.075);              // cylinder
    for (let i = 0; i < 6; i++) { const t = i / 6 * Math.PI * 2; a(cylZ(0.0088, 0.0088, 0.0715, 8), 'dark', Math.cos(t) * 0.0325, 0.065 + Math.sin(t) * 0.0325, 0.075); }
    a(cylZ(0.0395, 0.0395, 0.01, 18), 'brass', 0, 0.065, 0.113); a(cylZ(0.0395, 0.0395, 0.01, 18), 'brass', 0, 0.065, 0.037);
    a(cylZ(0.0148, 0.0148, 0.26, 12), 'gold', 0, 0.085, 0.27);               // barrel
    a(R(0.013, 0.01, 0.26, 0.003), 'brass', 0, 0.104, 0.27);                 // rib
    a(R(0.022, 0.025, 0.19, 0.004), 'gold', 0, 0.056, 0.22);                 // under-lug
    for (const z of [0.2, 0.31]) a(cylZ(0.0172, 0.0172, 0.01, 12), 'brass', 0, 0.085, z);
    a(cylZ(0.02, 0.02, 0.014, 12), 'brass', 0, 0.085, 0.395);                // crown
    a(R(0.006, 0.016, 0.012, 0.002), 'dark', 0, 0.116, 0.375);               // front sight
    a(R(0.018, 0.012, 0.016, 0.002), 'dark', 0, 0.104, -0.03);               // rear sight
    a(prof([[-0.06, 0.09], [-0.04, 0.108], [-0.028, 0.13], [-0.016, 0.13], [-0.02, 0.104], [-0.03, 0.09]], 0.012, 0.0015), 'brass'); // hammer
    a(box(0.009, 0.026, 0.008), 'brass', 0, 0.016, 0.066); a(box(0.009, 0.007, 0.052), 'brass', 0, 0.0, 0.04); a(box(0.007, 0.024, 0.008), 'brass', 0, 0.02, 0.022, 0.25);
    K.lit(sph(0.0058, 6, 4), 0xff5030, 1.1, 0.0185, 0.0, -0.044);              // ruby
    return [0, 0.085, 0.402];
  },
  arc(K) { // Arc Blaster: pearl + gold housing, copper coil rings round a glowing cyan core, tesla prongs (rings / core / glow animated in makeGun)
    const R = fat, a = K.add.bind(K), rings = K.part('rings');
    a(R(0.036, 0.1, 0.05, 0.006), 'poly', 0, -0.02, -0.025, 0.3);            // grip
    a(R(0.04, 0.01, 0.06, 0.003), 'gold', 0, -0.075, -0.05, 0.3);
    a(prof([[-0.13, 0.03], [-0.13, 0.16], [-0.06, 0.18], [0.1, 0.17], [0.2, 0.145], [0.2, 0.05], [0.1, 0.03]], 0.08, 0.004), 'white'); // main housing
    a(R(0.084, 0.03, 0.2, 0.004), 'gold', 0, 0.185, 0.04);                   // top trim
    a(R(0.086, 0.04, 0.05, 0.004), 'gold', 0, 0.08, 0.205);
    a(R(0.084, 0.05, 0.07, 0.005), 'pink', 0, 0.105, -0.03);                  // style2V3: pink painted block on the housing
    a(R(0.072, 0.1, 0.1, 0.006), 'dark', 0, 0.1, -0.17);                      // rear power block
    for (let i = 0; i < 4; i++) a(box(0.074, 0.008, 0.07), 'steel', 0, 0.07 + i * 0.022, -0.17);
    a(cylZ(0.0285, 0.0285, 0.012, 12), 'steel', 0, 0.1, 0.205); a(cylZ(0.0285, 0.0285, 0.012, 12), 'steel', 0, 0.1, 0.6);
    a(box(0.009, 0.024, 0.008), 'gold', 0, 0.0, 0.07); a(box(0.009, 0.007, 0.05), 'gold', 0, -0.014, 0.046);
    a(R(0.05, 0.05, 0.1, 0.005), 'dark', 0, 0.1, 0.55);                       // muzzle block
    for (const sx of [-1, 1]) a(R(0.012, 0.012, 0.13, 0.002), 'steel', sx * 0.034, 0.1, 0.665, 0, -sx * 0.1, 0); // prongs
    a(cylZ(0.03, 0.03, 0.16, 10), 'steel', 0.07, 0.085, 0.04);                // side tank frame
    K.lit(cylZ(0.0225, 0.0225, 0.38, 12), 0x7df9ff, 1, 0, 0.1, 0.405);       // glowing core tube (animated)
    K.lit(cylZ(0.021, 0.021, 0.15, 10), 0x5fe8ff, 0.7, 0.07, 0.085, 0.04);   // tank glow
    K.lit(sph(0.013, 6, 5), 0xbaffff, 1.4, -0.0395, 0.1, 0.735); K.lit(sph(0.013, 6, 5), 0xbaffff, 1.4, 0.0395, 0.1, 0.735);
    for (const z of [0.3, 0.405, 0.51]) rings.add(tor(0.052, 0.011, 16, 6), 'copper', 0, 0.1, z);
    return [0, 0.1, 0.745];
  },
};
export const GUN_KEYS = Object.keys(GUN_DEF);
export const hasGun = (k) => !!GUN_DEF[k];
const GCACHE = {};
function gunGeo(key) {
  if (GCACHE[key]) return GCACHE[key];
  const K = new GKit(THEME[key]), mz = GUN_DEF[key](K), C = CHUNK[key] || 1; // style2V3: GKit palette + chunk
  const S = (GUN_SCALE[key] || 1) * (BOOST[key] || 1), G = K.done(HOLD_Y, S, C);
  G.muzzle = [mz[0] * S * C, (mz[1] * C + HOLD_Y) * S, mz[2] * S];
  G.tris = triOf(G.body) + triOf(G.glow) + Object.keys(G.parts).reduce((s, k) => s + triOf(G.parts[k]), 0);
  return (GCACHE[key] = G);
}
export function gunTris(key) { return key === 'pick' ? pickGeo().tris : gunGeo(key).tris; }
const ARC_CYAN = new THREE.Color(0x7df9ff);
export function makeGun(key) {
  const G = gunGeo(key), g = new THREE.Group();
  const body = new THREE.Mesh(G.body, gunMat()); body.castShadow = true; g.add(body);
  let gm = glowMat();
  if (key === 'arc') gm = withCamFade(glowBase(), 'nearA'); // pulses per gun (own material: the fade is applied again)
  if (G.glow) g.add(new THREE.Mesh(G.glow, gm));
  g.userData.muzzle = new THREE.Vector3(G.muzzle[0], G.muzzle[1], G.muzzle[2]);
  g.userData.key = key;
  g.userData.dispose = () => {}; // opts out of visuals.js' rig re-merge: geometry + shared materials are already one mesh per gun
  if (G.parts.bolt) { const bolt = new THREE.Mesh(G.parts.bolt, gunMat()); bolt.castShadow = true; g.add(bolt); g.userData.bolt = bolt; g.userData.boltZ = bolt.position.z; }
  if (G.parts.pump) { // shotgun pump racks back after each shot
    const pump = new THREE.Mesh(G.parts.pump, gunMat()); pump.castShadow = true; g.add(pump);
    const st = { was: false, t: 9 };
    g.userData.update = (dt, firing) => { if (firing && !st.was) st.t = 0; st.was = firing; st.t += dt; const ph = (st.t - 0.2) / 0.4; pump.position.z = ph > 0 && ph < 1 ? -0.11 * Math.sin(ph * Math.PI) : 0; };
  }
  if (key === 'arc') {
    const rings = new THREE.Mesh(G.parts.rings, gunMat()); rings.castShadow = true; g.add(rings);
    // the rings spin about the barrel axis through the core centre: the part geometry is centred on the muzzle height, so pivot it there
    rings.geometry = G.parts.rings;
    const glowS = new THREE.SpriteMaterial({ map: D.textures ? D.textures().glow : null, color: ARC_CYAN.clone(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0.5 });
    const spr = new THREE.Sprite(glowS); spr.position.set(0, G.muzzle[1], G.muzzle[2]); spr.scale.set(0.3, 0.3, 1); spr.userData.sharedMap = true; spr.renderOrder = 11; g.add(spr);
    const st = { t: Math.random() * 10, fire: 0 };
    const cy = G.muzzle[1];
    rings.position.y = cy; rings.geometry = G.parts.rings.clone().translate(0, -cy, 0); // rotate around the core axis (z through y = cy)
    g.userData.update = (dt, firing) => {
      st.t += dt; st.fire += ((firing ? 1 : 0) - st.fire) * Math.min(1, dt * 14);
      rings.rotation.z += dt * (2.5 + st.fire * 14);
      gm.color.setScalar(Math.max(0.55, 0.9 + 0.16 * Math.sin(st.t * 5) + st.fire * (Math.random() * 0.8 - 0.1)));
      glowS.opacity = Math.min(1, 0.3 + 0.12 * Math.sin(st.t * 7) + st.fire * (0.3 + Math.random() * 0.35));
      const gs = 0.26 + st.fire * 0.12 * (0.6 + Math.random() * 0.8); spr.scale.set(gs, gs, 1);
    };
    g.userData.dispose = () => { gm.dispose(); glowS.dispose(); rings.geometry.dispose(); };
  }
  g.traverse((o) => { o.raycast = () => {}; });
  return g;
}

// ------------------------------------------------------------------ harvesting tool (style2V3): the PARTY MALLET (replaces the crescent pickaxe, key stays 'pick'; handle along +Z, head axis along Y so the swing in visuals.js is unchanged).
// Candy-striped handle with a teal grip wrap and a ribbon bow, a fat rounded drum head: cream body, magenta end caps, teal centre band, gold rings, star studs on both faces.
const lathe = (pts, seg = 16) => { const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg).toNonIndexed(); g.deleteAttribute('uv'); return g; }; // revolved round Y (the head axis)
let PICK = null;
function pickGeo() {
  if (PICK) return PICK;
  const K = new GKit({}), a = K.add.bind(K), HZ = 0.84; // HZ = head centre along the handle
  const stripes = ['pink', 'white'];
  for (let i = 0; i < 6; i++) a(cylZ(0.027 - i * 0.0012, 0.027 - (i + 1) * 0.0012, 0.135, 14), stripes[i % 2], 0, 0, 0.1 + i * 0.125 + 0.06); // candy-striped handle
  a(cylZ(0.036, 0.036, 0.25, 14), 'teal', 0, 0, 0.0);                               // grip wrap
  for (const z of [-0.13, 0.13]) a(cylZ(0.04, 0.04, 0.02, 14), 'gold', 0, 0, z);     // grip rings
  a(sph(0.05, 10, 7), 'pink', 0, 0, -0.17, 0, 0, 0, 1, 1, 0.85);                    // knob
  a(sph(0.018, 8, 6), 'yellow', 0, 0, -0.215);
  // ribbon bow under the head
  a(sph(0.045, 8, 6), 'yellow', 0.06, 0, 0.64, 0, 0, 0, 1.15, 0.55, 0.8); a(sph(0.045, 8, 6), 'yellow', -0.06, 0, 0.64, 0, 0, 0, 1.15, 0.55, 0.8);
  a(sph(0.026, 8, 6), 'coral', 0, 0, 0.64);
  a(fat(0.026, 0.01, 0.17, 0.003), 'yellow', 0.012, 0, 0.545, 0, 0, 0.35); a(fat(0.026, 0.01, 0.17, 0.003), 'yellow', -0.012, 0, 0.545, 0, 0, -0.35); // ribbon tails
  a(cylZ(0.05, 0.05, 0.05, 14), 'gold', 0, 0, HZ - 0.11);                           // collar where the handle enters the head
  const rH = 0.1, hl = 0.2; // head radius, half length
  const capLo = lathe([[0, -hl], [rH * 0.55, -hl], [rH * 0.9, -hl + 0.016], [rH * 0.99, -hl + 0.045], [rH, -hl + 0.075]], 16); // rounded end caps (profile runs outward then up = normals point out)
  const capHi = lathe([[rH, hl - 0.075], [rH * 0.99, hl - 0.045], [rH * 0.9, hl - 0.016], [rH * 0.55, hl], [0, hl]], 16);
  a(lathe([[0, -hl + 0.075], [rH, -hl + 0.075], [rH, hl - 0.075], [0, hl - 0.075]], 16), 'white', 0, 0, HZ);   // cream drum (side + flat tops inside the caps)
  a(capLo, 'pink', 0, 0, HZ); a(capHi, 'pink', 0, 0, HZ);                          // magenta end caps (rounded faces)
  a(lathe([[rH * 1.02, -0.045], [rH * 1.06, -0.03], [rH * 1.06, 0.03], [rH * 1.02, 0.045]], 16), 'teal', 0, 0, HZ); // teal centre band
  for (const y of [-hl + 0.078, hl - 0.078]) a(lathe([[rH * 1.0, y - 0.011], [rH * 1.05, y - 0.006], [rH * 1.05, y + 0.006], [rH * 1.0, y + 0.011]], 16), 'gold', 0, 0, HZ); // gold rings
  for (const sg of [-1, 1]) { a(sph(0.034, 10, 5), 'yellow', 0, sg * (hl + 0.006), HZ, 0, 0, 0, 1, 0.45, 1); a(sph(0.014, 8, 5), 'white', 0, sg * (hl + 0.016), HZ, 0, 0, 0, 1, 0.5, 1); } // star studs on the faces
  const MS = 1.3; // the mallet reads from the third-person camera only when it is a little oversized (party prop)
  const G = K.done(0, MS);
  G.muzzle = [0, hl * MS, HZ * MS]; G.tris = triOf(G.body) + triOf(G.glow);
  return (PICK = G);
}
export function makePickaxe() {
  const G = pickGeo(), g = new THREE.Group();
  const m = new THREE.Mesh(G.body, gunMat()); m.castShadow = true; g.add(m);
  g.userData.muzzle = new THREE.Vector3(G.muzzle[0], G.muzzle[1], G.muzzle[2]);
  g.userData.key = 'pick';
  g.userData.dispose = () => {};
  g.traverse((o) => { o.raycast = () => {}; });
  return g;
}
