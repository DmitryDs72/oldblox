/* ===== game.js — OLDBLOX: сайт (аккаунты, каталог, профиль, форум, админка, Studio) + игровой движок ===== */

/* =====================================================================
   ЧАСТЬ 1. САЙТ
===================================================================== */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeColor = (c) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : '#000000');
  const TOKEN_KEY = 'oldblox_token';
  const DEFAULT_COLORS = { head: '#f5cd30', torso: '#0d69ac', leftArm: '#f5cd30', rightArm: '#f5cd30', leftLeg: '#a4bd47', rightLeg: '#a4bd47' };

  let token = null, me = null, cfg = null, inGame = false, notices = [];
  try { token = localStorage.getItem(TOKEN_KEY) || null; } catch (e) { /* ignore */ }
  try { localStorage.removeItem('oldblox_notices'); } catch (e) { /* старый общий ключ уведомлений */ }

  let refId = null;
  try {
    const m = /[?&]ref=(\d+)/.exec(location.search);
    if (m) { refId = m[1]; sessionStorage.setItem('oldblox_ref', refId); } else refId = sessionStorage.getItem('oldblox_ref');
  } catch (e) { /* ignore */ }

  /* ---------- Утилиты ---------- */
  async function api(method, path, body) {
    const opt = { method, headers: {} };
    if (token) opt.headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    let r;
    try { r = await fetch(path, opt); } catch (e) { throw new Error('Network error. Check your connection.'); }
    let j = null;
    try { j = await r.json(); } catch (e) { /* not json */ }
    if (!r.ok) {
      const err = new Error((j && j.error) || ('Error ' + r.status)); err.status = r.status;
      if (r.status === 401 && token && path !== '/api/login') { forceLogout(); }
      throw err;
    }
    return j;
  }
  let toastTimer = null;
  function toast(msg) {
    const t = $('#globalToast'); if (!t) return;
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 3200);
  }
  const fmtDate = (ts) => new Date(ts).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const fmtTime = (ts) => new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const rankImg = (rank) => { const u = rank && window.Tex ? Tex.rankUrl(rank) : null; return u ? '<img class="rk" src="' + u + '" title="' + (rank === 'creator' ? 'Creator' : 'Administrator') + '" alt="">' : ''; };
  const nameHtml = (n, c, rank) => rankImg(rank) + '<span style="font-weight:bold">' + esc(n) + '</span>';
  const setMsg = (el, text, ok) => { if (!el) return; el.textContent = text || ''; el.classList.toggle('ok', !!ok); };
  const readB64 = (file) => new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1] || '');
    fr.onerror = () => rej(new Error('Cannot read file'));
    fr.readAsDataURL(file);
  });
  const readText = (file) => new Promise((res, rej) => {
    const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => rej(new Error('Cannot read file')); fr.readAsText(file);
  });

  /* ---------- AvatarView-реестр (по id canvas) ---------- */
  const avViews = {};
  function avatarOn(canvasId, avatar, opts) {
    const cv = document.getElementById(canvasId); if (!cv) return null;
    let v = avViews[canvasId];
    if (v && v.canvas !== cv) { v.destroy(); v = null; }
    if (!v) { v = avViews[canvasId] = new AvatarView(cv, Object.assign({ avatar: avatar, autoRotate: true }, opts || {})); }
    else v.setAvatar(avatar);
    return v;
  }

  /* ---------- Бейджи ---------- */
  function badgeHtml(key) {
    const b = (cfg && cfg.badges && cfg.badges[key]) || { name: key, desc: '' };
    return '<div class="badgeItem" title="' + esc(b.name + ' - ' + b.desc) + '"><canvas class="badge-icon" data-badge="' + esc(key) + '" width="48" height="48"></canvas><span>' + esc(b.name) + '</span></div>';
  }
  function renderBadges(el, keys) {
    if (!el) return;
    el.innerHTML = keys.length ? keys.map(badgeHtml).join('') : '<div class="muted">No badges yet.</div>';
    Tex.refresh(el);
  }

  /* ---------- Модалки ---------- */
  const modalHooks = {};
  function openModal(id) { $('#' + id).classList.remove('hidden'); }
  function closeModal(id) {
    const m = $('#' + id); if (!m || m.classList.contains('hidden')) return;
    m.classList.add('hidden'); if (modalHooks[id]) modalHooks[id]();
  }
  function bindModals() {
    $$('.modal').forEach((m) => {
      m.addEventListener('mousedown', (e) => { if (e.target === m && m.id !== 'publishModal' && m.id !== 'scriptModal') closeModal(m.id); });
      $$('[data-close]', m).forEach((b) => b.addEventListener('click', () => closeModal(m.id)));
    });
  }

  /* ---------- Состояние аккаунта ---------- */
  function setMe(m) {
    me = m;
    notices = m.notices || []; // уведомления приходят с сервера и принадлежат только этому аккаунту
    $('#hdrName').innerHTML = nameHtml(m.username, null, m.rank);
    const fb = $('#friendBadge'); fb.textContent = m.friendRequests || 0; fb.classList.toggle('hidden', !m.friendRequests);
    $('#hdrTix').textContent = m.tix;
    $('#navAdmin').classList.toggle('hidden', !m.staff);
  }
  async function refreshMe() {
    const r = await api('GET', '/api/me');
    setMe(r.me);
    if (r.dailyAwarded) toast('+10 Tix daily login bonus!');
    return r.me;
  }
  function addTix(n) {
    if (!me) return;
    me.tix = Math.max(0, me.tix + n);
    $('#hdrTix').textContent = me.tix; const h = $('#hudTix'); if (h) h.textContent = me.tix;
    const ht = $('#homeTix'); if (ht) ht.textContent = me.tix;
  }
  function saveToken(t) { token = t; try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ } }
  function forceLogout() {
    saveToken(null); me = null;
    if (window.Game && Game.isRunning()) Game.stop(true);
    showAuth();
  }
  function showAuth() {
    $('#siteHeader').classList.add('hidden');
    $$('.view').forEach((v) => v.classList.add('hidden'));
    $('#view-auth').classList.remove('hidden');
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }

  /* ---------- Авторизация ---------- */
  let authMode = 'login';
  function setAuthMode(m) {
    authMode = m;
    $('#authTabLogin').classList.toggle('active', m === 'login');
    $('#authTabReg').classList.toggle('active', m === 'reg');
    $('#authPass2Wrap').classList.toggle('hidden', m === 'login');
    $('#authSubmit').textContent = m === 'login' ? 'Log in' : 'Sign up';
    $('#authPass').autocomplete = m === 'login' ? 'current-password' : 'new-password';
    setMsg($('#authMsg'), '');
  }
  async function submitAuth() {
    const u = $('#authUser').value.trim(), p = $('#authPass').value, msg = $('#authMsg');
    if (!u || !p) return setMsg(msg, 'Enter username and password.');
    if (authMode === 'reg' && p !== $('#authPass2').value) return setMsg(msg, 'Passwords do not match.');
    const btn = $('#authSubmit'); btn.disabled = true; setMsg(msg, 'Please wait...');
    try {
      const r = authMode === 'login'
        ? await api('POST', '/api/login', { username: u, password: p })
        : await api('POST', '/api/register', { username: u, password: p, ref: refId || undefined });
      saveToken(r.token); setMe(r.me);
      $('#authPass').value = ''; $('#authPass2').value = '';
      try { sessionStorage.removeItem('oldblox_ref'); } catch (e) { /* ignore */ }
      refId = null; $('#refNote').classList.add('hidden');
      afterLogin(r.dailyAwarded);
    } catch (e) { setMsg(msg, e.message); }
    btn.disabled = false;
  }
  async function afterLogin(daily) {
    $('#siteHeader').classList.remove('hidden');
    $('#view-auth').classList.add('hidden');
    if (daily) toast('+10 Tix daily login bonus!');
    if (!location.hash || location.hash === '#') location.hash = '#home'; else route();
  }

  /* ---------- Роутер ---------- */
  let current = null, lastSite = '#home';
  function show(name) {
    $$('.view').forEach((v) => v.classList.add('hidden'));
    const el = $('#view-' + name); if (el) el.classList.remove('hidden');
    $$('.nav-link').forEach((a) => a.classList.toggle('active', a.dataset.nav === name || (name === 'profile' && a.dataset.nav === 'people')));
    current = name; window.scrollTo(0, 0);
  }
  function route() {
    if (inGame || (window.Studio && Studio.isOpen && Studio.isOpen())) return;
    if (!me) return showAuth();
    const parts = (location.hash || '#home').slice(1).split('/');
    const name = parts[0] || 'home', arg = parts[1];
    lastSite = location.hash || '#home';
    const views = { home: loadHome, games: loadGames, catalog: loadCatalog, character: loadCharacter, create: loadCreate, people: loadPeople, profile: () => loadProfile(arg || me.id), forum: () => loadForum(arg), friends: loadFriends, admin: loadAdmin };
    if (!views[name] || (name === 'admin' && !me.staff)) { location.hash = '#home'; return; }
    show(name);
    Promise.resolve(views[name]()).catch((e) => toast(e.message));
  }

  /* ---------- HOME ---------- */
  function renderNotices() {
    const el = $('#notices');
    el.innerHTML = notices.length ? notices.map((n) => '<div class="notice">' + esc(n.text) + ' <span class="when muted">' + esc(fmtTime(n.time)) + '</span></div>').join('') + '<button id="noticeClear" class="btn small" type="button">Clear all</button>' : '<div class="muted">Nothing new.</div>';
    const cl = $('#noticeClear');
    if (cl) cl.addEventListener('click', async () => { try { await api('POST', '/api/me/notices/clear', {}); notices = []; renderNotices(); } catch (e) { toast(e.message); } });
  }
  function itemOpt(it, extra) {
    return '<button class="opt' + (extra || '') + '" data-id="' + it.id + '" title="ID #' + it.id + '" type="button"><canvas class="thumb" width="64" height="64"></canvas><span>' + esc(it.name) + '</span><small class="muted">#' + it.id + '</small></button>';
  }
  function drawThumbs(container, items) {
    const map = {}; items.forEach((i) => { map[i.id] = i; });
    $$('.opt[data-id]', container).forEach((o) => { const it = map[o.dataset.id]; const cv = $('canvas.thumb', o); if (it && cv) Tex.drawThumb(cv, it); });
  }
  async function loadHome() {
    await refreshMe();
    $('#homeName').innerHTML = nameHtml(me.username, null, me.rank);
    $('#homeId').textContent = '#' + me.id; $('#homeJoin').textContent = fmtDate(me.joinDate); $('#homeTix').textContent = me.tix;
    avatarOn('homeCanvas', me.avatarRender);
    $('#blurbInput').value = me.blurb || '';
    renderBadges($('#homeBadges'), me.badges.map((b) => b.key));
    $('#refUrl').value = me.refUrl; $('#refCount').textContent = me.referrals;
    renderNotices();
    const inv = $('#homeInv');
    inv.innerHTML = me.inventory.length ? me.inventory.map((i) => itemOpt(i)).join('') : '<div class="muted">Your inventory is empty. Visit the Catalog!</div>';
    drawThumbs(inv, me.inventory);
  }

  /* ---------- GAMES + плейсы ---------- */
  let placeCtx = null;
  function placeCard(p) {
    return '<div class="card place" data-id="' + p.id + '" style="cursor:pointer"><div class="placeThumb"></div>' +
      (p.official ? '<div class="official">OFFICIAL</div>' : '') +
      '<div class="cardName">' + esc(p.name) + '</div><div class="cardSub">by ' + esc(p.creatorName) + '</div>' +
      '<div class="cardSub">' + p.online + ' playing - ' + p.visits + ' visits</div></div>';
  }
  function bindPlaceCards(el, list) {
    $$('.card.place', el).forEach((c) => c.addEventListener('click', () => openPlace(list.find((p) => String(p.id) === c.dataset.id))));
  }
  async function loadGames() {
    const list = await api('GET', '/api/places');
    const el = $('#gamesList');
    el.innerHTML = list.length ? list.map(placeCard).join('') : '<div class="muted">No places yet.</div>';
    bindPlaceCards(el, list);
  }
  function openPlace(p) {
    if (!p) return;
    placeCtx = p;
    $('#plName').textContent = p.name; $('#plDesc').textContent = p.desc || 'No description.';
    $('#plCreator').textContent = p.creatorName; $('#plVisits').textContent = p.visits; $('#plOnline').textContent = p.online;
    const mine = !p.official && (p.creatorId === me.id || me.staff);
    $('#plEdit').classList.toggle('hidden', !mine); $('#plDelete').classList.toggle('hidden', !(mine || (me.staff && !p.official)));
    openModal('placeModal');
  }
  async function openStudio(o) {
    closeModal('placeModal');
    try { Studio.open(o || {}); } catch (e) { toast(e.message); }
  }
  async function editPlace() {
    if (!placeCtx) return;
    try {
      const r = await api('GET', '/api/places/' + placeCtx.id + '/map');
      openStudio({ id: r.id, name: r.name, desc: r.desc, map: r.map });
    } catch (e) { toast(e.message); }
  }
  async function deletePlace() {
    if (!placeCtx || !confirm('Delete "' + placeCtx.name + '"? This cannot be undone.')) return;
    try { await api('DELETE', '/api/places/' + placeCtx.id); closeModal('placeModal'); toast('Place deleted'); route(); } catch (e) { toast(e.message); }
  }

  /* ---------- CATALOG ---------- */
  const cat = { type: '', q: '', sort: 'new', page: 1 };
  async function loadCatalog() {
    const qs = '?type=' + encodeURIComponent(cat.type) + '&q=' + encodeURIComponent(cat.q) + '&sort=' + cat.sort + '&page=' + cat.page;
    const r = await api('GET', '/api/catalog' + qs);
    const grid = $('#catGrid');
    grid.innerHTML = r.items.length ? r.items.map((it) =>
      '<div class="card' + (it.owned ? ' owned' : '') + '" data-id="' + it.id + '" style="cursor:pointer"><canvas class="thumb" width="96" height="96"></canvas>' +
      '<div class="cardName">' + esc(it.name) + '</div><div class="cardSub">ID #' + it.id + ' - by ' + esc(it.creatorName) + '</div>' +
      '<div class="price">' + (it.owned ? 'Owned' : (it.price ? it.price + ' Tix' : 'Free')) + '</div></div>').join('') : '<div class="muted">Nothing found.</div>';
    $$('.card', grid).forEach((c) => {
      const it = r.items.find((x) => String(x.id) === c.dataset.id);
      Tex.drawThumb($('canvas.thumb', c), it);
      c.addEventListener('click', () => openItem(it));
    });
    renderPager($('#catPager'), r.page, r.total, r.per, (p) => { cat.page = p; loadCatalog(); });
  }
  function renderPager(el, page, total, per, cb) {
    const pages = Math.max(1, Math.ceil(total / per));
    if (pages <= 1) { el.innerHTML = ''; return; }
    let h = '';
    for (let i = 1; i <= pages; i++) if (i === 1 || i === pages || Math.abs(i - page) <= 2) h += '<button type="button" data-p="' + i + '" class="' + (i === page ? 'active' : '') + '">' + i + '</button>';
    el.innerHTML = h;
    $$('button', el).forEach((b) => b.addEventListener('click', () => cb(parseInt(b.dataset.p, 10))));
  }
  let itemCtx = null, itemView = null;
  modalHooks.itemModal = () => { if (itemView) { itemView.destroy(); itemView = null; } };
  function openItem(it) {
    itemCtx = it;
    $('#imTitle').textContent = it.name;
    $('#imInfo').innerHTML = esc(it.desc || '') + '<br><b>ID #' + it.id + '</b> - ' + esc(it.type.toUpperCase()) + ' - by ' + esc(it.creatorName) + '<br><b>' + (it.price ? it.price + ' Tix' : 'Free') + '</b>';
    setMsg($('#imMsg'), '');
    const btn = $('#imTake');
    btn.disabled = !!it.owned; btn.textContent = it.owned ? 'Owned' : (it.price ? 'Take - ' + it.price + ' Tix' : 'Take (free)');
    let dl = $('#imDelete');
    if (!dl) {
      dl = document.createElement('button'); dl.id = 'imDelete'; dl.type = 'button'; dl.className = 'btn red'; dl.textContent = 'Delete item (admin)';
      $('#imTake').after(dl);
      dl.addEventListener('click', async () => {
        if (!itemCtx || !confirm('Delete "' + itemCtx.name + '" for everyone?')) return;
        try { await api('DELETE', '/api/admin/asset/' + itemCtx.id); closeModal('itemModal'); toast('Item deleted'); loadCatalog(); } catch (e) { setMsg($('#imMsg'), e.message); }
      });
    }
    dl.classList.toggle('hidden', !(me && me.staff));
    openModal('itemModal');
    modalHooks.itemModal();
    const cv = $('#imCanvas');
    if (it.type === 'gear') { Tex.drawThumb(cv, it); return; }
    const base = JSON.parse(JSON.stringify(me.avatarRender));
    if (it.type === 'hat') base.hats = [it]; else base[it.type] = it;
    itemView = new AvatarView(cv, { avatar: base, autoRotate: true, focus: it.type === 'face' ? 'head' : 'body' });
  }
  async function takeItem() {
    if (!itemCtx) return;
    const btn = $('#imTake'); btn.disabled = true;
    try {
      const r = await api('POST', '/api/catalog/take', { assetId: itemCtx.id });
      me.tix = r.tix; $('#hdrTix').textContent = r.tix;
      itemCtx.owned = true; btn.textContent = 'Owned';
      setMsg($('#imMsg'), 'Added to your inventory!', true); Sfx.ding();
      refreshMe().catch(() => {}); loadCatalog().catch(() => {});
    } catch (e) { setMsg($('#imMsg'), e.message); btn.disabled = false; }
  }

  /* ---------- CHARACTER ---------- */
  const ed = { colors: {}, hats: [], face: null, shirt: null, pants: null, tshirt: null, capDir: 'front', part: 'head', items: {}, defaultFace: null };
  function edRender() {
    const sum = (id) => (id && ed.items[id]) || null;
    return {
      colors: Object.assign({}, ed.colors), capDir: ed.capDir, hats: ed.hats.map(sum).filter(Boolean),
      face: sum(ed.face), shirt: sum(ed.shirt), pants: sum(ed.pants), tshirt: sum(ed.tshirt)
    };
  }
  function edRefresh() { const v = avViews.charCanvas; if (v) v.setAvatar(edRender()); }
  function renderOpts(containerId, type, multi) {
    const box = $('#' + containerId);
    const list = Object.values(ed.items).filter((i) => i.type === type).sort((a, b) => a.id - b.id);
    const none = multi || type === 'face' ? '' : '<button class="opt" data-id="" type="button"><span class="optIcon">-</span><span>None</span></button>';
    box.innerHTML = none + list.map((i) => itemOpt(i)).join('') || '<div class="muted">You have none yet. Visit the Catalog!</div>';
    if (!list.length && !none) box.innerHTML = '<div class="muted">You have none yet. Visit the Catalog!</div>';
    drawThumbs(box, list);
    const mark = () => $$('.opt', box).forEach((o) => {
      const id = o.dataset.id === '' ? null : Number(o.dataset.id);
      o.classList.toggle('active', multi ? ed.hats.includes(id) : ed[type] === id);
    });
    mark();
    $$('.opt', box).forEach((o) => o.addEventListener('click', () => {
      const id = o.dataset.id === '' ? null : Number(o.dataset.id);
      if (multi) {
        const i = ed.hats.indexOf(id);
        if (i >= 0) ed.hats.splice(i, 1); else if (ed.hats.length < 3) ed.hats.push(id); else return setMsg($('#charMsg'), 'You can wear up to 3 hats.');
      } else ed[type] = id;
      setMsg($('#charMsg'), ''); mark(); edRefresh();
    }));
  }
  function renderPalette() {
    const pal = $('#charPalette');
    pal.innerHTML = cfg.brickColors.map((c) => '<button class="swatch" type="button" data-color="' + c.hex + '" title="' + esc(c.name) + '" style="background:' + c.hex + '"></button>').join('');
    const mark = () => $$('.swatch', pal).forEach((s) => s.classList.toggle('selected', s.dataset.color === ed.colors[ed.part]));
    mark();
    $$('.swatch', pal).forEach((s) => s.addEventListener('click', () => { ed.colors[ed.part] = s.dataset.color; mark(); edRefresh(); }));
    pal._mark = mark;
  }
  async function loadCharacter() {
    await refreshMe();
    const f = await api('GET', '/api/catalog?type=face&q=default');
    ed.defaultFace = (f.items || []).find((i) => i.builtin === 'face_default') || null;
    ed.items = {};
    me.inventory.forEach((i) => { ed.items[i.id] = i; });
    if (ed.defaultFace) ed.items[ed.defaultFace.id] = ed.defaultFace;
    const a = me.avatar;
    ed.colors = Object.assign({}, a.colors); ed.hats = a.hats.slice(); ed.face = a.face; ed.shirt = a.shirt; ed.pants = a.pants; ed.tshirt = a.tshirt; ed.capDir = a.capDir || 'front';
    if (a.face && !ed.items[a.face] && me.avatarRender.face) ed.items[a.face] = me.avatarRender.face;
    avatarOn('charCanvas', edRender(), { autoRotate: false });
    renderPalette();
    renderOpts('charHats', 'hat', true); renderOpts('charFaces', 'face'); renderOpts('charShirts', 'shirt');
    renderOpts('charPants', 'pants'); renderOpts('charTshirts', 'tshirt');
    $('#capDirBtn').textContent = ed.capDir === 'back' ? 'Cap: bill backward' : 'Cap: bill forward';
    setMsg($('#charMsg'), '');
  }
  async function saveCharacter() {
    const btn = $('#charSave'); btn.disabled = true;
    try {
      const r = await api('POST', '/api/me/avatar', { colors: ed.colors, hats: ed.hats, face: ed.face, shirt: ed.shirt, pants: ed.pants, tshirt: ed.tshirt, capDir: ed.capDir });
      me.avatar = r.avatar; me.avatarRender = r.avatarRender;
      setMsg($('#charMsg'), 'Character saved!', true);
    } catch (e) { setMsg($('#charMsg'), e.message); }
    btn.disabled = false;
  }

  /* ---------- CREATE (плейсы + загрузка) ---------- */
  async function loadCreate() {
    const list = await api('GET', '/api/myplaces');
    const el = $('#createPlaces');
    el.innerHTML = list.length ? list.map(placeCard).join('') : '<div class="muted">You have not published any places yet.</div>';
    bindPlaceCards(el, list);
    updateUploadUI();
  }
  let hatBlob = null, hatPreview = null, hatTexBlob = null, hatThumb = '';
  async function renderHatThumb(file, texFile) {
    const msg = $('#upThumbMsg'), cv = $('#upThumb'), g = cv.getContext('2d');
    hatThumb = ''; g.clearRect(0, 0, cv.width, cv.height);
    if (!file) return;
    msg.textContent = 'Rendering picture...';
    const urls = [];
    try {
      const ext = /\.glb$/i.test(file.name) ? 'glb' : 'obj', url = URL.createObjectURL(file); urls.push(url);
      const src = await new Promise((res, rej) => {
        if (ext === 'glb') new THREE.GLTFLoader().load(url, (x) => res(x.scene), undefined, rej); else new THREE.OBJLoader().load(url, res, undefined, rej);
      });
      let tex = null;
      if (texFile) { const tu = URL.createObjectURL(texFile); urls.push(tu); tex = await new Promise((res, rej) => new THREE.TextureLoader().load(tu, (t) => { t.flipY = ext !== 'glb'; res(t); }, undefined, rej)); }
      src.traverse((o) => {
        if (!o.isMesh) return;
        const old = Array.isArray(o.material) ? o.material[0] : o.material;
        o.material = new THREE.MeshLambertMaterial({ color: tex ? 0xffffff : (old && old.color ? old.color : 0xcccccc), map: tex || (old && old.map) || null, side: THREE.DoubleSide });
      });
      const bb = new THREE.Box3().setFromObject(src), size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
      const sc = new THREE.Scene(); sc.background = new THREE.Color('#dfe8e3');
      sc.add(new THREE.HemisphereLight(0xffffff, 0x667788, 1.1)); const dl = new THREE.DirectionalLight(0xffffff, 0.7); dl.position.set(3, 5, 4); sc.add(dl);
      src.position.sub(ctr); sc.add(src);
      const r = Math.max(size.x, size.y, size.z) || 1, cam = new THREE.PerspectiveCamera(35, 1, 0.01, r * 50);
      cam.position.set(r * 1.5, r * 1.0, r * 1.9); cam.lookAt(0, 0, 0);
      const rd = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); rd.setSize(128, 128, false); rd.render(sc, cam);
      hatThumb = rd.domElement.toDataURL('image/png'); g.drawImage(rd.domElement, 0, 0, 128, 128); rd.dispose();
      msg.textContent = 'This picture will be shown in the Catalog.';
    } catch (e) { msg.textContent = 'Could not render a picture of this model (it will use a generic icon).'; }
    urls.forEach((u) => URL.revokeObjectURL(u));
  }
  const hatCfg = () => ({
    scale: parseFloat($('#hatScale').value),
    offset: [parseFloat($('#hatOffX').value), parseFloat($('#hatOffY').value), parseFloat($('#hatOffZ').value)],
    rot: [parseFloat($('#hatRotX').value), parseFloat($('#hatRotY').value), parseFloat($('#hatRotZ').value)]
  });
  function updateHatPreview() {
    const f = $('#upFile').files[0];
    if (!f || $('#upType').value !== 'hat') return;
    const ext = /\.glb$/i.test(f.name) ? 'glb' : 'obj';
    if (hatBlob) URL.revokeObjectURL(hatBlob);
    hatBlob = URL.createObjectURL(f);
    const tf = $('#upTex').files[0]; if (hatTexBlob) URL.revokeObjectURL(hatTexBlob); hatTexBlob = tf ? URL.createObjectURL(tf) : null;
    const av = JSON.parse(JSON.stringify(me.avatarRender)); av.hats = [{ id: 0, type: 'hat', builtin: null, fileType: ext, url: hatBlob, texUrl: hatTexBlob, config: hatCfg() }];
    hatPreview = avatarOn('hatPreview', av, { focus: 'head', autoRotate: false });
  }
  let hatTimer = null;
  function hatConfigChanged() {
    if (!hatPreview || !hatBlob) return;
    clearTimeout(hatTimer); hatTimer = setTimeout(updateHatPreview, 120);
  }
  function updateUploadUI() {
    const t = $('#upType').value;
    $('#hatCfg').classList.toggle('hidden', t !== 'hat'); $('#hatTexRow').classList.toggle('hidden', t !== 'hat');
    $('#upFile').accept = t === 'hat' ? '.obj,.glb' : '.png,.jpg,.jpeg';
  }
  async function uploadAsset() {
    const msg = $('#upMsg'), f = $('#upFile').files[0], type = $('#upType').value;
    if (!f) return setMsg(msg, 'Choose a file first.');
    if (!$('#upName').value.trim()) return setMsg(msg, 'Enter a name.');
    const btn = $('#upSubmit'); btn.disabled = true; setMsg(msg, 'Uploading...');
    try {
      const body = { type, name: $('#upName').value.trim(), desc: $('#upDesc').value, price: parseInt($('#upPrice').value, 10) || 0, fileName: f.name, data: await readB64(f) };
      if (type === 'hat') {
        body.config = hatCfg();
        const tf = $('#upTex').files[0]; if (tf) body.texData = await readB64(tf);
        if (hatThumb) body.thumb = hatThumb.split(',')[1] || '';
      }
      const r = await api('POST', '/api/upload', body);
      setMsg(msg, 'Uploaded "' + r.item.name + '"! It is in the Catalog and in your inventory.', true);
      $('#upFile').value = ''; $('#upTex').value = ''; $('#upName').value = ''; $('#upDesc').value = ''; hatThumb = ''; $('#upThumb').getContext('2d').clearRect(0, 0, 128, 128); $('#upThumbMsg').textContent = '';
      refreshMe().catch(() => {});
    } catch (e) { setMsg(msg, e.message); }
    btn.disabled = false;
  }

  /* ---------- PEOPLE ---------- */
  const ppl = { q: '', page: 1 };
  async function loadPeople() {
    const r = await api('GET', '/api/people?q=' + encodeURIComponent(ppl.q) + '&page=' + ppl.page);
    const el = $('#peopleList');
    el.innerHTML = r.users.length ? r.users.map((u) =>
      '<div class="card person"><span class="dot ' + (u.status === 'in-game' ? 'ingame' : u.status) + '"></span><a href="#profile/' + u.id + '" style="text-decoration:none;color:inherit">' +
      nameHtml(u.username, null, u.rank) + '<div class="cardSub">ID #' + u.id + '</div></a>' + (u.id === me.id ? '' : '<button class="btn small green" style="margin-left:auto" data-addf="' + u.id + '" type="button">Add friend</button>') + '</div>').join('') : '<div class="muted">No users found.</div>';
    $$('#peopleList [data-addf]').forEach((b) => b.addEventListener('click', async () => {
      try { const x = await api('POST', '/api/friends/request', { target: parseInt(b.dataset.addf, 10) }); b.textContent = x.state === 'friends' ? 'Friends!' : 'Sent'; b.disabled = true; refreshMe().catch(() => {}); } catch (e) { toast(e.message); }
    }));
    renderPager($('#peoplePager'), r.page, r.total, r.per, (p) => { ppl.page = p; loadPeople(); });
  }

  /* ---------- PROFILE ---------- */
  let profId = null;
  async function loadProfile(id) {
    profId = id;
    const p = await api('GET', '/api/user/' + id);
    $('#profName').innerHTML = nameHtml(p.username, null, p.rank);
    $('#profFriends').textContent = p.friendCount || 0; renderFriendBtn(p); $('#profReport').classList.toggle('hidden', !p.friendState || p.friendState === 'self');
    const st = $('#profStatus');
    st.className = 'status ' + (p.status === 'in-game' ? 'ingame' : p.status);
    st.textContent = p.status === 'in-game' ? 'In-Game' : p.status === 'online' ? 'Online' : 'Offline';
    $('#profId').textContent = '#' + p.id; $('#profJoin').textContent = fmtDate(p.joinDate);
    $('#profVisits').textContent = p.stats.placeVisits; $('#profKos').textContent = p.stats.kos; $('#profWos').textContent = p.stats.wos;
    $('#profBlurb').textContent = p.blurb || 'This user has not written anything yet.';
    avatarOn('profCanvas', p.avatarRender);
    renderBadges($('#profBadges'), p.badges.map((b) => b.key));
    $('#profWall').innerHTML = p.wall.length ? p.wall.map((w) =>
      '<div class="wallItem"><b>' + esc(w.name) + '</b> <span class="when">' + esc(fmtTime(w.time)) + '</span><div>' + esc(w.text) + '</div></div>').join('') : '<div class="muted">No comments yet.</div>';
  }
  async function postWall() {
    const t = $('#wallText').value.trim(); if (!t) return;
    try { await api('POST', '/api/user/' + profId + '/wall', { text: t }); $('#wallText').value = ''; loadProfile(profId); } catch (e) { toast(e.message); }
  }

  /* ---------- REPORTS ---------- */
  let reportCtx = null;
  function openReport(kind, id, label) {
    reportCtx = { kind, id }; $('#rpLabel').textContent = label; $('#rpText').value = ''; setMsg($('#rpMsg'), ''); $('#rpSend').disabled = false; openModal('reportModal');
  }
  async function sendReport() {
    if (!reportCtx) return;
    const b = $('#rpSend'); b.disabled = true;
    try { await api('POST', '/api/report', { kind: reportCtx.kind, targetId: reportCtx.id, reason: $('#rpReason').value, text: $('#rpText').value }); setMsg($('#rpMsg'), 'Thank you! Your report was sent to the moderators.', true); }
    catch (e) { setMsg($('#rpMsg'), e.message); b.disabled = false; }
  }

  /* ---------- FRIENDS ---------- */
  function renderFriendBtn(p) {
    const b = $('#profFriendBtn'), st = p.friendState;
    setMsg($('#profFriendMsg'), '');
    if (!st || st === 'self') { b.classList.add('hidden'); return; }
    b.classList.remove('hidden');
    b.textContent = { none: 'Add friend', sent: 'Request sent (click to cancel)', received: 'Accept friend request', friends: 'Friends - click to unfriend' }[st];
    b.onclick = async () => {
      const path = { none: 'request', sent: 'cancel', received: 'accept', friends: 'remove' }[st];
      try { await api('POST', '/api/friends/' + path, path === 'request' ? { target: p.id } : { id: p.id }); loadProfile(p.id); refreshMe().catch(() => {}); } catch (e) { setMsg($('#profFriendMsg'), e.message); }
    };
  }
  async function loadFriends() {
    const r = await api('GET', '/api/friends');
    const card = (u, btns) => '<div class="card person"><span class="dot ' + (u.status === 'in-game' ? 'ingame' : u.status) + '"></span><span><a href="#profile/' + u.id + '" style="color:inherit;text-decoration:none">' +
      nameHtml(u.username, null, u.rank) + '</a><div class="cardSub">' + (u.status === 'in-game' ? 'In-Game' : u.status) + '</div></span><span style="margin-left:auto;display:flex;gap:4px">' + btns + '</span></div>';
    const btn = (act, id, label, cls) => '<button class="btn small ' + cls + '" data-act="' + act + '" data-id="' + id + '" type="button">' + label + '</button>';
    $('#friendIncoming').innerHTML = r.incoming.length ? r.incoming.map((u) => card(u, btn('accept', u.id, 'Accept', 'green') + btn('decline', u.id, 'Decline', 'red'))).join('') : '<div class="muted">No requests.</div>';
    $('#friendList').innerHTML = r.friends.length ? r.friends.map((u) => card(u, btn('remove', u.id, 'Unfriend', 'red'))).join('') : '<div class="muted">You have no friends yet. Open a profile or click a name in the in-game player list to send a request.</div>';
    $('#friendOutgoing').innerHTML = r.outgoing.length ? r.outgoing.map((u) => card(u, btn('cancel', u.id, 'Cancel', 'red'))).join('') : '<div class="muted">None.</div>';
    $$('#view-friends [data-act]').forEach((b) => b.addEventListener('click', async () => {
      try { await api('POST', '/api/friends/' + b.dataset.act, { id: parseInt(b.dataset.id, 10) }); loadFriends(); refreshMe().catch(() => {}); } catch (e) { toast(e.message); }
    }));
  }

  /* ---------- FORUM ---------- */
  let threadId = null;
  async function loadForum(id) {
    if (id) return loadThread(id);
    $('#forumListWrap').classList.remove('hidden'); $('#forumThread').classList.add('hidden');
    const list = await api('GET', '/api/forum');
    $('#forumList').innerHTML = list.length ? list.map((p) =>
      '<tr class="clickable" data-id="' + p.id + '" style="cursor:pointer"><td>' + esc(p.title) + '</td><td>' + esc(p.author) + '</td><td>' + p.replies + '</td><td>' + esc(fmtTime(p.last)) + '</td></tr>').join('') : '<tr><td colspan="4" class="muted">No threads yet. Start one!</td></tr>';
    $$('#forumList tr.clickable').forEach((r) => r.addEventListener('click', () => { location.hash = '#forum/' + r.dataset.id; }));
  }
  async function loadThread(id) {
    threadId = id;
    $('#forumListWrap').classList.add('hidden'); $('#forumThread').classList.remove('hidden');
    const t = await api('GET', '/api/forum/' + id);
    $('#thTitle').textContent = t.title;
    $('#thBody').innerHTML = '<div class="rhead">' + '<b>' + esc(t.author) + '</b> - ' + esc(fmtTime(t.time)) + '</div>' + esc(t.body).replace(/\n/g, '<br>');
    $('#thReplies').innerHTML = t.replies.map((r) => '<div class="reply"><div class="rhead">' + '<b>' + esc(r.author) + '</b> - ' + esc(fmtTime(r.time)) + '</div>' + esc(r.body).replace(/\n/g, '<br>') + '</div>').join('');
    $('#thDelete').classList.toggle('hidden', !me.staff);
  }

  /* ---------- ADMIN ---------- */
  const admMsg = (t, ok) => setMsg($('#admMsg'), t, ok);
  async function loadStorage() {
    const el = $('#admStorage'); if (!el) return;
    try {
      const s = await api('GET', '/api/admin/storage');
      if (s.mode === 'mongodb') {
        el.style.color = s.error ? '#c00' : '#2a8a2a';
        el.textContent = s.error ? 'Autosave ERROR: ' + s.error
          : 'Autosave ON (MongoDB). Last saved: ' + (s.lastSaveAt ? new Date(s.lastSaveAt).toLocaleTimeString() : 'no changes yet') + '. Backups are not needed.';
      } else {
        el.style.color = '#c00';
        el.textContent = 'Autosave is OFF: data lives on the host disk and is wiped when Render restarts. Set MONGODB_URI in Render Environment.';
      }
    } catch (e) { el.textContent = ''; }
  }
  async function loadAdmin() {
    loadStorage();
    const q = $('#admQuery').value.trim();
    const users = await api('GET', '/api/admin/users?q=' + encodeURIComponent(q));
    $('#admUsers').innerHTML = users.map((u) =>
      '<tr class="clickable" data-name="' + esc(u.username) + '" style="cursor:pointer"><td>' + u.id + '</td><td>' + esc(u.username) + '</td><td>' + (u.rank || 'member') + '</td><td>' + u.tix + '</td><td>' + u.days + '</td><td>' + u.referrals + '</td><td>' + esc(u.badges.join(', ')) + '</td></tr>').join('');
    $$('#admUsers tr').forEach((r) => r.addEventListener('click', () => {
      ['admTixTarget', 'admItemTarget', 'admBadgeTarget', 'admVetTarget', 'admRankTarget'].forEach((id) => { $('#' + id).value = r.dataset.name; });
      admMsg('Selected user: ' + r.dataset.name, true);
    }));
    $('#admRankBtn').closest('.box').classList.toggle('hidden', !me.creator);
    const reports = await api('GET', '/api/admin/reports');
    $('#admReports').innerHTML = reports.length ? reports.map((r) =>
      '<tr><td>' + esc(fmtTime(r.time)) + '</td><td>' + esc(r.kind) + ' #' + r.targetId + '</td><td>' + (r.kind === 'user' ? '<a href="#profile/' + r.targetId + '">' + esc(r.label) + '</a>' : esc(r.label)) + '</td><td>' + esc(r.reason) + (r.text ? ': ' + esc(r.text) : '') + '</td><td>' + esc(r.byName) + '</td><td>' +
      (r.resolved ? '<span class="muted">resolved</span> ' : '<button class="btn small green" data-rres="' + r.id + '" type="button">Resolve</button> ') + '<button class="btn small red" data-rdel="' + r.id + '" type="button">Delete</button></td></tr>').join('') : '<tr><td colspan="6" class="muted">No reports.</td></tr>';
    $$('#admReports [data-rres],#admReports [data-rdel]').forEach((b) => b.addEventListener('click', async () => {
      try { await api('POST', '/api/admin/report/resolve', { id: parseInt(b.dataset.rres || b.dataset.rdel, 10), remove: !!b.dataset.rdel }); loadAdmin(); } catch (e) { admMsg(e.message); }
    }));
    const assets = await api('GET', '/api/admin/assets');
    $('#admItemSelect').innerHTML = assets.map((a) => '<option value="' + a.id + '">' + esc('#' + a.id + ' ' + a.type + ' - ' + a.name) + '</option>').join('');
    $('#admBadgeSelect').innerHTML = Object.keys(cfg.badges).map((k) => '<option value="' + k + '">' + esc(cfg.badges[k].name) + '</option>').join('');
    $('#admAssets').innerHTML = assets.map((a) =>
      '<tr><td>' + a.id + '</td><td>' + esc(a.type) + '</td><td>' + esc(a.name) + (a.offsale ? ' (off sale)' : '') + '</td><td>' + esc(a.creatorName) + '</td><td>' + a.price + '</td><td>' +
      '<button class="btn red small" data-del="' + a.id + '" type="button">Delete</button>' + '</td></tr>').join('');
    $$('#admAssets [data-del]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Delete this asset?')) return;
      try { await api('DELETE', '/api/admin/asset/' + b.dataset.del); admMsg('Asset deleted', true); loadAdmin(); } catch (e) { admMsg(e.message); }
    }));
  }
  function bindAdmin() {
    const act = (btnId, fn) => $('#' + btnId).addEventListener('click', async () => {
      try { await fn(); } catch (e) { admMsg(e.message); }
    });
    act('admTixBtn', async () => { const r = await api('POST', '/api/admin/give-tix', { target: $('#admTixTarget').value, amount: parseInt($('#admTixAmt').value, 10) || 0 }); admMsg(r.user + ' now has ' + r.tix + ' Tix', true); loadAdmin(); });
    act('admItemBtn', async () => { await api('POST', '/api/admin/give-item', { target: $('#admItemTarget').value, assetId: parseInt($('#admItemSelect').value, 10) }); admMsg('Item given', true); });
    act('admBadgeBtn', async () => { await api('POST', '/api/admin/give-badge', { target: $('#admBadgeTarget').value, badge: $('#admBadgeSelect').value }); admMsg('Badge given', true); loadAdmin(); });
    act('admRankBtn', async () => { const r = await api('POST', '/api/admin/set-rank', { target: $('#admRankTarget').value, rank: $('#admRankSelect').value }); admMsg('Rank is now: ' + (r.rank || 'member'), true); loadAdmin(); });
    act('admVetBtn', async () => { const r = await api('POST', '/api/admin/simulate-veteran', { target: $('#admVetTarget').value, days: parseInt($('#admVetDays').value, 10) || 0 }); admMsg('Account age is now ' + r.days + ' days. ' + (r.awarded && r.awarded.length ? 'Badges awarded: ' + r.awarded.join(', ') : ''), true); loadAdmin(); });
    act('admPubBtn', async () => {
      const f = $('#admPubFile').files[0], type = $('#admPubType').value;
      if (!f) return admMsg('Choose a file.');
      const body = {
        type, name: $('#admPubName').value, desc: $('#admPubDesc').value, price: parseInt($('#admPubPrice').value, 10) || 0,
        asAccount: $('#admPubAs').value, offsale: $('#admPubOffsale').checked, rewardEpic: $('#admPubEpic').checked, fileName: f.name, data: await readB64(f)
      };
      if (type === 'hat') {
        body.config = { scale: 1, offset: [0, 0, 0], rot: [0, 0, 0] };
        const tf = $('#admPubTex').files[0]; if (tf) body.texData = await readB64(tf);
        await renderHatThumb(f, tf); if (hatThumb) body.thumb = hatThumb.split(',')[1] || '';
      }
      const r = await api('POST', '/api/admin/publish', body);
      admMsg('Published "' + r.item.name + '" (#' + r.item.id + ')', true); $('#admPubFile').value = ''; loadAdmin();
    });
    act('admBackupBtn', async () => {
      const r = await fetch('/api/admin/backup', { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) throw new Error('Backup failed (' + r.status + ')');
      const blob = await r.blob(), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'oldblox-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      admMsg('Backup downloaded.', true);
    });
    act('admRestoreBtn', async () => {
      const f = $('#admRestoreFile').files[0]; if (!f) return admMsg('Choose a backup .json file.');
      if (!confirm('Replace the ENTIRE database with this backup?')) return;
      let obj; try { obj = JSON.parse(await readText(f)); } catch (e) { return admMsg('File is not valid JSON.'); }
      const r = await api('POST', '/api/admin/restore', obj);
      admMsg('Restored: ' + r.users + ' users, ' + r.assets + ' assets, ' + r.places + ' places.', true);
      refreshMe().then(loadAdmin).catch(() => {});
    });
    let qt = null; $('#admQuery').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => loadAdmin().catch((e) => admMsg(e.message)), 300); });
  }

  /* ---------- Привязка событий ---------- */
  function bindUI() {
    bindModals();
    $('#authTabLogin').addEventListener('click', () => setAuthMode('login'));
    $('#authTabReg').addEventListener('click', () => setAuthMode('reg'));
    $('#authSubmit').addEventListener('click', submitAuth);
    ['authUser', 'authPass', 'authPass2'].forEach((id) => $('#' + id).addEventListener('keydown', (e) => { if (e.key === 'Enter') submitAuth(); }));
    if (refId) { const n = $('#refNote'); n.textContent = 'You were invited by user #' + refId + '. Sign up to join!'; n.classList.remove('hidden'); setAuthMode('reg'); }

    $('#logoutBtn').addEventListener('click', async () => { try { await api('POST', '/api/logout'); } catch (e) { /* ignore */ } forceLogout(); });
    $('#settingsBtn').addEventListener('click', () => { setMsg($('#pwMsg'), ''); $('#pwOld').value = ''; $('#pwNew').value = ''; openModal('settingsModal'); });
    $('#pwSave').addEventListener('click', async () => {
      try { await api('POST', '/api/me/password', { oldPassword: $('#pwOld').value, newPassword: $('#pwNew').value }); setMsg($('#pwMsg'), 'Password changed!', true); $('#pwOld').value = ''; $('#pwNew').value = ''; } catch (e) { setMsg($('#pwMsg'), e.message); }
    });

    $('#blurbSave').addEventListener('click', async () => { try { await api('POST', '/api/me/blurb', { blurb: $('#blurbInput').value }); me.blurb = $('#blurbInput').value; toast('Saved'); } catch (e) { toast(e.message); } });
    $('#refUrl').addEventListener('focus', (e) => e.target.select());

    $('#plPlay').addEventListener('click', () => { if (placeCtx) { const p = placeCtx; closeModal('placeModal'); Game.start(p.id, p.name); } });
    $('#plEdit').addEventListener('click', editPlace);
    $('#plDelete').addEventListener('click', deletePlace);
    $('#newPlaceBtn').addEventListener('click', () => openStudio({}));

    $$('.cat-btn').forEach((b) => b.addEventListener('click', () => { $$('.cat-btn').forEach((x) => x.classList.remove('active')); b.classList.add('active'); cat.type = b.dataset.cat; cat.page = 1; loadCatalog().catch((e) => toast(e.message)); }));
    let ct = null;
    $('#catQuery').addEventListener('input', (e) => { clearTimeout(ct); ct = setTimeout(() => { cat.q = e.target.value.trim(); cat.page = 1; loadCatalog().catch((er) => toast(er.message)); }, 250); });
    $('#catSort').addEventListener('change', (e) => { cat.sort = e.target.value; cat.page = 1; loadCatalog().catch((er) => toast(er.message)); });
    $('#imTake').addEventListener('click', takeItem);
    $('#imReport').addEventListener('click', () => { if (itemCtx) { closeModal('itemModal'); openReport('item', itemCtx.id, itemCtx.name); } });
    $('#plReport').addEventListener('click', () => { if (placeCtx) { closeModal('placeModal'); openReport('place', placeCtx.id, placeCtx.name); } });
    $('#thReport').addEventListener('click', () => openReport('post', parseInt(threadId, 10), $('#thTitle').textContent));
    $('#profReport').addEventListener('click', () => openReport('user', profId, $('#profName').textContent));
    $('#rpSend').addEventListener('click', sendReport);

    $$('.ctab-btn').forEach((b) => b.addEventListener('click', () => {
      $$('.ctab-btn').forEach((x) => x.classList.toggle('active', x === b));
      $$('.ctab-panel').forEach((p) => p.classList.toggle('active', p.id === 'ctab-' + b.dataset.ctab));
    }));
    $$('.part-btn').forEach((b) => b.addEventListener('click', () => { $$('.part-btn').forEach((x) => x.classList.toggle('active', x === b)); ed.part = b.dataset.part; const p = $('#charPalette'); if (p._mark) p._mark(); }));
    $('#capDirBtn').addEventListener('click', () => { ed.capDir = ed.capDir === 'back' ? 'front' : 'back'; $('#capDirBtn').textContent = ed.capDir === 'back' ? 'Cap: bill backward' : 'Cap: bill forward'; edRefresh(); });
    $('#charNoob').addEventListener('click', () => { ed.colors = Object.assign({}, DEFAULT_COLORS); const p = $('#charPalette'); if (p._mark) p._mark(); edRefresh(); });
    $('#charSave').addEventListener('click', saveCharacter);

    $('#upType').addEventListener('change', () => { $('#upFile').value = ''; updateUploadUI(); });
    $('#upFile').addEventListener('change', () => { updateHatPreview(); renderHatThumb($('#upFile').files[0], $('#upTex').files[0]); });
    $('#upTex').addEventListener('change', () => { updateHatPreview(); renderHatThumb($('#upFile').files[0], $('#upTex').files[0]); });
    ['hatScale', 'hatOffX', 'hatOffY', 'hatOffZ', 'hatRotX', 'hatRotY', 'hatRotZ'].forEach((id) => $('#' + id).addEventListener('input', hatConfigChanged));
    $('#upSubmit').addEventListener('click', uploadAsset);

    $('#peopleSearch').addEventListener('click', () => { ppl.q = $('#peopleQuery').value.trim(); ppl.page = 1; loadPeople().catch((e) => toast(e.message)); });
    $('#peopleQuery').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#peopleSearch').click(); });
    $('#wallPost').addEventListener('click', postWall);

    $('#forumNewBtn').addEventListener('click', () => $('#forumNewBox').classList.toggle('hidden'));
    $('#fPost').addEventListener('click', async () => {
      try {
        const r = await api('POST', '/api/forum', { title: $('#fTitle').value, body: $('#fBody').value });
        $('#fTitle').value = ''; $('#fBody').value = ''; $('#forumNewBox').classList.add('hidden'); setMsg($('#fMsg'), '');
        location.hash = '#forum/' + r.id;
      } catch (e) { setMsg($('#fMsg'), e.message); }
    });
    $('#thBack').addEventListener('click', () => { location.hash = '#forum'; });
    $('#thReplyBtn').addEventListener('click', async () => {
      try { await api('POST', '/api/forum/' + threadId + '/reply', { body: $('#thReplyBody').value }); $('#thReplyBody').value = ''; loadThread(threadId); } catch (e) { toast(e.message); }
    });
    $('#thDelete').addEventListener('click', async () => {
      if (!confirm('Delete this thread?')) return;
      try { await api('DELETE', '/api/forum/' + threadId); location.hash = '#forum'; } catch (e) { toast(e.message); }
    });
    bindAdmin();

    window.addEventListener('hashchange', route);
    document.addEventListener('pointerdown', () => { if (window.Sfx) Sfx.resume(); }, { once: true });
    setInterval(() => { if (me && !inGame && !(window.Studio && Studio.isOpen())) refreshMe().catch(() => {}); }, 90000);
  }

  /* ---------- Studio ---------- */
  function initStudio() {
    Studio.init({
      api, toast,
      onTest(map) {
        if (!window.Game || Game.isRunning()) return;
        Studio.setTesting(true);
        Game.test(map, () => Studio.setTesting(false));
      },
      onExit() { document.body.classList.remove('inStudio'); if (!location.hash || location.hash === '#') location.hash = '#create'; route(); },
      onPublished() { toast('Place published! Find it in Games.'); }
    });
  }

  /* ---------- Старт ---------- */
  async function boot() {
    bindUI(); initStudio();
    try { cfg = await api('GET', '/api/config'); Tex.setEpicFace(cfg.epicFaceId); } catch (e) { cfg = { badges: {}, brickColors: [] }; toast('Cannot reach server'); }
    if (token) {
      try {
        const r = await api('GET', '/api/me');
        setMe(r.me); $('#siteHeader').classList.remove('hidden'); $('#view-auth').classList.add('hidden');
        if (r.dailyAwarded) toast('+10 Tix daily login bonus!');
        if (!location.hash || location.hash === '#') location.hash = '#home'; else route();
        return;
      } catch (e) { saveToken(null); }
    }
    showAuth();
  }

  /* ---------- Публичный интерфейс для игры ---------- */
  window.OB = {
    api, toast, addTix, refreshMe,
    token: () => token, me: () => me, rankImg, openReport,
    setInGame(v) {
      inGame = v;
      $('#siteHeader').classList.toggle('hidden', v || !me);
      $('#page').classList.toggle('hidden', v);
      document.body.classList.toggle('inGame', v);
      if (!v) route();
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();

/* =====================================================================
   ЧАСТЬ 2. ИГРОВОЙ ДВИЖОК (Three.js + Socket.io)
===================================================================== */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeColor = (c) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : '#ffffff');
  const V3 = THREE.Vector3;

  const PW = 0.9, PH = 5, STEP = 1.2, GRAV = 100, JUMP = 38, WALK = 16, CLIMB = 14;
  const CD = { swing: 350, lunge: 900, ball: 700, wall: 1200, cola: 3000, paint: 350, rocket: 3000 };
  const PROJ = {
    ball: { speed: 70, grav: 60, life: 8, r: 0.9 },
    paint: { speed: 130, grav: 0, life: 5, r: 0.5 },
    rocket: { speed: 85, grav: 0, life: 8, r: 0.8 }
  };
  const PAINT_COLORS = ['#00e5ff', '#ff3dcb', '#ffe600', '#3dff5a', '#ff7a00'];

  let running = false, socket = null, renderer = null, scene = null, camera = null, lights = null, raf = 0, lastT = 0;
  let G = null;
  const keys = {};

  const rect = (n) => document.getElementById(n);
  const angleLerp = (a, b, k) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * Math.min(1, k); };

  function freshState() {
    return {
      ready: false, id: null, maxHp: 100, hp: 100, dead: false, hold: 0, voidY: -50,
      pos: new V3(0, 5, 0), vel: new V3(), onGround: false, facing: 0, camYaw: 0, camPitch: 0.35, camDist: 14, fp: false,
      mouseDown: false, rmb: false, stepT: 0, sendT: 0, killSent: false, colaUntil: 0, padUntil: 0, padV: 0, wasPad: false,
      lastSwingAt: 0, cd: {}, selfChar: null, remotes: new Map(), projs: [], fx: [], walls: new Map(), dyn: [], built: null,
      gears: new Set([1, 2, 3, 4, 5, 6]), customTools: [], customSeq: 6, testMode: false, testExit: null,
      solids: [], trusses: [], kills: [], speeds: [], ball: null, chatTimer: null, toastTimer: null,
      walkOverride: null, jumpOverride: null, lua: null, fr: null, bodies: [], chips: []
    };
  }

  /* ---------- Рендерер ---------- */
  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas: rect('gameCanvas'), antialias: true });
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  function resize() {
    if (!renderer || !running) return;
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  }

  /* ---------- Коллизии ---------- */
  const ov = (b, x, y, z) => x + PW > b.min.x && x - PW < b.max.x && y + PH > b.min.y && y < b.max.y && z + PW > b.min.z && z - PW < b.max.z;
  function anyOverlap(x, y, z) {
    for (let i = 0; i < G.solids.length; i++) if (ov(G.solids[i], x, y, z)) return true;
    for (let i = 0; i < G.dyn.length; i++) if (ov(G.dyn[i].box, x, y, z)) return true;
    return false;
  }
  function sphereHit(p, r) {
    const c = new V3();
    for (let i = 0; i < G.solids.length; i++) { G.solids[i].clampPoint(p, c); if (c.distanceToSquared(p) < r * r) return true; }
    for (let i = 0; i < G.dyn.length; i++) { G.dyn[i].box.clampPoint(p, c); if (c.distanceToSquared(p) < r * r) return true; }
    return false;
  }
  function floorAt(x, z) {
    let best = -Infinity;
    for (let i = 0; i < G.solids.length; i++) { const b = G.solids[i]; if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && b.max.y > best) best = b.max.y; }
    return best;
  }

  function moveAxis(axis, d) {
    if (!d) return;
    const P = G.pos, V = G.vel;
    P[axis] += d;
    const lists = [G.solids, G.dyn];
    for (let li = 0; li < 2; li++) {
      const arr = lists[li];
      for (let i = 0; i < arr.length; i++) {
        const b = li ? arr[i].box : arr[i];
        if (!ov(b, P.x, P.y, P.z)) continue;
        if (axis === 'y') {
          if (d < 0) { P.y = b.max.y; V.y = 0; G.onGround = true; } else { P.y = b.min.y - PH - 0.001; V.y = 0; }
        } else {
          if (li && arr[i].body) { arr[i].body.vel[axis] += Math.sign(d) * 8; arr[i].body.asleep = false; }
          const rise = b.max.y - P.y;
          if (rise > 0.001 && rise <= STEP && V.y <= 0.01) {
            const oy = P.y; P.y = b.max.y + 0.002;
            if (!anyOverlap(P.x, P.y, P.z)) { G.onGround = true; continue; }
            P.y = oy;
          }
          P[axis] = d > 0 ? b.min[axis] - PW - 0.001 : b.max[axis] + PW + 0.001;
        }
      }
    }
  }

  /* ---------- Ввод ---------- */
  const chatInput = () => rect('chatInput');
  const typing = () => document.activeElement === chatInput();
  function equip(slot) {
    if (!G || G.dead) return;
    if (slot <= 6 && !G.gears.has(slot)) return;
    if (slot > 6 && !G.customTools.some((t) => t.slot === slot)) return;
    const prev = G.hold; G.hold = G.hold === slot ? 0 : slot;
    const ct = G.customTools.find((t) => t.slot === G.hold) || null;
    if (G.selfChar) G.selfChar.setHolding(G.hold, ct);
    document.querySelectorAll('#hotbar .slot').forEach((s) => s.classList.toggle('active', parseInt(s.dataset.slot, 10) === G.hold));
    if (G.lua) {
      const pt = G.customTools.find((t) => t.slot === prev);
      if (pt && prev !== G.hold) G.lua.rt.fire('tool', pt.id, 'Unequipped');
      if (ct) G.lua.rt.fire('tool', ct.id, 'Equipped');
    }
    Sfx.click();
  }
  function addToolSlot(t) {
    if (G.customTools.length >= 8 || G.customTools.some((x) => x.id === t.id)) return;
    t.slot = ++G.customSeq; G.customTools.push(t);
    const d = document.createElement('div'); d.className = 'slot custom'; d.dataset.slot = String(t.slot);
    const keyN = G.customTools.length <= 3 ? String(G.customTools.length + 6) : (G.customTools.length === 4 ? '0' : '');
    d.innerHTML = '<span class="slotNum">' + keyN + '</span><canvas class="slot-icon" width="48" height="48"></canvas><span class="slotName"></span>';
    d.querySelector('.slotName').textContent = t.name.slice(0, 14);
    const cv = d.querySelector('canvas'), cx = cv.getContext('2d'), col = 'rgb(' + t.color.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255)).join(',') + ')';
    cx.fillStyle = '#444'; cx.fillRect(21, 26, 6, 16); cx.fillStyle = col; cx.fillRect(18, 6, 12, 22); cx.strokeStyle = '#000'; cx.strokeRect(18.5, 6.5, 11, 21);
    d.addEventListener('mousedown', (e) => { e.stopPropagation(); if (running) equip(t.slot); });
    document.getElementById('hotbar').appendChild(d);
  }
  function removeToolSlot(id) {
    const i = G.customTools.findIndex((t) => t.id === id); if (i < 0) return;
    const t = G.customTools[i]; if (G.hold === t.slot) equip(t.slot);
    G.customTools.splice(i, 1); const el = document.querySelector('#hotbar .slot[data-slot="' + t.slot + '"]'); if (el) el.remove();
  }
  function applyGearSlots() { document.querySelectorAll('#hotbar .slot').forEach((s) => { const n = parseInt(s.dataset.slot, 10); if (n <= 6) s.style.display = G.gears.has(n) ? '' : 'none'; }); }
  function gtoast(msg) {
    const t = rect('toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(G && G.toastTimer); if (G) G.toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
  }
  function chatLine(name, rank, text) {
    const log = rect('chatLog'), d = document.createElement('div'); d.className = 'msgLine';
    d.innerHTML = OB.rankImg(rank) + '<b>[' + esc(name) + ']:</b> ' + esc(text);
    log.appendChild(d); while (log.children.length > 60) log.removeChild(log.firstChild);
    log.scrollTop = log.scrollHeight; chatActive();
  }
  function sysLine(text) {
    const log = rect('chatLog'), d = document.createElement('div'); d.className = 'sys'; d.textContent = text;
    log.appendChild(d); while (log.children.length > 60) log.removeChild(log.firstChild);
    log.scrollTop = log.scrollHeight; chatActive();
  }
  function chatActive() {
    const box = rect('chatBox'); box.classList.remove('idle');
    if (G) { clearTimeout(G.chatTimer); G.chatTimer = setTimeout(() => { if (!typing()) box.classList.add('idle'); }, 6000); }
  }
  function bindInput() {
    window.addEventListener('keydown', (e) => {
      if (!running || !G) return;
      if (typing()) {
        if (e.key === 'Enter') { const t = chatInput().value.trim(); if (t && socket) { socket.emit('chat', t.slice(0, 100)); if (G && G.lua) G.lua.rt.fire('chat', t.slice(0, 100)); } chatInput().value = ''; chatInput().blur(); chatActive(); }
        else if (e.key === 'Escape') { chatInput().value = ''; chatInput().blur(); }
        e.stopPropagation(); return;
      }
      const k = e.code;
      if (k === 'Slash' || k === 'Enter' || k === 'NumpadEnter') { e.preventDefault(); chatInput().focus(); rect('chatBox').classList.remove('idle'); if (document.pointerLockElement) document.exitPointerLock(); return; }
      const dm = /^(?:Digit|Numpad)([0-9])$/.exec(k);
      if (dm) {
        const n = parseInt(dm[1], 10);
        if (n >= 1 && n <= 6) equip(n);
        else { const ct = G && G.customTools[n === 0 ? 3 : n - 7]; if (ct) equip(ct.slot); }
        return;
      }
      if (k === 'Space' || k.startsWith('Arrow')) e.preventDefault();
      keys[k] = true;
    });
    window.addEventListener('keyup', (e) => { keys[e.code] = false; });
    window.addEventListener('blur', () => { Object.keys(keys).forEach((k) => { keys[k] = false; }); if (G) G.mouseDown = false; });
    window.addEventListener('resize', resize);

    const cv = rect('gameCanvas');
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('mousedown', (e) => {
      if (!running || !G) return;
      if (typing()) chatInput().blur();
      Sfx.resume();
      if (e.button === 2) { G.rmb = true; }
      else if (e.button === 0) {
        if (G.fp && !document.pointerLockElement) { try { cv.requestPointerLock(); } catch (er) { /* ignore */ } }
        G.mouseDown = true; useGear();
        if (G.lua) { G.lua.rt.fire('mouse', 'Button1Down'); tryClick(e); }
      }
    });
    window.addEventListener('mouseup', (e) => { if (!G) return; if (e.button === 2) G.rmb = false; if (e.button === 0) { G.mouseDown = false; if (G.lua && G.ready) G.lua.rt.fire('mouse', 'Button1Up'); } });
    window.addEventListener('mousemove', (e) => {
      if (!running || !G) return;
      if (G.rmb || document.pointerLockElement === cv) {
        G.camYaw -= (e.movementX || 0) * 0.005;
        G.camPitch = Math.max(-1.35, Math.min(1.45, G.camPitch + (e.movementY || 0) * 0.005));
      }
    });
    cv.addEventListener('wheel', (e) => {
      if (!running || !G) return; e.preventDefault();
      G.camDist = Math.max(0.5, Math.min(45, G.camDist * (e.deltaY > 0 ? 1.12 : 0.89)));
      if (G.camDist < 1.6) G.camDist = e.deltaY > 0 ? 3 : 0.5;
      setFp(G.camDist < 1.6);
    }, { passive: false });

    document.querySelectorAll('#hotbar .slot').forEach((s) => s.addEventListener('mousedown', (e) => { e.stopPropagation(); if (running) equip(parseInt(s.dataset.slot, 10)); }));
    rect('resetBtn').addEventListener('click', () => { if (running && socket && G && !G.dead) socket.emit('reset'); });
    rect('leaveBtn').addEventListener('click', () => Game.stop());
    rect('soundBtn').addEventListener('click', () => { const on = Sfx.toggle(); rect('soundBtn').textContent = 'Sound: ' + (on ? 'ON' : 'OFF'); });
    rect('soundBtn').textContent = 'Sound: ' + (Sfx.isEnabled() ? 'ON' : 'OFF');
    rect('lbBody').addEventListener('click', (e) => {
      const tr = e.target.closest('tr'); if (!tr || !G) return;
      showLbMenu(parseInt(tr.dataset.uid, 10), tr.dataset.name, e.clientX, e.clientY);
    });
    document.addEventListener('mousedown', (e) => { if (!e.target.closest('#lbMenu')) closeLbMenu(); });
    chatInput().addEventListener('focus', () => rect('chatBox').classList.remove('idle'));
    chatInput().addEventListener('blur', () => chatActive());
    document.addEventListener('pointerlockchange', () => { if (G && !document.pointerLockElement) G.mouseDown = false; });
  }
  function setFp(on) {
    if (!G || G.fp === on) return;
    G.fp = on; if (G.selfChar) G.selfChar.setFirstPerson(on);
    if (!on && document.pointerLockElement) document.exitPointerLock();
  }

  /* ---------- Снаряды / эффекты ---------- */
  function mkSphere(r, color, emissive) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), new THREE.MeshLambertMaterial({ color, emissive: emissive || 0x000000, flatShading: true }));
    m.castShadow = true; return m;
  }
  function mkRocket() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 2.6, 8), new THREE.MeshLambertMaterial({ color: 0x777777, flatShading: true })); body.rotation.x = Math.PI / 2;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 8), new THREE.MeshLambertMaterial({ color: 0xc4281c, flatShading: true })); nose.rotation.x = Math.PI / 2; nose.position.z = 1.7;
    const fire = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1, 6), new THREE.MeshBasicMaterial({ color: 0xffa040 })); fire.rotation.x = -Math.PI / 2; fire.position.z = -1.8;
    g.add(body, nose, fire); return g;
  }
  function vol(pos) { const d = pos.distanceTo(G.pos); return Math.max(0, Math.min(1, 1 - d / 90)); }
  function addFx(mesh, dur, kind, extra) { scene.add(mesh); G.fx.push(Object.assign({ mesh, dur, age: 0, kind }, extra || {})); }
  function boomFx(pos) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffa030, transparent: true, opacity: 0.9 }));
    m.position.copy(pos); addFx(m, 0.55, 'boom', { size: 12 });
    const m2 = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.9 }));
    m2.position.copy(pos); addFx(m2, 0.3, 'boom', { size: 7 });
  }
  function splatFx(pos, color) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.9 }));
    m.position.copy(pos); addFx(m, 0.4, 'boom', { size: 2.2 });
  }
  function spawnProjectile(d) {
    const cfg = PROJ[d.kind]; if (!cfg) return;
    let mesh, color = null;
    if (d.kind === 'ball') mesh = mkSphere(cfg.r, 0xb05ae0, 0x301048);
    else if (d.kind === 'paint') { color = PAINT_COLORS[Math.floor(Math.random() * PAINT_COLORS.length)]; mesh = mkSphere(cfg.r, new THREE.Color(color), new THREE.Color(color)); }
    else mesh = mkRocket();
    const pos = new V3(d.pos[0], d.pos[1], d.pos[2]), vel = new V3(d.vel[0], d.vel[1], d.vel[2]);
    mesh.position.copy(pos); scene.add(mesh);
    G.projs.push({ id: d.id, kind: d.kind, owner: d.owner, mine: d.owner === G.id, mesh, pos, vel, age: 0, cfg, color, hit: new Set(), done: false });
    const v = vol(pos);
    if (d.kind === 'rocket') Sfx.rocket(v); else Sfx.pop(v);
  }
  function removeProj(i) {
    const p = G.projs[i]; scene.remove(p.mesh);
    p.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    G.projs.splice(i, 1);
  }
  function explodeMine(p) {
    if (p.done) return; p.done = true;
    socket.emit('rocketBoom', { id: p.id, pos: [p.pos.x, p.pos.y, p.pos.z] });
  }
  function updateProjs(dt) {
    for (let i = G.projs.length - 1; i >= 0; i--) {
      const p = G.projs[i];
      p.age += dt;
      if (p.age > p.cfg.life) { if (p.kind === 'rocket' && p.mine) explodeMine(p); removeProj(i); continue; }
      p.vel.y -= p.cfg.grav * dt;
      const np = p.pos.clone().addScaledVector(p.vel, dt);
      if (sphereHit(np, p.cfg.r)) {
        if (p.kind === 'ball') {
          const tp = p.pos.clone();
          ['x', 'y', 'z'].forEach((ax) => { const old = tp[ax]; tp[ax] += p.vel[ax] * dt; if (sphereHit(tp, p.cfg.r)) { p.vel[ax] *= -0.82; tp[ax] = old; } });
          p.pos.copy(tp); if (p.vel.length() > 8) Sfx.boing(vol(p.pos) * 0.5);
          if (p.vel.length() < 4 && p.age > 2) p.age = p.cfg.life;
        } else if (p.kind === 'paint') { splatFx(p.pos, p.color); Sfx.splat(vol(p.pos)); removeProj(i); continue; }
        else { if (p.mine) explodeMine(p); removeProj(i); continue; }
      } else p.pos.copy(np);
      if (p.mine && !p.done) {
        for (const r of G.remotes.values()) {
          if (r.dead || p.hit.has(r.id)) continue;
          const c = new V3(r.pos.x, r.pos.y + 2.5, r.pos.z);
          if (c.distanceTo(p.pos) < (p.kind === 'rocket' ? 3.3 : 2.5)) {
            if (p.kind === 'rocket') { explodeMine(p); break; }
            p.hit.add(r.id); socket.emit('projHit', { id: p.id, target: r.id });
            if (p.kind === 'paint') { splatFx(p.pos, p.color); Sfx.splat(vol(p.pos)); p.remove = true; } else { p.vel.multiplyScalar(0.7); Sfx.hit(0.7); }
            break;
          }
        }
        if (p.done || p.remove) { removeProj(i); continue; }
      }
      p.mesh.position.copy(p.pos);
      if (p.kind === 'rocket') p.mesh.lookAt(p.pos.clone().add(p.vel));
    }
    for (let i = G.fx.length - 1; i >= 0; i--) {
      const f = G.fx[i]; f.age += dt; const k = f.age / f.dur;
      if (k >= 1) { scene.remove(f.mesh); f.mesh.geometry.dispose(); f.mesh.material.dispose(); G.fx.splice(i, 1); continue; }
      f.mesh.scale.setScalar(1 + (f.size - 1) * Math.sqrt(k)); f.mesh.material.opacity = 0.9 * (1 - k);
    }
  }

  /* ---------- Стены (Trowel) ---------- */
  function buildWall(d) {
    if (G.walls.has(d.id)) return;
    const g = new THREE.Group(), cols = [0xda8541, 0xc4281c];
    for (let x = -1; x <= 1; x++) for (let y = 0; y < 3; y++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.9, 1.4), new THREE.MeshLambertMaterial({ color: cols[(x + y + 2) % 2], flatShading: true }));
      m.position.set(x * 3, y * 2 - 2, 0); m.castShadow = true; m.receiveShadow = true; g.add(m);
    }
    g.position.set(d.pos[0], d.pos[1], d.pos[2]); g.rotation.y = d.rot; scene.add(g);
    const hx = d.rot ? 0.75 : 4.5, hz = d.rot ? 4.5 : 0.75;
    const box = new THREE.Box3(new V3(d.pos[0] - hx, d.pos[1] - 3, d.pos[2] - hz), new V3(d.pos[0] + hx, d.pos[1] + 3, d.pos[2] + hz));
    const w = { id: d.id, group: g, box }; G.walls.set(d.id, w); G.dyn.push(w);
    Sfx.build(vol(g.position));
  }
  function removeWall(id, broken) {
    const w = G.walls.get(id); if (!w) return;
    if (broken) w.group.children.forEach((m) => { const wp = new V3(); m.getWorldPosition(wp); shatterAt(wp, m.material.color.getHex(), 3, 1.0); });
    scene.remove(w.group); w.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    G.dyn = G.dyn.filter((x) => x !== w); G.walls.delete(id);
  }

  /* ---------- Игроки ---------- */
  function addRemote(p) {
    if (G.remotes.has(p.id)) return;
    const char = new BrickChar(p.avatar); char.setName(p.name, '#fff', p.rank);
    char.group.position.set(p.pos[0], p.pos[1], p.pos[2]); char.group.rotation.y = p.rot || 0; char.setHolding(p.hold || 0);
    scene.add(char.group);
    G.remotes.set(p.id, {
      id: p.id, uid: p.uid, name: p.name, rank: p.rank, char, pos: new V3(p.pos[0], p.pos[1], p.pos[2]),
      target: new V3(p.pos[0], p.pos[1], p.pos[2]), rot: p.rot || 0, trot: p.rot || 0, anim: p.anim || 'idle', hp: p.hp, dead: !!p.dead, hold: p.hold || 0, moveSpeed: 0
    });
    if (p.dead) char.group.visible = false;
    if (G.lua) G.lua.rt.fire('playerAdded', p.name);
  }
  function removeRemote(id) {
    const r = G.remotes.get(id); if (!r) return;
    if (G.lua) G.lua.rt.fire('playerRemoving', r.name);
    r.char.dispose(); G.remotes.delete(id);
  }
  function nameOf(id) {
    if (id === G.id) return OB.me().username;
    const r = G.remotes.get(id); return r ? r.name : 'Someone';
  }
  function updateRemotes(dt) {
    G.remotes.forEach((r) => {
      const before = r.pos.clone();
      r.pos.lerp(r.target, 1 - Math.exp(-12 * dt));
      r.char.group.position.copy(r.pos);
      r.rot = angleLerp(r.rot, r.trot, 1 - Math.exp(-14 * dt)); r.char.group.rotation.y = r.rot;
      const hs = Math.hypot(r.pos.x - before.x, r.pos.z - before.z) / Math.max(dt, 0.001);
      r.moveSpeed = hs;
      r.char.update(dt, { moving: r.anim === 'walk' || hs > 1.5, airborne: r.anim === 'jump', speed: 1 });
    });
  }

  /* ---------- Оружие ---------- */
  function forwardVec() { return new V3(Math.sin(G.facing), 0, Math.cos(G.facing)); }
  function faceAim() {
    const dir = new V3(); camera.getWorldDirection(dir);
    G.facing = Math.atan2(dir.x, dir.z);
  }
  function fireProjectile(kind) {
    const cfg = PROJ[kind], dir = new V3(); camera.getWorldDirection(dir);
    const aim = camera.position.clone().addScaledVector(dir, 160);
    const origin = new V3(G.pos.x, G.pos.y + 3.4, G.pos.z).addScaledVector(new V3(dir.x, 0, dir.z).normalize(), 2.2);
    const vel = aim.sub(origin).normalize().multiplyScalar(cfg.speed);
    if (kind === 'ball') vel.y += 9;
    G.facing = Math.atan2(vel.x, vel.z);
    socket.emit('fire', { kind, pos: [origin.x, origin.y, origin.z], vel: [vel.x, vel.y, vel.z] });
  }
  const clickRay = new THREE.Raycaster(), clickV = new THREE.Vector2();
  function tryClick(e) {
    const L = G.lua; if (!L || !L.clicks.size || !camera) return;
    const r = rect('gameCanvas').getBoundingClientRect();
    clickV.set(document.pointerLockElement ? 0 : ((e.clientX - r.left) / r.width) * 2 - 1, document.pointerLockElement ? 0 : -((e.clientY - r.top) / r.height) * 2 + 1);
    clickRay.setFromCamera(clickV, camera);
    let best = null, bd = 1e9;
    L.clicks.forEach((id) => {
      const en = L.reg.get(id); if (!en) return;
      const h = clickRay.intersectObject(en.obj, true)[0];
      if (h && h.distance < bd && h.point.distanceTo(new V3(G.pos.x, G.pos.y + 2, G.pos.z)) <= 34) { bd = h.distance; best = id; }
    });
    if (best != null) L.rt.fire('click', best);
  }
  function useGear() {
    if (!G || !G.ready || G.dead || !G.hold || typing()) return;
    if (G.hold <= 6 && !G.gears.has(G.hold)) return;
    if (G.hold > 6) {
      const ct = G.customTools.find((t) => t.slot === G.hold), n = performance.now();
      if (ct && G.lua && n >= (G.cd['t' + ct.id] || 0)) { G.cd['t' + ct.id] = n + 350; faceAim(); G.selfChar.swing(); Sfx.swoosh(); G.lua.rt.fire('tool', ct.id, 'Activated'); }
      return;
    }
    const now = performance.now(), ch = G.selfChar, cdOk = (k) => now >= (G.cd[k] || 0), setCd = (k, ms) => { G.cd[k] = now + ms; };
    switch (G.hold) {
      case 1:
        faceAim();
        if (now - G.lastSwingAt < 800 && now - G.lastSwingAt >= CD.swing && cdOk('lunge')) {
          setCd('lunge', CD.lunge); setCd('swing', CD.lunge); G.lastSwingAt = 0;
          ch.lunge(); Sfx.lunge(); socket.emit('attack', { type: 'lunge' });
          const f = forwardVec(); G.vel.x = f.x * 30; G.vel.z = f.z * 30; if (G.onGround) { G.vel.y = 16; G.onGround = false; } G.lungeUntil = now + 400;
        } else if (cdOk('swing')) {
          setCd('swing', CD.swing); G.lastSwingAt = now;
          ch.swing(); Sfx.swoosh(); socket.emit('attack', { type: 'swing' });
        }
        break;
      case 2: if (cdOk('ball')) { setCd('ball', CD.ball); fireProjectile('ball'); ch.throwBall(); } break;
      case 3:
        if (cdOk('wall')) {
          setCd('wall', CD.wall); faceAim();
          const f = forwardVec(), alongX = Math.abs(f.x) > Math.abs(f.z);
          socket.emit('buildWall', { pos: [G.pos.x + f.x * 7, G.pos.y + 3, G.pos.z + f.z * 7], rot: alongX ? Math.PI / 2 : 0 });
          ch.build();
        }
        break;
      case 4:
        if (cdOk('cola')) { setCd('cola', CD.cola); G.colaUntil = now + 8000; ch.drink(); Sfx.sip(); socket.emit('cola'); gtoast('Speed boost!'); }
        break;
      case 5: if (cdOk('paint')) { setCd('paint', CD.paint); fireProjectile('paint'); ch.shoot(); } break;
      case 6: if (cdOk('rocket')) { setCd('rocket', CD.rocket); fireProjectile('rocket'); ch.shoot(); } break;
      default: break;
    }
  }

  /* ---------- Большой красный мяч (Sword Arena, локальный) ---------- */
  function makeBall() {
    const m = new THREE.Mesh(new THREE.SphereGeometry(5, 18, 14), new THREE.MeshLambertMaterial({ color: 0xc4281c, flatShading: true }));
    m.castShadow = true;
    const band = new THREE.Mesh(new THREE.TorusGeometry(5.02, 0.35, 6, 24), new THREE.MeshLambertMaterial({ color: 0xf2f3f3 })); m.add(band);
    const start = new V3(-14, 6, -24); scene.add(m); m.position.copy(start);
    G.ball = { mesh: m, pos: start.clone(), vel: new V3(), r: 5, start, kickAt: 0 };
  }
  function updateBall(dt) {
    const b = G.ball; if (!b) return;
    b.vel.y -= GRAV * 0.7 * dt;
    b.pos.addScaledVector(b.vel, dt);
    const c = new V3(), n = new V3(), boxes = G.solids.concat(G.dyn.map((w) => w.box));
    for (let i = 0; i < boxes.length; i++) {
      boxes[i].clampPoint(b.pos, c); n.copy(b.pos).sub(c); const d = n.length();
      if (d < b.r) {
        if (d < 1e-4) n.set(0, 1, 0); else n.divideScalar(d);
        b.pos.addScaledVector(n, b.r - d + 0.001);
        const vn = b.vel.dot(n);
        if (vn < 0) b.vel.addScaledVector(n, -vn * 1.45);
        if (n.y > 0.5) { b.vel.x *= 1 - Math.min(1, 0.6 * dt); b.vel.z *= 1 - Math.min(1, 0.6 * dt); }
      }
    }
    const now = performance.now();
    const dx = b.pos.x - G.pos.x, dz = b.pos.z - G.pos.z, hd = Math.hypot(dx, dz);
    if (hd < b.r + PW + 0.4 && G.pos.y < b.pos.y + b.r && G.pos.y + PH > b.pos.y - b.r && now - b.kickAt > 250 && !G.dead) {
      b.kickAt = now; const sp = Math.max(24, Math.hypot(G.vel.x, G.vel.z) * 1.7);
      b.vel.x = (dx / (hd || 1)) * sp; b.vel.z = (dz / (hd || 1)) * sp; b.vel.y = 12; Sfx.boing(0.8);
    }
    if (b.pos.y < G.voidY - 10) { b.pos.copy(b.start); b.vel.set(0, 0, 0); }
    b.mesh.position.copy(b.pos); b.mesh.rotation.x += b.vel.z * dt / b.r; b.mesh.rotation.z -= b.vel.x * dt / b.r;
  }

  /* ---------- Игрок: физика ---------- */
  function stepPlayer(dt) {
    const P = G.pos, V = G.vel, now = performance.now();
    const key = (...ks) => ks.some((k) => keys[k]);
    let ix = (key('KeyD', 'ArrowRight') ? 1 : 0) - (key('KeyA', 'ArrowLeft') ? 1 : 0);
    let iz = (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0);
    if (G.dead || typing()) { ix = 0; iz = 0; }
    const sy = Math.sin(G.camYaw), cy = Math.cos(G.camYaw);
    let dx = -sy * iz + cy * ix, dz = -cy * iz - sy * ix; const len = Math.hypot(dx, dz);
    if (len > 0) { dx /= len; dz /= len; }
    let speed = G.walkOverride != null ? G.walkOverride : WALK;
    if (now < G.colaUntil) speed *= 1.25;
    if (now < G.padUntil) speed = Math.max(speed, G.padV);
    let climbing = false;
    if (!G.dead) for (let i = 0; i < G.trusses.length; i++) if (ov(G.trusses[i], P.x, P.y, P.z)) { climbing = true; break; }
    G.climbing = climbing;
    const jumpKey = !G.dead && !typing() && keys.Space;
    if (now > (G.lungeUntil || 0)) { V.x = dx * speed * (climbing ? 0.5 : 1); V.z = dz * speed * (climbing ? 0.5 : 1); }
    if (climbing) V.y = (jumpKey || iz > 0) ? CLIMB : (iz < 0 ? -CLIMB : 0);
    else {
      if (jumpKey && G.onGround) { V.y = G.jumpOverride != null ? G.jumpOverride : JUMP; G.onGround = false; Sfx.jump(); }
      V.y = Math.max(-160, V.y - GRAV * dt);
    }
    G.onGround = false;
    moveAxis('x', V.x * dt); moveAxis('z', V.z * dt); moveAxis('y', V.y * dt);
    if (climbing) G.onGround = false;

    if (!G.dead) {
      for (let i = 0; i < G.kills.length; i++) if (ov(G.kills[i], P.x, P.y, P.z)) {
        if (!G.killSent) { G.killSent = true; Sfx.lava(); socket.emit('reset'); } break;
      }
      let onPad = false;
      for (let i = 0; i < G.speeds.length; i++) if (ov(G.speeds[i].box, P.x, P.y, P.z)) { onPad = true; G.padUntil = now + 900; G.padV = G.speeds[i].v; }
      if (onPad && !G.wasPad) Sfx.pad(); G.wasPad = onPad;
    }
    // направление взгляда персонажа
    if (G.fp) faceAim(); else if (len > 0 && !G.dead) G.facing = angleLerp(G.facing, Math.atan2(dx, dz), 1 - Math.exp(-18 * dt));
    const ch = G.selfChar;
    ch.group.position.copy(P); ch.group.rotation.y = G.facing;
    const moving = len > 0 && !G.dead, airborne = !G.onGround && !climbing;
    ch.update(dt, { moving, airborne, speed: speed / WALK });
    if (moving && G.onGround) { G.stepT -= dt; if (G.stepT <= 0) { G.stepT = 0.34 * WALK / speed; Sfx.step(0.6); } }
    G.anim = airborne ? 'jump' : (moving ? 'walk' : 'idle');
  }

  function updateCamera() {
    const P = G.pos, target = new V3(P.x, P.y + 4.4, P.z);
    const cp = Math.cos(G.camPitch), off = new V3(Math.sin(G.camYaw) * cp, Math.sin(G.camPitch), Math.cos(G.camYaw) * cp);
    if (G.fp) {
      camera.position.set(P.x, P.y + 4.7, P.z).addScaledVector(off, -0.35);
      camera.lookAt(camera.position.clone().sub(off));
    } else {
      let d = G.camDist; const step = 0.6;
      for (let t = 1.2; t <= G.camDist; t += step) { if (sphereHit(target.clone().addScaledVector(off, t), 0.5)) { d = Math.max(1, t - step); break; } }
      camera.position.copy(target).addScaledVector(off, d); camera.lookAt(target);
    }
    lights.sun.position.set(P.x + 45, P.y + 85, P.z + 30); lights.sun.target.position.copy(P);
  }

  /* ---------- HUD ---------- */
  function setHp(hp) {
    const old = G.hp; G.hp = hp;
    if (G.lua && G.ready && hp !== old) { G.lua.rt.fire('hum', 'HealthChanged', hp); if (hp <= 0 && old > 0) G.lua.rt.fire('hum', 'Died', 0); } const f = rect('healthFill'), pct = Math.max(0, Math.min(100, hp / G.maxHp * 100));
    f.style.width = pct + '%'; f.style.background = pct > 50 ? '#3fc23f' : (pct > 25 ? '#e8c228' : '#d93b2b');
    rect('healthText').textContent = 'Health ' + Math.round(hp);
  }
  function renderBoard(list) {
    rect('lbBody').innerHTML = list.map((p) =>
      '<tr data-uid="' + p.uid + '" data-name="' + esc(p.name) + '"><td class="nameCol">' + OB.rankImg(p.rank) + esc(p.name) + '</td><td>' + p.tix + '</td><td>' + p.kos + '</td><td>' + p.wos + '</td></tr>').join('');
  }
  function die(char, isSelf) {
    Debris.explode(scene, char);
    char.group.visible = false; char.clearBubble();
    if (isSelf) Sfx.oof(); else Sfx.oof(vol(char.group.position));
  }

  /* ---------- Сетевые события ---------- */
  function bindSocket() {
    const s = socket;
    s.on('init', (d) => {
      G.id = d.id; G.maxHp = d.maxHp;
      scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.2, 1500);
      const arena = d.place.builtinMap === 'sword-arena';
      const map = arena ? MapKit.arenaMap() : (d.place.map || { sky: 'day', parts: [] });
      lights = MapKit.addLights(scene, map.sky || 'day');
      G.built = MapKit.build(scene, map);
      G.gears = new Set(Array.isArray(map.gears) ? map.gears.map(Number) : [1, 2, 3, 4, 5, 6]); applyGearSlots();
      G.solids = G.built.solids; G.trusses = G.built.trusses; G.kills = G.built.kills; G.speeds = G.built.speeds;
      G.voidY = d.place.voidY;
      G.built.objects.forEach((o) => o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }));
      Debris.floorFn = floorAt;
      if (arena) makeBall();
      G.fr = { friends: new Set(), out: new Set(), inc: new Set() }; loadFr();
      initPhysParts();
      startScripts();
      G.selfChar = new BrickChar(d.self.avatar);
      scene.add(G.selfChar.group);
      G.pos.set(d.self.pos[0], d.self.pos[1], d.self.pos[2]);
      G.selfChar.group.position.copy(G.pos);
      d.players.forEach(addRemote); d.walls.forEach(buildWall);
      setHp(d.self.hp); rect('hudTix').textContent = OB.me().tix;
      rect('placeTitle').textContent = d.place.name;
      rect('chatLog').innerHTML = ''; sysLine('Welcome to ' + d.place.name + '! Press / to chat. Keys 1-6 equip gear.');
      G.hold = 0; document.querySelectorAll('#hotbar .slot').forEach((x) => x.classList.remove('active'));
      G.ready = true; resize(); lastT = performance.now(); raf = requestAnimationFrame(loop);
    });
    s.on('playerJoined', (p) => { if (!G.ready) return; addRemote(p); sysLine(p.name + ' joined the game.'); });
    s.on('playerLeft', (d) => { if (!G.ready) return; const r = G.remotes.get(d.id); if (r) sysLine(r.name + ' left the game.'); removeRemote(d.id); });
    s.on('state', (d) => {
      if (!G.ready) return; const r = G.remotes.get(d.id); if (!r) return;
      r.target.set(d.pos[0], d.pos[1], d.pos[2]); r.trot = d.rot; r.anim = d.anim;
      if (d.hold !== r.hold) { r.hold = d.hold; r.char.setHolding(d.hold); }
    });
    s.on('attack', (d) => {
      if (!G.ready || d.id === G.id) return; const r = G.remotes.get(d.id); if (!r) return;
      if (d.type === 'lunge') r.char.lunge(); else r.char.swing();
      (d.type === 'lunge' ? Sfx.lunge : Sfx.swoosh)(vol(r.pos));
    });
    s.on('projectile', (d) => { if (G.ready) spawnProjectile(d); });
    s.on('explosion', (d) => {
      if (!G.ready) return;
      const i = G.projs.findIndex((p) => p.id === d.id && p.kind === 'rocket'); if (i >= 0) removeProj(i);
      const pos = new V3(d.pos[0], d.pos[1], d.pos[2]); boomFx(pos); Sfx.boom(Math.max(0.25, vol(pos))); blast(pos);
      const c = new V3(G.pos.x, G.pos.y + 2.5, G.pos.z), dist = c.distanceTo(pos);
      if (dist < 12 && !G.dead) { const dir = c.sub(pos).normalize(); G.vel.addScaledVector(dir, 38 * (1 - dist / 12)); G.onGround = false; G.lungeUntil = performance.now() + 250; }
    });
    s.on('wallBuilt', (d) => { if (G.ready) buildWall(d); });
    s.on('wallRemoved', (d) => { if (G.ready) removeWall(d.id, !!d.broken); });
    s.on('cola', (d) => { if (!G.ready || d.id === G.id) return; const r = G.remotes.get(d.id); if (r) { r.char.drink(); Sfx.sip(vol(r.pos)); } });
    s.on('chat', (d) => {
      if (!G.ready) return;
      chatLine(d.name, d.rank, d.text);
      const ch = d.id === G.id ? G.selfChar : (G.remotes.get(d.id) || {}).char; if (ch) ch.showBubble(d.text, 6);
    });
    s.on('hpUpdate', (d) => {
      if (!G.ready) return;
      if (d.id === G.id) { if (d.hp < G.hp && d.hp > 0) Sfx.hit(0.8); setHp(d.hp); }
      else { const r = G.remotes.get(d.id); if (r) { if (d.hp < r.hp && d.hitBy === G.id) Sfx.hit(0.8); r.hp = d.hp; } }
    });
    s.on('playerDied', (d) => {
      if (!G.ready) return;
      const killer = d.killerId ? nameOf(d.killerId) : null;
      if (d.id === G.id) {
        G.dead = true; G.vel.set(0, 0, 0); G.mouseDown = false; die(G.selfChar, true); setHp(0);
        G.hold = 0; G.selfChar.setHolding(0); document.querySelectorAll('#hotbar .slot').forEach((x) => x.classList.remove('active'));
        rect('respawnMsg').classList.remove('hidden');
        sysLine(killer ? 'You were knocked out by ' + killer + '.' : 'You fell and were knocked out.');
      } else {
        const r = G.remotes.get(d.id); if (!r) return;
        r.dead = true; r.hp = 0; die(r.char, false);
        sysLine(killer ? r.name + ' was knocked out by ' + killer + '.' : r.name + ' was knocked out.');
      }
    });
    s.on('respawn', (d) => {
      if (!G.ready) return;
      if (d.id === G.id) {
        G.dead = false; G.killSent = false; G.pos.set(d.pos[0], d.pos[1], d.pos[2]); G.vel.set(0, 0, 0); G.padUntil = 0; G.colaUntil = 0;
        G.selfChar.group.visible = true; G.selfChar.setFirstPerson(G.fp); G.selfChar.group.position.copy(G.pos); setHp(d.hp);
        rect('respawnMsg').classList.add('hidden');
      } else {
        const r = G.remotes.get(d.id); if (!r) return;
        r.dead = false; r.hp = d.hp; r.pos.set(d.pos[0], d.pos[1], d.pos[2]); r.target.copy(r.pos); r.char.group.visible = true; r.char.setHolding(0); r.hold = 0;
      }
    });
    s.on('tixAward', (d) => {
      OB.addTix(d.amount); Sfx.ding();
      if (G.ready) gtoast((d.amount >= 0 ? '+' : '') + d.amount + ' Tix' + (d.reason === 'KO' ? ' (knockout!)' : ''));
    });
    s.on('badge', (d) => { Sfx.fanfare(); if (G.ready) gtoast('Badge earned: ' + d.name + '!'); OB.refreshMe().catch(() => {}); });
    s.on('leaderboard', (list) => { if (G.ready) renderBoard(list); });
    s.on('friendRequest', (d) => { if (G.ready) showFriendPop(d.from); });
    s.on('friendUpdate', (d) => { if (G.ready) { gtoast('You and ' + d.with + ' are now friends!'); loadFr(); } });
    s.on('kicked', (d) => { OB.toast((d && d.reason) || 'You were disconnected.'); Game.stop(true); });
  }

  /* ---------- Физика и разрушение ----------
     Части с выключенным Anchored в Studio становятся физическими: падают, толкаются, взрываются от ракет и
     разлетаются на осколки. Это локальная симуляция у каждого игрока. Стены Trowel ломаются ракетами для всех. */
  const BODY_SHAPES = ['part', 'sphere', 'wedge'];
  function syncBodyBox(b) { b.box.min.set(b.pos.x - b.h[0], b.pos.y - b.h[1], b.pos.z - b.h[2]); b.box.max.set(b.pos.x + b.h[0], b.pos.y + b.h[1], b.pos.z + b.h[2]); }
  function physify(o, p) {
    o.userData.col.solids.forEach((bx) => { const i = G.solids.indexOf(bx); if (i >= 0) G.solids.splice(i, 1); });
    const body = { obj: o, part: p, h: p.s.map((v) => v / 2), pos: new V3(o.position.x, o.position.y, o.position.z), vel: new V3(), box: new THREE.Box3(), slept: 0, asleep: false, ground: false };
    body.item = { box: body.box, body }; syncBodyBox(body); G.dyn.push(body.item); G.bodies.push(body); return body;
  }
  function initPhysParts() {
    G.built.objects.forEach((o) => {
      const p = o.userData.part; if (!p || p.a !== false || !BODY_SHAPES.includes(p.t)) return;
      physify(o, p);
    });
  }
  function bodyHit(b) {
    const P = b.pos, h = b.h, o = (x) => P.x + h[0] > x.min.x && P.x - h[0] < x.max.x && P.y + h[1] > x.min.y && P.y - h[1] < x.max.y && P.z + h[2] > x.min.z && P.z - h[2] < x.max.z;
    for (let i = 0; i < G.solids.length; i++) if (o(G.solids[i])) return G.solids[i];
    for (let i = 0; i < G.dyn.length; i++) if (G.dyn[i].body !== b && o(G.dyn[i].box)) return G.dyn[i].box;
    return null;
  }
  function stepBodies(dt) {
    for (let bi = G.bodies.length - 1; bi >= 0; bi--) {
      const b = G.bodies[bi]; if (b.asleep) continue;
      b.vel.y = Math.max(-120, b.vel.y - 90 * dt); b.ground = false;
      ['x', 'z', 'y'].forEach((ax, k) => {
        const d = b.vel[ax] * dt; if (!d) return;
        b.pos[ax] += d; const hi = ax === 'x' ? 0 : ax === 'y' ? 1 : 2; let hit, g = 0;
        while ((hit = bodyHit(b)) && g++ < 4) {
          if (ax === 'y' && d < 0) b.ground = true;
          b.pos[ax] = d > 0 ? hit.min[ax] - b.h[hi] - 0.001 : hit.max[ax] + b.h[hi] + 0.001;
          b.vel[ax] = ax === 'y' && Math.abs(b.vel.y) > 12 ? -b.vel.y * 0.25 : 0;
        }
      });
      if (b.ground) { const f = Math.pow(0.03, dt); b.vel.x *= f; b.vel.z *= f; }
      if (b.ground && b.vel.lengthSq() < 0.5) { b.slept += dt; if (b.slept > 0.6) { b.asleep = true; b.vel.set(0, 0, 0); } } else b.slept = 0;
      if (b.pos.y < G.voidY) { removeBody(b); continue; }
      b.obj.position.copy(b.pos); syncBodyBox(b);
    }
  }
  function removeBody(b) {
    G.bodies.splice(G.bodies.indexOf(b), 1); G.dyn = G.dyn.filter((x) => x !== b.item);
    G.built.group.remove(b.obj); MapKit.disposeObject(b.obj);
  }
  function shatterAt(pos, colorHex, count, size) {
    for (let i = 0; i < count; i++) {
      const sz = size * (0.35 + Math.random() * 0.45);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sz, sz, sz), new THREE.MeshLambertMaterial({ color: colorHex, flatShading: true, transparent: true }));
      mesh.position.copy(pos).add(new V3((Math.random() - 0.5) * size, (Math.random() - 0.5) * size, (Math.random() - 0.5) * size));
      scene.add(mesh);
      G.chips.push({ mesh, vel: new V3((Math.random() - 0.5) * 36, 10 + Math.random() * 26, (Math.random() - 0.5) * 36), spin: new V3(Math.random() * 8, Math.random() * 8, Math.random() * 8), life: 2.5 + Math.random() * 1.5, age: 0 });
    }
  }
  function updateChips(dt) {
    for (let i = G.chips.length - 1; i >= 0; i--) {
      const c = G.chips[i]; c.age += dt;
      c.vel.y -= 90 * dt; c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.spin.x * dt; c.mesh.rotation.z += c.spin.z * dt;
      const fl = floorAt(c.mesh.position.x, c.mesh.position.z);
      if (c.mesh.position.y < fl + 0.3 && c.vel.y < 0) { c.mesh.position.y = fl + 0.3; c.vel.y *= -0.35; c.vel.x *= 0.6; c.vel.z *= 0.6; }
      if (c.age > c.life - 0.8) c.mesh.material.opacity = Math.max(0, (c.life - c.age) / 0.8);
      if (c.age >= c.life) { scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); G.chips.splice(i, 1); }
    }
  }
  function blast(pos) {
    G.bodies.slice().forEach((b) => {
      const d = b.pos.distanceTo(pos); if (d > 18) return;
      if (d < 8) {
        const col = parseInt(b.part.c.slice(1), 16);
        shatterAt(b.pos, col, Math.min(14, 5 + Math.round(b.h[0] * b.h[1] * b.h[2] / 3)), Math.max(0.8, Math.min(2.2, (b.h[0] + b.h[1] + b.h[2]) * 0.5)));
        removeBody(b); return;
      }
      const k = 1 - d / 18, dir = b.pos.clone().sub(pos).normalize();
      b.vel.addScaledVector(dir, 70 * k); b.vel.y += 28 * k; b.asleep = false;
    });
  }

  /* ---------- Друзья в игре ---------- */
  function friendState(uid) {
    if (G.fr.friends.has(uid)) return 'friends'; if (G.fr.out.has(uid)) return 'sent'; if (G.fr.inc.has(uid)) return 'received'; return 'none';
  }
  async function loadFr() {
    try {
      const r = await OB.api('GET', '/api/friends'); if (!G) return;
      G.fr = { friends: new Set(r.friends.map((u) => u.id)), out: new Set(r.outgoing.map((u) => u.id)), inc: new Set(r.incoming.map((u) => u.id)) };
    } catch (e) { /* ignore */ }
  }
  function closeLbMenu() { const m = document.getElementById('lbMenu'); if (m) m.remove(); }
  function showLbMenu(uid, name, x, y) {
    closeLbMenu(); const me = OB.me(); if (!me || !G || uid === me.id) return;
    const m = document.createElement('div'); m.id = 'lbMenu';
    m.style.left = Math.max(4, Math.min(x, window.innerWidth - 170)) + 'px'; m.style.top = Math.max(4, Math.min(y, window.innerHeight - 110)) + 'px';
    const head = document.createElement('div'); head.textContent = name; head.style.fontWeight = 'bold'; m.appendChild(head);
    const st = friendState(uid);
    const add = (label, fn, disabled) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.disabled = !!disabled; if (disabled) b.style.opacity = 0.6; b.addEventListener('click', () => { closeLbMenu(); if (fn) fn(); }); m.appendChild(b); };
    const act = async (path, body, okMsg) => { try { await OB.api('POST', '/api/friends/' + path, body); gtoast(okMsg); loadFr(); } catch (e) { gtoast(e.message); } };
    if (st === 'none') add('Send friend request', () => act('request', { target: uid }, 'Friend request sent to ' + name));
    else if (st === 'received') add('Accept friend request', () => act('accept', { id: uid }, 'You and ' + name + ' are now friends!'));
    else if (st === 'sent') add('Request sent', null, true); else add('Already friends', null, true);
    add('View profile', () => window.open('/#profile/' + uid, '_blank'));
    add('Report player', () => { if (document.pointerLockElement) document.exitPointerLock(); OB.openReport('user', uid, name); });
    rect('gameUI').appendChild(m);
  }
  function showFriendPop(from) {
    let box = document.getElementById('friendPop');
    if (!box) { box = document.createElement('div'); box.id = 'friendPop'; rect('gameUI').appendChild(box); }
    const it = document.createElement('div'); it.className = 'fpItem';
    const t = document.createElement('span'); t.textContent = from.username + ' sent you a friend request!'; it.appendChild(t);
    const done = () => it.remove();
    const mk = (label, cls, path, msg) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (cls) b.className = cls;
      b.addEventListener('click', async () => { try { await OB.api('POST', '/api/friends/' + path, { id: from.id }); if (msg) gtoast(msg); loadFr(); } catch (e) { gtoast(e.message); } done(); });
      it.appendChild(b);
    };
    mk('Accept', '', 'accept', 'You and ' + from.username + ' are now friends!'); mk('Decline', 'no', 'decline', '');
    box.appendChild(it); Sfx.ding(); setTimeout(done, 25000);
    if (G) G.fr.inc.add(from.id);
  }

  /* ---------- Lua-скрипты плейса ---------- */
  const toRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const toHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(1, v || 0)) * 255).toString(16).padStart(2, '0')).join('');
  const BOXKEYS = ['solids', 'trusses', 'kills', 'speeds'];
  const boxesOf = (col, k) => (k === 'speeds' ? col.speeds.map((s) => s.box) : col[k]);
  function startScripts() {
    const objs = G.built.objects, scripts = objs.filter((o) => o.userData.part && ((o.userData.part.t === 'script') || (typeof o.userData.part.src === 'string' && o.userData.part.src.trim())));
    objs.forEach((o) => { if (o.userData.part && o.userData.part.t === 'script') o.visible = false; });
    if (!scripts.length) return;
    if (!window.LuaRT || !LuaRT.available()) { sysLine('This place has scripts, but the Lua engine failed to load.'); return; }
    const L = G.lua = { reg: new Map(), byName: new Map(), seq: 0, touch: new Map(), clicks: new Set(), byObj: new Map(), runtimeCount: 0, rt: null, printBudget: 30, printT: 0 };
    const register = (o, part, runtime) => {
      const col = o.userData.col, e = { id: ++L.seq, obj: o, part, col, name: part.n, off: new V3(), canCollide: true, color: null, tr: 0, mats: false, runtime, base: {} };
      BOXKEYS.forEach((k) => { e.base[k] = boxesOf(col, k).map((b) => b.clone()); });
      L.reg.set(e.id, e); if (!L.byName.has(e.name)) L.byName.set(e.name, e.id); return e;
    };
    objs.forEach((o) => { if (o.userData.part && o.userData.part.t !== 'script') L.byObj.set(o, register(o, o.userData.part, false).id); });
    const sync = (e) => {
      BOXKEYS.forEach((k) => boxesOf(e.col, k).forEach((b, i) => { if (k === 'solids' && !e.canCollide) b.makeEmpty(); else b.copy(e.base[k][i]).translate(e.off); }));
    };
    const paint = (e) => {
      if (!e.mats) { e.obj.traverse((m) => { if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone(); }); e.mats = true; }
      e.obj.traverse((m) => {
        if (!m.isMesh) return;
        (Array.isArray(m.material) ? m.material : [m.material]).forEach((mt) => { if (e.color && mt.color) mt.color.set(e.color); mt.transparent = e.tr > 0 || mt.transparent; mt.opacity = 1 - e.tr; mt.needsUpdate = true; });
      });
      e.obj.visible = e.tr < 1;
    };
    const rebuildEnt = (e) => {
      BOXKEYS.forEach((k) => { const arr = G[k]; boxesOf(e.col, k).forEach((b) => { const i = arr.findIndex((x) => (k === 'speeds' ? x.box : x) === b); if (i >= 0) arr.splice(i, 1); }); });
      const part = e.part; part.p = e.obj.position.toArray(); e.off.set(0, 0, 0);
      G.built.group.remove(e.obj); MapKit.disposeObject(e.obj);
      const obj = MapKit.buildObject(part); G.built.group.add(obj);
      obj.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
      const c = MapKit.colliders(obj, part); obj.userData.part = part; obj.userData.col = c;
      G.solids.push(...c.solids); G.trusses.push(...c.trusses); G.kills.push(...c.kills); G.speeds.push(...c.speeds);
      e.obj = obj; e.col = c; e.mats = false; BOXKEYS.forEach((k) => { e.base[k] = boxesOf(c, k).map((b) => b.clone()); });
      if (e.color || e.tr) paint(e); sync(e);
    };
    const host = {
      print(msg, kind) {
        const t = performance.now(); if (t - L.printT > 1000) { L.printT = t; L.printBudget = 30; }
        if (L.printBudget-- <= 0) return;
        sysLine((kind === 'error' ? '[Script error] ' : kind === 'warn' ? '[Script warning] ' : '[Script] ') + String(msg).slice(0, 200));
      },
      findPart(name) { const id = L.byName.get(name); return id && L.reg.has(id) ? id : null; },
      listParts() { return Array.from(L.reg.keys()); },
      getProp(id, prop) {
        const e = L.reg.get(id); if (!e) return [null];
        switch (prop) {
          case 'Name': return [e.name];
          case 'Position': return e.obj.position.toArray();
          case 'Size': return e.part.s.slice();
          case 'Color': return toRgb(e.color || e.part.c);
          case 'Transparency': return [e.tr];
          case 'CanCollide': return [e.canCollide];
          case 'Anchored': return [e.part.a !== false];
          case 'Material': return [e.part.m];
          default: return [true];
        }
      },
      setProp(id, prop, v) {
        const e = L.reg.get(id); if (!e) return;
        if (prop === 'Position') { if (![v[0], v[1], v[2]].every(Number.isFinite)) return; e.obj.position.set(v[0], v[1], v[2]); e.off.set(v[0] - e.part.p[0], v[1] - e.part.p[1], v[2] - e.part.p[2]); if (e.body) { e.body.pos.set(v[0], v[1], v[2]); e.body.vel.set(0, 0, 0); e.body.asleep = false; e.body.slept = 0; } else sync(e); }
        else if (prop === 'Color') { e.color = toHex(v[0], v[1], v[2]); paint(e); }
        else if (prop === 'Transparency') { e.tr = Math.max(0, Math.min(1, Number(v[0]) || 0)); paint(e); }
        else if (prop === 'CanCollide') { e.canCollide = !!v[0]; sync(e); }
        else if (prop === 'Name') { e.name = String(v[0]).slice(0, 40); L.byName.set(e.name, id); }
        else if (prop === 'Size') { if (![v[0], v[1], v[2]].every(Number.isFinite)) return; e.part.s = v.map((x) => Math.max(0.2, Math.min(500, x))); rebuildEnt(e); }
        else if (prop === 'Material') { if (['plastic', 'smooth', 'wood', 'slate', 'ice', 'neon'].includes(String(v[0]))) { e.part.m = String(v[0]); rebuildEnt(e); } }
        else if (prop === 'Anchored') { if (v[0] === false && !e.body && BODY_SHAPES.includes(e.part.t)) { e.part.a = false; e.body = physify(e.obj, e.part); } }
      },
      clonePart(id) {
        const e = L.reg.get(id); if (!e) return null;
        if (L.runtimeCount >= 200) throw new Error('Too many parts created by scripts (limit 200)');
        const part = JSON.parse(JSON.stringify(e.part)); delete part.src; part.p = e.obj.position.toArray(); part.a = true;
        const obj = MapKit.buildObject(part); G.built.group.add(obj);
        obj.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        const c = MapKit.colliders(obj, part); obj.userData.part = part; obj.userData.col = c;
        G.solids.push(...c.solids); G.trusses.push(...c.trusses); G.kills.push(...c.kills); G.speeds.push(...c.speeds); L.runtimeCount++;
        const ne = register(obj, part, true); ne.name = e.name; ne.color = e.color; ne.tr = e.tr; ne.canCollide = e.canCollide; if (ne.color || ne.tr) paint(ne); sync(ne); return ne.id;
      },
      watchClick(id) { if (L.reg.has(id)) L.clicks.add(id); },
      toolAdd(t) { if (!G.lua) return; addToolSlot({ id: t.id, name: t.name || 'Tool', model: t.model, size: t.size, color: t.color }); },
      toolRemove(id) { removeToolSlot(id); },
      newPart(o) {
        if (L.runtimeCount >= 200) throw new Error('Too many parts created by scripts (limit 200)');
        const s = o.s.map((x) => Math.max(0.2, Math.min(500, Number(x) || 1))), p = o.p.map((x) => Number(x) || 0);
        const part = { t: 'part', n: String(o.name || 'Part').slice(0, 40), p, s, r: [0, 0, 0], c: toHex(o.c[0], o.c[1], o.c[2]), m: 'plastic', a: true };
        const obj = MapKit.buildObject(part); G.built.group.add(obj);
        obj.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        const c = MapKit.colliders(obj, part); obj.userData.part = part; obj.userData.col = c;
        G.solids.push(...c.solids); L.runtimeCount++;
        const e = register(obj, part, true); e.color = part.c; return e.id;
      },
      destroyPart(id) {
        const e = L.reg.get(id); if (!e) return;
        BOXKEYS.forEach((k) => { const arr = G[k]; boxesOf(e.col, k).forEach((b) => { const i = arr.findIndex((x) => (k === 'speeds' ? x.box : x) === b); if (i >= 0) arr.splice(i, 1); }); });
        G.built.group.remove(e.obj); MapKit.disposeObject(e.obj);
        if (e.mats) e.obj.traverse((m) => { if (m.isMesh) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose()); });
        L.reg.delete(id); L.touch.delete(id); if (L.byName.get(e.name) === id) L.byName.delete(e.name); if (e.runtime) L.runtimeCount--;
      },
      watchTouch(id) { if (L.reg.has(id) && !L.touch.has(id)) L.touch.set(id, { inside: false, last: 0 }); },
      playerGet(prop) {
        switch (prop) {
          case 'Health': return [G.hp]; case 'MaxHealth': return [G.maxHp];
          case 'WalkSpeed': return [G.walkOverride != null ? G.walkOverride : WALK]; case 'JumpPower': return [G.jumpOverride != null ? G.jumpOverride : JUMP];
          case 'Position': return [G.pos.x, G.pos.y, G.pos.z]; default: return [0];
        }
      },
      playerSet(prop, v) {
        if (prop === 'Health') { if (Number(v[0]) <= 0 && !G.dead && socket) socket.emit('reset'); }
        else if (prop === 'WalkSpeed') G.walkOverride = Math.max(0, Math.min(60, Number(v[0]) || 0));
        else if (prop === 'JumpPower') G.jumpOverride = Math.max(0, Math.min(120, Number(v[0]) || 0));
        else if (prop === 'Position' && [v[0], v[1], v[2]].every(Number.isFinite)) { G.pos.set(v[0], v[1], v[2]); G.vel.set(0, 0, 0); }
      },
      playerNames() { return [OB.me().username].concat(Array.from(G.remotes.values()).map((r) => r.name)); },
      message(t) { gtoast(t.slice(0, 120)); },
      who() { const m = OB.me(); return { name: m.username, uid: m.id }; }
    };
    L.rt = LuaRT.create(host);
    L.checkTouch = () => {
      const now = performance.now();
      L.touch.forEach((st, id) => {
        const e = L.reg.get(id); if (!e || G.dead) return;
        const b = e.base.solids[0] || e.base.kills[0] || e.base.trusses[0]; if (!b) return;
        const tb = b.clone().translate(e.off).expandByScalar(0.3), inside = ov(tb, G.pos.x, G.pos.y - 0.3, G.pos.z);
        if (inside && !st.inside && now - st.last > 300) { st.last = now; L.rt.fire('touched', id); }
        if (!inside && st.inside) L.rt.fire('touchEnded', id);
        st.inside = inside;
      });
    };
    scripts.forEach((o) => L.rt.run(o.userData.part.n || 'Script', o.userData.part.src || '', o.userData.part.t === 'script' ? null : (L.byObj.get(o) || null)));
    L.rt.fire('playerAdded', OB.me().username);
  }

  /* ---------- Главный цикл ---------- */
  function loop(t) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016); lastT = t;
    if (G.mouseDown && (G.hold === 1 || G.hold === 5)) useGear();
    stepPlayer(dt);
    if (G.lua) { G.lua.rt.step(dt); G.lua.checkTouch(); }
    stepBodies(dt); updateChips(dt);
    updateRemotes(dt); updateProjs(dt); updateBall(dt); Debris.update(dt);
    updateCamera();
    G.sendT -= dt;
    if (G.sendT <= 0 && !G.dead) {
      G.sendT = 0.05;
      socket.emit('state', { pos: [G.pos.x, G.pos.y, G.pos.z], rot: G.facing, anim: G.anim, hold: G.hold > 6 ? 0 : G.hold });
    }
    renderer.render(scene, camera);
  }

  /* ---------- Старт / стоп ---------- */
  function cleanup() {
    cancelAnimationFrame(raf);
    if (G) {
      G.projs.slice().forEach((_, i, a) => removeProj(a.length - 1 - i));
      G.fx.forEach((f) => { scene && scene.remove(f.mesh); });
      Array.from(G.walls.keys()).forEach((id) => removeWall(id, false));
      G.chips.forEach((c) => { scene && scene.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); });
      G.remotes.forEach((r) => r.char.dispose());
      if (G.selfChar) G.selfChar.dispose();
      if (G.built) MapKit.destroyBuilt(G.built);
      if (G.ball) { G.ball.mesh.geometry.dispose(); G.ball.mesh.material.dispose(); }
      if (G.lua) { G.lua.rt.close(); G.lua.reg.forEach((e) => { if (e.mats) e.obj.traverse((m) => { if (m.isMesh) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose()); }); }); }
      clearTimeout(G.chatTimer); clearTimeout(G.toastTimer);
      closeLbMenu(); const fp = document.getElementById('friendPop'); if (fp) fp.remove();
    }
    document.querySelectorAll('#hotbar .slot.custom').forEach((x) => x.remove()); document.querySelectorAll('#hotbar .slot').forEach((x) => { x.style.display = ''; x.classList.remove('active'); });
    const lb = document.getElementById('leaveBtn'); if (lb) lb.textContent = 'Leave Game';
    Debris.clear(); scene = null; camera = null; lights = null;
    Object.keys(keys).forEach((k) => { keys[k] = false; });
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /* ---------- Test Play из Studio: локальная «псевдо-сервер» симуляция, без публикации ---------- */
  function makeTestSocket(map) {
    const H = {}, T = (fn, ms) => setTimeout(() => { if (running && G && G.testMode) fn(); }, ms);
    let pseq = 1, wseq = 1, spawn = [0, 10, 0];
    const sp = (map.parts || []).filter((p) => p.t === 'spawn');
    if (sp.length) { const q = sp[0]; spawn = [q.p[0], q.p[1] + q.s[1] / 2 + 3, q.p[2]]; }
    let minY = 0; (map.parts || []).forEach((p) => { if (p.t !== 'script') minY = Math.min(minY, p.p[1] - p.s[1] / 2); });
    const sock = {
      connected: true, spawn, voidY: Math.max(-2500, minY - 60), H,
      on(ev, fn) { H[ev] = fn; }, disconnect() {},
      emit(ev, d, cb) {
        const me = OB.me();
        if (ev === 'fire') H.projectile && H.projectile({ id: 't' + (pseq++), kind: d.kind, pos: d.pos, vel: d.vel, owner: G.id });
        else if (ev === 'rocketBoom') H.explosion && H.explosion({ id: d.id, pos: d.pos });
        else if (ev === 'buildWall') { const w = { id: wseq++, owner: G.id, pos: d.pos, rot: d.rot }; H.wallBuilt && H.wallBuilt(w); T(() => H.wallRemoved && H.wallRemoved({ id: w.id }), 30000); }
        else if (ev === 'cola') { H.cola && H.cola({ id: G.id }); H.hpUpdate && H.hpUpdate({ id: G.id, hp: Math.min(G.maxHp, G.hp + 30), hitBy: null }); }
        else if (ev === 'reset') {
          if (G.dead) return; H.hpUpdate({ id: G.id, hp: 0, hitBy: null }); H.playerDied({ id: G.id, killerId: null });
          T(() => H.respawn({ id: G.id, pos: spawn, hp: G.maxHp }), 2200);
        } else if (ev === 'chat') H.chat && H.chat({ id: G.id, name: me.username, rank: me.rank, text: String(d) });
        else if (ev === 'getFriends' && cb) cb({});
      }
    };
    return sock;
  }
  const Game = {
    isRunning: () => running,
    test(map, onExit) {
      if (running) return;
      if (!window.MapKit || !window.BrickChar) { OB.toast('Game engine failed to load. Reload the page.'); return; }
      running = true; G = freshState(); G.testMode = true; G.testExit = onExit || null;
      OB.setInGame(true);
      rect('gameUI').classList.remove('hidden');
      rect('respawnMsg').classList.add('hidden'); rect('toast').classList.add('hidden');
      rect('placeTitle').textContent = 'Test Play'; rect('lbBody').innerHTML = ''; rect('chatLog').innerHTML = '';
      rect('leaveBtn').textContent = 'Back to Studio';
      ensureRenderer(); resize(); Sfx.resume();
      socket = makeTestSocket(map); bindSocket();
      const me = OB.me();
      socket.H.init({ id: 'me', maxHp: 100, place: { name: 'Test Play', builtinMap: null, map, voidY: socket.voidY },
        self: { avatar: me.avatarRender, pos: socket.spawn, hp: 100 }, players: [], walls: [] });
      sysLine('Test Play - nothing is published. Click "Back to Studio" when done.');
    },
    debug: () => G,
    start(placeId, placeName) {
      if (running) return;
      if (!window.io || !window.MapKit || !window.BrickChar) { OB.toast('Game engine failed to load. Reload the page.'); return; }
      running = true; G = freshState();
      OB.setInGame(true);
      rect('gameUI').classList.remove('hidden');
      rect('respawnMsg').classList.add('hidden'); rect('toast').classList.add('hidden');
      rect('placeTitle').textContent = 'Loading ' + (placeName || 'place') + '...';
      rect('lbBody').innerHTML = ''; rect('chatLog').innerHTML = '';
      ensureRenderer(); resize(); Sfx.resume();
      socket = io({ auth: { token: OB.token() }, reconnection: false });
      bindSocket();
      socket.on('connect', () => socket.emit('joinPlace', { placeId }, (r) => {
        if (!r || r.error) { OB.toast((r && r.error) || 'Could not join the place.'); Game.stop(true); }
      }));
      socket.on('connect_error', () => { OB.toast('Cannot connect to the game server.'); Game.stop(true); });
      socket.on('disconnect', () => { if (running) { OB.toast('Disconnected from the server.'); Game.stop(true); } });
    },
    stop() {
      if (!running) return;
      running = false; const testExit = G && G.testMode ? G.testExit : null;
      try { if (socket) { socket.emit('leavePlace'); socket.disconnect(); } } catch (e) { /* ignore */ }
      socket = null;
      cleanup(); G = null;
      rect('gameUI').classList.add('hidden');
      OB.setInGame(false);
      if (testExit) { testExit(); return; }
      OB.refreshMe().catch(() => {});
    }
  };
  window.Game = Game;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindInput); else bindInput();
})();
