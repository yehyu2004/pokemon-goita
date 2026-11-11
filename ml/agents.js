'use strict';
const { GoitaGame } = require('../server/game');
const { botAction: mcAction } = require('../server/bot');
const { botAction: ruleAction } = require('../server/bot_rollout');
const { mulberry32, observe, enumerateActions, features, LinearQ } = require('./common');

// Five-shi continue/redeal is out of scope for the play-policy experiments:
// every agent answers 'continue' so paired deals stay identical.
const DECLARE = { type: 'declareChoice', choice: 'continue' };

function randomAgent(rng = Math.random) {
  return {
    name: 'random',
    act(game, seat) {
      const obs = observe(game, seat);
      const cands = enumerateActions(game, seat, obs);
      return cands[Math.floor(rng() * cands.length)].action;
    },
  };
}

const ruleAgent = () => ({ name: 'rule', act: (game, seat) => ruleAction(game, seat) });
const mcAgent = () => ({ name: 'mc', act: (game, seat) => mcAction(game, seat) });

function greedyIndex(q, feats) {
  let best = 0, bestV = -Infinity;
  for (let i = 0; i < feats.length; i++) {
    const v = q.value(feats[i]);
    if (v > bestV) { bestV = v; best = i; }
  }
  return best;
}

function linearAgent(q, name = 'linear') {
  return {
    name,
    act(game, seat) {
      const obs = observe(game, seat);
      const cands = enumerateActions(game, seat, obs);
      return cands[greedyIndex(q, cands.map((c) => features(obs, c)))].action;
    },
  };
}

function makeAgent(spec) {
  if (spec === 'random') return randomAgent();
  if (spec === 'rule') return ruleAgent();
  if (spec === 'mc') return mcAgent();
  if (spec.startsWith('mcfix:')) {
    const samples = Number(spec.split(':')[1]);
    return { name: spec, act: (game, seat) => mcAction(game, seat, { samples }) };
  }
  if (spec.startsWith('mcrl:')) {
    const [, n, ...path] = spec.split(':');
    const rl = linearAgent(LinearQ.load(path.join(':')));
    const opts = { samples: Number(n), rollout: (game, seat) => rl.act(game, seat) };
    return { name: spec, act: (game, seat) => mcAction(game, seat, opts) };
  }
  if (spec.startsWith('dqn:')) return require('./nn').dqnAgent(require('./nn').MLP.load(spec.slice(4)), spec);
  if (spec.startsWith('linear:')) return linearAgent(LinearQ.load(spec.slice(7)), spec);
  throw new Error(`unknown agent ${spec}`);
}

// Plays one round from a fresh seeded deal. Returns per-team point deltas.
function playRound(seed, agentOf) {
  const game = new GoitaGame(mulberry32(seed));
  game.deal();
  let decisions = 0;
  for (let steps = 0; game.phase !== 'roundEnd' && game.phase !== 'matchEnd'; steps++) {
    if (steps > 500) throw new Error(`round seed=${seed} did not finish`);
    const { seat, mode } = game.awaiter;
    const action = mode === 'declareChoice' ? DECLARE : agentOf(seat).act(game, seat);
    const r = game.act(seat, action);
    if (!r.ok) throw new Error(`seed=${seed} seat=${seat} ${JSON.stringify(action)} rejected: ${r.error}`);
    if (mode !== 'declareChoice') decisions++;
  }
  return { deltas: [...game.scores], decisions };
}

module.exports = { DECLARE, randomAgent, ruleAgent, mcAgent, linearAgent, makeAgent, greedyIndex, playRound };
