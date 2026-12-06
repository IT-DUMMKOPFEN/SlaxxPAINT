// SlaxxPAINT – layers panel
import { app } from '../app.js';
import { el, debounce } from '../util.js';
import { t } from '../i18n.js';
import { icon } from './icons.js';
import { BLEND_MODES } from '../doc.js';
import * as ops from '../ops.js';
import { run } from './actions.js';

let host, list, blendSel, opRange, opVal;

export function buildLayersPanel(h) {
  host = h;
  host.innerHTML = '';
  const top = el('div', { class: 'ly-top' });
  blendSel = el('select', { class: 'ly-blend', 'data-tip': t('ly.blend') });
  for (const m of BLEND_MODES) blendSel.append(el('option', { value: m }, t('blend.' + m)));
  blendSel.onchange = () => { const d = app.doc; if (d && d.active) ops.setLayerProp(d, d.active, 'blend', blendSel.value); };
  opRange = el('input', { type: 'range', min: 0, max: 100, step: 1, class: 'ly-op' });
  opVal = el('span', { class: 'ly-opv' });
  opRange.addEventListener('input', () => { const d = app.doc; if (d && d.active) { ops.setLayerProp(d, d.active, 'opacity', opRange.value / 100, true); opVal.textContent = opRange.value + '%'; } });
  top.append(blendSel, el('label', { class: 'ly-oplbl', 'data-tip': t('ly.opacity') }, el('span', { html: icon('eye') }), opRange, opVal));
  const toggles = el('div', { class: 'ly-toggles' });
  const tog = (ic, tip, key) => {
    const b = el('button', { class: 'icon-btn tiny', html: icon(ic), 'data-tip': t(tip) });
    b.onclick = () => { const d = app.doc; if (d && d.active) ops.setLayerProp(d, d.active, key, !d.active[key]); };
    b.key = key; return b;
  };
  const tLock = tog('lock', 'ly.lock', 'locked'), tAlpha = tog('alphaLock', 'ly.alphaLock', 'alphaLock'), tClip = tog('clip', 'ly.clip', 'clip');
  toggles.append(el('span', { class: 'sub-label' }, t('ly.lockLbl')), tLock, tAlpha, tClip);
  list = el('div', { class: 'ly-list' });
  const bar = el('div', { class: 'ly-bar' });
  const btn = (ic, tip, fn) => { const b = el('button', { class: 'icon-btn', html: icon(ic), 'data-tip': t(tip) }); b.onclick = fn; return b; };
  bar.append(
    btn('plus', 'a.newLayer', () => run('newLayer')),
    btn('folderPlus', 'a.newGroup', () => run('newGroup')),
    btn('copy', 'a.duplicateLayer', () => run('duplicateLayer')),
    btn('mask', 'a.addMask', () => run('addMask')),
    btn('chevUp', 'a.layerUp', () => run('layerUp')),
    btn('chevDown', 'a.layerDown', () => run('layerDown')),
    btn('layers', 'a.mergeDown', () => run('mergeDown')),
    btn('trash', 'a.deleteLayer', () => run('deleteLayer')),
  );
  host.append(top, toggles, list, bar);
  const refresh = () => {
    render();
    const d = app.doc, l = d && d.active;
    blendSel.disabled = opRange.disabled = !l;
    if (l) { blendSel.value = l.blend; opRange.value = Math.round(l.opacity * 100); opVal.textContent = opRange.value + '%'; }
    [tLock, tAlpha, tClip].forEach((b) => b.classList.toggle('on', !!(l && l[b.key])));
  };
  app.on('layers', refresh);
  app.on('doc', refresh);
  app.on('frames', debounce(refresh, 60));
  app.on('history', debounce(refresh, 120));
  app.on('layer-pixels', debounce(updateThumbs, 250));
  refresh();
}

const thumbs = new Map(); // layer -> canvas
function thumbFor(layer, mask = false) {
  const d = app.doc;
  const c = document.createElement('canvas');
  const k = Math.min(40 / d.width, 30 / d.height);
  c.width = Math.max(1, Math.round(d.width * k)); c.height = Math.max(1, Math.round(d.height * k));
  c.className = 'ly-thumb' + (mask ? ' mask' : '');
  drawThumb(c, layer, mask);
  return c;
}
function drawThumb(c, layer, mask) {
  const x = c.getContext('2d');
  x.clearRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = 'high';
  if (mask) { x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); if (layer.mask) x.drawImage(layer.mask, 0, 0, c.width, c.height); return; }
  if (layer.isGroup) return;
  const cel = layer.cel();
  if (cel) x.drawImage(cel, 0, 0, c.width, c.height);
}
function updateThumbs() {
  for (const [l, c] of thumbs) { drawThumb(c.main, l); if (c.mask) drawThumb(c.mask, l, true); }
}

let dragLayer = null;
function render() {
  list.innerHTML = '';
  thumbs.clear();
  const d = app.doc;
  if (!d) return;
  const rows = [];
  const walk = (g, depth) => {
    for (const l of [...g.children].reverse()) {
      rows.push({ l, depth });
      if (l.isGroup && l.expanded) walk(l, depth + 1);
    }
  };
  walk(d.root, 0);
  for (const { l, depth } of rows) {
    const row = el('div', { class: 'ly-row' + (l === d.active ? ' active' : '') + (l.isGroup ? ' group' : '') + (!l.effectiveVisible() ? ' hidden' : ''), draggable: 'true' });
    row.style.paddingLeft = 4 + depth * 14 + 'px';
    const eye = el('button', { class: 'icon-btn tiny eye', html: icon(l.visible ? 'eye' : 'eyeOff'), 'data-tip': t('ly.visible') });
    eye.onclick = (e) => {
      e.stopPropagation();
      if (e.altKey) { // solo
        const others = d.allLayers().filter((x) => x !== l && !x.isGroup);
        const anyVisible = others.some((x) => x.visible);
        others.forEach((x) => ops.setLayerProp(d, x, 'visible', !anyVisible));
        if (!l.visible) ops.setLayerProp(d, l, 'visible', true);
        return;
      }
      ops.setLayerProp(d, l, 'visible', !l.visible);
    };
    row.append(eye);
    if (l.isGroup) {
      const ex = el('button', { class: 'icon-btn tiny', html: icon(l.expanded ? 'chevDown' : 'chevRight') });
      ex.onclick = (e) => { e.stopPropagation(); l.expanded = !l.expanded; render(); };
      row.append(ex, el('span', { class: 'ly-folder', html: icon('folder') }));
    } else {
      if (l.clip) row.append(el('span', { class: 'ly-clipmark', html: icon('clip') }));
      const main = thumbFor(l);
      main.classList.toggle('sel', l === d.active && !d.editMask);
      main.onclick = (e) => { e.stopPropagation(); d.active = l; d.editMask = false; app.emit('layers'); };
      row.append(main);
      thumbs.set(l, { main });
    }
    if (l.mask) {
      const m = thumbFor(l, true);
      m.classList.toggle('sel', l === d.active && d.editMask);
      m.classList.toggle('off', !l.maskEnabled);
      m.dataset.tip = t('ly.maskTip');
      m.onclick = (e) => {
        e.stopPropagation();
        if (e.shiftKey) { ops.setLayerProp(d, l, 'maskEnabled', !l.maskEnabled); return; }
        d.active = l; d.editMask = true; app.emit('layers');
      };
      row.append(m);
      if (thumbs.get(l)) thumbs.get(l).mask = m; else thumbs.set(l, { main: document.createElement('canvas'), mask: m });
    }
    const name = el('span', { class: 'ly-name' }, l.name);
    name.ondblclick = (e) => {
      e.stopPropagation();
      const inp = el('input', { class: 'ly-rename', value: l.name });
      name.replaceWith(inp); inp.focus(); inp.select();
      const done = (ok) => { if (ok && inp.value.trim() && inp.value !== l.name) ops.setLayerProp(d, l, 'name', inp.value.trim()); else render(); };
      inp.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') done(false); };
      inp.onblur = () => done(true);
    };
    row.append(name);
    const flags = el('span', { class: 'ly-flags' });
    if (l.locked) flags.innerHTML += icon('lock');
    if (l.alphaLock) flags.innerHTML += icon('alphaLock');
    if (l.blend !== 'source-over') flags.append(el('em', {}, t('blend.' + l.blend).slice(0, 3)));
    if (l.opacity < 1) flags.append(el('em', {}, Math.round(l.opacity * 100) + '%'));
    row.append(flags);
    row.onclick = () => { d.active = l; if (!l.mask) d.editMask = false; app.emit('layers'); };
    row.oncontextmenu = (e) => { e.preventDefault(); d.active = l; app.emit('layers'); layerMenu(e.clientX, e.clientY); };
    // drag & drop
    row.addEventListener('dragstart', (e) => { dragLayer = l; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'layer'); row.classList.add('dragging'); });
    row.addEventListener('dragend', () => { dragLayer = null; row.classList.remove('dragging'); clearMarks(); });
    row.addEventListener('dragover', (e) => {
      if (!dragLayer || dragLayer === l) return;
      e.preventDefault();
      const r = row.getBoundingClientRect(), y = (e.clientY - r.top) / r.height;
      clearMarks();
      row.classList.add(l.isGroup && y > 0.3 && y < 0.7 ? 'drop-into' : y < 0.5 ? 'drop-above' : 'drop-below');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop-above', 'drop-below', 'drop-into'));
    row.addEventListener('drop', (e) => {
      e.preventDefault();
      const src = dragLayer; if (!src || src === l) return;
      // prevent dropping a group into itself
      for (let p = l; p; p = p.parent) if (p === src) return;
      const into = row.classList.contains('drop-into'), above = row.classList.contains('drop-above');
      clearMarks();
      if (into) ops.moveLayerTo(d, src, l, l.children.length);
      else {
        const parent = l.parent, idx = parent.children.indexOf(l);
        ops.moveLayerTo(d, src, parent, above ? idx + 1 : idx);
      }
    });
    list.append(row);
  }
}
function clearMarks() { list.querySelectorAll('.drop-above,.drop-below,.drop-into').forEach((r) => r.classList.remove('drop-above', 'drop-below', 'drop-into')); }

function layerMenu(x, y) {
  import('./menu.js').then(({ contextMenu }) => contextMenu(x, y, [
    'layerProps', 'duplicateLayer', 'deleteLayer', '-', 'addMask', 'addMaskFromSel', 'applyMask', 'deleteMask', '-',
    'toggleClip', 'toggleAlphaLock', 'toggleLock', '-', 'mergeDown', 'mergeVisible', 'flatten', '-', 'selectLayerAlpha',
  ]));
}
