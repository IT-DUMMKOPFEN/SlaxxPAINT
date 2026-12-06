// SlaxxPAINT – viewport: zoom / pan / rotate / mirror, rendering of the canvas + overlays, pointer input
import { app } from './app.js';
import { clamp, canvas } from './util.js';

export class Viewport {
  constructor(host) {
    this.host = host;
    this.c = document.createElement('canvas');
    this.c.className = 'view-canvas';
    host.append(this.c);
    this.ctx = this.c.getContext('2d');
    this.dpr = window.devicePixelRatio || 1;
    this.w = 100; this.h = 100;
    this.pending = false;
    this.antsOffset = 0;
    this.pointer = { x: 0, y: 0, sx: 0, sy: 0, inside: false, pressure: 1 };
    this.spaceDown = false;
    this.panning = null;
    this.checker = null;
    this.onion = null; // {frame, prev:[canvas], next:[canvas]}
    this.selOverlay = null;
    this.theme = {};
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.bindInput();
    setInterval(() => {
      if (app.doc && app.doc.sel && app.settings.showSelection) { this.antsOffset = (this.antsOffset + 1) % 16; this.requestRender(); }
    }, 120);
  }

  readTheme() {
    const cs = getComputedStyle(document.documentElement);
    this.theme.bg = cs.getPropertyValue('--canvas-bg').trim() || '#0a1529';
    this.theme.accent = cs.getPropertyValue('--accent').trim() || '#3b8cff';
    this.checker = null;
    this.requestRender();
  }

  resize() {
    const r = this.host.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.c.width = Math.round(this.w * this.dpr);
    this.c.height = Math.round(this.h * this.dpr);
    this.c.style.width = this.w + 'px';
    this.c.style.height = this.h + 'px';
    const d = app.doc;
    if (d && d.view.fitted) this.fit();
    this.requestRender();
  }

  // ---- transforms
  matrix(doc = app.doc) {
    const v = doc.view;
    const m = new DOMMatrix();
    m.translateSelf(this.w / 2 + v.x, this.h / 2 + v.y);
    m.rotateSelf(v.rot);
    m.scaleSelf(v.zoom * (v.flip ? -1 : 1), v.zoom);
    m.translateSelf(-doc.width / 2, -doc.height / 2);
    return m;
  }
  toDoc(sx, sy) {
    const p = this.matrix().inverse().transformPoint(new DOMPoint(sx, sy));
    return { x: p.x, y: p.y };
  }
  toScreen(x, y) {
    const p = this.matrix().transformPoint(new DOMPoint(x, y));
    return { x: p.x, y: p.y };
  }
  get zoom() { return app.doc ? app.doc.view.zoom : 1; }

  fit() {
    const d = app.doc; if (!d) return;
    const pad = 40;
    const z = Math.min((this.w - pad) / d.width, (this.h - pad) / d.height);
    d.view.zoom = clamp(z >= 1 ? Math.floor(z) || 1 : z, 0.01, 64);
    d.view.x = 0; d.view.y = 0; d.view.fitted = true;
    app.emit('zoom'); this.requestRender();
  }
  setZoom(z, sx = this.w / 2, sy = this.h / 2) {
    const d = app.doc; if (!d) return;
    z = clamp(z, 0.02, 64);
    const before = this.toDoc(sx, sy);
    d.view.zoom = z; d.view.fitted = false;
    const after = this.toScreen(before.x, before.y);
    d.view.x += sx - after.x; d.view.y += sy - after.y;
    app.emit('zoom'); this.requestRender();
  }
  zoomStep(dir, sx, sy) {
    const steps = [0.02, 0.05, 0.1, 0.125, 0.167, 0.25, 0.333, 0.5, 0.667, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 48, 64];
    const z = this.zoom;
    let n;
    if (dir > 0) n = steps.find((s) => s > z + 1e-6) || 64;
    else n = [...steps].reverse().find((s) => s < z - 1e-6) || 0.02;
    this.setZoom(n, sx, sy);
  }
  rotate(deg, abs = false) {
    const d = app.doc; if (!d) return;
    const cx = this.w / 2, cy = this.h / 2;
    const p = this.toDoc(cx, cy);
    d.view.rot = abs ? deg : (d.view.rot + deg) % 360;
    const q = this.toScreen(p.x, p.y);
    d.view.x += cx - q.x; d.view.y += cy - q.y;
    app.emit('zoom'); this.requestRender();
  }
  mirror() {
    const d = app.doc; if (!d) return;
    d.view.flip = !d.view.flip; app.emit('zoom'); this.requestRender();
  }

  requestRender() {
    if (this.pending) return;
    this.pending = true;
    requestAnimationFrame(() => { this.pending = false; this.render(); });
  }

  checkerPattern() {
    if (this.checker) return this.checker;
    const light = document.documentElement.dataset.theme === 'light';
    const s = 8, c = canvas(s * 2, s * 2), x = c.getContext('2d');
    x.fillStyle = light ? '#ffffff' : '#c9ced8'; x.fillRect(0, 0, s * 2, s * 2);
    x.fillStyle = light ? '#dfe4ec' : '#9aa3b4'; x.fillRect(0, 0, s, s); x.fillRect(s, s, s, s);
    this.checker = this.ctx.createPattern(c, 'repeat');
    return this.checker;
  }

  invalidateOnion() { this.onion = null; }
  onionCanvases() {
    const d = app.doc;
    if (!app.settings.onion || d.frames.length < 2) return null;
    if (this.onion && this.onion.frame === d.frame && this.onion.doc === d && this.onion.n === d.frames.length) return this.onion;
    const tint = (src, col) => {
      const c = canvas(d.width, d.height), x = c.getContext('2d');
      x.drawImage(src, 0, 0);
      x.globalCompositeOperation = 'source-atop';
      x.fillStyle = col; x.globalAlpha = 0.45; x.fillRect(0, 0, c.width, c.height);
      return c;
    };
    const prev = [], next = [];
    for (let i = 1; i <= app.settings.onionPrev; i++) {
      const f = d.frame - i; if (f < 0) break;
      prev.push(tint(d.renderFrame(f), '#ff3355'));
    }
    for (let i = 1; i <= app.settings.onionNext; i++) {
      const f = d.frame + i; if (f >= d.frames.length) break;
      next.push(tint(d.renderFrame(f), '#2f8cff'));
    }
    this.onion = { frame: d.frame, doc: d, n: d.frames.length, prev, next };
    return this.onion;
  }

  render() {
    const ctx = this.ctx, dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.theme.bg || '#0a1529';
    ctx.fillRect(0, 0, this.c.width, this.c.height);
    const d = app.doc;
    if (!d) return;
    d.updateComposite();
    const m = this.matrix();
    const M = new DOMMatrix([dpr, 0, 0, dpr, 0, 0]).multiply(m);
    const z = d.view.zoom;

    const drawDocRect = (ox, oy) => {
      ctx.save();
      ctx.setTransform(M);
      ctx.beginPath(); ctx.rect(ox, oy, d.width, d.height);
      ctx.restore();
    };

    // shadow + checkerboard
    ctx.save();
    ctx.setTransform(M);
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 24 * dpr;
    ctx.fillStyle = '#888'; ctx.fillRect(0, 0, d.width, d.height);
    ctx.restore();
    ctx.save();
    drawDocRect(0, 0); ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.checkerPattern(); ctx.fillRect(0, 0, this.c.width, this.c.height);
    ctx.restore();

    ctx.save();
    ctx.setTransform(M);
    ctx.imageSmoothingEnabled = z < 1;
    ctx.imageSmoothingQuality = 'high';
    if (app.settings.tiled) {
      ctx.globalAlpha = 0.75;
      for (let ty = -1; ty <= 1; ty++) for (let tx = -1; tx <= 1; tx++) {
        if (!tx && !ty) continue;
        ctx.drawImage(d.composite, tx * d.width, ty * d.height);
      }
      ctx.globalAlpha = 1;
    }
    const on = this.onionCanvases();
    if (on) {
      ctx.globalAlpha = app.settings.onionAlpha;
      [...on.prev, ...on.next].forEach((c) => ctx.drawImage(c, 0, 0));
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(d.composite, 0, 0);

    // quick mask / mask editing overlay
    if (app.quickMask) {
      ctx.globalAlpha = 0.5;
      ctx.drawImage(this.quickMaskOverlay(), 0, 0);
      ctx.globalAlpha = 1;
    } else if (d.editMask && d.active && d.active.mask && app.settings.showMaskOverlay) {
      ctx.globalAlpha = 0.5;
      ctx.drawImage(this.maskOverlay(d.active.mask), 0, 0);
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // pixel grid
    const view = this.visibleDocRect();
    if (app.settings.pixelGrid && z >= 8) this.drawGrid(M, view, 1, 1, document.documentElement.dataset.theme === 'light' ? 'rgba(30,50,90,0.22)' : 'rgba(20,30,50,0.38)');
    if (app.settings.grid) {
      const gs = Math.max(1, app.settings.gridSize | 0);
      if (gs * z >= 4) this.drawGrid(M, view, gs, gs, hexA(app.settings.gridColor, 0.55));
    }

    // selection
    if (d.sel && d.sel.path && app.settings.showSelection && !app.quickMask) {
      ctx.save();
      ctx.setTransform(M);
      ctx.lineWidth = 1 / z;
      ctx.strokeStyle = '#000'; ctx.setLineDash([]);
      ctx.stroke(d.sel.path);
      ctx.strokeStyle = '#fff';
      ctx.setLineDash([4 / z, 4 / z]);
      ctx.lineDashOffset = -this.antsOffset / z;
      ctx.stroke(d.sel.path);
      ctx.restore();
    }

    // symmetry axes
    const sym = app.symmetry;
    if (sym.mode !== 'off' && app.tool && app.tool.paints) {
      const cx = sym.cx ?? d.width / 2, cy = sym.cy ?? d.height / 2;
      ctx.save(); ctx.setTransform(M);
      ctx.strokeStyle = 'rgba(59,140,255,0.8)'; ctx.lineWidth = 1 / z; ctx.setLineDash([6 / z, 4 / z]);
      ctx.beginPath();
      if (sym.mode === 'h' || sym.mode === 'hv') { ctx.moveTo(cx, 0); ctx.lineTo(cx, d.height); }
      if (sym.mode === 'v' || sym.mode === 'hv') { ctx.moveTo(0, cy); ctx.lineTo(d.width, cy); }
      if (sym.mode === 'radial') {
        const R = Math.hypot(d.width, d.height);
        for (let i = 0; i < sym.segments; i++) {
          const a = (i / sym.segments) * Math.PI * 2;
          ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        }
      }
      ctx.stroke(); ctx.restore();
    }

    // tool overlay (in screen css px or doc space – tool decides)
    if (app.tool && app.tool.drawOverlay) {
      ctx.save();
      try { app.tool.drawOverlay(ctx, M, this); } catch (e) { console.error(e); }
      ctx.restore();
    }
    app.emit('rendered');
  }

  quickMaskOverlay() {
    const d = app.doc;
    const key = d.sel ? d.sel.version : -1;
    if (this.selOverlay && this.selOverlay.key === key && this.selOverlay.doc === d && this.selOverlay.w === d.width) return this.selOverlay.c;
    const c = canvas(d.width, d.height), x = c.getContext('2d');
    x.fillStyle = '#ff2040'; x.fillRect(0, 0, c.width, c.height);
    if (d.sel) { x.globalCompositeOperation = 'destination-out'; x.drawImage(d.sel.canvas, 0, 0); }
    this.selOverlay = { key, doc: d, c, w: d.width };
    return c;
  }
  maskOverlay(mask) {
    const d = app.doc;
    const c = canvas(d.width, d.height), x = c.getContext('2d');
    x.fillStyle = '#ff2040'; x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = 'destination-out'; x.drawImage(mask, 0, 0);
    return c;
  }

  visibleDocRect() {
    const d = app.doc;
    const pts = [[0, 0], [this.w, 0], [0, this.h], [this.w, this.h]].map(([x, y]) => this.toDoc(x, y));
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    return {
      x0: clamp(Math.floor(Math.min(...xs)), 0, d.width), x1: clamp(Math.ceil(Math.max(...xs)), 0, d.width),
      y0: clamp(Math.floor(Math.min(...ys)), 0, d.height), y1: clamp(Math.ceil(Math.max(...ys)), 0, d.height),
    };
  }
  drawGrid(M, v, sx, sy, color) {
    const ctx = this.ctx;
    const z = app.doc.view.zoom;
    if ((v.x1 - v.x0) / sx > 600 || (v.y1 - v.y0) / sy > 600) return;
    ctx.save(); ctx.setTransform(M);
    ctx.strokeStyle = color; ctx.lineWidth = 1 / z;
    ctx.beginPath();
    for (let x = Math.ceil(v.x0 / sx) * sx; x <= v.x1; x += sx) { ctx.moveTo(x, v.y0); ctx.lineTo(x, v.y1); }
    for (let y = Math.ceil(v.y0 / sy) * sy; y <= v.y1; y += sy) { ctx.moveTo(v.x0, y); ctx.lineTo(v.x1, y); }
    ctx.stroke(); ctx.restore();
  }

  // ---------------------------------------------------------------- input
  bindInput() {
    const c = this.c;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => this.onDown(e));
    c.addEventListener('pointermove', (e) => this.onMove(e));
    c.addEventListener('pointerup', (e) => this.onUp(e));
    c.addEventListener('pointercancel', (e) => this.onUp(e));
    c.addEventListener('pointerleave', () => { this.pointer.inside = false; this.requestRender(); });
    c.addEventListener('pointerenter', () => { this.pointer.inside = true; });
    c.addEventListener('dblclick', (e) => { if (app.tool && app.tool.dblclick) app.tool.dblclick(this.evPoint(e), e); });
    c.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    // Safari trackpad pinch
    let gStart = 1;
    c.addEventListener('gesturestart', (e) => { e.preventDefault(); gStart = this.zoom; });
    c.addEventListener('gesturechange', (e) => { e.preventDefault(); this.setZoom(gStart * e.scale, e.clientX - c.getBoundingClientRect().left, e.clientY - c.getBoundingClientRect().top); });
  }

  evPoint(e) {
    const r = this.c.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const p = this.toDoc(sx, sy);
    let pressure = 1;
    if (e.pointerType === 'pen' || e.pointerType === 'touch') pressure = e.pressure || (e.type === 'pointerup' ? 0 : 0.5);
    else if (e.pressure > 0 && e.pressure !== 0.5 && e.buttons) pressure = e.pressure; // tablets reported as mouse (some WebKit builds)
    return {
      x: p.x, y: p.y, sx, sy, pressure,
      tiltX: e.tiltX || 0, tiltY: e.tiltY || 0,
      shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey, button: e.button, pen: e.pointerType === 'pen',
      time: e.timeStamp,
    };
  }

  onDown(e) {
    if (!app.doc) return;
    this.c.setPointerCapture(e.pointerId);
    this.pointer.inside = true;
    if (e.button === 1 || this.spaceDown || (app.tool && app.tool.id === 'hand' && e.button === 0)) {
      this.panning = { x: e.clientX, y: e.clientY, vx: app.doc.view.x, vy: app.doc.view.y, rot: e.shiftKey && this.spaceDown };
      this.c.style.cursor = 'grabbing';
      return;
    }
    if (app.playing) app.emit('stop-playback');
    const p = this.evPoint(e);
    this.down = true;
    if (app.tool && app.tool.down) app.tool.down(p, e);
    this.requestRender();
  }
  onMove(e) {
    if (!app.doc) return;
    if (this.panning) {
      const pn = this.panning;
      if (pn.rot) {
        this.rotate((e.clientX - pn.x) * 0.5); pn.x = e.clientX;
      } else {
        app.doc.view.x = pn.vx + (e.clientX - pn.x);
        app.doc.view.y = pn.vy + (e.clientY - pn.y);
        app.doc.view.fitted = false;
      }
      this.requestRender();
      app.emit('zoom');
      return;
    }
    const events = (this.down && e.getCoalescedEvents) ? e.getCoalescedEvents() : [e];
    const list = events.length ? events : [e];
    for (const ev of list) {
      const p = this.evPoint(ev);
      this.pointer = { ...p, inside: true };
      if (this.down && app.tool && app.tool.move) app.tool.move(p, ev);
      else if (app.tool && app.tool.hover) app.tool.hover(p, ev);
    }
    app.emit('pointer', this.pointer);
    this.requestRender();
  }
  onUp(e) {
    if (this.panning) {
      this.panning = null; this.updateCursor();
      return;
    }
    if (!this.down) return;
    this.down = false;
    const p = this.evPoint(e);
    if (app.tool && app.tool.up) app.tool.up(p, e);
    this.requestRender();
  }
  onWheel(e) {
    if (!app.doc) return;
    e.preventDefault();
    const r = this.c.getBoundingClientRect();
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    if (e.ctrlKey || e.metaKey || e.altKey) {
      const f = Math.exp(-e.deltaY * (e.ctrlKey && Math.abs(e.deltaY) < 30 ? 0.02 : 0.0025));
      this.setZoom(this.zoom * f, sx, sy);
    } else {
      const dx = e.shiftKey ? e.deltaY : e.deltaX, dy = e.shiftKey ? 0 : e.deltaY;
      app.doc.view.x -= dx; app.doc.view.y -= dy; app.doc.view.fitted = false;
      app.emit('zoom');
      this.requestRender();
    }
  }
  updateCursor() {
    const t = app.tool;
    let cur = 'default';
    if (this.spaceDown || (t && t.id === 'hand')) cur = 'grab';
    else if (t && t.cursor) cur = typeof t.cursor === 'function' ? t.cursor() : t.cursor;
    this.c.style.cursor = cur;
  }
}

function hexA(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
