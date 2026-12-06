// SlaxxPAINT – animation timeline (frames strip, playback, onion skin)
import { app } from '../app.js';
import { el, debounce, clamp } from '../util.js';
import { t } from '../i18n.js';
import { icon } from './icons.js';
import * as ops from '../ops.js';
import { getSetting, setSetting } from '../platform.js';

let host, strip, durIn, playBtn, onionBtn, info;
let timer = null;

export function buildTimeline(h) {
  host = h;
  const head = el('div', { class: 'tl-head' });
  const toggle = el('button', { class: 'tl-toggle', html: icon('film') + `<span>${t('tl.title')}</span>` + icon('chevUp') });
  toggle.onclick = () => setOpen(!host.classList.contains('open'));
  const b = (ic, tip, fn) => { const x = el('button', { class: 'icon-btn', html: icon(ic), 'data-tip': t(tip) }); x.onclick = fn; return x; };
  playBtn = b('play', 'tl.play', () => togglePlay());
  onionBtn = b('onion', 'tl.onion', () => { app.setSetting('onion', !app.settings.onion); app.view.invalidateOnion(); update(); });
  durIn = el('input', { type: 'number', class: 'num', min: 10, max: 10000, step: 10, 'data-tip': t('tl.duration') });
  durIn.onchange = () => { if (app.doc) ops.setFrameDuration(app.doc, +durIn.value || 100); };
  const allBtn = el('button', { class: 'btn small', 'data-tip': t('tl.durationAll') }, t('tl.all'));
  allBtn.onclick = () => { if (app.doc) ops.setFrameDuration(app.doc, +durIn.value || 100, true); };
  const onionSet = el('div', { class: 'tl-onion' });
  const mkN = (k, max) => { const n = el('input', { type: 'number', class: 'num tiny', min: 0, max, value: app.settings[k] }); n.onchange = () => { app.setSetting(k, clamp(+n.value || 0, 0, max)); app.view.invalidateOnion(); }; return n; };
  const alpha = el('input', { type: 'range', min: 5, max: 90, value: Math.round(app.settings.onionAlpha * 100) });
  alpha.oninput = () => app.setSetting('onionAlpha', alpha.value / 100);
  onionSet.append(el('span', {}, t('tl.before')), mkN('onionPrev', 5), el('span', {}, t('tl.after')), mkN('onionNext', 5), alpha);
  info = el('span', { class: 'tl-info' });
  head.append(toggle,
    el('div', { class: 'tl-ctl' },
      b('first', 'tl.first', () => app.doc && ops.goFrame(app.doc, 0)),
      b('prev', 'tl.prev', () => app.doc && ops.goFrame(app.doc, app.doc.frame - 1)),
      playBtn,
      b('next', 'tl.next', () => app.doc && ops.goFrame(app.doc, app.doc.frame + 1)),
      b('last', 'tl.last', () => app.doc && ops.goFrame(app.doc, app.doc.frames.length - 1)),
      el('span', { class: 'tl-sep' }),
      b('plus', 'a.newFrame', () => app.doc && ops.addFrame(app.doc, false)),
      b('copy', 'a.duplicateFrame', () => app.doc && ops.addFrame(app.doc, true)),
      b('chevLeft', 'a.frameLeft', () => app.doc && ops.moveFrame(app.doc, -1)),
      b('chevRight', 'a.frameRight', () => app.doc && ops.moveFrame(app.doc, 1)),
      b('trash', 'a.deleteFrame', () => app.doc && ops.deleteFrame(app.doc)),
      el('span', { class: 'tl-sep' }),
      el('label', { class: 'tl-dur', html: icon('clock') }, durIn, el('span', {}, 'ms')), allBtn,
      el('span', { class: 'tl-sep' }),
      onionBtn, onionSet),
    info);
  strip = el('div', { class: 'tl-strip' });
  host.append(head, strip);
  setOpen(getSetting('timelineOpen', false), true);
  app.on('frames', debounce(update, 30));
  app.on('doc', update);
  app.on('layer-pixels', debounce(drawThumbs, 400));
  app.on('history', debounce(update, 150));
  app.on('stop-playback', () => stop());
  update();
}

export function setOpen(on, silent) {
  host.classList.toggle('open', !!on);
  if (!silent) setSetting('timelineOpen', !!on);
  requestAnimationFrame(() => app.view && app.view.resize());
}

function update() {
  const d = app.doc;
  playBtn.innerHTML = icon(app.playing ? 'pause' : 'play');
  onionBtn.classList.toggle('on', app.settings.onion);
  if (!d) { strip.innerHTML = ''; info.textContent = ''; return; }
  durIn.value = d.frames[d.frame].duration;
  const total = d.frames.reduce((s, f) => s + f.duration, 0);
  info.textContent = `${t('tl.frame')} ${d.frame + 1} / ${d.frames.length} · ${(total / 1000).toFixed(2)} s`;
  if (strip.children.length !== d.frames.length || strip.doc !== d) {
    strip.innerHTML = ''; strip.doc = d;
    d.frames.forEach((f, i) => {
      const c = document.createElement('canvas');
      const cell = el('button', { class: 'tl-cell' }, c, el('span', { class: 'tl-num' }, String(i + 1)), el('span', { class: 'tl-ms' }, ''));
      cell.onclick = () => ops.goFrame(d, i);
      strip.append(cell);
    });
    drawThumbs();
  }
  [...strip.children].forEach((cell, i) => { cell.classList.toggle('on', i === d.frame); cell.querySelector('.tl-ms').textContent = d.frames[i].duration + 'ms'; });
  const on = strip.children[d.frame]; if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function drawThumbs() {
  const d = app.doc; if (!d || !host.classList.contains('open')) return;
  const k = Math.min(64 / d.width, 48 / d.height);
  [...strip.children].forEach((cell, i) => {
    const c = cell.querySelector('canvas');
    c.width = Math.max(1, Math.round(d.width * k)); c.height = Math.max(1, Math.round(d.height * k));
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = k < 1;
    x.drawImage(d.renderFrame(i), 0, 0, c.width, c.height);
  });
}

export function togglePlay() { if (app.playing) stop(); else play(); }
function play() {
  const d = app.doc; if (!d || d.frames.length < 2) return;
  app.commitPending();
  app.playing = true; update();
  const savedOnion = app.settings.onion;
  app.settings.onion = false;
  const tick = () => {
    if (!app.playing || app.doc !== d) { app.settings.onion = savedOnion; return; }
    ops.goFrame(d, d.frame + 1);
    timer = setTimeout(tick, d.frames[d.frame].duration);
  };
  timer = setTimeout(tick, d.frames[d.frame].duration);
  stop.restore = () => { app.settings.onion = savedOnion; };
}
function stop() {
  if (!app.playing) return;
  app.playing = false; clearTimeout(timer);
  if (stop.restore) stop.restore();
  app.view.invalidateOnion(); app.requestRender();
  update();
}
