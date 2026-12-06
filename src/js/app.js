// SlaxxPAINT – central application state + event bus
import { getSetting, setSetting } from './platform.js';

const listeners = {};

export const app = {
  version: '1.0.0',
  docs: [],
  doc: null,
  fg: getSetting('fg', '#1b2a44'),
  bg: getSetting('bg', '#ffffff'),
  recentColors: getSetting('recentColors', []),
  tool: null,
  tools: {},
  view: null, // Viewport
  symmetry: { mode: 'off', segments: 6, cx: null, cy: null },
  settings: {
    pixelGrid: getSetting('pixelGrid', true),
    grid: getSetting('grid', false),
    gridSize: getSetting('gridSize', 16),
    gridColor: getSetting('gridColor', '#3b8cff'),
    tiled: false,
    onion: getSetting('onion', false),
    onionPrev: getSetting('onionPrev', 1),
    onionNext: getSetting('onionNext', 1),
    onionAlpha: getSetting('onionAlpha', 0.35),
    advanced: getSetting('advanced', true),
    showSelection: true,
  },
  quickMask: false,
  clipboard: null, // {canvas, x, y}
  playing: false,

  on(ev, fn) { (listeners[ev] ||= []).push(fn); return () => { listeners[ev] = listeners[ev].filter((f) => f !== fn); }; },
  emit(ev, ...a) { (listeners[ev] || []).forEach((f) => { try { f(...a); } catch (e) { console.error(e); } }); },

  setSetting(k, v) { this.settings[k] = v; setSetting(k, v); this.emit('settings', k); this.requestRender(); },

  /** something changed in the document's pixels (rect optional) */
  invalidate(rect) {
    if (!this.doc) return;
    this.doc.invalidate(rect);
    this.requestRender();
  },
  requestRender() { this.view && this.view.requestRender(); },

  setFg(c, record = false) {
    this.fg = c; setSetting('fg', c);
    if (record) this.addRecent(c);
    this.emit('color');
  },
  setBg(c) { this.bg = c; setSetting('bg', c); this.emit('color'); },
  swapColors() { const f = this.fg; this.setFg(this.bg); this.setBg(f); },
  addRecent(c) {
    c = c.toLowerCase();
    this.recentColors = [c, ...this.recentColors.filter((x) => x !== c)].slice(0, 16);
    setSetting('recentColors', this.recentColors);
    this.emit('recent');
  },

  setTool(id) {
    const t = this.tools[id];
    if (!t || t === this.tool) { this.emit('tool'); return; }
    if (this.tool && this.tool.deactivate) this.tool.deactivate();
    this.tool = t;
    setSetting('tool', id);
    if (t.activate) t.activate();
    this.emit('tool');
    this.requestRender();
  },

  /** commit anything floating (transform, text...) before a document operation */
  commitPending() {
    if (this.tool && this.tool.commit) this.tool.commit();
  },
};
window.slaxx = app; // handy for debugging
