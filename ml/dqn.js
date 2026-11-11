'use strict';
// Deep Q-learning (DQN) self-play: MLP Q(s,a) on a dense encoding, experience replay, target network.
//   node ml/dqn.js --rounds 300000 --out ml/runs/dqn.json
// Same episode/reward definition as ml/train.js: one round, reward = own team margin at the end.
// A transition links one seat's decision to that seat's next decision (Q-learning target, gamma = 1).
const fs = require('node:fs');
const { GoitaGame } = require('../server/game');
const { mulberry32, observe, enumerateActions } = require('./common');
const { DECLARE } = require('./agents');
const { evaluate } = require('./eval');
const { D_IN, encode, MLP, Adam, argmaxQ } = require('./nn');

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 2) o[argv[i].replace(/^--/, '')] = argv[i + 1];
  return o;
}

const REWARD_SCALE = 50;

class Replay {
  constructor(cap) { this.cap = cap; this.buf = []; this.i = 0; }
  push(t) { if (this.buf.length < this.cap) this.buf.push(t); else { this.buf[this.i] = t; this.i = (this.i + 1) % this.cap; } }
}

function playEpisode(net, rng, seed, eps, replay) {
  const game = new GoitaGame(mulberry32(seed));
  game.deal();
  const pending = [null, null, null, null];
  for (let steps = 0; game.phase !== 'roundEnd' && game.phase !== 'matchEnd'; steps++) {
    if (steps > 500) throw new Error(`round seed=${seed} did not finish`);
    const { seat, mode } = game.awaiter;
    let action;
    if (mode === 'declareChoice') action = DECLARE;
    else {
      const obs = observe(game, seat);
      const cands = enumerateActions(game, seat, obs);
      const xs = cands.map((c) => encode(obs, c));
      const idx = rng() < eps ? Math.floor(rng() * cands.length) : argmaxQ(net, xs).index;
      if (pending[seat]) replay.push({ x: pending[seat], next: xs, r: 0 });
      pending[seat] = xs[idx];
      action = cands[idx].action;
    }
    const r = game.act(seat, action);
    if (!r.ok) throw new Error(`seed=${seed} seat=${seat} ${JSON.stringify(action)} rejected: ${r.error}`);
  }
  const s = game.scores;
  for (let seat = 0; seat < 4; seat++) {
    if (!pending[seat]) continue;
    const G = seat % 2 === 0 ? s[0] - s[1] : s[1] - s[0];
    replay.push({ x: pending[seat], next: null, r: G / REWARD_SCALE });
  }
}

function trainStep(net, target, opt, grads, replay, batch, rng) {
  const [gW, gb] = grads;
  const acts = [];
  let loss = 0;
  for (let k = 0; k < batch; k++) {
    const t = replay.buf[Math.floor(rng() * replay.buf.length)];
    const y = t.next ? argmaxQ(target, t.next).value : t.r;
    const q = net.forward(t.x, acts);
    const err = q - y;
    const d = Math.max(-1, Math.min(1, err));
    loss += Math.abs(err) <= 1 ? 0.5 * err * err : Math.abs(err) - 0.5;
    net.backward(acts, d, gW, gb);
  }
  opt.step(gW, gb, 1 / batch);
  return loss / batch;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cfg = {
    algo: 'dqn',
    rounds: Number(args.rounds || 300000),
    hidden: (args.hidden || '64,64').split(',').map(Number),
    lr: Number(args.lr || 3e-4),
    batch: Number(args.batch || 32),
    updatesPerRound: Number(args.updatesPerRound || 4),
    replay: Number(args.replay || 100000),
    warmup: Number(args.warmup || 5000),
    targetEvery: Number(args.targetEvery || 2000),
    eps0: Number(args.eps0 || 0.2),
    epsMin: Number(args.epsMin || 0.02),
    seed: Number(args.seed || 1),
    evalEvery: Number(args.evalEvery || 25000),
    evalPairs: Number(args.evalPairs || 2000),
    out: args.out || 'ml/runs/dqn.json',
  };
  const curvePath = cfg.out.replace(/\.json$/, '.curve.csv');
  fs.writeFileSync(curvePath, 'rounds,seconds,eps,margin_vs_rule,ci95_halfwidth,round_win_rate,loss\n');
  const rng = mulberry32(cfg.seed * 104729);
  const net = new MLP([D_IN, ...cfg.hidden, 1], rng);
  const target = net.clone();
  const opt = new Adam(net, cfg.lr);
  const grads = net.zeroGrads();
  const replay = new Replay(cfg.replay);
  const started = Date.now();
  const trainSeedBase = cfg.seed * 10_000_000 + 5_000_000;
  let updates = 0, lossSum = 0, lossN = 0;

  const checkpoint = async (done, eps) => {
    const tmp = cfg.out.replace(/\.json$/, '.ckpt.json');
    net.save(tmp, { ...cfg, roundsDone: done });
    const s = await evaluate(`dqn:${tmp}`, 'rule', cfg.evalPairs, 8, 1_000_000_000);
    const loss = lossN ? lossSum / lossN : NaN;
    lossSum = 0; lossN = 0;
    const line = [done, ((Date.now() - started) / 1000).toFixed(1), eps.toFixed(3),
      s.meanMargin.toFixed(3), (1.96 * s.se).toFixed(3), s.roundWinRate.toFixed(4), loss.toFixed(4)].join(',');
    fs.appendFileSync(curvePath, `${line}\n`);
    console.log(`[dqn] ${done} rounds eps=${eps.toFixed(3)} loss=${loss.toFixed(4)} vs rule: ${s.meanMargin.toFixed(2)} ± ${(1.96 * s.se).toFixed(2)} (${((Date.now() - started) / 1000).toFixed(0)}s)`);
  };

  await checkpoint(0, cfg.eps0);
  for (let i = 1; i <= cfg.rounds; i++) {
    const eps = cfg.eps0 + (cfg.epsMin - cfg.eps0) * Math.min(1, i / (0.8 * cfg.rounds));
    playEpisode(net, rng, trainSeedBase + i, eps, replay);
    if (replay.buf.length >= cfg.warmup) {
      for (let u = 0; u < cfg.updatesPerRound; u++) {
        lossSum += trainStep(net, target, opt, grads, replay, cfg.batch, rng); lossN++;
        if (++updates % cfg.targetEvery === 0) target.copyFrom(net);
      }
    }
    if (i % cfg.evalEvery === 0 || i === cfg.rounds) await checkpoint(i, eps);
  }
  net.save(cfg.out, { ...cfg, roundsDone: cfg.rounds });
  console.log(`saved ${cfg.out}`);
}

if (require.main === module) main();
