// Übersetzt Missionsdaten (data/missions.json) in Spielkonfigurationen und bewertet Ergebnisse.
import { generate } from '../terrain/generator.js';
import { RNG } from '../engine/util.js';

const FOES = ['Rostpfoten', 'Grabenbande', 'Schlammspecht-Clan', 'Nachtbuddler', 'Kellerkinder', 'Lehmbrigade', 'Wurzelwürger'];
const NAMES = ['Knorz', 'Schorf', 'Grummel', 'Matsch', 'Zausel', 'Brösel', 'Muffel', 'Krallo'];
const HATS = ['none', 'miner', 'pot', 'viking', 'beanie', 'bandana'];
const LEFT = { collect: 'star', targets: 'target', rescue: 'captive' };

export function foeRoster(seed, n = 8, boss) {
  const r = new RNG(seed); return Array.from({ length: n }, (_, i) => ({ name: boss && !i ? boss : NAMES[(i + seed) % NAMES.length], boss: boss && !i ? 1 : 0, voice: r.int(0, 5), look: { fur: r.int(0, 5), hat: boss && !i ? 'crown' : r.pick(HATS), outfit: r.pick(['none', 'scarf', 'vest']), face: r.pick(['angry', 'normal', 'smug']) } }));
}

/** Platziert Missionsziele auf erreichbaren Flächen bzw. in der Luft darüber. */
export function missionConfig(data, m, hero) {
  const gen = { w: 1700, h: 900, obst: 0.2, ...m.gen, world: m.world, seed: m.seed };
  const map = generate(gen, data.worlds), r = new RNG(m.seed + 5), W = map.terrain.w, sp = map.spawns.slice().sort((a, b) => a[0] - b[0]), objs = [];
  const start = sp[Math.floor(sp.length * 0.12)], far = sp.slice().sort((a, b) => Math.abs(b[0] - start[0]) - Math.abs(a[0] - start[0]));
  const n = m.goal.n || 3, k = LEFT[m.goal.type];
  if (k) for (let i = 0; i < n; i++) {
    const near = m.goal.near || 1, c = sp.filter((p) => Math.abs(p[0] - start[0]) > 90 && Math.abs(p[0] - start[0]) < W * near), p = c[Math.floor(((i + r.range(0.15, 0.85)) / n) * c.length)] || far[i];
    objs.push({ k, x: p[0], y: p[1] - (k === 'captive' ? 1 : m.goal.air ? Math.min(p[1] - 60, r.range(30, 110)) : 6), r: 10, ...(k === 'target' && m.goal.move ? { mv: 45, ms: r.range(0.7, 1.4) } : {}) });
  }
  if (m.goal.type === 'reach') { const p = far[0]; objs.push({ k: 'goal', x: p[0], y: p[1] - 8, r: 20 }); }
  const me = { name: hero?.name || 'Die Wühler', color: hero?.color || '#ff8a2a', side: 0, ctrl: 'human', roster: hero?.roster || foeRoster(3), size: m.size || 3, hp: m.hp || 100 };
  if (m.goal.type !== 'ko' && m.goal.type !== 'boss' && m.goal.type !== 'survive') { me.size = m.size || 1; me.spawns = [start, ...sp.filter((p) => p !== start && Math.abs(p[0] - start[0]) < 260)].slice(0, me.size); }
  const teams = [me];
  for (let i = 0; i < (m.foes ?? 0); i++) teams.push({ name: m.boss ? m.boss : FOES[(m.seed + i) % FOES.length], color: ['#4c9be8', '#c65bd6', '#58b85c'][i % 3], side: 1, ctrl: 'ai', level: m.level || 2, persona: m.persona || 'balanced', roster: foeRoster(m.seed + i, 8, m.boss), size: m.fsize || 3, hp: m.fhp || 100 });
  const solo = teams.length === 1;
  return {
    seed: m.seed, special: 'mission', mission: m.id, map, teams, objs, goal: m.goal,
    rules: { turnTime: m.turn || (solo ? 0 : 45), handover: false, fallDmg: true, sdRound: m.sd || (solo ? 999 : 15), items: m.items, windMax: m.wind ?? 1, grav: m.grav || 1, teamSize: 3, ev: { crates: !solo, heal: !solo, ...(m.ev || {}) } },
  };
}

/** Sterne: 1 = geschafft, 2/3 = Zielvorgabe der Mission unterboten bzw. Team in guter Verfassung. */
export function rate(m, g) {
  const s = g.s, par = m.par || (m.goal.type === 'survive' ? 0 : m.foes ? 12 : m.goal.time ? 0 : 6);
  let hp = 0, max = 0; for (const q of s.moles) if (q.team === 0) { hp += Math.max(0, Math.min(q.hp, q.max)); max += q.max; }
  const f = hp / max; let st = 1;
  if (m.goal.time) { const t = s.tick / 60 / m.goal.time; if (t < 0.75) st++; if (t < 0.5) st++; }
  else { if (!par || s.round <= par) st++; if (f > 0.6) st++; }
  return { stars: Math.min(3, st), score: Math.round(1000 * st + 1500 * f + Math.max(0, 30 - s.round) * 50 + s.teams[0].dmg * 2) };
}
