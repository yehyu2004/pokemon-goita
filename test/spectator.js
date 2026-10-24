'use strict';
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');

const port = process.env.PORT || 3103;
const clients = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function player(name) {
  const p = {
    name, socket: io(`http://127.0.0.1:${port}`, { reconnection: false }),
    room: null, view: null, you: null, spectator: false, error: null,
    sawPlayWithoutLastRoundEvents: false, sawTerminalLastRoundEvents: false,
    lastBroadcastTerminalEvents: [],
  };
  clients.push(p);
  p.socket.on('state', (state) => {
    p.room = state.room; p.view = state.view; p.you = state.you; p.spectator = state.spectator;
    if (p.spectator && state.view) {
      assertPrivateView(state.view);
      if (state.view.hand.length !== 0) p.error = 'spectator view exposed hand tiles';
      if (state.view.phase === 'roundEnd' || state.view.phase === 'matchEnd') {
        if (!Array.isArray(state.view.lastRoundEvents)
          || !state.view.lastRoundEvents.some((event) => ['agari', 'handDeclare', 'tenShi'].includes(event.type))
          || !state.view.lastRoundEvents.some((event) => event.type === state.view.phase)) {
          p.error = `missing terminal event snapshot in ${state.view.phase}`;
        } else {
          p.sawTerminalLastRoundEvents = true;
          if (p.lastBroadcastTerminalEvents.some((event) => event.type === state.view.phase)) {
            assert.deepEqual(state.view.lastRoundEvents, p.lastBroadcastTerminalEvents);
          }
        }
      } else if (state.view.lastRoundEvents !== null) {
        p.error = `lastRoundEvents should be null during ${state.view.phase}`;
      }
      if (state.view.phase === 'play') {
        p.sawPlayWithoutLastRoundEvents = state.view.lastRoundEvents === null;
      }
    }
    if (p.onState) p.onState(state);
  });
  p.socket.on('events', (events) => {
    p.lastBroadcastTerminalEvents = events.filter((event) =>
      ['agari', 'handDeclare', 'tenShi', 'roundEnd', 'matchEnd'].includes(event.type));
    if (p.spectator) {
      assertPrivateView(events);
      p.events.push(...events);
    }
  });
  p.events = [];
  p.send = (event, payload = {}) => new Promise((resolve) => p.socket.emit(event, payload, resolve));
  return p;
}
function assertPrivateView(value) {
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(visit);
    const mustHideDown = node.type === 'open' || node.downFace === 'down' ||
      (Object.prototype.hasOwnProperty.call(node, 'byHand') && node.down);
    if (mustHideDown && node.down && node.down.id != null) {
      assert.equal(node.down.hidden, true, `facedown tile must be redacted in ${node.type || 'view'}`);
    }
    Object.values(node).forEach(visit);
  };
  visit(value);
}
async function connect(p) {
  if (p.socket.connected) return;
  await new Promise((resolve, reject) => { p.socket.once('connect', resolve); p.socket.once('connect_error', reject); });
}
async function waitFor(test, message, timeout = 180000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const failed = clients.find((p) => p.error);
    if (failed) throw new Error(`${failed.name}: ${failed.error}`);
    if (test()) return;
    await sleep(40);
  }
  throw new Error(`Timed out: ${message}`);
}
function actionFor(view) {
  const legal = view.legal;
  if (legal.mode === 'declareChoice') return { type: 'declareChoice', choice: 'continue' };
  if (legal.mode === 'open' || legal.mode === 'continue') {
    const upId = legal.attacks[0];
    const down = view.hand.find((tile) => tile.id !== upId);
    return down ? { type: 'open', downId: down.id, upId } : null;
  }
  if (legal.mode === 'respond') {
    const receiveId = legal.receives.find((id) => (legal.attacksByReceive[id] || []).length) ?? legal.receives[0];
    const attacks = legal.attacksByReceive[receiveId] || [];
    return attacks.length ? { type: 'respond', receiveId, upId: attacks[0] } : { type: 'pass' };
  }
  return null;
}
async function randomStart(index) {
  const p = player(`Random${index}`);
  await connect(p);
  const room = await p.send('create', { name: p.name });
  for (let i = 0; i < 3; i++) await p.send('addBot');
  assert.equal((await p.send('start')).ok, true);
  await waitFor(() => p.you != null, 'randomized start seat', 5000);
  const seat = p.you;
  p.socket.disconnect();
  return seat;
}
async function run() {
  const host = player('Host'); await connect(host);
  const created = await host.send('create', { name: host.name });
  for (let i = 0; i < 3; i++) await host.send('addBot');
  assert.equal((await host.send('start')).ok, true);
  await waitFor(() => host.view && host.room && host.room.started, 'first game state');
  assert.deepEqual(host.room.seats.map((member) => member.name).sort(), ['CPU 1', 'CPU 2', 'CPU 3', 'Host'].sort());

  const spectator = player('Spectator'); await connect(spectator);
  const joined = await spectator.send('join', { code: created.code, name: spectator.name });
  assert.equal(joined.ok, true);
  await waitFor(() => spectator.spectator && spectator.you === null && spectator.view, 'spectator state');
  assert.deepEqual(spectator.view.hand, []);
  assert.equal(spectator.view.legal, null);
  assert.equal((await spectator.send('act', { action: { type: 'pass' } })).ok, false);
  assert.equal((await spectator.send('rename', { name: 'Spectator X' })).ok, true);
  await waitFor(() => host.room.members.some((member) => member.name === 'Spectator X'), 'rename on host');
  await waitFor(() => spectator.room.members.some((member) => member.name === 'Spectator X'), 'rename on spectator');
  spectator.name = 'Spectator X';

  const token = joined.token;
  spectator.socket.disconnect();
  const returned = player('Spectator X'); await connect(returned);
  const rejoined = await returned.send('join', { code: created.code, token });
  assert.equal(rejoined.ok, true);
  await waitFor(() => returned.spectator && returned.you === null && returned.view, 'spectator token reconnect');

  let actionPending = false;
  let roundPending = false;
  host.onState = (state) => {
    const view = state.view;
    if (!view || view.phase === 'matchEnd') return;
    if (view.phase === 'roundEnd' && !roundPending) {
      roundPending = true;
      host.send('nextRound').then(() => { roundPending = false; });
      return;
    }
    if (!view.legal || !view.awaiter || view.awaiter.seat !== state.you || actionPending) return;
    const action = actionFor(view);
    if (!action) return;
    actionPending = true;
    host.send('act', { action }).then((result) => {
      actionPending = false;
      if (!result.ok) host.error = `act rejected: ${result.error}`;
    });
  };
  host.onState({ view: host.view, you: host.you });
  await waitFor(() => host.view && host.view.phase === 'matchEnd', 'full match', 300000);
  await waitFor(() => returned.view && returned.view.phase === 'matchEnd', 'spectator terminal state');
  assert(returned.sawPlayWithoutLastRoundEvents, 'spectator saw null lastRoundEvents during play');
  assert(returned.sawTerminalLastRoundEvents, 'spectator saw terminal lastRoundEvents');
  assert(returned.events.some((event) => event.type === 'open'));
  assert.equal((await host.send('toLobby')).ok, true);
  await waitFor(() => host.room && !host.room.started, 'return to lobby');
  const cpu3 = host.room.members.findIndex((member) => member.name === 'CPU 3');
  assert.equal((await host.send('removeMember', { index: cpu3 })).ok, true);
  assert.equal((await returned.send('spectate', { on: false })).ok, true);
  assert.equal((await host.send('start')).ok, true);
  await waitFor(() => returned.room && returned.room.started && returned.you != null, 'spectator seated on next start');
  assert.equal(returned.room.seats[returned.you].name, 'Spectator X');

  const hostSeats = [];
  for (let i = 0; i < 30; i++) hostSeats.push(await randomStart(i));
  assert(hostSeats.some((seat) => seat !== 0), `host seat never randomized: ${hostSeats}`);
  console.log('SPECTATOR PASS: privacy, reconnect, rename, lobby promotion, randomized starts');
}
run().catch((error) => { console.error('SPECTATOR FAIL:', error); process.exitCode = 1; })
  .finally(() => clients.forEach((p) => p.socket.disconnect()));
