// Web-Worker-Einstieg: rechnet KI-Züge abseits des Hauptthreads.
import { think } from './think.js';
import { Terrain } from '../terrain/terrain.js';

self.onmessage = (e) => {
  const { id, st } = e.data;
  try {
    const t = new Terrain(st.tw, st.th); t.mat = new Uint8Array(st.mat); st.terrain = t;
    self.postMessage({ id, plan: think(st) });
  } catch (err) { self.postMessage({ id, error: String(err) }); }
};
