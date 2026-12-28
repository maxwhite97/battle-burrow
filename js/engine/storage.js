// Dauerhafte Speicherung: Profil in LocalStorage, große Daten (Karten, Replays, Spielstände) in IndexedDB.
import { RNG } from './util.js';
const KEY = 'battle-burrow.profile', STORES = ['maps', 'replays', 'saves', 'scenarios'];
export const COLORS = ['#ff8a2a', '#4c9be8', '#58c96b', '#ff5d8f', '#ffd24a', '#a883f0', '#3cc9c0', '#e8574a'];
export const BINDS = { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], fire: ['Space'], jump: ['Enter'], next: ['Tab'], inv: ['KeyQ'], pause: ['Escape'], full: ['KeyF'], skip: ['KeyX'], cam: ['KeyC'] };
export const BINDNAMES = { left: 'Links', right: 'Rechts', up: 'Zielen hoch', down: 'Zielen runter', fire: 'Aktion / Aufladen', jump: 'Springen', next: 'Figur wechseln', inv: 'Inventar', pause: 'Pause', full: 'Vollbild', skip: 'Zug beenden', cam: 'Kamera zentrieren' };
export const DEFAULTS = { quality: 'auto', music: 0.5, sfx: 0.8, voice: 0.8, shake: 1, slowmo: true, flash: true, mouse: true, debug: false, path: false, touch: 'auto', stun: '', binds: BINDS };
const TN = ['Die Wühler', 'Team Tiefgang', 'Schaufelgarde', 'Erdlinge', 'Krümelcrew', 'Lehmlegenden', 'Tunnelblick', 'Hügelhelden'], N = ['Buddel', 'Mulle', 'Schnuff', 'Grabbert', 'Krume', 'Wurzel', 'Zottel', 'Pfote', 'Lehmann', 'Stollen', 'Maulina', 'Gräbchen', 'Ferdi', 'Humus', 'Kuhle', 'Dreckspatz', 'Trüffel', 'Moosi', 'Kiesel', 'Schippe', 'Torfi', 'Knolle', 'Erdmute', 'Schacht'];
export function defaultTeams() { const r = new RNG(77), hats = ['miner', 'beanie', 'bandana', 'pot', 'flower', 'none'], out = ['none', 'scarf', 'vest', 'stripes', 'tie'], faces = ['normal', 'angry', 'smug', 'sleepy', 'crazy', 'cute']; return TN.map((name, i) => ({ name, color: COLORS[i], roster: Array.from({ length: 8 }, (_, k) => ({ name: N[(i * 5 + k * 3 + (k > 3 ? 1 : 0)) % N.length], voice: r.int(0, 5), look: { fur: (i + k) % 6, hat: k ? r.pick(hats) : hats[i % 5], outfit: r.pick(out), face: r.pick(faces), cheer: r.pick(['jump', 'spin', 'dance', 'flex']), tomb: r.int(0, 5), lines: [] } })) })); }

export class Storage {
  constructor() {
    let p = null; try { p = JSON.parse(localStorage.getItem(KEY)); } catch {}
    this.p = { v: 1, stats: {}, missions: {}, ach: {}, items: {}, worlds: {}, teamStats: {}, wave: 0, teams: defaultTeams(), mods: [], ...(p || {}) }; this.p.settings = { ...DEFAULTS, ...(p?.settings || {}) }; this.p.settings.binds = { ...BINDS, ...(p?.settings?.binds || {}) }; this.mem = {}; this.db = this.open();
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.p)); return true; } catch { return false; } }
  open() { return new Promise((res) => { try { const r = indexedDB.open('battle-burrow', 1); r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null); } catch { res(null); } }); }
  async tx(st, mode, fn) { const db = await this.db; if (!db) { const m = (this.mem[st] ||= new Map()); return fn(null, m); } return new Promise((res, rej) => { const t = db.transaction(st, mode), r = fn(t.objectStore(st)); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); }); }
  put(st, o) { o.id ||= Date.now().toString(36) + Math.random().toString(36).slice(2, 6); return this.tx(st, 'readwrite', (s, m) => (s ? s.put(o) : void m.set(o.id, o))).then(() => o.id); }
  all(st) { return this.tx(st, 'readonly', (s, m) => (s ? s.getAll() : { result: [...m.values()] })).then((r) => (Array.isArray(r) ? r : r?.result || [])); }
  get(st, id) { return this.tx(st, 'readonly', (s, m) => (s ? s.get(id) : { result: m.get(id) })).then((r) => (r && r.result !== undefined && !r.id ? r.result : r)); }
  del(st, id) { return this.tx(st, 'readwrite', (s, m) => (s ? s.delete(id) : void m.delete(id))); }
  async export() { const o = { app: 'battle-burrow', v: 1, profile: this.p, db: {} }; for (const s of STORES) o.db[s] = await this.all(s); return JSON.stringify(o); }
  async import(txt) { const o = JSON.parse(txt); if (o.app !== 'battle-burrow' || !o.profile || !Array.isArray(o.profile.teams)) throw new Error('Das ist keine Battle-Burrow-Sicherung.'); this.p = o.profile; this.save(); for (const s of STORES) for (const e of o.db?.[s] || []) if (e && e.id) await this.put(s, e); }
  stars() { return Object.values(this.p.missions).reduce((a, m) => a + (m.stars || 0), 0); }
}

/** Statistik und Erfolge. onAch(erfolg) wird bei Freischaltung gerufen. */
export class Progress {
  constructor(store, data, onAch) { this.st = store; this.data = data; this.onAch = onAch; }
  add(k, n = 1) { const s = this.st.p.stats; s[k] = (s[k] || 0) + n; this.check(k); }
  max(k, n) { const s = this.st.p.stats; if (n > (s[k] || 0)) { s[k] = n; this.check(k); } }
  check(k) { const s = this.st.p.stats; for (const a of this.data.achievements) if (a.stat === k && !this.st.p.ach[a.id] && s[k] >= a.n) { this.st.p.ach[a.id] = Date.now(); this.onAch?.(a); } }
  /** Zählt nur Aktionen menschlicher Teams dieses Geräts. */
  hook(g, mine) {
    const P = this.st.p, M = (src) => src && src.team != null && mine(src.team); let hit = 0, kos = 0; const flush = () => { if (hit) this.max('bestHit', hit); if (kos) this.max('bestMulti', kos); hit = kos = 0; };
    P.worlds[g.world.id] = 1; this.max('worldsPlayed', Object.keys(P.worlds).length);
    g.on('hurt', (m, d, src, ty) => { if (!M(src)) return; if (g.s.teams[src.team].side === g.s.teams[m.team].side) { if (src.mole === m.id) this.add('selfhits'); return; } hit += d; this.add('dmg', d); const it = src.it || ty; if (it) this.add('hit_' + it); });
    g.on('ko', (m, src) => { if (M(src) && g.s.teams[src.team].side !== g.s.teams[m.team].side) { this.add('kos'); kos++; } }); g.on('drown', (m, src) => { if (M(src) && g.s.teams[src.team].side !== g.s.teams[m.team].side) { this.add('drowns'); if (!m.ko) { this.add('kos'); kos++; } } });
    g.on('use', (m, it) => { if (!mine(m.team)) return; this.add('use_' + it.id); P.items[it.id] = (P.items[it.id] || 0) + 1; this.max('itemsUsed', Object.keys(P.items).length); }); g.on('collect', (m) => mine(m.team) && this.add('crates')); g.on('frozen', () => this.add('frozen')); g.on('boom', (x, y, f, src) => { this.add('booms'); if (src && src.k === 'barrel') this.add('barrels'); }); g.on('wave', (n) => this.max('wave', n)); g.on('phase', (p) => (p === 'next' || p === 'over') && flush());
    g.on('over', (w) => {
      flush(); const s = g.s, me = s.teams.filter((t) => mine(t.id)); if (!me.length) { this.st.save(); return; } const sp = g.cfg.special; if (sp !== 'training' && sp !== 'sandbox') { this.add('games'); const won = me.some((t) => t.side === w); this.add(won ? 'wins' : w === -1 ? 'draws' : 'losses');
        for (const t of me) { const q = (P.teamStats[t.name] ||= { g: 0, w: 0, k: 0, d: 0 }); q.g++; q.w += t.side === w ? 1 : 0; q.k += t.kos; q.d += t.dmg; }
        if (won) { const own = s.moles.filter((m) => mine(m.team)), al = own.filter((m) => m.alive && !m.ko).length; if (al === own.length) this.add('flawless'); if (al === 1 && own.length > 1) this.add('lastone'); if (s.teams.some((t) => t.ctrl === 'ai' && t.level >= 6 && t.side !== w)) this.add('winsExpert'); } }
      this.st.save();
    });
  }
}
