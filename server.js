/* ===== OLDBLOX server: Express + Socket.io + database.json ===== */
const fs = require('fs');
const path = require('path');
const http = require('http');
const util = require('util');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DB_FILE = path.join(DATA_DIR, 'database.json');
const MAX_DB_BYTES = 80 * 1024 * 1024; // лимит хранимых файлов (obj/glb/png/jpg)
const SESSION_MS = 30 * 24 * 3600 * 1000;
const MONGODB_URI = process.env.MONGODB_URI || '';
const MONGODB_DB = process.env.MONGODB_DB || 'oldblox';
// Имена аккаунтов, которым при каждом старте возвращается ранг Creator (только если аккаунт уже существует)
const CREATOR_NAMES = String(process.env.CREATOR_NAMES || 'Dima').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: false }, maxHttpBufferSize: 2e5 });

/* =====================================================================
   КОНСТАНТЫ
===================================================================== */
const BRICKCOLORS = [
  ['Bright yellow', '#f5cd30'], ['Bright blue', '#0d69ac'], ['Br. yellowish green', '#a4bd47'], ['Bright red', '#c4281c'],
  ['White', '#f2f3f3'], ['Really black', '#111111'], ['Nougat', '#cc8e69'], ['Medium stone grey', '#a3a2a5'],
  ['Bright orange', '#da8541'], ['Bright violet', '#6b327c'], ['Dark green', '#287f47'], ['Bright bluish green', '#009b9b'],
  ['Pastel blue', '#80bbdb'], ['Hot pink', '#ff66cc'], ['Brown', '#7c5c46'], ['Dark stone grey', '#635f62']
].map((c) => ({ name: c[0], hex: c[1] }));
const COLOR_SET = new Set(BRICKCOLORS.map((c) => c.hex));
const MATERIALS = ['plastic', 'smooth', 'wood', 'slate', 'ice', 'neon'];
const PART_TYPES = ['part', 'sphere', 'wedge', 'spawn', 'truss', 'kill', 'speed', 'tree', 'house', 'script'];
const ASSET_TYPES = ['hat', 'face', 'shirt', 'pants', 'tshirt', 'gear'];
const DEFAULT_COLORS = {
  head: '#f5cd30', torso: '#0d69ac', leftArm: '#f5cd30', rightArm: '#f5cd30', leftLeg: '#a4bd47', rightLeg: '#a4bd47'
};
const PARTS = Object.keys(DEFAULT_COLORS);
const NICK_COLORS = ['#ff0000', '#0000ff', '#00b000', '#8a2be2', '#ff8c00'];
const CREATOR_COLOR = '#FFFF00';

const BADGES = {
  admin: { name: 'Administrator / Creator', desc: 'This badge identifies an OLDBLOX administrator and creator.' },
  veteran: { name: 'Veteran', desc: 'This badge recognizes members who have played OLDBLOX for one year or more.' },
  inviter: { name: 'Inviter / Ambassador', desc: 'This badge is awarded to members who invited 3 friends to OLDBLOX.' },
  combat1: { name: 'Combat Initiation', desc: 'Awarded for knocking out 10 players on Sword Arena.' },
  warrior: { name: 'Warrior', desc: 'Awarded for knocking out 100 players on Sword Arena.' },
  bloxxer: { name: 'Bloxxer', desc: 'Awarded for knocking out 1000 players on Sword Arena.' }
};
const COMBAT = [['combat1', 10], ['warrior', 100], ['bloxxer', 1000]];
const ARENA_ID = 1;

// Встроенный каталог (процедурная геометрия/текстуры рисуются на клиенте по ключу builtin)
const BUILTIN = [
  { type: 'face', key: 'face_default', name: 'Default Face', price: 0 },
  { type: 'face', key: 'face_epic', name: 'Epic Face', price: 0, offsale: true, desc: 'Exclusive. Awarded to OLDBLOX Ambassadors.' },
  { type: 'face', key: 'face_chill', name: 'Chill', price: 0 },
  { type: 'face', key: 'face_stitch', name: 'Stitchface', price: 10 },
  { type: 'face', key: 'face_skeptical', name: 'Skeptical', price: 0 },
  { type: 'hat', key: 'hat_domino', name: 'Domino Crown', price: 25 },
  { type: 'hat', key: 'hat_valkyrie', name: 'Valkyrie Helm', price: 25 },
  { type: 'hat', key: 'hat_fedora', name: 'Bluesteel Fedora', price: 5 },
  { type: 'hat', key: 'hat_cap', name: 'Red Baseball Cap', price: 0 },
  { type: 'hat', key: 'hat_shades', name: 'Classic Shades', price: 0 },
  { type: 'hat', key: 'hat_hardhat', name: "Builders Club Hard Hat", price: 0 },
  { type: 'tshirt', key: 'tshirt_R', name: 'Classic R T-Shirt', price: 0 },
  { type: 'tshirt', key: 'tshirt_cola', name: 'Bloxy Cola T-Shirt', price: 0 },
  { type: 'tshirt', key: 'tshirt_radiation', name: 'Radiation T-Shirt', price: 5 },
  { type: 'tshirt', key: 'tshirt_skull', name: 'Skull T-Shirt', price: 5 },
  { type: 'gear', key: 'gear_sword', name: 'Linked Sword', price: 0 },
  { type: 'gear', key: 'gear_superball', name: 'Superball', price: 0 },
  { type: 'gear', key: 'gear_trowel', name: 'Trowel', price: 0 },
  { type: 'gear', key: 'gear_cola', name: 'Bloxy Cola', price: 0 },
  { type: 'gear', key: 'gear_paintball', name: 'Paintball Gun', price: 0 },
  { type: 'gear', key: 'gear_rocket', name: 'Rocket Launcher', price: 0 }
];

/* =====================================================================
   БАЗА ДАННЫХ (database.json, автосохранение)
===================================================================== */
let db = null, dirty = false, saveTimer = null;

function emptyDb() {
  return {
    meta: { nextUserId: 3, nextAssetId: 1, nextPlaceId: 2, nextPostId: 1, bytes: 0, removedBuiltins: [], epicFaceId: null },
    users: {}, assets: {}, places: {}, posts: [], files: {}, sessions: {}, reports: [], toolbox: []
  };
}
function normalizeDb() {
  const e = emptyDb();
  db.meta = Object.assign(e.meta, db.meta || {});
  if (!Array.isArray(db.meta.removedBuiltins)) db.meta.removedBuiltins = [];
  ['users', 'assets', 'places', 'files', 'sessions'].forEach((k) => { if (!db[k] || typeof db[k] !== 'object') db[k] = e[k]; });
  if (!Array.isArray(db.posts)) db.posts = [];
  if (!Array.isArray(db.reports)) db.reports = [];
  if (!Array.isArray(db.toolbox)) db.toolbox = [];
  Object.values(db.users).forEach((u) => {
    if (!Array.isArray(u.friends)) u.friends = [];
    if (!Array.isArray(u.reqIn)) u.reqIn = [];
    if (!Array.isArray(u.reqOut)) u.reqOut = [];
    u.admin = !!u.admin;
  });
  let bytes = 0;
  for (const id in db.files) bytes += (db.files[id].b64 || '').length * 0.75;
  db.meta.bytes = Math.floor(bytes);
}

/* ---------- Хранилище: локальный файл + (необязательно) MongoDB Atlas ----------
   На бесплатном Render диск стирается при каждом засыпании/перезапуске.
   Если задана переменная MONGODB_URI, база хранится в MongoDB и переживает любые перезапуски. */
const CHUNK = 2500000;
function makeMongoStore(col) {
  const savedFiles = new Set();
  return {
    async load() {
      const meta = await col.findOne({ _id: 'meta' });
      if (!meta) return null;
      const parts = [];
      for (let i = 0; i < meta.chunks; i++) {
        const c = await col.findOne({ _id: 'core:' + meta.version + ':' + i });
        if (!c) throw new Error('Missing chunk ' + i);
        parts.push(c.data);
      }
      const obj = JSON.parse(parts.join(''));
      obj.files = {};
      const cur = col.find({ _id: { $regex: '^file:' } });
      for await (const d of cur) { obj.files[d._id.slice(5)] = { mime: d.mime, b64: d.b64 }; savedFiles.add(d._id.slice(5)); }
      return obj;
    },
    async resetFiles() { await col.deleteMany({ _id: { $regex: '^file:' } }); savedFiles.clear(); },
    async save(data) {
      const files = data.files || {};
      const core = JSON.stringify(Object.assign({}, data, { files: {} }));
      const version = Date.now(), n = Math.max(1, Math.ceil(core.length / CHUNK));
      for (let i = 0; i < n; i++) await col.replaceOne({ _id: 'core:' + version + ':' + i }, { _id: 'core:' + version + ':' + i, data: core.slice(i * CHUNK, (i + 1) * CHUNK) }, { upsert: true });
      for (const id of Object.keys(files)) {
        if (savedFiles.has(id)) continue;
        await col.replaceOne({ _id: 'file:' + id }, { _id: 'file:' + id, mime: files[id].mime, b64: files[id].b64 }, { upsert: true });
        savedFiles.add(id);
      }
      const prev = await col.findOne({ _id: 'meta' });
      await col.replaceOne({ _id: 'meta' }, { _id: 'meta', chunks: n, version }, { upsert: true });
      if (prev) await col.deleteMany({ _id: { $regex: '^core:' + prev.version + ':' } });
      for (const id of Array.from(savedFiles)) {
        if (!files[id]) { await col.deleteOne({ _id: 'file:' + id }); savedFiles.delete(id); }
      }
    }
  };
}
let mongoStore = null, mongoClient = null, lastSaveAt = 0, lastSaveErr = '';
async function initStorage() {
  if (!MONGODB_URI) {
    console.warn('[STORAGE] MONGODB_URI is not set: data is kept in a local file only. ' +
      'On free Render hosting this file is erased on every restart or sleep (accounts, items and places will be lost).');
    return;
  }
  const { MongoClient } = require('mongodb');
  mongoClient = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  await mongoClient.connect();
  mongoStore = makeMongoStore(mongoClient.db(MONGODB_DB).collection('state'));
  console.log('[STORAGE] Connected to MongoDB, database "' + MONGODB_DB + '".');
}
let saving = Promise.resolve(), savePending = false;
function persistMongo() {
  if (!mongoStore) return Promise.resolve();
  if (savePending) return saving;
  savePending = true;
  saving = saving.then(async () => {
    savePending = false;
    try { await mongoStore.save(db); lastSaveAt = Date.now(); lastSaveErr = ''; } catch (e) { console.error('Mongo save failed:', e.message); lastSaveErr = e.message; dirty = true; }
  });
  return saving;
}
function saveNow() {
  clearTimeout(saveTimer); saveTimer = null; dirty = false;
  if (!MONGODB_URI) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = DB_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(db));
      fs.renameSync(tmp, DB_FILE);
    } catch (e) { console.error('DB save failed:', e.message); dirty = true; }
    return Promise.resolve();
  }
  return persistMongo();
}
function markDirty() {
  dirty = true;
  if (!saveTimer) saveTimer = setTimeout(saveNow, MONGODB_URI ? 4000 : 2000);
}
setInterval(() => { if (dirty) saveNow(); }, 30000);
let closing = false;
async function shutdown() {
  if (closing) return; closing = true;
  const t = setTimeout(() => process.exit(0), 9000);
  try { await saveNow(); if (mongoClient) await mongoClient.close(); } catch (e) { /* ignore */ }
  clearTimeout(t); process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

/* =====================================================================
   УТИЛИТЫ
===================================================================== */
const scrypt = util.promisify(crypto.scrypt);
const now = () => Date.now();
const clampNum = (v, a, b, d = 0) => { v = Number(v); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
const hexOk = (s) => typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s);
const text = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max);
const line = (s, max) => text(s, max).replace(/\n+/g, ' ');
const todayKey = () => new Date().toISOString().slice(0, 10);

async function hashPw(pw, salt) { return (await scrypt(String(pw), salt, 32)).toString('hex'); }
async function checkPw(user, pw) {
  const a = Buffer.from(await hashPw(pw, user.salt), 'hex'), b = Buffer.from(user.passHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

const buckets = new Map();
function rl(key, max, windowMs) {
  const t = now(); let b = buckets.get(key);
  if (!b || t > b.reset) { b = { n: 0, reset: t + windowMs }; buckets.set(key, b); }
  b.n++; return b.n <= max;
}
setInterval(() => { const t = now(); for (const [k, b] of buckets) if (t > b.reset) buckets.delete(k); }, 60000);

const getUser = (id) => db.users[String(id)] || null;
function findUser(q) {
  q = String(q == null ? '' : q).trim(); if (!q) return null;
  if (/^#?\d+$/.test(q)) return getUser(q.replace('#', ''));
  const l = q.toLowerCase();
  return Object.values(db.users).find((u) => u.usernameLower === l) || null;
}
const nickColorFor = () => '#ffffff'; // ники не окрашиваются; ранг показывается значком
const isStaff = (u) => !!(u && (u.creator || u.admin));
const rankOf = (u) => (u.creator ? 'creator' : (u.admin ? 'admin' : null));

/* =====================================================================
   КАТАЛОГ / АССЕТЫ
===================================================================== */
function assetSummary(a) {
  const c = getUser(a.creatorId);
  return {
    id: a.id, type: a.type, name: a.name, desc: a.desc || '', price: a.price || 0, creatorId: a.creatorId,
    creatorName: c ? c.username : '?', created: a.created, builtin: a.builtin || null, fileType: a.fileType || null,
    config: a.config || null, offsale: !!a.offsale, hasTex: !!db.files['t' + a.id], hasThumb: !!db.files['i' + a.id]
  };
}
function createAsset(o) {
  const id = db.meta.nextAssetId++;
  const a = {
    id, type: o.type, name: line(o.name, 40) || 'Unnamed', desc: text(o.desc, 300), creatorId: o.creatorId,
    price: Math.floor(clampNum(o.price, 0, 1000, 0)), created: now(), builtin: o.builtin || null,
    fileType: o.fileType || null, config: o.config || null, offsale: !!o.offsale
  };
  db.assets[id] = a;
  if (o.buf) {
    db.files[id] = { mime: o.mime, b64: o.buf.toString('base64') };
    db.meta.bytes += o.buf.length;
  }
  markDirty();
  return a;
}
function defaultFaceId() {
  const a = Object.values(db.assets).find((x) => x.builtin === 'face_default');
  return a ? a.id : null;
}
function assetByBuiltin(key) { return Object.values(db.assets).find((x) => x.builtin === key) || null; }
// Epic Face, выданный админом через панель (иначе — встроенная заглушка)
function epicAsset() { return (db.meta.epicFaceId && db.assets[db.meta.epicFaceId] && db.files[db.meta.epicFaceId]) ? db.assets[db.meta.epicFaceId] : null; }

function sniffImage(buf) {
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mime: 'image/png', ext: 'png', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { mime: 'image/jpeg', ext: 'jpg', h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
    return { mime: 'image/jpeg', ext: 'jpg', w: 0, h: 0 };
  }
  return null;
}
function sniffModel(buf, name) {
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.glb') && buf.length > 12 && buf.toString('latin1', 0, 4) === 'glTF') {
    return { mime: 'model/gltf-binary', ext: 'glb' };
  }
  if (lower.endsWith('.obj') && buf.length > 10) {
    const head = buf.slice(0, Math.min(buf.length, 8192));
    if (head.includes(0)) return null;
    const s = buf.toString('utf8');
    if (/^v\s+-?[\d.]/m.test(s) && /^f\s+/m.test(s)) return { mime: 'text/plain; charset=utf-8', ext: 'obj' };
  }
  return null;
}
function sanitizeHatConfig(c) {
  c = c || {};
  const v3 = (a, lo, hi, d) => (Array.isArray(a) ? [0, 1, 2].map((i) => clampNum(a[i], lo, hi, d[i])) : d);
  return { scale: clampNum(c.scale, 0.01, 50, 1), offset: v3(c.offset, -20, 20, [0, 0, 0]), rot: v3(c.rot, -7, 7, [0, 0, 0]) };
}

/* =====================================================================
   БЕЙДЖИ / ПОЛЬЗОВАТЕЛИ
===================================================================== */
function hasBadge(u, k) { return u.badges.some((b) => b.key === k); }
function awardBadge(u, k) {
  if (!BADGES[k] || hasBadge(u, k)) return false;
  u.badges.push({ key: k, time: now() });
  u.notices.push({ text: 'You earned the "' + BADGES[k].name + '" badge!', time: now() });
  markDirty(); return true;
}
function giveItem(u, assetId) {
  if (!db.assets[assetId] || u.inventory.includes(assetId)) return false;
  u.inventory.push(assetId); markDirty(); return true;
}
function accountAgeDays(u) { return Math.floor((now() - u.joinDate) / 86400000) + (u.vetOffsetDays || 0); }
function refreshBadges(u) {
  const out = [];
  if (isStaff(u) && awardBadge(u, 'admin')) out.push('admin');
  if (accountAgeDays(u) >= 365 && awardBadge(u, 'veteran')) out.push('veteran');
  return out;
}
function checkInviter(ref) {
  if (!ref || ref.referrals.length < 3 || hasBadge(ref, 'inviter')) return;
  awardBadge(ref, 'inviter');
  const epic = (db.meta.epicFaceId && db.assets[db.meta.epicFaceId]) || assetByBuiltin('face_epic');
  if (epic && giveItem(ref, epic.id)) ref.notices.push({ text: 'You received the exclusive Epic Face!', time: now() });
}
function claimDaily(u) {
  const k = todayKey();
  if (u.lastDaily === k) return false;
  u.lastDaily = k; u.tix += 10; markDirty(); return true;
}
function newUser(username, passHash, salt, opts) {
  opts = opts || {};
  const id = opts.id || db.meta.nextUserId++;
  const faceId = defaultFaceId();
  const u = {
    id, username, usernameLower: username.toLowerCase(), passHash, salt, joinDate: opts.joinDate || now(),
    creator: !!opts.creator, admin: false, friends: [], reqIn: [], reqOut: [], tix: 0, lastDaily: '', refBy: opts.refBy || null, referrals: [],
    inventory: faceId ? [faceId] : [],
    avatar: { colors: Object.assign({}, DEFAULT_COLORS), hats: [], face: faceId, shirt: null, pants: null, tshirt: null, capDir: 'front' },
    badges: [], notices: [], stats: { kos: 0, wos: 0, arenaKos: 0 }, blurb: '', wall: [], vetOffsetDays: 0,
    lastSeen: 0, uploads: [], visits: {}
  };
  db.users[String(id)] = u;
  markDirty();
  return u;
}
function renderAvatar(u) {
  const a = u.avatar;
  const sum = (id) => {
    const x = id ? db.assets[id] : null;
    return x ? { id: x.id, type: x.type, builtin: x.builtin || null, fileType: x.fileType || null, config: x.config || null, tex: !!db.files['t' + x.id] } : null;
  };
  return {
    colors: a.colors, capDir: a.capDir || 'front',
    hats: (a.hats || []).map(sum).filter(Boolean), face: sum(a.face), shirt: sum(a.shirt), pants: sum(a.pants), tshirt: sum(a.tshirt)
  };
}

/* ---------- Сессии ---------- */
function newSession(uid) {
  const tok = crypto.randomBytes(32).toString('hex');
  db.sessions[sha(tok)] = { uid, exp: now() + SESSION_MS };
  markDirty(); return tok;
}
function userFromToken(tok) {
  if (!tok) return null;
  const s = db.sessions[sha(tok)];
  if (!s) return null;
  if (s.exp < now()) { delete db.sessions[sha(tok)]; return null; }
  return getUser(s.uid);
}
function tokenOf(req) { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? h.slice(7) : ''; }
function auth(req, res, next) {
  const u = userFromToken(tokenOf(req));
  if (!u) return res.status(401).json({ error: 'Not logged in' });
  u.lastSeen = now(); req.user = u; next();
}
function optAuth(req, res, next) {
  const u = userFromToken(tokenOf(req)); if (u) u.lastSeen = now(); req.user = u; next();
}
function adminOnly(req, res, next) {
  auth(req, res, () => (isStaff(req.user) ? next() : res.status(403).json({ error: 'Staff only' })));
}
function creatorOnly(req, res, next) {
  auth(req, res, () => (req.user.creator ? next() : res.status(403).json({ error: 'Creator only' })));
}

/* ---------- Онлайн-статус ---------- */
const onlineUsers = new Map(); // uid -> { socketId, placeId }
function statusOf(u) {
  const o = onlineUsers.get(u.id);
  if (o) return { status: 'in-game', placeId: o.placeId };
  if (now() - (u.lastSeen || 0) < 150000) return { status: 'online' };
  return { status: 'offline' };
}

function meView(u, req) {
  const base = req ? req.protocol + '://' + req.get('host') : '';
  if (u.notices.length > 30) { u.notices = u.notices.slice(-30); markDirty(); }
  const notices = u.notices.slice().reverse(); // только уведомления этого аккаунта, новые сверху
  return {
    id: u.id, username: u.username, creator: u.creator, staff: isStaff(u), rank: rankOf(u), friendRequests: u.reqIn.length,
    tix: u.tix, joinDate: u.joinDate, nickColor: nickColorFor(u),
    badges: u.badges, avatar: u.avatar, avatarRender: renderAvatar(u),
    inventory: u.inventory.map((id) => db.assets[id]).filter(Boolean).map(assetSummary),
    refUrl: base + '/?ref=' + u.id, referrals: u.referrals.length, blurb: u.blurb, notices
  };
}
function placeVisitsOf(u) {
  return Object.values(db.places).filter((p) => p.creatorId === u.id).reduce((s, p) => s + (p.visits || 0), 0);
}
function friendStateFor(viewer, u) {
  if (!viewer) return null;
  if (viewer.id === u.id) return 'self';
  if (viewer.friends.includes(u.id)) return 'friends';
  if (viewer.reqOut.includes(u.id)) return 'sent';
  if (viewer.reqIn.includes(u.id)) return 'received';
  return 'none';
}
function publicProfile(u, viewer) {
  const st = statusOf(u);
  return {
    id: u.id, username: u.username, creator: u.creator, rank: rankOf(u), friendState: friendStateFor(viewer, u), friendCount: u.friends.length,
    joinDate: u.joinDate, nickColor: nickColorFor(u),
    status: st.status, placeId: st.placeId || null,
    avatarRender: renderAvatar(u), badges: u.badges.map((b) => ({ key: b.key, time: b.time })),
    stats: { kos: u.stats.kos, wos: u.stats.wos, arenaKos: u.stats.arenaKos, placeVisits: placeVisitsOf(u) },
    blurb: u.blurb,
    wall: u.wall.slice(-30).reverse().map((w) => {
      const a = getUser(w.from);
      return { from: w.from, name: a ? a.username : '?', color: a ? nickColorFor(a) : '#fff', text: w.text, time: w.time };
    })
  };
}

/* =====================================================================
   КАРТЫ (STUDIO) — ВАЛИДАЦИЯ
===================================================================== */
function sanitizeMap(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.parts)) return null;
  if (JSON.stringify(m).length > 600000) return null;
  const parts = []; let scripts = 0;
  const v3 = (a, lo, hi, d) => (Array.isArray(a) ? [0, 1, 2].map((i) => clampNum(a[i], lo, hi, d[i])) : d);
  for (const p of m.parts.slice(0, 1500)) {
    if (!p || !PART_TYPES.includes(p.t)) continue;
    const o = {
      t: p.t, n: line(p.n, 40), p: v3(p.p, -3000, 3000, [0, 0, 0]), s: v3(p.s, 0.2, 2000, [4, 1, 2]),
      r: v3(p.r, -7, 7, [0, 0, 0]), c: hexOk(p.c) ? p.c.toLowerCase() : '#a3a2a5',
      m: MATERIALS.includes(p.m) ? p.m : 'plastic', a: p.a !== false
    };
    if (p.t === 'speed') o.v = clampNum(p.v, 20, 120, 50);
    if (p.t === 'script') { if (++scripts > 60) continue; o.src = String(p.src == null ? '' : p.src).slice(0, 20000); }
    else if (typeof p.src === 'string' && p.src.trim() && scripts < 60) { scripts++; o.src = p.src.slice(0, 20000); }
    parts.push(o);
  }
  const sky = ['day', 'dusk', 'night'].includes(m.sky) ? m.sky : 'day';
  const gears = Array.isArray(m.gears) ? [...new Set(m.gears.map(Number).filter((g) => Number.isInteger(g) && g >= 1 && g <= 6))] : [1, 2, 3, 4, 5, 6];
  const spawns = parts.filter((p) => p.t === 'spawn').map((p) => [p.p[0], p.p[1] + p.s[1] / 2 + 3, p.p[2]]);
  let minY = 0; parts.forEach((p) => { if (p.t !== 'script') minY = Math.min(minY, p.p[1] - p.s[1] / 2); });
  return { map: { parts, sky, gears }, spawns: spawns.length ? spawns : [[0, 10, 0]], voidY: Math.max(-2500, minY - 60) };
}

/* =====================================================================
   SEED
===================================================================== */
async function seed() {
  const bPw = process.env.BUILDERMAN_PASSWORD || '123';
  const oPw = process.env.OLDBLOX_PASSWORD || '123';
  if (bPw === '123' || oPw === '123') {
    console.warn('[SECURITY] Default passwords (123) are active for Builderman/OLDBLOX. ' +
      'Set BUILDERMAN_PASSWORD and OLDBLOX_PASSWORD env vars on Render.');
  }
  // каталог — до пользователей, чтобы defaultFaceId существовал
  const staging = { creatorId: 2 };
  for (const b of BUILTIN) {
    if (!assetByBuiltin(b.key) && !db.meta.removedBuiltins.includes(b.key)) {
      createAsset(Object.assign({}, staging, { type: b.type, name: b.name, desc: b.desc || 'Official OLDBLOX item.', price: b.price, builtin: b.key, offsale: b.offsale }));
    }
  }
  const mk = async (id, name, pw, creator, force) => {
    let u = getUser(id);
    if (!u) {
      const salt = crypto.randomBytes(16).toString('hex');
      u = newUser(name, await hashPw(pw, salt), salt, { id, creator, joinDate: now() });
    } else if (force) {
      u.salt = crypto.randomBytes(16).toString('hex'); u.passHash = await hashPw(pw, u.salt);
    }
    u.creator = creator;
    if (db.meta.nextUserId <= id) db.meta.nextUserId = id + 1;
    return u;
  };
  const b = await mk(1, 'Builderman', bPw, true, !!process.env.BUILDERMAN_PASSWORD);
  await mk(2, 'OLDBLOX', oPw, false, !!process.env.OLDBLOX_PASSWORD);
  Object.values(db.users).forEach((x) => { if (CREATOR_NAMES.includes(x.usernameLower)) x.creator = true; refreshBadges(x); });
  refreshBadges(b);
  if (db.meta.nextUserId < 3) db.meta.nextUserId = 3;
  if (!db.places[ARENA_ID]) {
    db.places[ARENA_ID] = {
      id: ARENA_ID, name: 'Sword Arena (SFOTH / Crossroads Classic)',
      desc: 'The legendary classic arena with bridges, towers and swords. Knock out players to earn Combat badges: 10 / 100 / 1000 KOs!',
      creatorId: 1, created: now(), visits: 0, builtinMap: 'sword-arena', map: null,
      spawns: [[0, 3, 0], [8, 3, 6], [-8, 3, 6], [8, 3, -6], [-8, 3, -6], [0, 3, 12], [0, 3, -12]], voidY: -50, official: true
    };
  }
  if (db.meta.nextPlaceId < 2) db.meta.nextPlaceId = 2;
  markDirty();
}

function loadDbFile() {
  try {
    if (fs.existsSync(DB_FILE)) return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) {
    console.error('DB load failed:', e.message);
    try { fs.copyFileSync(DB_FILE, DB_FILE + '.corrupt-' + Date.now()); } catch (_) { /* ignore */ }
  }
  return null;
}
async function loadDb() {
  let loaded = null;
  if (mongoStore) {
    loaded = await mongoStore.load();
    if (loaded) console.log('[STORAGE] Database loaded from MongoDB (' + Object.keys(loaded.users || {}).length + ' users).');
    else { loaded = loadDbFile(); if (loaded) console.log('[STORAGE] Migrating local database.json to MongoDB.'); }
  } else loaded = loadDbFile();
  db = loaded || emptyDb();
  normalizeDb();
}

/* =====================================================================
   HTTP: ОБЩЕЕ
===================================================================== */
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
const J = express.json({ limit: '300kb' });
const JMED = express.json({ limit: '1mb' });
const JBIG = express.json({ limit: '8mb' });
const JHUGE = express.json({ limit: '100mb' });

app.get('/health', (req, res) => res.send('ok'));
app.get('/api/config', (req, res) => {
  res.json({ brickColors: BRICKCOLORS, materials: MATERIALS, partTypes: PART_TYPES, assetTypes: ASSET_TYPES, badges: BADGES, dailyTix: 10, koTix: 5, arenaId: ARENA_ID, epicFaceId: (epicAsset() || {}).id || null, creatorIcon: !!epicAsset() });
});

/* ---------- Аккаунты ---------- */
app.post('/api/register', J, async (req, res) => {
  try {
    if (!rl('reg:' + req.ip, 10, 3600000)) return res.status(429).json({ error: 'Too many registrations from your network. Try later.' });
    const b = req.body || {};
    const username = String(b.username || '').trim(), pw = String(b.password || '');
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return res.status(400).json({ error: 'Username must be 3-20 letters, digits or _' });
    if (pw.length < 3 || pw.length > 100) return res.status(400).json({ error: 'Password must be at least 3 characters' });
    if (findUser(username)) return res.status(400).json({ error: 'Username is already taken' });
    const salt = crypto.randomBytes(16).toString('hex');
    const ref = /^\d+$/.test(String(b.ref || '')) ? getUser(b.ref) : null;
    const u = newUser(username, await hashPw(pw, salt), salt, { refBy: ref ? ref.id : null });
    claimDaily(u);
    if (ref && ref.id !== u.id) {
      ref.referrals.push(u.id);
      ref.notices.push({ text: username + ' joined OLDBLOX using your invite link!', time: now() });
      checkInviter(ref);
    }
    u.lastSeen = now();
    res.json({ token: newSession(u.id), me: meView(u, req), dailyAwarded: true });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/login', J, async (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.username || '').trim();
    if (!rl('login:' + req.ip, 30, 600000) || !rl('login:' + name.toLowerCase(), 10, 600000)) {
      return res.status(429).json({ error: 'Too many login attempts. Wait a few minutes.' });
    }
    const u = findUser(name);
    if (!u || !(await checkPw(u, String(b.password || '')))) return res.status(401).json({ error: 'Incorrect username or password' });
    const daily = claimDaily(u);
    refreshBadges(u);
    u.lastSeen = now();
    res.json({ token: newSession(u.id), me: meView(u, req), dailyAwarded: daily });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

app.post('/api/logout', auth, (req, res) => {
  delete db.sessions[sha(tokenOf(req))]; markDirty(); res.json({ ok: true });
});

app.get('/api/me', auth, (req, res) => {
  const u = req.user;
  const daily = claimDaily(u);
  refreshBadges(u);
  res.json({ me: meView(u, req), dailyAwarded: daily });
});

app.post('/api/me/password', auth, J, async (req, res) => {
  const u = req.user, b = req.body || {};
  if (!rl('pw:' + u.id, 5, 600000)) return res.status(429).json({ error: 'Too many attempts' });
  if (!(await checkPw(u, String(b.oldPassword || '')))) return res.status(400).json({ error: 'Current password is incorrect' });
  const np = String(b.newPassword || '');
  if (np.length < 3 || np.length > 100) return res.status(400).json({ error: 'New password must be at least 3 characters' });
  u.salt = crypto.randomBytes(16).toString('hex'); u.passHash = await hashPw(np, u.salt);
  markDirty(); res.json({ ok: true });
});

app.post('/api/me/blurb', auth, J, (req, res) => {
  req.user.blurb = text((req.body || {}).blurb, 300); markDirty(); res.json({ ok: true });
});

app.post('/api/me/avatar', auth, J, (req, res) => {
  const u = req.user, b = req.body || {};
  const owned = new Set(u.inventory);
  const df = defaultFaceId(); if (df) owned.add(df);
  const own = (id, type) => {
    id = Number(id); const a = db.assets[id];
    return a && a.type === type && owned.has(id) ? id : null;
  };
  const colors = {};
  PARTS.forEach((p) => { const c = b.colors && b.colors[p]; colors[p] = hexOk(c) && COLOR_SET.has(c.toLowerCase()) ? c.toLowerCase() : u.avatar.colors[p]; });
  const hats = [];
  (Array.isArray(b.hats) ? b.hats : []).forEach((id) => { const v = own(id, 'hat'); if (v && !hats.includes(v) && hats.length < 3) hats.push(v); });
  u.avatar = {
    colors, hats, face: own(b.face, 'face') || df, shirt: own(b.shirt, 'shirt'), pants: own(b.pants, 'pants'),
    tshirt: own(b.tshirt, 'tshirt'), capDir: b.capDir === 'back' ? 'back' : 'front'
  };
  markDirty(); res.json({ avatar: u.avatar, avatarRender: renderAvatar(u) });
});

/* ---------- Профили / People / Leaderboard ---------- */
app.get('/api/user/:id', optAuth, (req, res) => {
  const u = getUser(req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found' });
  refreshBadges(u);
  res.json(publicProfile(u, req.user));
});
app.post('/api/user/:id/wall', auth, J, (req, res) => {
  const t = getUser(req.params.id);
  if (!t) return res.status(404).json({ error: 'User not found' });
  if (!rl('wall:' + req.user.id, 6, 60000)) return res.status(429).json({ error: 'Slow down' });
  const body = line((req.body || {}).text, 200);
  if (!body) return res.status(400).json({ error: 'Empty comment' });
  t.wall.push({ from: req.user.id, text: body, time: now() });
  if (t.wall.length > 100) t.wall.splice(0, t.wall.length - 100);
  markDirty(); res.json({ ok: true });
});
app.get('/api/people', optAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1), per = 30;
  let list = Object.values(db.users);
  if (q) list = list.filter((u) => u.usernameLower.includes(q) || String(u.id) === q.replace('#', ''));
  list.sort((a, b) => a.id - b.id);
  const total = list.length;
  res.json({
    total, page, per,
    users: list.slice((page - 1) * per, page * per).map((u) => ({
      id: u.id, username: u.username, creator: u.creator, rank: rankOf(u), nickColor: nickColorFor(u), status: statusOf(u).status, joinDate: u.joinDate
    }))
  });
});
app.get('/api/leaderboard', (req, res) => {
  res.json(Object.values(db.users).filter((u) => u.stats.arenaKos > 0 || u.stats.kos > 0)
    .sort((a, b) => b.stats.arenaKos - a.stats.arenaKos || b.stats.kos - a.stats.kos).slice(0, 20)
    .map((u) => ({ id: u.id, username: u.username, rank: rankOf(u), nickColor: nickColorFor(u), kos: u.stats.kos, arenaKos: u.stats.arenaKos, wos: u.stats.wos })));
});

app.post('/api/me/notices/clear', auth, J, (req, res) => { req.user.notices = []; markDirty(); res.json({ ok: true }); });

/* ---------- Общий Toolbox: модели и скрипты, которые публикуют создатели ---------- */
app.get('/api/toolbox', auth, (req, res) => {
  res.json({ items: db.toolbox.slice().reverse().slice(0, 300).map((i) => ({
    id: i.id, kind: i.kind, name: i.name, creatorId: i.creatorId, creatorName: i.creatorName, created: i.created,
    count: i.kind === 'model' ? i.data.parts.length : 0, mine: i.creatorId === req.user.id })) });
});
app.get('/api/toolbox/:id', auth, (req, res) => {
  const it = db.toolbox.find((x) => x.id === parseInt(req.params.id, 10));
  if (!it) return res.status(404).json({ error: 'Not found' });
  res.json({ item: it });
});
app.post('/api/toolbox', auth, J, (req, res) => {
  const u = req.user, b = req.body || {};
  const kind = b.kind === 'script' ? 'script' : 'model', name = line(b.name, 40);
  if (!name) return res.status(400).json({ error: 'Name is required' });
  const mine = db.toolbox.filter((x) => x.creatorId === u.id);
  if (mine.length >= 60 && !isStaff(u)) return res.status(400).json({ error: 'You already published 60 toolbox items' });
  let data;
  if (kind === 'script') {
    const src = String((b.data && b.data.src) || '').slice(0, 20000);
    if (!src.trim()) return res.status(400).json({ error: 'The script is empty' });
    data = { src };
  } else {
    const raw = b.data && Array.isArray(b.data.parts) ? b.data.parts.slice(0, 300) : [];
    const clean = sanitizeMap({ parts: raw.filter((p) => p && p.t !== 'script') });
    if (!clean || !clean.map.parts.length) return res.status(400).json({ error: 'The model has no valid parts' });
    data = { parts: clean.map.parts };
  }
  const id = db.meta.nextToolboxId = (db.meta.nextToolboxId || 0) + 1;
  db.toolbox.push({ id, kind, name, data, creatorId: u.id, creatorName: u.username, created: now() });
  if (db.toolbox.length > 3000) db.toolbox.shift();
  markDirty(); res.json({ ok: true, id });
});
app.delete('/api/toolbox/:id', auth, (req, res) => {
  const i = db.toolbox.findIndex((x) => x.id === parseInt(req.params.id, 10));
  if (i < 0) return res.status(404).json({ error: 'Not found' });
  if (db.toolbox[i].creatorId !== req.user.id && !isStaff(req.user)) return res.status(403).json({ error: 'Not yours' });
  db.toolbox.splice(i, 1); markDirty(); res.json({ ok: true });
});

/* ---------- Жалобы (reports) ---------- */
const REPORT_KINDS = ['user', 'item', 'place', 'post'];
const REPORT_REASONS = ['Inappropriate content', 'Harassment or bullying', 'Cheating or exploiting', 'Scam', 'Spam', 'Other'];
app.post('/api/report', auth, J, (req, res) => {
  const b = req.body || {}, u = req.user;
  if (!REPORT_KINDS.includes(b.kind)) return res.status(400).json({ error: 'Bad report type' });
  if (!rl('report:' + u.id, 10, 3600000)) return res.status(429).json({ error: 'Too many reports. Try again later.' });
  const id = parseInt(b.targetId, 10);
  let label = '';
  if (b.kind === 'user') { const t = getUser(id); if (!t) return res.status(404).json({ error: 'User not found' }); if (t.id === u.id) return res.status(400).json({ error: 'You cannot report yourself' }); label = t.username; }
  else if (b.kind === 'item') { const a = db.assets[id]; if (!a) return res.status(404).json({ error: 'Item not found' }); label = a.name; }
  else if (b.kind === 'place') { const p = db.places[id]; if (!p) return res.status(404).json({ error: 'Place not found' }); label = p.name; }
  else { const p = db.posts.find((x) => x.id === id); if (!p) return res.status(404).json({ error: 'Thread not found' }); label = p.title; }
  const reason = REPORT_REASONS.includes(b.reason) ? b.reason : 'Other';
  if (db.reports.length >= 2000) db.reports.shift();
  db.reports.push({ id: db.meta.nextReportId = (db.meta.nextReportId || 0) + 1, kind: b.kind, targetId: id, label, reason, text: text(b.text, 500), by: u.id, byName: u.username, time: now(), resolved: false });
  markDirty(); res.json({ ok: true });
});
app.get('/api/admin/reports', adminOnly, (req, res) => {
  res.json(db.reports.slice().reverse().slice(0, 200));
});
app.post('/api/admin/report/resolve', adminOnly, J, (req, res) => {
  const r = db.reports.find((x) => x.id === parseInt((req.body || {}).id, 10));
  if (!r) return res.status(404).json({ error: 'Report not found' });
  if ((req.body || {}).remove) db.reports = db.reports.filter((x) => x !== r); else r.resolved = true;
  markDirty(); res.json({ ok: true });
});

/* ---------- Друзья ---------- */
function notifyUser(uid, ev, data) { const o = onlineUsers.get(uid); if (o) io.to(o.socketId).emit(ev, data); }
function friendView(u) { const st = statusOf(u); return { id: u.id, username: u.username, rank: rankOf(u), status: st.status, placeId: st.placeId || null }; }
const without = (arr, id) => arr.filter((x) => x !== id);
function makeFriends(a, b) {
  a.reqIn = without(a.reqIn, b.id); a.reqOut = without(a.reqOut, b.id); b.reqIn = without(b.reqIn, a.id); b.reqOut = without(b.reqOut, a.id);
  if (!a.friends.includes(b.id)) a.friends.push(b.id);
  if (!b.friends.includes(a.id)) b.friends.push(a.id);
  a.notices.push({ text: 'You and ' + b.username + ' are now friends!', time: now() });
  b.notices.push({ text: 'You and ' + a.username + ' are now friends!', time: now() });
  markDirty(); notifyUser(a.id, 'friendUpdate', { with: b.username }); notifyUser(b.id, 'friendUpdate', { with: a.username });
}
app.get('/api/friends', auth, (req, res) => {
  const u = req.user, list = (ids) => ids.map(getUser).filter(Boolean).map(friendView);
  res.json({ friends: list(u.friends), incoming: list(u.reqIn), outgoing: list(u.reqOut) });
});
app.post('/api/friends/request', auth, J, (req, res) => {
  const u = req.user, t = findUser((req.body || {}).target);
  if (!t) return res.status(404).json({ error: 'User not found' });
  if (t.id === u.id) return res.status(400).json({ error: 'You cannot add yourself' });
  if (u.friends.includes(t.id)) return res.status(400).json({ error: 'You are already friends' });
  if (u.reqOut.includes(t.id)) return res.status(400).json({ error: 'Request already sent' });
  if (!rl('freq:' + u.id, 20, 3600000)) return res.status(429).json({ error: 'Too many requests. Try later.' });
  if (u.reqIn.includes(t.id)) { makeFriends(u, t); return res.json({ ok: true, state: 'friends' }); }
  if (u.friends.length >= 200 || t.friends.length >= 200 || t.reqIn.length >= 100) return res.status(400).json({ error: 'Friend limit reached' });
  u.reqOut.push(t.id); t.reqIn.push(u.id);
  t.notices.push({ text: u.username + ' sent you a friend request!', time: now() });
  markDirty(); notifyUser(t.id, 'friendRequest', { from: friendView(u) });
  res.json({ ok: true, state: 'sent' });
});
app.post('/api/friends/accept', auth, J, (req, res) => {
  const u = req.user, t = getUser((req.body || {}).id);
  if (!t || !u.reqIn.includes(t.id)) return res.status(404).json({ error: 'No such request' });
  makeFriends(u, t); res.json({ ok: true });
});
app.post('/api/friends/decline', auth, J, (req, res) => {
  const u = req.user, t = getUser((req.body || {}).id);
  if (!t) return res.status(404).json({ error: 'User not found' });
  u.reqIn = without(u.reqIn, t.id); t.reqOut = without(t.reqOut, u.id); markDirty(); res.json({ ok: true });
});
app.post('/api/friends/cancel', auth, J, (req, res) => {
  const u = req.user, t = getUser((req.body || {}).id);
  if (!t) return res.status(404).json({ error: 'User not found' });
  u.reqOut = without(u.reqOut, t.id); t.reqIn = without(t.reqIn, u.id); markDirty(); res.json({ ok: true });
});
app.post('/api/friends/remove', auth, J, (req, res) => {
  const u = req.user, t = getUser((req.body || {}).id);
  if (!t) return res.status(404).json({ error: 'User not found' });
  u.friends = without(u.friends, t.id); t.friends = without(t.friends, u.id); markDirty(); res.json({ ok: true });
});

/* ---------- Каталог ---------- */
app.get('/api/catalog', optAuth, (req, res) => {
  const type = String(req.query.type || ''), q = String(req.query.q || '').trim().toLowerCase();
  const sort = String(req.query.sort || 'new');
  const page = Math.max(1, parseInt(req.query.page, 10) || 1), per = 24;
  let list = Object.values(db.assets).filter((a) => !a.offsale);
  if (ASSET_TYPES.includes(type)) list = list.filter((a) => a.type === type);
  if (q) list = list.filter((a) => a.name.toLowerCase().includes(q));
  if (req.query.creator) list = list.filter((a) => String(a.creatorId) === String(req.query.creator));
  if (sort === 'price') list.sort((a, b) => a.price - b.price || b.id - a.id);
  else if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
  else list.sort((a, b) => b.id - a.id);
  const own = req.user ? new Set(req.user.inventory) : new Set();
  res.json({
    total: list.length, page, per,
    items: list.slice((page - 1) * per, page * per).map((a) => Object.assign(assetSummary(a), { owned: own.has(a.id) }))
  });
});
app.get('/api/asset/:id', optAuth, (req, res) => {
  const a = db.assets[req.params.id];
  if (!a || (a.offsale && !(req.user && (isStaff(req.user) || req.user.inventory.includes(a.id))))) return res.status(404).json({ error: 'Not found' });
  res.json(Object.assign(assetSummary(a), { owned: !!(req.user && req.user.inventory.includes(a.id)) }));
});
app.get('/asset/:id/:kind(file|tex|thumb)', (req, res) => {
  const f = db.files[({ file: '', tex: 't', thumb: 'i' }[req.params.kind]) + req.params.id];
  if (!f) return res.status(404).end();
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.setHeader('Content-Disposition', 'inline');
  res.end(Buffer.from(f.b64, 'base64'));
});
app.post('/api/catalog/take', auth, J, (req, res) => {
  const u = req.user, a = db.assets[(req.body || {}).assetId];
  if (!a || a.offsale) return res.status(404).json({ error: 'Item not available' });
  if (u.inventory.includes(a.id)) return res.status(400).json({ error: 'You already own this item' });
  if (u.tix < a.price) return res.status(400).json({ error: 'Not enough Tix' });
  u.tix -= a.price; u.inventory.push(a.id); markDirty();
  res.json({ ok: true, tix: u.tix, item: assetSummary(a) });
});

function handleUpload(req, res, asAdmin) {
  const u = req.user, b = req.body || {};
  const type = String(b.type || '');
  if (!['hat', 'face', 'shirt', 'pants', 'tshirt'].includes(type)) return res.status(400).json({ error: 'Invalid asset type' });
  if (!asAdmin) {
    if (!rl('upload:' + u.id, 20, 86400000)) return res.status(429).json({ error: 'Daily upload limit reached' });
  }
  let buf;
  try { buf = Buffer.from(String(b.data || ''), 'base64'); } catch (e) { return res.status(400).json({ error: 'Bad file data' }); }
  if (!buf.length) return res.status(400).json({ error: 'Empty file' });
  if (db.meta.bytes + buf.length > MAX_DB_BYTES) return res.status(507).json({ error: 'Server storage is full' });
  let info, config = null;
  if (type === 'hat') {
    if (buf.length > 3 * 1024 * 1024) return res.status(400).json({ error: 'Model too large (max 3 MB)' });
    info = sniffModel(buf, b.fileName);
    if (!info) return res.status(400).json({ error: 'Hat must be a valid .obj or .glb file' });
    config = sanitizeHatConfig(b.config);
  } else {
    if (buf.length > 1024 * 1024) return res.status(400).json({ error: 'Image too large (max 1 MB)' });
    info = sniffImage(buf);
    if (!info) return res.status(400).json({ error: 'Image must be a valid .png or .jpg file' });
    if (info.w > 2048 || info.h > 2048) return res.status(400).json({ error: 'Image is too big (max 2048x2048)' });
  }
  let texInfo = null, texBuf = null, thumbBuf = null;
  if (type === 'hat') {
    if (b.texData) {
      try { texBuf = Buffer.from(String(b.texData), 'base64'); } catch (e) { return res.status(400).json({ error: 'Bad texture data' }); }
      texInfo = sniffImage(texBuf);
      if (!texInfo || texBuf.length > 1024 * 1024) return res.status(400).json({ error: 'Texture must be a .png or .jpg up to 1 MB' });
      if (texInfo.w > 2048 || texInfo.h > 2048) return res.status(400).json({ error: 'Texture is too big (max 2048x2048)' });
    }
    if (b.thumb) {
      try { thumbBuf = Buffer.from(String(b.thumb), 'base64'); } catch (e) { thumbBuf = null; }
      const ti = thumbBuf && sniffImage(thumbBuf);
      if (!ti || ti.mime !== 'image/png' || thumbBuf.length > 200 * 1024 || ti.w > 512 || ti.h > 512) thumbBuf = null;
    }
  }
  const creatorId = asAdmin ? ((findUser(b.asAccount) || u).id) : u.id;
  const a = createAsset({
    type, name: b.name, desc: b.desc, creatorId, price: asAdmin ? b.price : Math.min(clampNum(b.price, 0, 100, 0), 100),
    fileType: info.ext, mime: info.mime, buf, config, offsale: asAdmin ? (!!b.offsale || (!!b.rewardEpic && type === 'face')) : false
  });
  if (texBuf) { db.files['t' + a.id] = { mime: texInfo.mime, b64: texBuf.toString('base64') }; db.meta.bytes += texBuf.length; }
  if (thumbBuf) { db.files['i' + a.id] = { mime: 'image/png', b64: thumbBuf.toString('base64') }; db.meta.bytes += thumbBuf.length; }
  if (asAdmin && b.rewardEpic && type === 'face') { db.meta.epicFaceId = a.id; markDirty(); }
  const owner = getUser(creatorId); if (owner && !owner.inventory.includes(a.id)) owner.inventory.push(a.id);
  res.json({ ok: true, item: assetSummary(a) });
}
app.post('/api/upload', auth, JBIG, (req, res) => handleUpload(req, res, false));

/* ---------- Места (Games / Studio) ---------- */
function placeSummary(p) {
  const c = getUser(p.creatorId), room = rooms.get(p.id);
  return {
    id: p.id, name: p.name, desc: p.desc, creatorId: p.creatorId, creatorName: c ? c.username : '?',
    visits: p.visits || 0, online: room ? room.players.size : 0, official: !!p.official, created: p.created,
    updated: p.updated || p.created
  };
}
app.get('/api/places', (req, res) => {
  const list = Object.values(db.places).map(placeSummary);
  list.sort((a, b) => (b.official - a.official) || b.online - a.online || b.visits - a.visits);
  res.json(list);
});
app.get('/api/places/:id', (req, res) => {
  const p = db.places[req.params.id];
  if (!p) return res.status(404).json({ error: 'Place not found' });
  res.json(placeSummary(p));
});
app.get('/api/places/:id/map', auth, (req, res) => {
  const p = db.places[req.params.id];
  if (!p || p.builtinMap) return res.status(404).json({ error: 'No editable map' });
  if (p.creatorId !== req.user.id && !isStaff(req.user)) return res.status(403).json({ error: 'Not your place' });
  res.json({ id: p.id, name: p.name, desc: p.desc, map: p.map });
});
app.get('/api/myplaces', auth, (req, res) => {
  res.json(Object.values(db.places).filter((p) => p.creatorId === req.user.id && !p.builtinMap).map(placeSummary));
});
app.post('/api/places', auth, JMED, (req, res) => {
  const u = req.user, b = req.body || {};
  if (!rl('publish:' + u.id, 20, 3600000)) return res.status(429).json({ error: 'Slow down' });
  const clean = sanitizeMap(b.map);
  if (!clean) return res.status(400).json({ error: 'Invalid or too large map' });
  const name = line(b.name, 60);
  if (!name) return res.status(400).json({ error: 'Place name is required' });
  let p = b.id ? db.places[b.id] : null;
  if (p) {
    if (p.builtinMap || (p.creatorId !== u.id && !isStaff(u))) return res.status(403).json({ error: 'You cannot edit this place' });
  } else {
    const mine = Object.values(db.places).filter((x) => x.creatorId === u.id).length;
    if (mine >= 10 && !isStaff(u)) return res.status(400).json({ error: 'Place limit reached (10)' });
    p = { id: db.meta.nextPlaceId++, creatorId: u.id, created: now(), visits: 0, builtinMap: null, official: false };
    db.places[p.id] = p;
  }
  p.name = name; p.desc = text(b.desc, 500); p.map = clean.map; p.spawns = clean.spawns; p.voidY = clean.voidY; p.updated = now();
  markDirty(); res.json({ ok: true, place: placeSummary(p) });
});
app.delete('/api/places/:id', auth, (req, res) => {
  const p = db.places[req.params.id];
  if (!p || p.id === ARENA_ID) return res.status(404).json({ error: 'Not found' });
  if (p.creatorId !== req.user.id && !isStaff(req.user)) return res.status(403).json({ error: 'Not your place' });
  delete db.places[p.id]; markDirty(); res.json({ ok: true });
});

/* ---------- Forum ---------- */
app.get('/api/forum', (req, res) => {
  res.json(db.posts.slice(0, 100).map((p) => {
    const a = getUser(p.authorId);
    return { id: p.id, title: p.title, authorId: p.authorId, author: a ? a.username : '?', color: a ? nickColorFor(a) : '#000', time: p.time, replies: p.replies.length, last: p.last };
  }));
});
app.get('/api/forum/:id', (req, res) => {
  const p = db.posts.find((x) => x.id === Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Thread not found' });
  const nm = (id) => { const a = getUser(id); return { author: a ? a.username : '?', color: a ? nickColorFor(a) : '#000' }; };
  res.json({
    id: p.id, title: p.title, authorId: p.authorId, time: p.time, body: p.body, ...nm(p.authorId),
    replies: p.replies.map((r) => Object.assign({ authorId: r.authorId, body: r.body, time: r.time }, nm(r.authorId)))
  });
});
app.post('/api/forum', auth, J, (req, res) => {
  if (!rl('forum:' + req.user.id, 3, 60000)) return res.status(429).json({ error: 'Slow down' });
  const b = req.body || {}, title = line(b.title, 80), body = text(b.body, 2000);
  if (!title || !body) return res.status(400).json({ error: 'Title and message are required' });
  const p = { id: db.meta.nextPostId++, authorId: req.user.id, title, body, time: now(), last: now(), replies: [] };
  db.posts.unshift(p);
  if (db.posts.length > 500) db.posts.length = 500;
  markDirty(); res.json({ ok: true, id: p.id });
});
app.post('/api/forum/:id/reply', auth, J, (req, res) => {
  const p = db.posts.find((x) => x.id === Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'Thread not found' });
  if (!rl('freply:' + req.user.id, 6, 60000)) return res.status(429).json({ error: 'Slow down' });
  const body = text((req.body || {}).body, 1500);
  if (!body) return res.status(400).json({ error: 'Empty reply' });
  if (p.replies.length >= 300) return res.status(400).json({ error: 'Thread is full' });
  p.replies.push({ authorId: req.user.id, body, time: now() }); p.last = now();
  db.posts.sort((a, b) => b.last - a.last);
  markDirty(); res.json({ ok: true });
});
app.delete('/api/forum/:id', adminOnly, (req, res) => {
  db.posts = db.posts.filter((x) => x.id !== Number(req.params.id)); markDirty(); res.json({ ok: true });
});

/* ---------- Админ-панель (только Builderman / creator) ---------- */
app.get('/api/admin/users', adminOnly, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  let list = Object.values(db.users);
  if (q) list = list.filter((u) => u.usernameLower.includes(q) || String(u.id) === q.replace('#', ''));
  res.json(list.slice(0, 100).map((u) => ({
    id: u.id, username: u.username, tix: u.tix, creator: u.creator, rank: rankOf(u), joinDate: u.joinDate, days: accountAgeDays(u),
    referrals: u.referrals.length, badges: u.badges.map((b) => b.key)
  })));
});
app.post('/api/admin/set-rank', creatorOnly, J, (req, res) => {
  const b = req.body || {}, t = findUser(b.target);
  if (!t) return res.status(404).json({ error: 'User not found' });
  if (t.id === 1) return res.status(400).json({ error: 'Builderman is always Creator' });
  const r = String(b.rank || '');
  if (!['creator', 'admin', 'user'].includes(r)) return res.status(400).json({ error: 'Rank must be creator, admin or user' });
  t.creator = r === 'creator'; t.admin = r === 'admin';
  if (r !== 'user') awardBadge(t, 'admin');
  t.notices.push({ text: 'Your rank is now: ' + (r === 'user' ? 'Member' : r) + '.', time: now() });
  markDirty(); res.json({ ok: true, rank: rankOf(t) });
});
app.post('/api/admin/give-tix', adminOnly, J, (req, res) => {
  const b = req.body || {}, t = findUser(b.target);
  if (!t) return res.status(404).json({ error: 'User not found' });
  const amt = Math.floor(clampNum(b.amount, -1e9, 1e9, 0));
  t.tix = Math.max(0, Math.min(2e9, t.tix + amt));
  t.notices.push({ text: 'An administrator gave you ' + amt + ' Tix.', time: now() });
  markDirty(); res.json({ ok: true, user: t.username, tix: t.tix });
  const o = onlineUsers.get(t.id); if (o) io.to(o.socketId).emit('tixAward', { amount: amt, reason: 'ADMIN' });
});
app.post('/api/admin/give-item', adminOnly, J, (req, res) => {
  const b = req.body || {}, t = findUser(b.target), a = db.assets[b.assetId];
  if (!t || !a) return res.status(404).json({ error: 'User or item not found' });
  giveItem(t, a.id);
  t.notices.push({ text: 'You received "' + a.name + '" from an administrator.', time: now() });
  markDirty(); res.json({ ok: true });
});
app.post('/api/admin/give-badge', adminOnly, J, (req, res) => {
  const b = req.body || {}, t = findUser(b.target);
  if (!t || !BADGES[b.badge]) return res.status(404).json({ error: 'User or badge not found' });
  awardBadge(t, b.badge); res.json({ ok: true });
});
app.post('/api/admin/simulate-veteran', adminOnly, J, (req, res) => {
  const b = req.body || {}, t = findUser(b.target);
  if (!t) return res.status(404).json({ error: 'User not found' });
  t.vetOffsetDays = Math.floor(clampNum(b.days, 0, 5000, 365));
  const got = refreshBadges(t); markDirty();
  res.json({ ok: true, days: accountAgeDays(t), awarded: got });
});
app.post('/api/admin/publish', adminOnly, JBIG, (req, res) => handleUpload(req, res, true));
app.get('/api/admin/assets', adminOnly, (req, res) => {
  res.json(Object.values(db.assets).sort((a, b) => b.id - a.id).slice(0, 300).map(assetSummary));
});
app.delete('/api/admin/asset/:id', adminOnly, (req, res) => {
  const a = db.assets[req.params.id];
  if (!a) return res.status(404).json({ error: 'Not found' });
  if (a.builtin === 'face_default') return res.status(400).json({ error: 'The default face is required and cannot be deleted' });
  if (a.builtin && !db.meta.removedBuiltins.includes(a.builtin)) db.meta.removedBuiltins.push(a.builtin);
  if (db.meta.epicFaceId === a.id) db.meta.epicFaceId = null;
  [a.id, 't' + a.id, 'i' + a.id].forEach((k) => { if (db.files[k]) { db.meta.bytes -= Math.floor(db.files[k].b64.length * 0.75); delete db.files[k]; } });
  delete db.assets[a.id];
  Object.values(db.users).forEach((u) => {
    u.inventory = u.inventory.filter((i) => i !== a.id);
    const av = u.avatar;
    av.hats = av.hats.filter((i) => i !== a.id);
    ['face', 'shirt', 'pants', 'tshirt'].forEach((k) => { if (av[k] === a.id) av[k] = k === 'face' ? defaultFaceId() : null; });
  });
  markDirty(); res.json({ ok: true });
});
app.get('/api/admin/storage', adminOnly, (req, res) => res.json({
  mode: MONGODB_URI ? 'mongodb' : 'file', lastSaveAt, error: lastSaveErr, dirty,
  users: Object.keys(db.users || {}).length }));
app.get('/api/admin/backup', creatorOnly, (req, res) => {
  saveNow();
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="oldblox-backup-' + todayKey() + '.json"');
  res.end(JSON.stringify(db));
});
app.post('/api/admin/restore', creatorOnly, JHUGE, async (req, res) => {
  try {
    const nd = req.body;
    if (!nd || typeof nd !== 'object' || !nd.users || !nd.users['1'] || !nd.meta || !nd.assets) {
      return res.status(400).json({ error: 'Invalid backup file' });
    }
    const keepSessions = db.sessions;
    db = nd; normalizeDb();
    db.sessions = Object.assign({}, db.sessions, keepSessions);
    await seed(); if (mongoStore) await mongoStore.resetFiles(); await saveNow();
    res.json({ ok: true, users: Object.keys(db.users).length, assets: Object.keys(db.assets).length, places: Object.keys(db.places).length });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Restore failed' }); }
});

/* ---------- Статика + SPA ---------- */
app.use(express.static(path.join(__dirname, 'public')));
app.get(/^\/(?!api|asset|socket\.io).*/, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

/* =====================================================================
   МУЛЬТИПЛЕЕР: КОМНАТЫ ПО ПЛЕЙСАМ
===================================================================== */
const MAX_HP = 100;
const RESPAWN_MS = 5000;
const WALL_LIFETIME_MS = 12000;
const MAX_PLAYERS = 24;
const DAMAGE = { swing: 25, lunge: 45 };
const RANGE = { swing: 8, lunge: 10 };
const CD = { swing: 350, lunge: 900, wall: 1200, cola: 3000, chat: 400 };
const PROJ = {
  ball: { dmg: 20, cd: 700, life: 8000 },
  paint: { dmg: 15, cd: 350, life: 5000 },
  rocket: { dmg: 50, cd: 3000, life: 8000, radius: 12 }
};
const rooms = new Map(); // placeId -> room

function getRoom(place) {
  let r = rooms.get(place.id);
  if (!r) {
    r = { id: place.id, players: new Map(), walls: new Map(), projs: new Map(), seq: 1, wallSeq: 1 };
    rooms.set(place.id, r);
  }
  return r;
}
const roomName = (room) => 'p' + room.id;
const emitRoom = (room, ev, data) => io.to(roomName(room)).emit(ev, data);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function publicPlayer(p) {
  return {
    id: p.id, uid: p.uid, name: p.name, nickColor: p.nickColor, creator: p.creator, rank: p.rank, avatar: p.avatar,
    pos: p.pos, rot: p.rot, anim: p.anim, hold: p.hold, hp: p.hp, dead: p.dead, tix: p.user.tix, kos: p.kos, wos: p.wos
  };
}
function leaderboard(room) {
  return [...room.players.values()]
    .map((p) => ({ id: p.id, uid: p.uid, name: p.name, rank: p.rank, nickColor: p.nickColor, tix: p.user.tix, kos: p.kos, wos: p.wos }))
    .sort((a, b) => b.kos - a.kos || b.tix - a.tix);
}
const sendBoard = (room) => emitRoom(room, 'leaderboard', leaderboard(room));

function cooldownOk(p, key, ms) {
  const t = now(); if (t - (p.cd[key] || 0) < ms) return false;
  p.cd[key] = t; return true;
}

function awardKo(room, killer, victim) {
  killer.kos += 1;
  const u = killer.user;
  u.stats.kos += 1; u.tix += 5;
  io.to(killer.id).emit('tixAward', { amount: 5, reason: 'KO' });
  if (room.id === ARENA_ID) {
    u.stats.arenaKos += 1;
    for (const [key, need] of COMBAT) {
      if (u.stats.arenaKos >= need && awardBadge(u, key)) io.to(killer.id).emit('badge', { key, name: BADGES[key].name });
    }
  }
  markDirty();
}

function killPlayer(room, victim, killer) {
  if (victim.dead) return;
  victim.dead = true; victim.hp = 0; victim.wos += 1; victim.user.stats.wos += 1;
  let killerId = null;
  if (killer && killer.id !== victim.id && room.players.has(killer.id)) { awardKo(room, killer, victim); killerId = killer.id; }
  markDirty();
  emitRoom(room, 'playerDied', { id: victim.id, killerId });
  sendBoard(room);
  victim.respawnTimer = setTimeout(() => respawn(room, victim.id), RESPAWN_MS);
}
function respawn(room, id) {
  const p = room.players.get(id); if (!p) return;
  const sp = room.spawns[Math.floor(Math.random() * room.spawns.length)];
  p.dead = false; p.hp = MAX_HP; p.pos = [sp[0], sp[1], sp[2]]; p.respawnTimer = null; p.hold = 0;
  emitRoom(room, 'respawn', { id: p.id, pos: p.pos, hp: p.hp });
}
function damage(room, victim, attacker, amount) {
  if (!victim || victim.dead || victim.id === attacker.id) return;
  victim.hp = Math.max(0, victim.hp - amount);
  emitRoom(room, 'hpUpdate', { id: victim.id, hp: victim.hp, hitBy: attacker.id });
  if (victim.hp <= 0) killPlayer(room, victim, attacker);
}

function leaveRoom(socket) {
  const room = socket.data.room; if (!room) return;
  const p = room.players.get(socket.id);
  socket.leave(roomName(room));
  socket.data.room = null;
  if (!p) return;
  if (p.respawnTimer) clearTimeout(p.respawnTimer);
  room.players.delete(socket.id);
  const o = onlineUsers.get(p.uid); if (o && o.socketId === socket.id) onlineUsers.delete(p.uid);
  emitRoom(room, 'playerLeft', { id: socket.id });
  sendBoard(room);
  if (!room.players.size) {
    room.walls.forEach((w) => clearTimeout(w.timer));
    rooms.delete(room.id);
  }
}

io.use((socket, next) => {
  const u = userFromToken(socket.handshake.auth && socket.handshake.auth.token);
  if (!u) return next(new Error('auth'));
  socket.data.uid = u.id; next();
});

io.on('connection', (socket) => {
  const user = getUser(socket.data.uid);
  if (!user) return socket.disconnect(true);

  socket.on('joinPlace', (data, ack) => {
    ack = typeof ack === 'function' ? ack : () => {};
    if (socket.data.room) leaveRoom(socket);
    const place = db.places[Number((data || {}).placeId)];
    if (!place) return ack({ error: 'Place not found' });
    const room = getRoom(place);
    if (room.players.size >= MAX_PLAYERS) return ack({ error: 'Server is full' });

    // один аккаунт — одно подключение
    const prev = onlineUsers.get(user.id);
    if (prev && prev.socketId !== socket.id) {
      const ps = io.sockets.sockets.get(prev.socketId);
      if (ps) { ps.emit('kicked', { reason: 'You joined from another location.' }); leaveRoom(ps); }
    }

    room.spawns = (place.spawns && place.spawns.length) ? place.spawns : [[0, 10, 0]];
    room.voidY = typeof place.voidY === 'number' ? place.voidY : -50;
    room.gears = new Set(place.map && Array.isArray(place.map.gears) ? place.map.gears : [1, 2, 3, 4, 5, 6]);
    const sp = room.spawns[Math.floor(Math.random() * room.spawns.length)];
    const p = {
      id: socket.id, uid: user.id, user, name: user.username, nickColor: nickColorFor(user), creator: user.creator, rank: rankOf(user),
      avatar: renderAvatar(user), pos: [sp[0], sp[1], sp[2]], rot: 0, anim: 'idle', hold: 0,
      hp: MAX_HP, dead: false, kos: 0, wos: 0, cd: {}, respawnTimer: null, lastState: 0
    };
    room.players.set(socket.id, p);
    socket.data.room = room;
    socket.join(roomName(room));
    onlineUsers.set(user.id, { socketId: socket.id, placeId: place.id });

    const lastVisit = user.visits[place.id] || 0;
    if (now() - lastVisit > 600000) { user.visits[place.id] = now(); place.visits = (place.visits || 0) + 1; markDirty(); }

    ack({ ok: true });
    socket.emit('init', {
      id: socket.id, uid: user.id, maxHp: MAX_HP, self: publicPlayer(p),
      place: { id: place.id, name: place.name, builtinMap: place.builtinMap || null, map: place.map || null, voidY: room.voidY },
      players: [...room.players.values()].filter((o) => o.id !== p.id).map(publicPlayer),
      walls: [...room.walls.values()].map((w) => ({ id: w.id, owner: w.owner, pos: w.pos, rot: w.rot }))
    });
    socket.to(roomName(room)).emit('playerJoined', publicPlayer(p));
    sendBoard(room);
  });

  socket.on('leavePlace', () => leaveRoom(socket));

  const ctx = () => {
    const room = socket.data.room; if (!room) return null;
    const p = room.players.get(socket.id); return p ? { room, p } : null;
  };

  socket.on('state', (s) => {
    const c = ctx(); if (!c || c.p.dead || !s || !Array.isArray(s.pos)) return;
    const { room, p } = c, t = now();
    if (t - p.lastState < 20) return; p.lastState = t;
    p.pos = [clampNum(s.pos[0], -4000, 4000), clampNum(s.pos[1], -3000, 3000), clampNum(s.pos[2], -4000, 4000)];
    p.rot = clampNum(s.rot, -1000, 1000);
    p.anim = ['idle', 'walk', 'jump'].includes(s.anim) ? s.anim : 'idle';
    p.hold = Math.floor(clampNum(s.hold, 0, 6, 0));
    socket.volatile.to(roomName(room)).emit('state', { id: p.id, pos: p.pos, rot: p.rot, anim: p.anim, hold: p.hold });
    if (p.pos[1] < room.voidY) { p.hp = 0; emitRoom(room, 'hpUpdate', { id: p.id, hp: 0, hitBy: null }); killPlayer(room, p, null); }
  });

  socket.on('reset', () => {
    const c = ctx(); if (!c || c.p.dead) return;
    c.p.hp = 0; emitRoom(c.room, 'hpUpdate', { id: c.p.id, hp: 0, hitBy: null }); killPlayer(c.room, c.p, null);
  });

  socket.on('attack', (d) => {
    const c = ctx(); if (!c || c.p.dead || !d) return;
    const { room, p } = c, type = d.type === 'lunge' ? 'lunge' : 'swing';
    if (room.gears && !room.gears.has(1)) return;
    if (!cooldownOk(p, type, CD[type])) return;
    emitRoom(room, 'attack', { id: p.id, type });
    for (const t of room.players.values()) {
      if (t.id !== p.id && !t.dead && dist3(p.pos, t.pos) <= RANGE[type]) damage(room, t, p, DAMAGE[type]);
    }
  });

  // Снаряды: ball (Superball), paint (Paintball Gun), rocket (Rocket Launcher)
  socket.on('fire', (d) => {
    const c = ctx(); if (!c || c.p.dead || !d || !PROJ[d.kind] || !Array.isArray(d.pos) || !Array.isArray(d.vel)) return;
    const { room, p } = c, cfg = PROJ[d.kind];
    if (room.gears && !room.gears.has({ ball: 2, paint: 5, rocket: 6 }[d.kind])) return;
    if (!cooldownOk(p, 'fire_' + d.kind, cfg.cd)) return;
    const id = room.seq++;
    room.projs.set(id, { id, kind: d.kind, owner: p.id, t: now(), hit: new Set(), boomed: false });
    setTimeout(() => room.projs.delete(id), cfg.life + 1000);
    emitRoom(room, 'projectile', {
      id, kind: d.kind, owner: p.id,
      pos: d.pos.slice(0, 3).map((v) => clampNum(v, -4000, 4000)),
      vel: d.vel.slice(0, 3).map((v) => clampNum(v, -300, 300))
    });
  });
  socket.on('projHit', (d) => {
    const c = ctx(); if (!c || c.p.dead || !d) return;
    const { room, p } = c, pr = room.projs.get(d.id);
    if (!pr || pr.owner !== p.id || pr.kind === 'rocket' || now() - pr.t > PROJ[pr.kind].life) return;
    const t = room.players.get(d.target);
    if (!t || t.dead || pr.hit.has(t.id) || dist3(p.pos, t.pos) > 160) return;
    pr.hit.add(t.id);
    damage(room, t, p, PROJ[pr.kind].dmg);
  });
  socket.on('rocketBoom', (d) => {
    const c = ctx(); if (!c || !d || !Array.isArray(d.pos)) return;
    const { room, p } = c, pr = room.projs.get(d.id);
    if (!pr || pr.owner !== p.id || pr.kind !== 'rocket' || pr.boomed || now() - pr.t > PROJ.rocket.life) return;
    const pos = d.pos.slice(0, 3).map((v) => clampNum(v, -4000, 4000));
    if (dist3(p.pos, pos) > 400) return;
    pr.boomed = true;
    emitRoom(room, 'explosion', { id: pr.id, pos });
    for (const w of Array.from(room.walls.values())) {
      if (dist3(w.pos, pos) < 12) { clearTimeout(w.timer); room.walls.delete(w.id); emitRoom(room, 'wallRemoved', { id: w.id, broken: true }); }
    }
    const R = PROJ.rocket.radius;
    for (const t of room.players.values()) {
      if (t.id === p.id || t.dead) continue;
      const dd = dist3([t.pos[0], t.pos[1] + 2.5, t.pos[2]], pos);
      if (dd < R) damage(room, t, p, Math.max(10, Math.round(PROJ.rocket.dmg * (1 - dd / R))));
    }
  });

  socket.on('buildWall', (d) => {
    const c = ctx(); if (!c || c.p.dead || !d || !Array.isArray(d.pos)) return;
    const { room, p } = c;
    if (room.gears && !room.gears.has(3)) return;
    if (!cooldownOk(p, 'wall', CD.wall)) return;
    const own = [...room.walls.values()].filter((w) => w.owner === p.id);
    if (own.length >= 3) {
      clearTimeout(own[0].timer); room.walls.delete(own[0].id); emitRoom(room, 'wallRemoved', { id: own[0].id });
    }
    const id = room.wallSeq++;
    const w = { id, owner: p.id, pos: d.pos.slice(0, 3).map((v) => clampNum(v, -4000, 4000)), rot: Math.abs(Number(d.rot)) > 1 ? Math.PI / 2 : 0 };
    w.timer = setTimeout(() => { room.walls.delete(id); emitRoom(room, 'wallRemoved', { id }); }, WALL_LIFETIME_MS);
    room.walls.set(id, w);
    emitRoom(room, 'wallBuilt', { id, owner: p.id, pos: w.pos, rot: w.rot });
  });

  socket.on('cola', () => {
    const c = ctx(); if (!c || c.p.dead) return;
    const { room, p } = c;
    if (room.gears && !room.gears.has(4)) return;
    if (!cooldownOk(p, 'cola', CD.cola)) return;
    p.hp = Math.min(MAX_HP, p.hp + 30);
    emitRoom(room, 'cola', { id: p.id });
    emitRoom(room, 'hpUpdate', { id: p.id, hp: p.hp, hitBy: null });
  });

  socket.on('chat', (t) => {
    const c = ctx(); if (!c) return;
    const { room, p } = c, msg = line(t, 100);
    if (!msg || !cooldownOk(p, 'chat', CD.chat)) return;
    emitRoom(room, 'chat', { id: p.id, uid: p.uid, name: p.name, rank: p.rank, nickColor: p.nickColor, text: msg });
  });

  socket.on('disconnect', () => leaveRoom(socket));
});

setInterval(() => { rooms.forEach((r) => { if (r.players.size) sendBoard(r); }); }, 5000);

/* =====================================================================
   СТАРТ
===================================================================== */
(async () => {
  await initStorage();
  await loadDb();
  await seed();
  await saveNow();
  server.listen(PORT, () => console.log('OLDBLOX server on port ' + PORT));
})().catch((e) => { console.error('Boot failed', e); process.exit(1); });
