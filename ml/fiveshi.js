'use strict';
// Five-shi continue/redeal as a two-armed contextual bandit.
// Context: the deciding teammate's own hand and the dealer position (the only
// private information it has). Reward: the deciding team's round margin, with
// all four seats played by the DQN policy. Nested five-shi after a redeal is
// fixed to 'continue', matching the production search's own evaluation.
//
//   node ml/fiveshi.js table --n 5000 --R 4 --out ml/runs/fiveshi_table.json
//   node ml/fiveshi.js train --algo egreedy|linucb --steps 40000 --table ml/runs/fiveshi_table.json
const path = require('node:path');
const fs = require('node:fs');
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const { GoitaGame, KINDS, KIND_ORDER } = require('../server/game');
const { fiveShiDecision } = require('../server/bot');
const { mulberry32 } = require('./common');
const { MLP, dqnAgent } = require('./nn');

const MODEL = path.join(__dirname, 'runs', 'dqn.json');
const SCALE = 50;
const TRAIN_SEED_BASE = 200_000_000;
const TABLE_SEED_BASE = 3_000_000_000;

function situation(seed) {
  const game = new GoitaGame(mulberry32(seed));
  game.deal();
  if (!game.awaiter || game.awaiter.mode !== 'declareChoice' || game.pendingChoices.length !== 1) return null;
  return game;
}

function nextSituations(startSeed, n) {
  const seeds = [];
  for (let s = startSeed; seeds.length < n; s++) if (situation(s)) seeds.push(s);
  return seeds;
}

function context(game) {
  const seat = game.awaiter.seat;
  const hand = game.hands[seat];
  const x = [1];
  for (const k of KIND_ORDER) x.push(hand.filter((t) => t.kind === k).length);
  const rel = (game.dealer - seat + 4) % 4;
  for (let r = 1; r < 4; r++) x.push(rel === r ? 1 : 0);
  return x;
}

function legacyChoice(game) {
  const hand = game.hands[game.awaiter.seat];
  const hasOu = hand.some((t) => t.kind === 'ou');
  const valuable = hand.filter((t) => KINDS[t.kind].points >= 30).length;
  return hasOu || valuable >= 3 ? 'continue' : 'redeal';
}

const redealSeed = (seed, k) => (Math.imul(seed ^ 0x5bd1e995, 2654435761) + k * 40503) >>> 0;

function playout(agent, seed, choice, k) {
  const game = situation(seed);
  const seat = game.awaiter.seat;
  const team = seat % 2;
  game.rng = mulberry32(redealSeed(seed, k));
  let r = game.act(seat, { type: 'declareChoice', choice });
  if (!r.ok) throw new Error(`seed=${seed} ${choice} rejected: ${r.error}`);
  for (let steps = 0; game.phase !== 'roundEnd' && game.phase !== 'matchEnd'; steps++) {
    if (steps > 500) throw new Error(`seed=${seed} did not finish`);
    const { seat: s, mode } = game.awaiter;
    const action = mode === 'declareChoice' ? { type: 'declareChoice', choice: 'continue' } : agent.act(game, s);
    r = game.act(s, action);
    if (!r.ok) throw new Error(`seed=${seed} seat=${s} rejected: ${r.error}`);
  }
  return game.scores[team] - game.scores[1 - team];
}

function tableRows(seeds, R) {
  const agent = dqnAgent(MLP.load(MODEL));
  return seeds.map((seed) => {
    const game = situation(seed);
    const rc = playout(agent, seed, 'continue', 0);
    let rr = 0;
    for (let k = 0; k < R; k++) rr += playout(agent, seed, 'redeal', k);
    return {
      seed,
      x: context(game),
      rc,
      rr: rr / R,
      legacy: legacyChoice(game),
      search: fiveShiDecision(situation(seed), game.awaiter.seat).choice,
    };
  });
}

// Paired against always-continue: d_i = 0 if continue, rr - rc if redeal.
function score(table, choose) {
  const d = table.map((row) => (choose(row) === 'redeal' ? row.rr - row.rc : 0));
  const n = d.length;
  const mean = d.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const base = table.reduce((a, row) => a + row.rc, 0) / n;
  const redeal = table.filter((row) => choose(row) === 'redeal').length / n;
  return { value: base + mean, vsContinue: mean, ci: 1.96 * sd / Math.sqrt(n), redealRate: redeal };
}

class Ridge {
  constructor(d, lambda = 1) {
    this.Ainv = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => (i === j ? 1 / lambda : 0)));
    this.b = new Array(d).fill(0);
  }
  theta() { return this.Ainv.map((row) => row.reduce((a, v, j) => a + v * this.b[j], 0)); }
  mean(x) { const t = this.theta(); return t.reduce((a, v, i) => a + v * x[i], 0); }
  width(x) {
    const Ax = this.Ainv.map((row) => row.reduce((a, v, j) => a + v * x[j], 0));
    return Math.sqrt(Math.max(0, Ax.reduce((a, v, i) => a + v * x[i], 0)));
  }
  update(x, r) {
    const Ax = this.Ainv.map((row) => row.reduce((a, v, j) => a + v * x[j], 0));
    const denom = 1 + Ax.reduce((a, v, i) => a + v * x[i], 0);
    for (let i = 0; i < x.length; i++) for (let j = 0; j < x.length; j++) this.Ainv[i][j] -= (Ax[i] * Ax[j]) / denom;
    for (let i = 0; i < x.length; i++) this.b[i] += r * x[i];
  }
}

const ARMS = ['continue', 'redeal'];

function train(cfg) {
  const table = JSON.parse(fs.readFileSync(cfg.table, 'utf8'));
  const agent = dqnAgent(MLP.load(MODEL));
  const rng = mulberry32(cfg.seed * 7919);
  const d = table[0].x.length;
  const models = ARMS.map(() => new Ridge(d, 1));
  const greedy = (x) => ARMS[models[1].mean(x) > models[0].mean(x) ? 1 : 0];
  const curve = [];
  const evaluate = (step) => {
    const s = score(table, (row) => greedy(row.x));
    curve.push({ step, ...s });
    console.log(`[${cfg.algo}] step ${step} vsContinue ${s.vsContinue.toFixed(3)} ± ${s.ci.toFixed(3)} redeal ${(100 * s.redealRate).toFixed(1)}%`);
  };
  let seed = TRAIN_SEED_BASE + cfg.seed * 10_000_000;
  let pulls = 0;
  evaluate(0);
  for (let step = 1; step <= cfg.steps; step++) {
    while (!situation(seed)) seed++;
    const x = context(situation(seed));
    let arm;
    if (cfg.algo === 'egreedy') {
      arm = rng() < cfg.eps ? Math.floor(rng() * 2) : ARMS.indexOf(greedy(x));
    } else {
      const ucb = models.map((m) => m.mean(x) + cfg.alpha * m.width(x));
      arm = ucb[1] > ucb[0] ? 1 : 0;
    }
    const r = playout(agent, seed, ARMS[arm], 0) / SCALE;
    models[arm].update(x, r);
    pulls += arm;
    seed++;
    if (step % cfg.evalEvery === 0) evaluate(step);
  }
  const out = { cfg, features: ['bias', ...KIND_ORDER, 'dealerRel1', 'dealerRel2', 'dealerRel3'],
    theta: models.map((m) => m.theta()), redealPulls: pulls, curve };
  fs.writeFileSync(cfg.out, JSON.stringify(out, null, 1));
  console.log(`saved ${cfg.out}; redeal pulls ${pulls}/${cfg.steps}`);
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i];
    else out._.push(argv[i]);
  }
  return out;
}

if (!isMainThread) {
  parentPort.postMessage(tableRows(workerData.seeds, workerData.R));
} else if (require.main === module) {
  const args = parseArgs(process.argv.slice(2));
  const mode = args._[0];
  if (mode === 'table') {
    const n = Number(args.n || 5000), R = Number(args.R || 4), workers = Number(args.workers || 8);
    const out = args.out || 'ml/runs/fiveshi_table.json';
    const started = Date.now();
    const seeds = nextSituations(TABLE_SEED_BASE, n);
    const chunks = Array.from({ length: workers }, (_, w) => seeds.filter((_, i) => i % workers === w));
    Promise.all(chunks.map((chunk) => new Promise((resolve, reject) => {
      const w = new Worker(__filename, { workerData: { seeds: chunk, R } });
      w.on('message', resolve); w.on('error', reject);
    }))).then((parts) => {
      const table = parts.flat().sort((a, b) => a.seed - b.seed);
      fs.writeFileSync(out, JSON.stringify(table));
      for (const [name, choose] of [
        ['always continue', () => 'continue'],
        ['always redeal', () => 'redeal'],
        ['legacy rule', (row) => row.legacy],
        ['production search', (row) => row.search],
      ]) {
        const s = score(table, choose);
        console.log(`${name.padEnd(18)} value ${s.value.toFixed(2)}  vsContinue ${s.vsContinue.toFixed(2)} ± ${s.ci.toFixed(2)}  redeal ${(100 * s.redealRate).toFixed(1)}%`);
      }
      console.log(`saved ${out} (${table.length} situations, ${(Date.now() - started) / 1000}s)`);
    });
  } else if (mode === 'train') {
    train({
      algo: args.algo || 'linucb',
      steps: Number(args.steps || 40000),
      eps: Number(args.eps || 0.1),
      alpha: Number(args.alpha || 1),
      seed: Number(args.seed || 1),
      evalEvery: Number(args.evalEvery || 2500),
      table: args.table || 'ml/runs/fiveshi_table.json',
      out: args.out || `ml/runs/fiveshi_${args.algo || 'linucb'}.json`,
    });
  }
}

module.exports = { situation, context, playout, score, Ridge };
