// SlaxxPAINT – document model: layers (tree), frames (animation), selection, history
import { canvas, uid, rectClip, rectUnion } from './util.js';

export const BLEND_MODES = [
  'source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn',
  'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'lighter',
];

export class Layer {
  constructor(doc, opts = {}) {
    this.doc = doc;
    this.id = uid();
    this.type = opts.type || 'raster';
    this.name = opts.name || 'Layer';
    this.visible = opts.visible ?? true;
    this.opacity = opts.opacity ?? 1;
    this.blend = opts.blend || 'source-over';
    this.locked = opts.locked || false;
    this.alphaLock = opts.alphaLock || false;
    this.clip = opts.clip || false;
    this.parent = null;
    this.children = this.type === 'group' ? [] : null;
    this.expanded = true;
    this.cels = []; // per frame canvas (or null)
    this.mask = null; // canvas, white with alpha = visibility
    this.maskEnabled = true;
  }
  get isGroup() { return this.type === 'group'; }
  cel(frame = this.doc.frame, create = false) {
    if (this.isGroup) return null;
    let c = this.cels[frame];
    if (!c && create) {
      c = canvas(this.doc.width, this.doc.height);
      this.cels[frame] = c;
    }
    return c || null;
  }
  effectiveVisible() {
    let l = this;
    while (l) { if (!l.visible) return false; l = l.parent; }
    return true;
  }
}

export class Doc {
  constructor(w, h, opts = {}) {
    this.id = uid();
    this.width = w;
    this.height = h;
    this.name = opts.name || 'Unbenannt';
    this.path = null;
    this.format = 'slxp';
    this.dirty = false;
    this.root = new Layer(this, { type: 'group', name: 'root' });
    this.root.doc = this;
    this.frames = [{ duration: 100 }];
    this.frame = 0;
    this.active = null;
    this.editMask = false; // painting into the active layer's mask
    this.sel = null; // {canvas, bounds}
    this.palette = null;
    this.history = new History(this);
    this.view = { zoom: 1, x: 0, y: 0, rot: 0, flip: false, fitted: false };
    this.composite = canvas(w, h);
    this.compCtx = this.composite.getContext('2d');
    this.compDirty = { x: 0, y: 0, w, h };
    this.preview = null; // live stroke {layer, canvas, op, opacity, rect}
    this.float = null; // floating transform content
  }

  // ---- layer tree helpers
  allLayers(group = this.root, out = []) {
    for (const l of group.children) {
      out.push(l);
      if (l.isGroup) this.allLayers(l, out);
    }
    return out;
  }
  rasterLayers() { return this.allLayers().filter((l) => !l.isGroup); }
  findLayer(id) { return this.allLayers().find((l) => l.id === id) || null; }

  addLayer(layer, above = this.active) {
    let parent = this.root, idx = this.root.children.length;
    if (above) {
      if (above.isGroup && above.expanded && above !== layer) {
        parent = above; idx = above.children.length;
      } else {
        parent = above.parent || this.root;
        idx = parent.children.indexOf(above) + 1;
      }
    }
    layer.parent = parent;
    layer.doc = this;
    parent.children.splice(idx, 0, layer);
    this.active = layer;
    this.invalidate();
    return layer;
  }
  removeLayer(layer) {
    const p = layer.parent;
    const i = p.children.indexOf(layer);
    if (i >= 0) p.children.splice(i, 1);
    if (this.active === layer || (this.active && !this.findLayer(this.active.id))) {
      const sib = p.children[Math.min(i, p.children.length - 1)] || (p !== this.root ? p : null);
      this.active = sib || this.rasterLayers()[0] || null;
    }
    this.invalidate();
  }
  /** Insert layer into parent at index (for undo / drag) */
  insertLayer(layer, parent, idx) {
    layer.parent = parent;
    parent.children.splice(Math.max(0, Math.min(idx, parent.children.length)), 0, layer);
    this.invalidate();
  }
  newRasterLayer(name) {
    return new Layer(this, { name });
  }
  ensureFrameCount() {
    for (const l of this.rasterLayers()) l.cels.length = Math.max(l.cels.length, this.frames.length);
  }

  // ---- selection
  hasSel() { return !!this.sel; }
  selCanvas() { return this.sel ? this.sel.canvas : null; }

  // ---- rendering
  invalidate(rect) {
    const r = rect ? rectClip(rect, this.width, this.height) : { x: 0, y: 0, w: this.width, h: this.height };
    if (!r) return;
    this.compDirty = rectUnion(this.compDirty, r);
  }

  /** Recomposite the dirty area into this.composite */
  updateComposite() {
    const r = this.compDirty;
    if (!r) return null;
    this.compDirty = null;
    const ctx = this.compCtx;
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
    ctx.clearRect(r.x, r.y, r.w, r.h);
    compositeGroup(this, this.root, ctx, this.frame, r);
    ctx.restore();
    return r;
  }

  /** Full composite of a frame into a new canvas (for export / onion skin) */
  renderFrame(frame = this.frame, opts = {}) {
    const c = canvas(this.width, this.height);
    const ctx = c.getContext('2d');
    if (opts.background) { ctx.fillStyle = opts.background; ctx.fillRect(0, 0, c.width, c.height); }
    compositeGroup(this, this.root, ctx, frame, { x: 0, y: 0, w: this.width, h: this.height }, true);
    return c;
  }
}

// temp canvases reused while compositing
const tmpPool = [];
function getTmp(w, h, depth) {
  let c = tmpPool[depth];
  if (!c) { c = canvas(w, h); tmpPool[depth] = c; }
  if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
  return c;
}

function layerContent(doc, layer, frame, r, depth, noPreview) {
  // returns a canvas whose (0,0) maps to (r.x, r.y) with the layer's pixels (mask + preview applied)
  // or a plain cel canvas with offset {src, sx, sy}
  const cel = layer.cel(frame);
  const pv = !noPreview && doc.preview && doc.preview.layer === layer && frame === doc.frame ? doc.preview : null;
  const fl = !noPreview && doc.float && doc.float.layer === layer && frame === doc.frame ? doc.float : null;
  const needMask = layer.mask && layer.maskEnabled;
  if (!pv && !fl && !needMask) return cel ? { src: cel, sx: r.x, sy: r.y } : null;
  if (!cel && !pv && !fl) return null;
  const t = getTmp(r.w, r.h, 20 + depth);
  const tc = t.getContext('2d');
  tc.save();
  tc.clearRect(0, 0, r.w, r.h);
  tc.globalCompositeOperation = 'source-over';
  if (cel) tc.drawImage(cel, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  if (fl && fl.hideSource) {
    // the source area under a floating selection is cleared while transforming
    tc.globalCompositeOperation = 'destination-out';
    tc.drawImage(fl.hole, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    tc.globalCompositeOperation = 'source-over';
  }
  if (pv) {
    tc.globalAlpha = pv.opacity;
    tc.globalCompositeOperation = pv.op;
    tc.drawImage(pv.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    tc.globalAlpha = 1;
    tc.globalCompositeOperation = 'source-over';
  }
  if (fl) {
    tc.translate(-r.x, -r.y);
    fl.draw(tc);
    tc.setTransform(1, 0, 0, 1, 0, 0);
  }
  if (needMask) {
    tc.globalCompositeOperation = 'destination-in';
    tc.drawImage(layer.mask, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  }
  tc.restore();
  return { src: t, sx: 0, sy: 0 };
}

export function compositeGroup(doc, group, ctx, frame, r, noPreview = false, depth = 0) {
  let base = null; // last non-clipping layer content for clipping masks
  for (const layer of group.children) {
    if (!layer.visible) { if (!layer.clip) base = null; continue; }
    let content;
    if (layer.isGroup) {
      const t = getTmp(r.w, r.h, depth + 1);
      const tc = t.getContext('2d');
      tc.save();
      tc.clearRect(0, 0, r.w, r.h);
      tc.translate(-r.x, -r.y);
      compositeGroup(doc, layer, tc, frame, r, noPreview, depth + 2);
      tc.restore();
      if (layer.mask && layer.maskEnabled) {
        tc.save();
        tc.globalCompositeOperation = 'destination-in';
        tc.drawImage(layer.mask, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
        tc.restore();
      }
      content = { src: t, sx: 0, sy: 0 };
    } else {
      content = layerContent(doc, layer, frame, r, depth, noPreview);
    }
    if (layer.clip && base) {
      if (!content) continue;
      const t = getTmp(r.w, r.h, 40 + depth);
      const tc = t.getContext('2d');
      tc.save();
      tc.globalCompositeOperation = 'copy';
      tc.drawImage(content.src, content.sx, content.sy, r.w, r.h, 0, 0, r.w, r.h);
      tc.globalCompositeOperation = 'destination-in';
      tc.drawImage(base.src, base.sx, base.sy, r.w, r.h, 0, 0, r.w, r.h);
      tc.restore();
      content = { src: t, sx: 0, sy: 0 };
    } else if (!layer.clip) {
      // remember base (must copy because temp canvases get reused)
      if (content) {
        const b = getTmp(r.w, r.h, 60 + depth);
        const bc = b.getContext('2d');
        bc.save(); bc.globalCompositeOperation = 'copy';
        bc.drawImage(content.src, content.sx, content.sy, r.w, r.h, 0, 0, r.w, r.h);
        bc.restore();
        base = { src: b, sx: 0, sy: 0 };
      } else base = null;
    } else continue; // clip layer without base: hidden
    if (!content) continue;
    ctx.save();
    ctx.globalAlpha = layer.opacity;
    ctx.globalCompositeOperation = layer.blend;
    ctx.drawImage(content.src, content.sx, content.sy, r.w, r.h, r.x, r.y, r.w, r.h);
    ctx.restore();
  }
}

// ------------------------------------------------------------------ history
// Each entry: {label, undo(), redo(), size}
export class History {
  constructor(doc) {
    this.doc = doc;
    this.stack = [];
    this.pos = 0; // number of applied entries
    this.limit = 60;
    this.onchange = null;
    this.savedPos = 0;
  }
  push(entry) {
    this.stack.length = this.pos;
    this.stack.push(entry);
    this.pos++;
    if (this.savedPos > this.pos - 1) this.savedPos = -1;
    while (this.stack.length > this.limit) { this.stack.shift(); this.pos--; this.savedPos--; }
    this.doc.dirty = true;
    this.onchange && this.onchange();
  }
  canUndo() { return this.pos > 0; }
  canRedo() { return this.pos < this.stack.length; }
  undo() {
    if (!this.canUndo()) return;
    this.pos--;
    this.stack[this.pos].undo();
    this.doc.dirty = this.pos !== this.savedPos;
    this.doc.invalidate();
    this.onchange && this.onchange();
  }
  redo() {
    if (!this.canRedo()) return;
    this.stack[this.pos].redo();
    this.pos++;
    this.doc.dirty = this.pos !== this.savedPos;
    this.doc.invalidate();
    this.onchange && this.onchange();
  }
  goto(n) {
    while (this.pos > n) this.undo();
    while (this.pos < n) this.redo();
  }
  markSaved() { this.savedPos = this.pos; this.doc.dirty = false; this.onchange && this.onchange(); }
}

/** Snapshot of a region of a canvas for pixel undo */
export function snapRegion(c, r) {
  if (!r) return null;
  const s = canvas(r.w, r.h);
  s.getContext('2d').drawImage(c, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  return { canvas: s, r: { ...r } };
}
export function restoreRegion(c, snap) {
  const ctx = c.getContext('2d');
  ctx.save();
  ctx.clearRect(snap.r.x, snap.r.y, snap.r.w, snap.r.h);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(snap.canvas, snap.r.x, snap.r.y);
  ctx.restore();
}

/**
 * Pixel change on a canvas getter: before snapshot taken by caller, after taken now.
 * getCanvas: () => canvas (so cels/masks created later still resolve)
 */
export function pixelEntry(doc, label, getCanvas, before, rect) {
  const target = getCanvas();
  const after = snapRegion(target, rect);
  return {
    label,
    undo() { restoreRegion(getCanvas(), before); doc.invalidate(rect); },
    redo() { restoreRegion(getCanvas(), after); doc.invalidate(rect); },
  };
}

/** Generic state entry built from two closures */
export function fnEntry(label, undo, redo) {
  return { label, undo, redo };
}
