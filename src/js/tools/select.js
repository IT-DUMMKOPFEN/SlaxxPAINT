// SlaxxPAINT – selection tools, crop, text, hand and zoom
import { app } from '../app.js';
import { canvas, rectFromPoints, clamp } from '../util.js';
import { selectShape, setSelection, wand as wandSelect, deselect } from '../selection.js';
import { cropTo } from '../ops.js';
import { getSetting } from '../platform.js';
import { drawCircleCursor } from './common.js';

function saved(id, d) { return { ...d, ...(getSetting('tool.' + id, {}) || {}) }; }

const selOptions = (extra = []) => [
  { k: 'mode', type: 'seg', label: 'opt.selMode', options: [['replace', 'sel.replace'], ['add', 'sel.add'], ['subtract', 'sel.subtract'], ['intersect', 'sel.intersect']], icons: true },
  { k: 'feather', type: 'range', min: 0, max: 200, step: 1, label: 'opt.feather', unit: 'px' },
  { k: 'aa', type: 'check', label: 'opt.antialias' },
  ...extra,
];
function modeFor(s, p) {
  if (p.shift && p.alt) return 'intersect';
  if (p.shift) return 'add';
  if (p.alt) return 'subtract';
  return s.mode;
}
function pointInSel(p) {
  const d = app.doc;
  if (!d.sel) return false;
  const x = Math.floor(p.x), y = Math.floor(p.y);
  if (x < 0 || y < 0 || x >= d.width || y >= d.height) return false;
  return d.sel.canvas.getContext('2d', { willReadFrequently: true }).getImageData(x, y, 1, 1).data[3] > 127;
}
/** dragging inside a selection moves the selection outline */
function startSelMove(tool, p) {
  tool.selMove = { p0: p, dx: 0, dy: 0 };
}
function finishSelMove(tool) {
  const d = app.doc, m = tool.selMove;
  tool.selMove = null;
  const dx = Math.round(m.dx), dy = Math.round(m.dy);
  if (!dx && !dy) return;
  const c = canvas(d.width, d.height);
  c.getContext('2d').drawImage(d.sel.canvas, dx, dy);
  setSelection(d, c, 'h.sel');
}
function drawSelMove(ctx, M, tool) {
  const d = app.doc, m = tool.selMove;
  if (!m || !d.sel || !d.sel.path) return;
  ctx.setTransform(M);
  ctx.translate(Math.round(m.dx), Math.round(m.dy));
  ctx.lineWidth = 1 / d.view.zoom; ctx.strokeStyle = '#3b8cff';
  ctx.stroke(d.sel.path);
}

function marquee(id, icon, shape) {
  return {
    id, group: 'select', icon, key: 'M', cursor: 'crosshair',
    s: saved(id, { mode: 'replace', feather: 0, aa: true, ratio: 'free' }),
    options: selOptions([{ k: 'ratio', type: 'select', label: 'opt.ratio', options: [['free', 'ratio.free'], ['1:1', '1:1'], ['4:3', '4:3'], ['3:2', '3:2'], ['16:9', '16:9']] }]),
    down(p) {
      if (!p.shift && !p.alt && this.s.mode === 'replace' && pointInSel(p)) { startSelMove(this, p); return; }
      this.a = { x: Math.round(p.x), y: Math.round(p.y) }; this.b = { ...this.a }; this.mode = modeFor(this.s, p);
    },
    move(p) {
      if (this.selMove) { this.selMove.dx = p.x - this.selMove.p0.x; this.selMove.dy = p.y - this.selMove.p0.y; return; }
      if (!this.a) return;
      let bx = Math.round(p.x), by = Math.round(p.y);
      const ratio = this.s.ratio !== 'free' ? this.s.ratio.split(':').map(Number) : (p.shift && this.mode === 'replace' ? [1, 1] : null);
      if (ratio) {
        const w = bx - this.a.x, h = by - this.a.y;
        const k = Math.max(Math.abs(w) / ratio[0], Math.abs(h) / ratio[1]);
        bx = this.a.x + Math.sign(w || 1) * Math.round(k * ratio[0]); by = this.a.y + Math.sign(h || 1) * Math.round(k * ratio[1]);
      }
      this.b = { x: bx, y: by };
      this.center = p.ctrl;
    },
    rect() {
      let { a, b } = this;
      if (this.center) a = { x: 2 * this.a.x - b.x, y: 2 * this.a.y - b.y };
      return rectFromPoints(a.x, a.y, b.x, b.y);
    },
    up() {
      if (this.selMove) { finishSelMove(this); return; }
      if (!this.a) return;
      const r = this.rect();
      this.a = null;
      if (r.w < 1 || r.h < 1) { if (this.mode === 'replace') deselect(app.doc); return; }
      selectShape(app.doc, (x) => {
        x.beginPath();
        if (shape === 'rect') x.rect(r.x, r.y, r.w, r.h);
        else x.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
        x.fill();
      }, this.mode, this.s.feather, this.s.aa || shape === 'rect');
    },
    drawOverlay(ctx, M) {
      drawSelMove(ctx, M, this);
      if (!this.a) return;
      const r = this.rect();
      ctx.setTransform(M);
      const z = app.doc.view.zoom;
      ctx.lineWidth = 1 / z; ctx.setLineDash([4 / z, 4 / z]); ctx.strokeStyle = '#fff';
      ctx.beginPath();
      if (shape === 'rect') ctx.rect(r.x, r.y, r.w, r.h); else ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
      ctx.stroke(); ctx.strokeStyle = '#000'; ctx.lineDashOffset = 4 / z; ctx.stroke();
      ctx.setLineDash([]);
      app.emit('status-extra', `${r.w} × ${r.h}`);
    },
  };
}
export const rectSelect = marquee('rectSelect', 'selRect', 'rect');
export const ellipseSelect = marquee('ellipseSelect', 'selEllipse', 'ellipse');

export const lasso = {
  id: 'lasso', group: 'select', icon: 'lasso', key: 'M', cursor: 'crosshair',
  s: saved('lasso', { mode: 'replace', feather: 0, aa: true }),
  options: selOptions(),
  down(p) {
    if (!p.shift && !p.alt && this.s.mode === 'replace' && pointInSel(p) && false) return;
    this.pts = [{ x: p.x, y: p.y }]; this.mode = modeFor(this.s, p);
  },
  move(p) { if (this.pts) this.pts.push({ x: p.x, y: p.y }); },
  up() {
    const pts = this.pts; this.pts = null;
    if (!pts || pts.length < 3) { if (this.mode === 'replace') deselect(app.doc); return; }
    selectShape(app.doc, (x) => { x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y))); x.closePath(); x.fill(); }, this.mode, this.s.feather, this.s.aa);
  },
  drawOverlay(ctx, M) {
    if (!this.pts) return;
    ctx.setTransform(M);
    const z = app.doc.view.zoom;
    ctx.lineWidth = 1.2 / z; ctx.strokeStyle = '#fff';
    ctx.beginPath(); this.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke();
  },
};

export const polyLasso = {
  id: 'polyLasso', group: 'select', icon: 'polygon', key: 'M', cursor: 'crosshair',
  s: saved('polyLasso', { mode: 'replace', feather: 0, aa: true }),
  options: [...selOptions(), { type: 'hint', label: 'poly.hint' }],
  pts: null,
  down(p) {
    const z = app.doc.view.zoom;
    if (!this.pts) { this.pts = [{ x: p.x, y: p.y }]; this.mode = modeFor(this.s, p); return; }
    const f = this.pts[0];
    if (this.pts.length > 2 && Math.hypot(p.x - f.x, p.y - f.y) < 8 / z) { this.close(); return; }
    let q = { x: p.x, y: p.y };
    if (p.shift) { const l = this.pts[this.pts.length - 1]; const a = Math.round(Math.atan2(q.y - l.y, q.x - l.x) / (Math.PI / 4)) * (Math.PI / 4); const d = Math.hypot(q.x - l.x, q.y - l.y); q = { x: l.x + Math.cos(a) * d, y: l.y + Math.sin(a) * d }; }
    this.pts.push(q);
  },
  dblclick() { if (this.pts && this.pts.length > 2) this.close(); },
  hover(p) { this.hp = p; },
  close() {
    const pts = this.pts; this.pts = null;
    selectShape(app.doc, (x) => { x.beginPath(); pts.forEach((q, i) => (i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y))); x.closePath(); x.fill(); }, this.mode, this.s.feather, this.s.aa);
  },
  commit() { if (this.pts && this.pts.length > 2) this.close(); else this.pts = null; },
  deactivate() { this.pts = null; },
  keydown(e) {
    if (!this.pts) return false;
    if (e.key === 'Escape') { this.pts = null; app.requestRender(); return true; }
    if (e.key === 'Enter') { this.commit(); return true; }
    if (e.key === 'Backspace') { this.pts.pop(); if (!this.pts.length) this.pts = null; app.requestRender(); return true; }
    return false;
  },
  drawOverlay(ctx, M, view) {
    if (!this.pts) return;
    ctx.setTransform(M);
    const z = app.doc.view.zoom;
    ctx.lineWidth = 1.2 / z; ctx.strokeStyle = '#fff';
    ctx.beginPath(); this.pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    const p = view.pointer; if (p && p.inside) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.fillStyle = '#3b8cff';
    ctx.beginPath(); ctx.arc(this.pts[0].x, this.pts[0].y, 4 / z, 0, Math.PI * 2); ctx.fill();
  },
};

function wandLike(id, icon, contiguousDefault) {
  return {
    id, group: 'wand', icon, key: 'W', cursor: 'crosshair',
    s: saved(id, { mode: 'replace', tolerance: 32, contiguous: contiguousDefault, merged: false, aa: true, feather: 0 }),
    options: [
      { k: 'mode', type: 'seg', label: 'opt.selMode', options: [['replace', 'sel.replace'], ['add', 'sel.add'], ['subtract', 'sel.subtract'], ['intersect', 'sel.intersect']], icons: true },
      { k: 'tolerance', type: 'range', min: 0, max: 100, step: 1, label: 'opt.tolerance' },
      ...(id === 'wand' ? [{ k: 'contiguous', type: 'check', label: 'opt.contiguous' }] : []),
      { k: 'merged', type: 'check', label: 'opt.sampleMerged' },
      { k: 'aa', type: 'check', label: 'opt.antialias' },
      { k: 'feather', type: 'range', min: 0, max: 100, step: 1, label: 'opt.feather', unit: 'px' },
    ],
    down(p) {
      const d = app.doc;
      if (p.x < 0 || p.y < 0 || p.x >= d.width || p.y >= d.height) return;
      d.updateComposite();
      const src = this.s.merged ? d.composite : (d.active && d.active.cel()) || d.composite;
      wandSelect(d, src, p.x, p.y, this.s.tolerance, id === 'wand' ? this.s.contiguous : false, modeFor(this.s, p), this.s.aa, this.s.feather);
    },
  };
}
export const wand = wandLike('wand', 'wand', true);
export const colorSelect = wandLike('colorSelect', 'colorSel', false);

// ------------------------------------------------------------ crop
export const crop = {
  id: 'crop', group: 'crop', icon: 'crop', key: 'C', cursor: 'crosshair',
  s: saved('crop', { ratio: 'free', thirds: true }),
  options: [
    { k: 'ratio', type: 'select', label: 'opt.ratio', options: [['free', 'ratio.free'], ['orig', 'ratio.orig'], ['1:1', '1:1'], ['4:3', '4:3'], ['3:2', '3:2'], ['16:9', '16:9'], ['9:16', '9:16'], ['2:3', '2:3'], ['5:4', '5:4']] },
    { k: 'thirds', type: 'check', label: 'opt.thirds' },
    { type: 'button', label: 'tr.apply', primary: true, action: () => crop.commit() },
    { type: 'button', label: 'tr.cancel', action: () => crop.cancel() },
  ],
  r: null,
  activate() { const d = app.doc; if (d) this.r = { x: 0, y: 0, w: d.width, h: d.height }; this.touched = false; },
  deactivate() { this.r = null; },
  ratio() {
    const d = app.doc;
    if (this.s.ratio === 'free') return null;
    if (this.s.ratio === 'orig') return d.width / d.height;
    const [a, b] = this.s.ratio.split(':').map(Number); return a / b;
  },
  hit(p) {
    const r = this.r, z = app.doc.view.zoom, tol = 10 / z;
    if (!r) return null;
    const near = (a, b) => Math.abs(a - b) < tol;
    const l = near(p.x, r.x), rr = near(p.x, r.x + r.w), t = near(p.y, r.y), b = near(p.y, r.y + r.h);
    const inX = p.x > r.x - tol && p.x < r.x + r.w + tol, inY = p.y > r.y - tol && p.y < r.y + r.h + tol;
    if ((l || rr || t || b) && inX && inY) return { l, r: rr, t, b };
    if (p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) return { move: true };
    return null;
  },
  down(p) {
    if (!this.r) this.activate();
    let h = this.hit(p);
    if (h && h.move && !this.touched) h = null;
    this.drag = { h, p0: p, r0: { ...this.r } };
    if (!h) this.drag.h = { create: true };
    this.touched = true;
  },
  move(p) {
    const d = this.drag; if (!d) return;
    const doc = app.doc;
    const dx = p.x - d.p0.x, dy = p.y - d.p0.y;
    let r = { ...d.r0 };
    if (d.h.move) { r.x = clamp(Math.round(r.x + dx), 0, doc.width - r.w); r.y = clamp(Math.round(r.y + dy), 0, doc.height - r.h); }
    else if (d.h.create) {
      const x0 = clamp(Math.round(d.p0.x), 0, doc.width), y0 = clamp(Math.round(d.p0.y), 0, doc.height);
      let x1 = clamp(Math.round(p.x), 0, doc.width), y1 = clamp(Math.round(p.y), 0, doc.height);
      const k = this.ratio();
      if (k) { const w = Math.abs(x1 - x0); y1 = y0 + Math.sign(y1 - y0 || 1) * Math.round(w / k); }
      r = rectFromPoints(x0, y0, x1, y1);
    } else {
      let x0 = r.x, y0 = r.y, x1 = r.x + r.w, y1 = r.y + r.h;
      if (d.h.l) x0 = Math.min(x1 - 1, Math.round(x0 + dx));
      if (d.h.r) x1 = Math.max(x0 + 1, Math.round(x1 + dx));
      if (d.h.t) y0 = Math.min(y1 - 1, Math.round(y0 + dy));
      if (d.h.b) y1 = Math.max(y0 + 1, Math.round(y1 + dy));
      const k = this.ratio();
      if (k) {
        const w = x1 - x0;
        if (d.h.t && !d.h.b && !(d.h.l || d.h.r)) x1 = x0 + Math.round((y1 - y0) * k);
        else if (d.h.b && !(d.h.l || d.h.r)) x1 = x0 + Math.round((y1 - y0) * k);
        else if (d.h.t) y0 = y1 - Math.round(w / k); else y1 = y0 + Math.round(w / k);
      }
      r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    this.r = r;
    app.emit('status-extra', `${r.w} × ${r.h}`);
  },
  up() { this.drag = null; },
  hover(p) {
    const h = this.hit(p);
    let c = 'crosshair';
    if (h && h.move) c = 'move';
    else if (h) c = (h.l && h.t) || (h.r && h.b) ? 'nwse-resize' : (h.r && h.t) || (h.l && h.b) ? 'nesw-resize' : h.l || h.r ? 'ew-resize' : 'ns-resize';
    app.view.c.style.cursor = c;
  },
  commit() {
    const r = this.r;
    if (!r || r.w < 1 || r.h < 1) return;
    cropTo(app.doc, r);
    this.activate();
    app.requestRender();
  },
  cancel() { this.activate(); app.requestRender(); },
  keydown(e) {
    if (e.key === 'Enter') { this.commit(); return true; }
    if (e.key === 'Escape') { this.cancel(); return true; }
    return false;
  },
  drawOverlay(ctx, M) {
    const r = this.r, d = app.doc;
    if (!r) return;
    ctx.setTransform(M);
    const z = d.view.zoom;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.rect(-1e5, -1e5, 2e5, 2e5); ctx.rect(r.x, r.y, r.w, r.h); ctx.fill('evenodd');
    ctx.lineWidth = 1.5 / z; ctx.strokeStyle = '#fff'; ctx.strokeRect(r.x, r.y, r.w, r.h);
    if (this.s.thirds) {
      ctx.lineWidth = 1 / z; ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      for (let i = 1; i < 3; i++) { ctx.moveTo(r.x + (r.w * i) / 3, r.y); ctx.lineTo(r.x + (r.w * i) / 3, r.y + r.h); ctx.moveTo(r.x, r.y + (r.h * i) / 3); ctx.lineTo(r.x + r.w, r.y + (r.h * i) / 3); }
      ctx.stroke();
    }
    const hs = 8 / z;
    ctx.fillStyle = '#fff';
    for (const [x, y] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h], [r.x + r.w / 2, r.y], [r.x + r.w / 2, r.y + r.h], [r.x, r.y + r.h / 2], [r.x + r.w, r.y + r.h / 2]]) ctx.fillRect(x - hs / 2, y - hs / 2, hs, hs);
  },
};

// ------------------------------------------------------------ text (editor UI lives in ui/text.js)
export const text = {
  id: 'text', group: 'text', icon: 'text', key: 'T', cursor: 'text',
  s: saved('text', { font: 'Inter, system-ui, sans-serif', size: 48, bold: false, italic: false, align: 'left', aa: true, lineHeight: 1.2 }),
  options: [{ type: 'hint', label: 'text.hint' }],
  editor: null, // set by ui/text.js
  down(p) {
    if (this.editor && this.editor.isOpen()) {
      // dragging moves the text
      this.drag = { p0: p, pos0: { ...this.editor.pos } };
      return;
    }
    this.editor && this.editor.open({ x: Math.round(p.x), y: Math.round(p.y) });
  },
  move(p) {
    if (!this.drag) return;
    this.editor.pos = { x: Math.round(this.drag.pos0.x + p.x - this.drag.p0.x), y: Math.round(this.drag.pos0.y + p.y - this.drag.p0.y) };
    app.requestRender();
  },
  up() { this.drag = null; },
  commit() { if (this.editor && this.editor.isOpen()) this.editor.apply(); },
  deactivate() { this.commit(); },
  drawOverlay(ctx, M) { if (this.editor && this.editor.isOpen()) this.editor.drawPreview(ctx, M); },
};

// ------------------------------------------------------------ hand & zoom
export const hand = { id: 'hand', group: 'view', icon: 'hand', key: 'H', cursor: 'grab', options: [
  { type: 'button', label: 'view.fit', action: () => app.view.fit() },
  { type: 'button', label: 'view.100', action: () => app.view.setZoom(1) },
  { type: 'button', label: 'view.resetRot', action: () => app.view.rotate(0, true) },
] };
export const zoom = {
  id: 'zoom', group: 'view', icon: 'zoom', key: 'Z', cursor: 'zoom-in', options: hand.options,
  down(p, e) { app.view.zoomStep(p.alt || e.button === 2 ? -1 : 1, p.sx, p.sy); },
  drawOverlay(ctx, M, view) { drawCircleCursor(ctx, M, view, 0); },
};
