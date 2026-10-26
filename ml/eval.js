'use strict';
// Paired-deal evaluation: every seed is played twice with the same deal,
// A on seats 0&2 then A on seats 1&3. Metric = A's mean point margin per round.
//   node ml/eval.js --a linear:ml/runs/mc.json --b rule --pairs 5000 --workers 8
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { makeAgent, playRound } = require('./agents');

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 2) o[argv[i].replace(/^--/, '')] = argv[i + 1];
  return o;
}

function pairMargins(aSpec, bSpec, seeds) {
  const A = makeAgent(aSpec), B = makeAgent(bSpec);
  const out = [];
  for (const seed of seeds) {
    const g1 = playRound(seed, (s) => (s % 2 === 0 ? A : B));
    const g2 = playRound(seed, (s) => (s % 2 === 1 ? A : B));
    const m1 = g1.deltas[0] - g1.deltas[1];
    const m2 = g2.deltas[1] - g2.deltas[0];
    out.push([m1, m2]);
  }
  return out;
}

function summarize(pairs) {
  const n = pairs.length;
  const xs = pairs.map(([a, b]) => (a + b) / 2);
  const mean = xs.reduce((s, x) => s + x, 0) / n;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1));
  const se = sd / Math.sqrt(n);
  const rounds = pairs.flat();
  const won = rounds.filter((m) => m > 0).length;
  const lost = rounds.filter((m) => m < 0).length;
  return {
    pairs: n, meanMargin: mean, se, ci95: [mean - 1.96 * se, mean + 1.96 * se],
    roundWinRate: won / (won + lost),
  };
}

async function evaluate(aSpec, bSpec, pairs, workers, seedBase) {
  const seeds = Array.from({ length: pairs }, (_, i) => seedBase + i);
  const chunks = Array.from({ length: workers }, (_, w) => seeds.filter((_, i) => i % workers === w));
  const results = await Promise.all(chunks.filter((c) => c.length).map((chunk) => new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: { aSpec, bSpec, seeds: chunk } });
    worker.once('message', resolve);
    worker.once('error', reject);
  })));
  return summarize(results.flat());
}

if (!isMainThread) {
  parentPort.postMessage(pairMargins(workerData.aSpec, workerData.bSpec, workerData.seeds));
} else if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const pairs = Number(args.pairs || 2000);
  const workers = Number(args.workers || 8);
  const seedBase = Number(args.seed || 1_000_000_000);
  const started = Date.now();
  evaluate(args.a, args.b, pairs, workers, seedBase).then((s) => {
    const fmt = (x) => x.toFixed(2);
    console.log(JSON.stringify({ a: args.a, b: args.b, seedBase, ...s, seconds: (Date.now() - started) / 1000 }));
    console.log(`${args.a} vs ${args.b}: margin ${fmt(s.meanMargin)} ± ${fmt(1.96 * s.se)} pts/round (95% CI), round win rate ${(s.roundWinRate * 100).toFixed(1)}%, ${s.pairs} paired deals`);
  });
}

module.exports = { evaluate, pairMargins, summarize };
