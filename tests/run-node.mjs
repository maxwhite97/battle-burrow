// Aufruf: node tests/run-node.mjs   (Node 18+, keine Abhängigkeiten)
import { readFile } from 'node:fs/promises';
import { assemble, DATA_FILES } from '../js/engine/data.js';
import { tests } from './suite.js';

const j = {};
for (const f of DATA_FILES) j[f] = JSON.parse(await readFile(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
let bad = 0;
for (const t of tests(assemble(j))) {
  const t0 = performance.now();
  try { await t.f(); console.log(`ok   ${t.name} (${Math.round(performance.now() - t0)} ms)`); } catch (e) { bad++; console.error(`FAIL ${t.name}\n     ${e.stack}`); }
}
console.log(bad ? `${bad} Test(s) fehlgeschlagen` : 'Alle Tests bestanden');
process.exit(bad ? 1 : 0);
