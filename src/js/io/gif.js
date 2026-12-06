// SlaxxPAINT – GIF encoder (animated, exact palettes for pixel art) and decoder
import { medianCut, reduceToPalette, uniqueColors } from '../palettes.js';
import { hexToRgb } from '../util.js';

class ByteWriter {
  constructor() { this.buf = new Uint8Array(1 << 16); this.n = 0; }
  byte(b) { if (this.n >= this.buf.length) { const nb = new Uint8Array(this.buf.length * 2); nb.set(this.buf); this.buf = nb; } this.buf[this.n++] = b & 255; }
  word(w) { this.byte(w); this.byte(w >> 8); }
  bytes(a) { for (const b of a) this.byte(b); }
  str(s) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
  result() { return this.buf.slice(0, this.n); }
}

function lzwEncode(w, indices, minCode) {
  const clear = 1 << minCode, eoi = clear + 1;
  let codeSize = minCode + 1, next = eoi + 1;
  let dict = new Map();
  let cur = 0, curBits = 0;
  const sub = [];
  let block = [];
  const out = (code) => {
    cur |= code << curBits; curBits += codeSize;
    while (curBits >= 8) { block.push(cur & 255); cur >>>= 8; curBits -= 8; if (block.length === 255) { sub.push(block); block = []; } }
  };
  out(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = prefix * 4096 + k;
    const hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    out(prefix);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > (1 << codeSize) && codeSize < 12) codeSize++;
    } else {
      out(clear); dict = new Map(); codeSize = minCode + 1; next = eoi + 1;
    }
    prefix = k;
  }
  out(prefix);
  out(eoi);
  if (curBits > 0) { block.push(cur & 255); }
  if (block.length) sub.push(block);
  w.byte(minCode);
  for (const b of sub) { w.byte(b.length); w.bytes(b); }
  w.byte(0);
}

/**
 * frames: [{imageData, delay(ms)}], opts: {loop:true, dither:'none'|'fs'|'bayer4'}
 */
export function encodeGIF(frames, width, height, opts = {}) {
  // try a shared exact palette
  let global = null;
  const all = new Set();
  let exact = true;
  for (const f of frames) {
    const u = uniqueColors(f.imageData, 255);
    if (!u) { exact = false; break; }
    u.forEach((c) => all.add(c));
    if (all.size > 255) { exact = false; break; }
  }
  if (exact) global = [...all];
  const w = new ByteWriter();
  w.str('GIF89a');
  w.word(width); w.word(height);
  const palSize = (n) => { let b = 1; while ((1 << b) < n) b++; return b; };
  const writePalette = (pal, bitsN) => {
    const n = 1 << bitsN;
    for (let i = 0; i < n; i++) { const c = pal[i] ? hexToRgb(pal[i]) : [0, 0, 0]; w.byte(c[0]); w.byte(c[1]); w.byte(c[2]); }
  };
  if (global) {
    const pal = [...global, '#000000']; // last = transparent
    const bitsN = palSize(pal.length);
    w.byte(0x80 | ((bitsN - 1) << 4) | (bitsN - 1)); w.byte(0); w.byte(0);
    writePalette(pal, bitsN);
  } else {
    w.byte(0); w.byte(0); w.byte(0);
  }
  if (frames.length > 1 && opts.loop !== false) {
    w.byte(0x21); w.byte(0xff); w.byte(11); w.str('NETSCAPE2.0'); w.byte(3); w.byte(1); w.word(0); w.byte(0);
  }
  for (const f of frames) {
    const img = new ImageData(new Uint8ClampedArray(f.imageData.data), width, height);
    let pal;
    if (global) pal = [...global, '#000000'];
    else { pal = [...medianCut(img, 255), '#000000']; reduceToPalette(img, pal.slice(0, -1), opts.dither || 'none', 0.8); }
    const tIndex = pal.length - 1;
    const map = new Map(pal.slice(0, -1).map((c, i) => [parseInt(c.slice(1), 16), i]));
    const d = img.data;
    const idx = new Uint8Array(width * height);
    let hasT = false;
    for (let i = 0; i < width * height; i++) {
      if (d[i * 4 + 3] < 128) { idx[i] = tIndex; hasT = true; continue; }
      const key = (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2];
      let k = map.get(key);
      if (k === undefined) {
        // nearest
        let best = 0, bd = Infinity;
        for (let j = 0; j < pal.length - 1; j++) { const c = hexToRgb(pal[j]); const dd = (c[0] - d[i * 4]) ** 2 + (c[1] - d[i * 4 + 1]) ** 2 + (c[2] - d[i * 4 + 2]) ** 2; if (dd < bd) { bd = dd; best = j; } }
        map.set(key, best); k = best;
      }
      idx[i] = k;
    }
    const delay = Math.max(2, Math.round((f.delay || 100) / 10));
    w.byte(0x21); w.byte(0xf9); w.byte(4);
    w.byte(((frames.length > 1 ? 2 : 0) << 2) | (hasT || frames.length > 1 ? 1 : 0));
    w.word(delay); w.byte(tIndex); w.byte(0);
    w.byte(0x2c); w.word(0); w.word(0); w.word(width); w.word(height);
    const bitsN = palSize(pal.length);
    if (global) w.byte(0);
    else { w.byte(0x80 | (bitsN - 1)); writePalette(pal, bitsN); }
    lzwEncode(w, idx, Math.max(2, bitsN));
  }
  w.byte(0x3b);
  return w.result();
}

/** decode -> {width, height, frames:[{imageData, delay}]} */
export function decodeGIF(bytes) {
  let p = 0;
  const u8 = () => bytes[p++];
  const u16 = () => { const v = bytes[p] | (bytes[p + 1] << 8); p += 2; return v; };
  const sig = String.fromCharCode(...bytes.subarray(0, 6));
  if (!sig.startsWith('GIF')) throw new Error('gif');
  p = 6;
  const W = u16(), H = u16();
  const flags = u8(); u8(); u8();
  let gct = null;
  const readCT = (n) => { const t = []; for (let i = 0; i < n; i++) t.push([u8(), u8(), u8()]); return t; };
  if (flags & 0x80) gct = readCT(1 << ((flags & 7) + 1));
  const canvasPx = new Uint8ClampedArray(W * H * 4);
  const frames = [];
  let gce = { disposal: 0, delay: 100, trans: -1 };
  for (;;) {
    const b = u8();
    if (b === undefined || b === 0x3b) break;
    if (b === 0x21) {
      const label = u8();
      if (label === 0xf9) {
        u8(); const f = u8(); const delay = u16(); const ti = u8(); u8();
        gce = { disposal: (f >> 2) & 7, delay: (delay || 10) * 10, trans: f & 1 ? ti : -1 };
      } else { for (let s = u8(); s; s = u8()) p += s; }
    } else if (b === 0x2c) {
      const fx = u16(), fy = u16(), fw = u16(), fh = u16();
      const f = u8();
      let ct = gct;
      if (f & 0x80) ct = readCT(1 << ((f & 7) + 1));
      const interlaced = !!(f & 0x40);
      const minCode = u8();
      const chunks = [];
      for (let s = u8(); s; s = u8()) { chunks.push(bytes.subarray(p, p + s)); p += s; }
      const data = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
      let o = 0; for (const c of chunks) { data.set(c, o); o += c.length; }
      const idx = lzwDecode(data, minCode, fw * fh);
      const before = gce.disposal === 3 ? new Uint8ClampedArray(canvasPx) : null;
      const rows = [];
      if (interlaced) { for (const [st, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = st; y < fh; y += step) rows.push(y); }
      else for (let y = 0; y < fh; y++) rows.push(y);
      for (let r = 0; r < fh; r++) {
        const y = rows[r] + fy;
        if (y >= H) continue;
        for (let x = 0; x < fw; x++) {
          const k = idx[r * fw + x];
          if (k === gce.trans || !ct || !ct[k]) continue;
          const X = x + fx; if (X >= W) continue;
          const i = (y * W + X) * 4;
          canvasPx[i] = ct[k][0]; canvasPx[i + 1] = ct[k][1]; canvasPx[i + 2] = ct[k][2]; canvasPx[i + 3] = 255;
        }
      }
      frames.push({ imageData: new ImageData(new Uint8ClampedArray(canvasPx), W, H), delay: gce.delay });
      if (gce.disposal === 2) { for (let y = fy; y < Math.min(H, fy + fh); y++) for (let x = fx; x < Math.min(W, fx + fw); x++) { const i = (y * W + x) * 4; canvasPx[i + 3] = 0; } }
      else if (gce.disposal === 3 && before) canvasPx.set(before);
      gce = { disposal: 0, delay: 100, trans: -1 };
    } else break;
  }
  return { width: W, height: H, frames };
}

function lzwDecode(data, minCode, n) {
  const out = new Uint8Array(n);
  const clear = 1 << minCode, eoi = clear + 1;
  let codeSize = minCode + 1;
  const prefix = new Int16Array(4096), suffix = new Uint8Array(4096), lens = new Uint16Array(4096);
  for (let i = 0; i < clear; i++) { suffix[i] = i; lens[i] = 1; prefix[i] = -1; }
  let next = eoi + 1, prev = -1, op = 0;
  let bitPos = 0;
  const total = data.length * 8;
  const stack = new Uint8Array(4097);
  while (bitPos + codeSize <= total && op < n) {
    let code = 0;
    for (let i = 0; i < codeSize; i++) { code |= ((data[(bitPos + i) >> 3] >> ((bitPos + i) & 7)) & 1) << i; }
    bitPos += codeSize;
    if (code === clear) { codeSize = minCode + 1; next = eoi + 1; prev = -1; continue; }
    if (code === eoi) break;
    let c = code, first;
    if (code >= next) { c = prev; }
    if (prev === -1 && code < clear) { out[op++] = code; prev = code; continue; }
    // walk
    let sp = 0, cc = c;
    while (cc >= 0 && sp < 4097) { stack[sp++] = suffix[cc]; cc = prefix[cc]; }
    first = stack[sp - 1];
    for (let i = sp - 1; i >= 0 && op < n; i--) out[op++] = stack[i];
    if (code >= next && op < n) out[op++] = first;
    if (prev >= 0 && next < 4096) {
      prefix[next] = prev; suffix[next] = first; lens[next] = lens[prev] + 1; next++;
      if (next >= (1 << codeSize) && codeSize < 12) codeSize++;
    }
    prev = code;
  }
  return out;
}
