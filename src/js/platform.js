// SlaxxPAINT – bridge to Tauri (desktop) with browser fallbacks for testing
import { baseName } from './util.js';

const T = () => window.__TAURI__;
export const isTauri = () => !!(window.__TAURI__ && window.__TAURI__.core);

function invoke(cmd, args, opts) {
  return T().core.invoke(cmd, args, opts);
}

function pathHeader(p) {
  return encodeURIComponent(p);
}

// ---------- files
/** Pick a file. Returns {name, path, bytes:Uint8Array} or null */
export async function pickFile(title, filters) {
  if (isTauri()) {
    const path = await invoke('open_dialog', { title, filters });
    if (!path) return null;
    const bytes = await readFile(path);
    return { name: baseName(path), path, bytes };
  }
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    const ex = filters.flatMap((f) => f.extensions).filter((e) => e !== '*');
    if (ex.length) inp.accept = ex.map((e) => '.' + e).join(',');
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return resolve(null);
      resolve({ name: f.name, path: null, bytes: new Uint8Array(await f.arrayBuffer()) });
    };
    inp.oncancel = () => resolve(null);
    inp.click();
  });
}

export async function readFile(path) {
  const buf = await invoke('read_file', { path });
  return new Uint8Array(buf);
}

export async function writeFile(path, bytes) {
  await invoke('write_file', bytes, { headers: { 'x-path': pathHeader(path) } });
}

/** Ask for a target path and write. Returns path (or name in browser) or null if cancelled */
export async function saveFile(title, fileName, filters, bytes) {
  if (isTauri()) {
    const path = await invoke('save_dialog', { title, fileName, filters });
    if (!path) return null;
    await writeFile(path, bytes);
    return path;
  }
  downloadBytes(fileName, bytes);
  return fileName;
}

export async function choosePath(title, fileName, filters) {
  if (!isTauri()) return fileName;
  return invoke('save_dialog', { title, fileName, filters });
}

export function downloadBytes(name, bytes) {
  const url = URL.createObjectURL(new Blob([bytes]));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function fileExists(path) {
  if (!isTauri()) return false;
  return invoke('file_exists', { path });
}
export async function deleteFile(path) {
  if (!isTauri()) return;
  try { await invoke('delete_file', { path }); } catch { /* ignore */ }
}
export async function dataDir() {
  if (!isTauri()) return null;
  try { return await invoke('data_dir'); } catch { return null; }
}

// ---------- codecs provided by Rust
export async function encodeNative(format, imageData) {
  if (!isTauri()) return null;
  const buf = await invoke('encode_image', new Uint8Array(imageData.data.buffer, imageData.data.byteOffset, imageData.data.byteLength), {
    headers: { 'x-width': String(imageData.width), 'x-height': String(imageData.height), 'x-format': format },
  });
  return new Uint8Array(buf);
}
export async function decodeNative(bytes) {
  if (!isTauri()) return null;
  const buf = new Uint8Array(await invoke('decode_image', bytes));
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const w = dv.getUint32(0, true), h = dv.getUint32(4, true);
  const px = new Uint8ClampedArray(buf.buffer, buf.byteOffset + 8, w * h * 4);
  return new ImageData(new Uint8ClampedArray(px), w, h);
}

// ---------- app lifecycle
export async function startupFiles() {
  if (!isTauri()) return [];
  try { return await invoke('startup_files'); } catch { return []; }
}
export async function smokePath() {
  if (!isTauri()) return null;
  try { return await invoke('smoke_path'); } catch { return null; }
}
export async function setCloseGuard(on) {
  if (!isTauri()) return;
  try { await invoke('set_close_guard', { on }); } catch { /* ignore */ }
}
export async function quitApp() {
  if (isTauri()) return invoke('quit_app');
  window.close();
}
export async function listen(event, cb) {
  if (!isTauri() || !T().event) return () => {};
  return T().event.listen(event, (e) => cb(e.payload));
}

// ---------- settings
const KEY = 'slaxxpaint.settings';
let settings = null;
export function getSettings() {
  if (!settings) {
    try { settings = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { settings = {}; }
  }
  return settings;
}
export function setSetting(k, v) {
  getSettings()[k] = v;
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ }
}
export function getSetting(k, d) {
  const s = getSettings();
  return k in s ? s[k] : d;
}
