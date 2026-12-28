// Partikelsystem mit festem Objektpool und harter Obergrenze.
import { INK } from './sprites.js';
const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);
let soft = null;
function softSprite() { if (soft) return soft; soft = {}; for (const [k, c] of Object.entries({ white: '255,255,255', smoke: '190,182,196', dark: '70,58,78', dust: '214,184,140', fire: '255,170,70', slime: '150,220,70', gas: '222,205,90', ice: '205,240,255', pink: '255,160,205', water: '120,205,245', violet: '190,160,255' })) { const v = document.createElement('canvas'); v.width = v.height = 64; const x = v.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, `rgba(${c},.95)`); g.addColorStop(0.55, `rgba(${c},.55)`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(0, 0, 64, 64); soft[k] = v; } return soft; }
export const CONF = ['#ff5d8f', '#ffd257', '#4cc9c0', '#8f7cf0', '#ff8a2a', '#6fdc6f', '#4c9be8'];

export class Particles {
  constructor(max) { this.pool = Array.from({ length: 1600 }, () => ({ on: false })); this.i = 0; this.max = max; this.n = 0; }
  add(k, x, y, vx, vy, life, o) {
    if (this.n >= this.max && k !== 'text' && k !== 'ring') return null;
    for (let c = 0; c < 40; c++) { this.i = (this.i + 1) % this.pool.length; const p = this.pool[this.i]; if (p.on) continue; p.on = true; p.k = k; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.l = p.L = life; p.g = 0; p.s = 3; p.c = '#fff'; p.r = Math.random() * TAU; p.vr = 0; p.d = 1; p.gr = 0; p.t = ''; p.add = false; if (o) Object.assign(p, o); this.n++; return p; } return null;
  }
  many(n, k, x, y, sp, life, o, up = 0) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = sp * (0.3 + Math.random() * 0.9); this.add(k, x + rnd(-3, 3), y + rnd(-3, 3), Math.cos(a) * v, Math.sin(a) * v - up, life * rnd(0.6, 1.3), typeof o === 'function' ? o(i) : o); } }
  clear() { for (const p of this.pool) p.on = false; this.n = 0; }
  step(t, dt, wind) {
    for (const p of this.pool) {
      if (!p.on) continue; if ((p.l -= dt) <= 0) { p.on = false; this.n--; continue; }
      p.vy += p.g * dt; const d = Math.pow(p.d, dt); p.vx *= d; p.vy *= d; if (p.k === 'soft' || p.k === 'conf' || p.k === 'feather') p.vx += wind * 0.012 * dt; if (p.k === 'feather') p.vx += Math.sin(p.l * 0.12 + p.r) * 0.05 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt; p.s += p.gr * dt;
      if (p.col && t && t.solid(p.x, p.y)) { p.x -= p.vx * dt; p.y -= p.vy * dt; p.vy *= -0.35; p.vx *= 0.6; p.vr *= 0.5; }
    }
  }
  draw(c, front) {
    const S = softSprite();
    for (const p of this.pool) {
      if (!p.on || (p.k === 'text') !== front) continue; const a = p.l / p.L;
      switch (p.k) {
        case 'soft': c.globalAlpha = Math.min(1, a * 1.6) * (p.a ?? 0.8); if (p.add) c.globalCompositeOperation = 'lighter'; c.drawImage(S[p.c] || S.white, p.x - p.s, p.y - p.s, p.s * 2, p.s * 2); if (p.add) c.globalCompositeOperation = 'source-over'; break;
        case 'chunk': c.globalAlpha = Math.min(1, a * 3); c.save(); c.translate(p.x, p.y); c.rotate(p.r); c.fillStyle = p.c; c.strokeStyle = INK; c.lineWidth = 0.9; c.beginPath(); c.moveTo(-p.s, -p.s * 0.6); c.lineTo(p.s * 0.7, -p.s); c.lineTo(p.s, p.s * 0.5); c.lineTo(-p.s * 0.5, p.s); c.closePath(); c.fill(); if (p.s > 1.8) c.stroke(); c.restore(); break;
        case 'spark': c.globalAlpha = a; c.strokeStyle = p.c; c.lineWidth = p.s; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 2.4, p.y - p.vy * 2.4); c.stroke(); break;
        case 'conf': c.globalAlpha = Math.min(1, a * 3); c.save(); c.translate(p.x, p.y); c.rotate(p.r); c.scale(1, Math.cos(p.r * 2.3)); c.fillStyle = p.c; c.fillRect(-p.s, -p.s * 0.6, p.s * 2, p.s * 1.2); c.restore(); break;
        case 'drop': c.globalAlpha = Math.min(1, a * 2.5); c.fillStyle = p.c; c.beginPath(); c.ellipse(p.x, p.y, p.s, p.s * 1.25, Math.atan2(p.vy, p.vx) + 1.57, 0, 7); c.fill(); break;
        case 'ring': { const q = 1 - a; c.globalAlpha = a * 0.9; c.strokeStyle = p.c; c.lineWidth = (p.w || 6) * a; c.beginPath(); c.arc(p.x, p.y, p.s * (0.2 + 0.8 * (1 - (1 - q) ** 3)), 0, 7); c.stroke(); break; }
        case 'star': { c.globalAlpha = a; c.save(); c.translate(p.x, p.y); c.rotate(p.r); c.fillStyle = p.c; c.beginPath(); for (let i = 0; i < 10; i++) { const R = i & 1 ? p.s * 0.45 : p.s; c.lineTo(Math.cos((i / 10) * TAU) * R, Math.sin((i / 10) * TAU) * R); } c.closePath(); c.fill(); c.strokeStyle = INK; c.lineWidth = 0.8; c.stroke(); c.restore(); break; }
        case 'bubble': c.globalAlpha = Math.min(1, a * 2) * 0.8; c.strokeStyle = '#eaffff'; c.lineWidth = 1; c.beginPath(); c.arc(p.x, p.y, p.s, 0, 7); c.stroke(); break;
        case 'feather': c.globalAlpha = Math.min(1, a * 2); c.save(); c.translate(p.x, p.y); c.rotate(Math.sin(p.l * 0.08 + p.r)); c.fillStyle = p.c; c.strokeStyle = INK; c.lineWidth = 0.6; c.beginPath(); c.ellipse(0, 0, p.s * 2, p.s * 0.7, 0, 0, 7); c.fill(); c.stroke(); c.restore(); break;
        case 'text': { const q = Math.min(1, (p.L - p.l) / 9); c.globalAlpha = Math.min(1, a * 3); c.save(); c.translate(p.x, p.y); c.scale(q * (1 + 0.3 * Math.sin(q * 3.14)), q * (1 + 0.3 * Math.sin(q * 3.14))); c.font = `900 ${p.s}px "Arial Rounded MT Bold","Trebuchet MS",system-ui,sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = p.s * 0.28; c.strokeStyle = INK; c.strokeText(p.t, 0, 0); c.fillStyle = p.c; c.fillText(p.t, 0, 0); c.restore(); break; }
      }
    }
    c.globalAlpha = 1;
  }
}
