'use strict';

// ─── 駒定義 ────────────────────────────────────────────────────────────────
// kind：受け判定用的種類（王・玉視為同種）；mon：顯示用的寶可夢。
const KINDS = {
  ou:   { points: 50, count: 2,  mons: ['mewtwo', 'mew'], isOu: true },
  hi:   { points: 40, count: 2,  mons: ['charizard'] },
  kaku: { points: 40, count: 2,  mons: ['dragonite'] },
  kin:  { points: 30, count: 4,  mons: ['raichu'] },
  gin:  { points: 30, count: 4,  mons: ['pikachu'] },
  ba:   { points: 20, count: 4,  mons: ['ponyta'] },
  kyo:  { points: 20, count: 4,  mons: ['rattata'] },
  shi:  { points: 10, count: 10, mons: ['pidgey'] },
};
const KIND_ORDER = ['ou', 'hi', 'kaku', 'kin', 'gin', 'ba', 'kyo', 'shi'];

const MON_META = {
  mewtwo:    { sprite: 150, ja: 'ミュウツー', zh: '超夢',   glyph: '王' },
  mew:       { sprite: 151, ja: 'ミュウ',     zh: '夢幻',   glyph: '玉' },
  charizard: { sprite: 6,   ja: 'リザードン', zh: '噴火龍', glyph: '飛' },
  dragonite: { sprite: 149, ja: 'カイリュー', zh: '快龍',   glyph: '角' },
  raichu:    { sprite: 26,  ja: 'ライチュウ', zh: '雷丘',   glyph: '金' },
  pikachu:   { sprite: 25,  ja: 'ピカチュウ', zh: '皮卡丘', glyph: '銀' },
  ponyta:    { sprite: 77,  ja: 'ポニータ',   zh: '小火馬', glyph: '馬' },
  rattata:   { sprite: 19,  ja: 'コラッタ',   zh: '小拉達', glyph: '香' },
  pidgey:    { sprite: 16,  ja: 'ポッポ',     zh: '波波',   glyph: 'し' },
};

const MATCH_TARGET = 150;
const NEXT = (s) => (s + 1) % 4;
const TERMINAL_EVENT_TYPES = new Set(['agari', 'handDeclare', 'tenShi', 'roundEnd', 'matchEnd']);

function buildDeck() {
  const deck = [];
  let id = 0;
  for (const k of KIND_ORDER) {
    const def = KINDS[k];
    for (let i = 0; i < def.count; i++) {
      deck.push({ id: id++, kind: k, mon: def.mons[i % def.mons.length] });
    }
  }
  return deck;
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const err = (msg) => ({ ok: false, error: msg });
const ok = (events) => ({ ok: true, events: events || [] });

// ─── 遊戲本體 ──────────────────────────────────────────────────────────────
// 座位 0~3 反時針進行；0 & 2 同隊（team 0），1 & 3 同隊（team 1）。
class GoitaGame {
  constructor(rng) {
    this.rng = rng || Math.random;
    this.scores = [0, 0];
    this.round = 0;
    this.dealer = Math.floor(this.rng() * 4);
    this.phase = 'declare';       // declare | play | roundEnd | matchEnd
    this.hands = [[], [], [], []];
    // field[seat] = 該玩家最新打出的一組：{ down:{tile,face}|null, up:tile|null }
    this.field = [null, null, null, null];
    this.plays = [[], [], [], []]; // 每座位的出牌歷史（受け/伏せ + 攻め 依序累積）
    this.faceUpOnField = [];      // 所有表向きの駒（王攻め判定用）
    this.faceDownOnField = [];    // 所有伏せ駒（記帳＋結算用，僅擁有者可見）
    this.attackFrom = null;       // 目前場上攻め的座位
    this.attackTile = null;
    this.responders = [];         // 尚未表態的座位（依序）
    this.awaiter = null;          // { mode:'open'|'respond'|'declareChoice', seat }
    this.declarations = [];       // 手役紀錄
    this.pendingChoices = [];     // 5し 待決定的搭檔座位
    this.lastResult = null;       // 回合結算資訊
    this.lastRoundEvents = null;
    this.winner = null;           // match 贏家 team
    this.log = [];
  }

  // ── 工具 ──────────────────────────────────────────────────────────────
  ouFaceUpCount() {
    return this.faceUpOnField.filter((t) => t.kind === 'ou').length;
  }
  ouInHand(seat) {
    return this.hands[seat].filter((t) => t.kind === 'ou').length;
  }
  findTile(seat, tileId) {
    return this.hands[seat].find((t) => t.id === tileId);
  }
  removeTile(seat, tileId) {
    const i = this.hands[seat].findIndex((t) => t.id === tileId);
    if (i < 0) return null;
    return this.hands[seat].splice(i, 1)[0];
  }
  teamOf(seat) { return seat % 2 === 0 ? 0 : 1; }

  // 受け合法：同種或王/玉可接，但王攻め、し・香攻め均不可受。
  canReceiveWith(tile, attackKind) {
    if (!attackKind) return false;
    if (attackKind === 'ou') return false;
    if (tile.kind === attackKind) return true;
    if (tile.kind === 'ou' && attackKind !== 'shi' && attackKind !== 'kyo') return true;
    return false;
  }
  legalReceiveTiles(seat) {
    if (!this.attackTile) return [];
    return this.hands[seat].filter((t) => this.canReceiveWith(t, this.attackTile.kind));
  }
  // 攻め合法：非王永遠可以；王需滿足三條件之一（場上有表向き王／自己持有兩枚王／為あがり駒）。
  canAttackWith(seat, tile, tilesLeftAfter) {
    if (tile.kind !== 'ou') return true;
    if (tilesLeftAfter === 0) return true;
    if (this.ouInHand(seat) === 2) return true;
    if (this.ouFaceUpCount() > 0) return true;
    return false;
  }
  legalAttackTiles(seat, afterRemovalCount = null) {
    const left = afterRemovalCount === null ? this.hands[seat].length : afterRemovalCount;
    return this.hands[seat].filter((t) => this.canAttackWith(seat, t, left - 1));
  }

  // ── 發牌 + 手役 ─────────────────────────────────────────────────────────
  deal({ redeal = false } = {}) {
    this.lastRoundEvents = null;
    this.phase = 'declare';
    this.field = [null, null, null, null];
    this.plays = [[], [], [], []];
    this.faceUpOnField = [];
    this.faceDownOnField = [];
    this.attackFrom = null;
    this.attackTile = null;
    this.responders = [];
    this.awaiter = null;
    this.pendingChoices = [];
    this.declarations = [];
    if (!redeal) this.round++;

    const deck = shuffle(buildDeck(), this.rng);
    this.hands = [[], [], [], []];
    for (let i = 0; i < 32; i++) this.hands[(this.dealer + i) % 4].push(deck[i]);
    // 手牌排序（高點在前）
    const rank = (t) => -KIND_ORDER.indexOf(t.kind);
    for (const h of this.hands) h.sort((a, b) => rank(a) - rank(b));

    const events = [{ type: 'dealt', dealer: this.dealer, round: this.round }];

    const shiCounts = this.hands.map((h) => h.filter((t) => t.kind === 'shi').length);
    // 10し：同隊兩人都 5し → 該隊直接獲得 150 分
    for (const team of [0, 1]) {
      const a = team, b = team + 2;
      if (shiCounts[a] >= 5 && shiCounts[b] >= 5) {
        this.scores[team] += 150;
        const ev = { type: 'tenShi', team, points: 150 };
        events.push(ev);
        return this.finishMatchIfNeeded(events, team, 'tenShi');
      }
    }
    // 6/7/8し：立即結算，該玩家下回合當親
    for (let s = 0; s < 4; s++) {
      const c = shiCounts[s];
      if (c >= 6) {
        const others = this.hands[s].filter((t) => t.kind !== 'shi');
        let pts;
        if (c === 8) pts = 100;
        else if (c === 7) pts = KINDS[others[0].kind].points * 2;
        else { // 6
          const [t1, t2] = others;
          pts = Math.max(KINDS[t1.kind].points, KINDS[t2.kind].points);
          if (t1.kind === t2.kind) pts *= 2;
        }
        this.scores[this.teamOf(s)] += pts;
        const ev = { type: 'handDeclare', seat: s, shi: c, points: pts, others: others.map((t) => ({ ...t })) };
        this.declarations.push(ev);
        events.push(ev);
        return this.finishMatchIfNeeded(events, s, 'handDeclare');
      }
    }
    // 5し：依序請搭檔決定 繼續/重發
    const fives = [];
    for (let s = 0; s < 4; s++) if (shiCounts[s] === 5) fives.push(s);
    if (fives.length) {
      for (const s of fives) {
        const ev = { type: 'fiveShi', seat: s };
        this.declarations.push(ev);
        events.push(ev);
        this.pendingChoices.push((s + 2) % 4);
      }
      this.awaiter = { mode: 'declareChoice', seat: this.pendingChoices[0] };
      return events;
    }

    this.phase = 'play';
    this.awaiter = { mode: 'open', seat: this.dealer };
    return events;
  }

  finishMatchIfNeeded(events, lastSeat, reason) {
    const [a, b] = this.scores;
    if (a >= MATCH_TARGET || b >= MATCH_TARGET) {
      this.phase = 'matchEnd';
      this.winner = a >= b ? 0 : 1;
      this.awaiter = null;
      events.push({ type: 'matchEnd', winner: this.winner, scores: [...this.scores], reason });
      this.captureTerminalEvents(events);
      return events;
    }
    // 回合直接結束（手役得分）
    this.phase = 'roundEnd';
    this.lastResult = { byHand: true, scores: [...this.scores] };
    this.nextDealer = lastSeat;
    this.awaiter = null;
    events.push({ type: 'roundEnd', byHand: true, scores: [...this.scores], nextDealer: lastSeat });
    this.captureTerminalEvents(events);
    return events;
  }

  captureTerminalEvents(events) {
    this.lastRoundEvents = events
      .filter((event) => TERMINAL_EVENT_TYPES.has(event.type))
      .map((event) => structuredClone(event));
  }

  // ── 主要動作入口 ─────────────────────────────────────────────────────────
  act(seat, action) {
    if (this.phase === 'matchEnd') return err('遊戲已結束');
    if (!this.awaiter || this.awaiter.seat !== seat) return err('還沒輪到你');

    if (this.awaiter.mode === 'declareChoice') {
      if (action.type !== 'declareChoice') return err('需要選擇繼續或重發');
      return this.handleDeclareChoice(seat, action.choice);
    }
    if (this.phase !== 'play') return err('現在不能出牌');

    if (this.awaiter.mode === 'open') {
      if (action.type !== 'open') return err('需要出攻め與伏せ駒');
      return this.handleOpen(seat, action.downId, action.upId, false);
    }
    if (this.awaiter.mode === 'continue') {
      if (action.type !== 'open') return err('需要繼續攻め');
      return this.handleOpen(seat, action.downId, action.upId, true);
    }
    if (this.awaiter.mode === 'respond') {
      if (action.type === 'pass') return this.handlePass(seat);
      if (action.type === 'respond') return this.handleRespond(seat, action.receiveId, action.upId);
      return err('需要 受け/なし');
    }
    return err('未知狀態');
  }

  handleDeclareChoice(seat, choice) {
    const idx = this.pendingChoices.indexOf(seat);
    if (idx < 0) return err('不需要你決定');
    this.pendingChoices.splice(idx, 1);
    const events = [{ type: 'declareChoice', seat, choice }];
    if (choice === 'redeal') {
      events.push({ type: 'redeal' });
      events.push(...this.deal({ redeal: true }));
      return ok(events);
    }
    if (this.pendingChoices.length) {
      this.awaiter = { mode: 'declareChoice', seat: this.pendingChoices[0] };
      return ok(events);
    }
    this.phase = 'play';
    this.awaiter = { mode: 'open', seat: this.dealer };
    events.push({ type: 'declarationsDone' });
    return ok(events);
  }

  // 親／續攻：必須出 downId（伏せ駒）+ upId（攻め）
  handleOpen(seat, downId, upId, isContinue) {
    if (downId == null) return err('需要伏せ駒');
    const up = this.findTile(seat, upId);
    if (!up) return err('沒有這張駒');
    if (downId === upId) return err('同一張駒');
    const down = this.findTile(seat, downId);
    if (!down) return err('沒有這張駒');
    const leftAfter = this.hands[seat].length - 2;
    if (leftAfter < 0) return err('手駒不足');
    if (!this.canAttackWith(seat, up, leftAfter)) return err('ミュウツー・ミュウ現在不能當攻め');

    const upTile = this.removeTile(seat, upId);
    const downTile = this.removeTile(seat, downId);
    this.field[seat] = { down: { tile: downTile, face: 'down' }, up: upTile };
    this.plays[seat].push({ down: { tile: downTile, face: 'down' }, up: upTile });
    this.faceUpOnField.push(upTile);
    this.faceDownOnField.push({ seat, tile: downTile });
    this.attackFrom = seat;
    this.attackTile = upTile;

    const events = [{
      type: 'open', seat, isContinue,
      down: { id: downTile.id, kind: downTile.kind, mon: downTile.mon },
      up: { ...upTile },
    }];
    return this.afterAttack(seat, upTile, events, downTile);
  }

  // 應對：受け（表向き）+ 攻め
  handleRespond(seat, receiveId, upId) {
    const rcv = this.findTile(seat, receiveId);
    if (!rcv) return err('沒有這張駒');
    if (!this.canReceiveWith(rcv, this.attackTile.kind)) return err('這張不能受け');

    const leftAfter = this.hands[seat].length - 1; // 先扣受け
    if (leftAfter === 0) {
      if (upId != null) return err('受け完已あがり');
      const rcvTile = this.removeTile(seat, receiveId);
      this.field[seat] = { down: { tile: rcvTile, face: 'up' }, up: null };
      this.plays[seat].push({ down: { tile: rcvTile, face: 'up' }, up: null });
      this.faceUpOnField.push(rcvTile);
      const events = [{ type: 'receivedOnly', seat, tile: { ...rcvTile }, attackFrom: this.attackFrom }];
      events.push(...this.onAgari(seat, rcvTile, null, events));
      return ok(events);
    }
    const up = this.findTile(seat, upId);
    if (!up || up.id === receiveId) return err('需要選攻め駒');
    if (!this.canAttackWith(seat, up, leftAfter - 1)) return err('ミュウツー・ミュウ現在不能當攻め');

    const rcvTile = this.removeTile(seat, receiveId);
    const upTile = this.removeTile(seat, upId);
    this.field[seat] = { down: { tile: rcvTile, face: 'up' }, up: upTile };
    this.plays[seat].push({ down: { tile: rcvTile, face: 'up' }, up: upTile });
    this.faceUpOnField.push(rcvTile, upTile);
    const prevAttacker = this.attackFrom;
    this.attackFrom = seat;
    this.attackTile = upTile;

    const events = [{
      type: 'respond', seat, attackFrom: prevAttacker,
      receive: { ...rcvTile }, up: { ...upTile },
    }];
    return this.afterAttack(seat, upTile, events, null);
  }

  handlePass(seat) {
    const i = this.responders.indexOf(seat);
    if (i < 0) return err('現在不需要你表態');
    this.responders.splice(i, 1);
    const events = [{ type: 'pass', seat }];
    return ok(this.advanceOrContinue(events));
  }

  // 攻め成立後：檢查あがり → 否則建立應答佇列（略過無法受け的人）
  afterAttack(seat, upTile, events, downTile) {
    if (this.hands[seat].length === 0) {
      events.push(...this.onAgari(seat, upTile, downTile, events));
      return ok(events);
    }
    this.responders = [NEXT(seat), NEXT(NEXT(seat)), NEXT(NEXT(NEXT(seat)))];
    return ok(this.advanceOrContinue(events));
  }

  // 推進應答佇列：王攻め以外の無合法受けは本人にパスさせる
  advanceOrContinue(events) {
    while (this.responders.length) {
      const s = this.responders[0];
      if (this.legalReceiveTiles(s).length === 0 && this.attackTile.kind === 'ou') {
        this.responders.shift();
        events.push({ type: 'pass', seat: s, auto: true });
        continue;
      }
      this.awaiter = { mode: 'respond', seat: s };
      return events;
    }
    // 全員無法受け → 攻め方續攻
    this.awaiter = { mode: 'continue', seat: this.attackFrom };
    events.push({ type: 'mustContinue', seat: this.attackFrom });
    return events;
  }

  // あがり結算
  onAgari(seat, lastTile, downTile, _events) {
    const team = this.teamOf(seat);
    let pts = KINDS[lastTile.kind].points;
    let doubled = false;
    // 7枚目伏せ・8枚目表 且同種 → 2倍
    if (downTile && downTile.kind === lastTile.kind) {
      pts *= 2;
      doubled = true;
    }
    this.scores[team] += pts;
    const events = [{
      type: 'agari', seat, team, tile: { ...lastTile },
      points: pts, doubled, scores: [...this.scores],
    }];
    this.lastResult = {
      byHand: false, seat, tile: { ...lastTile },
      down: downTile ? { ...downTile } : null,
      points: pts, doubled, scores: [...this.scores],
    };
    const [a, b] = this.scores;
    if (a >= MATCH_TARGET || b >= MATCH_TARGET) {
      this.phase = 'matchEnd';
      this.winner = a >= b ? 0 : 1;
      this.awaiter = null;
      events.push({ type: 'matchEnd', winner: this.winner, scores: [...this.scores] });
      this.captureTerminalEvents(events);
      return events;
    }
    this.phase = 'roundEnd';
    this.nextDealer = seat;
    this.awaiter = null;
    events.push({ type: 'roundEnd', scores: [...this.scores], nextDealer: seat });
    this.captureTerminalEvents(events);
    return events;
  }

  // 下一回合（贏家或手役者當親）
  startNextRound() {
    if (this.phase !== 'roundEnd') return err('不在回合結束狀態');
    this.dealer = this.nextDealer;
    return ok(this.deal());
  }

  // ── 個人視角狀態 ─────────────────────────────────────────────────────────
  viewFor(seat) {
    const hideTile = (t) => (t ? { hidden: true } : null);
    const showTile = (t) => (t ? { ...t } : null);
    const hand = Number.isInteger(seat) && seat >= 0 && seat < 4
      ? this.hands[seat].map((t) => ({ ...t }))
      : [];
    const lastResult = this.lastResult ? { ...this.lastResult } : null;
    if (lastResult && lastResult.down && lastResult.seat !== seat) lastResult.down = hideTile(lastResult.down);
    const showEntry = (f, s) => {
      if (!f) return null;
      const down = f.down
        ? (f.down.face === 'down' && s !== seat ? hideTile(f.down.tile) : showTile(f.down.tile))
        : null;
      return { down, up: showTile(f.up), downFace: f.down ? f.down.face : null };
    };
    const field = this.field.map((f, s) => showEntry(f, s));
    const plays = this.plays.map((arr, s) => arr.map((f) => showEntry(f, s)));
    const lastRoundEvents = this.phase === 'roundEnd' || this.phase === 'matchEnd'
      ? (this.lastRoundEvents || []).map((event) => {
        const copy = structuredClone(event);
        if (copy.type === 'open' && copy.down && copy.seat !== seat) copy.down = 'hidden';
        return copy;
      })
      : null;
    return {
      phase: this.phase,
      round: this.round,
      scores: [...this.scores],
      target: MATCH_TARGET,
      dealer: this.dealer,
      yourSeat: seat,
      hand,
      handCounts: this.hands.map((h) => h.length),
      field,
      plays,
      faceUpCount: this.faceUpOnField.length,
      attackFrom: this.attackFrom,
      attackTile: this.attackTile ? { ...this.attackTile } : null,
      responders: [...this.responders],
      awaiter: this.awaiter ? { ...this.awaiter } : null,
      declarations: this.declarations,
      lastResult,
      lastRoundEvents,
      winner: this.winner,
      ouFaceUp: this.ouFaceUpCount(),
      // 行動提示（僅自己需要行動時有意義）
      legal: seat >= 0 && this.awaiter && this.awaiter.seat === seat ? this.legalOptions(seat) : null,
    };
  }

  spectatorView() {
    return this.viewFor(-1);
  }

  legalOptions(seat) {
    const mode = this.awaiter.mode;
    if (mode === 'respond') {
      const recvs = this.legalReceiveTiles(seat).map((t) => t.id);
      // 對每個受け候選，給出之後合法的攻め候選
      const attacksByReceive = {};
      for (const t of this.hands[seat]) {
        if (!this.canReceiveWith(t, this.attackTile.kind)) continue;
        const rest = this.hands[seat].filter((x) => x.id !== t.id);
        const ouFace = this.ouFaceUpCount() + (t.kind === 'ou' ? 1 : 0);
        const restOu = rest.filter((x) => x.kind === 'ou').length;
        attacksByReceive[t.id] = rest
          .filter((x) => x.kind !== 'ou' || rest.length === 1 || restOu === 2 || ouFace > 0)
          .map((x) => x.id);
      }
      return { mode, receives: recvs, attacksByReceive, canPass: true };
    }
    if (mode === 'open' || mode === 'continue') {
      const len = this.hands[seat].length;
      const attacks = len >= 2
        ? this.hands[seat].filter((t) => this.canAttackWith(seat, t, len - 2)).map((t) => t.id)
        : [];
      return { mode, attacks, attacksNeedDown: [], canDown: true, needDown: true };
    }
    if (mode === 'declareChoice') {
      return { mode, choices: ['continue', 'redeal'] };
    }
    return null;
  }
}

module.exports = { GoitaGame, KINDS, KIND_ORDER, MON_META, MATCH_TARGET, buildDeck, NEXT };
