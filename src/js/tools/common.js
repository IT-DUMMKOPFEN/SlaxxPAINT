// SlaxxPAINT – helpers shared by tools: paint target, undo session, color sampling
import { app } from '../app.js';
import { canvas, rectUnion, rectClip, hexToRgb, rgbToHex, luma } from '../util.js';
import { snapRegion, pixelEntry } from '../doc.js';
import { setSelection, limitToSelection } from '../selection.js';
import { t } from '../i18n.js';
import { toast } from '../ui/toast.js';
import { getData } from '../pixels.js';

let backupCanvas = null;
function backupOf(src) {
  if (!backupCanvas || backupCanvas.width !== src.width || backupCanvas.height !== src.height) {
    backupCanvas = canvas(src.width, src.height);
  }
  const x = backupCanvas.getContext('2d');
  x.globalCompositeOperation = 'copy';
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = 'source-over';
  return backupCanvas;
}

/**
 * Resolve where painting goes: layer cel, layer mask, or quick-mask selection.
 * returns {canvas, kind, layer} or null (with a toast)
 */
export function paintTarget(silent = false) {
  const doc = app.doc;
  if (!doc) return null;
  if (app.quickMask) {
    const c = canvas(doc.width, doc.height);
    if (doc.sel) c.getContext('2d').drawImage(doc.sel.canvas, 0, 0);
    return { canvas: c, kind: 'quick', layer: null };
  }
  const l = doc.active;
  if (!l) { if (!silent) toast(t('msg.noLayer')); return null; }
  if (l.locked) { if (!silent) toast(t('msg.layerLocked')); return null; }
  if (doc.editMask && l.mask) return { canvas: l.mask, kind: 'mask', layer: l };
  if (l.isGroup) { if (!silent) toast(t('msg.groupSelected')); return null; }
  if (!l.visible && !silent) toast(t('msg.layerHidden'));
  return { canvas: l.cel(doc.frame, true), kind: 'layer', layer: l };
}

/** An editing session on a target: keeps a backup for undo and selection limiting */
export class Session {
  constructor(target, label, opts = {}) {
    this.doc = app.doc;
    this.target = target;
    this.label = label;
    this.rect = null;
    this.limit = opts.limit !== false && !!this.doc.sel && target.kind !== 'quick';
    this.backup = backupOf(target.canvas);
    this.quickOld = null;
    if (target.kind === 'quick') {
      this.quickOld = this.doc.sel;
      this.doc.sel = { ...(this.doc.sel || { bounds: null, path: null }), canvas: target.canvas, path: null, version: Math.random() };
    }
  }
  touch(r) {
    if (!r) return;
    this.rect = rectUnion(this.rect, r);
    if (this.target.kind === 'quick') this.doc.sel.version = Math.random();
    app.invalidate(r);
  }
  finish() {
    const doc = this.doc;
    const r = rectClip(this.rect, doc.width, doc.height);
    if (this.target.kind === 'quick') {
      doc.sel = this.quickOld;
      setSelection(doc, this.target.canvas, this.label);
      app.invalidate();
      return;
    }
    if (!r) return;
    if (this.limit) limitToSelection(doc, this.target.canvas, this.backup, r);
    const before = snapRegion(this.backup, r);
    const layer = this.target.layer, frame = doc.frame, kind = this.target.kind;
    const get = () => (kind === 'mask' ? layer.mask : layer.cel(frame, true));
    doc.history.push(pixelEntry(doc, this.label, get, before, r));
    app.invalidate(r);
    app.emit('layer-pixels', layer);
  }
}

/** For mask targets, black hides and white reveals */
export function maskPaint(hex) {
  const [r, g, b] = hexToRgb(hex);
  return luma(r, g, b) >= 128 ? { op: 'source-over', color: [255, 255, 255] } : { op: 'destination-out', color: [255, 255, 255] };
}

export function sampleColor(x, y, merged = true, radius = 0) {
  const doc = app.doc;
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= doc.width || y >= doc.height) return null;
  doc.updateComposite();
  const src = merged ? doc.composite : doc.active && doc.active.cel();
  if (!src) return null;
  const r = Math.max(0, radius | 0);
  const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r);
  const w = Math.min(doc.width, x + r + 1) - x0, h = Math.min(doc.height, y + r + 1) - y0;
  const d = getData(src, { x: x0, y: y0, w, h }).data;
  let R = 0, G = 0, B = 0, A = 0;
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; R += d[i] * a; G += d[i + 1] * a; B += d[i + 2] * a; A += a; }
  if (!A) return null;
  return rgbToHex(R / A, G / A, B / A);
}

/** integer line */
export function bresenham(x0, y0, x1, y1, plot) {
  x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    plot(x0, y0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

/** shared stroke buffer canvas (doc sized) */
let strokeBuf = null;
export function strokeBuffer(doc) {
  if (!strokeBuf || strokeBuf.width !== doc.width || strokeBuf.height !== doc.height) strokeBuf = canvas(doc.width, doc.height);
  else strokeBuf.getContext('2d').clearRect(0, 0, strokeBuf.width, strokeBuf.height);
  return strokeBuf;
}

/** draw a brush cursor circle in screen space */
export function drawCircleCursor(ctx, M, view, size, extra) {
  const p = view.pointer;
  if (!p || !p.inside) return;
  const dpr = view.dpr;
  const z = app.doc.view.zoom;
  const r = (size / 2) * z * dpr;
  const sx = p.sx * dpr, sy = p.sy * dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.lineWidth = 1.5 * dpr;
  if (r >= 3) {
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.beginPath(); ctx.arc(sx, sy, r + 1 * dpr, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.stroke();
  }
  if (r < 6) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    const k = 6 * dpr;
    ctx.beginPath();
    ctx.moveTo(sx - k, sy); ctx.lineTo(sx - 2 * dpr, sy); ctx.moveTo(sx + 2 * dpr, sy); ctx.lineTo(sx + k, sy);
    ctx.moveTo(sx, sy - k); ctx.lineTo(sx, sy - 2 * dpr); ctx.moveTo(sx, sy + 2 * dpr); ctx.lineTo(sx, sy + k);
    ctx.stroke();
  }
  if (extra) extra(ctx, sx, sy, dpr);
}

export function constrain45(x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const len = Math.hypot(dx, dy);
  return { x: x0 + Math.cos(a) * len, y: y0 + Math.sin(a) * len };
}
