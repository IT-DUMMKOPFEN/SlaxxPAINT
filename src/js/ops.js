// SlaxxPAINT – document, layer and frame operations (all undoable)
import { app } from './app.js';
import { canvas, clamp, rectClip } from './util.js';
import { Layer, fnEntry, snapRegion, restoreRegion } from './doc.js';
import { getData, putData, alphaBounds } from './pixels.js';
import { t } from './i18n.js';
import { toast } from './ui/toast.js';
import { setSelection } from './selection.js';
import { outlinePath } from './selection.js';

// ------------------------------------------------------------ whole document state
function docState(doc) {
  const layers = new Map();
  for (const l of doc.allLayers()) layers.set(l, { cels: [...l.cels], mask: l.mask });
  return { w: doc.width, h: doc.height, layers, sel: doc.sel, tree: treeState(doc) };
}
function treeState(doc) {
  const m = new Map();
  const walk = (g) => { m.set(g, [...g.children]); g.children.forEach((c) => c.isGroup && walk(c)); };
  walk(doc.root);
  return m;
}
function restoreTree(doc, tree) {
  for (const [g, ch] of tree) { g.children = [...ch]; ch.forEach((c) => (c.parent = g)); }
}
function restoreState(doc, st) {
  doc.width = st.w; doc.height = st.h;
  restoreTree(doc, st.tree);
  for (const [l, v] of st.layers) { l.cels = [...v.cels]; l.mask = v.mask; }
  doc.sel = st.sel;
  resizeComposite(doc);
}
function resizeComposite(doc) {
  if (doc.composite.width !== doc.width || doc.composite.height !== doc.height) {
    doc.composite = canvas(doc.width, doc.height);
    doc.compCtx = doc.composite.getContext('2d');
  }
  doc.invalidate();
  app.view && app.view.invalidateOnion();
}

/** run fn which may replace any canvases / size, recording a single undo step */
export function docOp(doc, label, fn) {
  app.commitPending();
  const before = docState(doc);
  const ok = fn();
  if (ok === false) return;
  const after = docState(doc);
  resizeComposite(doc);
  doc.history.push(fnEntry(label, () => { restoreState(doc, before); app.emit('doc-size'); app.emit('layers'); app.emit('selection'); },
    () => { restoreState(doc, after); app.emit('doc-size'); app.emit('layers'); app.emit('selection'); }));
  app.emit('doc-size'); app.emit('layers'); app.emit('selection');
  app.requestRender();
}

/** replace all cel/mask/selection canvases with transformed versions */
function remapAll(doc, nw, nh, draw) {
  for (const l of doc.allLayers()) {
    l.cels = l.cels.map((c) => {
      if (!c) return c;
      const n = canvas(nw, nh); draw(n.getContext('2d'), c, 'cel'); return n;
    });
    if (l.mask) { const n = canvas(nw, nh); const x = n.getContext('2d'); draw(x, l.mask, 'mask'); l.mask = n; }
  }
  if (doc.sel) {
    const n = canvas(nw, nh); draw(n.getContext('2d'), doc.sel.canvas, 'sel');
    const img = getData(n); const b = alphaBounds(img);
    doc.sel = b ? { canvas: n, bounds: b, path: outlinePath(img, b), version: Math.random() } : null;
  }
  doc.width = nw; doc.height = nh;
}

export function cropTo(doc, r) {
  r = rectClip(r, doc.width, doc.height);
  if (!r || (r.w === doc.width && r.h === doc.height && !r.x && !r.y)) return;
  docOp(doc, 'h.crop', () => remapAll(doc, r.w, r.h, (x, src) => x.drawImage(src, -r.x, -r.y)));
}

export function canvasSize(doc, w, h, ax, ay, fillMasks = true) {
  const ox = Math.round((w - doc.width) * ax), oy = Math.round((h - doc.height) * ay);
  docOp(doc, 'h.canvasSize', () => remapAll(doc, w, h, (x, src, kind) => {
    if (kind === 'mask' && fillMasks) { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.clearRect(ox, oy, src.width, src.height); }
    x.drawImage(src, ox, oy);
  }));
}

export function resizeImage(doc, w, h, method = 'smooth') {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  docOp(doc, 'h.resize', () => remapAll(doc, w, h, (x, src) => {
    if (method === 'nearest') { x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0, w, h); }
    else if (method === 'bicubic' || method === 'lanczos') putData(x.canvas, resample(getData(src), w, h, method));
    else { x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; stepDown(x, src, w, h); }
  }));
}
function stepDown(x, src, w, h) {
  // progressive halving for good quality downscaling
  let cur = src;
  while (cur.width / 2 > w && cur.height / 2 > h) {
    const n = canvas(Math.ceil(cur.width / 2), Math.ceil(cur.height / 2));
    const nx = n.getContext('2d'); nx.imageSmoothingQuality = 'high'; nx.drawImage(cur, 0, 0, n.width, n.height);
    cur = n;
  }
  x.drawImage(cur, 0, 0, w, h);
}

// separable resampling on premultiplied floats
function kernel(method) {
  if (method === 'bicubic') {
    const a = -0.5;
    return { r: 2, f: (x) => { x = Math.abs(x); if (x <= 1) return (a + 2) * x ** 3 - (a + 3) * x * x + 1; if (x < 2) return a * x ** 3 - 5 * a * x * x + 8 * a * x - 4 * a; return 0; } };
  }
  const sinc = (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
  return { r: 3, f: (x) => (Math.abs(x) < 3 ? sinc(x) * sinc(x / 3) : 0) };
}
function resample1D(src, sw, sh, dw, horizontal, k) {
  // src: Float32Array premultiplied RGBA (sw×sh); resample along x (horizontal) to dw
  const n = horizontal ? sw : sh, m = horizontal ? sh : sw;
  const out = new Float32Array((horizontal ? dw * sh : sw * dw) * 4);
  const scale = dw / n;
  const support = scale < 1 ? k.r / scale : k.r;
  const fscale = scale < 1 ? scale : 1;
  for (let i = 0; i < dw; i++) {
    const center = (i + 0.5) / scale - 0.5;
    const left = Math.ceil(center - support), right = Math.floor(center + support);
    const ws = [];
    let sum = 0;
    for (let j = left; j <= right; j++) { const w = k.f((j - center) * fscale); ws.push(w); sum += w; }
    for (let q = 0; q < ws.length; q++) ws[q] /= sum || 1;
    for (let o = 0; o < m; o++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let q = 0; q < ws.length; q++) {
        const j = clamp(left + q, 0, n - 1);
        const si = (horizontal ? o * sw + j : j * sw + o) * 4;
        const w = ws[q];
        r += src[si] * w; g += src[si + 1] * w; b += src[si + 2] * w; a += src[si + 3] * w;
      }
      const di = (horizontal ? o * dw + i : i * sw + o) * 4;
      out[di] = r; out[di + 1] = g; out[di + 2] = b; out[di + 3] = a;
    }
  }
  return out;
}
export function resample(img, dw, dh, method) {
  const { width: sw, height: sh, data } = img;
  const f = new Float32Array(sw * sh * 4);
  for (let i = 0; i < f.length; i += 4) { const a = data[i + 3] / 255; f[i] = data[i] * a; f[i + 1] = data[i + 1] * a; f[i + 2] = data[i + 2] * a; f[i + 3] = data[i + 3]; }
  const k = kernel(method);
  const h1 = resample1D(f, sw, sh, dw, true, k);
  const v1 = resample1D(h1, dw, sh, dh, false, k);
  const out = new ImageData(dw, dh);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = clamp(v1[i + 3], 0, 255), k2 = a > 0.5 ? 255 / a : 0;
    d[i] = v1[i] * k2; d[i + 1] = v1[i + 1] * k2; d[i + 2] = v1[i + 2] * k2; d[i + 3] = a;
  }
  return out;
}

export function rotateDoc(doc, deg) {
  const w = doc.width, h = doc.height;
  const swap = deg % 180 !== 0;
  const nw = swap ? h : w, nh = swap ? w : h;
  docOp(doc, 'h.rotate', () => remapAll(doc, nw, nh, (x, src) => {
    x.translate(nw / 2, nh / 2); x.rotate((deg * Math.PI) / 180); x.drawImage(src, -w / 2, -h / 2);
  }));
}
export function flipDoc(doc, horizontal) {
  const w = doc.width, h = doc.height;
  docOp(doc, horizontal ? 'h.flipH' : 'h.flipV', () => remapAll(doc, w, h, (x, src) => {
    if (horizontal) { x.translate(w, 0); x.scale(-1, 1); } else { x.translate(0, h); x.scale(1, -1); }
    x.drawImage(src, 0, 0);
  }));
}
export function rotateArbitrary(doc, deg, expand) {
  const w = doc.width, h = doc.height, a = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  let nw = w, nh = h;
  if (expand === 'expand') { nw = Math.ceil(w * c + h * s); nh = Math.ceil(w * s + h * c); }
  else if (expand === 'crop') {
    // largest axis aligned rectangle inside the rotated image
    const long = Math.max(w, h), short = Math.min(w, h);
    let cw, ch;
    if (short <= 2 * s * c * long || Math.abs(s - c) < 1e-10) {
      const x = 0.5 * short;
      [cw, ch] = w >= h ? [x / s, x / c] : [x / c, x / s];
    } else {
      const cos2 = c * c - s * s;
      cw = (w * c - h * s) / cos2; ch = (h * c - w * s) / cos2;
    }
    nw = Math.max(1, Math.floor(cw)); nh = Math.max(1, Math.floor(ch));
  }
  docOp(doc, 'h.rotate', () => remapAll(doc, nw, nh, (x, src) => {
    x.imageSmoothingQuality = 'high';
    x.translate(nw / 2, nh / 2); x.rotate(a); x.drawImage(src, -w / 2, -h / 2);
  }));
}
export function trim(doc) {
  doc.updateComposite();
  const full = doc.renderFrame(doc.frame);
  let b = null;
  for (let f = 0; f < doc.frames.length; f++) {
    const r = alphaBounds(getData(f === doc.frame ? full : doc.renderFrame(f)));
    if (r) b = b ? { x: Math.min(b.x, r.x), y: Math.min(b.y, r.y), w: Math.max(b.x + b.w, r.x + r.w) - Math.min(b.x, r.x), h: Math.max(b.y + b.h, r.y + r.h) - Math.min(b.y, r.y) } : r;
  }
  if (!b) { toast(t('msg.nothingToTrim')); return; }
  cropTo(doc, b);
}

// ------------------------------------------------------------ layers
function layerEntry(doc, label, mutate) {
  const before = docState(doc);
  const activeBefore = doc.active;
  mutate();
  const after = docState(doc);
  const activeAfter = doc.active;
  doc.history.push(fnEntry(label,
    () => { restoreState(doc, before); doc.active = activeBefore; app.emit('layers'); },
    () => { restoreState(doc, after); doc.active = activeAfter; app.emit('layers'); }));
  doc.invalidate();
  app.emit('layers');
  app.requestRender();
}

export function newLayer(doc, name, opts = {}) {
  app.commitPending();
  let layer;
  layerEntry(doc, 'h.newLayer', () => {
    layer = new Layer(doc, { name: name || nextName(doc, t('layer.name')), ...opts });
    doc.addLayer(layer);
    doc.editMask = false;
  });
  return layer;
}
/** new layer filled with an image (dropped file); placed top-left, or centered if smaller */
export function addImageLayer(doc, name, src) {
  app.commitPending();
  let layer;
  layerEntry(doc, 'h.newLayer', () => {
    layer = new Layer(doc, { name: name || nextName(doc, t('layer.name')) });
    const c = canvas(doc.width, doc.height);
    const x = src.width < doc.width ? Math.round((doc.width - src.width) / 2) : 0;
    const y = src.height < doc.height ? Math.round((doc.height - src.height) / 2) : 0;
    c.getContext('2d').drawImage(src, x, y);
    layer.cels[doc.frame] = c;
    doc.addLayer(layer);
    doc.editMask = false;
  });
  app.emit('layer-pixels', layer);
  return layer;
}
export function newGroup(doc) {
  app.commitPending();
  layerEntry(doc, 'h.newGroup', () => {
    const g = new Layer(doc, { type: 'group', name: nextName(doc, t('layer.group')) });
    const a = doc.active;
    doc.addLayer(g, a && a.isGroup ? a : a);
    if (a && a !== g) {
      // move the active layer into the new group
      a.parent.children.splice(a.parent.children.indexOf(a), 1);
      g.children.push(a); a.parent = g;
      doc.active = g;
    }
  });
}
export function nextName(doc, base) {
  const names = new Set(doc.allLayers().map((l) => l.name));
  let i = 1;
  while (names.has(`${base} ${i}`)) i++;
  return `${base} ${i}`;
}
function cloneLayer(doc, l) {
  const n = new Layer(doc, { type: l.type, name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, alphaLock: l.alphaLock, clip: l.clip });
  if (l.isGroup) l.children.forEach((c) => { const cc = cloneLayer(doc, c); cc.parent = n; n.children.push(cc); });
  else n.cels = l.cels.map((c) => (c ? copyCanvas(c) : c));
  if (l.mask) n.mask = copyCanvas(l.mask);
  n.maskEnabled = l.maskEnabled;
  return n;
}
function copyCanvas(c) { const n = canvas(c.width, c.height); n.getContext('2d').drawImage(c, 0, 0); return n; }

export function duplicateLayer(doc) {
  const l = doc.active; if (!l) return;
  app.commitPending();
  layerEntry(doc, 'h.duplicate', () => {
    const n = cloneLayer(doc, l);
    n.name = l.name + ' ' + t('layer.copySuffix');
    const p = l.parent; p.children.splice(p.children.indexOf(l) + 1, 0, n); n.parent = p;
    doc.active = n;
  });
}
export function deleteLayer(doc, l = doc.active) {
  if (!l) return;
  if (doc.allLayers().length <= 1) { toast(t('msg.lastLayer')); return; }
  app.commitPending();
  layerEntry(doc, 'h.deleteLayer', () => { doc.removeLayer(l); doc.editMask = false; });
}
export function moveLayerTo(doc, l, parent, idx) {
  layerEntry(doc, 'h.moveLayer', () => {
    const p = l.parent; const i = p.children.indexOf(l);
    p.children.splice(i, 1);
    if (p === parent && i < idx) idx--;
    doc.insertLayer(l, parent, idx);
  });
}
export function raiseLayer(doc, dir) {
  const l = doc.active; if (!l) return;
  const p = l.parent, i = p.children.indexOf(l), j = i + dir;
  if (j < 0 || j >= p.children.length) return;
  layerEntry(doc, 'h.moveLayer', () => { p.children.splice(i, 1); p.children.splice(j, 0, l); });
}

let lastProp = null;
/** change a layer property; slider drags are merged into one undo step */
export function setLayerProp(doc, l, key, value, merge = false) {
  const old = l[key];
  if (old === value) return;
  l[key] = value;
  const now = Date.now();
  if (merge && lastProp && lastProp.layer === l && lastProp.key === key && now - lastProp.time < 1500 && doc.history.stack[doc.history.pos - 1] === lastProp.entry) {
    lastProp.entry.newVal = value; lastProp.time = now;
  } else {
    const entry = fnEntry('h.layerProps', () => { l[key] = entry.oldVal; app.emit('layers'); }, () => { l[key] = entry.newVal; app.emit('layers'); });
    entry.oldVal = old; entry.newVal = value;
    doc.history.push(entry);
    lastProp = { layer: l, key, time: now, entry };
  }
  doc.invalidate();
  app.emit('layers');
  app.requestRender();
}

export function mergeDown(doc) {
  const l = doc.active;
  if (!l || l.isGroup) return;
  const p = l.parent, i = p.children.indexOf(l);
  const below = p.children[i - 1];
  if (!below || below.isGroup) { toast(t('msg.noLayerBelow')); return; }
  app.commitPending();
  layerEntry(doc, 'h.merge', () => {
    const frames = doc.frames.length;
    const newCels = [];
    for (let f = 0; f < frames; f++) {
      const c = canvas(doc.width, doc.height), x = c.getContext('2d');
      const b = below.cel(f), a = l.cel(f);
      if (b) {
        x.drawImage(b, 0, 0);
        if (below.mask && below.maskEnabled) { x.globalCompositeOperation = 'destination-in'; x.drawImage(below.mask, 0, 0); x.globalCompositeOperation = 'source-over'; }
      }
      if (a && l.visible) {
        let src = a;
        if ((l.mask && l.maskEnabled) || (l.clip && b)) {
          src = copyCanvas(a); const sx = src.getContext('2d');
          sx.globalCompositeOperation = 'destination-in';
          if (l.mask && l.maskEnabled) sx.drawImage(l.mask, 0, 0);
          if (l.clip && b) sx.drawImage(b, 0, 0);
        }
        x.globalAlpha = l.opacity; x.globalCompositeOperation = l.blend; x.drawImage(src, 0, 0);
      }
      newCels[f] = c;
    }
    below.cels = newCels;
    below.mask = null;
    p.children.splice(i, 1);
    doc.active = below;
    doc.editMask = false;
  });
}
export function flatten(doc) {
  app.commitPending();
  layerEntry(doc, 'h.flatten', () => {
    const l = new Layer(doc, { name: t('layer.background') });
    l.cels = doc.frames.map((_, f) => doc.renderFrame(f));
    doc.root.children = [l]; l.parent = doc.root;
    doc.active = l; doc.editMask = false;
  });
}
export function mergeVisible(doc) {
  app.commitPending();
  layerEntry(doc, 'h.mergeVisible', () => {
    const l = new Layer(doc, { name: t('layer.merged') });
    l.cels = doc.frames.map((_, f) => doc.renderFrame(f));
    const hidden = doc.root.children.filter((c) => !c.visible);
    doc.root.children = [...hidden, l];
    [...doc.root.children].forEach((c) => (c.parent = doc.root));
    doc.active = l; doc.editMask = false;
  });
}

// masks
export function addMask(doc, mode = 'reveal') {
  const l = doc.active;
  if (!l) return;
  if (l.mask) { doc.editMask = true; app.emit('layers'); return; }
  layerEntry(doc, 'h.addMask', () => {
    const m = canvas(doc.width, doc.height), x = m.getContext('2d');
    if (mode === 'selection' && doc.sel) x.drawImage(doc.sel.canvas, 0, 0);
    else if (mode !== 'hide') { x.fillStyle = '#fff'; x.fillRect(0, 0, m.width, m.height); }
    l.mask = m; l.maskEnabled = true; doc.editMask = true;
  });
}
export function deleteMask(doc) {
  const l = doc.active; if (!l || !l.mask) return;
  layerEntry(doc, 'h.deleteMask', () => { l.mask = null; doc.editMask = false; });
}
export function applyMask(doc) {
  const l = doc.active; if (!l || !l.mask || l.isGroup) return;
  layerEntry(doc, 'h.applyMask', () => {
    l.cels = l.cels.map((c) => {
      if (!c) return c;
      const n = copyCanvas(c), x = n.getContext('2d');
      x.globalCompositeOperation = 'destination-in'; x.drawImage(l.mask, 0, 0);
      return n;
    });
    l.mask = null; doc.editMask = false;
  });
}

// pixels in the active layer
function activeCelOp(doc, label, fn) {
  const l = doc.active;
  if (!l || l.isGroup) { toast(t('msg.noLayer')); return; }
  if (l.locked) { toast(t('msg.layerLocked')); return; }
  app.commitPending();
  const target = doc.editMask && l.mask ? l.mask : l.cel(doc.frame, true);
  const r = { x: 0, y: 0, w: doc.width, h: doc.height };
  const before = snapRegion(target, r);
  fn(target.getContext('2d'), target === l.mask);
  const after = snapRegion(target, r);
  const frame = doc.frame, isMask = target === l.mask;
  const get = () => (isMask ? l.mask : l.cel(frame, true));
  doc.history.push(fnEntry(label, () => { restoreRegion(get(), before); doc.invalidate(); }, () => { restoreRegion(get(), after); doc.invalidate(); }));
  app.invalidate();
  app.emit('layer-pixels', l);
}
export function clearSelection(doc) {
  activeCelOp(doc, 'h.clear', (x, isMask) => {
    x.save();
    x.globalCompositeOperation = 'destination-out';
    if (doc.sel) x.drawImage(doc.sel.canvas, 0, 0); else x.fillRect(0, 0, doc.width, doc.height);
    x.restore();
    if (isMask) { /* clearing a mask hides */ }
  });
}
export function fillSelection(doc, color) {
  activeCelOp(doc, 'h.fill', (x, isMask) => {
    const c = canvas(doc.width, doc.height), cx = c.getContext('2d');
    cx.fillStyle = isMask ? '#fff' : color; cx.fillRect(0, 0, c.width, c.height);
    if (doc.sel) { cx.globalCompositeOperation = 'destination-in'; cx.drawImage(doc.sel.canvas, 0, 0); }
    x.save();
    if (doc.active.alphaLock && !isMask) x.globalCompositeOperation = 'source-atop';
    x.drawImage(c, 0, 0);
    x.restore();
  });
}
export function flipLayer(doc, horizontal) {
  activeCelOp(doc, horizontal ? 'h.flipH' : 'h.flipV', (x) => {
    const src = copyCanvas(x.canvas);
    x.save(); x.clearRect(0, 0, doc.width, doc.height);
    if (horizontal) { x.translate(doc.width, 0); x.scale(-1, 1); } else { x.translate(0, doc.height); x.scale(1, -1); }
    x.drawImage(src, 0, 0); x.restore();
  });
}
/** Apply a pixel function to the active layer (respecting selection) – used by filters */
export function applyPixels(doc, label, fn) {
  activeCelOp(doc, label, (x) => {
    const img = getData(x.canvas);
    const out = fn(img) || img;
    if (doc.sel) {
      const orig = copyCanvas(x.canvas);
      x.putImageData(out, 0, 0);
      const nw = copyCanvas(x.canvas), nx = nw.getContext('2d');
      nx.globalCompositeOperation = 'destination-in'; nx.drawImage(doc.sel.canvas, 0, 0);
      const ox = orig.getContext('2d'); ox.globalCompositeOperation = 'destination-out'; ox.drawImage(doc.sel.canvas, 0, 0);
      x.save(); x.clearRect(0, 0, doc.width, doc.height); x.drawImage(orig, 0, 0); x.globalCompositeOperation = 'lighter'; x.drawImage(nw, 0, 0); x.restore();
    } else x.putImageData(out, 0, 0);
  });
}

/** Copy (or cut) selection of the active layer to a new layer */
export function layerViaCopy(doc, cut = false) {
  const l = doc.active;
  if (!l || l.isGroup) return;
  app.commitPending();
  layerEntry(doc, cut ? 'h.layerViaCut' : 'h.layerViaCopy', () => {
    const src = l.cel(doc.frame);
    const n = new Layer(doc, { name: nextName(doc, t('layer.name')) });
    const c = canvas(doc.width, doc.height), x = c.getContext('2d');
    if (src) x.drawImage(src, 0, 0);
    if (doc.sel) { x.globalCompositeOperation = 'destination-in'; x.drawImage(doc.sel.canvas, 0, 0); }
    n.cels[doc.frame] = c;
    if (cut && src) {
      const nc = copyCanvas(src), nx = nc.getContext('2d');
      nx.globalCompositeOperation = 'destination-out';
      if (doc.sel) nx.drawImage(doc.sel.canvas, 0, 0); else nx.fillRect(0, 0, doc.width, doc.height);
      l.cels[doc.frame] = nc;
    }
    doc.addLayer(n, l);
  });
}

// ------------------------------------------------------------ frames
function frameEntry(doc, label, mutate) {
  const before = { frames: doc.frames.map((f) => ({ ...f })), frame: doc.frame, cels: new Map(doc.rasterLayers().map((l) => [l, [...l.cels]])) };
  mutate();
  const after = { frames: doc.frames.map((f) => ({ ...f })), frame: doc.frame, cels: new Map(doc.rasterLayers().map((l) => [l, [...l.cels]])) };
  const apply = (s) => { doc.frames = s.frames.map((f) => ({ ...f })); doc.frame = s.frame; for (const [l, c] of s.cels) l.cels = [...c]; doc.invalidate(); app.view && app.view.invalidateOnion(); app.emit('frames'); };
  doc.history.push(fnEntry(label, () => apply(before), () => apply(after)));
  doc.invalidate(); app.view && app.view.invalidateOnion();
  app.emit('frames');
  app.requestRender();
}
export function addFrame(doc, duplicate = false) {
  app.commitPending();
  frameEntry(doc, duplicate ? 'h.dupFrame' : 'h.newFrame', () => {
    const i = doc.frame + 1;
    doc.frames.splice(i, 0, { duration: doc.frames[doc.frame].duration });
    for (const l of doc.rasterLayers()) {
      const c = l.cels[doc.frame];
      l.cels.splice(i, 0, duplicate && c ? copyCanvas(c) : null);
    }
    doc.frame = i;
  });
}
export function deleteFrame(doc) {
  if (doc.frames.length <= 1) return;
  app.commitPending();
  frameEntry(doc, 'h.deleteFrame', () => {
    const i = doc.frame;
    doc.frames.splice(i, 1);
    for (const l of doc.rasterLayers()) l.cels.splice(i, 1);
    doc.frame = Math.min(i, doc.frames.length - 1);
  });
}
export function moveFrame(doc, dir) {
  const i = doc.frame, j = i + dir;
  if (j < 0 || j >= doc.frames.length) return;
  frameEntry(doc, 'h.moveFrame', () => {
    const swap = (a) => { const tmp = a[i]; a[i] = a[j]; a[j] = tmp; };
    swap(doc.frames);
    for (const l of doc.rasterLayers()) { l.cels.length = Math.max(l.cels.length, doc.frames.length); swap(l.cels); }
    doc.frame = j;
  });
}
export function setFrameDuration(doc, ms, all = false) {
  frameEntry(doc, 'h.frameTime', () => {
    ms = clamp(Math.round(ms), 10, 10000);
    if (all) doc.frames.forEach((f) => (f.duration = ms)); else doc.frames[doc.frame].duration = ms;
  });
}
export function goFrame(doc, i) {
  app.commitPending();
  doc.frame = (i + doc.frames.length) % doc.frames.length;
  doc.invalidate();
  app.emit('frames');
  app.requestRender();
}
export { setSelection };
