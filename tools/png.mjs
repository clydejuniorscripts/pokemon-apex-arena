// Minimal PNG helpers (no deps): header size + decode to RGBA via node:zlib.
import fs from 'node:fs';
import zlib from 'node:zlib';

/** Read width/height from the IHDR chunk (bytes 16..23). */
export function pngSize(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(24);
    fs.readSync(fd, b, 0, 24, 0);
    if (b.readUInt32BE(0) !== 0x89504e47 || b.toString('ascii', 12, 16) !== 'IHDR') {
      throw new Error(`not a PNG: ${file}`);
    }
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Decode a non-interlaced PNG to { w, h, alpha(x,y) } where alpha returns 0..255.
 * Supports colour types 0,2,3,4,6; bit depth 8 (and 1/2/4 for palette/grey). Throws otherwise.
 */
export function decodeAlpha(file) {
  const buf = fs.readFileSync(file);
  let p = 8;
  let w = 0, h = 0, depth = 0, ctype = 0, interlace = 0;
  const idat = [];
  let trns = null;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      depth = data[8]; ctype = data[9]; interlace = data[12];
    } else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (interlace) throw new Error('interlaced');
  const chans = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ctype];
  if (!chans) throw new Error('bad colour type');
  if (depth !== 8 && !((ctype === 3 || ctype === 0) && [1, 2, 4].includes(depth))) throw new Error('unsupported depth');
  const bpp = Math.max(1, (chans * depth) >> 3);
  const stride = Math.ceil((w * chans * depth) / 8);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(stride * h);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      switch (f) {
        case 0: break;
        case 1: v += a; break;
        case 2: v += b; break;
        case 3: v += (a + b) >> 1; break;
        case 4: {
          const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
          v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          break;
        }
        default: throw new Error('bad filter');
      }
      cur[i] = v & 255;
    }
    prev = cur;
  }
  const sample = (x, y) => {
    if (depth === 8) return out[y * stride + x * chans];
    const bitPos = x * depth;
    const byte = out[y * stride + (bitPos >> 3)];
    return (byte >> (8 - depth - (bitPos & 7))) & ((1 << depth) - 1);
  };
  let alpha;
  if (ctype === 6) alpha = (x, y) => out[y * stride + x * 4 + 3];
  else if (ctype === 4) alpha = (x, y) => out[y * stride + x * 2 + 1];
  else if (ctype === 3) alpha = (x, y) => { const i = sample(x, y); return trns && i < trns.length ? trns[i] : 255; };
  else if (ctype === 0) alpha = (x, y) => (trns && sample(x, y) === trns.readUInt16BE(0) ? 0 : 255);
  else alpha = (x, y) => {
    if (!trns) return 255;
    const o = y * stride + x * 3;
    return out[o] === trns.readUInt16BE(0) && out[o + 1] === trns.readUInt16BE(2) && out[o + 2] === trns.readUInt16BE(4) ? 0 : 255;
  };
  return { w, h, alpha };
}
