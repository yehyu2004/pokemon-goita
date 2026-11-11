'use strict';
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');

const port = process.env.PORT || 3105;
const clients = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function actionFor(view) {
  const legal = view && view.legal;
  if (!legal) return null;
  if (legal.mode === 'declareChoice') return { type: 'declareChoice', choice: 'continue' };
  if (legal.mode === 'open' || legal.mode === 'continue') {
    const upId = legal.attacks[0];
    const down = view.hand.find((tile) => tile.id !== upId);
    return upId == null || !down ? null : { type: 'open', downId: down.id, upId };
  }
  if (legal.mode === 'respond') {
    if (!legal.receives.length) return { type: 'pass' };
    const receiveId = legal.receives.find((id) => (legal.attacksByReceive[id] || []).length)
      ?? legal.receives[0];
    const attacks = legal.attacksByReceive[receiveId] || [];
    if (!attacks.length && view.hand.length > 1) return { type: 'pass' };
    return { type: 'respond', receiveId, upId: attacks[0] ?? null };
  }
  return null;
}

function player(name) {
  const client = {
    name,
    socket: io(`http://127.0.0.1:${port}`, { reconnection: false }),
    room: null,
    view: null,
    you: null,
    error: null,
    actionPending: false,
    lastActionKey: null,
    actions: 0,
    eventCount: 0,
  };
  clients.push(client);
  client.socket.on('state', (state) => {
    client.room = state.room;
    client.view = state.view;
    client.you = state.you;
    if (client.name === 'Host') advance(client);
  });
  client.socket.on('connect_error', (error) => { client.error = error.message; });
  client.socket.on('events', (events) => { client.eventCount += events.length; });
  client.send = (event, payload = {}) => new Promise((resolve) => {
    client.socket.emit(event, payload, resolve);
  });
  return client;
}

function advance(client) {
  const view = client.view;
  if (!view || !view.awaiter || view.awaiter.seat !== client.you || client.actionPending) return;
  const key = JSON.stringify([
    view.round, view.phase, view.awaiter.mode, view.attackTile && view.attackTile.id,
    view.hand.map((tile) => tile.id), view.plays.map((plays) => plays.length),
  ]);
  if (client.lastActionKey === key) return;
  const action = actionFor(view);
  if (!action) {
    client.error = `no legal action for ${view.awaiter.mode}`;
    return;
  }
  client.lastActionKey = key;
  client.actionPending = true;
  client.send('act', { action }).then((result) => {
    client.actionPending = false;
    if (!result.ok) client.error = `act rejected: ${result.error || 'unknown error'}`;
    else client.actions++;
  });
}

async function connected(client) {
  if (client.socket.connected) return;
  await new Promise((resolve, reject) => {
    client.socket.once('connect', resolve);
    client.socket.once('connect_error', reject);
  });
}

async function until(test, message, timeout = 300000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const failed = clients.find((client) => client.error);
    if (failed) throw new Error(`${failed.name}: ${failed.error}`);
    if (test()) return;
    await sleep(50);
  }
  throw new Error(`Timed out: ${message}`);
}

async function run() {
  const host = player('Host');
  const spectator = player('Spectator');
  await Promise.all([connected(host), connected(spectator)]);

  const created = await host.send('create', { name: host.name });
  assert.equal(created.ok, true, 'host creates room');
  const joined = await spectator.send('join', { code: created.code, name: spectator.name });
  assert.equal(joined.ok, true, 'spectator joins room');
  await until(() => host.room && host.room.members.length === 2, 'both lobby members');
  assert.equal(host.room.cpuType, 'search', 'search CPU is the default');
  assert.equal((await spectator.send('spectate', { on: true })).ok, true, 'non-host becomes spectator');
  await until(() => host.room.members[1].spectate, 'spectator role broadcast');

  assert.equal((await host.send('setCpuType', { cpuType: 'other' })).ok, false, 'server rejects unsupported CPU types');
  assert.equal((await host.send('setCpuType', { cpuType: 'rl' })).ok, true, 'host selects RL CPU');
  await until(() => host.room.cpuType === 'rl' && spectator.room.cpuType === 'rl', 'CPU type reaches all views');
  assert.equal((await host.send('setCpuType', { cpuType: 'dqn' })).ok, true, 'host selects DQN CPU');
  await until(() => host.room.cpuType === 'dqn' && spectator.room.cpuType === 'dqn', 'DQN type reaches all views');
  const denied = await spectator.send('setCpuType', { cpuType: 'search' });
  assert.equal(denied.ok, false, 'non-host cannot change CPU type');
  await until(() => host.room.cpuType === 'dqn' && spectator.room.cpuType === 'dqn', 'rejected setting stays unchanged');

  for (let i = 0; i < 3; i++) {
    assert.equal((await host.send('addBot')).ok, true, `host adds CPU ${i + 1}`);
  }
  await until(() => host.room.members.filter((member) => member.eligible).length === 4, 'one human and three CPUs');
  assert.equal((await host.send('start')).ok, true, 'host starts DQN CPU game');
  await until(() => host.room.started, 'server marks game started');
  assert.equal((await host.send('setCpuType', { cpuType: 'search' })).ok, false, 'CPU type cannot change during a game');
  await until(() => host.view && ['roundEnd', 'matchEnd'].includes(host.view.phase), 'DQN CPUs finish a round');
  assert.equal(host.room.cpuType, 'dqn');
  assert(host.eventCount > 0, 'game broadcasts progress events');
  console.log(`DQN SOCKET PASS: invalid/non-host settings rejected; one human + three DQN CPUs finished round ${host.view.round}; human actions=${host.actions}`);
}

run().catch((error) => { console.error('RL SOCKET FAIL:', error); process.exitCode = 1; })
  .finally(() => clients.forEach((client) => client.socket.disconnect()));
