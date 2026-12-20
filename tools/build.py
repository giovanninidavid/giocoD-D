# Costruisce la versione "tutto in una pagina" del gioco a partire da server.js e public/.
#   python3 tools/build.py          -> index.html (GitHub Pages: su questo schermo + in rete con codice, via PeerJS)
#   python3 tools/build.py demo OUT -> versione di prova solo "su questo schermo"
import re, os, sys
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')+'/'
WEB = not (len(sys.argv) > 1 and sys.argv[1] == 'demo')
OUT = sys.argv[2] if len(sys.argv) > 2 else R+'index.html'
srv=open(R+'server.js').read()
def cut(s,a,b,rep=''):
    i=s.index(a); j=s.index(b,i); return s[:i]+rep+s[j:]
# require / costanti node
srv=re.sub(r"const (http|fs|path|os) = require\('\w+'\);\n","",srv)
srv=srv.replace("const crypto = require('crypto');","const crypto={randomBytes:n=>({toString:()=>Array.from({length:n},()=>Math.floor(Math.random()*256).toString(16).padStart(2,'0')).join('')})};")
srv=srv.replace("const PORT = parseInt(process.env.PORT || '3000', 10);\n","")
srv=srv.replace("const PUBLIC = path.join(__dirname, 'public');\n","")
SHIM='''// ====================== RETE (versione browser) ======================
const clients = new Set();
let bPending = false, listener = null, netHook = null;
function broadcast() {
  if (bPending) return;
  bPending = true;
  setTimeout(() => { bPending = false; const st = publicState(); if (listener) listener(st); if (netHook) netHook(st); }, 0);
}
function json(res, obj) { res.out = obj; }
function infoObj() {
  const classes = {};
  for (const [k, c] of Object.entries(CLASSES)) classes[k] = { name: c.name, icon: c.icon, desc: c.desc, ac: c.ac, armor: c.armor, hp: c.hitDie + mod(c.stats.con), stats: c.stats };
  return { classes, players: [...G.players.values()].map(p => ({ name: p.name, cls: CLASSES[p.cls].name, level: p.level })), depth: G.depth, addresses: [] };
}

'''
srv=cut(srv,"// ====================== RETE ======================","function handleJoin",SHIM)
srv=srv.replace("  byToken.set(p.token, p);\n  const pos","  byToken.set(p.token, p);\n  p.connected = true; p.conns = 1;\n  const pos")
srv=cut(srv,"const MIME =","// Timer del turno")
srv=srv.replace("process.on('uncaughtException', e => console.error('Errore:', e));\n","")
srv=srv[:srv.index("server.listen(")]
srv=srv.replace("'use strict';","")
srv="window.GS = (() => {\n'use strict';\n"+srv+'''
return {
  handleJoin, handleAction, info: infoObj,
  listen(f) { listener = f; broadcast(); },
  idOf(t) { const p = byToken.get(t); return p ? p.id : null; },
  pos(t) { const p = byToken.get(t); return p ? { x: p.x, y: p.y, dead: p.dead, hp: p.hp } : null; },
  inCombat() { return !!G.combat; },
  onNet(f) { netHook = f; broadcast(); },
  setConnected(t, on) {
    const p = byToken.get(t);
    if (!p || p.connected === on) return;
    p.connected = on; p.conns = on ? 1 : 0;
    log(on ? `🔌 ${p.name} è in gioco.` : `📴 ${p.name} si è disconnesso.`, 'dim');
    if (!on && isTurn(p)) scheduleNext(1500);
    broadcast();
  },
};
})();
'''
cl=open(R+'public/client.js').read()
cl=cl.replace("let token = localStorage.getItem('cripte_token');","let token = null, heroes = [], trail = [];\nconst store = { getItem: () => null, setItem() {}, removeItem() {} };")
cl=cl.replace("localStorage.","store.")
cl=cl.replace("store.getItem('cripte_net_","localStorage.getItem('cripte_net_").replace("store.setItem('cripte_net_","localStorage.setItem('cripte_net_").replace("store.removeItem('cripte_net_","localStorage.removeItem('cripte_net_")
# post locale
cl=cut(cl,"async function post(url, data) {","async function act(data)",'''
// ====================== RETE (PeerJS: chi crea la partita fa da server) ======================
const NET = { mode: 'local', peer: null, conn: null, conns: [], code: '', rid: 0, wait: new Map(), onState: null, lost: false };
const PEER_PREFIX = 'cripte-valnera-v1-';
const WORDS = ['DRAGO', 'ELFO', 'NANO', 'GUFO', 'LUPO', 'ORCO', 'MAGO', 'TROLL', 'FATA', 'GRIFO', 'RUNA', 'TORRE', 'SPADA', 'SCUDO', 'ELMO', 'ARCO', 'TESCHIO', 'GEMMA'];
const newCode = () => WORDS[Math.random() * WORDS.length | 0] + (10 + (Math.random() * 90 | 0));
function peerOpts() { const m = /[?&]peer=([^&]+)/.exec(location.search); if (!m) return {}; const [h, pt] = decodeURIComponent(m[1]).split(':'); return { host: h, port: +pt || 9000, path: '/', secure: false }; }
function netErrText(e) {
  if (!window.Peer) return 'Non riesco a caricare il modulo di rete: serve Internet per trovarsi con il codice.';
  const t = e && e.type;
  if (t === 'peer-unavailable') return 'Nessuna partita con questo codice. Controlla le lettere e i numeri.';
  if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'Non riesco a raggiungere il servizio per trovarsi: controlla la connessione a Internet.';
  if (t === 'browser-incompatible') return 'Questo browser non supporta il gioco in rete.';
  return 'Errore di rete (' + (t || e) + '). Riprova.';
}
function netHost(cb) {
  if (!window.Peer) return cb(netErrText());
  NET.mode = 'host'; NET.code = newCode();
  const peer = new Peer(PEER_PREFIX + NET.code, peerOpts());
  NET.peer = peer;
  let ready = false;
  peer.on('open', () => { ready = true; cb(null); });
  peer.on('connection', c => hostConn(c));
  peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
  peer.on('error', e => {
    if (e.type === 'unavailable-id' && !ready) { try { peer.destroy(); } catch (_) {} return netHost(cb); }
    if (!ready) { NET.mode = 'local'; cb(netErrText(e)); }
  });
  GS.onNet(st => {
    for (const c of NET.conns) if (c.open && c.tok) { try { c.send({ t: 'state', st, you: GS.idOf(c.tok) }); } catch (e) {} }
  });
}
function hostConn(c) {
  c.tok = null;
  c.on('open', () => { NET.conns.push(c); try { c.send({ t: 'hello', info: GS.info() }); } catch (e) {} renderNet(); });
  c.on('data', m => {
    if (!m || typeof m !== 'object') return;
    const res = {};
    if (m.t === 'join') {
      GS.handleJoin({ name: m.body && m.body.name, cls: m.body && m.body.cls, token: m.body && m.body.token }, res);
      const out = res.out || {};
      if (out.ok) { if (c.tok && c.tok !== out.token) GS.setConnected(c.tok, false); c.tok = out.token; GS.setConnected(c.tok, true); }
      try { c.send({ t: 'res', rid: m.rid, out }); } catch (e) {}
      if (out.ok) GS.onNet(GS_NET_SEND);
      renderNet();
    } else if (m.t === 'action') {
      if (!c.tok) { try { c.send({ t: 'res', rid: m.rid, out: { error: 'unknown' } }); } catch (e) {} return; }
      // il token è quello della connessione: nessuno può muovere l'eroe di un altro
      GS.handleAction({ ...(m.body || {}), token: c.tok }, res);
      try { c.send({ t: 'res', rid: m.rid, out: res.out || {} }); } catch (e) {}
    }
  });
  c.on('close', () => { NET.conns = NET.conns.filter(x => x !== c); if (c.tok) GS.setConnected(c.tok, false); renderNet(); });
  c.on('error', () => {});
}
const GS_NET_SEND = st => { for (const c of NET.conns) if (c.open && c.tok) { try { c.send({ t: 'state', st, you: GS.idOf(c.tok) }); } catch (e) {} } };
function netJoin(code, cb) {
  if (!window.Peer) return cb(netErrText());
  NET.mode = 'client'; NET.code = code;
  const peer = NET.peer && !NET.peer.destroyed ? NET.peer : new Peer(peerOpts());
  NET.peer = peer;
  let done = false;
  const finish = err => { if (done) return; done = true; cb(err); };
  const go = () => {
    const c = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
    NET.conn = c;
    c.on('open', () => { NET.lost = false; $('#conn').textContent = ''; finish(null); });
    c.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'res') { const w = NET.wait.get(m.rid); if (w) { NET.wait.delete(m.rid); w(m.out || {}); } }
      else if (m.t === 'hello') { info = m.info; if (!token) { renderClasses(); showJoin(); } }
      else if (m.t === 'state' && NET.onState) NET.onState(m.st, m.you);
    });
    c.on('close', () => { if (NET.conn === c) netLost(); });
    c.on('error', () => {});
    setTimeout(() => { if (!c.open) finish('Il dispositivo che ha creato la partita non risponde. Controlla il codice e che siate sulla stessa rete.'); }, 15000);
  };
  if (peer.open) go(); else peer.on('open', go);
  peer.on('error', e => { if (!done) finish(netErrText(e)); else if (e.type === 'peer-unavailable') netLost(); });
  peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
}
function netLost() {
  if (NET.lost) return;
  NET.lost = true;
  $('#conn').textContent = '⚠ Connessione persa… riprovo';
  const retry = () => {
    if (!NET.lost) return;
    netJoin(NET.code, async err => {
      if (err) { NET.lost = false; netLost(); return; }
      const saved = localStorage.getItem('cripte_net_' + NET.code);
      if (saved) { const j = await netReq({ t: 'join', body: { token: saved } }); if (j.ok) { token = saved; return; } }
      resetToJoin();
    });
  };
  setTimeout(retry, 3000);
}
function netReq(msg) {
  return new Promise(r => {
    const rid = ++NET.rid;
    NET.wait.set(rid, r);
    try { NET.conn.send({ ...msg, rid }); } catch (e) { NET.wait.delete(rid); return r({ error: 'Connessione persa con la partita.' }); }
    setTimeout(() => { if (NET.wait.has(rid)) { NET.wait.delete(rid); r({ error: 'La partita non risponde: controlla la connessione.' }); } }, 10000);
  });
}
function renderNet() {
  const b = $('#netBadge');
  if (!b) return;
  if (NET.mode === 'local') { b.textContent = ''; b.classList.add('hidden'); return; }
  b.classList.remove('hidden');
  b.textContent = NET.mode === 'host' ? `📡 ${NET.code} · ${NET.conns.filter(c => c.tok).length} in rete` : `📡 ${NET.code}`;
  b.title = NET.mode === 'host' ? 'Codice della partita: gli amici aprono questa pagina, premono «Entra con il codice» e lo scrivono' : 'Sei collegato alla partita ' + NET.code;
}
async function post(url, data) {
  if (NET.mode === 'client') return netReq({ t: url === '/join' ? 'join' : 'action', body: data });
  const res = {};
  if (url === '/join') GS.handleJoin(data, res); else GS.handleAction(data, res);
  return res.out || {};
}
''')
cl=cl.replace("""  const j = await post('/action', { token, ...data });
  if (j.error) { if (j.error === 'unknown') resetToJoin(); else toast(j.error); }
  return j;""","""  const j = await post('/action', { token, ...data });
  if (j.error) { if (j.error === 'unknown') resetToJoin(); else toast(j.error); }
  else if ((data.type === 'move' || data.type === 'moveTo') && NET.mode !== 'client' && !GS.inCombat()) follow();
  return j;""")
cl=cl.replace("try { info = await (await fetch('/info')).json(); } catch (e) { info = { classes: {} }; }","info = GS.info();")
cl=cut(cl,"function resetToJoin() {","function connect() {",'''function resetToJoin() {
  if (NET.mode === 'client') { token = null; S = me = null; localStorage.removeItem('cripte_net_' + NET.code); showJoin(); return; }
  heroes = heroes.filter(h => GS.idOf(h.token));
  if (heroes.length) { setHero(heroes[0].token); return; }
  token = null;
  S = me = null;
  info = GS.info();
  showJoin();
}
''')
cl=cut(cl,"function connect() {","// ---------------- stato","""function connect() {
  renderNet();
  document.body.classList.toggle('netclient', NET.mode === 'client');
  if (NET.mode === 'client') {
    NET.onState = (st, you) => { S = st; S.you = you; receivedAt = Date.now(); onState(); };
    return;
  }
  GS.listen(st => {
    S = st;
    if (S.combat && S.combat.cur && S.combat.cur.t === 'p') {
      const h = heroes.find(h => GS.idOf(h.token) === S.combat.cur.id);
      if (h && h.token !== token) { token = h.token; trail = []; selected = null; camX = null; }
    }
    S.you = GS.idOf(token);
    receivedAt = Date.now();
    onState();
  });
}
function setHero(t) { token = t; trail = []; selected = null; camX = null; $('#join').classList.add('hidden'); $('#game').classList.remove('hidden'); connect(); }
function switchHero() {
  if (heroes.length < 2) { toast('Aggiungi un altro eroe per cambiare.'); return; }
  if (S && S.combat) { toast('In combattimento si passa da un eroe all\\'altro in automatico.'); return; }
  const i = heroes.findIndex(h => h.token === token);
  setHero(heroes[(i + 1) % heroes.length].token);
}
function follow() {
  const L = GS.pos(token);
  if (!L) return;
  const last = trail[0];
  if (!last || last.x !== L.x || last.y !== L.y) trail.unshift({ x: L.x, y: L.y });
  trail = trail.slice(0, 14);
  heroes.filter(h => h.token !== token).forEach((h, k) => {
    const p = GS.pos(h.token);
    if (!p || p.dead || p.hp <= 0 || GS.inCombat()) return;
    if (Math.max(Math.abs(p.x - L.x), Math.abs(p.y - L.y)) <= 2) return;
    for (const t of trail.slice(1 + k)) { const r = {}; GS.handleAction({ token: h.token, type: 'moveTo', x: t.x, y: t.y }, r); if (r.out && !r.out.error) break; }
  });
}
$('#addHero').addEventListener('click', () => { info = GS.info(); showJoin(); $('#cancelJoin').classList.remove('hidden'); });
$('#switchHero').addEventListener('click', switchHero);
$('#cancelJoin').addEventListener('click', () => { $('#join').classList.add('hidden'); $('#game').classList.remove('hidden'); });

""")
cl=cl.replace("""  token = j.token;
  store.setItem('cripte_token', token);""","""  token = j.token;
  heroes.push({ token });
  if (NET.mode === 'client') localStorage.setItem('cripte_net_' + NET.code, token);
  $('#name').value = '';
  $('#joinErr').textContent = '';""")
cl=cl.replace("banner('🎲 È il tuo turno!')","banner(`🎲 Turno di ${me.name}!`)")
cl=cl.replace("""  if (e.target.tagName === 'INPUT') { if (e.key === 'Escape') e.target.blur(); return; }""","""  if (e.target.tagName === 'INPUT') { if (e.key === 'Escape') e.target.blur(); return; }
  if (e.key === 'Tab') { e.preventDefault(); switchHero(); return; }""")
cl=cl.replace("if (!others.length) { $('#party').innerHTML = '<div class=\"h\">Gruppo</div><small>Sei da solo. Gli amici sulla stessa Wi-Fi possono unirsi in qualsiasi momento.</small>'; return; }",
 "if (!others.length) { $('#party').innerHTML = '<div class=\"h\">Gruppo</div><small>Hai un solo eroe. Con «+ Eroe» puoi crearne altri (consigliato: 3 o 4) e guidarli a turno.</small>'; return; }")
cl=cl.replace("""  if (!confirm('Vuoi davvero abbandonare questo personaggio? Andrà perso.')) return;
""","")

if WEB:
    UI = r"""
// ---------------- scelta: su questo schermo / crea partita / entra con il codice ----------------
(function netUI() {
  const pane = $('#netpane'), form = $('#joinForm');
  let mode = 'local', locked = false;
  const url = () => location.origin + location.pathname;
  function show() {
    document.querySelectorAll('#nettabs button').forEach(b => { b.classList.toggle('on', b.dataset.m === mode); b.disabled = locked && b.dataset.m !== mode; });
    let html = '', formOn = true;
    if (mode === 'local') html = '<p>Uno o più eroi guidati a turno da questo dispositivo. Ideale su un tablet da passarsi.</p>';
    if (mode === 'host') {
      if (NET.mode !== 'host') { formOn = false; html = '<p>Questo dispositivo fa da <b>tavolo da gioco</b>: tiene il dungeon e gli altri si collegano con un codice. Tienilo acceso e con questa pagina aperta per tutta la partita.</p><button id="mkGame" class="primary">📡 Crea la partita</button>'; }
      else html = `<div class="code">${NET.code}</div><p>Gli amici aprono questa pagina, premono <b>«Entra con il codice»</b> e scrivono il codice (oppure aprono <a href="${url()}?code=${NET.code}" target="_blank">questo link</a>). Intanto crea il tuo eroe.</p>`;
    }
    if (mode === 'client') {
      if (NET.mode !== 'client' || !NET.conn || !NET.conn.open) { formOn = false; html = '<p>Scrivi il codice che vedi sul dispositivo di chi ha creato la partita.</p><div class="coderow"><input id="codeIn" maxlength="12" autocomplete="off" autocapitalize="characters" placeholder="es. DRAGO42"><button id="goCode" class="primary">Entra</button></div>'; }
      else html = `<p>✅ Collegato alla partita <b>${NET.code}</b>. Crea il tuo eroe!</p>`;
    }
    pane.innerHTML = html;
    form.classList.toggle('hidden', !formOn);
    const ci = $('#codeIn');
    if (ci) {
      const q = /[?&]code=([A-Za-z0-9]+)/.exec(location.search);
      if (q) ci.value = q[1].toUpperCase();
      ci.addEventListener('keydown', e => { if (e.key === 'Enter') $('#goCode').click(); });
      $('#goCode').addEventListener('click', () => {
        const code = ci.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!code) { $('#joinErr').textContent = 'Scrivi il codice della partita.'; return; }
        $('#joinErr').textContent = ''; $('#goCode').disabled = true; $('#goCode').textContent = 'Mi collego…';
        netJoin(code, async err => {
          if (err) { NET.mode = 'local'; try { NET.peer && NET.peer.destroy(); } catch (e) {} NET.peer = null; $('#joinErr').textContent = err; show(); return; }
          locked = true;
          const saved = localStorage.getItem('cripte_net_' + code);
          if (saved) { const j = await netReq({ t: 'join', body: { token: saved } }); if (j.ok) { token = saved; heroes = [{ token }]; startGame(); return; } localStorage.removeItem('cripte_net_' + code); }
          show();
        });
      });
    }
    const mk = $('#mkGame');
    if (mk) mk.addEventListener('click', () => {
      mk.disabled = true; mk.textContent = 'Creo la partita…'; $('#joinErr').textContent = '';
      netHost(err => {
        if (err) { $('#joinErr').textContent = err; show(); return; }
        locked = true; show();
        addEventListener('beforeunload', e => { if (NET.conns.length) { e.preventDefault(); e.returnValue = ''; } });
      });
    });
  }
  $('#nettabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; mode = b.dataset.m; $('#joinErr').textContent = ''; show(); });
  if (/[?&]code=/.test(location.search)) mode = 'client';
  window.netUIRefresh = show;
  show();
})();
"""
    cl += UI
assert 'fetch(' not in cl, 'fetch rimasto'
html=open(R+'public/index.html').read()
css=open(R+'public/style.css').read()
css+='''
.cmds { grid-template-columns: repeat(3, 1fr); }
.demo { background: #241d10; border: 1px solid #6b5420; color: #f2d9a0; border-radius: 8px; padding: 8px 10px; font-size: 13px; margin-bottom: 14px; }
#cancelJoin { margin-top: 8px; width: 100%; padding: 10px; background: #2b2336; border: 1px solid #45385a; border-radius: 10px; }
'''
NETCSS='''
#nettabs { display: flex; gap: 6px; margin: 4px 0 8px; flex-wrap: wrap; }
#nettabs button { flex: 1; min-width: 140px; padding: 10px 8px; background: #2b2336; border: 1px solid #45385a; border-radius: 10px; font-weight: 600; }
#nettabs button.on { border-color: #f2c66d; background: #3a2f1a; color: #fff3d4; }
#nettabs button:disabled { opacity: .35; cursor: default; }
#netpane { background: #1b1624; border: 1px solid #3d3150; border-radius: 10px; padding: 8px 12px; margin-bottom: 12px; font-size: 14px; }
#netpane p { margin: 6px 0; }
#netpane a { color: #f2c66d; }
#netpane .code { font-size: 34px; font-weight: 800; letter-spacing: .12em; color: #f2c66d; text-align: center; padding: 4px; font-family: ui-monospace, monospace; }
#netpane .coderow { display: flex; gap: 8px; margin: 6px 0; }
#netpane .coderow input { flex: 1; font-size: 22px; letter-spacing: .1em; text-transform: uppercase; padding: 8px 10px; background: #120f18; color: #fff; border: 1px solid #6b5785; border-radius: 8px; min-width: 0; }
#netpane .primary { width: 100%; margin: 6px 0; }
#netpane .coderow .primary { width: auto; margin: 0; padding: 0 18px; }
#netBadge { position: absolute; top: 44px; left: 8px; z-index: 5; background: #1e1827e6; border: 1px solid #3fbf6f; color: #9ff0bd; border-radius: 14px; padding: 2px 9px; font-size: 13px; }
#netBadge.hidden { display: none; }
body.netclient #addHero, body.netclient #switchHero { display: none; }
'''
if WEB: css += NETCSS
html=html.replace('<link rel="stylesheet" href="style.css">','<style>\n'+css+'\n</style>')
html=html.replace('<title>Le Cripte di Valnera — D&amp;D in LAN</title>','<title>Le Cripte di Valnera'+('' if WEB else ' — prova')+'</title>\n<meta name="claude:search" content="Gioco di ruolo a turni nel browser: si esplora un dungeon generato a caso con un gruppo di eroi (guerriero, mago, ladro, chierico) e si combattono mostri tirando i dadi con regole in stile D&amp;D 5e. Mappa a tessere scure con nebbia di guerra, scheda del personaggio e registro dei tiri. Un dungeon crawler roguelike cooperativo in italiano.">')
if WEB:
    html=html.replace('<p class="sub">Dungeon crawler cooperativo con regole ispirate a D&amp;D 5ª edizione</p>','''<p class="sub">Dungeon crawler cooperativo con regole ispirate a D&amp;D 5ª edizione</p>
    <div id="nettabs"><button data-m="local" class="on">🖥️ Su questo schermo</button><button data-m="host">📡 Crea partita in rete</button><button data-m="client">🔑 Entra con il codice</button></div>
    <div id="netpane"></div>
    <div id="joinForm">''')
    html=html.replace('<div id="joinErr" class="err"></div>','</div>\n    <div id="joinErr" class="err"></div>',1)
    html=html.replace('<button id="viewBtn"','<span id="netBadge" class="hidden"></span>\n    <button id="viewBtn"',1)
    html=html.replace('<script src="client.js"></script>','<script src="https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js"></script>\n<script src="client.js"></script>')
if not WEB: html=html.replace('<p class="sub">Dungeon crawler cooperativo con regole ispirate a D&amp;D 5ª edizione</p>','<p class="sub">Dungeon crawler cooperativo con regole ispirate a D&amp;D 5ª edizione</p>\n    <div class="demo">Versione di prova: tutto gira in questa pagina. Crea uno o più eroi e guidali a turno. Fuori dal combattimento gli altri eroi ti seguono, e in combattimento si passa da uno all\'altro da soli. Per giocare in rete, ognuno col suo telefono, aprite giovanninidavid.github.io/giocoD-D</div>')
html=html.replace('<div id="joinInfo" class="joininfo"></div>','<div id="joinInfo" class="joininfo"></div>\n    <button id="cancelJoin" class="hidden">Torna al dungeon</button>')
html=html.replace('<button id="rest">Riposo lungo 🔥</button>','<button id="rest">Riposo lungo 🔥</button>\n      <button id="addHero">+ Eroe</button>\n      <button id="switchHero">Cambia eroe ⇥</button>')
html=html.replace('<li><b>Movimento:</b>','<li><b>Più eroi:</b> «+ Eroe» ne aggiunge uno, «Cambia eroe» (tasto Tab) passa al successivo. Gli altri seguono chi guidi.</li>\n        <li><b>Movimento:</b>')
html=html.replace('<button id="leave" class="danger">Abbandona il personaggio</button>','<button id="leave" class="danger">Elimina questo eroe</button>')
html=html.replace('<script src="client.js"></script>','<script>\n'+srv+'\n</script>\n<script>\n'+cl+'\n</script>')
v3=open(R+'public/view3d.js').read()
html=html.replace('<script src="three.min.js"></script>','<script src="public/three.min.js"></script>' if WEB else '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>')
html=html.replace('<script src="view3d.js"></script>','<script>\n'+v3+'\n</script>')
assert 'src="view3d.js"' not in html
html=html.replace('Mappa a tessere scure con nebbia di guerra','Vista 3D in prima persona tra corridoi di pietra illuminati da una torcia, con minimappa e nebbia di guerra')
open(OUT,'w').write(html)
print(len(html))
