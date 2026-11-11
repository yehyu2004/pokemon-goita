'use strict';
// Paired full matches to 150 points: each seed is played twice with teams swapped.
//   node ml/match.js --a linear:ml/runs/mc.json --b rule --pairs 1000 --seed 3000000000
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { GoitaGame } = require('../server/game');
const { mulberry32 } = require('./common');
const { DECLARE, makeAgent } = require('./agents');

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 2) o[argv[i].replace(/^--/, '')] = argv[i + 1];
  return o;
}

function playMatch(seed, agentOf) {
  const game = new GoitaGame(mulberry32(seed));
  game.deal();
  let rounds = 1;
  for (let steps = 0; game.phase !== 'matchEnd'; steps++) {
    if (steps > 20000) throw new Error(`match seed=${seed} did not finish`);
    if (game.phase === 'roundEnd') {
      const r = game.startNextRound();
      if (!r.ok) throw new Error(`seed=${seed} startNextRound failed: ${r.error}`);
      rounds++;
      continue;
    }
    const { seat, mode } = game.awaiter;
    const action = mode === 'declareChoice' ? DECLARE : agentOf(seat).act(game, seat);
    const r = game.act(seat, action);
    if (!r.ok) throw new Error(`seed=${seed} seat=${seat} ${JSON.stringify(action)} rejected: ${r.error}`);
  }
  return { winner: game.winner, scores: [...game.scores], rounds };
}

function pairMatches(aSpec, bSpec, seeds) {
  const A = makeAgent(aSpec), B = makeAgent(bSpec);
  return seeds.map((seed) => {
    const g1 = playMatch(seed, (s) => (s % 2 === 0 ? A : B));
    const g2 = playMatch(seed, (s) => (s % 2 === 1 ? A : B));
    return { w: [g1.winner === 0 ? 1 : 0, g2.winner === 1 ? 1 : 0], rounds: [g1.rounds, g2.rounds] };
  });
}

function summarize(res) {
  const n = res.length;
  const xs = res.map((r) => (r.w[0] + r.w[1]) / 2);
  const mean = xs.reduce((s, x) => s + x, 0) / n;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1));
  const se = sd / Math.sqrt(n);
  const rounds = res.flatMap((r) => r.rounds);
  return {
    pairs: n, matches: 2 * n, matchWinRate: mean, se, ci95: [mean - 1.96 * se, mean + 1.96 * se],
    meanRoundsPerMatch: rounds.reduce((s, x) => s + x, 0) / rounds.length,
  };
}

if (!isMainThread) {
  parentPort.postMessage(pairMatches(workerData.aSpec, workerData.bSpec, workerData.seeds));
} else if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const pairs = Number(args.pairs || 1000);
  const workers = Number(args.workers || 8);
  const seedBase = Number(args.seed || 3_000_000_000);
  const started = Date.now();
  const seeds = Array.from({ length: pairs }, (_, i) => seedBase + i);
  const chunks = Array.from({ length: workers }, (_, w) => seeds.filter((_, i) => i % workers === w));
  Promise.all(chunks.filter((c) => c.length).map((chunk) => new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: { aSpec: args.a, bSpec: args.b, seeds: chunk } });
    worker.once('message', resolve);
    worker.once('error', reject);
  }))).then((parts) => {
    const s = summarize(parts.flat());
    console.log(JSON.stringify({ a: args.a, b: args.b, seedBase, ...s, seconds: (Date.now() - started) / 1000 }));
    console.log(`${args.a} vs ${args.b}: match win rate ${(100 * s.matchWinRate).toFixed(1)}% ± ${(196 * s.se).toFixed(1)} (95% CI), ${s.matches} matches, ${s.meanRoundsPerMatch.toFixed(1)} rounds/match`);
  });
}

module.exports = { playMatch, pairMatches, summarize };
