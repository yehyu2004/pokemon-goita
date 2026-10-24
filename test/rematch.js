'use strict';
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');

const port = process.env.PORT || 3000;
const clients = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createPlayer(name) {
  const player = {
    name,
    socket: io(`http://127.0.0.1:${port}`, { reconnection: false }),
    room: null,
    view: null,
    you: null,
    states: 0,
    actions: 0,
    actionPending: false,
    lastActionKey: null,
    lastRoundHandled: null,
    nextRoundRaceCount: 0,
    error: null,
  };
  clients.push(player);
  player.socket.on('state', (state) => {
    if (state.view && state.view.round === 1 && (!player.view || player.view.phase === 'matchEnd')) {
      player.lastRoundHandled = null;
      player.lastActionKey = null;
    }
    player.room = state.room;
    player.view = state.view;
    player.you = state.you;
    player.states++;
    advance(player);
  });
  player.socket.on('connect_error', (error) => { player.error = error.message; });
  player.send = (event, payload = {}) => new Promise((resolve) => {
    player.socket.emit(event, payload, resolve);
  });
  return player;
}

function actFor(view) {
  const legal = view.legal;
  if (legal.mode === 'declareChoice') return { type: 'declareChoice', choice: 'continue' };
  if (legal.mode === 'open' || legal.mode === 'continue') {
    const upId = legal.attacks[0];
    const down = view.hand.find((tile) => tile.id !== upId);
    if (upId == null || !down) return null;
    return { type: 'open', downId: down.id, upId };
  }
  if (legal.mode === 'respond') {
    const receiveId = legal.receives.find((id) => (legal.attacksByReceive[id] || []).length) ?? legal.receives[0];
    const attacks = legal.attacksByReceive[receiveId] || [];
    if (!attacks.length && view.hand.length > 1) return { type: 'pass' };
    return { type: 'respond', receiveId, upId: attacks[0] ?? null };
  }
  return null;
}

function advance(player) {
  const view = player.view;
  if (!view || !player.room) return;
  if (view.phase === 'roundEnd' && player.name === 'Alice' && player.lastRoundHandled !== view.round) {
    player.lastRoundHandled = view.round;
    const otherHuman = clients.find((client) => client.name === 'Bob');
    player.send('nextRound').then((accepted) => {
      return otherHuman.send('nextRound').then((stale) => ({ accepted, stale }));
    }).then(({ accepted, stale }) => {
      if (!accepted.ok || stale.ok || stale.error !== 'STALE') {
        player.error = `nextRound race did not produce success then STALE: ${JSON.stringify({ accepted, stale })}`;
      } else player.nextRoundRaceCount++;
    });
    return;
  }
  if (!view.awaiter || view.awaiter.seat !== player.you || !view.legal || player.actionPending) return;
  const key = JSON.stringify([
    view.round, view.phase, view.awaiter.mode, view.attackTile && view.attackTile.id,
    view.hand.map((tile) => tile.id), view.plays.map((plays) => plays.length),
  ]);
  if (player.lastActionKey === key) return;
  const action = actFor(view);
  if (!action) {
    player.error = `no legal action for ${view.awaiter.mode}`;
    return;
  }
  player.lastActionKey = key;
  player.actionPending = true;
  player.send('act', { action }).then((result) => {
    player.actionPending = false;
    if (!result.ok) player.error = `act rejected: ${result.error || 'unknown error'} (${JSON.stringify(action)})`;
    else {
      player.actions++;
      advance(player);
    }
  });
}

async function waitFor(predicate, description, timeout = Number(process.env.TEST_TIMEOUT_MS) || 300000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    for (const player of clients) {
      if (player.error) throw new Error(`${player.name}: ${player.error}`);
    }
    if (predicate()) return;
    await sleep(100);
  }
  const progress = clients.map((player) => ({
    name: player.name,
    phase: player.view && player.view.phase,
    round: player.view && player.view.round,
    scores: player.view && player.view.scores,
    awaiter: player.view && player.view.awaiter,
    you: player.you,
    actions: player.actions,
    actionPending: player.actionPending,
    legalMode: player.view && player.view.legal && player.view.legal.mode,
  }));
  throw new Error(`Timed out waiting for ${description}: ${JSON.stringify(progress)}`);
}

function partnerName(player) {
  return player.room.seats[(player.you + 2) % 4].name;
}

function assertPlayerSeat(player) {
  assert.equal(player.room.seats[player.you].name, player.name, `${player.name} seat index`);
  assert.equal(player.view.yourSeat, player.you, `${player.name} view seat index`);
}

async function waitForConnect(player) {
  if (player.socket.connected) return;
  await new Promise((resolve, reject) => {
    player.socket.once('connect', resolve);
    player.socket.once('connect_error', reject);
  });
}

async function run() {
  const alice = createPlayer('Alice');
  const bob = createPlayer('Bob');
  await Promise.all([waitForConnect(alice), waitForConnect(bob)]);

  const created = await alice.send('create', { name: alice.name });
  assert.equal(created.ok, true, 'host creates room');
  const joined = await bob.send('join', { code: created.code, name: bob.name });
  assert.equal(joined.ok, true, 'second player joins');
  assert.equal((await alice.send('addBot')).ok, true, 'host adds third seat');
  assert.equal((await alice.send('addBot')).ok, true, 'host adds fourth seat');
  assert.equal((await alice.send('start')).ok, true, 'host starts first match');

  await waitFor(
    () => alice.view && alice.view.phase === 'matchEnd' && bob.view && bob.view.phase === 'matchEnd',
    'first match to end',
  );
  console.log('first match ended');
  const oldAlicePartner = partnerName(alice);
  const oldBobPartner = partnerName(bob);
  const deniedRematch = await bob.send('rematch', { mode: 'shuffle' });
  assert.equal(deniedRematch.ok, false, 'non-host cannot rematch');
  const deniedLobby = await bob.send('toLobby');
  assert.equal(deniedLobby.ok, false, 'non-host cannot return to lobby');

  const aliceState = alice.states;
  const bobState = bob.states;
  const rematchRace = await Promise.all([
    alice.send('rematch', { mode: 'shuffle' }),
    alice.send('rematch', { mode: 'shuffle' }),
  ]);
  assert.equal(rematchRace.filter((result) => result.ok).length, 1, 'one rematch starts');
  assert.equal(rematchRace.filter((result) => result.error === 'STALE').length, 1, 'duplicate rematch is STALE');
  assert.deepEqual(await alice.send('toLobby'), { ok: false, error: 'STALE' }, 'toLobby after rematch is stale');
  await waitFor(
    () => alice.states > aliceState && bob.states > bobState &&
      alice.view && alice.view.phase !== 'matchEnd' && bob.view && bob.view.phase !== 'matchEnd',
    'both clients to receive shuffled rematch state',
  );
  assert.notEqual(partnerName(alice), oldAlicePartner, 'Alice partner changes after shuffle');
  assert.notEqual(partnerName(bob), oldBobPartner, 'Bob partner changes after shuffle');
  assertPlayerSeat(alice);
  assertPlayerSeat(bob);
  assert.equal(alice.room.seats[alice.room.host].name, alice.name, 'host seat follows Alice');
  console.log('shuffle rematch started; partners and seats verified');

  const actionsBeforeRematch = alice.actions + bob.actions;
  await waitFor(
    () => alice.actions + bob.actions >= actionsBeforeRematch + 3,
    'shuffled match to progress through several actions',
  );
  await waitFor(
    () => alice.view && alice.view.phase === 'matchEnd' && bob.view && bob.view.phase === 'matchEnd',
    'shuffled match to end',
  );
  console.log('shuffled match ended');

  const lobbyAliceState = alice.states;
  const lobbyBobState = bob.states;
  assert.equal((await alice.send('toLobby')).ok, true, 'host returns room to lobby');
  await waitFor(
    () => alice.states > lobbyAliceState && bob.states > lobbyBobState &&
      alice.view === null && bob.view === null && !alice.room.started && !bob.room.started,
    'both clients to return to lobby',
  );
  console.log('both clients returned to lobby');

  const restartAliceState = alice.states;
  const restartBobState = bob.states;
  assert.equal((await alice.send('start')).ok, true, 'host restarts from lobby');
  await waitFor(
    () => alice.states > restartAliceState && bob.states > restartBobState &&
      alice.view !== null && bob.view !== null,
    'new game after lobby restart',
  );
  assertPlayerSeat(alice);
  assertPlayerSeat(bob);
  const restartActions = alice.actions + bob.actions;
  await waitFor(() => alice.actions + bob.actions > restartActions, 'restarted game to accept an action');
  assert(alice.nextRoundRaceCount > 0, 'round-end double nextRound race was exercised');
  console.log(`REMATCH PASS: host checks, ${alice.nextRoundRaceCount} stale nextRound races, stale rematch/toLobby, shuffle pairing, lobby return, restart`);
}

run().catch((error) => {
  console.error('REMATCH FAIL:', error);
  process.exitCode = 1;
}).finally(() => {
  for (const player of clients) player.socket.disconnect();
});
