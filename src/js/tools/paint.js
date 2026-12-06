// SlaxxPAINT – painting tools: brush, eraser, pixel pencil, fill, gradient, shapes, eyedropper, retouch
import { app } from '../app.js';
import { canvas, clamp, hexToRgb, lerp, rectFromPoints, rectInflate, luma } from '../util.js';
import { Stroke, stampDab, dabMask, defaultBrush, applyPreset, symmetricPoints } from '../brush.js';
import { Session, paintTarget, maskPaint, sampleColor, bresenham, strokeBuffer, drawCircleCursor, constrain45 } from './common.js';
import { getData, gaussianBlur, regionMask, maskToCanvas, averageColor } from '../pixels.js';
import { getSetting, setSetting } from '../platform.js';
import { toast } from '../ui/toast.js';
import { t } from '../i18n.js';

function saved(id, defaults) {
  const s = { ...defaults, ...(getSetting('tool.' + id, {}) || {}) };
  return s;
}
export function persist(tool) { setSetting('tool.' + (tool.persistKey || tool.id), tool.s); }

function selClip(ctx, r) {
  const doc = app.doc;
  if (!doc.sel || !r) return;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(doc.sel.canvas, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
  ctx.restore();
}

const symOption = { k: 'symmetry', type: 'symmetry' };

// ============================================================ BRUSH (+eraser)
function brushTool(id, opts) {
  const tool = {
    id, group: opts.group, icon: opts.icon, key: opts.key, paints: true, cursor: 'none',
    s: saved(id, opts.defaults),
    lastPoint: null,
    options: opts.options,
    down(p, e) {
      const doc = app.doc;
      if (p.alt && !opts.erase) { const c = sampleColor(p.x, p.y, true); if (c) app.setFg(c, true); return; }
      const target = paintTarget();
      if (!target) return;
      const s = this.s;
      this.session = new Session(target, opts.erase ? 'h.erase' : 'h.paint');
      const useBG = e.button === 2;
      let color = hexToRgb(useBG ? app.bg : app.fg);
      let op = opts.erase ? 'destination-out' : (target.kind === 'layer' && target.layer.alphaLock ? 'source-atop' : 'source-over');
      this.direct = target.kind !== 'layer' || s.mode === 'mix';
      if (target.kind !== 'layer') {
        const mp = opts.erase ? { op: 'destination-out', color: [255, 255, 255] } : maskPaint(useBG ? app.bg : app.fg);
        op = mp.op; color = mp.color;
      }
      this.color = color; this.op = op;
      const tctx = target.canvas.getContext('2d');
      if (this.direct) {
        this.carried = null;
        this.stroke = new Stroke(s, (dab) => {
          let col = this.color;
          if (s.mode === 'mix' && target.kind === 'layer') {
            const avg = averageColor(target.canvas, dab.x, dab.y, Math.max(1, dab.size * 0.35));
            if (avg && avg.a > 0.02) {
              const cur = [avg.r, avg.g, avg.b];
              this.carried = this.carried ? this.carried.map((v, i) => lerp(v, cur[i], 0.35)) : cur;
            }
            if (this.carried) col = this.color.map((v, i) => Math.round(lerp(v, this.carried[i], s.mix ?? 0.5)));
          }
          const r = stampDab(tctx, { ...dab, alpha: dab.alpha * s.opacity }, s, col, op);
          this.session.touch(r);
        });
      } else {
        const buf = strokeBuffer(doc);
        const bctx = buf.getContext('2d');
        doc.preview = { layer: target.layer, canvas: buf, op, opacity: s.opacity };
        this.buf = buf;
        this.stroke = new Stroke(s, (dab) => {
          const r = stampDab(bctx, dab, s, this.color, 'source-over');
          selClip(bctx, r);
          this.session.touch(r);
        });
      }
      if (p.shift && this.lastPoint) {
        this.stroke.begin({ ...this.lastPoint });
        this.stroke.walk(p.x, p.y, p.pressure);
      } else this.stroke.begin(p);
    },
    move(p) { if (this.stroke) this.stroke.add(p); },
    up(p) {
      if (!this.stroke) return;
      this.stroke.end(p);
      this.stroke = null;
      const doc = app.doc;
      if (!this.direct && this.buf) {
        const tctx = this.session.target.canvas.getContext('2d');
        tctx.save();
        tctx.globalAlpha = this.s.opacity;
        tctx.globalCompositeOperation = this.op;
        tctx.drawImage(this.buf, 0, 0);
        tctx.restore();
        doc.preview = null;
        this.buf = null;
      }
      this.session.limit = this.direct && this.session.limit;
      this.session.finish();
      this.session = null;
      this.lastPoint = { x: p.x, y: p.y, pressure: p.pressure };
    },
    deactivate() { if (this.stroke) this.up(app.view.pointer); },
    drawOverlay(ctx, M, view) { drawCircleCursor(ctx, M, view, this.s.size); },
  };
  return tool;
}

const brushOptions = [
  { k: 'preset', type: 'preset' },
  { k: 'size', type: 'range', min: 1, max: 1000, step: 1, log: true, label: 'opt.size', unit: 'px' },
  { k: 'opacity', type: 'range', min: 0.01, max: 1, step: 0.01, pct: true, label: 'opt.opacity' },
  { k: 'flow', type: 'range', min: 0.01, max: 1, step: 0.01, pct: true, label: 'opt.flow', adv: true },
  { k: 'hardness', type: 'range', min: 0, max: 1, step: 0.01, pct: true, label: 'opt.hardness' },
  { k: 'smoothing', type: 'range', min: 0, max: 0.95, step: 0.01, pct: true, label: 'opt.smoothing' },
  { type: 'more', items: [
    { k: 'tip', type: 'select', label: 'opt.tip', options: ['pixel', 'round', 'square', 'bristle', 'wet', 'spray'].map((v) => [v, 'tip.' + v]) },
    { k: 'grain', type: 'select', label: 'opt.grain', options: ['none', 'pencil', 'chalk', 'charcoal', 'canvas'].map((v) => [v, 'grain.' + v]) },
    { k: 'mode', type: 'select', label: 'opt.brushMode', options: [['paint', 'bmode.paint'], ['mix', 'bmode.mix']] },
    { k: 'mix', type: 'range', min: 0, max: 1, step: 0.01, pct: true, label: 'opt.mix' },
    { k: 'spacing', type: 'range', min: 0.01, max: 2, step: 0.01, pct: true, label: 'opt.spacing' },
    { k: 'roundness', type: 'range', min: 0.05, max: 1, step: 0.01, pct: true, label: 'opt.roundness' },
    { k: 'angle', type: 'range', min: -180, max: 180, step: 1, label: 'opt.angle', unit: '°' },
    { k: 'scatter', type: 'range', min: 0, max: 2, step: 0.01, pct: true, label: 'opt.scatter' },
    { k: 'angleJitter', type: 'range', min: 0, max: 1, step: 0.01, pct: true, label: 'opt.angleJitter' },
    { k: 'sizeJitter', type: 'range', min: 0, max: 1, step: 0.01, pct: true, label: 'opt.sizeJitter' },
    { k: 'minSize', type: 'range', min: 0, max: 1, step: 0.01, pct: true, label: 'opt.minSize' },
    { k: 'pressureGamma', type: 'range', min: 0.3, max: 3, step: 0.05, label: 'opt.pressureCurve' },
    { k: 'sizePressure', type: 'check', label: 'opt.sizePressure' },
    { k: 'opacityPressure', type: 'check', label: 'opt.opacityPressure' },
    { k: 'followDirection', type: 'check', label: 'opt.followDirection' },
    { k: 'buildup', type: 'check', label: 'opt.buildup' },
  ] },
  symOption,
];

export const brush = brushTool('brush', {
  group: 'brush', icon: 'brush', key: 'B',
  defaults: (() => { const d = defaultBrush(); applyPreset(d, 'hardRound'); return d; })(),
  options: brushOptions,
});
// "Pixelart" brush tip: exact pixels without anti-aliasing (uses the pixel pencil engine)
{
  const bd = brush.down, bm = brush.move, bu = brush.up, bo = brush.drawOverlay;
  const px = () => brush.s.tip === 'pixel';
  brush.down = function (p, e) {
    if (px() && !p.alt) { this.pixelStroke = true; return pencil.down.call(pencil, p, e, { erase: false, size: Math.max(1, Math.round(this.s.size)), opacity: this.s.opacity, shape: this.s.roundness < 1 ? 'round' : 'square', pixelPerfect: true }); }
    this.pixelStroke = false;
    return bd.call(this, p, e);
  };
  brush.move = function (p, e) { return this.pixelStroke ? pencil.move.call(pencil, p, e) : bm.call(this, p, e); };
  brush.up = function (p, e) { if (this.pixelStroke) { this.pixelStroke = false; return pencil.up.call(pencil, p, e); } return bu.call(this, p, e); };
  brush.drawOverlay = function (ctx, M, view) { return px() ? pixelCursor(ctx, M, view, Math.max(1, Math.round(this.s.size)), 'square') : bo.call(this, ctx, M, view); };
}

export const eraser = (() => {
  const base = brushTool('eraser', {
    group: 'eraser', icon: 'eraser', key: 'E', erase: true,
    defaults: { ...defaultBrush(), size: 30, hardness: 0.8, pixel: false, pixelSize: 1 },
    options: [
      { k: 'pixel', type: 'check', label: 'opt.pixelEraser' },
      { k: 'size', type: 'range', min: 1, max: 1000, step: 1, log: true, label: 'opt.size', unit: 'px' },
      { k: 'opacity', type: 'range', min: 0.01, max: 1, step: 0.01, pct: true, label: 'opt.opacity' },
      { k: 'hardness', type: 'range', min: 0, max: 1, step: 0.01, pct: true, label: 'opt.hardness' },
      { k: 'flow', type: 'range', min: 0.01, max: 1, step: 0.01, pct: true, label: 'opt.flow', adv: true },
      { k: 'sizePressure', type: 'check', label: 'opt.sizePressure', adv: true },
      symOption,
    ],
  });
  // pixel eraser delegates to the pencil implementation
  const bd = base.down, bm = base.move, bu = base.up, bo = base.drawOverlay;
  base.down = function (p, e) { if (this.s.pixel) return pencil.down.call(pencil, p, e, { erase: true, size: Math.max(1, Math.round(this.s.size)), opacity: this.s.opacity }); return bd.call(this, p, e); };
  base.move = function (p, e) { if (this.s.pixel) return pencil.move.call(pencil, p, e); return bm.call(this, p, e); };
  base.up = function (p, e) { if (this.s.pixel) return pencil.up.call(pencil, p, e); return bu.call(this, p, e); };
  base.drawOverlay = function (ctx, M, view) {
    if (this.s.pixel) return pixelCursor(ctx, M, view, Math.max(1, Math.round(this.s.size)), 'square');
    return bo.call(this, ctx, M, view);
  };
  return base;
})();

// ============================================================ PIXEL PENCIL
function pixelOffsets(size, shape) {
  const out = [];
  const o = Math.floor((size - 1) / 2);
  const r = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (shape === 'round' && size > 2) {
      const dx = x + 0.5 - r, dy = y + 0.5 - r;
      if (dx * dx + dy * dy > r * r + 0.25) continue;
    }
    out.push([x - o, y - o]);
  }
  return out;
}
function pixelCursor(ctx, M, view, size, shape) {
  const p = view.pointer;
  if (!p || !p.inside) return;
  const o = Math.floor((size - 1) / 2);
  const x = Math.floor(p.x) - o, y = Math.floor(p.y) - o;
  ctx.setTransform(M);
  const z = app.doc.view.zoom;
  ctx.lineWidth = 1 / z;
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.strokeRect(x - 1 / z, y - 1 / z, size + 2 / z, size + 2 / z);
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.strokeRect(x, y, size, size);
  if (size * z < 6) drawCircleCursor(ctx, M, view, 0);
}

export const pencil = {
  id: 'pencil', group: 'pencil', icon: 'pencil', key: 'N', paints: true, cursor: 'none',
  s: saved('pencil', { size: 1, shape: 'square', pixelPerfect: true, opacity: 1 }),
  options: [
    { k: 'size', type: 'range', min: 1, max: 64, step: 1, label: 'opt.size', unit: 'px' },
    { k: 'shape', type: 'seg', label: 'opt.shape', options: [['square', 'shape.square'], ['round', 'shape.round']] },
    { k: 'pixelPerfect', type: 'check', label: 'opt.pixelPerfect' },
    { k: 'opacity', type: 'range', min: 0.01, max: 1, step: 0.01, pct: true, label: 'opt.opacity' },
    symOption,
  ],
  lastPoint: null,
  down(p, e, over) {
    if (p.alt && !over) { const c = sampleColor(p.x, p.y, true); if (c) app.setFg(c, true); return; }
    const target = paintTarget();
    if (!target) return;
    const doc = app.doc;
    const cfg = over || { erase: false, size: this.s.size, opacity: this.s.opacity };
    this.cfg = cfg;
    this.session = new Session(target, cfg.erase ? 'h.erase' : 'h.pencil');
    let color = e && e.button === 2 ? app.bg : app.fg;
    let op = cfg.erase ? 'destination-out' : (target.kind === 'layer' && target.layer.alphaLock ? 'source-atop' : 'source-over');
    if (target.kind !== 'layer') { const mp = cfg.erase ? { op: 'destination-out', color: [255, 255, 255] } : maskPaint(color); op = mp.op; color = '#ffffff'; }
    this.op = op;
    const buf = strokeBuffer(doc);
    this.buf = buf;
    this.bctx = buf.getContext('2d');
    this.bctx.fillStyle = color;
    this.offsets = pixelOffsets(cfg.size, cfg.shape || (over ? 'square' : this.s.shape));
    this.pts = [];
    this.direct = target.kind !== 'layer';
    if (!this.direct) doc.preview = { layer: target.layer, canvas: buf, op, opacity: cfg.opacity };
    this.prev = null;
    const start = p.shift && this.lastPoint ? this.lastPoint : { x: Math.floor(p.x), y: Math.floor(p.y) };
    this.lineTo(start.x, start.y, true);
    if (p.shift && this.lastPoint) this.lineTo(Math.floor(p.x), Math.floor(p.y));
  },
  plot(x, y) {
    const pts = symmetricPoints(x + 0.5, y + 0.5);
    let r = null;
    for (const q of pts) {
      const px = Math.floor(q.x), py = Math.floor(q.y);
      for (const [ox, oy] of this.offsets) this.bctx.fillRect(px + ox, py + oy, 1, 1);
      const rr = { x: px - this.cfg.size, y: py - this.cfg.size, w: this.cfg.size * 2 + 1, h: this.cfg.size * 2 + 1 };
      r = r ? { x: Math.min(r.x, rr.x), y: Math.min(r.y, rr.y), w: Math.max(r.x + r.w, rr.x + rr.w) - Math.min(r.x, rr.x), h: Math.max(r.y + r.h, rr.y + rr.h) - Math.min(r.y, rr.y) } : rr;
    }
    if (app.doc.sel) selClip(this.bctx, r);
    this.session.touch(r);
  },
  perfect(x, y) {
    // pixel-perfect: drop the middle pixel of an L-shaped corner
    const pts = this.pts;
    pts.push([x, y]);
    if (pts.length >= 3 && this.cfg.size === 1 && (this.cfg.pixelPerfect ?? this.s.pixelPerfect) && app.symmetry.mode === 'off' && !this.cfg.erase) {
      const [a, b, c] = pts.slice(-3);
      const adj = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) === 1;
      if (adj(a, b) && adj(b, c) && Math.abs(a[0] - c[0]) === 1 && Math.abs(a[1] - c[1]) === 1) {
        if (!pts.slice(0, -3).some((q) => q[0] === b[0] && q[1] === b[1])) {
          this.bctx.clearRect(b[0], b[1], 1, 1);
          this.session.touch({ x: b[0], y: b[1], w: 1, h: 1 });
        }
        pts.splice(pts.length - 2, 1);
      }
    }
    this.plot(x, y);
  },
  lineTo(x, y, first) {
    if (first || !this.prev) { this.prev = { x, y }; this.perfect(x, y); return; }
    if (this.prev.x === x && this.prev.y === y) return;
    let skip = true;
    bresenham(this.prev.x, this.prev.y, x, y, (px, py) => { if (skip) { skip = false; return; } this.perfect(px, py); });
    this.prev = { x, y };
  },
  move(p) { if (this.session) this.lineTo(Math.floor(p.x), Math.floor(p.y)); },
  up(p) {
    if (!this.session) return;
    const doc = app.doc;
    const tctx = this.session.target.canvas.getContext('2d');
    tctx.save();
    tctx.globalAlpha = this.cfg.opacity;
    tctx.globalCompositeOperation = this.op;
    tctx.drawImage(this.buf, 0, 0);
    tctx.restore();
    doc.preview = null;
    this.session.limit = false;
    this.session.finish();
    this.session = null;
    this.lastPoint = { x: Math.floor(p.x), y: Math.floor(p.y) };
  },
  drawOverlay(ctx, M, view) { pixelCursor(ctx, M, view, this.s.size, this.s.shape); },
};

// ============================================================ FILL
export const bucket = {
  id: 'bucket', group: 'fill', icon: 'bucket', key: 'G', cursor: 'crosshair',
  s: saved('bucket', { tolerance: 12, contiguous: true, sampleMerged: false, aa: false, opacity: 1 }),
  options: [
    { k: 'tolerance', type: 'range', min: 0, max: 100, step: 1, label: 'opt.tolerance' },
    { k: 'contiguous', type: 'check', label: 'opt.contiguous' },
    { k: 'sampleMerged', type: 'check', label: 'opt.sampleMerged' },
    { k: 'aa', type: 'check', label: 'opt.antialias' },
    { k: 'opacity', type: 'range', min: 0.01, max: 1, step: 0.01, pct: true, label: 'opt.opacity' },
  ],
  down(p, e) {
    const doc = app.doc;
    if (p.x < 0 || p.y < 0 || p.x >= doc.width || p.y >= doc.height) return;
    const target = paintTarget();
    if (!target) return;
    const s = this.s;
    doc.updateComposite();
    const src = s.sampleMerged ? doc.composite : target.canvas;
    const m = regionMask(getData(src), p.x, p.y, s.tolerance, s.contiguous);
    const mc = maskToCanvas(m, doc.width, doc.height);
    if (s.aa) { const img = getData(mc); gaussianBlur(img, 1, true); mc.getContext('2d').putImageData(img, 0, 0); }
    const session = new Session(target, 'h.fill', { limit: false });
    let color = e.button === 2 ? app.bg : app.fg;
    let op = target.kind === 'layer' && target.layer.alphaLock ? 'source-atop' : 'source-over';
    if (target.kind !== 'layer') { const mp = maskPaint(color); op = mp.op; color = '#ffffff'; }
    const fill = canvas(doc.width, doc.height), fx = fill.getContext('2d');
    fx.fillStyle = color; fx.fillRect(0, 0, fill.width, fill.height);
    fx.globalCompositeOperation = 'destination-in'; fx.drawImage(mc, 0, 0);
    if (doc.sel) fx.drawImage(doc.sel.canvas, 0, 0);
    const tctx = target.canvas.getContext('2d');
    tctx.save(); tctx.globalAlpha = s.opacity; tctx.globalCompositeOperation = op; tctx.drawImage(fill, 0, 0); tctx.restore();
    session.touch({ x: 0, y: 0, w: doc.width, h: doc.height });
    session.finish();
  },
};

// ============================================================ GRADIENT
const hasConic = typeof CanvasRenderingContext2D !== 'undefined' && !!CanvasRenderingContext2D.prototype.createConicGradient;
export const gradient = {
  id: 'gradient', group: 'fill', icon: 'gradient', key: 'G', cursor: 'crosshair',
  s: saved('gradient', { type: 'linear', colors: 'fgbg', opacity: 1, reverse: false }),
  options: [
    { k: 'type', type: 'seg', label: 'opt.gradType', options: [['linear', 'grad.linear'], ['radial', 'grad.radial'], ['reflected', 'grad.reflected'], ...(hasConic ? [['conic', 'grad.conic']] : [])] },
    { k: 'colors', type: 'select', label: 'opt.gradColors', options: [['fgbg', 'grad.fgbg'], ['fgtr', 'grad.fgtr'], ['rainbow', 'grad.rainbow']] },
    { k: 'reverse', type: 'check', label: 'opt.reverse' },
    { k: 'opacity', type: 'range', min: 0.01, max: 1, step: 0.01, pct: true, label: 'opt.opacity' },
  ],
  render(ctx, a, b, w, h) {
    const s = this.s;
    let g;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    if (s.type === 'radial') g = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, len);
    else if (s.type === 'conic') g = ctx.createConicGradient(Math.atan2(b.y - a.y, b.x - a.x), a.x, a.y);
    else if (s.type === 'reflected') g = ctx.createLinearGradient(2 * a.x - b.x, 2 * a.y - b.y, b.x, b.y);
    else g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    let stops;
    const fg = app.fg, bg = app.bg;
    if (s.colors === 'fgtr') { const [r, gg, bb] = hexToRgb(fg); stops = [fg, `rgba(${r},${gg},${bb},0)`]; }
    else if (s.colors === 'rainbow') stops = ['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ff0000'];
    else stops = [fg, bg];
    if (s.reverse) stops = [...stops].reverse();
    if (s.type === 'reflected') stops = [...[...stops].reverse(), ...stops.slice(1)];
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  },
  down(p) {
    const target = paintTarget();
    if (!target) return;
    const doc = app.doc;
    this.target = target;
    this.a = { x: p.x, y: p.y }; this.b = { x: p.x, y: p.y };
    this.buf = strokeBuffer(doc);
    if (target.kind === 'layer') doc.preview = { layer: target.layer, canvas: this.buf, op: target.layer.alphaLock ? 'source-atop' : 'source-over', opacity: this.s.opacity };
  },
  move(p) {
    if (!this.a) return;
    this.b = p.shift ? constrain45(this.a.x, this.a.y, p.x, p.y) : { x: p.x, y: p.y };
    const doc = app.doc;
    const bx = this.buf.getContext('2d');
    this.render(bx, this.a, this.b, doc.width, doc.height);
    if (doc.sel) selClip(bx, { x: 0, y: 0, w: doc.width, h: doc.height });
    app.invalidate();
  },
  up(p) {
    if (!this.a) return;
    this.move(p);
    const doc = app.doc;
    const target = this.target;
    const session = new Session(target, 'h.gradient', { limit: false });
    const tctx = target.canvas.getContext('2d');
    tctx.save();
    tctx.globalAlpha = this.s.opacity;
    if (target.kind === 'layer') tctx.globalCompositeOperation = target.layer.alphaLock ? 'source-atop' : 'source-over';
    else {
      // masks: gradient luminance becomes mask alpha
      const img = getData(this.buf), d = img.data;
      for (let i = 0; i < d.length; i += 4) { const l = luma(d[i], d[i + 1], d[i + 2]) * (d[i + 3] / 255); d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = l; }
      this.buf.getContext('2d').putImageData(img, 0, 0);
      tctx.globalCompositeOperation = 'copy';
    }
    tctx.drawImage(this.buf, 0, 0);
    tctx.restore();
    doc.preview = null;
    session.touch({ x: 0, y: 0, w: doc.width, h: doc.height });
    session.finish();
    this.a = null;
  },
  drawOverlay(ctx, M) {
    if (!this.a) return;
    ctx.setTransform(M);
    const z = app.doc.view.zoom;
    ctx.lineWidth = 2 / z; ctx.strokeStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(this.a.x, this.a.y); ctx.lineTo(this.b.x, this.b.y); ctx.stroke();
    ctx.fillStyle = '#3b8cff';
    for (const q of [this.a, this.b]) { ctx.beginPath(); ctx.arc(q.x, q.y, 5 / z, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  },
};

// ============================================================ SHAPES
const shapeSettings = saved('shapes', { fill: 'stroke', width: 3, aa: true, opacity: 1 });
function plotEllipse(cx, cy, rx, ry, cb) {
  // midpoint ellipse, integer
  let x = 0, y = ry;
  const rx2 = rx * rx, ry2 = ry * ry;
  let d1 = ry2 - rx2 * ry + 0.25 * rx2;
  let dx = 2 * ry2 * x, dy = 2 * rx2 * y;
  const pts = [];
  while (dx < dy) {
    pts.push([x, y]);
    if (d1 < 0) { x++; dx += 2 * ry2; d1 += dx + ry2; } else { x++; y--; dx += 2 * ry2; dy -= 2 * rx2; d1 += dx - dy + ry2; }
  }
  let d2 = ry2 * (x + 0.5) * (x + 0.5) + rx2 * (y - 1) * (y - 1) - rx2 * ry2;
  while (y >= 0) {
    pts.push([x, y]);
    if (d2 > 0) { y--; dy -= 2 * rx2; d2 += rx2 - dy; } else { y--; x++; dx += 2 * ry2; dy -= 2 * rx2; d2 += dx - dy + rx2; }
  }
  for (const [px, py] of pts) cb(cx, cy, px, py);
}
function shapeTool(id, icon) {
  return {
    id, group: 'shape', icon, key: 'U', cursor: 'crosshair', paints: true,
    s: shapeSettings,
    options: [
      ...(id !== 'line' ? [{ k: 'fill', type: 'seg', label: 'opt.fillMode', options: [['stroke', 'fill.stroke'], ['fill', 'fill.fill'], ['both', 'fill.both']] }] : []),
      { k: 'width', type: 'range', min: 1, max: 200, step: 1, label: 'opt.lineWidth', unit: 'px' },
      { k: 'aa', type: 'check', label: 'opt.antialias' },
      { k: 'opacity', type: 'range', min: 0.01, max: 1, step: 0.01, pct: true, label: 'opt.opacity' },
    ],
    persistKey: 'shapes',
    down(p) {
      const target = paintTarget();
      if (!target) return;
      this.target = target;
      const aa = this.s.aa;
      this.a = aa ? { x: p.x, y: p.y } : { x: Math.floor(p.x), y: Math.floor(p.y) };
      this.b = { ...this.a };
      this.buf = strokeBuffer(app.doc);
      if (target.kind === 'layer') app.doc.preview = { layer: target.layer, canvas: this.buf, op: target.layer.alphaLock ? 'source-atop' : 'source-over', opacity: this.s.opacity };
    },
    geometry(p) {
      const aa = this.s.aa;
      let bx = aa ? p.x : Math.floor(p.x), by = aa ? p.y : Math.floor(p.y);
      let ax = this.a.x, ay = this.a.y;
      if (id === 'line') {
        if (p.shift) { const c = constrain45(ax, ay, bx, by); bx = c.x; by = c.y; if (!aa) { bx = Math.round(bx); by = Math.round(by); } }
        return { ax, ay, bx, by };
      }
      if (p.shift) {
        const d = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
        bx = ax + Math.sign(bx - ax || 1) * d; by = ay + Math.sign(by - ay || 1) * d;
      }
      if (p.alt) { ax = 2 * this.a.x - bx; ay = 2 * this.a.y - by; }
      return { ax, ay, bx, by };
    },
    draw(g) {
      const doc = app.doc, s = this.s;
      const bx = this.buf.getContext('2d');
      bx.clearRect(0, 0, doc.width, doc.height);
      let stroke = app.fg, fill = s.fill === 'both' ? app.bg : app.fg;
      if (this.target.kind !== 'layer') { stroke = fill = '#ffffff'; }
      bx.fillStyle = fill; bx.strokeStyle = stroke; bx.lineWidth = s.width; bx.lineCap = 'round'; bx.lineJoin = 'round';
      const doFill = id !== 'line' && (s.fill === 'fill' || s.fill === 'both');
      const doStroke = id === 'line' || s.fill === 'stroke' || s.fill === 'both';
      if (s.aa) {
        bx.beginPath();
        if (id === 'line') { bx.moveTo(g.ax, g.ay); bx.lineTo(g.bx, g.by); }
        else if (id === 'rect') bx.rect(Math.min(g.ax, g.bx), Math.min(g.ay, g.by), Math.abs(g.bx - g.ax), Math.abs(g.by - g.ay));
        else bx.ellipse((g.ax + g.bx) / 2, (g.ay + g.by) / 2, Math.abs(g.bx - g.ax) / 2, Math.abs(g.by - g.ay) / 2, 0, 0, Math.PI * 2);
        if (doFill) bx.fill();
        if (doStroke) bx.stroke();
      } else {
        const w = Math.max(1, Math.round(s.width));
        const offs = pixelOffsets(w, 'round');
        const pen = (x, y, col) => { bx.fillStyle = col; for (const [ox, oy] of offs) bx.fillRect(x + ox, y + oy, 1, 1); };
        const x0 = Math.min(g.ax, g.bx), y0 = Math.min(g.ay, g.by), x1 = Math.max(g.ax, g.bx), y1 = Math.max(g.ay, g.by);
        if (id === 'line') bresenham(g.ax, g.ay, g.bx, g.by, (x, y) => pen(x, y, stroke));
        else if (id === 'rect') {
          if (doFill) { bx.fillStyle = fill; bx.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1); }
          if (doStroke) { bx.fillStyle = stroke; for (let i = 0; i < w; i++) { bx.fillRect(x0 + i, y0 + i, x1 - x0 + 1 - 2 * i, 1); bx.fillRect(x0 + i, y1 - i, x1 - x0 + 1 - 2 * i, 1); bx.fillRect(x0 + i, y0 + i, 1, y1 - y0 + 1 - 2 * i); bx.fillRect(x1 - i, y0 + i, 1, y1 - y0 + 1 - 2 * i); } }
        } else {
          const rx = (x1 - x0) / 2, ry = (y1 - y0) / 2, cx = x0 + rx, cy = y0 + ry;
          if (rx < 0.5 || ry < 0.5) { bx.fillStyle = stroke; bx.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1); }
          else {
            const rows = new Map();
            plotEllipse(0, 0, Math.round(rx), Math.round(ry), (_, __, px, py) => {
              for (const sy of [py, -py]) { const v = rows.get(sy); rows.set(sy, v == null ? px : Math.max(v, px)); }
            });
            const ox = cx - Math.round(rx), oy = cy - Math.round(ry);
            const RX = Math.round(rx), RY = Math.round(ry);
            if (doFill) { bx.fillStyle = fill; for (const [yy, xx] of rows) bx.fillRect(Math.floor(ox + RX - xx), Math.floor(oy + RY + yy), xx * 2 + 1, 1); }
            if (doStroke) {
              const sw = Math.max(1, w);
              plotEllipse(0, 0, RX, RY, (_, __, px, py) => {
                for (const [sx, sy] of [[px, py], [-px, py], [px, -py], [-px, -py]]) {
                  const X = Math.floor(ox + RX + sx), Y = Math.floor(oy + RY + sy);
                  if (sw === 1) { bx.fillStyle = stroke; bx.fillRect(X, Y, 1, 1); } else pen(X, Y, stroke);
                }
              });
            }
          }
        }
      }
      if (doc.sel) selClip(bx, { x: 0, y: 0, w: doc.width, h: doc.height });
    },
    move(p) {
      if (!this.a) return;
      this.g = this.geometry(p);
      this.draw(this.g);
      app.invalidate();
    },
    up(p) {
      if (!this.a) return;
      this.move(p);
      const doc = app.doc, target = this.target;
      const session = new Session(target, 'h.shape', { limit: false });
      const tctx = target.canvas.getContext('2d');
      tctx.save();
      tctx.globalAlpha = this.s.opacity;
      tctx.globalCompositeOperation = target.kind === 'layer' ? (target.layer.alphaLock ? 'source-atop' : 'source-over') : (maskPaint(app.fg).op);
      tctx.drawImage(this.buf, 0, 0);
      tctx.restore();
      doc.preview = null;
      const g = this.g || { ax: this.a.x, ay: this.a.y, bx: this.a.x, by: this.a.y };
      session.touch(rectInflate(rectFromPoints(g.ax, g.ay, g.bx, g.by), this.s.width + 4));
      session.finish();
      this.a = null; this.g = null;
    },
    drawOverlay(ctx, M, view) { if (!this.a) drawCircleCursor(ctx, M, view, 0); },
  };
}
export const line = shapeTool('line', 'line');
export const rect = shapeTool('rect', 'rect');
export const ellipse = shapeTool('ellipse', 'ellipse');

// ============================================================ EYEDROPPER
export const picker = {
  id: 'picker', group: 'picker', icon: 'picker', key: 'I', cursor: 'crosshair',
  s: saved('picker', { merged: true, radius: 0 }),
  options: [
    { k: 'merged', type: 'check', label: 'opt.sampleMerged' },
    { k: 'radius', type: 'select', label: 'opt.sampleSize', options: [[0, 'sample.1'], [1, 'sample.3'], [2, 'sample.5']] },
  ],
  pick(p, e) {
    const c = sampleColor(p.x, p.y, this.s.merged, +this.s.radius);
    if (!c) return;
    if (e && e.button === 2) app.setBg(c); else app.setFg(c);
    this.last = c;
  },
  down(p, e) { this.dragging = true; this.btn = e.button; this.pick(p, e); },
  move(p) { if (this.dragging) this.pick(p, { button: this.btn }); },
  up() { this.dragging = false; if (this.last) app.addRecent(this.last); },
  drawOverlay(ctx, M, view) {
    const p = view.pointer;
    if (!p || !p.inside || !this.dragging) return;
    const dpr = view.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineWidth = 8 * dpr;
    ctx.strokeStyle = this.btn === 2 ? app.bg : app.fg;
    ctx.beginPath(); ctx.arc(p.sx * dpr, p.sy * dpr, 34 * dpr, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1.5 * dpr; ctx.strokeStyle = '#fff';
    ctx.beginPath(); ctx.arc(p.sx * dpr, p.sy * dpr, 39 * dpr, 0, Math.PI * 2); ctx.stroke();
  },
};

// ============================================================ RETOUCH (direct, per dab)
function retouchTool(id, icon, key, defaults, extraOptions, dabFn, label) {
  return {
    id, group: opts2group(id), icon, key, paints: true, cursor: 'none',
    s: saved(id, { size: 40, hardness: 0.5, strength: 0.5, spacing: 0.15, sizePressure: true, minSize: 0.3, smoothing: 0.1, ...defaults }),
    options: [
      { k: 'size', type: 'range', min: 1, max: 500, step: 1, log: true, label: 'opt.size', unit: 'px' },
      { k: 'hardness', type: 'range', min: 0, max: 1, step: 0.01, pct: true, label: 'opt.hardness' },
      { k: 'strength', type: 'range', min: 0.01, max: 1, step: 0.01, pct: true, label: 'opt.strength' },
      ...extraOptions,
      { k: 'sizePressure', type: 'check', label: 'opt.sizePressure', adv: true },
    ],
    down(p, e) {
      if (this.prepare && this.prepare(p, e) === false) return;
      const target = paintTarget();
      if (!target) return;
      if (target.kind !== 'layer' && id !== 'clone') { toast(t('msg.notOnMask')); return; }
      this.session = new Session(target, label);
      const tctx = target.canvas.getContext('2d', { willReadFrequently: true });
      this.state = { first: true };
      if (this.begin) this.begin(p, target);
      this.stroke = new Stroke({ ...this.s, flow: 1 }, (dab) => {
        const m = dabMask(dab, this.s);
        const r = dabFn.call(this, tctx, target, dab, m, this.state);
        this.state.first = false;
        if (r !== false) this.session.touch({ x: m.x - 1, y: m.y - 1, w: m.d + 2, h: m.d + 2 });
      }, { catchUp: false });
      this.stroke.begin(p);
    },
    move(p) { if (this.stroke) this.stroke.add(p); },
    up(p) {
      if (!this.stroke) return;
      this.stroke.end(p); this.stroke = null;
      this.session.finish(); this.session = null;
      if (this.end) this.end();
    },
    drawOverlay(ctx, M, view) {
      drawCircleCursor(ctx, M, view, this.s.size);
      if (this.overlay) this.overlay(ctx, M, view);
    },
  };
}
function opts2group(id) {
  return { smudge: 'smudge', blur: 'smudge', sharpen: 'smudge', dodge: 'dodge', burn: 'dodge', sponge: 'dodge', clone: 'clone', heal: 'clone', redeye: 'clone' }[id];
}
function regionCanvas(src, x, y, d) {
  const c = canvas(d, d);
  c.getContext('2d').drawImage(src, x, y, d, d, 0, 0, d, d);
  return c;
}
function applyMasked(tctx, patch, m, alpha) {
  const px = patch.getContext('2d');
  px.globalCompositeOperation = 'destination-in';
  px.drawImage(m.c, 0, 0);
  tctx.save();
  tctx.globalAlpha = clamp(alpha, 0, 1);
  tctx.drawImage(patch, m.x, m.y);
  tctx.restore();
}

export const smudge = retouchTool('smudge', 'smudge', 'R', { strength: 0.6, spacing: 0.1 }, [], function (tctx, target, dab, m, st) {
  if (st.first || !st.carried || st.carried.width !== m.d) {
    const prev = st.carried;
    st.carried = regionCanvas(target.canvas, m.x, m.y, m.d);
    if (prev) st.carried.getContext('2d').drawImage(prev, 0, 0, m.d, m.d);
    if (st.first) return false;
  }
  const patch = canvas(m.d, m.d);
  patch.getContext('2d').drawImage(st.carried, 0, 0);
  applyMasked(tctx, patch, m, this.s.strength * (0.3 + 0.7 * dab.pressure));
  const cx = st.carried.getContext('2d');
  cx.save(); cx.globalAlpha = 1 - this.s.strength * 0.85;
  cx.drawImage(target.canvas, m.x, m.y, m.d, m.d, 0, 0, m.d, m.d);
  cx.restore();
}, 'h.smudge');

export const blurBrush = retouchTool('blur', 'blurdrop', null, { strength: 0.6 }, [], function (tctx, target, dab, m) {
  const pad = 4;
  const r = { x: m.x - pad, y: m.y - pad, w: m.d + pad * 2, h: m.d + pad * 2 };
  const img = target.canvas.getContext('2d', { willReadFrequently: true }).getImageData(r.x, r.y, r.w, r.h);
  gaussianBlur(img, Math.max(1.5, m.d * 0.06));
  const c = canvas(r.w, r.h); c.getContext('2d').putImageData(img, 0, 0);
  const patch = canvas(m.d, m.d); patch.getContext('2d').drawImage(c, -pad, -pad);
  applyMasked(tctx, patch, m, this.s.strength);
}, 'h.blur');

export const sharpenBrush = retouchTool('sharpen', 'sharpen', null, { strength: 0.3 }, [], function (tctx, target, dab, m) {
  const pad = 4;
  const r = { x: m.x - pad, y: m.y - pad, w: m.d + pad * 2, h: m.d + pad * 2 };
  const ctx = target.canvas.getContext('2d', { willReadFrequently: true });
  const orig = ctx.getImageData(r.x, r.y, r.w, r.h);
  const bl = new ImageData(new Uint8ClampedArray(orig.data), r.w, r.h);
  gaussianBlur(bl, 2);
  const o = orig.data, b = bl.data, k = 1.5;
  for (let i = 0; i < o.length; i += 4) for (let c = 0; c < 3; c++) o[i + c] = o[i + c] + (o[i + c] - b[i + c]) * k;
  const c = canvas(r.w, r.h); c.getContext('2d').putImageData(orig, 0, 0);
  const patch = canvas(m.d, m.d); patch.getContext('2d').drawImage(c, -pad, -pad);
  applyMasked(tctx, patch, m, this.s.strength);
}, 'h.sharpen');

function toneWeight(l, range) {
  if (range === 'shadows') return clamp(1 - l / 160, 0, 1);
  if (range === 'highlights') return clamp((l - 95) / 160, 0, 1);
  return 1 - Math.abs(l - 128) / 128;
}
const rangeOpt = { k: 'range', type: 'select', label: 'opt.range', options: [['shadows', 'range.shadows'], ['midtones', 'range.midtones'], ['highlights', 'range.highlights']] };
function toneDab(dodge) {
  return function (tctx, target, dab, m) {
    const ctx = target.canvas.getContext('2d', { willReadFrequently: true });
    const img = ctx.getImageData(m.x, m.y, m.d, m.d);
    const d = img.data, k = this.s.strength * 0.25;
    for (let i = 0; i < d.length; i += 4) {
      const l = luma(d[i], d[i + 1], d[i + 2]);
      const w = toneWeight(l, this.s.range) * k;
      for (let c = 0; c < 3; c++) d[i + c] = dodge ? d[i + c] + (255 - d[i + c]) * w : d[i + c] * (1 - w);
    }
    const patch = canvas(m.d, m.d); patch.getContext('2d').putImageData(img, 0, 0);
    applyMasked(tctx, patch, m, 1);
  };
}
export const dodge = retouchTool('dodge', 'dodge', 'O', { strength: 0.4, range: 'midtones' }, [rangeOpt], toneDab(true), 'h.dodge');
export const burn = retouchTool('burn', 'burn', null, { strength: 0.4, range: 'midtones' }, [rangeOpt], toneDab(false), 'h.burn');
export const sponge = retouchTool('sponge', 'sponge', null, { strength: 0.4, saturate: false }, [{ k: 'saturate', type: 'check', label: 'opt.saturate' }], function (tctx, target, dab, m) {
  const ctx = target.canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(m.x, m.y, m.d, m.d);
  const d = img.data, k = this.s.strength * 0.2 * (this.s.saturate ? 1 : -1);
  for (let i = 0; i < d.length; i += 4) {
    const l = luma(d[i], d[i + 1], d[i + 2]);
    for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (d[i + c] - l) * k;
  }
  const patch = canvas(m.d, m.d); patch.getContext('2d').putImageData(img, 0, 0);
  applyMasked(tctx, patch, m, 1);
}, 'h.sponge');

// clone + heal
function cloneLike(id, icon, key, heal) {
  const tool = retouchTool(id, icon, key, { strength: 1, hardness: heal ? 0.3 : 0.6, aligned: true, merged: false },
    [{ k: 'aligned', type: 'check', label: 'opt.aligned' }, { k: 'merged', type: 'check', label: 'opt.sampleMerged' }],
    function (tctx, target, dab, m, st) {
      if (!st.offset) return false;
      const src = st.source;
      const sx = m.x + st.offset.x, sy = m.y + st.offset.y;
      const patch = regionCanvas(src, sx, sy, m.d);
      if (heal) {
        const a = averageColor(patch, m.d / 2, m.d / 2, m.d / 2);
        const b = averageColor(target.canvas, dab.x, dab.y, m.d / 2);
        if (a && b && a.a > 0.05 && b.a > 0.05) {
          const px = patch.getContext('2d', { willReadFrequently: true });
          const img = px.getImageData(0, 0, m.d, m.d), d = img.data;
          const dr = b.r - a.r, dg = b.g - a.g, db = b.b - a.b;
          for (let i = 0; i < d.length; i += 4) { d[i] += dr; d[i + 1] += dg; d[i + 2] += db; }
          px.putImageData(img, 0, 0);
        }
      }
      applyMasked(tctx, patch, m, this.s.strength * (heal ? 0.85 : 1));
    }, heal ? 'h.heal' : 'h.clone');
  tool.prepare = function (p) {
    if (p.alt) { this.srcPoint = { x: p.x, y: p.y }; this.offsetFixed = null; toast(t('msg.cloneSourceSet')); app.requestRender(); return false; }
    if (!this.srcPoint) { toast(t('msg.cloneNeedsSource')); return false; }
    return true;
  };
  tool.begin = function (p, target) {
    const doc = app.doc;
    doc.updateComposite();
    const src = canvas(doc.width, doc.height);
    src.getContext('2d').drawImage(this.s.merged ? doc.composite : target.canvas, 0, 0);
    if (!this.s.aligned || !this.offsetFixed) this.offsetFixed = { x: Math.round(this.srcPoint.x - p.x), y: Math.round(this.srcPoint.y - p.y) };
    this.state.offset = this.offsetFixed;
    this.state.source = src;
    this.dragPos = p;
  };
  const baseMove = tool.move;
  tool.move = function (p, e) { this.dragPos = p; baseMove.call(this, p, e); };
  tool.end = function () { if (!this.s.aligned) this.offsetFixed = null; this.dragPos = null; };
  tool.overlay = function (ctx, M, view) {
    let sp = null;
    const p = view.pointer;
    if (this.offsetFixed && p && p.inside) sp = { x: p.x + this.offsetFixed.x, y: p.y + this.offsetFixed.y };
    else if (this.srcPoint) sp = this.srcPoint;
    if (!sp) return;
    ctx.setTransform(M);
    const z = app.doc.view.zoom;
    ctx.lineWidth = 1.5 / z; ctx.strokeStyle = '#fff';
    const k = 8 / z;
    ctx.beginPath(); ctx.moveTo(sp.x - k, sp.y); ctx.lineTo(sp.x + k, sp.y); ctx.moveTo(sp.x, sp.y - k); ctx.lineTo(sp.x, sp.y + k); ctx.stroke();
    ctx.strokeStyle = 'rgba(59,140,255,0.9)';
    ctx.beginPath(); ctx.arc(sp.x, sp.y, this.s.size / 2, 0, Math.PI * 2); ctx.stroke();
  };
  return tool;
}
export const clone = cloneLike('clone', 'clone', 'S', false);
export const heal = cloneLike('heal', 'heal', 'J', true);

export const redeye = retouchTool('redeye', 'eye', null, { strength: 1, hardness: 0.6 }, [], function (tctx, target, dab, m) {
  const ctx = target.canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(m.x, m.y, m.d, m.d);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (r > 60 && r > 1.35 * Math.max(g, b)) { const v = (g + b) / 2; d[i] = v * 0.9; d[i + 1] = v * 0.9; d[i + 2] = v * 0.95; }
  }
  const patch = canvas(m.d, m.d); patch.getContext('2d').putImageData(img, 0, 0);
  applyMasked(tctx, patch, m, this.s.strength);
}, 'h.redeye');
