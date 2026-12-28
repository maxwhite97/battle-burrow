// Verbindet Simulation, Eingabequellen (Mensch, KI, Netz, Replay) und Aufzeichnung.
import { Game } from './game.js';
import { AIController } from '../ai/controller.js';
import { clone } from './util.js';

export const slimCfg = (cfg) => { const { map, ...r } = cfg; return clone(r); };
const same = (p, i) => p && !p[3] && !i.c && p[1] === (i.b || 0) && p[2] === (i.a ?? null);

export class Match {
  /** opt: {input, snap, net, replay} */
  constructor(data, cfg, opt = {}) {
    this.data = data; this.cfg = cfg; this.opt = opt; this.g = new Game(data, cfg, opt.snap); this.ai = new AIController(this.g); this.input = opt.input; this.net = opt.net; this.replay = opt.replay || null; this.fi = 0; this.fn = 0; this.frames = [];
    this.rec = !this.replay && cfg.special !== 'sandbox' && !(this.net && !this.net.host); this.start = this.rec ? this.g.snapshot() : null; this.acc = 0; this.speed = 1;
  }
  localTurn() { const T = this.g.team; return !this.replay && T && T.ctrl === 'human' && (!this.net || T.owner === this.net.me); }
  source() {
    const g = this.g, T = g.team; if (this.localTurn()) return this.input ? this.input.get() : { b: 0 }; this.input?.idle(); if (g.s.phase === 'over' || !T) return { b: 0 };
    if (this.net && T.owner && T.ctrl === 'human') return this.net.remote(T.owner); return this.ai.input();
  }
  /** Ein Simulationsschritt; false, wenn (Netz/Replay) gerade keine Daten vorliegen. */
  tick() {
    let inp;
    if (this.replay) { const f = this.replay.frames[this.fi]; if (!f) return false; inp = { b: f[1], a: f[2], c: f[3] }; if (++this.fn >= f[0]) { this.fi++; this.fn = 0; } }
    else if (this.net && !this.net.host) { if (this.localTurn()) this.net.sendInput(this.input.get()); else this.input?.idle(); inp = this.net.next(this.g); if (!inp) return false; }
    else { inp = this.source(); if (inp.a != null) inp.a = Math.round(inp.a * 1e4) / 1e4; inp = { b: inp.b || 0, a: inp.a ?? null, c: inp.c || null }; if (this.rec) { const p = this.frames.at(-1); if (same(p, inp)) p[0]++; else this.frames.push([1, inp.b, inp.a, inp.c]); } }
    this.g.step(inp); if (this.net) this.net.after(this.g, inp, this); return true;
  }
  /** Lässt Echtzeit verstreichen; liefert den Interpolationsanteil. */
  advance(ms, before) { this.acc = Math.min(this.acc + (ms * this.speed * 60) / 1000, 8); let n = 0; const extra = this.net && !this.net.host ? Math.min(4, Math.floor(this.net.buffer.length / 12)) : 0; this.acc += extra; while (this.acc >= 1 && n < 12) { before?.(); this.acc -= 1; n++; if (!this.tick()) { this.acc = 0; break; } } this.steps = n; return Math.min(1, this.acc); }
  replayData(name) { return { name, date: Date.now(), cfg: slimCfg(this.cfg), snap: this.start, frames: this.frames, ticks: this.g.s.tick, world: this.g.world.id }; }
}
