// Deterministische Spielsimulation. Kein DOM, kein Rendering: Ausgabe nur über Ereignisse (emit).
// Der gesamte Zustand liegt als reine Daten in `s` + Terrain und ist dadurch speicher-, sende- und abspielbar.
import { RNG, Emitter, SpatialHash, clamp, clone } from './util.js';
import { Terrain } from '../terrain/terrain.js';
import { generate } from '../terrain/generator.js';
import { hitCircle, solidAt, G } from '../physics/physics.js';
import { stepMole, mr, B, freeSpot, MR } from '../entities/mole.js';
import { KINDS, interact } from '../entities/objects.js';

export const SEC = 60;
const NOIN = { b: 0 };
const deepRules = (d, r) => ({ ...d, ...r, ev: { ...d.ev, ...(r?.ev || {}) } });

export class Game extends Emitter {
  /** data = {items, worlds, defaults}; cfg = Spielkonfiguration; snap = optionaler Schnappschuss */
  constructor(data, cfg, snap) {
    super();
    this.data = data; this.cfg = cfg; this.items = clone(data.items);
    this.rules = deepRules(data.defaults, cfg.rules || {});
    this.hash = new SpatialHash(96); this.fields = []; this.bits = 0; this.press = 0;
    this.w = { t: null, grav: 1, wind: 0, water: 9999, plats: [], zones: [], drag: 0, bouncy: 0 };
    if (snap) { this.restore(snap); return; }
    const map = cfg.map || generate({ seed: cfg.seed, ...cfg.gen }, data.worlds);
    this.t = map.terrain ? map.terrain : Terrain.from(map.t);
    this.world = data.worlds.find((w) => w.id === map.world) || data.worlds[0];
    this.rng = new RNG(cfg.seed || 1);
    const R = this.rules;
    this.s = {
      tick: 0, world: map.world, water: map.water, waterT: map.water, wind: 0, windT: 0,
      grav: (this.world.grav || 1) * (R.grav || 1) * (map.grav || 1), weather: map.weather || this.world.weather,
      round: 1, turn: 0, phase: 'intro', pt: 0, after: '', quiet: 0, timer: 0, tp: -1, team: 0, mole: 0, charge: 0, fuse: 3, shots: 0, fired: 0, burst: null,
      ctrl: 0, clicks: [], ang: 0, wallSel: '', drill: 0, pb: 0, teams: [], moles: [], objs: [], nid: 100, decos: map.decos || [], goal: clone(cfg.goal || { type: 'ko' }), got: 0, winner: null, wave: 1, sd: 0, stats: {},
    };
    this.baseWater = map.water; this.s.baseWater = map.water;
    if (map.wind != null) this.s.windFix = map.wind;
    this.setupTeams(cfg.teams, map.spawns);
    for (const o of [...(map.objs || []), ...(cfg.objs || [])]) this.addMapObj(o);
    if (R.ev.mech) this.initMech();
    this.newWind(); this.sync();
  }

  setupTeams(teams, spawns) {
    const s = this.s, R = this.rules, sp = spawns.slice();
    // Startpunkte deterministisch mischen, Teams abwechselnd verteilen
    if (!this.cfg.fixedSpawns) for (let i = sp.length - 1; i > 0; i--) { const j = this.rng.int(0, i); [sp[i], sp[j]] = [sp[j], sp[i]]; }
    let k = 0;
    teams.forEach((t, ti) => {
      const ammo = {};
      for (const it of Object.values(this.items)) {
        let n = it.ammo;
        if (R.infinite) n = -1; else if (R.random) n = this.rng.chance(0.4) ? this.rng.int(1, 3) : 0; else if (n > 0) n = Math.max(1, Math.round(n * R.ammo));
        ammo[it.id] = n;
      }
      if (R.random) ammo.farbball = ammo.huepfball = -1;
      if (R.items) for (const id in ammo) ammo[id] = R.items[id] ?? 0;
      if (t.ammo) Object.assign(ammo, t.ammo);
      s.teams.push({ id: ti, name: t.name, color: t.color, side: t.side ?? ti, ctrl: t.ctrl, level: t.level || 3, persona: t.persona || 'balanced', owner: t.owner || 0, ammo, last: -1, sel: Object.keys(ammo).find((i) => ammo[i]) || 'farbball', dmg: 0, kos: 0, out: 0 });
      const n = t.size || R.teamSize;
      for (let i = 0; i < n; i++) {
        const r = t.roster[i % t.roster.length], p = (t.spawns && t.spawns[i]) || sp[k++ % sp.length];
        this.addMole(ti, r, p[0], p[1], t.hp || R.hp);
      }
    });
  }
  addMole(team, r, x, y, hp) {
    const s = this.s, m = { id: s.nid++, team, name: r.name, look: r.look || {}, voice: r.voice || 0, x, y, vx: 0, vy: 0, dir: x > this.t.w / 2 ? -1 : 1, aim: 0.35, hp, max: hp, alive: true, ko: 0, g: 0, fy: y, tum: 0, walk: 0, shield: 0, shT: 0, frozen: 0, shrink: 0, cloak: 0, boost: 0, chute: 0, jet: 0, rope: null, boss: r.boss || 0, an: '', at: 0 };
    const w = { t: this.t, plats: [], zones: [] };
    if (hitCircle(w, x, y, MR)) { const f = freeSpot({ ...w, water: s.water }, x, y, MR, 300); if (f) { m.x = f.x; m.y = f.y; } }
    m.fy = m.y; s.moles.push(m); return m;
  }
  addMapObj(o) {
    const base = { x: 0, y: 0, vx: 0, vy: 0, r: 9, age: 0 };
    if (o.k === 'plat') return this.add({ ...base, w: 70, h: 10, t: 0, ax: 80, ay: 0, sp: 1, ...o, bx: o.x, by: o.y });
    if (o.k === 'crate') return this.add({ ...base, ct: 'item', ...o });
    if (o.k === 'portal' && o.x2 != null) return this.portals(o.x, o.y, o.x2, o.y2, 999);
    return this.add({ ...base, turns: 999, hp: 1, born: 0, ...o, bx: o.x, by: o.y });
  }
  add(o) { o.id = this.s.nid++; this.s.objs.push(o); return o; }
  portals(x, y, x2, y2, turns) {
    const a = this.add({ k: 'portal', x, y, r: 16, turns, c: 0 }), b = this.add({ k: 'portal', x: x2, y: y2, r: 16, turns, c: 1 });
    a.to = b.id; b.to = a.id;
  }
  initMech() {
    const k = this.world.mech, r = this.rng, W = this.t.w;
    const drop = (o) => { for (let i = 0; i < 30; i++) { const x = r.range(80, W - 80), y = this.t.floor(x, 0); if (y > 40 && y < this.s.water - 10 && !this.s.moles.some((m) => Math.abs(m.x - x) < 40)) return this.addMapObj({ ...o, x, y: y - (o.dy ?? 9) }); } };
    if (k === 'movers') for (let i = 0; i < 2; i++) this.addMapObj({ k: 'plat', x: W * (0.3 + 0.4 * i), y: this.s.water * r.range(0.25, 0.45), ax: 130, ay: 0, sp: 1, t: i * 2 });
    if (k === 'barrels') for (let i = 0; i < 9; i++) drop({ k: 'barrel' });
    if (k === 'shrooms') for (let i = 0; i < 5; i++) drop({ k: 'tramp', shroom: 1, dy: 8 });
    if (k === 'telefields') this.randomPortals();
    if (k !== 'barrels' && k !== 'lowgrav') for (let i = 0; i < 3; i++) drop({ k: 'barrel' });
    if (this.rules.ev.crates) for (let i = 0; i < 2; i++) drop({ k: 'crate', ct: 'item', dy: 12, landed: 1 });
  }
  randomPortals() {
    const p = [];
    for (let i = 0; i < 60 && p.length < 2; i++) { const x = this.rng.range(100, this.t.w - 100), y = this.t.floor(x, 0); if (y > 60 && y < this.s.water - 20 && (!p.length || Math.abs(p[0][0] - x) > 300)) p.push([x, y - 22]); }
    if (p.length === 2) { this.portals(...p[0], ...p[1], this.s.teams.length * 3); this.emit('news', 'Zwei Teleportfelder flackern auf!', 'portal'); }
  }

  // ------------------------------------------------ Hilfen
  sync() {
    const s = this.s, w = this.w;
    w.t = this.t; w.grav = s.grav; w.wind = s.wind; w.water = s.water; w.drag = this.world.drag || 0; w.bouncy = this.world.bouncy || 0;
    w.plats = s.objs.filter((o) => o.k === 'plat'); w.zones = s.objs.filter((o) => o.k === 'zone'); this.fields = s.objs.filter((o) => o.k === 'portal' || o.k === 'tramp');
    this.hash.clear(); for (const m of s.moles) if (m.alive) this.hash.add(m);
  }
  mole(id) { return this.s.moles.find((m) => m.id === id); }
  get cur() { return this.mole(this.s.mole); }
  get team() { return this.s.teams[this.s.team]; }
  isHuman(m) { return this.s.teams[m.team].side === this.s.teams[0].side; }
  living(ti) { return this.s.moles.filter((m) => m.team === ti && m.alive && !m.ko); }
  teamHp(ti) { return this.s.moles.reduce((a, m) => a + (m.team === ti && m.alive ? Math.max(0, m.hp) : 0), 0); }
  nearestFoe(o, team, max) {
    let b = null, bd = max; const side = this.s.teams[team]?.side;
    for (const m of this.s.moles) { if (!m.alive || m.ko || m.cloak || this.s.teams[m.team].side === side) continue; const d = Math.hypot(m.x - o.x, m.y - o.y); if (d < bd) { bd = d; b = m; } }
    return b;
  }
  newWind() { const s = this.s, k = this.world.noWind ? 0 : this.rules.windMax * (this.world.mech === 'sandstorm' && this.rules.ev.mech ? 1.8 : 1); s.windT = s.windFix != null ? s.windFix : this.rules.ev.wind ? Math.round(this.rng.range(-1, 1) * k * 20) / 20 : 0; if (this.rules.wind0 != null) s.windT = this.rules.wind0; }

  // ------------------------------------------------ Schaden & Explosion
  hurt(m, dmg, src, type) {
    const s = this.s;
    if (!m.alive || m.ko || dmg <= 0 || s.phase === 'over') return;
    if (src && src.mole) { const a = this.mole(src.mole); if (a && a.shrink > 0) dmg *= 0.6; }
    if (m.shrink > 0) dmg *= 1.35;
    if (m.frozen) dmg *= 0.5;
    dmg = Math.max(1, Math.round(dmg));
    if (m.shield > 0) { const a = Math.min(m.shield, dmg); m.shield -= a; dmg -= a; this.emit('shieldhit', m, a); if (!dmg) return; }
    m.hp -= dmg; m.an = 'hurt'; m.at = s.tick;
    const st = src && s.teams[src.team];
    if (st && st.side !== s.teams[m.team].side) st.dmg += dmg;
    this.emit('hurt', m, dmg, src, type);
    if (m.hp <= 0) { m.hp = 0; m.ko = 1; if (st && st.side !== s.teams[m.team].side) st.kos++; this.emit('ko', m, src, type); }
    if (m.id === s.mole && s.phase === 'turn' && !s.fired && type !== 'gas') { this.endTurn(); }
  }
  drown(m) {
    m.alive = false; m.hp = 0; m.rope = null; m.jet = 0; const src = this.lastSrc && this.s.tick - this.lastSrc.t < 400 ? this.lastSrc : null;
    if (src) { const st = this.s.teams[src.team]; if (st && st.side !== this.s.teams[m.team].side && !m.ko) st.kos++; }
    this.emit('drown', m, src);
    if (m.id === this.s.mole && this.s.phase === 'turn') this.endTurn();
  }
  explode(x, y, f, src) {
    const s = this.s, R = f.kbR || f.r * 1.7 + 10;
    this.emit('boom', x, y, f, src);
    this.lastSrc = src && src.team != null ? { team: src.team, it: src.it, t: s.tick } : this.lastSrc;
    const c = this.t.carve(x, y, f.r); if (c.n) this.emit('debris', x, y, f.r, c.mats);
    for (const m of s.moles) {
      if (!m.alive) continue;
      const dx = m.x - x, dy = m.y - y, d = Math.max(0, Math.hypot(dx, dy) - 7);
      if (d > R) continue;
      const k = 1 - d / R, l = Math.hypot(dx, dy - 8) || 1, kb = f.kb * (0.4 + 0.6 * k) * (m.boss ? 0.45 : 1) * (m.shrink > 0 ? 1.3 : 1);
      m.vx += (dx / l) * kb; m.vy += ((dy - 8) / l) * kb - 0.8; m.g = 0; m.tum = 1; m.fy = m.y; m.rope = null; m.jet = 0;
      if (f.freeze && d < f.freeze) { m.frozen = 1; this.emit('frozen', m); }
      this.hurt(m, f.dmg * Math.min(1, k * 1.4), src, 'boom');
    }
    for (const o of s.objs) {
      if (o.dead || (src && o.id === src.id)) continue;
      const d = Math.hypot(o.x - x, o.y - y); if (d > R) continue;
      if (o.k === 'target' || o.k === 'barrel' || o.k === 'decoy') this.hitObj(o, f.dmg, src);
      else if (o.k === 'mine') o.trig ||= 20;
      if (['crate', 'mine', 'barrel', 'decoy', 'captive', 'tomb'].includes(o.k)) { const k = (1 - d / R) * f.kb * 0.7, l = Math.max(1, d); o.vx += ((o.x - x) / l) * k; o.vy += ((o.y - y) / l) * k - 1; o.rest = 0; }
    }
    if (c.n) for (const q of this.t.detach(x, y, f.r)) { this.add({ k: 'clump', vx: 0, vy: 0, age: 0, ...q }); this.emit('crack', x, y); }
  }
  hitObj(o, dmg, src) {
    if (o.dead) return;
    if (o.k === 'barrel') { if (!o.trig) o.trig = 14 + (o.id % 5) * 5; if (src?.team != null) { o.team = src.team; } }
    else if (o.k === 'target') { o.dead = 1; this.emit('target', o.x, o.y, src); }
    else if (o.k === 'decoy') { o.dead = 1; this.fx(o.x, o.y, this.items.koeder.fx, o); }
  }
  carveFx(x, y, r) { const c = this.t.carve(x, y, r, false); if (c.n) this.emit('debris', x, y, r, c.mats); return c.n; }
  /** Führt eine komplette Wirkungsbeschreibung (fx aus items.json) aus. */
  fx(x, y, f, src) {
    if (!f) return;
    if (f.r > 0) this.explode(x, y, f, src); else this.emit('puff', x, y, f);
    if (f.stain) this.t.splat(x, y, f.stainR || f.r * 1.35, f.stain === 'team' ? 1 + ((src?.team ?? 0) % 8) : f.stain);
    if (f.zone) this.add({ k: 'zone', x, y, ...f.zone, turns: f.zone.turns + 1, team: src?.team });
    if (f.spawn && src?.it) for (let i = 0; i < f.spawn.n; i++) {
      const a = f.spawn.up ? -Math.PI / 2 + ((i + 0.5) / f.spawn.n - 0.5) * 2.2 : (i / f.spawn.n) * Math.PI * 2;
      this.spawn(src.it, f.spawn.d, x, y - 6, Math.cos(a) * f.spawn.v, Math.sin(a) * f.spawn.v * this.rng.range(0.8, 1.15), src.team, src.mole);
    }
    if (f.peels) for (let i = 0; i < f.peels; i++) this.add({ k: 'peel', x, y: y - 8, vx: this.rng.range(-2.6, 2.6), vy: this.rng.range(-3.6, -2), r: 5, age: 0, born: this.s.tick, team: src?.team, turns: 24 });
  }
  burst(o) { if (o.dead) return; o.dead = 1; const it = this.items[o.it]; this.fx(o.x, o.y, o.d === 'sub' ? it.subfx : it.fx, o); if (this.s.ctrl === o.id) this.s.ctrl = 0; }
  spawn(it, d, x, y, vx, vy, team, mole, extra) {
    const p = this.items[it][d];
    return this.add({ k: 'proj', it, d, x, y, vx, vy, r: p.r, dir: vx < 0 ? -1 : 1, age: 0, team, mole, hx: x, hy: y, ...extra });
  }

  // ------------------------------------------------ Kisten
  dropCrate(ct, x) {
    const s = this.s; let X = x;
    if (X == null) for (let i = 0; i < 40; i++) { X = this.rng.range(70, this.t.w - 70); const y = this.t.floor(X, 0); if (y > 0 && y < s.water - 12) break; }
    this.emit('cratedrop', X, ct);
    return this.add({ k: 'crate', ct, x: X, y: -30, vx: 0, vy: 0, r: 9, age: 0 });
  }
  collect(m, o) {
    o.dead = 1; const T = this.s.teams[m.team];
    if (o.ct === 'heal') { m.hp += 30; this.emit('news', `${m.name} futtert ein Heilpaket: +30`, 'heilpaket'); }
    else {
      let id = o.item; if (!id) { const pool = Object.values(this.items).filter((i) => i.ammo > 0); id = this.rng.pick(pool).id; }
      const n = o.n || 1; if (T.ammo[id] !== -1) T.ammo[id] = (T.ammo[id] || 0) + n;
      this.emit('news', `${m.name} findet: ${this.items[id].name}`, id);
    }
    m.an = 'cheer'; m.at = this.s.tick; this.emit('collect', m, o);
  }

  // ------------------------------------------------ Gegenstände benutzen
  dirv(m) { return [m.dir * Math.cos(m.aim), -Math.sin(m.aim)]; }
  /** Anfangsposition und -geschwindigkeit eines Geschosses; gemeinsam mit der KI genutzt. */
  static muzzle(w, m, it, pow) {
    const p = it.proj, c = m.dir * Math.cos(m.aim), s = -Math.sin(m.aim), v = p.speed * pow, d = MR + p.r + 2;
    let x = m.x + c * d, y = m.y - 2 + s * d;
    if (hitCircle(w, x, y, p.r)) { x = m.x; y = m.y - 1; }
    return { x, y, vx: c * v, vy: s * v, r: p.r, age: 0, hx: m.x, hy: m.y };
  }
  usable(it) { const T = this.team; return T && T.ammo[it.id] !== 0 && (!it.delay || this.rules.infinite || this.s.round > it.delay); }
  useItem(m, it, pow, tx, ty) {
    const s = this.s, T = this.team, act = it.act;
    if (!this.usable(it)) { this.emit('deny', m, it); return false; }
    let ctrl = 0;
    if (act === 'launch' || act === 'random') {
      let real = it; if (act === 'random') { real = this.items[this.rng.pick(it.pool)]; this.emit('news', `Überraschung: ${real.name}!`, real.id); }
      if (real.burst) s.burst = { it: real.id, n: real.burst, gap: 0, pow };
      else {
        const q = Game.muzzle(this.w, m, real, it.use === 'charge' ? pow : 1);
        if (real.control || real.ai === 'walker') { q.vx = m.dir * real.proj.speed; q.vy = -1.5; q.y = m.y - 3; }
        const o = this.spawn(real.id, 'proj', q.x, q.y, q.vx, q.vy, m.team, m.id, { hx: m.x, hy: m.y });
        if (real.fuse) o.fuse = Math.round((real.fuseSel ? s.fuse : real.fuse) * SEC);
        if (real.control) ctrl = o.id;
      }
    } else if (act === 'ray') this.fireRay(m, it);
    else if (act === 'melee') this.melee(m, it);
    else if (act === 'strike') {
      const k = it.strike, g = G * s.grav * (it.proj.g ?? 1), H = ty + 60, tt = (-k.vy + Math.sqrt(k.vy * k.vy + 2 * g * H)) / g;
      for (let i = 0; i < k.n; i++) this.spawn(it.id, 'proj', tx + (i - (k.n - 1) / 2) * k.gap - k.vx * m.dir * tt, -60 - i * 26, k.vx * m.dir, k.vy, m.team, m.id);
    } else if (act === 'teleport') {
      if (hitCircle(this.w, tx, ty, mr(m)) || ty > s.water - 5 || tx < 5 || tx > this.t.w - 5 || ty < -40) { this.emit('deny', m, it); return false; }
      this.emit('warp', m.x, m.y, tx, ty); m.x = tx; m.y = ty; m.vx = m.vy = 0; m.g = 0; m.fy = ty;
    } else if (act === 'portal') {
      if (solidAt(this.w, tx, ty)) { this.emit('deny', m, it); return false; }
      s.clicks.push([tx, ty]); this.emit('click', tx, ty); if (s.clicks.length < 2) return false;
      for (const o of s.objs) if (o.k === 'portal' && o.own) o.dead = 1;
      this.portals(...s.clicks[0], ...s.clicks[1], s.teams.length * 3); for (const o of s.objs.slice(-2)) o.own = 1; s.clicks = [];
    } else if (act === 'wall') {
      const k = it.wall; if (Math.hypot(tx - m.x, ty - m.y) > k.range) { this.emit('deny', m, it); return false; }
      this.t.beam(tx, ty, k.len, k.thick, s.ang, k.mat); this.emit('build', tx, ty);
    } else if (act === 'place') {
      const k = it.place, x = m.x + m.dir * 18; let y = m.y; for (let i = 0; i < 14 && hitCircle(this.w, x, y, 5); i++) y -= 2;
      this.add({ x, y, vx: 0, vy: 0, age: 0, hp: 1, ...k, team: m.team, mole: 0, it: it.id, look: m.look, turns: k.turns || 999, born: s.tick });
    } else if (act === 'shield') { m.shield = it.power; m.shT = 2 * s.teams.length; }
    else if (act === 'heal') { m.hp += it.power; for (const o of s.moles) if (o !== m && o.alive && s.teams[o.team].side === T.side && Math.hypot(o.x - m.x, o.y - m.y) < 110) { o.hp += it.power / 2; this.emit('healed', o, it.power / 2); } this.emit('healed', m, it.power); }
    else if (act === 'cloak') m.cloak = 2 * s.teams.length;
    else if (act === 'boost') m.boost = 1;
    else if (act === 'chute') m.chute = 1;
    else if (act === 'wind') { s.windT = clamp(-s.windT * 1.25 || (this.rng.chance(0.5) ? 0.5 : -0.5), -2, 2); this.emit('news', 'Der Wind dreht!', 'windumkehrer'); }
    else if (act === 'jet') { m.jet = it.jet.fuel * SEC; m.vy = -1.5; m.g = 0; }
    else if (act === 'drill') s.drill = it.drill.time * SEC;
    else if (act === 'rope') { if (!this.shootRope(m, it)) { this.emit('use', m, it, pow); return false; } }
    else if (act === 'switch') { const l = this.living(m.team).filter((x) => !x.frozen); if (l.length < 2) { this.emit('deny', m, it); return false; } const n = l[(l.indexOf(m) + 1) % l.length]; s.mole = n.id; T.last = s.moles.filter((x) => x.team === m.team).indexOf(n); this.emit('active', n); }
    m.an = 'fire'; m.at = s.tick; m.cloak = act === 'cloak' ? m.cloak : it.endsTurn === false ? m.cloak : 0;
    this.emit('use', m, it, pow, tx, ty);
    // Verbrauch
    const free = (it.shots || it.charges) && s.shots > 0;
    if (!free) { if (T.ammo[it.id] > 0) T.ammo[it.id]--; s.shots = it.shots || it.charges || 1; }
    s.shots--;
    if (it.endsTurn !== false && s.shots <= 0) { s.fired = 1; s.ctrl = ctrl; this.phase('retreat'); s.timer = this.rules.retreat * SEC; }
    else if (it.shots && s.shots > 0) T.ammo[it.id] === 0 && (T.ammo[it.id] = 0);
    if (it.endsTurn === false && s.shots <= 0 && T.ammo[it.id] === 0) T.sel = Object.keys(T.ammo).find((i) => T.ammo[i]) || T.sel;
    return true;
  }
  shootRope(m, it) {
    const [dx, dy] = this.dirv(m), k = it.rope;
    for (let d = 14; d < k.max; d += 2) {
      const x = m.x + dx * d, y = m.y + dy * d;
      if (solidAt(this.w, x, y)) { if (!this.t.solid(x, y)) return false; m.rope = { pts: [[x, y, 0]], len: d, max: k.max, swing: k.swing }; m.g = 0; m.vy -= 0.6; this.emit('hook', x, y); return true; }
    }
    this.emit('ropemiss', m, dx * k.max, dy * k.max); return false;
  }
  fireRay(m, it) {
    const [dx, dy] = this.dirv(m), k = it.ray, x0 = m.x + dx * 8, y0 = m.y - 2 + dy * 8;
    let d = 0, hit = null;
    for (; d < k.range && !hit; d += 3) {
      const x = x0 + dx * d, y = y0 + dy * d; if (d > 4 && solidAt(this.w, x, y)) break;
      for (const o of this.s.moles) if (o !== m && o.alive && Math.hypot(o.x - x, o.y - y) < k.r + mr(o) - 3) { hit = o; break; }
      if (!hit) for (const o of this.s.objs) if (!o.dead && ['target', 'barrel', 'decoy', 'mine'].includes(o.k) && Math.hypot(o.x - x, o.y - y) < k.r + 7) { hit = o; break; }
    }
    const x = x0 + dx * d, y = y0 + dy * d; this.emit('ray', x0, y0, x, y, k.look, m);
    const src = { team: m.team, mole: m.id, it: it.id }; this.lastSrc = { team: m.team, it: it.id, t: this.s.tick };
    if (hit && hit.hp != null && !hit.k) { hit.vx += dx * k.kb; hit.vy += dy * k.kb - 1.6; hit.g = 0; hit.tum = 1; hit.fy = hit.y; this.hurt(hit, k.dmg, src, it.id); if (k.shrink) { hit.shrink = k.shrink * this.s.teams.length; this.emit('shrunk', hit); } }
    else if (hit) { if (hit.k === 'mine') hit.trig ||= 10; else this.hitObj(hit, k.dmg, src); }
    else if (d < k.range) this.carveFx(x, y, 9);
  }
  melee(m, it) {
    const [dx, dy] = this.dirv(m), k = it.melee, src = { team: m.team, mole: m.id, it: it.id }; let n = 0;
    this.lastSrc = { team: m.team, it: it.id, t: this.s.tick };
    for (const o of this.s.moles) if (o !== m && o.alive && Math.hypot(o.x - m.x, o.y - m.y) < k.range && (o.x - m.x) * m.dir > -6) { o.vx += dx * k.kb; o.vy += dy * k.kb - 2; o.g = 0; o.tum = 1; o.fy = o.y; n++; this.hurt(o, k.dmg, src, it.id); }
    for (const o of this.s.objs) if (!o.dead && Math.hypot(o.x - m.x, o.y - m.y) < k.range && (o.x - m.x) * m.dir > -6) { if (o.k === 'target' || o.k === 'decoy' || o.k === 'barrel') this.hitObj(o, k.dmg, src); if (['crate', 'mine', 'barrel', 'captive'].includes(o.k)) { o.vx += dx * k.kb * 0.8; o.vy += dy * k.kb * 0.8 - 1; o.rest = 0; n++; } }
    this.emit('smack', m.x + dx * 18, m.y + dy * 18, n);
  }

  // ------------------------------------------------ Zugablauf
  phase(p) { this.s.phase = p; this.s.pt = 0; this.s.quiet = 0; this.emit('phase', p); }
  settle(after) { this.s.after = after; this.phase('settle'); }
  endTurn() {
    const s = this.s; if (s.phase === 'over') return;
    const m = this.cur; if (m) { m.rope = null; m.jet = 0; m.boost = 0; m.walk = 0; }
    s.charge = 0; s.drill = 0; s.ctrl = 0; s.clicks = []; s.timer = 0; this.settle('resolve');
  }
  startTurn(first) {
    const s = this.s, n = s.teams.length;
    if (!first) this.afterTurn();
    if (this.checkEnd()) return;
    let k = 0;
    for (; k < n; k++) { s.team = (s.team + 1) % n; if (s.team === 0 && !first) { s.round++; this.emit('round', s.round); } if (this.living(s.team).length) break; }
    const T = this.team, all = s.moles.filter((m) => m.team === s.team); let pick = null;
    for (let i = 1; i <= all.length; i++) { const m = all[(T.last + i + all.length) % all.length]; if (m.alive && !m.ko && !m.frozen) { pick = m; T.last = all.indexOf(m); break; } }
    s.turn++; s.fired = 0; s.shots = 0; s.charge = 0; s.pb = 0; s.burst = null;
    if (!pick) { for (const m of all) m.frozen = 0; this.emit('news', `${T.name} ist komplett eingefroren und setzt aus.`, 'eisball'); s.mole = 0; return this.settle('events'); }
    s.mole = pick.id; pick.an = ''; this.newWind();
    if (!this.usable(this.items[T.sel])) T.sel = Object.keys(T.ammo).find((i) => this.usable(this.items[i])) || 'farbball';
    this.phase(this.rules.handover && T.ctrl !== 'ai' && s.teams.filter((t) => t.ctrl !== 'ai').length > 1 ? 'ready' : 'turn');
    s.timer = this.rules.turnTime * SEC; this.emit('active', pick);
  }
  afterTurn() {
    const s = this.s;
    for (const m of s.moles) { if (m.team === s.team) m.frozen = m.frozen > 0 && m.id !== s.mole ? m.frozen - 1 : m.frozen; if (m.shT > 0 && --m.shT === 0) m.shield = 0; if (m.shrink > 0) m.shrink--; if (m.cloak > 0) m.cloak--; m.chute = 0; m.boost = 0; }
    for (const o of s.objs) if (o.turns != null && o.turns < 999 && --o.turns <= 0) { o.dead = 1; this.emit('puff', o.x, o.y, { look: 'dust' }); }
    if (s.sd && this.rules.ev.water !== null) for (const m of s.moles) if (m.alive && !m.boss && m.hp > 5 && m.team === s.team) m.hp -= 4;
  }
  /** Ereignisse zwischen den Zügen. */
  events() {
    const s = this.s, R = this.rules, ev = R.ev, r = this.rng, mech = ev.mech ? this.world.mech : '', last = s.team === s.teams.length - 1;
    for (const o of s.objs) if (o.k === 'zone' && o.zt === 'gas') for (const m of s.moles) if (m.alive && Math.hypot(m.x - o.x, m.y - o.y) < o.r + 6) { this.hurt(m, o.dmg, o, 'gas'); this.emit('sneeze', m); }
    if (last && s.round + 1 >= R.sdRound && !s.sd) { s.sd = 1; this.emit('sudden'); this.emit('news', 'SUDDEN DEATH! Das Wasser steigt!', 'wasserballon'); }
    if ((s.sd || ev.water) && last) s.waterT -= R.waterRise * (s.sd ? 1 : 0.5);
    if (mech === 'tide' && last) s.waterT += s.round % 2 ? -34 : 34;
    if (ev.crates && r.chance(R.crateProb * (mech === 'armory' ? 2 : 1))) this.dropCrate('item');
    if (ev.heal && r.chance(R.crateProb * 0.4)) this.dropCrate('heal');
    if (ev.grav && last && r.chance(0.35)) { s.grav = r.pick([0.45, 0.7, 1, 1, 1.35]) * (this.world.grav || 1); this.emit('news', `Schwerkraft jetzt bei ${Math.round(s.grav * 100)} %`, 'gravblase'); }
    if (ev.weather && last && r.chance(0.2)) { s.weather = r.pick([this.world.weather, 'none', 'rain', 'snow', 'leaves', 'dust']); }
    if (ev.movers && last && r.chance(0.3) && this.w.plats.length < 5) { this.addMapObj({ k: 'plat', x: r.range(200, this.t.w - 200), y: r.range(120, s.water * 0.6), ax: r.range(40, 140), ay: r.range(0, 60) }); this.emit('news', 'Eine Schwebeplattform taucht auf.', 'bruecke'); }
    if ((ev.portals && last && r.chance(0.3)) || (mech === 'telefields' && last && s.round % 3 === 0)) if (this.fields.filter((f) => f.k === 'portal').length < 4) this.randomPortals();
    if (ev.gifts && r.chance(0.25)) { this.spawn('geschenkbox', 'proj', r.range(150, this.t.w - 150), -30, r.range(-1, 1), 1, null, 0); this.emit('news', 'Vorsicht, Flugpost!', 'geschenkbox'); }
    if ((mech === 'quake' && last && s.round % 3 === 0) || (ev.quake && last && r.chance(0.2))) {
      this.emit('quake'); this.emit('news', 'Die Erde bebt!', 'tunnelbohrer');
      for (const m of s.moles) if (m.alive && m.g) { m.vx = r.range(-2.4, 2.4); m.vy = r.range(-3.6, -2.2); m.g = 0; m.fy = m.y; m.tum = 1; }
      for (let i = 0; i < 4; i++) { const x = r.range(100, this.t.w - 100), y = this.t.floor(x); if (y > 0) for (const q of (this.carveFx(x, y, r.range(14, 30)), this.t.detach(x, y, 30))) this.add({ k: 'clump', vx: 0, vy: 0, age: 0, ...q }); }
    }
    if ((mech === 'eruption' || mech === 'avalanche') && last && s.round % 3 === 0) {
      this.emit('news', mech === 'eruption' ? 'Der Vulkan spuckt!' : 'Achtung, Lawine!', mech === 'eruption' ? 'zuckermeteor' : 'eisball'); this.emit('quake');
      for (let i = 0; i < 6; i++) this.spawn(mech === 'eruption' ? '_lava' : '_schnee', 'proj', r.range(100, this.t.w - 100), -40 - i * 60, r.range(-1.5, 1.5), 3, null, 0);
    }
    this.sync();
  }
  sides() { const s = new Set(); for (const m of this.s.moles) if (m.alive && !m.ko) s.add(this.s.teams[m.team].side); return s; }
  checkEnd() {
    const s = this.s, g = s.goal, me = s.teams[0].side; let win;
    const alive = this.sides(), sp = this.cfg.special;
    if (sp === 'training' || sp === 'sandbox') { if (!alive.size) win = -1; else return false; }
    if (g.type === 'ko' || g.type === 'boss') { if (alive.size <= 1) win = alive.size ? [...alive][0] : -1; }
    else if (!alive.has(me)) win = -2;
    else if (g.type === 'survive') { if (s.round > g.n) win = me; }
    if (win == null && sp === 'survival' ) {}
    if (win != null && sp === 'survival' && alive.has(me)) { this.nextWave(); return false; }
    if (win == null && g.type !== 'ko' && g.type !== 'boss' && g.type !== 'survive' && g.rounds && s.round > g.rounds) win = -2;
    if (win == null && s.round > this.rules.maxRounds) { const h = s.teams.map((t) => [t.side, this.teamHp(t.id)]).sort((a, b) => b[1] - a[1]); win = h[0][1] === h[1]?.[1] ? -1 : h[0][0]; }
    if (win == null) return false;
    this.finish(win); return true;
  }
  finish(win) {
    const s = this.s; if (s.phase === 'over') return;
    s.winner = win; this.phase('over');
    for (const m of s.moles) if (m.alive && s.teams[m.team].side === win) { m.an = 'cheer'; m.at = s.tick; }
    this.emit('over', win);
  }
  nextWave() {
    const s = this.s, foe = 1; s.wave++;
    const n = Math.min(8, 1 + Math.ceil(s.wave * 0.7)), T = s.teams[foe]; T.level = Math.min(6, 1 + Math.floor(s.wave / 2));
    s.moles = s.moles.filter((m) => m.alive || m.team !== foe);
    for (let i = 0; i < n; i++) {
      let x = 0, y = -1; for (let k = 0; k < 60; k++) { x = this.rng.range(60, this.t.w - 60); y = this.t.floor(x, 0); if (y > 20 && y < s.water - 16 && !s.moles.some((m) => m.alive && Math.hypot(m.x - x, m.y - y) < 90)) break; }
      const r = this.cfg.teams[1].roster[i % this.cfg.teams[1].roster.length]; this.addMole(foe, r, x, Math.max(20, y - 12), 40 + s.wave * 8);
    }
    for (const m of s.moles) if (m.team === 0 && m.alive) m.hp = Math.min(m.max + 50, m.hp + 15);
    this.dropCrate('heal'); this.emit('wave', s.wave); this.emit('news', `Welle ${s.wave} rollt an!`, 'schild');
  }
  goalTick() {
    const s = this.s, g = s.goal; if (s.phase === 'over' || s.phase === 'intro') return;
    const left = (k) => s.objs.filter((o) => o.k === k && !o.dead).length;
    if ((g.type === 'collect' && !left('star')) || (g.type === 'targets' && !left('target')) || (g.type === 'rescue' && !left('captive')) || (g.type === 'reach' && s.objs.some((o) => o.k === 'goal' && o.reached))) return this.finish(s.teams[0].side);
    if (g.time && s.tick > g.time * SEC + 90) return this.finish(-2);
  }

  // ------------------------------------------------ Befehle (Teil des Eingabestroms)
  command(c) {
    const s = this.s, T = this.team, m = this.cur, k = c[0], turn = s.phase === 'turn' && m && m.alive;
    if (k === 'sel' && turn && !s.fired && this.items[c[1]] && T.ammo[c[1]] && !(s.shots > 0 && this.items[T.sel].endsTurn !== false)) { T.sel = c[1]; s.shots = 0; s.charge = 0; s.clicks = []; const it = this.items[c[1]]; if (it.act === 'wall') s.ang = it.wall.ang; if (it.fuseSel) s.fuse = it.fuse; this.emit('select', it); }
    else if (k === 'fuse') { s.fuse = clamp(c[1] | 0, 1, 5); this.emit('fuse', s.fuse); }
    else if (k === 'tgt' && turn && !s.fired) { const it = this.items[T.sel]; if (it.use === 'target') { if (it.act === 'strike') m.dir = c[1] < m.x ? -1 : 1; this.useItem(m, it, 1, c[1], c[2]); } }
    else if (k === 'skip' && turn) { this.emit('skip', m); this.endTurn(); }
    else if (k === 'pick' && turn && !s.fired && (this.rules.pick || this.cfg.special === 'sandbox') && s.pt < 60 * 600) { const l = this.living(s.team).filter((x) => !x.frozen), n = c[1] ? l.find((x) => x.id === c[1]) : l[(l.indexOf(m) + 1) % l.length]; if (n && !m.rope && !m.jet) { s.mole = n.id; this.emit('active', n); } }
    else if (k === 'quit') { for (const x of s.moles) if (x.team === c[1]) { x.ko = 1; x.hp = 0; } if (s.phase === 'turn' || s.phase === 'ready') this.endTurn(); }
    else if (k === 'sb' && this.cfg.special === 'sandbox') this.sandbox(c);
  }
  sandbox(c) {
    const s = this.s;
    if (c[1] === 'grav') s.grav = c[2]; else if (c[1] === 'wind') { s.windFix = c[2]; s.windT = c[2]; s.wind = c[2]; }
    else if (c[1] === 'dig') this.t.cut(c[2], c[3], c[4]); else if (c[1] === 'fill') this.t.fill(c[2], c[3], c[4], c[5]);
    else if (c[1] === 'mole') { const T = this.cfg.teams[c[2]]; if (T && s.moles.filter((m) => m.alive).length < 64) this.addMole(c[2], T.roster[s.moles.length % T.roster.length], c[3], c[4], 100); }
    else if (c[1] === 'move') { const m = this.mole(c[2]); if (m) { m.x = c[3]; m.y = c[4]; m.vx = m.vy = 0; m.g = 0; m.fy = m.y; } }
    else if (c[1] === 'obj') this.addMapObj({ ...c[2] });
    else if (c[1] === 'ai') s.teams.forEach((t, i) => { if (i) t.ctrl = c[2] ? 'ai' : 'human'; });
    else if (c[1] === 'water') { s.water = s.waterT = c[2]; }
    else if (c[1] === 'param') { const it = this.items[c[2]]; if (it) { let o = it; for (const p of c[3].slice(0, -1)) o = o[p]; o[c[3].at(-1)] = c[4]; } }
  }

  // ------------------------------------------------ Simulationsschritt
  step(inp = NOIN) {
    const s = this.s; s.tick++; s.pt++;
    this.sync();
    this.bits = inp.b || 0; this.press = this.bits & ~s.pb;
    if (s.phase === 'intro' && s.pt > 80) { s.team = -1; this.startTurn(true); }
    if (inp.c) for (const c of inp.c) this.command(c);
    if (s.phase === 'ready' && (this.press || s.pt > 60 * 20)) { this.phase('turn'); this.press = 0; }
    const m = this.cur, active = m && m.alive && !m.ko && (s.phase === 'turn' || s.phase === 'retreat');
    if (active) this.control(m, inp);
    const bits = active && !s.ctrl ? this.bits : 0, press = active && !s.ctrl ? this.press : 0;
    s.pb = this.bits;
    // Zeitblasen: im Inneren läuft nur jeder vierte Tick
    const slow = (o) => s.tick & 3 && this.w.zones.some((z) => z.zt === 'time' && z !== o && (o.x - z.x) ** 2 + (o.y - z.y) ** 2 < z.r * z.r);
    for (const q of s.moles) {
      if (!q.alive || slow(q)) continue;
      const me = q === m && active; let b = me ? bits : 0;
      if (me && this.items[this.team.sel].act === 'wall' && !m.jet && !m.rope) b &= ~(B.U | B.D);
      stepMole(this, q, b, me ? press : 0);
      if (q.alive) interact(this, q, mr(q));
    }
    for (let i = 0; i < s.objs.length; i++) { const o = s.objs[i]; if (!o.dead && !(o.k !== 'zone' && slow(o))) KINDS[o.k].step(this, o); }
    if (s.objs.some((o) => o.dead)) { if (s.ctrl && !s.objs.some((o) => o.id === s.ctrl && !o.dead)) s.ctrl = 0; s.objs = s.objs.filter((o) => !o.dead); }
    s.water += clamp(s.waterT - s.water, -0.35, 0.35); s.wind += (s.windT - s.wind) * 0.03;
    if (s.water < s.baseWater - 40 && s.tick % 30 === 0) for (const o of s.objs) if (o.k === 'tramp' && o.y > s.water + 10) o.dead = 1;
    if (s.tick % 20 === 0 && s.decos.length) { const n = s.decos.length; s.decos = s.decos.filter((d) => this.t.solid(d.x, d.y + 3) || this.t.solid(d.x - 3, d.y + 5) || this.t.solid(d.x + 3, d.y + 5)); if (s.decos.length !== n) this.emit('deco'); }
    this.phaseTick(); this.goalTick();
  }
  control(m, inp) {
    const s = this.s, T = this.team, it = this.items[T.sel], bits = this.bits, press = this.press, turn = s.phase === 'turn' && !s.fired;
    if (inp.a != null && !m.rope && !s.ctrl) { const c = Math.cos(inp.a); if (Math.abs(c) > 0.02) m.dir = c < 0 ? -1 : 1; m.aim = clamp(Math.asin(-Math.sin(inp.a)), -1.5, 1.5); }
    if (s.ctrl) { if (press & B.FIRE) { const o = s.objs.find((x) => x.id === s.ctrl); if (o && o.age > 15) this.burst(o); } return; }
    if (it.act === 'wall' && turn) { if (bits & B.U) s.ang -= 0.03; if (bits & B.D) s.ang += 0.03; }
    else if (!m.rope && !m.jet) { if (bits & B.U) m.aim = Math.min(1.5, m.aim + 0.022); if (bits & B.D) m.aim = Math.max(-1.5, m.aim - 0.022); }
    if (s.burst) {
      const b = s.burst; if (b.gap-- <= 0) {
        const real = this.items[b.it], q = Game.muzzle(this.w, m, real, b.pow), a = this.rng.range(-real.spread, real.spread), c = Math.cos(a), n = Math.sin(a);
        const o = this.spawn(real.id, 'proj', q.x, q.y, q.vx * c - q.vy * n, q.vx * n + q.vy * c, m.team, m.id); o.fuse = Math.round(real.proj.fuse * SEC); this.emit('use', m, real, b.pow); b.gap = real.gap; if (--b.n <= 0) s.burst = null;
      }
      return;
    }
    if (s.drill > 0) {
      s.drill--; const [dx, dy] = this.dirv(m), k = this.items.tunnelbohrer.drill; m.vx = dx * k.speed; m.vy = dy * k.speed; m.g = 0; m.fy = m.y;
      if (s.drill % 3 === 0) { this.carveFx(m.x + dx * 9, m.y + dy * 9, 1); this.t.cut(m.x + dx * 8, m.y + dy * 8, 13); this.emit('drill', m.x + dx * 14, m.y + dy * 14); }
      if (!hitCircle(this.w, m.x + dx * k.speed, m.y + dy * k.speed, mr(m))) { m.x += dx * k.speed; m.y += dy * k.speed; } m.vx = m.vy = 0;
      if (s.drill % 30 === 0) for (const o of s.moles) if (o !== m && o.alive && Math.hypot(o.x - m.x - dx * 14, o.y - m.y - dy * 14) < 20) { o.vx = dx * 3; o.vy = -2; o.g = 0; this.hurt(o, k.dmg, { team: m.team, mole: m.id, it: 'tunnelbohrer' }, 'drill'); }
      if (press & B.FIRE && s.drill < 220) s.drill = 0;
      this.bits &= ~(B.L | B.R | B.JUMP); this.press &= ~B.JUMP; return;
    }
    if (!turn || m.rope || m.jet > 0) return;
    if (it.use === 'charge') {
      if (!this.usable(it)) { if (press & B.FIRE) this.emit('deny', m, it); return; }
      if (press & B.FIRE) { s.charge = 0.02; this.emit('charge', m); }
      else if (s.charge > 0) { if (bits & B.FIRE && s.charge < 1) s.charge = Math.min(1, s.charge + 1 / 80); if (!(bits & B.FIRE) || s.charge >= 1) { const p = Math.max(0.08, s.charge); s.charge = 0; this.useItem(m, it, p); } }
    } else if (press & B.FIRE && it.use !== 'target') this.useItem(m, it, 1);
  }
  busy() {
    const s = this.s;
    if (s.burst) return true;
    // Was sich in 20 Ticks kaum von der Stelle bewegt (Zittern in Spalten), hält den Zugwechsel nicht auf.
    if (s.phase === 'settle' && s.pt % 20 === 0) for (const l of [s.moles, s.objs]) for (const o of l) { o.qs = Math.hypot(o.x - (o.qx ?? -99), o.y - (o.qy ?? -99)) < 5 ? (o.qs || 0) + 1 : 0; o.qx = o.x; o.qy = o.y; }
    for (const m of s.moles) if (m.alive && !m.g && !(m.qs > 2) && !(gravHold(this, m))) return true;
    for (const o of s.objs) { const k = KINDS[o.k]; if (k.busy && k.busy(o) && !(o.qs > 2 && o.k !== 'proj' && o.k !== 'clump' && !o.trig)) return true; }
    return Math.abs(s.waterT - s.water) > 1;
  }
  phaseTick() {
    const s = this.s;
    if (s.phase === 'turn') {
      const m = this.cur; if (!m || !m.alive || m.ko) return this.endTurn();
      if (s.pt % 30 === 0 && !this.cfg.special && this.sides().size <= 1) return this.endTurn();
      if (this.rules.turnTime && --s.timer <= 0) { if (s.charge > 0) { const p = s.charge; s.charge = 0; this.useItem(m, this.items[this.team.sel], p); if (s.fired) return; } this.emit('timeout', m); this.endTurn(); }
      else if (this.rules.turnTime && s.timer <= 300 && s.timer % 60 === 0) this.emit('tick', s.timer / 60);
    } else if (s.phase === 'retreat') {
      if (s.burst || s.ctrl) { if (s.pt > 60 * 20) s.ctrl = 0; return; }
      if (--s.timer <= 0) this.endTurn();
    } else if (s.phase === 'settle') {
      s.quiet = this.busy() ? 0 : s.quiet + 1;
      if (s.pt > 60 * 14) { for (const o of s.objs) if (o.k === 'proj') this.burst(o); for (const m of s.moles) if (m.alive && !m.g) { m.vx = 0; } } // Notbremse gegen endlose Züge
      if (s.quiet > 24 || s.pt > 60 * 17) this.phase(s.after);
    } else if (s.phase === 'resolve') {
      const d = s.moles.find((m) => m.ko && m.alive);
      if (!d) { this.events(); if (s.phase !== 'over') this.settle('next'); return; }
      if (s.pt === 1) { d.an = 'bye'; d.at = s.tick; this.emit('farewell', d); }
      if (s.pt >= 70) { d.alive = false; this.emit('gone', d); this.explode(d.x, d.y, { r: 20, dmg: 12, kb: 4, look: 'dust' }, { team: d.team, mole: 0, id: 0 }); this.add({ k: 'tomb', x: d.x, y: d.y - 2, vx: 0, vy: 0, r: 7, age: 0, tomb: d.look.tomb || 0, name: d.name }); this.settle('resolve'); }
    } else if (s.phase === 'events') { this.events(); this.settle('next'); }
    else if (s.phase === 'next') { if (s.moles.some((m) => m.ko && m.alive)) this.phase('resolve'); else this.startTurn(); }
  }

  // ------------------------------------------------ Serialisierung
  snapshot() { this.s.rng = this.rng.s; return { s: clone(this.s), t: this.t.toJSON(), items: this.cfg.special === 'sandbox' ? this.items : undefined }; }
  restore(p) {
    this.s = clone(p.s); this.t = Terrain.from(p.t); this.rng = new RNG(1); this.rng.s = p.s.rng >>> 0;
    if (p.items) this.items = clone(p.items);
    this.world = this.data.worlds.find((w) => w.id === this.s.world) || this.data.worlds[0];
    this.lastSrc = null; this.sync(); this.emit('restored');
  }
  checksum() {
    const s = this.s; let h = this.t.hash() ^ this.rng.s;
    for (const m of s.moles) h = (Math.imul(h, 31) + Math.round(m.x * 8) + Math.round(m.y * 8) * 7 + m.hp * 131) | 0;
    return (Math.imul(h, 31) + s.objs.length * 17 + s.turn) | 0;
  }
}
const gravHold = (g, m) => g.w.zones.some((z) => z.zt === 'grav' && Math.hypot(z.x - m.x, z.y - m.y) < z.r + 14) && g.s.pt > 180;
export { B };
