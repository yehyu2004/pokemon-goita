'use strict';

const assert = require('node:assert/strict');
const { GoitaGame, buildDeck } = require('../server/game');
const { botAction, fiveShiDecision } = require('../server/bot');

function seededRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function withRandomSeed(seed, fn) {
  const original = Math.random;
  Math.random = seededRng(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function makeFixture(botKinds) {
  const game = new GoitaGame(() => 0.5);
  const remaining = buildDeck();
  const take = (kind) => {
    const index = remaining.findIndex((tile) => tile.kind === kind);
    assert.notEqual(index, -1, `fixture needs another ${kind}`);
    return remaining.splice(index, 1)[0];
  };

  game.hands = [[], [], [], []];
  game.hands[0] = [
    ...Array.from({ length: 5 }, () => take('shi')),
    take('hi'),
    take('kin'),
    take('kyo'),
  ];
  game.hands[2] = botKinds.map(take);
  const remainingShi = remaining.filter((tile) => tile.kind === 'shi');
  const remainingNonShi = remaining.filter((tile) => tile.kind !== 'shi');
  const firstShiCount = Math.ceil(remainingShi.length / 2);
  game.hands[1] = remainingShi.slice(0, firstShiCount);
  game.hands[3] = remainingShi.slice(firstShiCount);
  for (const hand of [game.hands[1], game.hands[3]]) {
    while (hand.length < 8) hand.push(remainingNonShi.shift());
  }
  assert.equal(game.hands[1].length, 8);
  assert.equal(game.hands[3].length, 8);

  game.phase = 'declare';
  game.dealer = 0;
  game.round = 1;
  game.declarations = [{ type: 'fiveShi', seat: 0 }];
  game.pendingChoices = [2];
  game.awaiter = { mode: 'declareChoice', seat: 2 };
  return game;
}

function stateSnapshot(game) {
  const state = {};
  for (const key of Object.keys(game)) {
    if (key !== 'rng') state[key] = game[key];
  }
  return structuredClone(state);
}

function guardedHiddenHands(game, visibleSeat) {
  game.hands = game.hands.map((hand, seat) => {
    if (seat === visibleSeat) return hand;
    return new Proxy(hand, {
      get(target, property, receiver) {
        if (property === 'length') return target.length;
        throw new Error(`read hidden hand ${seat} property ${String(property)}`);
      },
    });
  });
}

function latencySummary(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    average: values.reduce((sum, value) => sum + value, 0) / values.length,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
  };
}

const strongHand = ['ou', 'ou', 'hi', 'kaku', 'kin', 'gin', 'ba', 'kyo'];
const strongGame = makeFixture(strongHand);
const strongBefore = stateSnapshot(strongGame);
const strongStats = withRandomSeed(107, () => fiveShiDecision(strongGame, 2));
const strongAction = withRandomSeed(107, () => botAction(strongGame, 2));
assert.equal(strongStats.fallback, false, 'strong fixture should get sampled worlds');
assert.equal(strongAction.type, 'declareChoice');
assert.equal(strongAction.choice, 'continue', 'two 王 and strong tiles should continue');
assert.equal(strongStats.choice, strongAction.choice);
assert.deepEqual(stateSnapshot(strongGame), strongBefore, 'decision must not mutate the real game');
if (Math.abs(strongStats.continueEV - strongStats.redealEV) >= 20) {
  assert.equal(strongStats.choice,
    strongStats.continueEV >= strongStats.redealEV ? 'continue' : 'redeal',
    'large EV gap should determine the choice');
}
console.log(
  `strong fixture: ${strongStats.choice}; EV continue=${strongStats.continueEV.toFixed(2)}, `
  + `redeal=${strongStats.redealEV.toFixed(2)}, samples=${strongStats.samples}, `
  + `latency=${strongStats.latencyMs.toFixed(2)}ms`,
);

const lowGame = makeFixture([
  'kyo', 'kyo', 'kyo', 'ba', 'ba', 'ba', 'shi', 'shi',
]);
const lowSwapped = makeFixture([
  'kyo', 'kyo', 'kyo', 'ba', 'ba', 'ba', 'shi', 'shi',
]);
[lowSwapped.hands[1], lowSwapped.hands[3]] = [lowSwapped.hands[3], lowSwapped.hands[1]];
const lowBefore = stateSnapshot(lowGame);
const choices = { continue: 0, redeal: 0 };
const latencies = [];
const largeGapChecks = [];
let continueEVTotal = 0;
let redealEVTotal = 0;
let sampledCalls = 0;
let fallbacks = 0;
for (let call = 0; call < 20; call++) {
  const seed = 9000 + call;
  const stats = withRandomSeed(seed, () => fiveShiDecision(lowGame, 2));
  const action = withRandomSeed(seed, () => botAction(lowGame, 2));
  const swappedAction = withRandomSeed(seed, () => botAction(lowSwapped, 2));
  assert.equal(action.choice, stats.choice);
  assert.equal(swappedAction.choice, action.choice,
    'decision should not depend on how unknown hands are arranged');
  choices[action.choice]++;
  latencies.push(stats.latencyMs);
  if (stats.fallback) fallbacks++;
  else {
    sampledCalls++;
    continueEVTotal += stats.continueEV;
    redealEVTotal += stats.redealEV;
    if (Math.abs(stats.continueEV - stats.redealEV) >= 20) {
      largeGapChecks.push(stats);
    }
  }
}
for (const stats of largeGapChecks) {
  assert.equal(stats.choice, stats.continueEV >= stats.redealEV ? 'continue' : 'redeal',
    'large EV gap should determine the low-hand choice');
}
assert.deepEqual(stateSnapshot(lowGame), lowBefore, 'repeated decisions must not mutate the real game');

const guardedGame = makeFixture(strongHand);
guardedHiddenHands(guardedGame, 2);
assert.doesNotThrow(
  () => withRandomSeed(31415, () => botAction(guardedGame, 2)),
  'bot must not inspect hidden hand contents',
);

const latency = latencySummary(latencies);
console.log(
  `low fixture over 20 calls: continue=${choices.continue}, redeal=${choices.redeal}; `
  + `sampled=${sampledCalls}, fallback=${fallbacks}, `
  + `mean EV continue=${sampledCalls ? (continueEVTotal / sampledCalls).toFixed(2) : 'n/a'}, `
  + `redeal=${sampledCalls ? (redealEVTotal / sampledCalls).toFixed(2) : 'n/a'}`,
);
console.log(
  `5-shi latency: avg=${latency.average.toFixed(2)}ms, p95=${latency.p95.toFixed(2)}ms `
  + `(20 decisions)`,
);
console.log('FIVESHI PASS');
