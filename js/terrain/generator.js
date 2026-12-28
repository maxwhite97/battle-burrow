// Prozeduraler Kartengenerator: Heightmaps + 2D-Noise, zelluläre Automaten, Gebäude-/Raumbau, schwebende Inseln.
import { RNG, Noise, clamp } from '../engine/util.js';
import { Terrain } from './terrain.js';
import { hitCircle } from '../physics/physics.js';

export const SHAPES = { island: 'Hügelinsel', peaks: 'Schroffe Gipfel', dunes: 'Sanfte Dünen', caves: 'Höhlensystem', floating: 'Schwebende Inseln', towers: 'Türme und Dächer', rooms: 'Kammern', blocks: 'Bauklötze' };

export function generate(gen, worlds) {
  let best = null;
  for (let i = 0; i < 6; i++) {
    const m = build({ ...gen, seed: ((gen.seed ?? 1) + i * 7919) >>> 0 }, worlds);
    if (!best || m.spawns.length > best.spawns.length) best = m;
    if (m.spawns.length >= 18) break; // genug geeignete Startpositionen
  }
  return best;
}

function build(g, worlds) {
  const world = worlds.find((w) => w.id === g.world) || worlds[g.seed % worlds.length];
  const W = clamp(g.w || 2000, 900, 4000) | 0, H = clamp(g.h || 950, 600, 1600) | 0;
  const r = new RNG(g.seed ^ 0x5bd1e995), n = new Noise(g.seed), n2 = new Noise(g.seed + 99);
  const t = new Terrain(W, H), shape = g.shape || world.shape, amp = g.amp ?? 0.7, islands = g.islands || (shape === 'floating' ? 6 : 1);
  const water = Math.round(H * (1 - clamp(g.water ?? 0.1, 0.03, 0.5)));
  const mats = world.mats, mix = g.mix ?? 0.5;
  const S = 4, gw = Math.ceil(W / S) + 2, gh = Math.ceil(H / S) + 2, D = new Float32Array(gw * gh);
  const env = (x) => { // Insel-Hüllkurve: 1 im Inneren, <0 zwischen/außerhalb der Inseln
    const u = (x / W) * islands, i = Math.floor(u), f = u - i, e = Math.min(f, 1 - f) * 2;
    return clamp(e * 3.4 - 0.25 + n.n2(i * 7.3, 3) * 0.1, -0.4, 1);
  };
  const seedF = r.range(0, 100);
  const height = (x) => {
    const k = shape === 'dunes' ? 1.6 : shape === 'peaks' ? 4.2 : 2.6;
    let v = n.fbm((x / 1000) * k + seedF, 1.5, shape === 'dunes' ? 2 : 4);
    if (shape === 'peaks') v = (0.35 - Math.abs(v)) * 1.5;
    const e = env(x), base = H * 0.56 - v * H * 0.62 * amp;
    return e < 1 ? base + (1 - e) * (H * 0.95 - base) * (e < 0 ? 1.4 : 1) : base;
  };
  if (['island', 'peaks', 'dunes'].includes(shape)) {
    const over = shape === 'dunes' ? 16 : 62;
    for (let i = 0; i < gw; i++) { const h = Math.max(110, height(i * S)); for (let j = 0; j < gh; j++) { const y = j * S; D[j * gw + i] = (y - h) / 46 + (n2.fbm((i * S) / 130, y / 95, 3) * over) / 46; } }
  } else if (shape === 'floating') {
    const B = []; for (let i = 0; i < islands; i++) B.push([W * ((i + 0.5) / islands) + r.range(-40, 40), H * (i % 2 ? r.range(0.3, 0.48) : r.range(0.55, 0.78)), r.range(0.36, 0.5) * (W / islands) + 34, r.range(48, 92)]);
    for (let i = 0; i < Math.ceil(islands / 2); i++) B.push([r.range(W * 0.15, W * 0.85), H * r.range(0.2, 0.32), r.range(70, 120), r.range(28, 46)]);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const x = i * S, y = j * S; let d = -2;
      for (const [bx, by, rx, ry] of B) { const u = (x - bx) / rx, dy = y - by, v = dy < 0 ? dy / (ry * 0.45) : dy / (ry * (1.5 - Math.abs(u) * 0.6)); d = Math.max(d, (1 - Math.sqrt(u * u + v * v)) * 1.9); }
      D[j * gw + i] = d + n2.fbm(x / 90, y / 70, 3) * 0.55;
    }
  } else if (shape === 'caves') {
    // Zellulärer Automat auf grobem Raster, danach weichgezeichnet
    const C = 14, cw = Math.ceil(W / C) + 1, ch = Math.ceil(H / C) + 1; let a = new Uint8Array(cw * ch);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { const top = height(i * C) * 0.55, y = j * C; a[j * cw + i] = y < top ? 0 : r.chance(y > H * 0.86 ? 0.8 : 0.555) && env(i * C) > 0 ? 1 : 0; }
    for (let k = 0; k < 5; k++) { const b = new Uint8Array(cw * ch); for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) { let c = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = i + u, Y = j + v; if (u || v) c += X < 0 || X >= cw || Y < 0 ? 0 : Y >= ch ? 1 : a[Y * cw + X]; } b[j * cw + i] = c > 4 || (c === 4 && a[j * cw + i]) ? 1 : 0; } a = b; }
    const at = (i, j) => (i < 0 || j < 0 || i >= cw ? 0 : j >= ch ? 1 : a[j * cw + i]);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const x = (i * S) / C, y = (j * S) / C, X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y; D[j * gw + i] = ((at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v - 0.5) * 2.4 + n2.fbm((i * S) / 60, (j * S) / 60, 2) * 0.35; }
  } else { // Unterbau für Bauwerke
    for (let i = 0; i < gw; i++) { const h = height(i * S) * 0.25 + H * 0.6; for (let j = 0; j < gh; j++) D[j * gw + i] = (j * S - h) / 40 + n2.fbm((i * S) / 140, j / 30, 2) * 0.5; }
  }
  // Dichte -> Pixel, Materialverteilung
  const top = shape === 'towers' || shape === 'rooms' || shape === 'blocks' ? mats[1] : mats[0];
  for (let y = 0; y < H; y++) {
    const gy = y / S, j = gy | 0, v = gy - j;
    for (let x = 0; x < W; x++) {
      const gx = x / S, i = gx | 0, u = gx - i, k = j * gw + i;
      const d = (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + gw] * (1 - u) + D[k + gw + 1] * u) * v;
      if (d <= 0) continue;
      let m = top;
      if (d > 0.5) { const q = n.fbm(x / 170 + 40, y / 120, 2); if (q > 0.3 - mix * 0.35) m = mats[1]; else if (q < -0.42 + mix * 0.3) m = mats[2]; }
      t.mat[y * W + x] = m;
    }
  }
  const surf = (x) => { const y = t.floor(x, 0); return y < 0 ? H : y; };
  if (shape === 'towers') {
    let x = r.int(70, 130);
    while (x < W - 170) {
      const w = r.int(110, 210), base = Math.min(surf(x + w / 2), water + 20), h = r.int(80, 120 + H * 0.36 * amp), y0 = Math.max(120, base - h);
      if (env(x + w / 2) > 0.2) {
        t.rect(x, y0, w, base - y0 + 60, mats[0]);
        if (world.sil === 'castle') for (let k = 0; k < w; k += 26) t.rect(x + k, y0 - 13, 13, 13, mats[0]);
        else if (r.chance(0.6)) t.rect(x + r.int(8, w - 34), y0 - 26, 26, 26, mats[1]);
        for (let y = y0 + 22; y < base - 34; y += 58) { t.rect(x + 13, y, w - 26, 40, 0); if (r.chance(0.7)) t.rect(r.chance(0.5) ? x : x + w - 14, y + 6, 14, 34, 0); if (r.chance(0.65)) t.rect(x + r.int(16, w - 52), y - 18, 34, 20, 0); }
      }
      x += w + r.int(26, 90);
    }
  } else if (shape === 'rooms') {
    const cw = 190, ch = 118, y0 = H * 0.24;
    for (let i = 0; i * cw < W - 240; i++) for (let j = 0; y0 + j * ch < water; j++) {
      const x = 110 + i * cw, y = y0 + j * ch; if (r.chance(j ? 0.16 : 0.42)) continue;
      t.rect(x, y, cw + 14, ch + 14, r.chance(0.2 + mix * 0.3) ? mats[1] : mats[0]); t.rect(x + 14, y + 14, cw - 14, ch - 14, 0);
      if (r.chance(0.75)) t.rect(x - 4, y + ch - 52, 22, 52, 0); if (r.chance(0.6)) t.rect(x + r.int(30, cw - 80), y - 4, 46, 22, 0); if (r.chance(0.4)) t.rect(x + r.int(24, 90), y + ch - 44, r.int(24, 60), 44, mats[2]);
    }
  } else if (shape === 'blocks') {
    for (let i = 0; i < W / 46; i++) { const s = r.int(38, 84), x = r.int(60, W - 150), y = surf(x + s / 2); if (y >= H || y < 190) continue; const m = r.pick(mats); t.rect(x, y - s, s, s + 8, m); if (r.chance(0.3)) t.rect(x + 11, y - s + 11, s - 22, s - 22, 0); }
    for (let i = 0; i < 4; i++) t.beam(r.range(200, W - 200), r.range(H * 0.25, H * 0.45), r.range(110, 220), 14, r.range(-0.3, 0.3), mats[1]);
  }
  // Tunnel/Höhlen
  const caves = g.caves ?? (shape === 'floating' ? 1 : 2);
  for (let c = 0; c < caves; c++) {
    let x = r.range(W * 0.15, W * 0.85), y = Math.min(water - 60, surf(x) + r.range(50, 150)), a = r.chance(0.5) ? 0 : Math.PI;
    for (let i = 0, L = r.int(26, 60); i < L; i++) { t.cut(x, y, r.range(18, 27)); a += r.range(-0.45, 0.45); x += Math.cos(a) * 14; y = clamp(y + Math.sin(a) * 9, 90, water - 34); }
  }
  // Ränder und Himmel frei halten, Reste entfernen
  t.rect(0, 0, W, 70, 0);
  for (const s of ['island', 'dunes', 'peaks', 'floating', 'caves'].includes(shape) ? [[W * 0.25, H / 2], [W * 0.75, H / 2]] : []) t.detach(s[0], s[1], Math.max(W, H) / 2, 1200);

  // Startpositionen: ebene Stellen mit Kopffreiheit
  const world2 = { t, plats: [], zones: [] }, cand = [], spawns = [];
  for (let x = 46; x < W - 46; x += 14) for (let y = 40; y < water - 24; y++) {
    if (!t.solid(x, y) || t.solid(x, y - 1)) continue;
    let yy = y - 9; while (yy > y - 17 && hitCircle(world2, x, yy, 9)) yy--;
    if (!hitCircle(world2, x, yy, 9) && !t.solid(x, y - 26) && t.solid(x, y + 8) && Math.abs(t.floor(x - 9, y - 12) - t.floor(x + 9, y - 12)) < 13) cand.push([x, yy]);
  }
  for (let gap = 150; gap >= 34 && spawns.length < 64; gap -= 22) for (const c of cand) if (spawns.length < 64 && spawns.every((s) => Math.hypot(s[0] - c[0], s[1] - c[1]) >= gap)) spawns.push(c);

  // Vegetation / Dekor
  const decos = [], veg = g.veg ?? 0.6;
  for (let x = 30; x < W - 30; x += 17) if (r.chance(veg * 0.34)) { const y = t.floor(x, 0); if (y > 60 && y < water - 8 && Math.abs(t.floor(x - 7, y - 20) - t.floor(x + 7, y - 20)) < 12) decos.push({ x, y, k: r.pick(world.deco), s: +r.range(0.7, 1.25).toFixed(2), f: r.chance(0.5) ? 1 : 0 }); }
  const objs = [];
  for (let i = 0; i < Math.round((g.obst ?? 0.3) * 8); i++) { const c = cand.length && r.pick(cand); if (c && !spawns.slice(0, 16).some((s) => Math.hypot(s[0] - c[0], s[1] - c[1]) < 45)) objs.push({ k: r.chance(0.75) ? 'barrel' : 'mine', x: c[0], y: c[1] - 2 }); }
  return { world: world.id, terrain: t, water, spawns, decos, objs, wind: g.wind, grav: g.grav };
}
