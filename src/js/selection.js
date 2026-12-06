// SlaxxPAINT – selections (white canvas whose alpha = selection strength)
import { canvas, uid } from './util.js';
import { getData, gaussianBlur, regionMask, maskToCanvas, alphaBounds } from './pixels.js';
import { fnEntry } from './doc.js';
import { app } from './app.js';

function makeSel(c) {
  if (!c) return null;
  const img = getData(c);
  const bounds = alphaBounds(img, 0);
  if (!bounds) return null;
  return { canvas: c, bounds, path: outlinePath(img, bounds), version: uid() };
}

/** Set selection with undo */
export function setSelection(doc, c, label = 'h.sel') {
  const before = doc.sel;
  const after = makeSel(c);
  doc.sel = after;
  doc.history.push(fnEntry(label, () => { doc.sel = before; changed(); }, () => { doc.sel = after; changed(); }));
  changed();
  return after;
}
function changed() { app.emit('selection'); app.requestRender(); }

export function newMask(doc) { return canvas(doc.width, doc.height); }

/** Combine a new shape mask with the current selection */
export function combine(doc, shape, mode) {
  if (mode === 'replace' || !doc.sel) {
    if (mode === 'subtract' || mode === 'intersect') return doc.sel ? doc.sel.canvas : null;
    return shape;
  }
  const c = newMask(doc), x = c.getContext('2d');
  x.drawImage(doc.sel.canvas, 0, 0);
  x.globalCompositeOperation = mode === 'add' ? 'source-over' : mode === 'subtract' ? 'destination-out' : 'destination-in';
  x.drawImage(shape, 0, 0);
  return c;
}

/** Build selection from a drawing function (fills a path in white) */
export function selectShape(doc, draw, mode = 'replace', feather = 0, aa = true) {
  const c = newMask(doc), x = c.getContext('2d');
  x.fillStyle = '#fff';
  draw(x);
  if (!aa) threshold(c);
  if (feather > 0) featherCanvas(c, feather);
  setSelection(doc, combine(doc, c, mode));
}

export function threshold(c, t = 128) {
  const img = getData(c);
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= t ? 255 : 0;
  c.getContext('2d').putImageData(img, 0, 0);
}
export function featherCanvas(c, r) {
  const img = getData(c);
  gaussianBlur(img, r, true);
  c.getContext('2d').putImageData(img, 0, 0);
}

export function selectAll(doc) {
  const c = newMask(doc), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  setSelection(doc, c, 'h.selAll');
}
export function deselect(doc) { if (doc.sel) setSelection(doc, null, 'h.deselect'); }
export function invert(doc) {
  const c = newMask(doc), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  if (doc.sel) { x.globalCompositeOperation = 'destination-out'; x.drawImage(doc.sel.canvas, 0, 0); }
  setSelection(doc, c, 'h.selInvert');
}
export function feather(doc, r) {
  if (!doc.sel) return;
  const c = newMask(doc); c.getContext('2d').drawImage(doc.sel.canvas, 0, 0);
  featherCanvas(c, r);
  setSelection(doc, c, 'h.selFeather');
}

// van Herk / Gil-Werman 1D max filter
function maxFilter1D(src, dst, n, stride, offset, r) {
  const k = 2 * r + 1;
  const len = n + 2 * r;
  const f = new Uint8Array(len);
  for (let i = 0; i < n; i++) f[i + r] = src[offset + i * stride];
  const g = new Uint8Array(len), h = new Uint8Array(len);
  for (let i = 0; i < len; i++) g[i] = i % k === 0 ? f[i] : Math.max(g[i - 1], f[i]);
  for (let i = len - 1; i >= 0; i--) h[i] = (i % k === k - 1 || i === len - 1) ? f[i] : Math.max(h[i + 1], f[i]);
  for (let i = 0; i < n; i++) {
    const a = h[i], b = g[i + 2 * r];
    dst[offset + i * stride] = a > b ? a : b;
  }
}
function morph(doc, r, grow) {
  if (!doc.sel || r < 1) return;
  const w = doc.width, h = doc.height;
  const img = getData(doc.sel.canvas);
  const A = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) A[i] = grow ? img.data[i * 4 + 3] : 255 - img.data[i * 4 + 3];
  const B = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) maxFilter1D(A, B, w, 1, y * w, r);
  for (let x = 0; x < w; x++) maxFilter1D(B, A, h, w, x, r);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = grow ? A[i] : 255 - A[i];
  setSelection(doc, maskToCanvas(out, w, h), grow ? 'h.selGrow' : 'h.selShrink');
}
export const grow = (doc, r) => morph(doc, r, true);
export const shrink = (doc, r) => morph(doc, r, false);

export function border(doc, r) {
  if (!doc.sel) return;
  const w = doc.width, h = doc.height;
  const img = getData(doc.sel.canvas);
  const base = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) base[i] = img.data[i * 4 + 3];
  const dil = new Uint8Array(w * h), tmp = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) maxFilter1D(base, tmp, w, 1, y * w, r);
  for (let x = 0; x < w; x++) maxFilter1D(tmp, dil, h, w, x, r);
  const inv = base.map((v) => 255 - v), ero = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) maxFilter1D(inv, tmp, w, 1, y * w, r);
  for (let x = 0; x < w; x++) maxFilter1D(tmp, ero, h, w, x, r);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = Math.max(0, dil[i] - (255 - ero[i]));
  setSelection(doc, maskToCanvas(out, w, h), 'h.selBorder');
}

export function fromAlpha(doc, layer) {
  const cel = layer && layer.cel();
  if (!cel) return;
  const c = newMask(doc), x = c.getContext('2d');
  x.drawImage(cel, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  setSelection(doc, c, 'h.selAlpha');
}

/** magic wand / select color */
export function wand(doc, source, px, py, tolerance, contiguous, mode, aa = false, feather = 0) {
  const img = getData(source);
  const m = regionMask(img, px, py, tolerance, contiguous);
  const c = maskToCanvas(m, doc.width, doc.height);
  if (feather > 0) featherCanvas(c, feather);
  else if (aa) featherCanvas(c, 0.8);
  setSelection(doc, combine(doc, c, mode), 'h.selWand');
}

/** Rebuild outline after the selection canvas content was modified in place (quick mask) */
export function refresh(doc) {
  if (!doc.sel) return;
  const s = makeSel(doc.sel.canvas);
  if (!s) { doc.sel = null; } else Object.assign(doc.sel, s);
  changed();
}

/** Outline path along pixel edges of the thresholded mask */
export function outlinePath(img, b) {
  const { width: w, data } = img;
  const x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
  const bw = b.w, bh = b.h;
  const inside = new Uint8Array((bw + 2) * (bh + 2));
  const IW = bw + 2;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (data[(y * w + x) * 4 + 3] >= 128) inside[(y - y0 + 1) * IW + (x - x0 + 1)] = 1;
  }
  const p = new Path2D();
  // horizontal edges
  for (let y = 0; y <= bh; y++) {
    let start = -1;
    for (let x = 0; x <= bw; x++) {
      const edge = x < bw && inside[y * IW + x + 1] !== inside[(y + 1) * IW + x + 1];
      if (edge && start < 0) start = x;
      if (!edge && start >= 0) { p.moveTo(x0 + start, y0 + y); p.lineTo(x0 + x, y0 + y); start = -1; }
    }
  }
  // vertical edges
  for (let x = 0; x <= bw; x++) {
    let start = -1;
    for (let y = 0; y <= bh; y++) {
      const edge = y < bh && inside[(y + 1) * IW + x] !== inside[(y + 1) * IW + x + 1];
      if (edge && start < 0) start = y;
      if (!edge && start >= 0) { p.moveTo(x0 + x, y0 + start); p.lineTo(x0 + x, y0 + y); start = -1; }
    }
  }
  return p;
}

/**
 * After changing `target` in rect r, keep the change only inside the selection:
 * result = old*(1-m) + new*m  (exact with 'lighter' on premultiplied colors)
 */
export function limitToSelection(doc, target, oldCanvas, r, oldOffset = { x: r.x, y: r.y }) {
  if (!doc.sel || !r) return;
  const nw = canvas(r.w, r.h), nx = nw.getContext('2d');
  nx.drawImage(target, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  nx.globalCompositeOperation = 'destination-in';
  nx.drawImage(doc.sel.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  const ol = canvas(r.w, r.h), ox = ol.getContext('2d');
  ox.drawImage(oldCanvas, oldOffset.x, oldOffset.y, r.w, r.h, 0, 0, r.w, r.h);
  ox.globalCompositeOperation = 'destination-out';
  ox.drawImage(doc.sel.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  const t = target.getContext('2d');
  t.save();
  t.clearRect(r.x, r.y, r.w, r.h);
  t.drawImage(ol, r.x, r.y);
  t.globalCompositeOperation = 'lighter';
  t.drawImage(nw, r.x, r.y);
  t.restore();
}
