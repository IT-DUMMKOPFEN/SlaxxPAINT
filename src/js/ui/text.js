// SlaxxPAINT – text tool editor (floating panel, live preview, creates a new layer)
import { app } from '../app.js';
import { el, canvas, hexToRgb } from '../util.js';
import { t } from '../i18n.js';
import { icon } from './icons.js';
import { Layer, fnEntry } from '../doc.js';
import { persist } from '../tools/paint.js';

const CANDIDATES = ['Inter', 'Arial', 'Helvetica', 'Helvetica Neue', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Segoe UI', 'Roboto', 'Ubuntu', 'Cantarell', 'DejaVu Sans',
  'Noto Sans', 'Open Sans', 'Liberation Sans', 'Georgia', 'Times New Roman', 'Palatino', 'Baskerville', 'Garamond', 'Cambria', 'DejaVu Serif', 'Noto Serif',
  'Courier New', 'Consolas', 'Menlo', 'Monaco', 'DejaVu Sans Mono', 'Comic Sans MS', 'Impact', 'Futura', 'Avenir', 'Gill Sans', 'Optima', 'Brush Script MT',
  'Papyrus', 'Chalkboard', 'Marker Felt', 'Bradley Hand', 'Snell Roundhand'];
let fontList = null;
function availableFonts() {
  if (fontList) return fontList;
  const c = canvas(10, 10).getContext('2d');
  const test = 'mmmmmmmmmmlliWWW@@ 0123';
  const base = {};
  for (const g of ['monospace', 'serif', 'sans-serif']) { c.font = `40px ${g}`; base[g] = c.measureText(test).width; }
  fontList = CANDIDATES.filter((f) => ['monospace', 'serif', 'sans-serif'].some((g) => { c.font = `40px "${f}", ${g}`; return c.measureText(test).width !== base[g]; }));
  fontList.push('sans-serif', 'serif', 'monospace', 'cursive', 'fantasy');
  return fontList;
}

export function renderText(s, text, color) {
  const lines = String(text).split('\n');
  const font = `${s.italic ? 'italic ' : ''}${s.bold ? 'bold ' : ''}${s.size}px ${/[ ]/.test(s.font) && !s.font.includes(',') ? `"${s.font}"` : s.font}`;
  const m = canvas(4, 4).getContext('2d');
  m.font = font;
  const lh = s.size * (s.lineHeight || 1.2);
  const widths = lines.map((l) => m.measureText(l).width);
  const W = Math.ceil(Math.max(1, ...widths) + s.size * 0.5), H = Math.ceil(lh * lines.length + s.size * 0.4);
  const c = canvas(W, H), x = c.getContext('2d');
  x.font = font; x.fillStyle = color; x.textBaseline = 'top';
  lines.forEach((l, i) => {
    const off = s.align === 'center' ? (W - widths[i]) / 2 : s.align === 'right' ? W - widths[i] - s.size * 0.25 : s.size * 0.05;
    x.fillText(l, off, i * lh + s.size * 0.1);
  });
  if (!s.aa) {
    const img = x.getImageData(0, 0, W, H), d = img.data;
    const [r, g, b] = hexToRgb(color);
    for (let i = 0; i < d.length; i += 4) { const on = d[i + 3] >= 110; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = on ? 255 : 0; }
    x.putImageData(img, 0, 0);
  }
  return c;
}

export function initTextEditor(viewHost) {
  const tool = app.tools.text;
  let panel = null, ta = null, cache = null;
  const ed = {
    pos: { x: 0, y: 0 },
    isOpen: () => !!panel,
    open(pos) {
      this.pos = pos;
      if (panel) { ta.focus(); return; }
      const s = tool.s;
      panel = el('div', { class: 'text-panel' });
      ta = el('textarea', { rows: 3, placeholder: t('text.placeholder') });
      const fontSel = el('select');
      for (const f of availableFonts()) fontSel.append(el('option', { value: f, style: { fontFamily: f } }, f));
      const curFont = s.font.split(',')[0].replace(/"/g, '').trim();
      fontSel.value = availableFonts().includes(curFont) ? curFont : availableFonts()[0];
      s.font = fontSel.value;
      const size = el('input', { type: 'number', class: 'num', min: 4, max: 1000, value: s.size });
      const lh = el('input', { type: 'number', class: 'num', min: 0.5, max: 4, step: 0.1, value: s.lineHeight });
      const tog = (ic, key, label) => { const b = el('button', { class: 'icon-btn' + (s[key] ? ' on' : ''), 'data-tip': t(label) }, ic); b.onclick = () => { s[key] = !s[key]; b.classList.toggle('on', s[key]); upd(); }; return b; };
      const bold = tog(el('b', {}, 'B'), 'bold', 'text.bold'), ital = tog(el('i', {}, 'I'), 'italic', 'text.italic');
      const align = el('select');
      for (const a of ['left', 'center', 'right']) align.append(el('option', { value: a }, t('text.' + a)));
      align.value = s.align;
      const aa = el('input', { type: 'checkbox' }); aa.checked = s.aa;
      const upd = () => {
        s.font = fontSel.value; s.size = Math.max(4, +size.value || 48); s.lineHeight = +lh.value || 1.2; s.align = align.value; s.aa = aa.checked;
        cache = null; persist(tool); app.requestRender();
      };
      [fontSel, size, lh, align, aa].forEach((x) => x.addEventListener('input', upd));
      ta.addEventListener('input', () => { cache = null; app.requestRender(); });
      ta.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') this.close();
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) this.apply();
      });
      const ok = el('button', { class: 'btn primary small' }, t('tr.apply')); ok.onclick = () => this.apply();
      const cancel = el('button', { class: 'btn small' }, t('tr.cancel')); cancel.onclick = () => this.close();
      panel.append(
        el('div', { class: 'tp-head', html: icon('text') + `<span>${t('tool.text')}</span>` }),
        ta,
        el('div', { class: 'tp-row' }, fontSel),
        el('div', { class: 'tp-row' }, el('span', {}, t('opt.size')), size, el('span', {}, 'px'), bold, ital),
        el('div', { class: 'tp-row' }, align, el('span', {}, t('text.lineHeight')), lh),
        el('label', { class: 'tp-row check' }, aa, el('span', {}, t('opt.antialias'))),
        el('div', { class: 'tp-row end' }, el('span', { class: 'hint' }, t('text.dragHint')), cancel, ok),
      );
      viewHost.append(panel);
      setTimeout(() => ta.focus(), 20);
    },
    close() { if (panel) { panel.remove(); panel = null; cache = null; app.requestRender(); } },
    image() {
      if (!cache) cache = ta && ta.value ? renderText(tool.s, ta.value, app.fg) : null;
      return cache;
    },
    drawPreview(ctx, M) {
      const img = this.image();
      ctx.setTransform(M);
      const z = app.doc.view.zoom;
      if (img) {
        ctx.imageSmoothingEnabled = z < 1;
        ctx.drawImage(img, this.pos.x, this.pos.y);
        ctx.strokeStyle = 'rgba(59,140,255,0.9)'; ctx.lineWidth = 1 / z; ctx.setLineDash([4 / z, 3 / z]);
        ctx.strokeRect(this.pos.x, this.pos.y, img.width, img.height);
      } else {
        ctx.strokeStyle = 'rgba(59,140,255,0.9)'; ctx.lineWidth = 2 / z;
        ctx.beginPath(); ctx.moveTo(this.pos.x, this.pos.y); ctx.lineTo(this.pos.x, this.pos.y + tool.s.size); ctx.stroke();
      }
    },
    apply() {
      const img = this.image();
      const text = ta ? ta.value : '';
      this.close();
      if (!img || !text.trim()) return;
      const doc = app.doc;
      const layer = new Layer(doc, { name: t('layer.textPrefix') + ' ' + text.split('\n')[0].slice(0, 24) });
      const c = canvas(doc.width, doc.height);
      c.getContext('2d').drawImage(img, this.pos.x, this.pos.y);
      layer.cels[doc.frame] = c;
      const prevActive = doc.active;
      doc.addLayer(layer, prevActive);
      const parent = layer.parent, idx = parent.children.indexOf(layer);
      doc.history.push(fnEntry('h.text', () => { doc.removeLayer(layer); doc.active = prevActive; app.emit('layers'); }, () => { doc.insertLayer(layer, parent, idx); doc.active = layer; app.emit('layers'); }));
      app.emit('layers');
      app.invalidate();
    },
  };
  tool.editor = ed;
  app.on('color', () => { cache = null; if (panel) app.requestRender(); });
}
