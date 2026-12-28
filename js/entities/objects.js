// Alle beweglichen/platzierten Objekte. Jede Art hat step(g,o) und optional busy(o) (verhindert Zugwechsel).
import { stepBody, preStep, hitCircle, solidAt } from '../physics/physics.js';
import { mr, B } from './mole.js';
import { clamp, rleDecode } from '../engine/util.js';

const CRATE = { r: 9, bounce: 0.2, fric: 0.4, buoy: 1.6 };
const HEAVY = { r: 10, bounce: 0.15, fric: 0.5, buoy: 1.3 };
const near = (g, o, r, f) => g.hash.query(o.x, o.y, r + 20, (m) => { if (m.alive && Math.hypot(m.x - o.x, m.y - o.y) < r + mr(m)) f(m); });
const gone = (g, o) => { if (o.x < -400 || o.x > g.t.w + 400 || o.y > g.t.h + 160) o.dead = 1; };
function sink(g, o, buoy) {
  if (!o.wet && o.y > g.w.water) { o.wet = 1; g.emit('splash', o.x, g.w.water, 0.6); }
  if (!buoy && o.y > g.w.water + 26) o.dead = 1;
}
/** Portale und Trampoline wirken auf Geschosse, Kisten und Figuren gleichermaßen. */
export function interact(g, o, r) {
  for (const p of g.fields) {
    if (p.k === 'portal') {
      if (Math.abs(o.x - p.x) < 13 + r * 0.4 && Math.abs(o.y - p.y) < 20 + r * 0.4) {
        if (o.pc > g.s.tick) { o.pc = g.s.tick + 12; continue; }
        const q = g.s.objs.find((z) => z.id === p.to);
        if (!q) continue;
        o.x = q.x; o.y = q.y; o.pc = g.s.tick + 40; o.rest = 0;
        if (o.alive) { o.g = 0; o.fy = o.y; }
        g.emit('warp', p.x, p.y, q.x, q.y);
        return;
      }
    } else if (p.k === 'tramp') {
      if (Math.abs(o.x - p.x) < 20 && Math.abs(o.y + r - p.y + 6) < 9 && (o.vy > 0.6 || (o.alive && o.g && o.walk))) {
        o.vy = -clamp(Math.abs(o.vy) * 1.02 + 1.2, 6.2, 11.5); o.y = p.y - r - 7; o.rest = 0; if (o.k && o.k !== 'proj' && (o.tb = (o.tb || 0) + 1) > 2) { o.vy *= 0.55; o.vx = (o.id % 2 ? 1 : -1) * 1.8; } // Kisten hüpfen nicht ewig
        if (o.alive) { o.g = 0; o.fy = o.y; o.vx = clamp(o.vx * 1.3, -3, 3); }
        p.hit = g.s.tick; g.emit('boing', p.x, p.y);
      }
    }
  }
}

const BEH = {
  chicken(g, o, p, c) {
    if (g.s.ctrl === o.id && g.bits & (B.L | B.R)) o.dir = g.bits & B.L ? -1 : 1;
    if (c) {
      if (Math.abs(c.x) > 0.72 && c.x * o.dir < 0) o.blk = (o.blk || 0) + 1;
      if (o.blk > 3) { o.dir *= -1; o.blk = 0; }
      o.vx = o.dir * 2.3; o.vy = o.blk ? -5 : -3; o.rest = 0;
      if (o.age % 3 === 0) g.emit('cluck', o.x, o.y);
    }
  },
  duck(g, o, p, c) {
    o.rest = 0;
    const b = g.s.ctrl === o.id ? g.bits : 0, sw = o.y > g.w.water - 4;
    if (b & (B.L | B.R)) { const d = b & B.L ? -1 : 1; o.dir = d; o.vx = clamp(o.vx + d * 0.3, -2, 2); if (c && Math.abs(c.x) > 0.45 && c.x * d < 0) o.vy = -1.7; }
    else o.vx *= 0.85;
    if (g.press & B.JUMP && b & B.JUMP && (c || sw)) { o.vy = -4.6; g.emit('cluck', o.x, o.y, 1); }
  },
  cheese(g, o, p, c) {
    o.rot = (o.rot || 0) + o.vx / o.r;
    o.vx = clamp(o.vx + Math.sign(o.vx || o.dir) * 0.035, -5, 5);
    if (c && o.age % 9 === 0) { g.carveFx(o.x, o.y + o.r * 0.5, o.r * 0.75); o.r = Math.max(9, o.r - 0.35); }
  },
  magnet(g, o) {
    if (o.age < 80) return;
    if (o.age % 6 === 0) g.emit('pull', o.x, o.y);
    const pull = (b, k) => { const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy); if (d > 210 || d < 6) return; b.vx += (dx / d) * k; b.vy += (dy / d) * k - 0.05; b.rest = 0; if (b.alive) { b.g = 0; b.tum = 1; b.fy = b.y; } };
    for (const m of g.s.moles) if (m.alive) pull(m, 0.17);
    for (const q of g.s.objs) if (q !== o && (q.k === 'crate' || q.k === 'mine' || q.k === 'barrel' || q.k === 'proj')) pull(q, 0.14);
  },
  gift(g, o, p, c) {
    if (!c) return;
    o.hops = (o.hops || 0) + 1;
    if (o.hops >= 4) return g.burst(o);
    g.fx(o.x, o.y, g.items[o.it].subfx, o);
    o.vy = -4.4; o.vx = (o.vx >= 0 ? 1 : -1) * 1.9; o.rest = 0; o.y -= 3;
  },
  tornado(g, o, p, c) {
    o.rest = 0; o.vx = o.dir * 1.75;
    if (c) o.vy = Math.abs(c.x) > 0.5 && c.x * o.dir < 0 ? -2.2 : 0.4;
    if (o.age % 3 === 0) g.emit('swirl', o.x, o.y);
    near(g, o, 26, (m) => {
      const k = 't' + m.id; if (o[k] > o.age) return; o[k] = o.age + 70;
      m.g = 0; m.tum = 1; m.fy = m.y - 200; m.vy = -7.4; m.vx = o.dir * 2.8 + g.rng.range(-1, 1);
      g.hurt(m, 16, o, 'tornado');
    });
    if (o.age > p.life * 60) o.dead = 1;
  },
  anvil(g, o, p, c) {
    o.vx = 0;
    if (c) { o.dig = (o.dig || 0) + 1; g.carveFx(o.x, o.y + 6, 27); o.vy = 4.5; g.emit('clang', o.x, o.y); if (o.dig > 6) g.burst(o); }
  },
  monster(g, o, p, c) {
    const e = g.nearestFoe(o, o.team, 900);
    if (c && o.age % 16 === 0) {
      const d = e ? Math.sign(e.x - o.x) || 1 : o.dir; o.dir = d; o.rest = 0;
      o.vx = d * 2; o.vy = Math.abs(c.x) > 0.5 || (e && e.y < o.y - 30) ? -4.8 : -2.4; o.y -= 1;
      g.emit('squish', o.x, o.y);
    }
    near(g, o, 14, (m) => { if (m.team === o.team || o.bite > o.age) return; o.bite = o.age + 42; m.vy = -2.6; m.vx = o.dir * 1.5; m.g = 0; g.hurt(m, 11, o, 'monster'); });
  },
  bee(g, o) {
    const e = g.nearestFoe(o, o.team, 700);
    if (o.age > 24 && e) { const dx = e.x - o.x, dy = e.y - o.y, d = Math.hypot(dx, dy) || 1; o.vx += (dx / d) * 0.17; o.vy += (dy / d) * 0.17; }
    o.vx += g.rng.range(-0.12, 0.12); o.vy += g.rng.range(-0.16, 0.12);
    const v = Math.hypot(o.vx, o.vy); if (v > 3.3) { o.vx *= 3.3 / v; o.vy *= 3.3 / v; }
  },
  disco(g, o, p) {
    if (o.age < 60) return;
    o.on = 1;
    if (o.age % 40 === 0) {
      g.emit('beat', o.x, o.y);
      for (const m of g.s.moles) if (m.alive && m.id !== o.mole && Math.hypot(m.x - o.x, m.y - o.y) < 135) {
        m.vy = -3.3; m.vx = g.rng.range(-1.5, 1.5); m.g = 0; m.tum = 0; m.fy = m.y; m.an = 'cheer'; m.at = g.s.tick; g.hurt(m, 4, o, 'disco');
      }
    }
  },
};

export const KINDS = {
  proj: {
    busy: () => true,
    step(g, o) {
      const it = g.items[o.it], p = it[o.d];
      o.age++;
      if (o.stuckTo) {
        const m = g.mole(o.stuckTo);
        if (m && m.alive) { o.x = m.x + o.sx; o.y = m.y + o.sy; } else { o.stuckTo = 0; o.stuck = 0; }
      } else if (o.stuck) { if (!hitCircle(g.w, o.x, o.y, o.r + 2)) o.stuck = 0; }
      else {
        preStep(o, p);
        const c = stepBody(g.w, o, p);
        if (p.beh && BEH[p.beh]) { BEH[p.beh](g, o, p, c); if (o.dead) return; }
        if (c) {
          if (c.sp > 1.1) g.emit('bounce', o.x, o.y, c.sp, o.it);
          if (p.impact) return g.burst(o);
          if (p.sticky) { o.stuck = 1; o.vx = o.vy = 0; g.emit('squish', o.x, o.y); }
        }
        interact(g, o, o.r);
      }
      // Treffer an Figuren und Objekten
      if (p.impact || p.pierce || p.sticky || p.trig) {
        let done = false;
        near(g, o, (p.trig || 0) + o.r, (m) => {
          if (done || (m.id === o.mole && o.age < (p.trig ? 40 : 16)) || o.stuck) return;
          if (p.pierce) {
            const k = 'h' + m.id; if (o[k] > o.age) return; o[k] = o.age + 45;
            if (m.id === o.mole && p.beh === 'boomerang') { o.dead = 1; g.emit('catch', m); return; }
            const v = Math.hypot(o.vx, o.vy) || 1; m.g = 0; m.tum = 1; m.fy = m.y;
            m.vx += (o.vx / v) * p.pierce.kb; m.vy += Math.min(-1.5, (o.vy / v) * p.pierce.kb * 0.5 - 2);
            g.hurt(m, p.pierce.dmg, o, o.it); g.emit('smack', o.x, o.y);
          } else if (p.sticky) { o.stuck = 1; o.stuckTo = m.id; o.sx = o.x - m.x; o.sy = o.y - m.y; o.vx = o.vy = 0; g.emit('squish', o.x, o.y); }
          else { done = true; g.burst(o); }
        });
        if (done || o.dead) return;
        for (const q of g.s.objs) if ((q.k === 'target' || q.k === 'decoy' || q.k === 'barrel') && !q.dead && o.age > 6 && Math.hypot(q.x - o.x, q.y - o.y) < o.r + 12) {
          if (p.pierce) { if (!o['q' + q.id]) { o['q' + q.id] = 1; g.hitObj(q, p.pierce.dmg, o); } } else if (!p.sticky) return g.burst(o);
        }
      }
      if (p.beh === 'boomerang' && o.age > 60) { const m = g.mole(o.mole); if (m && Math.hypot(m.x - o.x, m.y - o.y) < 20) { o.dead = 1; g.emit('catch', m); return; } }
      if (o.fuse && o.age >= o.fuse) return g.burst(o);
      if (p.life && o.age >= p.life * 60) return g.burst(o);
      if (o.age > 1500) o.dead = 1;
      sink(g, o, p.buoy); gone(g, o);
    },
  },
  crate: {
    busy: (o) => !o.rest && !o.wet,
    step(g, o) {
      o.age++;
      if (!o.landed) { o.vy = Math.min(o.vy, 1.7); }
      const c = stepBody(g.w, o, CRATE); if (c && !o.landed) { o.landed = 1; g.emit('thud', o, 2); }
      interact(g, o, 9); if (o.y > g.w.water) o.wet = 1;
      near(g, o, 11, (m) => { if (!o.dead && !m.ko) g.collect(m, o); });
      gone(g, o);
    },
  },
  mine: {
    busy: (o) => !!o.trig || !o.rest,
    step(g, o) {
      o.age++; stepBody(g.w, o, HEAVY); sink(g, o); gone(g, o);
      if (o.trig) { if (--o.trig <= 0) { o.dead = 1; g.fx(o.x, o.y, g.items.kichermine.fx, o); } else if (o.trig % 14 === 0) g.emit('giggle', o.x, o.y); return; }
      if (o.age > 200) near(g, o, 24, () => { if (!o.trig) { o.trig = 70; } });
    },
  },
  barrel: {
    busy: (o) => !!o.trig || (!o.rest && !o.wet),
    step(g, o) {
      stepBody(g.w, o, HEAVY); gone(g, o); sink(g, o, 1);
      if (o.trig && --o.trig <= 0) { o.dead = 1; g.fx(o.x, o.y, { r: 46, dmg: 40, kb: 6.5, stain: 13, look: 'fizz' }, o); }
    },
  },
  tramp: { step(g, o) { if (!hitCircle(g.w, o.x, o.y + 3, 6)) o.y += 2.4; gone(g, o); } },
  portal: { step() {} },
  zone: {
    step(g, o) { if (o.zt === 'gas' && g.s.tick % 9 === 0) g.emit('gas', o.x, o.y, o.r); },
  },
  peel: {
    step(g, o) {
      stepBody(g.w, o, CRATE); sink(g, o); gone(g, o);
      if (g.s.tick - o.born > 90) near(g, o, 3, (m) => {
        if (o.dead || !m.g || !m.walk) return; o.dead = 1; m.g = 0; m.tum = 1; m.vx = m.dir * 4.4; m.vy = -3; m.fy = m.y; g.hurt(m, 8, o, 'peel'); g.emit('slip', m);
      });
    },
  },
  decoy: { busy: (o) => !o.rest, step(g, o) { stepBody(g.w, o, HEAVY); sink(g, o); gone(g, o); } },
  tomb: { step(g, o) { stepBody(g.w, o, HEAVY); sink(g, o); } },
  target: { step(g, o) { if (o.mv) { o.x = o.bx + Math.sin(g.s.tick * 0.012 * (o.ms || 1)) * o.mv; } } },
  star: { step(g, o) { near(g, o, 12, (m) => { if (!o.dead && g.isHuman(m)) { o.dead = 1; g.emit('star', o.x, o.y); } }); } },
  captive: { step(g, o) { stepBody(g.w, o, HEAVY); near(g, o, 14, (m) => { if (!o.dead && g.isHuman(m)) { o.dead = 1; g.emit('rescue', o.x, o.y); } }); } },
  goal: { step(g, o) { near(g, o, 20, (m) => { if (g.isHuman(m)) o.reached = 1; }); } },
  plat: {
    step(g, o) {
      const px = o.x, py = o.y; o.t += 0.01 * (o.sp || 1);
      o.x = o.bx + Math.sin(o.t) * o.ax; o.y = o.by + Math.cos(o.t) * o.ay;
      const dx = o.x - px, dy = o.y - py;
      for (const m of g.s.moles) if (m.alive && Math.abs(m.x - px) < o.w / 2 + 5 && Math.abs(m.y + mr(m) - py) < 4 && m.vy >= -0.1) { if (!hitCircle({ t: g.t, plats: [] }, m.x + dx, m.y + dy, mr(m))) { m.x += dx; m.y += dy; } }
      for (const q of g.s.objs) if (q.rest && Math.abs(q.x - px) < o.w / 2 && Math.abs(q.y + (q.r || 9) - py) < 5) { q.x += dx; q.y += dy; }
    },
  },
  // Abgebrochenes Geländestück: fällt als Ganzes und wird beim Aufprall wieder Teil der Karte.
  clump: {
    busy: () => true,
    step(g, o) {
      o.age++;
      if (!o.px) { const d = rleDecode(o.data, o.w * o.h), px = []; for (let x = 0; x < o.w; x += 3) for (let y = o.h - 1; y >= 0; y--) if (d[y * o.w + x]) { px.push([x, y]); break; } Object.defineProperty(o, 'px', { value: px, enumerable: false }); }
      o.vy = Math.min(9, o.vy + 0.16 * Math.max(0.3, Math.abs(g.w.grav)));
      const n = Math.max(1, Math.ceil(o.vy));
      for (let i = 0; i < n; i++) {
        if (o.px.some(([x, y]) => solidAt(g.w, o.x + x, o.y + y + 1))) {
          o.dead = 1;
          if (o.vy > 6 && o.n < 900) { g.emit('crumble', o.x + o.w / 2, o.y + o.h / 2, o); return; }
          g.t.stamp(o.x, o.y, o.w, o.h, rleDecode(o.data, o.w * o.h)); g.emit('thud', { x: o.x + o.w / 2, y: o.y + o.h }, 5); return;
        }
        o.y += o.vy / n;
      }
      for (const m of g.s.moles) if (m.alive && !o['c' + m.id] && m.x > o.x - 4 && m.x < o.x + o.w + 4 && m.y > o.y && m.y < o.y + o.h + 10) { o['c' + m.id] = 1; if (o.vy > 2) { m.vx = m.x < o.x + o.w / 2 ? -2.5 : 2.5; m.vy = -1; m.g = 0; m.tum = 1; g.hurt(m, Math.min(30, 6 + Math.round((o.n / 260) * o.vy * 0.5)), null, 'clump'); } }
      if (o.y > g.t.h + 40 || o.y > g.w.water + 20) { o.dead = 1; g.emit('splash', o.x + o.w / 2, g.w.water, 1.5); }
    },
  },
};
