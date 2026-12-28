// Entscheidungsfindung der KI. Reine Funktion über einer Kopie des sichtbaren Spielzustands (läuft im Web Worker).
// Die KI nutzt dieselbe Physik wie das Spiel, kennt aber keine verborgenen Informationen (Zufall, getarnte Figuren).
import { RNG, clamp } from '../engine/util.js';
import { Terrain } from '../terrain/terrain.js';
import { stepBody, preStep, hitCircle, ray } from '../physics/physics.js';
import { walkStep, MR } from '../entities/mole.js';

// err: Zielfehler (rad), sims: Rechenbudget, walk: Laufweite, noise: Bewertungsrauschen
export const LEVELS = [
  { name: 'Anfänger', err: 0.17, sims: 60, walk: 60, noise: 22, spots: 1 },
  { name: 'Einfach', err: 0.1, sims: 130, walk: 110, noise: 14, spots: 2 },
  { name: 'Normal', err: 0.055, sims: 280, walk: 180, noise: 8, spots: 3 },
  { name: 'Fortgeschritten', err: 0.03, sims: 520, walk: 260, noise: 5, spots: 4 },
  { name: 'Schwer', err: 0.014, sims: 900, walk: 340, noise: 2, spots: 5 },
  { name: 'Experte', err: 0.005, sims: 1500, walk: 420, noise: 0.5, spots: 6 },
];
export const PERSONAS = {
  balanced: { name: 'Ausgewogen', foe: 1, self: 1.7, crate: 1, fun: 1, far: 0 },
  aggressive: { name: 'Draufgänger', foe: 1.25, self: 1.0, crate: 0.6, fun: 1.1, far: 0 },
  cautious: { name: 'Vorsichtig', foe: 0.95, self: 2.6, crate: 1.2, fun: 0.9, far: 0.01 },
  trickster: { name: 'Trickser', foe: 1, self: 1.5, crate: 1.1, fun: 1.6, far: 0 },
  collector: { name: 'Sammler', foe: 1, self: 1.8, crate: 2.2, fun: 1, far: 0 },
};

/** Erreichbare Standorte durch Laufen und Springen (Navigation auf der aktuellen Geländemaske). */
export function reach(w, m, max) {
  const out = [{ x: m.x, y: m.y, dir: 0, cost: 0 }], r = m.shrink > 0 ? 5 : MR;
  for (const dir of [-1, 1]) {
    const p = { x: m.x, y: m.y }; let jumps = 0, last = m.x;
    for (let i = 0; i < max; i++) {
      if (p.x < 24 || p.x > w.t.w - 24) break;
      if (!walkStep(w, p, dir, r)) {
        const q = { x: p.x, y: p.y, vx: dir * 1.95, vy: -4.1 }; let ok = false;
        for (let k = 0; k < 110; k++) { q.vy += 0.16 * w.grav; if (!hitCircle(w, q.x + q.vx, q.y, r)) q.x += q.vx; if (!hitCircle(w, q.x, q.y + q.vy, r)) q.y += q.vy; else if (q.vy > 0) { ok = true; break; } else q.vy = 0; }
        if (!ok || (q.x - p.x) * dir < 9 || q.y > w.water - 25 || ++jumps > 5) break;
        p.x = q.x; p.y = q.y; i += 30;
      } else if (!hitCircle(w, p.x, p.y + 2, r)) {
        let f = 0; while (f < 200 && !hitCircle(w, p.x, p.y + 1, r)) { p.y++; f++; }
        if (f > 105 / w.grav || p.y > w.water - 22) break;
      }
      if (Math.abs(p.x - last) >= 22) { last = p.x; out.push({ x: p.x, y: p.y, dir, cost: i }); }
    }
  }
  return out;
}

function simulate(w, it, d, q, fuse, foes, max = 420) {
  const p = it[d]; let near = 1e9;
  for (let k = 0; k < max; k++) {
    q.age++; preStep(q, p);
    const c = stepBody(w, q, p);
    if (q.x < -100 || q.x > w.t.w + 100 || q.y > w.water + 10) return { x: q.x, y: q.y, near, out: true };
    if (p.impact || p.sticky || p.pierce || p.trig) for (const m of foes) {
      const dd = Math.hypot(m.x - q.x, m.y - q.y); if (dd < near) near = dd;
      if (dd < q.r + MR + (p.trig || 0) && (!m.me || k > 16)) return { x: q.x, y: q.y, near, hit: m };
    }
    if (c && (p.impact || p.sticky || p.beh === 'gift')) return { x: q.x, y: q.y, near };
    if (fuse && q.age >= fuse) return { x: q.x, y: q.y, near };
    if (p.life && q.age >= p.life * 60) return { x: q.x, y: q.y, near, out: !!p.pierce };
  }
  return { x: q.x, y: q.y, near };
}

export function think(st) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const t = st.terrain || Terrain.from(st.t), w = { ...st.w, t }, L = LEVELS[clamp(st.level, 1, 6) - 1], P = PERSONAS[st.persona] || PERSONAS.balanced, rng = new RNG(st.seed);
  const me = st.moles.find((m) => m.id === st.me), side = st.sides[me.team];
  const all = st.moles.filter((m) => m.alive && !m.ko).map((m) => ({ ...m, me: m.id === st.me, foe: st.sides[m.team] !== side }));
  const foes = all.filter((m) => m.foe && !m.cloak);
  if (L !== LEVELS[5]) for (const o of st.objs) if (o.k === 'decoy' && st.sides[o.team] !== side) foes.push({ ...o, foe: true, hp: 60, fake: true });
  for (const o of st.objs) if (o.k === 'target') foes.push({ ...o, foe: true, hp: 1, fake: true });
  const items = st.items; let sims = 0; const max = L.sims * (st.boost || 1);
  const danger = me.y > w.water - 75 || st.objs.some((o) => (o.k === 'mine' || (o.k === 'zone' && o.zt === 'gas')) && Math.hypot(o.x - me.x, o.y - me.y) < 60);

  const spots = reach(w, me, st.noMove ? 0 : L.walk);
  // Kisten einsammeln
  const crates = st.objs.filter((o) => o.k === 'crate' || o.k === 'star' || o.k === 'captive' || o.k === 'goal'); let best = null;
  if (!st.noMove && !st.collected) {
    for (const c of crates) { const s = spots.find((p) => Math.hypot(p.x - c.x, p.y - c.y) < 26); if (s && s.cost < L.walk * 0.9 && P.crate * (c.ct === 'heal' && me.hp < 60 ? 2 : 1) * 14 > s.cost * 0.05 + rng.range(0, 8)) return { type: 'collect', x: c.x, dir: s.dir || Math.sign(c.x - me.x), cost: s.cost, ms: 0, sims }; }
    if (st.level >= 4 && items.jetpack) { const c = crates.filter((o) => Math.abs(o.x - me.x) < 460 && o.y < w.water - 30 && Math.abs(o.x - me.x) > 60).sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x))[0]; if (c && rng.chance(0.4 * P.crate)) return { type: 'jet', x: c.x, y: c.y, ms: 0, sims }; }
  }
  const consider = (o) => { o.score += rng.range(-1, 1) * L.noise - (items[o.item]?.ammo > 0 ? 3.5 : 0); if (items[o.item]?.cat === 'fun') o.score *= P.fun; if (!best || o.score > best.score) best = o; };
  /** Erwarteter Nutzen einer Explosion */
  const value = (x, y, f, from) => {
    const R = f.kbR || f.r * 1.7 + 10; let v = 0;
    const eff = (m, d) => { const k = 1 - d / R, dm = f.dmg * Math.min(1, k * 1.4) * (m.shrink ? 1.35 : 1) * (m.frozen ? 0.5 : 1) - (m.shield || 0) * 0.7; let g = Math.max(0, Math.min(dm, m.hp)) + (dm >= m.hp ? 28 : 0); const px = m.x + (m.x - x) * 0.6 + Math.sign(m.x - x) * f.kb * 14 * k, fl = w.t.floor(px, m.y - 30); if (f.kb * k > 2.4 && (fl < 0 || fl > w.water)) g += 32; if (f.freeze && d < f.freeze && !m.frozen) g += 14; return g; };
    for (const m of foes) { const d = Math.max(0, Math.hypot(m.x - x, m.y - y) - 7); if (d < R) v += eff(m, d) * P.foe * (m.fake ? 0.8 : 1); }
    for (const m of all) if (!m.foe) { const X = m.me ? from.x : m.x, Y = m.me ? from.y : m.y, d = Math.max(0, Math.hypot(X - x, Y - y) - 7); if (d < R + 6) v -= eff({ ...m, x: X, y: Y }, Math.min(d, R)) * P.self * (m.me ? 1.15 : 1) + 4; }
    for (const o of st.objs) if (o.k === 'barrel' && Math.hypot(o.x - x, o.y - y) < R && !f.nb) v += value(o.x, o.y, { r: 46, dmg: 40, kb: 6.5, nb: 1 }, from) * 0.8;
    return v;
  };
  const pick = []; for (let i = 0; i < L.spots; i++) pick.push(i === 0 ? spots[0] : spots[rng.int(0, spots.length - 1)]);
  const lobs = Object.values(items).filter((i) => i.ai === 'lob' && i.act === 'launch' && i.proj.beh !== 'disco');
  const shootable = [...foes, ...all.filter((m) => !m.foe)];
  const nearFoes = foes.slice().sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));

  const evalLob = (it, s, dir, aim, pow, fuse) => {
    sims++;
    const m = { x: s.x, y: s.y, dir, aim }, p = it.proj, c = Math.cos(aim) * dir, n = -Math.sin(aim), v = p.speed * pow, d = MR + p.r + 2;
    let x = s.x + c * d, y = s.y - 2 + n * d; if (hitCircle(w, x, y, p.r)) { x = s.x; y = s.y - 1; }
    const q = { x, y, vx: c * v, vy: n * v, r: p.r, age: 0, hx: m.x, hy: m.y };
    const fs = fuse ? fuse * 60 : it.fuse ? it.fuse * 60 : p.fuse ? p.fuse * 60 : 0;
    const e = simulate(w, it, 'proj', q, fs, shootable.map((o) => (o.me ? { ...o, x: s.x, y: s.y } : o)));
    let f = it.fx, sc = 0;
    if (p.pierce && !f) sc = e.hit ? (e.hit.foe ? p.pierce.dmg * P.foe : -p.pierce.dmg * P.self) : 0;
    else if (!e.out && f) { if (it.burst) f = { ...f, dmg: f.dmg * it.burst * 0.4, r: f.r * 1.5 }; else if (f.spawn && it.subfx) f = { ...f, dmg: f.dmg + it.subfx.dmg * 0.9, r: f.r * 1.2 }; sc = f.r ? value(e.x, e.y, f, s) : 0; }
    let md = 1e9; for (const o of foes) md = Math.min(md, Math.hypot(o.x - e.x, o.y - e.y));
    return { type: 'fire', item: it.id, dir, aim, pow, fuse, x: s.x, wdir: s.dir, cost: s.cost, score: sc - s.cost * 0.008 + (P.far ? Math.min(6, md * 0) : 0), md, ex: e.x, ey: e.y };
  };
  if (foes.length) for (const s of pick) {
    if (sims > max) break;
    // Wurfgeschosse: grobe Abtastung, dann lokale Verfeinerung der besten Kandidaten
    const per = Math.max(10, Math.floor(max / L.spots / Math.max(1, Math.min(lobs.length, 5)))), used = lobs.slice().sort(() => rng.next() - 0.5).slice(0, 5);
    for (const it of used) {
      let top = [];
      for (let i = 0; i < per * 0.6; i++) {
        const e = rng.pick(nearFoes.slice(0, 5)), dir = e.x < s.x ? -1 : 1, o = evalLob(it, s, rng.chance(0.93) ? dir : -dir, rng.range(-0.35, 1.45), rng.range(0.25, 1), it.fuseSel ? rng.int(1, 4) : 0);
        o.rank = o.score * 3 - Math.min(400, o.md) * 0.1; top.push(o);
      }
      top.sort((a, b) => b.rank - a.rank); top = top.slice(0, 3);
      for (let i = 0; i < per * 0.4; i++) { const b = top[i % top.length], k = 1 - i / (per * 0.4), o = evalLob(it, s, b.dir, clamp(b.aim + rng.range(-0.16, 0.16) * k, -1.4, 1.5), clamp(b.pow + rng.range(-0.1, 0.1) * k, 0.1, 1), b.fuse); o.rank = o.score * 3 - Math.min(400, o.md) * 0.1; if (o.rank > b.rank) top[i % top.length] = o; }
      for (const o of top) consider(o);
    }
    for (const it of Object.values(items)) {
      if (it.ai === 'ray') for (const e of nearFoes.slice(0, 4)) {
        const dx = e.x - s.x, dy = e.y - s.y + 2, d = Math.hypot(dx, dy); if (d > it.ray.range) continue;
        if (ray(w, s.x + (dx / d) * 8, s.y - 2 + (dy / d) * 8, dx / d, dy / d, d - 14) >= d - 15 && !all.some((o) => !o.foe && !o.me && Math.abs((o.x - s.x) * dy - (o.y - s.y) * dx) / d < 14 && (o.x - s.x) * dx + (o.y - s.y) * dy > 0 && Math.hypot(o.x - s.x, o.y - s.y) < d))
          consider({ type: 'fire', item: it.id, dir: dx < 0 ? -1 : 1, aim: Math.asin(clamp(-dy / d, -1, 1)), pow: 0, x: s.x, wdir: s.dir, cost: s.cost, score: Math.min(e.hp + 20, it.ray.dmg * (it.shots || 1) + (it.ray.shrink ? 10 : 0)) * P.foe * (e.fake ? 0.7 : 1) - s.cost * 0.008 });
      } else if (it.ai === 'melee') { for (const p of spots) for (const e of foes) if (Math.hypot(e.x - p.x, e.y - p.y) < it.melee.range - 7) { const dir = e.x < p.x ? -1 : 1; consider({ type: 'fire', item: it.id, dir, aim: 0.55, pow: 0, x: p.x, wdir: p.dir, cost: p.cost, score: (it.melee.dmg + 14 + (w.t.floor(e.x + dir * 150, e.y - 90) < 0 ? 35 : 0)) * P.foe * (e.fake ? 0.5 : 1) - p.cost * 0.01 }); } }
      else if (it.ai === 'strike' && s === pick[0]) for (const e of foes) { const f = w.t.floor(e.x, 0); if (f < 0 || f > e.y - 4) { const v = it.proj.pierce ? it.proj.pierce.dmg + 8 : value(e.x, e.y, { ...it.fx, dmg: it.fx.dmg * 1.7 }, me); consider({ type: 'target', item: it.id, tx: e.x, ty: e.y, score: v - 4 }); } }
      else if (it.ai === 'walker') for (const e of foes) { const dx = e.x - s.x, d = Math.abs(dx); if (d > 60 && d < 420 && Math.abs(e.y - s.y) < 95 && !e.fake) consider({ type: 'fire', item: it.id, dir: dx < 0 ? -1 : 1, aim: 0.1, pow: 0, x: s.x, wdir: s.dir, cost: s.cost, score: (d < 260 ? 34 : 24) * P.foe - (all.some((o) => !o.foe && !o.me && (o.x - s.x) * dx > 0 && Math.abs(o.x - s.x) < d) ? 30 : 0) }); }
    }
  }
  const attack = best ? best.score : -99;
  if (items.heilpaket && me.hp < 55) consider({ type: 'fire', item: 'heilpaket', dir: 0, aim: me.aim, pow: 0, x: me.x, cost: 0, score: 34 + (55 - me.hp) * 0.5 });
  if (items.schild && !me.shield && attack < 14) consider({ type: 'fire', item: 'schild', dir: 0, aim: me.aim, pow: 0, x: me.x, cost: 0, score: 13 * P.self * 0.6 });
  if (items.kichermine && foes.some((e) => !e.fake && Math.hypot(e.x - me.x, e.y - me.y) < 60)) consider({ type: 'fire', item: 'kichermine', dir: 0, aim: 0, pow: 0, x: me.x, cost: 0, score: 15 });
  if (items.teleporter && (danger || attack < 3)) {
    let b = null; for (let i = 0; i < 40; i++) { const x = rng.range(60, w.t.w - 60), f = w.t.floor(x, 0); if (f < 60 || f > w.water - 90) continue; const y = f - 14; if (hitCircle(w, x, y, MR)) continue; const nf = Math.min(...foes.map((e) => Math.hypot(e.x - x, e.y - y)), 9999), sc = (w.water - y) * 0.03 + Math.min(nf, 300) * 0.03; if (!b || sc > b.sc) b = { x, y, sc }; }
    if (b) consider({ type: 'target', item: 'teleporter', tx: b.x, ty: b.y, score: danger ? 30 + L.err * -40 : 8 });
  }
  let plan = best;
  if (!plan || plan.score < -6) { const s = spots.slice().sort((a, b) => a.y - b.y)[0]; plan = { type: 'skip', x: s.x, dir: s.dir, wdir: s.dir, cost: s.cost, score: 0 }; }
  if (plan.type === 'fire') { const g = () => (rng.next() + rng.next() + rng.next() - 1.5) / 1.5; plan.aim = clamp(plan.aim + g() * L.err * 1.6, -1.5, 1.5); if (plan.pow) plan.pow = clamp(plan.pow + g() * L.err * 1.1, 0.08, 1); }
  plan.sims = sims; plan.ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  return plan;
}
