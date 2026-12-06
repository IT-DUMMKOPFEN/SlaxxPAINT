// SlaxxPAINT – copy / cut / paste (internal + system clipboard)
import { app } from './app.js';
import { canvas, canvasToBlob, rectClip } from './util.js';
import { Layer, fnEntry } from './doc.js';
import { Float } from './tools/transform.js';
import { getData, alphaBounds } from './pixels.js';
import { t } from './i18n.js';
import { toast } from './ui/toast.js';
import { clearSelection, nextName } from './ops.js';

function selectionContent(merged) {
  const doc = app.doc;
  doc.updateComposite();
  const src = merged ? doc.renderFrame(doc.frame) : doc.active && doc.active.cel();
  if (!src) return null;
  let r = doc.sel ? rectClip(doc.sel.bounds, doc.width, doc.height) : { x: 0, y: 0, w: doc.width, h: doc.height };
  if (!r) return null;
  const c = canvas(r.w, r.h), x = c.getContext('2d');
  x.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  if (doc.sel) { x.globalCompositeOperation = 'destination-in'; x.drawImage(doc.sel.canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); }
  return { canvas: c, x: r.x, y: r.y };
}

export async function copy(merged = false) {
  const doc = app.doc; if (!doc) return;
  app.commitPending();
  const c = selectionContent(merged);
  if (!c) { toast(t('msg.nothingToCopy')); return; }
  app.clipboard = c;
  try {
    if (navigator.clipboard && window.ClipboardItem) {
      const blob = await canvasToBlob(c.canvas);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    }
  } catch { /* system clipboard not available */ }
  toast(t('msg.copied'));
}
export async function cut() {
  await copy(false);
  if (app.clipboard) clearSelection(app.doc);
}

/** paste a canvas as a new layer and start transforming it */
export function pasteCanvas(src, name, x, y) {
  const doc = app.doc;
  if (!doc) return;
  app.commitPending();
  const layer = new Layer(doc, { name: name || nextName(doc, t('layer.pasted')) });
  const prev = doc.active;
  doc.addLayer(layer, prev);
  layer.cel(doc.frame, true);
  const parent = layer.parent, idx = parent.children.indexOf(layer);
  if (x == null || x + src.width > doc.width + src.width / 2 || y + src.height > doc.height + src.height / 2) {
    x = Math.round((doc.width - src.width) / 2); y = Math.round((doc.height - src.height) / 2);
  }
  const f = new Float(doc, layer, src, x, y);
  f.pasted = true;
  // undo entry for the new layer (pixels are added when the float is applied)
  const entry = fnEntry('h.newLayer', () => { doc.removeLayer(layer); doc.active = prev; app.emit('layers'); }, () => { doc.insertLayer(layer, parent, idx); doc.active = layer; app.emit('layers'); });
  doc.history.push(entry);
  f.onCancel = () => {
    doc.removeLayer(layer); doc.active = prev;
    const h = doc.history;
    if (h.stack[h.pos - 1] === entry) { h.pos--; h.stack.length = h.pos; h.onchange && h.onchange(); }
    app.emit('layers');
  };
  app.emit('layers');
  app.tools.transform.start(f);
}

async function systemImage() {
  try {
    if (!navigator.clipboard || !navigator.clipboard.read) return null;
    const items = await navigator.clipboard.read();
    for (const it of items) {
      const type = it.types.find((ty) => ty.startsWith('image/'));
      if (type) {
        const blob = await it.getType(type);
        const bmp = await createImageBitmap(blob);
        const c = canvas(bmp.width, bmp.height); c.getContext('2d').drawImage(bmp, 0, 0);
        return c;
      }
    }
  } catch { /* ignore */ }
  return null;
}

export async function paste(asNewDoc = false, fromEvent = null) {
  let src = fromEvent;
  let pos = null;
  if (!src && app.clipboard) { src = app.clipboard.canvas; pos = app.clipboard; }
  if (!src) src = await systemImage();
  if (!src) { toast(t('msg.clipboardEmpty')); return; }
  if (asNewDoc || !app.doc) {
    const { newDocument } = await import('./docs.js');
    const d = newDocument(src.width, src.height, 'transparent');
    d.active.cels[0].getContext('2d').drawImage(src, 0, 0);
    d.active.name = t('layer.pasted');
    d.history.markSaved(); d.dirty = true;
    app.invalidate();
    return;
  }
  pasteCanvas(src, null, pos ? pos.x : null, pos ? pos.y : null);
}
export { getData, alphaBounds };
