// Die Wühler: kleine Maulwürfe mit Riesennase und Schaufelpfoten. Komplett vektorbasiert und prozedural animiert.
import { pen, INK, itemSprite } from './sprites.js';

export const FURS = [['#8d7a96', '#54435f', '#d9c9d8'], ['#a8764f', '#6b432b', '#f0d2ab'], ['#7c8aa5', '#47536e', '#d3dcea'], ['#d9b48c', '#a37a52', '#fff0d8'], ['#5d5566', '#322a3c', '#a79db3'], ['#c97b5a', '#8a4632', '#f7d3b6']];
export const HATS = { none: 'Ohne', miner: 'Grubenhelm', pot: 'Kochtopf', beanie: 'Strickmütze', bandana: 'Bandana', viking: 'Hörnerhelm', chef: 'Kochmütze', party: 'Partyhut', wizard: 'Zauberhut', propeller: 'Propellermütze', flower: 'Blütenkranz', tophat: 'Zylinder', space: 'Raumhelm', crown: 'Krone', cactus: 'Kaktushut', ducky: 'Entenhut' };
export const OUTFITS = { none: 'Ohne', scarf: 'Schal', vest: 'Arbeitsweste', stripes: 'Ringelhemd', cape: 'Umhang', tie: 'Krawatte', lab: 'Laborkittel', tutu: 'Tutu' };
export const FACES = { normal: 'Freundlich', angry: 'Grimmig', smug: 'Verschmitzt', sleepy: 'Verschlafen', crazy: 'Durchgeknallt', cute: 'Niedlich' };
export const CHEERS = { jump: 'Freudensprünge', spin: 'Pirouette', dance: 'Hüftschwung', flex: 'Muskelspiel' };
export const TOMBS = ['Grabstein', 'Holzkreuz', 'Zipfelstein', 'Riesenmöhre', 'Erdhügel', 'Limodose'];
// Benötigte Kampagnensterne für kosmetische Gegenstände
export const UNLOCK = { viking: 6, chef: 12, party: 18, wizard: 27, propeller: 36, tophat: 48, space: 60, cactus: 75, ducky: 90, crown: 120, cape: 9, lab: 24, tutu: 42 };

const HAT = {
  miner: (P) => P.p('M-9 -11C-9 -21 9 -21 9 -11L12 -10V-8.500H-9Z', P.g(0, -20, 0, -9, '#ffd84a', '#e89a1c'), INK, 1.2).o(7, -14.500, 2.600, '#fffbe0', INK, 1),
  pot: (P) => P.p('M-9 -19H9V-10H-9Z', P.g(-9, 0, 9, 0, '#c3cbdc', '#76809c'), INK, 1.2).l('M9 -17H15', INK, 3.4).l('M9 -17H15', '#5d3d22', 1.8).e(0, -19, 9, 1.800, 0, '#e3e8f2', INK, 1),
  beanie: (P, c) => P.p('M-9 -10C-10 -21 10 -21 9 -10Z', c, INK, 1.2).r(-10, -12, 20, 4, 2, '#fff', INK, 1.1).o(0, -20, 2.800, '#fff', INK, 1.1),
  bandana: (P, c) => P.p('M-9 -9C-9 -18 9 -18 9 -9C4 -12 -4 -12 -9 -9Z', c, INK, 1.2).p('M-8 -11L-15 -12L-13 -7L-9 -9Z', c, INK, 1.1).o(-2, -13.500, 0.900, '#fff', null).o(3, -13.500, 0.900, '#fff', null),
  viking: (P) => P.p('M-9 -10C-9 -20 9 -20 9 -10Z', P.g(0, -20, 0, -10, '#c3cbdc', '#76809c'), INK, 1.2).p('M-8 -13C-14 -13 -15 -19 -13 -22C-12 -18 -10 -17 -7 -17Z', '#fff6df', INK, 1.1).p('M8 -13C14 -13 15 -19 13 -22C12 -18 10 -17 7 -17Z', '#fff6df', INK, 1.1).l('M-9 -11.500H9', '#e8a32a', 2),
  chef: (P) => P.p('M-7 -10V-16C-13 -17 -10 -25 -4 -22C-2 -27 5 -26 5 -22C11 -24 12 -16 7 -16V-10Z', '#fff', INK, 1.2).l('M-3 -14V-18M2 -14V-18', '#cfd5de', 1),
  party: (P) => P.p('M-7 -11L1 -28L8 -11Z', P.g(-7, 0, 8, 0, '#ff5d8f', '#8f7cf0'), INK, 1.2).o(1, -28, 2.400, '#ffd257', INK, 1).o(-1, -15, 1.200, '#fff', null).o(3, -18, 1.200, '#fff', null),
  wizard: (P) => P.p('M-8 -11C-3 -18 -4 -26 6 -29C3 -24 5 -18 9 -11Z', P.g(0, -29, 0, -10, '#6a56b8', '#34246e'), INK, 1.2).e(0, -11, 13, 2.600, 0, '#4b3a96', INK, 1.2).p('M1 -19L2 -17L4 -17L2.500 -15.500L3 -13.500L1 -14.500L-1 -13.500L-0.500 -15.500L-2 -17L0 -17Z', '#ffd257', null),
  propeller: (P, c, t) => { P.p('M-9 -10C-9 -19 9 -19 9 -10L13 -9H-9Z', '#4c9be8', INK, 1.2).p('M-3 -10C-3 -16 3 -16 3 -10Z', '#ffd257', INK, 1).l('M0 -17V-21', INK, 1.4); const k = Math.cos(t * 0.5) * 9; P.e(k / 2, -21.5, Math.abs(k) / 2 + 0.6, 1.4, 0, '#e8413c', INK, 1).e(-k / 2, -21.5, Math.abs(k) / 2 + 0.6, 1.4, 0, '#ffd257', INK, 1); },
  flower: (P) => { for (let i = 0; i < 5; i++) P.o(-8 + i * 4, -11 - Math.sin((i / 4) * 3.14) * 3, 2.7, ['#ff86ab', '#ffd257', '#fff', '#8f7cf0', '#ff8a2a'][i], INK, 0.9).o(-8 + i * 4, -11 - Math.sin((i / 4) * 3.14) * 3, 0.9, '#fff3b0', null); },
  tophat: (P, c) => P.r(-6.5, -26, 13, 15, 1.5, '#3a2f4a', INK, 1.2).r(-6.5, -15, 13, 3, 0, c, null).e(0, -11, 11, 2.2, 0, '#3a2f4a', INK, 1.2),
  space: (P) => { P.o(1, -5, 13.5, 'rgba(180,230,255,.28)', '#e8eef8', 2).hi(-4, -12, 3.4, 1.6); },
  crown: (P) => P.p('M-8 -11L-10 -21L-4.500 -16L0 -23L4.500 -16L10 -21L8 -11Z', P.g(0, -23, 0, -10, '#ffe58a', '#f0a81c'), INK, 1.2).o(0, -14, 1.6, '#e8413c', INK, 0.8),
  cactus: (P) => P.p('M-4 -11V-22C-4 -27 4 -27 4 -22V-18H7V-21C7 -24 10 -24 10 -21V-17C10 -15 8 -15 4 -15V-11Z', '#6db45a', INK, 1.2).o(0, -26, 2, '#ff86ab', INK, 0.9).e(0, -11, 9, 2, 0, '#c97b4a', INK, 1.1),
  ducky: (P) => P.p('M-9 -12C-7 -11 -4 -12 -3 -14C-4 -20 5 -21 5 -16C5 -14 4 -13 5 -11C4 -7 -9 -7 -9 -12Z', '#ffe05a', INK, 1.1).p('M5 -16.5C9 -16.5 9 -13.5 5 -13.500Z', '#ff8a2a', INK, 0.9).o(2.5, -16.5, 0.8, INK, null),
};

/** m = Figur, opt: {t (Zeit), color, active, item, scared, sleep} */
export function drawMole(c, m, opt) {
  const { t, color } = opt, L = m.look || {}, F = FURS[L.fur || 0], P = pen(c), ph = m.id * 1.7, since = t - (m.at || -999), an = m.an;
  const air = !m.g && m.alive, run = m.walk && m.g, k = t * 0.32 + ph;
  let sx = 1, sy = 1, rot = 0, oy = 0, eye = 'open', mouth = 'smile', a1 = 0.5, a2 = 0.35, legs = 0, dir = m.dir;
  const breathe = Math.sin(t * 0.05 + ph) * 0.02; sy += breathe; sx -= breathe;
  if (run) { legs = Math.sin(k); oy = -Math.abs(Math.cos(k)) * 1.6; rot = 0.07 - (m.slope > 1 ? 0.18 : 0); a1 = 0.5 + legs * 0.7; a2 = 0.5 - legs * 0.7; if (m.slope > 2) { a1 = -1.2 + legs * 0.6; a2 = -1 - legs * 0.6; mouth = 'effort'; } }
  if (air) { if (m.tum) { rot = (t * 0.22 * Math.sign(m.vx || 1) * dir) % 6.283; eye = 'x'; mouth = 'o'; a1 = -2; a2 = 2.4; } else if (m.vy < 0) { sy *= 1.1; sx *= 0.92; a1 = -1.8; a2 = -1.5; legs = 0.5; } else { a1 = -2 + Math.sin(t * 0.7) * 0.4; a2 = -1.7 - Math.sin(t * 0.7) * 0.4; if (m.vy > 3.4) { eye = 'wide'; mouth = 'o'; } } }
  if (m.rope) { a1 = -2.2; a2 = -1.9; rot = Math.max(-0.6, Math.min(0.6, m.vx * 0.12)) * dir; mouth = 'grin'; }
  if (m.chOpen) { a1 = -2.5; a2 = -2.4; rot = Math.sin(t * 0.06) * 0.12; mouth = 'smile'; eye = 'open'; }
  if (an === 'land' && since < 16) { const q = 1 - since / 16; sy *= 1 - 0.28 * q; sx *= 1 + 0.22 * q; }
  if (an === 'hurt' && since < 40) { eye = 'x'; mouth = 'frown'; if (!air) rot += Math.sin(since * 0.9) * 0.12 * (1 - since / 40); }
  if (an === 'fire' && since < 14 && !run) rot -= 0.16 * (1 - since / 14);
  if (an === 'cheer' && m.g && (since < 90 || opt.over)) {
    const s = L.cheer || 'jump'; mouth = 'grin'; eye = 'happy';
    if (s === 'jump') { oy = -Math.abs(Math.sin(t * 0.14 + ph)) * 11; a1 = a2 = -2.3; } else if (s === 'spin') { dir = Math.sin(t * 0.2 + ph) > 0 ? 1 : -1; sx *= 0.55 + 0.45 * Math.abs(Math.sin(t * 0.2 + ph)); a1 = a2 = -1.7; } else if (s === 'dance') { rot = Math.sin(t * 0.16 + ph) * 0.22; a1 = Math.sin(t * 0.16) - 1.4; a2 = -Math.sin(t * 0.16) - 1.4; } else { a1 = a2 = -2.2 + Math.sin(t * 0.1) * 0.3; sy *= 1.05; sx *= 1.1; }
  }
  if (an === 'bye') { a1 = -2.1 + Math.sin(t * 0.3) * 0.5; mouth = 'frown'; eye = 'closed'; oy = Math.max(0, since - 40) * 0.6; }
  if (opt.scared && m.g && !run) { eye = 'wide'; mouth = 'o'; rot += Math.sin(t * 1.3) * 0.03; a1 = a2 = -1.9; }
  if (opt.sleep && m.g && !run && an !== 'hurt') { eye = 'closed'; mouth = 'smile'; sy *= 0.95 + Math.sin(t * 0.03 + ph) * 0.03; rot += 0.08; }
  if (eye === 'open' && (Math.floor(t + ph * 60) % 210) < 7) eye = 'closed';
  const idle = opt.active && m.g && !run && since > 200 ? Math.sin(t * 0.025) : 0; // Warteanimation: tippelt
  if (idle > 0.6) { legs = Math.sin(t * 0.4) > 0 ? 0.4 : 0; }

  c.save(); c.translate(m.x, m.y + oy);
  const sc = m.shrink > 0 ? 0.56 : m.boss ? 1.3 : 1; if (sc !== 1) c.translate(0, sc < 1 ? 1 : -3), c.scale(sc, sc);
  if (m.cloak) c.globalAlpha = 0.28 + 0.08 * Math.sin(t * 0.1);
  c.translate(0, 9); c.scale(sx * dir, sy); c.translate(0, -9); c.rotate(rot);

  if (L.outfit === 'cape') P.p(`M-6 -4C-14 0 ${-17 - (m.vx || 0) * dir * 2 + Math.sin(t * 0.1) * 1.5} 7 -14 10L-3 8Z`, null).t(() => { c.beginPath(); c.moveTo(-5, -5); c.quadraticCurveTo(-15, 0, -15 - Math.abs(m.vx || 0) * 2, 10 + Math.sin(t * 0.12)); c.lineTo(-2, 9); c.closePath(); c.fillStyle = color; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.2; c.stroke(); });
  // Schwanz, Füße
  P.l('M-9 5C-13 5 -14 2 -13 0', INK, 3.4).l('M-9 5C-13 5 -14 2 -13 0', '#f09aa8', 1.6);
  P.e(-4 + legs * 3, 8.6 - Math.max(0, legs) * 2, 4.2, 2.3, 0, '#f09aa8', INK, 1.1).e(4 - legs * 3, 8.6 - Math.max(0, -legs) * 2, 4.4, 2.3, 0, '#f7aab6', INK, 1.1);
  arm(P, c, -6, 0, a2, F[1]); // hinterer Arm
  // Körper
  P.p('M-10.500 3C-11.500 -10 -6 -16 1 -16C8 -16 11.500 -8 10.500 2C10 10 -10 10.500 -10.500 3Z', P.b(1, -5, 16, F[0], F[1]), INK, 1.4);
  P.e(3, 3, 6.4, 5.6, 0, F[2], null);
  P.l('M-3 -15.500L-4 -18M0 -16L0.500 -18.500', INK, 1.1);
  outfit(P, c, L.outfit, color);
  if (L.outfit !== 'scarf') P.r(-9.6, 1.6, 19.2, 2.6, 1.3, color, INK, 0.9); // Teamgürtel
  // Schnauze & Nase
  P.e(8, -4, 6, 4.2, 0.12, F[2], INK, 1.2).e(13.2, -5.2, 3, 2.7, 0, P.b(13, -6, 3.4, '#ffc2cf', '#ee6f8e'), INK, 1.1).o(12.4, -6.2, 0.8, '#fff', null);
  P.l('M6 -2L1 0M6.500 -3.500L1.500 -3.500', 'rgba(255,255,255,.75)', 0.7);
  drawMouth(P, mouth, L.face);
  drawEyes(P, eye, L.face || 'normal', t, ph, opt);
  if (L.hat && HAT[L.hat]) HAT[L.hat](P, color, t);
  // Vorderarm mit Gegenstand
  if (opt.item && !run && !air && !(an === 'cheer' && since < 90)) {
    c.save(); c.translate(3, 0); c.rotate(-m.aim); const s = itemSprite(opt.item, 64); c.drawImage(s, 5, -9, 18, 18); c.restore(); arm(P, c, 3, 1, -m.aim - 0.05, F[0], true);
  } else arm(P, c, 3, 1, a1, F[0]);
  if (m.frozen) { P.r(-14, -19, 29, 30, 5, 'rgba(170,225,250,.55)', '#fff', 1.4).l('M-9 -13L-4 -15M8 4L11 1', '#fff', 1.6); }
  c.restore();
  if (m.shield > 0) { c.save(); c.globalAlpha = 0.35 + 0.15 * Math.sin(t * 0.09); c.beginPath(); c.arc(m.x, m.y - 3, 19, 0, 7); c.fillStyle = 'rgba(109,183,255,.45)'; c.fill(); c.globalAlpha = 0.9; c.strokeStyle = '#cfeaff'; c.lineWidth = 1.6; c.stroke(); c.restore(); }
}
function arm(P, c, x, y, a, fur, straight) {
  c.save(); c.translate(x, y); c.rotate(straight ? a : a); P.l('M0 0L7 0', INK, 5.2).l('M0 0L7 0', fur, 3); // Schaufelpfote
  P.e(9, 0, 3.6, 3.1, 0, '#f7aab6', INK, 1.1).l('M11.500 -2L13.500 -2.600M12.200 0L14.400 0M11.500 2L13.500 2.600', INK, 1.900).l('M11.500 -2L13.500 -2.600M12.200 0L14.400 0M11.500 2L13.500 2.600', '#fff', 0.9); c.restore();
}
function outfit(P, c, o, col) {
  if (o === 'scarf') P.p('M-9.500 -1C-4 3 5 3 9.500 -1L9.500 3C4 6.500 -5 6.500 -9.500 3Z', col, INK, 1.1).p('M-7 3L-12 9L-8 10L-4 4Z', col, INK, 1.1);
  else if (o === 'vest') P.p('M-10 0C-9 8 -4 9 0 9L1 1ZM10 0C9 7 7 8 4 9L3 1Z', '#ff9d2e', INK, 1).l('M-8 4H-1M4 4H9', '#fff6a0', 1.5);
  else if (o === 'stripes') P.p('M-10.400 0C0 3 6 2 10.500 -1L10.300 3C10 9.500 -9 10 -10.400 3Z', '#fff', INK, 1).l('M-10 5C0 8 6 7 9.800 4M-8 8C0 10 5 9 8 7', '#d8405a', 1.7);
  else if (o === 'tie') P.p('M4 0L7 0L6.500 2L8 7L5.500 9.500L3.500 7L4.800 2Z', '#e8413c', INK, 1);
  else if (o === 'lab') P.p('M-10.500 0C-10 10 -4 9.800 0 9.500L2 0ZM10.500 0C10 9 7 9 5 9.300L4 0Z', '#fff', INK, 1).l('M-7 4H-3', '#8fb0c8', 1.2);
  else if (o === 'tutu') P.p('M-11 2L-15 7L-10 6.500L-7 9L-3 7L0 9.500L3 7L7 9L10 6.500L15 7L11 2Z', '#ffb3d1', INK, 1);
}
function drawMouth(P, m, face) {
  if (m === 'smile') P.l(face === 'angry' ? 'M6 0.500C8 -0.800 9.500 -0.500 10.500 0.500' : face === 'smug' ? 'M5 -0.500C8 1.500 10 0.500 11.500 -1.500' : 'M5.500 -0.500C7 1.500 9.500 1.500 11 -0.300', INK, 1.1);
  else if (m === 'grin') P.p('M4.500 -1C7 0 10 0 11.500 -1.200C11 4 5 4 4.500 -1Z', '#7a2238', INK, 1).p('M6.500 -0.400H9.500V1H6.500Z', '#fff', null);
  else if (m === 'o') P.e(8, 1.2, 1.9, 2.5, 0, '#7a2238', INK, 1);
  else if (m === 'frown') P.l('M5.500 1.800C7 -0.500 9.500 -0.500 10.800 1.200', INK, 1.1);
  else if (m === 'effort') P.r(5.5, -0.8, 5, 2.4, 1, '#fff', INK, 1).l('M8 -0.800V1.600', INK, 0.7);
}
function drawEyes(P, e, face, t, ph, opt) {
  const x1 = 0.5, x2 = 7, y = -8.5;
  if (e === 'x') { P.l('M-1.500 -10.500L2 -7M2 -10.500L-1.500 -7M5.500 -10.500L9 -7M9 -10.500L5.500 -7', INK, 1.4); return; }
  if (e === 'closed') { P.l('M-2 -8C-0.500 -6.500 1.500 -6.500 3 -8M5 -8C6.200 -6.500 8 -6.500 9 -8', INK, 1.3); return; }
  if (e === 'happy') { P.l('M-2 -7.500C-0.500 -10 1.500 -10 3 -7.500M5 -7.500C6.200 -10 8 -10 9 -7.500', INK, 1.5); return; }
  const w = e === 'wide' ? 1.3 : 1, r1 = 3.1 * w, r2 = face === 'crazy' ? 2 * w : 2.9 * w, lx = opt.lookX ?? 0.8, ly = opt.lookY ?? 0;
  P.o(x1, y, r1, '#fff', INK, 1.1).o(x2, y, r2, '#fff', INK, 1.1);
  const p = e === 'wide' ? 0.9 : face === 'cute' ? 2 : 1.45; P.o(x1 + lx, y + ly, p, INK, null).o(x2 + lx * 0.8, y + ly, face === 'crazy' ? 0.7 : p, INK, null).o(x1 + lx - 0.5, y + ly - 0.6, 0.5, '#fff', null).o(x2 + lx * 0.8 - 0.5, y + ly - 0.6, 0.5, '#fff', null);
  if (face === 'angry') P.l('M-2.500 -13L3 -11M10 -13L5.500 -11', INK, 1.7);
  else if (face === 'smug') P.l('M-2.500 -11.500L3.200 -11.500', INK, 1.5).l('M5 -13C7 -14 9 -13.500 10 -12.500', INK, 1.4);
  else if (face === 'sleepy') P.p('M-2.700 -8.700C-2.500 -12.500 3.600 -12.500 3.700 -8.700ZM4 -8.700C4 -12 10 -12 10 -8.700Z', '#a08aa6', INK, 0.9);
  else if (face === 'cute') P.e(3, -4, 1.6, 0.9, 0, '#ff9ab0', null);
}
