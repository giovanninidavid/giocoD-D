'use strict';
/*
 * Le Cripte di Valnera — dungeon crawler cooperativo in LAN con regole ispirate a D&D 5e.
 * Nessuna dipendenza: basta Node.js 16+.  Avvio:  node server.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '3000', 10);
const PUBLIC = path.join(__dirname, 'public');
const W = 48, H = 32;
const MAX_PLAYERS = 6;
const TURN_LIMIT = 90000; // ms per turno giocatore
const VISION = 8;

// ====================== DADI & UTILITÀ ======================
const d = n => 1 + Math.floor(Math.random() * n);
const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
const mod = s => Math.floor((s - 10) / 2);
const fmt = n => (n >= 0 ? '+' : '') + n;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const AB = { str: 'FOR', dex: 'DES', con: 'COS', int: 'INT', wis: 'SAG', cha: 'CAR' };

function d20(mode) {
  const a = d(20);
  if (!mode) return { v: a, text: '' + a };
  const b = d(20);
  const v = mode > 0 ? Math.max(a, b) : Math.min(a, b);
  return { v, text: `${a}|${b} ${mode > 0 ? 'vant.' : 'svant.'}→${v}` };
}
function dmgRoll(count, sides, bonus, crit) {
  const n = crit ? count * 2 : count;
  const r = [];
  for (let i = 0; i < n; i++) r.push(d(sides));
  const total = Math.max(0, r.reduce((a, b) => a + b, 0) + bonus);
  return { total, text: `${n}d${sides}${bonus ? fmt(bonus) : ''} [${r.join('+')}${bonus ? fmt(bonus) : ''}] = ${total}` };
}

// ====================== REGOLE: CLASSI ======================
const CLASSES = {
  guerriero: {
    name: 'Guerriero', icon: '⚔️', hitDie: 10, ac: 17, speed: 6, primary: 'str', saves: ['str', 'con'],
    stats: { str: 16, dex: 12, con: 15, int: 8, wis: 12, cha: 10 },
    armor: 'Cotta di maglia + stile Difesa',
    desc: 'Robusto e corazzato. Spada lunga, giavellotti, Recuperare energie e Azione impetuosa. Attacco extra dal 5° livello.',
    actions: ['spada_lunga', 'giavellotto', 'recupero', 'impeto', 'scatto', 'pozione'],
  },
  mago: {
    name: 'Mago', icon: '🧙', hitDie: 6, ac: 15, speed: 6, primary: 'int', saves: ['int', 'wis'], caster: 'int',
    stats: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 },
    armor: 'Armatura magica',
    desc: 'Fragile ma letale a distanza. Dardo di fuoco, Dardo incantato (colpisce sempre) e Onda tonante.',
    actions: ['dardo_fuoco', 'dardo_incantato', 'onda_tonante', 'bastone', 'scatto', 'pozione'],
  },
  ladro: {
    name: 'Ladro', icon: '🗡️', hitDie: 8, ac: 14, speed: 6, primary: 'dex', saves: ['dex', 'int'],
    stats: { str: 10, dex: 16, con: 14, int: 12, wis: 12, cha: 10 },
    armor: 'Armatura di cuoio',
    desc: 'Furtivo (i mostri lo notano solo da vicino), trova le trappole. Attacco furtivo se un alleato è vicino al bersaglio o il bersaglio è ignaro.',
    actions: ['spada_corta', 'arco_corto', 'azione_scaltra', 'scatto', 'pozione'],
  },
  chierico: {
    name: 'Chierico', icon: '✨', hitDie: 8, ac: 16, speed: 6, primary: 'wis', saves: ['wis', 'cha'], caster: 'wis',
    stats: { str: 14, dex: 10, con: 14, int: 10, wis: 16, cha: 12 },
    armor: 'Armatura a scaglie + scudo',
    desc: 'Guaritore del gruppo. Mazza, Fiamma sacra, Cura ferite e Parola guaritrice (azione bonus a distanza).',
    actions: ['mazza', 'fiamma_sacra', 'cura_ferite', 'parola_guaritrice', 'scatto', 'pozione'],
  },
};

const ACTIONS = {
  spada_lunga: { name: 'Spada lunga', cost: 'action', kind: 'weapon', target: 'enemy', range: 1, ability: 'str', dice: [1, 8], desc: 'Attacco in mischia.' },
  giavellotto: { name: 'Giavellotto', cost: 'action', kind: 'weapon', target: 'enemy', range: 6, ability: 'str', dice: [1, 6], ranged: true, desc: 'Attacco a distanza (svantaggio con un nemico adiacente).' },
  bastone: { name: 'Bastone ferrato', cost: 'action', kind: 'weapon', target: 'enemy', range: 1, ability: 'str', dice: [1, 6], desc: 'Attacco in mischia.' },
  mazza: { name: 'Mazza', cost: 'action', kind: 'weapon', target: 'enemy', range: 1, ability: 'str', dice: [1, 6], desc: 'Attacco in mischia.' },
  spada_corta: { name: 'Spada corta', cost: 'action', kind: 'weapon', target: 'enemy', range: 1, ability: 'finesse', dice: [1, 6], finesse: true, desc: 'Arma accurata in mischia: vale per l\'Attacco furtivo.' },
  arco_corto: { name: 'Arco corto', cost: 'action', kind: 'weapon', target: 'enemy', range: 8, ability: 'dex', dice: [1, 6], ranged: true, finesse: true, desc: 'Attacco a distanza: vale per l\'Attacco furtivo.' },
  dardo_fuoco: { name: 'Dardo di fuoco', cost: 'action', kind: 'spellAttack', target: 'enemy', range: 10, dice: [1, 10], cantrip: true, desc: 'Trucchetto: attacco con incantesimo a distanza.' },
  dardo_incantato: { name: 'Dardo incantato', cost: 'action', kind: 'missiles', target: 'enemy', range: 10, slot: true, desc: 'Incantesimo di 1° livello: 3 dardi che colpiscono sempre.' },
  onda_tonante: { name: 'Onda tonante', cost: 'action', kind: 'aoeSave', target: 'self', save: 'con', dice: [2, 8], slot: true, desc: 'Incantesimo di 1° livello: colpisce tutti i nemici adiacenti.' },
  fiamma_sacra: { name: 'Fiamma sacra', cost: 'action', kind: 'save', target: 'enemy', range: 6, save: 'dex', dice: [1, 8], cantrip: true, desc: 'Trucchetto: il bersaglio deve superare un TS di Destrezza.' },
  cura_ferite: { name: 'Cura ferite', cost: 'action', kind: 'heal', target: 'ally', range: 1, dice: [1, 8], slot: true, desc: 'Incantesimo di 1° livello a contatto (anche su te stesso). Rianima chi è a 0 PF.' },
  parola_guaritrice: { name: 'Parola guaritrice', cost: 'bonus', kind: 'heal', target: 'ally', range: 6, dice: [1, 4], slot: true, desc: 'Incantesimo di 1° livello, azione bonus, a distanza.' },
  recupero: { name: 'Recuperare energie', cost: 'bonus', kind: 'selfHeal', target: 'self', use: 'recupero', desc: 'Azione bonus, 1 volta per riposo.' },
  impeto: { name: 'Azione impetuosa', cost: 'free', kind: 'surge', target: 'self', use: 'impeto', desc: 'Ottieni un\'azione extra in questo turno. 1 volta per riposo.' },
  azione_scaltra: { name: 'Azione scaltra', cost: 'bonus', kind: 'dash', target: 'self', desc: 'Scatto come azione bonus: +6 caselle di movimento.' },
  scatto: { name: 'Scatto', cost: 'action', kind: 'dash', target: 'self', desc: 'Usi l\'azione per muoverti ancora: +6 caselle.' },
  pozione: { name: 'Pozione di guarigione', cost: 'action', kind: 'potion', target: 'self', desc: 'Bevi una pozione: recuperi 2d4+2 PF.' },
  pozione_sup: { name: 'Pozione superiore', cost: 'action', kind: 'potion2', target: 'self', cons: 'pozione_sup', desc: 'Pozione di guarigione superiore: recuperi 4d4+4 PF.' },
  pergamena: { name: 'Palla di fuoco (pergamena)', cost: 'action', kind: 'fireball', target: 'enemy', range: 10, cons: 'pergamena', desc: 'Esplosione di raggio 2 attorno al bersaglio: 8d6 fuoco, TS DES CD 15 per dimezzare. Colpisce anche gli alleati!' },
};

// ====================== TESORI ======================
const MAGIC = {
  arma1: { name: 'Arma +1', icon: '🗡️', slot: 'arma', plus: 1, desc: '+1 per colpire e ai danni con le armi', min: 1, w: 3, cls: ['guerriero', 'ladro', 'chierico'] },
  arma2: { name: 'Arma +2', icon: '🗡️', slot: 'arma', plus: 2, desc: '+2 per colpire e ai danni con le armi', min: 4, w: 2, cls: ['guerriero', 'ladro', 'chierico'] },
  arma3: { name: 'Arma +3', icon: '🗡️', slot: 'arma', plus: 3, desc: '+3 per colpire e ai danni con le armi', min: 7, w: 1, cls: ['guerriero', 'ladro', 'chierico'] },
  focus1: { name: 'Bacchetta del mago da guerra +1', icon: '🪄', slot: 'focus', plus: 1, desc: '+1 al tiro per colpire degli incantesimi e alla CD', min: 1, w: 3, cls: ['mago', 'chierico'] },
  focus2: { name: 'Bacchetta del mago da guerra +2', icon: '🪄', slot: 'focus', plus: 2, desc: '+2 al tiro per colpire degli incantesimi e alla CD', min: 4, w: 2, cls: ['mago', 'chierico'] },
  anello: { name: 'Anello di protezione', icon: '💍', slot: 'anello', plus: 1, desc: '+1 CA e +1 ai tiri salvezza', min: 1, w: 2 },
  armatura1: { name: 'Armatura +1', icon: '🛡️', slot: 'armatura', plus: 1, desc: '+1 CA', min: 2, w: 2 },
  armatura2: { name: 'Armatura +2', icon: '🛡️', slot: 'armatura', plus: 2, desc: '+2 CA', min: 6, w: 1 },
  stivali: { name: 'Stivali alati', icon: '👢', slot: 'stivali', plus: 1, desc: '+2 caselle di movimento', min: 2, w: 2 },
  mantello: { name: 'Mantello elfico', icon: '🧥', slot: 'mantello', plus: 1, desc: 'Furtività: i mostri ti notano solo da vicino', min: 1, w: 2 },
  amuleto: { name: 'Amuleto della salute', icon: '📿', slot: 'amuleto', plus: 1, desc: '+2 PF massimi per livello', min: 3, w: 1 },
};
const CONS = { pozione_sup: 'Pozione di guarigione superiore', pergamena: 'Pergamena di Palla di fuoco' };
const wpnPlus = p => p.equip.arma ? MAGIC[p.equip.arma].plus : 0;
const focusPlus = p => p.equip.focus ? MAGIC[p.equip.focus].plus : 0;
function recalc(p) {
  const c = CLASSES[p.cls];
  p.ac = c.ac + (p.equip.anello ? 1 : 0) + (p.equip.armatura ? MAGIC[p.equip.armatura].plus : 0);
  p.speed = c.speed + (p.equip.stivali ? 2 : 0);
}

const XP_LEVELS = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000];
const prof = p => 2 + Math.floor((p.level - 1) / 4);
const abil = (p, a) => a === 'finesse' ? Math.max(mod(p.stats.str), mod(p.stats.dex)) : mod(p.stats[a]);
const spellMod = p => mod(p.stats[CLASSES[p.cls].caster]);
const spellDC = p => 8 + prof(p) + spellMod(p) + focusPlus(p);
const cantripN = (p, n) => p.level >= 5 ? n * 2 : n;
const slotsFor = lvl => Math.min(lvl + 1, 7);
const attacksPer = p => (p.cls === 'guerriero' && p.level >= 5) ? 2 : 1;
const playerSave = (p, ab) => d(20) + mod(p.stats[ab]) + (CLASSES[p.cls].saves.includes(ab) ? prof(p) : 0) + (p.equip.anello ? 1 : 0);

// ====================== REGOLE: MOSTRI ======================
const MONSTERS = {
  ratto: { name: 'Ratto gigante', icon: '🐀', ac: 12, hp: [2, 6, 0], speed: 6, atk: 4, dmg: [1, 4, 2], dmgName: 'morso', xp: 25, dex: 15, con: 11, min: 1, max: 3, w: 3, noDoors: true },
  goblin: { name: 'Goblin', icon: '👺', ac: 15, hp: [2, 6, 0], speed: 6, atk: 4, dmg: [1, 6, 2], dmgName: 'scimitarra', ranged: { range: 8, atk: 4, dmg: [1, 6, 2], name: 'arco corto' }, xp: 50, dex: 14, con: 10, min: 1, max: 5, w: 4 },
  scheletro: { name: 'Scheletro', icon: '💀', ac: 13, hp: [2, 8, 4], speed: 6, atk: 4, dmg: [1, 6, 2], dmgName: 'spada corta', ranged: { range: 8, atk: 4, dmg: [1, 6, 2], name: 'arco corto' }, xp: 50, dex: 14, con: 15, min: 1, max: 7, w: 3 },
  zombi: { name: 'Zombi', icon: '🧟', ac: 8, hp: [3, 8, 9], speed: 4, atk: 3, dmg: [1, 6, 1], dmgName: 'schianto', xp: 50, dex: 6, con: 16, min: 1, max: 6, w: 2 },
  lupo: { name: 'Lupo', icon: '🐺', ac: 13, hp: [2, 8, 2], speed: 8, atk: 4, dmg: [2, 4, 2], dmgName: 'morso', xp: 50, dex: 15, con: 12, min: 2, max: 6, w: 3, noDoors: true },
  orco: { name: 'Orco', icon: '👹', ac: 13, hp: [2, 8, 6], speed: 6, atk: 5, dmg: [1, 12, 3], dmgName: 'ascia bipenne', ranged: { range: 6, atk: 5, dmg: [1, 6, 3], name: 'giavellotto' }, xp: 100, dex: 12, con: 16, min: 2, max: 9, w: 3 },
  ragno: { name: 'Ragno gigante', icon: '🕷️', ac: 14, hp: [4, 10, 4], speed: 6, atk: 5, dmg: [1, 8, 3], dmgName: 'morso velenoso', xp: 200, dex: 16, con: 12, min: 3, w: 2, noDoors: true },
  spettro: { name: 'Spettro', icon: '👻', ac: 12, hp: [5, 8, 0], speed: 8, atk: 4, dmg: [3, 6, 0], dmgName: 'tocco gelido', xp: 200, dex: 14, con: 11, min: 4, w: 2 },
  minotauro: { name: 'Minotauro', icon: '🐂', ac: 14, hp: [9, 10, 27], speed: 8, atk: 6, dmg: [2, 12, 4], dmgName: 'ascia', xp: 700, dex: 11, con: 16, min: 6, w: 1 },
  mimic: { name: 'Mimic', icon: '📦', mimic: true, ac: 12, hp: [6, 8, 12], speed: 3, atk: 5, dmg: [2, 8, 3], dmgName: 'morso adesivo', xp: 450, dex: 12, con: 15, min: 99, w: 0, noDoors: true },
  ogre: { name: 'Ogre', icon: '🧌', ac: 11, hp: [7, 10, 21], speed: 8, atk: 6, dmg: [2, 8, 4], dmgName: 'clava', xp: 450, dex: 8, con: 16, boss: true },
  troll: { name: 'Troll', icon: '🧌', ac: 15, hp: [8, 10, 40], speed: 6, atk: 7, dmg: [2, 6, 4], dmgName: 'artigli', multi: 2, regen: 10, xp: 1800, dex: 13, con: 20, boss: true },
  drago: { name: 'Drago rosso giovane', icon: '🐉', ac: 18, hp: [17, 10, 85], speed: 8, atk: 10, dmg: [2, 10, 6], dmgName: 'morso', multi: 2, breath: { name: 'Soffio di fuoco', range: 4, dmg: [10, 6], dc: 17 }, xp: 5900, dex: 10, con: 21, boss: true },
};
const TRAPS = [
  { name: 'trappola a dardi', save: 'dex' },
  { name: 'botola nascosta', save: 'dex' },
  { name: 'trappola a gas velenoso', save: 'con' },
  { name: 'lama oscillante', save: 'dex' },
];

// ====================== STATO ======================
let uid = 0;
const G = {
  depth: 1, map: [], explored: new Uint8Array(W * H), visible: new Uint8Array(W * H),
  rooms: [], monsters: [], items: [], traps: new Map(), start: null, locked: new Set(), counters: {}, doorDC: 13,
  events: [], evId: 0,
  players: new Map(), combat: null, rested: false, gameOver: false, log: [], logId: 0,
};
const byToken = new Map();
const COLORS = ['#e8b04a', '#5ab0ff', '#7ee07a', '#ff7ab8', '#c08cff', '#ff8a4c'];

function emit(e) {
  e.i = ++G.evId;
  G.events.push(e);
  if (G.events.length > 60) G.events.splice(0, G.events.length - 60);
}
function log(t, c = '') {
  G.log.push({ i: ++G.logId, t, c });
  if (G.log.length > 200) G.log.splice(0, G.log.length - 200);
}

// ====================== MAPPA ======================
const idx = (x, y) => y * W + x;
const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const walk = (x, y) => inb(x, y) && G.map[idx(x, y)] !== '#';
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const isDoor = i => G.map[i] === '+' || G.map[i] === "'";
function canStep(x, y, dx, dy) {
  if (!walk(x + dx, y + dy)) return false;
  if (dx && dy) {
    if (!walk(x + dx, y) || !walk(x, y + dy)) return false; // niente angoli tagliati
    if (isDoor(idx(x, y)) || isDoor(idx(x + dx, y + dy))) return false; // le porte si attraversano dritte
  }
  return true;
}
const chestAt = (x, y) => G.items.find(it => it.kind === 'chest' && it.x === x && it.y === y);
const monsterAt = (x, y) => G.monsters.find(m => m.hp > 0 && m.x === x && m.y === y);
function playerAt(x, y) { for (const p of G.players.values()) if (!p.dead && p.x === x && p.y === y) return p; return null; }
const occupied = (x, y) => !!(monsterAt(x, y) || playerAt(x, y) || chestAt(x, y));

function los(x0, y0, x1, y1) {
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  for (;;) {
    if (x === x1 && y === y1) return true;
    if (!(x === x0 && y === y0) && (G.map[idx(x, y)] === '#' || G.map[idx(x, y)] === '+')) return false;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

function computeVision() {
  const vis = new Uint8Array(W * H);
  for (const p of G.players.values()) {
    if (p.dead || p.x < 0) continue;
    for (let y = p.y - VISION; y <= p.y + VISION; y++)
      for (let x = p.x - VISION; x <= p.x + VISION; x++) {
        if (!inb(x, y)) continue;
        const dx = x - p.x, dy = y - p.y;
        if (dx * dx + dy * dy > VISION * VISION + VISION) continue;
        if (los(p.x, p.y, x, y)) vis[idx(x, y)] = 1;
      }
  }
  G.visible = vis;
  for (let i = 0; i < vis.length; i++) if (vis[i]) G.explored[i] = 1;
}

function bfsPath(sx, sy, isGoal, blocked) {
  const prev = new Int32Array(W * H).fill(-2);
  const s = idx(sx, sy);
  prev[s] = -1;
  const q = [s];
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    const cx = cur % W, cy = (cur / W) | 0;
    if (cur !== s && isGoal(cx, cy)) {
      const path = [];
      let k = cur;
      while (k !== s) { path.push({ x: k % W, y: (k / W) | 0 }); k = prev[k]; }
      return path.reverse();
    }
    for (const [dx, dy] of DIRS) {
      if (!canStep(cx, cy, dx, dy)) continue;
      const nx = cx + dx, ny = cy + dy, ni = idx(nx, ny);
      if (prev[ni] !== -2 || blocked(nx, ny)) continue;
      prev[ni] = cur;
      q.push(ni);
    }
  }
  return null;
}
function bfsDist(sx, sy) {
  const dist = new Int16Array(W * H).fill(-1);
  const q = [idx(sx, sy)];
  dist[q[0]] = 0;
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    const cx = cur % W, cy = (cur / W) | 0;
    for (const [dx, dy] of DIRS) {
      if (!canStep(cx, cy, dx, dy)) continue;
      const ni = idx(cx + dx, cy + dy);
      if (dist[ni] >= 0) continue;
      dist[ni] = dist[cur] + 1;
      q.push(ni);
    }
  }
  return dist;
}
function freeNear(x, y) {
  const seen = new Set([idx(x, y)]);
  const q = [[x, y]];
  while (q.length) {
    const [cx, cy] = q.shift();
    if (walk(cx, cy) && !occupied(cx, cy)) return { x: cx, y: cy };
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (!walk(nx, ny) || seen.has(idx(nx, ny))) continue;
      seen.add(idx(nx, ny));
      q.push([nx, ny]);
    }
  }
  return { x, y };
}

// ====================== GENERAZIONE DUNGEON ======================
function spawnMonster(type, pos, room, counters) {
  const def = MONSTERS[type];
  counters[type] = (counters[type] || 0) + 1;
  const hp = Math.max(1, dmgRoll(def.hp[0], def.hp[1], def.hp[2], false).total);
  return { id: 'm' + (++uid), type, def, name: def.boss || def.mimic ? def.name : `${def.name} ${counters[type]}`, icon: def.icon, x: pos.x, y: pos.y, hp, maxHp: hp, ac: def.ac, awake: false, surprised: false, room, breathReady: true };
}
function genLevel(depth, nPlayers) {
  const map = new Array(W * H).fill('#');
  const rooms = [];
  for (let t = 0; t < 600 && rooms.length < 12; t++) {
    const w = 5 + rnd(6), h = 4 + rnd(4);
    const x = 1 + rnd(W - w - 1), y = 1 + rnd(H - h - 1);
    if (rooms.some(r => x <= r.x + r.w && x + w >= r.x && y <= r.y + r.h && y + h >= r.y)) continue;
    rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) });
  }
  for (const r of rooms) for (let yy = r.y; yy < r.y + r.h; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) map[idx(xx, yy)] = '.';
  const corr = new Set();
  const corridor = (a, b) => {
    let x = a.cx, y = a.cy;
    const carve = (cx, cy) => { const i = idx(cx, cy); if (map[i] === '#') { map[i] = '.'; corr.add(i); } };
    const hx = () => { while (x !== b.cx) { carve(x, y); x += Math.sign(b.cx - x); } };
    const vy = () => { while (y !== b.cy) { carve(x, y); y += Math.sign(b.cy - y); } };
    if (Math.random() < 0.5) { hx(); vy(); } else { vy(); hx(); }
    carve(x, y);
  };
  const conn = [rooms[0]], rest = rooms.slice(1);
  while (rest.length) {
    let best = null;
    for (const a of rest) for (const b of conn) {
      const dd = Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy);
      if (!best || dd < best.d) best = { a, b, d: dd };
    }
    corridor(best.a, best.b);
    conn.push(best.a);
    rest.splice(rest.indexOf(best.a), 1);
  }
  for (let k = 0; k < 3; k++) { const a = pick(rooms), b = pick(rooms); if (a !== b) corridor(a, b); }

  const start = rooms[0];
  let stairsRoom = rooms[1] || start, far = -1;
  for (const r of rooms) { const dd = (r.cx - start.cx) ** 2 + (r.cy - start.cy) ** 2; if (dd > far) { far = dd; stairsRoom = r; } }
  map[idx(stairsRoom.cx, stairsRoom.cy)] = '>';

  // Porte: aperture larghe una casella attorno alle stanze
  const inRoom = (x, y) => rooms.some(r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  const locked = new Set();
  const doorList = [];
  for (const r of rooms) {
    r.open = 0; r.doorCand = [];
    const cand = [];
    for (let x = r.x; x < r.x + r.w; x++) { cand.push([x, r.y - 1, 'h']); cand.push([x, r.y + r.h, 'h']); }
    for (let y = r.y; y < r.y + r.h; y++) { cand.push([r.x - 1, y, 'v']); cand.push([r.x + r.w, y, 'v']); }
    for (const [x, y, o] of cand) {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
      const i = idx(x, y);
      if (map[i] === '#' || inRoom(x, y)) continue;
      r.open++;
      const side = o === 'h' ? map[idx(x - 1, y)] === '#' && map[idx(x + 1, y)] === '#' : map[idx(x, y - 1)] === '#' && map[idx(x, y + 1)] === '#';
      if (side && map[i] === '.') r.doorCand.push(i);
    }
  }
  const nearDoor = i => doorList.some(j => Math.max(Math.abs(j % W - i % W), Math.abs(((j / W) | 0) - ((i / W) | 0))) <= 1);
  const middle = rooms.filter(r => r !== start && r !== stairsRoom);
  const treasure = middle.filter(r => r.doorCand.length && r.doorCand.length === r.open).sort((a, b) => a.doorCand.length - b.doorCand.length)[0] || null;
  for (const r of rooms) for (const i of r.doorCand) {
    if (map[i] !== '.' || nearDoor(i)) continue;
    if (r === treasure || Math.random() < 0.7) {
      map[i] = '+'; doorList.push(i);
      if (r === treasure || (r !== start && r !== stairsRoom && Math.random() < 0.08)) locked.add(i);
    }
  }
  if (treasure && !treasure.doorCand.every(i => map[i] === '+')) for (const i of treasure.doorCand) locked.delete(i);

  const occ = new Set([idx(stairsRoom.cx, stairsRoom.cy)]);
  const freeInside = r => {
    for (let t = 0; t < 40; t++) {
      const x = r.x + 1 + rnd(Math.max(1, r.w - 2)), y = r.y + 1 + rnd(Math.max(1, r.h - 2)), i = idx(x, y);
      if (map[i] === '.' && !occ.has(i)) { occ.add(i); return { x, y }; }
    }
    return null;
  };
  const freeInRoom = r => {
    for (let t = 0; t < 40; t++) {
      const x = r.x + rnd(r.w), y = r.y + rnd(r.h), i = idx(x, y);
      if (map[i] === '.' && !occ.has(i)) { occ.add(i); return { x, y }; }
    }
    return null;
  };
  const counters = {};
  const makeMonster = (type, pos, room) => spawnMonster(type, pos, room, counters);
  const pool = Object.entries(MONSTERS).filter(([, m]) => !m.boss && !m.mimic && m.min <= depth && (m.max || 99) >= depth);
  const pickMonster = () => {
    const tot = pool.reduce((a, [, m]) => a + m.w, 0);
    let r = Math.random() * tot;
    for (const [k, m] of pool) { r -= m.w; if (r <= 0) return k; }
    return pool[0][0];
  };

  const monsters = [], items = [];
  const nearStart = (x, y) => (x - start.cx) ** 2 + (y - start.cy) ** 2 < 81;
  rooms.forEach((r, ri) => {
    if (r === start) return;
    if (r === stairsRoom && depth % 3 === 0) {
      const bossType = depth < 6 ? 'ogre' : depth < 9 ? 'troll' : 'drago';
      const pos = freeInRoom(r);
      if (pos) monsters.push(makeMonster(bossType, pos, ri));
      for (let k = 0; k < 1 + rnd(2); k++) { const p2 = freeInRoom(r); if (p2) monsters.push(makeMonster(pickMonster(), p2, ri)); }
      const cp = freeInside(r);
      if (cp) items.push({ id: 'i' + (++uid), x: cp.x, y: cp.y, kind: 'chest', rich: true });
      return;
    }
    if (r === treasure) {
      for (let k = 0; k < 2 + rnd(2); k++) { const cp = freeInside(r); if (cp) items.push({ id: 'i' + (++uid), x: cp.x, y: cp.y, kind: 'chest', rich: true }); }
      if (Math.random() < 0.6) { const pos = freeInRoom(r); if (pos) monsters.push(makeMonster(pickMonster(), pos, ri)); }
      return;
    }
    if (Math.random() < 0.25) return;
    const n = 1 + rnd(1 + Math.floor(depth / 2)) + (nPlayers >= 3 ? rnd(2) : 0) + (nPlayers >= 5 ? 1 : 0);
    for (let k = 0; k < n; k++) { const pos = freeInRoom(r); if (pos && !nearStart(pos.x, pos.y)) monsters.push(makeMonster(pickMonster(), pos, ri)); }
    if (Math.random() < 0.45) { const pos = freeInside(r); if (pos) items.push({ id: 'i' + (++uid), x: pos.x, y: pos.y, kind: 'chest', mimic: depth >= 2 && Math.random() < 0.15 }); }
    else if (Math.random() < 0.2) { const pos = freeInRoom(r); if (pos) items.push({ id: 'i' + (++uid), x: pos.x, y: pos.y, kind: 'potion' }); }
  });

  // la chiave della stanza del tesoro
  if (locked.size) {
    const normal = items.filter(it => it.kind === 'chest' && !it.rich && !it.mimic);
    if (normal.length) pick(normal).key = true;
    else {
      const r = pick(middle.filter(x => x !== treasure)) || start;
      const pos = freeInRoom(r);
      if (pos) items.push({ id: 'i' + (++uid), x: pos.x, y: pos.y, kind: 'key' });
    }
  }
  const traps = new Map();
  const corrList = [...corr].filter(i => map[i] === '.').filter(i => Math.abs(i % W - start.cx) + Math.abs(((i / W) | 0) - start.cy) > 6);
  const nTraps = Math.min(corrList.length, 2 + Math.floor(depth / 2));
  for (let k = 0; k < nTraps; k++) {
    const i = corrList.splice(rnd(corrList.length), 1)[0];
    const tt = pick(TRAPS);
    traps.set(i, { ...tt, found: false, dc: 12 + Math.floor(depth / 2), dice: 2 + Math.floor(depth / 3) });
  }
  return { map, rooms, start, monsters, items, traps, locked, counters };
}

function startLevel(depth) {
  const L = genLevel(depth, Math.max(1, G.players.size));
  Object.assign(G, {
    depth, map: L.map, rooms: L.rooms, monsters: L.monsters, items: L.items, traps: L.traps, start: L.start,
    locked: L.locked, counters: L.counters, doorDC: 12 + Math.floor(depth / 2),
    explored: new Uint8Array(W * H), visible: new Uint8Array(W * H), combat: null, rested: false,
  });
  for (const p of G.players.values()) { p.x = -10; p.y = -10; }
  for (const p of G.players.values()) { const pos = freeNear(L.start.cx, L.start.cy); p.x = pos.x; p.y = pos.y; }
  log(`🏰 — Piano ${depth} delle Cripte di Valnera —${depth % 3 === 0 ? ' Si percepisce una presenza potente...' : ''}`, 'lvl');
  if (L.locked.size) log('🗝️ Da qualche parte su questo piano c\'è una stanza del tesoro chiusa a chiave...', 'loot');
  computeVision();
  checkAwareness();
}

// ====================== GIOCATORI ======================
function makePlayer(name, cls) {
  const c = CLASSES[cls];
  const p = {
    id: 'p' + (++uid), token: crypto.randomBytes(12).toString('hex'), name, cls, level: 1, xp: 0,
    stats: { ...c.stats }, ac: c.ac, speed: c.speed, maxHp: 0, hp: 0, gold: 0, potions: 2,
    slots: 0, maxSlots: 0, uses: { recupero: 1, impeto: 1 }, x: -10, y: -10,
    dead: false, stable: false, ds: 0, df: 0, conns: 0, connected: false, lastMove: 0,
    color: COLORS[[...G.players.values()].length % COLORS.length],
    turn: { move: 0, action: true, bonus: true, sneak: false, attacks: 0 },
    equip: {}, bag: [], keys: 0, cons: { pozione_sup: 0, pergamena: 0 },
  };
  p.maxHp = p.hp = c.hitDie + mod(p.stats.con);
  if (c.caster) p.maxSlots = p.slots = slotsFor(1);
  return p;
}
function restore(p) {
  p.hp = p.maxHp; p.dead = false; p.stable = false; p.ds = 0; p.df = 0;
  p.slots = p.maxSlots; p.uses = { recupero: 1, impeto: 1 };
}
function gainXp(p, xp) {
  p.xp += xp;
  while (p.level < 10 && p.xp >= XP_LEVELS[p.level]) {
    p.level++;
    const c = CLASSES[p.cls];
    let extra = '';
    if (p.level === 4 || p.level === 8) {
      if (p.stats[c.primary] < 20) { p.stats[c.primary] = Math.min(20, p.stats[c.primary] + 2); extra = `, +2 ${AB[c.primary]}`; }
    }
    const gain = Math.max(1, Math.floor(c.hitDie / 2) + 1 + mod(p.stats.con)) + (p.equip.amuleto ? 2 : 0);
    p.maxHp += gain;
    if (!p.dead) p.hp += gain;
    if (c.caster) { const ns = slotsFor(p.level); p.slots += ns - p.maxSlots; p.maxSlots = ns; }
    if (p.level === 5) extra += p.cls === 'guerriero' ? ', Attacco extra!' : p.cls === 'ladro' ? ', Attacco furtivo 3d6' : ', trucchetti potenziati!';
    log(`🎉 ${p.name} sale al livello ${p.level}! (+${gain} PF max${extra})`, 'good');
    emit({ type: 'lvl', id: p.id, at: { x: p.x, y: p.y } });
  }
}
function healPlayer(p, amt) {
  if (p.dead) return;
  if (p.hp <= 0) { p.ds = 0; p.df = 0; p.stable = false; log(`${p.name} riprende i sensi!`, 'good'); }
  p.hp = Math.min(p.maxHp, p.hp + amt);
  emit({ type: 'heal', tid: p.id, at: { x: p.x, y: p.y }, amount: amt });
}
function killPlayer(p, why) {
  p.dead = true; p.hp = 0; p.stable = false;
  log(`⚰️ ${p.name} è morto${why ? ' (' + why + ')' : ''}.`, 'bad');
}
function damagePlayer(p, amt, crit) {
  if (p.dead || amt <= 0) return;
  if (p.hp <= 0) {
    if (amt >= p.maxHp) return killPlayer(p, 'danno massiccio');
    p.stable = false;
    p.df += crit ? 2 : 1;
    log(`   ${p.name} subisce ${crit ? '2 fallimenti' : '1 fallimento'} al TS contro morte (${p.df}/3).`, 'bad');
    if (p.df >= 3) killPlayer(p);
    return;
  }
  p.hp -= amt;
  if (p.hp <= 0) {
    const over = -p.hp;
    p.hp = 0;
    if (over >= p.maxHp) return killPlayer(p, 'danno massiccio');
    p.ds = 0; p.df = 0; p.stable = false;
    log(`💫 ${p.name} cade a terra privo di sensi!`, 'bad');
  }
}
function deathSave(p) {
  const r = d(20);
  if (r === 20) { p.hp = 1; p.ds = 0; p.df = 0; log(`🎲 ${p.name} TS contro morte: 20 naturale! Si rialza con 1 PF!`, 'good'); return; }
  if (r === 1) p.df += 2; else if (r >= 10) p.ds++; else p.df++;
  log(`🎲 ${p.name} TS contro morte: ${r} → successi ${p.ds}/3, fallimenti ${p.df}/3`, r >= 10 ? 'dim' : 'bad');
  if (p.df >= 3) killPlayer(p);
  else if (p.ds >= 3) { p.stable = true; p.ds = 0; p.df = 0; log(`${p.name} è stabile (privo di sensi ma fuori pericolo).`, 'dim'); }
}

// ====================== COMBATTIMENTO ======================
const isTurn = p => { const c = G.combat; if (!c) return false; const e = c.order[c.idx]; return !!e && e.t === 'p' && e.id === p.id; };
function initEntry(t, e) {
  const dex = t === 'p' ? e.stats.dex : e.def.dex;
  return { t, id: e.id, name: e.name, icon: t === 'p' ? CLASSES[e.cls].icon : e.icon, init: d(20) + mod(dex), dex };
}
function startCombat() {
  const order = [];
  for (const p of G.players.values()) if (!p.dead) order.push(initEntry('p', p));
  for (const m of G.monsters) if (m.hp > 0 && m.awake) order.push(initEntry('m', m));
  order.sort((a, b) => b.init - a.init || b.dex - a.dex || Math.random() - 0.5);
  G.combat = { order, idx: -1, round: 1, turnId: 0, turnStart: Date.now() };
  for (const p of G.players.values()) p.turn = { move: 0, action: false, bonus: false, sneak: false, attacks: 0 };
  log(`⚔️ COMBATTIMENTO! Iniziativa: ${order.map(e => `${e.name} ${e.init}`).join(', ')}`, 'combat');
  nextTurn();
}
function addToCombat(entry) {
  const c = G.combat;
  let i = c.order.findIndex(e => e.init < entry.init);
  if (i < 0) i = c.order.length;
  c.order.splice(i, 0, entry);
  if (i <= c.idx) c.idx++;
  log(`${entry.name} entra in combattimento (iniziativa ${entry.init}).`, 'dim');
}
function removeFromOrder(id) {
  const c = G.combat;
  if (!c) return;
  const i = c.order.findIndex(e => e.id === id);
  if (i < 0) return;
  c.order.splice(i, 1);
  if (i <= c.idx) c.idx--;
}
function syncCombat() {
  const aw = G.monsters.filter(m => m.hp > 0 && m.awake);
  if (!aw.length || G.gameOver) return;
  if (!G.combat) startCombat();
  else for (const m of aw) if (!G.combat.order.some(e => e.id === m.id)) addToCombat(initEntry('m', m));
}
function alertAllies(m, surprised) {
  for (const o of G.monsters) {
    if (o.hp <= 0 || o.awake) continue;
    if ((m.room >= 0 && o.room === m.room) || (cheb(o, m) <= 5 && los(o.x, o.y, m.x, m.y))) { o.awake = true; o.surprised = surprised; }
  }
}
function checkAwareness() {
  if (G.gameOver) return;
  const woke = [];
  for (const m of G.monsters) {
    if (m.hp <= 0 || m.awake) continue;
    for (const p of G.players.values()) {
      if (p.dead || p.x < 0) continue;
      const r = (p.cls === 'ladro' || p.equip.mantello) ? 3 : 6;
      const dx = p.x - m.x, dy = p.y - m.y;
      if (dx * dx + dy * dy <= r * r && los(m.x, m.y, p.x, p.y)) { m.awake = true; woke.push(m); break; }
    }
  }
  for (const m of woke) { log(`👁️ ${m.name} vi ha notato!`, 'warn'); alertAllies(m, false); }
  syncCombat();
}
function scheduleNext(ms) {
  const c = G.combat;
  if (!c) return;
  const id = c.turnId;
  setTimeout(() => { if (G.combat === c && c.turnId === id) nextTurn(); }, ms);
}
function checkCombatEnd() {
  if (!G.combat) return true;
  if (G.players.size === 0) { G.combat = null; return true; }
  if (![...G.players.values()].some(p => p.hp > 0 && !p.dead)) { gameOver(); return true; }
  if (!G.monsters.some(m => m.hp > 0 && m.awake)) { endCombat(); return true; }
  return false;
}
function endCombat() {
  G.combat = null;
  for (const p of G.players.values()) {
    p.turn = { move: 0, action: true, bonus: true, sneak: false, attacks: 0 };
    if (!p.dead && p.hp <= 0) { p.hp = 1; p.ds = 0; p.df = 0; p.stable = false; log(`${p.name} si rialza a fatica (1 PF).`, 'dim'); }
  }
  log('🏆 Il combattimento è terminato!', 'good');
  broadcast();
  setTimeout(() => { checkAwareness(); broadcast(); }, 0);
}
function gameOver() {
  G.combat = null;
  G.gameOver = true;
  log('💀 Il gruppo è caduto... Le Cripte reclamano nuove anime. Si riparte dal piano 1 tra pochi secondi (i personaggi mantengono il livello).', 'bad');
  broadcast();
  setTimeout(() => {
    for (const p of G.players.values()) restore(p);
    G.gameOver = false;
    startLevel(1);
    broadcast();
  }, 8000);
}
function nextTurn() {
  const c = G.combat;
  if (!c) return;
  if (checkCombatEnd()) return;
  c.turnId++;
  c.idx++;
  if (c.idx >= c.order.length) { c.idx = 0; c.round++; log(`— Round ${c.round} —`, 'round'); }
  const e = c.order[c.idx];
  c.turnStart = Date.now();
  if (!e) return scheduleNext(50);
  if (e.t === 'p') {
    const p = G.players.get(e.id);
    if (!p || p.dead) return scheduleNext(30);
    p.turn = { move: p.speed, action: true, bonus: true, sneak: false, attacks: 0 };
    if (p.hp <= 0) {
      if (!p.stable) deathSave(p);
      if (p.hp <= 0) { broadcast(); return scheduleNext(900); }
    }
    if (!p.connected) { log(`${p.name} è assente e passa il turno.`, 'dim'); broadcast(); return scheduleNext(700); }
    log(`▶ Turno di ${p.name}`, 'turn');
  } else {
    const m = G.monsters.find(x => x.id === e.id);
    if (!m || m.hp <= 0) return scheduleNext(30);
    if (m.surprised) { m.surprised = false; log(`${m.name} è sorpreso e perde il turno!`, 'dim'); broadcast(); return scheduleNext(600); }
    monsterTurn(m, c, c.turnId).catch(err => { console.error(err); if (G.combat === c) nextTurn(); });
  }
  broadcast();
}

// ---------- IA dei mostri ----------
function chooseTarget(m) {
  const dist = bfsDist(m.x, m.y);
  let best = null, bd = 1e9;
  for (const pass of [0, 1]) {
    for (const p of G.players.values()) {
      if (p.dead || (pass === 0 ? p.hp <= 0 : p.hp > 0)) continue;
      let k = dist[idx(p.x, p.y)];
      if (k < 0) k = 500 + cheb(m, p);
      k += Math.random() * 0.9;
      if (k < bd) { bd = k; best = p; }
    }
    if (best) return best;
  }
  return null;
}
const adjacentPlayer = m => [...G.players.values()].some(p => !p.dead && p.hp > 0 && cheb(p, m) <= 1);
function monsterAttack(m, p, atk, ranged) {
  const unc = p.hp <= 0;
  let mode = 0;
  if (unc && !ranged) mode = 1;
  if (ranged && adjacentPlayer(m)) mode -= 1;
  const r = d20(Math.sign(mode));
  const tot = r.v + atk.atk;
  const hit = r.v !== 1 && (r.v === 20 || tot >= p.ac);
  const crit = hit && (r.v === 20 || (unc && !ranged));
  let line = `${m.icon} ${m.name} → ${p.name} (${atk.name}): 🎲 ${r.text}${fmt(atk.atk)} = ${tot} vs CA ${p.ac} — `;
  const ev = { type: 'atk', fid: m.id, from: { x: m.x, y: m.y }, tid: p.id, to: { x: p.x, y: p.y }, fx: ranged ? 'arrow' : 'melee', hit, crit, dmg: 0 };
  if (!hit) { log(line + 'mancato.', 'miss'); emit(ev); return; }
  const dm = dmgRoll(atk.dmg[0], atk.dmg[1], atk.dmg[2], crit);
  log(line + (crit ? 'CRITICO! ' : 'colpito! ') + dm.text + ' danni', 'hurt');
  ev.dmg = dm.total;
  emit(ev);
  damagePlayer(p, dm.total, crit);
}
async function monsterTurn(m, c, tid) {
  const ok = () => G.combat === c && c.turnId === tid && m.hp > 0;
  const finish = () => { if (G.combat === c && c.turnId === tid) nextTurn(); };
  const def = m.def;
  await sleep(380);
  if (!ok()) return;
  if (def.regen && m.hp < m.maxHp) { m.hp = Math.min(m.maxHp, m.hp + def.regen); log(`${m.name} si rigenera (+${def.regen} PF).`, 'dim'); }
  if (def.breath) {
    if (!m.breathReady && d(6) >= 5) m.breathReady = true;
    const tg = [...G.players.values()].filter(p => !p.dead && p.hp > 0 && cheb(p, m) <= def.breath.range && los(m.x, m.y, p.x, p.y));
    if (m.breathReady && tg.length) {
      m.breathReady = false;
      const dm = dmgRoll(def.breath.dmg[0], def.breath.dmg[1], 0, false);
      log(`🔥 ${m.name} usa ${def.breath.name}! ${dm.text}`, 'bad');
      emit({ type: 'aoe', fx: 'breath', from: { x: m.x, y: m.y }, at: { x: m.x, y: m.y }, r: def.breath.range });
      for (const p of tg) {
        const s = playerSave(p, 'dex');
        const amt = s >= def.breath.dc ? Math.floor(dm.total / 2) : dm.total;
        log(`   ${p.name}: TS DES ${s} vs CD ${def.breath.dc} → ${amt} danni`, 'hurt');
        emit({ type: 'dmg', tid: p.id, at: { x: p.x, y: p.y }, dmg: amt });
        damagePlayer(p, amt, false);
      }
      broadcast();
      await sleep(800);
      return finish();
    }
  }
  let target = chooseTarget(m);
  if (!target) { await sleep(150); return finish(); }
  const meleeAtk = { atk: def.atk, dmg: def.dmg, name: def.dmgName || 'attacco' };
  const canShoot = t => def.ranged && cheb(m, t) <= def.ranged.range && los(m.x, m.y, t.x, t.y);

  if (cheb(m, target) > 1) {
    if (canShoot(target) && !adjacentPlayer(m) && cheb(m, target) > 2) {
      monsterAttack(m, target, def.ranged, true);
      broadcast(); await sleep(550); return finish();
    }
    const goal = (x, y) => Math.max(Math.abs(x - target.x), Math.abs(y - target.y)) <= 1;
    const shut = (x, y) => G.map[idx(x, y)] === '+' && (def.noDoors || G.locked.has(idx(x, y)));
    let path = bfsPath(m.x, m.y, goal, (x, y) => occupied(x, y) || shut(x, y));
    if (!path) path = bfsPath(m.x, m.y, goal, (x, y) => !!playerAt(x, y) || !!chestAt(x, y) || shut(x, y)) || [];
    let steps = def.speed;
    for (const st of path) {
      if (steps <= 0 || cheb(m, target) <= 1 || occupied(st.x, st.y)) break;
      if (G.map[idx(st.x, st.y)] === '+') openDoor(idx(st.x, st.y), m.name);
      m.x = st.x; m.y = st.y; steps--;
      broadcast();
      await sleep(110);
      if (!ok()) return;
    }
  }
  if (cheb(m, target) <= 1) {
    for (let k = 0; k < (def.multi || 1); k++) {
      if (target.hp <= 0 && k > 0) {
        const alt = [...G.players.values()].find(p => !p.dead && p.hp > 0 && cheb(p, m) <= 1);
        if (!alt) break;
        target = alt;
      }
      if (target.dead) break;
      monsterAttack(m, target, meleeAtk, false);
    }
  } else if (canShoot(target)) {
    monsterAttack(m, target, def.ranged, true);
  }
  broadcast();
  await sleep(500);
  finish();
}

// ---------- Azioni dei giocatori ----------
function damageMonster(m, amt, by) {
  if (m.hp <= 0) return;
  m.hp -= amt;
  if (m.hp > 0) return;
  m.hp = 0;
  log(`☠️ ${m.name} è sconfitto! (+${m.def.xp} PE a ogni eroe)`, 'kill');
  emit({ type: 'die', id: m.id, at: { x: m.x, y: m.y }, icon: m.icon, mimic: !!m.def.mimic, boss: !!m.def.boss });
  removeFromOrder(m.id);
  for (const q of G.players.values()) if (!q.dead) gainXp(q, m.def.xp);
  if (Math.random() < 0.35) G.items.push({ id: 'i' + (++uid), x: m.x, y: m.y, kind: 'gold', amount: d(10) * G.depth + d(6) });
}
const allyAdjacentTo = (t, p) => [...G.players.values()].some(q => q !== p && !q.dead && q.hp > 0 && cheb(q, t) <= 1);
function weaponAttack(p, T, o) {
  let adv = 0, dis = 0;
  const notes = [];
  if (!T.awake) { adv = 1; notes.push('bersaglio ignaro'); }
  if (o.ranged && G.monsters.some(m => m.hp > 0 && m.awake && cheb(m, p) <= 1)) { dis = 1; notes.push('nemico adiacente'); }
  const mode = adv - dis;
  const r = d20(mode);
  const tot = r.v + o.atk;
  const crit = r.v === 20;
  const hit = r.v !== 1 && (crit || tot >= T.ac);
  let line = `${CLASSES[p.cls].icon} ${p.name} → ${T.name} (${o.name}${notes.length ? ', ' + notes.join(', ') : ''}): 🎲 ${r.text}${fmt(o.atk)} = ${tot} vs CA ${T.ac} — `;
  const ev = { type: 'atk', fid: p.id, from: { x: p.x, y: p.y }, tid: T.id, to: { x: T.x, y: T.y }, fx: o.fx || (o.ranged ? 'arrow' : 'melee'), hit, crit, dmg: 0 };
  if (!hit) { log(line + (r.v === 1 ? '1 naturale, mancato!' : 'mancato.'), 'miss'); emit(ev); return; }
  const dm = dmgRoll(o.dice[0], o.dice[1], o.dmgBonus, crit);
  let total = dm.total;
  line += (crit ? 'CRITICO! ' : 'colpito! ') + dm.text;
  if (p.cls === 'ladro' && o.sneakOk && !p.turn.sneak && mode >= 0 && (mode > 0 || allyAdjacentTo(T, p))) {
    const sa = dmgRoll(Math.ceil(p.level / 2), 6, 0, crit);
    total += sa.total;
    p.turn.sneak = true;
    line += ` + Attacco furtivo ${sa.text}`;
  }
  log(`${line} → ${total} danni`, crit ? 'crit' : 'hit');
  ev.dmg = total;
  emit(ev);
  damageMonster(T, total, p);
}

function doAct(p, id, targetId) {
  const c = CLASSES[p.cls], A = ACTIONS[id];
  if (!A || !(c.actions.includes(id) || (A.cons && p.cons[A.cons] > 0))) return 'Azione sconosciuta.';
  if (G.gameOver) return 'La partita sta ricominciando...';
  if (p.dead) return 'Sei morto. Gli amici ti riporteranno indietro al prossimo piano.';
  if (p.hp <= 0) return 'Sei privo di sensi.';
  const inC = !!G.combat;
  if (inC && !isTurn(p)) return 'Non è il tuo turno.';
  if (inC) {
    if (A.cost === 'action' && !p.turn.action) return 'Hai già usato la tua azione in questo turno.';
    if (A.cost === 'bonus' && !p.turn.bonus) return 'Hai già usato l\'azione bonus in questo turno.';
  } else {
    if (A.kind === 'dash' || A.kind === 'surge') return 'Serve solo in combattimento.';
    p.turn.sneak = false;
  }
  if (A.slot && p.slots <= 0) return 'Slot incantesimo esauriti: serve un riposo lungo.';
  if (A.use && p.uses[A.use] <= 0) return 'Già usato: serve un riposo lungo.';
  if (A.kind === 'potion' && p.potions <= 0) return 'Non hai pozioni.';
  if ((A.kind === 'potion' || A.kind === 'potion2' || A.kind === 'selfHeal') && p.hp >= p.maxHp) return 'Sei già in piena salute.';
  let T = null;
  if (A.target === 'enemy') {
    T = G.monsters.find(m => m.id === targetId && m.hp > 0);
    if (!T || !G.visible[idx(T.x, T.y)]) return 'Bersaglio non valido.';
    if (cheb(p, T) > A.range) return A.range === 1 ? 'Devi essere adiacente al bersaglio.' : `Fuori gittata (max ${A.range} caselle).`;
    if (!los(p.x, p.y, T.x, T.y)) return 'Non hai linea di vista.';
  }
  if (A.target === 'ally') {
    T = targetId ? G.players.get(targetId) : p;
    if (!T || T.dead) return 'Bersaglio non valido.';
    if (cheb(p, T) > A.range) return A.range === 1 ? 'Devi toccare il bersaglio (adiacente).' : `Fuori gittata (max ${A.range} caselle).`;
    if (!los(p.x, p.y, T.x, T.y)) return 'Non hai linea di vista.';
    if (T.hp >= T.maxHp) return `${T.name} è già in piena salute.`;
  }
  if (A.kind === 'aoeSave' && !G.monsters.some(m => m.hp > 0 && cheb(m, p) <= 1)) return 'Nessun nemico adiacente.';

  const hostiles = [];
  const icon = c.icon;
  switch (A.kind) {
    case 'weapon': {
      const am = abil(p, A.ability), wp = wpnPlus(p);
      weaponAttack(p, T, { atk: prof(p) + am + wp, dmgBonus: am + wp, dice: A.dice, name: A.name, ranged: !!A.ranged, sneakOk: !!A.finesse });
      hostiles.push(T); break;
    }
    case 'spellAttack': {
      weaponAttack(p, T, { atk: prof(p) + spellMod(p) + focusPlus(p), dmgBonus: 0, dice: [cantripN(p, A.dice[0]), A.dice[1]], name: A.name, ranged: true, fx: 'fire' });
      hostiles.push(T); break;
    }
    case 'missiles': {
      const parts = [d(4) + 1, d(4) + 1, d(4) + 1];
      const tot = parts.reduce((a, b) => a + b, 0);
      log(`✨ ${p.name} lancia Dardo incantato su ${T.name}: 3 dardi (${parts.join(' + ')}) = ${tot} danni`, 'hit');
      emit({ type: 'atk', fid: p.id, from: { x: p.x, y: p.y }, tid: T.id, to: { x: T.x, y: T.y }, fx: 'missile', hit: true, crit: false, dmg: tot });
      damageMonster(T, tot, p); hostiles.push(T); break;
    }
    case 'save': {
      const dc = spellDC(p);
      const s = d(20) + mod(T.def[A.save] || 10);
      const ev = { type: 'atk', fid: p.id, from: { x: p.x, y: p.y }, tid: T.id, to: { x: T.x, y: T.y }, fx: 'radiant', hit: s < dc, crit: false, dmg: 0 };
      if (s >= dc) { log(`${icon} ${p.name} lancia ${A.name} su ${T.name}: TS ${AB[A.save]} ${s} vs CD ${dc} — evita!`, 'miss'); emit(ev); }
      else {
        const dm = dmgRoll(cantripN(p, A.dice[0]), A.dice[1], 0, false);
        log(`${icon} ${p.name} lancia ${A.name} su ${T.name}: TS ${AB[A.save]} ${s} vs CD ${dc} — fallito! ${dm.text} danni`, 'hit');
        ev.dmg = dm.total; emit(ev);
        damageMonster(T, dm.total, p);
      }
      hostiles.push(T); break;
    }
    case 'aoeSave': {
      const dc = spellDC(p);
      const tg = G.monsters.filter(m => m.hp > 0 && cheb(m, p) <= 1);
      const dm = dmgRoll(A.dice[0], A.dice[1], 0, false);
      log(`💥 ${p.name} lancia ${A.name}! ${dm.text}`, 'hit');
      emit({ type: 'aoe', fx: 'thunder', from: { x: p.x, y: p.y }, at: { x: p.x, y: p.y }, r: 1.5 });
      for (const m of tg) {
        const s = d(20) + mod(m.def[A.save] || 10);
        const amt = s >= dc ? Math.floor(dm.total / 2) : dm.total;
        log(`   ${m.name}: TS ${AB[A.save]} ${s} vs CD ${dc} → ${amt} danni`, 'hit');
        emit({ type: 'dmg', tid: m.id, at: { x: m.x, y: m.y }, dmg: amt });
        damageMonster(m, amt, p); hostiles.push(m);
      }
      break;
    }
    case 'fireball': {
      const dm = dmgRoll(8, 6, 0, false);
      log(`📜🔥 ${p.name} legge la pergamena: PALLA DI FUOCO su ${T.name}! ${dm.text}`, 'crit');
      emit({ type: 'aoe', fx: 'fireball', from: { x: p.x, y: p.y }, at: { x: T.x, y: T.y }, r: 2.5 });
      const cx = T.x, cy = T.y;
      for (const m of G.monsters.filter(m => m.hp > 0 && cheb(m, { x: cx, y: cy }) <= 2 && los(cx, cy, m.x, m.y))) {
        const s = d(20) + mod(m.def.dex || 10);
        const amt = s >= 15 ? Math.floor(dm.total / 2) : dm.total;
        log(`   ${m.name}: TS DES ${s} vs CD 15 → ${amt} danni`, 'hit');
        emit({ type: 'dmg', tid: m.id, at: { x: m.x, y: m.y }, dmg: amt });
        damageMonster(m, amt, p); hostiles.push(m);
      }
      for (const q of G.players.values()) {
        if (q.dead || cheb(q, { x: cx, y: cy }) > 2 || !los(cx, cy, q.x, q.y)) continue;
        const s = playerSave(q, 'dex');
        const amt = s >= 15 ? Math.floor(dm.total / 2) : dm.total;
        log(`   ⚠️ anche ${q.name} è nell'esplosione: TS DES ${s} → ${amt} danni`, 'hurt');
        emit({ type: 'dmg', tid: q.id, at: { x: q.x, y: q.y }, dmg: amt });
        damagePlayer(q, amt, false);
      }
      break;
    }
    case 'potion2': {
      const dm = dmgRoll(4, 4, 4, false);
      log(`🧪 ${p.name} beve una pozione superiore: ${dm.text} PF`, 'heal');
      healPlayer(p, dm.total); break;
    }
    case 'heal': {
      const dm = dmgRoll(A.dice[0], A.dice[1], spellMod(p), false);
      log(`💚 ${p.name} lancia ${A.name} su ${T === p ? 'se stesso' : T.name}: ${dm.text} PF`, 'heal');
      healPlayer(T, dm.total); break;
    }
    case 'selfHeal': {
      const dm = dmgRoll(1, 10, p.level, false);
      log(`💚 ${p.name} usa Recuperare energie: ${dm.text} PF`, 'heal');
      healPlayer(p, dm.total); break;
    }
    case 'surge': p.turn.action = true; p.turn.attacks = 0; log(`⚡ ${p.name} usa Azione impetuosa: azione extra!`, 'good'); break;
    case 'dash': p.turn.move += p.speed; log(`💨 ${p.name} usa ${A.name}: +${p.speed} movimento.`, 'dim'); break;
    case 'potion': {
      p.potions--;
      const dm = dmgRoll(2, 4, 2, false);
      log(`🧪 ${p.name} beve una pozione: ${dm.text} PF`, 'heal');
      healPlayer(p, dm.total); break;
    }
  }
  if (A.slot) p.slots--;
  if (A.use) p.uses[A.use]--;
  if (A.cons) p.cons[A.cons]--;
  if (inC) {
    if (A.cost === 'action') {
      if (A.kind === 'weapon') { p.turn.attacks++; if (p.turn.attacks >= attacksPer(p)) { p.turn.action = false; p.turn.attacks = 0; } }
      else { p.turn.action = false; p.turn.attacks = 0; }
    } else if (A.cost === 'bonus') p.turn.bonus = false;
  }
  // Attacchi furtivi: chi era ignaro è sorpreso, gli alleati si allertano
  for (const m of hostiles) {
    if (!m.awake) { m.awake = true; m.surprised = !inC && m.hp > 0; alertAllies(m, !inC); }
  }
  if (hostiles.length) syncCombat();
  if (G.combat) checkCombatEnd();
  return null;
}

function openDoor(i, who) {
  G.map[i] = "'";
  emit({ type: 'door', at: { x: i % W, y: (i / W) | 0 } });
  computeVision();
  if (who) checkAwareness();
}
function tryUnlock(p, dc, what, at) {
  if (p.keys > 0) { p.keys--; log(`🗝️ ${p.name} usa una chiave e apre ${what}.`, 'good'); return true; }
  const thief = p.cls === 'ladro';
  const bonus = thief ? mod(p.stats.dex) + prof(p) * 2 : mod(p.stats.str) + (p.cls === 'guerriero' ? prof(p) : 0);
  const r = d(20), tot = r + bonus, ok = tot >= dc;
  log(`🔒 ${p.name} ${thief ? 'scassina' : 'prova a forzare'} ${what} (${thief ? 'arnesi da scasso' : 'Atletica'}): 🎲 ${r}${fmt(bonus)} = ${tot} vs CD ${dc} → ${ok ? 'aperta!' : 'resiste.'}`, ok ? 'good' : 'dim');
  if (!ok) emit({ type: 'lockfail', at });
  return ok;
}
const BAG_MAX = 12;
const SLOT_NAMES = { arma: 'Arma', focus: 'Focus', anello: 'Anello', armatura: 'Armatura', stivali: 'Stivali', mantello: 'Mantello', amuleto: 'Amuleto' };
const canUse = (p, k) => !MAGIC[k].cls || MAGIC[k].cls.includes(p.cls);
const better = (p, k) => canUse(p, k) && (!p.equip[MAGIC[k].slot] || MAGIC[p.equip[MAGIC[k].slot]].plus < MAGIC[k].plus);
function pickMagic(p) {
  // di solito qualcosa che l'eroe può usare, a volte un oggetto per un compagno
  let pool = Object.entries(MAGIC).filter(([, m]) => m.min <= G.depth);
  const mine = pool.filter(([k]) => canUse(p, k));
  if (mine.length && Math.random() < 0.75) pool = mine;
  let r = Math.random() * pool.reduce((a, [, m]) => a + m.w, 0);
  for (const [k, m] of pool) { r -= m.w; if (r <= 0) return k; }
  return pool[0][0];
}
function setEquip(p, slot, k) {
  const old = p.equip[slot];
  if (old === 'amuleto') { p.maxHp -= 2 * p.level; p.hp = Math.min(p.hp, p.maxHp); if (p.hp <= 0 && !p.dead) p.hp = 1; }
  if (k) p.equip[slot] = k; else delete p.equip[slot];
  if (k === 'amuleto') { p.maxHp += 2 * p.level; if (p.hp > 0) p.hp += 2 * p.level; }
  recalc(p);
  return old;
}
function giveMagic(p, k) {
  const m = MAGIC[k];
  emit({ type: 'loot', at: { x: p.x, y: p.y }, icon: m.icon });
  if (better(p, k)) {
    const old = setEquip(p, m.slot, k);
    if (old) p.bag.push(old);
    return `✨ ${m.name} (${m.desc}) — indossato`;
  }
  if (p.bag.length >= BAG_MAX) { G.items.push({ id: 'i' + (++uid), x: p.x, y: p.y, kind: 'magic', key: k }); return `✨ ${m.name} — zaino pieno, resta a terra`; }
  p.bag.push(k);
  return `✨ ${m.name} — nello zaino 🎒`;
}
// ---------------- zaino ----------------
const nearPlayer = (p, q, r) => q && !q.dead && q.x >= 0 && cheb(p, q) <= r;
function invAction(p, b) {
  if (G.gameOver) return 'La partita sta ricominciando...';
  if (p.dead) return 'Sei morto.';
  const inC = !!G.combat;
  if (inC && !isTurn(p)) return 'Non è il tuo turno.';
  if (inC && p.hp <= 0) return 'Sei privo di sensi.';
  // in combattimento maneggiare l'equipaggiamento costa l'azione bonus
  const spendBonus = () => { if (!inC) return null; if (!p.turn.bonus) return 'In combattimento serve l\'azione bonus, e l\'hai già usata.'; p.turn.bonus = false; return null; };
  const op = String(b.op || '');
  if (op === 'equip') {
    const i = b.i | 0, k = p.bag[i];
    if (!k) return 'Oggetto non trovato.';
    const m = MAGIC[k];
    if (!canUse(p, k)) return `Un ${CLASSES[p.cls].name.toLowerCase()} non sa usare ${m.name}: passalo a un compagno.`;
    if (inC && m.slot === 'armatura') return 'Non puoi cambiare armatura durante un combattimento.';
    const e = spendBonus(); if (e) return e;
    p.bag.splice(i, 1);
    const old = setEquip(p, m.slot, k);
    if (old) p.bag.push(old);
    log(`🎒 ${p.name} indossa ${m.icon} ${m.name}${old ? ` al posto di ${MAGIC[old].name}` : ''}.`, 'dim');
    emit({ type: 'equip', at: { x: p.x, y: p.y }, icon: m.icon });
    return null;
  }
  if (op === 'unequip') {
    const slot = String(b.slot), k = p.equip[slot];
    if (!k) return 'Non hai niente lì.';
    if (p.bag.length >= BAG_MAX) return 'Lo zaino è pieno.';
    if (inC && slot === 'armatura') return 'Non puoi togliere l\'armatura durante un combattimento.';
    const e = spendBonus(); if (e) return e;
    setEquip(p, slot, null);
    p.bag.push(k);
    log(`🎒 ${p.name} si toglie ${MAGIC[k].name}.`, 'dim');
    return null;
  }
  if (op === 'give') {
    const q = G.players.get(String(b.to));
    if (!q || q === p) return 'Scegli a chi darlo.';
    if (!nearPlayer(p, q, inC ? 1 : 4)) return inC ? `Devi essere accanto a ${q.name} per passargli qualcosa.` : `${q.name} è troppo lontano: avvicinati (massimo 4 caselle).`;
    const what = String(b.what);
    let label;
    if (what === 'bag') {
      const i = b.i | 0, k = p.bag[i];
      if (!k) return 'Oggetto non trovato.';
      if (q.bag.length >= BAG_MAX) return `Lo zaino di ${q.name} è pieno.`;
      const e = spendBonus(); if (e) return e;
      p.bag.splice(i, 1); q.bag.push(k); label = `${MAGIC[k].icon} ${MAGIC[k].name}`;
    } else if (what === 'potion' || what === 'key' || CONS[what]) {
      const have = what === 'potion' ? p.potions : what === 'key' ? p.keys : p.cons[what];
      if (!(have > 0)) return 'Non ne hai.';
      const e = spendBonus(); if (e) return e;
      if (what === 'potion') { p.potions--; q.potions++; label = '🧪 una pozione di guarigione'; }
      else if (what === 'key') { p.keys--; q.keys++; label = '🗝️ una chiave'; }
      else { p.cons[what]--; q.cons[what]++; label = CONS[what]; }
    } else if (what === 'gold') {
      const n = Math.min(p.gold, Math.max(0, b.n | 0));
      if (!n) return 'Non hai monete da dare.';
      p.gold -= n; q.gold += n; label = `💰 ${n} mo`;
    } else return 'Oggetto non valido.';
    log(`🤝 ${p.name} passa ${label} a ${q.name}.`, 'good');
    emit({ type: 'give', from: { x: p.x, y: p.y }, to: { x: q.x, y: q.y }, fid: p.id, tid: q.id });
    return null;
  }
  if (op === 'drop') {
    const i = b.i | 0, k = p.bag[i];
    if (!k) return 'Oggetto non trovato.';
    p.bag.splice(i, 1);
    G.items.push({ id: 'i' + (++uid), x: p.x, y: p.y, kind: 'magic', key: k });
    log(`🎒 ${p.name} lascia a terra ${MAGIC[k].name}.`, 'dim');
    return null;
  }
  return 'Operazione sconosciuta.';
}
function openChest(p, it) {
  if (it.open) return 'Il forziere è vuoto.';
  const at = { x: it.x, y: it.y };
  if (it.mimic) {
    G.items.splice(G.items.indexOf(it), 1);
    const m = spawnMonster('mimic', at, -1, G.counters);
    m.awake = true;
    G.monsters.push(m);
    log(`😱 Il forziere spalanca una bocca piena di denti: è un MIMIC!`, 'bad');
    emit({ type: 'mimic', at });
    syncCombat();
    return null;
  }
  it.open = true;
  const out = [];
  const g = (5 + d(20)) * G.depth * (it.rich ? 4 : 1);
  p.gold += g; out.push(`${g} mo`);
  const pots = it.rich ? 1 + rnd(2) : (Math.random() < 0.45 ? 1 : 0);
  if (pots) { p.potions += pots; out.push(pots > 1 ? `${pots} pozioni di guarigione` : 'una pozione di guarigione'); }
  if (Math.random() < (it.rich ? 0.8 : 0.2)) { const k = pickMagic(p); if (k) out.push(giveMagic(p, k)); }
  if (Math.random() < (it.rich ? 0.5 : 0.12)) {
    const c = G.depth >= 2 && Math.random() < 0.5 ? 'pergamena' : 'pozione_sup';
    p.cons[c]++; out.push(CONS[c]);
  }
  if (it.key) { p.keys++; out.push('🗝️ una chiave antica'); }
  log(`${it.rich ? '👑' : '📦'} ${p.name} apre ${it.rich ? 'un forziere del tesoro' : 'un forziere'}: ${out.join(', ')}!`, 'loot');
  emit({ type: 'chest', at, rich: !!it.rich });
  return null;
}
function stepPlayer(p, dx, dy) {
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || (!dx && !dy)) return 'wall';
  if (!canStep(p.x, p.y, dx, dy)) return 'wall';
  const nx = p.x + dx, ny = p.y + dy, ni = idx(nx, ny);
  if (G.combat && !isTurn(p)) return 'Non è il tuo turno.';
  const ch = chestAt(nx, ny);
  if (ch) return openChest(p, ch);
  if (G.map[ni] === '+') {
    if (G.locked.has(ni)) {
      if (G.combat) { if (!p.turn.action) return 'Ti serve l\'azione per forzare la serratura.'; p.turn.action = false; }
      if (!tryUnlock(p, G.doorDC, 'la porta', { x: nx, y: ny })) return 'La porta è chiusa a chiave. Riprova, oppure cerca la chiave nei forzieri.';
      G.locked.delete(ni);
    }
    openDoor(ni, p.name);
    if (G.combat) return null; // in combattimento aprire la porta ferma il passo
  }
  if (occupied(nx, ny)) return 'busy';
  if (G.combat) {
    if (p.turn.move <= 0) return 'Movimento esaurito: attacca, usa un\'azione o termina il turno.';
    p.turn.move--;
  }
  p.x = nx; p.y = ny;
  onEnter(p);
  return null;
}
function onEnter(p) {
  for (const it of G.items.filter(it => it.x === p.x && it.y === p.y && it.kind !== 'chest')) {
    if (it.kind === 'gold') { p.gold += it.amount; log(`💰 ${p.name} raccoglie ${it.amount} mo.`, 'loot'); }
    else if (it.kind === 'potion') { p.potions++; log(`🧪 ${p.name} trova una pozione di guarigione.`, 'loot'); }
    else if (it.kind === 'key') { p.keys++; log(`🗝️ ${p.name} trova una chiave antica!`, 'loot'); }
    else if (it.kind === 'magic') {
      if (p.bag.length >= BAG_MAX && !better(p, it.key)) { log(`🎒 Lo zaino di ${p.name} è pieno: ${MAGIC[it.key].name} resta a terra.`, 'dim'); continue; }
      log(`🎒 ${p.name} raccoglie: ${giveMagic(p, it.key)}.`, 'loot');
    }
    emit({ type: 'pickup', at: { x: p.x, y: p.y }, kind: it.kind });
    G.items.splice(G.items.indexOf(it), 1);
  }
  // Percezione passiva contro trappole vicine
  const pp = 10 + mod(p.stats.wis) + (p.cls === 'ladro' ? prof(p) * 2 : 0);
  for (let yy = p.y - 1; yy <= p.y + 1; yy++) for (let xx = p.x - 1; xx <= p.x + 1; xx++) {
    if (!inb(xx, yy) || (xx === p.x && yy === p.y)) continue;
    const tr = G.traps.get(idx(xx, yy));
    if (tr && !tr.found && pp >= tr.dc) { tr.found = true; log(`🔍 ${p.name} individua e disinnesca una ${tr.name}! (Percezione passiva ${pp} vs CD ${tr.dc}, +25 PE)`, 'good'); gainXp(p, 25); }
  }
  const tr = G.traps.get(idx(p.x, p.y));
  if (tr && !tr.found) {
    tr.found = true;
    const s = playerSave(p, tr.save);
    const dm = dmgRoll(tr.dice, 6, 0, false);
    const amt = s >= tr.dc ? Math.floor(dm.total / 2) : dm.total;
    log(`⚠️ ${p.name} fa scattare una ${tr.name}! TS ${AB[tr.save]} ${s} vs CD ${tr.dc} → ${amt} danni (${dm.text})`, 'hurt');
    emit({ type: 'dmg', tid: p.id, at: { x: p.x, y: p.y }, dmg: amt, trap: true });
    damagePlayer(p, amt, false);
  }
  computeVision();
  checkAwareness();
}

function descend(p) {
  if (G.combat) return 'Non puoi scendere durante un combattimento!';
  if (G.map[idx(p.x, p.y)] !== '>') return 'Devi stare sulle scale (▼) per scendere.';
  const far = [...G.players.values()].filter(q => q !== p && !q.dead && q.connected && cheb(q, p) > 8);
  if (far.length) return `Il gruppo deve essere riunito vicino alle scale. Mancano: ${far.map(q => q.name).join(', ')}`;
  for (const q of G.players.values()) if (q.dead) { q.dead = false; q.hp = Math.max(1, Math.floor(q.maxHp / 2)); q.ds = q.df = 0; log(`🕯️ Il gruppo porta con sé il corpo di ${q.name}: un antico altare lo riporta in vita (${q.hp} PF).`, 'good'); }
  startLevel(G.depth + 1);
  return null;
}
function rest(p) {
  if (G.combat) return 'Non puoi riposare durante un combattimento!';
  if (G.rested) return 'Avete già riposato su questo piano: dovete scendere più in basso.';
  if (G.monsters.some(m => m.hp > 0 && m.awake)) return 'Ci sono nemici in allerta!';
  G.rested = true;
  for (const q of G.players.values()) if (!q.dead) { q.hp = q.maxHp; q.slots = q.maxSlots; q.uses = { recupero: 1, impeto: 1 }; q.ds = q.df = 0; q.stable = false; }
  log(`🔥 ${p.name} accende un fuoco: il gruppo fa un riposo lungo. PF, slot e capacità ripristinati (una volta per piano).`, 'good');
  return null;
}
function removePlayer(p) {
  G.players.delete(p.id);
  byToken.delete(p.token);
  log(`🚪 ${p.name} lascia il gruppo.`, 'dim');
  if (G.combat) {
    const cur = isTurn(p);
    removeFromOrder(p.id);
    if (cur) nextTurn(); else checkCombatEnd();
  }
  computeVision();
}

// ====================== SERIALIZZAZIONE ======================
function actionInfo(p, id) {
  const A = ACTIONS[id];
  let det = '';
  switch (A.kind) {
    case 'weapon': { const am = abil(p, A.ability) + wpnPlus(p); det = `${fmt(prof(p) + am)} per colpire · ${A.dice[0]}d${A.dice[1]}${fmt(am)}${A.ranged ? ' · gittata ' + A.range : ''}`; break; }
    case 'spellAttack': det = `${fmt(prof(p) + spellMod(p) + focusPlus(p))} per colpire · ${cantripN(p, A.dice[0])}d${A.dice[1]} · gittata ${A.range}`; break;
    case 'save': det = `TS ${AB[A.save]} CD ${spellDC(p)} · ${cantripN(p, A.dice[0])}d${A.dice[1]} · gittata ${A.range}`; break;
    case 'aoeSave': det = `TS ${AB[A.save]} CD ${spellDC(p)} · 2d8 ai nemici adiacenti`; break;
    case 'missiles': det = `3 × (1d4+1), colpisce sempre · gittata ${A.range}`; break;
    case 'heal': det = `${A.dice[0]}d${A.dice[1]}${fmt(spellMod(p))} PF · ${A.range === 1 ? 'contatto' : 'gittata ' + A.range}`; break;
    case 'selfHeal': det = `1d10${fmt(p.level)} PF · ${p.uses.recupero ? 'disponibile' : 'usato'}`; break;
    case 'surge': det = p.uses.impeto ? 'disponibile' : 'usato'; break;
    case 'dash': det = `+${p.speed} caselle`; break;
    case 'potion': det = `2d4+2 PF · ${p.potions} rimaste`; break;
    case 'potion2': det = `4d4+4 PF · ${p.cons.pozione_sup} rimaste`; break;
    case 'fireball': det = `8d6 in raggio 2 · TS DES CD 15 · ${p.cons.pergamena} rimaste`; break;
  }
  if (p.cls === 'ladro' && A.finesse) det += ` · furtivo +${Math.ceil(p.level / 2)}d6`;
  if (p.cls === 'guerriero' && A.kind === 'weapon' && attacksPer(p) > 1) det += ' · 2 attacchi';
  let avail = true;
  if (A.slot && p.slots <= 0) avail = false;
  if (A.use && p.uses[A.use] <= 0) avail = false;
  if (A.kind === 'potion' && p.potions <= 0) avail = false;
  if (A.cons && p.cons[A.cons] <= 0) avail = false;
  return { id, name: A.name, cost: A.cost, target: A.target, range: A.range || 0, kind: A.kind, slot: !!A.slot, det, desc: A.desc, avail };
}
function pubPlayer(p) {
  const c = CLASSES[p.cls];
  return {
    id: p.id, name: p.name, cls: p.cls, className: c.name, icon: c.icon, color: p.color, x: p.x, y: p.y,
    hp: p.hp, maxHp: p.maxHp, ac: p.ac, level: p.level, xp: p.xp, nextXp: XP_LEVELS[p.level] || null, prof: prof(p),
    stats: p.stats, gold: p.gold, potions: p.potions, slots: p.slots, maxSlots: p.maxSlots, uses: p.uses,
    dead: p.dead, stable: p.stable, ds: p.ds, df: p.df, connected: p.connected, speed: p.speed, turn: p.turn,
    actions: c.actions.concat(Object.keys(CONS).filter(k => p.cons[k] > 0)).map(id => actionInfo(p, id)),
    equip: Object.entries(p.equip).map(([slot, k]) => ({ slot, slotName: SLOT_NAMES[slot], name: MAGIC[k].name, icon: MAGIC[k].icon, desc: MAGIC[k].desc })),
    bag: p.bag.map(k => ({ name: MAGIC[k].name, icon: MAGIC[k].icon, desc: MAGIC[k].desc, slotName: SLOT_NAMES[MAGIC[k].slot], usable: canUse(p, k), better: better(p, k), worn: p.equip[MAGIC[k].slot] ? MAGIC[p.equip[MAGIC[k].slot]].name : null })), bagMax: BAG_MAX,
    keys: p.keys, cons: p.cons,
  };
}
function publicState() {
  let map = '', vis = '';
  for (let i = 0; i < W * H; i++) {
    if (G.explored[i]) { const tr = G.traps.get(i); map += (tr && tr.found) ? '^' : G.map[i]; } else map += ' ';
    vis += G.visible[i] ? '1' : '0';
  }
  const c = G.combat;
  return {
    W, H, depth: G.depth, map, vis, rested: G.rested, gameOver: G.gameOver,
    players: [...G.players.values()].map(pubPlayer),
    monsters: G.monsters.filter(m => m.hp > 0 && G.visible[idx(m.x, m.y)]).map(m => ({ id: m.id, name: m.name, icon: m.icon, x: m.x, y: m.y, hp: m.hp, maxHp: m.maxHp, ac: m.ac, awake: m.awake, boss: !!m.def.boss, mimic: !!m.def.mimic })),
    items: G.items.filter(it => it.kind === 'chest' ? G.explored[idx(it.x, it.y)] : G.visible[idx(it.x, it.y)]).map(it => ({ x: it.x, y: it.y, kind: it.kind, open: !!it.open, rich: !!it.rich, icon: it.kind === 'magic' ? MAGIC[it.key].icon : undefined })),
    events: G.events.slice(-40), evId: G.evId,
    combat: c ? {
      round: c.round, cur: c.order[c.idx] ? { t: c.order[c.idx].t, id: c.order[c.idx].id } : null,
      order: c.order.map(e => ({ t: e.t, id: e.id, name: e.name, icon: e.icon, init: e.init })),
      timeLeft: Math.max(0, TURN_LIMIT - (Date.now() - c.turnStart)),
    } : null,
    log: G.log.slice(-80),
  };
}

// ====================== RETE ======================
const clients = new Set();
let bPending = false;
function broadcast() {
  if (bPending) return;
  bPending = true;
  setImmediate(() => {
    bPending = false;
    const s = JSON.stringify(publicState());
    for (const cl of clients) {
      const p = byToken.get(cl.token);
      cl.res.write(`data: {"you":${JSON.stringify(p ? p.id : null)},"s":${s}}\n\n`);
    }
  });
}
function json(res, obj, code = 200) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', ch => { b += ch; if (b.length > 1e4) { reject(new Error('big')); req.destroy(); } });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if ((a.family === 'IPv4' || a.family === 4) && !a.internal) out.push(a.address);
  return out;
}

function handleSSE(req, res, u) {
  const token = u.searchParams.get('token');
  const p = byToken.get(token);
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  if (!p) { res.write('data: {"unknown":true}\n\n'); return res.end(); }
  res.write('retry: 2000\n\n');
  const cl = { res, token };
  clients.add(cl);
  p.conns++;
  if (!p.connected) { p.connected = true; log(`🔌 ${p.name} è in gioco.`, 'dim'); }
  broadcast();
  req.on('close', () => {
    clients.delete(cl);
    p.conns = Math.max(0, p.conns - 1);
    if (p.conns === 0 && p.connected) {
      p.connected = false;
      if (G.players.has(p.id)) log(`📴 ${p.name} si è disconnesso.`, 'dim');
      if (isTurn(p)) scheduleNext(1500);
      broadcast();
    }
  });
}

function handleJoin(body, res) {
  if (body.token) {
    if (byToken.has(body.token)) return json(res, { ok: true, token: body.token });
    if (!body.name) return json(res, { error: 'unknown' });
  }
  const name = String(body.name || '').replace(/[<>]/g, '').trim().slice(0, 16);
  const cls = String(body.cls || '');
  if (!name) return json(res, { error: 'Scegli un nome per il tuo eroe.' });
  if (!CLASSES[cls]) return json(res, { error: 'Classe non valida.' });
  if (G.players.size >= MAX_PLAYERS) return json(res, { error: `Il gruppo è al completo (${MAX_PLAYERS} giocatori).` });
  const p = makePlayer(name, cls);
  const anchor = [...G.players.values()].find(q => !q.dead && q.x >= 0) || { x: G.start.cx, y: G.start.cy };
  G.players.set(p.id, p);
  byToken.set(p.token, p);
  const pos = freeNear(anchor.x, anchor.y);
  p.x = pos.x; p.y = pos.y;
  log(`🛡️ ${name} il ${CLASSES[cls].name} si unisce al gruppo!`, 'good');
  computeVision();
  if (G.combat) addToCombat(initEntry('p', p));
  else checkAwareness();
  broadcast();
  return json(res, { ok: true, token: p.token });
}

function handleAction(body, res) {
  const p = byToken.get(body.token);
  if (!p) return json(res, { error: 'unknown' });
  let err = null;
  switch (body.type) {
    case 'move': {
      const dx = Math.sign(body.dx | 0), dy = Math.sign(body.dy | 0);
      if ((!dx && !dy) || G.gameOver) break;
      if (p.dead || p.hp <= 0) { err = 'Non puoi muoverti.'; break; }
      const m = monsterAt(p.x + dx, p.y + dy);
      if (m && G.visible[idx(m.x, m.y)]) { // muoversi contro un mostro = attacco in mischia
        const melee = CLASSES[p.cls].actions.find(a => ACTIONS[a].kind === 'weapon' && ACTIONS[a].range === 1);
        if (melee && canStep(p.x, p.y, dx, dy)) { err = doAct(p, melee, m.id); break; }
      }
      if (!G.combat) { const now = Date.now(); if (now - p.lastMove < 70) break; p.lastMove = now; }
      err = stepPlayer(p, dx, dy);
      if (err === 'wall' || err === 'busy') err = null;
      break;
    }
    case 'moveTo': {
      const tx = body.x | 0, ty = body.y | 0;
      if (p.dead || p.hp <= 0) { err = 'Non puoi muoverti.'; break; }
      if (G.combat && !isTurn(p)) { err = 'Non è il tuo turno.'; break; }
      if (!walk(tx, ty) || !G.explored[idx(tx, ty)] || (tx === p.x && ty === p.y)) break;
      if (chestAt(tx, ty) || G.map[idx(tx, ty)] === '+') {
        const adj = (x, y) => Math.abs(x - tx) + Math.abs(y - ty) === 1;
        const pth = adj(p.x, p.y) ? [] : bfsPath(p.x, p.y, adj, (x, y) => occupied(x, y) || !G.explored[idx(x, y)]);
        if (!pth) { err = 'Non c\'è un percorso libero.'; break; }
        if (G.combat && pth.length > p.turn.move) { err = `Troppo lontano: servono ${pth.length} caselle, te ne restano ${p.turn.move}.`; break; }
        const wasC = !!G.combat;
        let stop = false;
        for (const st of pth) { if (stepPlayer(p, st.x - p.x, st.y - p.y) || (!wasC && G.combat)) { stop = true; break; } }
        if (!stop && adj(p.x, p.y)) { err = stepPlayer(p, tx - p.x, ty - p.y); if (err === 'wall' || err === 'busy') err = null; }
        break;
      }
      const path = bfsPath(p.x, p.y, (x, y) => x === tx && y === ty, (x, y) => occupied(x, y) || !G.explored[idx(x, y)] || (G.map[idx(x, y)] === '+' && G.locked.has(idx(x, y))));
      if (!path) { err = 'Non c\'è un percorso libero.'; break; }
      if (G.combat && path.length > p.turn.move) { err = `Troppo lontano: servono ${path.length} caselle, te ne restano ${p.turn.move}.`; break; }
      const wasCombat = !!G.combat;
      for (const st of path) {
        const e = stepPlayer(p, st.x - p.x, st.y - p.y);
        if (e) break;
        if (!wasCombat && G.combat) break;
      }
      break;
    }
    case 'act': err = doAct(p, String(body.action), body.target ? String(body.target) : null); break;
    case 'endTurn': if (!isTurn(p)) err = 'Non è il tuo turno.'; else nextTurn(); break;
    case 'descend': err = descend(p); break;
    case 'rest': err = rest(p); break;
    case 'inv': err = invAction(p, body); break;
    case 'chat': { const t = String(body.text || '').trim().slice(0, 200); if (t) log(`💬 ${p.name}: ${t}`, 'chat'); break; }
    case 'leave': removePlayer(p); break;
    default: err = 'Comando sconosciuto.';
  }
  broadcast();
  json(res, err ? { error: err } : { ok: true });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && u.pathname === '/events') return handleSSE(req, res, u);
  if (req.method === 'GET' && u.pathname === '/info') {
    const classes = {};
    for (const [k, c] of Object.entries(CLASSES)) classes[k] = { name: c.name, icon: c.icon, desc: c.desc, ac: c.ac, armor: c.armor, hp: c.hitDie + mod(c.stats.con), stats: c.stats };
    return json(res, { classes, players: [...G.players.values()].map(p => ({ name: p.name, cls: CLASSES[p.cls].name, level: p.level })), depth: G.depth, addresses: lanAddresses().map(a => `http://${a}:${PORT}`) });
  }
  if (req.method === 'POST') {
    return readBody(req).then(body => {
      if (u.pathname === '/join') return handleJoin(body, res);
      if (u.pathname === '/action') return handleAction(body, res);
      json(res, { error: 'not found' }, 404);
    }).catch(() => json(res, { error: 'Richiesta non valida' }, 400));
  }
  const rel = u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname).replace(/^\/+/, '');
  const fp = path.join(PUBLIC, path.normalize(rel));
  if (!fp.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(fp, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Non trovato'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

// Timer del turno, rianimazione fuori dal combattimento e keep-alive
setInterval(() => {
  const c = G.combat;
  if (c) {
    const e = c.order[c.idx];
    if (e && e.t === 'p' && Date.now() - c.turnStart > TURN_LIMIT) {
      const p = G.players.get(e.id);
      if (p) log(`⏰ Tempo scaduto per ${p.name}.`, 'dim');
      nextTurn();
    }
  } else if (!G.gameOver) {
    let ch = false;
    for (const p of G.players.values()) if (!p.dead && p.hp <= 0) { p.hp = 1; p.ds = p.df = 0; p.stable = false; log(`${p.name} riprende conoscenza (1 PF).`, 'dim'); ch = true; }
    if (ch) broadcast();
  }
}, 1000);
setInterval(() => { for (const cl of clients) cl.res.write(': ping\n\n'); }, 20000);
process.on('uncaughtException', e => console.error('Errore:', e));

startLevel(1);
server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  ⚔️  LE CRIPTE DI VALNERA — server avviato\n');
  console.log(`  Su questo computer:      http://localhost:${PORT}`);
  const addrs = lanAddresses();
  if (addrs.length) {
    console.log('  Dagli altri dispositivi sulla stessa Wi-Fi apri:');
    for (const a of addrs) console.log(`      http://${a}:${PORT}`);
  }
  console.log('\n  (Ctrl+C per chiudere il server)\n');
});
