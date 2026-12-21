// minimal PNG decode (8-bit, non-interlaced, colour types 0/2/3/4/6) + encode (RGBA8) with node:zlib
import zlib from 'node:zlib';
import fs from 'node:fs';
export function decodePNG(file) {
  const b = fs.readFileSync(file); let p = 8, W = 0, H = 0, ct = 0, bd = 8, il = 0; const idat = []; let plte = null;
  while (p < b.length) { const len = b.readUInt32BE(p), type = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len); p += 12 + len;
    if (type === 'IHDR') { W = d.readUInt32BE(0); H = d.readUInt32BE(4); bd = d[8]; ct = d[9]; il = d[12]; } else if (type === 'IDAT') idat.push(d); else if (type === 'PLTE') plte = d; else if (type === 'IEND') break; }
  if (bd !== 8 || il) throw new Error('png: only 8-bit non-interlaced (' + file + ')');
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct], bpp = ch, stride = W * ch, raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(H * stride);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (stride + 1)], so = y * (stride + 1) + 1, o = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[o + x - bpp] : 0, up = y ? out[o - stride + x] : 0, ul = x >= bpp && y ? out[o - stride + x - bpp] : 0; let v = raw[so + x];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1; else if (f === 4) { const pa = Math.abs(up - ul), pb = Math.abs(a - ul), pc = Math.abs(a + up - 2 * ul); v += (pa <= pb && pa <= pc) ? a : pb <= pc ? up : ul; }
      out[o + x] = v & 255;
    }
  }
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    if (ct === 6) { rgba.set(out.subarray(i * 4, i * 4 + 4), i * 4); }
    else if (ct === 2) { rgba[i * 4] = out[i * 3]; rgba[i * 4 + 1] = out[i * 3 + 1]; rgba[i * 4 + 2] = out[i * 3 + 2]; rgba[i * 4 + 3] = 255; }
    else if (ct === 0) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = out[i]; rgba[i * 4 + 3] = 255; }
    else if (ct === 4) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = out[i * 2]; rgba[i * 4 + 3] = out[i * 2 + 1]; }
    else if (ct === 3) { const k = out[i]; rgba[i * 4] = plte[k * 3]; rgba[i * 4 + 1] = plte[k * 3 + 1]; rgba[i * 4 + 2] = plte[k * 3 + 2]; rgba[i * 4 + 3] = 255; }
  }
  return { w: W, h: H, data: rgba };
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (buf) => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function encodePNG(img, opaque = false) { // {w,h,data RGBA}; opaque -> RGB (smaller)
  const { w, h, data } = img, ch = opaque ? 3 : 4, raw = Buffer.alloc(h * (w * ch + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * ch + 1)] = 0; for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) raw[y * (w * ch + 1) + 1 + x * ch + c] = data[(y * w + x) * 4 + c]; }
  const chunk = (type, d) => { const out = Buffer.alloc(12 + d.length); out.writeUInt32BE(d.length, 0); out.write(type, 4, 'latin1'); d.copy(out, 8); out.writeUInt32BE(crc(out.subarray(4, 8 + d.length)), 8 + d.length); return out; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = opaque ? 2 : 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
export function downscale(img, W, H) { // box filter, integer-ish ratio
  const out = new Uint8ClampedArray(W * H * 4), sx = img.w / W, sy = img.h / H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let yy = Math.floor(y * sy); yy < Math.max(Math.floor(y * sy) + 1, Math.floor((y + 1) * sy)); yy++) for (let xx = Math.floor(x * sx); xx < Math.max(Math.floor(x * sx) + 1, Math.floor((x + 1) * sx)); xx++) { const i = (yy * img.w + xx) * 4; r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; a += img.data[i + 3]; n++; }
    const o = (y * W + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
  }
  return { w: W, h: H, data: out };
}
