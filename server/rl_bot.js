'use strict';
const path = require('node:path');
const { KIND_ORDER } = require('./game');
const { observe, enumerateActions, features, LinearQ } = require('../ml/common');
const { MLP, dqnAgent } = require('../ml/nn');

const q = LinearQ.load(path.join(__dirname, 'rl_weights.json'));
const dqn = dqnAgent(MLP.load(path.join(__dirname, 'dqn_weights.json')));
const fiveShiWeights = require('./fiveshi_weights.json');
const fiveShiFeatures = ['bias', ...KIND_ORDER, 'dealerRel1', 'dealerRel2', 'dealerRel3'];

if (JSON.stringify(fiveShiWeights.features) !== JSON.stringify(fiveShiFeatures)) {
  throw new Error('five-shi LinUCB feature order mismatch');
}

function banditContext(game, seat) {
  const hand = game.hands[seat];
  const x = [1];
  for (const kind of KIND_ORDER) {
    x.push(hand.filter((tile) => tile.kind === kind).length);
  }
  const rel = (game.dealer - seat + 4) % 4;
  for (let r = 1; r < 4; r++) x.push(rel === r ? 1 : 0);
  return x;
}

function banditFiveShiChoice(game, seat) {
  const x = banditContext(game, seat);
  const dot = (theta) => theta.reduce((sum, weight, i) => sum + weight * x[i], 0);
  return dot(fiveShiWeights.theta[1]) > dot(fiveShiWeights.theta[0]) ? 'redeal' : 'continue';
}

function rlAction(game, seat) {
  if (game.awaiter.mode === 'declareChoice') {
    return { type: 'declareChoice', choice: banditFiveShiChoice(game, seat) };
  }
  const obs = observe(game, seat);
  const candidates = enumerateActions(game, seat, obs);
  let best = null;
  let bestValue = -Infinity;
  for (const candidate of candidates) {
    const value = q.value(features(obs, candidate));
    if (value > bestValue) {
      best = candidate;
      bestValue = value;
    }
  }
  return best ? best.action : null;
}

function dqnAction(game, seat) {
  if (game.awaiter.mode === 'declareChoice') {
    return { type: 'declareChoice', choice: banditFiveShiChoice(game, seat) };
  }
  return dqn.act(game, seat);
}

module.exports = { rlAction, dqnAction, banditContext, banditFiveShiChoice };
