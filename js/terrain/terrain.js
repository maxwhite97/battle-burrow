// Maskenbasiertes, vollständig zerstörbares Gelände.
// mat[]   = Material je Weltpixel (0 = Luft)
// stain[] = Oberflächenzustand je Pixel (1..12 Farbkleckse, 14 Schleim, 15 Eis, 13 Ruß)
import { rleEncode, rleDecode } from '../engine/util.js';

export const CHUNK = 128;
export const M = { AIR: 0, SOIL: 1, ROCK: 2, SAND: 3, METAL: 4, WOOD: 5, ICE: 6, CANDY: 7, BRICK: 8, PLANK: 9, BASALT: 10, PLASTIC: 11 };
// hard: Kraterradius-Faktor (kleiner = widerstandsfähiger), fric: Bodenhaftung, bounce: Zusatz-Abprall
export const MATS = [
  { name: 'Luft', hard: 1, fric: 0, bounce: 0 },
  { name: 'Erde', hard: 1, fric: 1, bounce: 0 },
  { name: 'Fels', hard: 0.68, fric: 1, bounce: 0.05 },
  { name: 'Sand', hard: 1.18, fric: 1.2, bounce: -0.15 },
  { name: 'Metall', hard: 0.45, fric: 0.8, bounce: 0.12 },
  { name: 'Holz', hard: 0.9, fric: 1, bounce: 0.05 },
  { name: 'Eis', hard: 0.95, fric: 0.08, bounce: 0.05 },
  { name: 'Zuckerguss', hard: 1.1, fric: 1.4, bounce: 0 },
  { name: 'Mauerwerk', hard: 0.72, fric: 1, bounce: 0.05 },
  { name: 'Planke', hard: 0.85, fric: 1, bounce: 0.05 },
  { name: 'Basalt', hard: 0.6, fric: 1, bounce: 0 },
  { name: 'Kunststoff', hard: 0.88, fric: 0.9, bounce: 0.3 },
];
export const STAIN_SLIME = 14, STAIN_ICE = 15, STAIN_SOOT = 13;

export class Terrain {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.mat = new Uint8Array(w * h);
    this.stain = new Uint8Array(w * h);
    this.cw = Math.ceil(w / CHUNK); this.ch = Math.ceil(h / CHUNK);
    this.dirty = new Set();
    this.version = 0; // steigt bei jeder Änderung -> KI-Navigation wird neu berechnet
    this.markAll();
  }
  markAll() { for (let i = 0; i < this.cw * this.ch; i++) this.dirty.add(i); this.version++; }
  mark(x0, y0, x1, y1) {
    const pad = 14;
    const a = Math.max(0, Math.floor((x0 - pad) / CHUNK)), b = Math.min(this.cw - 1, Math.floor((x1 + pad) / CHUNK));
    const c = Math.max(0, Math.floor((y0 - pad) / CHUNK)), d = Math.min(this.ch - 1, Math.floor((y1 + pad) / CHUNK));
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) this.dirty.add(j * this.cw + i);
    this.version++;
  }
  get(x, y) { x |= 0; y |= 0; return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.mat[y * this.w + x]; }
  solid(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h && this.mat[(y | 0) * this.w + (x | 0)] !== 0; }
  stainAt(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.stain[(y | 0) * this.w + (x | 0)] : 0; }

  /** Sprengt einen Krater. Liefert Anzahl und Material-Stichprobe der entfernten Pixel. */
  carve(cx, cy, r, soot = true) {
    const R = r * 1.2 + 6, w = this.w;
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(w - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(this.h - 1, Math.ceil(cy + R));
    if (x1 < x0 || y1 < y0) return { n: 0, mats: [] };
    let n = 0; const mats = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x, m = this.mat[i];
      if (!m) continue;
      const d = Math.hypot(x - cx, y - cy), rr = r * MATS[m].hard;
      if (d < rr) { this.mat[i] = 0; this.stain[i] = 0; if ((n++ & 63) === 0) mats.push(m); }
      else if (soot && d < rr + 4) this.stain[i] = STAIN_SOOT;
    }
    if (n || soot) this.mark(x0, y0, x1, y1);
    return { n, mats };
  }
  /** Schneller Schnitt ohne Materialwiderstand (Bohrer, Editor). */
  cut(cx, cy, r) {
    let n = 0;
    const w = this.w, x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r && this.mat[y * w + x]) { this.mat[y * w + x] = 0; this.stain[y * w + x] = 0; n++; }
    if (n) this.mark(x0, y0, x1, y1);
    return n;
  }
  fill(cx, cy, r, m) {
    const w = this.w, x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(this.h - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) { this.mat[y * w + x] = m; if (!m) this.stain[y * w + x] = 0; }
    if (x1 >= x0 && y1 >= y0) this.mark(x0, y0, x1, y1);
  }
  rect(x, y, w, h, m, onlyAir = false) {
    const x0 = Math.max(0, x | 0), y0 = Math.max(0, y | 0), x1 = Math.min(this.w - 1, (x + w - 1) | 0), y1 = Math.min(this.h - 1, (y + h - 1) | 0);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (!onlyAir || !this.mat[j * this.w + i]) this.mat[j * this.w + i] = m;
    if (x1 >= x0 && y1 >= y0) this.mark(x0, y0, x1, y1);
  }
  /** Gedrehter Balken (Brücken, Wände). */
  beam(cx, cy, len, thick, ang, m) {
    const c = Math.cos(ang), s = Math.sin(ang), R = Math.ceil(len / 2 + thick);
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(this.w - 1, Math.ceil(cx + R)), y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(this.h - 1, Math.ceil(cy + R));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = (x - cx) * c + (y - cy) * s, v = -(x - cx) * s + (y - cy) * c;
      if (Math.abs(u) <= len / 2 && Math.abs(v) <= thick / 2 && !this.mat[y * this.w + x]) this.mat[y * this.w + x] = m;
    }
    this.mark(x0, y0, x1, y1);
  }
  /** Färbt/überzieht nur Pixel nahe der Oberfläche. */
  splat(cx, cy, r, v) {
    const w = this.w, x0 = Math.max(1, Math.floor(cx - r)), x1 = Math.min(w - 2, Math.ceil(cx + r)), y0 = Math.max(6, Math.floor(cy - r)), y1 = Math.min(this.h - 7, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      if (!this.mat[i]) continue;
      const a = Math.atan2(y - cy, x - cx), rr = r * (0.8 + 0.2 * Math.sin(a * 7 + cx));
      if (Math.hypot(x - cx, y - cy) > rr) continue;
      const dep = 5 + ((x * 7 + (x >> 2)) % 4);
      if (!this.mat[i - w * Math.min(dep, 6)] || !this.solid(x - 5, y) || !this.solid(x + 5, y) || !this.mat[i + w * 5]) this.stain[i] = v;
    }
    if (x1 >= x0 && y1 >= y0) this.mark(x0, y0, x1, y1);
  }

  /** Sucht nach einer Sprengung kleine, abgetrennte Geländestücke und löst sie aus der Karte. */
  detach(cx, cy, r, maxPx = 5200) {
    const pad = 70, x0 = Math.max(0, Math.floor(cx - r - pad)), y0 = Math.max(0, Math.floor(cy - r - pad));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + r + pad)), y1 = Math.min(this.h - 1, Math.ceil(cy + r + pad));
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w < 3 || h < 3) return [];
    const seen = new Uint8Array(w * h), stack = [], out = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (seen[j * w + i] || !this.mat[(y0 + j) * this.w + x0 + i]) continue;
      const cells = []; let edge = false, ax = i, bx = i, ay = j, by = j;
      stack.push(j * w + i); seen[j * w + i] = 1;
      while (stack.length) {
        const c = stack.pop(), X = c % w, Y = (c / w) | 0;
        if (X === 0 || Y === 0 || X === w - 1 || Y === h - 1) edge = true;
        if (cells.length <= maxPx) cells.push(c);
        if (X < ax) ax = X; if (X > bx) bx = X; if (Y < ay) ay = Y; if (Y > by) by = Y;
        for (const [dx, dy] of N4) {
          const nx = X + dx, ny = Y + dy, k = ny * w + nx;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[k] || !this.mat[(y0 + ny) * this.w + x0 + nx]) continue;
          seen[k] = 1; stack.push(k);
        }
      }
      if (edge || cells.length > maxPx) continue;
      const pw = bx - ax + 1, ph = by - ay + 1, d = new Uint8Array(pw * ph);
      for (const c of cells) {
        const X = c % w, Y = (c / w) | 0, g = (y0 + Y) * this.w + x0 + X;
        d[(Y - ay) * pw + X - ax] = this.mat[g];
        this.mat[g] = 0; this.stain[g] = 0;
      }
      this.mark(x0 + ax, y0 + ay, x0 + bx, y0 + by);
      if (cells.length > 40) out.push({ x: x0 + ax, y: y0 + ay, w: pw, h: ph, n: cells.length, data: rleEncode(d) });
    }
    return out;
  }
  stamp(x, y, w, h, d) {
    x |= 0; y |= 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const v = d[j * w + i], X = x + i, Y = y + j;
      if (v && X >= 0 && Y >= 0 && X < this.w && Y < this.h && !this.mat[Y * this.w + X]) this.mat[Y * this.w + X] = v;
    }
    this.mark(x, y, x + w, y + h);
  }
  /** Erste feste Zeile unterhalb von y (oder -1). */
  floor(x, y = 0) {
    x |= 0; if (x < 0 || x >= this.w) return -1;
    for (let j = Math.max(0, y | 0); j < this.h; j++) if (this.mat[j * this.w + x]) return j;
    return -1;
  }
  toJSON() { return { w: this.w, h: this.h, mat: rleEncode(this.mat), stain: rleEncode(this.stain) }; }
  load(j) {
    if (j.w !== this.w || j.h !== this.h) throw new Error('Geländegröße passt nicht');
    this.mat = rleDecode(j.mat, j.w * j.h);
    this.stain = j.stain ? rleDecode(j.stain, j.w * j.h) : new Uint8Array(j.w * j.h);
    this.markAll();
  }
  static from(j) { const t = new Terrain(j.w, j.h); t.load(j); return t; }
  hash() { let h = 7; const a = this.mat; for (let i = 0; i < a.length; i += 13) h = (Math.imul(h, 31) + a[i]) | 0; return h; }
}
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
