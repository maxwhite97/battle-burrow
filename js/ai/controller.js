// Setzt KI-Pläne in dieselben Eingaben um, die auch ein Mensch erzeugen würde (keine Sonderrechte).
import { think } from './think.js';
import { B } from '../entities/mole.js';
import { hitCircle } from '../physics/physics.js';

let worker = null, wid = 0; const waiting = new Map();
export const aiStats = { ms: 0, sims: 0, worker: false };
export function initWorker() {
  try {
    /*WORKER*/ worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); /*END*/
    worker.onmessage = (e) => { const f = waiting.get(e.data.id); waiting.delete(e.data.id); if (f) f(e.data.plan || null); };
    worker.onerror = () => { worker = null; aiStats.worker = false; for (const f of waiting.values()) f(null); waiting.clear(); };
    aiStats.worker = true;
  } catch { worker = null; }
}

export function gather(g, opt = {}) {
  const s = g.s, T = g.team, items = {};
  for (const it of Object.values(g.items)) if (!it.hidden && g.usable(it) && (it.ai || opt.all)) items[it.id] = { ...it, ammo: T.ammo[it.id] };
  return {
    me: s.mole, level: T.level, persona: T.persona, seed: (s.turn * 7919 + s.tick * 31 + (opt.salt || 0)) >>> 0, sides: s.teams.map((t) => t.side), items,
    moles: s.moles.map((m) => ({ id: m.id, team: m.team, x: m.x, y: m.y, hp: m.hp, alive: m.alive, ko: m.ko, cloak: m.cloak, shield: m.shield, shrink: m.shrink, frozen: m.frozen, aim: m.aim, dir: m.dir })),
    objs: s.objs.filter((o) => ['crate', 'barrel', 'mine', 'zone', 'decoy', 'target', 'star', 'captive', 'goal'].includes(o.k)).map((o) => ({ k: o.k, x: o.x, y: o.y, ct: o.ct, zt: o.zt, r: o.r, team: o.team })),
    w: { grav: s.grav, wind: s.wind, water: s.water, drag: g.w.drag, bouncy: g.w.bouncy, plats: g.w.plats.map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h })), zones: g.w.zones.map((z) => ({ zt: z.zt, x: z.x, y: z.y, r: z.r })) },
    noMove: opt.noMove, collected: opt.collected,
  };
}
function ask(g, opt, cb) {
  const st = gather(g, opt);
  if (worker && !g.syncAI) {
    const id = ++wid, mat = g.t.mat.slice().buffer; st.tw = g.t.w; st.th = g.t.h; st.mat = mat; waiting.set(id, cb); worker.postMessage({ id, st }, [mat]);
  } else { st.terrain = g.t; cb(think(st)); }
}

export class AIController {
  constructor(game) { this.g = game; this.turn = -1; this.st = 'idle'; }
  input() {
    const g = this.g, s = g.s, m = g.cur, out = { b: 0, a: null, c: null };
    if (!m || !m.alive) return out;
    if (s.phase === 'ready') { out.b = s.pt % 2 ? B.FIRE : 0; return out; }
    if (s.turn !== this.turn && s.phase === 'turn') { this.turn = s.turn; this.st = 'wait'; this.t = 0; this.rounds = 0; this.collected = 0; this.blocked = 0; this.shotAt = 0; }
    this.t++;
    if (s.phase === 'retreat') return this.retreat(m, out);
    if (s.phase !== 'turn') return out;
    if (s.pt > 60 * 40 || (g.rules.turnTime && s.timer < 50 && this.st !== 'charge')) { if (this.st !== 'skip') { this.st = 'skip'; out.c = [['skip']]; } return out; }
    switch (this.st) {
      case 'wait': if (this.t > 45 && m.g) this.ask({}); break;
      case 'thinking': if (this.t > 60 * 8) this.go('skip'); break;
      case 'walk': this.walk(m, out, () => { const p = this.plan; if (p.type === 'collect') { this.collected = 1; this.ask({ collected: 1 }); } else if (p.type === 'skip') { this.go('skip'); } else if (p.moved) this.ask({ noMove: 1, collected: 1 }); else this.go('aim'); }); break;
      case 'jet': this.jet(m, out); break;
      case 'aim': this.aim(m, out); break;
      case 'charge': {
        const p = this.plan; out.a = this.angle(p);
        if (!p.pow) { out.b = this.t % 24 === 2 ? B.FIRE : 0; if (this.t > 110) this.go('skip'); }
        else { out.b = s.charge < p.pow - 0.006 || this.t < 2 ? B.FIRE : 0; if (this.t > 200) this.go('skip'); }
        break;
      }
      case 'target': if (this.t === 30) out.c = [['tgt', this.plan.tx, this.plan.ty]]; if (this.t > 60) this.ask({ noMove: 1, collected: 1 }); break;
      case 'skip': if (this.t === 20) out.c = [['skip']]; if (this.t > 60) this.t = 0; break;
    }
    return out;
  }
  go(st) { this.st = st; this.t = 0; }
  angle(p) { return Math.atan2(-Math.sin(p.aim), (p.dir || this.g.cur.dir) * Math.cos(p.aim)); }
  ask(opt) {
    this.go('thinking'); const turn = this.turn; opt.salt = this.rounds;
    if (this.rounds++ > 4) return this.go('skip');
    ask(this.g, opt, (p) => {
      if (this.turn !== turn || this.st !== 'thinking') return;
      if (!p) return this.go('skip');
      aiStats.ms = p.ms || 0; aiStats.sims = p.sims || 0; this.plan = p; this.x0 = null;
      if (p.type === 'target') return this.go('aim');
      if (p.type === 'jet') return this.go('jet');
      const dx = p.x - this.g.cur.x; p.moved = Math.abs(dx) > 5; this.go(p.moved ? 'walk' : p.type === 'skip' ? 'skip' : p.type === 'collect' ? 'skip' : 'aim');
    });
  }
  safeAhead(m, d) { const g = this.g, x = m.x + d * 16; for (let y = m.y; y < m.y + 100; y += 3) if (g.t.solid(x, y)) return y < g.s.water - 8; return g.w.plats.some((p) => Math.abs(p.x - x) < p.w / 2 && p.y > m.y && p.y < m.y + 80); }
  walk(m, out, done) {
    const p = this.plan, dx = p.x - m.x, d = Math.sign(dx);
    if (Math.abs(dx) < 3 && m.g) return done();
    if (this.t > (p.cost || 60) * 1.6 + 160) return m.g ? done() : undefined;
    if (m.g && !this.safeAhead(m, d)) return done();
    out.b = d < 0 ? B.L : B.R;
    if (m.g && this.x0 != null && Math.abs(m.x - this.x0) < 0.3) { if (++this.blocked > 7) { out.b |= B.JUMP; this.blocked = 0; } } else this.blocked = 0;
    this.x0 = m.x;
  }
  jet(m, out) {
    const g = this.g, p = this.plan;
    if (this.t === 5) out.c = [['sel', 'jetpack']];
    if (this.t === 12) out.b = B.FIRE;
    if (this.t > 14) {
      if (!m.jet || this.t > 420) { if (m.g) { this.collected = 1; return this.ask({ collected: 1, noMove: 1 }); } if (this.t > 700) this.go('skip'); return; }
      const dx = p.x - m.x; let top = 1e9; for (let x = 0; x <= 70; x += 10) { const f = g.t.floor(m.x + Math.sign(dx) * x, 0); if (f > 0) top = Math.min(top, f); }
      const ty = Math.abs(dx) < 26 ? p.y - 4 : Math.min(top, p.y) - 45;
      if (Math.abs(dx) > 8) out.b |= dx < 0 ? B.L : B.R;
      if (m.y > ty || m.vy > 1.8) out.b |= B.U;
    }
  }
  aim(m, out) {
    const p = this.plan, g = this.g, it = g.items[p.item];
    if (this.t === 1 || g.team.sel !== p.item) { out.c = [['sel', p.item]]; if (this.t > 40) this.go('skip'); }
    if (it.fuseSel && this.t === 6) out.c = [['fuse', p.fuse || 3]];
    if (p.type === 'target') { if (this.t > 8) this.go('target'); return; }
    const want = this.angle(p), cur = Math.atan2(-Math.sin(m.aim), m.dir * Math.cos(m.aim)), k = Math.min(1, this.t / 36);
    out.a = p.dir && Math.sign(Math.cos(want)) !== m.dir ? want : cur + (want - cur) * k * k;
    if (this.t > 44) { out.a = want; if (g.team.sel === p.item) this.go('charge'); }
  }
  retreat(m, out) {
    const g = this.g, s = g.s;
    if (s.ctrl) { // Gummihuhn/Ente lenken und im richtigen Moment zünden
      const o = s.objs.find((x) => x.id === s.ctrl), e = o && g.nearestFoe(o, m.team, 2000);
      if (o && e) {
        const d = Math.hypot(e.x - o.x, e.y - o.y); out.b = e.x < o.x ? B.L : B.R;
        const mine = Math.min(...g.s.moles.filter((q) => q.alive && s.teams[q.team].side === s.teams[m.team].side).map((q) => Math.hypot(q.x - o.x, q.y - o.y)));
        if ((d < 26 || (d < 60 && o.age > 380)) && mine > 70 && s.tick % 3 === 0) out.b = B.FIRE;
        if (o.it === 'gummiente') { if (this.ox != null && Math.abs(o.x - this.ox) < 0.25 && s.tick % 5 === 0) out.b |= B.JUMP; this.ox = o.x; }
      }
      return out;
    }
    if (s.burst) { out.a = this.plan && this.angle(this.plan); return out; }
    let th = null, bd = 130; for (const o of s.objs) if (o.k === 'proj' || (o.k === 'mine' && o.team === m.team)) { const d = Math.hypot(o.x - m.x, o.y - m.y); if (d < bd) { bd = d; th = o; } }
    if (th && m.g) { const d = m.x < th.x ? -1 : 1; if (this.safeAhead(m, d)) { out.b = d < 0 ? B.L : B.R; if (hitCircle(g.w, m.x + d * 4, m.y - 5, 9)) out.b |= s.tick % 12 === 0 ? B.JUMP : 0; } }
    return out;
  }
}
