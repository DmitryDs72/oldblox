/* ===== player.js — R6-модель, шапки, анимации, обломки, Bubble Chat ===== */
(function () {
  'use strict';

  const DEFAULT_SKIN = {
    colors: {
      head: '#f5cd30', torso: '#0d69ac', leftArm: '#f5cd30',
      rightArm: '#f5cd30', leftLeg: '#a4bd47', rightLeg: '#a4bd47'
    },
    hat: 'none', face: 'default', shirt: 'none', capDir: 'front'
  };

  const PI = Math.PI;

  /* ---------- Общая геометрия (модель смотрит в +Z, правая рука на -X) ---------- */
  const torsoGeo = new THREE.BoxGeometry(2, 2, 1);
  const limbGeo = new THREE.BoxGeometry(1, 2, 1);
  const headGeo = new THREE.LatheGeometry([
    new THREE.Vector2(0, -0.5), new THREE.Vector2(0.55, -0.5), new THREE.Vector2(0.625, -0.42),
    new THREE.Vector2(0.625, 0.42), new THREE.Vector2(0.55, 0.5), new THREE.Vector2(0, 0.5)
  ], 24);
  const faceGeo = new THREE.CylinderGeometry(0.632, 0.632, 0.8, 12, 1, true, -0.6, 1.2);

  function lambert(color) { return new THREE.MeshLambertMaterial({ color, flatShading: true }); }
  function box(w, h, d, color, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(color));
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    return m;
  }
  function dome(r, color, y) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 8, 0, PI * 2, 0, PI / 2), lambert(color));
    m.position.y = y; m.castShadow = true;
    return m;
  }
  function cyl(rt, rb, h, color, y, seg) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 16), lambert(color));
    m.position.y = y; m.castShadow = true;
    return m;
  }

  /* ---------- ШАПКИ (начало координат = центр головы, макушка y=0.5) ---------- */
  function buildHat(type, capDir) {
    const g = new THREE.Group();
    if (!type || type === 'none') return g;

    if (type === 'domino') {
      g.add(cyl(0.7, 0.66, 0.34, '#111111', 0.67));
      g.add(cyl(0.64, 0.64, 0.06, '#1c1c1c', 0.87));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * PI * 2;
        const tile = new THREE.Group();
        tile.add(box(0.28, 0.52, 0.08, '#ffffff', 0, 0, 0));
        tile.add(box(0.26, 0.03, 0.09, '#111111', 0, 0, 0));
        tile.add(box(0.06, 0.06, 0.09, '#111111', 0, 0.14, 0));
        tile.add(box(0.06, 0.06, 0.09, '#111111', -0.07, -0.14, 0));
        tile.add(box(0.06, 0.06, 0.09, '#111111', 0.07, -0.14, 0));
        tile.position.set(Math.sin(a) * 0.7, 1.08, Math.cos(a) * 0.7);
        tile.rotation.y = a;
        g.add(tile);
      }
    } else if (type === 'valkyrie') {
      g.add(dome(0.7, '#d4af37', 0.3));
      g.add(cyl(0.72, 0.72, 0.12, '#b8921f', 0.36));
      [-1, 1].forEach((s) => {
        const wing = new THREE.Group();
        wing.position.set(s * 0.7, 0.55, 0);
        for (let k = 0; k < 3; k++) {
          const r = 0.25 + k * 0.42, len = 0.95 - k * 0.12;
          const f = box(len, 0.08, 0.26, '#ffffff', s * (len / 2) * Math.cos(r), (len / 2) * Math.sin(r), 0);
          f.rotation.z = s * r;
          wing.add(f);
        }
        g.add(wing);
      });
    } else if (type === 'fedora') {
      g.add(cyl(1.0, 1.0, 0.07, '#4a6a8f', 0.53, 20));
      g.add(cyl(0.5, 0.58, 0.5, '#4a6a8f', 0.78, 20));
      g.add(cyl(0.6, 0.6, 0.13, '#14233a', 0.6, 20));
    } else if (type === 'cap') {
      const d = capDir === 'back' ? -1 : 1;
      g.add(dome(0.68, '#c4281c', 0.3));
      g.add(box(0.9, 0.06, 0.55, '#9b1f15', 0, 0.34, d * 0.88));
      g.add(box(0.14, 0.06, 0.14, '#9b1f15', 0, 0.98, 0));
    } else if (type === 'shades') {
      [-1, 1].forEach((s) => {
        const x = s * 0.22;
        const z = Math.sqrt(0.625 * 0.625 - x * x) + 0.03;
        const lens = box(0.36, 0.2, 0.06, '#0a0a0a', x, 0.09, z);
        lens.rotation.y = s * 0.36;
        g.add(lens);
        const temple = box(0.05, 0.05, 0.45, '#0a0a0a', s * 0.56, 0.1, 0.28);
        temple.rotation.y = -s * 0.57;
        g.add(temple);
      });
      g.add(box(0.12, 0.05, 0.05, '#0a0a0a', 0, 0.12, 0.64));
    } else if (type === 'hardhat') {
      g.add(dome(0.7, '#f58a0a', 0.3));
      g.add(box(0.14, 0.1, 1.1, '#d97706', 0, 0.99, 0));
      g.add(box(1.0, 0.06, 0.4, '#f58a0a', 0, 0.34, 0.82));
    }
    return g;
  }

  function disposeTree(obj) {
    obj.traverse((o) => {
      if (o.geometry && !o.userData.sharedGeo) o.geometry.dispose();
      if (o.material) {
        const arr = Array.isArray(o.material) ? o.material : [o.material];
        arr.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      }
    });
  }

  /* ---------- Спрайты: имя и Bubble Chat ---------- */
  function roundRectPath(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function makeNameSprite(name) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 40;
    const g = c.getContext('2d');
    g.font = 'bold 22px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 5; g.strokeStyle = '#000'; g.strokeText(name, 128, 21);
    g.fillStyle = '#fff'; g.fillText(name, 128, 21);
    const tex = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.scale.set(256 / 40, 40 / 40, 1);
    sp.center.set(0.5, 0);
    sp.renderOrder = 998;
    return sp;
  }

  function makeBubbleSprite(text) {
    const FONT = '17px Arial, sans-serif', MAXW = 300, LH = 22, PAD = 12, TAIL = 14;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = FONT;
    const words = text.split(' '), lines = [];
    let cur = '';
    words.forEach((w) => {
      while (probe.measureText(w).width > MAXW) { // длинные слова режем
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
    // хвостик
    g.beginPath(); g.moveTo(W / 2 - 8, bodyH + 1); g.lineTo(W / 2, bodyH + TAIL); g.lineTo(W / 2 + 8, bodyH + 1); g.closePath();
    g.fillStyle = '#fff'; g.fill();
    g.beginPath(); g.moveTo(W / 2 - 8, bodyH + 2); g.lineTo(W / 2, bodyH + TAIL); g.lineTo(W / 2 + 8, bodyH + 2); g.stroke();
    g.fillStyle = '#ffffff'; g.fillRect(W / 2 - 7, bodyH, 14, 3);
    g.fillStyle = '#000'; g.font = FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    shown.forEach((l, i) => g.fillText(l, W / 2, PAD + 2 + LH * i + LH / 2));
    const tex = new THREE.CanvasTexture(c);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    sp.scale.set(W / 40, H / 40, 1);
    sp.center.set(0.5, 0);
    sp.renderOrder = 999;
    return sp;
  }

  /* ---------- Инструменты в руке (+Z локали = "вверх", когда рука вытянута вперёд) ---------- */
  function buildTool(slot) {
    const g = new THREE.Group();
    if (slot === 1) { // Linked Sword
      g.add(box(0.2, 0.2, 0.7, '#6b3f1d', 0, 0, 0));
      g.add(box(0.9, 0.16, 0.16, '#333333', 0, 0, 0.42));
      g.add(box(0.32, 0.1, 2.3, '#c8c8c8', 0, 0, 1.65));
      g.add(box(0.1, 0.12, 2.1, '#8d8d8d', 0, 0, 1.6));
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 4), lambert('#c8c8c8'));
      tip.rotation.x = PI / 2; tip.rotation.y = PI / 4; tip.position.z = 3.0; tip.scale.set(1, 1, 0.35); g.add(tip);
    } else if (slot === 2) { // Superball
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), lambert('#e02a1c'));
      s.position.z = 0.35; s.castShadow = true; g.add(s);
    } else if (slot === 3) { // Trowel
      g.add(box(0.2, 0.2, 0.7, '#d17a22', 0, 0, 0));
      g.add(box(0.12, 0.12, 0.4, '#555555', 0, 0, 0.5));
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.1, 4), lambert('#b5b5b5'));
      blade.rotation.x = PI / 2; blade.rotation.y = PI / 4; blade.scale.set(1, 1, 0.2); blade.position.z = 1.25; g.add(blade);
    } else if (slot === 4) { // Bloxy Cola
      const can = cyl(0.3, 0.3, 0.85, '#c4281c', 0, 14);
      can.rotation.x = PI / 2; can.position.z = 0.3; g.add(can);
      const top = cyl(0.3, 0.3, 0.08, '#d6d6d6', 0, 14); top.rotation.x = PI / 2; top.position.z = 0.75; g.add(top);
      const stripe = cyl(0.31, 0.31, 0.2, '#ffffff', 0, 14); stripe.rotation.x = PI / 2; stripe.position.z = 0.3; g.add(stripe);
    }
    return g;
  }

  /* ---------- КЛАСС ПЕРСОНАЖА R6 ---------- */
  class RobloxChar {
    constructor(skin, name) {
      this.group = new THREE.Group();     // origin = подошвы
      this.skin = null;
      this.phase = 0;
      this.holding = 0;
      this.act = null;
      this.bubble = null; this.bubbleTime = 0;
      this.nameSprite = null;

      this.torso = new THREE.Mesh(torsoGeo, lambert('#fff'));
      this.torso.position.y = 3; this.torso.castShadow = true;

      this.headGroup = new THREE.Group(); this.headGroup.position.y = 4.5;
      this.head = new THREE.Mesh(headGeo, lambert('#fff')); this.head.castShadow = true;
      this.face = new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      this.head.add(this.face);
      this.hatGroup = new THREE.Group();
      this.headGroup.add(this.head, this.hatGroup);

      const mkLimb = (x, y) => {
        const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
        const m = new THREE.Mesh(limbGeo, lambert('#fff')); m.position.y = -1; m.castShadow = true;
        pivot.add(m);
        return { pivot, mesh: m };
      };
      const lA = mkLimb(1.5, 4), rA = mkLimb(-1.5, 4), lL = mkLimb(0.5, 2), rL = mkLimb(-0.5, 2);
      this.armL = lA.pivot; this.armR = rA.pivot; this.legL = lL.pivot; this.legR = rL.pivot;

      this.toolMount = new THREE.Group(); this.toolMount.position.set(0, -1.75, 0.0);
      this.armR.add(this.toolMount);

      this.parts = {
        head: this.head, torso: this.torso,
        leftArm: lA.mesh, rightArm: rA.mesh, leftLeg: lL.mesh, rightLeg: rL.mesh
      };
      this.group.add(this.torso, this.headGroup, this.armL, this.armR, this.legL, this.legR);

      this.setSkin(skin || DEFAULT_SKIN);
      if (name) this.setName(name);
    }

    setSkin(skin) {
      const s = this.skin = {
        colors: Object.assign({}, DEFAULT_SKIN.colors, (skin && skin.colors) || {}),
        hat: (skin && skin.hat) || 'none',
        face: (skin && skin.face) || 'default',
        shirt: (skin && skin.shirt) || 'none',
        capDir: (skin && skin.capDir) || 'front'
      };
      const c = s.colors;
      const setMat = (mesh, color) => { if (mesh.material.dispose) mesh.material.dispose(); mesh.material = lambert(color); };
      setMat(this.head, c.head);
      setMat(this.parts.leftArm, c.leftArm); setMat(this.parts.rightArm, c.rightArm);
      setMat(this.parts.leftLeg, c.leftLeg); setMat(this.parts.rightLeg, c.rightLeg);

      // Торс: футболка рисуется на передней грани (+Z = индекс 4)
      const old = this.torso.material;
      if (Array.isArray(old)) { old.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); }
      else old.dispose();
      const base = lambert(c.torso);
      const fc = document.createElement('canvas'); fc.width = fc.height = 128;
      const fg = fc.getContext('2d'); fg.fillStyle = c.torso; fg.fillRect(0, 0, 128, 128);
      if (s.shirt !== 'none') {
        const tc = document.createElement('canvas'); tc.width = tc.height = 128;
        window.Tex.drawShirt(tc.getContext('2d'), s.shirt, 128);
        fg.drawImage(tc, 16, 14, 96, 96);
      }
      const front = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true, map: new THREE.CanvasTexture(fc) });
      this.torso.material = [base, base.clone(), base.clone(), base.clone(), front, base.clone()];

      // Лицо
      if (this.face.material.map) this.face.material.map.dispose();
      this.face.material.map = window.Tex.faceTexture(s.face);
      this.face.material.needsUpdate = true;

      // Шапка
      while (this.hatGroup.children.length) {
        const h = this.hatGroup.children[0];
        this.hatGroup.remove(h); disposeTree(h);
      }
      this.hatGroup.add(buildHat(s.hat, s.capDir));
    }

    setName(name) {
      if (this.nameSprite) { this.group.remove(this.nameSprite); disposeTree(this.nameSprite); }
      this.nameSprite = makeNameSprite(String(name || ''));
      this.nameSprite.position.y = 5.8;
      this.group.add(this.nameSprite);
    }

    setHolding(slot) {
      this.holding = slot | 0;
      while (this.toolMount.children.length) {
        const t = this.toolMount.children[0];
        this.toolMount.remove(t); disposeTree(t);
      }
      this.toolMount.rotation.set(0, 0, 0);
      if (this.holding > 0) this.toolMount.add(buildTool(this.holding));
    }

    // Действия (анимации инструментов)
    swing() { this.act = { name: 'swing', t: 0, dur: 0.3 }; }
    lunge() { this.act = { name: 'lunge', t: 0, dur: 0.6 }; }
    throwBall() { this.act = { name: 'throw', t: 0, dur: 0.3 }; }
    build() { this.act = { name: 'build', t: 0, dur: 0.4 }; }
    drink() { this.act = { name: 'drink', t: 0, dur: 1.0 }; }

    // st: { moving:bool, airborne:bool, speed:number (множитель темпа шага) }
    update(dt, st) {
      st = st || {};
      const holding = this.holding > 0;
      let armRx = null, toolRx = 0;

      // Ходьба / прыжок — жёсткая синусоида без инерции
      if (st.airborne) {
        this.armL.rotation.x = -PI;           // обе руки на 180° вверх
        this.armR.rotation.x = -PI;
        this.legL.rotation.x = 0; this.legR.rotation.x = 0;
      } else if (st.moving) {
        this.phase += dt * 9 * (st.speed || 1);
        const s = Math.sin(this.phase) * 0.9;
        this.legL.rotation.x = s; this.legR.rotation.x = -s;
        this.armL.rotation.x = -s; this.armR.rotation.x = s;
      } else {
        this.phase = 0;
        this.legL.rotation.x = 0; this.legR.rotation.x = 0;
        this.armL.rotation.x = 0; this.armR.rotation.x = 0;
      }

      if (holding && !st.airborne) armRx = -PI / 2;

      // Анимация действия поверх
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
        else if (a.name === 'drink') {
          const k = Math.min(1, p * 6, (1 - p) * 6);
          armRx = -PI / 2 - k * 0.9;
          toolRx = -k * 0.9;
        }
        if (a.t >= a.dur) this.act = null;
      }
      if (armRx !== null) this.armR.rotation.x = armRx;
      this.toolMount.rotation.x = toolRx;

      // Bubble Chat таймер
      if (this.bubble) {
        this.bubbleTime -= dt;
        if (this.bubbleTime <= 0) this.clearBubble();
      }
    }

    // Bubble Chat над головой (6 секунд)
    showBubble(text, seconds) {
      this.clearBubble();
      this.bubble = makeBubbleSprite(String(text || '').slice(0, 100));
      this.bubble.position.y = 6.9;
      this.group.add(this.bubble);
      this.bubbleTime = seconds || 6;
    }
    clearBubble() {
      if (!this.bubble) return;
      this.group.remove(this.bubble); disposeTree(this.bubble);
      this.bubble = null; this.bubbleTime = 0;
    }

    // Вид от первого лица: скрыть голову и шапку (и имя)
    setFirstPerson(on) {
      this.headGroup.visible = !on;
      if (this.nameSprite) this.nameSprite.visible = !on;
    }

    dispose() {
      this.clearBubble();
      this.group.traverse((o) => {
        if (o.material) {
          const arr = Array.isArray(o.material) ? o.material : [o.material];
          arr.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
        }
      });
      if (this.group.parent) this.group.parent.remove(this.group);
    }
  }

  /* ---------- ОБЛОМКИ: персонаж рассыпается на 6 кубов + шапка ---------- */
  const Debris = {
    list: [],
    life: 5.2,
    gravity: -80,
    floorFn: function () { return 0; }, // game.js может заменить: (x,z) => высота пола или -Infinity

    explode(scene, char, origin) {
      char.group.updateMatrixWorld(true);
      const center = origin ? origin.clone() : new THREE.Vector3().setFromMatrixPosition(char.torso.matrixWorld);
      const targets = Object.keys(char.parts).map((k) => char.parts[k]);
      if (char.hatGroup.children.length) targets.push(char.hatGroup);

      targets.forEach((src) => {
        const obj = src.clone();
        src.matrixWorld.decompose(obj.position, obj.quaternion, obj.scale);
        obj.visible = true;
        scene.add(obj);
        let halfH = 0.5;
        if (src.geometry) {
          if (!src.geometry.boundingBox) src.geometry.computeBoundingBox();
          const sz = new THREE.Vector3(); src.geometry.boundingBox.getSize(sz);
          halfH = Math.min(sz.x, sz.y, sz.z) / 2;
        } else halfH = 0.3;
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
        d.age += dt;
        d.vel.y += this.gravity * dt;
        d.obj.position.addScaledVector(d.vel, dt);
        d.obj.rotation.x += d.ang.x * dt; d.obj.rotation.y += d.ang.y * dt; d.obj.rotation.z += d.ang.z * dt;
        const floor = this.floorFn(d.obj.position.x, d.obj.position.z);
        if (floor > -Infinity && d.obj.position.y - d.halfH < floor && d.vel.y < 0) {
          d.obj.position.y = floor + d.halfH;
          d.vel.y *= -0.35;
          d.vel.x *= 0.7; d.vel.z *= 0.7;
          d.ang.multiplyScalar(0.6);
          if (Math.abs(d.vel.y) < 2) d.vel.y = 0;
        }
        if (d.age > this.life || d.obj.position.y < -120) {
          if (d.obj.parent) d.obj.parent.remove(d.obj);
          this.list.splice(i, 1);
        }
      }
    },

    clear() {
      this.list.forEach((d) => { if (d.obj.parent) d.obj.parent.remove(d.obj); });
      this.list.length = 0;
    }
  };

  window.RobloxChar = RobloxChar;
  window.Debris = Debris;
  window.DEFAULT_SKIN = DEFAULT_SKIN;
})();
