// SlaxxPAINT – document lifecycle: new, open, save, export, close, tabs, autosave
import { app } from './app.js';
import { Doc, Layer } from './doc.js';
import { canvas, el, extOf, stripExt, baseName } from './util.js';
import { t } from './i18n.js';
import * as P from './platform.js';
import { openBytes, writeSlxp, exportImage, OPEN_EXT, EXPORT_FORMATS, exportSpritesheet, exportSequenceZip, decodeToCanvas } from './io/formats.js';
import { toast } from './ui/toast.js';
import { askSave, modal, form } from './ui/dialogs.js';
import { icon } from './ui/icons.js';

export function setupDoc(doc) {
  doc.history.onchange = () => { app.emit('history'); updateTitle(); };
  doc.ensureFrameCount();
  return doc;
}

export function addDoc(doc) {
  setupDoc(doc);
  app.docs.push(doc);
  switchDoc(doc);
  requestAnimationFrame(() => app.view.fit());
  return doc;
}

export function switchDoc(doc) {
  if (app.doc === doc) return;
  app.commitPending();
  if (app.playing) app.emit('stop-playback');
  app.doc = doc;
  if (doc) doc.invalidate();
  app.view.invalidateOnion();
  app.emit('doc');
  app.emit('layers');
  app.emit('frames');
  app.emit('history');
  app.emit('selection');
  app.emit('zoom');
  if (app.tool && app.tool.activate) app.tool.activate();
  updateTitle();
  renderTabs();
  app.requestRender();
}

export function newDocument(w, h, bg = '#ffffff', name) {
  const doc = new Doc(w, h, { name: name || nextUntitled() });
  const l = new Layer(doc, { name: bg === 'transparent' ? t('layer.name') + ' 1' : t('layer.background') });
  const c = canvas(w, h);
  if (bg !== 'transparent') { const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, w, h); }
  l.cels[0] = c;
  doc.addLayer(l, null);
  return addDoc(doc);
}
function nextUntitled() {
  let i = 1;
  const names = new Set(app.docs.map((d) => d.name));
  while (names.has(`${t('doc.untitled')} ${i}`)) i++;
  return `${t('doc.untitled')} ${i}`;
}

export const OPEN_FILTERS = () => [
  { name: t('file.allImages'), extensions: OPEN_EXT },
  { name: 'SlaxxPAINT', extensions: ['slxp'] },
  { name: 'PNG / JPEG / WebP / GIF', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] },
  { name: 'Photoshop', extensions: ['psd'] },
  { name: 'OpenRaster', extensions: ['ora'] },
  { name: 'BMP / ICO / TIFF / TGA', extensions: ['bmp', 'ico', 'tif', 'tiff', 'tga'] },
];

export async function openDialog() {
  const f = await P.pickFile(t('a.open'), OPEN_FILTERS());
  if (f) await openFileData(f.name, f.bytes, f.path);
}

export async function openPath(path) {
  const existing = app.docs.find((d) => d.path === path);
  if (existing) { switchDoc(existing); return; }
  try {
    const bytes = await P.readFile(path);
    await openFileData(baseName(path), bytes, path);
  } catch (e) {
    toast(t('msg.openFailed') + ': ' + baseName(path), 'error');
    removeRecent(path);
  }
}

export async function openFileData(name, bytes, path = null) {
  try {
    const doc = await openBytes(name, bytes);
    if (extOf(name) === 'slxp') { doc.path = path; doc.format = 'slxp'; }
    else { doc.importPath = path; doc.format = extOf(name); }
    addDoc(doc);
    doc.history.markSaved();
    if (path) addRecent(path);
    return doc;
  } catch (e) {
    console.error(e);
    const msg = e && e.message === 'psd-mode' ? t('msg.psdMode') : e && e.message === 'psb' ? t('msg.psdBig') : (e && e.message) || '';
    toast(t('msg.openFailed') + (msg ? ' – ' + msg : ''), 'error', 4000);
    return null;
  }
}

/** add an image file as new layer in the current document */
export async function importAsLayer(name, bytes) {
  const doc = app.doc;
  if (!doc) return openFileData(name, bytes);
  let src;
  try {
    if (extOf(name) === 'slxp' || extOf(name) === 'psd' || extOf(name) === 'ora') { const d = await openBytes(name, bytes); src = d.renderFrame(0); }
    else src = await decodeToCanvas(bytes, extOf(name));
  } catch { toast(t('msg.openFailed'), 'error'); return; }
  const { pasteCanvas } = await import('./clipboard.js');
  pasteCanvas(src, stripExt(name));
}

/** dropped onto the layers panel: every file becomes a new layer */
export async function dropAsLayers(files) {
  let n = 0;
  for (const f of files) {
    const bytes = f.bytes || new Uint8Array(await f.arrayBuffer());
    if (!app.doc) { await openFileData(f.name, bytes, f.path || null); continue; }
    let src;
    try {
      const ext = extOf(f.name);
      if (ext === 'slxp' || ext === 'psd' || ext === 'ora') { const d = await openBytes(f.name, bytes); src = d.renderFrame(0); }
      else src = await decodeToCanvas(bytes, ext);
    } catch { toast(t('msg.openFailed') + ': ' + f.name, 'error'); continue; }
    const { addImageLayer } = await import('./ops.js');
    addImageLayer(app.doc, stripExt(f.name), src);
    n++;
  }
  if (n) toast(t('msg.layersAdded').replace('{n}', n));
}

export async function save(doc = app.doc, saveAs = false) {
  if (!doc) return false;
  app.commitPending();
  try {
    const bytes = await writeSlxp(doc);
    let path = doc.path;
    if (!path || saveAs || !P.isTauri()) {
      path = await P.saveFile(t('a.saveAs'), stripExt(doc.name) + '.slxp', [{ name: 'SlaxxPAINT', extensions: ['slxp'] }], bytes);
      if (!path) return false;
    } else await P.writeFile(path, bytes);
    if (P.isTauri()) { doc.path = path; doc.name = stripExt(baseName(path)); addRecent(path); }
    doc.history.markSaved();
    clearAutosave(doc);
    renderTabs(); updateTitle();
    toast(t('msg.saved') + ': ' + doc.name);
    return true;
  } catch (e) {
    console.error(e);
    toast(t('msg.saveFailed') + ' ' + (e.message || ''), 'error', 4000);
    return false;
  }
}

export async function exportDialog(doc = app.doc, preset) {
  if (!doc) return;
  app.commitPending();
  const last = { fmt: 'png', scale: 1, quality: 92, smooth: false, bg: '#ffffff', dither: 'none', gifDelay: 150, gifTimeline: true, gifLoop: true, gifBg: false, ...P.getSetting('export', {}) };
  if (preset) last.fmt = preset;
  const visLayers = doc.root.children.filter((l) => l.visible).length;
  last.gifSource = doc.frames.length > 1 ? 'frames' : visLayers > 1 ? 'layers' : (last.gifSource || 'frames');
  const fields = [
    { k: 'fmt', type: 'select', label: 'exp.format', options: EXPORT_FORMATS.map((f) => [f.id, f.id === 'gif' ? t('exp.gifName') : f.name]) },
    { k: 'gifSource', type: 'seg', label: 'exp.gifSource', options: [['frames', 'exp.gifFrames'], ['layers', 'exp.gifLayers']] },
    { k: 'gifTimeline', type: 'check', label: 'exp.gifTimeline' },
    { k: 'gifDelay', type: 'range', label: 'exp.gifDelay', min: 20, max: 5000, step: 10, unit: 'ms' },
    { k: 'gifLoop', type: 'check', label: 'exp.gifLoop' },
    { k: 'gifBg', type: 'check', label: 'exp.gifBg' },
    { k: 'scale', type: 'select', label: 'exp.scale', options: [[0.25, '25 %'], [0.5, '50 %'], [1, '100 %'], [2, '200 %'], [3, '300 %'], [4, '400 %'], [6, '600 %'], [8, '800 %'], [10, '1000 %'], [16, '1600 %']] },
    { k: 'smooth', type: 'check', label: 'exp.smooth' },
    { k: 'quality', type: 'range', label: 'exp.quality', min: 10, max: 100, step: 1, unit: '%' },
    { k: 'bg', type: 'color', label: 'exp.background' },
    { k: 'dither', type: 'select', label: 'exp.dither', options: [['none', 'dither.none'], ['fs', 'dither.fs'], ['bayer4', 'dither.bayer4']] },
    { k: 'html', type: 'html', html: el('div', { class: 'hint exp-hint' }) },
  ];
  const f = form(fields, last, () => vis());
  const row = (k) => f.el.children[fields.findIndex((x) => x.k === k)];
  const vis = () => {
    const v = f.values;
    const gif = v.fmt === 'gif', layers = gif && v.gifSource === 'layers';
    const show = {
      gifSource: gif, gifTimeline: gif && !layers, gifDelay: gif && (layers || !v.gifTimeline), gifLoop: gif, gifBg: layers,
      quality: v.fmt === 'jpg' || (v.fmt === 'webp' && !P.isTauri()), bg: v.fmt === 'jpg' || v.fmt === 'bmp', dither: gif, smooth: +v.scale !== 1,
    };
    for (const [k, on] of Object.entries(show)) row(k).style.display = on ? '' : 'none';
    const n = layers ? Math.max(1, visLayers - (v.gifBg && visLayers > 1 ? 1 : 0)) : doc.frames.length;
    const hint = f.el.querySelector('.exp-hint');
    hint.textContent = (gif ? t('exp.gifAnim').replace('{n}', n) + ' ' : '') + (v.fmt === 'ora' ? t('exp.oraHint') : '') + (v.fmt === 'webp' && P.isTauri() ? t('exp.webpLossless') : '') + ` ${Math.round(doc.width * v.scale)} × ${Math.round(doc.height * v.scale)} px`;
  };
  vis();
  const ok = await modal({ title: t('a.exportAs'), body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.export'), value: true, primary: true }], width: 460 });
  if (!ok) return;
  const v = f.values;
  P.setSetting('export', v);
  const fmt = EXPORT_FORMATS.find((x) => x.id === v.fmt);
  try {
    const bytes = await exportImage(doc, v.fmt, { scale: +v.scale, smooth: v.smooth, quality: v.quality / 100, background: v.bg, dither: v.dither, source: v.gifSource, delay: v.gifSource === 'layers' || !v.gifTimeline ? v.gifDelay : null, loop: v.gifLoop, bgFirst: v.gifBg });
    if (!bytes) throw new Error(t('msg.formatDesktopOnly'));
    const p = await P.saveFile(t('a.exportAs'), stripExt(doc.name) + '.' + fmt.ext, [{ name: fmt.name, extensions: [fmt.ext] }], bytes);
    if (p) toast(t('msg.exported') + ': ' + baseName(p));
  } catch (e) {
    console.error(e);
    toast(t('msg.exportFailed') + ' ' + (e.message || ''), 'error', 4000);
  }
}

export async function exportAnim(kind) {
  const doc = app.doc; if (!doc) return;
  app.commitPending();
  if (kind === 'gif') return exportDialog(doc, 'gif');
  const f = form([
    { k: 'scale', type: 'select', label: 'exp.scale', def: 1, options: [[1, '100 %'], [2, '200 %'], [3, '300 %'], [4, '400 %'], [8, '800 %']] },
    ...(kind === 'sheet' ? [{ k: 'cols', type: 'number', label: 'exp.columns', min: 1, max: 256, def: Math.min(doc.frames.length, 8) }] : []),
  ]);
  const ok = await modal({ title: t(kind === 'sheet' ? 'a.exportSheet' : 'a.exportSeq'), body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.export'), value: true, primary: true }] });
  if (!ok) return;
  try {
    if (kind === 'sheet') {
      const bytes = await exportSpritesheet(doc, f.values.cols, +f.values.scale);
      await P.saveFile(t('a.exportSheet'), stripExt(doc.name) + '_sheet.png', [{ name: 'PNG', extensions: ['png'] }], bytes);
    } else {
      const bytes = await exportSequenceZip(doc, +f.values.scale, stripExt(doc.name).replace(/[^\w-]+/g, '_'));
      await P.saveFile(t('a.exportSeq'), stripExt(doc.name) + '_frames.zip', [{ name: 'ZIP', extensions: ['zip'] }], bytes);
    }
    toast(t('msg.exported'));
  } catch (e) { toast(t('msg.exportFailed') + ' ' + (e.message || ''), 'error'); }
}

export async function closeDoc(doc = app.doc) {
  if (!doc) return true;
  if (doc.dirty) {
    switchDoc(doc);
    const r = await askSave(doc.name);
    if (r === null) return false;
    if (r === 'save' && !(await save(doc))) return false;
  }
  clearAutosave(doc);
  const i = app.docs.indexOf(doc);
  app.docs.splice(i, 1);
  if (app.doc === doc) { app.doc = null; switchDoc(app.docs[Math.min(i, app.docs.length - 1)] || null); }
  renderTabs(); updateTitle();
  app.emit('doc');
  return true;
}

// ------------------------------------------------------------ recent files
export function recentFiles() { return P.getSetting('recent', []); }
export function addRecent(path) { P.setSetting('recent', [path, ...recentFiles().filter((p) => p !== path)].slice(0, 12)); app.emit('recent-files'); }
function removeRecent(path) { P.setSetting('recent', recentFiles().filter((p) => p !== path)); app.emit('recent-files'); }

// ------------------------------------------------------------ tabs + title
let tabsHost = null;
export function initTabs(host) { tabsHost = host; renderTabs(); }
export function renderTabs() {
  if (!tabsHost) return;
  tabsHost.innerHTML = '';
  for (const d of app.docs) {
    const tab = el('div', { class: 'doc-tab' + (d === app.doc ? ' on' : '') });
    tab.append(el('span', { class: 'dt-name' }, (d.dirty ? '● ' : '') + d.name), el('span', { class: 'dt-size' }, `${d.width}×${d.height}`));
    const x = el('button', { class: 'icon-btn tiny', html: icon('close') });
    x.onclick = (e) => { e.stopPropagation(); closeDoc(d); };
    tab.append(x);
    tab.onclick = () => switchDoc(d);
    tab.onauxclick = (e) => { if (e.button === 1) closeDoc(d); };
    tabsHost.append(tab);
  }
  const plus = el('button', { class: 'icon-btn tiny new-tab', html: icon('plus'), 'data-tip': t('a.newImage') });
  plus.onclick = () => import('./ui/actions.js').then((a) => a.run('newImage'));
  tabsHost.append(plus);
}
let lastDirty = null;
export function updateTitle() {
  const d = app.doc;
  const title = d ? `${d.dirty ? '● ' : ''}${d.name} – SlaxxPAINT` : 'SlaxxPAINT';
  document.title = title;
  const key = app.docs.map((x) => x.name + x.dirty).join('|') + (d && d.id);
  if (key !== lastDirty) { lastDirty = key; renderTabs(); }
  P.setCloseGuard(app.docs.some((x) => x.dirty));
}

// ------------------------------------------------------------ autosave / recovery
let autosaveDir = null;
function autosavePath(doc) { return autosaveDir ? `${autosaveDir}/autosave-${doc.id}-${Date.now() % 100000}.slxp` : null; }
export async function initAutosave() {
  autosaveDir = await P.dataDir();
  if (!autosaveDir) return;
  setInterval(async () => {
    for (const d of app.docs) {
      if (!d.dirty || d.autosavedPos === d.history.pos) continue;
      try {
        const bytes = await writeSlxp(d);
        if (!d.autosavePath) d.autosavePath = autosavePath(d);
        await P.writeFile(d.autosavePath, bytes);
        d.autosavedPos = d.history.pos;
        const idx = { ...P.getSetting('autosaves', {}) };
        idx[d.autosavePath] = { name: d.name, time: Date.now() };
        P.setSetting('autosaves', idx);
      } catch (e) { console.warn('autosave', e); }
    }
  }, 120000);
}
function clearAutosave(doc) {
  if (!doc.autosavePath) return;
  P.deleteFile(doc.autosavePath);
  const idx = { ...P.getSetting('autosaves', {}) };
  delete idx[doc.autosavePath];
  P.setSetting('autosaves', idx);
  doc.autosavePath = null;
}
export async function offerRecovery() {
  const idx = P.getSetting('autosaves', {});
  const entries = Object.entries(idx);
  if (!entries.length || !P.isTauri()) return;
  const list = el('div', { class: 'recover-list' });
  for (const [p, info] of entries) list.append(el('div', { class: 'recover-item' }, `${info.name} – ${new Date(info.time).toLocaleString()}`));
  const ok = await modal({ title: t('dlg.recoverTitle'), body: el('div', {}, el('p', { class: 'dlg-text' }, t('dlg.recoverText')), list), buttons: [{ label: t('btn.discard'), value: false, danger: true }, { label: t('btn.restore'), value: true, primary: true }] });
  for (const [p, info] of entries) {
    if (ok && (await P.fileExists(p))) {
      try {
        const bytes = await P.readFile(p);
        const d = await openBytes(info.name + '.slxp', bytes);
        d.name = info.name + ' (' + t('doc.recovered') + ')';
        addDoc(d); d.dirty = true;
      } catch { /* ignore */ }
    }
    await P.deleteFile(p);
  }
  P.setSetting('autosaves', {});
  updateTitle();
}
