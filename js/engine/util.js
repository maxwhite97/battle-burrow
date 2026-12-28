// Gemeinsame Hilfsfunktionen: Mathematik, deterministischer Zufall, Komprimierung.
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const clone = (o) => JSON.parse(JSON.stringify(o));

/** Seedbarer Zufallsgenerator (mulberry32). Der Zustand `s` ist eine einzelne Zahl und damit serialisierbar. */
export class RNG {
  constructor(seed = 1) { this.s = seed >>> 0; }
  next() {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(a) { return a[Math.floor(this.next() * a.length)]; }
  chance(p) { return this.next() < p; }
}

export function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Glattes 1D-/2D-Value-Noise mit eigenem Seed. */
export class Noise {
  constructor(seed) {
    const r = new RNG(seed);
    this.p = new Float32Array(4096);
    for (let i = 0; i < 4096; i++) this.p[i] = r.next() * 2 - 1;
  }
  at(ix, iy) { return this.p[(Math.imul(ix, 374761) + Math.imul(iy, 668265)) & 4095]; }
  n2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = this.at(ix, iy), b = this.at(ix + 1, iy), c = this.at(ix, iy + 1), d = this.at(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
  }
  fbm(x, y, oct = 4) {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { s += this.n2(x * f, y * f) * a; a *= 0.5; f *= 2.03; }
    return s;
  }
}

// ---- Lauflängenkodierung für Geländedaten (Uint8Array <-> Base64) ----
export function rleEncode(arr) {
  const out = [];
  let i = 0;
  while (i < arr.length) {
    const v = arr[i];
    let n = 1;
    while (i + n < arr.length && arr[i + n] === v) n++;
    i += n;
    out.push(v);
    while (n >= 128) { out.push((n & 127) | 128); n >>>= 7; }
    out.push(n);
  }
  let s = '';
  for (let k = 0; k < out.length; k += 8192) s += String.fromCharCode.apply(null, out.slice(k, k + 8192));
  return btoa(s);
}
export function rleDecode(str, len) {
  const bin = atob(str), arr = new Uint8Array(len);
  let i = 0, p = 0;
  while (i < bin.length && p < len) {
    const v = bin.charCodeAt(i++);
    let n = 0, sh = 0, b;
    do { b = bin.charCodeAt(i++); n += (b & 127) * 2 ** sh; sh += 7; } while (b & 128);
    if (v) arr.fill(v, p, Math.min(len, p + n));
    p += n;
  }
  return arr;
}

/** Einfaches räumliches Hashgitter für Nachbarschaftsabfragen. */
export class SpatialHash {
  constructor(cell = 96) { this.c = cell; this.m = new Map(); }
  clear() { for (const a of this.m.values()) a.length = 0; }
  add(o) {
    const k = Math.floor(o.x / this.c) * 4096 + Math.floor(o.y / this.c);
    let a = this.m.get(k);
    if (!a) this.m.set(k, (a = []));
    a.push(o);
  }
  query(x, y, r, fn) {
    const c = this.c, x1 = Math.floor((x + r) / c), y1 = Math.floor((y + r) / c), y0 = Math.floor((y - r) / c);
    for (let i = Math.floor((x - r) / c); i <= x1; i++)
      for (let j = y0; j <= y1; j++) {
        const a = this.m.get(i * 4096 + j);
        if (a) for (let k = 0; k < a.length; k++) fn(a[k]);
      }
  }
}

export class Emitter {
  constructor() { this.l = {}; }
  on(t, f) { (this.l[t] ||= []).push(f); return this; }
  emit(t, ...a) { const l = this.l[t]; if (l) for (const f of l) f(...a); const all = this.l['*']; if (all) for (const f of all) f(t, ...a); }
}
