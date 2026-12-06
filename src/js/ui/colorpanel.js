// SlaxxPAINT – color wheel, sliders, recent colors and palettes
import { app } from '../app.js';
import { el, clamp, hexToRgb, rgbToHex, rgbToHsv, hsvToRgb, canvas, extOf } from '../util.js';
import { t } from '../i18n.js';
import { icon } from './icons.js';
import { PALETTES, PALETTE_NAMES, PALETTE_GROUPS, parsePalette, paletteToGpl, medianCut } from '../palettes.js';
import { getSetting, setSetting, pickFile, saveFile } from '../platform.js';
import { toast } from './toast.js';
import { getData } from '../pixels.js';
import { promptBox } from './dialogs.js';

/** HSV wheel (hue ring + saturation/value square) with sliders */
export function colorWidget(initial, onChange, opts = {}) {
  const size = opts.size || 196;
  let [h, s, v] = rgbToHsv(...hexToRgb(initial));
  const root = el('div', { class: 'cw' });
  const wheel = canvas(size * 2, size * 2);
  wheel.className = 'cw-wheel';
  wheel.style.width = wheel.style.height = size + 'px';
  const ring = size * 0.13;
  const R = size / 2, rIn = R - ring - 3;
  const sq = rIn * Math.SQRT2 * 0.98;
  let ringImg = null;
  const draw = () => {
    const x = wheel.getContext('2d');
    x.setTransform(2, 0, 0, 2, 0, 0);
    x.clearRect(0, 0, size, size);
    if (!ringImg) {
      ringImg = canvas(size * 2, size * 2);
      const rx = ringImg.getContext('2d'); rx.setTransform(2, 0, 0, 2, 0, 0);
      for (let a = 0; a < 360; a += 0.5) {
        const [r, g, b] = hsvToRgb(a, 1, 1);
        rx.strokeStyle = `rgb(${r},${g},${b})`; rx.lineWidth = ring;
        rx.beginPath(); rx.arc(R, R, R - ring / 2 - 1, ((a - 90.6) * Math.PI) / 180, ((a - 89.4 + 0.5) * Math.PI) / 180); rx.stroke();
      }
    }
    x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(ringImg, 0, 0); x.setTransform(2, 0, 0, 2, 0, 0);
    // square
    const x0 = R - sq / 2, y0 = R - sq / 2;
    const [hr, hg, hb] = hsvToRgb(h, 1, 1);
    x.fillStyle = `rgb(${hr},${hg},${hb})`; x.fillRect(x0, y0, sq, sq);
    const gw = x.createLinearGradient(x0, 0, x0 + sq, 0); gw.addColorStop(0, '#fff'); gw.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gw; x.fillRect(x0, y0, sq, sq);
    const gb = x.createLinearGradient(0, y0, 0, y0 + sq); gb.addColorStop(0, 'rgba(0,0,0,0)'); gb.addColorStop(1, '#000');
    x.fillStyle = gb; x.fillRect(x0, y0, sq, sq);
    // markers
    const ha = ((h - 90) * Math.PI) / 180, hr2 = R - ring / 2 - 1;
    x.lineWidth = 2; x.strokeStyle = '#fff';
    x.beginPath(); x.arc(R + Math.cos(ha) * hr2, R + Math.sin(ha) * hr2, ring / 2 - 1, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = v > 0.6 && s < 0.4 ? '#000' : '#fff';
    x.beginPath(); x.arc(x0 + s * sq, y0 + (1 - v) * sq, 6, 0, Math.PI * 2); x.stroke();
  };
  let mode = null;
  const pick = (e) => {
    const r = wheel.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * size, py = ((e.clientY - r.top) / r.height) * size;
    if (!mode) { const d = Math.hypot(px - R, py - R); mode = d > rIn ? 'ring' : 'sq'; }
    if (mode === 'ring') h = (Math.atan2(py - R, px - R) * 180) / Math.PI + 90;
    else { const x0 = R - sq / 2; s = clamp((px - x0) / sq, 0, 1); v = clamp(1 - (py - x0) / sq, 0, 1); }
    h = (h + 360) % 360;
    changed(true);
  };
  wheel.addEventListener('pointerdown', (e) => { mode = null; wheel.setPointerCapture(e.pointerId); pick(e); });
  wheel.addEventListener('pointermove', (e) => { if (e.buttons) pick(e); });
  wheel.addEventListener('pointerup', () => { mode = null; onChange(hex(), true); });

  // sliders
  const tabs = el('div', { class: 'seg tiny' });
  let sliderMode = getSetting('sliderMode', 'hsv');
  const sl = el('div', { class: 'cw-sliders' });
  const mk = (lbl, max) => {
    const r = el('input', { type: 'range', min: 0, max, step: 1 });
    const n = el('input', { type: 'number', class: 'num', min: 0, max });
    const row = el('label', { class: 'cw-row' }, el('span', {}, lbl), r, n);
    return { row, r, n };
  };
  const rows = { h: mk('H', 359), s: mk('S', 100), v: mk('V', 100), r: mk('R', 255), g: mk('G', 255), b: mk('B', 255) };
  const hexIn = el('input', { class: 'hex', type: 'text', maxlength: 7, spellcheck: 'false' });
  const sync = () => {
    const [r, g, b] = hsvToRgb(h, s, v).map(Math.round);
    const vals = { h: Math.round(h), s: Math.round(s * 100), v: Math.round(v * 100), r, g, b };
    for (const k in rows) { rows[k].r.value = vals[k]; if (document.activeElement !== rows[k].n) rows[k].n.value = vals[k]; }
    if (document.activeElement !== hexIn) hexIn.value = hex();
    // gradient tracks
    rows.h.r.style.background = 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)';
    const c = (hh, ss, vv) => rgbToHex(...hsvToRgb(hh, ss, vv));
    rows.s.r.style.background = `linear-gradient(90deg,${c(h, 0, v)},${c(h, 1, v)})`;
    rows.v.r.style.background = `linear-gradient(90deg,#000,${c(h, s, 1)})`;
    rows.r.r.style.background = `linear-gradient(90deg,${rgbToHex(0, g, b)},${rgbToHex(255, g, b)})`;
    rows.g.r.style.background = `linear-gradient(90deg,${rgbToHex(r, 0, b)},${rgbToHex(r, 255, b)})`;
    rows.b.r.style.background = `linear-gradient(90deg,${rgbToHex(r, g, 0)},${rgbToHex(r, g, 255)})`;
  };
  const fromRows = (k, val) => {
    if ('hsv'.includes(k)) { if (k === 'h') h = +val; else if (k === 's') s = val / 100; else v = val / 100; }
    else { const rgb = hsvToRgb(h, s, v).map(Math.round); rgb['rgb'.indexOf(k)] = +val; const hsv = rgbToHsv(...rgb); if (hsv[1] > 0.001) h = hsv[0]; s = hsv[1]; v = hsv[2]; }
    changed(false);
  };
  for (const k in rows) {
    rows[k].r.addEventListener('input', () => fromRows(k, rows[k].r.value));
    rows[k].r.addEventListener('change', () => onChange(hex(), true));
    rows[k].n.addEventListener('change', () => { fromRows(k, clamp(+rows[k].n.value || 0, 0, +rows[k].n.max)); onChange(hex(), true); });
  }
  hexIn.addEventListener('change', () => {
    let vv = hexIn.value.trim(); if (!vv.startsWith('#')) vv = '#' + vv;
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(vv)) { set(vv.length === 4 ? '#' + vv.slice(1).split('').map((c) => c + c).join('') : vv); onChange(hex(), true); }
  });
  const showRows = () => {
    sl.innerHTML = '';
    for (const k of (sliderMode === 'hsv' ? ['h', 's', 'v'] : ['r', 'g', 'b'])) sl.append(rows[k].row);
    tabBtns.forEach((b) => b.classList.toggle('on', b.dataset.m === sliderMode));
  };
  const tabBtns = ['hsv', 'rgb'].map((m) => { const b = el('button', { 'data-m': m }, m.toUpperCase()); b.onclick = () => { sliderMode = m; setSetting('sliderMode', m); showRows(); }; return b; });
  tabs.append(...tabBtns);
  const hex = () => rgbToHex(...hsvToRgb(h, s, v));
  const changed = (live) => { draw(); sync(); onChange(hex(), !live); };
  const set = (c) => {
    if (c.toLowerCase() === hex().toLowerCase()) return;
    const [nh, ns, nv] = rgbToHsv(...hexToRgb(c));
    if (ns > 0.001 && nv > 0.001) h = nh; s = ns; v = nv;
    draw(); sync();
  };
  root.append(el('div', { class: 'cw-wheel-wrap' }, wheel), el('div', { class: 'cw-line' }, tabs, el('span', { class: 'hash' }, ''), hexIn), sl);
  showRows(); draw(); sync();
  return { el: root, set, get: hex };
}

/** popover color picker for a target ('fg' / 'bg' / callback) */
export function openColorPicker(target, anchor, initial, cb) {
  const get = () => (target === 'fg' ? app.fg : target === 'bg' ? app.bg : initial);
  const pop = el('div', { class: 'popover color-pop' });
  const w = colorWidget(get(), (c, commit) => {
    if (target === 'fg') app.setFg(c, commit); else if (target === 'bg') app.setBg(c); else cb && cb(c);
  });
  pop.append(w.el);
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(innerWidth - pop.offsetWidth - 8, r.right + 8) + 'px';
  pop.style.top = Math.max(8, Math.min(innerHeight - pop.offsetHeight - 8, r.top - 40)) + 'px';
  const close = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) { pop.remove(); document.removeEventListener('pointerdown', close, true); } };
  setTimeout(() => document.addEventListener('pointerdown', close, true));
}

// ------------------------------------------------------------ panel
export function buildColorPanel(host) {
  host.innerHTML = '';
  const head = el('div', { class: 'cp-head' });
  const fgSw = el('button', { class: 'cp-sw fg on', 'data-tip': t('tip.fgColor') });
  const bgSw = el('button', { class: 'cp-sw bg', 'data-tip': t('tip.bgColor') });
  let editing = 'fg';
  fgSw.onclick = () => { editing = 'fg'; fgSw.classList.add('on'); bgSw.classList.remove('on'); w.set(app.fg); };
  bgSw.onclick = () => { editing = 'bg'; bgSw.classList.add('on'); fgSw.classList.remove('on'); w.set(app.bg); };
  head.append(fgSw, bgSw);
  const w = colorWidget(app.fg, (c, commit) => { if (editing === 'fg') app.setFg(c, commit); else app.setBg(c); }, { size: 150 });
  const recent = el('div', { class: 'recent' });
  host.append(el('div', { class: 'cp-top' }, head, w.el), el('div', { class: 'sub-label' }, t('panel.recent')), recent);
  const update = () => {
    fgSw.style.background = app.fg; bgSw.style.background = app.bg;
    w.set(editing === 'fg' ? app.fg : app.bg);
  };
  const updRecent = () => {
    recent.innerHTML = '';
    for (const c of app.recentColors) {
      const b = el('button', { class: 'swatch', style: { background: c }, 'data-tip': c });
      b.onclick = () => app.setFg(c);
      b.oncontextmenu = (e) => { e.preventDefault(); app.setBg(c); };
      recent.append(b);
    }
  };
  app.on('color', update);
  app.on('recent', updRecent);
  update(); updRecent();
}

// ------------------------------------------------------------ palette panel
export function currentPalette() {
  const name = getSetting('paletteName', 'slaxx');
  if (name === 'custom') return getSetting('paletteCustom', PALETTES.slaxx);
  if (name === 'doc' && app.doc && app.doc.palette) return app.doc.palette;
  return PALETTES[name] || PALETTES.slaxx;
}
export function buildPalettePanel(host) {
  host.innerHTML = '';
  const sel = el('select', { class: 'full' });
  const fill = () => {
    sel.innerHTML = '';
    for (const [g, ids] of PALETTE_GROUPS) {
      const og = el('optgroup', { label: t(g) });
      for (const k of ids) og.append(el('option', { value: k }, PALETTE_NAMES[k]));
      sel.append(og);
    }
    sel.append(el('option', { value: 'custom' }, t('pal.custom')));
    sel.value = getSetting('paletteName', 'slaxx');
  };
  fill();
  const grid = el('div', { class: 'pal-grid' });
  const bar = el('div', { class: 'pal-bar' });
  const btn = (ic, tip, fn) => { const b = el('button', { class: 'icon-btn', html: icon(ic), 'data-tip': t(tip) }); b.onclick = fn; return b; };
  const toCustom = (list) => { setSetting('paletteCustom', list); setSetting('paletteName', 'custom'); sel.value = 'custom'; draw(); };
  bar.append(
    btn('plus', 'pal.add', () => { const l = [...currentPalette()]; if (!l.includes(app.fg)) l.push(app.fg); toCustom(l); }),
    btn('image', 'pal.fromImage', async () => {
      if (!app.doc) return;
      const n = await promptBox(t('pal.fromImage'), t('pal.colorCount'), '16');
      if (!n) return;
      app.doc.updateComposite();
      toCustom(medianCut(getData(app.doc.composite), Math.max(2, Math.min(256, +n || 16))));
    }),
    btn('open', 'pal.load', async () => {
      const f = await pickFile(t('pal.load'), [{ name: 'Palette', extensions: ['gpl', 'pal', 'hex', 'txt'] }]);
      if (!f) return;
      const list = parsePalette(new TextDecoder().decode(f.bytes), extOf(f.name));
      if (!list.length) { toast(t('msg.paletteEmpty')); return; }
      toCustom(list);
    }),
    btn('save', 'pal.save', async () => {
      const name = (PALETTE_NAMES[sel.value] || 'SlaxxPAINT').replace(/ \(\d+\)$/, '');
      await saveFile(t('pal.save'), name.replace(/[^\w-]+/g, '_') + '.gpl', [{ name: 'GIMP Palette', extensions: ['gpl'] }], new TextEncoder().encode(paletteToGpl(name, currentPalette())));
    }),
    btn('trash', 'pal.clear', () => toCustom([])),
  );
  sel.onchange = () => { setSetting('paletteName', sel.value); draw(); };
  host.append(sel, grid, el('div', { class: 'hint' }, t('pal.hint')), bar);
  const draw = () => {
    grid.innerHTML = '';
    const list = currentPalette();
    list.forEach((c, i) => {
      const b = el('button', { class: 'swatch' + (c.toLowerCase() === app.fg.toLowerCase() ? ' on' : ''), style: { background: c }, 'data-tip': c });
      b.onclick = (e) => {
        if (e.altKey) { const l = [...list]; l.splice(i, 1); toCustom(l); return; }
        app.setFg(c, true);
      };
      b.oncontextmenu = (e) => { e.preventDefault(); app.setBg(c); };
      grid.append(b);
    });
  };
  app.on('color', draw);
  draw();
}
