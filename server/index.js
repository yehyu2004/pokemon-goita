'use strict';
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const { GoitaGame } = require('./game');
const { botAction } = require('./bot');

const PORT = process.env.PORT || 3000;
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '';
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || '';
const configuredLobbyGraceMs = Number(process.env.LOBBY_GRACE_MS);
const LOBBY_GRACE_MS = Number.isFinite(configuredLobbyGraceMs) && process.env.LOBBY_GRACE_MS !== undefined
  ? Math.max(0, configuredLobbyGraceMs)
  : 60_000;

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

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
    code, host: -1, started: false, game: null, botTimer: null, lastActive: Date.now(),
    seats: [null, null, null, null],
  };
  rooms.set(code, room);
  return room;
}

// 加入（或重連）房間：回傳 { ok, seat, token } 或 { ok:false, error }
function joinRoom(socket, room, name, token) {
  if (token) {
    const s = room.seats.findIndex((x) => x && !x.bot && x.token === token);
    if (s >= 0) {
      clearLobbyGraceTimer(room.seats[s]);
      room.seats[s].socketId = socket.id;
      room.seats[s].connected = true;
      if (name) room.seats[s].name = String(name).slice(0, 16);
      socket.data.roomCode = room.code; socket.data.seat = s;
      socket.join(room.code);
      broadcast(room, null);
      return { ok: true, code: room.code, seat: s, token };
    }
  }
  if (room.started) return { ok: false, error: '遊戲已開始' };
  const s = room.seats.findIndex((x) => !x);
  if (s < 0) return { ok: false, error: '房間已滿' };
  const t = crypto.randomUUID();
  room.seats[s] = { name: String(name || `Player ${s + 1}`).slice(0, 16), token: t, bot: false, connected: true, socketId: socket.id };
  if (room.host < 0) room.host = s;
  socket.data.roomCode = room.code; socket.data.seat = s;
  socket.join(room.code);
  broadcast(room, null);
  return { ok: true, code: room.code, seat: s, token: t };
}

function roomSummary(room) {
  return {
    code: room.code,
    host: room.host,
    started: room.started,
    seats: room.seats.map((s) => (s ? { name: s.name, bot: !!s.bot, connected: !!s.connected } : null)),
  };
}

function personalizedEvents(seat, events) {
  return events.map((ev) => {
    if (ev.type === 'open' && ev.down && ev.seat !== seat) return { ...ev, down: 'hidden' };
    return ev;
  });
}

function broadcast(room, events) {
  for (let s = 0; s < 4; s++) {
    const seat = room.seats[s];
    if (!seat || !seat.socketId || seat.bot) continue;
    const sock = io.sockets.sockets.get(seat.socketId);
    if (!sock) continue;
    if (events && events.length) sock.emit('events', personalizedEvents(s, events));
    sock.emit('state', {
      room: roomSummary(room),
      view: room.game ? room.game.viewFor(s) : null,
      you: s,
    });
  }
}

function clearLobbyGraceTimer(seat) {
  if (!lobbyGraceTimers.has(seat)) return;
  clearTimeout(lobbyGraceTimers.get(seat));
  lobbyGraceTimers.delete(seat);
}

function clearRoomLobbyGraceTimers(room) {
  for (const seat of room.seats) {
    if (seat) clearLobbyGraceTimer(seat);
  }
}

function removeLobbySeat(room, seat) {
  const seatIndex = room.seats.indexOf(seat);
  if (seatIndex < 0) return;
  clearLobbyGraceTimer(seat);
  room.seats[seatIndex] = null;
  if (room.host === seatIndex) room.host = room.seats.findIndex((s) => s && !s.bot);
  room.lastActive = Date.now();
  if (room.host < 0) {
    clearRoomLobbyGraceTimers(room);
    rooms.delete(room.code);
    return;
  }
  broadcast(room, null);
}

function scheduleLobbyGraceTimer(room, seat) {
  clearLobbyGraceTimer(seat);
  const timer = setTimeout(() => {
    if (lobbyGraceTimers.get(seat) !== timer) return;
    lobbyGraceTimers.delete(seat);
    if (rooms.get(room.code) !== room || room.started || seat.connected || seat.socketId) return;
    removeLobbySeat(room, seat);
  }, LOBBY_GRACE_MS);
  lobbyGraceTimers.set(seat, timer);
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

function scheduleBot(room) {
  if (!room.game || room.game.phase === 'matchEnd' || room.game.phase === 'roundEnd') return;
  const a = room.game.awaiter;
  if (!a) return;
  const seat = room.seats[a.seat];
  if (!seat || !seat.bot) return;
  if (room.botTimer) clearTimeout(room.botTimer);
  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    const action = botAction(room.game, a.seat);
    if (!action) return;
    const res = room.game.act(a.seat, action);
    if (!res.ok) { console.error('bot illegal', res.error); return; }
    room.lastActive = Date.now();
    broadcast(room, res.events);
    scheduleBot(room);
  }, 700 + Math.random() * 900);
}

function cleanupRooms() {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const anyConnected = room.seats.some((s) => s && s.connected && !s.bot);
    if (!anyConnected && now - room.lastActive > 15 * 60 * 1000) {
      if (room.botTimer) clearTimeout(room.botTimer);
      clearRoomLobbyGraceTimers(room);
      rooms.delete(code);
    }
  }
}
setInterval(cleanupRooms, 60 * 1000).unref();

// ─── Socket ──────────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  const leaveRoom = () => {
    const code = socket.data.roomCode;
    const seat = socket.data.seat;
    if (code == null) return;
    const room = rooms.get(code);
    socket.data.roomCode = null; socket.data.seat = null;
    if (!room) return;
    const s = room.seats[seat];
    if (s && s.socketId === socket.id) {
      if (room.started) {
        clearLobbyGraceTimer(s);
        s.connected = false; s.socketId = null;
        broadcast(room, null);
      } else {
        removeLobbySeat(room, s);
      }
    }
  };

  socket.on('create', ({ name }, cb) => {
    let code = makeCode();
    while (rooms.has(code)) code = makeCode();
    const room = newRoom(code);
    const res = joinRoom(socket, room, name, null);
    cb(res);
  });

  socket.on('join', ({ code, name, token }, cb) => {
    code = String(code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return cb({ ok: false, error: '找不到房間' });
    cb(joinRoom(socket, room, name, token));
  });

  // Discord Activity：以 instanceId 對應一個固定房間
  socket.on('dcJoin', ({ instanceId, name, token }, cb) => {
    instanceId = String(instanceId || '').slice(0, 64);
    if (!instanceId) return cb({ ok: false, error: 'no instance' });
    let code = dcRooms.get(instanceId);
    if (!code || !rooms.has(code)) {
      code = makeCode();
      while (rooms.has(code)) code = makeCode();
      const room = newRoom(code);
      room.dcInstance = instanceId;
      dcRooms.set(instanceId, code);
    }
    const res = joinRoom(socket, rooms.get(code), name, token);
    cb(res);
  });

  socket.on('sit', ({ seat }, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.started) return cb({ ok: false });
    const from = socket.data.seat;
    if (seat < 0 || seat > 3 || room.seats[seat]) return cb({ ok: false });
    room.seats[seat] = room.seats[from];
    room.seats[from] = null;
    socket.data.seat = seat;
    if (room.host === from) room.host = seat;
    cb({ ok: true, seat });
    broadcast(room, null);
  });

  socket.on('addBot', (_q, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.started || socket.data.seat !== room.host) return cb && cb({ ok: false });
    const s = room.seats.findIndex((x) => !x);
    if (s < 0) return cb && cb({ ok: false });
    const used = new Set(room.seats.filter((x) => x && x.bot).map((x) => x.name));
    let n = 1;
    while (used.has(`CPU ${n}`)) n++;
    room.seats[s] = { name: `CPU ${n}`, token: 'bot', bot: true, connected: true, socketId: null };
    cb && cb({ ok: true });
    broadcast(room, null);
  });

  socket.on('removeSeat', ({ seat }, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || room.started || socket.data.seat !== room.host) return cb && cb({ ok: false });
    const s = room.seats[seat];
    if (!s || !s.bot) return cb && cb({ ok: false });
    room.seats[seat] = null;
    cb && cb({ ok: true });
    broadcast(room, null);
  });

  socket.on('start', (_q, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.seat !== room.host) return cb && cb({ ok: false });
    if (room.seats.some((s) => !s)) return cb && cb({ ok: false, error: '需要 4 位玩家' });
    clearRoomLobbyGraceTimers(room);
    room.game = new GoitaGame();
    room.started = true;
    room.lastActive = Date.now();
    const events = room.game.deal();
    cb && cb({ ok: true });
    broadcast(room, events);
    scheduleBot(room);
  });

  socket.on('act', ({ action }, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !room.game) return cb && cb({ ok: false });
    const res = room.game.act(socket.data.seat, action);
    if (!res.ok) return cb && cb({ ok: false, error: res.error });
    room.lastActive = Date.now();
    cb && cb({ ok: true });
    broadcast(room, res.events);
    scheduleBot(room);
  });

  socket.on('nextRound', (_q, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !room.game || room.game.phase !== 'roundEnd') return cb && cb({ ok: false });
    const res = room.game.startNextRound();
    if (!res.ok) return cb && cb({ ok: false });
    cb && cb({ ok: true });
    broadcast(room, res.events);
    scheduleBot(room);
  });

  socket.on('rematch', ({ mode = 'same' } = {}, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.seat !== room.host || !room.game || room.game.phase !== 'matchEnd' || !['same', 'shuffle'].includes(mode)) {
      return cb && cb({ ok: false });
    }
    if (room.botTimer) clearTimeout(room.botTimer);
    room.botTimer = null;
    if (mode === 'shuffle') {
      const hostSeat = room.seats[room.host];
      shuffleRematchSeats(room);
      room.host = room.seats.indexOf(hostSeat);
      room.seats.forEach((seat, index) => {
        if (!seat || seat.bot || !seat.socketId) return;
        const sock = io.sockets.sockets.get(seat.socketId);
        if (sock) sock.data.seat = index;
      });
    }
    room.game = new GoitaGame();
    room.started = true;
    room.lastActive = Date.now();
    const events = room.game.deal();
    cb && cb({ ok: true });
    broadcast(room, events);
    scheduleBot(room);
  });

  socket.on('toLobby', (_q, cb) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || socket.data.seat !== room.host || !room.game || room.game.phase !== 'matchEnd') {
      return cb && cb({ ok: false });
    }
    if (room.botTimer) clearTimeout(room.botTimer);
    room.botTimer = null;
    room.game = null;
    room.started = false;
    room.lastActive = Date.now();
    cb && cb({ ok: true });
    broadcast(room, null);
  });

  socket.on('chat', ({ text }, cb) => {
    const room = rooms.get(socket.data.roomCode);
    const seat = socket.data.seat;
    if (!room || seat == null) return;
    const s = room.seats[seat];
    if (!s) return;
    const msg = { seat, name: s.name, text: String(text).slice(0, 200), ts: Date.now() };
    io.to(room.code).emit('chat', msg);
    cb && cb({ ok: true });
  });

  socket.on('leave', () => leaveRoom());
  socket.on('disconnect', () => {
    const code = socket.data.roomCode;
    const seatIndex = socket.data.seat;
    const room = code && rooms.get(code);
    socket.data.roomCode = null; socket.data.seat = null;
    if (!room) return;
    const seat = room.seats[seatIndex];
    if (!seat || seat.socketId !== socket.id) return;
    seat.connected = false; seat.socketId = null;
    room.lastActive = Date.now();
    if (!room.started) scheduleLobbyGraceTimer(room, seat);
    broadcast(room, null);
  });
});

server.listen(PORT, () => console.log(`pokemon-goita listening on :${PORT}`));
