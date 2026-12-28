/* ===== textures.js — процедурные текстуры, иконки и бейджи (Canvas 2D + Three.js) ===== */
(function () {
  'use strict';
  const PI = Math.PI;

  const BRICK_COLORS = [
    ['Bright yellow', '#f5cd30'], ['Bright blue', '#0d69ac'], ['Br. yellowish green', '#a4bd47'], ['Bright red', '#c4281c'],
    ['White', '#f2f3f3'], ['Really black', '#111111'], ['Nougat', '#cc8e69'], ['Medium stone grey', '#a3a2a5'],
    ['Bright orange', '#da8541'], ['Bright violet', '#6b327c'], ['Dark green', '#287f47'], ['Bright bluish green', '#009b9b'],
    ['Pastel blue', '#80bbdb'], ['Hot pink', '#ff66cc'], ['Brown', '#7c5c46'], ['Dark stone grey', '#635f62']
  ].map((c) => ({ name: c[0], hex: c[1] }));

  function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h || w; return c; }
  function rng(seed) {
    let s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  const strip = (id) => String(id || '').replace(/^(face|tshirt|hat|gear)_/, '');

  /* =====================================================================
     МАТЕРИАЛЫ ДЛЯ БЛОКОВ (Plastic со шипами, Smooth, Wood, Slate, Ice, Neon)
  ===================================================================== */
  let studCanvas = null, inletCanvas = null;
  const matCanvases = {};

  function getStudCanvas() {
    if (studCanvas) return studCanvas;
    const S = 64, c = mkCanvas(S), g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#dcdcdc'; g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2);
    g.fillStyle = '#b4b4b4'; g.beginPath(); g.ellipse(34, 36, 19, 18, 0, 0, PI * 2); g.fill();
    g.fillStyle = '#d8d8d8'; g.beginPath(); g.ellipse(32, 32, 18, 18, 0, 0, PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(32, 31, 15, 15, 0, 0, PI * 2); g.fill();
    g.strokeStyle = '#c4c4c4'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(32, 31, 15, 15, 0, 0, PI * 2); g.stroke();
    studCanvas = c; return c;
  }
  function getInletCanvas() {
    if (inletCanvas) return inletCanvas;
    const S = 64, c = mkCanvas(S), g = c.getContext('2d');
    g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#bdbdbd'; g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2);
    g.fillStyle = '#9c9c9c'; g.beginPath(); g.ellipse(32, 32, 17, 17, 0, 0, PI * 2); g.fill();
    g.fillStyle = '#cfcfcf'; g.beginPath(); g.ellipse(32, 32, 12, 12, 0, 0, PI * 2); g.fill();
    inletCanvas = c; return c;
  }
  function getMatCanvas(kind) {
    if (matCanvases[kind]) return matCanvases[kind];
    const S = 128, c = mkCanvas(S), g = c.getContext('2d'), r = rng(kind.length * 977 + kind.charCodeAt(0));
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
    if (kind === 'wood') {
      g.fillStyle = '#e8d2b0'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 46; i++) {
        const y = r() * S, a = 0.12 + r() * 0.25;
        g.strokeStyle = 'rgba(90,55,20,' + a + ')'; g.lineWidth = 0.6 + r() * 1.8;
        g.beginPath(); g.moveTo(0, y);
        g.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 8, S * 0.6, y + (r() - 0.5) * 8, S, y + (r() - 0.5) * 4); g.stroke();
      }
      g.strokeStyle = 'rgba(70,40,15,0.5)'; g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2);
    } else if (kind === 'slate') {
      g.fillStyle = '#c9c9c9'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 500; i++) {
        const v = 150 + Math.floor(r() * 90);
        g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
        g.fillRect(r() * S, r() * S, 2 + r() * 8, 2 + r() * 6);
      }
      g.strokeStyle = 'rgba(60,60,60,0.45)'; g.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(r() * S, r() * S); g.lineTo(r() * S, r() * S); g.stroke(); }
    } else if (kind === 'ice') {
      g.fillStyle = '#eaf6ff'; g.fillRect(0, 0, S, S);
      g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 1.5;
      for (let i = 0; i < 9; i++) {
        g.beginPath(); let x = r() * S, y = r() * S; g.moveTo(x, y);
        for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 50; y += (r() - 0.5) * 50; g.lineTo(x, y); }
        g.stroke();
      }
      g.strokeStyle = 'rgba(120,170,210,0.45)'; g.lineWidth = 1;
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(r() * S, r() * S); g.lineTo(r() * S, r() * S); g.stroke(); }
    }
    matCanvases[kind] = c; return c;
  }
  function tiled(canvas, rx, ry) {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(Math.max(1, rx), Math.max(1, ry));
    t.anisotropy = 4;
    return t;
  }

  const matCache = new Map();
  // Материалы для BoxGeometry (+x,-x,+y,-y,+z,-z). Кэшируются по ключу — не dispose'ить!
  function partMaterials(kind, color, w, h, d) {
    kind = kind || 'plastic';
    const R = (v) => Math.max(1, Math.round(v));
    const key = [kind, color, R(w), R(h), R(d)].join('|');
    if (matCache.has(key)) return matCache.get(key);
    let mats;
    if (kind === 'smooth') {
      const m = new THREE.MeshLambertMaterial({ color, flatShading: true });
      mats = [m, m, m, m, m, m];
    } else if (kind === 'neon') {
      const m = new THREE.MeshLambertMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 0.85, flatShading: true });
      mats = [m, m, m, m, m, m];
    } else if (kind === 'wood' || kind === 'slate' || kind === 'ice') {
      const cv = getMatCanvas(kind);
      const mk = (rx, ry) => new THREE.MeshLambertMaterial({
        color, flatShading: true, map: tiled(cv, rx, ry),
        transparent: kind === 'ice', opacity: kind === 'ice' ? 0.62 : 1
      });
      const sx = mk(R(d) / 2, R(h) / 2), sy = mk(R(w) / 2, R(d) / 2), sz = mk(R(w) / 2, R(h) / 2);
      mats = [sx, sx, sy, sy, sz, sz];
    } else { // plastic: шипы сверху, пазы снизу
      const side = new THREE.MeshLambertMaterial({ color, flatShading: true });
      const top = new THREE.MeshLambertMaterial({ color, flatShading: true, map: tiled(getStudCanvas(), R(w), R(d)) });
      const bot = new THREE.MeshLambertMaterial({ color, flatShading: true, map: tiled(getInletCanvas(), R(w), R(d)) });
      mats = [side, side, top, bot, side, side];
    }
    matCache.set(key, mats);
    return mats;
  }
  function studMaterials(color, w, d) { return partMaterials('plastic', color, w, 1, d); }

  // makeBlock(w,h,d,color,'wood') или makeBlock(w,h,d,color,{material:'wood',castShadow:false})
  function makeBlock(w, h, d, color, opts) {
    if (typeof opts === 'string') opts = { material: opts };
    opts = opts || {};
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), partMaterials(opts.material || 'plastic', color, w, h, d));
    mesh.castShadow = opts.castShadow !== false;
    mesh.receiveShadow = true;
    return mesh;
  }

  /* =====================================================================
     ЛИЦА (прозрачный фон)
  ===================================================================== */
  function drawFace(ctx, id, S) {
    id = strip(id);
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.scale(S / 128, S / 128);
    ctx.fillStyle = '#000'; ctx.strokeStyle = '#000'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const eye = (x, y, rx, ry) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, PI * 2); ctx.fill(); };
    const line = (x1, y1, x2, y2, w) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
    switch (id) {
      case 'chill': {
        ctx.beginPath(); ctx.arc(42, 52, 9, 0, PI); ctx.fill();
        ctx.beginPath(); ctx.arc(86, 52, 9, 0, PI); ctx.fill();
        line(30, 51, 54, 51, 4); line(74, 51, 98, 51, 4);
        ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(38, 82); ctx.quadraticCurveTo(70, 90, 94, 68); ctx.stroke();
        break;
      }
      case 'stitch': {
        eye(42, 48, 6, 10); eye(86, 48, 6, 10);
        line(30, 78, 98, 78, 5);
        for (let x = 36; x <= 92; x += 10) line(x, 68, x, 88, 3);
        break;
      }
      case 'skeptical': {
        eye(42, 56, 6, 9); eye(86, 56, 6, 9);
        line(28, 36, 56, 26, 5); line(72, 42, 100, 44, 5); line(46, 84, 84, 78, 5);
        break;
      }
      default: { // smile
        eye(42, 50, 6, 10); eye(86, 50, 6, 10);
        ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(64, 62, 30, PI * 0.15, PI * 0.85); ctx.stroke();
      }
    }
    ctx.restore();
  }
  function faceTexture(id) {
    const c = mkCanvas(128); drawFace(c.getContext('2d'), id, 128);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }

  /* =====================================================================
     ДЕКАЛИ ДЛЯ T-SHIRT (прозрачный фон; id: R | cola | radiation | skull)
  ===================================================================== */
  function drawDecal(ctx, id, S) {
    id = strip(id);
    ctx.clearRect(0, 0, S, S);
    if (!id || id === 'none') return;
    ctx.save(); ctx.scale(S / 128, S / 128); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (id === 'R') {
      ctx.font = 'bold 104px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 8; ctx.strokeStyle = '#000'; ctx.strokeText('R', 64, 68);
      ctx.fillStyle = '#fff'; ctx.fillText('R', 64, 68);
    } else if (id === 'cola') {
      ctx.lineWidth = 4; ctx.strokeStyle = '#000';
      ctx.fillStyle = '#c4281c'; ctx.fillRect(38, 20, 52, 90); ctx.strokeRect(38, 20, 52, 90);
      ctx.fillStyle = '#cfcfcf'; ctx.fillRect(38, 20, 52, 10); ctx.strokeRect(38, 20, 52, 10);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(38, 52); ctx.quadraticCurveTo(54, 40, 64, 54); ctx.quadraticCurveTo(76, 68, 90, 54);
      ctx.lineTo(90, 70); ctx.quadraticCurveTo(76, 84, 64, 70); ctx.quadraticCurveTo(54, 56, 38, 68); ctx.closePath(); ctx.fill();
      ctx.font = 'bold 15px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff'; ctx.fillText('COLA', 64, 94);
    } else if (id === 'radiation') {
      ctx.fillStyle = '#f5cd30'; ctx.strokeStyle = '#000'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(64, 64, 52, 0, PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#000';
      [-90, 30, 150].forEach((deg) => {
        const a0 = (deg - 30) * PI / 180, a1 = (deg + 30) * PI / 180;
        ctx.beginPath(); ctx.moveTo(64, 64); ctx.arc(64, 64, 40, a0, a1); ctx.closePath(); ctx.fill();
      });
      ctx.fillStyle = '#f5cd30'; ctx.beginPath(); ctx.arc(64, 64, 14, 0, PI * 2); ctx.fill();
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(64, 64, 8, 0, PI * 2); ctx.fill();
    } else if (id === 'skull') {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(64, 54, 34, 0, PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillRect(46, 76, 36, 26); ctx.strokeRect(46, 76, 36, 26);
      ctx.fillStyle = '#fff'; ctx.fillRect(48, 74, 32, 8);
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(51, 56, 9, 11, 0, 0, PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(77, 56, 9, 11, 0, 0, PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(64, 66); ctx.lineTo(58, 78); ctx.lineTo(70, 78); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#000';
      [55, 64, 73].forEach((x) => { ctx.beginPath(); ctx.moveTo(x, 86); ctx.lineTo(x, 100); ctx.stroke(); });
    }
    ctx.restore();
  }
  function decalTexture(id) {
    const c = mkCanvas(128); drawDecal(c.getContext('2d'), id, 128);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }

  /* =====================================================================
     ПОЛЬЗОВАТЕЛЬСКИЕ КАРТИНКИ (shirt / pants / tshirt / face из /asset/:id/file)
  ===================================================================== */
  const imgCache = new Map();
  const assetUrl = (id) => '/asset/' + id + '/file';
  function loadImage(url) {
    if (imgCache.has(url)) return imgCache.get(url);
    const p = new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('image load failed: ' + url));
      im.src = url;
    });
    imgCache.set(url, p);
    p.catch(() => imgCache.delete(url));
    return p;
  }
  function assetTexture(id, cb) {
    const t = new THREE.Texture();
    t.anisotropy = 4;
    loadImage(assetUrl(id)).then((im) => { t.image = im; t.needsUpdate = true; if (cb) cb(t); }).catch(() => { /* ignore */ });
    return t;
  }

  /* =====================================================================
     СКАЙБОКС (day | dusk | night)
  ===================================================================== */
  function drawCloud(g, x, y, scale, rand, W, tint) {
    const puffs = 9 + Math.floor(rand() * 5), parts = [];
    for (let i = 0; i < puffs; i++) {
      const t = i / (puffs - 1);
      parts.push({
        px: (t - 0.5) * 150 * scale + (rand() - 0.5) * 20 * scale,
        py: -Math.sin(t * PI) * 22 * scale + (rand() - 0.5) * 8 * scale,
        r: (16 + Math.sin(t * PI) * 18 + rand() * 8) * scale
      });
    }
    [-W, 0, W].forEach((off) => {
      parts.forEach((p) => {
        const gr = g.createRadialGradient(x + off + p.px, y + p.py + p.r * 0.3, p.r * 0.2, x + off + p.px, y + p.py + p.r * 0.3, p.r);
        gr.addColorStop(0, tint.shadow + '0.9)'); gr.addColorStop(1, tint.shadow + '0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x + off + p.px, y + p.py + p.r * 0.3, p.r, 0, PI * 2); g.fill();
      });
      parts.forEach((p) => {
        const gr = g.createRadialGradient(x + off + p.px, y + p.py, p.r * 0.2, x + off + p.px, y + p.py, p.r);
        gr.addColorStop(0, tint.light + '1)'); gr.addColorStop(0.7, tint.light + '0.95)'); gr.addColorStop(1, tint.light + '0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x + off + p.px, y + p.py, p.r, 0, PI * 2); g.fill();
      });
    });
  }
  const skyCache = {};
  function skybox(kind) {
    kind = ['day', 'dusk', 'night'].includes(kind) ? kind : 'day';
    if (skyCache[kind]) return skyCache[kind];
    const W = 2048, H = 1024, c = mkCanvas(W, H), g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, H);
    let tint = { light: 'rgba(255,255,255,', shadow: 'rgba(190,205,225,' };
    if (kind === 'day') {
      [[0, '#1f64c8'], [0.3, '#3d8fe6'], [0.5, '#a9d8ff'], [0.62, '#c7e6ff'], [1, '#8fbfe6']].forEach((s) => grad.addColorStop(s[0], s[1]));
    } else if (kind === 'dusk') {
      [[0, '#2b2a6b'], [0.3, '#7a4a9a'], [0.46, '#f0785a'], [0.55, '#ffc27a'], [0.62, '#ffd9a0'], [1, '#6b4a5a']].forEach((s) => grad.addColorStop(s[0], s[1]));
      tint = { light: 'rgba(255,214,190,', shadow: 'rgba(150,90,120,' };
    } else {
      [[0, '#04061a'], [0.35, '#0b1236'], [0.55, '#1b2655'], [0.62, '#26335f'], [1, '#10142b']].forEach((s) => grad.addColorStop(s[0], s[1]));
      tint = { light: 'rgba(120,135,190,', shadow: 'rgba(40,50,95,' };
    }
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    const rand = rng(kind === 'day' ? 2011 : kind === 'dusk' ? 77 : 1234);
    if (kind === 'night') {
      for (let i = 0; i < 520; i++) {
        const a = 0.35 + rand() * 0.65, r = rand() * 1.6 + 0.4;
        g.fillStyle = 'rgba(255,255,255,' + a + ')'; g.beginPath(); g.arc(rand() * W, rand() * H * 0.52, r, 0, PI * 2); g.fill();
      }
      const mx = W * 0.3, my = H * 0.2;
      const mg = g.createRadialGradient(mx, my, 6, mx, my, 70); mg.addColorStop(0, 'rgba(255,255,230,1)'); mg.addColorStop(0.3, 'rgba(255,255,230,0.9)'); mg.addColorStop(1, 'rgba(255,255,230,0)');
      g.fillStyle = mg; g.beginPath(); g.arc(mx, my, 70, 0, PI * 2); g.fill();
    }
    const n = kind === 'night' ? 10 : 20;
    for (let i = 0; i < n; i++) drawCloud(g, rand() * W, H * (0.28 + rand() * 0.2), 0.9 + rand() * 1.1, rand, W, tint);
    const t = new THREE.CanvasTexture(c);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.minFilter = THREE.LinearFilter;
    skyCache[kind] = t;
    return t;
  }

  /* =====================================================================
     SPAWN / TRUSS / KILL BRICK / SPEED PAD
  ===================================================================== */
  function spawnTexture() {
    const S = 256, c = mkCanvas(S), g = c.getContext('2d');
    g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#6e6e6e'; g.lineWidth = 6; g.strokeRect(3, 3, S - 6, S - 6);
    g.strokeStyle = '#fff'; g.lineWidth = 12; g.beginPath(); g.arc(128, 128, 96, 0, PI * 2); g.stroke();
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(128, 56); g.lineTo(168, 112); g.lineTo(142, 112); g.lineTo(142, 190); g.lineTo(114, 190); g.lineTo(114, 112); g.lineTo(88, 112); g.closePath(); g.fill();
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }
  function trussTexture() {
    const S = 64, c = mkCanvas(S), g = c.getContext('2d');
    g.clearRect(0, 0, S, S);
    g.strokeStyle = '#e07b00'; g.lineWidth = 6; g.strokeRect(3, 3, S - 6, S - 6);
    g.lineWidth = 4; g.beginPath(); g.moveTo(3, 3); g.lineTo(S - 3, S - 3); g.moveTo(S - 3, 3); g.lineTo(3, S - 3); g.stroke();
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  function killTexture() { // лава: красно-оранжевые волны
    const S = 128, c = mkCanvas(S), g = c.getContext('2d'), r = rng(99);
    g.fillStyle = '#c4281c'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 14; i++) {
      const y = r() * S;
      g.strokeStyle = r() > 0.5 ? '#ff8a1c' : '#ffd23c'; g.lineWidth = 3 + r() * 5;
      g.beginPath(); g.moveTo(0, y);
      g.bezierCurveTo(S * 0.25, y - 14, S * 0.5, y + 14, S * 0.75, y - 10); g.lineTo(S, y); g.stroke();
    }
    g.strokeStyle = '#6b0f08'; g.lineWidth = 4; g.strokeRect(2, 2, S - 4, S - 4);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }
  function speedTexture() { // площадка ускорения: шевроны
    const S = 128, c = mkCanvas(S), g = c.getContext('2d');
    g.fillStyle = '#1b7f8c'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#d6fbff'; g.lineWidth = 14; g.lineJoin = 'miter';
    [26, 66, 106].forEach((y) => { g.beginPath(); g.moveTo(22, y + 18); g.lineTo(64, y - 10); g.lineTo(106, y + 18); g.stroke(); });
    g.strokeStyle = '#0c4f58'; g.lineWidth = 5; g.strokeRect(2, 2, S - 4, S - 4);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }

  /* =====================================================================
     ИКОНКИ ГИРОВ (48x48): sword superball trowel cola paintball rocket
  ===================================================================== */
  function drawIcon(canvas, name) {
    name = strip(name);
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.save(); g.scale(canvas.width / 48, canvas.height / 48);
    g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = '#000';
    if (name === 'sword') {
      g.translate(24, 24); g.rotate(PI / 4);
      g.fillStyle = '#c8c8c8';
      g.beginPath(); g.moveTo(-4, 8); g.lineTo(-4, -16); g.lineTo(0, -22); g.lineTo(4, -16); g.lineTo(4, 8); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#888'; g.fillRect(-1, -18, 2, 24);
      g.fillStyle = '#3a3a3a'; g.fillRect(-10, 8, 20, 4); g.strokeRect(-10, 8, 20, 4);
      g.fillStyle = '#6b3f1d'; g.fillRect(-2.5, 12, 5, 9); g.strokeRect(-2.5, 12, 5, 9);
    } else if (name === 'superball') {
      const gr = g.createRadialGradient(19, 17, 3, 24, 24, 19);
      gr.addColorStop(0, '#ff8a80'); gr.addColorStop(0.5, '#e02a1c'); gr.addColorStop(1, '#8a120a');
      g.fillStyle = gr; g.beginPath(); g.arc(24, 24, 18, 0, PI * 2); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(18, 16, 5, 3, -0.6, 0, PI * 2); g.fill();
    } else if (name === 'trowel') {
      g.translate(24, 24); g.rotate(-PI / 4);
      g.fillStyle = '#b5b5b5';
      g.beginPath(); g.moveTo(0, -20); g.lineTo(9, -2); g.lineTo(0, 2); g.lineTo(-9, -2); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#555'; g.fillRect(-1, 2, 2, 7);
      g.fillStyle = '#d17a22'; g.fillRect(-3.5, 9, 7, 12); g.strokeRect(-3.5, 9, 7, 12);
    } else if (name === 'cola') {
      g.fillStyle = '#c4281c'; g.fillRect(13, 10, 22, 30); g.strokeRect(13, 10, 22, 30);
      g.fillStyle = '#d6d6d6'; g.fillRect(13, 7, 22, 5); g.strokeRect(13, 7, 22, 5);
      g.fillStyle = '#d6d6d6'; g.fillRect(13, 38, 22, 3); g.strokeRect(13, 38, 22, 3);
      g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(13, 22); g.quadraticCurveTo(20, 16, 24, 23); g.quadraticCurveTo(29, 30, 35, 23); g.lineTo(35, 29); g.quadraticCurveTo(29, 36, 24, 29); g.quadraticCurveTo(20, 22, 13, 28); g.closePath(); g.fill();
    } else if (name === 'paintball') {
      g.fillStyle = '#3c8c3c'; g.beginPath(); g.arc(20, 14, 7, 0, PI * 2); g.fill(); g.stroke();   // бункер
      g.fillStyle = '#f28c28'; g.fillRect(8, 18, 26, 9); g.strokeRect(8, 18, 26, 9);              // корпус
      g.fillStyle = '#333'; g.fillRect(34, 20, 11, 4); g.strokeRect(34, 20, 11, 4);                // ствол
      g.fillStyle = '#555'; g.fillRect(12, 27, 7, 13); g.strokeRect(12, 27, 7, 13);                // рукоять
      g.fillStyle = '#ff3fa0'; g.beginPath(); g.arc(44, 30, 2.5, 0, PI * 2); g.fill();
    } else if (name === 'rocket') {
      g.save(); g.translate(24, 24); g.rotate(-PI / 6);
      g.fillStyle = '#5a6b3a'; g.fillRect(-18, -5, 32, 10); g.strokeRect(-18, -5, 32, 10);
      g.fillStyle = '#c4281c'; g.beginPath(); g.moveTo(14, -6); g.lineTo(22, 0); g.lineTo(14, 6); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#333'; g.fillRect(-20, -7, 5, 14); g.strokeRect(-20, -7, 5, 14);
      g.fillStyle = '#555'; g.fillRect(-4, 5, 6, 11); g.strokeRect(-4, 5, 6, 11);
      g.restore();
    }
    g.restore();
  }

  /* =====================================================================
     2D-ГЛИФЫ ШАПОК (для миниатюр каталога)
  ===================================================================== */
  function drawHatGlyph(canvas, key) {
    key = strip(key);
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.save(); g.scale(canvas.width / 64, canvas.height / 64);
    g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = '#000';
    if (key === 'domino') {
      g.fillStyle = '#111'; g.fillRect(12, 34, 40, 12); g.strokeRect(12, 34, 40, 12);
      for (let i = 0; i < 5; i++) { g.fillStyle = '#fff'; g.fillRect(14 + i * 7.6, 18, 6, 16); g.strokeRect(14 + i * 7.6, 18, 6, 16); g.fillStyle = '#111'; g.fillRect(15.5 + i * 7.6, 25, 3, 1.5); }
    } else if (key === 'valkyrie') {
      g.fillStyle = '#d4af37'; g.beginPath(); g.arc(32, 38, 14, PI, 0); g.fill(); g.stroke(); g.fillRect(18, 38, 28, 6); g.strokeRect(18, 38, 28, 6);
      g.fillStyle = '#fff';
      [-1, 1].forEach((s) => { g.beginPath(); g.moveTo(32 + s * 14, 34); g.lineTo(32 + s * 28, 10); g.lineTo(32 + s * 22, 36); g.closePath(); g.fill(); g.stroke(); });
    } else if (key === 'fedora') {
      g.fillStyle = '#4a6a8f'; g.beginPath(); g.ellipse(32, 42, 28, 7, 0, 0, PI * 2); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(18, 40); g.lineTo(21, 20); g.lineTo(43, 20); g.lineTo(46, 40); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#14233a'; g.fillRect(19, 33, 26, 6);
    } else if (key === 'cap') {
      g.fillStyle = '#c4281c'; g.beginPath(); g.arc(30, 40, 18, PI, 0); g.fill(); g.stroke();
      g.fillStyle = '#9b1f15'; g.beginPath(); g.ellipse(46, 41, 14, 4, 0, 0, PI * 2); g.fill(); g.stroke();
    } else if (key === 'shades') {
      g.fillStyle = '#0a0a0a'; g.fillRect(8, 26, 20, 12); g.fillRect(36, 26, 20, 12); g.fillRect(28, 29, 8, 3); g.fillRect(4, 28, 6, 3); g.fillRect(54, 28, 6, 3);
    } else if (key === 'hardhat') {
      g.fillStyle = '#f58a0a'; g.beginPath(); g.arc(32, 40, 19, PI, 0); g.fill(); g.stroke();
      g.fillRect(10, 40, 44, 5); g.strokeRect(10, 40, 44, 5);
      g.fillStyle = '#d97706'; g.fillRect(29, 18, 6, 14);
    } else { // пользовательская 3D-модель
      g.fillStyle = '#8aa'; g.beginPath(); g.moveTo(32, 12); g.lineTo(54, 24); g.lineTo(54, 42); g.lineTo(32, 54); g.lineTo(10, 42); g.lineTo(10, 24); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(10, 24); g.lineTo(32, 36); g.lineTo(54, 24); g.moveTo(32, 36); g.lineTo(32, 54); g.stroke();
    }
    g.restore();
  }

  /* =====================================================================
     БЕЙДЖИ (64x64): admin veteran inviter combat1 warrior bloxxer
  ===================================================================== */
  function starPath(g, cx, cy, r, n, inner) {
    g.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = -PI / 2 + i * PI / n, rr = i % 2 ? r * (inner || 0.45) : r;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath();
  }
  function swordAt(g, cx, cy, ang, len, blade, hilt) {
    g.save(); g.translate(cx, cy); g.rotate(ang);
    g.fillStyle = blade; g.beginPath(); g.moveTo(-2.5, len * 0.35); g.lineTo(-2.5, -len * 0.4); g.lineTo(0, -len * 0.55); g.lineTo(2.5, -len * 0.4); g.lineTo(2.5, len * 0.35); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = hilt; g.fillRect(-7, len * 0.35, 14, 3.5); g.strokeRect(-7, len * 0.35, 14, 3.5);
    g.fillRect(-1.8, len * 0.35 + 3.5, 3.6, 7); g.strokeRect(-1.8, len * 0.35 + 3.5, 3.6, 7);
    g.restore();
  }
  function drawCrown(canvas) {
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.save(); g.scale(canvas.width / 64, canvas.height / 64);
    g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#5a3d00'; g.fillStyle = '#f5cd30';
    g.beginPath(); g.moveTo(8, 50); g.lineTo(4, 16); g.lineTo(20, 32); g.lineTo(32, 10); g.lineTo(44, 32); g.lineTo(60, 16); g.lineTo(56, 50); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#c4281c'; [[32, 36], [18, 41], [46, 41]].forEach((c) => { g.beginPath(); g.arc(c[0], c[1], 3.2, 0, PI * 2); g.fill(); g.stroke(); });
    g.restore();
  }
  function drawBadge(canvas, key) {
    if (key === 'creator') return drawCrown(canvas);
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.save(); g.scale(canvas.width / 64, canvas.height / 64);
    g.lineJoin = 'round'; g.lineCap = 'round'; g.lineWidth = 2.5; g.strokeStyle = '#2a1a0a';
    if (key === 'admin') {
      g.fillStyle = '#c4281c';
      g.beginPath(); g.moveTo(10, 8); g.lineTo(54, 8); g.lineTo(54, 34); g.quadraticCurveTo(54, 52, 32, 61); g.quadraticCurveTo(10, 52, 10, 34); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#fff3b0'; starPath(g, 32, 32, 16, 5, 0.42); g.fill(); g.stroke();
    } else if (key === 'veteran') {
      g.fillStyle = '#2457a5'; g.beginPath(); g.moveTo(20, 34); g.lineTo(12, 60); g.lineTo(24, 54); g.lineTo(30, 62); g.lineTo(34, 38); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#c4281c'; g.beginPath(); g.moveTo(44, 34); g.lineTo(52, 60); g.lineTo(40, 54); g.lineTo(34, 62); g.lineTo(30, 38); g.closePath(); g.fill(); g.stroke();
      const gr = g.createRadialGradient(28, 20, 3, 32, 26, 22); gr.addColorStop(0, '#fff2a8'); gr.addColorStop(1, '#d8a010');
      g.fillStyle = gr; g.beginPath(); g.arc(32, 26, 21, 0, PI * 2); g.fill(); g.stroke();
      g.strokeStyle = '#8a6200'; g.lineWidth = 1.5; g.beginPath(); g.arc(32, 26, 16, 0, PI * 2); g.stroke();
      g.fillStyle = '#8a6200'; starPath(g, 32, 26, 10, 5, 0.45); g.fill();
    } else if (key === 'inviter') {
      g.fillStyle = '#fff'; g.strokeStyle = '#1b4f8f'; g.lineWidth = 3;
      g.fillRect(6, 16, 52, 34); g.strokeRect(6, 16, 52, 34);
      g.beginPath(); g.moveTo(6, 16); g.lineTo(32, 38); g.lineTo(58, 16); g.stroke();
      g.beginPath(); g.moveTo(6, 50); g.lineTo(24, 32); g.moveTo(58, 50); g.lineTo(40, 32); g.stroke();
      g.fillStyle = '#c4281c'; g.strokeStyle = '#7a0f08'; g.lineWidth = 2; g.beginPath(); g.arc(48, 46, 8, 0, PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 11px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+3', 48, 46.5);
    } else if (key === 'combat1') {
      g.fillStyle = '#2f8f3a'; g.beginPath(); g.arc(32, 32, 27, 0, PI * 2); g.fill(); g.stroke();
      g.strokeStyle = '#b8f0b8'; g.lineWidth = 2; g.beginPath(); g.arc(32, 32, 22, 0, PI * 2); g.stroke(); g.strokeStyle = '#2a1a0a';
      g.fillStyle = '#fff6a8'; g.lineWidth = 1.5;
      starPath(g, 32, 24, 9, 5, 0.45); g.fill(); g.stroke();
      starPath(g, 20, 41, 7, 5, 0.45); g.fill(); g.stroke();
      starPath(g, 44, 41, 7, 5, 0.45); g.fill(); g.stroke();
    } else if (key === 'warrior') {
      g.fillStyle = '#c8d0d8'; g.beginPath(); g.arc(32, 32, 27, 0, PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#2457a5'; g.beginPath(); g.arc(32, 32, 20, 0, PI * 2); g.fill(); g.stroke();
      g.lineWidth = 1.5; swordAt(g, 32, 31, 0, 40, '#f2f6fa', '#c8d0d8');
    } else if (key === 'bloxxer') {
      const gr = g.createRadialGradient(26, 20, 4, 32, 32, 30); gr.addColorStop(0, '#ffe680'); gr.addColorStop(1, '#d09a00');
      g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 28, 0, PI * 2); g.fill(); g.stroke();
      g.strokeStyle = '#8a6200'; g.lineWidth = 2; g.beginPath(); g.arc(32, 32, 23, 0, PI * 2); g.stroke(); g.strokeStyle = '#2a1a0a'; g.lineWidth = 1.5;
      swordAt(g, 32, 32, -0.7, 38, '#e8e8e8', '#5a3a10'); swordAt(g, 32, 32, 0.7, 38, '#e8e8e8', '#5a3a10');
      g.fillStyle = '#c4281c'; starPath(g, 32, 10, 5, 5, 0.45); g.fill();
    } else {
      g.fillStyle = '#999'; g.beginPath(); g.arc(32, 32, 24, 0, PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 28px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 32, 33);
    }
    g.restore();
  }

  /* =====================================================================
     МИНИАТЮРЫ КАТАЛОГА / ИНВЕНТАРЯ
     item: {type, builtin, id, fileType}
  ===================================================================== */
  function drawThumb(canvas, item) {
    const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    g.clearRect(0, 0, W, H);
    const b = item.builtin ? strip(item.builtin) : null;
    const bg = (col) => { g.fillStyle = col; g.fillRect(0, 0, W, H); };
    if (item.type === 'face') {
      bg('#f5cd30');
      if (b) { drawFace(g, b, W); return; }
    } else if (item.type === 'tshirt') {
      bg('#0d69ac');
      if (b) { drawDecal(g, b, W); return; }
    } else if (item.type === 'hat') {
      bg('#dfe8e3'); drawHatGlyph(canvas, b || 'custom');
      if (item.hasThumb && item.id) loadImage('/asset/' + item.id + '/thumb').then((im) => { g.fillStyle = '#dfe8e3'; g.fillRect(0, 0, W, H); g.drawImage(im, 0, 0, W, H); }).catch(() => { /* ignore */ });
      return;
    } else if (item.type === 'gear') {
      bg('#dfe8e3'); drawIcon(canvas, b || ''); return;
    } else if (item.type === 'shirt') bg('#cfd8d4');
    else if (item.type === 'pants') bg('#cfd8d4');
    if (item.fileType && item.id) { // загруженная картинка
      loadImage(assetUrl(item.id)).then((im) => {
        const k = Math.min(W / im.width, H / im.height), w = im.width * k, h = im.height * k;
        g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
      }).catch(() => { g.fillStyle = '#c4281c'; g.fillRect(0, 0, W, H); });
    }
  }

  /* =====================================================================
     DOM-инициализация: хотбар (6 слотов), бейджи, статичные миниатюры
  ===================================================================== */
  const GEAR_ICONS = ['sword', 'superball', 'trowel', 'cola', 'paintball', 'rocket'];
  function refresh(root) {
    root = root || document;
    root.querySelectorAll('canvas.badge-icon').forEach((c) => drawBadge(c, c.dataset.badge));
    root.querySelectorAll('canvas.thumb[data-kind]').forEach((c) => {
      const kind = c.dataset.kind, id = c.dataset.id, ctx = c.getContext('2d');
      if (kind === 'face') drawFace(ctx, id, c.width);
      else if (kind === 'shirt' || kind === 'tshirt' || kind === 'decal') drawDecal(ctx, id, c.width);
      else if (kind === 'hat') drawHatGlyph(c, id);
      else if (kind === 'gear') drawIcon(c, id);
    });
    root.querySelectorAll('#hotbar .slot').forEach((slot) => {
      const idx = (parseInt(slot.dataset.slot, 10) || 1) - 1;
      const cv = slot.querySelector('canvas.slot-icon');
      if (cv) drawIcon(cv, GEAR_ICONS[idx]);
    });
  }
  function initUI() { refresh(document); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUI); else initUI();

  /* ===== значки рангов: admin = значок администратора, creator = Epic Face (картинку загружает админ) ===== */
  let epicFaceId = null;
  const rankUrls = {};
  function setEpicFace(id) { epicFaceId = id || null; delete rankUrls.creator; }
  function rankUrl(rank) {
    if (rank === 'creator' && epicFaceId) return assetUrl(epicFaceId);
    if (rank !== 'admin' && rank !== 'creator') return null;
    if (!rankUrls[rank]) { const c = document.createElement('canvas'); c.width = c.height = 64; drawBadge(c, rank === 'admin' ? 'admin' : 'creator'); rankUrls[rank] = c.toDataURL(); }
    return rankUrls[rank];
  }
  // Возвращает canvas size x size; картинку Epic Face дорисовывает асинхронно и зовёт onReady
  function rankIcon(rank, size, onReady) {
    if (rank !== 'admin' && rank !== 'creator') return null;
    const c = document.createElement('canvas'); c.width = c.height = size;
    if (rank === 'creator' && epicFaceId) {
      loadImage(assetUrl(epicFaceId)).then((im) => {
        const g = c.getContext('2d'); g.clearRect(0, 0, size, size); g.drawImage(im, 0, 0, size, size);
        if (onReady) onReady();
      }).catch(() => { drawBadge(c, 'creator'); if (onReady) onReady(); });
    } else drawBadge(c, rank === 'admin' ? 'admin' : 'creator');
    return c;
  }

  window.Tex = {
    setEpicFace, rankUrl, rankIcon,
    BRICK_COLORS, GEAR_ICONS,
    partMaterials, studMaterials, makeBlock,
    drawFace, faceTexture, drawDecal, decalTexture,
    assetUrl, loadImage, assetTexture,
    skybox, spawnTexture, trussTexture, killTexture, speedTexture,
    drawIcon, drawHatGlyph, drawBadge, drawThumb,
    refresh, initUI
  };
})();
