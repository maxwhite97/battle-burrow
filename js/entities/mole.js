// Bewegung der Wühler: Laufen (pixelgenau), Springen, Fallen, Seil, Jetpack, Bohrer.
import { G, WIND, hitCircle, normalAt, gravAt, solidAt } from '../physics/physics.js';
import { STAIN_ICE, STAIN_SLIME, M } from '../terrain/terrain.js';
import { clamp } from '../engine/util.js';

export const B = { L: 1, R: 2, U: 4, D: 8, JUMP: 16, FIRE: 32 };
export const MR = 9;
export const mr = (m) => (m.shrink > 0 ? 5 : MR);

/** Ein Laufschritt von einem Pixel; liefert false, wenn blockiert. Auch von der KI-Navigation benutzt. */
export function walkStep(w, m, dir, r = MR) {
  const nx = m.x + dir;
  for (let up = 0; up <= 5; up++) {
    if (hitCircle(w, nx, m.y - up, r)) continue;
    let y = m.y - up;
    if (up === 0) { let k = 0; while (k < 5 && !hitCircle(w, nx, y + 1, r)) { y++; k++; } }
    m.x = nx; m.y = y; m.slope = up;
    return true;
  }
  return false;
}

export function jump(m, high, boost) {
  const k = (boost ? 1.75 : 1) * (m.shrink > 0 ? 0.75 : 1);
  m.vy = (high ? -5.3 : -4.1) * (boost ? 1.45 : k);
  m.vx = m.dir * (high ? 0.7 : 1.95) * Math.min(k, 1.25);
  m.g = 0; m.fy = m.y; m.tum = 0;
}

export function stepMole(g, m, bits, press) {
  const w = g.w, r = mr(m);
  if (!m.alive) return;
  // In Gelände eingeschlossen? Nach kurzer Zeit befreien (verhindert dauerhaft feststeckende Figuren).
  if (hitCircle(w, m.x, m.y, r)) {
    m.stuck = (m.stuck || 0) + 1;
    const n = normalAt(w, m.x, m.y, r);
    if (!hitCircle(w, m.x + n.x * 2, m.y + n.y * 2, r) || m.stuck < 12) { m.x += n.x; m.y += n.y; }
    else if (m.stuck > 20) {
      const p = freeSpot(w, m.x, m.y, r, 160);
      if (p) { m.x = p.x; m.y = p.y; } else w.t.cut(m.x, m.y, r + 3);
      m.stuck = 0;
    }
  } else m.stuck = 0;

  if (m.y > w.water + 5 || m.y > w.t.h + 60 || m.x < -160 || m.x > w.t.w + 160) { g.drown(m); return; }
  if (m.rope) return stepRope(g, m, bits, press, r);
  if (m.jet > 0) return stepJet(g, m, bits, press, r);

  const grav = gravAt(w, m.x, m.y);
  if (m.g) {
    if (!hitCircle(w, m.x, m.y + 1.5, r) || grav < 0) { m.g = 0; m.fy = m.y; m.vy = 0; m.vx = clamp(m.vx, -1.4, 1.4); }
    else {
      const st = w.t.stainAt(m.x, m.y + r + 2), mat = w.t.get(m.x, m.y + r + 2);
      const ice = st === STAIN_ICE || mat === M.ICE, slime = st === STAIN_SLIME || mat === M.CANDY;
      let want = 0;
      if (bits & B.L) { want = -1; m.dir = -1; } else if (bits & B.R) { want = 1; m.dir = 1; }
      const sp = (slime ? 0.72 : 1.18) * (st === STAIN_SLIME ? 0.75 : 1);
      m.vx = ice ? m.vx * 0.985 + want * 0.05 : want * sp;
      if (ice) m.vx = clamp(m.vx, -1.9, 1.9);
      if (Math.abs(m.vx) < 0.06) m.vx = 0;
      m.wf = (m.wf || 0) + m.vx;
      while (Math.abs(m.wf) >= 1) {
        const d = Math.sign(m.wf); m.wf -= d;
        if (!walkStep(w, m, d, r)) { m.vx = 0; m.wf = 0; break; }
      }
      m.walk = want ? 1 : 0;
      if (press & B.JUMP && !m.frozen) { jump(m, bits & B.U, m.boost); g.emit('jump', m); }
      return;
    }
  }
  // ---- Luft ----
  m.walk = 0;
  const chute = m.chute && m.vy > 1.2 && m.y - m.fy > 26;
  m.chOpen = chute ? 1 : 0;
  m.vy += G * grav * (chute ? 0.4 : 1);
  if (chute) { m.vy = Math.min(m.vy, 1.35); m.vx += w.wind * WIND * 0.9; m.vx = clamp(m.vx * 0.99, -2.4, 2.4); m.fy = m.y; }
  if (w.drag) { m.vx *= 1 - w.drag; m.vy *= 1 - w.drag; }
  if (!m.tum && (bits & (B.L | B.R))) m.vx = clamp(m.vx + (bits & B.L ? -0.035 : 0.035), -2.2, 2.2);
  const sp = Math.max(Math.abs(m.vx), Math.abs(m.vy));
  if (sp > 16) { m.vx *= 16 / sp; m.vy *= 16 / sp; }
  const n = Math.max(1, Math.ceil(sp / 2.5));
  for (let i = 0; i < n; i++) {
    const nx = m.x + m.vx / n, ny = m.y + m.vy / n;
    if (!hitCircle(w, nx, ny, r)) { m.x = nx; m.y = ny; continue; }
    const c = normalAt(w, nx, ny, r), vn = m.vx * c.x + m.vy * c.y;
    if (vn < 0) {
      const hard = -vn;
      if (c.y < -0.4 && hard > 6.1 && !m.boost && g.rules.fallDmg && grav > 0) g.hurt(m, Math.round((hard - 6.1) * 9 * (g.world.soft || 1)) + 3, null, 'fall');
      const b = m.tum ? 0.34 : 0.02;
      m.vx -= (1 + b) * vn * c.x; m.vy -= (1 + b) * vn * c.y;
      if (m.tum) { m.vx *= 0.86; if (hard > 2) g.emit('thud', m, hard); }
      if (c.y < -0.4 && Math.abs(m.vy) < 1.3 && (Math.abs(m.vx) < 1.5 || !m.tum) && grav > 0) {
        m.g = 1; m.tum = 0; m.vy = 0; m.chOpen = 0;
        const ice = w.t.stainAt(nx, ny + r + 2) === STAIN_ICE || w.t.get(nx, ny + r + 2) === M.ICE;
        if (!ice) m.vx = 0;
        if (hard > 1.5) { m.an = 'land'; m.at = g.s.tick; g.emit('land', m, hard); }
      }
    }
    break;
  }
}

function stepJet(g, m, bits, press, r) {
  const w = g.w;
  m.jet--;
  m.g = 0; m.tum = 0; m.fy = m.y;
  if (bits & B.L) { m.dir = -1; m.vx -= 0.09; }
  if (bits & B.R) { m.dir = 1; m.vx += 0.09; }
  m.vy += G * gravAt(w, m.x, m.y) * 0.55;
  if (bits & (B.U | B.JUMP)) { m.vy -= 0.21; if (m.jet % 4 === 0) g.emit('jet', m); }
  m.vx = clamp(m.vx * 0.975, -3.2, 3.2); m.vy = clamp(m.vy * 0.98, -3.2, 3.6);
  moveSlide(w, m, r, 0.1);
  if (hitCircle(w, m.x, m.y + 1.5, r) && !(bits & (B.U | B.JUMP)) && m.vy >= 0) { m.g = 1; m.vx = 0; m.vy = 0; m.walk = 0; if (bits & B.D) m.jet = 0; m.g = m.jet ? 0 : 1; }
  if (press & B.FIRE) m.jet = 0;
}

function moveSlide(w, m, r, b) {
  const sp = Math.max(Math.abs(m.vx), Math.abs(m.vy)), n = Math.max(1, Math.ceil(sp / 2.5));
  for (let i = 0; i < n; i++) {
    const nx = m.x + m.vx / n, ny = m.y + m.vy / n;
    if (!hitCircle(w, nx, ny, r)) { m.x = nx; m.y = ny; continue; }
    const c = normalAt(w, nx, ny, r), vn = m.vx * c.x + m.vy * c.y;
    if (vn < 0) { m.vx -= (1 + b) * vn * c.x; m.vy -= (1 + b) * vn * c.y; }
    return c;
  }
  return null;
}

/** Seilpendel mit Umwickeln: pts[] sind Ankerpunkte, der letzte ist aktiv. */
function stepRope(g, m, bits, press, r) {
  const w = g.w, R = m.rope;
  let a = R.pts[R.pts.length - 1];
  m.g = 0; m.fy = m.y; m.tum = 0;
  if (press & (B.JUMP | B.FIRE)) { m.rope = null; if (press & B.JUMP) m.vy -= 1.4; g.emit('ropeoff', m); return; }
  if (!solidAt(w, a[0], a[1]) && !solidAt(w, a[0], a[1] - 2) && R.pts.length === 1) { m.rope = null; return; }
  if (bits & B.U) R.len = Math.max(16, R.len - 1.7);
  if (bits & B.D) R.len = Math.min(R.max, R.len + 1.7);
  const dx = m.x - a[0], dy = m.y - a[1], d = Math.hypot(dx, dy) || 1;
  if (bits & (B.L | B.R)) { const s = bits & B.L ? -1 : 1; m.dir = s; m.vx += s * R.swing * Math.max(0.15, dy / d); m.vy += -s * R.swing * (dx / d) * 0.6; }
  m.vy += G * gravAt(w, m.x, m.y);
  m.vx *= 0.996; m.vy *= 0.996;
  // Zwangsbedingung: Abstand <= Seillänge
  let nx = m.x + m.vx, ny = m.y + m.vy;
  const ex = nx - a[0], ey = ny - a[1], e = Math.hypot(ex, ey) || 1;
  if (e > R.len) { nx = a[0] + (ex / e) * R.len; ny = a[1] + (ey / e) * R.len; m.vx = nx - m.x; m.vy = ny - m.y; }
  const c = moveSlide(w, m, r, 0.45);
  if (c && Math.hypot(m.vx, m.vy) > 2) g.emit('thud', m, 2);
  const L = Math.hypot(m.x - a[0], m.y - a[1]); if (L > R.len + 6) R.len = Math.min(R.max, L);
  // Umwickeln an Kanten
  const n = Math.floor(L / 3);
  for (let i = 3; i < n - 4; i++) {
    const x = a[0] + ((m.x - a[0]) * i) / n, y = a[1] + ((m.y - a[1]) * i) / n;
    if (w.t.solid(x, y)) {
      if (R.pts.length < 24 && i > 4) {
        const side = Math.sign((m.x - a[0]) * (y - a[1]) - (m.y - a[1]) * (x - a[0])) || Math.sign(m.vx * (y - a[1]) - m.vy * (x - a[0])) || 1;
        R.pts.push([x, y, Math.sign((m.x - a[0]) * m.vy - (m.y - a[1]) * m.vx) || side]);
        R.len = Math.max(14, R.len - Math.hypot(x - a[0], y - a[1]));
      }
      break;
    }
  }
  if (R.pts.length > 1) {
    a = R.pts[R.pts.length - 1]; const b = R.pts[R.pts.length - 2];
    const cr = (a[0] - b[0]) * (m.y - a[1]) - (a[1] - b[1]) * (m.x - a[0]);
    if (cr * a[2] < -20) { R.len += Math.hypot(a[0] - b[0], a[1] - b[1]); R.pts.pop(); }
  }
}

/** Nächstgelegene freie Stelle (Spirale). */
export function freeSpot(w, x, y, r, max = 120) {
  for (let d = 4; d < max; d += 5) for (let i = 0; i < 16; i++) {
    const a = -Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8), X = x + Math.cos(a) * d, Y = y + Math.sin(a) * d;
    if (X > r && X < w.t.w - r && Y > r && Y < w.water - r && !hitCircle(w, X, Y, r)) return { x: X, y: Y };
  }
  return null;
}
