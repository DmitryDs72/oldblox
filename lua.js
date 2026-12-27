/* ===== lua.js — Lua-скрипты OLDBLOX (Fengari = Lua 5.3 в браузере) =====
   Скрипты (часть "Script" из Studio) запускаются у каждого игрока при входе в плейс.
   API в стиле старого Roblox: print, wait, spawn, delay, workspace, game.Players.LocalPlayer,
   Instance.new("Part"), Vector3, Color3, BrickColor, part.Touched:Connect(fn), RunService.Heartbeat.
   Скрипт видит только своё окружение: нет io/os/debug/require; бесконечный цикл обрывается по лимиту инструкций. */
(function (root) {
  'use strict';

  const PRELUDE = String.raw`
local P = {}
for _, k in ipairs{'print','find','list','get','set','new','destroy','watch','pget','pset','players','message','who','budget'} do
  P[k] = _G['__' .. k]
end

-- ограничение размера строк (защита памяти)
local srep = string.rep
string.rep = function(s, n, sep)
  if #s * (tonumber(n) or 0) > 1000000 then error('string.rep: result too large', 2) end
  return srep(s, n, sep)
end

------------------------------------------------------------------ Vector3 / Color3 / BrickColor
local V3 = {}
V3.__index = function(t, k)
  if k == 'Magnitude' then return math.sqrt(t.X * t.X + t.Y * t.Y + t.Z * t.Z) end
  if k == 'Unit' then
    local m = math.sqrt(t.X * t.X + t.Y * t.Y + t.Z * t.Z)
    if m == 0 then return V3.new(0, 0, 0) end
    return V3.new(t.X / m, t.Y / m, t.Z / m)
  end
  return V3[k]
end
function V3.new(x, y, z) return setmetatable({ X = x or 0, Y = y or 0, Z = z or 0 }, V3) end
V3.__add = function(a, b) return V3.new(a.X + b.X, a.Y + b.Y, a.Z + b.Z) end
V3.__sub = function(a, b) return V3.new(a.X - b.X, a.Y - b.Y, a.Z - b.Z) end
V3.__unm = function(a) return V3.new(-a.X, -a.Y, -a.Z) end
V3.__mul = function(a, b)
  if type(a) == 'number' then return V3.new(a * b.X, a * b.Y, a * b.Z) end
  if type(b) == 'number' then return V3.new(a.X * b, a.Y * b, a.Z * b) end
  return V3.new(a.X * b.X, a.Y * b.Y, a.Z * b.Z)
end
V3.__div = function(a, b)
  if type(b) == 'number' then return V3.new(a.X / b, a.Y / b, a.Z / b) end
  return V3.new(a.X / b.X, a.Y / b.Y, a.Z / b.Z)
end
V3.__eq = function(a, b) return a.X == b.X and a.Y == b.Y and a.Z == b.Z end
V3.__tostring = function(a) return a.X .. ', ' .. a.Y .. ', ' .. a.Z end
function V3.Dot(a, b) return a.X * b.X + a.Y * b.Y + a.Z * b.Z end
function V3.Cross(a, b) return V3.new(a.Y * b.Z - a.Z * b.Y, a.Z * b.X - a.X * b.Z, a.X * b.Y - a.Y * b.X) end
function V3.Lerp(a, b, t) return a + (b - a) * t end
local Vector3 = { new = V3.new, zero = V3.new(0, 0, 0), one = V3.new(1, 1, 1) }

local C3 = {}
C3.__index = C3
C3.__tostring = function(c) return c.R .. ', ' .. c.G .. ', ' .. c.B end
local function clamp01(x) x = tonumber(x) or 0; if x < 0 then return 0 elseif x > 1 then return 1 end return x end
local function color3(r, g, b) return setmetatable({ R = clamp01(r), G = clamp01(g), B = clamp01(b) }, C3) end
local Color3 = {
  new = color3,
  fromRGB = function(r, g, b) return color3((r or 0) / 255, (g or 0) / 255, (b or 0) / 255) end
}
local function hex(h) return Color3.fromRGB(tonumber(h:sub(2, 3), 16), tonumber(h:sub(4, 5), 16), tonumber(h:sub(6, 7), 16)) end
local BC = {
  ['Bright yellow'] = '#f5cd30', ['Bright blue'] = '#0d69ac', ['Bright green'] = '#a4bd47', ['Br. yellowish green'] = '#a4bd47',
  ['Bright red'] = '#c4281c', ['White'] = '#f2f3f3', ['Black'] = '#111111', ['Really black'] = '#111111', ['Nougat'] = '#cc8e69',
  ['Medium stone grey'] = '#a3a2a5', ['Bright orange'] = '#da8541', ['Bright violet'] = '#6b327c', ['Dark green'] = '#287f47',
  ['Bright bluish green'] = '#009b9b', ['Pastel blue'] = '#80bbdb', ['Hot pink'] = '#ff66cc', ['Brown'] = '#7c5c46',
  ['Dark stone grey'] = '#635f62', ['Lime green'] = '#7ed321', ['Cyan'] = '#00e5ff', ['Really red'] = '#ff0000'
}
local BC_NAMES = {}
for k in pairs(BC) do BC_NAMES[#BC_NAMES + 1] = k end
table.sort(BC_NAMES)
local function brickcolor(name)
  local h = BC[name] or BC['Medium stone grey']
  return { Name = BC[name] and name or 'Medium stone grey', Color = hex(h) }
end
local BrickColor = {
  new = function(n) if type(n) == 'string' then return brickcolor(n) end return brickcolor('Medium stone grey') end,
  Random = function() return brickcolor(BC_NAMES[math.random(1, #BC_NAMES)]) end,
  Red = function() return brickcolor('Bright red') end, Blue = function() return brickcolor('Bright blue') end,
  Yellow = function() return brickcolor('Bright yellow') end, Green = function() return brickcolor('Dark green') end,
  White = function() return brickcolor('White') end, Black = function() return brickcolor('Black') end
}

------------------------------------------------------------------ Планировщик
local threads, clock, spawnThread = {}, 0, nil
local function newEvent()
  local ev = { handlers = {} }
  function ev:Connect(fn)
    local h = { fn = fn, on = true }
    self.handlers[#self.handlers + 1] = h
    local conn = { Connected = true }
    function conn:Disconnect() h.on = false; conn.Connected = false end
    if self.onConnect then self.onConnect() end
    return conn
  end
  function ev:Fire(...)
    for _, h in ipairs(self.handlers) do if h.on then spawnThread(h.fn, ...) end end
  end
  return ev
end
spawnThread = function(fn, ...)
  if type(fn) ~= 'function' then return end
  if #threads > 400 then return end
  threads[#threads + 1] = { co = coroutine.create(fn), wake = clock, first = true, args = table.pack(...) }
end
local function resume(t)
  P.budget()
  local ok, res
  if t.first then
    t.first = false
    ok, res = coroutine.resume(t.co, table.unpack(t.args, 1, t.args.n))
  else
    ok, res = coroutine.resume(t.co, clock - (t.since or clock))
  end
  if not ok then P.print(tostring(res), 'error'); t.dead = true
  elseif coroutine.status(t.co) == 'dead' then t.dead = true
  else t.since = clock; t.wake = clock + (tonumber(res) or 0.03) end
end
local function wait(t) return coroutine.yield(math.max(tonumber(t) or 0.03, 0.03)) end
local function spawn(fn) spawnThread(fn) end
local function delay(t, fn) spawnThread(function() wait(t); fn() end) end

------------------------------------------------------------------ Части (Part)
local Workspace, wrapPart
local proxies = setmetatable({}, { __mode = 'v' })
local PartMT = {}
local DEF = { Name = 'Part', Transparency = 0, CanCollide = true, Anchored = true }
local function live(t) return rawget(t, '_id') end
local function pend(t) return rawget(t, '_pend') end

PartMT.__index = function(t, k)
  local id = live(t)
  if k == 'ClassName' then return 'Part' end
  if k == 'Touched' then
    local ev = rawget(t, '_touched')
    if not ev then
      ev = newEvent()
      ev.onConnect = function() local i = live(t); if i then P.watch(i) end end
      rawset(t, '_touched', ev)
    end
    return ev
  end
  if k == 'Destroy' then
    return function(self)
      local i = live(self)
      if i then P.destroy(i); proxies[i] = nil; rawset(self, '_id', nil) end
      rawset(self, '_pend', nil); rawset(self, '_dead', true)
    end
  end
  if k == 'Parent' then if id then return Workspace end return nil end
  if not id then
    local p = pend(t)
    if not p then return nil end
    if k == 'BrickColor' then return nil end
    return p[k]
  end
  if k == 'Name' or k == 'Transparency' or k == 'CanCollide' or k == 'Anchored' then return P.get(id, k) end
  if k == 'Position' or k == 'Size' then return V3.new(P.get(id, k)) end
  if k == 'Color' then return color3(P.get(id, 'Color')) end
  return nil
end
PartMT.__newindex = function(t, k, v)
  local id = live(t)
  if k == 'Parent' then
    if v == nil then
      if id then P.destroy(id); proxies[id] = nil; rawset(t, '_id', nil) end
      rawset(t, '_dead', true)
    elseif not id and not rawget(t, '_dead') then
      local p, pos, sz, c = pend(t), pend(t).Position, pend(t).Size, pend(t).Color
      local nid = P.new(p.Name, pos.X, pos.Y, pos.Z, sz.X, sz.Y, sz.Z, c.R, c.G, c.B)
      rawset(t, '_id', nid); proxies[nid] = t
      P.set(nid, 'Transparency', p.Transparency); P.set(nid, 'CanCollide', p.CanCollide)
      if rawget(t, '_touched') and #rawget(t, '_touched').handlers > 0 then P.watch(nid) end
    end
    return
  end
  if k == 'BrickColor' then k = 'Color'; v = v and v.Color end
  if not id then local p = pend(t); if p then p[k] = v end return end
  if k == 'Position' then P.set(id, 'Position', v.X, v.Y, v.Z)
  elseif k == 'Color' then P.set(id, 'Color', v.R, v.G, v.B)
  elseif k == 'Name' or k == 'Transparency' or k == 'CanCollide' then P.set(id, k, v) end
end
wrapPart = function(id)
  local p = proxies[id]
  if p then return p end
  p = setmetatable({ _id = id }, PartMT)
  proxies[id] = p
  return p
end
local Instance = {
  new = function(class)
    if class ~= 'Part' then error('Instance.new: only "Part" is supported', 2) end
    return setmetatable({ _pend = { Name = 'Part', Position = V3.new(0, 5, 0), Size = V3.new(4, 1, 2), Color = color3(0.64, 0.64, 0.65), Transparency = 0, CanCollide = true, Anchored = true } }, PartMT)
  end
}

Workspace = setmetatable({}, { __index = function(t, k)
  if k == 'Name' then return 'Workspace' end
  if k == 'ClassName' then return 'Workspace' end
  if k == 'FindFirstChild' then return function(self, name) local id = P.find(tostring(name)); if id then return wrapPart(id) end return nil end end
  if k == 'GetChildren' then return function(self) local out = {}; for _, id in ipairs(P.list()) do out[#out + 1] = wrapPart(id) end return out end end
  if type(k) == 'string' then local id = P.find(k); if id then return wrapPart(id) end end
  return nil
end })

------------------------------------------------------------------ Игрок
local pname, puid = P.who()
local Humanoid = setmetatable({ Name = 'Humanoid', ClassName = 'Humanoid' }, {
  __index = function(t, k)
    if k == 'Health' or k == 'MaxHealth' or k == 'WalkSpeed' or k == 'JumpPower' then return (P.pget(k)) end
    if k == 'TakeDamage' then return function(self, n) P.pset('Health', (P.pget('Health')) - (tonumber(n) or 0)) end end
    return nil
  end,
  __newindex = function(t, k, v)
    if k == 'Health' or k == 'WalkSpeed' or k == 'JumpPower' then P.pset(k, tonumber(v) or 0) end
  end
})
local Root = setmetatable({ Name = 'HumanoidRootPart', ClassName = 'Part' }, {
  __index = function(t, k) if k == 'Position' then return V3.new(P.pget('Position')) end return nil end,
  __newindex = function(t, k, v) if k == 'Position' then P.pset('Position', v.X, v.Y, v.Z) end end
})
local Character
Character = setmetatable({ Name = pname, ClassName = 'Model', Humanoid = Humanoid, HumanoidRootPart = Root }, {
  __index = function(t, k)
    if k == 'FindFirstChild' then
      return function(self, n)
        if n == 'Humanoid' then return Humanoid end
        if n == 'HumanoidRootPart' or n == 'Torso' or n == 'Head' then return Root end
        return nil
      end
    end
    return nil
  end
})
Root.Parent = nil
local LocalPlayer = { Name = pname, UserId = puid, ClassName = 'Player', Character = Character }
function LocalPlayer:Message(text) P.message(tostring(text)) end
local Players = { LocalPlayer = LocalPlayer, PlayerAdded = newEvent(), PlayerRemoving = newEvent() }
function Players:GetPlayers()
  local out = {}
  for _, n in ipairs(P.players()) do out[#out + 1] = (n == pname) and LocalPlayer or { Name = n, ClassName = 'Player' } end
  return out
end
function Players:GetPlayerFromCharacter(c) if c == Character then return LocalPlayer end return nil end
local Heartbeat = newEvent()
local RunService = { Heartbeat = Heartbeat, Stepped = Heartbeat, RenderStepped = Heartbeat }
local game = {
  Workspace = Workspace, Players = Players, Name = 'Game',
  GetService = function(self, n)
    if n == 'Workspace' then return Workspace elseif n == 'Players' then return Players elseif n == 'RunService' then return RunService end
    return nil
  end
}
local HitPart = { Name = 'HumanoidRootPart', ClassName = 'Part', Parent = Character }

------------------------------------------------------------------ Окружение скриптов
local function copy(t) local o = {}; for k, v in pairs(t) do o[k] = v end return o end
local function out(kind) return function(...)
  local a = table.pack(...); local s = {}
  for i = 1, a.n do s[#s + 1] = tostring(a[i]) end
  P.print(table.concat(s, ' '), kind)
end end
local ENV = {
  assert = assert, error = error, ipairs = ipairs, next = next, pairs = pairs, pcall = pcall, xpcall = xpcall, select = select,
  tonumber = tonumber, tostring = tostring, type = type, unpack = table.unpack, rawget = rawget, rawset = rawset, rawequal = rawequal,
  setmetatable = setmetatable, getmetatable = getmetatable,
  math = copy(math), string = copy(string), table = copy(table), utf8 = copy(utf8),
  os = { time = function() return math.floor(clock) end, clock = function() return clock end },
  print = out('print'), warn = out('warn'), wait = wait, spawn = spawn, delay = delay, tick = function() return clock end, time = function() return clock end,
  task = { wait = wait, spawn = spawn, delay = delay },
  game = game, workspace = Workspace, Workspace = Workspace, Players = Players,
  Vector3 = Vector3, Color3 = Color3, BrickColor = BrickColor, Instance = Instance
}
ENV._G = ENV

function __run(src, name)
  local f, err = load(src, '=' .. name, 't', ENV)
  if not f then P.print(tostring(err), 'error'); return end
  spawnThread(f)
end
function __step(dt)
  clock = clock + dt
  Heartbeat:Fire(dt)
  local n = #threads
  for i = 1, n do
    local t = threads[i]
    if t and not t.dead and t.wake <= clock then resume(t) end
  end
  local alive = {}
  for _, t in ipairs(threads) do if not t.dead then alive[#alive + 1] = t end end
  threads = alive
end
function __fire(kind, a, b)
  if kind == 'touched' then
    local p = proxies[a]
    local ev = p and rawget(p, '_touched')
    if ev then ev:Fire(HitPart) end
  elseif kind == 'playerAdded' then Players.PlayerAdded:Fire({ Name = a, ClassName = 'Player' })
  elseif kind == 'playerRemoving' then Players.PlayerRemoving:Fire({ Name = a, ClassName = 'Player' }) end
end

-- убираем опасные библиотеки из глобального состояния
io, os, debug, package, require, dofile, loadfile, collectgarbage = nil, nil, nil, nil, nil, nil, nil, nil
`;

  function create(host) {
    const F = root.fengari;
    if (!F) return null;
    const { lua, lauxlib, lualib, to_luastring } = F;
    const L = lauxlib.luaL_newstate();
    lualib.luaL_openlibs(L);
    const S = (s) => to_luastring(String(s));
    let budget = 0, closed = false;
    const LIMIT = 40; // * 100000 инструкций на один запуск потока

    const arg = (st, i) => {
      switch (lua.lua_type(st, i)) {
        case lua.LUA_TNUMBER: return lua.lua_tonumber(st, i);
        case lua.LUA_TSTRING: return lua.lua_tojsstring(st, i);
        case lua.LUA_TBOOLEAN: return !!lua.lua_toboolean(st, i);
        default: return null;
      }
    };
    const push = (st, v) => {
      if (v == null) lua.lua_pushnil(st);
      else if (typeof v === 'number') { if (Number.isInteger(v) && Math.abs(v) < 9007199254740991) lua.lua_pushinteger(st, v); else lua.lua_pushnumber(st, v); }
      else if (typeof v === 'boolean') lua.lua_pushboolean(st, v ? 1 : 0);
      else if (Array.isArray(v)) { lua.lua_createtable(st, v.length, 0); v.forEach((x, i) => { push(st, x); lua.lua_rawseti(st, -2, i + 1); }); }
      else lua.lua_pushstring(st, S(v));
    };
    const def = (name, fn) => {
      lua.lua_pushjsfunction(L, (st) => {
        try {
          const r = fn((i) => arg(st, i));
          if (r === undefined) return 0;
          const vals = Array.isArray(r) && r.__multi ? r : [r];
          vals.forEach((v) => push(st, v));
          return vals.length;
        } catch (e) { lua.lua_pushstring(st, S(e && e.message ? e.message : e)); return lua.lua_error(st); }
      });
      lua.lua_setglobal(L, S('__' + name));
    };
    const multi = (...a) => { a.__multi = true; return a; };

    def('print', (a) => { host.print(String(a(1)), String(a(2) || 'print')); });
    def('find', (a) => { const id = host.findPart(String(a(1))); return id == null ? null : id; });
    def('list', () => host.listParts());
    def('get', (a) => multi(...host.getProp(a(1), String(a(2)))));
    def('set', (a) => { host.setProp(a(1), String(a(2)), [a(3), a(4), a(5)]); });
    def('new', (a) => host.newPart({ name: a(1), p: [a(2), a(3), a(4)], s: [a(5), a(6), a(7)], c: [a(8), a(9), a(10)] }));
    def('destroy', (a) => { host.destroyPart(a(1)); });
    def('watch', (a) => { host.watchTouch(a(1)); });
    def('pget', (a) => multi(...host.playerGet(String(a(1)))));
    def('pset', (a) => { host.playerSet(String(a(1)), [a(2), a(3), a(4)]); });
    def('players', () => host.playerNames());
    def('message', (a) => { host.message(String(a(1))); });
    def('who', () => { const w = host.who(); return multi(w.name, w.uid); });
    def('budget', () => { budget = 0; });

    lua.lua_sethook(L, (st) => {
      if (++budget > LIMIT) lauxlib.luaL_error(st, S('script exceeded the execution time limit (infinite loop?)'));
    }, lua.LUA_MASKCOUNT, 100000);

    const check = (status) => {
      if (status !== lua.LUA_OK) { const m = lua.lua_tojsstring(L, -1); lua.lua_pop(L, 1); throw new Error(m); }
    };
    check(lauxlib.luaL_loadstring(L, S(PRELUDE)));
    check(lua.lua_pcall(L, 0, 0, 0));

    const call = (name, ...args) => {
      if (closed) return;
      lua.lua_getglobal(L, S(name));
      args.forEach((v) => push(L, v));
      const st = lua.lua_pcall(L, args.length, 0, 0);
      if (st !== lua.LUA_OK) { const m = lua.lua_tojsstring(L, -1); lua.lua_pop(L, 1); host.print(m, 'error'); }
    };
    return {
      run(name, src) { budget = 0; call('__run', String(src), String(name)); },
      step(dt) { budget = 0; call('__step', dt); },
      fire(kind, a, b) { budget = 0; call('__fire', kind, a == null ? null : a, b == null ? null : b); },
      close() { closed = true; try { lua.lua_close(L); } catch (e) { /* ignore */ } }
    };
  }

  root.LuaRT = { create, available: () => !!root.fengari };
})(typeof window !== 'undefined' ? window : globalThis);
