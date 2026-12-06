// SlaxxPAINT – left tool bar with flyout groups + color swatches
import { app } from '../app.js';
import { el } from '../util.js';
import { t } from '../i18n.js';
import { icon } from './icons.js';
import { keyOf, displayKey } from './actions.js';
import { openColorPicker } from './colorpanel.js';
import { getSetting, setSetting } from '../platform.js';

export const GROUPS = [
  ['move'], ['rectSelect', 'ellipseSelect', 'lasso', 'polyLasso'], ['wand', 'colorSelect'], ['crop'], ['transform'],
  '|',
  ['brush'], ['pencil'], ['eraser'], ['bucket', 'gradient'], ['line', 'rect', 'ellipse'], ['text'],
  '|',
  ['smudge', 'blur', 'sharpen'], ['dodge', 'burn', 'sponge'], ['clone', 'heal', 'redeye'], ['picker'],
  '|',
  ['hand', 'zoom'],
];

const lastInGroup = getSetting('lastInGroup', {});

export function buildToolbar(host) {
  host.innerHTML = '';
  const list = el('div', { class: 'tools' });
  let flyout = null;
  const closeFly = () => { if (flyout) { flyout.remove(); flyout = null; } };
  document.addEventListener('pointerdown', (e) => { if (flyout && !flyout.contains(e.target)) closeFly(); });
  const buttons = [];
  for (const g of GROUPS) {
    if (g === '|') { list.append(el('div', { class: 'tool-sep' })); continue; }
    const gid = g[0];
    const cur = () => app.tools[lastInGroup[gid]] && g.includes(lastInGroup[gid]) ? lastInGroup[gid] : g[0];
    const b = el('button', { class: 'tool-btn' + (g.length > 1 ? ' has-group' : '') });
    const render = () => {
      const id = cur(), tool = app.tools[id];
      b.innerHTML = icon(tool.icon) + (g.length > 1 ? '<i class="corner"></i>' : '');
      const k = keyOf('tool.' + id);
      b.dataset.tip = t('tool.' + id) + (k ? `  (${displayKey(k)})` : '') + (g.length > 1 ? ' – ' + t('tip.groupMore') : '');
      b.classList.toggle('on', app.tool && g.includes(app.tool.id));
    };
    const openFly = () => {
      closeFly();
      const r = b.getBoundingClientRect();
      flyout = el('div', { class: 'flyout', style: { left: r.right + 6 + 'px', top: r.top + 'px' } });
      for (const id of g) {
        const k = keyOf('tool.' + id);
        const item = el('button', { class: 'fly-item' + (app.tool && app.tool.id === id ? ' on' : ''), html: icon(app.tools[id].icon) + `<span>${t('tool.' + id)}</span><kbd>${k ? displayKey(k) : ''}</kbd>` });
        item.onclick = () => { select(id); closeFly(); };
        flyout.append(item);
      }
      document.body.append(flyout);
    };
    const select = (id) => { lastInGroup[gid] = id; setSetting('lastInGroup', lastInGroup); app.setTool(id); };
    let lp = null;
    b.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      lp = setTimeout(() => { lp = 'done'; if (g.length > 1) openFly(); }, 450);
    });
    b.addEventListener('pointerup', (e) => {
      if (lp === 'done') { lp = null; return; }
      clearTimeout(lp); lp = null;
      const r = b.getBoundingClientRect();
      if (g.length > 1 && e.clientX > r.right - 10 && e.clientY > r.bottom - 10) { openFly(); return; }
      select(cur());
    });
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (g.length > 1) openFly(); });
    buttons.push({ render, g, gid });
    list.append(b);
  }
  // color swatches
  const sw = el('div', { class: 'swatches' });
  const fg = el('button', { class: 'sw fg', 'data-tip': t('tip.fgColor') });
  const bg = el('button', { class: 'sw bg', 'data-tip': t('tip.bgColor') });
  const swap = el('button', { class: 'sw-mini swap', html: icon('swap'), 'data-tip': t('tip.swapColors') + ' (X)' });
  const reset = el('button', { class: 'sw-mini reset', html: icon('reset'), 'data-tip': t('tip.resetColors') + ' (D)' });
  fg.onclick = () => openColorPicker('fg', fg);
  bg.onclick = () => openColorPicker('bg', bg);
  swap.onclick = () => app.swapColors();
  reset.onclick = () => { app.setFg('#000000'); app.setBg('#ffffff'); };
  sw.append(bg, fg, swap, reset);
  const qm = el('button', { class: 'tool-btn qm', html: icon('mask'), 'data-tip': t('a.quickMask') + ' (Q)' });
  qm.onclick = () => { import('./actions.js').then((a) => a.run('quickMask')); };
  host.append(list, el('div', { class: 'grow' }), qm, sw);
  const update = () => {
    buttons.forEach((x) => x.render());
    fg.style.background = app.fg; bg.style.background = app.bg;
    qm.classList.toggle('on', app.quickMask);
  };
  app.on('tool', () => {
    if (app.tool) for (const x of buttons) if (x.g.includes(app.tool.id)) { lastInGroup[x.gid] = app.tool.id; }
    update();
  });
  app.on('color', update);
  app.on('quickmask', update);
  app.on('lang', () => buildToolbar(host));
  update();
}
