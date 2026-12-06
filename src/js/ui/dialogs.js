// SlaxxPAINT – modal dialogs + form builder
import { el, clamp, canvas } from '../util.js';
import { t } from '../i18n.js';
import { icon } from './icons.js';

let stack = [];
export function anyModalOpen() { return stack.length > 0; }

/** opens modal; buttons: [{label, value, primary, danger}] -> Promise(value) */
export function modal({ title, body, buttons = [{ label: t('btn.ok'), value: true, primary: true }], width, onClose, cls, noEsc }) {
  return new Promise((resolve) => {
    const back = el('div', { class: 'modal-back' });
    const box = el('div', { class: 'modal ' + (cls || ''), style: width ? { width: width + 'px' } : null });
    const close = (v) => {
      if (onClose && onClose(v) === false) return;
      back.remove();
      stack = stack.filter((s) => s !== back);
      document.removeEventListener('keydown', key, true);
      resolve(v);
    };
    const head = el('div', { class: 'modal-head' }, el('div', { class: 'modal-title' }, title || ''), el('button', { class: 'icon-btn', html: icon('close'), onclick: () => close(null) }));
    const content = el('div', { class: 'modal-body' });
    if (body instanceof Node) content.append(body); else if (body) content.innerHTML = body;
    const foot = el('div', { class: 'modal-foot' });
    for (const b of buttons) {
      const btn = el('button', { class: 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : ''), onclick: () => close(b.value) }, b.label);
      if (b.left) btn.classList.add('left');
      foot.append(btn);
    }
    box.append(head, content);
    if (buttons.length) box.append(foot);
    back.append(box);
    document.body.append(back);
    stack.push(back);
    const key = (e) => {
      if (stack[stack.length - 1] !== back) return;
      if (e.key === 'Escape' && !noEsc) { e.preventDefault(); e.stopPropagation(); close(null); }
      if (e.key === 'Enter' && !(e.target && e.target.tagName === 'TEXTAREA')) {
        const p = buttons.find((b) => b.primary);
        if (p) { e.preventDefault(); e.stopPropagation(); close(p.value); }
      }
    };
    document.addEventListener('keydown', key, true);
    back.addEventListener('pointerdown', (e) => { if (e.target === back && !noEsc) close(null); });
    setTimeout(() => { const f = box.querySelector('input:not([type=checkbox]):not([type=range]),select,textarea'); if (f) { f.focus(); f.select && f.select(); } }, 30);
    box.closeWith = close;
  });
}

export function alertBox(title, text) {
  return modal({ title, body: el('p', { class: 'dlg-text' }, text), buttons: [{ label: t('btn.ok'), value: true, primary: true }] });
}
export function confirmBox(title, text, okLabel = t('btn.ok'), danger = false) {
  return modal({ title, body: el('p', { class: 'dlg-text' }, text), buttons: [{ label: t('btn.cancel'), value: false }, { label: okLabel, value: true, primary: !danger, danger }] });
}
/** three-way: save / discard / cancel */
export function askSave(name) {
  return modal({
    title: t('dlg.unsavedTitle'),
    body: el('p', { class: 'dlg-text' }, t('dlg.unsavedText').replace('{name}', name)),
    buttons: [{ label: t('btn.discard'), value: 'discard', danger: true, left: true }, { label: t('btn.cancel'), value: null }, { label: t('btn.save'), value: 'save', primary: true }],
  });
}
export async function promptBox(title, label, value = '') {
  const f = form([{ k: 'v', type: 'text', label, def: value }]);
  const ok = await modal({ title, body: f.el, buttons: [{ label: t('btn.cancel'), value: false }, { label: t('btn.ok'), value: true, primary: true }] });
  return ok ? f.values.v : null;
}

// ------------------------------------------------------------ form builder
export function form(fields, values = {}, onChange) {
  const root = el('div', { class: 'form' });
  const vals = { ...values };
  const setters = {};
  const emit = (k) => onChange && onChange(vals, k);
  for (const f of fields) {
    if (!(f.k in vals) && 'def' in f) vals[f.k] = typeof f.def === 'object' && f.def !== null ? JSON.parse(JSON.stringify(f.def)) : f.def;
    const label = f.label ? t(f.label) : '';
    let row;
    switch (f.type) {
      case 'heading': row = el('div', { class: 'form-heading' }, label); break;
      case 'sep': row = el('div', { class: 'form-sep' }); break;
      case 'html': row = el('div', { class: 'form-html' }); if (f.html instanceof Node) row.append(f.html); else row.innerHTML = f.html; break;
      case 'range': {
        const num = el('input', { type: 'number', class: 'num', min: f.min, max: f.max, step: f.step || 1, value: vals[f.k] });
        const rng = el('input', { type: 'range', min: f.min, max: f.max, step: f.step || 1, value: vals[f.k] });
        const set = (v, src) => { v = clamp(+v, f.min, f.max); if (isNaN(v)) return; vals[f.k] = v; if (src !== rng) rng.value = v; if (src !== num) num.value = v; };
        rng.addEventListener('input', () => { set(rng.value, rng); emit(f.k); });
        num.addEventListener('change', () => { set(num.value, num); emit(f.k); });
        setters[f.k] = (v) => set(v);
        row = el('label', { class: 'form-row range' }, el('span', { class: 'lbl' }, label), rng, num, f.unit ? el('span', { class: 'unit' }, f.unit) : null);
        break;
      }
      case 'number': {
        const num = el('input', { type: 'number', class: 'num wide', min: f.min, max: f.max, step: f.step || 1, value: vals[f.k] });
        num.addEventListener('input', () => { const v = +num.value; if (!isNaN(v)) { vals[f.k] = v; emit(f.k); } });
        setters[f.k] = (v) => { vals[f.k] = v; num.value = v; };
        row = el('label', { class: 'form-row' }, el('span', { class: 'lbl' }, label), num, f.unit ? el('span', { class: 'unit' }, f.unit) : null);
        break;
      }
      case 'text': {
        const inp = el('input', { type: 'text', value: vals[f.k] ?? '' });
        inp.addEventListener('input', () => { vals[f.k] = inp.value; emit(f.k); });
        setters[f.k] = (v) => { vals[f.k] = v; inp.value = v; };
        row = el('label', { class: 'form-row' }, el('span', { class: 'lbl' }, label), inp);
        break;
      }
      case 'textarea': {
        const inp = el('textarea', { rows: f.rows || 4 }); inp.value = vals[f.k] ?? '';
        inp.addEventListener('input', () => { vals[f.k] = inp.value; emit(f.k); });
        setters[f.k] = (v) => { vals[f.k] = v; inp.value = v; };
        row = el('label', { class: 'form-row col' }, label ? el('span', { class: 'lbl' }, label) : null, inp);
        break;
      }
      case 'select': {
        const sel = el('select');
        const lbl = (l) => (typeof l === 'string' && l.includes('.') && !/^\d/.test(l) && !l.includes(' ') ? t(l) : l);
        for (const o of f.options) {
          if (o && o.group) {
            const g = el('optgroup', { label: lbl(o.group) });
            for (const [v, l] of o.options) g.append(el('option', { value: v }, lbl(l)));
            sel.append(g);
          } else sel.append(el('option', { value: o[0] }, lbl(o[1])));
        }
        sel.value = vals[f.k];
        sel.addEventListener('change', () => { vals[f.k] = Array.isArray(f.options[0]) && typeof f.options[0][0] === 'number' ? +sel.value : sel.value; emit(f.k); });
        setters[f.k] = (v) => { vals[f.k] = v; sel.value = v; };
        row = el('label', { class: 'form-row' }, el('span', { class: 'lbl' }, label), sel);
        break;
      }
      case 'seg': {
        const wrap = el('div', { class: 'seg' });
        const btns = f.options.map(([v, l]) => {
          const b = el('button', { type: 'button', class: vals[f.k] === v ? 'on' : '' }, t(l));
          b.onclick = () => { vals[f.k] = v; btns.forEach((x) => x.classList.toggle('on', x === b)); emit(f.k); };
          return b;
        });
        wrap.append(...btns);
        setters[f.k] = (v) => { vals[f.k] = v; btns.forEach((x, i) => x.classList.toggle('on', f.options[i][0] === v)); };
        row = el('div', { class: 'form-row' }, el('span', { class: 'lbl' }, label), wrap);
        break;
      }
      case 'check': {
        const cb = el('input', { type: 'checkbox' }); cb.checked = !!vals[f.k];
        cb.addEventListener('change', () => { vals[f.k] = cb.checked; emit(f.k); });
        setters[f.k] = (v) => { vals[f.k] = v; cb.checked = !!v; };
        row = el('label', { class: 'form-row check' }, cb, el('span', {}, label));
        break;
      }
      case 'color': {
        const c = el('input', { type: 'color', value: vals[f.k] });
        c.addEventListener('input', () => { vals[f.k] = c.value; emit(f.k); });
        setters[f.k] = (v) => { vals[f.k] = v; c.value = v; };
        row = el('label', { class: 'form-row' }, el('span', { class: 'lbl' }, label), c);
        break;
      }
      case 'action': {
        const b = el('button', { type: 'button', class: 'btn small' }, label);
        b.onclick = () => { const r = f.run(vals, f.ctx && f.ctx()); if (r) for (const [k, v] of Object.entries(r)) setters[k] && setters[k](v); emit(f.k); };
        row = el('div', { class: 'form-row' }, el('span', { class: 'lbl' }), b);
        break;
      }
      case 'histogram': {
        const c = canvas(256, 80); c.className = 'histo';
        setters[f.k] = (h, ch) => drawHisto(c, h, ch);
        row = el('div', { class: 'form-row center' }, c);
        break;
      }
      case 'curve': {
        const ce = curveEditor(vals[f.k], () => emit(f.k));
        setters.__curveHist = ce.setHist;
        row = el('div', { class: 'form-row col' }, ce.el);
        break;
      }
      default: row = el('div');
    }
    if (f.adv) row.classList.add('adv');
    root.append(row);
  }
  return { el: root, values: vals, set: (k, v) => setters[k] && setters[k](v), setters };
}

function drawHisto(c, h, ch = 'l') {
  const x = c.getContext('2d');
  x.clearRect(0, 0, 256, 80);
  if (!h) return;
  const arr = h[ch === 'rgb' ? 'l' : ch] || h.l;
  let mx = 1; for (let i = 0; i < 256; i++) mx = Math.max(mx, arr[i]);
  const col = { r: '#ff5d6c', g: '#3ad29f', b: '#3b8cff' }[ch] || getComputedStyle(document.documentElement).getPropertyValue('--text2');
  x.fillStyle = col;
  for (let i = 0; i < 256; i++) { const v = Math.sqrt(arr[i] / mx) * 78; x.fillRect(i, 80 - v, 1, v); }
}

// curves editor (256×256, channel tabs)
function curveEditor(curves, onChange) {
  const wrap = el('div', { class: 'curve-ed' });
  let ch = 'rgb';
  let hist = null;
  const tabs = el('div', { class: 'seg' });
  const chans = [['rgb', 'ch.rgb'], ['r', 'ch.r'], ['g', 'ch.g'], ['b', 'ch.b']];
  const btns = chans.map(([v, l]) => {
    const b = el('button', { type: 'button', class: v === ch ? 'on' : '' }, t(l));
    b.onclick = () => { ch = v; btns.forEach((x) => x.classList.toggle('on', x === b)); draw(); };
    return b;
  });
  tabs.append(...btns);
  const c = canvas(256, 256); c.className = 'curve-canvas';
  const reset = el('button', { type: 'button', class: 'btn small' }, t('btn.reset'));
  reset.onclick = () => { curves[ch] = [[0, 0], [255, 255]]; draw(); onChange(); };
  wrap.append(el('div', { class: 'curve-top' }, tabs, reset), c, el('div', { class: 'hint' }, t('curve.hint')));
  const pts = () => curves[ch];
  const toPt = (e) => { const r = c.getBoundingClientRect(); return [clamp(((e.clientX - r.left) / r.width) * 255, 0, 255), clamp(255 - ((e.clientY - r.top) / r.height) * 255, 0, 255)]; };
  let drag = -1;
  c.addEventListener('pointerdown', (e) => {
    const p = toPt(e);
    const list = pts();
    let best = -1, bd = 12;
    list.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = i; } });
    if (e.button === 2 && best > 0 && best < list.length - 1) { list.splice(best, 1); draw(); onChange(); return; }
    if (best < 0) { list.push(p); list.sort((a, b) => a[0] - b[0]); best = list.indexOf(p); }
    drag = best; c.setPointerCapture(e.pointerId); draw(); onChange();
  });
  c.addEventListener('contextmenu', (e) => e.preventDefault());
  c.addEventListener('pointermove', (e) => {
    if (drag < 0) return;
    const list = pts(); const p = toPt(e);
    const lo = drag > 0 ? list[drag - 1][0] + 1 : 0, hi = drag < list.length - 1 ? list[drag + 1][0] - 1 : 255;
    list[drag] = [clamp(p[0], lo, hi), p[1]];
    draw(); onChange();
  });
  c.addEventListener('pointerup', () => { drag = -1; });
  function draw() {
    const x = c.getContext('2d');
    const cs = getComputedStyle(document.documentElement);
    x.fillStyle = cs.getPropertyValue('--panel2'); x.fillRect(0, 0, 256, 256);
    if (hist) {
      const arr = hist[ch === 'rgb' ? 'l' : ch]; let mx = 1; for (let i = 0; i < 256; i++) mx = Math.max(mx, arr[i]);
      x.fillStyle = cs.getPropertyValue('--line2');
      for (let i = 0; i < 256; i++) { const v = Math.sqrt(arr[i] / mx) * 250; x.fillRect(i, 256 - v, 1, v); }
    }
    x.strokeStyle = cs.getPropertyValue('--line'); x.lineWidth = 1;
    x.beginPath(); for (let i = 64; i < 256; i += 64) { x.moveTo(i + 0.5, 0); x.lineTo(i + 0.5, 256); x.moveTo(0, i + 0.5); x.lineTo(256, i + 0.5); } x.stroke();
    x.strokeStyle = cs.getPropertyValue('--text3'); x.beginPath(); x.moveTo(0, 256); x.lineTo(256, 0); x.stroke();
    import('../filters.js').then(({ curveLUT }) => {
      const l = curveLUT(pts());
      x.strokeStyle = { r: '#ff5d6c', g: '#3ad29f', b: '#3b8cff' }[ch] || cs.getPropertyValue('--text');
      x.lineWidth = 2;
      x.beginPath(); for (let i = 0; i < 256; i++) { const y = 255 - l[i]; if (i) x.lineTo(i, y); else x.moveTo(i, y); } x.stroke();
      x.fillStyle = '#fff';
      for (const q of pts()) { x.beginPath(); x.arc(q[0], 255 - q[1], 4, 0, Math.PI * 2); x.fill(); x.stroke(); }
    });
  }
  draw();
  return { el: wrap, setHist: (h) => { hist = h; draw(); } };
}
