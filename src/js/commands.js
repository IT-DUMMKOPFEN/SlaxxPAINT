// SlaxxPAINT – all menu commands / shortcuts and their dialogs
import { app } from './app.js';
import { el, canvas, clamp } from './util.js';
import { t, getLang, setLang } from './i18n.js';
import { def, actions, run, keyOf, setKey, resetKeys, displayKey, comboFromEvent } from './ui/actions.js';
import { modal, form, confirmBox, alertBox } from './ui/dialogs.js';
import { toast } from './ui/toast.js';
import * as ops from './ops.js';
import * as S from './selection.js';
import * as D from './docs.js';
import * as C from './clipboard.js';
import { ADJUSTMENTS, FILTERS, INSTANT, findFilter, defaults, histogram } from './filters.js';
import { getData } from './pixels.js';
import { snapRegion, restoreRegion, fnEntry } from './doc.js';
import { reduceToPalette, medianCut, PALETTES, PALETTE_NAMES, PALETTE_GROUPS, paletteSwatchCanvas } from './palettes.js';
import { currentPalette } from './ui/colorpanel.js';
import { setOpen as setTimelineOpen, togglePlay } from './ui/timeline.js';
import { showHelp, showAbout, showHistory, showShortcuts } from './help.js';
import { getSetting, setSetting, quitApp, isTauri } from './platform.js';
import { refreshValues } from './ui/optionsbar.js';

const hasDoc = () => !!app.doc;
const hasSel = () => !!(app.doc && app.doc.sel);
const hasLayer = () => !!(app.doc && app.doc.active);
const hasRaster = () => !!(app.doc && app.doc.active && !app.doc.active.isGroup);
const hasMask = () => !!(app.doc && app.doc.active && app.doc.active.mask);
const multiFrame = () => !!(app.doc && app.doc.frames.length > 1);

// ------------------------------------------------------------ dialogs
export async function newImageDialog() {
  const presets = [
    ['1920x1080', 'Full HD 1920 × 1080'], ['1280x720', 'HD 1280 × 720'], ['3840x2160', '4K 3840 × 2160'], ['1080x1080', t('np.square') + ' 1080 × 1080'],
    ['1080x1920', t('np.story') + ' 1080 × 1920'], ['2480x3508', 'A4 300 dpi 2480 × 3508'], ['3508x2480', 'A4 quer / landscape 3508 × 2480'], ['800x600', '800 × 600'],
    ['16x16', 'Pixel 16 × 16'], ['32x32', 'Pixel 32 × 32'], ['64x64', 'Pixel 64 × 64'], ['128x128', 'Pixel 128 × 128'], ['256x256', 'Pixel 256 × 256'],
    ['160x144', 'Game Boy 160 × 144'], ['256x240', 'NES 256 × 240'], ['320x240', 'Retro 320 × 240'], ['custom', t('np.custom')],
  ];
  const last = getSetting('newImage', { preset: '1920x1080', w: 1920, h: 1080, bg: 'white', color: '#ffffff' });
  const f = form([
    { k: 'preset', type: 'select', label: 'np.preset', options: presets },
    { k: 'w', type: 'number', label: 'np.width', min: 1, max: 16384, unit: 'px' },
    { k: 'h', type: 'number', label: 'np.height', min: 1, max: 16384, unit: 'px' },
    { k: 'bg', type: 'seg', label: 'np.background', options: [['white', 'np.white'], ['transparent', 'np.transparent'], ['black', 'np.black'], ['color', 'np.color']] },
    { k: 'color', type: 'color', label: 'np.bgColor' },
  ], last, (v, k) => {
    if (k === 'preset' && v.preset !== 'custom') { const [w, h] = v.preset.split('x').map(Number); f.set('w', w); f.set('h', h); }
    if (k === 'w' || k === 'h') f.set('preset', 'custom');
    f.el.children[4].style.display = v.bg === 'color' ? '' : 'none';
  });
  f.el.children[4].style.display = last.bg === 'color' ? '' : 'none';
  const ok = await modal({ title: t('a.newImage'), body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.create'), value: true, primary: true }], width: 440 });
  if (!ok) return;
  const v = f.values;
  setSetting('newImage', v);
  const w = clamp(Math.round(v.w) || 1, 1, 16384), h = clamp(Math.round(v.h) || 1, 1, 16384);
  if (w * h > 120e6) { toast(t('msg.tooBig'), 'error'); return; }
  const bg = v.bg === 'white' ? '#ffffff' : v.bg === 'black' ? '#000000' : v.bg === 'color' ? v.color : 'transparent';
  D.newDocument(w, h, bg);
  if (w <= 256 && h <= 256) { app.setSetting('pixelGrid', true); }
}

async function imageSizeDialog() {
  const d = app.doc;
  const f = form([
    { k: 'w', type: 'number', label: 'np.width', min: 1, max: 16384, unit: 'px' },
    { k: 'h', type: 'number', label: 'np.height', min: 1, max: 16384, unit: 'px' },
    { k: 'pct', type: 'number', label: 'is.percent', min: 1, max: 10000, unit: '%' },
    { k: 'keep', type: 'check', label: 'opt.keepRatio' },
    { k: 'method', type: 'select', label: 'is.method', options: [['smooth', 'is.smooth'], ['bicubic', 'is.bicubic'], ['lanczos', 'is.lanczos'], ['nearest', 'is.nearest']] },
  ], { w: d.width, h: d.height, pct: 100, keep: true, method: d.width <= 256 ? 'nearest' : 'smooth' }, (v, k) => {
    if (k === 'w' && v.keep) { f.set('h', Math.max(1, Math.round((v.w * d.height) / d.width))); f.set('pct', Math.round((v.w / d.width) * 100)); }
    if (k === 'h' && v.keep) { f.set('w', Math.max(1, Math.round((v.h * d.width) / d.height))); f.set('pct', Math.round((v.h / d.height) * 100)); }
    if (k === 'pct') { f.set('w', Math.max(1, Math.round((d.width * v.pct) / 100))); f.set('h', Math.max(1, Math.round((d.height * v.pct) / 100))); }
  });
  const ok = await modal({ title: t('a.imageSize'), body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.ok'), value: true, primary: true }] });
  if (ok) ops.resizeImage(d, f.values.w, f.values.h, f.values.method);
}

function anchorPicker(onPick) {
  const grid = el('div', { class: 'anchor-grid' });
  let cur = 4;
  const btns = [];
  for (let i = 0; i < 9; i++) {
    const b = el('button', { type: 'button', class: i === cur ? 'on' : '' });
    b.onclick = () => { cur = i; btns.forEach((x, j) => x.classList.toggle('on', j === i)); onPick((i % 3) / 2, Math.floor(i / 3) / 2); };
    btns.push(b); grid.append(b);
  }
  return grid;
}
async function canvasSizeDialog() {
  const d = app.doc;
  let ax = 0.5, ay = 0.5;
  const f = form([
    { k: 'w', type: 'number', label: 'np.width', min: 1, max: 16384, unit: 'px' },
    { k: 'h', type: 'number', label: 'np.height', min: 1, max: 16384, unit: 'px' },
    { k: 'anchor', type: 'html', html: el('div', { class: 'form-row' }, el('span', { class: 'lbl' }, t('cs.anchor')), anchorPicker((x, y) => { ax = x; ay = y; })) },
  ], { w: d.width, h: d.height });
  const ok = await modal({ title: t('a.canvasSize'), body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.ok'), value: true, primary: true }] });
  if (ok) ops.canvasSize(d, clamp(Math.round(f.values.w), 1, 16384), clamp(Math.round(f.values.h), 1, 16384), ax, ay);
}
async function rotateDialog() {
  const f = form([
    { k: 'angle', type: 'range', label: 'rot.angle', min: -180, max: 180, step: 0.1, def: 0, unit: '°' },
    { k: 'mode', type: 'select', label: 'rot.mode', def: 'expand', options: [['expand', 'rot.expand'], ['crop', 'rot.crop'], ['keep', 'rot.keep']] },
  ]);
  const ok = await modal({ title: t('a.rotateArbitrary'), body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.ok'), value: true, primary: true }] });
  if (ok && f.values.angle) ops.rotateArbitrary(app.doc, f.values.angle, f.values.mode);
}
async function numberPrompt(title, label, def, min, max, unit = 'px') {
  const f = form([{ k: 'v', type: 'number', label, min, max, def, unit }]);
  const ok = await modal({ title, body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.ok'), value: true, primary: true }] });
  return ok ? clamp(+f.values.v || 0, min, max) : null;
}

/** generic filter/adjustment dialog with live preview */
let lastFilter = null;
export async function filterDialog(spec, params) {
  const doc = app.doc;
  const l = doc && doc.active;
  if (!l || l.isGroup) { toast(t('msg.noLayer')); return; }
  if (l.locked) { toast(t('msg.layerLocked')); return; }
  app.commitPending();
  const target = doc.editMask && l.mask ? l.mask : l.cel(doc.frame, true);
  const full = { x: 0, y: 0, w: doc.width, h: doc.height };
  const before = snapRegion(target, full);
  const orig = getData(target);
  const vals = params || getSetting('filter.' + spec.id, null) || defaults(spec);
  for (const p of spec.params) if ('def' in p && !(p.k in vals)) vals[p.k] = typeof p.def === 'object' ? JSON.parse(JSON.stringify(p.def)) : p.def;
  let preview = true;
  const fields = spec.params.map((p) => (p.type === 'action' ? { ...p, ctx: () => orig } : p));
  const apply = () => {
    const img = new ImageData(new Uint8ClampedArray(orig.data), orig.width, orig.height);
    const out = preview ? spec.apply(img, vals) || img : orig;
    const x = target.getContext('2d');
    x.putImageData(out, 0, 0);
    if (doc.sel && preview) S.limitToSelection(doc, target, before.canvas, full, { x: 0, y: 0 });
    app.invalidate();
  };
  let timer = null;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(apply, orig.width * orig.height > 2e6 ? 160 : 40); };
  const f = form(fields, vals, (v) => { Object.assign(vals, v); if (v.channel !== undefined) f.set('hist', hist, v.channel); schedule(); });
  Object.assign(vals, f.values);
  const hist = histogram(orig);
  f.set('hist', hist, 'rgb');
  if (f.setters.__curveHist) f.setters.__curveHist(hist);
  const pv = el('label', { class: 'form-row check preview-toggle' }, el('input', { type: 'checkbox', checked: true }), el('span', {}, t('f.preview')));
  pv.querySelector('input').onchange = (e) => { preview = e.target.checked; apply(); };
  const reset = el('button', { class: 'btn small' }, t('btn.reset'));
  reset.onclick = () => { const dv = defaults(spec); for (const [k, v] of Object.entries(dv)) { vals[k] = v; f.set(k, v); } apply(); };
  const body = el('div', {}, f.el, el('div', { class: 'form-row between' }, pv, reset));
  apply();
  const ok = await modal({ title: t('flt.' + spec.id), body, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.ok'), value: true, primary: true }], width: spec.id === 'curves' ? 360 : 430, cls: 'filter-dlg' });
  clearTimeout(timer);
  if (!ok) { restoreRegion(target, before); app.invalidate(); return; }
  if (!preview) { preview = true; apply(); }
  setSetting('filter.' + spec.id, vals);
  lastFilter = { spec, vals: JSON.parse(JSON.stringify(vals)) };
  const after = snapRegion(target, full);
  const isMask = target === l.mask, frame = doc.frame;
  const get = () => (isMask ? l.mask : l.cel(frame, true));
  doc.history.push(fnEntry('flt.' + spec.id, () => { restoreRegion(get(), before); doc.invalidate(); }, () => { restoreRegion(get(), after); doc.invalidate(); }));
  app.invalidate();
  app.emit('layer-pixels', l);
}
function instant(id) {
  const doc = app.doc; if (!doc) return;
  ops.applyPixels(doc, 'flt.' + id, (img) => INSTANT[id](img));
}

async function reduceColorsDialog() {
  const doc = app.doc;
  const opts = [['auto', 'rc.auto'], ['current', 'rc.current'], ...PALETTE_GROUPS.map(([g, ids]) => ({ group: g, options: ids.map((k) => [k, PALETTE_NAMES[k]]) }))];
  const prevBox = el('div', { class: 'pal-preview' });
  const info = el('div', { class: 'hint' });
  const f = form([
    { k: 'source', type: 'select', label: 'rc.palette', def: 'auto', options: opts },
    { k: 'pv', type: 'html', html: el('div', { class: 'form-row col' }, prevBox, info) },
    { k: 'count', type: 'range', label: 'rc.count', min: 2, max: 256, def: 16 },
    { k: 'dither', type: 'select', label: 'exp.dither', def: 'none', options: [['none', 'dither.none'], ['fs', 'dither.fs'], ['bayer4', 'dither.bayer4'], ['bayer8', 'dither.bayer8']] },
    { k: 'strength', type: 'range', label: 'rc.strength', min: 0.1, max: 1, step: 0.05, def: 0.8 },
    { k: 'alpha', type: 'check', label: 'rc.binaryAlpha', def: true },
  ], getSetting('reduceColors', {}), () => upd());
  const src = getData(doc.active.cel(doc.frame, true));
  const palOf = (v) => (v.source === 'auto' ? medianCut(src, v.count) : v.source === 'current' ? currentPalette() : PALETTES[v.source] || []);
  const upd = () => {
    const v = f.values;
    const pal = palOf(v);
    prevBox.innerHTML = '';
    prevBox.append(paletteSwatchCanvas(pal, 380));
    info.textContent = `${pal.length} ${t('rc.colors')}` + (v.source !== 'auto' && v.source !== 'current' ? ' · lospec.com' : '');
    f.el.children[2].style.display = v.source === 'auto' ? '' : 'none';
  };
  upd();
  const ok = await modal({ title: t('a.reduceColors'), body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.ok'), value: true, primary: true }], width: 440 });
  if (!ok) return;
  const v = f.values;
  setSetting('reduceColors', v);
  ops.applyPixels(doc, 'a.reduceColors', (img) => {
    const pal = palOf(v);
    if (!pal || !pal.length) return img;
    return reduceToPalette(img, pal, v.dither, v.strength, v.alpha ? 'binary' : 'keep');
  });
}

async function layerPropsDialog() {
  const doc = app.doc, l = doc.active; if (!l) return;
  const f = form([
    { k: 'name', type: 'text', label: 'lbl.name' },
    { k: 'opacity', type: 'range', label: 'ly.opacity', min: 0, max: 100, unit: '%' },
    { k: 'blend', type: 'select', label: 'ly.blend', options: (await import('./doc.js')).BLEND_MODES.map((m) => [m, 'blend.' + m]) },
    { k: 'visible', type: 'check', label: 'ly.visible' },
    { k: 'clip', type: 'check', label: 'ly.clip' },
    { k: 'alphaLock', type: 'check', label: 'ly.alphaLock' },
    { k: 'locked', type: 'check', label: 'ly.lock' },
  ], { name: l.name, opacity: Math.round(l.opacity * 100), blend: l.blend, visible: l.visible, clip: l.clip, alphaLock: l.alphaLock, locked: l.locked });
  const ok = await modal({ title: t('a.layerProps'), body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.ok'), value: true, primary: true }] });
  if (!ok) return;
  const v = f.values;
  for (const [k, val] of Object.entries({ ...v, opacity: v.opacity / 100 })) ops.setLayerProp(doc, l, k, val);
}

async function gridDialog() {
  const f = form([
    { k: 'gridSize', type: 'number', label: 'grid.size', min: 1, max: 1024, unit: 'px' },
    { k: 'gridColor', type: 'color', label: 'grid.color' },
    { k: 'grid', type: 'check', label: 'a.grid' },
    { k: 'pixelGrid', type: 'check', label: 'a.pixelGrid' },
  ], { gridSize: app.settings.gridSize, gridColor: app.settings.gridColor, grid: app.settings.grid, pixelGrid: app.settings.pixelGrid });
  const ok = await modal({ title: t('a.gridSettings'), body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.ok'), value: true, primary: true }] });
  if (ok) for (const [k, v] of Object.entries(f.values)) app.setSetting(k, v);
}

async function preferencesDialog() {
  const f = form([
    { k: 'lang', type: 'seg', label: 'pref.language', options: [['de', 'lang.de'], ['en', 'lang.en']] },
    { k: 'theme', type: 'seg', label: 'pref.theme', options: [['dark', 'theme.dark'], ['light', 'theme.light'], ['system', 'theme.system']] },
    { k: 'advanced', type: 'seg', label: 'pref.mode', options: [[false, 'mode.simple'], [true, 'mode.advanced']] },
    { k: 'undo', type: 'number', label: 'pref.undoSteps', min: 10, max: 300 },
    { k: 'h', type: 'html', html: el('p', { class: 'hint' }, t('pref.hint')) },
  ], { lang: getLang(), theme: getSetting('theme', 'dark'), advanced: app.settings.advanced, undo: getSetting('undoLimit', 60) });
  const ok = await modal({ title: t('a.preferences'), body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.ok'), value: true, primary: true }], width: 460 });
  if (!ok) return;
  const v = f.values;
  setSetting('undoLimit', clamp(+v.undo || 60, 10, 300));
  app.docs.forEach((d) => (d.history.limit = getSetting('undoLimit', 60)));
  applyTheme(v.theme);
  app.setSetting('advanced', v.advanced); applyMode();
  if (v.lang !== getLang()) {
    setLang(v.lang);
    if (app.docs.some((d) => d.dirty)) toast(t('msg.langRestart'), 'info', 5000);
    else location.reload();
  }
}

async function shortcutsDialog() {
  const list = el('div', { class: 'sc-list' });
  const groups = Object.keys(actions).filter((id) => !id.startsWith('tool.') || true);
  const draw = (filter = '') => {
    list.innerHTML = '';
    for (const id of groups) {
      const label = t(actions[id].label);
      if (filter && !label.toLowerCase().includes(filter.toLowerCase())) continue;
      const k = el('button', { class: 'sc-key' }, displayKey(keyOf(id)) || '—');
      k.onclick = () => {
        k.textContent = t('sc.press'); k.classList.add('rec');
        const h = (e) => {
          e.preventDefault(); e.stopPropagation();
          if (e.key === 'Escape') { done(); return; }
          if (e.key === 'Backspace' || e.key === 'Delete') { setKey(id, null); done(); return; }
          const c = comboFromEvent(e); if (!c) return;
          setKey(id, c); done();
        };
        const done = () => { document.removeEventListener('keydown', h, true); draw(search.value); };
        document.addEventListener('keydown', h, true);
      };
      list.append(el('div', { class: 'sc-row' }, el('span', {}, label), k));
    }
  };
  const search = el('input', { type: 'text', placeholder: t('sc.search') });
  search.oninput = () => draw(search.value);
  const reset = el('button', { class: 'btn small' }, t('sc.reset'));
  reset.onclick = async () => { if (await confirmBox(t('sc.reset'), t('sc.resetConfirm'))) { resetKeys(); draw(search.value); } };
  draw();
  await modal({ title: t('a.shortcuts'), body: el('div', { class: 'sc-wrap' }, el('div', { class: 'sc-top' }, search, reset), el('p', { class: 'hint' }, t('sc.hint')), list), width: 560 });
}

// ------------------------------------------------------------ theme + mode
export function applyTheme(theme = getSetting('theme', 'dark')) {
  setSetting('theme', theme);
  let th = theme;
  if (theme === 'system') th = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = th;
  app.view && app.view.readTheme();
  app.emit('theme');
}
export function applyMode() {
  document.documentElement.classList.toggle('simple', !app.settings.advanced);
  app.emit('tool-options');
}

// ------------------------------------------------------------ registration
export function registerCommands() {
  const d = () => app.doc;
  // file
  def('newImage', { key: 'Ctrl+N', run: newImageDialog, icon: 'newFile' }).dialog = true;
  def('open', { key: 'Ctrl+O', run: D.openDialog, icon: 'open' }).dialog = true;
  def('save', { key: 'Ctrl+S', run: () => D.save(d()), enabled: hasDoc });
  def('saveAs', { key: 'Ctrl+Shift+S', run: () => D.save(d(), true), enabled: hasDoc }).dialog = true;
  def('exportAs', { key: 'Ctrl+Shift+E', run: () => D.exportDialog(d()), enabled: hasDoc }).dialog = true;
  def('exportGif', { run: () => D.exportAnim('gif'), enabled: hasDoc }).dialog = true;
  def('exportSheet', { run: () => D.exportAnim('sheet'), enabled: hasDoc }).dialog = true;
  def('exportSeq', { run: () => D.exportAnim('seq'), enabled: hasDoc }).dialog = true;
  def('importLayer', { key: 'Ctrl+Shift+O', run: async () => { const { pickFile } = await import('./platform.js'); const f = await pickFile(t('a.importLayer'), D.OPEN_FILTERS()); if (f) D.importAsLayer(f.name, f.bytes); }, enabled: hasDoc }).dialog = true;
  def('closeDoc', { key: 'Ctrl+W', run: () => D.closeDoc(d()), enabled: hasDoc });
  def('quit', { key: 'Ctrl+Q', run: () => requestQuit() });
  // edit
  def('undo', { key: 'Ctrl+Z', run: () => { app.commitPending(); d() && d().history.undo(); }, enabled: () => hasDoc() && (d().history.canUndo() || !!d().float) });
  def('redo', { key: 'Ctrl+Shift+Z', run: () => d() && d().history.redo(), enabled: () => hasDoc() && d().history.canRedo() });
  def('redo2', { key: 'Ctrl+Y', label: 'a.redo', run: () => d() && d().history.redo() });
  def('cut', { key: 'Ctrl+X', run: () => C.cut(), enabled: hasRaster });
  def('copy', { key: 'Ctrl+C', run: () => C.copy(false), enabled: hasRaster });
  def('copyMerged', { key: 'Ctrl+Shift+C', run: () => C.copy(true), enabled: hasDoc });
  def('paste', { key: 'Ctrl+V', run: () => C.paste(false) });
  def('pasteNew', { key: 'Ctrl+Alt+V', run: () => C.paste(true) });
  def('clear', { key: 'Delete', run: () => ops.clearSelection(d()), enabled: hasRaster });
  def('clear2', { key: 'Backspace', label: 'a.clear', run: () => ops.clearSelection(d()), enabled: hasRaster });
  def('fillFg', { key: 'Alt+Backspace', run: () => ops.fillSelection(d(), app.fg), enabled: hasRaster });
  def('fillBg', { key: 'Ctrl+Backspace', run: () => ops.fillSelection(d(), app.bg), enabled: hasRaster });
  def('transformTool', { key: 'Ctrl+T', run: () => app.setTool('transform'), enabled: hasRaster });
  def('preferences', { key: 'Ctrl+,', run: preferencesDialog }).dialog = true;
  def('shortcuts', { run: shortcutsDialog }).dialog = true;
  // image
  def('imageSize', { key: 'Ctrl+Alt+I', run: imageSizeDialog, enabled: hasDoc }).dialog = true;
  def('canvasSize', { key: 'Ctrl+Alt+C', run: canvasSizeDialog, enabled: hasDoc }).dialog = true;
  for (const [id, k] of [['scale2', 2], ['scale3', 3], ['scale4', 4], ['scaleHalf', 0.5]]) def(id, { run: () => ops.resizeImage(d(), d().width * k, d().height * k, 'nearest'), enabled: hasDoc });
  def('rotateCW', { run: () => ops.rotateDoc(d(), 90), enabled: hasDoc });
  def('rotateCCW', { run: () => ops.rotateDoc(d(), 270), enabled: hasDoc });
  def('rotate180', { run: () => ops.rotateDoc(d(), 180), enabled: hasDoc });
  def('rotateArbitrary', { run: rotateDialog, enabled: hasDoc }).dialog = true;
  def('flipH', { run: () => ops.flipDoc(d(), true), enabled: hasDoc });
  def('flipV', { run: () => ops.flipDoc(d(), false), enabled: hasDoc });
  def('cropToSel', { run: () => ops.cropTo(d(), d().sel.bounds), enabled: hasSel });
  def('trim', { run: () => ops.trim(d()), enabled: hasDoc });
  def('reduceColors', { run: reduceColorsDialog, enabled: hasRaster }).dialog = true;
  def('flatten', { run: () => ops.flatten(d()), enabled: hasDoc });
  // layer
  def('newLayer', { key: 'Ctrl+Shift+N', run: () => ops.newLayer(d()), enabled: hasDoc });
  def('newGroup', { key: 'Ctrl+G', run: () => ops.newGroup(d()), enabled: hasDoc });
  def('duplicateLayer', { run: () => ops.duplicateLayer(d()), enabled: hasLayer });
  def('deleteLayer', { run: () => ops.deleteLayer(d()), enabled: hasLayer });
  def('layerProps', { run: layerPropsDialog, enabled: hasLayer }).dialog = true;
  def('layerViaCopy', { key: 'Ctrl+J', run: () => ops.layerViaCopy(d(), false), enabled: hasRaster });
  def('layerViaCut', { key: 'Ctrl+Shift+J', run: () => ops.layerViaCopy(d(), true), enabled: hasRaster });
  def('addMask', { run: () => ops.addMask(d(), 'reveal'), enabled: hasLayer });
  def('addMaskFromSel', { run: () => ops.addMask(d(), 'selection'), enabled: () => hasLayer() && hasSel() });
  def('applyMask', { run: () => ops.applyMask(d()), enabled: hasMask });
  def('deleteMask', { run: () => ops.deleteMask(d()), enabled: hasMask });
  def('toggleMaskEdit', { run: () => { d().editMask = !d().editMask; app.emit('layers'); }, enabled: hasMask, checked: () => hasDoc() && d().editMask });
  def('toggleClip', { run: () => ops.setLayerProp(d(), d().active, 'clip', !d().active.clip), enabled: hasLayer, checked: () => hasLayer() && d().active.clip });
  def('toggleAlphaLock', { key: '/', run: () => ops.setLayerProp(d(), d().active, 'alphaLock', !d().active.alphaLock), enabled: hasLayer, checked: () => hasLayer() && d().active.alphaLock });
  def('toggleLock', { run: () => ops.setLayerProp(d(), d().active, 'locked', !d().active.locked), enabled: hasLayer, checked: () => hasLayer() && d().active.locked });
  def('layerUp', { key: 'Ctrl+]', run: () => ops.raiseLayer(d(), 1), enabled: hasLayer });
  def('layerDown', { key: 'Ctrl+[', run: () => ops.raiseLayer(d(), -1), enabled: hasLayer });
  def('mergeDown', { key: 'Ctrl+E', run: () => ops.mergeDown(d()), enabled: hasRaster });
  def('mergeVisible', { run: () => ops.mergeVisible(d()), enabled: hasDoc });
  def('flipLayerH', { run: () => ops.flipLayer(d(), true), enabled: hasRaster });
  def('flipLayerV', { run: () => ops.flipLayer(d(), false), enabled: hasRaster });
  // select
  def('selectAll', { key: 'Ctrl+A', run: () => S.selectAll(d()), enabled: hasDoc });
  def('deselect', { key: 'Ctrl+D', run: () => S.deselect(d()), enabled: hasSel });
  def('invertSel', { key: 'Ctrl+Shift+I', run: () => S.invert(d()), enabled: hasDoc });
  def('featherSel', { key: 'Shift+F6', run: async () => { const v = await numberPrompt(t('a.featherSel'), 'opt.feather', 8, 1, 250); if (v) S.feather(d(), v); }, enabled: hasSel }).dialog = true;
  def('growSel', { run: async () => { const v = await numberPrompt(t('a.growSel'), 'sel.by', 4, 1, 200); if (v) S.grow(d(), v); }, enabled: hasSel }).dialog = true;
  def('shrinkSel', { run: async () => { const v = await numberPrompt(t('a.shrinkSel'), 'sel.by', 4, 1, 200); if (v) S.shrink(d(), v); }, enabled: hasSel }).dialog = true;
  def('borderSel', { run: async () => { const v = await numberPrompt(t('a.borderSel'), 'sel.width', 4, 1, 200); if (v) S.border(d(), v); }, enabled: hasSel }).dialog = true;
  def('selectLayerAlpha', { run: () => S.fromAlpha(d(), d().active), enabled: hasRaster });
  def('quickMask', { key: 'Q', run: () => toggleQuickMask(), enabled: hasDoc, checked: () => app.quickMask });
  // colors + filters
  for (const f of [...ADJUSTMENTS, ...FILTERS]) def('f.' + f.id, { key: f.key, label: 'flt.' + f.id, run: () => filterDialog(f), enabled: hasRaster }).dialog = true;
  for (const id of Object.keys(INSTANT)) def(id, { label: 'flt.' + id, key: id === 'invert' ? 'Ctrl+I' : id === 'desaturate' ? 'Ctrl+Shift+U' : id === 'autoContrast' ? 'Ctrl+Alt+Shift+L' : null, run: () => instant(id), enabled: hasRaster });
  def('repeatFilter', { key: 'Ctrl+F', run: () => { if (lastFilter) { const v = lastFilter.vals; ops.applyPixels(d(), 'flt.' + lastFilter.spec.id, (img) => lastFilter.spec.apply(img, v)); } }, enabled: () => hasRaster() && !!lastFilter });
  // view
  def('zoomIn', { key: 'Ctrl+=', run: () => app.view.zoomStep(1), enabled: hasDoc });
  def('zoomIn2', { key: 'Ctrl++', label: 'a.zoomIn', run: () => app.view.zoomStep(1) });
  def('zoomIn3', { key: '+', label: 'a.zoomIn', run: () => app.view.zoomStep(1) });
  def('zoomOut', { key: 'Ctrl+-', run: () => app.view.zoomStep(-1), enabled: hasDoc });
  def('zoomOut2', { key: '-', label: 'a.zoomOut', run: () => app.view.zoomStep(-1) });
  def('fitView', { key: 'Ctrl+0', run: () => app.view.fit(), enabled: hasDoc });
  def('zoom100', { key: 'Ctrl+1', run: () => app.view.setZoom(1), enabled: hasDoc });
  def('rotateViewL', { key: '4', run: () => app.view.rotate(-15), enabled: hasDoc });
  def('rotateViewR', { key: '6', run: () => app.view.rotate(15), enabled: hasDoc });
  def('resetRotation', { key: '5', run: () => app.view.rotate(0, true), enabled: hasDoc });
  def('mirrorView', { run: () => app.view.mirror(), enabled: hasDoc, checked: () => hasDoc() && d().view.flip });
  def('pixelGrid', { key: 'Ctrl+Shift+G', run: () => app.setSetting('pixelGrid', !app.settings.pixelGrid), checked: () => app.settings.pixelGrid });
  def('grid', { key: "Ctrl+'", run: () => app.setSetting('grid', !app.settings.grid), checked: () => app.settings.grid });
  def('gridSettings', { run: gridDialog }).dialog = true;
  def('tiled', { run: () => app.setSetting('tiled', !app.settings.tiled), checked: () => app.settings.tiled });
  def('showSelection', { key: 'Ctrl+H', run: () => app.setSetting('showSelection', !app.settings.showSelection), checked: () => app.settings.showSelection });
  def('toggleTimeline', { key: 'Shift+T', run: () => setTimelineOpen(!document.getElementById('timeline').classList.contains('open')), checked: () => document.getElementById('timeline').classList.contains('open') });
  def('advancedMode', { run: () => { app.setSetting('advanced', !app.settings.advanced); applyMode(); }, checked: () => app.settings.advanced });
  def('theme', { key: 'Ctrl+Shift+L', run: () => applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light') });
  def('togglePanels', { key: 'Tab', run: () => document.body.classList.toggle('no-panels') });
  // animation
  def('newFrame', { key: 'Alt+N', run: () => ops.addFrame(d(), false), enabled: hasDoc });
  def('duplicateFrame', { key: 'Alt+D', run: () => ops.addFrame(d(), true), enabled: hasDoc });
  def('deleteFrame', { run: () => ops.deleteFrame(d()), enabled: multiFrame });
  def('frameLeft', { run: () => ops.moveFrame(d(), -1), enabled: multiFrame });
  def('frameRight', { run: () => ops.moveFrame(d(), 1), enabled: multiFrame });
  def('play', { key: 'Enter', run: () => togglePlay(), enabled: multiFrame });
  def('prevFrame', { key: ',', run: () => ops.goFrame(d(), d().frame - 1), enabled: multiFrame });
  def('nextFrame', { key: '.', run: () => ops.goFrame(d(), d().frame + 1), enabled: multiFrame });
  def('onion', { key: 'Alt+O', run: () => { app.setSetting('onion', !app.settings.onion); app.view.invalidateOnion(); app.emit('frames'); }, checked: () => app.settings.onion });
  // help
  def('help', { key: 'F1', run: () => showHelp() });
  def('shortcutList', { run: () => showShortcuts() });
  def('paintHistory', { run: () => showHistory() });
  def('about', { run: () => showAbout() });
  // colors
  def('swapColors', { key: 'X', run: () => app.swapColors() });
  def('resetColors', { key: 'D', run: () => { app.setFg('#000000'); app.setBg('#ffffff'); } });
  def('sizeUp', { key: ']', run: () => changeSize(1) });
  def('sizeDown', { key: '[', run: () => changeSize(-1) });
  def('opacity10', { key: 'Shift+]', label: 'a.hardnessUp', run: () => changeHardness(0.1) });
  def('opacity-10', { key: 'Shift+[', label: 'a.hardnessDown', run: () => changeHardness(-0.1) });
  // tools
  for (const [id, tool] of Object.entries(app.tools)) {
    const a = def('tool.' + id, { key: tool.key, label: 'tool.' + id, run: () => app.setTool(id) });
    a.cycle = (list) => {
      const ids = list.map((x) => x.slice(5));
      const i = app.tool ? ids.indexOf(app.tool.id) : -1;
      app.setTool(ids[(i + 1) % ids.length]);
    };
  }
}

function changeSize(dir) {
  const tl = app.tool; if (!tl || !tl.s || tl.s.size == null) return;
  const s = tl.s.size;
  const step = s < 10 ? 1 : s < 50 ? 5 : s < 200 ? 10 : 50;
  tl.s.size = clamp(s + dir * step, 1, tl.id === 'pencil' ? 64 : 1000);
  refreshValues(); app.requestRender();
}
function changeHardness(d) {
  const tl = app.tool; if (!tl || !tl.s || tl.s.hardness == null) return;
  tl.s.hardness = clamp(Math.round((tl.s.hardness + d) * 10) / 10, 0, 1);
  refreshValues();
}
function toggleQuickMask() {
  const doc = app.doc; if (!doc) return;
  app.commitPending();
  app.quickMask = !app.quickMask;
  if (app.quickMask && !doc.sel) { /* empty selection: paint to add */ }
  app.emit('quickmask');
  app.requestRender();
  toast(t(app.quickMask ? 'msg.quickMaskOn' : 'msg.quickMaskOff'));
}

export async function requestQuit() {
  for (const doc of [...app.docs]) {
    if (!doc.dirty) continue;
    if (!(await D.closeDoc(doc))) return;
  }
  quitApp();
}
export { run, isTauri, alertBox, findFilter, canvas };
