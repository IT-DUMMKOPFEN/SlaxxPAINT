// SlaxxPAINT – brush engine: tips, paper grain, stroke interpolation, dynamics, symmetry
import { canvas, clamp, lerp } from './util.js';
import { app } from './app.js';

// ------------------------------------------------------------- paper grain
const grains = {};
export function grainCanvas(kind) {
  if (grains[kind]) return grains[kind];
  const S = 256;
  const scale = { pencil: 1, chalk: 3, charcoal: 5, canvas: 2 }[kind] || 2;
  // value noise, tileable
  const g = (S / scale) | 0;
  const rnd = new Float32Array(g * g).map(() => Math.random());
  const c = canvas(S, S), x = c.getContext('2d');
  const img = x.createImageData(S, S);
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
    const fx = xx / scale, fy = y / scale;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = smooth(fx - ix), ty = smooth(fy - iy);
    const v = (a, b) => rnd[((b % g + g) % g) * g + ((a % g + g) % g)];
    let n = lerp(lerp(v(ix, iy), v(ix + 1, iy), tx), lerp(v(ix, iy + 1), v(ix + 1, iy + 1), tx), ty);
    n = n * 0.75 + Math.random() * 0.25;
    if (kind === 'canvas') n = n * 0.5 + 0.5 * (((xx >> 1) + (y >> 1)) % 2 ? 0.9 : 0.6);
    const a = clamp((n - 0.25) * 1.9, 0, 1);
    const i = (y * S + xx) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
    img.data[i + 3] = a * 255;
  }
  x.putImageData(img, 0, 0);
  grains[kind] = c;
  return c;
}
const grainPatterns = new WeakMap();
function grainPattern(ctx, kind) {
  let m = grainPatterns.get(ctx);
  if (!m) { m = {}; grainPatterns.set(ctx, m); }
  if (!m[kind]) m[kind] = ctx.createPattern(grainCanvas(kind), 'repeat');
  return m[kind];
}

// ------------------------------------------------------------- tips
const tipCache = new Map();
function cacheGet(k) { const v = tipCache.get(k); if (v) { tipCache.delete(k); tipCache.set(k, v); } return v; }
function cacheSet(k, v) { tipCache.set(k, v); if (tipCache.size > 96) tipCache.delete(tipCache.keys().next().value); }

/** white tip with alpha, unrotated, diameter d (canvas size d×d) */
export function tipMask(tip, d, hardness, roundness = 1) {
  d = Math.max(1, Math.round(d));
  const key = `${tip}|${d}|${hardness.toFixed(2)}|${roundness.toFixed(2)}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const c = canvas(d, d), x = c.getContext('2d');
  const r = d / 2;
  x.save();
  x.translate(r, r);
  x.scale(1, clamp(roundness, 0.05, 1));
  if (tip === 'square') {
    x.fillStyle = '#fff'; x.fillRect(-r, -r, d, d);
  } else if (tip === 'bristle') {
    x.fillStyle = '#fff';
    const n = Math.max(6, Math.round(d * 0.8));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * r * 0.9;
      x.globalAlpha = 0.25 + Math.random() * 0.6;
      x.beginPath(); x.arc(Math.cos(a) * rr, Math.sin(a) * rr, Math.max(0.6, d * (0.04 + Math.random() * 0.06)), 0, Math.PI * 2); x.fill();
    }
  } else if (d <= 2) {
    x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 0, Math.max(0.5, r), 0, Math.PI * 2); x.fill();
  } else {
    const h = clamp(hardness, 0, 1);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, r);
    if (tip === 'wet') {
      g.addColorStop(0, 'rgba(255,255,255,0.45)');
      g.addColorStop(0.7, 'rgba(255,255,255,0.55)');
      g.addColorStop(0.92, 'rgba(255,255,255,0.95)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      const inner = h >= 0.999 ? 0.97 : h * 0.95;
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(inner, 'rgba(255,255,255,1)');
      if (h < 0.999) {
        // smooth falloff
        for (let i = 1; i <= 4; i++) {
          const t = i / 5;
          const pos = inner + (1 - inner) * t;
          const a = 1 - t * t * (3 - 2 * t);
          g.addColorStop(pos, `rgba(255,255,255,${a.toFixed(3)})`);
        }
      }
      g.addColorStop(1, 'rgba(255,255,255,0)');
    }
    x.fillStyle = g;
    x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.fill();
  }
  x.restore();
  cacheSet(key, c);
  return c;
}

const scratch = { c: canvas(64, 64) };
function scratchCanvas(w, h) {
  const c = scratch.c;
  if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
  return c;
}

/** Draw a colored dab on ctx. dab: {x,y,size,alpha,angle}; s: brush settings; color [r,g,b] */
export function stampDab(ctx, dab, s, color, op = 'source-over') {
  const size = Math.max(0.5, dab.size);
  if (s.tip === 'pixel') { // only used for previews – painting uses the pixel pencil engine
    const n = Math.max(1, Math.round(size));
    ctx.save(); ctx.globalCompositeOperation = op; ctx.globalAlpha = 1;
    ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
    ctx.fillRect(Math.floor(dab.x - n / 2), Math.floor(dab.y - n / 2), n, n);
    ctx.restore();
    return dabRect(dab);
  }
  if (s.tip === 'spray') {
    ctx.save();
    ctx.globalCompositeOperation = op;
    ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
    const n = Math.max(3, Math.round(size * size * 0.02 * (s.density || 1)));
    const r = size / 2;
    const dot = Math.max(1, size * 0.03);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * r;
      ctx.globalAlpha = dab.alpha * (0.4 + Math.random() * 0.6);
      ctx.fillRect(dab.x + Math.cos(a) * rr, dab.y + Math.sin(a) * rr, dot, dot);
    }
    ctx.restore();
    return dabRect(dab);
  }
  const d = Math.ceil(size) + 2;
  const tip = tipMask(s.tip || 'round', size, s.hardness ?? 0.8, s.roundness ?? 1);
  const sc = scratchCanvas(d, d), sx = sc.getContext('2d');
  sx.setTransform(1, 0, 0, 1, 0, 0);
  sx.clearRect(0, 0, d, d);
  sx.globalCompositeOperation = 'source-over';
  sx.globalAlpha = 1;
  sx.translate(d / 2, d / 2);
  if (dab.angle) sx.rotate(dab.angle);
  sx.drawImage(tip, -size / 2, -size / 2, size, size);
  sx.setTransform(1, 0, 0, 1, 0, 0);
  sx.globalCompositeOperation = 'source-in';
  sx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`;
  sx.fillRect(0, 0, d, d);
  const ox = dab.x - d / 2, oy = dab.y - d / 2;
  if (s.grain && s.grain !== 'none') {
    sx.globalCompositeOperation = 'destination-in';
    sx.save();
    sx.translate(-ox, -oy);
    sx.fillStyle = grainPattern(sx, s.grain);
    sx.fillRect(ox, oy, d, d);
    sx.restore();
  }
  sx.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.globalAlpha = clamp(dab.alpha, 0, 1);
  ctx.globalCompositeOperation = op;
  ctx.drawImage(sc, 0, 0, d, d, ox, oy, d, d);
  ctx.restore();
  return { x: Math.floor(ox) - 1, y: Math.floor(oy) - 1, w: d + 2, h: d + 2 };
}

/** Tip alpha mask scaled/rotated for the dab, returns canvas d×d and offset */
export function dabMask(dab, s) {
  const size = Math.max(1, dab.size);
  const d = Math.ceil(size) + 2;
  const tip = tipMask(s.tip === 'spray' ? 'round' : s.tip || 'round', size, s.hardness ?? 0.5, s.roundness ?? 1);
  const c = canvas(d, d), x = c.getContext('2d');
  x.translate(d / 2, d / 2);
  if (dab.angle) x.rotate(dab.angle);
  x.drawImage(tip, -size / 2, -size / 2, size, size);
  return { c, x: Math.round(dab.x - d / 2), y: Math.round(dab.y - d / 2), d };
}

export function dabRect(dab) {
  const r = dab.size / 2 + 2;
  return { x: Math.floor(dab.x - r), y: Math.floor(dab.y - r), w: Math.ceil(r * 2) + 1, h: Math.ceil(r * 2) + 1 };
}

// ------------------------------------------------------------- stroke engine
/**
 * Turns pointer samples into evenly spaced dabs with dynamics + symmetry.
 * onDab(dab) is called for every dab (incl. mirrored ones).
 */
export class Stroke {
  constructor(s, onDab, opts = {}) {
    this.s = s;
    this.onDab = onDab;
    this.last = null; // last dab position
    this.sm = null; // smoothed pointer
    this.dist = 0;
    this.dir = 0;
    this.opts = opts;
    this.timer = null;
  }
  pressureCurve(p) {
    const g = this.s.pressureGamma || 1;
    return Math.pow(clamp(p, 0, 1), g);
  }
  sizeFor(p) {
    const s = this.s;
    const pr = this.pressureCurve(p);
    return s.sizePressure ? s.size * lerp(s.minSize ?? 0.2, 1, pr) : s.size;
  }
  alphaFor(p) {
    const s = this.s;
    const pr = this.pressureCurve(p);
    let a = s.flow ?? 1;
    if (s.flowPressure || s.opacityPressure) a *= lerp(0.08, 1, pr);
    return a;
  }
  begin(p) {
    this.sm = { x: p.x, y: p.y, pressure: p.pressure };
    this.last = { ...this.sm };
    this.emit(this.sm);
    if (this.s.buildup) {
      this.timer = setInterval(() => { if (this.sm) this.emit(this.sm); }, 40);
    }
  }
  add(p) {
    if (!this.sm) return this.begin(p);
    const k = clamp(this.s.smoothing || 0, 0, 0.98);
    const f = 1 - k * 0.92;
    const nx = lerp(this.sm.x, p.x, f), ny = lerp(this.sm.y, p.y, f), np = lerp(this.sm.pressure, p.pressure, Math.min(1, f * 1.5));
    this.walk(nx, ny, np);
  }
  end(p) {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.sm && p && (this.s.smoothing || 0) > 0.05 && this.opts.catchUp !== false) {
      this.walk(p.x, p.y, this.sm.pressure);
    }
    this.sm = null;
  }
  walk(nx, ny, np) {
    const from = this.sm;
    const dx = nx - from.x, dy = ny - from.y;
    const len = Math.hypot(dx, dy);
    if (len > 0.01) this.dir = Math.atan2(dy, dx);
    let travelled = 0;
    while (true) {
      const size = this.sizeFor(lerp(from.pressure, np, len ? travelled / len : 1));
      const step = Math.max(this.opts.minStep || 0.5, size * (this.s.spacing ?? 0.1));
      const need = step - this.dist;
      if (travelled + need > len) { this.dist += len - travelled; break; }
      travelled += need;
      this.dist = 0;
      const t = len ? travelled / len : 1;
      this.emit({ x: from.x + dx * t, y: from.y + dy * t, pressure: lerp(from.pressure, np, t) });
    }
    this.sm = { x: nx, y: ny, pressure: np };
  }
  emit(pt) {
    const s = this.s;
    let size = this.sizeFor(pt.pressure);
    let alpha = this.alphaFor(pt.pressure);
    let x = pt.x, y = pt.y;
    if (s.scatter) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * s.scatter * s.size;
      x += Math.cos(a) * r; y += Math.sin(a) * r;
    }
    if (s.sizeJitter) size *= 1 - Math.random() * s.sizeJitter;
    let angle = ((s.angle || 0) * Math.PI) / 180;
    if (s.followDirection) angle += this.dir;
    if (s.angleJitter) angle += (Math.random() - 0.5) * Math.PI * 2 * s.angleJitter;
    const dab = { x, y, size, alpha, angle, pressure: pt.pressure };
    for (const d of symmetric(dab)) this.onDab(d);
    this.last = { x, y };
  }
}

/** expand a dab by the current symmetry settings */
export function symmetric(dab) {
  const sym = app.symmetry, doc = app.doc;
  if (!sym || sym.mode === 'off' || !doc) return [dab];
  const cx = sym.cx ?? doc.width / 2, cy = sym.cy ?? doc.height / 2;
  const out = [dab];
  if (sym.mode === 'h' || sym.mode === 'hv') out.push({ ...dab, x: 2 * cx - dab.x, angle: Math.PI - dab.angle });
  if (sym.mode === 'v' || sym.mode === 'hv') out.push({ ...dab, y: 2 * cy - dab.y, angle: -dab.angle });
  if (sym.mode === 'hv') out.push({ ...dab, x: 2 * cx - dab.x, y: 2 * cy - dab.y, angle: dab.angle + Math.PI });
  if (sym.mode === 'radial') {
    const n = Math.max(2, sym.segments | 0);
    for (let i = 1; i < n; i++) {
      const a = (i / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const dx = dab.x - cx, dy = dab.y - cy;
      out.push({ ...dab, x: cx + dx * ca - dy * sa, y: cy + dx * sa + dy * ca, angle: dab.angle + a });
    }
  }
  return out;
}
/** symmetric copies of a simple point (for pixel tools) */
export function symmetricPoints(x, y) {
  return symmetric({ x, y, size: 1, alpha: 1, angle: 0 }).map((d) => ({ x: d.x, y: d.y }));
}

// ------------------------------------------------------------- presets
export const BRUSH_PRESETS = [
  { id: 'pixelart', size: 1, opacity: 1, flow: 1, hardness: 1, spacing: 0.1, tip: 'pixel', sizePressure: false, smoothing: 0 },
  { id: 'hardRound', size: 18, opacity: 1, flow: 1, hardness: 0.9, spacing: 0.08, tip: 'round', sizePressure: true, minSize: 0.25, smoothing: 0.15 },
  { id: 'softRound', size: 60, opacity: 1, flow: 0.35, hardness: 0.05, spacing: 0.08, tip: 'round', opacityPressure: true, smoothing: 0.1 },
  { id: 'pencil', size: 4, opacity: 0.9, flow: 0.75, hardness: 0.9, spacing: 0.1, tip: 'round', grain: 'pencil', sizePressure: true, opacityPressure: true, minSize: 0.5, smoothing: 0.1 },
  { id: 'ink', size: 8, opacity: 1, flow: 1, hardness: 1, spacing: 0.05, tip: 'round', sizePressure: true, minSize: 0.05, smoothing: 0.55 },
  { id: 'calligraphy', size: 22, opacity: 1, flow: 1, hardness: 1, spacing: 0.04, tip: 'round', roundness: 0.22, angle: 35, sizePressure: true, minSize: 0.3, smoothing: 0.4 },
  { id: 'marker', size: 26, opacity: 0.55, flow: 1, hardness: 0.85, spacing: 0.05, tip: 'square', roundness: 0.45, angle: 45, smoothing: 0.2 },
  { id: 'airbrush', size: 90, opacity: 1, flow: 0.06, hardness: 0, spacing: 0.06, tip: 'round', buildup: true, opacityPressure: true },
  { id: 'spray', size: 70, opacity: 1, flow: 0.9, hardness: 0.5, spacing: 0.25, tip: 'spray', buildup: true },
  { id: 'charcoal', size: 30, opacity: 0.95, flow: 0.7, hardness: 0.6, spacing: 0.08, tip: 'round', grain: 'charcoal', sizePressure: true, opacityPressure: true, minSize: 0.5, angleJitter: 0.1, scatter: 0.04 },
  { id: 'chalk', size: 28, opacity: 1, flow: 0.8, hardness: 0.7, spacing: 0.1, tip: 'round', grain: 'chalk', roundness: 0.8, angleJitter: 0.3, sizePressure: true, minSize: 0.6 },
  { id: 'watercolor', size: 55, opacity: 0.6, flow: 0.12, hardness: 0.4, spacing: 0.06, tip: 'wet', grain: 'canvas', sizePressure: true, minSize: 0.5, smoothing: 0.25 },
  { id: 'oil', size: 32, opacity: 1, flow: 0.9, hardness: 0.6, spacing: 0.06, tip: 'bristle', mode: 'mix', mix: 0.45, followDirection: true, sizePressure: true, minSize: 0.5, smoothing: 0.2 },
  { id: 'blender', size: 40, opacity: 1, flow: 0.5, hardness: 0.3, spacing: 0.08, tip: 'round', mode: 'mix', mix: 0.92, sizePressure: true, minSize: 0.5 },
];

export function defaultBrush() {
  return {
    size: 18, opacity: 1, flow: 1, hardness: 0.9, spacing: 0.08, scatter: 0, angle: 0, roundness: 1,
    angleJitter: 0, sizeJitter: 0, sizePressure: true, opacityPressure: false, flowPressure: false, minSize: 0.25,
    pressureGamma: 1, smoothing: 0.15, tip: 'round', grain: 'none', mode: 'paint', mix: 0.5, buildup: false,
    followDirection: false, preset: 'hardRound',
  };
}
export function applyPreset(s, id) {
  const p = BRUSH_PRESETS.find((b) => b.id === id) || loadCustom().find((b) => b.id === id);
  if (!p) return s;
  const base = defaultBrush();
  Object.assign(s, base, p, { preset: id });
  return s;
}
export function loadCustom() {
  try { return JSON.parse(localStorage.getItem('slaxxpaint.brushes') || '[]'); } catch { return []; }
}
export function saveCustom(list) {
  try { localStorage.setItem('slaxxpaint.brushes', JSON.stringify(list)); } catch { /* ignore */ }
}
