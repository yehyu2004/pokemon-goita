'use strict';
// Self-play training of a linear action-value function on single Goita rounds.
//   node ml/train.js --algo mc|sarsa|q --rounds 200000 --out ml/runs/mc.json
// Episode = one round; reward (only at the end) = own team points − opponent points.
const fs = require('node:fs');
const { GoitaGame } = require('../server/game');
const { mulberry32, observe, enumerateActions, features, LinearQ } = require('./common');
const { DECLARE, ruleAgent, greedyIndex, linearAgent } = require('./agents');
const { evaluate } = require('./eval');

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 2) o[argv[i].replace(/^--/, '')] = argv[i + 1];
  return o;
}

function trainEpisode(q, cfg, rng, seed, learnerSeats, opponent) {
  const game = new GoitaGame(mulberry32(seed));
  game.deal();
  const pending = [null, null, null, null];
  let updates = 0;
  const eps = cfg.eps;
  for (let steps = 0; game.phase !== 'roundEnd' && game.phase !== 'matchEnd'; steps++) {
    if (steps > 500) throw new Error(`training round seed=${seed} did not finish`);
    const { seat, mode } = game.awaiter;
    let action;
    if (mode === 'declareChoice') action = DECLARE;
    else if (!learnerSeats.has(seat)) action = opponent.act(game, seat);
    else {
      const obs = observe(game, seat);
      const cands = enumerateActions(game, seat, obs);
      const feats = cands.map((c) => features(obs, c));
      const greedy = greedyIndex(q, feats);
      const idx = rng() < eps ? Math.floor(rng() * cands.length) : greedy;
      if (cfg.algo === 'mc') {
        pending[seat] = pending[seat] || [];
        pending[seat].push(feats[idx]);
      } else {
        if (pending[seat]) {
          const target = cfg.algo === 'q' ? q.value(feats[greedy]) : q.value(feats[idx]);
          q.update(pending[seat], target, cfg.alpha);
          updates++;
        }
        pending[seat] = feats[idx];
      }
      action = cands[idx].action;
    }
    const r = game.act(seat, action);
    if (!r.ok) throw new Error(`seed=${seed} seat=${seat} ${JSON.stringify(action)} rejected: ${r.error}`);
  }
  const s = game.scores;
  for (let seat = 0; seat < 4; seat++) {
    if (!pending[seat]) continue;
    const G = seat % 2 === 0 ? s[0] - s[1] : s[1] - s[0];
    const list = cfg.algo === 'mc' ? pending[seat] : [pending[seat]];
    for (const f of list) { q.update(f, G, cfg.alpha); updates++; }
  }
  return updates;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cfg = {
    algo: args.algo || 'mc',
    rounds: Number(args.rounds || 200000),
    alpha: Number(args.alpha || 0.02),
    eps0: Number(args.eps0 || 0.2),
    epsMin: Number(args.epsMin || 0.02),
    opponent: args.opponent || 'self',
    seed: Number(args.seed || 1),
    evalEvery: Number(args.evalEvery || 25000),
    evalPairs: Number(args.evalPairs || 2000),
    out: args.out || `ml/runs/${args.algo || 'mc'}.json`,
    ablate: process.env.GOITA_ABLATE || '',
  };
  if (!['mc', 'sarsa', 'q'].includes(cfg.algo)) throw new Error('algo must be mc|sarsa|q');
  fs.mkdirSync(require('node:path').dirname(cfg.out), { recursive: true });
  const curvePath = cfg.out.replace(/\.json$/, '.curve.csv');
  fs.writeFileSync(curvePath, 'rounds,seconds,eps,margin_vs_rule,ci95_halfwidth,round_win_rate\n');
  const rng = mulberry32(cfg.seed * 7919);
  const q = new LinearQ();
  const opponent = ruleAgent();
  const all = new Set([0, 1, 2, 3]);
  const started = Date.now();
  // Training deals use seeds below 1e9; evaluation seeds start at 1e9.
  const trainSeedBase = cfg.seed * 10_000_000;

  const checkpoint = async (done) => {
    const tmp = cfg.out.replace(/\.json$/, '.ckpt.json');
    q.save(tmp, { ...cfg, roundsDone: done });
    const s = await evaluate(`linear:${tmp}`, 'rule', cfg.evalPairs, 8, 1_000_000_000);
    const line = [done, ((Date.now() - started) / 1000).toFixed(1), cfg.eps.toFixed(3),
      s.meanMargin.toFixed(3), (1.96 * s.se).toFixed(3), s.roundWinRate.toFixed(4)].join(',');
    fs.appendFileSync(curvePath, `${line}\n`);
    console.log(`[${cfg.algo}] ${done} rounds  eps=${cfg.eps.toFixed(3)}  vs rule: ${s.meanMargin.toFixed(2)} ± ${(1.96 * s.se).toFixed(2)}  (${((Date.now() - started) / 1000).toFixed(0)}s)`);
  };

  cfg.eps = cfg.eps0;
  await checkpoint(0);
  for (let i = 1; i <= cfg.rounds; i++) {
    cfg.eps = cfg.eps0 + (cfg.epsMin - cfg.eps0) * Math.min(1, i / (0.8 * cfg.rounds));
    let learnerSeats = all;
    if (cfg.opponent === 'rule') learnerSeats = i % 2 ? new Set([0, 2]) : new Set([1, 3]);
    trainEpisode(q, cfg, rng, trainSeedBase + i, learnerSeats, opponent);
    if (i % cfg.evalEvery === 0 || i === cfg.rounds) await checkpoint(i);
  }
  q.save(cfg.out, { ...cfg, roundsDone: cfg.rounds });
  console.log(`saved ${cfg.out}`);
}

if (require.main === module) main();
module.exports = { trainEpisode };
