// Rendert das Gelände blockweise: Texturen, Oberflächenschicht (Gras, Schnee ...), Kantenlicht, Kleckse.
import { CHUNK, M } from '../terrain/terrain.js';
import { Noise, RNG, clamp } from '../engine/util.js';

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
export const DEFCOL = { 1: ['#7d5a3b', '#644529', '#7da33f'], 2: ['#8b8478', '#6e675c', '#aba497'], 3: ['#dba659', '#bd8640', '#f3cf83'], 4: ['#7e8ba6', '#5d6985', '#c4d5ee'], 5: ['#9a6a40', '#774b2a', '#c08d58'], 6: ['#a9d5ec', '#7eb4d6', '#f6fdff'], 7: ['#b9764f', '#965a3a', '#ff9fc8'], 8: ['#a35e4c', '#81463a', '#c98468'], 9: ['#d8a566', '#a8713a', '#f0c78c'], 10: ['#40333c', '#2b2129', '#ff7a3a'], 11: ['#e4574f', '#bd3f3b', '#ffd257'] };
const STAIN = [null, '#ff8a2a', '#ff5d8f', '#ffd257', '#4cc9c0', '#8f7cf0', '#ff9fd0', '#6fdc6f', '#4c9be8', '#e8413c', '#fff', '#fff', '#fff', '#2a2230', '#8fd63a', '#d8f3ff'].map((c) => c && hex(c));
const CAP = { [M.SOIL]: 7, [M.SAND]: 5, [M.ICE]: 8, [M.CANDY]: 8, [M.BASALT]: 0, [M.ROCK]: 0 };
const T = 512, PAD = 14, S = CHUNK + PAD * 2;

function texture(m, cols, seed) { // 512x512 Texel, kachelbar genug durch Rauschen + Muster
  const n = new Noise(seed + m * 17), r = new RNG(seed + m), a = hex(cols[0]), b = hex(cols[1]), d = new Uint8ClampedArray(T * T * 3), spots = Array.from({ length: 96 }, () => [r.range(0, T), r.range(0, T), r.range(3, 10), r.range(-0.7, 0.9)]);
  const wrap = (x, y, s, o) => { const u = Math.max(0, (x / T - 0.85) / 0.15), v = Math.max(0, (y / T - 0.85) / 0.15), k = s; let r = n.fbm(x / k, y / k, o) * (1 - u) * (1 - v); if (u) r += n.fbm((x - T) / k, y / k, o) * u * (1 - v); if (v) r += n.fbm(x / k, (y - T) / k, o) * (1 - u) * v; if (u && v) r += n.fbm((x - T) / k, (y - T) / k, o) * u * v; return r; };
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    let k = 0.35 + wrap(x, y, 38, 4) * 0.9, l = 0;
    if (m === M.BRICK) { const row = (y / 32) | 0, ox = (x + (row & 1) * 32) % 64, oy = y % 32; if (ox < 4 || oy < 4) { k = 1.25; l = -14; } else { k += ((row * 7 + (((x + (row & 1) * 32) / 64) | 0) * 13) % 5) * 0.11 - 0.2; if (oy < 8 || ox < 8) l = 16; if (oy > 28 || ox > 60) l = -12; } }
    else if (m === M.METAL) { const ox = x % 128, oy = y % 64; k = 0.3 + n.n2(x / 90, y / 3) * 0.22; if (ox < 3 || oy < 3) { k = 1.2; l = -12; } else if (ox < 6 || oy < 6) l = 22; if (Math.hypot((ox % 116) - 12, (oy % 52) - 12) < 4) l += 30; }
    else if (m === M.WOOD || m === M.PLANK) { const u = Math.max(0, (x / T - 0.7) / 0.3), yy = y / 5 + Math.sin((x / T) * 12.566) * 0.6; k = 0.35 + (n.fbm(x / 70, yy, 3) * (1 - u) + (u && n.fbm((x - T) / 70, yy, 3) * u)) * 1.1; if (y % (T / 12) < 3) { k = 1.3; l = -16; } }
    else if (m === M.ICE) { const c = Math.abs(wrap(x, y, 46, 3)); l = c < 0.02 ? 44 : 0; k = 0.3 + wrap(x, y, 70, 2) * 0.7; }
    else if (m === M.PLASTIC) { const ox = x % 64, oy = y % 64; k = 0.15; if (ox < 3 || oy < 3) { k = 0.95; } const q = Math.hypot(ox - 32, oy - 32); if (q < 17) { k = 0.02; l = q > 13 ? (ox + oy < 62 ? 30 : -22) : 8; } }
    else if (m === M.CANDY) { const q = (x + y * 0.6 + wrap(x, y, 60, 2) * 46) % 64; k = q < 9 ? 1.05 : 0.3 + wrap(x, y, 50, 2) * 0.4; }
    else {
      if (m === M.SAND) k = 0.35 + Math.sin(y / 9 + wrap(x, y, 50, 2) * 7) * 0.18 + wrap(x, y, 14, 2) * 0.4;
      for (const s of spots) { let dx = Math.abs(x - s[0]), dy = Math.abs(y - s[1]); dx = Math.min(dx, T - dx); dy = Math.min(dy, T - dy); const q = Math.hypot(dx, dy * 1.4); if (q < s[2]) { l = (m === M.ROCK ? 16 : 26) * s[3] * (x - s[0] + y - s[1] < 0 ? 1.2 : 0.5); if (q > s[2] - 1.6) l = -20; } }
      if (m === M.ROCK || m === M.BASALT) { const c = Math.abs(wrap(x, y, 42, 3)); if (c < 0.022) { l = -24; if (m === M.BASALT) l = 999; } }
    }
    const i = (y * T + x) * 3; k = clamp(k, 0, 1.3);
    if (l === 999) { d[i] = 255; d[i + 1] = 118; d[i + 2] = 48; } else for (let c = 0; c < 3; c++) d[i + c] = a[c] + (b[c] - a[c]) * k + l + ((x * 13 + y * 7) % 5) - 2;
  }
  return d;
}

export class TerrainArt {
  constructor(terrain, world, Q = 2, seed = 1) {
    this.t = terrain; this.Q = Q; this.cv = new Array(terrain.cw * terrain.ch).fill(null); this.tex = {}; this.cap = {}; this.world = world; this.n = new Noise(seed);
    this.cols = { ...DEFCOL, ...Object.fromEntries(Object.entries(world.col || {}).map(([k, v]) => [k, v])) }; this.seed = seed;
    this.dist = new Float32Array(S * S); this.up = new Uint8Array(S * S); this.bl = new Float32Array(S * S); this.mt = new Uint8Array(S * S); this.st = new Uint8Array(S * S);
    terrain.markAll();
  }
  texOf(m) { return (this.tex[m] ||= texture(m, this.cols[m] || DEFCOL[1], this.seed)); }
  /** Aktualisiert höchstens `max` veränderte Blöcke, sichtbare zuerst. */
  update(max, view) {
    const d = this.t.dirty; if (!d.size) return 0; let n = 0;
    const vis = (i) => { const x = (i % this.t.cw) * CHUNK, y = ((i / this.t.cw) | 0) * CHUNK; return !view || (x < view.x1 && x + CHUNK > view.x0 && y < view.y1 && y + CHUNK > view.y0); };
    for (const i of d) { if (!vis(i)) continue; d.delete(i); this.render(i); if (++n >= max) return n; }
    if (n < max) for (const i of d) { d.delete(i); this.render(i); if (++n >= Math.min(max, 2) || !view) if (view) break; }
    return n;
  }
  render(ci) {
    const t = this.t, X0 = (ci % t.cw) * CHUNK - PAD, Y0 = ((ci / t.cw) | 0) * CHUNK - PAD, { dist, up, bl, mt, st, Q } = this; let any = false;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const x = X0 + i, y = Y0 + j, k = j * S + i, inn = x >= 0 && x < t.w && y >= 0; let m = 0; if (inn && y < t.h) { m = t.mat[y * t.w + x]; st[k] = t.stain[y * t.w + x]; } else { st[k] = 0; if (y >= t.h && x >= 0 && x < t.w) m = t.mat[(t.h - 1) * t.w + x]; } mt[k] = m; if (m && i >= PAD - 1 && i <= S - PAD && j >= PAD - 1 && j <= S - PAD) any = true; dist[k] = m ? PAD : 0; }
    let cv = this.cv[ci]; if (!any) { this.cv[ci] = null; return; }
    // Abstand zur Luft (Chamfer) und senkrechte Tiefe
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = j * S + i; if (!mt[k]) { up[k] = 0; continue; } let v = dist[k]; if (i) v = Math.min(v, dist[k - 1] + 1); if (j) { v = Math.min(v, dist[k - S] + 1); if (i) v = Math.min(v, dist[k - S - 1] + 1.41); if (i < S - 1) v = Math.min(v, dist[k - S + 1] + 1.41); } dist[k] = v; up[k] = j ? Math.min(30, up[k - S] + 1) : 30; }
    for (let j = S - 1; j >= 0; j--) for (let i = S - 1; i >= 0; i--) { const k = j * S + i; if (!mt[k]) continue; let v = dist[k]; if (i < S - 1) v = Math.min(v, dist[k + 1] + 1); if (j < S - 1) { v = Math.min(v, dist[k + S] + 1); if (i < S - 1) v = Math.min(v, dist[k + S + 1] + 1.41); if (i) v = Math.min(v, dist[k + S - 1] + 1.41); } dist[k] = v; }
    for (let j = 1; j < S - 1; j++) for (let i = 1; i < S - 1; i++) { const k = j * S + i; let s = 0; for (let v = -S; v <= S; v += S) s += (mt[k + v - 1] ? 1 : 0) + (mt[k + v] ? 2 : 0) + (mt[k + v + 1] ? 1 : 0) * 1; bl[k] = s / 12; }
    const N = CHUNK * Q; if (!cv) { cv = document.createElement('canvas'); cv.width = cv.height = N; this.cv[ci] = cv; }
    const c = cv.getContext('2d'), img = c.createImageData(N, N), D = img.data, cols = this.cols;
    for (let py = 0; py < N; py++) {
      const wy = (py + 0.5) / Q - 0.5 + PAD, j = wy | 0, fy = wy - j;
      for (let px = 0; px < N; px++) {
        const wx = (px + 0.5) / Q - 0.5 + PAD, i = wx | 0, fx = wx - i, k = j * S + i, w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
        const al = (bl[k] * w0 + bl[k + 1] * w1 + bl[k + S] * w2 + bl[k + S + 1] * w3 - 0.5) * 3 * Q + 0.5; if (al <= 0) continue;
        const kn = (fy > 0.5 ? k + S : k) + (fx > 0.5 ? 1 : 0); let q = kn, m = mt[q]; if (!m) { for (const o of [S, -S, 1, -1, S + 1, S - 1, -S + 1, -S - 1]) if (mt[kn + o]) { q = kn + o; m = mt[q]; break; } if (!m) continue; }
        const tex = this.texOf(m), tx = ((X0 + wx) * 2) & 511, ty = ((Y0 + wy) * 2) & 511, ti = (ty * T + tx) * 3; let r = tex[ti], g = tex[ti + 1], b = tex[ti + 2];
        const d = dist[k] * w0 + dist[k + 1] * w1 + dist[k + S] * w2 + dist[k + S + 1] * w3;
        // Kantenrelief: Licht von oben links
        const lx = dist[k + 1] - dist[k], ly = dist[k + S] - dist[k]; let li = d < 11 ? (lx * 0.35 + ly * 0.65) * (1 - d / 11) * 46 : 0; li -= Math.min(d, 14) * 1.5 - 8;
        const cp = CAP[m]; if (cp) { const u = up[q] + (fy > 0.5 ? 0 : 0.4), th = cp + this.n.n2((X0 + wx) / 5, 3) * 3.6 + this.n.n2((X0 + wx) / 1.7, 9) * 1.4; if (u < th && up[q] < 29) { const cc = (this.capc ||= {})[m] || (this.capc[m] = hex((cols[m] || DEFCOL[m])[2])), sh = u < 2.4 ? 26 : u > th - 1.6 ? -30 : ((X0 + wx) * 3 + this.n.n2((X0 + wx) / 2, wy / 3) * 6) % 7 < 2 ? -9 : 0; r = cc[0] + sh; g = cc[1] + sh; b = cc[2] + sh; li *= 0.4; } }
        else if (up[q] < 4) li += 26;
        const s = st[q]; if (s && d < 10) { const sc = STAIN[s], f = (s === 13 ? 0.6 : 0.82) * Math.min(1, (10 - d) / 3); r += (sc[0] - r) * f; g += (sc[1] - g) * f; b += (sc[2] - b) * f; if (s !== 13 && up[q] < 3) li += 30; }
        if (d < 2.1) { const f = d < 1.3 ? 0.8 : 0.8 * (2.1 - d) / 0.8; r += (43 - r) * f; g += (26 - g) * f; b += (51 - b) * f; li *= 1 - f; }
        const o = (py * N + px) * 4; D[o] = r + li; D[o + 1] = g + li; D[o + 2] = b + li; D[o + 3] = al >= 1 ? 255 : al * 255;
      }
    }
    c.putImageData(img, 0, 0);
  }
  draw(c, v) {
    const { cw, ch } = this.t, a = Math.max(0, Math.floor(v.x0 / CHUNK)), b = Math.min(cw - 1, Math.floor(v.x1 / CHUNK)), y1 = Math.min(ch - 1, Math.floor(v.y1 / CHUNK));
    for (let j = Math.max(0, Math.floor(v.y0 / CHUNK)); j <= y1; j++) for (let i = a; i <= b; i++) { const cv = this.cv[j * cw + i]; if (cv) c.drawImage(cv, i * CHUNK, j * CHUNK, CHUNK + 0.8, CHUNK + 0.8); }
  }
  clump(o, data) { const c = document.createElement('canvas'); c.width = o.w; c.height = o.h; const x = c.getContext('2d'), im = x.createImageData(o.w, o.h); for (let i = 0; i < data.length; i++) if (data[i]) { const t = this.texOf(data[i]), X = i % o.w, Y = (i / o.w) | 0, k = ((((o.y + Y) * 2) & 511) * T + (((o.x + X) * 2) & 511)) * 3, e = !data[i - 1] || !data[i + 1] || !data[i - o.w] || !data[i + o.w]; im.data[i * 4] = e ? 43 : t[k]; im.data[i * 4 + 1] = e ? 26 : t[k + 1]; im.data[i * 4 + 2] = e ? 51 : t[k + 2]; im.data[i * 4 + 3] = 255; } x.putImageData(im, 0, 0); return c; }
  matColor(m) { return (this.cols[m] || DEFCOL[1])[0]; }
}
