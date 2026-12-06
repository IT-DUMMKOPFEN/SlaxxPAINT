// SlaxxPAINT – menu bar + context menus
import { el } from '../util.js';
import { t } from '../i18n.js';
import { actions, run, keyOf, displayKey } from './actions.js';
import { icon } from './icons.js';

export const MENUS = [
  ['menu.file', ['newImage', 'open', { sub: 'recent', label: 'menu.recent' }, '-', 'save', 'saveAs', 'exportAs', { label: 'menu.exportAnim', items: ['exportGif', 'exportSheet', 'exportSeq'] }, '-', 'importLayer', '-', 'closeDoc', 'quit']],
  ['menu.edit', ['undo', 'redo', '-', 'cut', 'copy', 'copyMerged', 'paste', 'pasteNew', '-', 'clear', 'fillFg', 'fillBg', '-', 'transformTool', '-', 'preferences', 'shortcuts']],
  ['menu.image', ['imageSize', 'canvasSize', { label: 'menu.pixelScale', items: ['scale2', 'scale3', 'scale4', 'scaleHalf'] }, '-', 'rotateCW', 'rotateCCW', 'rotate180', 'rotateArbitrary', 'flipH', 'flipV', '-', 'cropToSel', 'trim', '-', 'reduceColors', 'flatten']],
  ['menu.layer', ['newLayer', 'newGroup', 'duplicateLayer', 'deleteLayer', 'layerProps', '-', 'layerViaCopy', 'layerViaCut', '-', { label: 'menu.mask', items: ['addMask', 'addMaskFromSel', 'applyMask', 'deleteMask', 'toggleMaskEdit'] }, '-', 'toggleClip', 'toggleAlphaLock', 'toggleLock', '-', 'layerUp', 'layerDown', 'mergeDown', 'mergeVisible', 'flatten', '-', 'flipLayerH', 'flipLayerV']],
  ['menu.select', ['selectAll', 'deselect', 'invertSel', '-', 'featherSel', 'growSel', 'shrinkSel', 'borderSel', '-', 'selectLayerAlpha', 'quickMask']],
  ['menu.colors', ['f.brightnessContrast', 'f.levels', 'f.curves', 'f.hueSat', 'f.colorBalance', 'f.exposure', 'f.whiteBalance', 'f.vibrance', '-', 'autoContrast', 'autoColor', 'autoWhiteBalance', '-', 'f.blackWhite', 'desaturate', 'f.sepia', 'invert', 'f.posterize', 'f.threshold']],
  ['menu.filter', ['repeatFilter', '-', 'f.gaussianBlur', 'f.motionBlur', '-', 'f.unsharpMask', 'sharpen', '-', 'f.addNoise', 'f.reduceNoise', '-', 'f.vignette', 'f.glow', 'f.pixelate', 'f.oilPaint', 'f.emboss', 'edges']],
  ['menu.view', ['zoomIn', 'zoomOut', 'fitView', 'zoom100', '-', 'rotateViewL', 'rotateViewR', 'resetRotation', 'mirrorView', '-', 'pixelGrid', 'grid', 'gridSettings', 'tiled', 'showSelection', '-', 'toggleTimeline', 'advancedMode', 'theme']],
  ['menu.anim', ['newFrame', 'duplicateFrame', 'deleteFrame', 'frameLeft', 'frameRight', '-', 'play', 'prevFrame', 'nextFrame', '-', 'onion', '-', 'exportGif', 'exportSheet', 'exportSeq']],
  ['menu.help', ['help', 'shortcutList', 'paintHistory', '-', 'about']],
];

let openMenu = null;
let dynamic = {}; // sub -> () => [{label, run}]
export function registerSub(name, fn) { dynamic[name] = fn; }

function closeAll() {
  document.querySelectorAll('.menu-pop').forEach((m) => m.remove());
  document.querySelectorAll('.menubar .mb-item.open').forEach((m) => m.classList.remove('open'));
  openMenu = null;
}

function buildItems(items, pop) {
  for (const it of items) {
    if (it === '-') { pop.append(el('div', { class: 'menu-sep' })); continue; }
    if (typeof it === 'object') {
      const row = el('div', { class: 'menu-item sub' }, el('span', { class: 'mi-check' }), el('span', { class: 'mi-label' }, t(it.label)), el('span', { class: 'mi-key', html: icon('chevRight') }));
      let child = null;
      row.addEventListener('pointerenter', () => {
        pop.querySelectorAll(':scope > .menu-item.sub-open').forEach((x) => { if (x !== row) { x.classList.remove('sub-open'); x._child && x._child.remove(); } });
        if (child && child.isConnected) return;
        child = el('div', { class: 'menu-pop child' });
        const list = it.items || (dynamic[it.sub] ? dynamic[it.sub]() : []);
        if (it.sub) {
          if (!list.length) child.append(el('div', { class: 'menu-item disabled' }, el('span', { class: 'mi-check' }), el('span', { class: 'mi-label' }, t('menu.empty'))));
          for (const d of list) {
            const r = el('div', { class: 'menu-item' }, el('span', { class: 'mi-check' }), el('span', { class: 'mi-label' }, d.label), el('span', { class: 'mi-key' }));
            r.onclick = () => { closeAll(); d.run(); };
            child.append(r);
          }
        } else buildItems(list, child);
        document.body.append(child);
        const rr = row.getBoundingClientRect();
        let x = rr.right - 2, y = rr.top - 4;
        if (x + child.offsetWidth > innerWidth) x = rr.left - child.offsetWidth + 2;
        if (y + child.offsetHeight > innerHeight) y = innerHeight - child.offsetHeight - 4;
        child.style.left = x + 'px'; child.style.top = y + 'px';
        row.classList.add('sub-open'); row._child = child;
      });
      pop.append(row);
      continue;
    }
    const a = actions[it];
    if (!a) continue;
    const enabled = !a.enabled || a.enabled();
    const checked = a.checked && a.checked();
    const row = el('div', { class: 'menu-item' + (enabled ? '' : ' disabled') },
      el('span', { class: 'mi-check', html: checked ? icon('check') : '' }),
      el('span', { class: 'mi-label' }, t(a.label) + (a.dialog ? '…' : '')),
      el('span', { class: 'mi-key' }, displayKey(keyOf(it))));
    row.addEventListener('pointerenter', () => {
      pop.querySelectorAll(':scope > .menu-item.sub-open').forEach((x) => { x.classList.remove('sub-open'); x._child && x._child.remove(); });
    });
    if (enabled) row.onclick = () => { closeAll(); setTimeout(() => run(it), 0); };
    pop.append(row);
  }
}

function popAt(items, x, y, cls = '') {
  const pop = el('div', { class: 'menu-pop ' + cls });
  buildItems(items, pop);
  document.body.append(pop);
  if (x + pop.offsetWidth > innerWidth) x = innerWidth - pop.offsetWidth - 4;
  if (y + pop.offsetHeight > innerHeight) y = Math.max(4, innerHeight - pop.offsetHeight - 4);
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
  return pop;
}

export function buildMenubar(host) {
  host.innerHTML = '';
  for (const [label, items] of MENUS) {
    const m = el('button', { class: 'mb-item' }, t(label));
    const open = () => {
      closeAll();
      const r = m.getBoundingClientRect();
      m.classList.add('open');
      popAt(items, r.left, r.bottom + 2);
      openMenu = m;
    };
    m.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (openMenu === m) closeAll(); else open(); });
    m.addEventListener('pointerenter', () => { if (openMenu && openMenu !== m) open(); });
    host.append(m);
  }
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.menu-pop') && !e.target.closest('.menubar')) closeAll(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.querySelector('.menu-pop')) { closeAll(); e.stopPropagation(); } }, true);
  window.addEventListener('blur', closeAll);
}

export function contextMenu(x, y, items) {
  closeAll();
  popAt(items, x, y, 'ctx');
}
