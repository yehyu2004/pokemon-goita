'use strict';
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');

const port = process.env.PORT || 3102;
const clients = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function player(name) {
  const p = { name, socket: io(`http://127.0.0.1:${port}`, { reconnection: false }), room: null, view: null, you: null };
  clients.push(p);
  p.socket.on('state', (state) => { p.room = state.room; p.view = state.view; p.you = state.you; });
  p.send = (event, payload = {}) => new Promise((resolve) => p.socket.emit(event, payload, resolve));
  return p;
}
async function connected(p) {
  if (p.socket.connected) return;
  await new Promise((resolve, reject) => {
    p.socket.once('connect', resolve);
    p.socket.once('connect_error', reject);
  });
}
async function until(test, message, timeout = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (test()) return;
    await sleep(25);
  }
  throw new Error(`Timed out: ${message}`);
}
async function run() {
  const host = player('Host'); const bob = player('Bob');
  await Promise.all([connected(host), connected(bob)]);
  const created = await host.send('create', { name: host.name });
  const joined = await bob.send('join', { code: created.code, name: bob.name });
  await until(() => host.room && host.room.members.length === 2, 'two lobby members');
  host.socket.disconnect();
  await until(() => bob.room && !bob.room.members[0].connected, 'host grace state');
  const hostAgain = player('Host');
  await connected(hostAgain);
  const reconnect = await hostAgain.send('join', { code: created.code, token: created.token });
  assert.equal(reconnect.ok, true);
  assert.equal(reconnect.seat, null);
  await until(() => hostAgain.room && hostAgain.room.members[0].connected, 'host token reconnect');
  assert.equal(hostAgain.room.members[0].host, true);
  bob.socket.disconnect();
  await until(() => hostAgain.room && hostAgain.room.members.length === 1, 'non-host grace expiry', 8000);
  console.log('lobby member grace expiry passed');

  hostAgain.socket.disconnect();
  const hostSolo = player('Host');
  await connected(hostSolo);
  const soloReconnect = await hostSolo.send('join', { code: created.code, token: created.token });
  assert.equal(soloReconnect.ok, true, 'sole host room survives reconnect');
  await until(() => hostSolo.room && hostSolo.room.members[0].connected, 'sole host reconnect');

  const starter = player('Starter'); const returning = player('Returning');
  await Promise.all([connected(starter), connected(returning)]);
  const startedRoom = await starter.send('create', { name: starter.name });
  const returningMember = await returning.send('join', { code: startedRoom.code, name: returning.name });
  await starter.send('addBot'); await starter.send('addBot');
  returning.socket.disconnect();
  await until(() => starter.room && !starter.room.members[1].connected, 'offline player retained');
  assert.equal((await starter.send('start')).ok, true, 'start includes disconnected eligible member');
  await until(() => starter.room && starter.room.started, 'game started');
  const returningAgain = player('Returning'); await connected(returningAgain);
  const restored = await returningAgain.send('join', { code: startedRoom.code, token: returningMember.token });
  assert.equal(restored.ok, true);
  assert.equal(starter.room.seats[restored.seat].name, 'Returning');
  assert.equal(returningAgain.you, restored.seat);
  console.log('LOBBY PASS: member grace, host reconnect, disconnected-player start');
}
run().catch((error) => { console.error('LOBBY FAIL:', error); process.exitCode = 1; })
  .finally(() => clients.forEach((p) => p.socket.disconnect()));
