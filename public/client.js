'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (n >= 0 ? '+' : '') + n;
const mod = s => Math.floor((s - 10) / 2);
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Segoe UI Symbol",sans-serif';

let token = localStorage.getItem('cripte_token');
let S = null, me = null, selected = null, es = null, info = null, chosen = 'guerriero';
let wasMyTurn = false, wasCombat = false, lastLogId = 0, receivedAt = 0, reach = null, hoverTile = null, lastEvt = null;
const fx2d = [];
const cv = $('#cv'), ctx = cv.getContext('2d');
let T = 34, ox = 0, oy = 0, camX = null, camY = null;

// ---------------- utilità rete/UI ----------------
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.remove('show'), 2600);
}
function banner(msg) {
  const b = $('#banner');
  b.textContent = msg;
  b.classList.add('show');
  clearTimeout(banner.h);
  banner.h = setTimeout(() => b.classList.remove('show'), 1500);
}
async function post(url, data) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    return await r.json();
  } catch (e) { return { error: 'Connessione al server persa.' }; }
}
async function act(data) {
  const j = await post('/action', { token, ...data });
  if (j.error) { if (j.error === 'unknown') resetToJoin(); else toast(j.error); }
  return j;
}

// ---------------- ingresso ----------------
async function boot() {
  try { info = await (await fetch('/info')).json(); } catch (e) { info = { classes: {} }; }
  renderClasses();
  $('#name').value = localStorage.getItem('cripte_name') || '';
  if (token) {
    const j = await post('/join', { token });
    if (j.ok) return startGame();
    token = null;
    localStorage.removeItem('cripte_token');
  }
  showJoin();
}
function showJoin() {
  $('#join').classList.remove('hidden');
  $('#game').classList.add('hidden');
  const inf = $('#joinInfo');
  const parts = [];
  if (info && info.players && info.players.length) parts.push('Nel dungeon: ' + info.players.map(p => `${esc(p.name)} (${esc(p.cls)} liv. ${p.level})`).join(', '));
  if (info && info.addresses && info.addresses.length) parts.push('Indirizzo per gli amici: ' + info.addresses.map(esc).join(' · '));
  inf.innerHTML = parts.join('<br>');
}
function renderClasses() {
  const box = $('#classes');
  const N = { str: 'FOR', dex: 'DES', con: 'COS', int: 'INT', wis: 'SAG', cha: 'CAR' };
  box.innerHTML = Object.entries(info.classes || {}).map(([k, c]) => `
    <button class="cls ${k === chosen ? 'sel' : ''}" data-k="${k}">
      <div class="ci">${c.icon}</div><b>${esc(c.name)}</b>
      <div class="cs">PF ${c.hp} · CA ${c.ac} (${esc(c.armor)})</div>
      <div class="cs">${Object.entries(c.stats).map(([s, v]) => `${N[s]} ${v}`).join(' · ')}</div>
      <p>${esc(c.desc)}</p>
    </button>`).join('');
}
$('#classes').addEventListener('click', e => {
  const b = e.target.closest('.cls');
  if (!b) return;
  chosen = b.dataset.k;
  renderClasses();
});
$('#joinBtn').addEventListener('click', async () => {
  const name = $('#name').value.trim();
  if (!name) { $('#joinErr').textContent = 'Scegli un nome per il tuo eroe.'; return; }
  const j = await post('/join', { name, cls: chosen });
  if (j.error) { $('#joinErr').textContent = j.error; return; }
  token = j.token;
  localStorage.setItem('cripte_token', token);
  localStorage.setItem('cripte_name', name);
  startGame();
});
$('#name').addEventListener('keydown', e => { if (e.key === 'Enter') $('#joinBtn').click(); });

function startGame() {
  $('#join').classList.add('hidden');
  $('#game').classList.remove('hidden');
  connect();
  resize();
}
function resetToJoin() {
  token = null;
  localStorage.removeItem('cripte_token');
  if (es) { es.close(); es = null; }
  S = me = null;
  fetch('/info').then(r => r.json()).then(i => { info = i; showJoin(); }).catch(showJoin);
}
function connect() {
  if (es) es.close();
  es = new EventSource('/events?token=' + encodeURIComponent(token));
  es.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.unknown) { resetToJoin(); return; }
    S = m.s;
    S.you = m.you;
    receivedAt = Date.now();
    $('#conn').textContent = '';
    onState();
  };
  es.onerror = () => { $('#conn').textContent = '⚠ Riconnessione…'; };
}

// ---------------- stato ----------------
const isMyTurn = () => !!(S && me && S.combat && S.combat.cur && S.combat.cur.t === 'p' && S.combat.cur.id === me.id);
const canAct = () => !!(me && !me.dead && me.hp > 0 && !S.gameOver && (!S.combat || isMyTurn()));
const tileAt = (x, y) => (x < 0 || y < 0 || x >= S.W || y >= S.H) ? ' ' : S.map[y * S.W + x];
const passable = (x, y) => { const c = tileAt(x, y); return c !== ' ' && c !== '#'; };

function onState() {
  me = S.players.find(p => p.id === S.you) || null;
  if (!me) { resetToJoin(); return; }
  const my = isMyTurn();
  if (S.combat && !wasCombat) banner('⚔️ Combattimento!');
  if (!S.combat && wasCombat && !S.gameOver) banner('🏆 Vittoria!');
  if (my && !wasMyTurn) { sfx('ding'); setTimeout(() => banner('🎲 È il tuo turno!'), wasCombat ? 0 : 900); if (navigator.vibrate) navigator.vibrate(120); }
  if (!canAct()) selected = null;
  wasMyTurn = my;
  wasCombat = !!S.combat;
  reach = computeReach();
  $('#depth').textContent = `🏰 Piano ${S.depth}`;
  renderSheet(); renderBag(); renderTurn(); renderActions(); renderCmds(); renderOrder(); renderParty(); renderLog();
  if (window.V3) V3.update();
  if (lastEvt === null || S.evId < lastEvt) lastEvt = S.evId;
  else { for (const e of S.events) if (e.i > lastEvt) playEvent(e); lastEvt = S.evId; }
}

function computeReach() {
  if (!isMyTurn() || me.hp <= 0 || me.turn.move <= 0) return null;
  const blocked = (x, y) => S.monsters.some(m => m.x === x && m.y === y) || S.players.some(p => !p.dead && p.id !== me.id && p.x === x && p.y === y) || S.items.some(it => it.kind === 'chest' && it.x === x && it.y === y);
  const door = (x, y) => { const c = tileAt(x, y); return c === '+' || c === "'"; };
  const dist = new Map([[me.y * S.W + me.x, 0]]);
  const q = [[me.x, me.y]];
  while (q.length) {
    const [x, y] = q.shift();
    const dd = dist.get(y * S.W + x);
    if (dd >= me.turn.move) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy, k = ny * S.W + nx;
      if (!passable(nx, ny) || dist.has(k) || blocked(nx, ny)) continue;
      if (dx && dy && (!passable(x + dx, y) || !passable(x, y + dy) || door(x, y) || door(nx, ny))) continue;
      dist.set(k, dd + 1);
      q.push([nx, ny]);
    }
  }
  return dist;
}

// ---------------- pannelli ----------------
function hpClass(p) { const r = p.hp / p.maxHp; return r > 0.5 ? '' : r > 0.25 ? 'mid' : 'low'; }
function renderSheet() {
  const p = me;
  const N = { str: 'FOR', dex: 'DES', con: 'COS', int: 'INT', wis: 'SAG', cha: 'CAR' };
  const xpPrev = [0, 0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000][p.level];
  const xpPct = p.nextXp ? Math.min(100, (p.xp - xpPrev) / (p.nextXp - xpPrev) * 100) : 100;
  let status = '';
  if (p.dead) status = '<div class="deathsaves">⚰️ Sei morto. Il gruppo ti riporterà in vita scendendo le scale.</div>';
  else if (p.hp <= 0) status = `<div class="deathsaves">💫 Privo di sensi${p.stable ? ' (stabile)' : ''} — TS contro morte: ✔ ${p.ds}/3 · ✖ ${p.df}/3</div>`;
  $('#sheet').innerHTML = `
    <div class="who"><span class="icon" style="background:${p.color}33;border:2px solid ${p.color}">${p.icon}</span>
      <div><b>${esc(p.name)}</b><br><small>${esc(p.className)} di livello ${p.level} · Competenza ${fmt(p.prof)}</small></div></div>
    <div class="bar hp ${hpClass(p)}"><div style="width:${Math.max(0, p.hp / p.maxHp * 100)}%"></div><span>PF ${p.hp} / ${p.maxHp}</span></div>
    <div class="bar xp"><div style="width:${xpPct}%"></div><span>PE ${p.xp}${p.nextXp ? ' / ' + p.nextXp : ' (max)'}</span></div>
    <div class="row"><span>🛡️ CA <b>${p.ac}</b></span><span>👣 ${p.speed} caselle</span><span>💰 ${p.gold} mo</span><span>🧪 ${p.potions}</span>${p.keys ? `<span>🗝️ ${p.keys}</span>` : ''}${p.maxSlots ? `<span>🔮 Slot ${p.slots}/${p.maxSlots}</span>` : ''}</div>
    <div class="equip">${(p.equip || []).map(e => `<span title="${esc(e.desc)}">${e.icon} ${esc(e.name)}</span>`).join('')}<button class="bagBtn" onclick="openBag()" title="Zaino (tasto I)">🎒 Zaino${p.bag && p.bag.length ? ` <b>${p.bag.length}</b>` : ''}${p.bag && p.bag.some(b => b.better) ? ' <i>!</i>' : ''}</button></div>
    <div class="stats">${Object.entries(p.stats).map(([k, v]) => `<div>${N[k]}<b>${v}</b>${fmt(mod(v))}</div>`).join('')}</div>
    ${status}`;
}
// ---------------- zaino ----------------
let bagOpen = false, giveTo = null;
const SLOTS = [['arma', '🗡️', 'Arma'], ['focus', '🪄', 'Focus'], ['armatura', '🛡️', 'Armatura'], ['anello', '💍', 'Anello'], ['amuleto', '📿', 'Amuleto'], ['mantello', '🧥', 'Mantello'], ['stivali', '👢', 'Stivali']];
$('#bagHud').addEventListener('click', () => bagOpen ? closeBag() : openBag());
function openBag() { if (!me) return; bagOpen = true; $('#bagwrap').classList.remove('hidden'); renderBag(); }
function closeBag() { bagOpen = false; $('#bagwrap').classList.add('hidden'); }
$('#bagwrap').addEventListener('click', e => { if (e.target.id === 'bagwrap') closeBag(); });
function inv(op, extra) { act({ type: 'inv', op, ...extra }); }
function giveBtn(what, i) {
  return giveTo ? `<button class="sm" onclick="inv('give',{what:'${what}',i:${i | 0},to:'${giveTo}'})">🤝 Dai</button>` : '';
}
function renderBag() {
  if (me) $('#bagHud').classList.toggle('alert', !!(me.bag && me.bag.some(b => b.better)));
  if (!bagOpen || !me) return;
  const p = me, inC = !!(S && S.combat);
  const mates = S.players.filter(q => q.id !== p.id && !q.dead);
  if (giveTo && !mates.some(q => q.id === giveTo)) giveTo = null;
  if (!giveTo && mates.length) giveTo = mates.slice().sort((a, b) => cheb(p, a) - cheb(p, b))[0].id;
  const tgt = mates.find(q => q.id === giveTo);
  const far = tgt && cheb(p, tgt) > (inC ? 1 : 4);
  const worn = {}; (p.equip || []).forEach(e => worn[e.slot] = e);
  const slots = SLOTS.map(([k, ic, nm]) => {
    const e = worn[k];
    return `<div class="slot ${e ? 'full' : ''}" title="${e ? esc(e.desc) : ''}"><span class="si">${e ? e.icon : `<span class="ghost">${ic}</span>`}</span>
      <div><small>${nm}</small><br>${e ? `<b>${esc(e.name)}</b>` : '<i>vuoto</i>'}</div>${e ? `<button class="sm" onclick="inv('unequip',{slot:'${k}'})">Togli</button>` : ''}</div>`;
  }).join('');
  const items = (p.bag || []).map((b, i) => `<div class="item ${b.usable ? '' : 'nouse'}">
      <span class="si">${b.icon}</span>
      <div class="txt"><b>${esc(b.name)}</b> <small>· ${b.slotName}</small>${b.better ? ' <em class="up">▲ migliore</em>' : ''}${!b.usable ? ' <em class="no">non per la tua classe</em>' : ''}<br><small>${esc(b.desc)}${b.worn && b.usable ? ` — ora indossi: ${esc(b.worn)}` : ''}</small></div>
      <div class="btns">${b.usable ? `<button class="sm gold" onclick="inv('equip',{i:${i}})">Indossa</button>` : ''}${giveBtn('bag', i)}<button class="sm dim" onclick="inv('drop',{i:${i}})" title="Lascia a terra">⬇</button></div></div>`).join('')
    || '<div class="empty">Lo zaino è vuoto. Apri i forzieri 📦 per trovare tesori!</div>';
  const pa = id => (p.actions || []).find(a => a.id === id);
  const supply = (icon, name, n, what, actId, desc) => n > 0 ? `<div class="item"><span class="si">${icon}</span>
      <div class="txt"><b>${name}</b> <small>× ${n}</small><br><small>${desc}</small></div>
      <div class="btns">${actId && pa(actId) ? `<button class="sm gold" onclick="useAction('${actId}');${actId === 'pergamena' ? 'closeBag();' : ''}">Usa</button>` : ''}${giveBtn(what, 0)}</div></div>` : '';
  const sup = supply('🧪', 'Pozione di guarigione', p.potions, 'potion', 'pozione', 'Recuperi 2d4+2 PF')
    + supply('⚗️', 'Pozione superiore', p.cons && p.cons.pozione_sup, 'pozione_sup', 'pozione_sup', 'Recuperi 4d4+4 PF')
    + supply('📜', 'Pergamena di Palla di fuoco', p.cons && p.cons.pergamena, 'pergamena', 'pergamena', '8d6 fuoco in raggio 2 (colpisce anche gli alleati!)')
    + supply('🗝️', 'Chiave antica', p.keys, 'key', null, 'Apre una porta chiusa a chiave');
  $('#bag').innerHTML = `
    <div class="bhead"><b>🎒 Zaino di ${esc(p.name)}</b><span>💰 ${p.gold} mo</span><button class="sm" onclick="closeBag()">✕</button></div>
    ${inC ? '<div class="note">⚔️ In combattimento indossare, togliere o passare un oggetto costa l\'<b>azione bonus</b> (l\'armatura non si cambia).</div>' : ''}
    <h4>Indossati</h4><div class="slots">${slots}</div>
    <h4>Nello zaino <small>${(p.bag || []).length}/${p.bagMax || 12}</small></h4><div class="items">${items}</div>
    ${sup ? `<h4>Scorte</h4><div class="items">${sup}</div>` : ''}
    ${mates.length ? `<div class="giveto">🤝 Passa gli oggetti a: ${mates.map(q => `<button class="sm ${q.id === giveTo ? 'on' : ''}" onclick="giveTo='${q.id}';renderBag()">${q.icon} ${esc(q.name)}</button>`).join('')}
      ${p.gold > 0 && tgt ? `<button class="sm" onclick="inv('give',{what:'gold',n:${Math.min(p.gold, 50)},to:'${giveTo}'})">💰 Dai ${Math.min(p.gold, 50)} mo</button>` : ''}
      ${far ? `<div class="note">${esc(tgt.name)} è lontano: ${inC ? 'devi essergli accanto' : 'avvicinati entro 4 caselle'}.</div>` : ''}</div>` : ''}
    <div class="note dim">Tasto <b>I</b> per aprire/chiudere. Gli oggetti migliori si indossano da soli quando li trovi.</div>`;
}
function turnLeft() { return S.combat ? Math.max(0, Math.ceil((S.combat.timeLeft - (Date.now() - receivedAt)) / 1000)) : 0; }
function renderTurn() {
  const box = $('#turnbox');
  box.classList.toggle('mine', isMyTurn());
  if (S.gameOver) { box.innerHTML = '💀 <b>Il gruppo è caduto…</b> si ricomincia a breve.'; return; }
  if (!S.combat) {
    box.innerHTML = `🗺️ <b>Esplorazione</b> — muovetevi liberamente.<br><small>Trovate le scale ▼ per scendere. ${S.rested ? 'Riposo già usato su questo piano.' : 'Riposo lungo disponibile.'}</small>`;
    return;
  }
  const cur = S.combat.cur;
  const who = cur ? (cur.t === 'p' ? S.players.find(p => p.id === cur.id) : S.combat.order.find(e => e.id === cur.id)) : null;
  let html = `⚔️ <b>Round ${S.combat.round}</b> — turno di <b>${who ? esc(who.name) : '…'}</b>`;
  if (cur && cur.t === 'p') html += ` <small>(⏱ ${turnLeft()}s)</small>`;
  if (isMyTurn()) {
    const t = me.turn;
    html += `<div class="res"><span>👣 Movimento ${t.move}</span><span class="${t.action ? '' : 'no'}">Azione</span><span class="${t.bonus ? '' : 'no'}">Azione bonus</span></div>`;
  }
  box.innerHTML = html;
}
setInterval(() => { if (S && S.combat) renderTurn(); }, 1000);

const COST = { action: 'Azione', bonus: 'Bonus', free: 'Gratis' };
function actionUsable(a) {
  if (!canAct() || !a.avail) return false;
  if (S.combat) {
    if (a.cost === 'action' && !me.turn.action) return false;
    if (a.cost === 'bonus' && !me.turn.bonus) return false;
  } else if (a.kind === 'dash' || a.kind === 'surge') return false;
  return true;
}
function renderActions() {
  $('#actions').innerHTML = me.actions.map((a, i) => `
    <button class="act ${a.cost} ${selected === a.id ? 'sel' : ''}" data-id="${a.id}" ${actionUsable(a) ? '' : 'disabled'} title="${esc(a.desc)}">
      <span class="k">${i + 1}</span><b>${esc(a.name)}</b><small>${esc(a.det || a.desc)}</small><em>${COST[a.cost]}${a.slot ? ' · slot' : ''}</em>
    </button>`).join('');
}
$('#actions').addEventListener('click', e => { const b = e.target.closest('.act'); if (b && !b.disabled) useAction(b.dataset.id); });
function useAction(id) {
  const a = me.actions.find(x => x.id === id);
  if (!a || !actionUsable(a)) return;
  if (a.target === 'self') { selected = null; act({ type: 'act', action: id }); renderActions(); return; }
  selected = selected === id ? null : id;
  if (selected) toast(a.target === 'ally' ? `${a.name}: scegli un alleato (anche te stesso)` : `${a.name}: scegli un nemico`);
  renderActions();
}
function renderCmds() {
  $('#endTurn').disabled = !isMyTurn();
  $('#descend').disabled = !(tileAt(me.x, me.y) === '>' && !S.combat && !me.dead);
  $('#rest').disabled = !!S.combat || S.rested || me.dead || S.gameOver;
}
function renderOrder() {
  const box = $('#order');
  if (!S.combat) { box.innerHTML = ''; return; }
  const cur = S.combat.cur;
  box.innerHTML = `<div class="h">Ordine di iniziativa</div><div class="chips">${S.combat.order.map(e =>
    `<span class="chip ${e.t} ${cur && cur.id === e.id ? 'cur' : ''}">${e.icon} ${esc(e.name)} <small>${e.init}</small></span>`).join('')}</div>`;
}
function renderParty() {
  const others = S.players.filter(p => p.id !== me.id);
  if (!others.length) { $('#party').innerHTML = '<div class="h">Gruppo</div><small>Sei da solo. Gli amici sulla stessa Wi-Fi possono unirsi in qualsiasi momento.</small>'; return; }
  $('#party').innerHTML = '<div class="h">Gruppo</div>' + others.map(p => `
    <div class="mate ${p.connected ? '' : 'off'}"><span style="color:${p.color}">${p.icon}</span>
      <span>${esc(p.name)} <small>liv. ${p.level}${p.dead ? ' ⚰️' : p.hp <= 0 ? ' 💫' : ''}${p.connected ? '' : ' 📴'}</small></span>
      <div class="bar hp ${hpClass(p)}"><div style="width:${Math.max(0, p.hp / p.maxHp * 100)}%"></div><span>${p.hp}/${p.maxHp}</span></div></div>`).join('');
}
function renderLog() {
  const last = S.log.length ? S.log[S.log.length - 1].i : 0;
  if (last === lastLogId) return;
  lastLogId = last;
  const box = $('#log');
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.innerHTML = S.log.map(l => `<div class="${l.c}">${esc(l.t)}</div>`).join('');
  if (atBottom || true) box.scrollTop = box.scrollHeight;
}

// ---------------- disegno ----------------
function resize() {
  const r = cv.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(r.width * dpr);
  cv.height = Math.round(r.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  T = window.V3 && V3.active ? 11 : r.width < 520 ? 28 : r.width < 900 ? 32 : 38;
}
window.addEventListener('resize', resize);

function circle(cx, cy, r) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); }
function drawUnit(x, y, icon, ratio, o) {
  const px = ox + x * T, py = oy + y * T, cx = px + T / 2, cy = py + T / 2;
  if (o.glow) { ctx.fillStyle = o.glow; circle(cx, cy, T * 0.5); ctx.fill(); }
  if (o.color) {
    ctx.fillStyle = o.color + '44'; circle(cx, cy, T * 0.44); ctx.fill();
    ctx.strokeStyle = o.color; ctx.lineWidth = o.mine ? 3 : 2; ctx.stroke();
  }
  if (o.ring) { ctx.strokeStyle = o.ring; ctx.lineWidth = 3; circle(cx, cy, T * 0.52); ctx.stroke(); }
  ctx.globalAlpha = o.alpha || 1;
  ctx.font = `${Math.floor(T * (o.big ? 0.82 : 0.6))}px ${EMOJI_FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(icon, cx, cy + 1);
  ctx.globalAlpha = 1;
  if (ratio !== null && (ratio < 1 || o.bar)) {
    const bw = T - 6;
    ctx.fillStyle = '#000b'; ctx.fillRect(px + 3, py + 1, bw, 4);
    ctx.fillStyle = ratio > 0.5 ? '#4cc46a' : ratio > 0.25 ? '#e0c048' : '#e0544a';
    ctx.fillRect(px + 3, py + 1, bw * Math.max(0, ratio), 4);
  }
  if (o.zzz) { ctx.font = `bold ${Math.floor(T * 0.3)}px sans-serif`; ctx.fillStyle = '#9fd3ff'; ctx.fillText('z', px + T - 5, py + 7); }
  if (o.label && T >= 20) {
    ctx.font = `600 ${Math.max(9, Math.floor(T * 0.28))}px sans-serif`;
    const w = ctx.measureText(o.label).width + 6;
    ctx.fillStyle = '#000a'; ctx.fillRect(cx - w / 2, py + T - 2, w, Math.floor(T * 0.32) + 2);
    ctx.fillStyle = o.color || '#fff'; ctx.fillText(o.label, cx, py + T - 1 + Math.floor(T * 0.17));
  }
}

function draw(now) {
  requestAnimationFrame(draw);
  const w = cv.clientWidth, h = cv.clientHeight;
  ctx.fillStyle = '#050407';
  ctx.fillRect(0, 0, w, h);
  if (!S || !me) return;
  const tx = me.x + 0.5, ty = me.y + 0.5;
  if (camX === null || Math.abs(tx - camX) > 20 || Math.abs(ty - camY) > 20) { camX = tx; camY = ty; }
  camX += (tx - camX) * 0.18; camY += (ty - camY) * 0.18;
  ox = Math.round(w / 2 - camX * T); oy = Math.round(h / 2 - camY * T);
  const x0 = Math.max(0, Math.floor(-ox / T)), x1 = Math.min(S.W - 1, Math.ceil((w - ox) / T));
  const y0 = Math.max(0, Math.floor(-oy / T)), y1 = Math.min(S.H - 1, Math.ceil((h - oy) / T));
  const pulse = 0.5 + 0.5 * Math.sin(now / 220);
  const selA = selected ? me.actions.find(a => a.id === selected) : null;

  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * S.W + x, ch = S.map[i];
    if (ch === ' ') continue;
    const vis = S.vis[i] === '1';
    const px = ox + x * T, py = oy + y * T;
    if (ch === '#') {
      ctx.fillStyle = '#3a3346'; ctx.fillRect(px, py, T, T);
      ctx.fillStyle = '#4d4460'; ctx.fillRect(px, py, T, Math.ceil(T * 0.22));
      ctx.strokeStyle = '#2a2433'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px, py + T * 0.6); ctx.lineTo(px + T, py + T * 0.6);
      ctx.moveTo(px + T * ((x + y) % 2 ? 0.3 : 0.7), py + T * 0.22); ctx.lineTo(px + T * ((x + y) % 2 ? 0.3 : 0.7), py + T * 0.6); ctx.stroke();
    } else {
      ctx.fillStyle = ((x * 7 + y * 13) % 5 === 0) ? '#2f2923' : '#29231e';
      ctx.fillRect(px, py, T, T);
      ctx.strokeStyle = '#0000003a'; ctx.lineWidth = 1; ctx.strokeRect(px + 0.5, py + 0.5, T - 1, T - 1);
      if (ch === '>') {
        for (let k = 0; k < 4; k++) { ctx.fillStyle = `hsl(35,30%,${45 - k * 9}%)`; ctx.fillRect(px + 4 + k * 2, py + 5 + k * (T - 10) / 4, T - 8 - k * 4, (T - 10) / 4 - 1); }
        ctx.fillStyle = '#f2c66d'; ctx.font = `bold ${Math.floor(T * 0.4)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('▼', px + T / 2, py + T / 2);
      } else if (ch === '+' || ch === "'") {
        const ew = passable(x - 1, y) || passable(x + 1, y);
        ctx.fillStyle = ch === '+' ? '#7a4f26' : '#3a2612';
        if (ch === '+') { if (ew) ctx.fillRect(px + T * 0.38, py + 1, T * 0.24, T - 2); else ctx.fillRect(px + 1, py + T * 0.38, T - 2, T * 0.24); }
        else { if (ew) ctx.fillRect(px + 1, py + 1, T * 0.6, T * 0.12); else ctx.fillRect(px + 1, py + 1, T * 0.12, T * 0.6); }
      } else if (ch === '^') {
        ctx.fillStyle = '#c2453a88'; ctx.font = `bold ${Math.floor(T * 0.5)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('⌃', px + T / 2, py + T / 2 + 3);
      }
      if (vis && reach && !selA && reach.has(i) && reach.get(i) > 0) { ctx.fillStyle = 'rgba(80,150,255,.17)'; ctx.fillRect(px, py, T, T); }
      if (vis && selA && selA.range && Math.max(Math.abs(x - me.x), Math.abs(y - me.y)) <= selA.range) { ctx.fillStyle = selA.target === 'ally' ? 'rgba(80,255,140,.08)' : 'rgba(255,90,60,.09)'; ctx.fillRect(px, py, T, T); }
    }
    if (!vis) { ctx.fillStyle = 'rgba(5,4,7,.62)'; ctx.fillRect(px, py, T, T); }
  }
  if (hoverTile && passable(hoverTile.x, hoverTile.y)) {
    ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 2;
    ctx.strokeRect(ox + hoverTile.x * T + 1, oy + hoverTile.y * T + 1, T - 2, T - 2);
  }

  for (const it of S.items) {
    if (it.kind === 'chest') drawUnit(it.x, it.y, it.open ? '📭' : it.rich ? '👑' : '📦', null, { alpha: it.open ? 0.45 : 1, glow: it.rich && !it.open ? '#f2c66d33' : null });
    else drawUnit(it.x, it.y, it.icon || (it.kind === 'gold' ? '💰' : it.kind === 'key' ? '🗝️' : '🧪'), null, {});
  }
  for (const p of S.players) if (p.dead) drawUnit(p.x, p.y, '🪦', null, { alpha: 0.8 });

  const cur = S.combat && S.combat.cur;
  for (const m of S.monsters) {
    let ring = null;
    if (cur && cur.id === m.id) ring = `rgba(255,200,80,${0.5 + pulse * 0.5})`;
    else if (selA && selA.target === 'enemy') ring = cheb(me, m) <= selA.range ? `rgba(255,80,60,${0.5 + pulse * 0.5})` : null;
    drawUnit(m.x, m.y, m.icon, m.hp / m.maxHp, { ring, big: m.boss, zzz: !m.awake, glow: m.boss || m.mimic ? '#ff3a2a33' : null });
  }
  for (const p of S.players) {
    if (p.dead) continue;
    let ring = null;
    if (cur && cur.id === p.id) ring = `rgba(255,200,80,${0.5 + pulse * 0.5})`;
    else if (selA && selA.target === 'ally' && cheb(me, p) <= selA.range) ring = `rgba(80,255,140,${0.5 + pulse * 0.5})`;
    drawUnit(p.x, p.y, p.hp <= 0 ? '💫' : p.icon, p.hp / p.maxHp, { color: p.color, ring, mine: p.id === me.id, label: p.name, alpha: p.connected ? 1 : 0.5, bar: true });
  }
  for (let i = fx2d.length - 1; i >= 0; i--) {
    const f = fx2d[i], k = (now - f.t0) / 900;
    if (k < 0) continue;
    if (k >= 1) { fx2d.splice(i, 1); continue; }
    ctx.globalAlpha = 1 - k * k;
    ctx.font = `bold ${Math.floor(T * 0.5)}px sans-serif`;
    ctx.lineWidth = 3; ctx.strokeStyle = '#000';
    const fx = ox + f.x * T + T / 2, fy = oy + f.y * T + T * 0.2 - k * T * 0.8;
    ctx.strokeText(f.text, fx, fy); ctx.fillStyle = f.color; ctx.fillText(f.text, fx, fy);
    ctx.globalAlpha = 1;
  }
}
requestAnimationFrame(draw);

// ---------------- suoni (sintetizzati, nessun file) ----------------
let AC = null, NB = null, muted = false;
try { muted = localStorage.getItem('cripte_mute') === '1'; } catch (e) {}
function ac() {
  if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, () => { try { ac(); } catch (e) {} }, { capture: true }));
function osc(type, f1, f2, dur, vol, delay = 0) {
  const a = ac(); if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f1, t);
  if (f2 && f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol, freq, q = 1, delay = 0, type = 'lowpass') {
  const a = ac(); if (!a) return;
  if (!NB) { NB = a.createBuffer(1, a.sampleRate, a.sampleRate); const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = a.currentTime + delay, src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  src.buffer = NB; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(a.destination); src.start(t); src.stop(t + dur + 0.02);
}
const SFX = {
  hit: () => { noise(0.15, 0.5, 900); osc('square', 140, 60, 0.12, 0.12); },
  crit: () => { SFX.hit(); osc('square', 300, 80, 0.25, 0.12, 0.03); noise(0.25, 0.35, 2000, 1, 0.05); },
  whoosh: () => noise(0.22, 0.25, 1400, 2, 0, 'bandpass'),
  twang: () => { osc('triangle', 520, 180, 0.12, 0.12); noise(0.08, 0.12, 3000, 1, 0, 'highpass'); },
  fire: () => { noise(0.5, 0.4, 500); osc('sawtooth', 90, 40, 0.4, 0.05); },
  magic: () => { osc('triangle', 1200, 300, 0.3, 0.1); osc('sine', 1800, 600, 0.25, 0.07, 0.05); },
  holy: () => { osc('sine', 660, 990, 0.5, 0.1); osc('sine', 990, 1320, 0.5, 0.07, 0.08); },
  boom: () => { noise(0.8, 0.6, 300); osc('sine', 80, 30, 0.6, 0.35); },
  heal: () => { osc('sine', 520, 880, 0.35, 0.1); osc('sine', 780, 1170, 0.35, 0.08, 0.1); },
  die: () => { osc('sawtooth', 220, 50, 0.5, 0.1); noise(0.3, 0.2, 400, 1, 0.1); },
  door: () => { osc('sawtooth', 110, 70, 0.6, 0.05); osc('square', 60, 45, 0.5, 0.04, 0.1); noise(0.15, 0.25, 500, 1, 0.55); },
  lock: () => { osc('square', 1800, 1700, 0.04, 0.07); osc('square', 1500, 1400, 0.04, 0.07, 0.08); },
  chest: () => { osc('sawtooth', 160, 120, 0.25, 0.05); [1320, 1760, 2093].forEach((f, i) => osc('sine', f, f, 0.15, 0.07, 0.2 + i * 0.07)); },
  sparkle: () => [1568, 2093, 2637, 3136].forEach((f, i) => osc('sine', f, f, 0.2, 0.05, i * 0.06)),
  coin: () => { osc('sine', 1320, 1320, 0.08, 0.07); osc('sine', 1760, 1760, 0.15, 0.07, 0.07); },
  roar: () => { osc('sawtooth', 90, 60, 0.7, 0.13); noise(0.7, 0.3, 600); },
  lvl: () => [523, 659, 784, 1047].forEach((f, i) => osc('triangle', f, f, 0.25, 0.09, i * 0.1)),
  ding: () => osc('sine', 880, 880, 0.3, 0.07),
  trap: () => { noise(0.2, 0.4, 2500, 1, 0, 'highpass'); osc('square', 90, 50, 0.2, 0.1); },
};
function sfx(n) { if (muted || !SFX[n]) return; try { SFX[n](); } catch (e) {} }
function float2d(at, text, color, delay = 0) {
  if (window.V3 && V3.active) return;
  fx2d.push({ x: at.x, y: at.y, text, color, t0: performance.now() + delay });
}
function playEvent(e) {
  switch (e.type) {
    case 'atk': {
      const s0 = { arrow: 'twang', fire: 'fire', missile: 'magic', radiant: 'holy' }[e.fx];
      if (s0) sfx(s0);
      const dl = e.fx === 'melee' ? 0 : 280;
      setTimeout(() => sfx(e.hit ? (e.crit ? 'crit' : 'hit') : 'whoosh'), dl);
      if (e.hit) float2d(e.to, e.crit ? e.dmg + '!' : '' + e.dmg, e.crit ? '#ffd84a' : '#ff6b5c', dl);
      else float2d(e.to, 'mancato', '#ccc', dl);
      break;
    }
    case 'dmg': sfx(e.trap ? 'trap' : 'hit'); float2d(e.at, '' + e.dmg, '#ff6b5c'); break;
    case 'aoe': sfx(e.fx === 'breath' ? 'fire' : 'boom'); break;
    case 'heal': sfx('heal'); float2d(e.at, '+' + e.amount, '#6be08f'); break;
    case 'die': sfx(e.mimic || e.boss ? 'roar' : 'die'); break;
    case 'door': sfx('door'); break;
    case 'lockfail': sfx('lock'); break;
    case 'chest': sfx('chest'); break;
    case 'loot': sfx('sparkle'); break;
    case 'pickup': sfx('coin'); break;
    case 'equip': sfx('lvl'); break;
    case 'give': sfx('coin'); break;
    case 'mimic': sfx('roar'); break;
    case 'lvl': sfx('lvl'); float2d(e.at, 'LIVELLO!', '#f2c66d'); break;
  }
  if (window.V3 && V3.active) { try { V3.fx(e); } catch (err) { console.error(err); } }
}
const muteBtn = $('#muteBtn');
function renderMute() { muteBtn.textContent = muted ? '🔇' : '🔊'; }
muteBtn.addEventListener('click', () => { muted = !muted; try { localStorage.setItem('cripte_mute', muted ? '1' : '0'); } catch (e) {} renderMute(); });
renderMute();

// ---------------- input ----------------
function tileFromEvent(e) {
  const r = cv.getBoundingClientRect();
  return { x: Math.floor((e.clientX - r.left - ox) / T), y: Math.floor((e.clientY - r.top - oy) / T) };
}
function defaultAttack(mon) {
  const dist = cheb(me, mon);
  const c = me.actions.filter(a => a.target === 'enemy' && !a.slot && actionUsable(a) && a.range >= dist);
  c.sort((a, b) => (dist <= 1 ? (a.range === 1 ? 0 : 1) - (b.range === 1 ? 0 : 1) : 0));
  return c[0];
}
cv.addEventListener('click', e => { const t = tileFromEvent(e); clickTile(t.x, t.y); });
function clickTile(x, y) {
  if (!S || !me) return;
  const mon = S.monsters.find(m => m.x === x && m.y === y);
  const pl = S.players.find(p => !p.dead && p.x === x && p.y === y);
  if (selected) {
    const a = me.actions.find(q => q.id === selected);
    if (a && a.target === 'enemy' && mon) act({ type: 'act', action: a.id, target: mon.id });
    else if (a && a.target === 'ally' && pl) act({ type: 'act', action: a.id, target: pl.id });
    selected = null; renderActions();
    return;
  }
  if (mon) {
    if (!canAct()) { toast(S.combat ? 'Non è il tuo turno.' : 'Non puoi agire ora.'); return; }
    const a = defaultAttack(mon);
    if (a) act({ type: 'act', action: a.id, target: mon.id });
    else toast('Nessun attacco disponibile a questa distanza: avvicinati o scegli un\'azione.');
    return;
  }
  if (pl || !passable(x, y)) return;
  act({ type: 'moveTo', x, y });
}
cv.addEventListener('mousemove', e => hoverAt(tileFromEvent(e)));
function hoverAt(t) {
  if (!S || !me) return;
  hoverTile = t;
  const hv = $('#hover');
  if (!t) { hv.style.display = 'none'; return; }
  const m = S.monsters.find(q => q.x === hoverTile.x && q.y === hoverTile.y);
  if (m) {
    const r = m.hp / m.maxHp;
    const st = r >= 1 ? 'illeso' : r > 0.5 ? 'ferito' : r > 0.25 ? 'gravemente ferito' : 'quasi morto';
    hv.innerHTML = `${m.icon} <b>${esc(m.name)}</b> · CA ${m.ac} · ${st}${m.awake ? '' : ' · 💤 ignaro'} · distanza ${cheb(me, m)}`;
    hv.style.display = 'block';
  } else hv.style.display = 'none';
}
cv.addEventListener('mouseleave', () => { hoverTile = null; $('#hover').style.display = 'none'; });

let lastMove = 0;
function move(dx, dy) {
  const now = performance.now();
  if (now - lastMove < 95) return;
  lastMove = now;
  if (!S || !me) return;
  act({ type: 'move', dx, dy });
}
const KEYS = {
  arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0], q: [-1, -1], e: [1, -1], z: [-1, 1], c: [1, 1],
};
const NUMPAD = { Numpad8: [0, -1], Numpad2: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0], Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1] };
function endTurn() { if (isMyTurn()) { selected = null; act({ type: 'endTurn' }); } }
document.addEventListener('keydown', e => {
  if (!S || !me || $('#game').classList.contains('hidden')) return;
  if (e.target.tagName === 'INPUT') { if (e.key === 'Escape') e.target.blur(); return; }
  if (bagOpen && e.key !== 'Escape' && e.key.toLowerCase() !== 'i') return;
  if (window.V3 && V3.active && V3.key(e)) return;
  const dir = NUMPAD[e.code] || KEYS[e.key.toLowerCase()];
  if (dir) { e.preventDefault(); move(dir[0], dir[1]); return; }
  if (/^Digit[1-9]$/.test(e.code)) { const a = me.actions[+e.code.slice(5) - 1]; if (a) useAction(a.id); return; }
  if (e.key === 'Enter' || e.key === ' ' || e.key.toLowerCase() === 'f') { e.preventDefault(); endTurn(); return; }
  if (e.key.toLowerCase() === 'i') { e.preventDefault(); bagOpen ? closeBag() : openBag(); return; }
  if (e.key === 'Escape') { if (bagOpen) { closeBag(); return; } selected = null; renderActions(); return; }
  if (e.key === '>') { act({ type: 'descend' }); return; }
  if (e.key.toLowerCase() === 't') { e.preventDefault(); $('#chatIn').focus(); }
});

// croce direzionale
document.querySelectorAll('#dpad button[data-d]').forEach(b => {
  let iv = null;
  const [dx, dy] = b.dataset.d.split(',').map(Number);
  const stop = () => { clearInterval(iv); iv = null; };
  const go = () => (window.V3 && V3.active) ? V3.dpad(dx, dy) : move(dx, dy);
  b.addEventListener('pointerdown', e => { e.preventDefault(); lastMove = 0; go(); stop(); iv = setInterval(go, 200); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, stop));
});
$('#dpEnd').addEventListener('click', endTurn);
$('#endTurn').addEventListener('click', endTurn);
$('#descend').addEventListener('click', () => act({ type: 'descend' }));
$('#rest').addEventListener('click', () => act({ type: 'rest' }));
$('#chat').addEventListener('submit', e => {
  e.preventDefault();
  const t = $('#chatIn').value.trim();
  if (t) act({ type: 'chat', text: t });
  $('#chatIn').value = '';
  $('#chatIn').blur();
});
$('#leave').addEventListener('click', async () => {
  if (!confirm('Vuoi davvero abbandonare questo personaggio? Andrà perso.')) return;
  await act({ type: 'leave' });
  resetToJoin();
});

boot();
