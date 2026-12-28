// Einstiegspunkt: Hauptschleife, Spielstart, Einstellungen, PWA.
import { loadData, applyMod } from './engine/data.js';
import { Storage, Progress } from './engine/storage.js';
import { Renderer, QUALITY } from './rendering/renderer.js';
import { Audio, hookAudio } from './audio/audio.js';
import { Input } from './engine/input.js';
import { Match, slimCfg } from './engine/match.js';
import { Hud } from './ui/hud.js';
import { UI } from './ui/ui.js';
import { Editor } from './editor/editor.js';
import { Sandbox } from './editor/sandbox.js';
import { initWorker } from './ai/controller.js';
import { missionConfig, rate } from './campaign/campaign.js';
import { UNLOCK, HATS, OUTFITS } from './rendering/moleart.js';
import { clone, hashStr } from './engine/util.js';

const load = document.getElementById('load');
class App {
  async init() {
    this.data = await loadData(); this.st = new Storage(); for (const m of this.st.p.mods) try { applyMod(this.data, m); } catch {}
    this.A = new Audio(); this.R = new Renderer(document.getElementById('c')); this.input = new Input(this.R.cv, this.st.p.settings, this.R); this.hud = new Hud(this); this.ui = new UI(this); this.pr = new Progress(this.st, this.data, (a) => { this.A.play('achieve'); this.ui.toast(`Erfolg freigeschaltet: <b>${a.name}</b>`, 4500); });
    this.fps = 60; this.ft = 16; this.scale = 1; this.ended = 0; this.lowT = 0; this.last = performance.now(); initWorker(); this.applySettings(); this.bind(); this.home(); requestAnimationFrame((t) => this.frame(t)); load.classList.add('off'); this.pwa();
  }
  bind() {
    const I = this.input.on; I.inv = () => this.hud.toggle(); I.pause = () => (this.ui.cur ? this.ui.esc?.() : this.hud.open ? this.hud.toggle(false) : this.pause()); I.full = () => this.full(); I.next = () => this.match?.localTurn() && this.input.cmd('pick'); I.skip = () => this.match?.localTurn() && this.input.cmd('skip'); I.cam = () => this.R.cam.release(); I.cycle = (d) => this.match?.localTurn() && this.hud.cycle(d); I.press = (x, y, e) => this.sb?.press(x, y, e); I.drag = (x, y) => this.sb?.drag(x, y);
    addEventListener('keydown', (e) => { if (!this.input.enabled && this.st.p.settings.binds.pause.includes(e.code) && this.ui.esc) this.ui.esc(); }); const un = () => this.A.unlock(); addEventListener('pointerdown', un); addEventListener('keydown', un); addEventListener('resize', () => this.R.resize()); document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.playing && !this.paused && !this.match.net) this.pause(); this.A.ctx?.suspend(); this.st.save(); } else { this.A.ctx?.resume(); this.last = performance.now(); } });
    addEventListener('error', (e) => { if (e.message && !this.errShown) { this.errShown = 1; this.ui.toast('Ein Fehler ist aufgetreten: ' + e.message.slice(0, 90)); } });
  }
  applySettings(k) {
    const S = this.st.p.settings; Object.assign(this.A.vol, { music: S.music, sfx: S.sfx, voice: S.voice }); this.A.apply(); this.R.cam.shakeK = S.shake; this.R.opt.noflash = !S.flash; this.input.set = S;
    if (!k || k === 'quality') { let q = S.quality; if (q === 'auto') q = this.autoQ || (navigator.hardwareConcurrency <= 4 || matchMedia('(pointer:coarse)').matches ? 'medium' : 'high'); if (q !== this.R.qn || !k) this.R.setQuality(q); }
  }
  team(i, o = {}) { const t = this.st.p.teams[i] || this.st.p.teams[0]; return { name: t.name, color: t.color, roster: clone(t.roster), ...{ ctrl: o.ctrl || 'human', level: o.level || 3, persona: o.persona || 'balanced', side: o.side ?? i, owner: o.owner || 0 } }; }
  act(k) { if (k === 'inv') this.hud.toggle(); else if (k === 'pause') this.pause(); else if (k === 'skip' && this.match.localTurn()) this.input.cmd('skip'); }
  full() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => this.ui.toast('Vollbild ist hier nicht möglich.')); }

  // ------------------------------------------------ Spielstart
  /** o: {snap, replay, net, back, again, done, mission, key} */
  start(cfg, o = {}) {
    this.teardown(); this.ui.clear(); load.querySelector('p').textContent = 'Die Schaufeln werden verteilt …'; load.classList.remove('off');
    setTimeout(() => {
      try { this.boot(cfg, o); } catch (e) { console.error(e); this.ui.toast('Die Partie konnte nicht gestartet werden: ' + e.message); this.home(); } load.classList.add('off');
    }, 40);
  }
  boot(cfg, o) {
    if (o.net?.host) { cfg.teams.forEach((t) => (t.owner = t.owner || 0)); }
    this.match = new Match(this.data, cfg, { input: this.input, snap: o.snap, net: o.net, replay: o.replay }); const g = (this.g = this.match.g); if (o.net) { o.net.match = this.match; if (o.net.host) o.net.start(this.match); }
    this.back = o.back; this.mis = o.mission || null; this.again = o.again || (o.replay || o.net || o.snap ? null : () => this.start(cfg, o)); this.playing = true; this.paused = false; this.frozen = false; this.ended = 0; this.scale = 1;
    this.R.attach(g); this.R.preload(); this.input.g = g; this.input.enabled = true; hookAudio(g, this.A, this.R); this.hud.attach(g); this.hud.el.classList.add('on');
    const mine = (t) => !o.replay && g.s.teams[t].ctrl === 'human' && (!o.net || g.s.teams[t].owner === o.net.me); if (!o.replay) this.pr.hook(g, mine);
    g.on('over', (w) => { this.ended = 1; this.outcome = { w, o, cfg, mine }; const hu = g.s.teams.filter((t) => mine(t.id)); this.A.play(!hu.length || hu.some((t) => t.side === w) ? 'win' : 'lose'); });
    this.A.intensity = 0; this.A.music(g.world.music, hashStr(g.world.id)); this.A.ambience(g.world.amb); this.last = performance.now(); if (cfg.special === 'sandbox') this.sb = new Sandbox(this);
    if (cfg.special === 'training') this.trainTargets(g); if (o.replay || (!o.net && !g.s.teams.some((t) => t.ctrl === 'human'))) this.player(o);
  }
  /** Abspielleiste für Wiederholungen und Zuschauerpartien */
  player(o) {
    const d = (this.bar = document.createElement('div')); d.className = 'bar'; d.innerHTML = '<button class="btn sm" data-v="0">Anhalten</button>' + [0.5, 1, 2, 4].map((v) => `<button class="btn sm ${v === 1 ? 'on' : ''}" data-v="${v}">${String(v).replace('.', ',')}×</button>`).join('') + (o.replay ? '<button class="btn sm" data-v="r">Von vorn</button>' : '') + '<button class="btn sm" data-v="x">Beenden</button>'; document.getElementById('ui').append(d);
    d.onclick = (e) => { const v = e.target.dataset.v; if (!v) return; if (v === 'x') return this.back ? (this.home(), o.back?.()) : this.home(); if (v === 'r') return this.start(this.match.cfg, o); if (v === '0') this.frozen = !this.frozen; else { this.frozen = false; this.match.speed = +v; } for (const b of d.children) b.classList.toggle('on', this.frozen ? b.dataset.v === '0' : b.dataset.v === v); };
  }
  trainTargets(g) { const put = () => { const sp = []; for (let x = 120; x < g.t.w - 100; x += 60) { const y = g.t.floor(x); if (y > 60 && y < g.s.water - 20) sp.push([x, y]); } for (let i = 0; i < 5 && sp.length; i++) { const p = sp.splice((Math.random() * sp.length) | 0, 1)[0]; g.addMapObj({ k: 'target', x: p[0], y: p[1] - 14 - (i % 2) * 50, r: 10, ...(i === 4 ? { mv: 50 } : {}) }); } }; put(); g.on('target', () => setTimeout(() => { if (this.g === g && !g.s.objs.some((q) => q.k === 'target' && !q.dead)) { put(); this.hud.news('Neue Zielscheiben!', 'federball'); } }, 400)); this.match.rec = false; }
  quick() { const w = this.data.worlds[(Math.random() * 15) | 0]; this.start({ seed: (Math.random() * 1e6) | 0, mode: 'classic', gen: { world: w.id, w: 1900, h: 950 }, rules: { teamSize: 4, handover: false }, teams: [this.team(0, { ctrl: 'human', side: 0 }), this.team(1 + ((Math.random() * 6) | 0), { ctrl: 'ai', side: 1, level: Math.min(5, 2 + Math.floor((this.st.p.stats.wins || 0) / 4)), persona: ['balanced', 'aggressive', 'trickster', 'cautious'][(Math.random() * 4) | 0] })] }, { again: () => this.quick() }); }
  mission(m, back, key) { const t = this.st.p.teams[0]; this.start(missionConfig(this.data, m, t), { back, mission: { m, key }, again: () => this.mission(m, back, key) }); }
  sandbox(sc) { const cfg = sc ? sc.cfg : { seed: (Math.random() * 9999) | 0, special: 'sandbox', gen: { world: this.data.worlds[(Math.random() * 15) | 0].id, w: 1900, h: 950 }, rules: { infinite: true, turnTime: 0, handover: false, pick: true, teamSize: 3, sdRound: 999, maxRounds: 99999, ev: { crates: false, heal: false, wind: false, mech: false, weather: false } }, teams: [this.team(0, { ctrl: 'human', side: 0 }), this.team(1, { ctrl: 'human', side: 1 })] }; this.start(cfg, { snap: sc?.snap, again: () => this.sandbox(sc) }); }
  editor(map) { this.teardown(); this.g = null; this.ed = new Editor(this, map); }
  peerLeft(p) { if (!this.match?.net || !this.playing) { this.ui.toast('Die Verbindung wurde getrennt.'); return; } if (this.match.net.host) { for (const t of this.g.s.teams) if (t.owner === p.id) { t.ctrl = 'ai'; t.owner = 0; } this.ui.toast('Ein Mitspieler ist weg. Die KI übernimmt sein Team.'); } else if (!this.ended) { this.ui.toast('Der Gastgeber hat die Verbindung beendet.', 6000); this.home(); } }

  // ------------------------------------------------ Hauptmenü mit lebendigem Hintergrund
  teardown() { this.sb?.close(); this.sb = null; this.bar?.remove(); this.bar = null; if (this.ed) { this.ed.alive = false; this.ed = null; } this.playing = false; this.paused = false; this.match = null; this.input.enabled = false; this.input.fire = false; this.input.idle(); this.input.keys.clear(); this.hud.el.classList.remove('on'); this.A.ambience(null); this.R.opt.contours = false; }
  home() {
    const net = this.net; this.teardown(); if (net) { net.onleave = null; net.close(); this.net = null; } this.st.save(); const d = new Date(), w = this.data.worlds[(d.getHours() + d.getDate() * 7 + (this.hc = (this.hc || 0) + 1)) % 15];
    this.match = new Match(this.data, { seed: 40 + this.hc, special: 'training', gen: { world: w.id, w: 1500, h: 850, obst: 0 }, rules: { teamSize: 5, handover: false, ev: { crates: false, heal: false, mech: false } }, teams: [this.team(0, { ctrl: 'ai', side: 0 }), this.team(1, { ctrl: 'ai', side: 0 })] }, {}); this.g = this.match.g; this.g.s.phase = 'demo'; this.g.s.mole = 0; this.R.attach(this.g); this.input.g = null; this.A.music({ root: 48, scale: 'dor', bpm: 116, lead: 'triangle', drum: 1 }, 12); this.ui.home();
  }
  pause() { if (!this.playing || this.ended) return; this.hud.toggle(false); this.paused = true; this.input.enabled = false; this.input.fire = false; this.input.vb = 0; this.input.keys.clear(); this.ui.pause(); }
  resume() { this.ui.clear(); if (this.bar) document.getElementById('ui').append(this.bar); if (this.sb) document.getElementById('ui').append(this.sb.el); this.paused = false; this.input.enabled = true; this.last = performance.now(); }

  finish() {
    const { w, o, cfg, mine } = this.outcome, g = this.g, P = this.st.p, me = g.s.teams.filter((t) => mine(t.id)), won = me.some((t) => t.side === w), W = g.s.teams.filter((t) => t.side === w); this.ended = 3; this.input.enabled = false; this.hud.el.classList.remove('on'); this.sb?.close(); this.sb = null; const r = { title: w === -1 ? 'Unentschieden' : me.length ? (won ? 'Sieg!' : 'Niederlage') : `${W[0]?.name || 'Niemand'} gewinnt!`, text: W.length ? `${W.map((t) => t.name).join(' und ').replace(/[<>&]/g, '')} ${W.length > 1 ? 'haben' : 'hat'} das Feld behauptet.` : 'Am Ende war niemand mehr da.' };
    if (cfg.special === 'survival') { r.title = `Welle ${g.s.wave} erreicht`; r.text = 'Tapfer gekämpft! Schaffst du beim nächsten Mal eine mehr?'; } if (o.replay) { r.title = 'Ende der Wiederholung'; }
    if (this.mis && !o.replay) {
      const { m, key } = this.mis; if (won) { const q = rate(m, g), before = this.st.stars(), tab = key ? (P.challenge ||= {}) : P.missions, old = tab[key || m.id] || { stars: 0, score: 0 }; r.title = 'Mission geschafft!'; r.text = m.name; r.stars = q.stars; r.score = q.score; r.best = q.score > old.score; tab[key || m.id] = { stars: Math.max(old.stars, q.stars), score: Math.max(old.score, q.score), rounds: g.s.round }; if (!key) { if (!old.stars) this.pr.add('missions'); const n = this.st.stars(); this.pr.max('stars', n); const u = Object.keys(UNLOCK).filter((k) => UNLOCK[k] > before && UNLOCK[k] <= n).map((k) => HATS[k] || OUTFITS[k]).concat(this.data.presets.filter((p) => p.stars > before && p.stars <= n).map((p) => `Karte „${p.name}“`)); if (u.length) r.unlock = `Freigeschaltet: <b>${u.join(', ')}</b>`; const i = this.data.missions.findIndex((x) => x.id === m.id), nx = this.data.missions[i + 1]; if (nx && !nx.bonus) { r.next = 'Nächste Mission'; r.go = () => { this.home(); this.ui.brief(nx); }; } } } else { r.title = 'Mission gescheitert'; r.text = 'Kopf hoch, der nächste Versuch gelingt bestimmt.'; }
    }
    o.done?.(w); this.st.save(); const b = this.back; if (!r.go) r.go = b ? () => { this.home(); b(); } : null; this.ui.result(r);
  }

  // ------------------------------------------------ Schleife
  frame(now) {
    requestAnimationFrame((t) => this.frame(t)); if (this.ed) { this.last = now; return; } const ms = Math.max(0, Math.min(100, now - this.last)); this.last = now; const t0 = performance.now(); if (!this.match) return; const R = this.R, g = this.g;
    this.fps += (1000 / Math.max(1, ms) - this.fps) * 0.05; let a = 1; const hold = (this.paused && !this.match.net) || this.frozen; g.paused = hold;
    if (R.slow > 0) R.slow -= ms * 0.06; const slo = R.slow > 0 && this.st.p.settings.slowmo && !this.match.net ? 0.32 : 1; this.scale += (slo - this.scale) * 0.12;
    if (!hold && this.ended < 3) { a = this.match.advance(ms * this.scale, () => R.keep()); if (this.playing && (this.pt = (this.pt || 0) + ms) > 30000) { this.pr.add('minutes', this.pt / 60000); this.pt = 0; } if (this.match.replay && !this.ended && this.match.fi >= this.match.replay.frames.length) { this.outcome = { w: -1, o: { replay: 1 }, cfg: g.cfg, mine: () => false }; this.ended = 2; this.endT = 0; } }
    else if (!this.playing || this.frozen) a = 1; if (this.ended === 1) { this.ended = 2; this.endT = 0; } if (this.ended === 2 && (this.endT += ms) > 3600) this.finish();
    if (!this.playing) { const c = R.cam; c.man = 99; const v = c.vw / 2 / c.zoom; c.mx = g.t.w * 0.5 + Math.sin(now * 0.00007) * Math.max(0, g.t.w / 2 - v) - v * 0.25; c.my = g.s.water * 0.62; c.user = 0.85; if (Math.random() < 0.004) { const m = g.s.moles[(Math.random() * g.s.moles.length) | 0]; if (m && m.alive) { m.an = 'cheer'; m.at = R.t; } } } else if (this.wasHome) R.cam.user = 1; this.wasHome = !this.playing;
    const mo = this.input.mouse, w = mo && R.cam.toWorld(...mo); R.draw(hold ? 0 : (Math.min(ms, 50) / 16.667) * this.scale, a, { wx: w?.[0], wy: w?.[1], mine: this.match.localTurn(), hideTags: !this.playing, hideAim: !this.playing, team: this.match.localTurn() ? g.s.team : -1 }); if (this.playing && this.ended < 3) this.hud.update(ms / 16.667);
    this.ft += (performance.now() - t0 - this.ft) * 0.05; this.adapt(ms);
  }
  /** Automatische Qualität: bei anhaltend niedriger Bildrate eine Stufe herunter */
  adapt(ms) { if (this.st.p.settings.quality !== 'auto' || document.hidden || !document.hasFocus() || !this.playing || this.paused) return; this.lowT = this.ft > 13 ? this.lowT + ms : Math.max(0, this.lowT - ms * 0.5); if (this.lowT > 5000) { const l = Object.keys(QUALITY), i = l.indexOf(this.R.qn); this.lowT = 0; if (i > 0) { this.autoQ = l[i - 1]; this.R.setQuality(this.autoQ); this.R.preload(); } } }
  pwa() {
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.canInstall = e; const b = document.querySelector('[data-g=install]'); if (b) b.hidden = false; }); if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol) || !globalThis.__BB_DATA__) return;
    fetch('service-worker.js', { method: 'HEAD' }).then((r) => { if (!r.ok) return; const l = document.createElement('link'); l.rel = 'manifest'; l.href = 'manifest.webmanifest'; document.head.append(l); return navigator.serviceWorker.register('service-worker.js').then((reg) => { const ask = (w) => { const d = this.ui.toast('Eine neue Version ist da. <button class="btn sm">Jetzt laden</button>', 20000); d.querySelector('button').onclick = () => { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload()); w.postMessage('skip'); }; }; if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting); reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w); }); }); }); }).catch(() => {});
  }
  install() { this.canInstall?.prompt?.(); }
}
const app = new App(); globalThis.BB = app;
app.init().catch((e) => { console.error(e); load.querySelector('p').textContent = 'Das Spiel konnte nicht geladen werden: ' + e.message; load.querySelector('.sp').remove(); });
