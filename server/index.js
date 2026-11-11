'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const { GoitaGame } = require('./game');
const { botAction } = require('./bot');
const { rlAction, dqnAction } = require('./rl_bot');

const PORT = process.env.PORT || 3000;
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '';
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || '';
const configuredLobbyGraceMs = Number(process.env.LOBBY_GRACE_MS);
const LOBBY_GRACE_MS = Number.isFinite(configuredLobbyGraceMs) && process.env.LOBBY_GRACE_MS !== undefined
  ? Math.max(0, configuredLobbyGraceMs)
  : 60_000;

const app = express();
app.use(express.json());
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const BUILD_ID = (process.env.RENDER_GIT_COMMIT || String(Date.now())).slice(0, 12);
const INDEX_HTML = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8')
  .replace('href="css/style.css"', `href="css/style.css?v=${BUILD_ID}"`)
  .replace('src="js/main.js"', `src="js/main.js?v=${BUILD_ID}"`);
const noCache = (res) => res.setHeader('Cache-Control', 'no-cache');
app.get(['/', '/index.html'], (_req, res) => { noCache(res); res.type('html').send(INDEX_HTML); });
app.use(express.static(PUBLIC_DIR, { setHeaders: noCache }));

app.get('/healthz', (_req, res) => res.json({ ok: true }));
app.get('/api/discord-config', (_req, res) => res.json({ clientId: DISCORD_CLIENT_ID || null }));

// Discord Embedded App SDK：code → access_token
app.post('/api/token', async (req, res) => {
  try {
    const { code } = req.body || {};
    if (!code || !DISCORD_CLIENT_ID) return res.status(400).json({ error: 'discord not configured' });
    const r = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
      }),
    });
    if (!r.ok) console.warn('discord token exchange failed', r.status);
    const data = await r.json();
    res.status(r.status).json(data);
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
});

const server = http.createServer(app);
const io = new Server(server, { serveClient: true });

// ─── 房間 ────────────────────────────────────────────────────────────────
const rooms = new Map();
const lobbyGraceTimers = new Map();
const dcRooms = new Map(); // discord instanceId -> room code
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode = () => Array.from({ length: 4 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');

function newRoom(code) {
  const room = {
    code, host: -1, hostMember: null, started: false, game: null, cpuType: 'search',
    botTimer: null, lastActive: Date.now(),
    members: [],
    seats: [null, null, null, null],
  };
  rooms.set(code, room);
  return room;
}

const cleanName = (name, fallback) => String(name || '').trim().slice(0, 16) || fallback;
const eligibleMembers = (room) => room.members.filter((member) => !member.spectate).slice(0, 4);
const isHostSocket = (room, socket) => socket.data.member === room.hostMember;

function startedSeatForSocket(socket, requireSeat = true) {
  const code = socket.data.roomCode;
  const member = socket.data.member;
  const room = code && member ? rooms.get(code) : null;
  if (!room || !member) return { room, seat: null, error: 'NOT_IN_ROOM' };
  const seat = room.started ? room.seats.indexOf(member) : -1;
  if (seat < 0 && requireSeat) return { room, seat, error: 'NOT_SEATED' };
  return { room, seat, member, error: null };
}

function rejectStaleAction(socket, cb, event) {
  console.warn('in-game action rejected', {
    code: socket.data.roomCode || null,
    reason: 'STALE',
    event,
    phase: (rooms.get(socket.data.roomCode) || {}).game?.phase || null,
  });
  return cb && cb({ ok: false, error: 'STALE' });
}

function refreshHostSeat(room) {
  room.host = room.started && room.hostMember ? room.seats.indexOf(room.hostMember) : -1;
}

function migrateHost(room) {
  if (!room.members.includes(room.hostMember)) {
    room.hostMember = room.members.find((member) => !member.bot && member.connected) || null;
  }
  refreshHostSeat(room);
}

function setMemberSocket(socket, room, member) {
  const oldSocket = member.socketId && io.sockets.sockets.get(member.socketId);
  if (oldSocket && oldSocket.id !== socket.id) {
    oldSocket.data.roomCode = null;
    oldSocket.data.member = null;
    oldSocket.data.seat = null;
    oldSocket.leave(room.code);
  }
  member.connected = true;
  member.socketId = socket.id;
  socket.data.roomCode = room.code;
  socket.data.member = member;
  const seat = room.started ? room.seats.indexOf(member) : -1;
  socket.data.seat = seat >= 0 ? seat : null;
  socket.join(room.code);
}

// 加入（或重連）房間：回傳 { ok, code, seat, token, me } 或 { ok:false, error }
function joinRoom(socket, room, name, token) {
  if (token) {
    const member = room.members.find((item) => !item.bot && item.token === token);
    if (member) {
      clearMemberGraceTimer(member);
      setMemberSocket(socket, room, member);
      if (!room.hostMember) room.hostMember = member;
      refreshHostSeat(room);
      broadcast(room, null);
      return {
        ok: true, code: room.code, seat: socket.data.seat, token,
        me: room.members.indexOf(member),
      };
    }
  }
  if (room.members.length >= 12) return { ok: false, error: '房間已滿' };
  const member = {
    name: cleanName(name, `Player ${room.members.length + 1}`),
    token: crypto.randomUUID(),
    bot: false,
    connected: true,
    socketId: socket.id,
    spectate: !!room.started,
  };
  room.members.push(member);
  if (!room.hostMember) room.hostMember = member;
  setMemberSocket(socket, room, member);
  refreshHostSeat(room);
  broadcast(room, null);
  return {
    ok: true, code: room.code, seat: socket.data.seat, token: member.token,
    me: room.members.indexOf(member),
  };
}

function roomSummary(room) {
  const eligible = eligibleMembers(room);
  return {
    code: room.code,
    host: room.host,
    started: room.started,
    cpuType: room.cpuType,
    seats: room.seats.map((s) => (s ? { name: s.name, bot: !!s.bot, connected: !!s.connected } : null)),
    members: room.members.map((member) => ({
      name: member.name,
      bot: !!member.bot,
      connected: !!member.connected,
      spectate: !!member.spectate,
      host: member === room.hostMember,
      eligible: room.started ? room.seats.includes(member) : eligible.includes(member),
    })),
  };
}

function personalizedEvents(seat, events) {
  return events.map((ev) => {
    if (ev.type === 'open' && ev.down && ev.seat !== seat) return { ...ev, down: 'hidden' };
    return ev;
  });
}

function broadcast(room, events) {
  refreshHostSeat(room);
  for (const member of room.members) {
    if (!member.socketId || member.bot) continue;
    const sock = io.sockets.sockets.get(member.socketId);
    if (!sock) continue;
    const seat = room.started ? room.seats.indexOf(member) : -1;
    if (events && events.length) sock.emit('events', personalizedEvents(seat, events));
    sock.emit('state', {
      room: roomSummary(room),
      view: room.game
        ? (seat >= 0 ? room.game.viewFor(seat) : room.game.spectatorView())
        : null,
      you: seat >= 0 ? seat : null,
      me: room.members.indexOf(member),
      spectator: room.game ? seat < 0 : !eligibleMembers(room).includes(member),
    });
  }
}

function clearMemberGraceTimer(member) {
  if (!lobbyGraceTimers.has(member)) return;
  clearTimeout(lobbyGraceTimers.get(member));
  lobbyGraceTimers.delete(member);
}

function clearRoomMemberGraceTimers(room) {
  for (const member of room.members) {
    clearMemberGraceTimer(member);
  }
}

function removeMember(room, member) {
  const memberIndex = room.members.indexOf(member);
  if (memberIndex < 0) return false;
  clearMemberGraceTimer(member);
  const sock = member.socketId && io.sockets.sockets.get(member.socketId);
  if (sock && sock.data.member === member) {
    sock.data.roomCode = null;
    sock.data.member = null;
    sock.data.seat = null;
    sock.leave(room.code);
  }
  member.connected = false;
  member.socketId = null;
  room.members.splice(memberIndex, 1);
  if (room.hostMember === member) {
    room.hostMember = room.members.find((item) => !item.bot && item.connected) || null;
  } else {
    migrateHost(room);
  }
  refreshHostSeat(room);
  room.lastActive = Date.now();
  if (!room.members.some((item) => !item.bot)) {
    if (room.botTimer) clearTimeout(room.botTimer);
    clearRoomMemberGraceTimers(room);
    rooms.delete(room.code);
    for (const [instanceId, code] of dcRooms) {
      if (code === room.code) dcRooms.delete(instanceId);
    }
    return true;
  }
  broadcast(room, null);
  return true;
}

function scheduleMemberGraceTimer(room, member) {
  clearMemberGraceTimer(member);
  const timer = setTimeout(() => {
    if (lobbyGraceTimers.get(member) !== timer) return;
    lobbyGraceTimers.delete(member);
    if (rooms.get(room.code) !== room || member.connected || member.socketId) return;
    if (room.started && room.seats.includes(member)) return;
    removeMember(room, member);
  }, LOBBY_GRACE_MS);
  lobbyGraceTimers.set(member, timer);
}

function shuffleRematchSeats(room) {
  const seats = room.seats;
  const pairings = [
    [[seats[0], seats[1]], [seats[2], seats[3]]],
    [[seats[0], seats[3]], [seats[1], seats[2]]],
  ];
  const pair = pairings[crypto.randomInt(pairings.length)];
  const teams = pair.map((members) => crypto.randomInt(2) ? members.slice().reverse() : members.slice());
  if (crypto.randomInt(2)) teams.reverse();
  room.seats = [teams[0][0], teams[1][0], teams[0][1], teams[1][1]];
}

function shuffleMembers(members) {
  const result = members.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function scheduleBot(room) {
  if (!room.game || room.game.phase === 'matchEnd' || room.game.phase === 'roundEnd') return;
  const a = room.game.awaiter;
  if (!a) return;
  const seat = room.seats[a.seat];
  if (!seat || !seat.bot) return;
  if (room.botTimer) clearTimeout(room.botTimer);
  const delay = 700 + Math.random() * 900;
  const started = Date.now();
  const action = room.cpuType === 'rl' ? rlAction(room.game, a.seat)
    : room.cpuType === 'dqn' ? dqnAction(room.game, a.seat)
      : botAction(room.game, a.seat);
  if (!action) return;
  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    const res = room.game.act(a.seat, action);
    if (!res.ok) { console.error('bot illegal', res.error); return; }
    room.lastActive = Date.now();
    broadcast(room, res.events);
    scheduleBot(room);
  }, Math.max(0, delay - (Date.now() - started)));
}

function cleanupRooms() {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const anyConnected = room.members.some((member) => member.connected && !member.bot);
    if (!anyConnected && now - room.lastActive > 15 * 60 * 1000) {
      if (room.botTimer) clearTimeout(room.botTimer);
      clearRoomMemberGraceTimers(room);
      rooms.delete(code);
      for (const [instanceId, roomCode] of dcRooms) {
        if (roomCode === code) dcRooms.delete(instanceId);
      }
    }
  }
}
setInterval(cleanupRooms, 60 * 1000).unref();

// ─── Socket ──────────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  const leaveRoom = (explicit = false) => {
    const code = socket.data.roomCode;
    const member = socket.data.member;
    socket.data.roomCode = null;
    socket.data.member = null;
    socket.data.seat = null;
    if (code == null || !member) return;
    const room = rooms.get(code);
    if (!room) return;
    if (member.socketId !== socket.id) return;
    if (room.started && room.seats.includes(member)) {
      member.connected = false;
      member.socketId = null;
      if (explicit && room.hostMember === member) {
        room.hostMember = room.members.find((item) => !item.bot && item.connected) || null;
      }
      socket.leave(room.code);
      room.lastActive = Date.now();
      refreshHostSeat(room);
      broadcast(room, null);
    } else if (explicit) {
      removeMember(room, member);
    } else {
      member.connected = false;
      member.socketId = null;
      scheduleMemberGraceTimer(room, member);
      room.lastActive = Date.now();
      broadcast(room, null);
    }
  };

  socket.on('create', ({ name }, cb) => {
    let code = makeCode();
    while (rooms.has(code)) code = makeCode();
    const room = newRoom(code);
    const result = joinRoom(socket, room, name, null);
    if (cb) cb(result);
  });

  socket.on('join', ({ code, name, token }, cb) => {
    code = String(code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return cb && cb({ ok: false, error: '找不到房間' });
    const result = joinRoom(socket, room, name, token);
    if (cb) cb(result);
  });

  // Discord Activity：以 instanceId 對應一個固定房間
  socket.on('dcJoin', ({ instanceId, name, token }, cb) => {
    instanceId = String(instanceId || '').slice(0, 64);
    if (!instanceId) return cb && cb({ ok: false, error: 'no instance' });
    let code = dcRooms.get(instanceId);
    if (!code || !rooms.has(code)) {
      code = makeCode();
      while (rooms.has(code)) code = makeCode();
      const room = newRoom(code);
      room.dcInstance = instanceId;
      dcRooms.set(instanceId, code);
    }
    const result = joinRoom(socket, rooms.get(code), name, token);
    if (cb) cb(result);
  });

  socket.on('setCpuType', (payload = {}, cb) => {
    const room = rooms.get(socket.data.roomCode);
    const cpuType = payload && payload.cpuType;
    if (!room || room.started || !isHostSocket(room, socket)
      || !['search', 'rl', 'dqn'].includes(cpuType)) {
      return cb && cb({ ok: false });
    }
    room.cpuType = cpuType;
    if (cb) cb({ ok: true });
    broadcast(room, null);
  });

  socket.on('addBot', (_q, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.started || !isHostSocket(room, socket)) return cb && cb({ ok: false });
    if (eligibleMembers(room).length >= 4) return cb && cb({ ok: false });
    const used = new Set(room.members.filter((member) => member.bot).map((member) => member.name));
    let n = 1;
    while (used.has(`CPU ${n}`)) n++;
    room.members.push({
      name: `CPU ${n}`, token: 'bot', bot: true, connected: true, socketId: null, spectate: false,
    });
    if (cb) cb({ ok: true });
    broadcast(room, null);
  });

  socket.on('removeMember', ({ index }, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.started || !isHostSocket(room, socket)) return cb && cb({ ok: false });
    const member = room.members[index];
    if (!member || !member.bot) return cb && cb({ ok: false });
    removeMember(room, member);
    if (cb) cb({ ok: true });
  });

  socket.on('start', (_q, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.started || !isHostSocket(room, socket)) return cb && cb({ ok: false });
    const eligible = eligibleMembers(room);
    if (eligible.length < 4) return cb && cb({ ok: false, error: '需要 4 位玩家' });
    room.seats = shuffleMembers(eligible);
    room.started = true;
    for (const member of room.seats) clearMemberGraceTimer(member);
    for (const member of room.members) {
      const memberSocket = member.socketId && io.sockets.sockets.get(member.socketId);
      if (memberSocket) memberSocket.data.seat = room.seats.indexOf(member) >= 0 ? room.seats.indexOf(member) : null;
    }
    refreshHostSeat(room);
    room.game = new GoitaGame();
    room.lastActive = Date.now();
    const events = room.game.deal();
    if (cb) cb({ ok: true });
    broadcast(room, events);
    scheduleBot(room);
  });

  socket.on('act', ({ action }, cb) => {
    const { room, seat, error } = startedSeatForSocket(socket);
    const reject = (reason) => {
      console.warn('act rejected', {
        code: socket.data.roomCode || null,
        seat,
        reason,
        type: action && action.type,
      });
      return cb && cb({ ok: false, error: reason });
    };
    if (error) return reject(error);
    if (!room.game) return reject('NOT_IN_ROOM');
    const res = room.game.act(seat, action);
    if (!res.ok) return reject(res.error);
    room.lastActive = Date.now();
    if (cb) cb({ ok: true });
    broadcast(room, res.events);
    scheduleBot(room);
  });

  socket.on('nextRound', (_q, cb) => {
    const { room, error } = startedSeatForSocket(socket);
    if (error) return cb && cb({ ok: false, error });
    if (!room.game) return cb && cb({ ok: false });
    if (room.game.phase !== 'roundEnd') return rejectStaleAction(socket, cb, 'nextRound');
    const res = room.game.startNextRound();
    if (!res.ok) return cb && cb({ ok: false });
    if (cb) cb({ ok: true });
    broadcast(room, res.events);
    scheduleBot(room);
  });

  socket.on('rematch', ({ mode = 'same' } = {}, cb) => {
    const { room, error } = startedSeatForSocket(socket, false);
    if (error) return cb && cb({ ok: false, error });
    if (!isHostSocket(room, socket) || !room.game || !['same', 'shuffle'].includes(mode)) {
      return cb && cb({ ok: false });
    }
    if (room.game.phase !== 'matchEnd') return rejectStaleAction(socket, cb, 'rematch');
    if (room.botTimer) clearTimeout(room.botTimer);
    room.botTimer = null;
    if (mode === 'shuffle') {
      shuffleRematchSeats(room);
    }
    room.seats.forEach((member, index) => {
      const memberSocket = member.socketId && io.sockets.sockets.get(member.socketId);
      if (memberSocket) memberSocket.data.seat = index;
    });
    room.game = new GoitaGame();
    room.started = true;
    refreshHostSeat(room);
    room.lastActive = Date.now();
    const events = room.game.deal();
    if (cb) cb({ ok: true });
    broadcast(room, events);
    scheduleBot(room);
  });

  socket.on('toLobby', (_q, cb) => {
    const { room, error } = startedSeatForSocket(socket, false);
    if (error) return cb && cb({ ok: false, error });
    if (!isHostSocket(room, socket) || !room.game) {
      return cb && cb({ ok: false });
    }
    if (room.game.phase !== 'matchEnd') return rejectStaleAction(socket, cb, 'toLobby');
    if (room.botTimer) clearTimeout(room.botTimer);
    room.botTimer = null;
    room.game = null;
    room.started = false;
    room.seats = [null, null, null, null];
    refreshHostSeat(room);
    for (const member of room.members) {
      const memberSocket = member.socketId && io.sockets.sockets.get(member.socketId);
      if (memberSocket) memberSocket.data.seat = null;
      else if (!member.bot) scheduleMemberGraceTimer(room, member);
    }
    room.lastActive = Date.now();
    if (cb) cb({ ok: true });
    broadcast(room, null);
  });

  socket.on('spectate', ({ on }, cb) => {
    const room = rooms.get(socket.data.roomCode);
    const member = socket.data.member;
    if (!room || room.started || !member || !room.members.includes(member)) {
      return cb && cb({ ok: false });
    }
    member.spectate = !!on;
    if (cb) cb({ ok: true });
    broadcast(room, null);
  });

  socket.on('rename', ({ name }, cb) => {
    const room = rooms.get(socket.data.roomCode);
    const member = socket.data.member;
    const cleaned = String(name || '').trim();
    if (!room || !member || !room.members.includes(member) || cleaned.length < 1 || cleaned.length > 16) {
      return cb && cb({ ok: false, error: '名稱需為 1–16 個字' });
    }
    member.name = cleaned;
    if (cb) cb({ ok: true, name: cleaned });
    broadcast(room, null);
  });

  socket.on('chat', ({ text }, cb) => {
    const room = rooms.get(socket.data.roomCode);
    const member = socket.data.member;
    if (!room || !member || !room.members.includes(member)) return cb && cb({ ok: false });
    const seat = room.started ? room.seats.indexOf(member) : -1;
    const msg = {
      seat: seat >= 0 ? seat : null, name: member.name, text: String(text).slice(0, 200), ts: Date.now(),
    };
    io.to(room.code).emit('chat', msg);
    if (cb) cb({ ok: true });
  });

  socket.on('leave', () => leaveRoom(true));
  socket.on('disconnect', () => leaveRoom(false));
});

server.listen(PORT, () => console.log(`pokemon-goita listening on :${PORT}`));
