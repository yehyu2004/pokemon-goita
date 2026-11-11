'use strict';
// Shared pieces for the RL experiments: seeded RNG, information-set observation,
// legal action enumeration, sparse linear action-value function.
const fs = require('node:fs');
const { KINDS, KIND_ORDER } = require('../server/game');

const NK = KIND_ORDER.length;
const KIDX = Object.fromEntries(KIND_ORDER.map((k, i) => [k, i]));
const PTS = KIND_ORDER.map((k) => KINDS[k].points);
const TOTAL = KIND_ORDER.map((k) => KINDS[k].count);
const OU = KIDX.ou;
const T_ATTACK = 0, T_RESPOND = 1, T_RECV_AGARI = 2, T_PASS = 3;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Only the acting seat's information set: own hand, own face-down tiles,
// face-up tiles, hand sizes, current attack. Never reads other hands.
function observe(game, seat) {
  const myCnt = new Array(NK).fill(0);
  for (const t of game.hands[seat]) myCnt[KIDX[t.kind]]++;
  const unseen = TOTAL.slice();
  for (let k = 0; k < NK; k++) unseen[k] -= myCnt[k];
  let ouFaceUp = 0;
  for (const t of game.faceUpOnField) {
    unseen[KIDX[t.kind]]--;
    if (t.kind === 'ou') ouFaceUp++;
  }
  for (const e of game.faceDownOnField) if (e.seat === seat) unseen[KIDX[e.tile.kind]]--;
  const lens = [0, 1, 2, 3].map((r) => game.hands[(seat + r) % 4].length);
  const attackerRel = game.attackFrom == null ? 0 : ((game.attackFrom - seat + 4) % 4);
  return {
    seat,
    mode: game.awaiter.mode,
    hand: game.hands[seat],
    myCnt,
    unseen,
    ouFaceUp,
    lens,
    attackerRel,
    attackKind: game.attackTile ? KIDX[game.attackTile.kind] : -1,
  };
}

// All legal actions, deduplicated by tile kind (tile identity never matters for rules or score).
function enumerateActions(game, seat, obs) {
  const legal = game.legalOptions(seat);
  const hand = game.hands[seat];
  const len = hand.length;
  const out = [];
  if (obs.mode === 'open' || obs.mode === 'continue') {
    const seen = new Set();
    for (const upId of legal.attacks) {
      const up = hand.find((t) => t.id === upId);
      for (const down of hand) {
        if (down.id === up.id) continue;
        const u = KIDX[up.kind], d = KIDX[down.kind];
        const key = u * NK + d;
        if (seen.has(key)) continue;
        seen.add(key);
        const cntAfter = obs.myCnt.slice();
        cntAfter[u]--; cntAfter[d]--;
        const lenAfter = len - 2;
        out.push({
          action: { type: 'open', downId: down.id, upId: up.id },
          T: T_ATTACK, up: u, down: d, recv: -1, cntAfter, lenAfter,
          ouFaceUpAfter: obs.ouFaceUp + (u === OU ? 1 : 0),
          agariPts: lenAfter === 0 ? PTS[u] * (u === d ? 2 : 1) : 0,
        });
      }
    }
  } else if (obs.mode === 'respond') {
    out.push({
      action: { type: 'pass' }, T: T_PASS, up: -1, down: -1, recv: -1,
      cntAfter: obs.myCnt, lenAfter: len, ouFaceUpAfter: obs.ouFaceUp, agariPts: 0,
    });
    const seen = new Set();
    for (const rid of legal.receives) {
      const rt = hand.find((t) => t.id === rid);
      const r = KIDX[rt.kind];
      if (len === 1) {
        if (seen.has(-1 - r)) continue;
        seen.add(-1 - r);
        const cntAfter = obs.myCnt.slice();
        cntAfter[r]--;
        out.push({
          action: { type: 'respond', receiveId: rid, upId: null },
          T: T_RECV_AGARI, up: -1, down: -1, recv: r, cntAfter, lenAfter: 0,
          ouFaceUpAfter: obs.ouFaceUp + (r === OU ? 1 : 0), agariPts: PTS[r],
        });
        continue;
      }
      for (const uid of legal.attacksByReceive[rid] || []) {
        const ut = hand.find((t) => t.id === uid);
        const u = KIDX[ut.kind];
        const key = r * NK + u;
        if (seen.has(key)) continue;
        seen.add(key);
        const cntAfter = obs.myCnt.slice();
        cntAfter[r]--; cntAfter[u]--;
        const lenAfter = len - 2;
        out.push({
          action: { type: 'respond', receiveId: rid, upId: uid },
          T: T_RESPOND, up: u, down: -1, recv: r, cntAfter, lenAfter,
          ouFaceUpAfter: obs.ouFaceUp + (r === OU ? 1 : 0) + (u === OU ? 1 : 0),
          agariPts: lenAfter === 0 ? PTS[u] : 0,
        });
      }
    }
  }
  return out;
}

// ── Sparse binary features φ(s, a), hashed into 2^HASH_BITS slots ─────────
const HASH_BITS = 20;
const HASH_MASK = (1 << HASH_BITS) - 1;
function h(...vals) {
  let x = 0x811C9DC5;
  for (const v of vals) {
    x ^= (v + 7) & 0xFFFF;
    x = Math.imul(x, 0x01000193);
  }
  x ^= x >>> 16; x = Math.imul(x, 0x85EBCA6B);
  x ^= x >>> 13; x = Math.imul(x, 0xC2B2AE35);
  x ^= x >>> 16;
  return (x >>> 0) & HASH_MASK;
}
const c3 = (v) => Math.min(v, 3);
const c4 = (v) => Math.min(v, 4);

// Feature-group ablation for experiments: GOITA_ABLATE=memory,counts,hand
const ABLATE = new Set((process.env.GOITA_ABLATE || '').split(',').filter(Boolean));
const ZERO_UNSEEN = new Array(NK).fill(0);
function ablate(obs) {
  if (!ABLATE.size) return obs;
  const o = { ...obs };
  if (ABLATE.has('memory')) o.unseen = ZERO_UNSEEN;
  if (ABLATE.has('counts')) o.lens = [obs.lens[0], 0, 0, 0];
  return o;
}
const NO_HAND = ABLATE.has('hand');

function features(obs, a) {
  obs = ablate(obs);
  const f = [];
  const T = a.T;
  const partnerLen = obs.lens[2];
  const minOppLen = Math.min(obs.lens[1], obs.lens[3]);
  const unseenOu = obs.unseen[OU];
  const ouUp = a.ouFaceUpAfter > 0 ? 1 : 0;
  f.push(h(0));
  f.push(h(1, T));
  f.push(h(2, T, a.lenAfter));
  f.push(h(3, T, partnerLen));
  f.push(h(4, T, minOppLen));
  // afterstate hand composition
  if (!NO_HAND) {
    for (let k = 0; k < NK; k++) {
      f.push(h(10, k, c4(a.cntAfter[k])));
      f.push(h(11, k, c3(a.cntAfter[k]), c4(obs.unseen[k])));
    }
    f.push(h(12, a.cntAfter[OU], ouUp));
  }
  if (a.up >= 0) {
    const u = a.up;
    f.push(h(20, T, u));
    f.push(h(21, u, c4(obs.unseen[u]), unseenOu));
    if (!NO_HAND) f.push(h(22, u, c3(a.cntAfter[u])));
    f.push(h(23, u, a.lenAfter));
    f.push(h(24, u, minOppLen));
    if (!NO_HAND) f.push(h(25, u, c3(a.cntAfter[u]), c4(obs.unseen[u]), ouUp));
  }
  if (T === T_ATTACK) {
    const d = a.down;
    f.push(h(30, obs.mode === 'continue' ? 1 : 0, a.up));
    f.push(h(31, d));
    if (!NO_HAND) f.push(h(32, d, c3(a.cntAfter[d])));
    f.push(h(33, d, a.lenAfter));
    f.push(h(34, d, a.up));
  }
  if (a.recv >= 0) {
    const r = a.recv;
    f.push(h(40, r, r === obs.attackKind ? 1 : 0, obs.attackerRel));
    f.push(h(41, r, a.lenAfter));
    f.push(h(42, r, obs.attackKind));
  }
  if (T === T_PASS) {
    f.push(h(50, obs.attackerRel, obs.attackKind));
    f.push(h(51, obs.attackerRel, obs.lens[0]));
    f.push(h(52, obs.attackerRel, obs.lens[obs.attackerRel]));
    f.push(h(53, obs.attackerRel, obs.attackKind, c3(obs.myCnt[obs.attackKind])));
  } else if (obs.mode === 'respond') {
    f.push(h(54, obs.attackerRel, obs.attackKind, T));
  }
  if (a.lenAfter === 0) f.push(h(60, a.agariPts));
  return f;
}

class LinearQ {
  constructor(weights) {
    this.w = weights || new Float64Array(1 << HASH_BITS);
  }
  value(f) {
    let s = 0;
    for (const i of f) s += this.w[i];
    return s;
  }
  update(f, target, alpha) {
    const delta = target - this.value(f);
    const step = (alpha / f.length) * delta;
    for (const i of f) this.w[i] += step;
    return delta;
  }
  save(path, meta = {}) {
    const nz = {};
    for (let i = 0; i < this.w.length; i++) if (this.w[i] !== 0) nz[i] = this.w[i];
    fs.writeFileSync(path, JSON.stringify({ hashBits: HASH_BITS, meta, weights: nz }));
  }
  static load(path) {
    const data = JSON.parse(fs.readFileSync(path, 'utf8'));
    if (data.hashBits !== HASH_BITS) throw new Error('hash size mismatch');
    const w = new Float64Array(1 << HASH_BITS);
    for (const [i, v] of Object.entries(data.weights)) w[Number(i)] = v;
    const q = new LinearQ(w);
    q.meta = data.meta;
    return q;
  }
}

module.exports = {
  mulberry32, observe, enumerateActions, features, LinearQ, NK, TOTAL, OU,
  KIDX, PTS, T_ATTACK, T_RESPOND, T_RECV_AGARI, T_PASS,
};
