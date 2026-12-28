// Klangsynthese per Web Audio API: Effekte, Figurenstimmen, Umgebung und generative Musik. Keine Audiodateien.
import { RNG, hashStr, clamp } from '../engine/util.js';

const SCALES = { maj: [0, 2, 4, 5, 7, 9, 11], min: [0, 2, 3, 5, 7, 8, 10], dor: [0, 2, 3, 5, 7, 9, 10], phryg: [0, 1, 3, 5, 7, 8, 10], lyd: [0, 2, 4, 6, 7, 9, 11], harm: [0, 1, 4, 5, 7, 8, 11], pent: [0, 3, 5, 7, 10, 12, 15], whole: [0, 2, 4, 6, 8, 10, 12] };
const f = (n) => 440 * 2 ** ((n - 69) / 12);
export const VOICES = ['Brummbär', 'Piepsig', 'Quietschig', 'Knarzig', 'Säuselnd', 'Roboterhaft'];

export class Audio {
  constructor() { this.vol = { music: 0.5, sfx: 0.8, voice: 0.8 }; this.ctx = null; this.song = null; this.n = 0; }
  /** Erst nach einer Nutzergeste aufrufbar (Browserregel). */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const A = globalThis.AudioContext || globalThis.webkitAudioContext; if (!A) return;
    const c = (this.ctx = new A()); this.master = c.createDynamicsCompressor(); this.master.threshold.value = -14; this.master.connect(c.destination); this.bus = {};
    for (const k of ['music', 'sfx', 'voice']) { const g = c.createGain(); g.connect(this.master); this.bus[k] = g; }
    this.rev = c.createConvolver(); const L = c.sampleRate * 1.3, b = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < L; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / L) ** 3; } this.rev.buffer = b; const rg = c.createGain(); rg.gain.value = 0.22; this.rev.connect(rg); rg.connect(this.master); this.bus.music.connect(this.rev);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.apply(); if (this.want) this.music(...this.want);
  }
  apply() { if (this.ctx) for (const k in this.bus) this.bus[k].gain.setTargetAtTime(this.vol[k] ** 1.6 * (k === 'music' ? 0.55 : 1), this.ctx.currentTime, 0.05); }
  out(pan, bus = 'sfx') { const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null; if (!p) return this.bus[bus]; p.pan.value = clamp(pan || 0, -1, 1); p.connect(this.bus[bus]); return p; }
  tone(type, f0, f1, dur, o = {}) {
    if (!this.ctx || this.n > 40) return; const c = this.ctx, t = c.currentTime + (o.at || 0), g = c.createGain(), v = o.v ?? 0.25; let s;
    if (type === 'noise') { s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const q = c.createBiquadFilter(); q.type = o.ft || 'bandpass'; q.Q.value = o.q ?? 1; q.frequency.setValueAtTime(Math.max(30, f0), t); q.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur); s.connect(q); q.connect(g); }
    else { s = c.createOscillator(); s.type = type; s.frequency.setValueAtTime(Math.max(20, f0), t); s.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib; lg.gain.value = f0 * 0.06; l.connect(lg); lg.connect(s.frequency); l.start(t); l.stop(t + dur + 0.05); } s.connect(g); }
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + (o.a ?? 0.008)); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); g.connect(o.dest || this.out(o.pan, o.bus)); s.start(t, type === 'noise' ? Math.random() : undefined); s.stop(t + dur + 0.05); this.n++; s.onended = () => { this.n--; g.disconnect(); };
  }
  item(it, pan) { const [w, a, b, d, n] = it.snd; if (w === 'noise') this.tone('noise', a, b, d, { v: 0.4, pan }); else { this.tone(w, a, b, d, { v: 0.16, pan, vib: d > 0.45 ? 9 : 0 }); if (n) this.tone('noise', a * 2, b, d * 0.7, { v: 0.35 * n, pan }); } }
  boom(r, pan, look) { const k = r / 40; this.tone('noise', 900 * (look === 'ice' ? 3 : 1), 60, 0.35 + k * 0.45, { v: 0.35 + k * 0.3, pan, ft: 'lowpass', q: 0.6 }); this.tone('sine', 150, 32, 0.3 + k * 0.3, { v: 0.5, pan }); if (look === 'confetti') this.tone('square', 700, 1500, 0.2, { v: 0.08, pan }); if (look === 'water' || look === 'fizz') this.tone('noise', 2400, 500, 0.4, { v: 0.25, pan }); if (look === 'ice') for (let i = 0; i < 4; i++) this.tone('sine', 1800 + i * 420, 1500, 0.2, { v: 0.05, pan, at: 0.04 * i }); }
  play(n, pan = 0, k = 1) {
    if (!this.ctx) return; const T = (...a) => { const o = a[4] || {}; o.pan ??= pan; this.tone(a[0], a[1], a[2], a[3], o); };
    switch (n) {
      case 'jump': T('sine', 260, 560, 0.13, { v: 0.12 }); break; case 'land': T('noise', 300, 120, 0.09, { v: 0.2 }); break; case 'thud': T('noise', 220, 60, 0.18, { v: 0.35, ft: 'lowpass' }); break;
      case 'bounce': T('sine', 320 + Math.random() * 80, 180, 0.09, { v: 0.05 + Math.min(0.1, k * 0.02) }); break; case 'splash': T('noise', 1600, 300, 0.5, { v: 0.4 }); T('sine', 420, 110, 0.35, { v: 0.12 }); break;
      case 'tick': T('square', 980, 940, 0.05, { v: 0.07 }); break; case 'step': T('noise', 480, 240, 0.035, { v: 0.05 }); break; case 'collect': [0, 4, 7, 12].forEach((s, i) => T('triangle', f(72 + s), f(72 + s), 0.14, { v: 0.13, at: i * 0.06 })); break;
      case 'warp': T('sine', 200, 1500, 0.35, { v: 0.14, vib: 14 }); break; case 'boing': T('sine', 160, 620, 0.28, { v: 0.2, vib: 22 }); break; case 'cluck': T('square', 820, 520, 0.07, { v: 0.05 }); T('square', 620, 940, 0.06, { v: 0.05, at: 0.08 }); break;
      case 'giggle': T('square', 720, 940, 0.07, { v: 0.06 }); break; case 'squish': T('sawtooth', 170, 70, 0.14, { v: 0.09 }); break; case 'smack': T('noise', 1900, 300, 0.1, { v: 0.35 }); T('triangle', 640, 200, 0.16, { v: 0.2 }); break; case 'clang': T('triangle', 1250, 1180, 0.4, { v: 0.12 }); T('square', 2210, 2150, 0.18, { v: 0.03 }); break;
      case 'freeze': [0, 1, 2, 3].forEach((i) => T('sine', 1500 + i * 370, 1300 + i * 300, 0.22, { v: 0.05, at: i * 0.04 })); break; case 'deny': T('square', 180, 130, 0.13, { v: 0.09 }); break; case 'jet': T('noise', 700, 500, 0.09, { v: 0.09 }); break; case 'drill': T('sawtooth', 120, 95, 0.07, { v: 0.07 }); break; case 'beat': T('sine', 140, 45, 0.2, { v: 0.4 }); T('square', f(57), f(57), 0.16, { v: 0.05 }); break;
      case 'quake': T('noise', 90, 40, 1.4, { v: 0.7, ft: 'lowpass' }); break; case 'ui': T('triangle', 620, 760, 0.06, { v: 0.08 }); break; case 'hover': T('sine', 900, 900, 0.025, { v: 0.025 }); break; case 'open': T('triangle', 380, 760, 0.12, { v: 0.09 }); break; case 'close': T('triangle', 700, 340, 0.1, { v: 0.08 }); break; case 'turn': T('triangle', f(67), f(67), 0.12, { v: 0.12 }); T('triangle', f(74), f(74), 0.2, { v: 0.12, at: 0.11 }); break;
      case 'sudden': [0, 1, 2].forEach((i) => T('sawtooth', 330, 300, 0.32, { v: 0.12, at: i * 0.42 })); break; case 'achieve': [0, 4, 7, 11, 12].forEach((s, i) => T('triangle', f(76 + s), f(76 + s), 0.3, { v: 0.11, at: i * 0.08 })); break;
      case 'win': this.music(null); [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => { T('square', f(64 + s), f(64 + s), 0.24, { v: 0.09, at: i * 0.14, bus: 'music' }); T('triangle', f(52 + s), f(52 + s), 0.3, { v: 0.16, at: i * 0.14, bus: 'music' }); }); break;
      case 'lose': this.music(null); [7, 6, 5, 4, 0].forEach((s, i) => { T('triangle', f(57 + s), f(56.5 + s), 0.42, { v: 0.16, at: i * 0.27, bus: 'music' }); }); break;
    }
  }
  /** Fantasiesprache: Silbenfolge mit Vokalformanten, Tonhöhe je Stimme. */
  speak(text, voice = 0, pan = 0) {
    if (!this.ctx || this.vol.voice <= 0) return; const c = this.ctx, r = new RNG(hashStr(text) + voice), base = [105, 330, 440, 150, 250, 190][voice % 6], n = clamp(Math.round(text.length / 4), 2, 8), out = this.out(pan, 'voice'); let t = c.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      const d = r.range(0.07, 0.13), o = c.createOscillator(), g = c.createGain(), [f1, f2] = r.pick([[730, 1090], [270, 2290], [300, 870], [530, 1840], [570, 840]]), p = base * r.range(0.86, 1.22) * (i === n - 1 && /[!?]$/.test(text) ? 1.35 : 1); o.type = voice === 5 ? 'square' : voice === 3 ? 'sawtooth' : 'sawtooth'; o.frequency.setValueAtTime(p, t); o.frequency.linearRampToValueAtTime(voice === 5 ? p : p * r.range(0.85, 1.2), t + d);
      for (const [q, w] of [[f1, 1], [f2, 0.55]]) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = q * (voice === 1 || voice === 2 ? 1.25 : 1); b.Q.value = 6; const gg = c.createGain(); gg.gain.value = w; o.connect(b); b.connect(gg); gg.connect(g); }
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.75, t + 0.015); g.gain.linearRampToValueAtTime(0, t + d); g.connect(out); o.start(t); o.stop(t + d + 0.02); if (r.chance(0.4)) this.tone('noise', 2600, 1800, 0.03, { v: 0.05, at: t - c.currentTime, pan, bus: 'voice' }); t += d + r.range(0.005, 0.045);
    }
  }
  // ---- Musik: Schrittsequenzer mit Lookahead; Akkordfolge und Motive entstehen aus dem Welt-Seed ----
  music(def, seed = 1) {
    this.want = def ? [def, seed] : null; clearInterval(this.timer); this.ambience(null); if (this.mg) { const g = this.mg; if (this.ctx) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25); setTimeout(() => g.disconnect(), 1500); this.mg = null; } if (!def || !this.ctx) return;
    const c = this.ctx, r = new RNG(seed * 97 + def.root), sc = SCALES[def.scale] || SCALES.min, g = (this.mg = c.createGain()); g.connect(this.bus.music);
    const prog = r.pick([[0, 5, 3, 4], [0, 3, 5, 4], [0, 2, 3, 4], [0, 4, 5, 3], [0, 6, 5, 4]]), motif = () => Array.from({ length: 16 }, (_, i) => (r.chance(i % 4 === 0 ? 0.85 : i % 2 ? 0.28 : 0.55) ? r.int(0, 6) : null)), A = motif(), B = motif(), bassP = r.pick([[0, 6, 8, 14], [0, 4, 8, 12], [0, 3, 8, 11], [0, 8, 10]]);
    const deg = (d, o) => f(def.root + 12 * (o + Math.floor(d / 7)) + sc[((d % 7) + 7) % 7]); let step = 0, next = c.currentTime + 0.1; this.intensity = 0; const dt = 60 / def.bpm / 4;
    this.timer = setInterval(() => {
      if (c.state !== 'running') { next = c.currentTime + 0.1; return; } if (next < c.currentTime - 0.5) next = c.currentTime + 0.05;
      while (next < c.currentTime + 0.35) {
        const at = next - c.currentTime, i = step % 16, bar = (step / 16) | 0, ch = prog[bar % 4], sec = ((bar / 8) | 0) % 4, m = bar % 4 === 3 ? B : A, O = (v, a = 0.01) => ({ v, at, a, dest: g });
        if (bassP.includes(i)) this.tone('triangle', deg(ch, 0), deg(ch, 0), dt * 2.6, O(0.3)); if (i % 8 === 4 || (def.drum === 1 && i % 4 === 2)) for (const k of [0, 2, 4]) this.tone(def.bpm < 100 ? 'sine' : 'triangle', deg(ch + k, 1), deg(ch + k, 1), dt * 2.2, O(0.055, 0.02));
        if (i === 0 && def.bpm < 112) for (const k of [0, 2, 4]) this.tone('sine', deg(ch + k, 1), deg(ch + k, 1), dt * 15, O(0.05, 0.3)); const n = m[(i + (bar % 8 > 5 ? 4 : 0)) % 16]; if (n != null && sec !== 2) this.tone(def.lead, deg(ch + n, 2), deg(ch + n, 2), dt * (i % 4 ? 1.5 : 2.6), O(def.lead === 'sine' ? 0.12 : def.lead === 'triangle' ? 0.13 : 0.045));
        if (sec === 2 || this.intensity) { const a = [0, 2, 4, 7][i % 4]; this.tone('square', deg(ch + a, 2), deg(ch + a, 2), dt * 0.8, O(0.022)); }
        const D = def.drum; if (D && bar > 0) { if (i % 8 === 0 || (D === 4 && (i === 3 || i === 11)) || (D === 2 && i === 10)) this.tone('sine', 130, 42, 0.16, O(0.42)); if (i === 4 || i === 12) this.tone('noise', D === 4 ? 700 : 1800, 900, 0.11, O(0.18)); if (i % 2 === 0 || this.intensity) this.tone('noise', 7500, 7000, 0.03, { ...O(D === 3 ? 0.07 : 0.045), ft: 'highpass' }); if (D === 4 && i % 3 === 0) this.tone('sine', 330 - i * 8, 210, 0.08, O(0.12)); }
        step++; next += dt;
      }
    }, 90);
  }
  ambience(kind) {
    if (this.amb) { this.amb.forEach((n) => { try { n.stop?.(); } catch {} n.disconnect(); }); this.amb = null; } clearInterval(this.ambT); if (!kind || kind === 'none' || !this.ctx) return; const c = this.ctx, s = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); const [fr, v, ty] = { wind: [420, 0.09, 'bandpass'], sea: [600, 0.12, 'lowpass'], rumble: [90, 0.3, 'lowpass'], hum: [160, 0.12, 'bandpass'], deep: [200, 0.16, 'lowpass'], jungle: [3200, 0.02, 'bandpass'], city: [260, 0.1, 'lowpass'] }[kind] || [300, 0.05, 'lowpass'];
    s.buffer = this.noise; s.loop = true; q.type = ty; q.frequency.value = fr; g.gain.value = v; l.frequency.value = 0.13; lg.gain.value = v * 0.6; l.connect(lg); lg.connect(g.gain); s.connect(q); q.connect(g); g.connect(this.bus.sfx); s.start(); l.start(); this.amb = [s, l, g, q, lg]; if (kind === 'jungle' || kind === 'sea') this.ambT = setInterval(() => { if (Math.random() < 0.5) { const h = 1400 + Math.random() * 1600, p = Math.random() * 2 - 1; for (let i = 0; i < 3; i++) this.tone('sine', h, h * (kind === 'sea' ? 0.7 : 1.3), 0.09, { v: 0.018, at: i * 0.13, pan: p }); } }, 2600);
  }
}

const LINES = {
  active: ['Ich buddel das schon!', 'Pfoten hoch, ich komme!', 'Wer hat die Schaufel?', 'Bin wach, bin wach!', 'Mein Einsatz!', 'Das wird schmutzig.'], hurt: ['Autsch!', 'Mein Fell!', 'He, das kitzelt nicht!', 'Aua, die Nase!', 'Das gibt Flecken!'], miss: ['Knapp daneben!', 'Das war Absicht.', 'Der Wind war schuld!', 'Hoppla.'], ko: ['Ich mach Feierabend.', 'Grüßt den Hügel!', 'Schichtende!', 'Ich bin dann mal unten.'], cheer: ['Volltreffer!', 'Na also!', 'Wie im Lehrbuch!', 'Sauber gegraben!'], drown: ['Blubb!'], collect: ['Oh, für mich?', 'Beute!', 'Fundsache!'], scared: ['Uiuiui …', 'Nicht zu mir!', 'Deckung!'], freeze: ['K-k-kalt!', 'Brrr!'], self: ['Das war ich selbst …', 'Peinlich.'], skip: ['Ich genieße die Aussicht.', 'Du bist dran.'],
};
export const lineFor = (k, m) => { const own = m.look?.lines?.filter(Boolean); if (own?.length && (k === 'active' || k === 'cheer') && Math.random() < 0.5) return own[(Math.random() * own.length) | 0]; const l = LINES[k]; return l[(Math.random() * l.length) | 0]; };

/** Verbindet Spielereignisse mit Klängen, Stimmen und Sprechblasen. */
export function hookAudio(g, A, R) {
  const pan = (x) => clamp((x - R.cam.x) / (R.cam.vw / R.cam.zoom / 2), -1, 1) * 0.8; let last = 0; const say = (m, k, p = 1) => { const now = performance.now(); if (!m || Math.random() > p || now - last < 700) return; last = now; const s = lineFor(k, m); R.comment(m, s); A.speak(s, m.voice, pan(m.x)); };
  let hit = 0, foe = 0, used = 0; const E = {
    use: (m, it) => { A.item(it, pan(m.x)); hit = 0; foe = 0; used = 1; }, boom: (x, y, k) => { A.boom(k.r, pan(x), k.look); R.lastBoom = R.t; }, jump: (m) => A.play('jump', pan(m.x)), land: (m) => A.play('land', pan(m.x)), thud: (m) => A.play('thud', pan(m.x)), bounce: (x, y, s) => A.play('bounce', pan(x), s), splash: (x) => A.play('splash', pan(x)), tick: () => A.play('tick'), collect: (m) => { A.play('collect', pan(m.x)); say(m, 'collect', 0.7); }, star: (x) => A.play('collect', pan(x)), rescue: (x) => A.play('collect', pan(x)), target: (x) => A.play('smack', pan(x)), warp: (x) => A.play('warp', pan(x)), boing: (x) => A.play('boing', pan(x)), cluck: (x) => A.play('cluck', pan(x)), giggle: (x) => A.play('giggle', pan(x)), squish: (x) => A.play('squish', pan(x)), smack: (x) => A.play('smack', pan(x)), clang: (x) => A.play('clang', pan(x)), deny: () => A.play('deny'), jet: (m) => A.play('jet', pan(m.x)), drill: (x) => A.play('drill', pan(x)), beat: (x) => A.play('beat', pan(x)), quake: () => A.play('quake'), sudden: () => { A.play('sudden'); A.intensity = 1; }, hook: (x) => A.play('smack', pan(x)),
    hurt: (m, d, src) => { hit += d; const own = src && src.team === m.team; if (!own) foe += d; say(m, own && src.mole === m.id ? 'self' : 'hurt', 0.6); }, frozen: (m) => { A.play('freeze', pan(m.x)); say(m, 'freeze', 0.8); }, active: (m) => { A.play('turn'); say(m, 'active', 0.55); }, farewell: (m) => { last = 0; say(m, 'ko'); }, drown: (m) => A.play('splash', pan(m.x)), skip: (m) => say(m, 'skip', 0.6),
    phase: (p) => { if (p === 'resolve' || p === 'next') { const m = g.cur; if (m && m.alive && used) { if (foe >= 25) { m.an = m.an === 'hurt' ? m.an : 'cheer'; m.at = g.s.tick; say(m, 'cheer', 0.8); } else if (!hit && p === 'resolve') say(m, 'miss', 0.5); hit = foe = 0; used = 0; } } },
  }; for (const k in E) g.on(k, E[k]);
}
