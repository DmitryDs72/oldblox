/* ===== textures.js — процедурные текстуры (Canvas) для Bloxy Classic 2011 ===== */
(function () {
  'use strict';

  const BRICK_COLORS = {
    'Bright yellow': '#f5cd30',
    'Bright blue': '#0d69ac',
    'Br. yellowish green': '#a4bd47',
    'Bright red': '#c4281c',
    'White': '#f2f3f3',
    'Really black': '#111111',
    'Nougat': '#cc8e69',
    'Medium stone grey': '#a3a2a5'
  };

  function mkCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h || w;
    return c;
  }

  // Детерминированный ГСЧ для облаков
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  /* ---------- STUDS / INLETS (серые, умножаются на цвет материала) ---------- */
  let studCanvas = null, inletCanvas = null;

  function getStudCanvas() {
    if (studCanvas) return studCanvas;
    const S = 64, c = mkCanvas(S), g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
    // тонкая рамка блока
    g.strokeStyle = '#dcdcdc'; g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2);
    // шип: тень, боковая стенка, верх
    g.fillStyle = '#b4b4b4'; g.beginPath(); g.ellipse(34, 36, 19, 18, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d8d8d8'; g.beginPath(); g.ellipse(32, 32, 18, 18, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(32, 31, 15, 15, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#c4c4c4'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(32, 31, 15, 15, 0, 0, Math.PI * 2); g.stroke();
    studCanvas = c; return c;
  }

  function getInletCanvas() {
    if (inletCanvas) return inletCanvas;
    const S = 64, c = mkCanvas(S), g = c.getContext('2d');
    g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#bdbdbd'; g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2);
    g.fillStyle = '#9c9c9c'; g.beginPath(); g.ellipse(32, 32, 17, 17, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#cfcfcf'; g.beginPath(); g.ellipse(32, 32, 12, 12, 0, 0, Math.PI * 2); g.fill();
    inletCanvas = c; return c;
  }

  function tiled(canvas, rx, ry) {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(Math.max(1, rx), Math.max(1, ry));
    t.anisotropy = 4;
    return t;
  }

  // Материалы для BoxGeometry (+x,-x,+y,-y,+z,-z): шипы сверху, пазы снизу
  function studMaterials(color, w, d) {
    const side = new THREE.MeshLambertMaterial({ color, flatShading: true });
    const top = new THREE.MeshLambertMaterial({ color, flatShading: true, map: tiled(getStudCanvas(), w, d) });
    const bot = new THREE.MeshLambertMaterial({ color, flatShading: true, map: tiled(getInletCanvas(), w, d) });
    return [side, side, top, bot, side, side];
  }

  // Готовый блок со шипами. Размеры в studs/units.
  function makeBlock(w, h, d, color, opts) {
    opts = opts || {};
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), studMaterials(color, Math.round(w), Math.round(d)));
    mesh.castShadow = opts.castShadow !== false;
    mesh.receiveShadow = true;
    return mesh;
  }

  /* ---------- ЛИЦА (прозрачный фон, рисуются на голове) ---------- */
  function drawFace(ctx, id, S) {
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.scale(S / 128, S / 128);
    ctx.fillStyle = '#000'; ctx.strokeStyle = '#000'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const eye = (x, y, rx, ry) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); };
    const line = (x1, y1, x2, y2, w) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };

    switch (id) {
      case 'epic': {
        eye(40, 48, 10, 15); eye(88, 48, 10, 15);
        ctx.fillStyle = '#fff'; eye(37, 42, 3.5, 4.5); eye(85, 42, 3.5, 4.5);
        ctx.fillStyle = '#000';
        line(24, 28, 52, 34, 5); line(104, 28, 76, 34, 5);
        ctx.beginPath(); ctx.moveTo(24, 70); ctx.quadraticCurveTo(64, 134, 104, 70); ctx.closePath(); ctx.fill();
        ctx.save(); ctx.clip(); ctx.fillStyle = '#fff'; ctx.fillRect(20, 68, 90, 13); ctx.restore();
        break;
      }
      case 'chill': {
        ctx.beginPath(); ctx.arc(42, 52, 9, 0, Math.PI); ctx.fill();
        ctx.beginPath(); ctx.arc(86, 52, 9, 0, Math.PI); ctx.fill();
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
        line(28, 36, 56, 26, 5);   // поднятая бровь
        line(72, 42, 100, 44, 5);  // опущенная бровь
        line(46, 84, 84, 78, 5);
        break;
      }
      default: { // ":)"
        eye(42, 50, 6, 10); eye(86, 50, 6, 10);
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(64, 62, 30, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* ---------- T-SHIRTS (прозрачный фон) ---------- */
  function drawShirt(ctx, id, S) {
    ctx.clearRect(0, 0, S, S);
    if (id === 'none') return;
    ctx.save();
    ctx.scale(S / 128, S / 128);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    if (id === 'R') {
      ctx.font = 'bold 104px Arial, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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
      ctx.beginPath(); ctx.arc(64, 64, 52, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#000';
      [-90, 30, 150].forEach((deg) => {
        const a0 = (deg - 30) * Math.PI / 180, a1 = (deg + 30) * Math.PI / 180;
        ctx.beginPath(); ctx.moveTo(64, 64); ctx.arc(64, 64, 40, a0, a1); ctx.closePath(); ctx.fill();
      });
      ctx.fillStyle = '#f5cd30'; ctx.beginPath(); ctx.arc(64, 64, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(64, 64, 8, 0, Math.PI * 2); ctx.fill();
    } else if (id === 'skull') {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(64, 54, 34, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillRect(46, 76, 36, 26); ctx.strokeRect(46, 76, 36, 26);
      ctx.fillStyle = '#fff'; ctx.fillRect(48, 74, 32, 8);
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(51, 56, 9, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(77, 56, 9, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(64, 66); ctx.lineTo(58, 78); ctx.lineTo(70, 78); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#000';
      [55, 64, 73].forEach((x) => { ctx.beginPath(); ctx.moveTo(x, 86); ctx.lineTo(x, 100); ctx.stroke(); });
    }
    ctx.restore();
  }

  function faceTexture(id) {
    const c = mkCanvas(128); drawFace(c.getContext('2d'), id, 128);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }
  function shirtTexture(id) {
    const c = mkCanvas(128); drawShirt(c.getContext('2d'), id, 128);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }

  /* ---------- СКАЙБОКС: голубое небо + кучевые облака (equirect) ---------- */
  function drawCloud(g, x, y, scale, rand, W) {
    const puffs = 9 + Math.floor(rand() * 5);
    const parts = [];
    for (let i = 0; i < puffs; i++) {
      const t = i / (puffs - 1);
      parts.push({
        px: (t - 0.5) * 150 * scale + (rand() - 0.5) * 20 * scale,
        py: -Math.sin(t * Math.PI) * 22 * scale + (rand() - 0.5) * 8 * scale,
        r: (16 + Math.sin(t * Math.PI) * 18 + rand() * 8) * scale
      });
    }
    [-W, 0, W].forEach((off) => {
      // нижняя серая тень
      parts.forEach((p) => {
        const gr = g.createRadialGradient(x + off + p.px, y + p.py + p.r * 0.3, p.r * 0.2, x + off + p.px, y + p.py + p.r * 0.3, p.r);
        gr.addColorStop(0, 'rgba(190,205,225,0.9)'); gr.addColorStop(1, 'rgba(190,205,225,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x + off + p.px, y + p.py + p.r * 0.3, p.r, 0, Math.PI * 2); g.fill();
      });
      // белые верхушки
      parts.forEach((p) => {
        const gr = g.createRadialGradient(x + off + p.px, y + p.py, p.r * 0.2, x + off + p.px, y + p.py, p.r);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(x + off + p.px, y + p.py, p.r, 0, Math.PI * 2); g.fill();
      });
    });
  }

  function skybox() {
    const W = 2048, H = 1024, c = mkCanvas(W, H), g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0.0, '#1f64c8');
    grad.addColorStop(0.3, '#3d8fe6');
    grad.addColorStop(0.5, '#a9d8ff');
    grad.addColorStop(0.62, '#c7e6ff');
    grad.addColorStop(1.0, '#8fbfe6');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    const rand = rng(2011);
    for (let i = 0; i < 20; i++) {
      const y = H * (0.28 + rand() * 0.2);
      drawCloud(g, rand() * W, y, 0.9 + rand() * 1.1, rand, W);
    }
    const t = new THREE.CanvasTexture(c);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.minFilter = THREE.LinearFilter;
    return t;
  }

  /* ---------- SPAWN LOCATION: плита с белым кругом и стрелкой ---------- */
  function spawnTexture() {
    const S = 256, c = mkCanvas(S), g = c.getContext('2d');
    g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, S, S);
    g.strokeStyle = '#6e6e6e'; g.lineWidth = 6; g.strokeRect(3, 3, S - 6, S - 6);
    g.strokeStyle = '#fff'; g.lineWidth = 12; g.beginPath(); g.arc(128, 128, 96, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(128, 56); g.lineTo(168, 112); g.lineTo(142, 112); g.lineTo(142, 190); g.lineTo(114, 190); g.lineTo(114, 112); g.lineTo(88, 112); g.closePath(); g.fill();
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
  }

  /* ---------- TRUSS (лестница-ферма, прозрачная) ---------- */
  function trussTexture() {
    const S = 64, c = mkCanvas(S), g = c.getContext('2d');
    g.clearRect(0, 0, S, S);
    g.strokeStyle = '#e07b00'; g.lineWidth = 6;
    g.strokeRect(3, 3, S - 6, S - 6);
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(3, 3); g.lineTo(S - 3, S - 3); g.moveTo(S - 3, 3); g.lineTo(3, S - 3); g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  }

  /* ---------- ИКОНКИ ХОТБАРА (48x48) ---------- */
  function drawIcon(canvas, name) {
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.save(); g.scale(canvas.width / 48, canvas.height / 48);
    g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = '#000';

    if (name === 'sword') {
      g.translate(24, 24); g.rotate(Math.PI / 4);
      g.fillStyle = '#c8c8c8';
      g.beginPath(); g.moveTo(-4, 8); g.lineTo(-4, -16); g.lineTo(0, -22); g.lineTo(4, -16); g.lineTo(4, 8); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#888'; g.fillRect(-1, -18, 2, 24);
      g.fillStyle = '#3a3a3a'; g.fillRect(-10, 8, 20, 4); g.strokeRect(-10, 8, 20, 4);
      g.fillStyle = '#6b3f1d'; g.fillRect(-2.5, 12, 5, 9); g.strokeRect(-2.5, 12, 5, 9);
    } else if (name === 'superball') {
      const gr = g.createRadialGradient(19, 17, 3, 24, 24, 19);
      gr.addColorStop(0, '#ff8a80'); gr.addColorStop(0.5, '#e02a1c'); gr.addColorStop(1, '#8a120a');
      g.fillStyle = gr; g.beginPath(); g.arc(24, 24, 18, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(18, 16, 5, 3, -0.6, 0, Math.PI * 2); g.fill();
    } else if (name === 'trowel') {
      g.translate(24, 24); g.rotate(-Math.PI / 4);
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
    }
    g.restore();
  }

  /* ---------- Инициализация DOM: миниатюры и иконки ---------- */
  function initUI() {
    document.querySelectorAll('canvas.thumb').forEach((c) => {
      const kind = c.dataset.kind, id = c.dataset.id;
      const ctx = c.getContext('2d');
      if (kind === 'face') drawFace(ctx, id, c.width);
      else if (kind === 'shirt') drawShirt(ctx, id, c.width);
    });
    const names = ['sword', 'superball', 'trowel', 'cola'];
    document.querySelectorAll('#hotbar .slot').forEach((slot) => {
      const idx = (parseInt(slot.dataset.slot, 10) || 1) - 1;
      const cv = slot.querySelector('canvas.slot-icon');
      if (cv) drawIcon(cv, names[idx]);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUI);
  else initUI();

  window.Tex = {
    BRICK_COLORS,
    studMaterials, makeBlock,
    drawFace, drawShirt, faceTexture, shirtTexture,
    skybox, spawnTexture, trussTexture,
    drawIcon, initUI
  };
})();
