// SlaxxPAINT – floating content, move tool and free transform (scale / rotate / flip / perspective)
import { app } from '../app.js';
import { canvas, clamp, rectClip, rectUnion } from '../util.js';
import { getData, alphaBounds } from '../pixels.js';
import { snapRegion, restoreRegion, fnEntry } from '../doc.js';
import { toast } from '../ui/toast.js';
import { t } from '../i18n.js';
import { setSelection } from '../selection.js';

// ---------------------------------------------------------------- math
function squareToQuad(q) {
  const [x0, y0] = [q[0].x, q[0].y], [x1, y1] = [q[1].x, q[1].y], [x2, y2] = [q[2].x, q[2].y], [x3, y3] = [q[3].x, q[3].y];
  const dx3 = x0 - x1 + x2 - x3, dy3 = y0 - y1 + y2 - y3;
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) {
    return { a: x1 - x0, b: x3 - x0, c: x0, d: y1 - y0, e: y3 - y0, f: y0, g: 0, h: 0 };
  }
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  return { a: x1 - x0 + g * x1, b: x3 - x0 + h * x3, c: x0, d: y1 - y0 + g * y1, e: y3 - y0 + h * y3, f: y0, g, h };
}
function mapUV(H, u, v) {
  const den = H.g * u + H.h * v + 1;
  return { x: (H.a * u + H.b * v + H.c) / den, y: (H.d * u + H.e * v + H.f) / den };
}
function isParallelogram(q) {
  return Math.abs(q[0].x + q[2].x - q[1].x - q[3].x) < 0.01 && Math.abs(q[0].y + q[2].y - q[1].y - q[3].y) < 0.01;
}
function triAffine(ctx, img, s0, s1, s2, d0, d1, d2) {
  // matrix mapping source triangle to destination triangle
  const den = (s0.x - s2.x) * (s1.y - s2.y) - (s1.x - s2.x) * (s0.y - s2.y);
  if (Math.abs(den) < 1e-9) return;
  const a = ((d0.x - d2.x) * (s1.y - s2.y) - (d1.x - d2.x) * (s0.y - s2.y)) / den;
  const b = ((d0.y - d2.y) * (s1.y - s2.y) - (d1.y - d2.y) * (s0.y - s2.y)) / den;
  const c = ((d1.x - d2.x) * (s0.x - s2.x) - (d0.x - d2.x) * (s1.x - s2.x)) / den;
  const d = ((d1.y - d2.y) * (s0.x - s2.x) - (d0.y - d2.y) * (s1.x - s2.x)) / den;
  const e = d2.x - a * s2.x - c * s2.y;
  const f = d2.y - b * s2.x - d * s2.y;
  ctx.save();
  // clip slightly enlarged triangle to avoid seams
  const cx = (d0.x + d1.x + d2.x) / 3, cy = (d0.y + d1.y + d2.y) / 3;
  const grow = (p) => { const dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1; return { x: p.x + (dx / l) * 0.6, y: p.y + (dy / l) * 0.6 }; };
  const g0 = grow(d0), g1 = grow(d1), g2 = grow(d2);
  ctx.beginPath(); ctx.moveTo(g0.x, g0.y); ctx.lineTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y); ctx.closePath(); ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}
export function drawImageQuad(ctx, img, w, h, quad, smooth = true) {
  ctx.save();
  ctx.imageSmoothingEnabled = smooth;
  ctx.imageSmoothingQuality = 'high';
  if (isParallelogram(quad)) {
    const q = quad;
    ctx.transform((q[1].x - q[0].x) / w, (q[1].y - q[0].y) / w, (q[3].x - q[0].x) / h, (q[3].y - q[0].y) / h, q[0].x, q[0].y);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
    return;
  }
  const H = squareToQuad(quad);
  const N = 16;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u0 = i / N, u1 = (i + 1) / N, v0 = j / N, v1 = (j + 1) / N;
    const s00 = { x: u0 * w, y: v0 * h }, s10 = { x: u1 * w, y: v0 * h }, s11 = { x: u1 * w, y: v1 * h }, s01 = { x: u0 * w, y: v1 * h };
    const d00 = mapUV(H, u0, v0), d10 = mapUV(H, u1, v0), d11 = mapUV(H, u1, v1), d01 = mapUV(H, u0, v1);
    triAffine(ctx, img, s00, s10, s11, d00, d10, d11);
    triAffine(ctx, img, s00, s11, s01, d00, d11, d01);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- Float
export class Float {
  constructor(doc, layer, src, x, y, opts = {}) {
    this.doc = doc;
    this.layer = layer;
    this.src = src; // content
    this.w = src.width; this.h = src.height;
    this.mask = opts.mask || null; // selection crop (w×h) to transform with content
    this.hole = opts.hole || null; // doc sized canvas: area removed from source
    this.hideSource = !!opts.hole;
    this.smooth = true;
    this.cx = x + this.w / 2; this.cy = y + this.h / 2;
    this.sx = 1; this.sy = 1; this.rot = 0;
    this.free = null; // corners when distorted
    this.origin = { x, y };
  }
  corners() {
    if (this.free) return this.free;
    const c = Math.cos(this.rot), s = Math.sin(this.rot);
    const hw = (this.w * this.sx) / 2, hh = (this.h * this.sy) / 2;
    return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => ({ x: this.cx + x * c - y * s, y: this.cy + x * s + y * c }));
  }
  bounds() {
    const q = this.corners();
    const xs = q.map((p) => p.x), ys = q.map((p) => p.y);
    const x = Math.floor(Math.min(...xs)) - 1, y = Math.floor(Math.min(...ys)) - 1;
    return { x, y, w: Math.ceil(Math.max(...xs)) + 2 - x, h: Math.ceil(Math.max(...ys)) + 2 - y };
  }
  isIdentity() {
    return !this.free && this.sx === 1 && this.sy === 1 && this.rot === 0 && Math.abs(this.cx - (this.origin.x + this.w / 2)) < 1e-6 && Math.abs(this.cy - (this.origin.y + this.h / 2)) < 1e-6;
  }
  isPureTranslation() { return !this.free && this.sx === 1 && this.sy === 1 && this.rot === 0; }
  draw(ctx, img = this.src) {
    if (this.isPureTranslation()) {
      ctx.drawImage(img, Math.round(this.cx - this.w / 2), Math.round(this.cy - this.h / 2));
      return;
    }
    drawImageQuad(ctx, img, this.w, this.h, this.corners(), this.smooth);
  }
}

/** Lift content of the active layer (selection or whole layer) into a float */
export function liftFloat(doc, opts = {}) {
  const layer = doc.active;
  if (!layer || layer.isGroup) { toast(t('msg.noLayer')); return null; }
  if (layer.locked) { toast(t('msg.layerLocked')); return null; }
  const cel = layer.cel(doc.frame, true);
  let r, mask = null, hole = null;
  if (doc.sel) {
    r = rectClip(doc.sel.bounds, doc.width, doc.height);
    if (!r) return null;
  } else {
    r = alphaBounds(getData(cel));
    if (!r) { toast(t('msg.layerEmpty')); return null; }
  }
  const src = canvas(r.w, r.h), sx = src.getContext('2d');
  sx.drawImage(cel, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  hole = canvas(doc.width, doc.height);
  const hx = hole.getContext('2d');
  if (doc.sel) {
    mask = canvas(r.w, r.h);
    mask.getContext('2d').drawImage(doc.sel.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    sx.globalCompositeOperation = 'destination-in';
    sx.drawImage(mask, 0, 0);
    hx.drawImage(doc.sel.canvas, 0, 0);
  } else {
    hx.fillStyle = '#fff'; hx.fillRect(r.x, r.y, r.w, r.h);
  }
  if (opts.copy) hole = null;
  const f = new Float(doc, layer, src, r.x, r.y, { mask, hole });
  return f;
}

/** Stamp the float into its layer with one undo step (pixels + selection) */
export function commitFloat(f, label = 'h.transform') {
  const doc = f.doc;
  const layer = f.layer;
  const frame = doc.frame;
  const cel = layer.cel(frame, true);
  const nb = rectClip(f.bounds(), doc.width, doc.height);
  let r = nb;
  if (f.hideSource && f.hole) r = rectUnion(r, rectClip({ x: f.origin.x, y: f.origin.y, w: f.w, h: f.h }, doc.width, doc.height));
  r = rectClip(r, doc.width, doc.height);
  doc.float = null;
  if (!r) { app.invalidate(); return; }
  const before = snapRegion(cel, r);
  const cx = cel.getContext('2d');
  cx.save();
  if (f.hideSource && f.hole) { cx.globalCompositeOperation = 'destination-out'; cx.drawImage(f.hole, 0, 0); cx.globalCompositeOperation = 'source-over'; }
  if (layer.alphaLock) cx.globalCompositeOperation = 'source-atop';
  f.draw(cx);
  cx.restore();
  const after = snapRegion(cel, r);
  // selection follows the content
  const selBefore = doc.sel;
  let selAfter = selBefore;
  if (f.mask || selBefore) {
    if (f.mask && !f.isIdentity()) {
      const m = canvas(doc.width, doc.height);
      f.draw(m.getContext('2d'), f.mask);
      setSelection(doc, m, 'h.sel');
      doc.history.pos--; doc.history.stack.length = doc.history.pos; // fold into the entry below
      selAfter = doc.sel;
    }
  }
  const get = () => layer.cel(frame, true);
  doc.history.push(fnEntry(label,
    () => { restoreRegion(get(), before); doc.sel = selBefore; doc.invalidate(r); app.emit('selection'); },
    () => { restoreRegion(get(), after); doc.sel = selAfter; doc.invalidate(r); app.emit('selection'); }));
  app.invalidate(r);
  app.emit('layer-pixels', layer);
}

// ---------------------------------------------------------------- Move tool
export const move = {
  id: 'move', group: 'move', icon: 'move', key: 'V', cursor: 'move',
  s: { autoSelect: false },
  options: [{ k: 'autoSelect', type: 'check', label: 'opt.autoSelect' }],
  down(p, e) {
    const doc = app.doc;
    if (p.ctrl || this.s.autoSelect) pickLayerAt(p.x, p.y);
    const f = liftFloat(doc, { copy: p.alt });
    if (!f) return;
    doc.float = f;
    this.f = f; this.start = p; this.c0 = { x: f.cx, y: f.cy };
    app.invalidate();
  },
  move(p) {
    if (!this.f) return;
    let dx = p.x - this.start.x, dy = p.y - this.start.y;
    if (p.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    this.f.cx = this.c0.x + Math.round(dx); this.f.cy = this.c0.y + Math.round(dy);
    app.invalidate();
  },
  up() {
    if (!this.f) return;
    const f = this.f; this.f = null;
    if (f.isIdentity()) { app.doc.float = null; app.invalidate(); return; }
    commitFloat(f, 'h.move');
  },
  nudge(dx, dy) {
    const doc = app.doc;
    const f = liftFloat(doc);
    if (!f) return;
    f.cx += dx; f.cy += dy;
    commitFloat(f, 'h.move');
  },
};
function pickLayerAt(x, y) {
  const doc = app.doc;
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= doc.width || y >= doc.height) return;
  const layers = doc.rasterLayers().filter((l) => l.effectiveVisible()).reverse();
  for (const l of layers) {
    const c = l.cel();
    if (!c) continue;
    const a = c.getContext('2d', { willReadFrequently: true }).getImageData(x, y, 1, 1).data[3];
    if (a > 10) { doc.active = l; doc.editMask = false; app.emit('layers'); return; }
  }
}

// ---------------------------------------------------------------- Transform tool
const HANDLE = 7;
export const transform = {
  id: 'transform', group: 'transform', icon: 'transform', key: null, cursor: 'default',
  s: { smooth: true, keepRatio: false },
  options: [
    { k: 'smooth', type: 'check', label: 'opt.smoothScale' },
    { k: 'keepRatio', type: 'check', label: 'opt.keepRatio' },
    { type: 'button', label: 'tr.flipH', action: () => transform.flip(-1, 1) },
    { type: 'button', label: 'tr.flipV', action: () => transform.flip(1, -1) },
    { type: 'button', label: 'tr.rot90', action: () => transform.rot90() },
    { type: 'button', label: 'tr.apply', primary: true, action: () => transform.commit() },
    { type: 'button', label: 'tr.cancel', action: () => transform.cancel() },
    { type: 'hint', label: 'tr.hint' },
  ],
  f: null,
  activate() { this.ensure(); },
  deactivate() { this.commit(); },
  ensure(float) {
    const doc = app.doc;
    if (!doc) return;
    if (this.f && doc.float === this.f) return;
    const f = float || liftFloat(doc);
    if (!f) return;
    doc.float = f;
    this.f = f;
    app.invalidate();
  },
  /** start transforming a given float (e.g. pasted content) */
  start(f) {
    if (this.f) this.commit();
    app.doc.float = f; this.f = f;
    if (app.tool !== this) app.setTool('transform'); else app.invalidate();
  },
  commit() {
    const f = this.f;
    this.f = null;
    if (!f || !app.doc || app.doc.float !== f) return;
    f.smooth = this.s.smooth;
    if (f.isIdentity() && !f.pasted) { app.doc.float = null; app.invalidate(); return; }
    commitFloat(f, f.pasted ? 'h.paste' : 'h.transform');
  },
  cancel() {
    const f = this.f;
    this.f = null;
    if (!f) return;
    app.doc.float = null;
    if (f.pasted && f.onCancel) f.onCancel();
    app.invalidate();
  },
  flip(fx, fy) {
    const f = this.f; if (!f) return;
    if (f.free) { const q = f.free; f.free = fx < 0 ? [q[1], q[0], q[3], q[2]] : [q[3], q[2], q[1], q[0]]; }
    else { f.sx *= fx; f.sy *= fy; }
    app.invalidate();
  },
  rot90() {
    const f = this.f; if (!f) return;
    if (f.free) { const q = f.free; f.free = [q[3], q[0], q[1], q[2]]; } else f.rot += Math.PI / 2;
    app.invalidate();
  },
  handleAt(p) {
    const f = this.f;
    const z = app.doc.view.zoom;
    const q = f.corners();
    const tol = (HANDLE + 3) / z;
    const mids = [0, 1, 2, 3].map((i) => ({ x: (q[i].x + q[(i + 1) % 4].x) / 2, y: (q[i].y + q[(i + 1) % 4].y) / 2 }));
    for (let i = 0; i < 4; i++) if (Math.hypot(p.x - q[i].x, p.y - q[i].y) < tol) return { type: 'corner', i };
    for (let i = 0; i < 4; i++) if (Math.hypot(p.x - mids[i].x, p.y - mids[i].y) < tol) return { type: 'edge', i };
    if (pointInQuad(p, q)) return { type: 'move' };
    for (let i = 0; i < 4; i++) if (Math.hypot(p.x - q[i].x, p.y - q[i].y) < tol * 4) return { type: 'rotate' };
    return { type: 'rotate' };
  },
  down(p) {
    this.ensure();
    const f = this.f; if (!f) return;
    const h = this.handleAt(p);
    this.drag = { h, p0: p, st: { cx: f.cx, cy: f.cy, sx: f.sx, sy: f.sy, rot: f.rot, free: f.free ? f.free.map((c) => ({ ...c })) : null, q: f.corners().map((c) => ({ ...c })) } };
    if (h.type === 'corner' && p.ctrl) { // perspective / distort
      if (!f.free) { f.free = f.corners(); this.drag.st.free = f.free.map((c) => ({ ...c })); }
      this.drag.h.type = 'distort';
    }
  },
  move(p) {
    const d = this.drag, f = this.f;
    if (!d || !f) return;
    const st = d.st;
    const dx = p.x - d.p0.x, dy = p.y - d.p0.y;
    const keep = this.s.keepRatio !== p.shift;
    if (d.h.type === 'move') {
      if (f.free) f.free = st.free.map((c) => ({ x: c.x + dx, y: c.y + dy }));
      else { f.cx = st.cx + dx; f.cy = st.cy + dy; }
    } else if (d.h.type === 'distort') {
      f.free = st.free.map((c) => ({ ...c }));
      f.free[d.h.i] = { x: st.free[d.h.i].x + dx, y: st.free[d.h.i].y + dy };
    } else if (d.h.type === 'rotate') {
      const c = centroid(st.q);
      let a = Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(d.p0.y - c.y, d.p0.x - c.x);
      if (p.shift) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12);
      if (f.free) {
        const ca = Math.cos(a), sa = Math.sin(a);
        f.free = st.free.map((q) => ({ x: c.x + (q.x - c.x) * ca - (q.y - c.y) * sa, y: c.y + (q.x - c.x) * sa + (q.y - c.y) * ca }));
      } else f.rot = st.rot + a;
    } else if (!f.free) {
      // scale in the local frame, anchored at the opposite corner/edge
      const signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      const edgeSigns = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      const sg = d.h.type === 'corner' ? signs[d.h.i] : edgeSigns[d.h.i];
      const c = Math.cos(st.rot), s = Math.sin(st.rot);
      const W0 = f.w * st.sx, H0 = f.h * st.sy;
      // anchor in world coords
      const ax = -sg[0] * W0 / 2, ay = -sg[1] * H0 / 2;
      const anchor = { x: st.cx + ax * c - ay * s, y: st.cy + ax * s + ay * c };
      // pointer in local frame relative to anchor
      const vx = p.x - anchor.x, vy = p.y - anchor.y;
      const lx = vx * c + vy * s, ly = -vx * s + vy * c;
      let nW = sg[0] ? lx * sg[0] : W0, nH = sg[1] ? ly * sg[1] : H0;
      if (keep && d.h.type === 'corner') {
        const k = Math.max(Math.abs(nW / W0), Math.abs(nH / H0));
        nW = W0 * k * Math.sign((nW || 1) / W0); nH = H0 * k * Math.sign((nH || 1) / H0);
      }
      if (Math.abs(nW) < 1) nW = Math.sign(nW || 1);
      if (Math.abs(nH) < 1) nH = Math.sign(nH || 1);
      f.sx = (nW / W0) * st.sx; f.sy = (nH / H0) * st.sy;
      const hx = sg[0] * nW / 2 * (sg[0] ? 1 : 0), hy = sg[1] * nH / 2 * (sg[1] ? 1 : 0);
      // new center = anchor + R*(sg*n/2) for scaled axes, keep center offset for unscaled axis
      const offx = sg[0] ? hx : -ax, offy = sg[1] ? hy : -ay;
      f.cx = anchor.x + offx * c - offy * s; f.cy = anchor.y + offx * s + offy * c;
    } else {
      // free mode edges: move the two corners
      const i = d.h.i, j = (i + 1) % 4;
      f.free = st.free.map((q) => ({ ...q }));
      f.free[i] = { x: st.free[i].x + dx, y: st.free[i].y + dy };
      f.free[j] = { x: st.free[j].x + dx, y: st.free[j].y + dy };
    }
    f.smooth = this.s.smooth;
    app.invalidate();
  },
  up() { this.drag = null; },
  hover(p) {
    if (!this.f) { app.view.c.style.cursor = 'default'; return; }
    const h = this.handleAt(p);
    const cur = { corner: 'nwse-resize', edge: 'ew-resize', move: 'move', rotate: 'alias' }[h.type] || 'default';
    app.view.c.style.cursor = h.type === 'corner' && p.ctrl ? 'crosshair' : cur;
  },
  keydown(e) {
    if (e.key === 'Enter') { this.commit(); return true; }
    if (e.key === 'Escape') { this.cancel(); return true; }
    return false;
  },
  drawOverlay(ctx, M) {
    const f = this.f;
    if (!f || app.doc.float !== f) return;
    const q = f.corners().map((c) => M.transformPoint(new DOMPoint(c.x, c.y)));
    const dpr = app.view.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineWidth = 1.5 * dpr;
    ctx.strokeStyle = '#3b8cff';
    ctx.beginPath(); q.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y))); ctx.closePath(); ctx.stroke();
    const pts = [...q, ...[0, 1, 2, 3].map((i) => ({ x: (q[i].x + q[(i + 1) % 4].x) / 2, y: (q[i].y + q[(i + 1) % 4].y) / 2 }))];
    ctx.fillStyle = '#fff';
    for (const c of pts) { ctx.beginPath(); ctx.rect(c.x - HANDLE * dpr / 2 * 1.2, c.y - HANDLE * dpr / 2 * 1.2, HANDLE * dpr * 1.2, HANDLE * dpr * 1.2); ctx.fill(); ctx.stroke(); }
    const c = centroid(q);
    ctx.beginPath(); ctx.arc(c.x, c.y, 3 * dpr, 0, Math.PI * 2); ctx.stroke();
  },
};
function centroid(q) { return { x: (q[0].x + q[1].x + q[2].x + q[3].x) / 4, y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4 }; }
function pointInQuad(p, q) {
  let inside = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    if ((q[i].y > p.y) !== (q[j].y > p.y) && p.x < ((q[j].x - q[i].x) * (p.y - q[i].y)) / (q[j].y - q[i].y) + q[i].x) inside = !inside;
  }
  return inside;
}
export { clamp };
