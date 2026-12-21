const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' }, maxHttpBufferSize: 1e5 });

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (req, res) => res.send('ok'));

// ---------- Константы ----------
const MAX_HP = 100;
const RESPAWN_MS = 5000;
const WALL_LIFETIME_MS = 12000;
const BALL_LIFETIME_MS = 8000;
const JOIN_TIX = 10;
const KO_TIX = 5;
const DAMAGE = { swing: 25, lunge: 45, superball: 20 };
const RANGE = { swing: 8, lunge: 10 };
const COOLDOWN = { swing: 350, lunge: 900, ball: 700, wall: 1200, cola: 3000 };
const MAX_WALLS_PER_PLAYER = 3;
const VOID_Y = -50;

const HATS = ['none', 'domino', 'valkyrie', 'fedora', 'cap', 'shades', 'hardhat'];
const FACES = ['default', 'epic', 'chill', 'stitch', 'skeptical'];
const SHIRTS = ['none', 'R', 'cola', 'radiation', 'skull'];
const PARTS = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
const NICK_COLORS = ['#ff0000', '#0000ff', '#00b000', '#8a2be2', '#ff8c00']; // red, blue, green, violet, orange
const SPAWNS = [
  [0, 3, 0], [8, 3, 6], [-8, 3, 6], [8, 3, -6], [-8, 3, -6], [0, 3, 12], [0, 3, -12]
];

// ---------- Состояние ----------
const players = new Map(); // socket.id -> player
const walls = new Map();   // wallId -> {id, owner, pos, rot, timer}
const balls = new Map();   // ballId -> {id, owner, t, hit:Set}
let wallSeq = 1;
let ballSeq = 1;

// ---------- Утилиты ----------
const clampNum = (v, min, max, def = 0) => {
  v = Number(v);
  if (!Number.isFinite(v)) return def;
  return Math.min(max, Math.max(min, v));
};
const hexOk = (s) => typeof s === 'string' && /^#[0-9a-fA-F]{6}$/.test(s);

function sanitizeName(n) {
  n = String(n || '').replace(/[^\w \-.]/g, '').trim().slice(0, 20);
  return n || 'Guest ' + Math.floor(1000 + Math.random() * 9000);
}

function sanitizeSkin(s) {
  s = s || {};
  const c = s.colors || {};
  const defaults = {
    head: '#f5cd30', torso: '#0d69ac', leftArm: '#f5cd30',
    rightArm: '#f5cd30', leftLeg: '#a4bd47', rightLeg: '#a4bd47'
  };
  const colors = {};
  for (const p of PARTS) colors[p] = hexOk(c[p]) ? c[p] : defaults[p];
  return {
    colors,
    hat: HATS.includes(s.hat) ? s.hat : 'none',
    face: FACES.includes(s.face) ? s.face : 'default',
    shirt: SHIRTS.includes(s.shirt) ? s.shirt : 'none',
    capDir: s.capDir === 'back' ? 'back' : 'front'
  };
}

function publicPlayer(p) {
  return {
    id: p.id, name: p.name, nickColor: p.nickColor, skin: p.skin,
    pos: p.pos, rot: p.rot, anim: p.anim, hp: p.hp, dead: p.dead,
    tix: p.tix, kos: p.kos, wos: p.wos
  };
}

function leaderboard() {
  return [...players.values()]
    .map((p) => ({ id: p.id, name: p.name, nickColor: p.nickColor, tix: p.tix, kos: p.kos, wos: p.wos }))
    .sort((a, b) => b.kos - a.kos || b.tix - a.tix);
}

function sendLeaderboard() {
  io.emit('leaderboard', leaderboard());
}

function now() { return Date.now(); }

function cooldownOk(p, key, ms) {
  const t = now();
  if (t - (p.cd[key] || 0) < ms) return false;
  p.cd[key] = t;
  return true;
}

function dist(a, b) {
  const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function killPlayer(victim, killer) {
  if (victim.dead) return;
  victim.dead = true;
  victim.hp = 0;
  victim.wos += 1;
  let killerId = null;
  if (killer && killer.id !== victim.id) {
    killer.kos += 1;
    killer.tix += KO_TIX;
    killerId = killer.id;
    io.to(killer.id).emit('tixAward', { amount: KO_TIX, reason: 'KO' });
  }
  io.emit('playerDied', { id: victim.id, killerId });
  sendLeaderboard();

  victim.respawnTimer = setTimeout(() => respawnPlayer(victim.id), RESPAWN_MS);
}

function respawnPlayer(id) {
  const p = players.get(id);
  if (!p) return;
  const sp = SPAWNS[Math.floor(Math.random() * SPAWNS.length)];
  p.dead = false;
  p.hp = MAX_HP;
  p.pos = [sp[0], sp[1], sp[2]];
  p.respawnTimer = null;
  io.emit('respawn', { id: p.id, pos: p.pos, hp: p.hp });
}

function damagePlayer(victim, attacker, amount) {
  if (!victim || victim.dead || victim.id === attacker.id) return;
  victim.hp = Math.max(0, victim.hp - amount);
  io.emit('hpUpdate', { id: victim.id, hp: victim.hp, hitBy: attacker.id });
  if (victim.hp <= 0) killPlayer(victim, attacker);
}

// ---------- Socket.io ----------
io.on('connection', (socket) => {
  let joined = false;

  socket.on('join', (data) => {
    if (joined) return;
    joined = true;
    data = data || {};
    const sp = SPAWNS[Math.floor(Math.random() * SPAWNS.length)];
    const startTix = Math.floor(clampNum(data.tix, 0, 1e9, 0)) + JOIN_TIX;
    const p = {
      id: socket.id,
      name: sanitizeName(data.name),
      nickColor: NICK_COLORS[Math.floor(Math.random() * NICK_COLORS.length)],
      skin: sanitizeSkin(data.skin),
      pos: [sp[0], sp[1], sp[2]],
      rot: 0,
      anim: 'idle',
      hp: MAX_HP,
      dead: false,
      tix: startTix,
      kos: 0,
      wos: 0,
      cd: {},
      respawnTimer: null,
      lastState: 0
    };
    players.set(socket.id, p);

    socket.emit('init', {
      id: p.id,
      self: publicPlayer(p),
      players: [...players.values()].filter((o) => o.id !== p.id).map(publicPlayer),
      walls: [...walls.values()].map((w) => ({ id: w.id, owner: w.owner, pos: w.pos, rot: w.rot })),
      maxHp: MAX_HP
    });
    socket.emit('tixAward', { amount: JOIN_TIX, reason: 'JOIN' });
    socket.broadcast.emit('playerJoined', publicPlayer(p));
    sendLeaderboard();
  });

  // Позиция / поворот / анимация
  socket.on('state', (s) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !s || !Array.isArray(s.pos)) return;
    const t = now();
    if (t - p.lastState < 20) return; // не чаще ~50 раз/с
    p.lastState = t;
    p.pos = [
      clampNum(s.pos[0], -1000, 1000),
      clampNum(s.pos[1], -500, 500),
      clampNum(s.pos[2], -1000, 1000)
    ];
    p.rot = clampNum(s.rot, -1000, 1000);
    p.anim = ['idle', 'walk', 'jump', 'sit'].includes(s.anim) ? s.anim : 'idle';
    const extra = {
      hold: clampNum(s.hold, 0, 4, 0) | 0 // выбранный слот хотбара
    };
    socket.volatile.broadcast.emit('state', {
      id: p.id, pos: p.pos, rot: p.rot, anim: p.anim, hold: extra.hold
    });
    if (p.pos[1] < VOID_Y) {
      p.hp = 0;
      io.emit('hpUpdate', { id: p.id, hp: 0, hitBy: null });
      killPlayer(p, null);
    }
  });

  // Смерть от падения/сброса (Reset Character)
  socket.on('reset', () => {
    const p = players.get(socket.id);
    if (!p || p.dead) return;
    p.hp = 0;
    io.emit('hpUpdate', { id: p.id, hp: 0, hitBy: null });
    killPlayer(p, null);
  });

  // Меч: swing / lunge
  socket.on('attack', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !d) return;
    const type = d.type === 'lunge' ? 'lunge' : 'swing';
    if (!cooldownOk(p, type, COOLDOWN[type])) return;
    io.emit('attack', { id: p.id, type });
    for (const target of players.values()) {
      if (target.id === p.id || target.dead) continue;
      if (dist(p.pos, target.pos) <= RANGE[type]) {
        damagePlayer(target, p, DAMAGE[type]);
      }
    }
  });

  // Superball: бросок
  socket.on('throwBall', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !d || !Array.isArray(d.pos) || !Array.isArray(d.vel)) return;
    if (!cooldownOk(p, 'ball', COOLDOWN.ball)) return;
    const id = ballSeq++;
    balls.set(id, { id, owner: p.id, t: now(), hit: new Set() });
    setTimeout(() => balls.delete(id), BALL_LIFETIME_MS + 1000);
    io.emit('ballThrown', {
      id,
      owner: p.id,
      pos: d.pos.slice(0, 3).map((v) => clampNum(v, -1000, 1000)),
      vel: d.vel.slice(0, 3).map((v) => clampNum(v, -200, 200))
    });
  });

  // Superball: попадание (сообщает клиент владельца мяча)
  socket.on('ballHit', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !d) return;
    const ball = balls.get(d.ballId);
    if (!ball || ball.owner !== p.id) return;
    if (now() - ball.t > BALL_LIFETIME_MS) return;
    const target = players.get(d.target);
    if (!target || target.dead || ball.hit.has(target.id)) return;
    if (dist(p.pos, target.pos) > 120) return;
    ball.hit.add(target.id);
    damagePlayer(target, p, DAMAGE.superball);
  });

  // Trowel: стена 3x3
  socket.on('buildWall', (d) => {
    const p = players.get(socket.id);
    if (!p || p.dead || !d || !Array.isArray(d.pos)) return;
    if (!cooldownOk(p, 'wall', COOLDOWN.wall)) return;
    const own = [...walls.values()].filter((w) => w.owner === p.id);
    if (own.length >= MAX_WALLS_PER_PLAYER) {
      const oldest = own[0];
      clearTimeout(oldest.timer);
      walls.delete(oldest.id);
      io.emit('wallRemoved', { id: oldest.id });
    }
    const id = wallSeq++;
    const wall = {
      id,
      owner: p.id,
      pos: d.pos.slice(0, 3).map((v) => clampNum(v, -1000, 1000)),
      rot: clampNum(d.rot, -1000, 1000)
    };
    wall.timer = setTimeout(() => {
      walls.delete(id);
      io.emit('wallRemoved', { id });
    }, WALL_LIFETIME_MS);
    walls.set(id, wall);
    io.emit('wallBuilt', { id, owner: p.id, pos: wall.pos, rot: wall.rot });
  });

  // Bloxy Cola: +30 HP
  socket.on('cola', () => {
    const p = players.get(socket.id);
    if (!p || p.dead) return;
    if (!cooldownOk(p, 'cola', COOLDOWN.cola)) return;
    p.hp = Math.min(MAX_HP, p.hp + 30);
    io.emit('cola', { id: p.id });
    io.emit('hpUpdate', { id: p.id, hp: p.hp, hitBy: null });
  });

  // Чат
  socket.on('chat', (text) => {
    const p = players.get(socket.id);
    if (!p) return;
    text = String(text || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 100);
    if (!text) return;
    if (!cooldownOk(p, 'chat', 400)) return;
    io.emit('chat', { id: p.id, name: p.name, nickColor: p.nickColor, text });
  });

  // Смена внешности (возврат из Customize)
  socket.on('skin', (skin) => {
    const p = players.get(socket.id);
    if (!p) return;
    p.skin = sanitizeSkin(skin);
    io.emit('skin', { id: p.id, skin: p.skin });
  });

  socket.on('disconnect', () => {
    const p = players.get(socket.id);
    if (!p) return;
    if (p.respawnTimer) clearTimeout(p.respawnTimer);
    players.delete(socket.id);
    io.emit('playerLeft', { id: socket.id });
    sendLeaderboard();
  });
});

// Периодическое обновление таблицы лидеров
setInterval(() => { if (players.size) sendLeaderboard(); }, 5000);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('Bloxy Classic server on port ' + PORT));
