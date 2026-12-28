// Testfälle ohne DOM-Abhängigkeit. Laufen im Browser (tests/index.html) und in Node (tests/run-node.mjs).
import { RNG, rleEncode, rleDecode, SpatialHash } from '../js/engine/util.js';
import { Terrain } from '../js/terrain/terrain.js';
import { generate, SHAPES } from '../js/terrain/generator.js';
import { Game, B } from '../js/engine/game.js';
import { AIController } from '../js/ai/controller.js';
import { missionConfig } from '../js/campaign/campaign.js';
import { applyMod } from '../js/engine/data.js';

const ok = (c, m) => { if (!c) throw new Error(m || 'Bedingung verletzt'); };
const eq = (a, b, m) => ok(a === b, `${m || 'ungleich'}: ${a} ≠ ${b}`);
const roster = (p) => Array.from({ length: 8 }, (_, i) => ({ name: p + i, look: {} }));
export const team = (name, ctrl, side, o = {}) => ({ name, color: '#f80', ctrl, side, level: 3, roster: roster(name), ...o });
export function mk(data, o = {}) { const g = new Game(data, { seed: 5, gen: { world: 'alpen', w: 1400, h: 800 }, teams: [team('A', 'ai', 0), team('B', 'ai', 1)], ...o }); g.syncAI = true; return g; }
/** Flache Testkarte */
export function flat(o = {}) { const t = new Terrain(1200, 700); t.rect(0, 400, 1200, 300, 1); return { world: 'burg', terrain: t, water: 660, spawns: [[200, 390], [600, 390], [300, 390], [700, 390]], decos: [], wind: 0, ...o }; }
export const run = (g, n, inp) => { for (let i = 0; i < n; i++) g.step(typeof inp === 'function' ? inp(i) : inp); };
const quiet = { ev: { crates: false, heal: false, mech: false, weather: false, wind: false }, teamSize: 1, handover: false };
export const duel = (data, o = {}) => { const g = mk(data, { map: flat(o.map), fixedSpawns: true, rules: { ...quiet, ...o.rules }, teams: o.teams }); if (!o.teams) { /* Standardteams */ } return g; };
const teams2 = () => [team('A', 'human', 0), team('B', 'human', 1)];
export function autoplay(g, max = 60 * 60 * 30) { const c = new AIController(g); let n = 0; while (g.s.phase !== 'over' && n++ < max) g.step(c.input()); return n; }

export function tests(data) {
  const T = [], t = (name, f) => T.push({ name, f });
  t('RLE ist verlustfrei', () => { const r = new RNG(3), a = new Uint8Array(50000).map((_, i) => (i % 700 < 500 ? 3 : r.int(0, 15))), b = rleDecode(rleEncode(a), a.length); ok(a.every((v, i) => v === b[i])); });
  t('Zufallsgenerator ist reproduzierbar', () => { const a = new RNG(9), b = new RNG(9); for (let i = 0; i < 100; i++) eq(a.next(), b.next()); });
  t('Räumliches Hashgitter findet Nachbarn', () => { const h = new SpatialHash(50); h.add({ x: 10, y: 10 }); h.add({ x: 400, y: 10 }); let n = 0; h.query(20, 20, 30, () => n++); eq(n, 1); });
  t('Krater entfernt Gelände, Fels widersteht stärker als Erde', () => { const a = new Terrain(200, 200), b = new Terrain(200, 200); a.rect(0, 0, 200, 200, 1); b.rect(0, 0, 200, 200, 2); const x = a.carve(100, 100, 30).n, y = b.carve(100, 100, 30).n; ok(x > 2500 && y < x * 0.6); ok(!a.solid(100, 100)); });
  t('Abgetrennte Geländestücke brechen ab', () => { const a = new Terrain(400, 300); a.rect(0, 200, 400, 100, 1); a.rect(150, 100, 40, 20, 1); const q = a.detach(170, 110, 30); eq(q.length, 1); eq(q[0].n, 800); ok(!a.solid(160, 110)); });
  t('Nur betroffene Geländeblöcke werden neu gezeichnet', () => { const a = new Terrain(1280, 640); a.rect(0, 0, 1280, 640, 1); a.dirty.clear(); a.carve(64, 64, 20); ok(a.dirty.size >= 1 && a.dirty.size <= 4, a.dirty.size); });
  t('Alle Welten erzeugen spielbare Karten', () => { for (const w of data.worlds) { const m = generate({ world: w.id, seed: 11 }, data.worlds); ok(m.spawns.length >= 16, `${w.id}: nur ${m.spawns.length} Startplätze`); } });
  t('Alle Geländeformen liefern Startplätze', () => { for (const s in SHAPES) for (const seed of [1, 2, 3]) { const m = generate({ world: 'burg', shape: s, seed }, data.worlds); ok(m.spawns.length >= 16, `${s}/${seed}: ${m.spawns.length}`); } });
  t('Gleicher Seed ergibt gleiche Karte', () => { const a = generate({ world: 'dino', seed: 8 }, data.worlds), b = generate({ world: 'dino', seed: 8 }, data.worlds); eq(a.terrain.hash(), b.terrain.hash()); });
  t('Mindestens 40 Gegenstände, alle vollständig beschrieben', () => { const l = Object.values(data.items).filter((i) => !i.hidden); ok(l.length >= 40); for (const i of l) ok(i.name && i.desc.length > 15 && i.snd && i.act && i.ammo !== undefined, i.id); });
  t('50 Missionen, 15 Welten, 50 Erfolge', () => { ok(data.missions.length >= 50, 'Missionen ' + data.missions.length); eq(data.worlds.length, 15); ok(data.achievements.length >= 50, 'Erfolge ' + data.achievements.length); });

  const start = (o = {}) => { const g = duel(data, { teams: teams2(), ...o }); run(g, 90); eq(g.s.phase, 'turn'); return g; };
  t('Laufen, Springen und Landen', () => { const g = start(), m = g.cur, x = m.x; run(g, 60, { b: B.R }); ok(m.x > x + 40, m.x - x); const y = m.y; g.step({ b: B.JUMP }); run(g, 12); ok(m.y < y - 15); run(g, 100); ok(m.g && Math.abs(m.y - y) < 2); });
  t('Fallschaden bei tiefem Sturz', () => { const g = start(), m = g.cur; m.y = 100; m.fy = 100; m.g = 0; run(g, 200); ok(m.hp < 100 && m.hp > 20, m.hp); });
  t('Schuss lädt auf, trifft, beendet den Zug und wechselt das Team', () => { const g = start(), a = g.s.team; run(g, 50, { b: B.FIRE, a: -0.7 }); g.step({ b: 0 }); eq(g.s.fired, 1); run(g, 900); ok(g.s.team !== a && g.s.turn === 2, `${g.s.phase} ${g.s.turn}`); });
  t('Zugtimer läuft ab', () => { const g = start({ rules: { turnTime: 15 } }); run(g, 60 * 15 + 200); ok(g.s.turn >= 2); });
  t('Ertrinken und Sieg', () => { const g = start(); g.s.moles[1].y = 690; let w = null; g.on('over', (x) => (w = x)); run(g, 900); eq(w, 0); });
  t('Fässer zünden in Kettenreaktion', () => { const g = start(); for (let i = 0; i < 4; i++) g.addMapObj({ k: 'barrel', x: 900 + i * 40, y: 391 }); let n = 0; g.on('boom', () => n++); g.explode(900, 391, { r: 20, dmg: 10, kb: 3 }, null); run(g, 300); ok(n >= 5, n); });
  t('Jeder Gegenstand läuft ohne Fehler durch und der Zug endet immer', () => {
    for (const it of Object.values(data.items).filter((i) => !i.hidden)) {
      const g = duel(data, { teams: teams2(), rules: { infinite: true, turnTime: 20, teamSize: 2 } }); run(g, 90); const m = g.cur; let used = 0; g.on('use', () => used++);
      g.step({ b: 0, c: [['sel', it.id]] }); eq(g.team.sel, it.id);
      if (it.use === 'target') { const p = it.act === 'teleport' ? [420, 330] : [330, 380]; g.step({ b: 0, c: [['tgt', p[0], p[1] - (it.clicks ? 40 : 0)]] }); g.step({ b: 0, c: [['tgt', 460, 340]] }); }
      else { const a = it.act === 'rope' ? -1.2 : -0.6; if (it.act === 'rope') g.t.rect(150, 150, 300, 30, 1); run(g, 45, { b: B.FIRE, a }); g.step({ b: 0 }); }
      ok(used > 0, `${it.id} wurde nicht ausgelöst`);
      let n = 0; while (g.s.turn === 1 && n++ < 60 * 62) g.step({ b: n % 90 < 40 ? B.R : 0 });
      ok(g.s.turn > 1 || g.s.phase === 'over', `${it.id}: Zug endet nicht (${g.s.phase})`); ok(Number.isFinite(m.x + m.y), it.id);
    }
  });
  t('Eingefrorene Figuren setzen aus', () => { const g = start(); g.s.moles[1].frozen = 1; g.step({ b: 0, c: [['skip']] }); run(g, 400); eq(g.s.team, 0); });
  t('Schutzschild schluckt Schaden', () => { const g = start(), m = g.cur; m.shield = 60; g.hurt(m, 40, null, 'x'); eq(m.hp, 100); eq(m.shield, 20); });
  t('Portale transportieren Figuren', () => { const g = start(), m = g.cur; g.portals(m.x + 60, m.y, 900, 380, 9); run(g, 80, { b: B.R }); ok(m.x > 850, m.x); });
  t('Schnappschuss stellt den Zustand exakt wieder her', () => { const g = mk(data), c = new AIController(g); for (let i = 0; i < 1500; i++) g.step(c.input()); const h = new Game(data, g.cfg, JSON.parse(JSON.stringify(g.snapshot()))); eq(h.checksum(), g.checksum()); run(g, 300); run(h, 300); eq(h.checksum(), g.checksum(), 'nach 300 Ticks'); });
  t('Gleiche Eingaben ergeben gleiches Spiel (Replay/Online)', () => { const g = mk(data, { gen: { world: 'dschungel', w: 1400, h: 800 } }), h = mk(data, { gen: { world: 'dschungel', w: 1400, h: 800 } }), c = new AIController(g); for (let i = 0; i < 6000; i++) { const inp = JSON.parse(JSON.stringify(c.input())); g.step(inp); h.step(inp); } eq(h.checksum(), g.checksum()); });
  t('KI trifft auf freier Fläche', () => { let hits = 0; for (let k = 0; k < 6; k++) { const g = duel(data, { teams: [team('A', 'ai', 0, { level: 6 }), team('B', 'ai', 1)] }); g.s.rng = k; g.s.moles[1].x = 480 + k * 90; g.syncAI = true; const c = new AIController(g); while (g.s.turn < 2 && g.s.tick < 9000) g.step(c.input()); if (g.s.moles[1].hp < 100) hits++; } ok(hits >= 5, `${hits}/6 Treffer`); });
  t('KI-Partien enden in allen 15 Welten', () => { for (const w of data.worlds) { const g = mk(data, { seed: 21, gen: { world: w.id, w: 1500, h: 850 }, rules: { teamSize: 2, sdRound: 5 } }), n = autoplay(g); ok(g.s.phase === 'over', `${w.id}: nicht beendet nach ${n} Ticks, Runde ${g.s.round}`); } });
  t('Alle Missionen lassen sich starten und haben gültige Ziele', () => { for (const m of data.missions) { const g = new Game(data, missionConfig(data, m)); run(g, 120); const k = { collect: 'star', targets: 'target', rescue: 'captive', reach: 'goal' }[m.goal.type]; if (k) ok(g.s.objs.some((o) => o.k === k) , `${m.id}: Ziel fehlt`); ok(g.s.phase === 'turn' || g.s.phase === 'ready', `${m.id}: ${g.s.phase}`); ok(g.s.moles.every((q) => q.alive), `${m.id}: Figur verloren`); } });
  t('Mods fügen Gegenstände hinzu', () => { const d = JSON.parse(JSON.stringify(data)); applyMod(d, { items: [{ id: 'testball', base: 'farbball', name: 'Test', fx: { dmg: 99 } }] }); eq(d.items.testball.fx.dmg, 99); eq(d.items.testball.fx.r, data.items.farbball.fx.r); });
  return T;
}
