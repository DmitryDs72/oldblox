'use strict';
/* ===================================================================
   OLDBLOX server — Express + Socket.io + JSON database
   Env: PORT, DATA_DIR (папка для database.json, напр. Render Disk),
        BUILDERMAN_PASSWORD / OLDBLOX_PASSWORD (пароль при первом создании, по умолчанию "123"),
        REF_UNIQUE_IP=1 (считать рефералов только с уникальных IP)

   Контракт Socket.io (для game.js):
   client -> server: auth(token), joinPlace({placeId}), leavePlace, state{pos,rot,anim,hold},
     attack{type:'swing'|'lunge'}, throwBall{pos,vel}, shoot{pos,vel}, rocket{pos,vel},
     projHit{projId,target}, rocketBoom{projId,pos}, buildWall{pos,rot}, cola, chat(text), reset
   server -> client: init, playerJoined, playerLeft, state, attack, projectile, explosion,
     wallBuilt, wallRemoved, cola, hpUpdate, playerDied, respawn, tixAward, tix, badge,
     chat, leaderboard, kicked
   Идентификатор игрока в комнате = socket.id.
   builtin-ключи предметов: hats(domino,valkyrie,fedora,cap,shades,hardhat),
     faces(default,epic,chill,stitch,skeptical), tshirts(R,cola,radiation,skull),
     shirts(shirt_red,shirt_stripes,shirt_green), pants(pants_blue,pants_black,pants_khaki),
     gears(sword,superball,trowel,cola,paintball,rocket)
=================================================================== */
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || __dirname;
const DB_FILE = path.join(DATA_DIR, 'database.json');
const REF_UNIQUE_IP = process.env.REF_UNIQUE_IP === '1';
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { /* ignore */ }

/* ---------------------------------------------------------------
   КОНСТАНТЫ
--------------------------------------------------------------- */
const CREATOR_COLOR = '#FFFF00';
const NICK_COLORS = ['#ff0000', '#0000ff', '#00b000', '#8a2be2', '#ff8c00'];
const DAILY_TIX = 10;
const KO_TIX = 5;
const SESSION_MS = 30 * 24 * 3600 * 1000;
const ARENA_PLACE_ID = 1;
const MAX_IMG_BYTES = 1024 * 1024;
const MAX_MODEL_BYTES = 4 * 1024 * 1024;

const PALETTE = [
  { name: 'Bright yellow', hex: '#f5cd30' }, { name: 'Bright blue', hex: '#0d69ac' },
  { name: 'Br. yellowish green', hex: '#a4bd47' }, { name: 'Bright red', hex: '#c4281c' },
  { name: 'White', hex: '#f2f3f3' }, { name: 'Really black', hex: '#111111' },
  { name: 'Nougat', hex: '#cc8e69' }, { name: 'Medium stone grey', hex: '#a3a2a5' },
  { name: 'Bright orange', hex: '#da8541' }, { name: 'Bright violet', hex: '#6b327c' },
  { name: 'Dark green', hex: '#287f47' }, { name: 'Reddish brown', hex: '#694028' },
  { name: 'Dark stone grey', hex: '#635f62' }, { name: 'Medium blue', hex: '#6e99ca' },
  { name: 'Br. green', hex: '#4b974b' }, { name: 'Hot pink', hex: '#ff66cc' }
];
const PALETTE_HEX = new Set(PALETTE.map((p) => p.hex));
const BODY_PARTS = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
const DEFAULT_COLORS = {
  head: '#f5cd30', torso: '#0d69ac', leftArm: '#f5cd30', rightArm: '#f5cd30', leftLeg: '#a4bd47', rightLeg: '#a4bd47'
};
const ITEM_TYPES = ['hat', 'face', 'shirt', 'pants', 'tshirt', 'gear'];
const GEARS = ['sword', 'superball', 'trowel', 'cola', 'paintball', 'rocket'];
const DEFAULT_GEARS = ['sword', 'superball', 'trowel', 'cola'];

const BADGES = {
  admin: { name: 'Administrator / Creator', cat: 'oldblox', icon: 'admin', desc: 'Official OLDBLOX Administrator and Creator.' },
  veteran: { name: 'Veteran', cat: 'oldblox', icon: 'veteran', desc: 'Awarded to accounts that are at least one year old.' },
  inviter: { name: 'Inviter / Ambassador', cat: 'oldblox', icon: 'inviter', desc: 'Invited 3 friends to OLDBLOX.' },
  combat_initiation: { name: 'Combat Initiation', cat: 'player', icon: 'combat1', desc: 'Knocked out 10 players on Sword Arena.', ko: 10 },
  warrior: { name: 'Warrior', cat: 'player', icon: 'combat2', desc: 'Knocked out 100 players on Sword Arena.', ko: 100 },
  bloxxer: { name: 'Bloxxer', cat: 'player', icon: 'combat3', desc: 'Knocked out 1000 players on Sword Arena.', ko: 1000 }
};

const SEED_ITEMS = [
  ['hat', 'domino', 'Domino Crown', 100], ['hat', 'valkyrie', 'Valkyrie Helm', 75], ['hat', 'fedora', 'Bluesteel Fedora', 25],
  ['hat', 'cap', 'Red Baseball Cap', 0], ['hat', 'shades', 'Classic Shades', 10], ['hat', 'hardhat', 'Builders Club Hard Hat', 0],
  ['face', 'default', 'Default Face', 0], ['face', 'chill', 'Chill', 0], ['face', 'stitch', 'Stitchface', 0],
  ['face', 'skeptical', 'Skeptical', 0], ['face', 'epic', 'Epic Face', 0, true],
  ['tshirt', 'R', 'Classic R', 0], ['tshirt', 'cola', 'Bloxy Cola', 0], ['tshirt', 'radiation', 'Radiation Sign', 0], ['tshirt', 'skull', 'Skull', 0],
  ['shirt', 'shirt_red', 'Red Long Sleeve', 0], ['shirt', 'shirt_stripes', 'Striped Shirt', 0], ['shirt', 'shirt_green', 'Green Shirt', 0],
  ['pants', 'pants_blue', 'Blue Jeans', 0], ['pants', 'pants_black', 'Black Pants', 0], ['pants', 'pants_khaki', 'Khaki Pants', 0],
  ['gear', 'sword', 'Linked Sword', 0], ['gear', 'superball', 'Superball', 0], ['gear', 'trowel', 'Trowel', 0],
  ['gear', 'cola', 'Bloxy Cola', 0], ['gear', 'paintball', 'Paintball Gun', 50], ['gear', 'rocket', 'Rocket Launcher', 150]
];

const ARENA_SPAWNS = [[0, 3, 0], [8, 3, 6], [-8, 3, 6], [8, 3, -6], [-8, 3, -6], [0, 3, 12], [0, 3, -12]];
const MAX_HP = 100, RESPAWN_MS = 5000, WALL_LIFETIME_MS = 12000, PROJ_LIFETIME_MS = 8000;
const DAMAGE = { swing: 25, lunge: 45, superball: 20, paintball: 12 };
const SWORD_RANGE = { swing: 8, lunge: 10 };
const COOLDOWN = { swing: 350, lunge: 900, superball: 700, paintball: 250, rocket: 1500, wall: 1200, cola: 3000, chat: 400 };
const ROCKET_RADIUS = 14;

/* ---------------------------------------------------------------
   БАЗА ДАННЫХ (JSON + автосохранение)
--------------------------------------------------------------- */
let db = null, dirty = false, saveTimer = null;

function freshDb() {
  return {
    meta: { nextUserId: 1, nextItemId: 1, nextAssetId: 1, nextPlaceId: 1, nextPostId: 1, nextWallId: 1, version: 2 },
    users: {}, items: {}, assets: {}, places: {}, posts: {}, sessions: {}
  };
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
function saveNow() {
  try {
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DB_FILE);
    dirty = false;
  } catch (e) { console.error('DB save failed:', e.message); }
}
function markDirty() {
  dirty = true;
  if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = null; if (dirty) saveNow(); }, 1500);
}
setInterval(() => { if (dirty) saveNow(); }, 30000);
['SIGTERM', 'SIGINT'].forEach((sig) => process.on(sig, () => { saveNow(); process.exit(0); }));

/* ---------------------------------------------------------------
   УТИЛИТЫ
--------------------------------------------------------------- */
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };
const nowIso = () => new Date().toISOString();
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const clampNum = (v, min, max, def = 0) => { v = Number(v); return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def; };
const hexOk = (s) => typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s);
const cleanText = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

function hashPass(p) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(p, salt, 32).toString('hex');
}
function checkPass(p, stored) {
  try {
    const [salt, h] = String(stored).split(':');
    const c = crypto.scryptSync(String(p), salt, 32);
    return crypto.timingSafeEqual(c, Buffer.from(h, 'hex'));
  } catch (e) { return false; }
}

const rateMap = new Map();
function rate(key, limit, windowMs) {
  const t = Date.now();
  const arr = (rateMap.get(key) || []).filter((x) => t - x < windowMs);
  if (arr.length >= limit) { rateMap.set(key, arr); return false; }
  arr.push(t); rateMap.set(key, arr); return true;
}
setInterval(() => {
  const t = Date.now();
  for (const [k, arr] of rateMap) { if (!arr.length || t - arr[arr.length - 1] > 3600000) rateMap.delete(k); }
}, 600000);

/* ---------------------------------------------------------------
   ПРЕДМЕТЫ / ПОЛЬЗОВАТЕЛИ / СИД
--------------------------------------------------------------- */
function findBuiltin(type, key) {
  for (const id in db.items) { const it = db.items[id]; if (it.type === type && it.builtin === key) return it; }
  return null;
}
function createItem(o) {
  const id = db.meta.nextItemId++;
  const it = {
    id, type: o.type, name: o.name, desc: o.desc || '', creatorId: o.creatorId, price: o.price || 0,
    builtin: o.builtin || null, assetId: o.assetId || null, model: o.model || null,
    exclusive: !!o.exclusive, offSale: false, sales: 0, created: nowIso()
  };
  db.items[id] = it;
  return it;
}
function defaultAvatar() {
  return { colors: Object.assign({}, DEFAULT_COLORS), hats: [], face: null, shirt: null, pants: null, tshirt: null };
}
function addInventory(user, itemId) {
  if (!user.inventory.includes(itemId)) { user.inventory.push(itemId); return true; }
  return false;
}
function createUser(username, password, opts) {
  opts = opts || {};
  const id = opts.id || db.meta.nextUserId;
  db.meta.nextUserId = Math.max(db.meta.nextUserId, id + 1);
  const u = {
    id, username, usernameLower: username.toLowerCase(), pass: hashPass(password),
    joinDate: opts.joinDate || nowIso(), tix: 0, lastDaily: '', role: opts.role || 'user',
    refBy: null, refs: [], refIps: [], placeVisits: 0, kos: 0, wos: 0, kosArena: 0, blurb: '', wall: [],
    inventory: [], badges: [], avatar: defaultAvatar(), vetSim: 0, lastSeen: Date.now(), regIp: opts.ip || ''
  };
  db.users[id] = u;
  const face = findBuiltin('face', 'default');
  if (face) { addInventory(u, face.id); u.avatar.face = face.id; }
  DEFAULT_GEARS.forEach((g) => { const it = findBuiltin('gear', g); if (it) addInventory(u, it.id); });
  return u;
}
function ensureSeeds() {
  db.meta = Object.assign({ nextUserId: 1, nextItemId: 1, nextAssetId: 1, nextPlaceId: 1, nextPostId: 1, nextWallId: 1, version: 2 }, db.meta || {});
  ['users', 'items', 'assets', 'places', 'posts', 'sessions'].forEach((k) => { if (!db[k]) db[k] = {}; });

  if (!db.users[1]) {
    createUser('Builderman', process.env.BUILDERMAN_PASSWORD || '123', { id: 1, role: 'creator', joinDate: '2006-01-01T00:00:00.000Z' });
  }
  if (!db.users[2]) {
    createUser('OLDBLOX', process.env.OLDBLOX_PASSWORD || '123', { id: 2, role: 'official', joinDate: '2006-01-01T00:00:00.000Z' });
  }
  db.meta.nextUserId = Math.max(db.meta.nextUserId, 3);

  SEED_ITEMS.forEach((s) => {
    if (!findBuiltin(s[0], s[1])) createItem({ type: s[0], builtin: s[1], name: s[2], price: s[3], exclusive: !!s[4], creatorId: 2, desc: 'Official OLDBLOX item.' });
  });
  // Выдать дефолты старым аккаунтам, если не было
  Object.values(db.users).forEach((u) => {
    const face = findBuiltin('face', 'default');
    if (face && !u.inventory.includes(face.id)) addInventory(u, face.id);
    if (face && !u.avatar.face) u.avatar.face = face.id;
    DEFAULT_GEARS.forEach((g) => { const it = findBuiltin('gear', g); if (it) addInventory(u, it.id); });
    checkBadges(u);
  });

  if (!db.places[ARENA_PLACE_ID]) {
    db.places[ARENA_PLACE_ID] = {
      id: ARENA_PLACE_ID, name: 'Sword Arena (SFOTH / Crossroads Classic)',
      desc: 'The legendary classic arena with bridges, towers and swords. Knock out players to earn Combat badges: 10 / 100 / 1000 KOs.',
      creatorId: 1, official: true, builtin: 'sword_arena', data: null, visits: 0, created: nowIso()
    };
  }
  db.meta.nextPlaceId = Math.max(db.meta.nextPlaceId, 2);
}

db = loadDbFile() || freshDb();

/* ---------------------------------------------------------------
   БЕЙДЖИ И РЕФЕРАЛЫ
--------------------------------------------------------------- */
const userSockets = new Map(); // userId -> Set(socket.id)
let io = null;
function notifyUser(userId, ev, data) {
  const set = userSockets.get(userId); if (!set || !io) return;
  set.forEach((sid) => io.to(sid).emit(ev, data));
}
function hasBadge(u, id) { return u.badges.some((b) => b.id === id); }
function grantBadge(u, id) {
  if (!BADGES[id] || hasBadge(u, id)) return false;
  u.badges.push({ id, date: nowIso() });
  markDirty();
  notifyUser(u.id, 'badge', { id, name: BADGES[id].name });
  return true;
}
function accountAgeDays(u) { return (Date.now() - Date.parse(u.joinDate)) / 86400000 + (u.vetSim || 0); }
function checkBadges(u) {
  if (u.role === 'creator') grantBadge(u, 'admin');
  if (accountAgeDays(u) >= 365) grantBadge(u, 'veteran');
  if ((u.refs || []).length >= 3) grantInviterReward(u);
  for (const id in BADGES) { const b = BADGES[id]; if (b.ko && u.kosArena >= b.ko) grantBadge(u, id); }
}
function grantInviterReward(u) {
  grantBadge(u, 'inviter');
  const epic = findBuiltin('face', 'epic');
  if (epic && addInventory(u, epic.id)) { markDirty(); notifyUser(u.id, 'tix', u.tix); }
}
function claimDaily(u) {
  const today = new Date().toISOString().slice(0, 10);
  if (u.lastDaily === today) return false;
  u.lastDaily = today; u.tix += DAILY_TIX; markDirty();
  return true;
}
function addTix(u, n) { u.tix = Math.max(0, u.tix + n); markDirty(); notifyUser(u.id, 'tix', u.tix); }

/* ---------------------------------------------------------------
   ПРЕДСТАВЛЕНИЯ (VIEW)
--------------------------------------------------------------- */
function itemView(it) {
  if (!it) return null;
  const c = db.users[it.creatorId];
  return {
    id: it.id, type: it.type, name: it.name, desc: it.desc, price: it.price, builtin: it.builtin,
    assetId: it.assetId, model: it.model, exclusive: it.exclusive, offSale: it.offSale,
    sales: it.sales, created: it.created, creatorId: it.creatorId, creatorName: c ? c.username : '?'
  };
}
function lookOf(u) {
  const a = u.avatar, inv = new Set(u.inventory), get = (id) => (id && inv.has(id) && db.items[id] ? itemView(db.items[id]) : null);
  return {
    colors: Object.assign({}, DEFAULT_COLORS, a.colors),
    hats: (a.hats || []).map(get).filter(Boolean).slice(0, 3),
    face: get(a.face) || itemView(findBuiltin('face', 'default')),
    shirt: get(a.shirt), pants: get(a.pants), tshirt: get(a.tshirt)
  };
}
function loadoutOf(u) {
  const out = [];
  u.inventory.forEach((id) => { const it = db.items[id]; if (it && it.type === 'gear' && GEARS.includes(it.builtin) && !out.includes(it.builtin)) out.push(it.builtin); });
  return GEARS.filter((g) => out.includes(g));
}
function statusOf(u) {
  if (roomOfUser.has(u.id)) {
    const r = roomOfUser.get(u.id); const pl = db.places[r.placeId];
    return { status: 'In-Game', placeId: r.placeId, placeName: pl ? pl.name : '' };
  }
  if (userSockets.has(u.id) || Date.now() - (u.lastSeen || 0) < 180000) return { status: 'Online' };
  return { status: 'Offline' };
}
function nickColorOf(u) { return u.role === 'creator' ? CREATOR_COLOR : NICK_COLORS[u.id % NICK_COLORS.length]; }
function badgeList(u) { return u.badges.map((b) => Object.assign({ id: b.id, date: b.date }, BADGES[b.id])); }
function publicUser(u, viewer) {
  const st = statusOf(u);
  const wall = (u.wall || []).slice().reverse().slice(0, 50).map((w) => {
    const a = db.users[w.from];
    return { id: w.id, from: w.from, fromName: a ? a.username : '?', fromColor: a ? nickColorOf(a) : '#fff', text: w.text, date: w.date };
  });
  const v = {
    id: u.id, username: u.username, joinDate: u.joinDate, role: u.role, isCreator: u.role === 'creator',
    nickColor: nickColorOf(u), placeVisits: u.placeVisits, kos: u.kos, wos: u.wos, kosArena: u.kosArena,
    blurb: u.blurb, wall, badges: badgeList(u), status: st.status, placeId: st.placeId || null, placeName: st.placeName || '',
    look: lookOf(u), invited: (u.refs || []).length
  };
  if (viewer && viewer.id === u.id) {
    v.tix = u.tix; v.refLink = '?ref=' + u.id; v.inventory = u.inventory.slice(); v.avatar = u.avatar;
  }
  return v;
}

/* ---------------------------------------------------------------
   ПРОВЕРКА ЗАГРУЖАЕМЫХ ФАЙЛОВ
--------------------------------------------------------------- */
function imageInfo(buf) {
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mime: 'image/png', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { mime: 'image/jpeg', h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}
function modelInfo(buf) {
  if (buf.length > 12 && buf.slice(0, 4).toString('latin1') === 'glTF') return { format: 'glb', mime: 'model/gltf-binary' };
  const head = buf.slice(0, Math.min(buf.length, 65536)).toString('utf8');
  if (/[\u0000-\u0008\u000e-\u001f]/.test(head)) return null;
  const txt = buf.toString('utf8');
  const v = (txt.match(/^v\s/gm) || []).length, f = (txt.match(/^f\s/gm) || []).length;
  if (v >= 3 && f >= 1 && v <= 200000) return { format: 'obj', mime: 'text/plain; charset=utf-8' };
  return null;
}
function decodeB64(s, maxBytes) {
  s = String(s || ''); const i = s.indexOf('base64,'); if (i >= 0) s = s.slice(i + 7);
  if (s.length > maxBytes * 1.4 + 100) fail(413, 'File is too large');
  const buf = Buffer.from(s, 'base64');
  if (!buf.length) fail(400, 'Empty file');
  if (buf.length > maxBytes) fail(413, 'File is too large');
  return buf;
}
function storeAsset(buf, mime, owner) {
  const id = db.meta.nextAssetId++;
  db.assets[id] = { id, mime, size: buf.length, owner, data: buf.toString('base64'), created: nowIso() };
  return id;
}

function createUploadedItem(creator, body, forceCreatorId, exclusive) {
  const kind = String(body.kind || '');
  if (!['tshirt', 'shirt', 'pants', 'face', 'hat'].includes(kind)) fail(400, 'Unsupported asset type');
  const name = cleanText(body.name, 40); if (name.length < 3) fail(400, 'Name must be 3-40 characters');
  const desc = cleanText(body.desc, 200);
  const price = Math.floor(clampNum(body.price, 0, 100000, 0));
  let assetId = null, model = null;

  if (kind === 'hat') {
    const buf = decodeB64(body.data, MAX_MODEL_BYTES);
    const info = modelInfo(buf); if (!info) fail(400, 'Hat must be a valid .obj or .glb file');
    assetId = storeAsset(buf, info.mime, creator.id);
    const m = body.model || {};
    const arr = (a, def, lim) => [0, 1, 2].map((i) => clampNum(a && a[i], -lim, lim, def[i]));
    model = {
      assetId, format: info.format, scale: clampNum(m.scale, 0.01, 50, 1),
      offset: arr(m.offset, [0, 0, 0], 10), rotation: arr(m.rotation, [0, 0, 0], 360)
    };
  } else {
    const buf = decodeB64(body.data, MAX_IMG_BYTES);
    const info = imageInfo(buf); if (!info) fail(400, 'Image must be a valid PNG or JPG');
    if (info.w < 16 || info.h < 16 || info.w > 1024 || info.h > 1024) fail(400, 'Image size must be between 16x16 and 1024x1024');
    assetId = storeAsset(buf, info.mime, creator.id);
  }
  const it = createItem({
    type: kind, name, desc, price, creatorId: forceCreatorId || creator.id, assetId, model, exclusive: !!exclusive
  });
  addInventory(creator, it.id);
  if (forceCreatorId && db.users[forceCreatorId]) addInventory(db.users[forceCreatorId], it.id);
  markDirty();
  return it;
}

/* ---------------------------------------------------------------
   ПЛЕЙСЫ: САНИТАЙЗЕР ДАННЫХ STUDIO
--------------------------------------------------------------- */
const PART_TYPES = ['part', 'sphere', 'wedge', 'spawn', 'truss', 'kill', 'speed', 'tree', 'house'];
const MATERIALS = ['plastic', 'smooth', 'wood', 'slate', 'ice', 'neon'];
function sanitizePlaceData(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.parts)) fail(400, 'Invalid place data');
  if (d.parts.length > 4000) fail(400, 'Too many parts (max 4000)');
  const n3 = (a, def, min, max) => [0, 1, 2].map((i) => clampNum(a && a[i], min, max, def[i]));
  const parts = d.parts.map((p, i) => ({
    id: Math.floor(clampNum(p && p.id, 0, 1e9, i + 1)),
    name: cleanText(p && p.name, 40) || 'Part',
    type: PART_TYPES.includes(p && p.type) ? p.type : 'part',
    pos: n3(p && p.pos, [0, 0, 0], -3000, 3000),
    size: n3(p && p.size, [4, 1.2, 2], 0.2, 2048),
    rot: n3(p && p.rot, [0, 0, 0], -360, 360),
    color: hexOk(p && p.color) ? p.color : '#a3a2a5',
    material: MATERIALS.includes(p && p.material) ? p.material : 'plastic',
    transparency: clampNum(p && p.transparency, 0, 1, 0),
    canCollide: !(p && p.canCollide === false),
    anchored: !(p && p.anchored === false)
  }));
  const spawns = (Array.isArray(d.spawns) ? d.spawns : []).slice(0, 16).map((s) => n3(s, [0, 5, 0], -3000, 3000));
  return {
    version: 1, parts, spawns,
    sky: ['day', 'sunset', 'night'].includes(d.sky) ? d.sky : 'day',
    voidY: clampNum(d.voidY, -2000, -10, -50),
    baseplate: d.baseplate !== false,
    gears: (Array.isArray(d.gears) ? d.gears : []).filter((g) => GEARS.includes(g)).slice(0, 6)
  };
}
function spawnsFor(place) {
  if (place.builtin === 'sword_arena') return ARENA_SPAWNS;
  const d = place.data || {};
  const out = [];
  (d.parts || []).forEach((p) => { if (p.type === 'spawn') out.push([p.pos[0], p.pos[1] + p.size[1] / 2 + 3, p.pos[2]]); });
  if (!out.length) (d.spawns || []).forEach((s) => out.push(s));
  return out.length ? out : [[0, 10, 0]];
}

/* ---------------------------------------------------------------
   EXPRESS
--------------------------------------------------------------- */
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
const server = http.createServer(app);
io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 1e5 });

app.use((req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); next(); });
const jsonSmall = express.json({ limit: '200kb' });
const jsonUpload = express.json({ limit: '8mb' });
const jsonPlace = express.json({ limit: '3mb' });
const jsonRestore = express.json({ limit: '150mb' });

const route = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof HttpError) res.status(e.status).json({ error: e.message });
    else { console.error(e); res.status(500).json({ error: 'Server error' }); }
  }
};

function userFromToken(t) {
  if (!t || typeof t !== 'string') return null;
  const key = sha(t), s = db.sessions[key];
  if (!s) return null;
  if (Date.now() - s.created > SESSION_MS) { delete db.sessions[key]; return null; }
  const u = db.users[s.userId]; if (u) u.lastSeen = Date.now();
  return u || null;
}
function tokenOf(req) { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? h.slice(7) : null; }
function optAuth(req) { return userFromToken(tokenOf(req)); }
function needAuth(req) { const u = optAuth(req); if (!u) fail(401, 'Please log in'); return u; }
function needCreator(req) { const u = needAuth(req); if (u.role !== 'creator') fail(403, 'Creator only'); return u; }
function newSession(u) {
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions[sha(token)] = { userId: u.id, created: Date.now() };
  markDirty();
  return token;
}
function findUserByNameOrId(v) {
  v = String(v == null ? '' : v).trim(); if (!v) return null;
  const id = parseInt(v.replace(/^#?(id)?/i, ''), 10);
  if (/^#?\d+$/.test(v) && db.users[id]) return db.users[id];
  const l = v.toLowerCase();
  return Object.values(db.users).find((u) => u.usernameLower === l) || null;
}
function validateUsername(n) {
  if (!/^[A-Za-z0-9_]{3,20}$/.test(n)) fail(400, 'Username must be 3-20 characters: letters, digits, underscore');
}
function validatePassword(p) {
  if (typeof p !== 'string' || p.length < 4 || p.length > 64) fail(400, 'Password must be 4-64 characters');
}
function me(u) {
  const v = publicUser(u, u);
  v.isAdmin = u.role === 'creator';
  return v;
}

/* ---------- Auth ---------- */
app.get('/api/config', (req, res) => {
  res.json({ palette: PALETTE, badges: BADGES, gears: GEARS, itemTypes: ITEM_TYPES, dailyTix: DAILY_TIX, koTix: KO_TIX, creatorColor: CREATOR_COLOR });
});

app.post('/api/register', jsonSmall, route(async (req, res) => {
  if (!rate('reg:' + req.ip, 10, 3600000)) fail(429, 'Too many registrations from your network. Try later.');
  const username = cleanText(req.body.username, 20), password = req.body.password;
  validateUsername(username); validatePassword(password);
  if (findUserByNameOrId(username) && !/^\d+$/.test(username)) fail(409, 'Username is already taken');
  const user = createUser(username, password, { ip: req.ip });
  const refId = parseInt(req.body.ref, 10);
  const referrer = refId && db.users[refId];
  if (referrer && referrer.id !== user.id) {
    const ipOk = !REF_UNIQUE_IP || (referrer.regIp !== req.ip && !(referrer.refIps || []).includes(req.ip));
    if (ipOk) {
      user.refBy = referrer.id;
      referrer.refs.push(user.id); (referrer.refIps = referrer.refIps || []).push(req.ip);
      if (referrer.refs.length >= 3) grantInviterReward(referrer);
    }
  }
  checkBadges(user);
  const daily = claimDaily(user);
  markDirty();
  res.json({ token: newSession(user), user: me(user), dailyAwarded: daily ? DAILY_TIX : 0 });
}));

app.post('/api/login', jsonSmall, route(async (req, res) => {
  const username = cleanText(req.body.username, 20), password = String(req.body.password || '');
  if (!rate('login:' + req.ip, 30, 600000) || !rate('loginu:' + username.toLowerCase(), 10, 600000)) fail(429, 'Too many attempts. Try again later.');
  const u = Object.values(db.users).find((x) => x.usernameLower === username.toLowerCase());
  if (!u || !checkPass(password, u.pass)) fail(401, 'Incorrect username or password');
  checkBadges(u);
  const daily = claimDaily(u);
  u.lastSeen = Date.now(); markDirty();
  res.json({ token: newSession(u), user: me(u), dailyAwarded: daily ? DAILY_TIX : 0 });
}));

app.post('/api/logout', route(async (req, res) => {
  const t = tokenOf(req); if (t) { delete db.sessions[sha(t)]; markDirty(); }
  res.json({ ok: true });
}));

app.get('/api/me', route(async (req, res) => {
  const u = needAuth(req);
  checkBadges(u);
  const daily = claimDaily(u);
  res.json({ user: me(u), dailyAwarded: daily ? DAILY_TIX : 0 });
}));

app.post('/api/change-password', jsonSmall, route(async (req, res) => {
  const u = needAuth(req);
  if (!rate('chpw:' + u.id, 5, 600000)) fail(429, 'Too many attempts');
  if (!checkPass(String(req.body.oldPassword || ''), u.pass)) fail(403, 'Current password is incorrect');
  validatePassword(req.body.newPassword);
  u.pass = hashPass(req.body.newPassword);
  const keep = sha(tokenOf(req));
  Object.keys(db.sessions).forEach((k) => { if (db.sessions[k].userId === u.id && k !== keep) delete db.sessions[k]; });
  markDirty();
  res.json({ ok: true });
}));

/* ---------- Профили / People ---------- */
app.get('/api/user/:id', route(async (req, res) => {
  const u = db.users[parseInt(req.params.id, 10)]; if (!u) fail(404, 'User not found');
  checkBadges(u);
  res.json({ user: publicUser(u, optAuth(req)) });
}));

app.get('/api/users', route(async (req, res) => {
  const q = cleanText(req.query.q, 20).toLowerCase();
  const page = Math.max(1, parseInt(req.query.page, 10) || 1), per = 30;
  let list = Object.values(db.users);
  if (q) list = list.filter((u) => u.usernameLower.includes(q) || String(u.id) === q);
  list.sort((a, b) => a.id - b.id);
  const total = list.length;
  res.json({
    total, page, per,
    users: list.slice((page - 1) * per, page * per).map((u) => ({
      id: u.id, username: u.username, joinDate: u.joinDate, nickColor: nickColorOf(u), isCreator: u.role === 'creator',
      status: statusOf(u).status, kos: u.kos, wos: u.wos
    }))
  });
}));

app.post('/api/blurb', jsonSmall, route(async (req, res) => {
  const u = needAuth(req); u.blurb = cleanText(req.body.text, 300); markDirty(); res.json({ ok: true });
}));

app.post('/api/user/:id/wall', jsonSmall, route(async (req, res) => {
  const author = needAuth(req), target = db.users[parseInt(req.params.id, 10)];
  if (!target) fail(404, 'User not found');
  if (!rate('wall:' + author.id, 1, 8000)) fail(429, 'Please wait a few seconds before posting again');
  const text = cleanText(req.body.text, 200); if (!text) fail(400, 'Empty comment');
  target.wall.push({ id: db.meta.nextWallId++, from: author.id, text, date: nowIso() });
  if (target.wall.length > 100) target.wall.shift();
  markDirty(); res.json({ ok: true });
}));
app.delete('/api/user/:id/wall/:wid', route(async (req, res) => {
  const u = needAuth(req), target = db.users[parseInt(req.params.id, 10)]; if (!target) fail(404, 'User not found');
  const wid = parseInt(req.params.wid, 10), w = target.wall.find((x) => x.id === wid); if (!w) fail(404, 'Comment not found');
  if (u.role !== 'creator' && u.id !== target.id && u.id !== w.from) fail(403, 'Not allowed');
  target.wall = target.wall.filter((x) => x.id !== wid); markDirty(); res.json({ ok: true });
}));

/* ---------- Каталог / инвентарь / аватар ---------- */
app.get('/api/catalog', route(async (req, res) => {
  const viewer = optAuth(req);
  const type = String(req.query.type || ''), q = cleanText(req.query.q, 40).toLowerCase(), sort = String(req.query.sort || 'new');
  const page = Math.max(1, parseInt(req.query.page, 10) || 1), per = 24;
  let list = Object.values(db.items).filter((it) => !it.exclusive && !it.offSale);
  if (ITEM_TYPES.includes(type)) list = list.filter((it) => it.type === type);
  if (q) list = list.filter((it) => it.name.toLowerCase().includes(q));
  if (sort === 'price') list.sort((a, b) => a.price - b.price || b.id - a.id);
  else if (sort === 'popular') list.sort((a, b) => b.sales - a.sales || b.id - a.id);
  else list.sort((a, b) => b.id - a.id);
  const owned = viewer ? new Set(viewer.inventory) : new Set();
  res.json({
    total: list.length, page, per,
    items: list.slice((page - 1) * per, page * per).map((it) => Object.assign(itemView(it), { owned: owned.has(it.id) }))
  });
}));
app.get('/api/item/:id', route(async (req, res) => {
  const it = db.items[parseInt(req.params.id, 10)]; if (!it) fail(404, 'Item not found');
  const v = optAuth(req);
  res.json({ item: Object.assign(itemView(it), { owned: v ? v.inventory.includes(it.id) : false }) });
}));
app.post('/api/item/:id/take', jsonSmall, route(async (req, res) => {
  const u = needAuth(req), it = db.items[parseInt(req.params.id, 10)];
  if (!it) fail(404, 'Item not found');
  if (it.exclusive || it.offSale) fail(403, 'This item is not for sale');
  if (u.inventory.includes(it.id)) fail(409, 'You already own this item');
  if (u.tix < it.price) fail(402, 'Not enough Tix');
  if (it.price > 0) {
    addTix(u, -it.price);
    const c = db.users[it.creatorId]; if (c && c.id !== u.id) addTix(c, it.price);
  }
  addInventory(u, it.id); it.sales++; markDirty();
  res.json({ ok: true, tix: u.tix, item: itemView(it) });
}));
app.get('/api/inventory', route(async (req, res) => {
  const u = needAuth(req), type = String(req.query.type || '');
  let list = u.inventory.map((id) => db.items[id]).filter(Boolean);
  if (ITEM_TYPES.includes(type)) list = list.filter((it) => it.type === type);
  res.json({ items: list.map(itemView) });
}));
app.post('/api/avatar', jsonSmall, route(async (req, res) => {
  const u = needAuth(req), b = req.body || {}, inv = new Set(u.inventory);
  const a = u.avatar;
  if (b.colors && typeof b.colors === 'object') {
    BODY_PARTS.forEach((p) => { if (b.colors[p] !== undefined) { if (!PALETTE_HEX.has(String(b.colors[p]).toLowerCase())) fail(400, 'Invalid color'); a.colors[p] = String(b.colors[p]).toLowerCase(); } });
  }
  const own = (id, type) => {
    if (id === null || id === undefined || id === '') return null;
    id = parseInt(id, 10);
    const it = db.items[id];
    if (!it || it.type !== type || !inv.has(id)) fail(403, 'You do not own that item');
    return id;
  };
  if (b.hats !== undefined) {
    if (!Array.isArray(b.hats) || b.hats.length > 3) fail(400, 'You can wear up to 3 hats');
    const ids = b.hats.map((h) => own(h, 'hat')); a.hats = Array.from(new Set(ids));
  }
  if (b.face !== undefined) { const f = own(b.face, 'face'); if (f) a.face = f; }
  if (b.shirt !== undefined) a.shirt = own(b.shirt, 'shirt');
  if (b.pants !== undefined) a.pants = own(b.pants, 'pants');
  if (b.tshirt !== undefined) a.tshirt = own(b.tshirt, 'tshirt');
  markDirty();
  res.json({ ok: true, avatar: a, look: lookOf(u) });
}));

/* ---------- Загрузка файлов ---------- */
app.post('/api/upload', jsonUpload, route(async (req, res) => {
  const u = needAuth(req);
  if (!rate('upl:' + u.id, 20, 3600000)) fail(429, 'Upload limit reached (20 per hour)');
  const owned = Object.values(db.items).filter((it) => it.creatorId === u.id && it.assetId).length;
  if (owned >= 200 && u.role !== 'creator') fail(403, 'Upload limit reached');
  const it = createUploadedItem(u, req.body || {});
  res.json({ ok: true, item: itemView(it) });
}));
app.get('/asset/:id', (req, res) => {
  const a = db.assets[parseInt(req.params.id, 10)];
  if (!a) return res.status(404).end();
  res.setHeader('Content-Type', a.mime);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.end(Buffer.from(a.data, 'base64'));
});

/* ---------- Плейсы ---------- */
function placeView(p, full) {
  const c = db.users[p.creatorId], room = rooms.get(p.id);
  const v = {
    id: p.id, name: p.name, desc: p.desc, creatorId: p.creatorId, creatorName: c ? c.username : '?', creatorColor: c ? nickColorOf(c) : '#fff',
    official: !!p.official, builtin: p.builtin || null, visits: p.visits, online: room ? room.players.size : 0, created: p.created
  };
  if (full) v.data = p.data;
  return v;
}
app.get('/api/places', route(async (req, res) => {
  const list = Object.values(db.places).sort((a, b) => (b.official - a.official) || (placeOnline(b) - placeOnline(a)) || b.id - a.id);
  res.json({ places: list.map((p) => placeView(p, false)) });
}));
function placeOnline(p) { const r = rooms.get(p.id); return r ? r.players.size : 0; }
app.get('/api/place/:id', route(async (req, res) => {
  const p = db.places[parseInt(req.params.id, 10)]; if (!p) fail(404, 'Place not found');
  res.json({ place: placeView(p, true) });
}));
app.post('/api/places', jsonPlace, route(async (req, res) => {
  const u = needAuth(req);
  if (!rate('place:' + u.id, 10, 3600000)) fail(429, 'Publishing too fast');
  const name = cleanText(req.body.name, 50); if (name.length < 3) fail(400, 'Place name must be 3-50 characters');
  if (Object.values(db.places).filter((p) => p.creatorId === u.id).length >= 50 && u.role !== 'creator') fail(403, 'Place limit reached');
  const p = {
    id: db.meta.nextPlaceId++, name, desc: cleanText(req.body.desc, 500), creatorId: u.id, official: false,
    builtin: null, data: sanitizePlaceData(req.body.data), visits: 0, created: nowIso()
  };
  db.places[p.id] = p; markDirty();
  res.json({ ok: true, place: placeView(p, false) });
}));
app.put('/api/place/:id', jsonPlace, route(async (req, res) => {
  const u = needAuth(req), p = db.places[parseInt(req.params.id, 10)]; if (!p) fail(404, 'Place not found');
  if (p.official) fail(403, 'Official places cannot be changed');
  if (p.creatorId !== u.id && u.role !== 'creator') fail(403, 'Not your place');
  if (req.body.name) { const n = cleanText(req.body.name, 50); if (n.length >= 3) p.name = n; }
  if (req.body.desc !== undefined) p.desc = cleanText(req.body.desc, 500);
  if (req.body.data) p.data = sanitizePlaceData(req.body.data);
  markDirty(); res.json({ ok: true, place: placeView(p, false) });
}));
app.delete('/api/place/:id', route(async (req, res) => {
  const u = needAuth(req), p = db.places[parseInt(req.params.id, 10)]; if (!p) fail(404, 'Place not found');
  if (p.official) fail(403, 'Official places cannot be deleted');
  if (p.creatorId !== u.id && u.role !== 'creator') fail(403, 'Not your place');
  delete db.places[p.id];
  const r = rooms.get(p.id); if (r) closeRoom(r, 'This place was deleted');
  markDirty(); res.json({ ok: true });
}));
app.get('/api/my-places', route(async (req, res) => {
  const u = needAuth(req);
  res.json({ places: Object.values(db.places).filter((p) => p.creatorId === u.id && !p.official).map((p) => placeView(p, false)) });
}));

/* ---------- Форум ---------- */
app.get('/api/forum', route(async (req, res) => {
  const list = Object.values(db.posts).sort((a, b) => (b.lastDate > a.lastDate ? 1 : -1)).slice(0, 60);
  res.json({
    posts: list.map((p) => {
      const a = db.users[p.authorId];
      return { id: p.id, title: p.title, authorId: p.authorId, authorName: a ? a.username : '?', authorColor: a ? nickColorOf(a) : '#000', date: p.date, lastDate: p.lastDate, replies: p.replies.length };
    })
  });
}));
app.get('/api/forum/:id', route(async (req, res) => {
  const p = db.posts[parseInt(req.params.id, 10)]; if (!p) fail(404, 'Post not found');
  const au = (id) => { const a = db.users[id]; return { name: a ? a.username : '?', color: a ? nickColorOf(a) : '#000' }; };
  res.json({
    post: {
      id: p.id, title: p.title, body: p.body, date: p.date, authorId: p.authorId, author: au(p.authorId),
      replies: p.replies.map((r) => ({ id: r.id, body: r.body, date: r.date, authorId: r.authorId, author: au(r.authorId) }))
    }
  });
}));
app.post('/api/forum', jsonSmall, route(async (req, res) => {
  const u = needAuth(req);
  if (!rate('post:' + u.id, 1, 30000)) fail(429, 'Please wait before posting again');
  const title = cleanText(req.body.title, 80), body = cleanText(req.body.body, 2000);
  if (title.length < 3 || !body) fail(400, 'Title (3+ chars) and text are required');
  const p = { id: db.meta.nextPostId++, title, body, authorId: u.id, date: nowIso(), lastDate: nowIso(), replies: [] };
  db.posts[p.id] = p; markDirty(); res.json({ ok: true, id: p.id });
}));
app.post('/api/forum/:id/reply', jsonSmall, route(async (req, res) => {
  const u = needAuth(req), p = db.posts[parseInt(req.params.id, 10)]; if (!p) fail(404, 'Post not found');
  if (!rate('reply:' + u.id, 1, 10000)) fail(429, 'Please wait before replying again');
  const body = cleanText(req.body.body, 800); if (!body) fail(400, 'Empty reply');
  if (p.replies.length >= 500) fail(403, 'Thread is full');
  p.replies.push({ id: p.replies.length + 1, body, authorId: u.id, date: nowIso() }); p.lastDate = nowIso();
  markDirty(); res.json({ ok: true });
}));
app.delete('/api/forum/:id', route(async (req, res) => {
  const u = needAuth(req), p = db.posts[parseInt(req.params.id, 10)]; if (!p) fail(404, 'Post not found');
  if (u.role !== 'creator' && u.id !== p.authorId) fail(403, 'Not allowed');
  delete db.posts[p.id]; markDirty(); res.json({ ok: true });
}));

/* ---------- Админ-панель (только Builderman) ---------- */
app.get('/api/admin/users', route(async (req, res) => {
  needCreator(req);
  res.json({ users: Object.values(db.users).map((u) => ({ id: u.id, username: u.username, tix: u.tix, role: u.role, joinDate: u.joinDate, kos: u.kos, refs: u.refs.length, badges: u.badges.map((b) => b.id) })) });
}));
app.post('/api/admin/give-tix', jsonSmall, route(async (req, res) => {
  needCreator(req);
  const t = findUserByNameOrId(req.body.target); if (!t) fail(404, 'User not found');
  const n = Math.floor(clampNum(req.body.amount, -1e9, 1e9, 0)); if (!n) fail(400, 'Amount required');
  addTix(t, n); res.json({ ok: true, user: t.username, tix: t.tix });
}));
app.post('/api/admin/give-item', jsonSmall, route(async (req, res) => {
  needCreator(req);
  const t = findUserByNameOrId(req.body.target); if (!t) fail(404, 'User not found');
  const it = db.items[parseInt(req.body.itemId, 10)]; if (!it) fail(404, 'Item not found');
  addInventory(t, it.id); markDirty(); notifyUser(t.id, 'tix', t.tix);
  res.json({ ok: true, user: t.username, item: it.name });
}));
app.post('/api/admin/give-badge', jsonSmall, route(async (req, res) => {
  needCreator(req);
  const t = findUserByNameOrId(req.body.target); if (!t) fail(404, 'User not found');
  const id = String(req.body.badgeId || ''); if (!BADGES[id]) fail(404, 'Unknown badge');
  grantBadge(t, id); res.json({ ok: true, user: t.username, badge: BADGES[id].name });
}));
app.post('/api/admin/simulate-veteran', jsonSmall, route(async (req, res) => {
  needCreator(req);
  const t = findUserByNameOrId(req.body.target); if (!t) fail(404, 'User not found');
  t.vetSim = req.body.reset ? 0 : (t.vetSim || 0) + 365;
  if (req.body.reset) t.badges = t.badges.filter((b) => b.id !== 'veteran' || t.role === 'creator' || t.role === 'official');
  checkBadges(t); markDirty();
  res.json({ ok: true, user: t.username, ageDays: Math.floor(accountAgeDays(t)) });
}));
app.post('/api/admin/publish', jsonUpload, route(async (req, res) => {
  const a = needCreator(req);
  const asId = parseInt(req.body.asUser, 10) === 2 ? 2 : 1;
  const it = createUploadedItem(a, req.body || {}, asId, !!req.body.exclusive);
  if (req.body.giveToAll) Object.values(db.users).forEach((u) => addInventory(u, it.id));
  res.json({ ok: true, item: itemView(it) });
}));
app.delete('/api/admin/item/:id', route(async (req, res) => {
  needCreator(req);
  const it = db.items[parseInt(req.params.id, 10)]; if (!it) fail(404, 'Item not found');
  if (it.builtin) fail(403, 'Built-in items cannot be deleted; they can be taken off sale');
  delete db.items[it.id];
  if (it.assetId) delete db.assets[it.assetId];
  Object.values(db.users).forEach((u) => {
    u.inventory = u.inventory.filter((i) => i !== it.id);
    u.avatar.hats = (u.avatar.hats || []).filter((i) => i !== it.id);
    ['face', 'shirt', 'pants', 'tshirt'].forEach((k) => { if (u.avatar[k] === it.id) u.avatar[k] = k === 'face' ? (findBuiltin('face', 'default') || {}).id || null : null; });
  });
  markDirty(); res.json({ ok: true });
}));
app.post('/api/admin/item/:id/offsale', jsonSmall, route(async (req, res) => {
  needCreator(req);
  const it = db.items[parseInt(req.params.id, 10)]; if (!it) fail(404, 'Item not found');
  it.offSale = !!req.body.offSale; markDirty(); res.json({ ok: true, offSale: it.offSale });
}));
app.get('/api/admin/backup', route(async (req, res) => {
  needCreator(req);
  const copy = Object.assign({}, db, { sessions: {} });
  const d = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="oldblox-backup-' + d + '.json"');
  res.send(JSON.stringify(copy));
}));
app.post('/api/admin/restore', jsonRestore, route(async (req, res) => {
  const admin = needCreator(req);
  const b = req.body;
  if (!b || typeof b !== 'object' || !b.meta || !b.users || !b.items || !b.places) fail(400, 'This is not an OLDBLOX backup file');
  if (!b.users[1] || b.users[1].role !== 'creator') fail(400, 'Backup must contain the Creator account (ID #1)');
  const keepToken = sha(tokenOf(req));
  b.sessions = {};
  db = b; ensureSeeds();
  db.sessions[keepToken] = { userId: admin.id, created: Date.now() };
  rooms.forEach((r) => closeRoom(r, 'The database was restored by the Creator'));
  saveNow();
  res.json({ ok: true, users: Object.keys(db.users).length, items: Object.keys(db.items).length, places: Object.keys(db.places).length });
}));

app.get('/api/stats', route(async (req, res) => {
  let inGame = 0; rooms.forEach((r) => { inGame += r.players.size; });
  res.json({ users: Object.keys(db.users).length, online: userSockets.size, inGame, places: Object.keys(db.places).length });
}));

app.get('/health', (req, res) => res.send('ok'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

/* ---------- Статика + SPA ---------- */
app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/socket.io') || req.path.startsWith('/asset/')) return next();
  res.sendFile(path.join(__dirname, 'public', 'index.html'), (err) => { if (err) res.status(404).send('Not found'); });
});
app.use((err, req, res, next) => { // ошибки парсинга JSON и т.п.
  if (res.headersSent) return next(err);
  const status = err.status || 400;
  res.status(status).json({ error: status === 413 ? 'Request is too large' : 'Bad request' });
});

/* ===================================================================
   МУЛЬТИПЛЕЕР: комнаты по плейсам
=================================================================== */
const rooms = new Map();        // placeId -> room
const roomOfUser = new Map();   // userId -> { placeId, sid }
const roomName = (id) => 'place:' + id;

function getRoom(placeId) {
  let r = rooms.get(placeId);
  if (!r) { r = { id: placeId, players: new Map(), walls: new Map(), projs: new Map(), wallSeq: 1, projSeq: 1 }; rooms.set(placeId, r); }
  return r;
}
function emitRoom(room, ev, data) { io.to(roomName(room.id)).emit(ev, data); }
function pubPlayer(p) {
  return {
    id: p.sid, userId: p.userId, name: p.name, nickColor: p.nickColor, isCreator: p.isCreator, look: p.look,
    pos: p.pos, rot: p.rot, anim: p.anim, hold: p.hold, hp: p.hp, dead: p.dead
  };
}
function sendLeaderboard(room) {
  const list = [...room.players.values()].map((p) => {
    const u = db.users[p.userId];
    return { id: p.sid, userId: p.userId, name: p.name, nickColor: p.nickColor, tix: u ? u.tix : 0, kos: u ? u.kos : 0, wos: u ? u.wos : 0 };
  }).sort((a, b) => b.kos - a.kos || b.tix - a.tix);
  emitRoom(room, 'leaderboard', list);
}
function cooldownOk(p, key, ms) {
  const t = Date.now(); if (t - (p.cd[key] || 0) < ms) return false; p.cd[key] = t; return true;
}
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function closeRoom(room, reason) {
  room.players.forEach((p) => {
    clearTimeout(p.respawnTimer);
    const s = io.sockets.sockets.get(p.sid);
    if (s) { s.emit('kicked', { reason }); s.leave(roomName(room.id)); s.data.room = null; s.data.player = null; }
    roomOfUser.delete(p.userId);
  });
  room.walls.forEach((w) => clearTimeout(w.timer));
  room.players.clear(); room.walls.clear(); room.projs.clear();
  rooms.delete(room.id);
}

function leaveRoom(socket) {
  const room = socket.data.room, p = socket.data.player;
  if (!room || !p) return;
  clearTimeout(p.respawnTimer);
  room.players.delete(p.sid);
  const ru = roomOfUser.get(p.userId); if (ru && ru.sid === p.sid) roomOfUser.delete(p.userId);
  socket.leave(roomName(room.id));
  socket.data.room = null; socket.data.player = null;
  emitRoom(room, 'playerLeft', { id: p.sid });
  if (!room.players.size) { room.walls.forEach((w) => clearTimeout(w.timer)); rooms.delete(room.id); }
  else sendLeaderboard(room);
}

function killPlayer(room, victim, killer) {
  if (victim.dead) return;
  victim.dead = true; victim.hp = 0;
  const vu = db.users[victim.userId]; if (vu) vu.wos += 1;
  let killerId = null;
  if (killer && killer.sid !== victim.sid) {
    killerId = killer.sid;
    const ku = db.users[killer.userId];
    if (ku) {
      ku.kos += 1;
      if (room.id === ARENA_PLACE_ID) ku.kosArena += 1;
      addTix(ku, KO_TIX);
      io.to(killer.sid).emit('tixAward', { amount: KO_TIX, reason: 'KO' });
      checkBadges(ku);
    }
  }
  markDirty();
  emitRoom(room, 'playerDied', { id: victim.sid, killerId });
  sendLeaderboard(room);
  victim.respawnTimer = setTimeout(() => respawnPlayer(room, victim.sid), RESPAWN_MS);
}
function respawnPlayer(room, sid) {
  const p = room.players.get(sid); if (!p) return;
  const sp = room.spawns[Math.floor(Math.random() * room.spawns.length)];
  p.dead = false; p.hp = MAX_HP; p.pos = [sp[0], sp[1], sp[2]]; p.respawnTimer = null;
  emitRoom(room, 'respawn', { id: p.sid, pos: p.pos, hp: p.hp });
}
function damagePlayer(room, victim, attacker, amount) {
  if (!victim || victim.dead || victim.sid === attacker.sid) return;
  victim.hp = Math.max(0, victim.hp - amount);
  emitRoom(room, 'hpUpdate', { id: victim.sid, hp: victim.hp, hitBy: attacker.sid });
  if (victim.hp <= 0) killPlayer(room, victim, attacker);
}

io.use((socket, next) => {
  const t = socket.handshake.auth && socket.handshake.auth.token;
  const u = userFromToken(t);
  socket.data.userId = u ? u.id : null;
  next();
});

function bindUser(socket, userId) {
  socket.data.userId = userId;
  if (!userId) return;
  if (!userSockets.has(userId)) userSockets.set(userId, new Set());
  userSockets.get(userId).add(socket.id);
}

io.on('connection', (socket) => {
  socket.data.room = null; socket.data.player = null;
  bindUser(socket, socket.data.userId);

  socket.on('auth', (token) => {
    const u = userFromToken(token);
    if (socket.data.userId) { const s = userSockets.get(socket.data.userId); if (s) s.delete(socket.id); }
    bindUser(socket, u ? u.id : null);
    if (u) socket.emit('tix', u.tix);
  });

  socket.on('joinPlace', (d) => {
    const u = db.users[socket.data.userId];
    if (!u) return socket.emit('kicked', { reason: 'Please log in to play' });
    const place = db.places[parseInt(d && d.placeId, 10)];
    if (!place) return socket.emit('kicked', { reason: 'Place not found' });
    if (socket.data.room) leaveRoom(socket);
    // Один аккаунт — одна игровая сессия
    const old = roomOfUser.get(u.id);
    if (old) {
      const os = io.sockets.sockets.get(old.sid);
      if (os) { os.emit('kicked', { reason: 'You joined from another window' }); leaveRoom(os); }
      else roomOfUser.delete(u.id);
    }
    const room = getRoom(place.id);
    room.spawns = spawnsFor(place);
    room.voidY = place.builtin === 'sword_arena' ? -50 : ((place.data && place.data.voidY) || -50);
    const sp = room.spawns[Math.floor(Math.random() * room.spawns.length)];
    const gears = loadoutOf(u);
    const p = {
      sid: socket.id, userId: u.id, name: u.username, nickColor: nickColorOf(u), isCreator: u.role === 'creator',
      look: lookOf(u), gears: new Set(gears), pos: [sp[0], sp[1], sp[2]], rot: 0, anim: 'idle', hold: '',
      hp: MAX_HP, dead: false, cd: {}, respawnTimer: null, lastState: 0
    };
    room.players.set(socket.id, p);
    roomOfUser.set(u.id, { placeId: place.id, sid: socket.id });
    socket.join(roomName(room.id));
    socket.data.room = room; socket.data.player = p;

    u.placeVisits += 1; place.visits += 1;
    const gotDaily = claimDaily(u); if (gotDaily) io.to(socket.id).emit('tixAward', { amount: DAILY_TIX, reason: 'DAILY' });
    addTix(u, 0); markDirty();

    socket.emit('init', {
      id: socket.id, self: pubPlayer(p),
      players: [...room.players.values()].filter((o) => o.sid !== socket.id).map(pubPlayer),
      walls: [...room.walls.values()].map((w) => ({ id: w.id, owner: w.owner, pos: w.pos, rot: w.rot })),
      maxHp: MAX_HP, gears, place: { id: place.id, name: place.name, builtin: place.builtin || null },
      tix: u.tix
    });
    socket.to(roomName(room.id)).emit('playerJoined', pubPlayer(p));
    sendLeaderboard(room);
  });

  socket.on('leavePlace', () => leaveRoom(socket));

  socket.on('state', (s) => {
    const room = socket.data.room, p = socket.data.player;
    if (!room || !p || p.dead || !s || !Array.isArray(s.pos)) return;
    const t = Date.now(); if (t - p.lastState < 20) return; p.lastState = t;
    p.pos = [clampNum(s.pos[0], -3000, 3000), clampNum(s.pos[1], -3000, 3000), clampNum(s.pos[2], -3000, 3000)];
    p.rot = clampNum(s.rot, -1000, 1000);
    p.anim = ['idle', 'walk', 'jump', 'sit'].includes(s.anim) ? s.anim : 'idle';
    p.hold = GEARS.includes(s.hold) ? s.hold : '';
    socket.volatile.to(roomName(room.id)).emit('state', { id: p.sid, pos: p.pos, rot: p.rot, anim: p.anim, hold: p.hold });
    if (p.pos[1] < room.voidY) { p.hp = 0; emitRoom(room, 'hpUpdate', { id: p.sid, hp: 0, hitBy: null }); killPlayer(room, p, null); }
  });

  socket.on('reset', () => {
    const room = socket.data.room, p = socket.data.player; if (!room || !p || p.dead) return;
    p.hp = 0; emitRoom(room, 'hpUpdate', { id: p.sid, hp: 0, hitBy: null }); killPlayer(room, p, null);
  });

  // Linked Sword
  socket.on('attack', (d) => {
    const room = socket.data.room, p = socket.data.player; if (!room || !p || p.dead || !d || !p.gears.has('sword')) return;
    const type = d.type === 'lunge' ? 'lunge' : 'swing';
    if (!cooldownOk(p, type, COOLDOWN[type])) return;
    emitRoom(room, 'attack', { id: p.sid, type });
    room.players.forEach((t) => { if (t.sid !== p.sid && !t.dead && dist3(p.pos, t.pos) <= SWORD_RANGE[type]) damagePlayer(room, t, p, DAMAGE[type]); });
  });

  // Снаряды: superball / paintball / rocket
  function launch(type, gear, d) {
    const room = socket.data.room, p = socket.data.player;
    if (!room || !p || p.dead || !d || !Array.isArray(d.pos) || !Array.isArray(d.vel) || !p.gears.has(gear)) return;
    if (!cooldownOk(p, type, COOLDOWN[type])) return;
    const id = room.projSeq++;
    const pos = d.pos.slice(0, 3).map((v) => clampNum(v, -3000, 3000));
    const vel = d.vel.slice(0, 3).map((v) => clampNum(v, -250, 250));
    room.projs.set(id, { id, type, owner: p.sid, t: Date.now(), origin: pos, hit: new Set(), done: false });
    setTimeout(() => room.projs.delete(id), PROJ_LIFETIME_MS + 1500);
    emitRoom(room, 'projectile', { id, type, owner: p.sid, pos, vel });
  }
  socket.on('throwBall', (d) => launch('superball', 'superball', d));
  socket.on('shoot', (d) => launch('paintball', 'paintball', d));
  socket.on('rocket', (d) => launch('rocket', 'rocket', d));

  socket.on('projHit', (d) => {
    const room = socket.data.room, p = socket.data.player; if (!room || !p || p.dead || !d) return;
    const pr = room.projs.get(d.projId);
    if (!pr || pr.owner !== p.sid || pr.type === 'rocket' || Date.now() - pr.t > PROJ_LIFETIME_MS) return;
    const target = room.players.get(d.target);
    if (!target || target.dead || pr.hit.has(target.sid) || dist3(p.pos, target.pos) > 160) return;
    pr.hit.add(target.sid);
    damagePlayer(room, target, p, DAMAGE[pr.type]);
  });

  socket.on('rocketBoom', (d) => {
    const room = socket.data.room, p = socket.data.player; if (!room || !p || p.dead || !d || !Array.isArray(d.pos)) return;
    const pr = room.projs.get(d.projId);
    if (!pr || pr.owner !== p.sid || pr.type !== 'rocket' || pr.done) return;
    const age = (Date.now() - pr.t) / 1000; if (age > PROJ_LIFETIME_MS / 1000) return;
    const pos = d.pos.slice(0, 3).map((v) => clampNum(v, -3000, 3000));
    if (dist3(pos, pr.origin) > 120 * age + 25) return; // не дальше возможного полёта
    pr.done = true;
    emitRoom(room, 'explosion', { id: pr.id, pos, radius: ROCKET_RADIUS });
    room.players.forEach((t) => {
      if (t.dead || t.sid === p.sid) return;
      const dd = dist3(pos, [t.pos[0], t.pos[1] + 2.5, t.pos[2]]);
      if (dd <= ROCKET_RADIUS) damagePlayer(room, t, p, Math.round(15 + 45 * (1 - dd / ROCKET_RADIUS)));
    });
  });

  // Trowel
  socket.on('buildWall', (d) => {
    const room = socket.data.room, p = socket.data.player; if (!room || !p || p.dead || !d || !Array.isArray(d.pos) || !p.gears.has('trowel')) return;
    if (!cooldownOk(p, 'wall', COOLDOWN.wall)) return;
    const own = [...room.walls.values()].filter((w) => w.owner === p.sid);
    if (own.length >= 3) { clearTimeout(own[0].timer); room.walls.delete(own[0].id); emitRoom(room, 'wallRemoved', { id: own[0].id }); }
    const id = room.wallSeq++;
    const wall = { id, owner: p.sid, pos: d.pos.slice(0, 3).map((v) => clampNum(v, -3000, 3000)), rot: clampNum(d.rot, -1000, 1000) };
    wall.timer = setTimeout(() => { room.walls.delete(id); emitRoom(room, 'wallRemoved', { id }); }, WALL_LIFETIME_MS);
    room.walls.set(id, wall);
    emitRoom(room, 'wallBuilt', { id, owner: p.sid, pos: wall.pos, rot: wall.rot });
  });

  // Bloxy Cola
  socket.on('cola', () => {
    const room = socket.data.room, p = socket.data.player; if (!room || !p || p.dead || !p.gears.has('cola')) return;
    if (!cooldownOk(p, 'cola', COOLDOWN.cola)) return;
    p.hp = Math.min(MAX_HP, p.hp + 30);
    emitRoom(room, 'cola', { id: p.sid });
    emitRoom(room, 'hpUpdate', { id: p.sid, hp: p.hp, hitBy: null });
  });

  // Чат (ник Builderman всегда жёлтый)
  socket.on('chat', (text) => {
    const room = socket.data.room, p = socket.data.player; if (!room || !p) return;
    text = cleanText(String(text || '').replace(/[\r\n]+/g, ' '), 100); if (!text) return;
    if (!cooldownOk(p, 'chat', COOLDOWN.chat)) return;
    emitRoom(room, 'chat', { id: p.sid, userId: p.userId, name: p.name, nickColor: p.nickColor, isCreator: p.isCreator, text });
  });

  socket.on('disconnect', () => {
    leaveRoom(socket);
    const uid = socket.data.userId;
    if (uid) {
      const s = userSockets.get(uid);
      if (s) { s.delete(socket.id); if (!s.size) userSockets.delete(uid); }
      if (db.users[uid]) db.users[uid].lastSeen = Date.now();
    }
  });
});

/* ---------------------------------------------------------------
   СТАРТ
--------------------------------------------------------------- */
ensureSeeds();
saveNow();
server.listen(PORT, () => console.log('OLDBLOX server listening on port ' + PORT));
