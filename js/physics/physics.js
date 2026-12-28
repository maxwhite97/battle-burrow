// Körperphysik in Pixel/Tick (60 Ticks/s). Wird unverändert vom Spiel UND von der KI-Vorausberechnung genutzt.
// `w` (Welt) braucht: t (Terrain), grav, wind, water, plats[], zones[], drag
import { MATS, STAIN_ICE, STAIN_SLIME } from '../terrain/terrain.js';

export const G = 0.16;
export const WIND = 0.05;

const RING = {};
function ring(r) {
  r = Math.round(r);
  return RING[r] || (RING[r] = Array.from({ length: r < 5 ? 8 : 14 }, (_, i, n = r < 5 ? 8 : 14) =>
    [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r]));
}
export function solidAt(w, x, y) {
  if (w.t.solid(x, y)) return true;
  const ps = w.plats;
  for (let i = 0; i < ps.length; i++) { const p = ps[i]; if (x >= p.x - p.w / 2 && x <= p.x + p.w / 2 && y >= p.y && y <= p.y + p.h) return true; }
  return false;
}
export function hitCircle(w, x, y, r) {
  if (solidAt(w, x, y)) return true;
  const q = ring(r);
  for (let i = 0; i < q.length; i++) if (solidAt(w, x + q[i][0], y + q[i][1])) return true;
  return false;
}
/** Oberflächennormale aus der Verteilung fester Pixel rund um einen Punkt. */
export function normalAt(w, x, y, r) {
  let sx = 0, sy = 0; const R = r + 3, st = R > 10 ? 3 : 2;
  for (let j = -R; j <= R; j += st) for (let i = -R; i <= R; i += st)
    if (i * i + j * j <= R * R && solidAt(w, x + i, y + j)) { sx -= i; sy -= j; }
  const l = Math.hypot(sx, sy);
  return l < 0.01 ? { x: 0, y: -1 } : { x: sx / l, y: sy / l };
}
export function gravAt(w, x, y) {
  let g = w.grav;
  for (const z of w.zones) if (z.zt === 'grav' && (x - z.x) ** 2 + (y - z.y) ** 2 < z.r * z.r) g *= -0.45;
  return g;
}

/** Bewegt einen Körper einen Tick weiter. Liefert bei Berührung {x,y,sp,mat,stain} (Normale, Aufprallstärke). */
export function stepBody(w, o, p) {
  const r = o.r || p.r || 4;
  if (o.rest) {
    if (hitCircle(w, o.x, o.y + 1.5, r) && gravAt(w, o.x, o.y) > 0) return null;
    o.rest = 0;
  }
  o.vy += G * (p.g ?? 1) * gravAt(w, o.x, o.y);
  if (p.wind) o.vx += w.wind * WIND * p.wind;
  let dr = (p.drag || 0) + (w.drag || 0);
  if (o.y > w.water) {
    dr += 0.05;
    if (p.buoy) o.vy -= G * (p.g ?? 1) * w.grav * (1 + Math.min(1, (o.y - w.water) / 14) * p.buoy);
  }
  if (dr) { o.vx *= 1 - dr; o.vy *= 1 - dr; }
  const m = Math.max(Math.abs(o.vx), Math.abs(o.vy));
  if (m > 24) { o.vx *= 24 / m; o.vy *= 24 / m; }
  const n = Math.max(1, Math.ceil(m / Math.max(1.6, r * 0.45)));
  const dx = o.vx / n, dy = o.vy / n;
  for (let i = 0; i < n; i++) {
    const nx = o.x + dx, ny = o.y + dy;
    if (!hitCircle(w, nx, ny, r)) { o.x = nx; o.y = ny; continue; }
    const c = normalAt(w, nx, ny, r), vn = o.vx * c.x + o.vy * c.y;
    const px = nx - c.x * r, py = ny - c.y * r, mat = w.t.get(px, py) || 1, stain = w.t.stainAt(px, py);
    c.sp = Math.max(0, -vn); c.mat = mat;
    if (vn < 0) {
      const b = Math.max(0, Math.min(0.96, (p.bounce ?? 0.3) + (p.bounce > 0.1 ? MATS[mat].bounce : 0) + (w.bouncy || 0)));
      const k = c.sp < 0.45 ? 1 : 1 + b;
      o.vx -= k * vn * c.x; o.vy -= k * vn * c.y;
      const f = 1 - (p.fric ?? 0.1) * (stain === STAIN_ICE ? 0.08 : stain === STAIN_SLIME ? 2.4 : MATS[mat].fric);
      o.vx *= Math.max(0, f); o.vy *= c.sp < 0.45 ? Math.max(0, f) : 1;
    }
    if (hitCircle(w, o.x, o.y, r)) { o.x += c.x * 1.2; o.y += c.y * 1.2; } // aus der Wand schieben
    if (Math.hypot(o.vx, o.vy) < 0.35 && c.y < -0.35 && !p.roll) { o.vx = o.vy = 0; o.rest = 1; }
    return c;
  }
  return null;
}

/** Strahltest gegen Gelände. */
export function ray(w, x, y, dx, dy, max) {
  for (let d = 0; d < max; d += 1.5) if (solidAt(w, x + dx * d, y + dy * d)) return d;
  return max;
}

/** Kräfte, die auch die KI kennen muss (Rückflug des Bumerangs). */
export function preStep(o, p) {
  if (p.beh === 'boomerang' && o.age > 32) {
    const dx = o.hx - o.x, dy = o.hy - o.y, d = Math.hypot(dx, dy) || 1;
    o.vx += (dx / d) * 0.24; o.vy += (dy / d) * 0.24;
    o.vx *= 0.992; o.vy *= 0.992;
  }
}