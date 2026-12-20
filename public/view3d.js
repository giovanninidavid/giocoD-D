'use strict';
/* Vista 3D in prima persona (Three.js). Usa lo stato e le funzioni di client.js. */
(() => {
  if (typeof THREE === 'undefined') return; // senza Three.js resta la mappa 2D
  const wrap = $('#mapwrap');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch (e) { return; }
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
  const gl = renderer.domElement;
  gl.id = 'gl';
  wrap.insertBefore(gl, wrap.firstChild);
  const cross = document.createElement('div');
  cross.id = 'cross';
  wrap.appendChild(cross);
  const hurt = $('#hurt');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060509);
  scene.fog = new THREE.Fog(0x060509, 2.5, 11);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 40);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  const torch = new THREE.PointLight(0xffb066, 1.8, 11, 1.3);
  scene.add(torch);
  scene.add(new THREE.AmbientLight(0x50486a, 0.45));

  // ---------- texture procedurali ----------
  const R = Math.random;
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 4;
    return t;
  }
  const tex = (size, draw) => canvasTex(size, size, (g, w) => draw(g, w));
  function grain(g, s, a) {
    for (let i = 0; i < s * s / 5; i++) {
      g.fillStyle = R() < 0.5 ? `rgba(0,0,0,${R() * a})` : `rgba(255,255,255,${R() * a * 0.6})`;
      g.fillRect(R() * s, R() * s, 1 + R() * 2, 1 + R() * 2);
    }
  }
  const wallTex = tex(256, (g, s) => {
    g.fillStyle = '#211c28'; g.fillRect(0, 0, s, s);
    const rows = 5, bh = s / rows;
    for (let r = 0; r < rows; r++) {
      const bw = s / 3, off = (r % 2) * bw / 2;
      for (let x = -bw; x < s + bw; x += bw) {
        g.fillStyle = `hsl(${255 + R() * 25},${8 + R() * 10}%,${27 + R() * 12}%)`;
        g.fillRect(x + off + 3, r * bh + 3, bw - 6, bh - 6);
        g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + off + 3, r * bh + 3, bw - 6, 3);
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + off + 3, r * bh + bh - 6, bw - 6, 3);
      }
    }
    grain(g, s, 0.25);
    for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(70,90,60,.18)'; g.beginPath(); g.ellipse(R() * s, R() * s, 10 + R() * 25, 6 + R() * 15, 0, 0, 7); g.fill(); }
  });
  const floorTex = tex(256, (g, s) => {
    g.fillStyle = '#17120e'; g.fillRect(0, 0, s, s);
    const n = 2, w = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      g.fillStyle = `hsl(${25 + R() * 15},${14 + R() * 8}%,${20 + R() * 9}%)`;
      g.fillRect(x * w + 3, y * w + 3, w - 6, w - 6);
    }
    grain(g, s, 0.3);
  });
  const ceilTex = tex(128, (g, s) => { g.fillStyle = '#16121b'; g.fillRect(0, 0, s, s); grain(g, s, 0.35); });
  const stairsTex = tex(256, (g, s) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, s, s);
    for (let k = 0; k < 6; k++) { g.fillStyle = `hsl(32,25%,${40 - k * 6}%)`; g.fillRect(16 + k * 12, 16 + k * 37, s - 32 - k * 24, 30); }
    g.fillStyle = '#f2c66d'; g.font = 'bold 70px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('▼', s / 2, s / 2 + 10);
  });
  const trapTex = tex(128, (g, s) => {
    g.strokeStyle = '#d04030'; g.lineWidth = 6; g.strokeRect(14, 14, s - 28, s - 28);
    g.font = 'bold 60px sans-serif'; g.fillStyle = '#d04030'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('⚠', s / 2, s / 2 + 4);
  });
  const woodTex = (light) => tex(128, (g, s) => {
    g.fillStyle = light ? '#6b4423' : '#4a2e17'; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 21) {
      g.fillStyle = `hsl(26,${40 + R() * 10}%,${(light ? 24 : 17) + R() * 8}%)`; g.fillRect(x + 1, 0, 19, s);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, 0, 2, s);
      for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(x + 3 + R() * 14, R() * s, 1, 10 + R() * 30); }
    }
    grain(g, s, 0.15);
  });
  const doorTex = tex(256, (g, s) => {
    g.fillStyle = '#4a2e17'; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 42) {
      g.fillStyle = `hsl(25,${38 + R() * 10}%,${18 + R() * 8}%)`; g.fillRect(x + 2, 0, 38, s);
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, 0, 3, s);
    }
    g.fillStyle = '#2b2b30'; g.fillRect(0, 34, s, 18); g.fillRect(0, s - 52, s, 18);
    g.fillStyle = '#77777f';
    for (const y of [43, s - 43]) for (let x = 14; x < s; x += 38) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    g.strokeStyle = '#9a8a5a'; g.lineWidth = 6; g.beginPath(); g.arc(s * 0.8, s * 0.5, 14, 0, 7); g.stroke();
    grain(g, s, 0.2);
  });
  const glowCache = {};
  function glowTex(hex) {
    if (glowCache[hex]) return glowCache[hex];
    const c = new THREE.Color(hex);
    const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
    return (glowCache[hex] = tex(64, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, `rgba(${rgb},.9)`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }));
  }

  // ---------- geometria del dungeon ----------
  const MAXN = 48 * 32;
  const M4 = new THREE.Matrix4(), COL = new THREE.Color();
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ map: wallTex }), MAXN);
  const fGeo = new THREE.PlaneGeometry(1, 1); fGeo.rotateX(-Math.PI / 2);
  const floors = new THREE.InstancedMesh(fGeo, new THREE.MeshLambertMaterial({ map: floorTex }), MAXN);
  const cGeo = new THREE.PlaneGeometry(1, 1); cGeo.rotateX(Math.PI / 2);
  const ceils = new THREE.InstancedMesh(cGeo, new THREE.MeshLambertMaterial({ map: ceilTex }), MAXN);
  for (const im of [walls, floors, ceils]) { for (let i = 0; i < MAXN; i++) im.setColorAt(i, COL.setRGB(1, 1, 1)); im.count = 0; scene.add(im); }
  const decals = new THREE.Group();
  scene.add(decals);
  const stairsMat = new THREE.MeshBasicMaterial({ map: stairsTex, fog: true });
  const trapMat = new THREE.MeshBasicMaterial({ map: trapTex, transparent: true, fog: true });
  const doorMat = new THREE.MeshLambertMaterial({ map: doorTex });
  const doorGeo = new THREE.BoxGeometry(0.96, 0.98, 0.08);
  const chestWood = new THREE.MeshLambertMaterial({ map: woodTex(true) });
  const ironMat = new THREE.MeshLambertMaterial({ color: 0x55555c });
  const goldMat = new THREE.MeshLambertMaterial({ color: 0xd9a63a, emissive: 0x3a2400 });
  let wallTile = new Int32Array(MAXN), floorTile = new Int32Array(MAXN), nWalls = 0, nFloors = 0, mapKey = '';
  const doors = new Map(), chests = new Map();
  const walkable = (x, y) => { const c = tileAt(x, y); return c !== ' ' && c !== '#'; };

  function makeDoor(i, open) {
    const x = i % S.W, y = (i / S.W) | 0;
    const ew = walkable(x - 1, y) || walkable(x + 1, y); // si passa da est a ovest: la porta è sul piano y-z
    const pivot = new THREE.Group();
    const mesh = new THREE.Mesh(doorGeo, doorMat);
    if (ew) { pivot.position.set(x + 0.5, 0.49, y + 0.02); mesh.rotation.y = Math.PI / 2; mesh.position.set(0, 0, 0.48); }
    else { pivot.position.set(x + 0.02, 0.49, y + 0.5); mesh.position.set(0.48, 0, 0); }
    mesh.userData.tile = { x, y };
    pivot.add(mesh);
    scene.add(pivot);
    const d = { pivot, mesh, angle: open ? -1.75 : 0, target: open ? -1.75 : 0 };
    pivot.rotation.y = d.angle;
    doors.set(i, d);
  }
  function rebuild() {
    const W = S.W, H = S.H, m = S.map;
    const isFloor = (x, y) => x >= 0 && y >= 0 && x < W && y < H && m[y * W + x] !== '#' && m[y * W + x] !== ' ';
    nWalls = 0; nFloors = 0;
    decals.clear();
    for (let i = 0; i < W * H; i++) {
      const ch = m[i];
      if (ch === ' ') continue;
      const x = i % W, y = (i / W) | 0;
      if (ch === '#') {
        let adj = false;
        for (let dy = -1; dy <= 1 && !adj; dy++) for (let dx = -1; dx <= 1; dx++) if (isFloor(x + dx, y + dy)) { adj = true; break; }
        if (!adj) continue;
        M4.makeTranslation(x + 0.5, 0.5, y + 0.5);
        walls.setMatrixAt(nWalls, M4); wallTile[nWalls++] = i;
        continue;
      }
      M4.makeTranslation(x + 0.5, 0, y + 0.5); floors.setMatrixAt(nFloors, M4);
      M4.makeTranslation(x + 0.5, 1, y + 0.5); ceils.setMatrixAt(nFloors, M4);
      floorTile[nFloors++] = i;
      if (ch === '>' || ch === '^') {
        const dm = new THREE.Mesh(fGeo, ch === '>' ? stairsMat : trapMat);
        dm.position.set(x + 0.5, 0.004, y + 0.5);
        if (ch === '>') dm.scale.set(0.9, 1, 0.9);
        decals.add(dm);
      }
      if (ch === '+' || ch === "'") {
        if (!doors.has(i)) makeDoor(i, ch === "'");
        else doors.get(i).target = ch === "'" ? -1.75 : 0;
      }
    }
    walls.count = nWalls; floors.count = nFloors; ceils.count = nFloors;
    for (const im of [walls, floors, ceils]) im.instanceMatrix.needsUpdate = true;
  }
  function clearLevel() {
    for (const d of doors.values()) scene.remove(d.pivot);
    doors.clear();
    for (const c of chests.values()) scene.remove(c.group);
    chests.clear();
  }
  function recolor() {
    const selA = selected ? me.actions.find(a => a.id === selected) : null;
    for (let k = 0; k < nWalls; k++) {
      const v = S.vis[wallTile[k]] === '1' ? 1 : 0.32;
      walls.setColorAt(k, COL.setRGB(v, v, v));
    }
    for (let k = 0; k < nFloors; k++) {
      const i = floorTile[k], x = i % S.W, y = (i / S.W) | 0;
      const v = S.vis[i] === '1' ? 1 : 0.32;
      COL.setRGB(v, v, v);
      if (v === 1) {
        if (selA && selA.range && Math.max(Math.abs(x - me.x), Math.abs(y - me.y)) <= selA.range) COL.setRGB(selA.target === 'ally' ? 0.8 : 1.5, selA.target === 'ally' ? 1.5 : 0.75, 0.7);
        else if (!selA && reach && reach.has(i) && reach.get(i) > 0) COL.setRGB(0.75, 1.05, 1.7);
      }
      floors.setColorAt(k, COL);
      ceils.setColorAt(k, COL.setRGB(v, v, v));
    }
    for (const im of [walls, floors, ceils]) if (im.instanceColor) im.instanceColor.needsUpdate = true;
  }

  // ---------- forzieri 3D ----------
  function makeChest(it) {
    const g = new THREE.Group();
    const band = it.rich ? goldMat : ironMat;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.38), chestWood);
    base.position.y = 0.14;
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.4), band); b1.position.y = 0.05;
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.4), band); b2.position.y = 0.25;
    const lidPivot = new THREE.Group(); lidPivot.position.set(0, 0.28, -0.19);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.38), chestWood); lid.position.set(0, 0.06, 0.19);
    const lb = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.4), band); lb.position.set(0, 0.08, 0.19);
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.03), goldMat); lock.position.set(0, 0.02, 0.39);
    lidPivot.add(lid, lb, lock);
    g.add(base, b1, b2, lidPivot);
    if (it.rich) g.scale.setScalar(1.15);
    g.position.set(it.x + 0.5, 0, it.y + 0.5);
    g.rotation.y = ((it.x * 7 + it.y * 13) % 4) * Math.PI / 2;
    g.traverse(o => { o.userData.tile = { x: it.x, y: it.y }; });
    let glint = null;
    if (it.rich) {
      glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(0xffd84a), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }));
      glint.position.set(it.x + 0.5, 0.5, it.y + 0.5);
      glint.scale.setScalar(0.3);
      scene.add(glint);
    }
    scene.add(g);
    return { group: g, lid: lidPivot, open: it.open, angle: it.open ? -1.9 : 0, glint };
  }
  function syncChests() {
    const seen = new Set();
    for (const it of S.items) {
      if (it.kind !== 'chest') continue;
      const k = it.x + ',' + it.y;
      seen.add(k);
      let c = chests.get(k);
      if (!c) { c = makeChest(it); chests.set(k, c); }
      c.open = it.open;
    }
    for (const [k, c] of chests) if (!seen.has(k)) { scene.remove(c.group); if (c.glint) scene.remove(c.glint); chests.delete(k); }
  }

  // ---------- sprite (mostri, alleati, oggetti) ----------
  const sprites = new Map();
  const texCache = new Map();
  function spriteTexture(o) {
    const key = JSON.stringify(o);
    if (texCache.has(key)) return texCache.get(key);
    const c = document.createElement('canvas');
    c.width = 128; c.height = 160;
    const g = c.getContext('2d');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (o.ring) { g.fillStyle = o.ring; g.beginPath(); g.ellipse(64, 148, 54, 11, 0, 0, 7); g.fill(); }
    else if (!o.noShadow) { g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(64, 150, 40, 8, 0, 0, 7); g.fill(); }
    if (o.color) { g.strokeStyle = o.color; g.lineWidth = 5; g.beginPath(); g.ellipse(64, 148, 46, 9, 0, 0, 7); g.stroke(); }
    g.globalAlpha = o.alpha || 1;
    g.font = `${o.small ? 70 : 92}px ${EMOJI_FONT}`;
    g.fillText(o.icon, 64, o.small ? 112 : 92);
    g.globalAlpha = 1;
    if (o.mimic) {
      g.fillStyle = '#ff2a1a';
      for (const ex of [46, 82]) { g.beginPath(); g.ellipse(ex, 72, 8, 6, 0, 0, 7); g.fill(); }
      g.fillStyle = '#fff';
      for (let x = 24; x < 104; x += 11) { g.beginPath(); g.moveTo(x, 92); g.lineTo(x + 11, 92); g.lineTo(x + 5.5, 106); g.fill(); }
      g.fillStyle = '#c0304a'; g.beginPath(); g.ellipse(64, 112, 22, 6, 0, 0, 7); g.fill();
    }
    if (o.hp != null) {
      g.fillStyle = '#000c'; g.fillRect(14, 6, 100, 11);
      g.fillStyle = o.hp > 0.5 ? '#4cc46a' : o.hp > 0.25 ? '#e0c048' : '#e0544a';
      g.fillRect(15, 7, 98 * Math.max(0, o.hp), 9);
    }
    if (o.label) {
      g.font = '600 19px system-ui, sans-serif';
      const w = g.measureText(o.label).width + 10;
      g.fillStyle = '#000b'; g.fillRect(64 - w / 2, 20, w, 24);
      g.fillStyle = o.color || '#fff'; g.fillText(o.label, 64, 33);
    }
    if (o.zzz) { g.font = 'bold 30px sans-serif'; g.fillStyle = '#9fd3ff'; g.fillText('z', 104, 40); g.font = 'bold 22px sans-serif'; g.fillText('z', 116, 22); }
    const t = new THREE.CanvasTexture(c);
    if (texCache.size > 400) { for (const v of texCache.values()) v.dispose(); texCache.clear(); }
    texCache.set(key, t);
    return t;
  }
  function syncSprites() {
    const want = new Map();
    const cur = S.combat && S.combat.cur;
    const selA = selected ? me.actions.find(a => a.id === selected) : null;
    const gold = 'rgba(255,200,80,.85)';
    for (const m of S.monsters) {
      let ring = null;
      if (cur && cur.id === m.id) ring = gold;
      else if (selA && selA.target === 'enemy' && cheb(me, m) <= selA.range) ring = 'rgba(255,70,50,.8)';
      want.set(m.id, { x: m.x, y: m.y, size: m.boss ? 1.05 : 0.78, live: true, awake: m.awake, o: { icon: m.icon, hp: Math.round(m.hp / m.maxHp * 20) / 20, ring, zzz: !m.awake, mimic: m.mimic } });
    }
    for (const p of S.players) {
      if (p.id === me.id) continue;
      if (p.dead) { want.set(p.id, { x: p.x, y: p.y, size: 0.6, o: { icon: '🪦', small: true } }); continue; }
      let ring = null;
      if (cur && cur.id === p.id) ring = gold;
      else if (selA && selA.target === 'ally' && cheb(me, p) <= selA.range) ring = 'rgba(80,255,140,.75)';
      want.set(p.id, { x: p.x, y: p.y, size: 0.78, live: p.hp > 0, awake: true, o: { icon: p.hp <= 0 ? '💫' : p.icon, hp: Math.round(p.hp / p.maxHp * 20) / 20, color: p.color, ring, label: p.name, alpha: p.connected ? 1 : 0.5 } });
    }
    for (const it of S.items) if (it.kind !== 'chest') want.set(`it${it.x},${it.y}`, { x: it.x, y: it.y, size: 0.45, item: true, o: { icon: it.icon || (it.kind === 'gold' ? '💰' : it.kind === 'key' ? '🗝️' : '🧪'), small: true } });
    for (const [id, s] of sprites) if (!want.has(id)) { scene.remove(s.spr); s.spr.material.dispose(); sprites.delete(id); }
    for (const [id, w] of want) {
      let s = sprites.get(id);
      if (!s) {
        const spr = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, fog: true, depthWrite: false }));
        s = { spr, key: '', bx: w.x + 0.5, bz: w.y + 0.5, walkT: 0, hitT: 0, lunge: null, seed: Math.random() * 10 };
        sprites.set(id, s);
        scene.add(spr);
      }
      const key = JSON.stringify(w.o);
      if (key !== s.key) { s.spr.material.map = spriteTexture(w.o); s.spr.material.needsUpdate = true; s.key = key; }
      Object.assign(s, { size: w.size, live: w.live, awake: w.awake, item: w.item, tx: w.x + 0.5, tz: w.y + 0.5 });
      s.spr.userData.tile = { x: w.x, y: w.y };
      s.spr.renderOrder = 2;
    }
  }

  // ---------- armi in mano ----------
  const HANDS = { guerriero: ['🗡️', '🛡️'], mago: ['🪄', '🔥'], ladro: ['🗡️', '🔥'], chierico: ['🔨', '🛡️'] };
  function handSprite() {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false }));
    sp.renderOrder = 20;
    camera.add(sp);
    return sp;
  }
  const handR = handSprite(), handL = handSprite();
  let handCls = null, swingT = -1e9, bobPhase = 0;
  function setHands(cls) {
    handCls = cls;
    const [r, l] = HANDS[cls] || ['🗡️', '🔥'];
    handR.material.map = spriteTexture({ icon: r, noShadow: true }); handR.material.needsUpdate = true;
    handL.material.map = spriteTexture({ icon: l, noShadow: true }); handL.material.needsUpdate = true;
  }

  // ---------- polvere nella luce della torcia ----------
  const DUSTN = 220, dustPos = new Float32Array(DUSTN * 3);
  for (let i = 0; i < DUSTN; i++) { dustPos[i * 3] = (R() - 0.5) * 8; dustPos[i * 3 + 1] = R(); dustPos[i * 3 + 2] = (R() - 0.5) * 8; }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffd9a0, size: 0.016, transparent: true, opacity: 0.5, depthWrite: false }));
  scene.add(dust);

  // ---------- effetti ----------
  const fxList = [];
  function addFx(dur, step, end, delay = 0) { fxList.push({ t0: performance.now() + delay, dur, step, end }); }
  const v3 = t => new THREE.Vector3(t.x + 0.5, 0.45, t.y + 0.5);
  function pos3(id, tile) {
    if (me && id === me.id && camPos) { const f = DV[dir]; return new THREE.Vector3(camPos.x + f[0] * 0.75, 0.3, camPos.z + f[1] * 0.75); }
    const s = id && sprites.get(id);
    if (s) return new THREE.Vector3(s.bx, 0.45, s.bz);
    return v3(tile);
  }
  function addSprite(map, at, scale, additive) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: !additive, fog: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    sp.position.copy(at); sp.scale.setScalar(scale); sp.renderOrder = 6;
    scene.add(sp);
    return sp;
  }
  const kill = sp => { scene.remove(sp); sp.material.dispose(); };
  function floatText(at, text, color, size = 1, delay = 0) {
    const t = canvasTex(256, 80, (g, w, h) => {
      g.font = 'bold 56px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 9; g.strokeStyle = '#000'; g.strokeText(text, w / 2, h / 2); g.fillStyle = color; g.fillText(text, w / 2, h / 2);
    });
    let sp = null;
    const base = at.clone(); base.y += 0.45;
    addFx(1000, k => {
      if (!sp) { sp = addSprite(t, base, 1, false); sp.material.depthTest = false; sp.scale.set(0.62 * size, 0.19 * size, 1); }
      sp.position.y = base.y + k * 0.55;
      sp.material.opacity = 1 - k * k;
      const pop = k < 0.15 ? 1 + (0.15 - k) * 3 : 1;
      sp.scale.set(0.62 * size * pop, 0.19 * size * pop, 1);
    }, () => { if (sp) kill(sp); t.dispose(); }, delay);
  }
  function burst(at, color, n = 8, spread = 0.5) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(R() - 0.5, R() * 0.8, R() - 0.5).normalize().multiplyScalar(spread * (0.5 + R()));
      let sp = null;
      addFx(450 + R() * 250, k => {
        if (!sp) sp = addSprite(glowTex(color), at, 0.09, true);
        sp.position.set(at.x + v.x * k, at.y + v.y * k - k * k * 0.2, at.z + v.z * k);
        sp.material.opacity = 1 - k;
      }, () => sp && kill(sp));
    }
  }
  function sparkles(at, color, n = 12) {
    for (let i = 0; i < n; i++) {
      const a = R() * 6.28, r = 0.1 + R() * 0.2;
      let sp = null;
      addFx(900, k => {
        if (!sp) sp = addSprite(glowTex(color), at, 0.06, true);
        sp.position.set(at.x + Math.cos(a + k * 3) * r, at.y - 0.3 + k * 0.9, at.z + Math.sin(a + k * 3) * r);
        sp.material.opacity = Math.sin(k * Math.PI);
      }, () => sp && kill(sp), i * 30);
    }
  }
  function projectile(from, to, color, size, dur, onHit, delay = 0) {
    let sp = null;
    const arc = color === 0xd8c8a8 ? 0.12 : 0.05;
    addFx(dur, k => {
      if (!sp) sp = addSprite(glowTex(color), from, size, true);
      sp.position.lerpVectors(from, to, k);
      sp.position.y += Math.sin(k * Math.PI) * arc;
      if (R() < 0.5) {
        const tr = addSprite(glowTex(color), sp.position, size * 0.6, true);
        addFx(220, q => { tr.material.opacity = 0.6 * (1 - q); }, () => kill(tr));
      }
    }, () => { if (sp) kill(sp); if (onHit) onHit(); }, delay);
  }
  function sphere(at, color, r, dur) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.copy(at);
    scene.add(m);
    addFx(dur, k => { m.scale.setScalar(0.1 + r * Math.sqrt(k)); m.material.opacity = 0.65 * (1 - k); }, () => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
    burst(at, color, 18, r * 0.8);
  }
  function column(at, color) {
    const sp = addSprite(glowTex(color), at, 0.5, true);
    addFx(600, k => { sp.scale.set(0.5, 0.4 + k * 1.6, 1); sp.position.y = 0.3 + k * 0.6; sp.material.opacity = Math.sin(k * Math.PI); }, () => kill(sp));
  }
  let shakeT = -1e9;
  function hitReact(id) {
    if (me && id === me.id) {
      shakeT = performance.now();
      hurt.classList.add('on');
      setTimeout(() => hurt.classList.remove('on'), 90);
      return;
    }
    const s = sprites.get(id);
    if (s) s.hitT = performance.now();
  }
  function lunge(id, to) {
    if (me && id === me.id) { swingT = performance.now(); return; }
    const s = sprites.get(id);
    if (!s) return;
    const dx = to.x - s.bx, dz = to.z - s.bz, l = Math.hypot(dx, dz) || 1;
    s.lunge = { t0: performance.now(), dx: dx / l, dz: dz / l };
  }
  function deathAnim(e) {
    const at = v3(e.at);
    const sp = addSprite(spriteTexture({ icon: e.icon, mimic: e.mimic }), at, 1, false);
    const sz = e.boss ? 1.05 : 0.78;
    sp.scale.set(sz, sz * 1.25, 1);
    sp.material.depthTest = true; sp.material.fog = true;
    addFx(900, k => {
      sp.position.y = sz * 0.625 - k * sz * 0.6;
      sp.material.rotation = k * 1.3;
      sp.material.opacity = 1 - k;
      sp.material.color.setRGB(1, 1 - k * 0.6, 1 - k * 0.6);
    }, () => kill(sp));
    burst(at, 0x777777, 10, 0.4);
  }

  // ---------- camera e orientamento ----------
  const DV = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const DN = ['Nord', 'Est', 'Sud', 'Ovest'];
  let dir = 0, yaw = 0, yawTarget = 0, camPos = null, lastDepth = null, lastTurnMine = false, lastTurnAt = 0;
  function bestDir() {
    let best = 0, bl = -1;
    for (let d = 0; d < 4; d++) {
      let l = 0;
      while (l < 12 && walkable(me.x + DV[d][0] * (l + 1), me.y + DV[d][1] * (l + 1))) l++;
      if (l > bl) { bl = l; best = d; }
    }
    return best;
  }
  function setDir(d) {
    let diff = ((d - dir) % 4 + 4) % 4;
    if (diff === 3) diff = -1;
    dir = (d + 4) % 4;
    yawTarget += -diff * Math.PI / 2;
    $('#compass').textContent = `🧭 ${DN[dir]}`;
  }
  function faceNearestEnemy() {
    const ms = S.monsters.filter(m => m.awake);
    if (!ms.length) return;
    const [f0, f1] = DV[dir];
    const inFront = ms.some(m => { const a = (m.x - me.x) * f0 + (m.y - me.y) * f1; return a > 0 && Math.abs((m.x - me.x) * f1 - (m.y - me.y) * f0) <= a + 1; });
    if (inFront) return;
    ms.sort((a, b) => cheb(me, a) - cheb(me, b));
    const dx = ms[0].x - me.x, dy = ms[0].y - me.y;
    setDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
  }
  function doAction(a) {
    const now = performance.now();
    if (a === 'tl' || a === 'tr' || a === 'u') {
      if (now - lastTurnAt < 140) return;
      lastTurnAt = now;
      setDir(dir + (a === 'tl' ? -1 : a === 'tr' ? 1 : 2));
      return;
    }
    const f = DV[dir], r = DV[(dir + 1) % 4];
    const v = a === 'f' ? f : a === 'b' ? [-f[0], -f[1]] : a === 'r' ? r : [-r[0], -r[1]];
    move(v[0], v[1]);
  }

  // ---------- ciclo di rendering ----------
  let t0 = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    if (!V3.active || !S || !me) return;
    const dt = Math.min(0.1, (now - t0) / 1000); t0 = now;
    const k = 1 - Math.pow(0.0005, dt);
    const f = DV[dir];
    const tx = me.x + 0.5 - f[0] * 0.28, tz = me.y + 0.5 - f[1] * 0.28;
    if (!camPos) camPos = { x: tx, z: tz };
    const ddx = (tx - camPos.x) * k, ddz = (tz - camPos.z) * k;
    camPos.x += ddx; camPos.z += ddz;
    bobPhase += Math.hypot(ddx, ddz) * 9;
    yaw += (yawTarget - yaw) * Math.min(1, k * 1.3);
    const down = me.hp <= 0;
    let sx = 0, sy = 0;
    const sk = (now - shakeT) / 320;
    if (sk < 1) { sx = (R() - 0.5) * 0.06 * (1 - sk); sy = (R() - 0.5) * 0.06 * (1 - sk); }
    camera.position.set(camPos.x + sx, (down ? 0.18 : 0.52 + Math.sin(now / 900) * 0.004 - Math.abs(Math.sin(bobPhase)) * 0.025) + sy, camPos.z);
    camera.rotation.set(down ? 0.25 : 0, yaw, down ? 0.4 : 0);
    torch.position.set(camPos.x + f[0] * 0.2, 0.62, camPos.z + f[1] * 0.2);
    torch.intensity = 1.6 + Math.sin(now / 90) * 0.06 + Math.sin(now / 37) * 0.04;

    // armi in mano
    handR.visible = handL.visible = !down && !me.dead;
    const sw = (now - swingT) / 300, s1 = sw < 1 ? Math.sin(sw * Math.PI) : 0;
    const bx = Math.sin(bobPhase) * 0.012, by = -Math.abs(Math.cos(bobPhase)) * 0.02;
    handR.position.set(0.27 - s1 * 0.16 + bx, -0.21 + by + s1 * 0.07, -0.5);
    handR.material.rotation = -0.35 + s1 * 1.3;
    handR.scale.setScalar(0.26 + s1 * 0.04);
    handL.position.set(-0.29 + bx, -0.23 + by, -0.52);
    const isTorch = HANDS[handCls] && HANDS[handCls][1] === '🔥';
    handL.scale.setScalar(isTorch ? 0.2 + Math.sin(now / 70) * 0.008 : 0.22);
    handL.material.rotation = 0.25;

    // mostri e compagni
    for (const s of sprites.values()) {
      const mx = (s.tx - s.bx) * k, mz = (s.tz - s.bz) * k;
      if (Math.abs(s.tx - s.bx) + Math.abs(s.tz - s.bz) > 0.04) s.walkT = now;
      s.bx += mx; s.bz += mz;
      let ox = 0, oz = 0;
      if (s.lunge) {
        const q = (now - s.lunge.t0) / 320;
        if (q >= 1) s.lunge = null; else { const a = Math.sin(q * Math.PI) * 0.4; ox = s.lunge.dx * a; oz = s.lunge.dz * a; }
      }
      const hit = now - s.hitT < 280;
      if (hit) { ox += Math.sin(now / 18) * 0.05; }
      s.spr.material.color.setRGB(1, hit ? 0.3 : 1, hit ? 0.3 : 1);
      const walking = now - s.walkT < 160;
      s.spr.material.rotation = walking ? Math.sin(now / 65 + s.seed) * 0.14 : s.spr.material.rotation * 0.85;
      const breathe = s.live ? 1 + Math.sin(now / 420 + s.seed) * 0.03 : 1;
      s.spr.scale.set(s.size * (2 - breathe), s.size * 1.25 * breathe, 1);
      let y = s.size * 0.625 * breathe + 0.01;
      if (walking) y += Math.abs(Math.sin(now / 65 + s.seed)) * 0.05;
      else if (s.awake && s.live) y += Math.abs(Math.sin(now / 300 + s.seed)) * 0.02;
      if (s.item) y += 0.05 + Math.sin(now / 500 + s.seed) * 0.03;
      s.spr.position.set(s.bx + ox, y, s.bz + oz);
    }
    for (const d of doors.values()) {
      if (Math.abs(d.target - d.angle) > 0.001) { d.angle += (d.target - d.angle) * Math.min(1, dt * 5); d.pivot.rotation.y = d.angle; }
    }
    for (const c of chests.values()) {
      const tg = c.open ? -1.9 : 0;
      c.angle += (tg - c.angle) * Math.min(1, dt * 6);
      c.lid.rotation.x = c.angle;
      if (c.glint) { c.glint.visible = !c.open; c.glint.material.opacity = 0.4 + Math.sin(now / 300) * 0.3; }
    }
    // polvere
    dust.position.set(camPos.x, 0, camPos.z);
    for (let i = 0; i < DUSTN; i++) {
      let y = dustPos[i * 3 + 1] + dt * 0.03;
      if (y > 1) y = 0;
      dustPos[i * 3 + 1] = y;
      dustPos[i * 3] += Math.sin(now / 2000 + i) * dt * 0.02;
    }
    dustGeo.attributes.position.needsUpdate = true;
    // effetti
    for (let i = fxList.length - 1; i >= 0; i--) {
      const e = fxList[i], q = (now - e.t0) / e.dur;
      if (q < 0) continue;
      if (q >= 1) { e.step(1); if (e.end) e.end(); fxList.splice(i, 1); }
      else e.step(q);
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  function fit() {
    const r = wrap.getBoundingClientRect();
    if (!r.width) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(fit).observe(wrap);

  // ---------- puntamento con il mouse ----------
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
  function pick(e) {
    if (!S || !me) return null;
    const r = gl.getBoundingClientRect();
    v2.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(v2, camera);
    const hw = ray.intersectObject(walls);
    const wallD = hw.length ? hw[0].distance : 1e9;
    const hits = ray.intersectObjects([...sprites.values()].map(s => s.spr).concat([...chests.values()].map(c => c.group), [...doors.values()].map(d => d.mesh)), true);
    if (hits.length && hits[0].distance < wallD + 0.01) return hits[0].object.userData.tile;
    const hf = ray.intersectObject(floors);
    if (hf.length && hf[0].distance < wallD) { const i = floorTile[hf[0].instanceId]; return { x: i % S.W, y: (i / S.W) | 0 }; }
    return null;
  }
  gl.addEventListener('click', e => { const t = pick(e); if (t) clickTile(t.x, t.y); });
  gl.addEventListener('mousemove', e => hoverAt(pick(e)));
  gl.addEventListener('mouseleave', () => hoverAt(null));

  // ---------- API usata da client.js ----------
  let pref = true;
  try { pref = localStorage.getItem('cripte_view') !== '2d'; } catch (e) {}
  const btn = $('#viewBtn');
  btn.classList.remove('hidden');
  function setActive(on) {
    V3.active = on;
    wrap.classList.toggle('v3', on);
    btn.textContent = on ? '🗺️ Mappa' : '🧊 Vista 3D';
    try { localStorage.setItem('cripte_view', on ? '3d' : '2d'); } catch (e) {}
    camX = null;
    resize(); fit();
    if (on && S && me) { mapKey = ''; V3.update(); }
  }
  btn.addEventListener('click', () => setActive(!V3.active));

  window.V3 = {
    active: false,
    update() {
      if (!S || !me) return;
      if (S.depth !== lastDepth) {
        clearLevel();
        camPos = null; lastDepth = S.depth; mapKey = '';
        dir = bestDir(); yaw = yawTarget = -dir * Math.PI / 2;
        $('#compass').textContent = `🧭 ${DN[dir]}`;
      }
      if (handCls !== me.cls) setHands(me.cls);
      if (S.map !== mapKey) { mapKey = S.map; rebuild(); }
      const mine = isMyTurn();
      if (mine && !lastTurnMine) faceNearestEnemy();
      lastTurnMine = mine;
      recolor();
      syncSprites();
      syncChests();
    },
    fx(e) {
      if (!S || !me) return;
      switch (e.type) {
        case 'atk': {
          const from = pos3(e.fid, e.from), to = pos3(e.tid, e.to);
          const col = { fire: 0xff7a2a, missile: 0xb07aff, radiant: 0xfff0a0, arrow: 0xd8c8a8 }[e.fx] || 0xff4040;
          const impact = () => {
            if (e.hit) {
              hitReact(e.tid);
              burst(to, e.fx === 'melee' ? 0xff3030 : col, e.crit ? 16 : 8);
              floatText(to, e.crit ? `${e.dmg}!` : `${e.dmg}`, e.crit ? '#ffd84a' : '#ff5a4a', e.crit ? 1.5 : 1.1);
            } else floatText(to, 'mancato', '#d0d0d0', 0.8);
          };
          if (me && e.fid === me.id) swingT = performance.now();
          if (e.fx === 'melee') { lunge(e.fid, to); setTimeout(impact, 150); }
          else if (e.fx === 'radiant') { column(to, col); setTimeout(impact, 280); }
          else if (e.fx === 'missile') { for (let i = 0; i < 3; i++) projectile(from, to, col, 0.16, 280, i === 2 ? impact : null, i * 90); }
          else projectile(from, to, col, e.fx === 'arrow' ? 0.1 : 0.3, 300, impact);
          break;
        }
        case 'dmg': { const at = pos3(e.tid, e.at); hitReact(e.tid); floatText(at, `${e.dmg}`, '#ff5a4a', 1.1); if (e.trap) burst(at, 0xff3020, 10); break; }
        case 'aoe': {
          const at = v3(e.at);
          if (e.fx === 'fireball') projectile(pos3(me.id, e.from), at, 0xff8a30, 0.35, 380, () => { sphere(at, 0xff6a20, e.r, 700); shakeT = performance.now(); });
          else sphere(e.fx === 'breath' ? v3(e.from) : at, e.fx === 'thunder' ? 0x8ab4ff : 0xff6a20, e.r, 650);
          break;
        }
        case 'heal': { const at = pos3(e.tid, e.at); floatText(at, `+${e.amount}`, '#6be08f', 1.1); sparkles(at, 0x6be08f); break; }
        case 'die': deathAnim(e); break;
        case 'chest': sparkles(v3(e.at), 0xffd84a, e.rich ? 20 : 10); break;
        case 'loot': {
          const at = pos3(me.id, e.at);
          const sp = addSprite(spriteTexture({ icon: e.icon, noShadow: true, small: true }), at, 0.35, false);
          sp.material.depthTest = false;
          addFx(1400, q => { sp.position.y = 0.3 + q * 0.5; sp.material.opacity = q < 0.8 ? 1 : (1 - q) * 5; sp.material.rotation = Math.sin(q * 12) * 0.2; }, () => kill(sp));
          sparkles(at, 0xffd84a, 16);
          break;
        }
        case 'pickup': sparkles(v3(e.at), 0xffd84a, 6); break;
        case 'mimic': burst(v3(e.at), 0xff3030, 20, 0.7); shakeT = performance.now(); break;
        case 'lvl': { const at = pos3(e.id, e.at); sparkles(at, 0xffd84a, 24); floatText(at, 'LIVELLO SU!', '#f2c66d', 1.3); break; }
        case 'lockfail': floatText(v3(e.at), 'chiusa!', '#d0d0d0', 0.8); break;
      }
    },
    key(e) {
      const k = e.key.toLowerCase(), c = e.code;
      let a = null;
      if (k === 'w' || k === 'arrowup' || c === 'Numpad8') a = 'f';
      else if (k === 's' || k === 'arrowdown' || c === 'Numpad2') a = 'b';
      else if (k === 'a' || c === 'Numpad7') a = 'l';
      else if (k === 'd' || c === 'Numpad9') a = 'r';
      else if (k === 'q' || k === 'arrowleft' || c === 'Numpad4') a = 'tl';
      else if (k === 'e' || k === 'arrowright' || c === 'Numpad6') a = 'tr';
      else if (k === 'z' || c === 'Numpad1' || c === 'Numpad3') a = 'u';
      if (!a) return false;
      e.preventDefault();
      doAction(a);
      return true;
    },
    dpad(dx, dy) {
      const a = dy === -1 && dx === 0 ? 'f' : dy === 1 && dx === 0 ? 'b' : dy === 0 ? (dx < 0 ? 'tl' : 'tr') : dy === -1 ? (dx < 0 ? 'l' : 'r') : 'u';
      doAction(a);
    },
  };
  V3._camera = camera;
  setActive(pref);
})();
