'use strict';
const { performance } = require('node:perf_hooks');
const { GoitaGame, KINDS, buildDeck } = require('./game');
const { botAction: rolloutAction } = require('./bot_rollout');

function botAction(game, seat) {
  const mode = game.awaiter.mode;
  const hand = game.hands[seat];
  const legal = game.legalOptions(seat);
  if (mode === 'declareChoice') {
    const hasOu = hand.some((tile) => tile.kind === 'ou');
    const valuable = hand.filter((tile) => KINDS[tile.kind].points >= 30).length;
    return { type: 'declareChoice', choice: hasOu || valuable >= 3 ? 'continue' : 'redeal' };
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
  const deadline = start + 400;
  let samples = 0;

  while (samples < 200 && performance.now() < deadline) {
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
      const result = evaluateCandidate(world, seat, candidate.action, ownTeam, baseScores, deadline);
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
    if (samples >= 6 && performance.now() - start >= 120) break;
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

function evaluateCandidate(world, seat, action, ownTeam, baseScores, deadline) {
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
      : rolloutAction(game, awaiter.seat);
    if (!nextAction) break;
    const result = game.act(awaiter.seat, nextAction);
    if (!result.ok) break;
    actions++;
  }
  const opponentTeam = 1 - ownTeam;
  return (game.scores[ownTeam] - baseScores[ownTeam])
    - (game.scores[opponentTeam] - baseScores[opponentTeam]);
}

module.exports = { botAction };
