'use strict';
const assert = require('assert');
const { io } = require('socket.io-client');

const url = `http://localhost:${process.env.PORT || 3000}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function emit(socket, event, payload = {}) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} callback timeout`)), 15000);
    socket.emit(event, payload, (result) => {
      clearTimeout(timer);
      resolve(result);
    });
  });
}

async function waitForViewChange(getState, previous, description) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const view = getState() && getState().view;
    if (view && view !== previous) return view;
    await sleep(25);
  }
  throw new Error(`timed out waiting for ${description}`);
}

async function waitForHumanTurn(socket, getState) {
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    const view = getState() && getState().view;
    if (view && view.phase === 'matchEnd') throw new Error('match ended before a human action');
    if (view && view.phase === 'roundEnd') {
      const previous = view;
      const next = await emit(socket, 'nextRound');
      assert(next.ok, 'human advances the completed round');
      await waitForViewChange(getState, previous, 'next round state');
      continue;
    }
    if (view && view.awaiter && view.awaiter.seat === view.yourSeat) {
      if (view.awaiter.mode === 'declareChoice') {
        const previous = view;
        const declared = await emit(socket, 'act', {
          action: { type: 'declareChoice', choice: 'continue' },
        });
        assert(declared.ok, 'human continues after 5-shi');
        await waitForViewChange(getState, previous, '5-shi continuation state');
        continue;
      }
      if (['open', 'continue', 'respond'].includes(view.legal && view.legal.mode)) {
        return { view, mode: view.legal.mode };
      }
    }
    await sleep(50);
  }
  throw new Error('timed out waiting for the human open/respond turn');
}

function actionFor(view) {
  const legal = view.legal;
  if (legal.mode === 'open' || legal.mode === 'continue') {
    const upId = legal.attacks[0];
    const down = view.hand.find((tile) => tile.id !== upId);
    assert(upId != null && down, 'open turn has a legal pair');
    return { type: 'open', downId: down.id, upId };
  }
  if (legal.mode === 'respond') {
    if (!legal.receives.length) return { type: 'pass' };
    const receiveId = legal.receives[0];
    const attacks = legal.attacksByReceive[receiveId] || [];
    return { type: 'respond', receiveId, upId: attacks[0] ?? null };
  }
  throw new Error(`unexpected human turn mode: ${legal.mode}`);
}

async function main() {
  const first = io(url, { reconnection: false });
  let second;
  let state = null;
  first.on('state', (next) => { state = next; });
  try {
    await new Promise((resolve, reject) => {
      first.once('connect', resolve);
      first.once('connect_error', reject);
    });
    const created = await emit(first, 'create', { name: 'Reconnect test' });
    assert(created.ok, 'human room creation succeeds');
    for (let i = 0; i < 3; i++) {
      const added = await emit(first, 'addBot');
      assert(added.ok, 'CPU seat is added');
    }
    const started = await emit(first, 'start');
    assert(started.ok, 'game starts with one human and three CPUs');

    const turn = await waitForHumanTurn(first, () => state);
    const renamed = await emit(first, 'rename', { name: 'Renamed User' });
    assert(renamed.ok, 'human rename succeeds during the started game');
    assert.strictEqual(renamed.name, 'Renamed User');
    const action = actionFor(turn.view);
    first.disconnect();
    await sleep(250);

    second = io(url, { autoConnect: false, reconnection: false });
    await new Promise((resolve, reject) => {
      second.once('connect', resolve);
      second.once('connect_error', reject);
      second.connect();
    });
    const stale = await emit(second, 'act', { action });
    assert.strictEqual(stale.ok, false);
    assert.strictEqual(stale.error, 'NOT_IN_ROOM');

    const joined = await emit(second, 'join', {
      code: created.code,
      name: 'Renamed User',
      token: created.token,
    });
    assert(joined.ok, 'token reconnect succeeds');
    assert.strictEqual(joined.token, created.token, 'rename does not replace the saved token');
    assert.strictEqual(joined.seat, turn.view.yourSeat, 'token reconnect restores the original seat');
    const accepted = await emit(second, 'act', { action });
    assert.deepStrictEqual(accepted, { ok: true });
    console.log(`RECONNECT ACT PASS: rename preserved token; ${turn.mode} turn rejected before join and accepted after token join`);
  } finally {
    first.disconnect();
    if (second) second.disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
