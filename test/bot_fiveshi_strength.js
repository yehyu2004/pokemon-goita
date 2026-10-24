'use strict';

const { GoitaGame } = require('../server/game');
const { fiveShiDecision } = require('../server/bot');
const { botAction: rolloutAction } = require('./bot_v1');
const { performance } = require('node:perf_hooks');

const situationCount = Number.parseInt(process.env.FIVESHI_SITUATIONS || '1000', 10);
if (!Number.isInteger(situationCount) || situationCount < 1) {
  throw new Error('FIVESHI_SITUATIONS must be a positive integer');
}

function seededRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makeSituation(seed) {
  for (let attempt = 0; attempt < 10000; attempt++) {
    const game = new GoitaGame(seededRng(seed + attempt * 7919));
    game.deal();
    if (game.phase !== 'declare' || !game.awaiter || game.awaiter.mode !== 'declareChoice') continue;
    const seat = game.awaiter.seat;
    if (game.declarations.some((declaration) => (
      declaration.type === 'fiveShi' && (declaration.seat + 2) % 4 === seat
    ))) return { game, seat };
  }
  throw new Error(`could not generate a 5-shi partner decision from seed ${seed}`);
}

function legacyChoice(hand) {
  const hasOu = hand.some((tile) => tile.kind === 'ou');
  const valuable = hand.filter((tile) => (
    ['ou', 'hi', 'kaku', 'kin', 'gin'].includes(tile.kind)
  )).length;
  return hasOu || valuable >= 3 ? 'continue' : 'redeal';
}

function cloneGame(source, seed) {
  const state = {};
  for (const key of Object.keys(source)) {
    if (key !== 'rng') state[key] = source[key];
  }
  return Object.assign(Object.create(GoitaGame.prototype), structuredClone(state), {
    rng: seededRng(seed),
  });
}

function playOutChoice(source, seat, choice, seed) {
  const game = cloneGame(source, seed);
  const ownTeam = seat % 2 === 0 ? 0 : 1;
  const opponentTeam = 1 - ownTeam;
  const baseScores = [...game.scores];
  const first = game.act(seat, { type: 'declareChoice', choice });
  if (!first.ok) throw new Error(`choice rejected: ${first.error}`);

  let actions = 0;
  while (game.phase !== 'roundEnd' && game.phase !== 'matchEnd') {
    if (actions++ >= 500) throw new Error('round rollout exceeded 500 actions');
    const awaiter = game.awaiter;
    if (!awaiter) throw new Error(`round rollout has no awaiter in ${game.phase}`);
    const action = awaiter.mode === 'declareChoice'
      ? { type: 'declareChoice', choice: 'continue' }
      : rolloutAction(game, awaiter.seat);
    if (!action) throw new Error(`rollout bot returned no action in ${awaiter.mode}`);
    const result = game.act(awaiter.seat, action);
    if (!result.ok) throw new Error(`rollout action rejected: ${result.error}`);
  }

  return (game.scores[ownTeam] - baseScores[ownTeam])
    - (game.scores[opponentTeam] - baseScores[opponentTeam]);
}

function summarize(values) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0)
    / Math.max(1, values.length - 1);
  return { mean, stderr: Math.sqrt(variance / values.length) };
}

const oldResults = [];
const mcResults = [];
const pairedDifferences = [];
const disagreementDifferences = [];
const decisionTimes = [];
let totalSamples = 0;
let disagreements = 0;
let fallbacks = 0;
for (let index = 0; index < situationCount; index++) {
  const { game, seat } = makeSituation(0x51f1 + index * 104729);
  const old = legacyChoice(game.hands[seat]);
  const started = performance.now();
  const mc = fiveShiDecision(game, seat);
  decisionTimes.push(performance.now() - started);
  totalSamples += mc.samples;
  if (mc.fallback) fallbacks++;
  if (old !== mc.choice) disagreements++;

  const rolloutSeed = (0xa5a50000 + index * 65537) >>> 0;
  const oldResult = playOutChoice(game, seat, old, rolloutSeed);
  const mcResult = playOutChoice(game, seat, mc.choice, rolloutSeed);
  oldResults.push(oldResult);
  mcResults.push(mcResult);
  const difference = mcResult - oldResult;
  pairedDifferences.push(difference);
  if (old !== mc.choice) disagreementDifferences.push(difference);
}

const oldStats = summarize(oldResults);
const mcStats = summarize(mcResults);
const pairedStats = summarize(pairedDifferences);
const sortedTimes = [...decisionTimes].sort((a, b) => a - b);
const averageLatency = decisionTimes.reduce((sum, value) => sum + value, 0) / decisionTimes.length;
const p95Latency = sortedTimes[Math.ceil(sortedTimes.length * 0.95) - 1];
console.log(
  `Situations: ${situationCount}; old heuristic mean round point diff `
  + `${oldStats.mean.toFixed(2)} ± ${oldStats.stderr.toFixed(2)} stderr`,
);
console.log(
  `MC choice mean round point diff ${mcStats.mean.toFixed(2)} ± ${mcStats.stderr.toFixed(2)} stderr`,
);
console.log(
  `Paired MC − old mean round point diff ${pairedStats.mean.toFixed(2)} `
  + `± ${pairedStats.stderr.toFixed(2)} stderr`,
);
if (disagreementDifferences.length) {
  const disagreementStats = summarize(disagreementDifferences);
  console.log(
    `Disagreements (${disagreements}/${situationCount}): paired MC − old mean `
    + `${disagreementStats.mean.toFixed(2)} ± ${disagreementStats.stderr.toFixed(2)} stderr`,
  );
} else {
  console.log(`Disagreements (${disagreements}/${situationCount}): no paired cases`);
}
console.log(
  `Choices disagreed: ${disagreements}/${situationCount}; fallback decisions: ${fallbacks}`,
);
console.log(
  `5-shi MC latency: avg=${averageLatency.toFixed(2)}ms, p95=${p95Latency.toFixed(2)}ms; `
  + `samples/decision avg=${(totalSamples / situationCount).toFixed(2)} `
  + `(${decisionTimes.length} decisions)`,
);
