// SlaxxPAINT – tooltips shown after 2 seconds (data-tip attribute)
const DELAY = 2000;
let tip = null, timer = null, cur = null;
export function initTooltips() {
  tip = document.createElement('div');
  tip.className = 'tooltip';
  document.body.append(tip);
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (t === cur) return;
    hide();
    cur = t;
    if (!t) return;
    timer = setTimeout(() => show(t), DELAY);
  });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', hide, true);
  document.addEventListener('pointerleave', hide);
}
function show(t) {
  if (!t.isConnected) return;
  tip.textContent = t.dataset.tip;
  tip.classList.add('show');
  const r = t.getBoundingClientRect();
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  let x = r.left + r.width / 2 - tw / 2, y = r.bottom + 8;
  if (y + th > innerHeight - 4) y = r.top - th - 8;
  x = Math.max(4, Math.min(innerWidth - tw - 4, x));
  if (r.left > innerWidth - 120 || t.closest('#panels')) { x = Math.max(4, r.left - tw - 8); y = r.top + r.height / 2 - th / 2; }
  if (t.closest('#toolbar')) { x = r.right + 8; y = r.top + r.height / 2 - th / 2; }
  tip.style.left = x + 'px';
  tip.style.top = y + 'px';
}
function hide() {
  clearTimeout(timer);
  if (tip) tip.classList.remove('show');
  cur = null;
}
