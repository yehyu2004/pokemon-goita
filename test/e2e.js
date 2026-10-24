'use strict';
// E2E：真人 client + 3 bot 完整打一場
const { io } = require('socket.io-client');
const sock = io(`http://localhost:${process.env.PORT || 3000}`);
const send = (ev, p) => new Promise((r) => sock.emit(ev, p, r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let view = null;
let room = null;
let done = false;
let evCount = 0;

sock.on('state', (st) => { view = st.view; room = st.room; });
sock.on('events', (evs) => { evCount += evs.length; });

async function autoAct() {
  while (!done) {
    await sleep(350);
    if (!view || !view.awaiter || view.awaiter.seat !== view.yourSeat) continue;
    const legal = view.legal;
    if (!legal) continue;
    let action = null;
    if (legal.mode === 'declareChoice') action = { type: 'declareChoice', choice: 'continue' };
    else if (legal.mode === 'open' || legal.mode === 'continue') {
      const up = legal.attacks[0];
      const down = view.hand.find((t) => t.id !== up);
      if (up != null && down) action = { type: 'open', downId: down.id, upId: up };
    } else if (legal.mode === 'respond') {
      if (!legal.receives.length) action = { type: 'pass' };
      else {
        const r = legal.receives[0];
        const atks = legal.attacksByReceive[r] || [];
        action = { type: 'respond', receiveId: r, upId: atks[0] ?? null };
      }
    }
    if (action) {
      const r = await send('act', { action });
      if (!r.ok) { console.error('ACT REJECTED', action, r.error); done = true; }
    }
    if (view.phase === 'roundEnd') await send('nextRound', {});
    if (view.phase === 'matchEnd') done = true;
  }
}

(async () => {
  const c = await send('create', { name: 'Tester' });
  console.log('created', c);
  for (let i = 0; i < 3; i++) await send('addBot', {});
  const st = await send('start', {});
  console.log('start', st, 'seats:', JSON.stringify(room && room.seats.map(s => s && s.name)));
  const t0 = Date.now();
  autoAct();
  while (!done && Date.now() - t0 < 120000) {
    await sleep(500);
    if (view && view.phase === 'matchEnd') done = true;
    if (view && view.phase === 'roundEnd') await send('nextRound', {});
  }
  if (!view) { console.error('no view'); process.exit(1); }
  console.log('phase:', view.phase, 'scores:', view.scores, 'winner:', view.winner, 'round:', view.round, 'events seen:', evCount);
  if (view.phase === 'matchEnd') { console.log('E2E PASS'); process.exit(0); }
  console.error('E2E TIMEOUT/FAIL');
  process.exit(1);
})();
