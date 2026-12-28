// Lädt die Spieldaten: im Einzeldatei-Build eingebettet, in der Entwicklung per fetch.
export const DATA_FILES = ['items', 'maps', 'game-modes', 'missions', 'achievements'];
export function assemble(j) {
  const items = {}; for (const i of j.items.items) items[i.id] = i;
  return { items, cats: j.items.categories, worlds: j.maps.worlds, presets: j.maps.presets, defaults: j['game-modes'].defaults, modes: j['game-modes'].modes, missions: j.missions.missions, achievements: j.achievements.achievements };
}
export async function loadData(base = '') {
  if (globalThis.__BB_DATA__) return assemble(globalThis.__BB_DATA__);
  const j = {}; await Promise.all(DATA_FILES.map(async (f) => { const r = await fetch(`${base}data/${f}.json`); if (!r.ok) throw new Error(`data/${f}.json fehlt`); j[f] = await r.json(); }));
  return assemble(j);
}
/** Mod-Schnittstelle: fügt Gegenstände und Welten aus einer JSON-Datei hinzu oder ändert vorhandene. */
export function applyMod(data, mod) {
  let n = 0;
  for (const it of mod.items || []) {
    if (!/^[a-z0-9_]{2,24}$/.test(it.id || '')) throw new Error('Ungültige Gegenstands-ID');
    const base = data.items[it.id] || data.items[it.base || 'farbball'];
    const m = { ...JSON.parse(JSON.stringify(base)), ...it }; for (const k of ['proj', 'fx', 'sub', 'subfx', 'melee', 'ray', 'strike']) if (it[k]) m[k] = { ...(base[k] || {}), ...it[k] };
    if (!data.items[it.id]) m.iconOf = it.iconOf || base.iconOf || base.id;
    for (const k of ['name', 'desc']) m[k] = String(m[k] ?? '').slice(0, 200);
    data.items[it.id] = m; n++;
  }
  for (const w of mod.worlds || []) { const base = data.worlds.find((x) => x.id === (w.id)) || data.worlds.find((x) => x.id === w.base) || data.worlds[0], i = data.worlds.findIndex((x) => x.id === w.id), m = { ...base, ...w }; if (i >= 0) data.worlds[i] = m; else data.worlds.push(m); n++; }
  return n;
}
