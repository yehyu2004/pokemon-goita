'use strict';
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { GoitaGame } = require('../server/game');
const { mulberry32 } = require('../ml/common');
const { situation, context } = require('../ml/fiveshi');
const fiveshiTable = require('../ml/runs/fiveshi_table.json');
const fiveshiModel = require('../ml/runs/fiveshi_linucb_s1.json');
const serverFiveshiWeights = require('../server/fiveshi_weights.json');
const { rlAction, dqnAction, banditContext, banditFiveShiChoice } = require('../server/rl_bot');

const roundsToPlay = Number(process.env.RL_ROUNDS) || 200;
const FIVE_SHI_ROWS_TO_CHECK = 500;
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

function checkFiveShiBanditTable() {
  assert(fiveshiTable.length >= FIVE_SHI_ROWS_TO_CHECK, 'five-shi table has at least 500 rows');
  assert.deepEqual(serverFiveshiWeights, {
    features: fiveshiModel.features,
    theta: fiveshiModel.theta,
  }, 'server weights are the seed-1 LinUCB features and theta');
  const dot = (theta, x) => theta.reduce((sum, weight, i) => sum + weight * x[i], 0);
  for (const [index, row] of fiveshiTable.slice(0, FIVE_SHI_ROWS_TO_CHECK).entries()) {
    const game = situation(row.seed);
    assert(game && game.awaiter && game.awaiter.mode === 'declareChoice', `table row ${index} is a five-shi situation`);
    const seat = game.awaiter.seat;
    assert.deepEqual(context(game), row.x, `training context matches table row ${index}`);
    assert.deepEqual(context(game), banditContext(game, seat), `server context matches row ${index}`);
    const expected = dot(fiveshiModel.theta[1], row.x) > dot(fiveshiModel.theta[0], row.x)
      ? 'redeal'
      : 'continue';
    assert.equal(banditFiveShiChoice(game, seat), expected, `LinUCB choice matches table row ${index}`);
  }
  console.log(`FIVESHI LINUCB PARITY PASS: rows=${FIVE_SHI_ROWS_TO_CHECK}`);
}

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
  console.log(`${name} ACTION LATENCY (five-shi bandit): mean=${mean(choiceLatencies).toFixed(2)}ms max=${max(choiceLatencies).toFixed(2)}ms`);
}

assert.equal(seeds.length, roundsToPlay, 'run the requested number of full rounds');
checkFiveShiBanditTable();
runPolicy('RL', rlAction);
runPolicy('DQN', dqnAction);
