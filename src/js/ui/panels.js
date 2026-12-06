// SlaxxPAINT – navigator, history and brush preset panels + tabbed panel container
import { app } from '../app.js';
import { el, debounce, clamp } from '../util.js';
import { t } from '../i18n.js';
import { icon } from './icons.js';
import { BRUSH_PRESETS, applyPreset, loadCustom } from '../brush.js';
import { presetPreview } from './optionsbar.js';
import { persist } from '../tools/paint.js';

/** tabbed container: tabs = [{id, icon, label, build(host), adv}] */
export function tabbed(host, tabs, key) {
  host.innerHTML = '';
  const head = el('div', { class: 'tabs-head' });
  const body = el('div', { class: 'tabs-body' });
  host.append(head, body);
  const panes = {};
  let cur = localStorage.getItem('tab.' + key) || tabs[0].id;
  if (!tabs.find((x) => x.id === cur)) cur = tabs[0].id;
  for (const tb of tabs) {
    const b = el('button', { class: 'tab-btn' + (tb.adv ? ' adv' : ''), 'data-tip': t(tb.label), html: icon(tb.icon) + `<span>${t(tb.label)}</span>` });
    b.onclick = () => show(tb.id);
    head.append(b);
    const pane = el('div', { class: 'tab-pane' });
    body.append(pane);
    panes[tb.id] = { b, pane, tb, built: false };
  }
  const show = (id) => {
    cur = id; localStorage.setItem('tab.' + key, id);
    for (const [k, p] of Object.entries(panes)) {
      const on = k === id;
      p.b.classList.toggle('on', on); p.pane.classList.toggle('on', on);
      if (on && !p.built) { p.tb.build(p.pane); p.built = true; }
      if (on && p.tb.onShow) p.tb.onShow();
    }
  };
  show(cur);
  return { show };
}

// ------------------------------------------------------------ navigator
export function buildNavigator(host) {
  const c = document.createElement('canvas');
  c.className = 'nav-canvas';
  const zoomR = el('input', { type: 'range', min: -400, max: 600, step: 1 });
  const zoomV = el('span', { class: 'nav-zoom' });
  host.append(c, el('div', { class: 'nav-bar' }, el('button', { class: 'icon-btn tiny', html: icon('minus'), onclick: () => app.view.zoomStep(-1) }), zoomR, el('button', { class: 'icon-btn tiny', html: icon('plus'), onclick: () => app.view.zoomStep(1) }), zoomV));
  zoomR.oninput = () => app.view.setZoom(Math.pow(2, zoomR.value / 100));
  let k = 1, ox = 0, oy = 0;
  const draw = () => {
    const d = app.doc;
    const W = host.clientWidth - 8 || 220, H = 150;
    c.width = W * 2; c.height = H * 2; c.style.width = W + 'px'; c.style.height = H + 'px';
    const x = c.getContext('2d');
    x.clearRect(0, 0, c.width, c.height);
    if (!d) return;
    d.updateComposite();
    k = Math.min((W * 2) / d.width, (H * 2) / d.height);
    ox = (W * 2 - d.width * k) / 2; oy = (H * 2 - d.height * k) / 2;
    x.fillStyle = '#888'; x.fillRect(ox, oy, d.width * k, d.height * k);
    x.imageSmoothingQuality = 'high';
    x.drawImage(d.composite, ox, oy, d.width * k, d.height * k);
    // view rect
    const v = app.view;
    const pts = [[0, 0], [v.w, 0], [v.w, v.h], [0, v.h]].map(([sx, sy]) => v.toDoc(sx, sy));
    x.strokeStyle = '#ff5d6c'; x.lineWidth = 3;
    x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(ox + p.x * k, oy + p.y * k) : x.moveTo(ox + p.x * k, oy + p.y * k))); x.closePath(); x.stroke();
    zoomR.value = Math.round(Math.log2(d.view.zoom) * 100);
    zoomV.textContent = Math.round(d.view.zoom * 100) + '%';
  };
  const pan = (e) => {
    const d = app.doc; if (!d) return;
    const r = c.getBoundingClientRect();
    const px = ((e.clientX - r.left) * 2 - ox) / k, py = ((e.clientY - r.top) * 2 - oy) / k;
    const cur = app.view.toScreen(px, py);
    d.view.x += app.view.w / 2 - cur.x; d.view.y += app.view.h / 2 - cur.y; d.view.fitted = false;
    app.requestRender(); app.emit('zoom');
  };
  c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); pan(e); });
  c.addEventListener('pointermove', (e) => { if (e.buttons) pan(e); });
  const dd = debounce(draw, 120);
  app.on('rendered', dd); app.on('zoom', dd); app.on('doc', dd);
  draw();
  return { onShow: draw };
}

// ------------------------------------------------------------ history
export function buildHistory(host) {
  const list = el('div', { class: 'hist-list' });
  host.append(list);
  const draw = () => {
    list.innerHTML = '';
    const d = app.doc; if (!d) return;
    const h = d.history;
    const mk = (label, i) => {
      const b = el('button', { class: 'hist-item' + (i === h.pos ? ' on' : '') + (i > h.pos ? ' future' : '') }, label);
      b.onclick = () => { app.commitPending(); h.goto(i); };
      list.append(b);
    };
    mk(t('h.open'), 0);
    h.stack.forEach((e, i) => mk(t(e.label), i + 1));
    const on = list.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
  };
  app.on('history', draw); app.on('doc', draw);
  draw();
  return { onShow: draw };
}

// ------------------------------------------------------------ brushes
export function buildBrushes(host) {
  const grid = el('div', { class: 'brush-grid' });
  host.append(grid);
  const draw = () => {
    grid.innerHTML = '';
    const tool = app.tools.brush;
    const all = [...BRUSH_PRESETS.map((p) => ({ ...p, name: t('preset.' + p.id) })), ...loadCustom()];
    for (const p of all) {
      const b = el('button', { class: 'brush-item' + (tool.s.preset === p.id ? ' on' : ''), 'data-tip': p.name }, presetPreview({ ...p, flow: p.flow ?? 1 }, 92, 30), el('span', {}, p.name));
      b.onclick = () => { applyPreset(tool.s, p.id); persist(tool); app.setTool('brush'); app.emit('tool-options'); draw(); };
      grid.append(b);
    }
  };
  app.on('brush-preset', draw);
  app.on('theme', draw);
  draw();
  return { onShow: draw };
}
export { clamp };
