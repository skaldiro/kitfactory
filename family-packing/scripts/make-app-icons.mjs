// Renders the app icon, Android adaptive icon layers, splash image and
// favicon from Logo A (design/system/assets/Logos/kitmunk-tile.svg, decision 2).
// No dependencies: it reads the logo's rects, circles and its one stroked
// path, rasterizes them with 4x4 supersampling and writes PNGs with zlib.
//
// Run from family-packing/: node scripts/make-app-icons.mjs
// Rerun whenever the logo file changes; the outputs are committed.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const LOGO = 'design/system/assets/Logos/kitmunk-tile.svg';
const OUT = 'assets/images';
const SS = 4; // supersamples per axis

// ---------- read the logo ----------

const attrs = (tag) =>
  Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

function readLogo(svg) {
  const shapes = [];
  for (const m of svg.matchAll(/<(rect|circle|path)\b[^>]*\/>/g)) {
    const a = attrs(m[0]);
    const n = (k, d = 0) => (a[k] === undefined ? d : Number(a[k]));
    if (m[1] === 'rect') {
      shapes.push({ kind: 'rect', x: n('x'), y: n('y'), w: n('width'), h: n('height'), r: n('rx'), fill: a.fill });
    } else if (m[1] === 'circle') {
      shapes.push({ kind: 'circle', cx: n('cx'), cy: n('cy'), r: n('r'), fill: a.fill });
    } else {
      if (a.fill !== 'none' || a['stroke-linecap'] !== 'round') {
        throw new Error('Only round-capped stroked paths are supported; update make-app-icons.mjs');
      }
      shapes.push({ kind: 'stroke', pts: flattenPath(a.d), half: n('stroke-width') / 2, fill: a.stroke });
    }
  }
  const [tile, ...mark] = shapes;
  if (tile.kind !== 'rect' || tile.x !== 0 || tile.y !== 0) {
    throw new Error('Expected the logo to start with its tile rect');
  }
  return { tile, mark };
}

// Supports M, H, V, A in absolute and relative forms: all the logo uses.
function flattenPath(d) {
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g);
  const pts = [];
  let i = 0;
  let x = 0;
  let y = 0;
  let cmd = '';
  const num = () => Number(toks[i++]);
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case 'M': x = num() + (rel ? x : 0); y = num() + (rel ? y : 0); pts.push([x, y]); break;
      case 'H': x = num() + (rel ? x : 0); pts.push([x, y]); break;
      case 'V': y = num() + (rel ? y : 0); pts.push([x, y]); break;
      case 'A': {
        const rx = num(); const ry = num(); num(); const large = num(); const sweep = num();
        const ex = num() + (rel ? x : 0); const ey = num() + (rel ? y : 0);
        pts.push(...arcPoints(x, y, rx, ry, large, sweep, ex, ey));
        x = ex; y = ey;
        break;
      }
      default: throw new Error(`Path command ${cmd} is not supported`);
    }
  }
  return pts;
}

// Circular arcs only (rx = ry, no rotation), per the SVG arc endpoint rules.
function arcPoints(x1, y1, rx, ry, large, sweep, x2, y2) {
  if (rx !== ry) throw new Error('Elliptical arcs are not supported');
  const r = rx;
  const mx = (x1 + x2) / 2; const my = (y1 + y2) / 2;
  const dx = (x2 - x1) / 2; const dy = (y2 - y1) / 2;
  const half = Math.hypot(dx, dy);
  const h = Math.sqrt(Math.max(0, r * r - half * half));
  const s = large !== sweep ? 1 : -1;
  const cx = mx - (s * h * dy) / half; const cy = my + (s * h * dx) / half;
  const a1 = Math.atan2(y1 - cy, x1 - cx);
  let da = Math.atan2(y2 - cy, x2 - cx) - a1;
  if (sweep && da < 0) da += 2 * Math.PI;
  if (!sweep && da > 0) da -= 2 * Math.PI;
  const out = [];
  for (let k = 1; k <= 24; k++) {
    const a = a1 + (da * k) / 24;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

// ---------- coverage tests in logo units ----------

function inside(shape, u, v) {
  switch (shape.kind) {
    case 'rect': {
      const r = Math.min(shape.r, shape.w / 2, shape.h / 2);
      const qx = Math.abs(u - (shape.x + shape.w / 2)) - (shape.w / 2 - r);
      const qy = Math.abs(v - (shape.y + shape.h / 2)) - (shape.h / 2 - r);
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) <= r;
    }
    case 'circle':
      return Math.hypot(u - shape.cx, v - shape.cy) <= shape.r;
    case 'stroke': {
      const p = shape.pts;
      shape.box ??= p.reduce(
        (b, [x, y]) => [Math.min(b[0], x - shape.half), Math.min(b[1], y - shape.half), Math.max(b[2], x + shape.half), Math.max(b[3], y + shape.half)],
        [Infinity, Infinity, -Infinity, -Infinity],
      );
      if (u < shape.box[0] || v < shape.box[1] || u > shape.box[2] || v > shape.box[3]) return false;
      for (let k = 1; k < p.length; k++) {
        if (segDist(u, v, p[k - 1], p[k]) <= shape.half) return true;
      }
      return false;
    }
    default:
      return false;
  }
}

function segDist(u, v, [ax, ay], [bx, by]) {
  const vx = bx - ax; const vy = by - ay;
  const t = Math.max(0, Math.min(1, ((u - ax) * vx + (v - ay) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(u - (ax + t * vx), v - (ay + t * vy));
}

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

// layers: [{ shape, color: [r,g,b] | null (null erases) }], drawn in order.
// view: { x, y, size } in logo units. background: [r,g,b] or null (transparent).
function render(px, view, layers, background) {
  const out = Buffer.alloc(px * px * 4);
  const scale = view.size / px;
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let sj = 0; sj < SS; sj++) {
        for (let si = 0; si < SS; si++) {
          const u = view.x + (i + (si + 0.5) / SS) * scale;
          const v = view.y + (j + (sj + 0.5) / SS) * scale;
          let col = background;
          for (const layer of layers) if (inside(layer.shape, u, v)) col = layer.color;
          if (col) { r += col[0]; g += col[1]; b += col[2]; a += 1; }
        }
      }
      const o = (j * px + i) * 4;
      // Store colour un-premultiplied: average only the covered samples.
      out[o] = a ? Math.round(r / a) : 0;
      out[o + 1] = a ? Math.round(g / a) : 0;
      out[o + 2] = a ? Math.round(b / a) : 0;
      out[o + 3] = Math.round((255 * a) / (SS * SS));
    }
  }
  return out;
}

// ---------- PNG ----------

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
// opaque: write RGB (colour type 2), which iOS app icons require.
function png(px, rgba, opaque) {
  const bpp = opaque ? 3 : 4;
  const raw = Buffer.alloc(px * (px * bpp + 1));
  for (let j = 0; j < px; j++) {
    raw[j * (px * bpp + 1)] = 0;
    for (let i = 0; i < px; i++) {
      const s = (j * px + i) * 4; const d = j * (px * bpp + 1) + 1 + i * bpp;
      for (let k = 0; k < bpp; k++) raw[d + k] = rgba[s + k];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(px, 0); ihdr.writeUInt32BE(px, 4);
  ihdr[8] = 8; ihdr[9] = opaque ? 2 : 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- the assets ----------

const { tile, mark } = readLogo(readFileSync(LOGO, 'utf8'));
const flare = hex(tile.fill);
const isRib = (s) => s.kind === 'rect' && s.fill !== mark[0].fill;
const painted = mark.map((shape) => ({ shape, color: hex(shape.fill) }));

// The case's own bounds, for the layers that drop the tile.
const caseBox = (() => {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const add = (x, y, pad = 0) => {
    box.x0 = Math.min(box.x0, x - pad); box.y0 = Math.min(box.y0, y - pad);
    box.x1 = Math.max(box.x1, x + pad); box.y1 = Math.max(box.y1, y + pad);
  };
  for (const s of mark) {
    if (s.kind === 'rect') { add(s.x, s.y); add(s.x + s.w, s.y + s.h); }
    if (s.kind === 'circle') { add(s.cx, s.cy, s.r); }
    if (s.kind === 'stroke') for (const [x, y] of s.pts) add(x, y, s.half);
  }
  return box;
})();
const caseCx = (caseBox.x0 + caseBox.x1) / 2;
const caseCy = (caseBox.y0 + caseBox.y1) / 2;
const caseRadius = Math.hypot(caseBox.x1 - caseBox.x0, caseBox.y1 - caseBox.y0) / 2;

// Android adaptive icons: 108 dp layers, the launcher may mask anything outside
// the central 66 dp circle. Keep the case's corners 15% inside that circle, so
// round launcher masks don't crowd it (the case ends up about half the visible width).
const SAFE_RADIUS_DP = 33 * 0.85;
const adaptiveSize = (caseRadius * 108) / SAFE_RADIUS_DP;
const adaptiveView = { x: caseCx - adaptiveSize / 2, y: caseCy - adaptiveSize / 2, size: adaptiveSize };
const fullTile = { x: 0, y: 0, size: tile.w };

const assets = [
  // iOS (and the store): the tile's composition, full bleed and square; iOS rounds the corners.
  { file: 'icon.png', px: 1024, view: fullTile, layers: painted, background: flare, opaque: true },
  // Android adaptive layers. The background is a solid colour in app.config.ts (flare).
  { file: 'android-icon-foreground.png', px: 1024, view: adaptiveView, layers: painted, background: null },
  // Themed (monochrome) icon: the case as one shape, the ribs cut out so it still reads as the Case.
  {
    file: 'android-icon-monochrome.png', px: 1024, view: adaptiveView, background: null,
    layers: mark.map((shape) => ({ shape, color: isRib(shape) ? null : [255, 255, 255] })),
  },
  // Splash: the tile as drawn (rounded) on mist, set in app.config.ts.
  { file: 'splash-icon.png', px: 1024, view: fullTile, layers: [{ shape: tile, color: flare }, ...painted], background: null },
  { file: 'favicon.png', px: 48, view: fullTile, layers: [{ shape: tile, color: flare }, ...painted], background: null },
];

for (const a of assets) {
  const rgba = render(a.px, a.view, a.layers, a.background);
  writeFileSync(`${OUT}/${a.file}`, png(a.px, rgba, a.opaque));
  console.log(`${OUT}/${a.file} ${a.px}x${a.px}`);
}
