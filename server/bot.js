'use strict';
const { performance } = require('node:perf_hooks');
const { GoitaGame, KINDS, buildDeck } = require('./game');
const { botAction: rolloutAction } = require('./bot_rollout');

const FIVESHI_BUDGET_MS = 135;
const FIVESHI_MAX_SAMPLES = 400;
const FIVESHI_MAX_SAMPLE_ATTEMPTS = 100;

function botAction(game, seat, opts = {}) {
  const rollout = opts.rollout || rolloutAction;
  const fixedSamples = opts.samples || 0;
  const mode = game.awaiter.mode;
  const hand = game.hands[seat];
  const legal = game.legalOptions(seat);
  if (mode === 'declareChoice') {
    return { type: 'declareChoice', choice: fiveShiDecision(game, seat).choice };
  }

  let candidates = [];
  if (mode === 'open' || mode === 'continue') {
    const seen = new Set();
    for (const upId of legal.attacks) {
      const up = hand.find((tile) => tile.id === upId);
      if (!up) continue;
      for (const down of hand) {
        if (down.id === up.id) continue;
        const key = `${up.kind}|${down.kind}`;
        if (seen.has(key)) continue;
        seen.add(key);
        candidates.push({
          action: { type: 'open', downId: down.id, upId: up.id },
          up,
          down,
        });
      }
    }
  } else if (mode === 'respond') {
    candidates = [{ action: { type: 'pass' }, receive: null, up: null }];
    const seen = new Set();
    for (const receiveId of legal.receives) {
      const receive = hand.find((tile) => tile.id === receiveId);
      if (!receive) continue;
      const upIds = legal.attacksByReceive[receiveId] || [];
      const ups = upIds.length
        ? upIds.map((id) => hand.find((tile) => tile.id === id)).filter(Boolean)
        : [null];
      for (const up of ups) {
        const key = `${receive.kind}|${up ? up.kind : 'null'}`;
        if (seen.has(key)) continue;
        seen.add(key);
        candidates.push({
          action: { type: 'respond', receiveId, upId: up ? up.id : null },
          receive,
          up,
        });
      }
    }
  } else {
    return null;
  }

  if (candidates.length === 1) return candidates[0].action;
  if ((mode === 'open' || mode === 'continue') && hand.length === 2) {
    let best = candidates[0];
    let bestScore = -Infinity;
    for (const candidate of candidates) {
      const score = KINDS[candidate.up.kind].points
        * (candidate.up.kind === candidate.down.kind ? 2 : 1);
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    return best.action;
  }
  if (mode === 'respond' && hand.length === 1 && legal.receives.length) {
    return { type: 'respond', receiveId: legal.receives[0], upId: null };
  }
  if (!candidates.length) return null;

  const ownTeam = seat % 2 === 0 ? 0 : 1;
  const baseScores = [...game.scores];
  const otherHandSizes = game.hands.map((otherHand, otherSeat) => (
    otherSeat === seat ? 0 : otherHand.length
  ));
  const knownIds = new Set([
    ...hand.map((tile) => tile.id),
    ...game.faceUpOnField.map((tile) => tile.id),
  ]);
  for (const entry of game.faceDownOnField) {
    if (entry.seat === seat) knownIds.add(entry.tile.id);
  }
  const unknownPool = buildDeck().filter((tile) => !knownIds.has(tile.id));
  const totals = candidates.map(() => ({ sum: 0, count: 0 }));
  const start = performance.now();
  const deadline = fixedSamples ? Infinity : start + 400;
  const maxSamples = fixedSamples || 200;
  let samples = 0;

  while (samples < maxSamples && performance.now() < deadline) {
    const sample = [...unknownPool];
    for (let i = sample.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [sample[i], sample[j]] = [sample[j], sample[i]];
    }
    const world = cloneObservedGame(game, seat);
    let offset = 0;
    for (let otherSeat = 0; otherSeat < 4; otherSeat++) {
      if (otherSeat === seat) continue;
      const size = otherHandSizes[otherSeat];
      world.hands[otherSeat] = sample.slice(offset, offset + size);
      offset += size;
    }

    const values = [];
    let complete = true;
    for (const candidate of candidates) {
      if (performance.now() >= deadline) {
        complete = false;
        break;
      }
      const result = evaluateCandidate(world, seat, candidate.action, ownTeam, baseScores, deadline, rollout);
      if (result === null) {
        complete = false;
        break;
      }
      values.push(result);
    }
    if (!complete) break;
    for (let i = 0; i < values.length; i++) {
      if (values[i] === undefined) continue;
      totals[i].sum += values[i];
      totals[i].count++;
    }
    samples++;
    if (!fixedSamples && samples >= 6 && performance.now() - start >= 120) break;
  }

  if (opts.stats) {
    opts.stats.samples = samples;
    opts.stats.candidates = candidates.map((c, i) => ({
      action: c.action, mean: totals[i].count ? totals[i].sum / totals[i].count : null,
    }));
  }

  let bestIndex = 0;
  let bestMean = -Infinity;
  for (let i = 0; i < candidates.length; i++) {
    if (!totals[i].count) continue;
    const mean = totals[i].sum / totals[i].count;
    if (mean > bestMean) {
      bestMean = mean;
      bestIndex = i;
    }
  }
  return candidates[bestIndex].action;
}

function fiveShiDecision(game, seat) {
  const start = performance.now();
  const deadline = start + FIVESHI_BUDGET_MS;
  const stats = {
    choice: null,
    continueEV: null,
    redealEV: null,
    samples: 0,
    sampleAttempts: 0,
    fallback: false,
    latencyMs: 0,
  };
  const finish = (choice, fallback) => {
    stats.choice = choice;
    stats.fallback = fallback;
    stats.latencyMs = performance.now() - start;
    return stats;
  };
  const observed = cloneObservedGame(game, seat);
  const spec = fiveShiSamplingSpec(game, seat, observed);
  if (!spec) return finish(legacyFiveShiChoice(observed.hands[seat]), true);

  const ownTeam = seat % 2 === 0 ? 0 : 1;
  const baseScores = [...observed.scores];
  let continueTotal = 0;
  let redealTotal = 0;

  while (stats.samples < FIVESHI_MAX_SAMPLES && performance.now() < deadline) {
    const sample = sampleFiveShiWorld(observed, spec, deadline, stats);
    if (sample.timedOut) break;
    if (sample.failed) {
      return finish(legacyFiveShiChoice(observed.hands[seat]), true);
    }
    const { world } = sample;
    const seed = Math.floor(Math.random() * 0x100000000);
    const continueValue = evaluateFiveShiChoice(
      world, seat, 'continue', ownTeam, baseScores, seed, deadline,
    );
    if (continueValue === null) break;
    const redealValue = evaluateFiveShiChoice(
      world, seat, 'redeal', ownTeam, baseScores, seed, deadline,
    );
    if (redealValue === null) break;

    continueTotal += continueValue;
    redealTotal += redealValue;
    stats.samples++;
  }

  if (!stats.samples) return finish(legacyFiveShiChoice(observed.hands[seat]), true);
  stats.continueEV = continueTotal / stats.samples;
  stats.redealEV = redealTotal / stats.samples;
  return finish(stats.continueEV >= stats.redealEV ? 'continue' : 'redeal', false);
}

function legacyFiveShiChoice(hand) {
  const hasOu = hand.some((tile) => tile.kind === 'ou');
  const valuable = hand.filter((tile) => KINDS[tile.kind].points >= 30).length;
  return hasOu || valuable >= 3 ? 'continue' : 'redeal';
}

function fiveShiSamplingSpec(game, seat, observed) {
  const handSizes = game.hands.map((hand) => hand.length);
  const declaredSeats = new Set(observed.declarations
    .filter((declaration) => declaration.type === 'fiveShi')
    .map((declaration) => declaration.seat));
  if ([...declaredSeats].some((declaredSeat) => (
    !Number.isInteger(declaredSeat) || declaredSeat < 0 || declaredSeat > 3
  ))) return null;

  const ownShiCount = observed.hands[seat].filter((tile) => tile.kind === 'shi').length;
  if (declaredSeats.has(seat) ? ownShiCount !== 5 : ownShiCount >= 5) return null;

  const knownIds = new Set([
    ...observed.hands[seat].map((tile) => tile.id),
    ...observed.faceUpOnField.map((tile) => tile.id),
  ]);
  for (const entry of observed.faceDownOnField) knownIds.add(entry.tile.id);
  const unknownPool = buildDeck().filter((tile) => !knownIds.has(tile.id));
  const hiddenSeats = [0, 1, 2, 3].filter((otherSeat) => otherSeat !== seat);
  const handSlots = hiddenSeats.reduce((sum, otherSeat) => sum + handSizes[otherSeat], 0);
  if (handSlots > unknownPool.length) return null;

  const declaredHiddenSeats = hiddenSeats.filter((otherSeat) => declaredSeats.has(otherSeat));
  const undeclaredHiddenSeats = hiddenSeats.filter((otherSeat) => !declaredSeats.has(otherSeat));
  if (declaredHiddenSeats.some((otherSeat) => handSizes[otherSeat] < 5)) return null;
  if (unknownPool.filter((tile) => tile.kind === 'shi').length
    < declaredHiddenSeats.length * 5) return null;

  return { handSizes, declaredSeats, declaredHiddenSeats, undeclaredHiddenSeats, unknownPool };
}

function sampleFiveShiWorld(observed, spec, deadline, stats) {
  for (let attempt = 0; attempt < FIVESHI_MAX_SAMPLE_ATTEMPTS; attempt++) {
    stats.sampleAttempts++;
    if (performance.now() >= deadline) return { timedOut: true };

    const pool = shuffledCopy(spec.unknownPool);
    const shiTiles = pool.filter((tile) => tile.kind === 'shi');
    const nonShiTiles = pool.filter((tile) => tile.kind !== 'shi');
    let shiOffset = 0;
    let nonShiOffset = 0;
    const sampledHands = Array.from({ length: 4 }, () => []);
    const seat = observed.awaiter.seat;
    sampledHands[seat] = observed.hands[seat];

    let possible = true;
    for (const declaredSeat of spec.declaredHiddenSeats) {
      const nonShiCount = spec.handSizes[declaredSeat] - 5;
      if (shiOffset + 5 > shiTiles.length || nonShiOffset + nonShiCount > nonShiTiles.length) {
        possible = false;
        break;
      }
      sampledHands[declaredSeat] = [
        ...shiTiles.slice(shiOffset, shiOffset + 5),
        ...nonShiTiles.slice(nonShiOffset, nonShiOffset + nonShiCount),
      ];
      shiOffset += 5;
      nonShiOffset += nonShiCount;
    }
    if (!possible) return { failed: true };

    const remainder = shuffledCopy([
      ...shiTiles.slice(shiOffset),
      ...nonShiTiles.slice(nonShiOffset),
    ]);
    let offset = 0;
    for (const otherSeat of spec.undeclaredHiddenSeats) {
      const size = spec.handSizes[otherSeat];
      sampledHands[otherSeat] = remainder.slice(offset, offset + size);
      offset += size;
      if (sampledHands[otherSeat].filter((tile) => tile.kind === 'shi').length >= 5) {
        possible = false;
        break;
      }
    }
    if (!possible) continue;

    const world = cloneSampledGame(observed);
    world.hands = sampledHands;
    return { world };
  }
  return { failed: true };
}

function evaluateFiveShiChoice(world, seat, choice, ownTeam, baseScores, seed, deadline) {
  if (performance.now() >= deadline) return null;
  const game = cloneSampledGame(world);
  game.rng = seededRng(seed);
  const first = game.act(seat, { type: 'declareChoice', choice });
  if (!first.ok) return null;

  let actions = 0;
  while (game.phase !== 'roundEnd' && game.phase !== 'matchEnd' && actions < 200) {
    if (performance.now() >= deadline) return null;
    const awaiter = game.awaiter;
    if (!awaiter) return null;
    const action = awaiter.mode === 'declareChoice'
      ? { type: 'declareChoice', choice: 'continue' }
      : rolloutAction(game, awaiter.seat);
    if (!action) return null;
    const result = game.act(awaiter.seat, action);
    if (!result.ok) return null;
    actions++;
  }
  if (game.phase !== 'roundEnd' && game.phase !== 'matchEnd') return null;

  const opponentTeam = 1 - ownTeam;
  return (game.scores[ownTeam] - baseScores[ownTeam])
    - (game.scores[opponentTeam] - baseScores[opponentTeam]);
}

function shuffledCopy(tiles) {
  const result = [...tiles];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function seededRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function cloneObservedGame(game, seat) {
  const state = {};
  const redactEntry = (entry, ownerSeat) => {
    if (!entry) return entry;
    let down = null;
    if (entry.down) {
      down = entry.down.face === 'down' && ownerSeat !== seat
        ? { face: entry.down.face, tile: null }
        : { face: entry.down.face, tile: entry.down.tile };
    }
    return { down, up: entry.up };
  };
  for (const key of Object.keys(game)) {
    if (key === 'rng') continue;
    if (key === 'hands') {
      state.hands = Array.from({ length: 4 }, (_, otherSeat) => (
        otherSeat === seat ? game.hands[seat] : []
      ));
    } else if (key === 'faceDownOnField') {
      state.faceDownOnField = game.faceDownOnField.filter((entry) => entry.seat === seat);
    } else if (key === 'field') {
      state.field = game.field.map((entry, ownerSeat) => redactEntry(entry, ownerSeat));
    } else if (key === 'plays') {
      state.plays = game.plays.map((plays, ownerSeat) => (
        plays.map((entry) => redactEntry(entry, ownerSeat))
      ));
    } else if (key === 'lastResult') {
      const result = game.lastResult;
      if (!result) state.lastResult = null;
      else {
        state.lastResult = {};
        for (const property of Object.keys(result)) {
          state.lastResult[property] = property === 'down' && result.seat !== seat
            ? null
            : result[property];
        }
      }
    } else {
      state[key] = game[key];
    }
  }
  return Object.assign(Object.create(GoitaGame.prototype), structuredClone(state), { rng: Math.random });
}

function cloneSampledGame(game) {
  const state = {};
  for (const key of Object.keys(game)) {
    if (key !== 'rng') state[key] = game[key];
  }
  return Object.assign(Object.create(GoitaGame.prototype), structuredClone(state), { rng: Math.random });
}

function evaluateCandidate(world, seat, action, ownTeam, baseScores, deadline, rollout = rolloutAction) {
  const game = cloneSampledGame(world);
  const first = game.act(seat, action);
  if (!first.ok) return undefined;
  let actions = 0;
  while (game.phase !== 'roundEnd' && game.phase !== 'matchEnd' && actions < 200) {
    if (performance.now() >= deadline) return null;
    const awaiter = game.awaiter;
    if (!awaiter) break;
    const nextAction = awaiter.mode === 'declareChoice'
      ? { type: 'declareChoice', choice: 'continue' }
      : rollout(game, awaiter.seat);
    if (!nextAction) break;
    const result = game.act(awaiter.seat, nextAction);
    if (!result.ok) break;
    actions++;
  }
  const opponentTeam = 1 - ownTeam;
  return (game.scores[ownTeam] - baseScores[ownTeam])
    - (game.scores[opponentTeam] - baseScores[opponentTeam]);
}

module.exports = { botAction, fiveShiDecision };
