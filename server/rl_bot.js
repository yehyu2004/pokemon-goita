'use strict';
const path = require('node:path');
const { fiveShiDecision } = require('./bot');
const { observe, enumerateActions, features, LinearQ } = require('../ml/common');

const q = LinearQ.load(path.join(__dirname, 'rl_weights.json'));

function rlAction(game, seat) {
  if (game.awaiter.mode === 'declareChoice') {
    return { type: 'declareChoice', choice: fiveShiDecision(game, seat).choice };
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

module.exports = { rlAction };
