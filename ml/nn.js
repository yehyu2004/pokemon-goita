'use strict';
// Small dense MLP (pure JS, no dependencies) and the dense state-action encoding for DQN.
const fs = require('node:fs');
const { observe, enumerateActions, NK, TOTAL } = require('./common');

const D_IN = NK * 4 + 3 + 1 + 4 + NK * 4 + 4 + 3;

function oneHot(x, off, k, n) { if (k >= 0 && k < n) x[off + k] = 1; return off + n; }

function encode(obs, a) {
  const x = new Float64Array(D_IN);
  let o = 0;
  for (let k = 0; k < NK; k++) x[o++] = a.cntAfter[k] / 4;
  for (let k = 0; k < NK; k++) x[o++] = obs.unseen[k] / TOTAL[k];
  for (let k = 0; k < NK; k++) x[o++] = obs.myCnt[k] / 4;
  for (let k = 0; k < NK; k++) x[o++] = Math.max(0, TOTAL[k] - obs.unseen[k] - obs.myCnt[k]) / TOTAL[k];
  for (let r = 1; r < 4; r++) x[o++] = obs.lens[r] / 8;
  x[o++] = a.lenAfter / 8;
  o = oneHot(x, o, a.T, 4);
  o = oneHot(x, o, a.up, NK);
  o = oneHot(x, o, a.down, NK);
  o = oneHot(x, o, a.recv, NK);
  o = oneHot(x, o, obs.attackKind, NK);
  o = oneHot(x, o, obs.mode === 'respond' ? obs.attackerRel : -1, 4);
  x[o++] = obs.mode === 'continue' ? 1 : 0;
  x[o++] = a.ouFaceUpAfter / 2;
  x[o++] = a.agariPts / 100;
  if (o !== D_IN) throw new Error(`encode size ${o} != ${D_IN}`);
  return x;
}

function gauss(rng) {
  const u = Math.max(rng(), 1e-12), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

class MLP {
  constructor(sizes, rng) {
    this.sizes = sizes;
    this.W = []; this.b = [];
    for (let l = 0; l < sizes.length - 1; l++) {
      const n = sizes[l], m = sizes[l + 1];
      const w = new Float64Array(n * m);
      if (rng) { const s = Math.sqrt(2 / n); for (let i = 0; i < w.length; i++) w[i] = gauss(rng) * s; }
      this.W.push(w); this.b.push(new Float64Array(m));
    }
  }
  forward(x, acts) {
    const L = this.W.length;
    let hcur = x;
    if (acts) acts[0] = x;
    for (let l = 0; l < L; l++) {
      const n = this.sizes[l], m = this.sizes[l + 1], W = this.W[l], b = this.b[l];
      const out = new Float64Array(m);
      for (let j = 0; j < m; j++) {
        let s = b[j];
        const off = j * n;
        for (let i = 0; i < n; i++) s += W[off + i] * hcur[i];
        out[j] = l < L - 1 ? (s > 0 ? s : 0) : s;
      }
      hcur = out;
      if (acts) acts[l + 1] = out;
    }
    return hcur[0];
  }
  // Accumulates d(out)/d(params) * dOut into gW/gb using activations from forward().
  backward(acts, dOut, gW, gb) {
    let delta = new Float64Array([dOut]);
    for (let l = this.W.length - 1; l >= 0; l--) {
      const n = this.sizes[l], m = this.sizes[l + 1], W = this.W[l], hin = acts[l];
      const gw = gW[l], gbl = gb[l];
      const dIn = l > 0 ? new Float64Array(n) : null;
      for (let j = 0; j < m; j++) {
        const d = delta[j];
        if (d === 0) continue;
        gbl[j] += d;
        const off = j * n;
        for (let i = 0; i < n; i++) {
          gw[off + i] += d * hin[i];
          if (dIn) dIn[i] += d * W[off + i];
        }
      }
      if (dIn) { for (let i = 0; i < n; i++) if (hin[i] <= 0) dIn[i] = 0; delta = dIn; }
    }
  }
  zeroGrads() { return [this.W.map((w) => new Float64Array(w.length)), this.b.map((b) => new Float64Array(b.length))]; }
  copyFrom(o) { o.W.forEach((w, l) => this.W[l].set(w)); o.b.forEach((b, l) => this.b[l].set(b)); }
  clone() { const c = new MLP(this.sizes, null); c.copyFrom(this); return c; }
  save(path, meta = {}) {
    fs.writeFileSync(path, JSON.stringify({ sizes: this.sizes, meta, W: this.W.map((w) => Array.from(w)), b: this.b.map((b) => Array.from(b)) }));
  }
  static load(path) {
    const d = JSON.parse(fs.readFileSync(path, 'utf8'));
    const net = new MLP(d.sizes, null);
    d.W.forEach((w, l) => net.W[l].set(w));
    d.b.forEach((b, l) => net.b[l].set(b));
    net.meta = d.meta;
    return net;
  }
}

class Adam {
  constructor(net, lr) {
    this.net = net; this.lr = lr; this.t = 0;
    this.m = [...net.W, ...net.b].map((a) => new Float64Array(a.length));
    this.v = [...net.W, ...net.b].map((a) => new Float64Array(a.length));
  }
  step(gW, gb, scale) {
    this.t++;
    const b1 = 0.9, b2 = 0.999, eps = 1e-8;
    const bc1 = 1 - b1 ** this.t, bc2 = 1 - b2 ** this.t;
    const params = [...this.net.W, ...this.net.b], grads = [...gW, ...gb];
    for (let p = 0; p < params.length; p++) {
      const P = params[p], G = grads[p], M = this.m[p], V = this.v[p];
      for (let i = 0; i < P.length; i++) {
        const g = G[i] * scale;
        M[i] = b1 * M[i] + (1 - b1) * g;
        V[i] = b2 * V[i] + (1 - b2) * g * g;
        P[i] -= this.lr * (M[i] / bc1) / (Math.sqrt(V[i] / bc2) + eps);
        G[i] = 0;
      }
    }
  }
}

function argmaxQ(net, xs) {
  let best = 0, bestV = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    const v = net.forward(xs[i]);
    if (v > bestV) { bestV = v; best = i; }
  }
  return { index: best, value: bestV };
}

function dqnAgent(net, name = 'dqn') {
  return {
    name,
    act(game, seat) {
      const obs = observe(game, seat);
      const cands = enumerateActions(game, seat, obs);
      return cands[argmaxQ(net, cands.map((c) => encode(obs, c))).index].action;
    },
  };
}

module.exports = { D_IN, encode, MLP, Adam, argmaxQ, dqnAgent };
