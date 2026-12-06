// SlaxxPAINT – photo adjustments and filters (pure ImageData functions + parameter specs)
import { clamp, rgbToHsl, hslToRgb, luma } from './util.js';
import { gaussianBlur } from './pixels.js';

const R = (k, min, max, def, step = 1, extra = {}) => ({ k, type: 'range', min, max, def, step, label: 'f.' + k, ...extra });

function lutApply(img, lr, lg = lr, lb = lr) {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) { d[i] = lr[d[i]]; d[i + 1] = lg[d[i + 1]]; d[i + 2] = lb[d[i + 2]]; }
  return img;
}
function lut(fn) { const l = new Uint8ClampedArray(256); for (let i = 0; i < 256; i++) l[i] = fn(i); return l; }

export function histogram(img) {
  const h = { r: new Uint32Array(256), g: new Uint32Array(256), b: new Uint32Array(256), l: new Uint32Array(256) };
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    h.r[d[i]]++; h.g[d[i + 1]]++; h.b[d[i + 2]]++; h.l[Math.round(luma(d[i], d[i + 1], d[i + 2]))]++;
  }
  return h;
}
function percentile(hist, p) {
  let total = 0; for (const v of hist) total += v;
  if (!total) return [0, 255];
  let acc = 0, lo = 0, hi = 255;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= total * p) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= total * p) { hi = i; break; } }
  return [lo, Math.max(lo + 1, hi)];
}

// monotone cubic spline through points (x sorted) -> 256 LUT
export function curveLUT(points) {
  const p = [...points].sort((a, b) => a[0] - b[0]);
  const n = p.length;
  if (n < 2) return lut((i) => i);
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  const dx = [], m = [], dy = [];
  for (let i = 0; i < n - 1; i++) { dx.push(xs[i + 1] - xs[i] || 1e-6); dy.push(ys[i + 1] - ys[i]); m.push(dy[i] / dx[i]); }
  const c1 = [m[0]];
  for (let i = 0; i < m.length - 1; i++) {
    if (m[i] * m[i + 1] <= 0) c1.push(0);
    else { const common = dx[i] + dx[i + 1]; c1.push((3 * common) / ((common + dx[i + 1]) / m[i] + (common + dx[i]) / m[i + 1])); }
  }
  c1.push(m[m.length - 1]);
  const c2 = [], c3 = [];
  for (let i = 0; i < c1.length - 1; i++) {
    const inv = 1 / dx[i], common = c1[i] + c1[i + 1] - 2 * m[i];
    c2.push((m[i] - c1[i] - common) * inv); c3.push(common * inv * inv);
  }
  return lut((x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0; while (i < n - 2 && x > xs[i + 1]) i++;
    const d = x - xs[i];
    return ys[i] + c1[i] * d + c2[i] * d * d + c3[i] * d * d * d;
  });
}

export const ADJUSTMENTS = [
  {
    id: 'brightnessContrast', key: 'Ctrl+B', params: [R('brightness', -100, 100, 0), R('contrast', -100, 100, 0)],
    apply(img, p) {
      const c = p.contrast * 2.55, f = (259 * (c + 255)) / (255 * (259 - c));
      const b = p.brightness * 1.5;
      return lutApply(img, lut((v) => f * (v + b - 128) + 128));
    },
  },
  {
    id: 'levels', key: 'Ctrl+L', params: [
      { k: 'channel', type: 'select', label: 'f.channel', def: 'rgb', options: [['rgb', 'ch.rgb'], ['r', 'ch.r'], ['g', 'ch.g'], ['b', 'ch.b']] },
      { k: 'hist', type: 'histogram' },
      R('inBlack', 0, 253, 0), R('gamma', 0.1, 5, 1, 0.01), R('inWhite', 2, 255, 255), R('outBlack', 0, 255, 0), R('outWhite', 0, 255, 255),
      { k: 'auto', type: 'action', label: 'f.auto', run: (p, img) => { const h = histogram(img); const [lo, hi] = percentile(h.l, 0.005); return { inBlack: lo, inWhite: hi, gamma: 1 }; } },
    ],
    apply(img, p) {
      const l = lut((v) => {
        let x = clamp((v - p.inBlack) / Math.max(1, p.inWhite - p.inBlack), 0, 1);
        x = Math.pow(x, 1 / p.gamma);
        return p.outBlack + x * (p.outWhite - p.outBlack);
      });
      const id = lut((v) => v);
      if (p.channel === 'r') return lutApply(img, l, id, id);
      if (p.channel === 'g') return lutApply(img, id, l, id);
      if (p.channel === 'b') return lutApply(img, id, id, l);
      return lutApply(img, l);
    },
  },
  {
    id: 'curves', key: 'Ctrl+M', params: [{ k: 'curves', type: 'curve', def: { rgb: [[0, 0], [255, 255]], r: [[0, 0], [255, 255]], g: [[0, 0], [255, 255]], b: [[0, 0], [255, 255]] } }],
    apply(img, p) {
      const c = p.curves;
      const m = curveLUT(c.rgb), r = curveLUT(c.r), g = curveLUT(c.g), b = curveLUT(c.b);
      return lutApply(img, lut((v) => m[r[v]]), lut((v) => m[g[v]]), lut((v) => m[b[v]]));
    },
  },
  {
    id: 'hueSat', key: 'Ctrl+U', params: [R('hue', -180, 180, 0), R('saturation', -100, 100, 0), R('lightness', -100, 100, 0), { k: 'colorize', type: 'check', label: 'f.colorize', def: false }],
    apply(img, p) {
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        let [h, s, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
        if (p.colorize) { h = (p.hue + 360) % 360; s = clamp(0.25 + p.saturation / 100 * 0.75, 0, 1); }
        else { h += p.hue; s = clamp(p.saturation > 0 ? s + (1 - s) * (p.saturation / 100) * s * 1.6 : s * (1 + p.saturation / 100), 0, 1); }
        if (p.lightness > 0) l = l + (1 - l) * (p.lightness / 100); else l = l * (1 + p.lightness / 100);
        const [r, g, b] = hslToRgb(h, s, l);
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
      }
      return img;
    },
  },
  {
    id: 'colorBalance', params: [
      { k: 'tone', type: 'select', label: 'f.tone', def: 'midtones', options: [['shadows', 'range.shadows'], ['midtones', 'range.midtones'], ['highlights', 'range.highlights']] },
      R('cr', -100, 100, 0), R('mg', -100, 100, 0), R('yb', -100, 100, 0), { k: 'preserve', type: 'check', label: 'f.preserve', def: true },
    ],
    apply(img, p) {
      const d = img.data;
      const w = (l) => (p.tone === 'shadows' ? clamp(1 - l / 128, 0, 1) : p.tone === 'highlights' ? clamp((l - 128) / 128, 0, 1) : 1 - Math.abs(l - 128) / 128);
      for (let i = 0; i < d.length; i += 4) {
        const l = luma(d[i], d[i + 1], d[i + 2]);
        const k = w(l) * 0.6;
        let r = d[i] + p.cr * k, g = d[i + 1] + p.mg * k, b = d[i + 2] + p.yb * k;
        if (p.preserve) { const l2 = luma(r, g, b); const dl = l - l2; r += dl; g += dl; b += dl; }
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
      }
      return img;
    },
  },
  {
    id: 'exposure', params: [R('exposure', -5, 5, 0, 0.05), R('offset', -0.5, 0.5, 0, 0.005), R('gammaCorr', 0.1, 3, 1, 0.01)],
    apply(img, p) {
      const k = Math.pow(2, p.exposure);
      return lutApply(img, lut((v) => {
        let x = (v / 255) * k + p.offset;
        x = Math.pow(clamp(x, 0, 1), 1 / p.gammaCorr);
        return x * 255;
      }));
    },
  },
  {
    id: 'whiteBalance', params: [R('temperature', -100, 100, 0), R('tint', -100, 100, 0),
      { k: 'auto', type: 'action', label: 'f.auto', run: (p, img) => {
        const d = img.data; let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 16) { if (d[i + 3] < 8) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
        if (!n) return {};
        r /= n; g /= n; b /= n;
        return { temperature: clamp(Math.round(((b - r) / 255) * 220), -100, 100), tint: clamp(Math.round(((g - (r + b) / 2) / 255) * 220), -100, 100) };
      } }],
    apply(img, p) {
      const t = p.temperature / 100, ti = p.tint / 100;
      const rk = 1 + t * 0.35, bk = 1 - t * 0.35, gk = 1 - ti * 0.3;
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) { d[i] *= rk; d[i + 1] *= gk; d[i + 2] *= bk; }
      return img;
    },
  },
  {
    id: 'vibrance', params: [R('vibranceAmt', -100, 100, 30), R('saturation', -100, 100, 0)],
    apply(img, p) {
      const d = img.data, v = p.vibranceAmt / 100, s = p.saturation / 100;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const mx = Math.max(r, g, b), avg = (r + g + b) / 3;
        const amt = ((Math.abs(mx - avg) * 2) / 255) * -v + v + s;
        const l = luma(r, g, b);
        d[i] = r + (r - l) * amt; d[i + 1] = g + (g - l) * amt; d[i + 2] = b + (b - l) * amt;
      }
      return img;
    },
  },
  {
    id: 'blackWhite', params: [R('red', -100, 200, 40), R('green', -100, 200, 40), R('blue', -100, 200, 20), R('tintAmt', 0, 100, 0), { k: 'tintColor', type: 'color', label: 'f.tintColor', def: '#c8a27a' }],
    apply(img, p) {
      const d = img.data;
      const sum = (p.red + p.green + p.blue) / 100 || 1;
      const tc = [parseInt(p.tintColor.slice(1, 3), 16), parseInt(p.tintColor.slice(3, 5), 16), parseInt(p.tintColor.slice(5, 7), 16)];
      const ta = p.tintAmt / 100;
      for (let i = 0; i < d.length; i += 4) {
        const v = (d[i] * p.red + d[i + 1] * p.green + d[i + 2] * p.blue) / 100 / sum;
        d[i] = v + (v * tc[0] / 255 - v) * ta; d[i + 1] = v + (v * tc[1] / 255 - v) * ta; d[i + 2] = v + (v * tc[2] / 255 - v) * ta;
      }
      return img;
    },
  },
  {
    id: 'sepia', params: [R('amount', 0, 100, 100)],
    apply(img, p) {
      const d = img.data, a = p.amount / 100;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        d[i] = r + (Math.min(255, r * 0.393 + g * 0.769 + b * 0.189) - r) * a;
        d[i + 1] = g + (Math.min(255, r * 0.349 + g * 0.686 + b * 0.168) - g) * a;
        d[i + 2] = b + (Math.min(255, r * 0.272 + g * 0.534 + b * 0.131) - b) * a;
      }
      return img;
    },
  },
  { id: 'posterize', params: [R('levels', 2, 32, 6)], apply(img, p) { const n = p.levels - 1; return lutApply(img, lut((v) => Math.round((v / 255) * n) / n * 255)); } },
  {
    id: 'threshold', params: [R('level', 0, 255, 128)],
    apply(img, p) { const d = img.data; for (let i = 0; i < d.length; i += 4) { const v = luma(d[i], d[i + 1], d[i + 2]) >= p.level ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; } return img; },
  },
];

// instant (no dialog)
export const INSTANT = {
  invert(img) { const d = img.data; for (let i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } return img; },
  desaturate(img) { const d = img.data; for (let i = 0; i < d.length; i += 4) { const v = luma(d[i], d[i + 1], d[i + 2]); d[i] = d[i + 1] = d[i + 2] = v; } return img; },
  autoContrast(img) {
    const h = histogram(img); const [lo, hi] = percentile(h.l, 0.005);
    return lutApply(img, lut((v) => ((v - lo) / (hi - lo)) * 255));
  },
  autoColor(img) {
    const h = histogram(img);
    const ls = ['r', 'g', 'b'].map((c) => { const [lo, hi] = percentile(h[c], 0.005); return lut((v) => ((v - lo) / (hi - lo)) * 255); });
    return lutApply(img, ls[0], ls[1], ls[2]);
  },
  autoWhiteBalance(img) {
    const d = img.data; let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 8) continue; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    if (!n) return img;
    r /= n; g /= n; b /= n; const avg = (r + g + b) / 3;
    for (let i = 0; i < d.length; i += 4) { d[i] *= avg / (r || 1); d[i + 1] *= avg / (g || 1); d[i + 2] *= avg / (b || 1); }
    return img;
  },
  sharpen(img) { return unsharp(img, 1, 0.8, 0); },
  edges(img) { return sobel(img); },
};

function unsharp(img, radius, amount, threshold) {
  const bl = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
  gaussianBlur(bl, radius);
  const d = img.data, b = bl.data;
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) {
    const diff = d[i + c] - b[i + c];
    if (Math.abs(diff) >= threshold) d[i + c] = d[i + c] + diff * amount;
  }
  return img;
}
function sobel(img) {
  const { width: w, height: h, data: d } = img;
  const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = luma(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  const out = new Uint8ClampedArray(d.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const g = (xx, yy) => L[clamp(yy, 0, h - 1) * w + clamp(xx, 0, w - 1)];
    const gx = -g(x - 1, y - 1) - 2 * g(x - 1, y) - g(x - 1, y + 1) + g(x + 1, y - 1) + 2 * g(x + 1, y) + g(x + 1, y + 1);
    const gy = -g(x - 1, y - 1) - 2 * g(x, y - 1) - g(x + 1, y - 1) + g(x - 1, y + 1) + 2 * g(x, y + 1) + g(x + 1, y + 1);
    const v = Math.min(255, Math.hypot(gx, gy));
    const i = (y * w + x) * 4;
    out[i] = out[i + 1] = out[i + 2] = v; out[i + 3] = d[i + 3];
  }
  d.set(out);
  return img;
}

export const FILTERS = [
  { id: 'gaussianBlur', params: [R('radius', 0.5, 200, 4, 0.5)], apply(img, p) { return gaussianBlur(img, p.radius); } },
  {
    id: 'motionBlur', params: [R('angle', -180, 180, 0), R('distance', 1, 200, 20)],
    apply(img, p) {
      const { width: w, height: h, data: d } = img;
      const src = new Uint8ClampedArray(d);
      const a = (p.angle * Math.PI) / 180, n = Math.max(2, Math.round(p.distance));
      const dx = Math.cos(a), dy = Math.sin(a);
      const offs = []; for (let k = 0; k < n; k++) { const t = k / (n - 1) - 0.5; offs.push([Math.round(dx * t * p.distance), Math.round(dy * t * p.distance)]); }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let r = 0, g = 0, b = 0, al = 0;
        for (const [ox, oy] of offs) {
          const sx = clamp(x + ox, 0, w - 1), sy = clamp(y + oy, 0, h - 1), si = (sy * w + sx) * 4;
          const aa = src[si + 3]; r += src[si] * aa; g += src[si + 1] * aa; b += src[si + 2] * aa; al += aa;
        }
        const i = (y * w + x) * 4;
        if (al) { d[i] = r / al; d[i + 1] = g / al; d[i + 2] = b / al; }
        d[i + 3] = al / n;
      }
      return img;
    },
  },
  { id: 'unsharpMask', params: [R('amountPct', 1, 500, 100), R('radius', 0.5, 50, 2, 0.5), R('threshold', 0, 255, 0)], apply(img, p) { return unsharp(img, p.radius, p.amountPct / 100, p.threshold); } },
  {
    id: 'addNoise', params: [R('amount', 1, 100, 12), { k: 'mono', type: 'check', label: 'f.mono', def: true }],
    apply(img, p) {
      const d = img.data, a = p.amount * 1.6;
      const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * a;
      for (let i = 0; i < d.length; i += 4) {
        if (p.mono) { const n = g(); d[i] += n; d[i + 1] += n; d[i + 2] += n; }
        else { d[i] += g(); d[i + 1] += g(); d[i + 2] += g(); }
      }
      return img;
    },
  },
  {
    id: 'reduceNoise', params: [R('radius', 1, 4, 1), R('strengthPct', 0, 100, 70)],
    apply(img, p) {
      const { width: w, height: h, data: d } = img;
      const src = new Uint8ClampedArray(d), r = p.radius, k = p.strengthPct / 100;
      const buf = [[], [], []];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        buf[0].length = buf[1].length = buf[2].length = 0;
        for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) {
          const si = (clamp(y + yy, 0, h - 1) * w + clamp(x + xx, 0, w - 1)) * 4;
          buf[0].push(src[si]); buf[1].push(src[si + 1]); buf[2].push(src[si + 2]);
        }
        const i = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) { const arr = buf[c].sort((a, b) => a - b); const med = arr[arr.length >> 1]; d[i + c] = src[i + c] + (med - src[i + c]) * k; }
      }
      return img;
    },
  },
  {
    id: 'vignette', params: [R('amountV', -100, 100, 50), R('size', 0, 100, 50), R('softness', 1, 100, 60)],
    apply(img, p) {
      const { width: w, height: h, data: d } = img;
      const cx = w / 2, cy = h / 2;
      const inner = (p.size / 100) * 0.9, soft = (p.softness / 100) * 0.9 + 0.05;
      const amt = p.amountV / 100;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const r = Math.hypot((x - cx) / cx, (y - cy) / cy) / Math.SQRT2;
        let t = clamp((r - inner) / soft, 0, 1); t = t * t * (3 - 2 * t);
        const i = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) d[i + c] = amt >= 0 ? d[i + c] * (1 - t * amt) : d[i + c] + (255 - d[i + c]) * t * -amt;
      }
      return img;
    },
  },
  {
    id: 'pixelate', params: [R('block', 2, 200, 8)],
    apply(img, p) {
      const { width: w, height: h, data: d } = img, b = p.block;
      for (let by = 0; by < h; by += b) for (let bx = 0; bx < w; bx += b) {
        let r = 0, g = 0, bl = 0, a = 0, n = 0;
        const ye = Math.min(h, by + b), xe = Math.min(w, bx + b);
        for (let y = by; y < ye; y++) for (let x = bx; x < xe; x++) { const i = (y * w + x) * 4; const aa = d[i + 3]; r += d[i] * aa; g += d[i + 1] * aa; bl += d[i + 2] * aa; a += aa; n++; }
        const rr = a ? r / a : 0, gg = a ? g / a : 0, bb = a ? bl / a : 0, A = a / n;
        for (let y = by; y < ye; y++) for (let x = bx; x < xe; x++) { const i = (y * w + x) * 4; d[i] = rr; d[i + 1] = gg; d[i + 2] = bb; d[i + 3] = A; }
      }
      return img;
    },
  },
  {
    id: 'emboss', params: [R('angle', -180, 180, 135), R('height', 1, 10, 2), R('amountPct', 1, 300, 100), { k: 'gray', type: 'check', label: 'f.gray', def: true }],
    apply(img, p) {
      const { width: w, height: h, data: d } = img;
      const src = new Uint8ClampedArray(d);
      const a = (p.angle * Math.PI) / 180, ox = Math.round(Math.cos(a) * p.height), oy = Math.round(Math.sin(a) * p.height);
      const k = p.amountPct / 100;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const j1 = (clamp(y - oy, 0, h - 1) * w + clamp(x - ox, 0, w - 1)) * 4, j2 = (clamp(y + oy, 0, h - 1) * w + clamp(x + ox, 0, w - 1)) * 4;
        if (p.gray) { const v = 128 + (luma(src[j1], src[j1 + 1], src[j1 + 2]) - luma(src[j2], src[j2 + 1], src[j2 + 2])) * k; d[i] = d[i + 1] = d[i + 2] = v; }
        else for (let c = 0; c < 3; c++) d[i + c] = src[i + c] + (src[j1 + c] - src[j2 + c]) * k * 0.5;
      }
      return img;
    },
  },
  {
    id: 'oilPaint', params: [R('radius', 1, 8, 3)],
    apply(img, p) {
      // Kuwahara filter
      const { width: w, height: h, data: d } = img;
      const src = new Uint8ClampedArray(d), r = p.radius;
      const L = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) L[i] = luma(src[i * 4], src[i * 4 + 1], src[i * 4 + 2]);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let best = Infinity, out = [0, 0, 0];
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          let n = 0, m = 0, m2 = 0, cr = 0, cg = 0, cb = 0;
          for (let yy = 0; yy <= r; yy++) for (let xx = 0; xx <= r; xx++) {
            const px = clamp(x + xx * sx, 0, w - 1), py = clamp(y + yy * sy, 0, h - 1), q = py * w + px;
            const l = L[q]; m += l; m2 += l * l; n++;
            cr += src[q * 4]; cg += src[q * 4 + 1]; cb += src[q * 4 + 2];
          }
          const v = m2 / n - (m / n) ** 2;
          if (v < best) { best = v; out = [cr / n, cg / n, cb / n]; }
        }
        const i = (y * w + x) * 4;
        d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2];
      }
      return img;
    },
  },
  {
    id: 'glow', params: [R('radius', 1, 100, 12), R('amountPct', 0, 100, 50)],
    apply(img, p) {
      const bl = new ImageData(new Uint8ClampedArray(img.data), img.width, img.height);
      gaussianBlur(bl, p.radius);
      const d = img.data, b = bl.data, a = p.amountPct / 100;
      for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) { const s = 255 - ((255 - d[i + c]) * (255 - b[i + c])) / 255; d[i + c] = d[i + c] + (s - d[i + c]) * a; }
      return img;
    },
  },
];

export function findFilter(id) {
  return ADJUSTMENTS.find((f) => f.id === id) || FILTERS.find((f) => f.id === id);
}
export function defaults(f) {
  const p = {};
  for (const q of f.params) if ('def' in q) p[q.k] = typeof q.def === 'object' ? JSON.parse(JSON.stringify(q.def)) : q.def;
  return p;
}
