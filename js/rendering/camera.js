// Kamera: verfolgt Figuren und Geschosse, zoomt bei großen Ereignissen heraus, lässt sich frei verschieben.
import { clamp, lerp } from '../engine/util.js';

export class Camera {
  constructor() { this.x = 0; this.y = 0; this.zoom = 1; this.user = 1; this.man = 0; this.mx = 0; this.my = 0; this.shake = 0; this.shakeK = 1; this.sx = 0; this.sy = 0; this.focus = []; this.vw = 1; this.vh = 1; }
  base() { return clamp(this.vh / 560, 0.5, 4) * (this.vw < this.vh ? 0.8 : 1); }
  zoomBy(f) { this.user = clamp(this.user * f, 0.35, 2.6); }
  pan(dx, dy) { if (this.man <= 0) { this.mx = this.x; this.my = this.y; } this.mx -= dx / this.zoom; this.my -= dy / this.zoom; this.man = 200; }
  release() { this.man = 0; }
  kick(v) { this.shake = Math.min(26, this.shake + v); }
  /** Merkt sich ein Ereignis, das für einige Ticks im Bild bleiben soll. */
  event(x, y, r = 60, l = 70) { this.focus.push({ x, y, r, l }); if (this.focus.length > 8) this.focus.shift(); }
  update(dt, g, cur) {
    const W = g.t.w, H = Math.min(g.t.h, g.s.water + 70), b = []; let minz = this.base() * this.user;
    const act = g.s.objs.filter((o) => (o.k === 'proj' && !(g.items[o.it][o.d].beh === 'bee' && o.age > 60)) || (o.k === 'crate' && !o.landed && o.y > -20) || (o.k === 'clump' && o.n > 500));
    for (const o of act) b.push([o.x + o.vx * 9, Math.max(-140, o.y + o.vy * 9), 70]);
    this.focus = this.focus.filter((f) => (f.l -= dt) > 0); for (const f of this.focus) b.push([f.x, f.y, f.r]);
    if (g.s.phase !== 'turn' || act.length) for (const m of g.s.moles) if (m.alive && !m.g && Math.hypot(m.vx, m.vy) > 2) b.push([m.x + m.vx * 8, m.y + m.vy * 8, 60]);
    const m = cur; if (m && m.alive && (!b.length || g.s.phase === 'turn')) b.push([m.x + m.dir * 40, m.y - 30, 110]);
    if (g.s.phase === 'over') { b.length = 0; for (const w of g.s.moles) if (w.alive && !w.ko) b.push([w.x, w.y - 20, 100]); }
    let tx = this.x, ty = this.y, tz = minz;
    if (this.man > 0) { this.man -= dt; tx = this.mx = clamp(this.mx, 0, W); ty = this.my = clamp(this.my, -100, H); }
    else if (b.length) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y, r] of b) { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r); }
      tx = (x0 + x1) / 2; ty = (y0 + y1) / 2; tz = Math.min(minz, this.vw / (x1 - x0 + 160), this.vh / (y1 - y0 + 140));
    }
    tz = clamp(tz, Math.max(0.22, Math.min(this.vw / (W + 200), this.vh / (H + 160))), 5);
    const k = 1 - Math.pow(this.man > 0 ? 0.72 : 0.925, dt); this.zoom = lerp(this.zoom, tz, 1 - Math.pow(0.95, dt)); this.x = lerp(this.x, tx, k); this.y = lerp(this.y, ty, k);
    this.bound(W, H);
    this.shake *= Math.pow(0.9, dt); const s = this.shake * this.shakeK; this.sx = (Math.random() - 0.5) * s; this.sy = (Math.random() - 0.5) * s;
  }
  bound(W, H) { const hw = this.vw / 2 / this.zoom, hh = this.vh / 2 / this.zoom; this.x = hw * 2 > W + 300 ? W / 2 : clamp(this.x, hw - 150, W + 150 - hw); this.y = clamp(this.y, Math.min(-220 + hh, H - hh), H + 30 - hh); if (hh * 2 > H + 200) this.y = H + 30 - hh; }
  snap(x, y) { this.x = x; this.y = y; this.zoom = this.base() * this.user * 0.8; }
  view() { const w = this.vw / 2 / this.zoom + 20, h = this.vh / 2 / this.zoom + 20; return { x0: this.x - w, x1: this.x + w, y0: this.y - h, y1: this.y + h }; }
  toWorld(px, py) { return [(px - this.vw / 2) / this.zoom + this.x, (py - this.vh / 2) / this.zoom + this.y]; }
  toScreen(x, y) { return [(x - this.x) * this.zoom + this.vw / 2, (y - this.y) * this.zoom + this.vh / 2]; }
}
