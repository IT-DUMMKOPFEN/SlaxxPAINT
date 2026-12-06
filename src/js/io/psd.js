// SlaxxPAINT – Photoshop PSD import (8-bit RGB / grayscale, layers, groups, opacity, blend modes)
const BLEND = {
  norm: 'source-over', 'mul ': 'multiply', scrn: 'screen', over: 'overlay', dark: 'darken', lite: 'lighten',
  'div ': 'color-dodge', idiv: 'color-burn', hLit: 'hard-light', sLit: 'soft-light', diff: 'difference', smud: 'exclusion',
  'hue ': 'hue', 'sat ': 'saturation', colr: 'color', 'lum ': 'luminosity', lddg: 'lighter', pass: 'source-over',
};

export function readPSD(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 0;
  const u8 = () => bytes[p++];
  const u16 = () => { const v = dv.getUint16(p); p += 2; return v; };
  const i16 = () => { const v = dv.getInt16(p); p += 2; return v; };
  const u32 = () => { const v = dv.getUint32(p); p += 4; return v; };
  const i32 = () => { const v = dv.getInt32(p); p += 4; return v; };
  const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(bytes[p++]); return s; };
  if (str(4) !== '8BPS') throw new Error('psd');
  const version = u16();
  if (version !== 1) throw new Error('psb');
  p += 6;
  const channels = u16(), H = u32(), W = u32(), depth = u16(), mode = u16();
  if (depth !== 8 || (mode !== 3 && mode !== 1)) throw new Error('psd-mode');
  { const n = u32(); p += n; } // color mode data
  { const n = u32(); p += n; } // image resources
  const lmLen = u32();
  const lmEnd = p + lmLen;
  const layers = [];
  if (lmLen > 0) {
    const liLen = u32();
    const liEnd = p + liLen;
    if (liLen > 0) {
      let count = i16();
      count = Math.abs(count);
      const recs = [];
      for (let i = 0; i < count; i++) {
        const top = i32(), left = i32(), bottom = i32(), right = i32();
        const nch = u16();
        const chans = [];
        for (let c = 0; c < nch; c++) chans.push({ id: i16(), len: u32() });
        str(4);
        const blend = str(4);
        const opacity = u8(), clipping = u8(), flags = u8(); u8();
        const extraLen = u32();
        const extraEnd = p + extraLen;
        const maskLen = u32(); p += maskLen;
        const brLen = u32(); p += brLen;
        const nameLen = u8();
        let name = new TextDecoder('latin1').decode(bytes.subarray(p, p + nameLen));
        p += nameLen;
        p += (4 - ((nameLen + 1) % 4)) % 4;
        let section = 0;
        while (p + 12 <= extraEnd) {
          const sig = str(4);
          if (sig !== '8BIM' && sig !== '8B64') break;
          const key = str(4);
          const len = u32();
          const st = p;
          if (key === 'luni') { const n = u32(); let s = ''; for (let k = 0; k < n; k++) s += String.fromCharCode(u16()); name = s; }
          if (key === 'lsct' || key === 'lsdk') { section = u32(); }
          p = st + len + (len % 2);
        }
        p = extraEnd;
        recs.push({ top, left, bottom, right, chans, blend: BLEND[blend] || 'source-over', opacity: opacity / 255, clipping: !!clipping, hidden: !!(flags & 2), name, section });
      }
      // channel image data
      for (const r of recs) {
        const w = r.right - r.left, h = r.bottom - r.top;
        r.data = {};
        for (const ch of r.chans) {
          const start = p;
          const comp = u16();
          let cw = w, chh = h;
          if (ch.id === -2) { cw = 0; chh = 0; } // user mask: skip
          if (cw > 0 && chh > 0) {
            if (comp === 0) r.data[ch.id] = bytes.slice(p, p + cw * chh);
            else if (comp === 1) {
              const counts = []; for (let y = 0; y < chh; y++) counts.push(u16());
              const out = new Uint8Array(cw * chh);
              for (let y = 0; y < chh; y++) { unpackBits(bytes, p, counts[y], out, y * cw, cw); p += counts[y]; }
              r.data[ch.id] = out;
            }
          }
          p = start + ch.len;
        }
      }
      layers.push(...recs);
    }
    p = liEnd;
  }
  p = lmEnd;
  // merged image
  let merged = null;
  try {
    const comp = u16();
    const n = W * H;
    const planes = [];
    if (comp === 1) {
      const counts = []; for (let i = 0; i < H * channels; i++) counts.push(u16());
      for (let c = 0; c < channels; c++) { const out = new Uint8Array(n); for (let y = 0; y < H; y++) { const cnt = counts[c * H + y]; unpackBits(bytes, p, cnt, out, y * W, W); p += cnt; } planes.push(out); }
    } else if (comp === 0) {
      for (let c = 0; c < channels; c++) { planes.push(bytes.slice(p, p + n)); p += n; }
    }
    if (planes.length) {
      merged = new ImageData(W, H);
      const d = merged.data;
      for (let i = 0; i < n; i++) {
        if (mode === 1) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = planes[0][i]; d[i * 4 + 3] = planes[1] ? planes[1][i] : 255; }
        else { d[i * 4] = planes[0][i]; d[i * 4 + 1] = planes[1][i]; d[i * 4 + 2] = planes[2][i]; d[i * 4 + 3] = planes[3] ? planes[3][i] : 255; }
      }
    }
  } catch { merged = null; }

  // build tree (PSD layer records are bottom-to-top; groups end with section 1/2 markers)
  const root = { type: 'group', children: [] };
  const stack = [root];
  for (const r of layers) {
    const cur = stack[stack.length - 1];
    if (r.section === 3) { const g = { type: 'group', children: [], name: '', opacity: 1, blend: 'source-over', visible: true }; cur.children.push(g); stack.push(g); continue; }
    if (r.section === 1 || r.section === 2) {
      const g = stack.length > 1 ? stack.pop() : root;
      Object.assign(g, { name: r.name, opacity: r.opacity, blend: r.blend, visible: !r.hidden, expanded: r.section === 1 });
      continue;
    }
    const w = r.right - r.left, h = r.bottom - r.top;
    let img = null;
    if (w > 0 && h > 0) {
      img = new ImageData(w, h);
      const d = img.data;
      const R = r.data[0], G = mode === 1 ? r.data[0] : r.data[1], B = mode === 1 ? r.data[0] : r.data[2], A = r.data[-1];
      for (let i = 0; i < w * h; i++) {
        d[i * 4] = R ? R[i] : 0; d[i * 4 + 1] = G ? G[i] : 0; d[i * 4 + 2] = B ? B[i] : 0; d[i * 4 + 3] = A ? A[i] : 255;
      }
    }
    cur.children.push({ type: 'raster', name: r.name, opacity: r.opacity, blend: r.blend, visible: !r.hidden, clip: r.clipping, x: r.left, y: r.top, img });
  }
  return { width: W, height: H, root, merged };
}

function unpackBits(src, p, len, out, o, max) {
  const end = p + len;
  let n = 0;
  while (p < end && n < max) {
    const h = src[p++];
    if (h < 128) { for (let i = 0; i <= h && n < max; i++) out[o + n++] = src[p++]; }
    else if (h > 128) { const v = src[p++]; for (let i = 0; i < 257 - h && n < max; i++) out[o + n++] = v; }
  }
}
