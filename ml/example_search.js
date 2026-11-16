'use strict';
// The Monte Carlo search bot's per-move averages in the position printed by ml/example_q.js
// (seat 0, six tiles, held-out seed scan from 2,000,000,000), next to the SARSA Q values.
// Math.random is seeded so the sampled deals are reproducible.
//   node ml/example_search.js > ml/runs/logs/example_search.log
const { GoitaGame } = require('../server/game');
const { botAction } = require('../server/bot');
const { mulberry32, observe, enumerateActions, features, LinearQ } = require('./common');
const { makeAgent, DECLARE } = require('./agents');

const q = LinearQ.load('ml/runs/sarsa.json');
const rule = makeAgent('rule');
const SAMPLES = Number(process.argv[2] || 200);
for (let seed = 2000000000; seed < 2000000050; seed++) {
  const g = new GoitaGame(mulberry32(seed)); g.deal();
  for (let st = 0; g.phase !== 'roundEnd' && g.phase !== 'matchEnd'; st++) {
    const { seat, mode } = g.awaiter;
    if (mode === 'declareChoice') { g.act(seat, DECLARE); continue; }
    if (seat === 0) {
      const obs = observe(g, 0);
      const c = enumerateActions(g, 0, obs);
      if ((mode === 'open' || mode === 'continue') && g.hands[0].length === 6 && c.length >= 4 && c.length <= 12) {
        const kind = (id) => g.hands[0].find((t) => t.id === id).kind;
        Math.random = mulberry32(1);
        const stats = {};
        const chosen = botAction(g, 0, { samples: SAMPLES, stats });
        const rows = new Map();
        for (const { action, mean } of stats.candidates) {
          const key = `${kind(action.downId)}/${kind(action.upId)}`;
          if (!rows.has(key)) rows.set(key, { down: kind(action.downId), up: kind(action.upId), searchMean: mean });
        }
        for (const x of c) rows.get(`${kind(x.action.downId)}/${kind(x.action.upId)}`).sarsaQ = q.value(features(obs, x));
        const out = [...rows.values()].sort((a, b) => b.searchMean - a.searchMean);
        console.log(JSON.stringify({ seed, hand: g.hands[0].map((t) => t.kind), samples: stats.samples,
          searchPlays: { down: kind(chosen.downId), up: kind(chosen.upId) }, rows: out }));
        process.exit(0);
      }
    }
    g.act(seat, rule.act(g, seat));
  }
}
