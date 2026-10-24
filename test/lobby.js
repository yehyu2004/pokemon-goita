'use strict';
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');

const port = process.env.PORT || 3102;
const graceMs = Number(process.env.LOBBY_GRACE_MS) || 60_000;
const clients = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createPlayer(name) {
  const player = {
    name,
    socket: io(`http://127.0.0.1:${port}`, { reconnection: false }),
    room: null,
    view: null,
    you: null,
    error: null,
  };
  clients.push(player);
  player.socket.on('state', (state) => {
    player.room = state.room;
    player.view = state.view;
    player.you = state.you;
  });
  player.socket.on('connect_error', (error) => { player.error = error.message; });
  player.send = (event, payload = {}) => new Promise((resolve, reject) => {
    player.socket.timeout(5000).emit(event, payload, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
  return player;
}

async function waitForConnect(player) {
  if (player.socket.connected) return;
  await new Promise((resolve, reject) => {
    player.socket.once('connect', resolve);
    player.socket.once('connect_error', reject);
  });
}

async function waitFor(player, predicate, description, timeout = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (player.error) throw new Error(`${player.name}: ${player.error}`);
    if (predicate(player)) return;
    await sleep(20);
  }
  throw new Error(`Timed out waiting for ${description}: ${JSON.stringify(player.room)}`);
}

async function run() {
  const host = createPlayer('Host');
  const bob = createPlayer('Bob');
  await Promise.all([waitForConnect(host), waitForConnect(bob)]);

  const created = await host.send('create', { name: host.name });
  assert.equal(created.ok, true, 'host creates room');
  const joined = await bob.send('join', { code: created.code, name: bob.name });
  assert.equal(joined.ok, true, 'second player joins');
  await waitFor(host, (player) => player.room && player.room.seats[joined.seat]?.name === bob.name, 'Bob seat state');
  assert.equal(host.room.host, created.seat);

  host.socket.disconnect();
  await waitFor(bob, (player) => player.room && player.room.seats[created.seat]?.connected === false, 'disconnected host retained');
  assert.equal(bob.room.host, created.seat, 'host remains in the same seat during grace');
  assert.equal(bob.room.seats[created.seat].name, host.name, 'disconnected host seat remains reserved');

  const reconnectedHost = createPlayer('Host');
  await waitForConnect(reconnectedHost);
  const hostReconnect = await reconnectedHost.send('join', { code: created.code, name: host.name, token: created.token });
  assert.equal(hostReconnect.ok, true, 'host reconnects by token during grace');
  assert.equal(hostReconnect.seat, created.seat, 'host reconnects to the original seat');
  await waitFor(reconnectedHost, (player) => player.room && player.room.code === created.code && player.room.seats[created.seat]?.connected, 'host reconnect state');
  assert.equal(reconnectedHost.room.host, created.seat, 'host remains unchanged after reconnect');

  bob.socket.disconnect();
  await waitFor(reconnectedHost, (player) => player.room && player.room.seats[joined.seat]?.connected === false, 'disconnected non-host state');
  await waitFor(
    reconnectedHost,
    (player) => player.room && player.room.seats[joined.seat] === null,
    'non-host seat freed after grace',
    graceMs + 3000,
  );
  assert.equal(reconnectedHost.room.host, created.seat, 'non-host expiry does not change host');
  console.log('disconnected non-host seat freed after grace');

  reconnectedHost.socket.disconnect();
  const soleHostReconnect = createPlayer('Host');
  await waitForConnect(soleHostReconnect);
  const soleHostJoin = await soleHostReconnect.send('join', { code: created.code, name: host.name, token: created.token });
  assert.equal(soleHostJoin.ok, true, 'sole host reconnects before grace expires');
  assert.equal(soleHostJoin.seat, created.seat, 'sole host keeps the same seat');
  await waitFor(soleHostReconnect, (player) => player.room && player.room.code === created.code && player.room.seats[created.seat]?.connected, 'sole-host room state');
  assert.equal(soleHostReconnect.room.host, created.seat, 'sole host remains host after reconnect');
  console.log('sole host reconnect kept the room alive');

  soleHostReconnect.socket.emit('leave');
  await sleep(50);

  const starter = createPlayer('Starter');
  const returning = createPlayer('Returning');
  await Promise.all([waitForConnect(starter), waitForConnect(returning)]);
  const startedRoom = await starter.send('create', { name: starter.name });
  const disconnectedPlayer = await returning.send('join', { code: startedRoom.code, name: returning.name });
  assert.equal((await starter.send('addBot')).ok, true);
  assert.equal((await starter.send('addBot')).ok, true);
  returning.socket.disconnect();
  await waitFor(starter, (player) => player.room && player.room.seats[disconnectedPlayer.seat]?.connected === false, 'offline seat before start');
  assert.equal((await starter.send('start')).ok, true, 'host can start with a seated disconnected player');
  await waitFor(starter, (player) => player.room && player.room.started && player.view, 'game started with disconnected seat');

  const returningSocket = createPlayer('Returning');
  await waitForConnect(returningSocket);
  const gameReconnect = await returningSocket.send('join', {
    code: startedRoom.code,
    name: returning.name,
    token: disconnectedPlayer.token,
  });
  assert.equal(gameReconnect.ok, true, 'disconnected player reconnects after the game starts');
  assert.equal(gameReconnect.seat, disconnectedPlayer.seat);
  await waitFor(
    returningSocket,
    (player) => player.room && player.room.started && player.you === disconnectedPlayer.seat && player.view,
    'disconnected player returns to the started game',
  );
  console.log('start allowed a seated disconnected player; token reconnect restored the game');
  console.log('LOBBY PASS: host reconnect, non-host expiry, sole-host retention, disconnected-seat start');
}

run().catch((error) => {
  console.error('LOBBY FAIL:', error);
  process.exitCode = 1;
}).finally(() => {
  for (const player of clients) player.socket.disconnect();
});
