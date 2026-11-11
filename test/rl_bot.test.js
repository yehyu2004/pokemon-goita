'use strict';
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { GoitaGame } = require('../server/game');
const { mulberry32 } = require('../ml/common');
const { rlAction, dqnAction } = require('../server/rl_bot');

const roundsToPlay = Number(process.env.RL_ROUNDS) || 200;
const forcedFiveShiSeeds = [];
for (let seed = 1; forcedFiveShiSeeds.length < 3 && seed < 100000; seed++) {
  const game = new GoitaGame(mulberry32(seed));
  game.deal();
  if (game.awaiter && game.awaiter.mode === 'declareChoice') forcedFiveShiSeeds.push(seed);
}
assert.equal(forcedFiveShiSeeds.length, 3, 'find deterministic five-shi deals');

const seeds = [
  ...forcedFiveShiSeeds,
  ...Array.from({ length: roundsToPlay - forcedFiveShiSeeds.length }, (_, i) => 1_000_000 + i),
];
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
const max = (values) => Math.max(...values);

function runPolicy(name, chooseAction) {
  const playLatencies = [];
  const choiceLatencies = [];
  let acceptedActions = 0;
  let fiveShiChoices = 0;

  for (const seed of seeds) {
    const game = new GoitaGame(mulberry32(seed));
    game.deal();
    for (let steps = 0; game.phase !== 'roundEnd' && game.phase !== 'matchEnd'; steps++) {
      assert(steps < 500, `${name} round seed ${seed} exceeded the action limit`);
      assert(game.awaiter, `${name} round seed ${seed} ended without a terminal phase or awaiter`);
      const { seat, mode } = game.awaiter;
      const started = performance.now();
      const action = chooseAction(game, seat);
      const elapsed = performance.now() - started;
      (mode === 'declareChoice' ? choiceLatencies : playLatencies).push(elapsed);
      if (mode === 'declareChoice') fiveShiChoices++;
      assert(action, `${name} returned no action for ${mode} at seed ${seed}`);
      const result = game.act(seat, action);
      assert.equal(result.ok, true, `${name} seed ${seed}, seat ${seat}, ${mode}: ${result.error || 'action rejected'}`);
      acceptedActions++;
    }
    assert(['roundEnd', 'matchEnd'].includes(game.phase), `${name} seed ${seed} did not finish its round`);
  }

  assert(fiveShiChoices >= 3, `${name} expected forced five-shi choices, got ${fiveShiChoices}`);
  console.log(`${name} BOT PASS: rounds=${seeds.length}, actions=${acceptedActions}, fiveShiChoices=${fiveShiChoices}`);
  console.log(`${name} ACTION LATENCY (ordinary): mean=${mean(playLatencies).toFixed(2)}ms max=${max(playLatencies).toFixed(2)}ms`);
  console.log(`${name} ACTION LATENCY (five-shi search): mean=${mean(choiceLatencies).toFixed(2)}ms max=${max(choiceLatencies).toFixed(2)}ms`);
}

assert.equal(seeds.length, roundsToPlay, 'run the requested number of full rounds');
runPolicy('RL', rlAction);
runPolicy('DQN', dqnAction);
