/* ===== game.js — редактор аватара, арена, физика, Gears, камера, мультиплеер ===== */
(function () {
  'use strict';

  const V3 = THREE.Vector3;
  const PI = Math.PI;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const normAngle = (d) => ((d + PI) % (PI * 2) + PI * 2) % (PI * 2) - PI;
  const lerpAngle = (a, b, t) => a + normAngle(b - a) * t;
  const stepAngle = (a, b, m) => a + clamp(normAngle(b - a), -m, m);

  function lsGet(k, def) { try { const v = localStorage.getItem(k); return v === null ? def : v; } catch (e) { return def; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }

  /* =====================================================================
     TIX + СКИН + НИК
  ===================================================================== */
  let tix = parseInt(lsGet('bloxy_tix', '0'), 10) || 0;
  function showTix() { $('#tixCount').textContent = tix; $('#tixHudCount').textContent = tix; }
  function addTix(n) { tix += n; lsSet('bloxy_tix', String(tix)); showTix(); }
  showTix();

  function cloneSkin(s) { return JSON.parse(JSON.stringify(s)); }
  function loadSkin() {
    const s = cloneSkin(window.DEFAULT_SKIN);
    try {
      const o = JSON.parse(lsGet('bloxy_skin', 'null'));
      if (o) {
        Object.assign(s.colors, o.colors || {});
        ['hat', 'face', 'shirt', 'capDir'].forEach((k) => { if (o[k]) s[k] = o[k]; });
      }
    } catch (e) { /* ignore */ }
    return s;
  }
  let skin = loadSkin();

  const nickInput = $('#nickInput');
  nickInput.value = lsGet('bloxy_nick', 'Guest ' + (1000 + Math.floor(Math.random() * 9000)));

  /* =====================================================================
     ПРЕВЬЮ ПЕРСОНАЖА + КАСТОМАЙЗЕР
  ===================================================================== */
  const pCanvas = $('#previewCanvas');
  const pRenderer = new THREE.WebGLRenderer({ canvas: pCanvas, antialias: true });
  pRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  pRenderer.setSize(280, 340, false);
  pRenderer.shadowMap.enabled = true;
  pRenderer.shadowMap.type = THREE.PCFShadowMap;
  const pScene = new THREE.Scene();
  pScene.background = new THREE.Color('#9fd0f5');
  pScene.add(new THREE.HemisphereLight(0xdfefff, 0x888866, 0.7));
  const pLight = new THREE.DirectionalLight(0xffffff, 0.8);
  pLight.position.set(6, 12, 10); pLight.castShadow = true;
  pLight.shadow.camera.left = -6; pLight.shadow.camera.right = 6; pLight.shadow.camera.top = 8; pLight.shadow.camera.bottom = -4;
  pScene.add(pLight);
  const pCam = new THREE.PerspectiveCamera(35, 280 / 340, 0.1, 100);
  pCam.position.set(0, 3.6, 14); pCam.lookAt(0, 2.6, 0);
  const pPlate = Tex.makeBlock(8, 0.5, 8, '#4fa03f'); pPlate.position.y = -0.25; pScene.add(pPlate);
  let previewChar = new RobloxChar(skin);
  pScene.add(previewChar.group);
  let pYaw = 0.45, pYawTarget = null, pDrag = false, pLastX = 0;

  pCanvas.addEventListener('mousedown', (e) => { pDrag = true; pLastX = e.clientX; pYawTarget = null; });
  window.addEventListener('mouseup', () => { pDrag = false; });
  window.addEventListener('mousemove', (e) => { if (pDrag) { pYaw += (e.clientX - pLastX) * 0.012; pLastX = e.clientX; } });
  pCanvas.addEventListener('touchstart', (e) => { pDrag = true; pLastX = e.touches[0].clientX; pYawTarget = null; }, { passive: true });
  pCanvas.addEventListener('touchmove', (e) => { if (pDrag) { pYaw += (e.touches[0].clientX - pLastX) * 0.012; pLastX = e.touches[0].clientX; } }, { passive: true });
  pCanvas.addEventListener('touchend', () => { pDrag = false; });

  function renderPreview(dt) {
    if (pYawTarget !== null) { pYaw = lerpAngle(pYaw, pYawTarget, 1 - Math.exp(-10 * dt)); }
    previewChar.group.rotation.y = pYaw;
    pRenderer.render(pScene, pCam);
  }

  let curPart = 'head';
  function syncCustomizerUI() {
    $$('.swatch').forEach((s) => s.classList.toggle('selected', s.dataset.color.toLowerCase() === String(skin.colors[curPart]).toLowerCase()));
    $$('.part-btn').forEach((b) => b.classList.toggle('active', b.dataset.part === curPart));
    $$('.opt[data-hat]').forEach((o) => o.classList.toggle('active', o.dataset.hat === skin.hat));
    $$('.opt[data-face]').forEach((o) => o.classList.toggle('active', o.dataset.face === skin.face));
    $$('.opt[data-shirt]').forEach((o) => o.classList.toggle('active', o.dataset.shirt === skin.shirt));
    const cb = $('#capDirBtn');
    cb.dataset.dir = skin.capDir;
    cb.textContent = skin.capDir === 'back' ? 'Cap: bill backward' : 'Cap: bill forward';
  }
  function applySkin() {
    lsSet('bloxy_skin', JSON.stringify(skin));
    previewChar.setSkin(skin);
    syncCustomizerUI();
  }

  $$('.tab-btn').forEach((b) => b.addEventListener('click', () => {
    Sfx.click();
    $$('.tab-btn').forEach((x) => x.classList.toggle('active', x === b));
    $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + b.dataset.tab));
    if (b.dataset.tab === 'faces' || b.dataset.tab === 'shirts') pYawTarget = 0;
    else if (b.dataset.tab === 'hats') pYawTarget = 0.5;
  }));
  $$('.part-btn').forEach((b) => b.addEventListener('click', () => { Sfx.click(); curPart = b.dataset.part; syncCustomizerUI(); }));
  $$('.swatch').forEach((s) => s.addEventListener('click', () => { Sfx.click(); skin.colors[curPart] = s.dataset.color; applySkin(); }));
  $$('.opt[data-hat]').forEach((o) => o.addEventListener('click', () => { Sfx.click(); skin.hat = o.dataset.hat; applySkin(); }));
  $$('.opt[data-face]').forEach((o) => o.addEventListener('click', () => { Sfx.click(); skin.face = o.dataset.face; applySkin(); }));
  $$('.opt[data-shirt]').forEach((o) => o.addEventListener('click', () => { Sfx.click(); skin.shirt = o.dataset.shirt; applySkin(); }));
  $('#capDirBtn').addEventListener('click', () => { Sfx.click(); skin.capDir = skin.capDir === 'back' ? 'front' : 'back'; applySkin(); });
  $('#noobBtn').addEventListener('click', () => { Sfx.click(); skin.colors = cloneSkin(window.DEFAULT_SKIN).colors; applySkin(); });
  syncCustomizerUI();

  /* =====================================================================
     ИГРОВОЙ МИР
  ===================================================================== */
  const gameCanvas = $('#gameCanvas');
  const chatInput = $('#chatInput'), chatLog = $('#chatLog'), chatBox = $('#chatBox');
  let renderer = null, scene = null, camera = null, sun = null;
  let worldBuilt = false;
  const solids = [];   // THREE.Box3 (статика + стены Trowel)
  const trusses = [];  // триггеры лазания
  let bigBall = null;

  const SPAWN_XZ = [[0, 0], [8, 6], [-8, 6], [8, -6], [-8, -6], [0, 12], [0, -12]];
  const wallBrickGeo = new THREE.BoxGeometry(2, 2, 1);
  let wallMats = null;
  const ballGeo = new THREE.SphereGeometry(0.55, 14, 10);
  const ballMat = new THREE.MeshLambertMaterial({ color: '#e02a1c', flatShading: true });

  function addBlock(x, baseY, z, w, h, d, color, solid) {
    const m = Tex.makeBlock(w, h, d, color);
    m.position.set(x, baseY + h / 2, z);
    scene.add(m);
    if (solid !== false) solids.push(new THREE.Box3(new V3(x - w / 2, baseY, z - d / 2), new V3(x + w / 2, baseY + h, z + d / 2)));
    return m;
  }

  function addTruss(cx, baseY, cz, h, axis) {
    const w = axis === 'z' ? 2 : 1, d = axis === 'z' ? 1 : 2;
    const tex = Tex.trussTexture(); tex.repeat.set(2, h);
    const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.4 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(cx, baseY + h / 2, cz);
    scene.add(m);
    trusses.push(new THREE.Box3(new V3(cx - w / 2 - 0.5, baseY, cz - d / 2 - 0.5), new V3(cx + w / 2 + 0.5, baseY + h, cz + d / 2 + 0.5)));
  }

  function buildWorld() {
    if (worldBuilt) return;
    worldBuilt = true;
    scene.background = Tex.skybox();
    scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x8a8a6a, 0.6));
    sun = new THREE.DirectionalLight(0xffffff, 0.75);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 250;
    sun.shadow.bias = -0.0006;
    scene.add(sun, sun.target);

    // Baseplate
    const base = addBlock(0, -2, 0, 200, 2, 200, '#4fa03f');
    base.castShadow = false;
    // Дорожки
    addBlock(0, 0, 0, 180, 0.2, 10, '#c9b98c').castShadow = false;
    addBlock(0, 0, 0, 10, 0.2, 180, '#c9b98c').castShadow = false;

    // SpawnLocation-плиты
    const sideMat = new THREE.MeshLambertMaterial({ color: '#8c8c8c', flatShading: true });
    const topMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true, map: Tex.spawnTexture() });
    SPAWN_XZ.forEach((p) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(6, 1, 6), [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
      m.position.set(p[0], 0.5, p[1]); m.castShadow = true; m.receiveShadow = true; scene.add(m);
      solids.push(new THREE.Box3(new V3(p[0] - 3, 0, p[1] - 3), new V3(p[0] + 3, 1, p[1] + 3)));
    });

    // Башня из разноцветных кирпичей + Truss
    addBlock(0, 0, -45, 16, 6, 16, '#c4281c');
    addBlock(0, 6, -43, 12, 6, 12, '#0d69ac');
    addBlock(0, 12, -41, 8, 6, 8, '#f5cd30');
    addTruss(0, 0, -36.5, 18.6, 'z');

    // Мостик между двумя столбами
    addBlock(-30, 0, -10, 8, 10, 8, '#0d69ac');
    addBlock(-30, 0, 30, 8, 10, 8, '#c4281c');
    addBlock(-30, 9, 10, 4, 1, 32, '#a3a2a5');
    addTruss(-25.5, 0, -10, 10.6, 'x');
    addTruss(-25.5, 0, 30, 10.6, 'x');

    // Лестница на платформу
    addBlock(45, 0, -20, 12, 6, 12, '#a4bd47');
    const stepColors = ['#c4281c', '#f5cd30', '#0d69ac', '#cc8e69', '#f2f3f3', '#a4bd47'];
    for (let i = 0; i < 6; i++) addBlock(28 + i * 2 + 1 - 1, 0, -20, 2, i + 1, 6, stepColors[i]);

    // Укрытия
    [
      [18, -8, 8, 4, 2, '#a3a2a5'], [-18, -8, 8, 4, 2, '#a3a2a5'], [18, 18, 2, 4, 8, '#c4281c'],
      [-18, 18, 2, 4, 8, '#0d69ac'], [30, 10, 4, 4, 4, '#f5cd30'], [-55, -30, 4, 6, 4, '#a4bd47'],
      [55, 30, 6, 3, 6, '#cc8e69'], [0, 35, 10, 3, 2, '#a3a2a5'], [-65, 10, 2, 4, 10, '#c4281c'],
      [65, -10, 2, 4, 10, '#0d69ac'], [0, -70, 14, 4, 2, '#111111']
    ].forEach((c) => addBlock(c[0], 0, c[1], c[2], c[3], c[4], c[5]));

    // Большой красный шар
    const bm = new THREE.Mesh(new THREE.SphereGeometry(4, 18, 14), new THREE.MeshLambertMaterial({ color: '#d12a1c', flatShading: true }));
    bm.castShadow = true; bm.receiveShadow = true; scene.add(bm);
    bigBall = { mesh: bm, pos: new V3(10, 4.2, 25), vel: new V3(), r: 4 };
    bm.position.copy(bigBall.pos);

    wallMats = Tex.studMaterials('#a3a2a5', 2, 1);

    // Пол для обломков: верх самого высокого блока под точкой смерти
    Debris.floorFn = (x, z) => {
      let best = -Infinity;
      for (const b of solids) {
        if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && b.max.y <= debrisRef && b.max.y > best) best = b.max.y;
      }
      return best;
    };
  }
  let debrisRef = 0;

  function initRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas: gameCanvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(70, 1, 0.1, 1000);
    buildWorld();
    resize();
  }
  function resize() {
    if (!renderer) return;
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  /* ---------- Физика: AABB ---------- */
  const PW = 0.9, PH = 5, STEP = 1.2, GRAV = 100, JUMP = 38, WALK = 16;
  const pos = new V3(0, 3, 0), vel = new V3();
  let onGround = false, climbing = false;

  function overlapsBox(b) {
    return pos.x + PW > b.min.x && pos.x - PW < b.max.x && pos.y + PH > b.min.y && pos.y < b.max.y &&
      pos.z + PW > b.min.z && pos.z - PW < b.max.z;
  }
  function overlapsAny() { for (const b of solids) if (overlapsBox(b)) return true; return false; }

  function resolveHoriz(axis, delta) {
    if (delta === 0) return;
    for (const b of solids) {
      if (!overlapsBox(b)) continue;
      const rise = b.max.y - pos.y;
      if (rise > 0.001 && rise <= STEP && vel.y <= 0.1) { // ступенька
        const oy = pos.y; pos.y = b.max.y + 0.001;
        if (!overlapsAny()) { vel.y = 0; continue; }
        pos.y = oy;
      }
      if (axis === 'x') pos.x = delta > 0 ? b.min.x - PW - 0.001 : b.max.x + PW + 0.001;
      else pos.z = delta > 0 ? b.min.z - PW - 0.001 : b.max.z + PW + 0.001;
    }
  }
  function moveAndCollide(dt) {
    const dx = vel.x * dt, dz = vel.z * dt, dy = vel.y * dt;
    pos.x += dx; resolveHoriz('x', dx);
    pos.z += dz; resolveHoriz('z', dz);
    pos.y += dy; onGround = false;
    for (const b of solids) {
      if (!overlapsBox(b)) continue;
      if (vel.y <= 0) { pos.y = b.max.y; onGround = true; }
      else pos.y = b.min.y - PH - 0.001;
      vel.y = 0;
    }
  }

  // Сфера против AABB; возвращает нормаль контакта или null
  function sphereVsBox(p, r, box, v, rest) {
    const cx = clamp(p.x, box.min.x, box.max.x), cy = clamp(p.y, box.min.y, box.max.y), cz = clamp(p.z, box.min.z, box.max.z);
    let dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r * r) return null;
    let nx, ny, nz;
    if (d2 > 1e-9) {
      const d = Math.sqrt(d2); nx = dx / d; ny = dy / d; nz = dz / d;
      const pen = r - d; p.x += nx * pen; p.y += ny * pen; p.z += nz * pen;
    } else { // центр внутри блока
      const ds = [p.x - box.min.x, box.max.x - p.x, p.y - box.min.y, box.max.y - p.y, p.z - box.min.z, box.max.z - p.z];
      let mi = 0; for (let i = 1; i < 6; i++) if (ds[i] < ds[mi]) mi = i;
      nx = ny = nz = 0;
      if (mi === 0) { nx = -1; p.x = box.min.x - r; } else if (mi === 1) { nx = 1; p.x = box.max.x + r; }
      else if (mi === 2) { ny = -1; p.y = box.min.y - r; } else if (mi === 3) { ny = 1; p.y = box.max.y + r; }
      else if (mi === 4) { nz = -1; p.z = box.min.z - r; } else { nz = 1; p.z = box.max.z + r; }
    }
    const vn = v.x * nx + v.y * ny + v.z * nz;
    if (vn < 0) { v.x -= (1 + rest) * vn * nx; v.y -= (1 + rest) * vn * ny; v.z -= (1 + rest) * vn * nz; }
    return { x: nx, y: ny, z: nz, impact: -vn };
  }

  /* ---------- Состояние игрока ---------- */
  let socket = null, myId = null, ready = false;
  let myChar = null, myName = 'Player', maxHp = 100, hp = 100, dead = false, voidSent = false;
  let faceRot = 0, camYaw = 0, camPitch = 0.35, camDist = 14, firstPerson = false;
  let slot = 0, boostUntil = 0, lungeT = 0, stepT = 0, lastSend = 0, lastSwordClick = 0;
  const cd = { sword: 0, lunge: 0, ball: 0, wall: 0, cola: 0 };
  const keys = {};
  let rmb = false;
  const remotes = new Map();
  const balls = new Map();
  const walls = new Map();
  let mode = 'menu';

  function distVol(p) {
    const d = Math.hypot(p.x - pos.x, p.y - pos.y, p.z - pos.z);
    return clamp(1 - d / 70, 0, 1);
  }

  /* ---------- UI helpers ---------- */
  function updateHealth() {
    const pct = clamp(hp / maxHp, 0, 1) * 100;
    $('#healthFill').style.width = pct + '%';
    $('#healthText').textContent = 'Health ' + Math.ceil(hp);
  }
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 1800);
  }
  function addChat(name, color, text, sys) {
    const d = document.createElement('div'); d.className = 'msg' + (sys ? ' sys' : '');
    if (name) {
      const b = document.createElement('b'); b.textContent = name + ': '; b.style.color = color || '#fff'; d.appendChild(b);
    }
    d.appendChild(document.createTextNode(text));
    chatLog.appendChild(d);
    while (chatLog.children.length > 60) chatLog.removeChild(chatLog.firstChild);
    chatLog.scrollTop = chatLog.scrollHeight;
  }
  function setSlot(n) {
    slot = n;
    $$('#hotbar .slot').forEach((s) => s.classList.toggle('active', parseInt(s.dataset.slot, 10) === slot));
    if (myChar) myChar.setHolding(slot);
  }
  function toggleSlot(n) { setSlot(slot === n ? 0 : n); }

  /* ---------- Удалённые игроки ---------- */
  function addRemote(p) {
    if (remotes.has(p.id)) return;
    const char = new RobloxChar(p.skin, p.name);
    char.group.position.set(p.pos[0], p.pos[1], p.pos[2]);
    char.group.rotation.y = p.rot || 0;
    scene.add(char.group);
    remotes.set(p.id, {
      id: p.id, char, name: p.name, nickColor: p.nickColor,
      pos: new V3(p.pos[0], p.pos[1], p.pos[2]), tPos: new V3(p.pos[0], p.pos[1], p.pos[2]),
      rot: p.rot || 0, tRot: p.rot || 0, anim: 'idle', hold: 0, hp: p.hp, dead: !!p.dead, stepT: 0
    });
    if (p.dead) char.group.visible = false;
  }
  function removeRemote(id) {
    const r = remotes.get(id); if (!r) return;
    r.char.dispose(); remotes.delete(id);
  }

  /* ---------- Стены Trowel ---------- */
  function buildWall(d) {
    if (walls.has(d.id)) return;
    const g = new THREE.Group();
    for (let ix = -1; ix <= 1; ix++) for (let iy = 0; iy < 3; iy++) {
      const m = new THREE.Mesh(wallBrickGeo, wallMats);
      m.position.set(ix * 2, -2 + iy * 2, 0); m.castShadow = true; m.receiveShadow = true; g.add(m);
    }
    g.position.set(d.pos[0], d.pos[1], d.pos[2]);
    g.rotation.y = Math.abs(d.rot) > 1 ? PI / 2 : 0;
    scene.add(g);
    const hx = Math.abs(d.rot) > 1 ? 0.5 : 3, hz = Math.abs(d.rot) > 1 ? 3 : 0.5;
    const box = new THREE.Box3(new V3(d.pos[0] - hx, d.pos[1] - 3, d.pos[2] - hz), new V3(d.pos[0] + hx, d.pos[1] + 3, d.pos[2] + hz));
    box.wallId = d.id;
    solids.push(box);
    walls.set(d.id, { group: g, box });
  }
  function removeWall(id) {
    const w = walls.get(id); if (!w) return;
    scene.remove(w.group);
    const i = solids.indexOf(w.box); if (i >= 0) solids.splice(i, 1);
    walls.delete(id);
  }

  /* ---------- Superball ---------- */
  function spawnBall(d) {
    const mesh = new THREE.Mesh(ballGeo, ballMat); mesh.castShadow = true; scene.add(mesh);
    balls.set(d.id, {
      id: d.id, owner: d.owner, mesh, age: 0, sndT: 0, hit: new Set(),
      pos: new V3(d.pos[0], d.pos[1], d.pos[2]), vel: new V3(d.vel[0], d.vel[1], d.vel[2])
    });
  }
  function updateBalls(dt) {
    balls.forEach((b, id) => {
      b.age += dt; b.sndT -= dt;
      const sub = 3, h = dt / sub;
      for (let s = 0; s < sub; s++) {
        b.vel.y -= 60 * h;
        b.pos.addScaledVector(b.vel, h);
        for (const box of solids) {
          const n = sphereVsBox(b.pos, 0.55, box, b.vel, 0.85);
          if (n && n.impact > 6 && b.sndT <= 0) { Sfx.boing(distVol(b.pos) * 0.8); b.sndT = 0.12; }
        }
      }
      // Попадание: сообщает клиент владельца мяча
      if (b.owner === myId) {
        remotes.forEach((r) => {
          if (r.dead || b.hit.has(r.id)) return;
          const dx = b.pos.x - r.pos.x, dz = b.pos.z - r.pos.z;
          if (dx * dx + dz * dz < 1.5 * 1.5 && b.pos.y > r.pos.y - 0.3 && b.pos.y < r.pos.y + PH + 0.3) {
            b.hit.add(r.id);
            socket.emit('ballHit', { ballId: b.id, target: r.id });
            b.vel.multiplyScalar(0.6);
          }
        });
      }
      b.mesh.position.copy(b.pos);
      if (b.age > 8 || b.pos.y < -60) { scene.remove(b.mesh); balls.delete(id); }
    });
  }

  /* ---------- Большой шар ---------- */
  function updateBigBall(dt) {
    const b = bigBall; if (!b) return;
    const sub = 2, h = dt / sub;
    for (let s = 0; s < sub; s++) {
      b.vel.y -= 80 * h;
      b.pos.addScaledVector(b.vel, h);
      let grounded = false;
      for (const box of solids) {
        const n = sphereVsBox(b.pos, b.r, box, b.vel, 0.45);
        if (n) { if (n.y > 0.5) grounded = true; if (n.impact > 10) Sfx.boing(distVol(b.pos) * 0.6); }
      }
      if (grounded) { const f = Math.max(0, 1 - 0.5 * h); b.vel.x *= f; b.vel.z *= f; }
      else { b.vel.x *= 1 - 0.05 * h; b.vel.z *= 1 - 0.05 * h; }
      // Пинок игроком
      if (!dead) {
        const dx = b.pos.x - pos.x, dz = b.pos.z - pos.z, d = Math.hypot(dx, dz);
        if (d < b.r + PW && pos.y < b.pos.y + b.r && pos.y + PH > b.pos.y - b.r) {
          const nx = dx / (d || 1), nz = dz / (d || 1);
          b.pos.x = pos.x + nx * (b.r + PW); b.pos.z = pos.z + nz * (b.r + PW);
          const psp = Math.hypot(vel.x, vel.z);
          const along = b.vel.x * nx + b.vel.z * nz;
          const want = psp * 1.3 + 6;
          if (along < want) {
            b.vel.x += nx * (want - along); b.vel.z += nz * (want - along); b.vel.y += 3;
            Sfx.hit(0.5);
          }
        }
      }
    }
    if (b.pos.y < -60) { b.pos.set(10, 10, 25); b.vel.set(0, 0, 0); }
    b.mesh.position.copy(b.pos);
    b.mesh.rotation.z -= b.vel.x * dt / b.r; b.mesh.rotation.x += b.vel.z * dt / b.r;
  }

  /* =====================================================================
     СЕТЬ
  ===================================================================== */
  function connect() {
    socket = io({ forceNew: true });
    socket.on('connect', () => socket.emit('join', { name: myName, skin, tix }));

    socket.on('init', (d) => {
      myId = d.id; maxHp = d.maxHp || 100; hp = d.self.hp;
      pos.set(d.self.pos[0], d.self.pos[1], d.self.pos[2]); vel.set(0, 0, 0);
      if (myChar) myChar.dispose();
      myChar = new RobloxChar(skin);
      scene.add(myChar.group);
      setSlot(0);
      d.players.forEach(addRemote);
      d.walls.forEach(buildWall);
      updateHealth(); ready = true; dead = false; voidSent = false;
      $('#respawnMsg').classList.add('hidden');
      addChat(null, null, 'Welcome to Bloxy, ' + myName + '!', true);
    });
    socket.on('playerJoined', (p) => { addRemote(p); addChat(null, null, p.name + ' joined the game.', true); });
    socket.on('playerLeft', (d) => {
      const r = remotes.get(d.id); if (r) addChat(null, null, r.name + ' left the game.', true);
      removeRemote(d.id);
    });
    socket.on('state', (s) => {
      const r = remotes.get(s.id); if (!r) return;
      r.tPos.set(s.pos[0], s.pos[1], s.pos[2]); r.tRot = s.rot;
      if (r.anim !== 'jump' && s.anim === 'jump') Sfx.jump(distVol(r.pos) * 0.7);
      r.anim = s.anim;
      if (r.hold !== s.hold) { r.hold = s.hold; r.char.setHolding(s.hold); }
    });
    socket.on('skin', (d) => { const r = remotes.get(d.id); if (r) r.char.setSkin(d.skin); });

    socket.on('attack', (d) => {
      if (d.id === myId) return;
      const r = remotes.get(d.id); if (!r || r.dead) return;
      const v = distVol(r.pos);
      if (d.type === 'lunge') { r.char.lunge(); Sfx.lunge(v); } else { r.char.swing(); Sfx.swoosh(v); }
    });
    socket.on('ballThrown', (d) => {
      spawnBall(d);
      if (d.owner !== myId) {
        const r = remotes.get(d.owner);
        if (r) { r.char.throwBall(); Sfx.swoosh(distVol(r.pos) * 0.8); }
      }
    });
    socket.on('wallBuilt', (d) => {
      buildWall(d);
      Sfx.build(distVol(new V3(d.pos[0], d.pos[1], d.pos[2])));
      if (d.owner !== myId) { const r = remotes.get(d.owner); if (r) r.char.build(); }
    });
    socket.on('wallRemoved', (d) => removeWall(d.id));
    socket.on('cola', (d) => {
      if (d.id === myId) { boostUntil = performance.now() + 8000; toast('Speed boost!'); return; }
      const r = remotes.get(d.id); if (r) { r.char.drink(); Sfx.sip(distVol(r.pos)); }
    });

    socket.on('hpUpdate', (d) => {
      if (d.id === myId) {
        const prev = hp; hp = d.hp; updateHealth();
        if (d.hp < prev) Sfx.hit(1);
      } else {
        const r = remotes.get(d.id);
        if (r) { if (d.hp < r.hp) Sfx.hit(distVol(r.pos)); r.hp = d.hp; }
      }
    });
    socket.on('playerDied', (d) => {
      const killer = d.killerId === myId ? myName : (remotes.get(d.killerId) || {}).name;
      if (d.id === myId) {
        onMyDeath();
        if (killer && d.killerId !== myId) addChat(null, null, 'You were knocked out by ' + killer + '.', true);
      } else {
        const r = remotes.get(d.id); if (!r || r.dead) return;
        r.dead = true; debrisRef = r.pos.y + PH;
        Debris.explode(scene, r.char, null);
        r.char.group.visible = false; r.char.clearBubble();
        Sfx.oof(distVol(r.pos));
        if (killer) addChat(null, null, r.name + ' was knocked out by ' + killer + '.', true);
      }
    });
    socket.on('respawn', (d) => {
      if (d.id === myId) { onMyRespawn(d); return; }
      const r = remotes.get(d.id); if (!r) return;
      r.dead = false; r.hp = d.hp;
      r.pos.set(d.pos[0], d.pos[1], d.pos[2]); r.tPos.copy(r.pos);
      r.char.group.visible = true; r.char.setHolding(0); r.hold = 0;
    });
    socket.on('tixAward', (d) => {
      addTix(d.amount); Sfx.ding(0.8);
      toast('+' + d.amount + ' Tix' + (d.reason === 'KO' ? ' (KO!)' : ''));
    });
    socket.on('chat', (d) => {
      addChat(d.name, d.nickColor, d.text);
      const ch = d.id === myId ? myChar : (remotes.get(d.id) || {}).char;
      if (ch) ch.showBubble(d.text, 6);
    });
    socket.on('leaderboard', (list) => {
      const body = $('#lbBody'); body.innerHTML = '';
      list.forEach((p) => {
        const tr = document.createElement('tr'); if (p.id === myId) tr.className = 'me';
        [[p.name, 'nameCol'], [p.tix, ''], [p.kos, ''], [p.wos, '']].forEach((c) => {
          const td = document.createElement('td'); td.textContent = c[0]; if (c[1]) td.className = c[1]; tr.appendChild(td);
        });
        body.appendChild(tr);
      });
    });
    socket.on('disconnect', () => { if (mode === 'game') toast('Disconnected from server'); ready = false; });
  }

  function onMyDeath() {
    if (dead || !myChar) return;
    dead = true; lungeT = 0; climbing = false;
    debrisRef = pos.y + PH;
    Debris.explode(scene, myChar, null);
    myChar.group.visible = false; myChar.clearBubble();
    Sfx.oof(1);
    $('#respawnMsg').classList.remove('hidden');
  }
  function onMyRespawn(d) {
    dead = false; voidSent = false; hp = d.hp; updateHealth();
    pos.set(d.pos[0], d.pos[1], d.pos[2]); vel.set(0, 0, 0);
    myChar.group.visible = true; setSlot(0);
    $('#respawnMsg').classList.add('hidden');
  }

  /* =====================================================================
     ВВОД
  ===================================================================== */
  window.addEventListener('keydown', (e) => {
    if (mode !== 'game') return;
    if (document.activeElement === chatInput) return;
    if (e.code === 'Slash' || e.code === 'Enter') { e.preventDefault(); chatInput.focus(); return; }
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    keys[e.code] = true;
    if (e.code === 'Digit1') toggleSlot(1);
    else if (e.code === 'Digit2') toggleSlot(2);
    else if (e.code === 'Digit3') toggleSlot(3);
    else if (e.code === 'Digit4') toggleSlot(4);
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; rmb = false; });

  chatInput.addEventListener('focus', () => { chatBox.classList.remove('idle'); for (const k in keys) keys[k] = false; });
  chatInput.addEventListener('blur', () => chatBox.classList.add('idle'));
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const t = chatInput.value.trim();
      if (t && socket) socket.emit('chat', t);
      chatInput.value = ''; chatInput.blur();
    } else if (e.key === 'Escape') { chatInput.value = ''; chatInput.blur(); }
    e.stopPropagation();
  });
  chatBox.classList.add('idle');

  gameCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  gameCanvas.addEventListener('mousedown', (e) => {
    if (document.activeElement === chatInput) chatInput.blur();
    if (e.button === 2) { rmb = true; return; }
    if (e.button !== 0 || dead || !ready) return;
    if (firstPerson && document.pointerLockElement !== gameCanvas) { try { gameCanvas.requestPointerLock(); } catch (_) { /* ignore */ } }
    useTool();
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 2) rmb = false; });
  window.addEventListener('mousemove', (e) => {
    if (mode !== 'game') return;
    if (rmb || document.pointerLockElement === gameCanvas) {
      camYaw -= e.movementX * 0.005;
      camPitch = clamp(camPitch + e.movementY * 0.005, -0.35, 1.4);
    }
  });
  gameCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    camDist = clamp(camDist + e.deltaY * 0.02, 0, 40);
    if (camDist >= 1.2 && document.pointerLockElement === gameCanvas) document.exitPointerLock();
  }, { passive: false });

  $$('#hotbar .slot').forEach((s) => {
    s.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); toggleSlot(parseInt(s.dataset.slot, 10)); });
  });

  /* ---------- Использование предметов ---------- */
  function facing() { return new V3(Math.sin(faceRot), 0, Math.cos(faceRot)); }

  function useTool() {
    const now = performance.now();
    if (slot === 1) { // Linked Sword
      const dbl = now - lastSwordClick < 320;
      lastSwordClick = now;
      if (dbl && now - cd.lunge > 900) {
        cd.lunge = now; socket.emit('attack', { type: 'lunge' });
        myChar.lunge(); Sfx.lunge(1); lungeT = 0.25;
      } else if (now - cd.sword > 350) {
        cd.sword = now; socket.emit('attack', { type: 'swing' });
        myChar.swing(); Sfx.swoosh(1);
      }
    } else if (slot === 2) { // Superball
      if (now - cd.ball < 700) return; cd.ball = now;
      const dir = new V3(); camera.getWorldDirection(dir);
      const o = new V3(pos.x, pos.y + 4, pos.z).addScaledVector(dir, 2);
      const v = dir.clone().multiplyScalar(65); v.y += 12;
      socket.emit('throwBall', { pos: [o.x, o.y, o.z], vel: [v.x, v.y, v.z] });
      myChar.throwBall(); Sfx.swoosh(0.8);
    } else if (slot === 3) { // Trowel
      if (now - cd.wall < 1200) return; cd.wall = now;
      const f = facing();
      const x = pos.x + f.x * 5, z = pos.z + f.z * 5;
      const rot = Math.abs(f.x) > Math.abs(f.z) ? PI / 2 : 0;
      socket.emit('buildWall', { pos: [x, pos.y + 3, z], rot });
      myChar.build();
    } else if (slot === 4) { // Bloxy Cola
      if (now - cd.cola < 3000) return; cd.cola = now;
      socket.emit('cola');
      myChar.drink(); Sfx.sip(1);
    }
  }

  /* =====================================================================
     ГЛАВНЫЙ ЦИКЛ
  ===================================================================== */
  function gameUpdate(dt) {
    const nowMs = performance.now();
    const typing = document.activeElement === chatInput;
    firstPerson = camDist < 1.2;
    let f = 0, r = 0;
    if (!dead && !typing) {
      if (keys.KeyW || keys.ArrowUp) f += 1;
      if (keys.KeyS || keys.ArrowDown) f -= 1;
      if (keys.KeyD || keys.ArrowRight) r += 1;
      if (keys.KeyA || keys.ArrowLeft) r -= 1;
    }
    const jumpKey = !dead && !typing && !!keys.Space;
    const sy = Math.sin(camYaw), cy = Math.cos(camYaw);
    let mx = -sy * f + cy * r, mz = -cy * f - sy * r;
    const len = Math.hypot(mx, mz), moving = len > 0.001;
    if (moving) { mx /= len; mz /= len; }
    const boosted = nowMs < boostUntil;
    const speed = WALK * (boosted ? 1.25 : 1);

    if (!dead) {
      vel.x = mx * speed; vel.z = mz * speed;
      if (lungeT > 0) { lungeT -= dt; const ff = facing(); vel.x = ff.x * 34; vel.z = ff.z * 34; }

      let target = faceRot;
      if (firstPerson) target = camYaw + PI; else if (moving && lungeT <= 0) target = Math.atan2(mx, mz);
      faceRot = stepAngle(faceRot, target, 25 * dt);

      // Truss
      let near = false;
      for (const t of trusses) if (overlapsBox(t)) { near = true; break; }
      climbing = near && (climbing || f !== 0 || jumpKey);
      if (climbing) {
        vel.y = (f > 0 || jumpKey) ? 14 : (f < 0 ? -14 : 0);
      } else {
        vel.y -= GRAV * dt;
        if (jumpKey && onGround) { vel.y = JUMP; onGround = false; Sfx.jump(1); }
      }
      moveAndCollide(dt);

      if (pos.y < -50 && !voidSent) { voidSent = true; socket.emit('reset'); }

      if (moving && onGround && !climbing) {
        stepT += dt * (boosted ? 1.25 : 1);
        if (stepT > 0.34) { stepT = 0; Sfx.step(0.8); }
      } else stepT = 0.2;

      myChar.group.position.copy(pos);
      myChar.group.rotation.y = faceRot;
      myChar.update(dt, { moving: moving && onGround && !climbing, airborne: !onGround || climbing, speed: boosted ? 1.25 : 1 });
    } else {
      myChar.update(dt, {});
    }
    myChar.setFirstPerson(firstPerson);

    // Отправка состояния
    if (!dead && nowMs - lastSend > 50) {
      lastSend = nowMs;
      socket.volatile.emit('state', {
        pos: [pos.x, pos.y, pos.z], rot: faceRot,
        anim: (!onGround || climbing) ? 'jump' : (moving ? 'walk' : 'idle'), hold: slot
      });
    }

    // Удалённые игроки
    const k = 1 - Math.exp(-18 * dt);
    remotes.forEach((rm) => {
      if (rm.dead) return;
      rm.pos.lerp(rm.tPos, k);
      rm.rot = lerpAngle(rm.rot, rm.tRot, k);
      rm.char.group.position.copy(rm.pos);
      rm.char.group.rotation.y = rm.rot;
      rm.char.update(dt, { moving: rm.anim === 'walk', airborne: rm.anim === 'jump' });
      if (rm.anim === 'walk') { rm.stepT += dt; if (rm.stepT > 0.36) { rm.stepT = 0; Sfx.step(distVol(rm.pos) * 0.6); } }
    });

    updateBalls(dt);
    updateBigBall(dt);
    Debris.update(dt);

    // Камера
    const head = new V3(pos.x, pos.y + 4.6, pos.z);
    const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    if (firstPerson) {
      camera.position.copy(head);
      camera.lookAt(head.x - sy * cp, head.y - sp, head.z - cy * cp);
    } else {
      const tgt = new V3(pos.x, pos.y + 4, pos.z);
      camera.position.set(tgt.x + sy * cp * camDist, Math.max(tgt.y + sp * camDist, 0.6), tgt.z + cy * cp * camDist);
      camera.lookAt(tgt);
    }
    sun.position.set(pos.x + 40, pos.y + 70, pos.z + 30);
    sun.target.position.set(pos.x, pos.y, pos.z);
    sun.target.updateMatrixWorld();

    renderer.render(scene, camera);
  }

  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (mode === 'menu') renderPreview(dt);
    else if (mode === 'game' && ready) gameUpdate(dt);
  }
  requestAnimationFrame(frame);

  /* =====================================================================
     PLAY / CUSTOMIZE / МЕНЮ
  ===================================================================== */
  function startGame() {
    Sfx.resume(); Sfx.click();
    myName = nickInput.value.replace(/[^\w \-.]/g, '').trim().slice(0, 20) || ('Guest ' + (1000 + Math.floor(Math.random() * 9000)));
    nickInput.value = myName; lsSet('bloxy_nick', myName);
    $('#startScreen').classList.add('hidden');
    $('#gameUI').classList.remove('hidden');
    initRenderer(); resize();
    $('#lbBody').innerHTML = '';
    mode = 'game'; ready = false;
    connect();
  }

  function leaveGame() {
    ready = false; mode = 'menu';
    if (document.pointerLockElement) document.exitPointerLock();
    if (socket) { socket.disconnect(); socket = null; }
    remotes.forEach((rm) => rm.char.dispose()); remotes.clear();
    balls.forEach((b) => scene.remove(b.mesh)); balls.clear();
    Array.from(walls.keys()).forEach(removeWall);
    Debris.clear();
    if (myChar) { myChar.dispose(); myChar = null; }
    for (const k in keys) keys[k] = false;
    dead = false; slot = 0; rmb = false;
    chatLog.innerHTML = '';
    $('#respawnMsg').classList.add('hidden');
    $('#gameUI').classList.add('hidden');
    $('#startScreen').classList.remove('hidden');
    previewChar.setSkin(skin);
  }

  $('#playBtn').addEventListener('click', startGame);
  nickInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') startGame(); });
  $('#resetBtn').addEventListener('click', (e) => { e.currentTarget.blur(); Sfx.click(); if (socket && ready && !dead) socket.emit('reset'); });
  $('#customizeBtn').addEventListener('click', (e) => { e.currentTarget.blur(); Sfx.click(); leaveGame(); });
  $('#soundBtn').addEventListener('click', (e) => {
    e.currentTarget.blur();
    const on = Sfx.toggle();
    e.currentTarget.textContent = 'Sound: ' + (on ? 'ON' : 'OFF');
    if (on) Sfx.click();
  });
})();
