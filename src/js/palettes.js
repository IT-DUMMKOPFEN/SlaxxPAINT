// SlaxxPAINT – palettes, palette file formats, color reduction with dithering
import { hexToRgb, rgbToHex, hsvToRgb, clamp } from './util.js';

const split = (s) => s.trim().split(/\s+/).map((h) => '#' + h.toLowerCase());

export const PALETTES = {
  slaxx: split(`000000 1b2a44 3b4a66 6a82aa 9db2d6 cdd9ea ffffff 060e1c 12254a 1f63c9 3b8cff 7fc4ff
    5a1a2a a8283c ff5d6c ffa3a8 7a3a10 c96a1f ffb547 ffe08a 1f5a2a 2e9a4a 3ad29f a8f0c8
    3a1f6a 6a3ac9 b46bff e0c8ff 6a5a4a a8927a e8d8c0 2a2a2a`),
  c64: split('000000 ffffff 68372b 70a4b2 6f3d86 588d43 352879 b8c76f 6f4f25 433900 9a6759 444444 6c6c6c 9ad284 6c5eb5 959595'),
  nes: split(`7c7c7c 0000fc 0000bc 4428bc 940084 a80020 a81000 881400 503000 007800 006800 005800 004058 000000
    bcbcbc 0078f8 0058f8 6844fc d800cc e40058 f83800 e45c10 ac7c00 00b800 00a800 00a844 008888
    f8f8f8 3cbcfc 6888fc 9878f8 f878f8 f85898 f87858 fca044 f8b800 b8f818 58d854 58f898 00e8d8 787878
    fcfcfc a4e4fc b8b8f8 d8b8f8 f8b8f8 f8a4c0 f0d0b0 fce0a8 f8d878 d8f878 b8f8b8 b8f8d8 00fcfc f8d8f8`),
  gameboy: split('0f380f 306230 8bac0f 9bbc0f'),
  pico8: split('000000 1d2b53 7e2553 008751 ab5236 5f574f c2c3c7 fff1e8 ff004d ffa300 ffec27 00e436 29adff 83769c ff77a8 ffccaa'),
  cga: split('000000 0000aa 00aa00 00aaaa aa0000 aa00aa aa5500 aaaaaa 555555 5555ff 55ff55 55ffff ff5555 ff55ff ffff55 ffffff'),
  cga4: split('000000 55ffff ff55ff ffffff'),
  zx: split('000000 0000d7 d70000 d700d7 00d700 00d7d7 d7d700 d7d7d7 0000ff ff0000 ff00ff 00ff00 00ffff ffff00 ffffff'),
  sweetie16: split('1a1c2c 5d275d b13e53 ef7d57 ffcd75 a7f070 38b764 257179 29366f 3b5dc9 41a6f6 73eff7 f4f4f4 94b0c2 566c86 333c57'),
  gray16: Array.from({ length: 16 }, (_, i) => rgbToHex(i * 17, i * 17, i * 17)),
  web216: (() => { const o = []; for (let r = 0; r < 6; r++) for (let g = 0; g < 6; g++) for (let b = 0; b < 6; b++) o.push(rgbToHex(r * 51, g * 51, b * 51)); return o; })(),
  rainbow: Array.from({ length: 24 }, (_, i) => { const [r, g, b] = hsvToRgb(i * 15, 0.85, 0.95); return rgbToHex(r, g, b); }),
};
export const PALETTE_NAMES = {
  slaxx: 'SlaxxPAINT', c64: 'Commodore 64', nes: 'NES', gameboy: 'Game Boy', pico8: 'PICO-8', cga: 'CGA / EGA (16)',
  cga4: 'CGA 4', zx: 'ZX Spectrum', sweetie16: 'Sweetie 16', gray16: 'Graustufen / Grayscale 16', web216: 'Web 216', rainbow: 'Regenbogen / Rainbow',
};

// ---------------------------------------------------------------- files
export function parsePalette(text, ext) {
  const out = [];
  if (ext === 'gpl') {
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*(\d+)\s+(\d+)\s+(\d+)/.exec(line);
      if (m) out.push(rgbToHex(+m[1], +m[2], +m[3]));
    }
  } else if (ext === 'pal' && text.startsWith('JASC-PAL')) {
    const lines = text.split(/\r?\n/).slice(3);
    for (const l of lines) { const m = /^(\d+)\s+(\d+)\s+(\d+)/.exec(l.trim()); if (m) out.push(rgbToHex(+m[1], +m[2], +m[3])); }
  } else {
    for (const m of text.matchAll(/#?\b([0-9a-fA-F]{6})\b/g)) out.push('#' + m[1].toLowerCase());
  }
  return out;
}
export function paletteToGpl(name, colors) {
  return `GIMP Palette\nName: ${name}\nColumns: 8\n#\n` + colors.map((c) => { const [r, g, b] = hexToRgb(c); return `${String(r).padStart(3)} ${String(g).padStart(3)} ${String(b).padStart(3)}\t${c}`; }).join('\n') + '\n';
}
export function paletteToHex(colors) { return colors.map((c) => c.replace('#', '')).join('\n') + '\n'; }
export function paletteToJasc(colors) { return `JASC-PAL\n0100\n${colors.length}\n` + colors.map((c) => hexToRgb(c).join(' ')).join('\n') + '\n'; }

// ---------------------------------------------------------------- quantization
/** median cut: returns array of hex colors */
export function medianCut(img, n) {
  const d = img.data;
  const px = [];
  const step = Math.max(1, Math.floor(d.length / 4 / 200000));
  for (let i = 0; i < d.length; i += 4 * step) if (d[i + 3] > 127) px.push([d[i], d[i + 1], d[i + 2]]);
  if (!px.length) return ['#000000'];
  let boxes = [px];
  while (boxes.length < n) {
    let bi = -1, bestRange = -1, bestCh = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let c = 0; c < 3; c++) {
        let mn = 255, mx = 0; for (const p of b) { if (p[c] < mn) mn = p[c]; if (p[c] > mx) mx = p[c]; }
        const r = (mx - mn) * Math.sqrt(b.length);
        if (r > bestRange) { bestRange = r; bi = i; bestCh = c; }
      }
    });
    if (bi < 0) break;
    const b = boxes[bi].sort((p, q) => p[bestCh] - q[bestCh]);
    const mid = b.length >> 1;
    boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
  }
  return boxes.map((b) => { let r = 0, g = 0, bl = 0; for (const p of b) { r += p[0]; g += p[1]; bl += p[2]; } return rgbToHex(r / b.length, g / b.length, bl / b.length); });
}

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const BAYER8 = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];

/** reduce image to palette (array of hex). dither: none|fs|bayer4|bayer8. alpha: keep|binary */
export function reduceToPalette(img, palette, dither = 'none', strength = 1, alphaMode = 'binary') {
  const pal = palette.map(hexToRgb);
  const cache = new Map();
  const nearest = (r, g, b) => {
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    let best = 0, bd = Infinity;
    for (let i = 0; i < pal.length; i++) {
      const p = pal[i];
      const rm = (r + p[0]) / 2;
      const dr = r - p[0], dg = g - p[1], db = b - p[2];
      const dd = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
      if (dd < bd) { bd = dd; best = i; }
    }
    cache.set(key, best);
    return best;
  };
  const { width: w, height: h, data: d } = img;
  if (dither === 'fs') {
    const buf = new Float32Array(w * h * 3);
    for (let i = 0; i < w * h; i++) { buf[i * 3] = d[i * 4]; buf[i * 3 + 1] = d[i * 4 + 1]; buf[i * 3 + 2] = d[i * 4 + 2]; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i * 4 + 3] < 128 && alphaMode === 'binary') continue;
      const r = clamp(buf[i * 3], 0, 255), g = clamp(buf[i * 3 + 1], 0, 255), b = clamp(buf[i * 3 + 2], 0, 255);
      const p = pal[nearest(r | 0, g | 0, b | 0)];
      const er = (r - p[0]) * strength, eg = (g - p[1]) * strength, eb = (b - p[2]) * strength;
      d[i * 4] = p[0]; d[i * 4 + 1] = p[1]; d[i * 4 + 2] = p[2];
      const spread = (xx, yy, f) => { if (xx < 0 || xx >= w || yy >= h) return; const j = (yy * w + xx) * 3; buf[j] += er * f; buf[j + 1] += eg * f; buf[j + 2] += eb * f; };
      spread(x + 1, y, 7 / 16); spread(x - 1, y + 1, 3 / 16); spread(x, y + 1, 5 / 16); spread(x + 1, y + 1, 1 / 16);
    }
  } else {
    const mat = dither === 'bayer4' ? BAYER4 : dither === 'bayer8' ? BAYER8 : null;
    const size = dither === 'bayer4' ? 4 : 8, levels = size * size;
    const spread = 64 * strength;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 128 && alphaMode === 'binary') continue;
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (mat) { const t = (mat[(y % size) * size + (x % size)] / levels - 0.5) * spread; r = clamp(r + t, 0, 255); g = clamp(g + t, 0, 255); b = clamp(b + t, 0, 255); }
      const p = pal[nearest(r | 0, g | 0, b | 0)];
      d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2];
    }
  }
  if (alphaMode === 'binary') for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 128 ? 255 : 0;
  return img;
}

/** collect distinct colors of an image (max limit) */
export function uniqueColors(img, limit = 256) {
  const set = new Set();
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    if (set.size > limit) return null;
  }
  return [...set].map((n) => '#' + n.toString(16).padStart(6, '0'));
}
