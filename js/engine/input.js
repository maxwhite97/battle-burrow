// Tastatur, Maus, Touch und Gamepad -> einheitlicher Eingabedatensatz {b: Tastenbits, a: Zielwinkel, c: Befehle}
import { B } from '../entities/mole.js';

export class Input {
  constructor(canvas, settings, R) { this.cv = canvas; this.set = settings; this.R = R; this.keys = new Set(); this.hit = new Set(); this.vb = 0; this.q = []; this.aim = null; this.mouse = null; this.fire = false; this.on = {}; this.enabled = false; this.pts = new Map(); this.gpPrev = []; this.gb = 0; this.last = 'key'; this.bind(); }
  is(a) { return this.set.binds[a].some((k) => this.keys.has(k) || this.hit.has(k)); }
  cmd(...c) { this.q.push(c); }
  target() { const g = this.g; return g && g.s.phase === 'turn' && !g.s.fired && g.items[g.team.sel].use === 'target'; }
  bind() {
    addEventListener('keydown', (e) => { if (!this.enabled || e.target.matches?.('input,select,textarea')) return; const acts = Object.keys(this.set.binds).filter((a) => this.set.binds[a].includes(e.code)); if (acts.length || /^Digit[1-5]$/.test(e.code)) e.preventDefault(); if (e.repeat) return; this.keys.add(e.code); this.hit.add(e.code); this.last = 'key'; const d = /^Digit([1-5])$/.exec(e.code); if (d) this.cmd('fuse', +d[1]); for (const a of acts) this.on[a]?.(); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.fire = false; this.vb = 0; });
    const c = this.cv, xy = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return; const [x, y] = xy(e); this.pts.set(e.pointerId, { x, y, x0: x, y0: y, b: e.button, mv: 0 }); try { c.setPointerCapture(e.pointerId); } catch {} this.last = e.pointerType === 'touch' ? 'touch' : 'mouse'; if (this.on.press?.(x, y, e)) { this.pts.get(e.pointerId).own = 1; return; }
      if (e.pointerType !== 'touch') { this.mouse = [x, y]; if (e.button === 0 && this.set.mouse) { if (this.target()) this.tgt(x, y); else { this.point(x, y); this.fire = this.tap = true; } } } else this.mouse = [x, y];
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.enabled) return; const [x, y] = xy(e), p = this.pts.get(e.pointerId); if (e.pointerType !== 'touch') { this.mouse = [x, y]; if (!p || p.b === 0) { if (p?.own) { this.on.drag?.(x, y); return; } this.moved = 1; } }
      if (!p) return; const dx = x - p.x, dy = y - p.y; p.mv += Math.abs(dx) + Math.abs(dy); if (p.own) { p.x = x; p.y = y; this.on.drag?.(x, y); return; }
      if (e.pointerType === 'touch') { if (this.pts.size === 2) { const o = [...this.pts.entries()].find(([k]) => k !== e.pointerId)[1], a = Math.hypot(p.x - o.x, p.y - o.y), b = Math.hypot(x - o.x, y - o.y); if (a > 10) this.R.cam.zoomBy(b / a); this.R.cam.pan(dx / 2, dy / 2); } else if (p.mv > 10) this.R.cam.pan(dx, dy); } else if (p.b !== 0 && p.mv > 6) this.R.cam.pan(dx, dy); p.x = x; p.y = y;
    });
    const up = (e) => { const p = this.pts.get(e.pointerId); this.pts.delete(e.pointerId); if (!p || !this.enabled) return; if (p.own) { this.on.release?.(); return; } if (e.pointerType === 'touch') { if (p.mv < 12 && this.target()) this.tgt(p.x, p.y); } else if (p.b === 0) this.fire = false; else if (p.b === 2 && p.mv < 7) this.on.inv?.(); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { if (!this.enabled) return; e.preventDefault(); this.R.cam.zoomBy(Math.exp(-e.deltaY * 0.0011)); }, { passive: false });
  }
  tgt(x, y) { const [wx, wy] = this.R.cam.toWorld(x, y); this.cmd('tgt', Math.round(wx), Math.round(wy)); }
  point(x, y) { const m = this.g?.cur; if (!m) return; const [wx, wy] = this.R.cam.toWorld(x, y); if (Math.hypot(wx - m.x, wy - m.y) > 12) this.aim = Math.round(Math.atan2(wy - m.y + 2, wx - m.x) * 1e4) / 1e4; }
  pad() {
    const p = [...(navigator.getGamepads?.() || [])].find(Boolean); this.gb = 0; if (!p) return; const b = p.buttons.map((x) => x.pressed), ed = (i) => b[i] && !this.gpPrev[i], [x, y, rx, ry] = p.axes; if (b.some(Boolean) || Math.abs(x) > 0.4) this.last = 'pad';
    if (x < -0.35 || b[14]) this.gb |= B.L; if (x > 0.35 || b[15]) this.gb |= B.R; if (y < -0.5 || b[12] || ry < -0.4) this.gb |= B.U; if (y > 0.5 || b[13] || ry > 0.4) this.gb |= B.D; if (b[0]) this.gb |= B.JUMP; if (b[2] || b[7]) this.gb |= B.FIRE;
    if (ed(3)) this.on.inv?.(); if (ed(9)) this.on.pause?.(); if (ed(4)) this.on.cycle?.(-1); if (ed(5)) this.on.cycle?.(1); if (ed(8)) this.on.next?.(); if (ed(1)) this.on.cam?.(); if (this.target() && (b[2] || b[7]) && !this.gpPrev[2] && !this.gpPrev[7]) { this.tgt(this.R.cam.vw / 2, this.R.cam.vh / 2); } if (this.target() && Math.hypot(rx, ry) > 0.25) this.R.cam.pan(-rx * 9, -ry * 9); this.gpPrev = b;
  }
  get() {
    this.pad(); let b = this.vb | this.gb; for (const [a, v] of [['left', B.L], ['right', B.R], ['up', B.U], ['down', B.D], ['fire', B.FIRE], ['jump', B.JUMP]]) if (this.is(a)) b |= v; if (this.fire || this.tap) b |= B.FIRE; this.tap = false; this.hit.clear(); // sehr kurze Klicks gehen nicht verloren
    if (this.moved && this.set.mouse && this.mouse && this.last === 'mouse' && !(b & (B.U | B.D))) { this.point(...this.mouse); } this.moved = 0; const o = { b, a: this.aim, c: this.q.length ? this.q : null }; this.aim = null; this.q = []; return o;
  }
  idle() { this.tap = false; this.hit.clear(); this.q = []; this.aim = null; this.fire = false; this.pad(); }
}
