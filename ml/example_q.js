const { GoitaGame, KIND_ORDER } = require('../server/game');
const { mulberry32, observe, enumerateActions, features, LinearQ } = require('./common');
const { makeAgent, DECLARE } = require('./agents');
const q = LinearQ.load('ml/runs/sarsa.json');
const rule = makeAgent('rule');
const K = (i) => KIND_ORDER[i];
for (let seed = 2000000000; seed < 2000000050; seed++) {
  const g = new GoitaGame(mulberry32(seed)); g.deal();
  for (let st = 0; g.phase !== 'roundEnd' && g.phase !== 'matchEnd'; st++) {
    const { seat, mode } = g.awaiter;
    if (mode === 'declareChoice') { g.act(seat, DECLARE); continue; }
    if (seat === 0) {
      const obs = observe(g, 0);
      const c = enumerateActions(g, 0, obs);
      if ((mode === 'open' || mode === 'continue') && g.hands[0].length === 6 && c.length >= 4 && c.length <= 12) {
        const rows = c.map((x) => ({ up: x.up >= 0 ? K(x.up) : null, down: x.down >= 0 ? K(x.down) : null, T: x.T, q: q.value(features(obs, x)), nf: features(obs, x).length }));
        rows.sort((a, b) => b.q - a.q);
        console.log(JSON.stringify({ seed, mode, hand: g.hands[0].map((t) => t.kind), faceUp: g.faceUpOnField.map((t) => t.kind), lens: obs.lens, unseen: obs.unseen, rows }));
        process.exit(0);
      }
    }
    g.act(seat, rule.act(g, seat));
  }
}
