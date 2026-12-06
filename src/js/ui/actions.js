// SlaxxPAINT – action registry + keyboard shortcuts (user customizable)
import { getSetting, setSetting } from '../platform.js';
import { t } from '../i18n.js';

export const actions = {};
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export function def(id, o) {
  actions[id] = { id, label: o.label || 'a.' + id, key: o.key || null, run: o.run, enabled: o.enabled, checked: o.checked, icon: o.icon, global: o.global };
  return actions[id];
}
export function run(id, ...args) {
  const a = actions[id];
  if (!a) return;
  if (a.enabled && !a.enabled()) return;
  try { const r = a.run(...args); if (r && r.catch) r.catch((e) => console.error(e)); } catch (e) { console.error(e); }
}
function overrides() { return getSetting('shortcuts', {}); }
export function keyOf(id) {
  const o = overrides();
  if (id in o) return o[id];
  return actions[id] ? actions[id].key : null;
}
export function setKey(id, combo) {
  const o = { ...overrides() };
  // remove conflicts
  if (combo) for (const other of Object.keys(actions)) if (other !== id && keyOf(other) === combo) o[other] = null;
  o[id] = combo;
  setSetting('shortcuts', o);
}
export function resetKeys() { setSetting('shortcuts', {}); }

export function comboFromEvent(e) {
  let k = e.key;
  if (!k || ['Control', 'Shift', 'Alt', 'Meta'].includes(k)) return null;
  if (k === ' ') k = 'Space';
  if (k.length === 1) k = k.toUpperCase();
  if (e.code && /^Digit\d$/.test(e.code)) k = e.code.slice(5);
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey && (k.length > 1 || /[A-Z0-9]/.test(k))) parts.push('Shift');
  parts.push(k);
  return parts.join('+');
}
export function displayKey(combo) {
  if (!combo) return '';
  if (!isMac) return combo.replace(/Ctrl/g, t('key.ctrl')).replace(/Shift/g, t('key.shift')).replace(/Space/g, t('key.space'));
  return combo.replace(/Ctrl\+/g, '⌘').replace(/Alt\+/g, '⌥').replace(/Shift\+/g, '⇧');
}

/** returns true if handled */
export function handleKeyEvent(e) {
  const combo = comboFromEvent(e);
  if (!combo) return false;
  const list = Object.keys(actions).filter((id) => keyOf(id) === combo);
  if (!list.length) return false;
  // tool shortcuts may be shared (cycle), others are unique
  e.preventDefault();
  if (list.length > 1 && actions[list[0]].cycle) { actions[list[0]].cycle(list); return true; }
  run(list[0]);
  return true;
}
