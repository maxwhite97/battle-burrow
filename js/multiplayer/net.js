// Serverloser Mehrspielermodus über WebRTC-Datenkanäle. Der Verbindungscode wird manuell ausgetauscht.
// Der Host ist maßgeblich: Er sammelt Eingaben, verteilt Takt-Pakete und stellt bei Prüfsummenfehlern den Zustand wieder her.
import { slimCfg } from '../engine/match.js';

const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))), dec = (s) => JSON.parse(decodeURIComponent(escape(atob(s.trim().replace(/\s+/g, '')))));
const PART = 15000;

class Peer {
  constructor(net, id, stun) { this.net = net; this.id = id; this.parts = {}; this.pc = new RTCPeerConnection({ iceServers: stun ? [{ urls: stun }] : [] }); this.pc.onconnectionstatechange = () => { const s = this.pc.connectionState; clearTimeout(this.dt); if (s === 'failed' || s === 'closed') this.lost(); else if (s === 'disconnected') this.dt = setTimeout(() => this.lost(), 9000); }; }
  lost() { if (this.gone) return; this.gone = true; this.net.onleave?.(this); }
  use(ch) { this.ch = ch; ch.onopen = () => this.net.onpeer?.(this); ch.onclose = () => this.lost(); ch.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.t === 'p') { const q = (this.parts[m.i] ||= []); q[m.k] = m.d; if (q.filter((x) => x !== undefined).length === m.n) { delete this.parts[m.i]; m = JSON.parse(q.join('')); } else return; } this.net.recv(this, m); }; }
  send(o) { if (this.ch?.readyState !== 'open') return; const s = JSON.stringify(o); if (s.length < PART) return this.ch.send(s); const i = (this.pi = (this.pi || 0) + 1), n = Math.ceil(s.length / PART); for (let k = 0; k < n; k++) this.ch.send(JSON.stringify({ t: 'p', i, k, n, d: s.slice(k * PART, (k + 1) * PART) })); }
  ice() { return new Promise((r) => { if (this.pc.iceGatheringState === 'complete') return r(); const t = setTimeout(r, 4000); this.pc.addEventListener('icegatheringstatechange', () => { if (this.pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); }); }
}

export class Net {
  constructor(host, stun) { this.host = host; this.me = 0; this.peers = []; this.stun = stun; this.buffer = []; this.out = []; this.inp = {}; this.sum = {}; this.stats = { resyncs: 0, checks: 0 }; }
  // --- Verbindungsaufbau ---
  async offer() { const p = new Peer(this, this.peers.length + 1, this.stun); this.pending = p; p.use(p.pc.createDataChannel('bb', { ordered: true })); await p.pc.setLocalDescription(await p.pc.createOffer()); await p.ice(); return enc({ v: 1, id: p.id, s: p.pc.localDescription.sdp }); }
  async answer(code) { const o = dec(code); if (!o.s) throw new Error('Ungültiger Code'); this.me = o.id; const p = new Peer(this, 0, this.stun); this.peers = [p]; p.pc.ondatachannel = (e) => p.use(e.channel); await p.pc.setRemoteDescription({ type: 'offer', sdp: o.s }); await p.pc.setLocalDescription(await p.pc.createAnswer()); await p.ice(); return enc({ v: 1, a: p.pc.localDescription.sdp }); }
  async accept(code) { const o = dec(code), p = this.pending; if (!o.a || !p) throw new Error('Ungültiger Antwortcode'); await p.pc.setRemoteDescription({ type: 'answer', sdp: o.a }); this.peers.push(p); }
  all(o) { for (const p of this.peers) if (!p.gone) p.send(o); }
  // --- Spielbetrieb ---
  start(match) { this.match = match; this.out = []; this.all({ t: 'start', cfg: slimCfg(match.cfg), snap: match.g.snapshot() }); }
  remote(owner) { const q = (this.inp[owner] ||= { b: 0, a: null, c: [] }); const r = { b: q.b, a: q.a, c: q.c.length ? q.c : null }; q.a = null; q.c = []; return r; }
  sendInput(i) { const k = `${i.b}`; if (k !== this.lk || i.a != null || i.c) { this.lk = k; this.peers[0]?.send({ t: 'i', b: i.b, a: i.a, c: i.c }); } }
  next() { return this.buffer.shift(); }
  after(g, inp, match) {
    this.match = match; const n = g.s.tick;
    if (this.host) { this.out.push(inp.a == null && !inp.c ? inp.b : [inp.b, inp.a, inp.c]); if (this.out.length >= 3) { this.all({ t: 'f', f: this.out }); this.out = []; } if (n % 120 === 0) this.all({ t: 'k', n, h: g.checksum() }); }
    else { if (n % 120 === 0) { this.sum[n] = g.checksum(); this.verify(n); } for (const k in this.sum) if (k < n - 1200) delete this.sum[k]; }
  }
  verify(n) { const a = this.sum[n], b = this.want?.[n]; if (a == null || b == null) return; this.stats.checks++; delete this.want[n]; if (a !== b && !this.syncing) { this.syncing = true; this.stats.resyncs++; this.peers[0].send({ t: 'rs' }); } }
  recv(p, m) {
    if (this.host) {
      if (m.t === 'i') { const q = (this.inp[p.id] ||= { b: 0, a: null, c: [] }); q.b = m.b & 63; if (typeof m.a === 'number' && Number.isFinite(m.a)) q.a = Math.round(m.a * 1e4) / 1e4; if (Array.isArray(m.c)) for (const c of m.c.slice(0, 8)) if (Array.isArray(c) && ['sel', 'fuse', 'tgt', 'skip', 'pick'].includes(c[0]) && c.slice(1).every((v) => typeof v === 'string' || Number.isFinite(v))) q.c.push(c); }
      else if (m.t === 'rs' && this.match) { this.all({ t: 'f', f: this.out }); this.out = []; p.send({ t: 's', snap: this.match.g.snapshot() }); }
    } else if (m.t === 'f') { for (const f of m.f) this.buffer.push(typeof f === 'number' ? { b: f, a: null, c: null } : { b: f[0], a: f[1], c: f[2] }); }
    else if (m.t === 'start') { this.buffer = []; this.sum = {}; this.want = {}; this.onstart?.(m.cfg, m.snap); }
    else if (m.t === 'k') { (this.want ||= {})[m.n] = m.h; this.verify(m.n); }
    else if (m.t === 's' && this.match) { this.buffer = []; this.sum = {}; this.want = {}; this.syncing = false; this.match.g.restore(m.snap); }
  }
  close() { for (const p of [...this.peers, this.pending]) try { p?.pc.close(); } catch {} this.peers = []; }
}
