// Zusammensetzung des Bildes: Hintergrund, Gelände, Objekte, Figuren, Partikel, Licht, Wasser, Wetter.
import { Background, mixc } from './background.js';
import { TerrainArt } from './terrainart.js';
import { Particles, CONF } from './particles.js';
import { Camera } from './camera.js';
import { drawMole } from './moleart.js';
import { itemSprite, OBJ, DECO, pen, INK, iconOf } from './sprites.js';
import { clamp, lerp, rleDecode } from '../engine/util.js';
import { stepBody, preStep } from '../physics/physics.js';
import { Game } from '../engine/game.js';

export const QUALITY = {
  low: { name: 'Niedrig', Q: 1, dpr: 1, part: 220, light: 0, refl: 0, weather: 0.35, shadow: 0 },
  medium: { name: 'Mittel', Q: 1, dpr: 1.25, part: 500, light: 1, refl: 0, weather: 0.7, shadow: 1 },
  high: { name: 'Hoch', Q: 2, dpr: 2, part: 1000, light: 1, refl: 1, weather: 1, shadow: 1 },
  ultra: { name: 'Ultra', Q: 2, dpr: 3, part: 1500, light: 1, refl: 1, weather: 1.6, shadow: 1 },
};
const WATER = { water: ['#4fb8e8', '#1b5f9c', '#e8fbff'], lava: ['#ffb03a', '#b3261a', '#fff0a0'], void: ['#6b4bd0', '#0b0620', '#c9b2ff'], abyss: ['#0f5a78', '#031b2c', '#7fd8d8'], quicksand: ['#d9a855', '#8a5f28', '#f7dc9a'], swamp: ['#6f9440', '#2f4a22', '#c8e07a'], acid: ['#9be04a', '#3c7a1e', '#eaffb0'], balls: ['#ff9f5a', '#d8445a', '#ffe6a0'], syrup: ['#e87ab8', '#8a2f6e', '#ffd9ee'], icewater: ['#8fd0ee', '#2b6796', '#ffffff'] };
const FONT = '"Arial Rounded MT Bold","Trebuchet MS",system-ui,sans-serif';

export class Renderer {
  constructor(canvas) { this.cv = canvas; this.c = canvas.getContext('2d', { alpha: false }); this.cam = new Camera(); this.fx = new Particles(1000); this.light = document.createElement('canvas'); this.q = QUALITY.high; this.qn = 'high'; this.t = 0; this.prev = new Map(); this.say = []; this.flash = 0; this.opt = {}; this.dc = new Map(); this.slow = 0; }
  setQuality(n) { this.qn = n; this.q = QUALITY[n]; this.fx.max = this.q.part; this.resize(); if (this.g) this.rebuild(); }
  resize() { const w = this.cv.clientWidth || innerWidth, h = this.cv.clientHeight || innerHeight, d = Math.min(devicePixelRatio || 1, this.q.dpr); this.d = d; this.cv.width = Math.max(2, Math.round(w * d)); this.cv.height = Math.max(2, Math.round(h * d)); this.cam.vw = w; this.cam.vh = h; this.light.width = Math.ceil(w / 5); this.light.height = Math.ceil(h / 5); }
  rebuild() { const g = this.g, seed = g.cfg.seed || 1; this.bg = new Background(g.world, seed, this.q.Q); this.art = new TerrainArt(g.t, g.world, this.q.Q, seed); this.dc.clear(); this.clumps = new Map(); }
  attach(g) {
    this.g = g; this.fx.clear(); this.prev.clear(); this.say = []; this.t = 0; this.slow = 0; this.rebuild();
    this.cam.focus = []; this.cam.man = 0; this.cam.snap(g.t.w / 2, g.s.water * 0.6); this.cam.zoom = Math.min(this.cam.vw / g.t.w, this.cam.vh / g.t.h); this.hook(g);
    g.on('restored', () => { this.art = new TerrainArt(g.t, g.world, this.q.Q, g.cfg.seed || 1); this.prev.clear(); });
  }
  preload() { while (this.g.t.dirty.size) this.art.update(1e9, null); }
  comment(m, s) { this.say = this.say.filter((q) => q.id !== m.id); this.say.push({ id: m.id, s, l: 150 }); if (this.say.length > 3) this.say.shift(); }

  // ---- Ereignisse -> Effekte ----
  hook(g) {
    const f = this.fx, cam = this.cam, R = Math.random, conf = (n, x, y, sp) => f.many(n, 'conf', x, y, sp, 80, () => ({ c: CONF[(R() * 7) | 0], g: 0.07, s: 2 + R() * 2, vr: R() * 0.4 - 0.2, d: 0.97 }), 1.2);
    const E = {
      boom: (x, y, k, src) => {
        const r = k.r, big = r > 40, look = k.look || 'fire'; cam.kick(r * 0.2); cam.event(x, y, r + 50, 60); this.flash = Math.max(this.flash, big ? 0.35 : 0.12);
        f.add('ring', x, y, 0, 0, 20, { s: r * 2, c: '#fff', w: 9 });
        const col = { fire: 'fire', ice: 'ice', water: 'water', gas: 'gas', candy: 'pink', cheese: 'fire', dust: 'dust', fizz: 'water' }[look] || 'fire';
        f.many(6 + r * 0.22, 'soft', x, y, r * 0.05, 16, () => ({ c: 'white', s: r * 0.5, add: true, gr: 0.6 }));
        f.many(10 + r * 0.4, 'soft', x, y, r * 0.075, 26, () => ({ c: col, s: r * (0.25 + R() * 0.3), gr: 0.5, d: 0.92, add: look === 'fire' }));
        f.many(8 + r * 0.3, 'soft', x, y, r * 0.045, 70, () => ({ c: look === 'dust' ? 'dust' : 'smoke', s: r * 0.2, gr: 0.35, a: 0.55, d: 0.95, g: -0.012 }), 0.4);
        f.many(8 + r * 0.3, 'spark', x, y, r * 0.17, 22, () => ({ c: look === 'ice' || look === 'water' ? '#d8f6ff' : '#fff0a0', s: 1.8, d: 0.93 }));
        if (look === 'confetti') conf(26, x, y, 5); if (look === 'water' || look === 'fizz') f.many(26, 'drop', x, y, 5, 46, () => ({ c: '#9fe2ff', g: 0.16, s: 1.5 + R() * 2.4 }), 1.5); if (look === 'feather') f.many(14, 'feather', x, y, 4, 110, () => ({ c: '#fff6d8', d: 0.94, g: 0.02, s: 2.6 })); if (look === 'spark') f.many(14, 'star', x, y, 4.4, 46, () => ({ c: '#ffd257', g: 0.08, s: 3.4, vr: 0.2 }), 1); if (look === 'candy') f.many(16, 'drop', x, y, 4.5, 60, () => ({ c: '#ffb3d6', g: 0.13, s: 2 + R() * 2 }), 1.4);
        const st = k.stain === 'team' ? g.s.teams[src?.team]?.color : { 14: '#9be04a', 2: '#ff5d8f', 3: '#ffd257', 4: '#4cc9c0', 6: '#ff9fd0' }[k.stain]; if (st) f.many(16, 'drop', x, y, 5, 50, () => ({ c: st, g: 0.17, s: 1.6 + R() * 2.6 }), 1.6);
        if (big && this.opt.words !== false) f.add('text', x, y - r * 0.6, 0, -0.5, 46, { t: ['RUMMS!', 'WUMMS!', 'KLATSCH!', 'BADABUMM!', 'PLOPP!'][(R() * 5) | 0], s: 20, c: '#ffd257' });
      },
      debris: (x, y, r, mats) => { for (let i = 0; i < Math.min(26, mats.length * 1.4); i++) { const m = mats[i % mats.length], a = R() * 6.28, v = 1.5 + R() * r * 0.11; f.add('chunk', x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, Math.cos(a) * v, Math.sin(a) * v - 2, 60 + R() * 60, { c: this.art.matColor(m), g: 0.15, s: 1.2 + R() * 2.8, vr: R() * 0.5 - 0.25, col: true }); } },
      hurt: (m, d) => { f.add('text', m.x, m.y - 26, 0, -0.55, 74, { t: '-' + d, s: 15 + Math.min(12, d * 0.16), c: d > 45 ? '#ff6b57' : '#fff' }); f.many(4, 'star', m.x, m.y - 8, 2.4, 34, () => ({ c: '#ffd257', s: 2.8, vr: 0.2 })); },
      healed: (m, n) => { f.add('text', m.x, m.y - 26, 0, -0.5, 80, { t: '+' + n, s: 18, c: '#7dea8f' }); f.many(10, 'star', m.x, m.y - 6, 1.6, 50, () => ({ c: '#a8f5b4', s: 2.6, g: -0.03 })); },
      collect: (m) => { f.many(14, 'star', m.x, m.y - 8, 3, 44, () => ({ c: '#ffd257', s: 3.2, vr: 0.2, g: 0.05 }), 1); }, star: (x, y) => { f.many(18, 'star', x, y, 3.4, 50, () => ({ c: '#ffe36b', s: 3.4, vr: 0.2 })); f.add('ring', x, y, 0, 0, 24, { s: 34, c: '#ffe36b' }); }, rescue: (x, y) => conf(24, x, y, 4), target: (x, y) => { f.many(12, 'chunk', x, y, 4, 60, () => ({ c: R() < 0.5 ? '#e8413c' : '#fff', g: 0.14, s: 3, vr: 0.2 })); f.add('ring', x, y, 0, 0, 24, { s: 40, c: '#fff' }); },
      drown: (m) => { this.splash(m.x, g.s.water, 1.6); cam.event(m.x, g.s.water - 20, 70, 80); f.add('text', m.x, g.s.water - 40, 0, -0.4, 90, { t: 'BLUBB', s: 16, c: '#bfeaff' }); }, splash: (x, y, s) => this.splash(x, y, s),
      use: (m, it) => { const [dx, dy] = g.dirv(m); if (it.act === 'launch' || it.act === 'ray') f.many(6, 'soft', m.x + dx * 18, m.y + dy * 18, 1.4, 18, () => ({ c: 'white', s: 5, gr: 0.3, a: 0.7 })); cam.release(); if (['shield', 'cloak', 'boost', 'heal'].includes(it.act)) f.add('ring', m.x, m.y - 3, 0, 0, 30, { s: 40, c: it.act === 'heal' ? '#7dea8f' : '#cfe4ff' }); },
      ray: (x0, y0, x, y, look) => { if (look === 'beam') this.beam = { x0, y0, x, y, l: 26 }; else { const n = Math.min(40, Math.hypot(x - x0, y - y0) / 8); for (let i = 0; i < n; i++) { const k = i / n; f.add('conf', lerp(x0, x, k), lerp(y0, y, k), R() * 2 - 1, R() * 2 - 1.6, 40, { c: CONF[(R() * 7) | 0], g: 0.06, s: 2.2, vr: 0.2 }); } } cam.event(x, y, 60, 40); cam.kick(3); },
      smack: (x, y) => { f.add('ring', x, y, 0, 0, 14, { s: 30, c: '#ffd257', w: 5 }); f.many(8, 'star', x, y, 3.4, 26, { c: '#fff', s: 3 }); cam.kick(4); }, land: (m, h) => f.many(Math.min(9, 2 + h), 'soft', m.x, m.y + 8, 1.1, 26, () => ({ c: 'dust', s: 4, gr: 0.2, a: 0.6, d: 0.93 })), thud: (o, h) => { f.many(6, 'soft', o.x, o.y + 6, 1.6, 30, () => ({ c: 'dust', s: 5, gr: 0.25, a: 0.6, d: 0.93 })); if (h > 4) cam.kick(5); },
      bounce: (x, y) => f.many(3, 'soft', x, y, 0.8, 18, () => ({ c: 'dust', s: 3, gr: 0.2, a: 0.5 })), puff: (x, y, k) => f.many(16, 'soft', x, y, 2, 40, () => ({ c: k.look === 'bubble' ? 'violet' : 'smoke', s: 8, gr: 0.3, d: 0.94, a: 0.7 })), warp: (x, y, x2, y2) => { for (const [a, b] of [[x, y], [x2, y2]]) { f.add('ring', a, b, 0, 0, 26, { s: 44, c: '#8fe6ff' }); f.many(14, 'spark', a, b, 3.4, 26, { c: '#bff4ff', s: 1.8, d: 0.93 }); } },
      swirl: (x, y) => { for (let i = 0; i < 3; i++) f.add('soft', x + (R() - 0.5) * 20, y - R() * 60, (R() - 0.5) * 3, -1.2, 24, { c: 'dust', s: 6, a: 0.6 }); }, gas: (x, y, r) => f.add('soft', x + (R() - 0.5) * r * 1.5, y + (R() - 0.5) * r * 1.3, (R() - 0.5) * 0.4, -0.12, 110, { c: 'gas', s: 14, gr: 0.08, a: 0.42 }), pull: (x, y) => f.add('ring', x, y, 0, 0, 20, { s: 90, c: '#9fc4ff', w: 3 }), beat: (x, y) => { f.add('ring', x, y, 0, 0, 34, { s: 150, c: CONF[(R() * 7) | 0], w: 6 }); this.disco = 40; },
      drill: (x, y) => f.many(3, 'chunk', x, y, 2.4, 40, () => ({ c: this.art.matColor(g.world.mats[0]), g: 0.14, s: 2, vr: 0.2 }), 1), jet: (m) => { for (const o of [-1, 1]) f.add('soft', m.x - m.dir * 5 + o * 3, m.y + 8, (R() - 0.5) * 0.7, 2.4, 20, { c: R() < 0.5 ? 'fire' : 'water', s: 4, gr: 0.25, add: true }); }, clang: (x, y) => { cam.kick(6); f.many(6, 'spark', x, y + 14, 4, 18, { c: '#ffe58a', s: 1.8 }); }, squish: (x, y) => f.many(5, 'drop', x, y + 5, 2, 28, () => ({ c: '#a6e84a', g: 0.13, s: 1.6 }), 0.8), cluck: (x, y) => R() < 0.3 && f.add('feather', x, y - 6, R() - 0.5, -0.8, 80, { c: '#fff3b8', d: 0.96, g: 0.02, s: 2 }),
      gone: (m) => { f.many(20, 'soft', m.x, m.y, 2.6, 60, () => ({ c: 'dust', s: 8, gr: 0.4, d: 0.93 })); }, quake: () => cam.kick(24), sneeze: (m) => f.add('text', m.x, m.y - 40, 0, -0.4, 60, { t: 'HATSCHI!', s: 13, c: '#ffe98a' }), crack: (x, y) => cam.kick(4), crumble: (x, y, o) => f.many(Math.min(30, o.n / 20), 'chunk', x, y, 3, 60, () => ({ c: this.art.matColor(g.world.mats[0]), g: 0.15, s: 2.6, vr: 0.2, col: true }), 1),
      active: (m) => { cam.release(); this.act = 70; }, cratedrop: (x) => cam.event(x, 120, 90, 110), hook: (x, y) => f.many(5, 'spark', x, y, 2.4, 16, { c: '#fff', s: 1.5 }), ropemiss: (m, dx, dy) => (this.miss = { x: m.x, y: m.y, dx, dy, l: 10 }), farewell: (m) => cam.event(m.x, m.y, 90, 80), build: (x, y) => f.many(14, 'soft', x, y, 2.6, 34, () => ({ c: 'dust', s: 8, d: 0.92 })), over: (w) => { if (w >= 0) for (const m of g.s.moles) if (m.alive) conf(20, m.x, m.y - 30, 4); }, boing: (x, y) => f.add('ring', x, y - 4, 0, 0, 16, { s: 24, c: '#ff9ac0', w: 4 }),
      ko: () => { if (g.sides().size <= 1) { this.slow = 70; } },
    };
    for (const k in E) g.on(k, E[k]);
  }
  splash(x, y, s = 1) { const w = WATER[this.g.world.water] || WATER.water; this.fx.many(18 * s, 'drop', x, y, 3.4 * s, 46, () => ({ c: Math.random() < 0.5 ? w[0] : w[2], g: 0.17, s: 1.4 + Math.random() * 2.2 }), 2.4 * s); this.fx.add('ring', x, y, 0, 0, 26, { s: 34 * s, c: w[2], w: 4 }); }

  keep() { const g = this.g, p = this.prev; p.clear(); for (const m of g.s.moles) p.set(m.id, [m.x, m.y]); for (const o of g.s.objs) p.set(o.id, [o.x, o.y]); }
  pos(o, a) { const p = this.prev.get(o.id); return !p || Math.abs(p[0] - o.x) + Math.abs(p[1] - o.y) > 60 ? [o.x, o.y] : [lerp(p[0], o.x, a), lerp(p[1], o.y, a)]; }

  /** dt in Ticks (60/s), a = Interpolationsanteil zwischen zwei Simulationsschritten */
  draw(dt, a, ui = {}) {
    const { c, g, cam, d, q } = this, s = g.s; this.t += dt; const t = this.t; if (!this.art) return;
    cam.update(dt, g, g.cur && s.phase !== 'intro' ? g.cur : null); const v = cam.view(); this.art.update(ui.load ? 60 : 5, v);
    c.setTransform(d, 0, 0, d, 0, 0); this.bg.draw(c, cam.vw, cam.vh, cam, g.t.w, g.t.h, t, s.wind);
    const z = cam.zoom, ox = cam.vw / 2 - (cam.x + cam.sx) * z, oy = cam.vh / 2 - (cam.y + cam.sy) * z; c.setTransform(d * z, 0, 0, d * z, ox * d, oy * d);
    for (const e of s.decos) if (e.x > v.x0 - 60 && e.x < v.x1 + 60) this.deco(c, e);
    for (const o of s.objs) if (o.k === 'zone') this.zone(c, o, t);
    this.art.draw(c, v);
    for (const o of s.objs) if (o.x > v.x0 - 260 && o.x < v.x1 + 60 && o.y > v.y0 - 200 && o.y < v.y1 + 60) this.obj(c, o, a, t);
    if (g.cur?.rope) this.rope(c, g.cur, a); if (this.miss) { const m = this.miss; c.strokeStyle = '#d8b27a'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(m.x + m.dx, m.y + m.dy); c.stroke(); if ((m.l -= dt) <= 0) this.miss = null; }
    const threats = s.objs.filter((o) => o.k === 'proj' || o.trig);
    const vis = (m) => m.alive && m.x > v.x0 && m.x < v.x1 && m.y > v.y0 && m.y < v.y1 + 20; for (const m of s.moles) if (m.id !== s.mole && vis(m)) this.mole(c, m, a, t, threats, ui); if (g.cur && vis(g.cur)) this.mole(c, g.cur, a, t, threats, ui);
    this.fx.step(g.t, dt, s.wind); this.fx.draw(c, false);
    if (this.beam) { const b = this.beam; c.lineCap = 'round'; for (const [w, col] of [[12, 'rgba(255,120,210,.35)'], [6, 'rgba(255,170,230,.8)'], [2, '#fff']]) { c.strokeStyle = col; c.lineWidth = w * (b.l / 26); c.beginPath(); c.moveTo(b.x0, b.y0); for (let i = 1; i <= 12; i++) c.lineTo(lerp(b.x0, b.x, i / 12), lerp(b.y0, b.y, i / 12) + Math.sin(i * 2 + t) * 3); c.stroke(); } if ((b.l -= dt) <= 0) this.beam = null; }
    if (q.light) this.lights(c, v, t, z, ox, oy);
    this.water(c, v, t, z, ox, oy); this.weather(c, t);
    c.setTransform(d * z, 0, 0, d * z, ox * d, oy * d);
    this.tags(c, a, t, ui); this.aim(c, a, t, ui); this.fx.draw(c, true); this.bubbles(c, a, dt);
    if (this.opt.contours) this.contours(c, v);
    c.setTransform(d, 0, 0, d, 0, 0);
    if (this.flash > 0.01 && !this.opt.noflash) { c.fillStyle = `rgba(255,250,225,${this.flash * 0.6})`; c.fillRect(0, 0, cam.vw, cam.vh); this.flash *= Math.pow(0.82, dt); }
    if (q.shadow) { const k = cam.vw + 'x' + cam.vh; if (this.vk !== k) { this.vk = k; this.vg = c.createRadialGradient(cam.vw / 2, cam.vh / 2, cam.vh * 0.5, cam.vw / 2, cam.vh / 2, Math.hypot(cam.vw, cam.vh) * 0.6); this.vg.addColorStop(0, 'rgba(30,12,40,0)'); this.vg.addColorStop(1, 'rgba(30,12,40,.34)'); } c.fillStyle = this.vg; c.fillRect(0, 0, cam.vw, cam.vh); }
  }
  deco(c, e) {
    let s = this.dc.get(e.k); if (!s) { s = document.createElement('canvas'); s.width = 240; s.height = 240; const x = s.getContext('2d'); x.scale(3, 3); x.translate(40, 74); (DECO[e.k] || DECO.rock)(pen(x)); this.dc.set(e.k, s); }
    c.save(); c.translate(e.x, e.y + 2); c.scale(e.f ? -e.s : e.s, e.s); if (!['rock', 'bones', 'block', 'pipe', 'gear', 'egg', 'shell', 'barrelprop', 'gumdrop', 'lamp', 'sign'].includes(e.k)) c.transform(1, 0, Math.sin(this.t * 0.025 + e.x) * 0.025 - this.g.s.wind * 0.05, 1, 0, 0); c.drawImage(s, -40, -74, 80, 80); c.restore();
  }
  zone(c, o, t) {
    if (o.zt === 'gas') { c.globalAlpha = 0.16; c.fillStyle = '#e6d35a'; c.beginPath(); c.arc(o.x, o.y, o.r, 0, 7); c.fill(); c.globalAlpha = 1; return; }
    const col = o.zt === 'grav' ? ['190,160,255', '#c9b2ff'] : ['150,225,255', '#bdeeff'], g = c.createRadialGradient(o.x, o.y, o.r * 0.4, o.x, o.y, o.r); g.addColorStop(0, `rgba(${col[0]},.08)`); g.addColorStop(1, `rgba(${col[0]},.42)`); c.fillStyle = g; c.beginPath(); c.arc(o.x, o.y, o.r + Math.sin(t * 0.06) * 2, 0, 7); c.fill(); c.strokeStyle = col[1]; c.lineWidth = 2; c.stroke(); c.fillStyle = '#fff'; c.globalAlpha = 0.6;
    for (let i = 0; i < 7; i++) { if (o.zt === 'grav') { const x = o.x + (i / 6 - 0.5) * o.r * 1.4, y = o.y + o.r * 0.7 - ((t * 0.7 + i * 37) % (o.r * 1.4)); if (Math.hypot(x - o.x, y - o.y) < o.r - 6) { c.beginPath(); c.moveTo(x, y - 5); c.lineTo(x + 4, y + 2); c.lineTo(x - 4, y + 2); c.fill(); } } else { c.save(); c.translate(o.x, o.y); c.rotate(i / 7 * 6.28 + t * 0.004); c.fillRect(o.r * 0.78, -1, 8, 2); c.restore(); } } c.globalAlpha = 1;
  }
  shadow(c, x, y, w) { if (!this.q.shadow) return; const f = this.g.t.floor(x, y); if (f < 0 || f - y > 120) return; c.globalAlpha = 0.26 * (1 - (f - y) / 120); c.fillStyle = INK; c.beginPath(); c.ellipse(x, f + 1.5, w, 2.6, 0, 0, 7); c.fill(); c.globalAlpha = 1; }
  obj(c, o, a, t) {
    const [x, y] = this.pos(o, a), g = this.g; if (o.k === 'zone') return;
    if (o.k === 'clump') { let k = this.clumps.get(o.id); if (!k) { k = this.art.clump(o, rleDecode(o.data, o.w * o.h)); this.clumps.set(o.id, k); } c.drawImage(k, x, y); return; }
    if (o.k === 'plat') { const P = pen(c); c.save(); c.translate(x, y); P.r(-o.w / 2, 0, o.w, o.h, 4, P.g(0, 0, 0, o.h, '#ffd257', '#d98a2a')).l(`M${-o.w / 2 + 10} 0L${-o.w / 2 + 4} 10M-8 0L-14 10M8 0L2 10M${o.w / 2 - 8} 0L${o.w / 2 - 14} 10`, INK, 2.4).e(-o.w / 3, 15, 7, 3, 0, '#5d6985').e(o.w / 3, 15, 7, 3, 0, '#5d6985'); c.globalAlpha = 0.6; c.drawImage(this.glow('#8fe6ff'), -o.w / 3 - 12, 10, 24, 16 + Math.sin(t * 0.3) * 4); c.drawImage(this.glow('#8fe6ff'), o.w / 3 - 12, 10, 24, 16 + Math.sin(t * 0.3) * 4); c.restore(); return; }
    if (o.k === 'portal') { const col = o.c ? '#ff8a2a' : '#38c6ff', P = pen(c); c.save(); c.translate(x, y); c.globalAlpha = 0.5; c.drawImage(this.glow(col), -40, -46, 80, 92); c.globalAlpha = 1; P.e(0, 0, 11, 21, 0, '#1a1030', col, 4); c.beginPath(); c.ellipse(0, 0, 9, 19, 0, 0, 7); c.clip(); c.strokeStyle = col; c.lineWidth = 2; for (let i = 0; i < 4; i++) { c.globalAlpha = 0.8; c.beginPath(); const R = 20 - ((t * 0.3 + i * 5) % 20); c.ellipse(0, 0, R * 0.5, R, t * 0.02, 0, 7); c.stroke(); } c.restore(); return; }
    if (o.k === 'proj') return this.proj(c, o, x, y, t);
    if (o.k === 'decoy') { this.shadow(c, x, y, 9); drawMole(c, { id: o.id, x, y, dir: o.dir || 1, g: 1, alive: true, look: o.look, aim: 0, at: -99 }, { t: 0, color: g.s.teams[o.team]?.color || '#f80' }); const P = pen(c); c.save(); c.translate(x, y); P.r(-2, 9, 4, 3, 1, '#ffd257', INK, 1).l('M-9 -2C-3 2 4 2 10 -1', 'rgba(255,255,255,.8)', 1.2); c.restore(); return; }
    const f = OBJ[o.k]; if (!f) return; if (o.k !== 'tramp') this.shadow(c, x, y, 9); c.save(); c.translate(x, y + (o.k === 'star' ? Math.sin(t * 0.06 + o.id) * 3 : o.k === 'mine' ? -3 : 0));
    if (o.k === 'crate' && !o.landed) { const P = pen(c), sw = Math.sin(t * 0.06) * 0.1; c.rotate(sw); P.l('M-7 -9L0 -30L7 -9', INK, 1.2).e(0, -44, 12, 15, 0, P.b(0, -46, 16, '#ffb3c8', '#e0446e')).p('M-3 -29H3L0 -32Z', '#e0446e').hi(-4, -51, 2.6, 4); }
    if (o.k === 'star' || o.k === 'goal') { c.globalAlpha = 0.55; c.drawImage(this.glow('#ffe36b'), -30, -34, 60, 60); c.globalAlpha = 1; } if (o.k === 'crate' || o.k === 'mine' || o.k === 'barrel') c.scale(0.86, 0.86); if (o.k === 'mine') c.scale(0.7, 0.7); f(pen(c), o, t); c.restore();
  }
  proj(c, o, x, y, t) {
    const g = this.g, it = g.items[o.it], p = it[o.d], id = p.sprite || iconOf(it), sc = (o.r || 5) / 5, sz = p.beh === 'tornado' ? 70 : p.beh === 'monster' ? 32 : p.beh === 'anvil' || p.beh === 'cheese' ? o.r * 2.5 : Math.max(15, 15 * sc * (o.r > 6 ? 0.95 : 1)), tr = p.trail, f = this.fx;
    if (this.t - (o._ || 0) > 0 && !g.paused) { if (tr === 'fire') f.add('soft', x, y, 0, -0.2, 22, { c: 'fire', s: 7, add: true }); else if (tr === 'snow') f.add('soft', x, y, 0, 0.1, 26, { c: 'ice', s: 5, a: 0.7 }); else if (tr === 'slime') f.add('drop', x, y, 0, 0.4, 24, { c: '#a6e84a', s: 1.8, g: 0.05 }); else if (tr === 'candy') f.add('soft', x, y, 0, 0, 34, { c: 'pink', s: 10, a: 0.7 }); else if (tr === 'paint') f.add('drop', x, y, 0, 0.2, 18, { c: g.s.teams[o.team]?.color || '#ff8a2a', s: 1.9 }); else if (Math.hypot(o.vx, o.vy) > 3) f.add('soft', x, y, 0, 0, 13, { c: 'white', s: 3.2, a: 0.4 }); }
    c.save(); c.translate(x, y); if (p.beh === 'tornado') { c.translate(0, -26); c.scale(1 + Math.sin(t * 0.4) * 0.12, 1); }
    else if (p.beh === 'chicken' || p.beh === 'duck' || p.beh === 'monster' || p.beh === 'bee') { c.scale(o.dir < 0 || (p.beh === 'bee' && o.vx < 0) ? -1 : 1, 1 + Math.sin(t * 0.3) * 0.08); if (p.beh === 'chicken') c.rotate(clamp(-o.vy * 0.06, -0.4, 0.4)); }
    else if (p.beh === 'cheese') c.rotate(o.rot || 0); else if (p.beh === 'anvil') {} else if (p.spin || p.bounce) c.rotate(o.stuck ? 0 : o.age * 0.09 * (p.spin || 1) * o.dir * (o.rest ? 0 : 1)); else if (it.id === 'federball') c.rotate(Math.atan2(o.vy, o.vx) - 0.82); else c.rotate(Math.sin(o.age * 0.1) * 0.2 * o.dir);
    c.drawImage(itemSprite(id, 128), -sz / 2 * 1.12, -sz / 2 * 1.12, sz * 1.12, sz * 1.12); c.restore();
    if (o.fuse) { const n = Math.ceil((o.fuse - o.age) / 60); this.txt(c, x, y - 14, n, 12, n <= 1 ? '#ff6b57' : '#fff'); }
  }
  txt(c, x, y, s, sz, col, al = 'center') { c.font = `900 ${sz}px ${FONT}`; c.textAlign = al; c.lineJoin = 'round'; c.lineWidth = sz * 0.3; c.strokeStyle = INK; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); }
  glow(col) { const k = 'g' + col; let s = this.dc.get(k); if (!s) { s = document.createElement('canvas'); s.width = s.height = 64; const x = s.getContext('2d'), g = x.createRadialGradient(32, 32, 1, 32, 32, 32); g.addColorStop(0, col); g.addColorStop(1, col + '00'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); this.dc.set(k, s); } return s; }
  rope(c, m, a) { const [x, y] = this.pos(m, a), p = m.rope.pts; for (const [w, col] of [[3.4, INK], [1.9, '#e2bd84']]) { c.strokeStyle = col; c.lineWidth = w; c.lineJoin = 'round'; c.beginPath(); c.moveTo(p[0][0], p[0][1]); for (const q of p) c.lineTo(q[0], q[1]); c.lineTo(x, y - 6); c.stroke(); } pen(c).o(p[0][0], p[0][1], 3, '#8c97b3', INK, 1.2); }
  mole(c, m, a, t, threats, ui) {
    const g = this.g, s = g.s, [x, y] = this.pos(m, a), me = m.id === s.mole && (s.phase === 'turn' || s.phase === 'retreat' || s.phase === 'ready'); if (m.g) this.shadow(c, x, y, 10);
    const near = threats.find((o) => o.mole !== m.id && Math.hypot(o.x - m.x, o.y - m.y) < 95), it = me && s.phase === 'turn' && !s.fired ? g.items[g.team.sel] : null, L = near || (g.cur && !me ? g.cur : null), M = Object.create(m); M.x = x; M.y = y;
    if (m.jet) { const P = pen(c); c.save(); c.translate(x - m.dir * 9, y - 2); c.scale(0.62, 0.62); c.drawImage(itemSprite('jetpack', 64), -18, -18, 36, 36); c.restore(); }
    if (m.chOpen) { c.save(); c.translate(x, y - 34); c.drawImage(itemSprite('fallschirm', 128), -28, -30, 56, 58); c.restore(); }
    if (g.s.drill > 0 && me) { c.save(); c.translate(x, y); c.rotate(Math.atan2(-Math.sin(m.aim), m.dir * Math.cos(m.aim))); c.drawImage(itemSprite('tunnelbohrer', 64), 4, -10 + Math.sin(t * 2), 22, 20); c.restore(); }
    drawMole(c, M, { t: this.t + 0, color: s.teams[m.team].color, active: me, item: it && !m.rope && !m.jet && !s.drill ? iconOf(it) : null, scared: !!near && !me, sleep: !me && !near && t - this.lastBoom > 900 && s.phase === 'turn' && s.pt > 600 && m.id % 2 === 0, over: s.phase === 'over', lookX: L ? clamp((L.x - m.x) * m.dir / 90, -1, 1) : 0.8, lookY: L ? clamp((L.y - m.y) / 120, -0.9, 0.9) : 0 });
    if (m.shrink > 0 && t % 30 < 1) this.fx.add('star', x, y - 6, 0, -0.5, 26, { c: '#ff9ad1', s: 2 });
  }
  lastBoom = 0;
  tags(c, a, t, ui) {
    const g = this.g, s = g.s, k = clamp(1 / this.cam.zoom, 0.45, 1.5) * 1.15; if (ui.hideTags) return;
    for (const m of s.moles) {
      if (!m.alive) continue; const [x, y] = this.pos(m, a), me = m.id === s.mole && (s.phase === 'turn' || s.phase === 'ready'), T = s.teams[m.team], b = m.boss ? 14 : 0;
      if (m.cloak && ui.team !== m.team) continue;
      if (m.ko) { this.txt(c, x, y - 32 * Math.max(1, k * 0.8), '✿ ' + m.name, 11 * k, '#ddd'); continue; }
      if (me && s.phase === 'turn' && s.pt > 140 && (this.g.cur.walk || s.charge)) continue;
      this.txt(c, x, y - 21 - b - 11 * k, m.name, 10 * k, T.color); this.txt(c, x, y - 21 - b, Math.ceil(m.hp), 11.5 * k, '#fff');
      if (me && s.pt < 170) { const o = Math.abs(Math.sin(t * 0.09)) * 9, P = pen(c); c.save(); c.translate(x, y - 40 - b - 18 * k - o); c.scale(k, k); P.p('M-9 -9H9L0 5Z', T.color); c.restore(); }
    }
  }
  aim(c, a, t, ui) {
    const g = this.g, s = g.s, m = g.cur; if (!m || !m.alive || s.phase !== 'turn' || s.fired || m.rope || m.jet || s.drill || ui.hideAim) return; const it = g.items[g.team.sel], [x, y] = this.pos(m, a), P = pen(c);
    if (it.use === 'target') { if (ui.wx != null && ui.mine) { if (it.act === 'wall') { const k = it.wall, ok = Math.hypot(ui.wx - m.x, ui.wy - m.y) < k.range; c.save(); c.translate(ui.wx, ui.wy); c.rotate(s.ang); c.globalAlpha = 0.6; P.r(-k.len / 2, -k.thick / 2, k.len, k.thick, 2, ok ? '#a8f5b4' : '#ff8a7a'); c.restore(); } else { c.save(); c.translate(ui.wx, ui.wy); c.rotate(t * 0.03); const r = 13 / Math.sqrt(this.cam.zoom); c.scale(r / 13, r / 13); P.o(0, 0, 11, null, INK, 5).o(0, 0, 11, null, '#ffd257', 2.4).l('M-16 0H-6M16 0H6M0 -16V-6M0 16V6', INK, 5).l('M-16 0H-6M16 0H6M0 -16V-6M0 16V6', '#fff', 2.4); c.restore(); } for (const q of s.clicks) P.o(q[0], q[1], 6, '#38c6ff'); } return; }
    if (it.use === 'self') return; const [dx, dy] = g.dirv(m), D = 62;
    c.save(); c.translate(x + dx * D, y - 2 + dy * D); c.rotate(t * 0.02); P.o(0, 0, 6.5, null, INK, 4.4).o(0, 0, 6.5, null, '#fff', 2).o(0, 0, 1.8, '#ff6d2e', INK, 1); c.restore();
    if (s.charge > 0) { const n = 14; for (let i = 0; i < n * s.charge; i++) { const k = i / n, q = 16 + k * 44; P.o(x + dx * q, y - 2 + dy * q, 2.4 + k * 5, `hsl(${52 - k * 52},100%,58%)`, INK, 1.1); } }
    if (this.opt.path && it.proj && it.use === 'charge') { const q = Game.muzzle(g.w, m, it, Math.max(0.15, s.charge || ui.pow || 0.6)); c.fillStyle = '#fff'; for (let i = 0; i < 260; i++) { q.age++; preStep(q, it.proj); const h = stepBody(g.w, q, it.proj); if (i % 5 === 0) { c.globalAlpha = 0.9 - i / 300; c.beginPath(); c.arc(q.x, q.y, 1.8, 0, 7); c.fill(); } if ((h && it.proj.impact) || q.y > s.water || (it.fuse && i > s.fuse * 60)) break; } c.globalAlpha = 1; }
  }
  bubbles(c, a, dt) {
    const g = this.g; this.say = this.say.filter((q) => (q.l -= dt) > 0);
    for (const q of this.say) { const m = g.mole(q.id); if (!m || !m.alive) { q.l = 0; continue; } const k = clamp(1 / this.cam.zoom, 0.5, 1.4) * 1.2, [x, y] = this.pos(m, a); c.save(); c.translate(x, y - 50 * Math.max(1, k * 0.9)); c.scale(k, k); c.globalAlpha = Math.min(1, q.l / 14, (150 - q.l) / 8 + 0.1); c.font = `700 11px ${FONT}`; const w = c.measureText(q.s).width + 18; const P = pen(c); P.r(-w / 2, -20, w, 22, 10, '#fffdf4', INK, 1.6).p('M-5 1L0 9L6 1Z', '#fffdf4', INK, 1.6).r(-w / 2 + 2, -18, w - 4, 18, 8, '#fffdf4', null); c.fillStyle = INK; c.textAlign = 'center'; c.fillText(q.s, 0, -5); c.restore(); }
  }
  lights(c, v, t, z, ox, oy) {
    const w = this.g.world, L = this.light, l = L.getContext('2d'), dark = w.dark || 0; if (dark < 0.05 && !this.disco) return; const k = z / 5;
    l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'source-over'; const n = this.disco > 0 ? Math.max(dark, 0.5) : dark; l.fillStyle = mixc('#ffffff', '#2a1f55', Math.min(0.85, n * 1.5)); l.fillRect(0, 0, L.width, L.height); l.setTransform(k, 0, 0, k, ox / 5, oy / 5); l.globalCompositeOperation = 'lighter';
    const G = (x, y, r, col = '#ffe0a8', al = 0.8) => { if (x < v.x0 - r || x > v.x1 + r || y < v.y0 - r || y > v.y1 + r) return; l.globalAlpha = al; l.drawImage(this.glow(col), x - r, y - r, r * 2, r * 2); };
    for (const p of this.fx.pool) if (p.on && p.add && p.k === 'soft' && p.s > 9) G(p.x, p.y, p.s * 5, '#ffc070', 0.22 * (p.l / p.L));
    for (const e of this.g.s.decos) if (e.k === 'lamp' || e.k === 'sign' || e.k === 'crystal' || e.k === 'fumarole') G(e.x + (e.k === 'lamp' ? (e.f ? -12 : 12) * e.s : 0), e.y - 40 * e.s, 100, e.k === 'crystal' ? '#a88cff' : '#ffd38a', 0.7 + 0.08 * Math.sin(t * 0.2 + e.x));
    for (const o of this.g.s.objs) if (o.k === 'proj') G(o.x, o.y, 60); else if (o.k === 'portal') G(o.x, o.y, 90, o.c ? '#ff9a50' : '#50c8ff'); else if (o.k === 'star' || o.k === 'goal') G(o.x, o.y, 80);
    if (this.g.cur) G(this.g.cur.x, this.g.cur.y, 150, '#fff0d8', 0.6); if (w.water === 'lava') for (let x = Math.floor(v.x0 / 120) * 120; x < v.x1 + 120; x += 120) G(x, this.g.s.water, 190, '#ff8a3a', 0.5);
    if (this.disco > 0) { this.disco -= 1; for (let i = 0; i < 6; i++) G(this.cam.x + Math.sin(t * 0.05 + i) * 300, this.cam.y + Math.cos(t * 0.04 + i * 2) * 160, 130, CONF[i], 0.8); }
    l.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'multiply'; c.drawImage(L, 0, 0, this.cv.width, this.cv.height); c.globalCompositeOperation = 'source-over';
    c.setTransform(this.d * z, 0, 0, this.d * z, ox * this.d, oy * this.d);
  }
  water(c, v, t, z, ox, oy) {
    const g = this.g, wy = g.s.water, W = WATER[g.world.water] || WATER.water, sy = wy * z + oy, d = this.d, cam = this.cam; if (sy > cam.vh + 20) return;
    const x0 = v.x0 - 10, x1 = v.x1 + 10, wave = (x, p, A) => Math.sin(x * 0.022 + t * 0.035 + p) * A + Math.sin(x * 0.051 - t * 0.022 + p * 2) * A * 0.5;
    const band = (off, A, p) => { c.beginPath(); c.moveTo(x0, v.y1 + 60); for (let x = x0; x <= x1; x += 9) c.lineTo(x, wy + off + wave(x, p, A)); c.lineTo(x1, v.y1 + 60); c.closePath(); };
    c.globalAlpha = 0.55; c.fillStyle = mixc(W[0], W[2], 0.3); band(-5, 3, 2); c.fill();
    if (this.q.refl && !['void', 'quicksand', 'balls'].includes(g.world.water)) { // Spiegelung: gestauchter, umgekehrter Bildstreifen
      const h = Math.min(cam.vh - sy, 130 * z); if (h > 4 && sy > 30) { c.save(); band(0, 3, 0); c.clip(); c.setTransform(1, 0, 0, 1, 0, 0); const sH = Math.min(sy, h * 1.4) * d, n = 14; for (let i = 0; i < n; i++) { const a = i / n; c.globalAlpha = 0.5 * (1 - a); c.drawImage(this.cv, 0, (sy * d - sH * (a + 1 / n)) | 0, this.cv.width, Math.max(1, sH / n), Math.sin(t * 0.06 + i * 0.9) * 4 * d * (0.4 + a), sy * d + h * d * a, this.cv.width, (h * d) / n + 1); } c.restore(); c.setTransform(d * z, 0, 0, d * z, ox * d, oy * d); } }
    const gr = c.createLinearGradient(0, wy, 0, wy + 110); gr.addColorStop(0, W[0]); gr.addColorStop(1, W[1]); c.globalAlpha = ['lava', 'quicksand', 'balls', 'void'].includes(g.world.water) ? 0.96 : 0.7; c.fillStyle = gr; band(0, 3, 0); c.fill(); c.globalAlpha = 1;
    if (g.world.water === 'balls') { for (let x = Math.floor(x0 / 13) * 13; x < x1; x += 13) for (let j = 0; j < 4; j++) { c.fillStyle = CONF[Math.abs((x * 7 + j * 31) | 0) % 7]; c.beginPath(); c.arc(x + (j & 1) * 6, wy + 5 + j * 12 + wave(x, j, 2), 7.6, 0, 7); c.fill(); c.strokeStyle = INK; c.lineWidth = 1; c.stroke(); } return; }
    c.strokeStyle = W[2]; c.lineWidth = 2; c.globalAlpha = 0.85; c.beginPath(); for (let x = x0; x <= x1; x += 9) c.lineTo(x, wy + wave(x, 0, 3)); c.stroke(); c.globalAlpha = 0.35; c.lineWidth = 1.6; for (let i = 0; i < 26; i++) { const X = x0 + ((i * 173.3 + t * 0.25) % (x1 - x0)), Y = wy + 12 + ((i * 37) % 70); c.beginPath(); c.moveTo(X, Y); c.quadraticCurveTo(X + 10, Y + 2.5, X + 22, Y); c.stroke(); } c.globalAlpha = 1;
    if (g.world.water === 'lava' && Math.random() < 0.3) this.fx.add('soft', x0 + Math.random() * (x1 - x0), wy, 0, -0.8, 50, { c: 'fire', s: 3, add: true });
  }
  weather(c, t) {
    const w = this.g.s.weather, { vw, vh } = this.cam, d = this.d, wind = this.g.s.wind; if (!w || w === 'none' || w === 'stars') return; c.setTransform(d, 0, 0, d, 0, 0);
    const n = Math.round((vw * vh / 9000) * this.q.weather * (w === 'rain' ? 1.2 : 0.55)), R = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
    for (let i = 0; i < n; i++) {
      const dp = 0.5 + R(i, 1) * 0.8; const go = (vy, vx) => [(((R(i, 2) * vw + t * vx * dp - this.cam.x * 0.4 * dp) % (vw + 60)) + vw + 60) % (vw + 60) - 30, (((R(i, 3) * vh + t * vy * dp - this.cam.y * 0.4 * dp) % (vh + 40)) + vh + 40) % (vh + 40) - 20]; let x, y;
      if (w === 'rain') { [x, y] = go(15, wind * 5); c.strokeStyle = 'rgba(200,225,255,.45)'; c.lineWidth = dp; c.beginPath(); c.moveTo(x, y); c.lineTo(x - wind * 4, y - 13 * dp); c.stroke(); }
      else if (w === 'snow') { [x, y] = go(1.5, wind * 2); c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.arc(x + Math.sin(t * 0.03 + i) * 9, y, 2.4 * dp, 0, 7); c.fill(); }
      else if (w === 'ash') { [x, y] = go(0.8, wind * 2 + 0.3); c.fillStyle = i % 4 ? 'rgba(90,70,80,.7)' : 'rgba(255,150,60,.9)'; c.fillRect(x, y, 2.4 * dp, 2.4 * dp); }
      else if (w === 'dust' || w === 'smog') { [x, y] = go(0.15, wind * 9 + 1); c.fillStyle = w === 'dust' ? 'rgba(255,226,160,.4)' : 'rgba(150,140,130,.25)'; c.fillRect(x, y, 16 * dp, 1.6 * dp); }
      else if (w === 'bubbles') { [x, y] = go(-1, 0); c.strokeStyle = 'rgba(230,255,255,.5)'; c.lineWidth = 1.2; c.beginPath(); c.arc(x + Math.sin(t * 0.04 + i) * 6, y, 3.4 * dp, 0, 7); c.stroke(); }
      else if (w === 'leaves' || w === 'sprinkles') { if (i % 3) continue; [x, y] = go(1.1, wind * 3 + 0.3); c.save(); c.translate(x, y); c.rotate(t * 0.03 * dp + i); c.fillStyle = w === 'leaves' ? ['#8fd05a', '#d8c84a', '#5fae4a'][i % 3] : CONF[i % 7]; c.beginPath(); if (w === 'leaves') c.ellipse(0, 0, 5 * dp, 2.2 * dp, 0, 0, 7); else c.roundRect(-4, -1.4, 8, 2.8, 1.4); c.fill(); c.restore(); }
    }
  }
  contours(c, v) { const t = this.g.t; c.fillStyle = '#00ff9d'; for (let y = Math.max(1, v.y0 | 0); y < Math.min(t.h - 1, v.y1); y += 1) for (let x = Math.max(1, v.x0 | 0); x < Math.min(t.w - 1, v.x1); x += 1) if (t.mat[y * t.w + x] && (!t.mat[y * t.w + x - 1] || !t.mat[y * t.w + x + 1] || !t.mat[(y - 1) * t.w + x] || !t.mat[(y + 1) * t.w + x])) c.fillRect(x, y, 1, 1); c.strokeStyle = '#ff3bd0'; c.lineWidth = 0.8; for (const m of this.g.s.moles) if (m.alive) { c.beginPath(); c.arc(m.x, m.y, m.shrink ? 5 : 9, 0, 7); c.stroke(); } for (const o of this.g.s.objs) { c.beginPath(); c.arc(o.x, o.y, o.r || 9, 0, 7); c.stroke(); } }
}
