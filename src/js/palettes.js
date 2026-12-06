// SlaxxPAINT – palettes, palette file formats, color reduction with dithering
import { hexToRgb, rgbToHex, hsvToRgb, clamp } from './util.js';

const split = (s) => s.trim().split(/\s+/).map((h) => '#' + h.toLowerCase());

export const PALETTES = {
  slaxx: split(`000000 1b2a44 3b4a66 6a82aa 9db2d6 cdd9ea ffffff 060e1c 12254a 1f63c9 3b8cff 7fc4ff
    5a1a2a a8283c ff5d6c ffa3a8 7a3a10 c96a1f ffb547 ffe08a 1f5a2a 2e9a4a 3ad29f a8f0c8
    3a1f6a 6a3ac9 b46bff e0c8ff 6a5a4a a8927a e8d8c0 2a2a2a`),
  c64: split('000000 ffffff 68372b 70a4b2 6f3d86 588d43 352879 b8c76f 6f4f25 433900 9a6759 444444 6c6c6c 9ad284 6c5eb5 959595'),
  nes: split(`7c7c7c 0000fc 0000bc 4428bc 940084 a80020 a81000 881400 503000 007800 006800 005800 004058 000000
    bcbcbc 0078f8 0058f8 6844fc d800cc e40058 f83800 e45c10 ac7c00 00b800 00a800 00a844 008888
    f8f8f8 3cbcfc 6888fc 9878f8 f878f8 f85898 f87858 fca044 f8b800 b8f818 58d854 58f898 00e8d8 787878
    fcfcfc a4e4fc b8b8f8 d8b8f8 f8b8f8 f8a4c0 f0d0b0 fce0a8 f8d878 d8f878 b8f8b8 b8f8d8 00fcfc f8d8f8`),
  gameboy: split('0f380f 306230 8bac0f 9bbc0f'),
  pico8: split('000000 1d2b53 7e2553 008751 ab5236 5f574f c2c3c7 fff1e8 ff004d ffa300 ffec27 00e436 29adff 83769c ff77a8 ffccaa'),
  cga: split('000000 0000aa 00aa00 00aaaa aa0000 aa00aa aa5500 aaaaaa 555555 5555ff 55ff55 55ffff ff5555 ff55ff ffff55 ffffff'),
  cga4: split('000000 55ffff ff55ff ffffff'),
  zx: split('000000 0000d7 d70000 d700d7 00d700 00d7d7 d7d700 d7d7d7 0000ff ff0000 ff00ff 00ff00 00ffff ffff00 ffffff'),
  sweetie16: split('1a1c2c 5d275d b13e53 ef7d57 ffcd75 a7f070 38b764 257179 29366f 3b5dc9 41a6f6 73eff7 f4f4f4 94b0c2 566c86 333c57'),
  gray16: Array.from({ length: 16 }, (_, i) => rgbToHex(i * 17, i * 17, i * 17)),
  web216: (() => { const o = []; for (let r = 0; r < 6; r++) for (let g = 0; g < 6; g++) for (let b = 0; b < 6; b++) o.push(rgbToHex(r * 51, g * 51, b * 51)); return o; })(),
  rainbow: Array.from({ length: 24 }, (_, i) => { const [r, g, b] = hsvToRgb(i * 15, 0.85, 0.95); return rgbToHex(r, g, b); }),
};
// palettes from lospec.com (palette list) – computer systems, consoles and artist palettes
const L = (s) => s.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
Object.assign(PALETTES, {
  vic20: L('#000000, #ffffff, #a8734a, #e9b287, #772d26, #b66862, #85d4dc, #c5ffff, #a85fb4, #e99df5, #559e4a, #92df87, #42348b, #7e70ca, #bdcc71, #ffffb0'),
  cpc: L('#040404, #808080, #ffffff, #800000, #ff0000, #ff8080, #ff7f00, #ffff80, #ffff00, #808000, #008000, #01ff00, #80ff00, #80ff80, #01ff80, #008080, #01ffff, #80ffff, #0080ff, #0000ff, #00007f, #7f00ff, #8080ff, #ff80ff, #ff00ff, #ff0080, #800080'),
  zx: L('#000000, #0000d8, #0000ff, #d80000, #ff0000, #d800d8, #ff00ff, #00d800, #00ff00, #00d8d8, #00ffff, #d8d800, #ffff00, #d8d8d8, #ffffff'),
  msx: L('#000000, #cacaca, #ffffff, #b75e51, #d96459, #fe877c, #cac15e, #ddce85, #3ca042, #40b64a, #73ce7c, #5955df, #7e75f0, #64daee, #b565b3'),
  appleii: L('#000000, #515c16, #843d52, #ea7d27, #514888, #e85def, #f5b7c9, #006752, #00c82c, #919191, #c9d199, #00a6f0, #98dbc9, #c8c1f7, #ffffff'),
  nes: L('#000000, #fcfcfc, #f8f8f8, #bcbcbc, #7c7c7c, #a4e4fc, #3cbcfc, #0078f8, #0000fc, #b8b8f8, #6888fc, #0058f8, #0000bc, #d8b8f8, #9878f8, #6844fc, #4428bc, #f8b8f8, #f878f8, #d800cc, #940084, #f8a4c0, #f85898, #e40058, #a80020, #f0d0b0, #f87858, #f83800, #a81000, #fce0a8, #fca044, #e45c10, #881400, #f8d878, #f8b800, #ac7c00, #503000, #d8f878, #b8f818, #00b800, #007800, #b8f8b8, #58d854, #00a800, #006800, #b8f8d8, #58f898, #00a844, #005800, #00fcfc, #00e8d8, #008888, #004058, #f8d8f8, #787878'),
  gbbgb: L('#081820, #346856, #88c070, #e0f8d0'),
  cga: L('#000000, #555555, #aaaaaa, #ffffff, #0000aa, #5555ff, #00aa00, #55ff55, #00aaaa, #55ffff, #aa0000, #ff5555, #aa00aa, #ff55ff, #aa5500, #ffff55'),
  thomson: L('#000000, #bbbbbb, #ff0000, #dd7777, #eebb00, #ffff00, #dddd77, #00ff00, #77dd77, #00ffff, #bbffff, #ffffff, #ff00ff, #dd77ee, #0000ff, #7777dd'),
  macii: L('#ffffff, #ffff00, #ff6500, #dc0000, #ff0097, #360097, #0000ca, #0097ff, #00a800, #006500, #653600, #976536, #b9b9b9, #868686, #454545, #000000'),
  win16: L('#000000, #7e7e7e, #bebebe, #ffffff, #7e0000, #fe0000, #047e00, #06ff04, #7e7e00, #ffff04, #00007e, #0000ff, #7e007e, #fe00ff, #047e7e, #06ffff'),
  intellivision: L('#0c0005, #a7a8a8, #fffcff, #ff3e00, #ffa600, #faea27, #00780f, #00a720, #6ccd30, #002dff, #5acbff, #bd95ff, #c81a7d, #ff3276, #3c5800, #c9d464'),
  atari8: L('#000000,#111111,#222222,#333333,#444444,#555555,#666666,#777777,#888888,#999999,#aaaaaa,#bbbbbb,#cccccc,#dddddd,#eeeeee,#ffffff,#190700,#2a1800,#3b2900,#4c3a00,#5d4b00,#6e5c00,#7f6d00,#907e09,#a18f1a,#b3a02b,#c3b13c,#d4c24d,#e5d35e,#f7e46f,#fff582,#ffff96,#310000,#3f0000,#531700,#642800,#753900,#864a00,#975b0a,#a86c1b,#b97d2c,#ca8e3d,#db9f4e,#ecb05f,#fdc170,#ffd285,#ffe39c,#fff4b2,#420404,#4f0000,#600800,#711900,#822a0d,#933b1e,#a44c2f,#b55d40,#c66e51,#d77f62,#e89073,#f9a183,#ffb298,#ffc3ae,#ffd4c4,#ffe5da,#410103,#50000f,#61001b,#720f2b,#83203c,#94314d,#a5425e,#b6536f,#c76480,#d87591,#e986a2,#fa97b3,#ffa8c8,#ffb9de,#ffcaef,#fbdcf6,#330035,#440041,#55004c,#660c5c,#771d6d,#882e7e,#993f8f,#aa50a0,#bb61b1,#cc72c2,#dd83d3,#ee94e4,#ffa5e4,#ffb6e9,#ffc7ee,#ffd8f3,#1d005c,#2e0068,#400074,#511084,#622195,#7332a6,#8443b7,#9554c8,#a665d9,#b776ea,#c887eb,#d998eb,#e9a9ec,#fbbaeb,#ffcbef,#ffdff9,#020071,#13007d,#240b8c,#351c9d,#462dae,#573ebf,#684fd0,#7960e1,#8a71f2,#9b82f7,#ac93f7,#bda4f7,#ceb5f7,#dfc6f7,#f0d7f7,#ffe8f8,#000068,#000a7c,#081b90,#192ca1,#2a3db2,#3b4ec3,#4c5fd4,#5d70e5,#6e81f6,#7f92ff,#90a3ff,#a1b4ff,#b2c5ff,#c3d6ff,#d4e7ff,#e5f8ff,#000a4d,#001b63,#002c79,#023d8f,#134ea0,#245fb1,#3570c2,#4681d3,#5792e4,#68a3f5,#79b4ff,#8ac5ff,#9bd6ff,#ace7ff,#bdf8ff,#ceffff,#001a26,#002b3c,#003c52,#004d68,#065e7c,#176f8d,#28809e,#3991af,#4aa2c0,#5bb3d1,#6cc4e2,#7dd5f3,#8ee6ff,#9ff7ff,#b0ffff,#c1ffff,#01250a,#023610,#004622,#005738,#05684d,#16795e,#278a6f,#389b80,#49ac91,#5abda2,#6bceb3,#7cdfc4,#8df0d5,#9effe5,#affff1,#c0fffd,#04260d,#043811,#054713,#005a1b,#106b1b,#217c2c,#328d3d,#439e4e,#54af5f,#65c070,#76d181,#87e292,#98f3a3,#a9ffb3,#baffbf,#cbffcb,#00230a,#003510,#044613,#155613,#266713,#377813,#488914,#599a25,#6aab36,#7bbc47,#8ccd58,#9dde69,#aeef7a,#bfff8b,#d0ff97,#e1ffa3,#001707,#0e2808,#1f3908,#304a08,#415b08,#526c08,#637d08,#748e0d,#859f1e,#96b02f,#a7c140,#b8d251,#c9e362,#daf473,#ebff82,#fcff8e,#1b0701,#2c1801,#3c2900,#4d3b00,#5f4c00,#705e00,#816f00,#938009,#a4921a,#b2a02b,#c7b43d,#d8c64e,#ead760,#f6e46f,#fffa84,#ffff99'),
  slso8: L('#0d2b45, #203c56, #544e68, #8d697a, #d08159, #ffaa5e, #ffd4a3, #ffecd6'),
  nyx8: L('#08141e, #0f2a3f, #20394f, #f6d6bd, #c3a38a, #997577, #816271, #4e495f'),
  ammo8: L('#040c06, #112318, #1e3a29, #305d42, #4d8061, #89a257, #bedc7f, #eeffcc'),
  rustgold8: L('#f6cd26, #ac6b26, #563226, #331c17, #bb7f57, #725956, #393939, #202020'),
  funky8: L('#2b0f54, #ab1f65, #ff4f69, #fff7f8, #ff8142, #ffda45, #3368dc, #49e7ec'),
  endesga16: L('#e4a672, #b86f50, #743f39, #3f2832, #9e2835, #e53b44, #fb922b, #ffe762, #63c64d, #327345, #193d3f, #4f6781, #afbfd2, #ffffff, #2ce8f4, #0484d1'),
  aap16: L('#070708, #332222, #774433, #cc8855, #993311, #dd7711, #ffdd55, #ffff33, #55aa44, #115522, #44eebb, #3388dd, #5544aa, #555577, #aabbbb, #ffffff'),
  na16: L('#8c8fae, #584563, #3e2137, #9a6348, #d79b7d, #f5edba, #c0c741, #647d34, #e4943a, #9d303b, #d26471, #70377f, #7ec4c1, #34859d, #17434b, #1f0e1c'),
  db16: L('#140c1c, #442434, #30346d, #4e4a4e, #854c30, #346524, #d04648, #757161, #597dce, #d27d2c, #8595a1, #6daa2c, #d2aa99, #6dc2ca, #dad45e, #deeed6'),
  steamlords: L('#213b25, #3a604a, #4f7754, #a19f7c, #77744f, #775c4f, #603b3a, #3b2137, #170e19, #2f213b, #433a60, #4f5277, #65738c, #7c94a1, #a0b9ba, #c0d1cc'),
  arq16: L('#ffffff, #ffd19d, #aeb5bd, #4d80c9, #e93841, #100820, #511e43, #054494, #f1892d, #823e2c, #ffa9a9, #5ae150, #ffe947, #7d3ebf, #eb6c82, #1e8a4c'),
  endesga32: L('#be4a2f, #d77643, #ead4aa, #e4a672, #b86f50, #733e39, #3e2731, #a22633, #e43b44, #f77622, #feae34, #fee761, #63c74d, #3e8948, #265c42, #193c3e, #124e89, #0099db, #2ce8f5, #ffffff, #c0cbdc, #8b9bb4, #5a6988, #3a4466, #262b44, #181425, #ff0044, #68386c, #b55088, #f6757a, #e8b796, #c28569'),
  resurrect32: L('#ffffff, #fb6b1d, #e83b3b, #831c5d, #c32454, #f04f78, #f68181, #fca790, #e3c896, #ab947a, #966c6c, #625565, #3e3546, #0b5e65, #0b8a8f, #1ebc73, #91db69, #fbff86, #fbb954, #cd683d, #9e4539, #7a3045, #6b3e75, #905ea9, #a884f3, #eaaded, #8fd3ff, #4d9be6, #4d65b4, #484a77, #30e1b9, #8ff8e2'),
  db32: L('#000000, #222034, #45283c, #663931, #8f563b, #df7126, #d9a066, #eec39a, #fbf236, #99e550, #6abe30, #37946e, #4b692f, #524b24, #323c39, #3f3f74, #306082, #5b6ee1, #639bff, #5fcde4, #cbdbfc, #ffffff, #9badb7, #847e87, #696a6a, #595652, #76428a, #ac3232, #d95763, #d77bba, #8f974a, #8a6f30'),
  pear36: L('#5e315b,#8c3f5d,#ba6156,#f2a65e,#ffe478,#cfff70,#8fde5d,#3ca370,#3d6e70,#323e4f,#322947,#473b78,#4b5bab,#4da6ff,#66ffe3,#ffffeb,#c2c2d1,#7e7e8f,#606070,#43434f,#272736,#3e2347,#57294b,#964253,#e36956,#ffb570,#ff9166,#eb564b,#b0305c,#73275c,#422445,#5a265e,#80366b,#bd4882,#ff6b97,#ffb5b5'),
  aap64: L('#060608, #141013, #3b1725, #73172d, #b4202a, #df3e23, #fa6a0a, #f9a31b, #ffd541, #fffc40, #d6f264, #9cdb43, #59c135, #14a02e, #1a7a3e, #24523b, #122020, #143464, #285cc4, #249fde, #20d6c7, #a6fcdb, #ffffff, #fef3c0, #fad6b8, #f5a097, #e86a73, #bc4a9b, #793a80, #403353, #242234, #221c1a, #322b28, #71413b, #bb7547, #dba463, #f4d29c, #dae0ea, #b3b9d1, #8b93af, #6d758d, #4a5462, #333941, #422433, #5b3138, #8e5252, #ba756a, #e9b5a3, #e3e6ff, #b9bffb, #849be4, #588dbe, #477d85, #23674e, #328464, #5daf8d, #92dcba, #cdf7e2, #e4d2aa, #c7b08b, #a08662, #796755, #5a4e44, #423934'),
  endesga64: L('#ff0040, #131313, #1b1b1b, #272727, #3d3d3d, #5d5d5d, #858585, #b4b4b4, #ffffff, #c7cfdd, #92a1b9, #657392, #424c6e, #2a2f4e, #1a1932, #0e071b, #1c121c, #391f21, #5d2c28, #8a4836, #bf6f4a, #e69c69, #f6ca9f, #f9e6cf, #edab50, #e07438, #c64524, #8e251d, #ff5000, #ed7614, #ffa214, #ffc825, #ffeb57, #d3fc7e, #99e65f, #5ac54f, #33984b, #1e6f50, #134c4c, #0c2e44, #00396d, #0069aa, #0098dc, #00cdf9, #0cf1ff, #94fdff, #fdd2ed, #f389f5, #db3ffd, #7a09fa, #3003d9, #0c0293, #03193f, #3b1443, #622461, #93388f, #ca52c9, #c85086, #f68187, #f5555d, #ea323c, #c42430, #891e2b, #571c27'),
  resurrect64: L('#2e222f, #3e3546, #625565, #966c6c, #ab947a, #694f62, #7f708a, #9babb2, #c7dcd0, #ffffff, #6e2727, #b33831, #ea4f36, #f57d4a, #ae2334, #e83b3b, #fb6b1d, #f79617, #f9c22b, #7a3045, #9e4539, #cd683d, #e6904e, #fbb954, #4c3e24, #676633, #a2a947, #d5e04b, #fbff86, #165a4c, #239063, #1ebc73, #91db69, #cddf6c, #313638, #374e4a, #547e64, #92a984, #b2ba90, #0b5e65, #0b8a8f, #0eaf9b, #30e1b9, #8ff8e2, #323353, #484a77, #4d65b4, #4d9be6, #8fd3ff, #45293f, #6b3e75, #905ea9, #a884f3, #eaaded, #753c54, #a24b6f, #cf657f, #ed8099, #831c5d, #c32454, #f04f78, #f68181, #fca790, #fdcbb0'),
});

const NAMES = {
  slaxx: 'SlaxxPAINT', c64: 'Commodore 64', vic20: 'Commodore VIC-20', cpc: 'Amstrad CPC', zx: 'ZX Spectrum', msx: 'MSX', appleii: 'Apple II',
  atari8: 'Atari 8-Bit (GTIA)', cga: 'IBM CGA / EGA', cga4: 'IBM CGA Modus 4', thomson: 'Thomson MO5', macii: 'Macintosh II', win16: 'Microsoft Windows 16',
  nes: 'Nintendo NES', gameboy: 'Game Boy (DMG grün)', gbbgb: 'Game Boy (BGB)', intellivision: 'Intellivision', pico8: 'PICO-8', sweetie16: 'Sweetie 16 (TIC-80)',
  slso8: 'SLSO8', nyx8: 'Nyx8', ammo8: 'Ammo-8', rustgold8: 'Rust Gold 8', funky8: 'FunkyFuture 8',
  endesga16: 'Endesga 16', aap16: 'AAP-16', na16: 'NA16', db16: 'DawnBringer 16', steamlords: 'Steam Lords', arq16: 'ARQ16',
  endesga32: 'Endesga 32', resurrect32: 'Resurrect 32', db32: 'DawnBringer 32', pear36: 'Pear36',
  aap64: 'AAP-64', endesga64: 'Endesga 64', resurrect64: 'Resurrect 64',
  gray16: 'Graustufen / Grayscale', web216: 'Web 216', rainbow: 'Regenbogen / Rainbow',
};
export const PALETTE_NAMES = Object.fromEntries(Object.entries(NAMES).map(([k, n]) => [k, `${n} (${PALETTES[k].length})`]));
export const PALETTE_GROUPS = [
  ['pg.retro', ['c64', 'vic20', 'cpc', 'zx', 'msx', 'appleii', 'atari8', 'cga', 'cga4', 'thomson', 'macii', 'win16']],
  ['pg.console', ['nes', 'gameboy', 'gbbgb', 'intellivision', 'pico8', 'sweetie16']],
  ['pg.c8', ['slso8', 'nyx8', 'ammo8', 'rustgold8', 'funky8']],
  ['pg.c16', ['endesga16', 'aap16', 'na16', 'db16', 'steamlords', 'arq16']],
  ['pg.c32', ['endesga32', 'resurrect32', 'db32', 'pear36']],
  ['pg.c64', ['aap64', 'endesga64', 'resurrect64']],
  ['pg.other', ['slaxx', 'gray16', 'web216', 'rainbow']],
];

/** small image showing all colors of a palette */
export function paletteSwatchCanvas(colors, width = 256, maxRows = 8) {
  const n = Math.max(1, colors.length);
  const cols = Math.min(n, n > 64 ? 32 : 16);
  const rows = Math.min(maxRows * 4, Math.ceil(n / cols));
  const cell = Math.floor(width / cols);
  const c = document.createElement('canvas');
  c.width = cell * cols; c.height = Math.max(cell, Math.min(cell, 18) * rows);
  const ch = c.height / rows;
  const x = c.getContext('2d');
  colors.forEach((col, i) => { x.fillStyle = col; x.fillRect((i % cols) * cell, Math.floor(i / cols) * ch, cell, Math.ceil(ch)); });
  return c;
}

// ---------------------------------------------------------------- files
export function parsePalette(text, ext) {
  const out = [];
  if (ext === 'gpl') {
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*(\d+)\s+(\d+)\s+(\d+)/.exec(line);
      if (m) out.push(rgbToHex(+m[1], +m[2], +m[3]));
    }
  } else if (ext === 'pal' && text.startsWith('JASC-PAL')) {
    const lines = text.split(/\r?\n/).slice(3);
    for (const l of lines) { const m = /^(\d+)\s+(\d+)\s+(\d+)/.exec(l.trim()); if (m) out.push(rgbToHex(+m[1], +m[2], +m[3])); }
  } else {
    for (const m of text.matchAll(/#?\b([0-9a-fA-F]{6})\b/g)) out.push('#' + m[1].toLowerCase());
  }
  return out;
}
export function paletteToGpl(name, colors) {
  return `GIMP Palette\nName: ${name}\nColumns: 8\n#\n` + colors.map((c) => { const [r, g, b] = hexToRgb(c); return `${String(r).padStart(3)} ${String(g).padStart(3)} ${String(b).padStart(3)}\t${c}`; }).join('\n') + '\n';
}
export function paletteToHex(colors) { return colors.map((c) => c.replace('#', '')).join('\n') + '\n'; }
export function paletteToJasc(colors) { return `JASC-PAL\n0100\n${colors.length}\n` + colors.map((c) => hexToRgb(c).join(' ')).join('\n') + '\n'; }

// ---------------------------------------------------------------- quantization
/** median cut: returns array of hex colors */
export function medianCut(img, n) {
  const d = img.data;
  const px = [];
  const step = Math.max(1, Math.floor(d.length / 4 / 200000));
  for (let i = 0; i < d.length; i += 4 * step) if (d[i + 3] > 127) px.push([d[i], d[i + 1], d[i + 2]]);
  if (!px.length) return ['#000000'];
  let boxes = [px];
  while (boxes.length < n) {
    let bi = -1, bestRange = -1, bestCh = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let c = 0; c < 3; c++) {
        let mn = 255, mx = 0; for (const p of b) { if (p[c] < mn) mn = p[c]; if (p[c] > mx) mx = p[c]; }
        const r = (mx - mn) * Math.sqrt(b.length);
        if (r > bestRange) { bestRange = r; bi = i; bestCh = c; }
      }
    });
    if (bi < 0) break;
    const b = boxes[bi].sort((p, q) => p[bestCh] - q[bestCh]);
    const mid = b.length >> 1;
    boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
  }
  return boxes.map((b) => { let r = 0, g = 0, bl = 0; for (const p of b) { r += p[0]; g += p[1]; bl += p[2]; } return rgbToHex(r / b.length, g / b.length, bl / b.length); });
}

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const BAYER8 = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];

/** reduce image to palette (array of hex). dither: none|fs|bayer4|bayer8. alpha: keep|binary */
export function reduceToPalette(img, palette, dither = 'none', strength = 1, alphaMode = 'binary') {
  const pal = palette.map(hexToRgb);
  const cache = new Map();
  const nearest = (r, g, b) => {
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    let best = 0, bd = Infinity;
    for (let i = 0; i < pal.length; i++) {
      const p = pal[i];
      const rm = (r + p[0]) / 2;
      const dr = r - p[0], dg = g - p[1], db = b - p[2];
      const dd = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db;
      if (dd < bd) { bd = dd; best = i; }
    }
    cache.set(key, best);
    return best;
  };
  const { width: w, height: h, data: d } = img;
  if (dither === 'fs') {
    const buf = new Float32Array(w * h * 3);
    for (let i = 0; i < w * h; i++) { buf[i * 3] = d[i * 4]; buf[i * 3 + 1] = d[i * 4 + 1]; buf[i * 3 + 2] = d[i * 4 + 2]; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i * 4 + 3] < 128 && alphaMode === 'binary') continue;
      const r = clamp(buf[i * 3], 0, 255), g = clamp(buf[i * 3 + 1], 0, 255), b = clamp(buf[i * 3 + 2], 0, 255);
      const p = pal[nearest(r | 0, g | 0, b | 0)];
      const er = (r - p[0]) * strength, eg = (g - p[1]) * strength, eb = (b - p[2]) * strength;
      d[i * 4] = p[0]; d[i * 4 + 1] = p[1]; d[i * 4 + 2] = p[2];
      const spread = (xx, yy, f) => { if (xx < 0 || xx >= w || yy >= h) return; const j = (yy * w + xx) * 3; buf[j] += er * f; buf[j + 1] += eg * f; buf[j + 2] += eb * f; };
      spread(x + 1, y, 7 / 16); spread(x - 1, y + 1, 3 / 16); spread(x, y + 1, 5 / 16); spread(x + 1, y + 1, 1 / 16);
    }
  } else {
    const mat = dither === 'bayer4' ? BAYER4 : dither === 'bayer8' ? BAYER8 : null;
    const size = dither === 'bayer4' ? 4 : 8, levels = size * size;
    const spread = 64 * strength;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 128 && alphaMode === 'binary') continue;
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (mat) { const t = (mat[(y % size) * size + (x % size)] / levels - 0.5) * spread; r = clamp(r + t, 0, 255); g = clamp(g + t, 0, 255); b = clamp(b + t, 0, 255); }
      const p = pal[nearest(r | 0, g | 0, b | 0)];
      d[i] = p[0]; d[i + 1] = p[1]; d[i + 2] = p[2];
    }
  }
  if (alphaMode === 'binary') for (let i = 3; i < d.length; i += 4) d[i] = d[i] >= 128 ? 255 : 0;
  return img;
}

/** collect distinct colors of an image (max limit) */
export function uniqueColors(img, limit = 256) {
  const set = new Set();
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    set.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    if (set.size > limit) return null;
  }
  return [...set].map((n) => '#' + n.toString(16).padStart(6, '0'));
}
