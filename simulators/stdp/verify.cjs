'use strict';
const assert = require('node:assert/strict');
const M = require('./model.js');
let checks = 0;
function yes(value, message) { assert.ok(value, message); checks++; }
function close(actual, expected, relative = 2e-12, absolute = 1e-14) {
  yes(Number.isFinite(actual) && Math.abs(actual - expected) <= absolute + relative * Math.abs(expected), `${actual} != ${expected}`);
}
function throws(fn) { assert.throws(fn); checks++; }
// Independent reference for exp(-z): a positive-term Taylor series for exp(z),
// then reciprocal. No use of Math.exp or the implementation under test.
function expNegative(z) {
  let sum = 1, term = 1;
  for (let k = 1; k < 1000; k++) {
    term *= z / k; sum += term;
    if (k > z && term <= Number.EPSILON * sum / 2) return 1 / sum;
  }
  throw new Error('Independent exponential reference did not converge.');
}
const inverseE = 0.367879441171442321595523770161460867;
const positive = M.evaluate(), negative = M.evaluate({deltaT: -20}), zero = M.evaluate({deltaT: 0});
close(positive.update, inverseE); close(negative.update, -inverseE);
close(positive.total, 10 * inverseE); close(negative.total, -10 * inverseE);
yes(positive.branch === 'potentiation' && negative.branch === 'depression' && zero.branch === 'zero', 'The sign convention is post minus pre.');
yes(zero.update === 0 && zero.total === 0, 'Zero lag has the explicit zero-update convention.');
yes(!Object.is(M.evaluate({deltaT: -0}).deltaT, -0), 'Signed zero is canonicalized.');
yes(/convention/.test(M.zeroConvention) && /not a universal/.test(M.zeroConvention), 'The zero rule is disclosed as a convention.');

for (const tau of [1, 5, 20, 100]) for (const lag of [0.001, 0.5, 20, 100]) {
  const expected = expNegative(lag / tau), p = {tauPlus: tau, tauMinus: tau, Aplus: 0.7, Aminus: 1.3};
  close(M.pairUpdate(lag, p), 0.7 * expected, 2e-12, 0);
  close(M.pairUpdate(-lag, p), -1.3 * expected, 2e-12, 0);
}
for (const lag of [0.001, 1, 20, 100]) {
  const base = M.pairUpdate(lag), otherBranch = M.pairUpdate(lag, {Aminus: 2.5, tauMinus: 77});
  close(base, otherBranch);
  close(M.pairUpdate(-lag), M.pairUpdate(-lag, {Aplus: 2.5, tauPlus: 77}));
  close(M.pairUpdate(lag, {Aplus: 2}), 2 * base);
  close(M.pairUpdate(-lag, {Aminus: 2}), -2 * base);
  yes(M.pairUpdate(lag, {tauPlus: 40}) > base, 'A larger positive-branch time constant broadens the window.');
  yes(M.pairUpdate(-lag, {tauMinus: 40}) < M.pairUpdate(-lag), 'A larger negative-branch time constant increases depression magnitude at a fixed nonzero lag.');
}
// If time and its time constant are scaled together, their ratio is unchanged.
close(M.pairUpdate(10, {tauPlus: 5}), M.pairUpdate(100, {tauPlus: 50}));
close(M.pairUpdate(-10, {tauMinus: 5}), M.pairUpdate(-100, {tauMinus: 50}));

for (const p of [{}, {Aplus: 0.05, Aminus: 3, tauPlus: 1, tauMinus: 100}, {Aplus: 3, Aminus: 0.05, tauPlus: 100, tauMinus: 1}, {deltaT: 0.123}, {deltaT: -0.123}, {deltaT: 0}]) {
  const curve = M.curve(p), params = M.validateParams(p);
  yes(curve.negative.length >= 200 && curve.positive.length >= 200, 'Both branches include the full fixed timing range.');
  close(curve.negative[0].deltaT, -100); close(curve.positive.at(-1).deltaT, 100);
  for (const [points, sign, name] of [[curve.negative, -1, 'depression'], [curve.positive, 1, 'potentiation']]) {
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      yes(point.deltaT * sign > 0 && point.update * sign > 0 && point.branch === name, 'Branches contain actual nonzero samples only, with consistent signs.');
      close(point.update, M.pairUpdate(point.deltaT, params));
      if (i) yes(point.deltaT > points[i - 1].deltaT && point.update <= points[i - 1].update, 'Each sorted branch is monotone in signed time lag.');
    }
  }
  yes(curve.zero.deltaT === 0 && curve.zero.update === 0 && curve.zero.branch === 'zero', 'The actual zero point remains separate from branch limits.');
  close(curve.limits.positive.update, params.Aplus); close(curve.limits.negative.update, -params.Aminus);
  yes(curve.limits.positive.kind === 'one-sided limit' && curve.limits.negative.kind === 'one-sided limit', 'Limit endpoints cannot be mistaken for actual zero-lag updates.');
  close(curve.selected.deltaT, params.deltaT); close(curve.selected.update, M.pairUpdate(params.deltaT, params));
  if (params.deltaT !== 0) yes([...curve.negative, ...curve.positive].some(point => point.deltaT === params.deltaT), 'The selected nongrid lag appears on its correct branch.');
  yes(![...curve.negative, ...curve.positive].some(point => point.deltaT === 0), 'A renderer can draw separate branches without connecting through the zero convention.');
}
// The one-sided limits differ from the actual zero point, including extremely
// short lags; zero is not a smooth interpolation between adjacent samples.
close(M.pairUpdate(1e-9, {Aplus: 2}), 2, 1e-9, 0);
close(M.pairUpdate(-1e-9, {Aminus: 3}), -3, 1e-9, 0);
yes(M.pairUpdate(0, {Aplus: 2, Aminus: 3}) === 0, 'Finite branch amplitudes do not override the zero convention.');

for (const deltaT of [-100, -20, -0.1, 0, 0.1, 20, 100]) for (const repeats of [1, 7, 100]) {
  const trace = M.run({deltaT, repeats}), pair = M.pairUpdate(deltaT);
  yes(trace.points.length === repeats + 1, 'There is one initial point plus one point for each independent pair, without extra cross-pairs.');
  yes(trace.points[0].count === 0 && trace.points[0].contribution === 0 && trace.points[0].total === 0, 'The initial state is a zero sum, not an extra event.');
  for (let i = 1; i <= repeats; i++) {
    const point = trace.points[i];
    yes(point.count === i && point.pair === i, 'Pair indexing counts independent repetitions.');
    close(point.contribution, pair); close(point.cumulative, i * pair); close(point.total, point.cumulative);
    close(point.total - trace.points[i - 1].total, pair);
  }
  close(trace.total, repeats * pair); close(trace.points.at(-1).total, trace.total);
}
// The +/-20-ms exercise adds TWO isolated-pair experiments; it does not define
// any pairing rule for one alternating pre/post event train.
const plus20 = M.run({deltaT: 20, repeats: 10}), minus20 = M.run({deltaT: -20, repeats: 10});
close(plus20.total + minus20.total, 0);
const asymmetricNegative = M.run({deltaT: -20, repeats: 10, Aminus: 1.5, tauMinus: 35});
close(asymmetricNegative.pairUpdate, -0.8470771830116389);
yes(plus20.total + asymmetricNegative.total < 0, 'Equal repetition counts need not cancel asymmetric timing windows.');
const unboundedSum = M.run({deltaT: 0.001, Aplus: 3, tauPlus: 100, repeats: 100});
yes(unboundedSum.total > 299 && unboundedSum.total > 90 * unboundedSum.pairUpdate, 'The additive sum is not clipped or normalized to a weight or single-pair scale.');
yes(/independently/.test(unboundedSum.additivityNote) && /not all-pairs/.test(unboundedSum.additivityNote), 'The interpretation excludes spike-train pairing ambiguity.');

const input = Object.freeze({...M.defaults}), before = JSON.stringify(input);
M.evaluate(input); M.pairUpdate(-20, input); M.curve(input); const trace = M.run(input);
yes(JSON.stringify(input) === before, 'Model operations do not mutate input parameters.');
const saved = {...trace.points[1]}; trace.points[0].total = 1000;
yes(JSON.stringify(trace.points[1]) === JSON.stringify(saved), 'History records are independent snapshots.');
trace.params.Aplus = 2;
close(M.defaults.Aplus, 1); close(M.run().pairUpdate, inverseE);
yes(M.repeat === M.run && M.timingCurve === M.curve, 'Documented aliases share the same deterministic functions.');

for (const [key, b] of Object.entries(M.bounds)) for (const limit of ['min', 'max']) close(M.validateParams({[key]: b[limit]})[key], b[limit]);
for (const patch of [{deltaT: -101}, {deltaT: 101}, {deltaT: NaN}, {deltaT: Infinity}, {deltaT: '20'}, {Aplus: 0}, {Aminus: -1}, {Aplus: 3.1}, {tauPlus: 0}, {tauMinus: 101}, {repeats: 0}, {repeats: 101}, {repeats: 1.5}, {tPre: 40}]) throws(() => M.run(patch));
for (const value of [null, [], 0, 'bad']) {
  throws(() => M.validateParams(value)); throws(() => M.pairUpdate(20, value));
}
for (const dt of [undefined, null, '20', NaN, Infinity, -101, 101]) throws(() => M.pairUpdate(dt));
console.log(JSON.stringify({checks, passed: true, rule: 'independent identical pair additivity', positive20: positive.update, negative20: negative.update, zero: zero.update}));
