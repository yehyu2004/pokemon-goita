'use strict';
const { GoitaGame } = require('../server/game');
const { botAction } = require('../server/bot');
const { botAction: botActionV1 } = require('./bot_v1');
const { performance } = require('node:perf_hooks');

const matchesPerOrientation = Number.parseInt(process.env.BOT_MATCHES || '300', 10);
if (!Number.isInteger(matchesPerOrientation) || matchesPerOrientation < 1) {
  throw new Error('BOT_MATCHES must be a positive integer');
}

function seededRng(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function runMatch(seed, newSeats, decisionTimes) {
  const game = new GoitaGame(seededRng(seed));
  const newTeam = newSeats.has(0) ? 0 : 1;
  let actionCount = 0;
  let rounds = 0;
  let pointsPerRound = 0;
  let previousTotal = 0;
  let lastRecordedRound = 0;
  game.deal();

  const recordRound = () => {
    if ((game.phase === 'roundEnd' || game.phase === 'matchEnd')
      && game.round !== lastRecordedRound) {
      const total = game.scores[0] + game.scores[1];
      pointsPerRound += total - previousTotal;
      previousTotal = total;
      rounds++;
      lastRecordedRound = game.round;
    }
  };
  recordRound();

  while (game.phase !== 'matchEnd') {
    if (actionCount++ >= 20000) {
      throw new Error(`match seed=${seed} exceeded 20000 actions`);
    }
    if (game.phase === 'roundEnd') {
      const next = game.startNextRound();
      if (!next.ok) throw new Error(`match seed=${seed} nextRound rejected: ${next.error}`);
      recordRound();
      continue;
    }
    const awaiter = game.awaiter;
    if (!awaiter) throw new Error(`match seed=${seed} has no awaiter in ${game.phase}`);
    let action;
    if (newSeats.has(awaiter.seat)) {
      const started = performance.now();
      try {
        action = botAction(game, awaiter.seat);
      } finally {
        decisionTimes.push(performance.now() - started);
      }
    } else {
      action = botActionV1(game, awaiter.seat);
    }
    if (!action) {
      throw new Error(`match seed=${seed} seat=${awaiter.seat} got no action in ${awaiter.mode}`);
    }
    const result = game.act(awaiter.seat, action);
    if (!result.ok) {
      throw new Error(`match seed=${seed} seat=${awaiter.seat} action=${JSON.stringify(action)} rejected: ${result.error}`);
    }
    recordRound();
  }

  return {
    won: game.winner === newTeam,
    rounds,
    pointsPerRound,
  };
}

function latencySummary(times) {
  const sorted = [...times].sort((a, b) => a - b);
  return {
    avg: sorted.reduce((sum, time) => sum + time, 0) / sorted.length,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
  };
}

function runOrientation(label, firstSeed, newSeats) {
  let wins = 0;
  let rounds = 0;
  let points = 0;
  const decisionTimes = [];
  for (let i = 0; i < matchesPerOrientation; i++) {
    const result = runMatch(firstSeed + i, newSeats, decisionTimes);
    if (result.won) wins++;
    rounds += result.rounds;
    points += result.pointsPerRound;
  }
  const latency = latencySummary(decisionTimes);
  const stats = {
    label,
    matches: matchesPerOrientation,
    wins,
    winRate: wins / matchesPerOrientation,
    rounds,
    points,
    decisionTimes,
    latency,
  };
  console.log(`${label}: ${wins}/${matchesPerOrientation} wins (${(stats.winRate * 100).toFixed(1)}%); avg points per round ${(points / rounds).toFixed(2)}`);
  console.log(`MC decision latency ${label}: avg ${latency.avg.toFixed(2)} ms; p95 ${latency.p95.toFixed(2)} ms (${decisionTimes.length} decisions)`);
  return stats;
}

const orientations = [
  runOrientation('New bot seats 0&2', 12345, new Set([0, 2])),
  runOrientation('New bot seats 1&3', 987654321, new Set([1, 3])),
];
const wins = orientations.reduce((sum, result) => sum + result.wins, 0);
const matches = orientations.reduce((sum, result) => sum + result.matches, 0);
const rounds = orientations.reduce((sum, result) => sum + result.rounds, 0);
const points = orientations.reduce((sum, result) => sum + result.points, 0);
const allDecisionTimes = orientations.flatMap((result) => result.decisionTimes);
const overallLatency = latencySummary(allDecisionTimes);
console.log(`Overall: ${wins}/${matches} wins (${(wins / matches * 100).toFixed(1)}%); avg points per round ${(points / rounds).toFixed(2)}`);
console.log(`MC decision latency overall: avg ${overallLatency.avg.toFixed(2)} ms; p95 ${overallLatency.p95.toFixed(2)} ms (${allDecisionTimes.length} decisions)`);
