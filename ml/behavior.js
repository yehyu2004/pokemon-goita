'use strict';
// Describes how an agent plays: runs self-play on held-out deals and, at every decision,
// compares its move with the rule bot's move in the same state.
// Usage: node ml/behavior.js --agent dqn:ml/runs/dqn.json --rounds 5000 --seed 2000000000
const { GoitaGame, KINDS, KIND_ORDER } = require('../server/game');
const { mulberry32, observe, enumerateActions } = require('./common');
const { makeAgent, DECLARE } = require('./agents');

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].slice(2)] = process.argv[i + 1];
const spec = args.agent || 'dqn:ml/runs/dqn.json';
const rounds = Number(args.rounds || 5000);
const seed0 = Number(args.seed || 2000000000);
const agent = makeAgent(spec);
const rule = makeAgent('rule');
const PTS = KIND_ORDER.map((k) => KINDS[k].points);
const OU = 0;

const S = { a: {}, r: {} };
const hit = (who, key, cond) => { const o = (S[who][key] ||= { n: 0, k: 0 }); o.n++; if (cond) o.k++; };
const sameKinds = (c, d) => c.T === d.T && c.up === d.up && c.down === d.down && c.recv === d.recv;
const find = (game, cands, action) => cands.find((c) => {
  const a = c.action;
  return a.type === action.type && (a.type === 'pass' ||
    (a.type === 'open' ? kind(game, a.downId) === kind(game, action.downId) && kind(game, a.upId) === kind(game, action.upId)
      : kind(game, a.receiveId) === kind(game, action.receiveId) && (a.upId == null ? action.upId == null : action.upId != null && kind(game, a.upId) === kind(game, action.upId))));
});
let HAND;
const kind = (game, id) => HAND.find((t) => t.id === id).kind;

function record(who, obs, cands, c) {
  const len = obs.lens[0];
  if (c.T === 0) { // attack: face-down + face-up
    const ups = [...new Set(cands.map((x) => x.up))];
    const maxCnt = Math.max(...ups.map((u) => obs.myCnt[u]));
    hit(who, 'attack: face-up is my most common kind', obs.myCnt[c.up] === maxCnt);
    hit(who, 'attack: face-up kind is one I hold 2+ of', obs.myCnt[c.up] >= 2);
    for (const u of ups) hit(who, `attack, ${KIND_ORDER[u]} is a legal face-up: attacks with it`, c.up === u);
    hit(who, 'attack: face-up points >= 30', PTS[c.up] >= 30);
    const downs = cands.map((x) => x.down);
    hit(who, 'attack: face-down is my cheapest tile', PTS[c.down] === Math.min(...downs.map((d) => PTS[d])));
    hit(who, 'attack: face-down is a Pawn', c.down === 7);
    if (obs.myCnt[OU] > 0 && len > 2) hit(who, 'attack, King in hand: King goes face-down', c.down === OU);
    if (ups.includes(OU) && len > 2) hit(who, 'attack, King attack legal: attacks with King', c.up === OU);
    const dead = ups.filter((u) => u !== OU && obs.unseen[u] === 0);
    if (dead.length && dead.length < ups.length && len > 2) hit(who, 'attack, has a kind nobody else can hold: uses it', dead.includes(c.up));
    if (len > 2) hit(who, 'attack: face-down and face-up same kind', c.up === c.down);
    if (len === 4) {
      const pairLeft = cands.filter((x) => x.cntAfter.some((n) => n === 2));
      if (pairLeft.length && pairLeft.length < cands.length) hit(who, 'attack with 4 tiles: keeps a pair for the last move', c.cntAfter.some((n) => n === 2));
    }
  } else { // respond
    const canRecv = cands.some((x) => x.T !== 3);
    if (!canRecv) return;
    const partner = obs.attackerRel === 2;
    const tag = partner ? 'partner attacks' : 'opponent attacks';
    hit(who, `${tag}, I can receive: passes`, c.T === 3);
    hit(who, `${tag}, I can receive, ${len} tiles in hand: passes`, c.T === 3);
    if (!partner) {
      hit(who, `opponent attacks ${PTS[obs.attackKind] >= 30 ? '30+ kind' : 'cheap kind'}, I can receive: passes`, c.T === 3);
      hit(who, `opponent (${obs.lens[obs.attackerRel]} tiles left) attacks, I can receive: passes`, c.T === 3);
    }
    const recvKinds = [...new Set(cands.filter((x) => x.T !== 3).map((x) => x.recv))];
    if (recvKinds.length === 1 && recvKinds[0] === OU && len > 1) hit(who, `${tag}, only my King can receive: uses King`, c.T !== 3);
    if (recvKinds.length === 2 && len > 1) hit(who, `${tag}, same kind or King can receive: uses King`, c.recv === OU);
    if (c.T === 1) {
      const ups = [...new Set(cands.filter((x) => x.T === 1 && x.recv === c.recv).map((x) => x.up))];
      const maxCnt = Math.max(...ups.map((u) => x_cnt(c, u)));
      hit(who, 'after receiving: attacks with my most common kind', x_cnt(c, c.up) === maxCnt);
      hit(who, 'after receiving: attack points >= 30', PTS[c.up] >= 30);
    }
  }
}
const x_cnt = (c, u) => c.cntAfter[u] + (u === c.up ? 1 : 0);

let agree = 0, total = 0;
for (let i = 0; i < rounds; i++) {
  const game = new GoitaGame(mulberry32(seed0 + i)); game.deal();
  for (let st = 0; game.phase !== 'roundEnd' && game.phase !== 'matchEnd' && st < 500; st++) {
    const { seat, mode } = game.awaiter;
    if (mode === 'declareChoice') { game.act(seat, DECLARE); continue; }
    HAND = game.hands[seat];
    const obs = observe(game, seat);
    const cands = enumerateActions(game, seat, obs);
    const act = agent.act(game, seat);
    const ca = find(game, cands, act), cr = find(game, cands, rule.act(game, seat));
    if (cands.length > 1) {
      total++; if (sameKinds(ca, cr)) agree++;
      record('a', obs, cands, ca); record('r', obs, cands, cr);
    }
    game.act(seat, act);
  }
}
console.log(`agent ${spec}, ${rounds} self-play rounds from seed ${seed0}, ${total} decisions with a choice`);
console.log(`same move as the rule bot: ${(100 * agree / total).toFixed(1)}%`);
const pct = (o) => (o ? (100 * o.k / o.n).toFixed(1).padStart(5) + '%' : '    - ');
console.log('agent   rule       n  situation: behaviour');
for (const key of Object.keys(S.a).sort()) console.log(`${pct(S.a[key])} ${pct(S.r[key])} ${String(S.a[key].n).padStart(7)}  ${key}`);
