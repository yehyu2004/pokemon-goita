'use strict';
const { KINDS } = require('./game');

// 簡單 heuristic bot：受け時用最小點數、攻め時優先自己握最多的種類（其次高點數）。
function botAction(game, seat) {
  const m = game.awaiter.mode;
  const legal = game.legalOptions(seat);
  const hand = game.hands[seat];
  const partner = (seat + 2) % 4;

  if (m === 'declareChoice') return { type: 'declareChoice', choice: 'continue' };

  const kindCount = (k) => hand.filter((t) => t.kind === k).length;
  const bestAttack = (cands) => {
    // 優先握最多張的種類，其次高點
    let best = null, bestScore = -1;
    for (const t of cands) {
      const sc = kindCount(t.kind) * 100 + KINDS[t.kind].points;
      if (sc > bestScore) { bestScore = sc; best = t; }
    }
    return best;
  };

  if (m === 'open' || m === 'continue') {
    const ups = hand.filter((t) => legal.attacks.includes(t.id));
    const up = bestAttack(ups);
    if (!up) return null;
    const rest = hand.filter((t) => t.id !== up.id);
    const down = rest.reduce((a, b) => (KINDS[a.kind].points <= KINDS[b.kind].points ? a : b));
    return { type: 'open', downId: down.id, upId: up.id };
  }

  if (m === 'respond') {
    // 搭檔的攻め：除非手快出完，否則讓給搭檔
    if (game.attackFrom === partner && hand.length > 3) return { type: 'pass' };
    const recvs = hand.filter((t) => legal.receives.includes(t.id));
    if (!recvs.length) return { type: 'pass' };
    // 受け：同種優先、點數最小（不輕易用王）
    recvs.sort((a, b) => {
      const aSame = a.kind === game.attackTile.kind ? 0 : 1;
      const bSame = b.kind === game.attackTile.kind ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      return KINDS[a.kind].points - KINDS[b.kind].points;
    });
    const rcv = recvs[0];
    const atkIds = legal.attacksByReceive[rcv.id] || [];
    if (!atkIds.length) return { type: 'respond', receiveId: rcv.id, upId: null };
    const rest = hand.filter((t) => t.id !== rcv.id);
    const up = bestAttack(rest.filter((t) => atkIds.includes(t.id)));
    return { type: 'respond', receiveId: rcv.id, upId: up.id };
  }
  return null;
}

module.exports = { botAction };
