// COMIC INK (2026-12-21): the look of the whole game. Flat colour + hard light bands + violet shade + halftone dots where the light turns, bold ink lines from the depth buffer, a printed sky.
// Everything is GLSL that visuals.js plugs into one shared place per stage, so world, heroes, guns, props and builds all get the same treatment:
//   INK_SURFACE  replaces the lit colour of every lit material (injected into three's opaque_fragment chunk). The realistic BRDF result is unused, so the shader compiler drops it.
//   INK_GROUND   the painted sand plane (replaces the texture + ripple + pebble layers).
//   INK_SKY      flat bands, sun rays, outlined clouds.
//   INK_LINES    the final pass draws the ink from depth: 1/z is linear in screen space on any plane, so its second difference is 0 on flat faces and jumps on creases and silhouettes.
// ?ink=0 = the previous look (A/B GPU runs on a real machine).
const off = (() => { try { return new URLSearchParams(location.search).get('ink') === '0'; } catch (e) { return false; } })();
export const INK = { on: !off };

const DOTS = (cell) => `vec2 hq = vec2( gl_FragCoord.x + gl_FragCoord.y, gl_FragCoord.y - gl_FragCoord.x ) * ${(0.70711 / cell).toFixed(5)}; float hd = length( fract( hq ) - 0.5 );`; // 45 degree screen grid, cell in pixels

export const INK_SURFACE = `
#if ( defined( STANDARD ) || defined( LAMBERT ) || defined( TOON ) || defined( PHONG ) ) && ( NUM_DIR_LIGHTS > 0 )
  { vec3 ka = diffuseColor.rgb;
    float kl = dot( ka, vec3( 0.2126, 0.7152, 0.0722 ) );
    ka = max( vec3( 0.0 ), mix( vec3( kl ), ka, 1.22 ) );                                 // cleaner, more saturated print colours
    float kv = max( max( ka.r, max( ka.g, ka.b ) ), 0.0004 ), ks = sqrt( kv ) * 7.0;      // the painted textures collapse into a few flat tones with crisp edges
    float kq = ( floor( ks ) + smoothstep( 0.38, 0.62, fract( ks ) ) + 0.12 ) / 7.0;
    ka *= kq * kq / kv;
    float kn = dot( normal, gSunDir ), ksh = gSunShadow;
#if ( NUM_DIR_LIGHT_SHADOWS > 0 )
    ksh = mix( 1.0, ksh, ( 1.0 - smoothstep( 0.80, 0.97, 2.0 * max( abs( gSunUV.x - 0.5 ), abs( gSunUV.y - 0.5 ) ) ) ) * ( 1.0 - smoothstep( 26.0, 40.0, length( vViewPosition ) ) ) );
#endif
    float kt = smoothstep( 0.0, 0.40, kn ) * ksh;                                         // 1 = full light, 0 = shade; the values between are printed as dots
#ifdef INK_LEAF
    kt = max( kt, 0.45 + 0.55 * step( 0.0, normal.y ) ); // leaves never sink into shade (cards seen from behind)
    diffuseColor.a = 0.42 * ( 1.0 - smoothstep( 7.0, 16.0, length( vViewPosition ) ) ); // ink mask, read by the final pass: thin lines on near leaves, none on far ones (they clogged into black blobs)
#endif
#ifdef INK_CEL
    kt = smoothstep( 0.10, 0.10 + 1.5 * max( fwidth( kn ), 0.01 ), kn ) * ksh; // characters: one crisp brushed edge (dots on such small shapes read as noise)
#endif
    ${DOTS(5)}
    float kr = 0.76 * ( 1.0 - kt );
#ifdef INK_CEL
    float kL = kt;
#else
    float kL = kt > 0.985 ? 1.0 : ( kt < 0.02 ? 0.0 : smoothstep( kr - 0.10, kr + 0.10, hd ) );
#endif
    vec3 kd = ka * vec3( 0.47, 0.43, 0.80 ) + vec3( 0.010, 0.006, 0.030 );                // violet shade that keeps the hue
    vec3 kc = ka * 1.10 + 0.05 * smoothstep( 0.90, 0.92, kn );
#ifdef INK_CEL
    { float kf = 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), fw = max( fwidth( kf ), 0.01 );
      kc = mix( kc, kc * 1.25 + vec3( 0.16, 0.14, 0.09 ), smoothstep( 0.60 - fw, 0.60 + fw, kf ) * step( 0.25, kn ) );        // a hard rim of sun
      kd = mix( kd, kd * 1.35 + vec3( 0.03, 0.05, 0.14 ), smoothstep( 0.66 - fw, 0.66 + fw, kf ) ); }                        // and a cool one in the shade: the figure lifts off any background
#endif
    outgoingLight = mix( kd, kc, kL ) + emissive;
  }
#endif
`;

// ground: w = world xz, n1 / n2 = the two slow noise fields of the old shader (same patch layout, so decals and grass still sit on matching ground)
export const INK_GROUND = `#include <color_fragment>
  vec2 w = vWP.xz;
  float n1 = smoothNoise( w * 0.0063 ), n2 = smoothNoise( w * 0.0049 + vec2( 0.37, 0.71 ) );
  float aw1 = max( fwidth( n1 ) * 0.9, 0.0010 ), aw2 = max( fwidth( n2 ) * 0.9, 0.0010 );
  float dirt = smoothstep( 0.615 - aw1, 0.615 + aw1, n1 );
  float pale = smoothstep( 0.5725 - aw2, 0.5725 + aw2, n2 ) * ( 1.0 - dirt );
  float grassP = ( 1.0 - smoothstep( 0.36 - aw2, 0.36 + aw2, n2 ) ) * ( 1.0 - dirt ) * ( 1.0 - pale );
  float dcam = length( vWP - cameraPosition ), fpx = max( fwidth( w.x ), fwidth( w.y ) );
  vec3 gcol = mix( mix( mix( vec3( 0.93, 0.66, 0.27 ), vec3( 1.0, 0.86, 0.52 ), pale ), vec3( 0.27, 0.56, 0.17 ), grassP ), vec3( 0.80, 0.27, 0.13 ), dirt );
  { // a thin ink contour where two paints meet, like a map
    float ed = min( min( abs( n1 - 0.615 ) / aw1, abs( n2 - 0.5725 ) / aw2 + 9.0 * dirt ), abs( n2 - 0.36 ) / aw2 + 9.0 * dirt );
    gcol *= 1.0 - 0.62 * ( 1.0 - smoothstep( 0.9, 1.9, ed ) ) * ( 1.0 - smoothstep( 30.0, 75.0, dcam ) );
  }
  float mk = 1.0 - smoothstep( 0.020, 0.060, fpx );
  if ( mk > 0.01 ) { // sparse pen marks: short curved strokes on sand, cracks on clay, ticks on grass (one mark per cell, most cells stay empty)
    vec2 q = w / 2.3, ci = floor( q ), f = fract( q ) - 0.5; float h = hash21( ci + 3.7 );
    if ( h > 0.52 ) {
      float a = 0.5 + 0.7 * n2 * 6.0 + ( h - 0.76 ) * 1.6; vec2 dr = vec2( cos( a ), sin( a ) );
      vec2 p = f - ( vec2( hash21( ci + 9.1 ), hash21( ci + 5.3 ) ) - 0.5 ) * 0.34;
      float u = dot( p, dr ), v = dot( p, vec2( -dr.y, dr.x ) ) + 1.1 * u * u;
      float th = 0.013 * ( 1.0 - smoothstep( 0.05, 0.24, abs( u ) ) ), aa = fpx / 2.3;
      float s1 = 1.0 - smoothstep( th, th + aa * 1.2, abs( v ) ), s2 = 1.0 - smoothstep( th * 0.7, th * 0.7 + aa * 1.2, abs( v - 0.055 ) + step( 0.12, abs( u ) ) );
      gcol *= 1.0 - 0.72 * mk * max( s1, s2 ) * step( abs( u ), 0.24 );
    }
  }
  diffuseColor.rgb = gcol;`;

// c in linear light before the shared tone mapping / colour space chunks
export const INK_SKY = `
  vec3 d = normalize( vDir ); float h = d.y, s = max( dot( d, sunDir ), 0.0 );
  ${DOTS(9)}
  vec3 bTop = cTop * vec3( 0.62, 0.92, 1.25 ), bMid = mix( cTop, cHor, 0.45 ) * vec3( 0.80, 1.05, 1.10 ), bLow = mix( cHor, vec3( 1.12, 0.90, 0.46 ), 0.86 );
  float g1 = smoothstep( 0.02, 0.24, h ), g2 = smoothstep( 0.30, 0.68, h );
  vec3 c = mix( bLow, bMid, step( 0.74 * ( 1.0 - g1 ), hd ) * step( 0.001, g1 ) );
  c = mix( c, bTop, step( 0.74 * ( 1.0 - g2 ), hd ) * step( 0.001, g2 ) );
  { float g3 = smoothstep( 0.04, 0.55, -h ); c = mix( c, bLow * vec3( 1.0, 0.58, 0.62 ), step( 0.70 * ( 1.0 - g3 ), hd ) * step( 0.001, g3 ) ); } // below the islands: warm dots
  { // printed sun: a flat disc, an ink ring, two-tone rays
    vec3 sx = normalize( cross( sunDir, vec3( 0.0, 1.0, 0.0 ) ) ), sy = cross( sx, sunDir );
    float an = atan( dot( d, sy ), dot( d, sx ) ), sd = acos( clamp( s, 0.0, 1.0 ) ), ray = smoothstep( -0.04, 0.04, sin( an * 14.0 ) );
    c = mix( c, mix( c, vec3( 1.0, 0.93, 0.62 ), 0.42 ), ray * ( 1.0 - smoothstep( 0.55, 1.05, sd ) ) * step( 0.0, h ) );
    c = mix( c, vec3( 0.012, 0.008, 0.02 ), 1.0 - smoothstep( 0.150, 0.154, sd ) );
    c = mix( c, vec3( 1.0, 0.80, 0.16 ), 1.0 - smoothstep( 0.138, 0.142, sd ) );
  }
  if ( h > 0.0 ) { // clouds: flat white, dotted blue belly, ink outline
    vec2 cuv = d.xz / ( h + 0.24 ) * 0.58 + vec2( uT * 0.0016, uT * 0.0004 );
    vec4 cl = texture2D( tCloud, cuv ); float ca = cl.a, cw = max( fwidth( ca ), 0.004 ), cf = smoothstep( 0.015, 0.05, h );
    float body = smoothstep( 0.42 - cw, 0.42 + cw, ca ) * cf, line = body * ( 1.0 - smoothstep( 0.42 + cw * 2.2, 0.42 + cw * 3.4, ca ) );
    float sh = 1.0 - smoothstep( 0.46, 0.86, texture2D( tCloud, cuv * 1.055 ).a ); // belly = where the cloud ends a little lower on the screen
    vec3 cc = mix( vec3( 1.0, 0.99, 0.95 ), vec3( 0.50, 0.68, 0.95 ), 1.0 - step( 0.70 * sh, hd ) );
    c = mix( c, cc, body ); c = mix( c, vec3( 0.012, 0.008, 0.02 ), line );
  }
`;

// the scene target's alpha is a per-pixel ink mask (1 on everything solid, less on foliage)
export const INK_LINES_DECL = `uniform sampler2D tDepth; uniform vec2 uNF; uniform float uInkW; uniform vec2 uPx0;
  float Wz(ivec2 p){ float d = texelFetch(tDepth, clamp(p, ivec2(0), ivec2(uHi / uPx0)), 0).r; return (uNF.y - d * (uNF.y - uNF.x)) / (uNF.x * uNF.y); }`; // 1 / view depth
export const INK_LINES = `
    { // whole-texel steps only: the scene target can be smaller than the canvas (Balanced draws at 0.9), and uneven steps would break the "0 on a plane" rule (striped floors)
      ivec2 p = ivec2(clamp(vUv * uSub, uLo, uHi) / uPx0); int k = int(max(1.0, floor(uInkW + 0.35)));
      float w0 = Wz(p), wl = Wz(p - ivec2(k, 0)), wr = Wz(p + ivec2(k, 0)), wd = Wz(p - ivec2(0, k)), wu = Wz(p + ivec2(0, k));
      float wn = max(w0, max(max(wl, wr), max(wd, wu)));                                              // nearest surface around the pixel
      float cr = max(abs(wl + wr - 2.0 * w0), abs(wd + wu - 2.0 * w0)) / wn;                          // crease + silhouette, one line width around the pixel
      int r = int(uInkW * mix(1.0, 2.3, smoothstep(0.03, 0.30, wn)) + 0.5); r = max(r, 1);                // near things get a fatter contour
      float wa = Wz(p + ivec2(-r, -r)), wb = Wz(p + ivec2(r, r)), wc = Wz(p + ivec2(-r, r)), we = Wz(p + ivec2(r, -r));
      float wm = max(wn, max(max(wa, wb), max(wc, we)));
      vec4 so = smoothstep(vec4(0.05), vec4(0.15), abs(vec4(wa, wb, wc, we) - w0) / wm);              // how many of the four far samples lie on another surface = coverage: the rim of the line fades instead of stepping
      float zz = 1.0 / wn, far = 1.0 - smoothstep(45.0, 170.0, zz);
      float outer = min(1.0, dot(so, vec4(0.42)));
      float inner = smoothstep(0.05, 0.14, cr);
      float ink = max(smoothstep(0.0026, 0.0060, cr) * 0.72 * (1.0 - smoothstep(16.0, 55.0, zz)), max(inner, outer * (1.0 - smoothstep(30.0, 90.0, zz))) * (0.2 + 0.8 * far));
      ink *= inkMask;
      c = mix(c, vec3(0.078, 0.063, 0.122), ink); }
`;
