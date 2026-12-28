/* ===== player.js — персонаж из 6 блоков, шапки (встроенные и .obj/.glb), одежда, анимации, обломки, пузыри чата, AvatarView ===== */
(function () {
  'use strict';
  const PI = Math.PI;

  /* avatar = { colors:{head,torso,leftArm,rightArm,leftLeg,rightLeg}, capDir:'front'|'back',
                hats:[{id,builtin,fileType,config,url?}], face:{id,builtin,fileType}|null,
                shirt|pants|tshirt:{id,builtin,fileType}|null }   (формат avatarRender с сервера) */
  const DEFAULT_COLORS = {
    head: '#f5cd30', torso: '#0d69ac', leftArm: '#f5cd30', rightArm: '#f5cd30', leftLeg: '#a4bd47', rightLeg: '#a4bd47'
  };
  const DEFAULT_AVATAR = { colors: DEFAULT_COLORS, capDir: 'front', hats: [], face: null, shirt: null, pants: null, tshirt: null };
  const strip = (id) => String(id || '').replace(/^(face|tshirt|hat|gear)_/, '');
  function normAvatar(a) {
    a = a || {};
    return {
      colors: Object.assign({}, DEFAULT_COLORS, a.colors || {}), capDir: a.capDir === 'back' ? 'back' : 'front',
      hats: Array.isArray(a.hats) ? a.hats.slice(0, 3) : [], face: a.face || null,
      shirt: a.shirt || null, pants: a.pants || null, tshirt: a.tshirt || null
    };
  }

  /* ---------- Общая геометрия (персонаж смотрит в +Z, правая рука на -X) ---------- */
  const torsoGeo = new THREE.BoxGeometry(2, 2, 1);
  const limbGeo = new THREE.BoxGeometry(1, 2, 1);
  const headGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0, -0.5), new THREE.Vector2(0.55, -0.5), new THREE.Vector2(0.625, -0.42),
    new THREE.Vector2(0.625, 0.42), new THREE.Vector2(0.55, 0.5), new THREE.Vector2(0, 0.5)
  ], 24);
  const faceGeo = new THREE.CylinderGeometry(0.632, 0.632, 0.8, 12, 1, true, -0.6, 1.2);
  [torsoGeo, limbGeo, headGeo, faceGeo].forEach((g) => { g.userData = { shared: true }; });

  function lambert(color) { return new THREE.MeshLambertMaterial({ color, flatShading: true }); }
  function box(w, h, d, color, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
    m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; return m;
  }
  function dome(r, color, y) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 8, 0, PI * 2, 0, PI / 2), lambert(color));
    m.position.y = y; m.castShadow = true; return m;
  }
  function cyl(rt, rb, h, color, y, seg) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 16), lambert(color));
    m.position.y = y; m.castShadow = true; return m;
  }
  function disposeTree(obj) {
    obj.traverse((o) => {
      if (o.geometry && !o.userData.sharedGeo && !(o.geometry.userData && o.geometry.userData.shared)) o.geometry.dispose();
      if (o.material) {
        const arr = Array.isArray(o.material) ? o.material : [o.material];
        arr.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
  }

  /* ---------- Встроенные шапки (начало координат = центр головы, макушка y=0.5) ---------- */
  function buildHat(key, capDir) {
    key = strip(key);
    const g = new THREE.Group();
    if (key === 'domino') {
      g.add(cyl(0.7, 0.66, 0.34, '#111111', 0.67));
      g.add(cyl(0.64, 0.64, 0.06, '#1c1c1c', 0.87));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * PI * 2, tile = new THREE.Group();
        tile.add(box(0.28, 0.52, 0.08, '#ffffff', 0, 0, 0));
        tile.add(box(0.26, 0.03, 0.09, '#111111', 0, 0, 0));
        tile.add(box(0.06, 0.06, 0.09, '#111111', 0, 0.14, 0));
        tile.add(box(0.06, 0.06, 0.09, '#111111', -0.07, -0.14, 0));
        tile.add(box(0.06, 0.06, 0.09, '#111111', 0.07, -0.14, 0));
        tile.position.set(Math.sin(a) * 0.7, 1.08, Math.cos(a) * 0.7); tile.rotation.y = a; g.add(tile);
      }
    } else if (key === 'valkyrie') {
      g.add(dome(0.7, '#d4af37', 0.3)); g.add(cyl(0.72, 0.72, 0.12, '#b8921f', 0.36));
      [-1, 1].forEach((s) => {
        const wing = new THREE.Group(); wing.position.set(s * 0.7, 0.55, 0);
        for (let k = 0; k < 3; k++) {
          const r = 0.25 + k * 0.42, len = 0.95 - k * 0.12;
          const f = box(len, 0.08, 0.26, '#ffffff', s * (len / 2) * Math.cos(r), (len / 2) * Math.sin(r), 0);
          f.rotation.z = s * r; wing.add(f);
        }
        g.add(wing);
      });
    } else if (key === 'fedora') {
      g.add(cyl(1.0, 1.0, 0.07, '#4a6a8f', 0.53, 20)); g.add(cyl(0.5, 0.58, 0.5, '#4a6a8f', 0.78, 20)); g.add(cyl(0.6, 0.6, 0.13, '#14233a', 0.6, 20));
    } else if (key === 'cap') {
      const d = capDir === 'back' ? -1 : 1;
      g.add(dome(0.68, '#c4281c', 0.3)); g.add(box(0.9, 0.06, 0.55, '#9b1f15', 0, 0.34, d * 0.88)); g.add(box(0.14, 0.06, 0.14, '#9b1f15', 0, 0.98, 0));
    } else if (key === 'shades') {
      [-1, 1].forEach((s) => {
        const x = s * 0.22, z = Math.sqrt(0.625 * 0.625 - x * x) + 0.03;
        const lens = box(0.36, 0.2, 0.06, '#0a0a0a', x, 0.09, z); lens.rotation.y = s * 0.36; g.add(lens);
        const temple = box(0.05, 0.05, 0.45, '#0a0a0a', s * 0.56, 0.1, 0.28); temple.rotation.y = -s * 0.57; g.add(temple);
      });
      g.add(box(0.12, 0.05, 0.05, '#0a0a0a', 0, 0.12, 0.64));
    } else if (key === 'hardhat') {
      g.add(dome(0.7, '#f58a0a', 0.3)); g.add(box(0.14, 0.1, 1.1, '#d97706', 0, 0.99, 0)); g.add(box(1.0, 0.06, 0.4, '#f58a0a', 0, 0.34, 0.82));
    }
    return g;
  }

  /* ---------- Пользовательские шапки (.obj / .glb) ---------- */
  const modelCache = new Map();
  function loadModel(url, ext) {
    if (modelCache.has(url)) return modelCache.get(url);
    const p = new Promise((res, rej) => {
      if (ext === 'glb') {
        if (!THREE.GLTFLoader) return rej(new Error('GLTFLoader missing'));
        new THREE.GLTFLoader().load(url, (g) => res(g.scene), undefined, rej);
      } else {
        if (!THREE.OBJLoader) return rej(new Error('OBJLoader missing'));
        new THREE.OBJLoader().load(url, (o) => res(o), undefined, rej);
      }
    });
    modelCache.set(url, p);
    p.catch(() => modelCache.delete(url));
    return p;
  }
  const texCache = new Map();
  function loadTexture(url, glb) {
    const key = url + (glb ? '#g' : '');
    if (texCache.has(key)) return texCache.get(key);
    const p = new Promise((res, rej) => { new THREE.TextureLoader().load(url, (t) => { t.flipY = !glb; t.needsUpdate = true; res(t); }, undefined, rej); });
    texCache.set(key, p); p.catch(() => texCache.delete(key)); return p;
  }
  function toLambert(m) {
    return new THREE.MeshLambertMaterial({
      color: m && m.color ? m.color.clone() : new THREE.Color(0xcccccc), map: (m && m.map) || null, flatShading: true,
      transparent: !!(m && m.transparent), opacity: m && m.opacity != null ? m.opacity : 1, side: THREE.DoubleSide
    });
  }
  function attachCustomHat(parent, hat, onChange) {
    const holder = new THREE.Group();
    const cfg = hat.config || {};
    const off = cfg.offset || [0, 0, 0], rot = cfg.rot || [0, 0, 0];
    holder.scale.setScalar(cfg.scale || 1);
    holder.position.set(off[0], 0.5 + off[1], off[2]);
    holder.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(holder);
    const url = hat.url || (hat.id ? window.Tex.assetUrl(hat.id) : null);
    if (!url) return;
    const texUrl = hat.texUrl || (hat.tex && hat.id ? '/asset/' + hat.id + '/tex' : null);
    const texP = texUrl ? loadTexture(texUrl, hat.fileType === 'glb') : Promise.resolve(null);
    Promise.all([loadModel(url, hat.fileType), texP.catch(() => null)]).then(([src, tex]) => {
      if (!holder.parent) return;
      const m = src.clone(true);
      m.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true; o.userData.sharedGeo = true;
        o.material = Array.isArray(o.material) ? o.material.map(toLambert) : toLambert(o.material);
        if (tex) (Array.isArray(o.material) ? o.material : [o.material]).forEach((mt) => { mt.map = tex; mt.color.set(0xffffff); mt.needsUpdate = true; });
      });
      const bb = new THREE.Box3().setFromObject(m), size = new THREE.Vector3(), ctr = new THREE.Vector3();
      bb.getSize(size); bb.getCenter(ctr);
      const k = 1.4 / (Math.max(size.x, size.y, size.z) || 1);
      const inner = new THREE.Group();
      m.position.set(-ctr.x, -bb.min.y, -ctr.z);
      inner.add(m); inner.scale.setScalar(k);
      holder.add(inner);
      if (onChange) onChange();
    }).catch(() => { /* битая модель — просто без шапки */ });
  }

  /* ---------- Материал грани с наложением одежды / декалей ---------- */
  function makeFaceMat(color, layers, onChange) {
    if (!layers.length) return lambert(color);
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    const redraw = () => {
      g.clearRect(0, 0, 128, 128); g.fillStyle = color; g.fillRect(0, 0, 128, 128);
      layers.forEach((l) => {
        if (l.decal) {
          const t = document.createElement('canvas'); t.width = t.height = 128;
          window.Tex.drawDecal(t.getContext('2d'), l.decal, 128); g.drawImage(t, 16, 14, 96, 96);
        } else if (l.im) {
          if (l.inset) g.drawImage(l.im, 16, 14, 96, 96); else g.drawImage(l.im, 0, 0, 128, 128);
        }
      });
      tex.needsUpdate = true;
      if (onChange) onChange();
    };
    layers.forEach((l) => {
      if (l.asset) window.Tex.loadImage(window.Tex.assetUrl(l.asset)).then((im) => { l.im = im; redraw(); }).catch(() => { /* ignore */ });
    });
    redraw();
    return new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true, map: tex });
  }
  function setMats(mesh, mats) {
    const old = mesh.material;
    (Array.isArray(old) ? old : [old]).forEach((m) => { if (m && m.dispose) { if (m.map) m.map.dispose(); m.dispose(); } });
    mesh.material = mats;
  }

  /* ---------- Спрайты: имя и Bubble Chat ---------- */
  function roundRectPath(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function makeNameSprite(name, color, icon) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 40;
    const g = c.getContext('2d');
    g.font = 'bold 22px Arial, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
    const IC = 28, GAP = 4;
    let tw = Math.min(g.measureText(name).width, 210);
    if (g.measureText(name).width > 210) g.font = 'bold ' + Math.max(12, Math.floor(22 * 210 / g.measureText(name).width)) + 'px Arial, sans-serif';
    tw = Math.min(g.measureText(name).width, 210);
    const total = tw + (icon ? IC + GAP : 0), x0 = 128 - total / 2;
    if (icon) g.drawImage(icon, x0, 6, IC, IC);
    const tx = x0 + (icon ? IC + GAP : 0);
    g.lineWidth = 5; g.strokeStyle = '#000'; g.strokeText(name, tx, 21);
    g.fillStyle = '#fff'; g.fillText(name, tx, 21); // ники не окрашиваются: всегда белые
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    sp.scale.set(256 / 40, 1, 1); sp.center.set(0.5, 0); sp.renderOrder = 998;
    return sp;
  }
  function makeBubbleSprite(text) {
    const FONT = '17px Arial, sans-serif', MAXW = 300, LH = 22, PAD = 12, TAIL = 14;
    const probe = document.createElement('canvas').getContext('2d'); probe.font = FONT;
    const words = text.split(' '), lines = [];
    let cur = '';
    words.forEach((w) => {
      while (probe.measureText(w).width > MAXW) {
        let n = w.length; while (n > 1 && probe.measureText(w.slice(0, n)).width > MAXW) n--;
        if (cur) { lines.push(cur); cur = ''; }
        lines.push(w.slice(0, n)); w = w.slice(n);
      }
      const test = cur ? cur + ' ' + w : w;
      if (probe.measureText(test).width > MAXW && cur) { lines.push(cur); cur = w; } else cur = test;
    });
    if (cur) lines.push(cur);
    const shown = lines.slice(0, 4);
    let tw = 0; shown.forEach((l) => { tw = Math.max(tw, probe.measureText(l).width); });
    const W = Math.ceil(tw + PAD * 2 + 4), bodyH = shown.length * LH + PAD * 2, H = bodyH + TAIL + 4;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.strokeStyle = '#888888'; g.lineWidth = 2;
    roundRectPath(g, 2, 2, W - 4, bodyH, 10); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(W / 2 - 8, bodyH + 1); g.lineTo(W / 2, bodyH + TAIL); g.lineTo(W / 2 + 8, bodyH + 1); g.closePath(); g.fillStyle = '#fff'; g.fill();
    g.beginPath(); g.moveTo(W / 2 - 8, bodyH + 2); g.lineTo(W / 2, bodyH + TAIL); g.lineTo(W / 2 + 8, bodyH + 2); g.stroke();
    g.fillStyle = '#ffffff'; g.fillRect(W / 2 - 7, bodyH, 14, 3);
    g.fillStyle = '#000'; g.font = FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    shown.forEach((l, i) => g.fillText(l, W / 2, PAD + 2 + LH * i + LH / 2));
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false }));
    sp.scale.set(W / 40, H / 40, 1); sp.center.set(0.5, 0); sp.renderOrder = 999;
    return sp;
  }

  /* ---------- Гиры в руке (слоты 1-6; +Z = «вперёд», когда рука вытянута) ---------- */
  const MODEL_SLOT = { sword: 1, ball: 2, trowel: 3, cola: 4, gun: 5, rocket: 6, launcher: 6 };
  function buildCustomTool(spec) {
    const m = MODEL_SLOT[String((spec && spec.model) || '').toLowerCase()];
    if (m) return buildTool(m);
    const sz = (spec && spec.size) || [0.5, 0.5, 3], c = '#' + ((spec && spec.color) || [0.7, 0.7, 0.75]).map((v) => ('0' + Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16)).slice(-2)).join('');
    const g = new THREE.Group();
    const w = Math.max(0.1, Math.min(6, sz[0])), h = Math.max(0.1, Math.min(6, sz[1])), d = Math.max(0.2, Math.min(8, sz[2]));
    g.add(box(0.2, 0.2, 0.6, '#6b3f1d', 0, 0, 0)); g.add(box(w, h, d, c, 0, 0, 0.3 + d / 2));
    return g;
  }
  function buildTool(slot) {
    const g = new THREE.Group();
    if (slot === 1) { // Linked Sword
      g.add(box(0.2, 0.2, 0.7, '#6b3f1d', 0, 0, 0)); g.add(box(0.9, 0.16, 0.16, '#333333', 0, 0, 0.42));
      g.add(box(0.32, 0.1, 2.3, '#c8c8c8', 0, 0, 1.65)); g.add(box(0.1, 0.12, 2.1, '#8d8d8d', 0, 0, 1.6));
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 4), lambert('#c8c8c8'));
      tip.rotation.x = PI / 2; tip.rotation.y = PI / 4; tip.position.z = 3.0; tip.scale.set(1, 1, 0.35); g.add(tip);
    } else if (slot === 2) { // Superball
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), lambert('#e02a1c')); s.position.z = 0.35; s.castShadow = true; g.add(s);
    } else if (slot === 3) { // Trowel
      g.add(box(0.2, 0.2, 0.7, '#d17a22', 0, 0, 0)); g.add(box(0.12, 0.12, 0.4, '#555555', 0, 0, 0.5));
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.1, 4), lambert('#b5b5b5'));
      blade.rotation.x = PI / 2; blade.rotation.y = PI / 4; blade.scale.set(1, 1, 0.2); blade.position.z = 1.25; g.add(blade);
    } else if (slot === 4) { // Cola
      const can = cyl(0.3, 0.3, 0.85, '#c4281c', 0, 14); can.rotation.x = PI / 2; can.position.z = 0.3; g.add(can);
      const top = cyl(0.3, 0.3, 0.08, '#d6d6d6', 0, 14); top.rotation.x = PI / 2; top.position.z = 0.75; g.add(top);
      const stripe = cyl(0.31, 0.31, 0.2, '#ffffff', 0, 14); stripe.rotation.x = PI / 2; stripe.position.z = 0.3; g.add(stripe);
    } else if (slot === 5) { // Paintball Gun
      g.add(box(0.26, 0.36, 0.95, '#f28c28', 0, 0.05, 0.5)); g.add(box(0.12, 0.12, 0.9, '#333333', 0, 0.1, 1.35));
      const hop = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), lambert('#3c8c3c')); hop.position.set(0, 0.42, 0.4); g.add(hop);
      g.add(box(0.2, 0.45, 0.2, '#555555', 0, -0.3, 0.25));
    } else if (slot === 6) { // Rocket Launcher
      g.add(box(0.5, 0.5, 2.4, '#5a6b3a', 0, 0.12, 0.95)); g.add(box(0.62, 0.62, 0.3, '#333333', 0, 0.12, -0.2));
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 8), lambert('#c4281c'));
      nose.rotation.x = PI / 2; nose.position.set(0, 0.12, 2.5); g.add(nose);
      g.add(box(0.15, 0.4, 0.15, '#555555', 0, -0.3, 0.5));
    }
    return g;
  }

  /* =====================================================================
     ПЕРСОНАЖ
  ===================================================================== */
  class BrickChar {
    constructor(avatar, name, nickColor) {
      this.group = new THREE.Group(); // origin = подошвы
      this.avatar = null; this.phase = 0; this.holding = 0; this.act = null;
      this.bubble = null; this.bubbleTime = 0; this.nameSprite = null; this.onChange = null;
      this._notify = () => { if (this.onChange) this.onChange(); };

      this.torso = new THREE.Mesh(torsoGeo, lambert('#fff')); this.torso.position.y = 3; this.torso.castShadow = true;
      this.headGroup = new THREE.Group(); this.headGroup.position.y = 4.5;
      this.head = new THREE.Mesh(headGeo, lambert('#fff')); this.head.castShadow = true;
      this.face = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      this.head.add(this.face);
      this.hatGroup = new THREE.Group();
      this.headGroup.add(this.head, this.hatGroup);

      const mkLimb = (x, y) => {
        const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
        const m = new THREE.Mesh(limbGeo, lambert('#fff')); m.position.y = -1; m.castShadow = true; pivot.add(m);
        return { pivot, mesh: m };
      };
      const lA = mkLimb(1.5, 4), rA = mkLimb(-1.5, 4), lL = mkLimb(0.5, 2), rL = mkLimb(-0.5, 2);
      this.armL = lA.pivot; this.armR = rA.pivot; this.legL = lL.pivot; this.legR = rL.pivot;
      this.toolMount = new THREE.Group(); this.toolMount.position.set(0, -1.75, 0); this.armR.add(this.toolMount);
      this.parts = { head: this.head, torso: this.torso, leftArm: lA.mesh, rightArm: rA.mesh, leftLeg: lL.mesh, rightLeg: rL.mesh };
      this.group.add(this.torso, this.headGroup, this.armL, this.armR, this.legL, this.legR);

      this.setAvatar(avatar);
      if (name) this.setName(name, nickColor);
    }

    setAvatar(av) {
      av = this.avatar = normAvatar(av);
      const c = av.colors, n = this._notify;
      const asset = (x) => (x && x.id && x.fileType ? [{ asset: x.id }] : []);
      const shirtL = asset(av.shirt), pantsL = asset(av.pants);
      let tL = [];
      if (av.tshirt) tL = av.tshirt.builtin ? [{ decal: strip(av.tshirt.builtin) }] : (av.tshirt.id && av.tshirt.fileType ? [{ asset: av.tshirt.id, inset: true }] : []);
      const clone = (arr) => arr.map((l) => Object.assign({}, l));

      setMats(this.head, lambert(c.head));
      const limb = (mesh, color, layers) => {
        const side = makeFaceMat(color, clone(layers), n), plain = lambert(color);
        setMats(mesh, [side, side, plain, plain, side, side]);
      };
      limb(this.parts.leftArm, c.leftArm, shirtL); limb(this.parts.rightArm, c.rightArm, shirtL);
      limb(this.parts.leftLeg, c.leftLeg, pantsL); limb(this.parts.rightLeg, c.rightLeg, pantsL);
      const tSide = makeFaceMat(c.torso, clone(shirtL), n), tFront = makeFaceMat(c.torso, clone(shirtL).concat(clone(tL)), n), tPlain = lambert(c.torso);
      setMats(this.torso, [tSide, tSide, tPlain, tPlain, tFront, tSide]);

      // Лицо
      if (this.face.material.map) this.face.material.map.dispose();
      if (av.face && av.face.builtin) this.face.material.map = window.Tex.faceTexture(strip(av.face.builtin));
      else if (av.face && av.face.id && av.face.fileType) this.face.material.map = window.Tex.assetTexture(av.face.id, n);
      else this.face.material.map = window.Tex.faceTexture('default');
      this.face.material.needsUpdate = true;

      // Шапки (до 3)
      while (this.hatGroup.children.length) { const h = this.hatGroup.children[0]; this.hatGroup.remove(h); disposeTree(h); }
      av.hats.forEach((h) => {
        if (h.builtin) this.hatGroup.add(buildHat(h.builtin, av.capDir));
        else attachCustomHat(this.hatGroup, h, n);
      });
      n();
    }

    // rank: 'creator' | 'admin' | null — значок рядом с ником (ник всегда белый)
    setName(name, color, rank) {
      name = String(name || ''); const tok = this._nameTok = (this._nameTok || 0) + 1;
      let icon = null;
      const build = () => {
        const vis = this.nameSprite ? this.nameSprite.visible : true;
        if (this.nameSprite) { this.group.remove(this.nameSprite); disposeTree(this.nameSprite); }
        this.nameSprite = makeNameSprite(name, color, icon);
        this.nameSprite.visible = vis;
        this.nameSprite.position.y = 5.8; this.group.add(this.nameSprite);
      };
      if (rank && window.Tex) icon = Tex.rankIcon(rank, 56, () => { if (tok === this._nameTok) build(); });
      build();
    }
    setHolding(slot, spec) {
      this.holding = slot | 0;
      while (this.toolMount.children.length) { const t = this.toolMount.children[0]; this.toolMount.remove(t); disposeTree(t); }
      this.toolMount.rotation.set(0, 0, 0);
      if (this.holding > 6) this.toolMount.add(buildCustomTool(spec)); else if (this.holding > 0) this.toolMount.add(buildTool(this.holding));
    }

    swing() { this.act = { name: 'swing', t: 0, dur: 0.3 }; }
    lunge() { this.act = { name: 'lunge', t: 0, dur: 0.6 }; }
    throwBall() { this.act = { name: 'throw', t: 0, dur: 0.3 }; }
    build() { this.act = { name: 'build', t: 0, dur: 0.4 }; }
    drink() { this.act = { name: 'drink', t: 0, dur: 1.0 }; }
    shoot() { this.act = { name: 'shoot', t: 0, dur: 0.25 }; }

    // st: { moving, airborne, speed }
    update(dt, st) {
      st = st || {};
      let armRx = null, toolRx = 0;
      if (st.airborne) {            // прыжок: обе руки на 180° вверх, ноги прямые
        this.armL.rotation.x = -PI; this.armR.rotation.x = -PI; this.legL.rotation.x = 0; this.legR.rotation.x = 0;
      } else if (st.moving) {       // ходьба: жёсткая синусоида, противофаза
        this.phase += dt * 9 * (st.speed || 1);
        const s = Math.sin(this.phase) * 0.9;
        this.legL.rotation.x = s; this.legR.rotation.x = -s; this.armL.rotation.x = -s; this.armR.rotation.x = s;
      } else {
        this.phase = 0;
        this.legL.rotation.x = 0; this.legR.rotation.x = 0; this.armL.rotation.x = 0; this.armR.rotation.x = 0;
      }
      if (this.holding > 0 && !st.airborne) armRx = -PI / 2;
      if (this.act) {
        const a = this.act; a.t += dt;
        const p = Math.min(1, a.t / a.dur);
        if (a.name === 'swing') armRx = -PI + p * (PI / 2);
        else if (a.name === 'lunge') {
          armRx = -PI / 2;
          const k = p < 0.15 ? p / 0.15 : (p > 0.75 ? (1 - p) / 0.25 : 1);
          toolRx = (PI / 2) * k;
        } else if (a.name === 'throw') armRx = -PI + p * PI * 0.8;
        else if (a.name === 'build') armRx = -PI / 2 - Math.sin(p * PI) * 0.7;
        else if (a.name === 'shoot') armRx = -PI / 2 - Math.sin(p * PI) * 0.35;
        else if (a.name === 'drink') {
          const k = Math.min(1, p * 6, (1 - p) * 6);
          armRx = -PI / 2 - k * 0.9; toolRx = -k * 0.9;
        }
        if (a.t >= a.dur) this.act = null;
      }
      if (armRx !== null) this.armR.rotation.x = armRx;
      this.toolMount.rotation.x = toolRx;
      if (this.bubble) { this.bubbleTime -= dt; if (this.bubbleTime <= 0) this.clearBubble(); }
    }

    showBubble(text, seconds) {
      this.clearBubble();
      this.bubble = makeBubbleSprite(String(text || '').slice(0, 100));
      this.bubble.position.y = 6.9; this.group.add(this.bubble); this.bubbleTime = seconds || 6;
    }
    clearBubble() {
      if (!this.bubble) return;
      this.group.remove(this.bubble); disposeTree(this.bubble); this.bubble = null; this.bubbleTime = 0;
    }
    setFirstPerson(on) { this.headGroup.visible = !on; if (this.nameSprite) this.nameSprite.visible = !on; }
    dispose() {
      this.clearBubble();
      this.group.traverse((o) => {
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      });
      if (this.group.parent) this.group.parent.remove(this.group);
    }
  }

  /* ---------- Обломки: персонаж рассыпается на 6 кубов + шапки ---------- */
  const Debris = {
    list: [], life: 5.2, gravity: -80,
    floorFn: function () { return 0; }, // game.js подменяет: (x,z)=> высота пола или -Infinity
    explode(scene, char, origin) {
      char.group.updateMatrixWorld(true);
      const center = origin ? origin.clone() : new THREE.Vector3().setFromMatrixPosition(char.torso.matrixWorld);
      const targets = Object.keys(char.parts).map((k) => char.parts[k]);
      if (char.hatGroup.children.length) targets.push(char.hatGroup);
      targets.forEach((src) => {
        const obj = src.clone();
        src.matrixWorld.decompose(obj.position, obj.quaternion, obj.scale);
        obj.visible = true; scene.add(obj);
        let halfH = 0.3;
        if (src.geometry) {
          if (!src.geometry.boundingBox) src.geometry.computeBoundingBox();
          const sz = new THREE.Vector3(); src.geometry.boundingBox.getSize(sz);
          halfH = Math.min(sz.x, sz.y, sz.z) / 2;
        }
        const dir = obj.position.clone().sub(center); dir.y += 0.5;
        if (dir.lengthSq() < 0.001) dir.set(Math.random() - 0.5, 1, Math.random() - 0.5);
        dir.normalize();
        this.list.push({
          obj, halfH, age: 0,
          vel: new THREE.Vector3(dir.x * 7 + (Math.random() - 0.5) * 4, 14 + Math.random() * 8, dir.z * 7 + (Math.random() - 0.5) * 4),
          ang: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14)
        });
      });
    },
    update(dt) {
      for (let i = this.list.length - 1; i >= 0; i--) {
        const d = this.list[i];
        d.age += dt; d.vel.y += this.gravity * dt;
        d.obj.position.addScaledVector(d.vel, dt);
        d.obj.rotation.x += d.ang.x * dt; d.obj.rotation.y += d.ang.y * dt; d.obj.rotation.z += d.ang.z * dt;
        const floor = this.floorFn(d.obj.position.x, d.obj.position.z);
        if (floor > -Infinity && d.obj.position.y - d.halfH < floor && d.vel.y < 0) {
          d.obj.position.y = floor + d.halfH; d.vel.y *= -0.35; d.vel.x *= 0.7; d.vel.z *= 0.7; d.ang.multiplyScalar(0.6);
          if (Math.abs(d.vel.y) < 2) d.vel.y = 0;
        }
        if (d.age > this.life || d.obj.position.y < -120) { if (d.obj.parent) d.obj.parent.remove(d.obj); this.list.splice(i, 1); }
      }
    },
    clear() { this.list.forEach((d) => { if (d.obj.parent) d.obj.parent.remove(d.obj); }); this.list.length = 0; }
  };

  /* =====================================================================
     AvatarView — 3D-превью в обычном <canvas> (один общий WebGL-контекст на все превью)
  ===================================================================== */
  let shared = null;
  function getShared() {
    if (shared) return shared;
    const canvas = document.createElement('canvas');
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.setClearColor(0x000000, 0);
    shared = { canvas, r }; return shared;
  }
  const views = new Set();
  let loopOn = false;
  function tick() {
    requestAnimationFrame(tick);
    views.forEach((v) => {
      if (!v.canvas.isConnected || v.canvas.offsetParent === null) return;
      if (v.autoRotate && !v.dragging) { v.yaw += 0.012; v.dirty = true; }
      if (v.dirty) { v.dirty = false; v.render(); }
    });
  }
  class AvatarView {
    // opts: { avatar, yaw, bg, autoRotate, focus:'body'|'head', plate:true }
    constructor(canvas, opts) {
      opts = opts || {};
      this.canvas = canvas; this.ctx = canvas.getContext('2d');
      this.bg = opts.bg === undefined ? '#bfe1f7' : opts.bg;
      this.yaw = opts.yaw != null ? opts.yaw : 0.5; this.autoRotate = !!opts.autoRotate;
      this.dirty = true; this.dragging = false;
      this.scene = new THREE.Scene();
      this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x888866, 0.75));
      const dl = new THREE.DirectionalLight(0xffffff, 0.8); dl.position.set(6, 12, 10); this.scene.add(dl);
      this.cam = new THREE.PerspectiveCamera(35, canvas.width / canvas.height, 0.1, 100);
      if (opts.focus === 'head') { this.cam.position.set(0, 5.4, 6.5); this.cam.lookAt(0, 4.8, 0); }
      else { this.cam.position.set(0, 3.6, 14); this.cam.lookAt(0, 2.6, 0); }
      if (opts.plate !== false) {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(8, 0.5, 8), lambert('#4fa03f')); plate.position.y = -0.25; this.scene.add(plate);
      }
      this.char = new BrickChar(opts.avatar || null);
      this.char.onChange = () => { this.dirty = true; };
      this.scene.add(this.char.group);

      let lastX = 0;
      const down = (x) => { this.dragging = true; lastX = x; };
      const move = (x) => { if (this.dragging) { this.yaw += (x - lastX) * 0.012; lastX = x; this.dirty = true; } };
      const up = () => { this.dragging = false; };
      canvas.addEventListener('mousedown', (e) => down(e.clientX));
      this._mm = (e) => move(e.clientX); this._mu = up;
      window.addEventListener('mousemove', this._mm); window.addEventListener('mouseup', this._mu);
      canvas.addEventListener('touchstart', (e) => down(e.touches[0].clientX), { passive: true });
      canvas.addEventListener('touchmove', (e) => move(e.touches[0].clientX), { passive: true });
      canvas.addEventListener('touchend', up);

      views.add(this);
      if (!loopOn) { loopOn = true; requestAnimationFrame(tick); }
    }
    setAvatar(av) { this.char.setAvatar(av); this.dirty = true; }
    setYaw(y) { this.yaw = y; this.dirty = true; }
    render() {
      const s = getShared(), w = this.canvas.width, h = this.canvas.height;
      if (s.canvas.width !== w || s.canvas.height !== h) s.r.setSize(w, h, false);
      this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
      this.char.group.rotation.y = this.yaw;
      s.r.render(this.scene, this.cam);
      const g = this.ctx; g.clearRect(0, 0, w, h);
      if (this.bg && this.bg !== 'transparent') { g.fillStyle = this.bg; g.fillRect(0, 0, w, h); }
      g.drawImage(s.canvas, 0, 0, w, h);
    }
    destroy() {
      views.delete(this);
      window.removeEventListener('mousemove', this._mm); window.removeEventListener('mouseup', this._mu);
      this.char.dispose();
    }
  }

  window.BrickChar = BrickChar;
  window.Debris = Debris;
  window.AvatarView = AvatarView;
  window.DEFAULT_AVATAR = DEFAULT_AVATAR;
  window.normAvatar = normAvatar;
})();
