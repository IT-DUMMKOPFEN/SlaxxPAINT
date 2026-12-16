// SlaxxPAINT – bootstrap
import { app } from './app.js';
import { el, $, extOf, baseName } from './util.js';
import { t, applyI18n } from './i18n.js';
import { Viewport } from './view.js';
import * as paint from './tools/paint.js';
import * as sel from './tools/select.js';
import { move, transform } from './tools/transform.js';
import { buildToolbar } from './ui/toolbar.js';
import { buildOptionsBar } from './ui/optionsbar.js';
import { buildColorPanel, buildPalettePanel } from './ui/colorpanel.js';
import { buildLayersPanel } from './ui/layers.js';
import { tabbed, buildNavigator, buildHistory, buildBrushes } from './ui/panels.js';
import { buildTimeline } from './ui/timeline.js';
import { buildMenubar, registerSub } from './ui/menu.js';
import { initTextEditor } from './ui/text.js';
import { initTooltips } from './ui/tooltip.js';
import { handleKeyEvent, run } from './ui/actions.js';
import { anyModalOpen } from './ui/dialogs.js';
import { icon } from './ui/icons.js';
import { registerCommands, applyTheme, applyMode, requestQuit, newImageDialog } from './commands.js';
import * as D from './docs.js';
import { paste } from './clipboard.js';
import { getSetting, setSetting, startupFiles, listen, isTauri, smokePath } from './platform.js';
import * as P from './platform.js';
import { toast } from './ui/toast.js';

function registerTools() {
  const list = [move, sel.rectSelect, sel.ellipseSelect, sel.lasso, sel.polyLasso, sel.wand, sel.colorSelect, sel.crop, transform,
    paint.brush, paint.pencil, paint.eraser, paint.bucket, paint.gradient, paint.line, paint.rect, paint.ellipse, sel.text,
    paint.smudge, paint.blurBrush, paint.sharpenBrush, paint.dodge, paint.burn, paint.sponge, paint.clone, paint.heal, paint.redeye, paint.picker, sel.hand, sel.zoom];
  for (const tl of list) app.tools[tl.id] = tl;
}

function layout() {
  const root = $('#app');
  root.innerHTML = `
    <header id="titlebar">
      <div class="brand"><img src="assets/logo-256.png" alt=""><span>Slaxx<b>PAINT</b></span></div>
      <nav class="menubar" id="menubar"></nav>
      <div class="grow"></div>
      <div class="tb-actions" id="tbActions"></div>
    </header>
    <div id="optionsbar"></div>
    <div id="main">
      <aside id="toolbar"></aside>
      <section id="center">
        <div id="doctabs"></div>
        <div id="viewport"><div id="welcome"></div></div>
        <div id="timeline"></div>
      </section>
      <aside id="panels">
        <div class="panel" id="p-color"></div>
        <div class="panel" id="p-mid"></div>
        <div class="panel grow" id="p-layers" data-drop="${t('ly.dropHere')}"><div class="panel-title">${icon('layers')}<span>${t('panel.layers')}</span></div><div id="layers-body"></div></div>
      </aside>
    </div>
    <footer id="statusbar"></footer>`;
}

function titleActions() {
  const host = $('#tbActions');
  const b = (ic, tip, fn, cls = '') => { const x = el('button', { class: 'icon-btn ' + cls, html: icon(ic), 'data-tip': t(tip) }); x.onclick = fn; host.append(x); return x; };
  b('undo', 'a.undo', () => run('undo'));
  b('redo', 'a.redo', () => run('redo'));
  host.append(el('span', { class: 'tb-sep' }));
  const mode = el('button', { class: 'mode-toggle', 'data-tip': t('tip.mode') });
  const updMode = () => { mode.innerHTML = `<span class="${app.settings.advanced ? '' : 'on'}">${t('mode.simple')}</span><span class="${app.settings.advanced ? 'on' : ''}">${t('mode.advanced')}</span>`; };
  mode.onclick = () => { run('advancedMode'); updMode(); };
  updMode();
  app.on('settings', (k) => k === 'advanced' && updMode());
  host.append(mode);
  const th = b('moon', 'tip.theme', () => run('theme'), 'theme-btn');
  const updTh = () => { th.innerHTML = icon(document.documentElement.dataset.theme === 'light' ? 'moon' : 'sun'); };
  app.on('theme', updTh); updTh();
  b('help', 'a.help', () => run('help'));
}

function statusbar() {
  const host = $('#statusbar');
  const pos = el('span', { class: 'sb-pos' }), size = el('span', { class: 'sb-size' }), zoom = el('span', { class: 'sb-zoom' }), col = el('span', { class: 'sb-col' }), extra = el('span', { class: 'sb-extra' }), layer = el('span', { class: 'sb-layer' });
  const msg = el('span', { class: 'sb-msg' }, 'Done by IT-DUMMKOPFEN');
  host.append(pos, size, zoom, layer, extra, el('span', { class: 'grow' }), col, msg);
  app.on('pointer', (p) => {
    const d = app.doc; if (!d) return;
    pos.innerHTML = icon('move') + ` ${Math.floor(p.x)}, ${Math.floor(p.y)}`;
    if (p.pen) col.textContent = `✎ ${Math.round(p.pressure * 100)}%`;
  });
  const upd = () => {
    const d = app.doc;
    size.innerHTML = d ? icon('image') + ` ${d.width} × ${d.height} px` : '';
    zoom.innerHTML = d ? icon('zoom') + ` ${Math.round(d.view.zoom * 1000) / 10}%` + (d.view.rot ? ` · ${Math.round(d.view.rot)}°` : '') + (d.view.flip ? ' · ⇋' : '') : '';
    layer.innerHTML = d && d.active ? icon('layers') + ' ' + d.active.name + (d.editMask ? ' (' + t('ly.mask') + ')' : '') + (app.quickMask ? ' · ' + t('a.quickMask') : '') : '';
    extra.textContent = d && d.sel ? `${t('sb.selection')}: ${d.sel.bounds.w} × ${d.sel.bounds.h}` : '';
  };
  app.on('zoom', upd); app.on('doc', upd); app.on('layers', upd); app.on('doc-size', upd); app.on('selection', upd); app.on('quickmask', upd);
  app.on('status-extra', (s) => { extra.textContent = s; });
  upd();
}

function welcome() {
  const host = $('#welcome');
  const draw = () => {
    host.style.display = app.doc ? 'none' : '';
    if (app.doc) return;
    host.innerHTML = '';
    const card = el('div', { class: 'welcome-card' });
    card.append(el('img', { src: 'assets/logo-256.png', class: 'wl-logo' }), el('h1', { html: 'Slaxx<b>PAINT</b>' }), el('p', { class: 'wl-sub' }, t('wl.sub')));
    const actions = el('div', { class: 'wl-actions' });
    const big = (ic, label, fn) => { const b = el('button', { class: 'wl-btn', html: icon(ic) + `<span>${t(label)}</span>` }); b.onclick = fn; actions.append(b); };
    big('newFile', 'a.newImage', () => newImageDialog());
    big('open', 'a.open', () => D.openDialog());
    big('paste', 'a.pasteNew', () => paste(true));
    card.append(actions);
    const quick = el('div', { class: 'wl-quick' }, el('div', { class: 'sub-label' }, t('wl.quick')));
    const qs = [['1920×1080', 1920, 1080, '#ffffff', 'brush'], ['A4', 2480, 3508, '#ffffff', 'brush'], ['Pixel 32', 32, 32, 'transparent', 'pencil'], ['Pixel 64', 64, 64, 'transparent', 'pencil'], ['Game Boy', 160, 144, '#9bbc0f', 'pencil']];
    const qrow = el('div', { class: 'wl-qrow' });
    for (const [n, w, h, bg, tool] of qs) { const b = el('button', { class: 'chip' }, n); b.onclick = () => { D.newDocument(w, h, bg); app.setTool(tool); }; qrow.append(b); }
    quick.append(qrow);
    card.append(quick);
    const rec = D.recentFiles();
    if (rec.length && isTauri()) {
      const rl = el('div', { class: 'wl-recent' }, el('div', { class: 'sub-label' }, t('menu.recent')));
      for (const p of rec.slice(0, 6)) { const b = el('button', { class: 'wl-file', html: icon('image') + `<span>${baseName(p)}</span><em>${p}</em>` }); b.onclick = () => D.openPath(p); rl.append(b); }
      card.append(rl);
    }
    card.append(el('div', { class: 'wl-foot', html: `${t('wl.drop')} · <a href="#" id="wlHelp">${t('a.help')}</a> · <a href="#" id="wlHist">${t('a.paintHistory')}</a>` }));
    host.append(card);
    card.querySelector('#wlHelp').onclick = (e) => { e.preventDefault(); run('help'); };
    card.querySelector('#wlHist').onclick = (e) => { e.preventDefault(); run('paintHistory'); };
  };
  app.on('doc', draw); app.on('recent-files', draw);
  draw();
}

function keyboard() {
  document.addEventListener('keydown', (e) => {
    // never reload the app by accident (would lose unsaved work)
    if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R' || e.key === 'p' || e.key === 'P'))) { e.preventDefault(); return; }
    const tg = e.target;
    const typing = tg && (tg.tagName === 'INPUT' && !['range', 'checkbox', 'button', 'color'].includes(tg.type) || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable);
    if (anyModalOpen()) return;
    if (typing) return;
    if (e.code === 'Space' && !e.repeat) {
      if (app.view) { app.view.spaceDown = true; app.view.updateCursor(); }
      e.preventDefault();
      return;
    }
    if (app.tool && app.tool.keydown && app.tool.keydown(e)) { e.preventDefault(); return; }
    // nudge with move tool
    if (app.tool && app.tool.id === 'move' && app.doc && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      const s = e.shiftKey ? 10 : 1;
      const dx = e.key === 'ArrowLeft' ? -s : e.key === 'ArrowRight' ? s : 0, dy = e.key === 'ArrowUp' ? -s : e.key === 'ArrowDown' ? s : 0;
      move.nudge(dx, dy); e.preventDefault(); return;
    }
    if (e.key === 'Escape' && app.doc && app.doc.sel && !(app.tool && app.tool.f)) { /* keep selection */ }
    if (e.key === 'Alt') e.preventDefault();
    handleKeyEvent(e);
  });
  document.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && app.view) { app.view.spaceDown = false; app.view.updateCursor(); }
  });
  window.addEventListener('blur', () => { if (app.view) app.view.spaceDown = false; });
}

function noContextMenu() {
  document.addEventListener('contextmenu', (e) => {
    const tg = e.target;
    if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA')) return;
    e.preventDefault();
  });
}

/** files from a drop: real File objects, or file:// URIs (some web views, e.g. WebKitGTK on Linux) */
async function droppedFiles(dt) {
  const out = [];
  for (const f of dt.files || []) out.push({ name: f.name, path: f.path || null, bytes: new Uint8Array(await f.arrayBuffer()) });
  if (out.length) return out;
  let uris = '';
  try { uris = dt.getData('text/uri-list') || dt.getData('text/plain') || ''; } catch { /* ignore */ }
  for (let line of uris.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith('#') || !line.startsWith('file:')) continue;
    let path = decodeURIComponent(line.replace(/^file:\/\/(localhost)?/, ''));
    if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1); // Windows: /C:/…
    try { out.push({ name: baseName(path), path, bytes: await P.readFile(path) }); } catch (e) { toast(t('msg.openFailed') + ': ' + baseName(path), 'error'); }
  }
  return out;
}
const isFileDrag = (e) => { const ty = e.dataTransfer ? [...e.dataTransfer.types] : []; return ty.includes('Files') || ty.includes('text/uri-list'); };

function dragDrop() {
  const vp = $('#app');
  const overLayers = (e) => !!(e.target && e.target.closest && e.target.closest('#p-layers'));
  // never let the web view open a dropped file itself (it would replace the whole program)
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
  vp.addEventListener('dragover', (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    const ly = overLayers(e);
    document.body.classList.toggle('drop-hover', !ly);
    document.body.classList.toggle('drop-layers', ly);
  });
  vp.addEventListener('dragleave', (e) => { if (e.target === vp || !vp.contains(e.relatedTarget)) document.body.classList.remove('drop-hover', 'drop-layers'); });
  window.addEventListener('drop', async (e) => {
    document.body.classList.remove('drop-hover', 'drop-layers');
    if (!e.dataTransfer || !isFileDrag(e)) return; // internal drags (layer list) are handled elsewhere
    const toLayers = overLayers(e), shift = e.shiftKey;
    const files = await droppedFiles(e.dataTransfer);
    if (!files.length) return;
    if (toLayers) { await D.dropAsLayers(files); return; }
    for (const f of files) {
      if (shift && app.doc) await D.importAsLayer(f.name, f.bytes);
      else await D.openFileData(f.name, f.bytes, f.path);
    }
  });
  window.addEventListener('dragend', () => document.body.classList.remove('drop-hover', 'drop-layers'));
  document.addEventListener('paste', async (e) => {
    const tg = e.target;
    if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA')) return;
    const items = e.clipboardData ? [...e.clipboardData.items] : [];
    const img = items.find((i) => i.type.startsWith('image/'));
    if (img) {
      e.preventDefault();
      const blob = img.getAsFile();
      const bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
      app.clipboard = null;
      paste(false, c);
    }
  });
}

async function init() {
  applyTheme();
  layout();
  registerTools();
  app.view = new Viewport($('#viewport'));
  app.view.readTheme();
  registerCommands();
  buildMenubar($('#menubar'));
  registerSub('recent', () => D.recentFiles().map((p) => ({ label: baseName(p), run: () => D.openPath(p) })));
  titleActions();
  buildToolbar($('#toolbar'));
  buildOptionsBar($('#optionsbar'));
  // right panels
  buildColorPanel($('#p-color'));
  tabbed($('#p-mid'), [
    { id: 'brushes', icon: 'brush', label: 'panel.brushes', build: (h) => buildBrushes(h) },
    { id: 'palette', icon: 'palette', label: 'panel.palette', build: (h) => buildPalettePanel(h) },
    { id: 'nav', icon: 'navigator', label: 'panel.navigator', adv: true, build: (h) => buildNavigator(h) },
    { id: 'history', icon: 'history', label: 'panel.history', adv: true, build: (h) => buildHistory(h) },
  ], 'mid');
  buildLayersPanel($('#layers-body'));
  buildTimeline($('#timeline'));
  D.initTabs($('#doctabs'));
  initTextEditor($('#viewport'));
  statusbar();
  welcome();
  keyboard();
  dragDrop();
  noContextMenu();
  initTooltips();
  applyMode();
  app.setTool(getSetting('tool', 'brush'));
  app.on('selection', () => app.requestRender());
  app.on('doc-size', () => { app.view.invalidateOnion(); app.view.fit(); });
  app.on('history', () => app.view.invalidateOnion());
  app.on('tool', () => app.view.updateCursor());
  // window close handling (desktop)
  await listen('slaxx-close-requested', () => requestQuit());
  await listen('slaxx-open-files', (files) => files.forEach((f) => D.openPath(f)));
  window.addEventListener('beforeunload', (e) => { if (!isTauri() && app.docs.some((d) => d.dirty)) { e.preventDefault(); e.returnValue = ''; } });
  // files passed on the command line / opened from Finder
  for (const f of await startupFiles()) await D.openPath(f);
  await D.offerRecovery();
  D.initAutosave();
  if (!getSetting('welcomed', false)) { setSetting('welcomed', true); setTimeout(() => toast(t('msg.welcome'), 'info', 6000), 600); }
  document.body.classList.add('ready');
  const sp = await smokePath();
  if (sp) runSmoke(sp);
}

/** automated self test used by the CI build (desktop only) */
async function runSmoke(path) {
  const res = { ok: false, steps: [] };
  const step = (name, ok, info = '') => res.steps.push({ name, ok: !!ok, info: String(info) });
  setTimeout(() => P.quitApp(), 60000);
  try {
    const IO = await import('./io/formats.js');
    const doc = D.newDocument(64, 48, '#ff0000');
    step('newDocument', doc && app.doc === doc);
    const webp = await IO.exportImage(doc, 'webp');
    step('encode webp (rust)', webp && webp.length > 20, webp && webp.length);
    const tif = await IO.exportImage(doc, 'tiff');
    const img = await P.decodeNative(tif);
    step('tiff roundtrip (rust)', img && img.width === 64 && img.height === 48 && img.data[0] === 255, img && `${img.width}x${img.height}`);
    const bytes = await IO.writeSlxp(doc);
    await P.writeFile(path + '.slxp', bytes);
    const back = await P.readFile(path + '.slxp');
    step('write/read file', back.length === bytes.length, back.length);
    const d2 = await IO.openBytes('x.slxp', back);
    step('slxp roundtrip', d2.width === 64 && d2.allLayers().length === 1);
    const dir = await P.dataDir();
    step('data dir', !!dir, dir);
    res.ok = res.steps.every((s) => s.ok);
  } catch (e) {
    step('exception', false, e && (e.stack || e.message || e));
  }
  try { await P.writeFile(path, new TextEncoder().encode(JSON.stringify(res, null, 2))); } catch (e) { console.error(e); }
  await P.setCloseGuard(false);
  P.quitApp();
}

init().catch((e) => { console.error(e); document.body.innerHTML = `<pre style="color:#f66;padding:20px">${e.stack || e}</pre>`; });
