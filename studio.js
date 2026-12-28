/* ===== studio.js — MapKit (общий строитель карт для игры и редактора) + редактор OLDBLOX Studio ===== */
(function () {
  'use strict';
  const PI = Math.PI, V3 = THREE.Vector3;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

  /* =====================================================================
     MapKit: данные частей -> 3D-объекты + коллайдеры. Используется и в игре (game.js)
  ===================================================================== */
  const DEFAULTS = {
    part: { s: [4, 1, 2], c: '#a3a2a5', m: 'plastic' },
    sphere: { s: [4, 4, 4], c: '#c4281c', m: 'smooth' },
    wedge: { s: [4, 4, 4], c: '#a4bd47', m: 'plastic' },
    spawn: { s: [6, 1, 6], c: '#8c8c8c', m: 'plastic' },
    truss: { s: [2, 12, 1], c: '#e07b00', m: 'smooth' },
    kill: { s: [8, 1, 8], c: '#c4281c', m: 'neon' },
    speed: { s: [8, 0.6, 8], c: '#1b7f8c', m: 'smooth', v: 50 },
    tree: { s: [4, 8, 4], c: '#287f47', m: 'smooth' },
    house: { s: [14, 12, 12], c: '#e8d9b0', m: 'smooth' },
    script: { s: [2, 2, 2], c: '#4a90e2', m: 'smooth' }
  };
  const DEFAULT_SRC = "-- OLDBLOX Lua script. Runs for every player in the place.\nprint('Hello from OLDBLOX!')\n";
  const LABEL = { part: 'Part', sphere: 'Sphere', wedge: 'Wedge', spawn: 'SpawnLocation', truss: 'Truss', kill: 'KillBrick', speed: 'SpeedPad', tree: 'Tree', house: 'House', script: 'Script' };
  // Дом в «локальных» единицах 14x12x12: [cx,cy,cz,w,h,d]
  const HOUSE = {
    floor: [0, -5.75, 0, 14, 0.5, 12],
    walls: [[0, -1.5, -5.75, 14, 8, 0.5], [-6.75, -1.5, 0, 0.5, 8, 12], [6.75, -1.5, 0, 0.5, 8, 12],
      [-4.5, -1.5, 5.75, 5, 8, 0.5], [4.5, -1.5, 5.75, 5, 8, 0.5], [0, 1.5, 5.75, 4, 2, 0.5]],
    roofSlab: [0, 2.75, 0, 14, 0.5, 12]
  };

  const lamCache = {};
  function lam(color, extra) {
    const k = color + JSON.stringify(extra || {});
    return lamCache[k] || (lamCache[k] = new THREE.MeshLambertMaterial(Object.assign({ color, flatShading: true }, extra || {})));
  }
  const texMats = {};
  let _sphereGeo = null, _wedgeGeo = null, _spawnTop = null;
  function sphereGeo() {
    if (!_sphereGeo) { _sphereGeo = new THREE.SphereGeometry(0.5, 20, 14); }
    return _sphereGeo;
  }
  function wedgeGeo() {
    if (_wedgeGeo) return _wedgeGeo;
    const sh = new THREE.Shape(); sh.moveTo(-0.5, -0.5); sh.lineTo(0.5, -0.5); sh.lineTo(0.5, 0.5); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false });
    g.translate(0, 0, -0.5); g.rotateY(-PI / 2); g.computeVertexNormals();
    _wedgeGeo = g; return g;
  }
  function spawnTop() { return _spawnTop || (_spawnTop = new THREE.MeshLambertMaterial({ map: Tex.spawnTexture(), flatShading: true })); }
  function trussMat(sx, sy, sz) {
    const rx = Math.max(1, Math.round(Math.max(sx, sz) / 2)), ry = Math.max(1, Math.round(sy / 2)), k = 'truss' + rx + '_' + ry;
    if (!texMats[k]) { const t = Tex.trussTexture(); t.repeat.set(rx, ry); texMats[k] = new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }); }
    return texMats[k];
  }
  function killMat(sx, sz) {
    const rx = Math.max(1, Math.round(sx / 2)), rz = Math.max(1, Math.round(sz / 2)), k = 'kill' + rx + '_' + rz;
    if (!texMats[k]) { const t = Tex.killTexture(); t.repeat.set(rx, rz); texMats[k] = new THREE.MeshLambertMaterial({ map: t, emissive: new THREE.Color(0xff3a10), emissiveIntensity: 0.35 }); }
    return texMats[k];
  }
  function speedTop(sx, sz) {
    const rx = Math.max(1, Math.round(sx / 4)), rz = Math.max(1, Math.round(sz / 4)), k = 'speed' + rx + '_' + rz;
    if (!texMats[k]) { const t = Tex.speedTexture(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, rz); texMats[k] = new THREE.MeshLambertMaterial({ map: t, flatShading: true }); }
    return texMats[k];
  }

  function buildObject(part) {
    const root = new THREE.Group(), s = part.s, sx = s[0], sy = s[1], sz = s[2];
    const mk = (geo, mat, shared) => {
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
      if (shared) m.userData.sharedGeo = true; return m;
    };
    const flatKind = part.m === 'plastic' ? 'smooth' : part.m;
    switch (part.t) {
      case 'part': root.add(mk(new THREE.BoxGeometry(sx, sy, sz), Tex.partMaterials(part.m, part.c, sx, sy, sz))); break;
      case 'sphere': { const m = mk(sphereGeo(), Tex.partMaterials(flatKind, part.c, sx, sy, sz)[0], true); m.scale.set(sx, sy, sz); root.add(m); break; }
      case 'wedge': { const m = mk(wedgeGeo(), Tex.partMaterials(flatKind, part.c, sx, sy, sz)[0], true); m.scale.set(sx, sy, sz); root.add(m); break; }
      case 'spawn': { const side = lam(part.c); root.add(mk(new THREE.BoxGeometry(sx, sy, sz), [side, side, spawnTop(), side, side, side])); break; }
      case 'truss': root.add(mk(new THREE.BoxGeometry(sx, sy, sz), trussMat(sx, sy, sz))); break;
      case 'kill': root.add(mk(new THREE.BoxGeometry(sx, sy, sz), killMat(sx, sz))); break;
      case 'speed': { const side = lam(part.c); root.add(mk(new THREE.BoxGeometry(sx, sy, sz), [side, side, speedTop(sx, sz), side, side, side])); break; }
      case 'script': root.add(mk(new THREE.BoxGeometry(sx, sy, sz), lam(part.c, { transparent: true, opacity: 0.65 }))); break;
      case 'tree': {
        const g = new THREE.Group(); g.scale.set(sx / 4, sy / 8, sz / 4);
        const trunk = mk(new THREE.CylinderGeometry(0.4, 0.55, 3, 10), lam('#7c5c46')); trunk.position.y = -2.5; g.add(trunk);
        [[2.4, 3.2, -0.9], [1.9, 3.0, 0.9], [1.3, 2.6, 2.7]].forEach((c) => {
          const cone = mk(new THREE.ConeGeometry(c[0], c[1], 9), lam(part.c)); cone.position.y = c[2]; g.add(cone);
        });
        root.add(g); break;
      }
      case 'house': {
        const g = new THREE.Group(); g.scale.set(sx / 14, sy / 12, sz / 12);
        const addBox = (p, col) => { const m = mk(new THREE.BoxGeometry(p[3], p[4], p[5]), lam(col)); m.position.set(p[0], p[1], p[2]); g.add(m); };
        addBox(HOUSE.floor, '#7c5c46'); HOUSE.walls.forEach((w) => addBox(w, part.c));
        const cg = new THREE.ConeGeometry(1, 3.5, 4); cg.rotateY(PI / 4);
        const roof = mk(cg, lam('#8a2a1c')); roof.scale.set(10.47, 1, 9.05); roof.position.y = 4.25; g.add(roof);
        root.add(g); break;
      }
      default: break;
    }
    root.position.set(part.p[0], part.p[1], part.p[2]);
    root.rotation.set(part.r[0], part.r[1], part.r[2], 'XYZ');
    return root;
  }
  function disposeObject(o) {
    o.traverse((n) => { if (n.geometry && !n.userData.sharedGeo) n.geometry.dispose(); });
  }

  function wbox(root, mn, mx) {
    const b = new THREE.Box3(), v = new V3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? mx[0] : mn[0], i & 2 ? mx[1] : mn[1], i & 4 ? mx[2] : mn[2]).applyMatrix4(root.matrixWorld);
      b.expandByPoint(v);
    }
    return b;
  }
  function pieceBox(root, p, k) { // [cx,cy,cz,w,h,d] в локальных ед., масштаб k
    const cx = p[0] * k[0], cy = p[1] * k[1], cz = p[2] * k[2], hw = p[3] * k[0] / 2, hh = p[4] * k[1] / 2, hd = p[5] * k[2] / 2;
    return wbox(root, [cx - hw, cy - hh, cz - hd], [cx + hw, cy + hh, cz + hd]);
  }
  function colliders(root, part) {
    root.updateMatrixWorld(true);
    const s = part.s, h = [s[0] / 2, s[1] / 2, s[2] / 2], out = { solids: [], trusses: [], kills: [], speeds: [] };
    const full = () => wbox(root, [-h[0], -h[1], -h[2]], [h[0], h[1], h[2]]);
    switch (part.t) {
      case 'part': case 'sphere': case 'wedge': case 'spawn': out.solids.push(full()); break;
      case 'truss': { const b = full(); b.min.x -= 0.5; b.max.x += 0.5; b.min.z -= 0.5; b.max.z += 0.5; out.trusses.push(b); break; }
      case 'kill': { out.solids.push(full()); const b = full(); b.max.y += 0.7; out.kills.push(b); break; }
      case 'speed': { out.solids.push(full()); const b = full(); b.max.y += 0.7; out.speeds.push({ box: b, v: part.v || 50 }); break; }
      case 'tree': {
        const k = [s[0] / 4, s[1] / 8, s[2] / 4];
        out.solids.push(wbox(root, [-0.5 * k[0], -4 * k[1], -0.5 * k[2]], [0.5 * k[0], -1 * k[1], 0.5 * k[2]])); break;
      }
      case 'house': {
        const k = [s[0] / 14, s[1] / 12, s[2] / 12];
        out.solids.push(pieceBox(root, HOUSE.floor, k)); HOUSE.walls.forEach((w) => out.solids.push(pieceBox(root, w, k)));
        out.solids.push(pieceBox(root, HOUSE.roofSlab, k)); break;
      }
      default: break;
    }
    return out;
  }

  // Строит карту в сцене; возвращает группы коллайдеров
  function build(scene, map) {
    const group = new THREE.Group(); scene.add(group);
    const res = { group, objects: [], solids: [], trusses: [], kills: [], speeds: [] };
    ((map && map.parts) || []).forEach((raw) => {
      const p = normPart(raw); if (!p) return;
      const o = buildObject(p); group.add(o); res.objects.push(o);
      const c = colliders(o, p); o.userData.part = p; o.userData.col = c;
      res.solids.push(...c.solids); res.trusses.push(...c.trusses); res.kills.push(...c.kills); res.speeds.push(...c.speeds);
    });
    return res;
  }
  function destroyBuilt(res) {
    if (!res) return;
    res.objects.forEach((o) => disposeObject(o));
    if (res.group.parent) res.group.parent.remove(res.group);
  }

  function normPart(p) {
    if (!p || !DEFAULTS[p.t]) return null;
    const d = DEFAULTS[p.t], v3 = (a, def) => (Array.isArray(a) ? [num(a[0], def[0]), num(a[1], def[1]), num(a[2], def[2])] : def.slice());
    return {
      t: p.t, n: p.n || LABEL[p.t], p: v3(p.p, [0, 0, 0]), s: v3(p.s, d.s).map((v) => Math.max(0.2, v)), r: v3(p.r, [0, 0, 0]),
      c: /^#[0-9a-fA-F]{6}$/.test(p.c) ? p.c : d.c, m: p.m || d.m, a: p.a !== false, v: p.t === 'speed' ? num(p.v, 50) : undefined,
      src: p.t === 'script' ? String(p.src == null ? DEFAULT_SRC : p.src).slice(0, 20000) : (typeof p.src === 'string' && p.src ? p.src.slice(0, 20000) : undefined)
    };
  }

  // Освещение + небо (day | dusk | night). Возвращает {hemi, sun}
  const SKY_LIGHT = {
    day: { h: [0xcfe8ff, 0x8a8a6a, 0.6], s: [0xffffff, 0.75] },
    dusk: { h: [0xffc9a0, 0x5a4a6a, 0.5], s: [0xffb070, 0.55] },
    night: { h: [0x4a5a9a, 0x1a1a2a, 0.38], s: [0x8fa0ff, 0.3] }
  };
  function applySky(scene, sky, L) {
    sky = SKY_LIGHT[sky] ? sky : 'day';
    scene.background = Tex.skybox(sky);
    const c = SKY_LIGHT[sky];
    L.hemi.color.set(c.h[0]); L.hemi.groundColor.set(c.h[1]); L.hemi.intensity = c.h[2];
    L.sun.color.set(c.s[0]); L.sun.intensity = c.s[1];
  }
  function addLights(scene, sky) {
    const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0.6), sun = new THREE.DirectionalLight(0xffffff, 0.75);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 300;
    sun.shadow.bias = -0.0006;
    scene.add(hemi, sun, sun.target);
    const L = { hemi, sun }; applySky(scene, sky, L); return L;
  }

  // Встроенная карта Sword Arena в том же формате, что и карты из Studio
  function arenaMap() {
    const P = (t, x, y, z, sx, sy, sz, c, n) => ({ t, n: n || LABEL[t], p: [x, y, z], s: [sx, sy, sz], r: [0, 0, 0], c, m: t === 'truss' ? 'smooth' : 'plastic', a: true });
    const parts = [];
    parts.push(P('part', 0, -1, 0, 200, 2, 200, '#4fa03f', 'Baseplate'));
    parts.push(P('part', 0, 0.1, 0, 180, 0.2, 10, '#c9b98c', 'Path'), P('part', 0, 0.1, 0, 10, 0.2, 180, '#c9b98c', 'Path'));
    [[0, 0], [8, 6], [-8, 6], [8, -6], [-8, -6], [0, 12], [0, -12]].forEach((q) => parts.push(P('spawn', q[0], 0.5, q[1], 6, 1, 6, '#8c8c8c')));
    parts.push(P('part', 0, 3, -45, 16, 6, 16, '#c4281c', 'Tower 1'), P('part', 0, 9, -43, 12, 6, 12, '#0d69ac', 'Tower 2'), P('part', 0, 15, -41, 8, 6, 8, '#f5cd30', 'Tower 3'));
    parts.push(P('truss', 0, 9.3, -36.5, 2, 18.6, 1, '#e07b00'));
    parts.push(P('part', -30, 5, -10, 8, 10, 8, '#0d69ac', 'Pillar'), P('part', -30, 5, 30, 8, 10, 8, '#c4281c', 'Pillar'), P('part', -30, 9.5, 10, 4, 1, 32, '#a3a2a5', 'Bridge'));
    parts.push(P('truss', -25.5, 5.3, -10, 1, 10.6, 2, '#e07b00'), P('truss', -25.5, 5.3, 30, 1, 10.6, 2, '#e07b00'));
    parts.push(P('part', 45, 3, -20, 12, 6, 12, '#a4bd47', 'Platform'));
    const stepC = ['#c4281c', '#f5cd30', '#0d69ac', '#cc8e69', '#f2f3f3', '#a4bd47'];
    for (let i = 0; i < 6; i++) parts.push(P('part', 28 + i * 2, (i + 1) / 2, -20, 2, i + 1, 6, stepC[i], 'Step'));
    [[18, -8, 8, 4, 2, '#a3a2a5'], [-18, -8, 8, 4, 2, '#a3a2a5'], [18, 18, 2, 4, 8, '#c4281c'], [-18, 18, 2, 4, 8, '#0d69ac'],
      [30, 10, 4, 4, 4, '#f5cd30'], [-55, -30, 4, 6, 4, '#a4bd47'], [55, 30, 6, 3, 6, '#cc8e69'], [0, 35, 10, 3, 2, '#a3a2a5'],
      [-65, 10, 2, 4, 10, '#c4281c'], [65, -10, 2, 4, 10, '#0d69ac'], [0, -70, 14, 4, 2, '#111111']
    ].forEach((c) => parts.push(P('part', c[0], c[3] / 2, c[1], c[2], c[3], c[4], c[5], 'Cover')));
    return { sky: 'day', parts };
  }

  const BLOCK_SRC = "-- This script lives inside the block. script.Parent is the block itself.\nlocal part = script.Parent\nprint('Script started inside ' .. part.Name)\n\npart.Touched:Connect(function()\n  print(part.Name .. ' was touched!')\n  part.Color = Color3.fromRGB(255, 80, 80)\nend)\n";
  window.MapKit = { DEFAULTS, BLOCK_SRC, LABEL, normPart, buildObject, disposeObject, colliders, build, destroyBuilt, addLights, applySky, arenaMap };

  /* =====================================================================
     STUDIO (редактор)
  ===================================================================== */
  let cfg = null, bound = false, opened = false;
  let renderer = null, scene = null, camera = null, lights = null, grid = null;
  const raycaster = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let parts = [], uidSeq = 1, sel = null, tool = 'select', snap = 1, color = '#a3a2a5', material = 'plastic', sky = 'day';
  let placeId = null, placeName = '', placeDesc = '', dirty = false, testing = false, gears = [1, 2, 3, 4, 5, 6], clip = null, multi = new Set(), commItems = [], commTab = 'model';
  const objs = new Map();
  const orbit = { yaw: 0.8, pitch: 0.6, dist: 70, target: new V3(0, 0, 0) };
  let gizmo = null, handles = [], boxHelper = null, drag = null, orbiting = false, lastM = [0, 0], rcMoved = false;
  const undo = [], redo = [], keys = {};
  let lastT = 0;

  const cur = () => parts.find((p) => p.uid === sel) || null;
  const snapV = (v) => (snap > 0 ? Math.round(v / snap) * snap : v);
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const toast = (m) => { if (cfg && cfg.toast) cfg.toast(m); };

  function template() {
    return {
      sky: 'day', parts: [
        { t: 'part', n: 'Baseplate', p: [0, -1, 0], s: [200, 2, 200], r: [0, 0, 0], c: '#4fa03f', m: 'plastic', a: true },
        { t: 'spawn', n: 'SpawnLocation', p: [0, 0.5, 0], s: [6, 1, 6], r: [0, 0, 0], c: '#8c8c8c', m: 'plastic', a: true }
      ]
    };
  }
  function serialize() {
    return {
      sky, gears: gears.slice(), parts: parts.map((p) => {
        const o = { t: p.t, n: p.n, p: p.p.map(r3), s: p.s.map(r3), r: p.r.map(r3), c: p.c, m: p.m, a: p.a };
        if (p.t === 'speed') o.v = p.v;
        if (p.t === 'script' || p.src) o.src = p.src || ''; return o;
      })
    };
  }

  /* ---------- сцена / рендер ---------- */
  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas: $('#stCanvas'), antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(60, 1, 0.1, 3000);
    lights = addLights(scene, 'day');
  }
  function resize() {
    if (!renderer) return;
    const r = $('#stCenter').getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
  }
  function updateCamera() {
    const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
    camera.position.set(orbit.target.x + Math.sin(orbit.yaw) * cp * orbit.dist, orbit.target.y + sp * orbit.dist, orbit.target.z + Math.cos(orbit.yaw) * cp * orbit.dist);
    camera.lookAt(orbit.target);
  }
  function loop(t) {
    if (!opened || testing) return;
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, ((t || 0) - lastT) / 1000); lastT = t || 0;
    const sp = orbit.dist * 0.9 * dt, fx = -Math.sin(orbit.yaw), fz = -Math.cos(orbit.yaw), rx = Math.cos(orbit.yaw), rz = -Math.sin(orbit.yaw);
    if (keys.KeyW) { orbit.target.x += fx * sp; orbit.target.z += fz * sp; }
    if (keys.KeyS) { orbit.target.x -= fx * sp; orbit.target.z -= fz * sp; }
    if (keys.KeyD) { orbit.target.x += rx * sp; orbit.target.z += rz * sp; }
    if (keys.KeyA) { orbit.target.x -= rx * sp; orbit.target.z -= rz * sp; }
    if (keys.KeyE) orbit.target.y += sp;
    if (keys.KeyQ) orbit.target.y -= sp;
    updateCamera(); updateGizmo();
    if (boxHelper) boxHelper.update();
    lights.sun.position.set(orbit.target.x + 60, orbit.target.y + 90, orbit.target.z + 40);
    lights.sun.target.position.copy(orbit.target); lights.sun.target.updateMatrixWorld();
    renderer.render(scene, camera);
  }

  /* ---------- объекты частей ---------- */
  function addObject(p) {
    const o = MapKit.buildObject(p); o.userData.uid = p.uid;
    o.traverse((n) => { n.userData.uid = p.uid; });
    scene.add(o); objs.set(p.uid, o);
  }
  function removeObject(uid) {
    const o = objs.get(uid); if (!o) return;
    scene.remove(o); MapKit.disposeObject(o); objs.delete(uid);
  }
  function rebuildObj(p) { removeObject(p.uid); addObject(p); if (sel === p.uid) makeBoxHelper(); }
  function applyTransform(p) {
    const o = objs.get(p.uid); if (!o) return;
    o.position.set(p.p[0], p.p[1], p.p[2]); o.rotation.set(p.r[0], p.r[1], p.r[2], 'XYZ');
  }
  function clearScene() { Array.from(objs.keys()).forEach(removeObject); parts = []; }
  function load(map) {
    clearScene();
    sky = ['day', 'dusk', 'night'].includes(map.sky) ? map.sky : 'day';
    MapKit.applySky(scene, sky, lights); $('#stSky').value = sky;
    gears = Array.isArray(map.gears) ? map.gears.map(Number).filter((g) => g >= 1 && g <= 6) : [1, 2, 3, 4, 5, 6]; syncGears(); multi.clear();
    (map.parts || []).forEach((raw) => { const n = MapKit.normPart(raw); if (n) { n.uid = uidSeq++; parts.push(n); addObject(n); } });
    sel = null; undo.length = 0; redo.length = 0; dirty = false;
    renderExplorer(); refreshProps(); buildGizmo(); makeBoxHelper();
  }

  /* ---------- undo / redo ---------- */
  function pushUndo() { undo.push(JSON.stringify(parts)); if (undo.length > 60) undo.shift(); redo.length = 0; dirty = true; }
  function restore(str) {
    const keep = sel; Array.from(objs.keys()).forEach(removeObject);
    parts = JSON.parse(str); parts.forEach(addObject);
    sel = parts.some((p) => p.uid === keep) ? keep : null;
    renderExplorer(); refreshProps(); buildGizmo(); makeBoxHelper(); dirty = true;
  }
  function doUndo() { if (!undo.length) return; redo.push(JSON.stringify(parts)); restore(undo.pop()); }
  function doRedo() { if (!redo.length) return; undo.push(JSON.stringify(parts)); restore(redo.pop()); }

  /* ---------- выбор / explorer / properties ---------- */
  function select(uid) {
    sel = uid || null; renderExplorer(); refreshProps(); buildGizmo(); makeBoxHelper();
  }
  function makeBoxHelper() {
    if (boxHelper) { scene.remove(boxHelper); boxHelper.geometry.dispose(); boxHelper.material.dispose(); boxHelper = null; }
    const o = sel && objs.get(sel); if (!o) return;
    boxHelper = new THREE.BoxHelper(o, 0xffcc00); scene.add(boxHelper);
  }
  function renderExplorer() {
    const ul = $('#stExplorer'); ul.innerHTML = '';
    parts.forEach((p, i) => {
      const li = document.createElement('li'); li.dataset.uid = p.uid;
      li.textContent = (i + 1) + '. ' + (p.n || MapKit.LABEL[p.t]) + (p.src && p.t !== 'script' ? '  [Lua]' : '') + (p.a === false ? '  [free]' : ''); if (p.uid === sel) li.className = 'sel'; else if (multi.has(p.uid)) li.className = 'sel2';
      ul.appendChild(li);
    });
    const s = ul.querySelector('li.sel'); if (s && s.scrollIntoView) s.scrollIntoView({ block: 'nearest' });
  }
  const PIDS = ['pName', 'pPosX', 'pPosY', 'pPosZ', 'pSizeX', 'pSizeY', 'pSizeZ', 'pRotX', 'pRotY', 'pRotZ', 'pMaterial', 'pAnchored', 'pSpeed'];
  function refreshProps() {
    const p = cur();
    PIDS.forEach((id) => { $('#' + id).disabled = !p; });
    $$('#pColorRow .swatch').forEach((s) => s.classList.toggle('selected', !!p && s.dataset.color.toLowerCase() === p.c.toLowerCase()));
    refreshScriptBtn();
    if (!p) { $('#pName').value = ''; return; }
    $('#pName').value = p.n || '';
    ['X', 'Y', 'Z'].forEach((a, i) => {
      $('#pPos' + a).value = r3(p.p[i]); $('#pSize' + a).value = r3(p.s[i]); $('#pRot' + a).value = Math.round(p.r[i] * 180 / PI * 10) / 10;
    });
    $('#pMaterial').value = p.m; $('#pAnchored').checked = !!p.a; $('#pSpeed').value = p.v || 50; $('#pSpeed').disabled = p.t !== 'speed';
  }
  function refreshScriptBtn() { const p = cur(), b = $('#pEditScript'); if (b) { b.classList.toggle('hidden', !p); b.textContent = p && p.src ? 'Edit Lua script (inside this block)...' : (p && p.t === 'script' ? 'Edit Lua script...' : 'Add Lua script to this block...'); } }
  function onPropChange() {
    const p = cur(); if (!p) return;
    pushUndo();
    p.n = $('#pName').value.slice(0, 40) || MapKit.LABEL[p.t];
    const oldS = p.s.join(), oldM = p.m;
    ['X', 'Y', 'Z'].forEach((a, i) => {
      p.p[i] = num($('#pPos' + a).value, p.p[i]);
      p.s[i] = Math.max(0.2, num($('#pSize' + a).value, p.s[i]));
      p.r[i] = num($('#pRot' + a).value, 0) * PI / 180;
    });
    p.m = $('#pMaterial').value; p.a = $('#pAnchored').checked;
    if (p.t === 'speed') p.v = clamp(num($('#pSpeed').value, 50), 20, 120);
    if (p.s.join() !== oldS || p.m !== oldM) rebuildObj(p); else applyTransform(p);
    renderExplorer(); buildGizmo(); refreshProps();
  }
  function setColor(p, c) { p.c = c; rebuildObj(p); refreshProps(); }

  /* ---------- добавление / удаление ---------- */
  function addPart(type) {
    if (parts.length >= 1500) { toast('Part limit reached (1500)'); return; }
    pushUndo();
    const d = DEFAULTS[type], t = orbit.target;
    const p = {
      uid: uidSeq++, t: type, n: MapKit.LABEL[type], p: [snapV(t.x), snapV(Math.max(0, t.y)) + d.s[1] / 2, snapV(t.z)], s: d.s.slice(), r: [0, 0, 0],
      c: ['part', 'sphere', 'wedge'].includes(type) ? color : d.c, m: type === 'part' ? material : d.m, a: true, v: d.v,
      src: type === 'script' ? DEFAULT_SRC : undefined
    };
    parts.push(p); addObject(p);
    if (tool === 'select') setTool('move');
    select(p.uid);
  }
  function removePart(uid) {
    const i = parts.findIndex((p) => p.uid === uid); if (i < 0) return;
    removeObject(uid); parts.splice(i, 1);
    if (sel === uid) sel = null;
    renderExplorer(); refreshProps(); buildGizmo(); makeBoxHelper();
  }
  function duplicate() { const a = selected(); if (!a.length) return; const keep = clip; clip = JSON.parse(JSON.stringify(a)); pasteClip(null); clip = keep; }
  function selected() { const out = []; const m = cur(); if (m) out.push(m); parts.forEach((p) => { if (multi.has(p.uid) && p !== m) out.push(p); }); return out; }
  function openScriptEditor() {
    const p = cur(); if (!p) return; const sm = $('#scriptModal');
    $('#scriptSrc').value = p.src != null ? p.src : (p.t === 'script' ? '' : MapKit.BLOCK_SRC);
    $('#scriptTitle').textContent = 'Script in "' + (p.n || 'Part') + '"  (script.Parent = this block)';
    sm.classList.remove('hidden'); $('#scriptSrc').focus();
  }
  function copySel() { const a = selected(); if (!a.length) return; clip = JSON.parse(JSON.stringify(a)); toast('Copied ' + a.length + ' part' + (a.length > 1 ? 's' : '')); }
  function pasteClip(at) {
    if (!clip || !clip.length) return;
    if (parts.length + clip.length > 1500) { toast('Part limit reached (1500)'); return; }
    pushUndo();
    const cx = clip.reduce((a, p) => a + p.p[0], 0) / clip.length, cy = clip.reduce((a, p) => a + p.p[1], 0) / clip.length, cz = clip.reduce((a, p) => a + p.p[2], 0) / clip.length;
    const dx = at ? snapV(at.x - cx) : clip[0].s[0] + 1, dy = at ? 0 : 0, dz = at ? snapV(at.z - cz) : 0;
    multi.clear(); let last = null;
    clip.forEach((src, i) => {
      const c = JSON.parse(JSON.stringify(src)); c.uid = uidSeq++; c.p[0] += dx; c.p[1] += dy; c.p[2] += dz;
      parts.push(c); addObject(c); last = c; if (i > 0) multi.add(c.uid);
    });
    if (last) select(clip.length > 1 ? parts[parts.length - clip.length].uid : last.uid);
  }
  function deleteSel() { const a = selected(); if (!a.length) return; pushUndo(); a.forEach((p) => removePart(p.uid)); multi.clear(); renderExplorer(); }
  function syncGears() { for (let i = 1; i <= 6; i++) { const c = $('#stGear' + i); if (c) c.checked = gears.includes(i); } }
  /* ---------- контекстное меню (ПКМ по блоку) ---------- */
  function hideCtx() { const m = $('#stCtx'); if (m) m.classList.add('hidden'); }
  function showCtx(x, y) {
    const m = $('#stCtx'), p = cur(); if (!m) return;
    const items = [];
    if (p) {
      items.push(['Copy  (Ctrl+C)', copySel], ['Duplicate  (Ctrl+D)', duplicate]);
      items.push(['Delete  (Del)', deleteSel]);
      items.push(['Focus  (F)', focusSel]);
      items.push([p.src ? 'Edit Lua script...' : 'Insert Lua script into block...', openScriptEditor]);
      if (['part', 'sphere', 'wedge'].includes(p.t)) items.push([p.a === false ? 'Anchor (freeze in place)' : 'Unanchor (physics: falls and breaks)', () => { pushUndo(); p.a = p.a === false; refreshProps(); renderExplorer(); }]);
      items.push(['Save to Community Toolbox...', () => publishModel()]);
    }
    items.push(['Paste  (Ctrl+V)', () => pasteClip(null), !clip]);
    m.innerHTML = '';
    items.forEach(([label, fn, dis]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.disabled = !!dis;
      b.addEventListener('mousedown', (e) => e.stopPropagation());
      b.addEventListener('click', () => { hideCtx(); fn(); }); m.appendChild(b);
    });
    m.classList.remove('hidden');
    const W = window.innerWidth, H = window.innerHeight; m.style.left = Math.min(x, W - 250) + 'px'; m.style.top = Math.min(y, H - items.length * 30 - 12) + 'px';
  }
  /* ---------- общий Toolbox (модели и скрипты других создателей) ---------- */
  function renderComm() {
    const ul = $('#stComm'); if (!ul) return; ul.innerHTML = '';
    $$('#stCommTabs button').forEach((b) => b.classList.toggle('active', b.dataset.k === commTab));
    const q = ($('#stCommSearch').value || '').toLowerCase();
    const list = commItems.filter((i) => i.kind === commTab && (!q || i.name.toLowerCase().includes(q) || i.creatorName.toLowerCase().includes(q)));
    if (!list.length) { const li = document.createElement('li'); li.className = 'muted'; li.textContent = 'Nothing here yet.'; ul.appendChild(li); return; }
    list.forEach((i) => {
      const li = document.createElement('li'); li.dataset.id = i.id;
      li.innerHTML = '<b></b><small></small>'; li.firstChild.textContent = i.name;
      li.lastChild.textContent = ' by ' + i.creatorName + (i.kind === 'model' ? ' - ' + i.count + ' parts' : '');
      ul.appendChild(li);
    });
  }
  async function loadComm() {
    try { const r = await cfg.api('GET', '/api/toolbox'); commItems = r.items || []; renderComm(); } catch (e) { /* ignore */ }
  }
  async function insertComm(id) {
    try {
      const r = await cfg.api('GET', '/api/toolbox/' + id), it = r.item;
      if (it.kind === 'script') {
        const p = cur();
        if (p) { pushUndo(); p.src = it.data.src; renderExplorer(); refreshScriptBtn(); toast('Script inserted into "' + p.n + '"'); }
        else { addPart('script'); const q = cur(); if (q) { q.src = it.data.src; q.n = it.name.slice(0, 40); renderExplorer(); } toast('Script added'); }
      } else {
        const raw = (it.data.parts || []); if (!raw.length) return;
        if (parts.length + raw.length > 1500) { toast('Part limit reached (1500)'); return; }
        pushUndo(); multi.clear(); const t = orbit.target; let first = null;
        raw.forEach((rp, i) => {
          const n = MapKit.normPart(rp); if (!n) return;
          n.p = [snapV(t.x) + n.p[0], Math.max(0, snapV(t.y)) + n.p[1], snapV(t.z) + n.p[2]]; n.uid = uidSeq++;
          parts.push(n); addObject(n); if (!first) first = n; else multi.add(n.uid);
        });
        if (first) select(first.uid); toast('Inserted "' + it.name + '"');
      }
    } catch (e) { toast(e.message || 'Could not insert'); }
  }
  async function publishModel() {
    const a = selected(); if (!a.length) { toast('Select a block first (Shift+click adds more blocks)'); return; }
    const name = (prompt('Name of your model:', a.length === 1 ? a[0].n : 'My model') || '').trim(); if (!name) return;
    const cx = a.reduce((x, p) => x + p.p[0], 0) / a.length, cz = a.reduce((x, p) => x + p.p[2], 0) / a.length, miny = Math.min(...a.map((p) => p.p[1] - p.s[1] / 2));
    const data = { parts: a.map((p) => { const o = JSON.parse(JSON.stringify(p)); delete o.uid; o.p = [r3(o.p[0] - cx), r3(o.p[1] - miny), r3(o.p[2] - cz)]; return o; }) };
    try { await cfg.api('POST', '/api/toolbox', { kind: 'model', name, data }); toast('Published to the Community Toolbox'); commTab = 'model'; loadComm(); } catch (e) { toast(e.message || 'Publish failed'); }
  }
  async function publishScript() {
    const p = cur(); if (!p || !(p.src || '').trim()) { toast('Select a block or Script that has Lua code'); return; }
    const name = (prompt('Name of your script:', p.n || 'My script') || '').trim(); if (!name) return;
    try { await cfg.api('POST', '/api/toolbox', { kind: 'script', name, data: { src: p.src } }); toast('Script published to the Community Toolbox'); commTab = 'script'; loadComm(); } catch (e) { toast(e.message || 'Publish failed'); }
  }

  function focusSel() {
    const p = cur(); if (!p) return;
    orbit.target.set(p.p[0], p.p[1], p.p[2]); orbit.dist = clamp(Math.max(p.s[0], p.s[1], p.s[2]) * 2.5 + 12, 12, 400);
  }

  /* ---------- инструмент / гизмо ---------- */
  function setTool(t) {
    tool = t;
    $$('.tool-btn').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
    buildGizmo();
  }
  const AXV = [new V3(1, 0, 0), new V3(0, 1, 0), new V3(0, 0, 1)], AXC = [0xff4444, 0x44dd44, 0x4488ff];
  function clearGizmo() {
    if (!gizmo) return;
    scene.remove(gizmo);
    gizmo.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    gizmo = null; handles = [];
  }
  function buildGizmo() {
    clearGizmo();
    const p = cur(); if (!p || !['move', 'scale', 'rotate'].includes(tool)) return;
    gizmo = new THREE.Group();
    const mat = (c) => new THREE.MeshBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.92 });
    for (let a = 0; a < 3; a++) {
      if (tool === 'move') {
        const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 4, 8), mat(AXC[a])), cn = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.3, 10), mat(AXC[a]));
        [sh, cn].forEach((m) => { if (a === 0) m.rotation.z = -PI / 2; else if (a === 2) m.rotation.x = PI / 2; });
        sh.position.copy(AXV[a]).multiplyScalar(2.2); cn.position.copy(AXV[a]).multiplyScalar(5);
        [sh, cn].forEach((m) => { m.userData.h = { kind: 'move', axis: a, sign: 1 }; gizmo.add(m); });
      } else if (tool === 'rotate') {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(5, 0.2, 8, 56), mat(AXC[a]));
        if (a === 0) ring.rotation.y = PI / 2; else if (a === 1) ring.rotation.x = PI / 2;
        ring.userData.h = { kind: 'rotate', axis: a, sign: 1 }; gizmo.add(ring);
      } else {
        [1, -1].forEach((sg) => {
          const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat(AXC[a]));
          cube.userData.h = { kind: 'scale', axis: a, sign: sg }; gizmo.add(cube);
        });
      }
    }
    handles = [];
    gizmo.traverse((o) => { if (o.isMesh) { o.renderOrder = 999; handles.push(o); } });
    scene.add(gizmo); updateGizmo();
  }
  function updateGizmo() {
    const p = cur(); if (!gizmo || !p) return;
    gizmo.position.set(p.p[0], p.p[1], p.p[2]);
    if (tool === 'scale') {
      gizmo.rotation.set(p.r[0], p.r[1], p.r[2], 'XYZ'); gizmo.scale.setScalar(1);
      const k = orbit.dist * 0.03;
      handles.forEach((m) => { const h = m.userData.h; m.scale.setScalar(k); m.position.copy(AXV[h.axis]).multiplyScalar(h.sign * (p.s[h.axis] / 2 + k)); });
    } else { gizmo.rotation.set(0, 0, 0); gizmo.scale.setScalar(orbit.dist * 0.035); }
  }

  /* ---------- мышь ---------- */
  function setRay(e) {
    const r = $('#stCanvas').getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1; mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
  }
  function pickPart() {
    const hit = raycaster.intersectObjects(Array.from(objs.values()), true)[0];
    return hit ? hit.object.userData.uid || null : null;
  }
  function closestT(ray, o, d) { // параметр t точки o+d*t на оси, ближайшей к лучу
    const w0 = o.clone().sub(ray.origin), b = d.dot(ray.direction), dd = d.dot(w0), e = ray.direction.dot(w0), den = 1 - b * b;
    return Math.abs(den) < 1e-6 ? 0 : (b * e - dd) / den;
  }
  function startDrag(h) {
    const p = cur(); if (!p) return;
    pushUndo();
    const center = new V3(p.p[0], p.p[1], p.p[2]), q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.r[0], p.r[1], p.r[2], 'XYZ'));
    drag = { kind: h.kind, axis: h.axis, sign: h.sign, start: JSON.parse(JSON.stringify(p)), center, q0 };
    if (h.kind === 'move') { drag.dir = AXV[h.axis].clone(); drag.origin = center.clone(); drag.t0 = closestT(raycaster.ray, drag.origin, drag.dir); }
    else if (h.kind === 'scale') {
      drag.dir = AXV[h.axis].clone().applyQuaternion(q0).multiplyScalar(h.sign);
      drag.origin = center.clone().addScaledVector(drag.dir, p.s[h.axis] / 2); drag.t0 = closestT(raycaster.ray, drag.origin, drag.dir);
    } else {
      drag.normal = AXV[h.axis].clone();
      drag.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(drag.normal, center);
      drag.uu = Math.abs(drag.normal.y) > 0.9 ? new V3(1, 0, 0) : new V3(0, 1, 0);
      drag.uu.sub(drag.normal.clone().multiplyScalar(drag.uu.dot(drag.normal))).normalize();
      drag.vv = new V3().crossVectors(drag.normal, drag.uu);
      const hit = new V3();
      if (raycaster.ray.intersectPlane(drag.plane, hit)) { const v = hit.sub(center); drag.a0 = Math.atan2(v.dot(drag.vv), v.dot(drag.uu)); } else drag.a0 = 0;
    }
  }
  function dragMove(e) {
    setRay(e);
    const p = cur(), d = drag; if (!p) return;
    if (d.kind === 'move') {
      const t = closestT(raycaster.ray, d.origin, d.dir);
      p.p[d.axis] = snapV(d.start.p[d.axis] + (t - d.t0)); applyTransform(p);
    } else if (d.kind === 'scale') {
      const t = closestT(raycaster.ray, d.origin, d.dir);
      const ns = Math.max(0.2, snapV(d.start.s[d.axis] + (t - d.t0))), real = ns - d.start.s[d.axis];
      p.s[d.axis] = ns;
      const c = d.center.clone().addScaledVector(d.dir, real / 2); p.p = [c.x, c.y, c.z];
      rebuildObj(p);
    } else {
      const hit = new V3(); if (!raycaster.ray.intersectPlane(d.plane, hit)) return;
      const v = hit.sub(d.center); let delta = Math.atan2(v.dot(d.vv), v.dot(d.uu)) - d.a0;
      if (snap > 0) delta = Math.round(delta / (PI / 12)) * (PI / 12);
      const q = new THREE.Quaternion().setFromAxisAngle(d.normal, delta).multiply(d.q0);
      const eu = new THREE.Euler().setFromQuaternion(q, 'XYZ'); p.r = [eu.x, eu.y, eu.z]; applyTransform(p);
    }
    refreshProps(); updateGizmo();
  }
  function onDown(e) {
    if (!opened) return;
    hideCtx();
    if (e.button === 2) { orbiting = true; rcMoved = false; lastM = [e.clientX, e.clientY]; return; }
    if (e.button !== 0) return;
    setRay(e);
    if (gizmo) { const hit = raycaster.intersectObjects(handles, false)[0]; if (hit) { startDrag(hit.object.userData.h); return; } }
    const uid = pickPart();
    if (uid && tool === 'paint') { pushUndo(); setColor(parts.find((p) => p.uid === uid), color); return; }
    if (uid && tool === 'material') { pushUndo(); const p = parts.find((x) => x.uid === uid); p.m = material; rebuildObj(p); refreshProps(); return; }
    if (uid && tool === 'delete') { pushUndo(); removePart(uid); return; }
    if (tool === 'paint' || tool === 'material' || tool === 'delete') return;
    if (e.shiftKey && uid && sel && uid !== sel) { if (multi.has(uid)) multi.delete(uid); else multi.add(uid); renderExplorer(); return; }
    multi.clear(); select(uid);
  }
  function onMove(e) {
    if (!opened) return;
    if (drag) { dragMove(e); return; }
    if (orbiting) {
      if (Math.abs(e.clientX - lastM[0]) + Math.abs(e.clientY - lastM[1]) > 3) rcMoved = true;
      orbit.yaw -= (e.clientX - lastM[0]) * 0.006; orbit.pitch = clamp(orbit.pitch + (e.clientY - lastM[1]) * 0.006, -1.4, 1.5);
      lastM = [e.clientX, e.clientY];
    }
  }
  function onUp(e) {
    const wasOrbit = orbiting; drag = null; orbiting = false;
    if (wasOrbit && !rcMoved && e && e.button === 2 && opened && !testing && e.target === $('#stCanvas')) {
      setRay(e); const uid = pickPart(); if (uid) { if (!selected().some((p) => p.uid === uid)) { multi.clear(); select(uid); } } else { multi.clear(); select(null); }
      showCtx(e.clientX, e.clientY);
    }
  }

  /* ---------- привязка UI (один раз) ---------- */
  function buildPalettes() {
    ['#stPalette', '#pColorRow'].forEach((sel2) => {
      const el = $(sel2); el.innerHTML = '';
      Tex.BRICK_COLORS.forEach((c) => {
        const d = document.createElement('div'); d.className = 'swatch'; d.dataset.color = c.hex; d.title = c.name; d.style.background = c.hex; el.appendChild(d);
      });
    });
  }
  function syncPalette() { $$('#stPalette .swatch').forEach((s) => s.classList.toggle('selected', s.dataset.color === color)); }
  function bindUI() {
    if (bound) return; bound = true;
    buildPalettes(); syncPalette();
    $$('.tool-btn').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
    $$('.toolbox-item').forEach((b) => b.addEventListener('click', () => addPart(b.dataset.part)));
    $('#stSnap').addEventListener('change', (e) => { snap = parseFloat(e.target.value) || 0; });
    $('#stMaterial').addEventListener('change', (e) => { material = e.target.value; });
    $('#stSky').addEventListener('change', (e) => { pushUndo(); sky = e.target.value; MapKit.applySky(scene, sky, lights); });
    $('#stPalette').addEventListener('click', (e) => { const s = e.target.closest('.swatch'); if (s) { color = s.dataset.color; syncPalette(); } });
    $('#pColorRow').addEventListener('click', (e) => { const s = e.target.closest('.swatch'), p = cur(); if (s && p) { pushUndo(); setColor(p, s.dataset.color); } });
    $('#stExplorer').addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) select(parseInt(li.dataset.uid, 10)); });
    PIDS.forEach((id) => $('#' + id).addEventListener('change', onPropChange));
    for (let i = 1; i <= 6; i++) $('#stGear' + i).addEventListener('change', () => { gears = [1, 2, 3, 4, 5, 6].filter((g) => $('#stGear' + g).checked); dirty = true; });
    $('#stTest').addEventListener('click', () => { if (cfg.onTest) { hideCtx(); cfg.onTest(serialize()); } });
    $$('#stCommTabs button').forEach((b) => b.addEventListener('click', () => { commTab = b.dataset.k; renderComm(); }));
    $('#stCommSearch').addEventListener('input', renderComm);
    $('#stComm').addEventListener('click', (e) => { const li = e.target.closest('li[data-id]'); if (li) insertComm(parseInt(li.dataset.id, 10)); });
    $('#stCommPubModel').addEventListener('click', publishModel);
    $('#stCommPubScript').addEventListener('click', publishScript);
    $('#stCommRefresh').addEventListener('click', loadComm);
    $('#stCtx').addEventListener('contextmenu', (e) => e.preventDefault());
    const sm = $('#scriptModal');
    $('#pEditScript').addEventListener('click', openScriptEditor);
    $('#scriptSave').addEventListener('click', () => { const p = cur(); if (p) { pushUndo(); const v = $('#scriptSrc').value.slice(0, 20000); p.src = (p.t === 'script' || v.trim()) ? v : undefined; toast('Script saved'); renderExplorer(); refreshScriptBtn(); } sm.classList.add('hidden'); });
    $('#scriptCancel').addEventListener('click', () => sm.classList.add('hidden'));
    $('#scriptSrc').addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Tab') { e.preventDefault(); const t = e.target, a = t.selectionStart; t.value = t.value.slice(0, a) + '  ' + t.value.slice(t.selectionEnd); t.selectionStart = t.selectionEnd = a + 2; }
    });
    $('#stNew').addEventListener('click', () => { if (!dirty || confirm('Start a new map? Unpublished changes will be lost.')) { placeId = null; placeName = ''; placeDesc = ''; load(template()); } });
    $('#stPublish').addEventListener('click', () => {
      $('#pubName').value = placeName; $('#pubDesc').value = placeDesc; $('#pubMsg').textContent = ''; $('#publishModal').classList.remove('hidden');
    });
    $('#pubCancel').addEventListener('click', () => $('#publishModal').classList.add('hidden'));
    $('#pubOk').addEventListener('click', publish);
    $('#stExit').addEventListener('click', () => { if (!dirty || confirm('Exit Studio? Unpublished changes will be lost.')) Studio.close(); });

    const cv = $('#stCanvas');
    cv.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove); window.addEventListener('mouseup', onUp);
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('wheel', (e) => { hideCtx(); e.preventDefault(); orbit.dist = clamp(orbit.dist * (1 + Math.sign(e.deltaY) * 0.1), 4, 800); }, { passive: false });
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', (e) => {
      if (!opened || testing) return;
      const tg = e.target && e.target.tagName;
      if (tg === 'INPUT' || tg === 'SELECT' || tg === 'TEXTAREA') return;
      if (!$('#publishModal').classList.contains('hidden') || !$('#scriptModal').classList.contains('hidden')) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); }
        else if (e.code === 'KeyY') { e.preventDefault(); doRedo(); }
        else if (e.code === 'KeyD') { e.preventDefault(); duplicate(); }
        else if (e.code === 'KeyC') { e.preventDefault(); copySel(); }
        else if (e.code === 'KeyV') { e.preventDefault(); pasteClip(null); }
        return;
      }
      keys[e.code] = true;
      const tl = { Digit1: 'select', Digit2: 'move', Digit3: 'scale', Digit4: 'rotate', Digit5: 'paint', Digit6: 'material', Digit7: 'delete' }[e.code];
      if (tl) setTool(tl);
      else if (e.code === 'Delete' || e.code === 'Backspace') { if (cur()) { e.preventDefault(); deleteSel(); } }
      else if (e.code === 'KeyF') focusSel();
      else if (e.code === 'Escape') { hideCtx(); multi.clear(); select(null); }
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });
    window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  }

  async function publish() {
    const name = $('#pubName').value.trim(), msg = $('#pubMsg');
    if (!name) { msg.textContent = 'Place name is required'; return; }
    msg.textContent = 'Publishing...';
    try {
      const r = await cfg.api('POST', '/api/places', { id: placeId || undefined, name, desc: $('#pubDesc').value, map: serialize() });
      placeId = r.place.id; placeName = name; placeDesc = $('#pubDesc').value; dirty = false;
      msg.textContent = 'Published!'; toast('Published: ' + name);
      if (cfg.onPublished) cfg.onPublished(r.place);
      setTimeout(() => $('#publishModal').classList.add('hidden'), 500);
    } catch (e) { msg.textContent = e.message || 'Publish failed'; }
  }

  const Studio = {
    // cfg: { api(method, path, body) -> Promise<json> (кидает Error), toast(msg), onExit(), onPublished(place) }
    init(c) { cfg = c; bindUI(); },
    isOpen() { return opened; },
    open(o) {
      o = o || {};
      if (!cfg) throw new Error('Studio.init() was not called');
      bindUI(); ensureRenderer();
      placeId = o.id || null; placeName = o.name || ''; placeDesc = o.desc || '';
      $('#studio').classList.remove('hidden'); document.body.classList.add('inStudio');
      opened = true; resize();
      load(o.map && o.map.parts ? o.map : template());
      orbit.target.set(0, 0, 0); orbit.dist = 70; orbit.yaw = 0.8; orbit.pitch = 0.6;
      setTool('select'); lastT = 0; testing = false; requestAnimationFrame(loop); loadComm();
    },
    setTesting(b) {
      testing = !!b; $('#studio').classList.toggle('hidden', testing); document.body.classList.toggle('inStudio', !testing);
      if (!testing && opened) { resize(); lastT = 0; requestAnimationFrame(loop); }
    },
    close() {
      opened = false; testing = false; hideCtx(); clearGizmo(); drag = null; orbiting = false;
      $('#studio').classList.add('hidden'); $('#publishModal').classList.add('hidden'); document.body.classList.remove('inStudio');
      if (cfg && cfg.onExit) cfg.onExit();
    }
  };
  window.Studio = Studio;
})();
