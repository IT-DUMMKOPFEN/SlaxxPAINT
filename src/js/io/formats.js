// SlaxxPAINT – reading and writing files
import { Doc, Layer, compositeGroup } from '../doc.js';
import { canvas, canvasToBytes, bytesToImage, imageToCanvas, extOf, stripExt, strBytes, bytesStr } from '../util.js';
import { zipRead, zipWrite } from './zip.js';
import { decodeGIF, encodeGIF } from './gif.js';
import { readPSD } from './psd.js';
import { decodeNative, encodeNative, isTauri } from '../platform.js';
import { getData } from '../pixels.js';
import { t } from '../i18n.js';

export const OPEN_EXT = ['slxp', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'ico', 'tif', 'tiff', 'tga', 'ora', 'psd'];
export const EXPORT_FORMATS = [
  { id: 'png', ext: 'png', name: 'PNG' },
  { id: 'jpg', ext: 'jpg', name: 'JPEG' },
  { id: 'webp', ext: 'webp', name: 'WebP' },
  { id: 'gif', ext: 'gif', name: 'GIF' },
  { id: 'bmp', ext: 'bmp', name: 'BMP' },
  { id: 'tiff', ext: 'tif', name: 'TIFF' },
  { id: 'tga', ext: 'tga', name: 'TGA' },
  { id: 'ico', ext: 'ico', name: 'ICO' },
  { id: 'ora', ext: 'ora', name: 'OpenRaster (Krita/MyPaint)' },
];

// ------------------------------------------------------------ open
export async function openBytes(name, bytes) {
  const ext = extOf(name);
  const base = stripExt(name);
  if (ext === 'slxp') return readSlxp(bytes, base);
  if (ext === 'ora') return readOra(bytes, base);
  if (ext === 'psd') return fromPsd(readPSD(bytes), base);
  if (ext === 'gif') {
    const g = decodeGIF(bytes);
    const doc = new Doc(g.width, g.height, { name: base });
    const l = new Layer(doc, { name: t('layer.background') });
    doc.addLayer(l, null);
    doc.frames = g.frames.map((f) => ({ duration: f.delay }));
    l.cels = g.frames.map((f) => { const c = canvas(g.width, g.height); c.getContext('2d').putImageData(f.imageData, 0, 0); return c; });
    doc.active = l;
    return doc;
  }
  const c = await decodeToCanvas(bytes, ext);
  const doc = new Doc(c.width, c.height, { name: base });
  const l = new Layer(doc, { name: t('layer.background') });
  l.cels[0] = c;
  doc.addLayer(l, null);
  return doc;
}

export async function decodeToCanvas(bytes, ext) {
  const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', ico: 'image/x-icon' }[ext] || '';
  if (ext === 'tga' || ext === 'tif' || ext === 'tiff') {
    if (ext === 'tga') { const img = readTGA(bytes); const c = canvas(img.width, img.height); c.getContext('2d').putImageData(img, 0, 0); return c; }
    const img = await decodeNative(bytes);
    if (!img) throw new Error(t('msg.formatDesktopOnly'));
    const c = canvas(img.width, img.height); c.getContext('2d').putImageData(img, 0, 0); return c;
  }
  try {
    return imageToCanvas(await bytesToImage(bytes, mime));
  } catch (e) {
    const img = await decodeNative(bytes);
    if (!img) throw e;
    const c = canvas(img.width, img.height); c.getContext('2d').putImageData(img, 0, 0); return c;
  }
}

function fromPsd(psd, name) {
  const doc = new Doc(psd.width, psd.height, { name });
  const build = (node, parent) => {
    for (const ch of node.children) {
      const l = new Layer(doc, { type: ch.type, name: ch.name || t('layer.name'), opacity: ch.opacity ?? 1, blend: ch.blend, visible: ch.visible !== false, clip: !!ch.clip });
      l.parent = parent; parent.children.push(l);
      if (ch.type === 'group') { l.expanded = ch.expanded !== false; build(ch, l); }
      else {
        const c = canvas(psd.width, psd.height);
        if (ch.img) { const t2 = canvas(ch.img.width, ch.img.height); t2.getContext('2d').putImageData(ch.img, 0, 0); c.getContext('2d').drawImage(t2, ch.x, ch.y); }
        l.cels[0] = c;
      }
    }
  };
  build(psd.root, doc.root);
  if (!doc.root.children.length && psd.merged) {
    const l = new Layer(doc, { name: t('layer.background') });
    const c = canvas(psd.width, psd.height); c.getContext('2d').putImageData(psd.merged, 0, 0);
    l.cels[0] = c; doc.addLayer(l, null);
  }
  doc.active = doc.rasterLayers().slice(-1)[0] || null;
  return doc;
}

// TGA reader (uncompressed + RLE, 24/32 bit, 8 bit gray)
function readTGA(b) {
  const idLen = b[0], cmType = b[1], type = b[2];
  const w = b[12] | (b[13] << 8), h = b[14] | (b[15] << 8), bpp = b[16], desc = b[17];
  if (cmType) throw new Error('tga');
  let p = 18 + idLen;
  const px = bpp / 8;
  const out = new ImageData(w, h);
  const d = out.data;
  const n = w * h;
  const read = (i) => {
    if (px === 1) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = b[p]; d[i * 4 + 3] = 255; }
    else { d[i * 4] = b[p + 2]; d[i * 4 + 1] = b[p + 1]; d[i * 4 + 2] = b[p]; d[i * 4 + 3] = px === 4 ? b[p + 3] : 255; }
  };
  if (type === 2 || type === 3) { for (let i = 0; i < n; i++) { read(i); p += px; } }
  else if (type === 10 || type === 11) {
    let i = 0;
    while (i < n) {
      const h2 = b[p++], cnt = (h2 & 127) + 1;
      if (h2 & 128) { for (let k = 0; k < cnt; k++) read(i++); p += px; }
      else for (let k = 0; k < cnt; k++) { read(i++); p += px; }
    }
  } else throw new Error('tga');
  if (!(desc & 32)) { // bottom-up
    const row = w * 4, tmp = new Uint8ClampedArray(row);
    for (let y = 0; y < h >> 1; y++) { const a = y * row, c = (h - 1 - y) * row; tmp.set(d.subarray(a, a + row)); d.copyWithin(a, c, c + row); d.set(tmp, c); }
  }
  return out;
}

// ------------------------------------------------------------ SLXP (own format)
export async function writeSlxp(doc) {
  const files = [{ name: 'mimetype', data: strBytes('application/x-slaxxpaint') }];
  let n = 0;
  const layerJson = async (l) => {
    const o = { type: l.type, name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, locked: l.locked, alphaLock: l.alphaLock, clip: l.clip, expanded: l.expanded, maskEnabled: l.maskEnabled };
    if (l.isGroup) { o.children = []; for (const c of l.children) o.children.push(await layerJson(c)); }
    else {
      o.cels = [];
      for (let f = 0; f < doc.frames.length; f++) {
        const c = l.cels[f];
        if (!c) { o.cels.push(null); continue; }
        const file = `cels/${n++}.png`;
        files.push({ name: file, data: await canvasToBytes(c) });
        o.cels.push(file);
      }
    }
    if (l.mask) { const file = `masks/${n++}.png`; files.push({ name: file, data: await canvasToBytes(l.mask) }); o.mask = file; }
    if (l === doc.active) o.active = true;
    return o;
  };
  const layers = [];
  for (const l of doc.root.children) layers.push(await layerJson(l));
  const json = { app: 'SlaxxPAINT', version: 1, width: doc.width, height: doc.height, frames: doc.frames, frame: doc.frame, palette: doc.palette, layers };
  files.splice(1, 0, { name: 'doc.json', data: strBytes(JSON.stringify(json)) });
  const thumb = thumbnail(doc.renderFrame(doc.frame), 256);
  files.push({ name: 'thumbnail.png', data: await canvasToBytes(thumb) });
  return zipWrite(files);
}
async function readSlxp(bytes, name) {
  const z = await zipRead(bytes);
  const json = JSON.parse(bytesStr(z.get('doc.json')));
  const doc = new Doc(json.width, json.height, { name });
  doc.frames = json.frames || [{ duration: 100 }];
  doc.frame = Math.min(json.frame || 0, doc.frames.length - 1);
  doc.palette = json.palette || null;
  let active = null;
  const load = async (file) => {
    const data = z.get(file);
    if (!data) return null;
    const c = imageToCanvas(await bytesToImage(data, 'image/png'));
    if (c.width !== doc.width || c.height !== doc.height) { const n = canvas(doc.width, doc.height); n.getContext('2d').drawImage(c, 0, 0); return n; }
    return c;
  };
  const build = async (arr, parent) => {
    for (const o of arr) {
      const l = new Layer(doc, { type: o.type, name: o.name, visible: o.visible, opacity: o.opacity, blend: o.blend, locked: o.locked, alphaLock: o.alphaLock, clip: o.clip });
      l.expanded = o.expanded !== false; l.maskEnabled = o.maskEnabled !== false;
      l.parent = parent; parent.children.push(l);
      if (o.type === 'group') await build(o.children || [], l);
      else { l.cels = []; for (let f = 0; f < doc.frames.length; f++) l.cels[f] = o.cels && o.cels[f] ? await load(o.cels[f]) : null; }
      if (o.mask) l.mask = await load(o.mask);
      if (o.active) active = l;
    }
  };
  await build(json.layers, doc.root);
  doc.active = active || doc.rasterLayers().slice(-1)[0] || null;
  return doc;
}

// ------------------------------------------------------------ OpenRaster
const ORA_OPS = {
  'source-over': 'svg:src-over', multiply: 'svg:multiply', screen: 'svg:screen', overlay: 'svg:overlay', darken: 'svg:darken', lighten: 'svg:lighten',
  'color-dodge': 'svg:color-dodge', 'color-burn': 'svg:color-burn', 'hard-light': 'svg:hard-light', 'soft-light': 'svg:soft-light', difference: 'svg:difference',
  exclusion: 'svg:exclusion', hue: 'svg:hue', saturation: 'svg:saturation', color: 'svg:color', luminosity: 'svg:luminosity', lighter: 'svg:plus',
};
const ORA_BACK = Object.fromEntries(Object.entries(ORA_OPS).map(([a, b]) => [b, a]));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

export async function writeOra(doc) {
  const files = [{ name: 'mimetype', data: strBytes('image/openraster') }];
  let n = 0;
  const xml = async (l, ind) => {
    const vis = l.visible ? 'visible' : 'hidden';
    if (l.isGroup) {
      let s = `${ind}<stack name="${esc(l.name)}" opacity="${l.opacity}" visibility="${vis}" composite-op="${ORA_OPS[l.blend] || 'svg:src-over'}">\n`;
      for (const c of [...l.children].reverse()) s += await xml(c, ind + '  ');
      return s + `${ind}</stack>\n`;
    }
    const c = l.cel(doc.frame) || canvas(doc.width, doc.height);
    let src = c;
    if (l.mask && l.maskEnabled) { src = canvas(doc.width, doc.height); const x = src.getContext('2d'); x.drawImage(c, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(l.mask, 0, 0); }
    const file = `data/layer${n++}.png`;
    files.push({ name: file, data: await canvasToBytes(src) });
    return `${ind}<layer name="${esc(l.name)}" src="${file}" x="0" y="0" opacity="${l.opacity}" visibility="${vis}" composite-op="${ORA_OPS[l.blend] || 'svg:src-over'}"/>\n`;
  };
  let body = '';
  for (const c of [...doc.root.children].reverse()) body += await xml(c, '    ');
  const stack = `<?xml version="1.0" encoding="UTF-8"?>\n<image version="0.0.3" w="${doc.width}" h="${doc.height}" xres="72" yres="72">\n  <stack>\n${body}  </stack>\n</image>\n`;
  files.splice(1, 0, { name: 'stack.xml', data: strBytes(stack) });
  const merged = doc.renderFrame(doc.frame);
  files.push({ name: 'mergedimage.png', data: await canvasToBytes(merged) });
  files.push({ name: 'Thumbnails/thumbnail.png', data: await canvasToBytes(thumbnail(merged, 256)) });
  return zipWrite(files);
}
async function readOra(bytes, name) {
  const z = await zipRead(bytes);
  const x = new DOMParser().parseFromString(bytesStr(z.get('stack.xml')), 'application/xml');
  const img = x.querySelector('image');
  const W = +img.getAttribute('w'), H = +img.getAttribute('h');
  const doc = new Doc(W, H, { name });
  const build = async (el, parent) => {
    const kids = [...el.children].reverse();
    for (const k of kids) {
      const common = { name: k.getAttribute('name') || t('layer.name'), opacity: parseFloat(k.getAttribute('opacity') ?? '1'), visible: k.getAttribute('visibility') !== 'hidden', blend: ORA_BACK[k.getAttribute('composite-op')] || 'source-over' };
      if (k.tagName === 'stack') {
        const g = new Layer(doc, { type: 'group', ...common }); g.parent = parent; parent.children.push(g);
        await build(k, g);
      } else if (k.tagName === 'layer') {
        const l = new Layer(doc, common); l.parent = parent; parent.children.push(l);
        const data = z.get(k.getAttribute('src'));
        const c = canvas(W, H);
        if (data) c.getContext('2d').drawImage(imageToCanvas(await bytesToImage(data, 'image/png')), +(k.getAttribute('x') || 0), +(k.getAttribute('y') || 0));
        l.cels[0] = c;
      }
    }
  };
  await build(img.querySelector('stack'), doc.root);
  doc.active = doc.rasterLayers().slice(-1)[0] || null;
  return doc;
}

// ------------------------------------------------------------ export
export function thumbnail(src, max) {
  const k = Math.min(1, max / Math.max(src.width, src.height));
  const c = canvas(Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k)));
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
function scaled(src, scale, smooth) {
  if (scale === 1) return src;
  const c = canvas(Math.round(src.width * scale), Math.round(src.height * scale));
  const x = c.getContext('2d'); x.imageSmoothingEnabled = smooth; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** opts: {scale, smooth, quality, background, allFrames} */
export async function exportImage(doc, fmt, opts = {}) {
  const scale = opts.scale || 1;
  if (fmt === 'ora') return writeOra(doc);
  if (fmt === 'gif') {
    const w = Math.round(doc.width * scale), h = Math.round(doc.height * scale);
    const delay = opts.delay ? Math.max(20, +opts.delay) : null;
    let frames;
    if (opts.source === 'layers') {
      // every visible top-level layer (or group) becomes one image of the animation
      const layers = doc.root.children.filter((l) => l.visible);
      const bg = opts.bgFirst && layers.length > 1 ? layers.shift() : null;
      const full = { x: 0, y: 0, w: doc.width, h: doc.height };
      frames = layers.map((l) => {
        const c = canvas(doc.width, doc.height), x = c.getContext('2d');
        if (bg) compositeGroup(doc, { children: [bg] }, x, doc.frame, full, true);
        compositeGroup(doc, { children: [l] }, x, doc.frame, full, true);
        return { imageData: getData(scaled(c, scale, false)), delay: delay || 100 };
      });
    } else {
      frames = (opts.allFrames !== false ? doc.frames.map((_, i) => i) : [doc.frame]).map((i) => ({
        imageData: getData(scaled(doc.renderFrame(i), scale, false)), delay: delay || doc.frames[i].duration,
      }));
    }
    if (!frames.length) frames = [{ imageData: getData(scaled(doc.renderFrame(doc.frame), scale, false)), delay: 100 }];
    return encodeGIF(frames, w, h, { dither: opts.dither || 'none', loop: opts.loop !== false });
  }
  let c = scaled(doc.renderFrame(doc.frame, { background: fmt === 'jpg' || fmt === 'bmp' ? (opts.background || '#ffffff') : null }), scale, !!opts.smooth);
  if (fmt === 'png') return canvasToBytes(c, 'image/png');
  if (fmt === 'jpg') return canvasToBytes(c, 'image/jpeg', opts.quality ?? 0.92);
  if (fmt === 'webp') {
    if (isTauri()) return encodeNative('webp', getData(c));
    const b = await canvasToBytes(c, 'image/webp', opts.quality ?? 0.92);
    return b;
  }
  if (fmt === 'tiff' || fmt === 'tga') {
    const b = await encodeNative(fmt, getData(c));
    if (!b) throw new Error(t('msg.formatDesktopOnly'));
    return b;
  }
  if (fmt === 'bmp') return encodeBMP(getData(c));
  if (fmt === 'ico') return encodeICO(c);
  throw new Error('format');
}

export async function exportSpritesheet(doc, cols, scale = 1) {
  const n = doc.frames.length;
  cols = Math.max(1, Math.min(cols || n, n));
  const rows = Math.ceil(n / cols);
  const fw = Math.round(doc.width * scale), fh = Math.round(doc.height * scale);
  const c = canvas(fw * cols, fh * rows), x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  for (let i = 0; i < n; i++) x.drawImage(doc.renderFrame(i), (i % cols) * fw, Math.floor(i / cols) * fh, fw, fh);
  return canvasToBytes(c);
}
export async function exportSequenceZip(doc, scale = 1, base = 'frame') {
  const files = [];
  for (let i = 0; i < doc.frames.length; i++) {
    const c = scaled(doc.renderFrame(i), scale, false);
    files.push({ name: `${base}_${String(i + 1).padStart(3, '0')}.png`, data: await canvasToBytes(c) });
  }
  return zipWrite(files);
}

function encodeBMP(img) {
  const { width: w, height: h, data } = img;
  const row = w * 4, size = 54 + row * h;
  const b = new Uint8Array(size), dv = new DataView(b.buffer);
  b[0] = 0x42; b[1] = 0x4d; dv.setUint32(2, size, true); dv.setUint32(10, 54, true);
  dv.setUint32(14, 40, true); dv.setInt32(18, w, true); dv.setInt32(22, h, true); dv.setUint16(26, 1, true); dv.setUint16(28, 32, true);
  dv.setUint32(34, row * h, true); dv.setInt32(38, 2835, true); dv.setInt32(42, 2835, true);
  for (let y = 0; y < h; y++) {
    const src = (h - 1 - y) * row;
    for (let x = 0; x < w; x++) {
      const s = src + x * 4, d = 54 + y * row + x * 4;
      b[d] = data[s + 2]; b[d + 1] = data[s + 1]; b[d + 2] = data[s]; b[d + 3] = data[s + 3];
    }
  }
  return b;
}
async function encodeICO(c) {
  const sizes = [16, 24, 32, 48, 64, 128, 256].filter((s) => s <= Math.max(c.width, c.height) || s <= 32);
  const pngs = [];
  for (const s of sizes) {
    const t2 = canvas(s, s), x = t2.getContext('2d');
    const k = Math.min(s / c.width, s / c.height);
    x.imageSmoothingEnabled = c.width > s; x.imageSmoothingQuality = 'high';
    x.drawImage(c, (s - c.width * k) / 2, (s - c.height * k) / 2, c.width * k, c.height * k);
    pngs.push({ s, data: await canvasToBytes(t2) });
  }
  const head = 6 + 16 * pngs.length;
  const total = head + pngs.reduce((a, p) => a + p.data.length, 0);
  const b = new Uint8Array(total), dv = new DataView(b.buffer);
  dv.setUint16(2, 1, true); dv.setUint16(4, pngs.length, true);
  let off = head;
  pngs.forEach((p, i) => {
    const e = 6 + i * 16;
    b[e] = p.s >= 256 ? 0 : p.s; b[e + 1] = p.s >= 256 ? 0 : p.s;
    dv.setUint16(e + 4, 1, true); dv.setUint16(e + 6, 32, true);
    dv.setUint32(e + 8, p.data.length, true); dv.setUint32(e + 12, off, true);
    b.set(p.data, off); off += p.data.length;
  });
  return b;
}
