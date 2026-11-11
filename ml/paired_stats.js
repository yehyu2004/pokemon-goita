const { pairMargins } = require('./eval');
const N = 10000, base = 2000000000;
const seeds = Array.from({ length: N }, (_, i) => base + i);
const pairs = pairMargins('linear:ml/runs/sarsa.json', 'rule', seeds);
const sd = (xs) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return [m, Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1))]; };
const singles = pairs.flat();
const avgs = pairs.map(([a, b]) => (a + b) / 2);
const [ms, ss] = sd(singles), [ma, sa] = sd(avgs);
console.log(JSON.stringify({ N, singleMean: ms, singleSD: ss, unpairedSE_2N: ss / Math.sqrt(2 * N), pairAvgSD: sa, pairedSE: sa / Math.sqrt(N), varianceRatio: (sa * sa) / (ss * ss / 2) }));
