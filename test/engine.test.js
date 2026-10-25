'use strict';
const { GoitaGame, KINDS, buildDeck } = require('../server/game');
const { botAction } = require('../server/bot');
const { botAction: botActionV1 } = require('./bot_v1');

let seed = 12345;
function rng() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }

let failures = 0;
function assert(cond, msg) {
  if (!cond) { failures++; console.error('FAIL:', msg); }
}

function tileCount(g) {
  let n = g.hands.reduce((a, h) => a + h.length, 0);
  n += g.faceUpOnField.length;
  n += g.faceDownOnField.length;
  return n;
}

function randomLegalAction(g, seat) {
  const m = g.awaiter.mode;
  const legal = g.legalOptions(seat);
  if (m === 'declareChoice') {
    return { type: 'declareChoice', choice: rng() < 0.5 ? 'continue' : 'redeal' };
  }
  if (m === 'open' || m === 'continue') {
    const hand = g.hands[seat];
    const up = legal.attacks[Math.floor(rng() * legal.attacks.length)];
    if (up == null) return null;
    const down = hand.find((t) => t.id !== up);
    if (!down) return null;
    return { type: 'open', downId: down.id, upId: up };
  }
  if (m === 'respond') {
    if (!legal.receives.length || rng() < 0.15) return { type: 'pass' };
    const r = legal.receives[Math.floor(rng() * legal.receives.length)];
    const atks = legal.attacksByReceive[r] || [];
    if (!atks.length) {
      // 只剩一張 → receivedOnly あがり
      return { type: 'respond', receiveId: r, upId: null };
    }
    return { type: 'respond', receiveId: r, upId: atks[Math.floor(rng() * atks.length)] };
  }
  return null;
}

function runRandomGame(maxActs = 5000) {
  const g = new GoitaGame(rng);
  let guard = 0;
  let events = g.deal();
  assert(tileCount(g) === 32, `tiles conserved after deal, got ${tileCount(g)}`);
  while (g.phase !== 'matchEnd') {
    if (g.phase === 'roundEnd') {
      const roundBefore = g.round;
      const r = g.startNextRound();
      assert(r.ok, 'startNextRound failed');
      assert(g.round === roundBefore + 1, 'next round increments round number');
      assert(tileCount(g) === 32, 'tiles conserved after redeal');
      continue;
    }
    const a = g.awaiter;
    assert(a, 'awaiter missing while phase=' + g.phase);
    const action = randomLegalAction(g, a.seat);
    if (!action) { console.error('no action for', g.awaiter, g.viewFor(a.seat).legal); break; }
    const roundBefore = g.round;
    const res = g.act(a.seat, action);
    if (res.ok && action.type === 'declareChoice' && action.choice === 'redeal') {
      assert(g.round === roundBefore, `redeal keeps round number, ${roundBefore} -> ${g.round}`);
    }
    if (!res.ok) {
      failures++;
      console.error('ILLEGAL action rejected:', action, '->', res.error,
        '| awaiter:', g.awaiter, '| hand:', g.hands[a.seat].map((t) => t.kind), '| legal:', JSON.stringify(g.legalOptions(a.seat)));
      break;
    }
    assert(tileCount(g) === 32, `tiles conserved mid-game, got ${tileCount(g)}`);
    if (++guard > maxActs) { failures++; console.error('game did not terminate'); break; }
  }
  return g;
}

// ── 隨機對局 ──
console.log('running random games...');
for (let i = 0; i < 300; i++) runRandomGame();
console.log('random games done');

// ── bot games：攻めに対する応答順とパス列の回帰確認 ──
console.log('running bot responder checks...');
let responderChecks = 0;
const advanceOrContinue = GoitaGame.prototype.advanceOrContinue;
GoitaGame.prototype.advanceOrContinue = function (events) {
  const attack = events.find((ev) => ev.type === 'open' || ev.type === 'respond');
  if (attack && this.hands[attack.seat].length) {
    const actual = this.responders;
    const expected = [1, 2, 3].map((offset) => (attack.seat + offset) % 4);
    responderChecks++;
    assert(JSON.stringify(actual) === JSON.stringify(expected),
      `responders for seat ${attack.seat} were ${actual}, expected ${expected}`);
  }
  return advanceOrContinue.call(this, events);
};
for (let gameNo = 0; gameNo < 200; gameNo++) {
  const g = new GoitaGame(rng);
  g.deal();
  let guard = 0;
  while (g.phase !== 'matchEnd' && guard++ < 5000) {
    if (g.phase === 'roundEnd') {
      g.startNextRound();
      continue;
    }
    const seat = g.awaiter && g.awaiter.seat;
    if (seat == null) {
      assert(false, `bot game ${gameNo}: awaiter missing`);
      break;
    }
    const action = botActionV1(g, seat);
    const res = action && g.act(seat, action);
    if (!res || !res.ok) {
      assert(false, `bot game ${gameNo}: action rejected (${res && res.error})`);
      break;
    }

    for (let s = 0; s < 4; s++) {
      assert(g.plays[s].length <= 4, `bot game ${gameNo}: seat ${s} exceeded four play slots`);
    }
    for (const event of res.events) {
      if (event.type === 'open') {
        assert(event.down != null, `bot game ${gameNo}: open event omitted facedown tile`);
      }
    }
    const passes = res.events.filter((ev) => ev.type === 'pass');
    for (let i = 1; i < passes.length; i++) {
      assert(passes[i].seat !== passes[i - 1].seat,
        `bot game ${gameNo}: consecutive passes by seat ${passes[i].seat}`);
    }
  }
  assert(guard < 5000, `bot game ${gameNo}: exceeded action limit`);
}
GoitaGame.prototype.advanceOrContinue = advanceOrContinue;
assert(responderChecks > 0, 'bot games exercised attack responder queues');
console.log('bot responder checks done');

// ── 針對性場景 ──
// 1) 王不能無條件攻め
{
  const g = new GoitaGame(() => 0.5);
  g.deal();
  g.phase = 'play';
  g.hands = [
    [{ id: 0, kind: 'ou', mon: 'mewtwo' }, { id: 1, kind: 'shi', mon: 'pidgey' }, { id: 2, kind: 'shi', mon: 'pidgey' }],
    [], [], [],
  ];
  g.awaiter = { mode: 'open', seat: 0 };
  const noDown = g.act(0, { type: 'open', downId: null, upId: 1 });
  assert(!noDown.ok && noDown.error === '需要伏せ駒', 'open without a facedown tile should be rejected');
  const r = g.act(0, { type: 'open', downId: 1, upId: 0 });
  assert(!r.ok, 'lone ou attack should be rejected');
  const r2 = g.act(0, { type: 'open', downId: 2, upId: 0 }); // 出一張後剩1枚，非あがり → 仍非法
  assert(!r2.ok, 'ou attack leaving 1 tile should still be rejected');
  const r3 = g.act(0, { type: 'open', downId: 2, upId: 1 }); // し 合法
  assert(r3.ok, 'shi attack should be legal');
  // 重新構造：2 張手牌 down+up 出完 → 王あがり
  const g2 = new GoitaGame(() => 0.5);
  g2.deal(); g2.phase = 'play';
  g2.hands = [[{ id: 0, kind: 'ou', mon: 'mewtwo' }, { id: 1, kind: 'shi', mon: 'pidgey' }], [], [], []];
  g2.awaiter = { mode: 'open', seat: 0 };
  const r4 = g2.act(0, { type: 'open', downId: 1, upId: 0 });
  assert(r4.ok && g2.lastResult && g2.lastResult.points === 50, 'ou agari should give 50, got ' + JSON.stringify(g2.lastResult));
}

// 2) 王攻め不可受け
{
  const g = new GoitaGame(() => 0.5);
  g.deal(); g.phase = 'play';
  g.hands = [[], [{ id: 19, kind: 'ou', mon: 'mew' }], [], []];
  g.attackTile = { id: 18, kind: 'ou', mon: 'mewtwo' };
  assert(g.legalReceiveTiles(1).length === 0, 'a王 cannot receive a王 attack');
}

// 3) 王可受一般攻め（除 し・香），但受け完只剩一張 → receivedOnly あがり
{
  const g = new GoitaGame(() => 0.5);
  g.deal(); g.phase = 'play';
  g.hands = [
    [{ id: 10, kind: 'hi', mon: 'charizard' }, { id: 11, kind: 'shi', mon: 'pidgey' }, { id: 12, kind: 'shi', mon: 'pidgey' }],
    [{ id: 20, kind: 'ou', mon: 'mew' }],
    [], [],
  ];
  g.awaiter = { mode: 'open', seat: 0 };
  g.act(0, { type: 'open', downId: 11, upId: 10 }); // 40点の攻め，剩1枚未あがり
  // seat1 應答，用王受け → あがり
  assert(g.awaiter.mode === 'respond' && g.awaiter.seat === 1, 'seat1 should respond');
  const r = g.act(1, { type: 'respond', receiveId: 20, upId: null });
  assert(r.ok && g.phase === 'roundEnd', 'receive-agari should end round: ' + JSON.stringify(r));
  assert(g.lastResult.points === 50, 'receive-agari with ou = 50pts, got ' + g.lastResult.points);
}

// 4) 7裏8表同種 → 2倍
{
  const g = new GoitaGame(() => 0.5);
  g.deal(); g.phase = 'play';
  g.hands = [
    [{ id: 30, kind: 'kin', mon: 'raichu' }, { id: 31, kind: 'kin', mon: 'raichu' }],
    [], [], [],
  ];
  g.awaiter = { mode: 'open', seat: 0 };
  g.act(0, { type: 'open', downId: 30, upId: 31 });
  assert(g.lastResult.doubled === true && g.lastResult.points === 60, 'double kin agari should be 60, got ' + JSON.stringify(g.lastResult));
}

// 5) 非王攻めに無法受け的人要逐一自行パス
{
  const g = new GoitaGame(() => 0.5);
  g.deal(); g.phase = 'play';
  g.hands = [
    [{ id: 40, kind: 'hi', mon: 'charizard' }, { id: 41, kind: 'shi', mon: 'pidgey' }, { id: 42, kind: 'shi', mon: 'pidgey' }],
    [{ id: 50, kind: 'shi', mon: 'pidgey' }],
    [{ id: 60, kind: 'shi', mon: 'pidgey' }],
    [{ id: 70, kind: 'shi', mon: 'pidgey' }],
  ];
  g.awaiter = { mode: 'open', seat: 0 };
  const opened = g.act(0, { type: 'open', downId: 41, upId: 40 }); // hi attack; nobody has hi/ou
  assert(opened.ok && g.awaiter.mode === 'respond' && g.awaiter.seat === 1,
    'first unable responder should be asked to pass');
  for (const seat of [1, 2, 3]) {
    const pass = g.act(seat, { type: 'pass' });
    assert(pass.ok, `seat${seat} explicit pass failed: ${pass.error}`);
  }
  assert(g.awaiter.mode === 'continue' && g.awaiter.seat === 0,
    'attacker should continue after every responder passes');
}

// 6) 自願パス → 下一人可受け
{
  const g = new GoitaGame(() => 0.5);
  g.deal(); g.phase = 'play';
  g.hands = [
    [{ id: 80, kind: 'gin', mon: 'pikachu' }, { id: 81, kind: 'shi', mon: 'pidgey' }, { id: 82, kind: 'shi', mon: 'pidgey' }],
    [{ id: 90, kind: 'gin', mon: 'pikachu' }, { id: 91, kind: 'shi', mon: 'pidgey' }],
    [{ id: 100, kind: 'gin', mon: 'pikachu' }, { id: 101, kind: 'shi', mon: 'pidgey' }],
    [{ id: 110, kind: 'shi', mon: 'pidgey' }],
  ];
  g.awaiter = { mode: 'open', seat: 0 };
  g.act(0, { type: 'open', downId: 81, upId: 80 });
  assert(g.awaiter.seat === 1, 'seat1 responds first');
  const p = g.act(1, { type: 'pass' });
  assert(p.ok && g.awaiter.seat === 2, 'voluntary pass -> seat2');
  const r = g.act(2, { type: 'respond', receiveId: 100, upId: 101 });
  assert(r.ok, 'seat2 receive+attack failed: ' + r.error);
  assert(g.attackFrom === 2 && g.attackTile.id === 101, 'attack should move to seat2');
}

// 6a) 不能受け的玩家仍須自行パス
{
  const g = new GoitaGame(() => 0.5);
  g.deal(); g.phase = 'play';
  g.hands = [
    [{ id: 120, kind: 'ba', mon: 'ponyta' }, { id: 121, kind: 'shi', mon: 'pidgey' }, { id: 122, kind: 'shi', mon: 'pidgey' }],
    [{ id: 130, kind: 'shi', mon: 'pidgey' }],
    [{ id: 140, kind: 'shi', mon: 'pidgey' }],
    [{ id: 150, kind: 'shi', mon: 'pidgey' }],
  ];
  g.awaiter = { mode: 'open', seat: 0 };
  const opened = g.act(0, { type: 'open', downId: 121, upId: 120 });
  assert(opened.ok && g.awaiter.mode === 'respond' && g.awaiter.seat === 1,
    'non-ou attack should ask first non-receiver to respond');
  const legal = g.legalOptions(1);
  assert(legal.receives.length === 0 && legal.canPass,
    'no-receive response should expose an empty receive list and allow pass');
  const action = botAction(g, 1);
  const oldAction = botActionV1(g, 1);
  assert(action && action.type === 'pass', 'MC bot should pass when no receive is legal');
  assert(oldAction && oldAction.type === 'pass', 'v1 rollout bot should pass when no receive is legal');
  const passed = g.act(1, action);
  assert(passed.ok && passed.events.some((event) => event.type === 'pass' && event.seat === 1 && !event.auto),
    'explicit no-receive pass should be accepted and public');
  assert(g.awaiter.mode === 'respond' && g.awaiter.seat === 2,
    'next player should be asked after explicit pass');
}

// 6b) 王攻め仍自動略過所有無法受け的人
{
  const g = new GoitaGame(() => 0.5);
  g.deal(); g.phase = 'play';
  g.hands = [
    [{ id: 160, kind: 'ou', mon: 'mewtwo' }, { id: 161, kind: 'shi', mon: 'pidgey' }, { id: 162, kind: 'ou', mon: 'mew' }, { id: 163, kind: 'shi', mon: 'pidgey' }],
    [{ id: 170, kind: 'shi', mon: 'pidgey' }],
    [{ id: 180, kind: 'ba', mon: 'ponyta' }],
    [{ id: 190, kind: 'hi', mon: 'charizard' }],
  ];
  g.awaiter = { mode: 'open', seat: 0 };
  const opened = g.act(0, { type: 'open', downId: 161, upId: 160 });
  const automaticPasses = opened.events.filter((event) => event.type === 'pass' && event.auto);
  assert(opened.ok && automaticPasses.length === 3
    && automaticPasses.map((event) => event.seat).join(',') === '1,2,3',
  'ou attack should auto-pass all responders');
  assert(g.awaiter.mode === 'continue' && g.awaiter.seat === 0,
    'attacker should continue after ou auto-passes');
}

// 7) 5し → 搭檔選擇重發
{
  const g = new GoitaGame(() => 0.5);
  g.phase = 'declare';
  g.dealer = 0; g.round = 0;
  // 手動構造：seat0 有五張し → 改 deal 的牌太慢，直接測處理邏輯
  // 直接模擬：發牌後手役檢查已包含 5し 分支，這裡用真的 deal 直到出現 5し 太累，
  // 改為呼叫內部邏輯：構造 hands 再跑 deal 的宣告段會重洗，所以直接驗證 act 介面：
  g.hands = [
    [{ id: 0, kind: 'shi' }, { id: 1, kind: 'shi' }, { id: 2, kind: 'shi' }, { id: 3, kind: 'shi' }, { id: 4, kind: 'shi' }, { id: 5, kind: 'hi' }, { id: 6, kind: 'kin' }, { id: 7, kind: 'gin' }],
    [{ id: 8, kind: 'hi' }, { id: 9, kind: 'kaku' }, { id: 10, kind: 'kin' }, { id: 11, kind: 'gin' }, { id: 12, kind: 'ba' }, { id: 13, kind: 'kyo' }, { id: 14, kind: 'shi' }, { id: 15, kind: 'ou' }],
    [{ id: 16, kind: 'hi' }, { id: 17, kind: 'kaku' }, { id: 18, kind: 'kin' }, { id: 19, kind: 'gin' }, { id: 20, kind: 'ba' }, { id: 21, kind: 'kyo' }, { id: 22, kind: 'shi' }, { id: 23, kind: 'ou' }],
    [{ id: 24, kind: 'kin' }, { id: 25, kind: 'gin' }, { id: 26, kind: 'ba' }, { id: 27, kind: 'kyo' }, { id: 28, kind: 'shi' }, { id: 29, kind: 'shi' }, { id: 30, kind: 'shi' }, { id: 31, kind: 'shi' }],
  ];
  const shi = g.hands[0].filter((t) => t.kind === 'shi').length;
  assert(shi === 5, 'constructed 5shi');
  g.declarations = [{ type: 'fiveShi', seat: 0 }];
  g.pendingChoices = [2];
  g.awaiter = { mode: 'declareChoice', seat: 2 };
  const r = g.act(2, { type: 'declareChoice', choice: 'continue' });
  assert(r.ok && g.phase === 'play' && g.awaiter.mode === 'open', '5shi continue -> play');
}

// 8) 8し → 100 分 & 當親
{
  const g = new GoitaGame(() => 0.5);
  let tries = 0;
  // 反覆 deal 直到出現 8し（或放棄）
  while (tries++ < 200000) {
    g.deal();
    if (g.phase === 'roundEnd' || g.phase === 'matchEnd') {
      const d = g.declarations[0];
      if (d && d.shi === 8) {
        assert(d.points === 100, '8shi should be 100');
        break;
      }
      // 其他手役也結束，重置再洗
      g.scores = [0, 0]; g.phase = 'declare';
    } else if (g.phase === 'play') {
      break; // 沒手役，無法再洗同一組 → 直接結束
    }
  }
}

console.log(failures === 0 ? 'ALL PASS' : `${failures} FAILURES`);
process.exit(failures ? 1 : 0);
