// SlaxxPAINT – context sensitive tool options bar
import { app } from '../app.js';
import { el, clamp, hexToRgb } from '../util.js';
import { t } from '../i18n.js';
import { icon } from './icons.js';
import { persist } from '../tools/paint.js';
import { BRUSH_PRESETS, applyPreset, loadCustom, saveCustom } from '../brush.js';
import { promptBox } from './dialogs.js';
import { toast } from './toast.js';

let host = null;
export function buildOptionsBar(h) {
  host = h;
  app.on('tool', render);
  app.on('settings', (k) => { if (k === 'advanced') render(); });
  app.on('tool-options', render);
  render();
}

function save(tool) { persist(tool); }

function rangeCtl(tool, o, compact = true) {
  const s = tool.s;
  const toSlider = (v) => (o.log ? Math.log(v / o.min) / Math.log(o.max / o.min) * 1000 : v);
  const fromSlider = (v) => (o.log ? Math.round(o.min * Math.pow(o.max / o.min, v / 1000)) : +v);
  const fmt = (v) => (o.pct ? Math.round(v * 100) + '%' : (Math.round(v * 100) / 100) + (o.unit || ''));
  const rng = el('input', { type: 'range', min: o.log ? 0 : o.min, max: o.log ? 1000 : o.max, step: o.log ? 1 : o.step, value: toSlider(s[o.k]) });
  const val = el('input', { class: 'opt-val', type: 'text', value: fmt(s[o.k]) });
  rng.addEventListener('input', () => { s[o.k] = clamp(fromSlider(rng.value), o.min, o.max); val.value = fmt(s[o.k]); app.requestRender(); });
  rng.addEventListener('change', () => save(tool));
  val.addEventListener('change', () => {
    let v = parseFloat(val.value);
    if (isNaN(v)) v = s[o.k]; else if (o.pct) v /= 100;
    s[o.k] = clamp(v, o.min, o.max); rng.value = toSlider(s[o.k]); val.value = fmt(s[o.k]); save(tool);
  });
  val.addEventListener('focus', () => val.select());
  const wrap = el('label', { class: 'opt opt-range' + (compact ? '' : ' wide') }, el('span', { class: 'opt-lbl' }, t(o.label)), rng, val);
  wrap.update = () => { rng.value = toSlider(s[o.k]); val.value = fmt(s[o.k]); };
  return wrap;
}
function checkCtl(tool, o) {
  const cb = el('input', { type: 'checkbox' }); cb.checked = !!tool.s[o.k];
  cb.addEventListener('change', () => { tool.s[o.k] = cb.checked; save(tool); app.requestRender(); });
  return el('label', { class: 'opt opt-check' }, cb, el('span', {}, t(o.label)));
}
function selectCtl(tool, o) {
  const sel = el('select');
  for (const [v, l] of o.options) sel.append(el('option', { value: v }, /\./.test(String(l)) ? t(l) : l));
  sel.value = tool.s[o.k];
  sel.addEventListener('change', () => { tool.s[o.k] = typeof o.options[0][0] === 'number' ? +sel.value : sel.value; save(tool); app.requestRender(); });
  return el('label', { class: 'opt' }, el('span', { class: 'opt-lbl' }, t(o.label)), sel);
}
const SEL_ICONS = { replace: 'selReplace', add: 'selAdd', subtract: 'selSub', intersect: 'selInt' };
function segCtl(tool, o) {
  const wrap = el('div', { class: 'seg' });
  const btns = o.options.map(([v, l]) => {
    const b = el('button', { class: tool.s[o.k] === v ? 'on' : '', 'data-tip': t(l) });
    if (o.icons) b.innerHTML = icon(SEL_ICONS[v]); else b.textContent = t(l);
    b.onclick = () => { tool.s[o.k] = v; btns.forEach((x) => x.classList.toggle('on', x === b)); save(tool); app.requestRender(); };
    return b;
  });
  wrap.append(...btns);
  return el('div', { class: 'opt' }, o.label ? el('span', { class: 'opt-lbl' }, t(o.label)) : null, wrap);
}
function symmetryCtl() {
  const sym = app.symmetry;
  const sel = el('select');
  for (const [v, l] of [['off', 'sym.off'], ['h', 'sym.h'], ['v', 'sym.v'], ['hv', 'sym.hv'], ['radial', 'sym.radial']]) sel.append(el('option', { value: v }, t(l)));
  sel.value = sym.mode;
  const seg = el('input', { type: 'number', class: 'opt-num', min: 2, max: 32, value: sym.segments, 'data-tip': t('sym.segments') });
  seg.style.display = sym.mode === 'radial' ? '' : 'none';
  sel.onchange = () => { sym.mode = sel.value; seg.style.display = sym.mode === 'radial' ? '' : 'none'; app.requestRender(); };
  seg.onchange = () => { sym.segments = clamp(+seg.value || 6, 2, 32); app.requestRender(); };
  return el('label', { class: 'opt' }, el('span', { class: 'opt-lbl', html: icon('symmetry') }), sel, seg);
}
function presetCtl(tool) {
  const btn = el('button', { class: 'opt-preset' });
  const name = () => { const c = loadCustom().find((b) => b.id === tool.s.preset); return c ? c.name : t('preset.' + tool.s.preset); };
  btn.innerHTML = `${icon('brush')}<span>${name()}</span>${icon('chevDown')}`;
  btn.onclick = () => openPresetMenu(tool, btn);
  return btn;
}

export function presetPreview(s, w = 120, h = 34, color = null) {
  // small stroke preview
  const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2;
  const x = c.getContext('2d');
  import('../brush.js').then(({ Stroke, stampDab }) => {
    const col = color || hexToRgb(getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#e8f0fc');
    const st = { ...s, size: s.tip === 'pixel' ? 5 : Math.min(s.size, h * 1.2) * 1.6, smoothing: 0, buildup: false, scatter: (s.scatter || 0) * 0.5 };
    const stroke = new Stroke(st, (dab) => stampDab(x, dab, st, col), { catchUp: false });
    const N = 40;
    for (let i = 0; i <= N; i++) {
      const tt = i / N;
      const p = { x: 14 + tt * (c.width - 28), y: c.height / 2 + Math.sin(tt * Math.PI * 2) * c.height * 0.22, pressure: Math.sin(tt * Math.PI) * 0.9 + 0.1 };
      if (i === 0) stroke.begin(p); else stroke.add(p);
    }
  });
  return c;
}

function openPresetMenu(tool, anchor) {
  const r = anchor.getBoundingClientRect();
  const menu = el('div', { class: 'popover presets', style: { left: r.left + 'px', top: r.bottom + 4 + 'px' } });
  const all = [...BRUSH_PRESETS.map((p) => ({ ...p, name: t('preset.' + p.id) })), ...loadCustom()];
  for (const p of all) {
    const item = el('button', { class: 'preset-item' + (tool.s.preset === p.id ? ' on' : '') }, presetPreview({ ...p, flow: p.flow ?? 1 }, 110, 26), el('span', {}, p.name));
    item.onclick = () => { applyPreset(tool.s, p.id); persist(tool); close(); render(); app.emit('brush-preset'); };
    if (p.custom) {
      const del = el('button', { class: 'icon-btn tiny', html: icon('trash') });
      del.onclick = (e) => { e.stopPropagation(); saveCustom(loadCustom().filter((b) => b.id !== p.id)); item.remove(); };
      item.append(del);
    }
    menu.append(item);
  }
  const add = el('button', { class: 'btn small full' }, '+ ' + t('preset.saveCurrent'));
  add.onclick = async () => {
    close();
    const n = await promptBox(t('preset.saveCurrent'), t('lbl.name'), t('preset.my'));
    if (!n) return;
    const list = loadCustom();
    const id = 'c' + Date.now();
    const { preset, ...rest } = tool.s;
    list.push({ ...rest, id, name: n, custom: true });
    saveCustom(list);
    tool.s.preset = id; persist(tool); render();
    toast(t('msg.presetSaved'));
  };
  menu.append(add);
  document.body.append(menu);
  const close = () => { menu.remove(); document.removeEventListener('pointerdown', out, true); };
  const out = (e) => { if (!menu.contains(e.target) && e.target !== anchor) close(); };
  setTimeout(() => document.addEventListener('pointerdown', out, true));
}

function moreCtl(tool, o) {
  const btn = el('button', { class: 'icon-btn', html: icon('sliders'), 'data-tip': t('opt.more') });
  btn.onclick = () => {
    const r = btn.getBoundingClientRect();
    const pop = el('div', { class: 'popover more', style: { left: Math.min(r.left, innerWidth - 340) + 'px', top: r.bottom + 4 + 'px' } });
    for (const it of o.items) pop.append(ctl(tool, it, false));
    document.body.append(pop);
    const close = (e) => { if (!pop.contains(e.target) && e.target !== btn && !btn.contains(e.target)) { pop.remove(); document.removeEventListener('pointerdown', close, true); } };
    setTimeout(() => document.addEventListener('pointerdown', close, true));
  };
  return btn;
}

function ctl(tool, o, compact = true) {
  switch (o.type) {
    case 'range': return rangeCtl(tool, o, compact);
    case 'check': return checkCtl(tool, o);
    case 'select': return selectCtl(tool, o);
    case 'seg': return segCtl(tool, o);
    case 'symmetry': return symmetryCtl();
    case 'preset': return presetCtl(tool);
    case 'more': return moreCtl(tool, o);
    case 'button': { const b = el('button', { class: 'btn small' + (o.primary ? ' primary' : '') }, t(o.label)); b.onclick = o.action; return b; }
    case 'hint': return el('span', { class: 'opt-hint' }, t(o.label));
    default: return el('span');
  }
}

export function render() {
  if (!host) return;
  host.innerHTML = '';
  const tool = app.tool;
  if (!tool) return;
  host.append(el('div', { class: 'opt-tool', html: icon(tool.icon) + `<span>${t('tool.' + tool.id)}</span>` }));
  for (const o of tool.options || []) {
    if (o.adv && !app.settings.advanced) continue;
    const c = ctl(tool, o);
    if (o.adv) c.classList.add('adv');
    host.append(c);
  }
}
/** update visible values after size changes via keyboard */
export function refreshValues() { render(); }
