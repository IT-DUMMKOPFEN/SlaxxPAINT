// SlaxxPAINT – low level pixel helpers (blur, flood fill, sampling)
import { clamp } from './util.js';

export function getData(c, r) {
  r = r || { x: 0, y: 0, w: c.width, h: c.height };
  return c.getContext('2d', { willReadFrequently: true }).getImageData(r.x, r.y, r.w, r.h);
}
export function putData(c, data, x = 0, y = 0) {
  c.getContext('2d').putImageData(data, x, y);
}

function boxSizes(sigma, n) {
  const wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const mIdeal = (12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4);
  const m = Math.round(mIdeal);
  const sizes = [];
  for (let i = 0; i < n; i++) sizes.push(i < m ? wl : wu);
  return sizes;
}

/** Box blur of one Float32 channel (horizontal+vertical), r = radius */
function boxBlurCh(src, tmp, w, h, r) {
  r = Math.min(Math.round(r), (w - 1) >> 1, (h - 1) >> 1);
  if (r < 1) return;
  const iarr = 1 / (r + r + 1);
  // horizontal: src -> tmp
  for (let y = 0; y < h; y++) {
    let ti = y * w, li = ti, ri = ti + r;
    const fv = src[ti], lv = src[ti + w - 1];
    let val = (r + 1) * fv;
    for (let j = 0; j < r; j++) val += src[ti + Math.min(j, w - 1)];
    for (let j = 0; j <= r; j++) { val += src[Math.min(ri, y * w + w - 1)] - fv; tmp[ti++] = val * iarr; ri++; }
    for (let j = r + 1; j < w - r; j++) { val += src[ri++] - src[li++]; tmp[ti++] = val * iarr; }
    for (let j = Math.max(w - r, r + 1); j < w; j++) { val += lv - src[li++]; tmp[ti++] = val * iarr; }
  }
  // vertical: tmp -> src
  for (let x = 0; x < w; x++) {
    let ti = x, li = ti, ri = ti + r * w;
    const fv = tmp[ti], lv = tmp[ti + w * (h - 1)];
    let val = (r + 1) * fv;
    for (let j = 0; j < r; j++) val += tmp[ti + Math.min(j, h - 1) * w];
    for (let j = 0; j <= r; j++) { val += tmp[Math.min(ri, x + (h - 1) * w)] - fv; src[ti] = val * iarr; ri += w; ti += w; }
    for (let j = r + 1; j < h - r; j++) { val += tmp[ri] - tmp[li]; src[ti] = val * iarr; li += w; ri += w; ti += w; }
    for (let j = Math.max(h - r, r + 1); j < h; j++) { val += lv - tmp[li]; src[ti] = val * iarr; li += w; ti += w; }
  }
}

/** Gaussian blur (approx. by 3 box blurs) of an ImageData, premultiplied alpha. In place. */
export function gaussianBlur(img, radius, alphaOnly = false) {
  if (radius <= 0) return img;
  const { width: w, height: h, data } = img;
  const n = w * h;
  const sizes = boxSizes(radius / 2, 3);
  const tmp = new Float32Array(n);
  const A = new Float32Array(n);
  for (let i = 0; i < n; i++) A[i] = data[i * 4 + 3];
  if (alphaOnly) {
    for (const s of sizes) boxBlurCh(A, tmp, w, h, (s - 1) / 2);
    for (let i = 0; i < n; i++) data[i * 4 + 3] = A[i];
    return img;
  }
  const chans = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const a = data[i * 4 + 3] / 255;
    chans[0][i] = data[i * 4] * a; chans[1][i] = data[i * 4 + 1] * a; chans[2][i] = data[i * 4 + 2] * a;
  }
  for (const ch of [...chans, A]) for (const s of sizes) boxBlurCh(ch, tmp, w, h, (s - 1) / 2);
  for (let i = 0; i < n; i++) {
    const a = A[i];
    const k = a > 0.01 ? 255 / a : 0;
    data[i * 4] = chans[0][i] * k; data[i * 4 + 1] = chans[1][i] * k; data[i * 4 + 2] = chans[2][i] * k;
    data[i * 4 + 3] = a;
  }
  return img;
}

/**
 * Flood fill / magic wand region.
 * Returns Uint8Array mask (0/255) of size w*h
 */
export function regionMask(img, x, y, tolerance, contiguous = true) {
  const { width: w, height: h, data } = img;
  const mask = new Uint8Array(w * h);
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return mask;
  const i0 = (y * w + x) * 4;
  const r0 = data[i0], g0 = data[i0 + 1], b0 = data[i0 + 2], a0 = data[i0 + 3];
  const tol = tolerance * 2.55;
  const tol2 = tol * tol * 4;
  const match = (i) => {
    const a = data[i + 3];
    if (a0 === 0 && a === 0) return true;
    const dr = data[i] - r0, dg = data[i + 1] - g0, db = data[i + 2] - b0, da = a - a0;
    if (tol === 0) return dr === 0 && dg === 0 && db === 0 && da === 0;
    return dr * dr + dg * dg + db * db + da * da <= tol2;
  };
  if (!contiguous) {
    for (let p = 0, i = 0; p < w * h; p++, i += 4) if (match(i)) mask[p] = 255;
    return mask;
  }
  const stack = [x, y];
  while (stack.length) {
    const sy = stack.pop(), sx = stack.pop();
    let lx = sx;
    while (lx >= 0 && !mask[sy * w + lx] && match((sy * w + lx) * 4)) lx--;
    lx++;
    let rx = sx;
    while (rx < w && !mask[sy * w + rx] && match((sy * w + rx) * 4)) rx++;
    rx--;
    if (lx > rx) continue;
    for (let i = lx; i <= rx; i++) mask[sy * w + i] = 255;
    for (const ny of [sy - 1, sy + 1]) {
      if (ny < 0 || ny >= h) continue;
      let inRun = false;
      for (let i = lx; i <= rx; i++) {
        const p = ny * w + i;
        const ok = !mask[p] && match(p * 4);
        if (ok && !inRun) { stack.push(i, ny); inRun = true; } else if (!ok) inRun = false;
      }
    }
  }
  return mask;
}

/** Convert 0..255 mask array into a white canvas whose alpha = mask */
export function maskToCanvas(mask, w, h, cnv) {
  const img = new ImageData(w, h);
  const d = img.data;
  for (let i = 0; i < w * h; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = mask[i]; }
  const c = cnv || document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').putImageData(img, 0, 0);
  return c;
}

/** Average color in a circle */
export function averageColor(c, x, y, r) {
  const x0 = clamp(Math.floor(x - r), 0, c.width - 1), y0 = clamp(Math.floor(y - r), 0, c.height - 1);
  const x1 = clamp(Math.ceil(x + r), 1, c.width), y1 = clamp(Math.ceil(y + r), 1, c.height);
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return null;
  const d = getData(c, { x: x0, y: y0, w, h }).data;
  let R = 0, G = 0, B = 0, A = 0;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; R += d[i] * a; G += d[i + 1] * a; B += d[i + 2] * a; A += a; }
  if (!A) return { r: 0, g: 0, b: 0, a: 0 };
  return { r: R / A, g: G / A, b: B / A, a: A / (w * h * 255) };
}

/** Bounding box of non-transparent pixels, or null */
export function alphaBounds(img, threshold = 0) {
  const { width: w, height: h, data } = img;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[row + x * 4 + 3] > threshold) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
