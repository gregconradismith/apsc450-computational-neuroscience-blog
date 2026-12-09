'use strict';
const assert = require('node:assert/strict'), M = require('./model.js'), C = M.constants;
let checks = 0;
function yes(value, message) { assert.ok(value, message); checks++; }
function close(actual, expected, relative = 1e-11, absolute = 1e-12) { yes(Number.isFinite(actual) && Math.abs(actual - expected) <= absolute + relative * Math.abs(expected), `${actual} != ${expected}`); }
function throws(fn) { assert.throws(fn); checks++; }
function equal(a, b) { assert.deepEqual(a, b); checks++; }
const factorial = n => { let p = 1; for (let k = 2; k <= n; k++) p *= k; return p; };

close(C.trackLength / C.bins, 10); close(C.binCenters[0], 5); close(C.binCenters[11], 115);
for (let cell = 0; cell < 8; cell++) {
  close(M.rateAt(cell, C.cellCenters[cell]), 15);
  close(M.rateAt(cell, C.cellCenters[cell] - 12), 0.5 + 14.5 * Math.exp(-0.5));
  close(M.rateAt(cell, C.cellCenters[cell] + 20, 2), 15);
}
yes(M.rateAt(0, 5, 3) < M.rateAt(0, 5), 'A positive test-field shift translates peaks right without wrapping at the track edge.');

const a = M.createRNG(0, 'train'), b = M.createRNG(0, 'train'), different = M.createRNG(1, 'train'), other = M.createRNG(0, 'test');
let differsSeed = false, differsStream = false, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
for (let i = 0; i < 20000; i++) {
  const x = a(), y = other(); close(x, b(), 0, 0);
  yes(x > 0 && x < 1 && y > 0 && y < 1, 'RNG samples are on an open grid without zero/one endpoints.');
  if (x !== different()) differsSeed = true; if (x !== y) differsStream = true;
  sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
}
yes(differsSeed && differsStream && M.streamSeed(0, 'train') !== M.streamSeed(0, 'test'), 'Seed and recording streams are structurally separated.');
const covariance = sxy / 20000 - sx / 20000 * sy / 20000;
const correlation = covariance / Math.sqrt((sxx / 20000 - (sx / 20000) ** 2) * (syy / 20000 - (sy / 20000) ** 2));
yes(Math.abs(correlation) < 0.04, 'Separated pseudorandom streams show no large sample correlation in this reproducible diagnostic.');

// Inverse-CDF sampling boundaries against the Poisson analytic mass function.
for (const mu of [0.1, 1, 5, 15]) {
  let cdf = 0;
  for (let k = 0; k <= 8; k++) {
    const probability = Math.exp(-mu) * mu ** k / factorial(k), previous = cdf; cdf += probability;
    const middle = previous + probability / 2;
    yes(M.poissonFromUniform(mu, middle) === k, 'Poisson quantiles match analytic probability intervals.');
    if (cdf < 0.999999 && cdf > 1e-8) yes(M.poissonFromUniform(mu, Math.min(0.9999999, cdf + 1e-10)) >= k + 1, 'CDF boundary crossings increase the integer sample.');
  }
  yes(Number.isInteger(M.poissonFromUniform(mu, (4294967295 + 0.5) / 4294967296)), 'Largest supported RNG-grid variate produces an ordinary sample without clipping.');
}
let calls = 0; close(M.poisson(0, () => { calls++; return 0.5; }), 0); yes(calls === 1, 'Zero mean still consumes one uniform so data streams remain aligned.');
// Reproducible distribution checks use six-standard-error tolerances, not
// exact sample frequencies. Factorial moments test dispersion as well as mean.
for (const mu of [0.1, 1, 5, 15]) {
  const rng = M.createRNG(72641 + mu * 10, 'verification'), n = 100000;
  let sum = 0, sumFactorial = 0, zeros = 0; const frequencies = Array(6).fill(0);
  for (let i = 0; i < n; i++) { const x = M.poisson(mu, rng); sum += x; sumFactorial += x * (x - 1); if (x === 0) zeros++; if (x < 6) frequencies[x]++; }
  yes(Math.abs(sum / n - mu) < 6 * Math.sqrt(mu / n), 'Poisson sample mean agrees with its analytic mean.');
  yes(Math.abs(sumFactorial / n - mu * mu) < 6 * Math.sqrt((4 * mu ** 3 + 2 * mu ** 2) / n), 'Poisson factorial moment agrees, ruling out fixed-count or gross underdispersion substitutes.');
  const p0 = Math.exp(-mu); yes(Math.abs(zeros / n - p0) < 6 * Math.sqrt(p0 * (1 - p0) / n) + 2 / n, 'Zero-count probability is consistent with exp(-mu).');
  if (mu === 1) for (let k = 0; k < 6; k++) { const pk = Math.exp(-1) / factorial(k); yes(Math.abs(frequencies[k] / n - pk) < 6 * Math.sqrt(pk * (1 - pk) / n), 'Multiple Poisson masses match, not just the first moments.'); }
}

const ordinary = M.run(), shifted = M.run({shiftBins: 2}), occupancyPrior = M.run({prior: 'occupancy'}), moreTrain = M.run({trainLaps: 20});
equal(ordinary.training, shifted.training); equal(ordinary.decoder, shifted.decoder);
equal(ordinary.training, occupancyPrior.training); equal(ordinary.test, occupancyPrior.test);
equal(ordinary.test, moreTrain.test);
equal(moreTrain.training.rows.slice(0, ordinary.training.rows.length), ordinary.training.rows);
equal(ordinary.truth.trainingRates, shifted.truth.trainingRates);
yes(JSON.stringify(ordinary.truth.testRates) !== JSON.stringify(shifted.truth.testRates), 'Only held-out generation changes under imposed remapping.');
yes(ordinary.metrics.correctAll === 23 && ordinary.metrics.allTotal === 60, 'Default seeded example is reproducible.');
yes(shifted.metrics.correctAll === 7 && shifted.metrics.maeAll > ordinary.metrics.maeAll, 'This fixed example illustrates old-decoder failure under test-only tuning translation; no universal performance guarantee is asserted.');
const moreTest = M.run({testLaps: 6});
equal(moreTest.test.rows.slice(0, ordinary.test.rows.length), ordinary.test.rows);

for (let bin = 0; bin < 12; bin++) {
  close(ordinary.training.exposureSeconds[bin], ordinary.params.trainDwell[bin] * ordinary.params.trainLaps);
  for (let cell = 0; cell < 8; cell++) {
    close(ordinary.training.rawRates[cell][bin], ordinary.training.counts[cell][bin] / ordinary.training.exposureSeconds[bin]);
    close(ordinary.decoder.rates[cell][bin], (ordinary.training.counts[cell][bin] + 0.5) / (ordinary.training.exposureSeconds[bin] + 0.1));
  }
}
close(ordinary.test.windowSeconds, 0.1); close(ordinary.test.rows[0].exposureSeconds, 0.1);
close(ordinary.decoder.regularization.priorMeanHz, 5);
yes(ordinary.training.rawRates.some(row => row.some(x => x === 0)) && ordinary.decoder.rates.every(row => row.every(x => x > 0)), 'Observed zero rate remains zero in raw maps; only decoder rates are regularized.');
close(occupancyPrior.decoder.prior[4] / occupancyPrior.decoder.prior[0], 4);
for (const row of ordinary.test.rows) yes(row.trueBin === row.index % 12 && row.lap === Math.floor(row.index / 12), 'Held-out laps visit all bins once with equal fixed windows.');

const missingDwell = [...M.defaults.trainDwell]; missingDwell[5] = 0;
const missing = M.run({trainDwell: missingDwell});
for (let cell = 0; cell < 8; cell++) {
  yes(missing.training.rawRates[cell][5] === null && missing.decoder.rates[cell][5] === null, 'No unvisited bin is filled with zero or prior-only pseudo-observations.');
  for (let bin = 0; bin < 12; bin++) if (bin !== 5) close(missing.training.counts[cell][bin], ordinary.training.counts[cell][bin], 0, 0);
}
yes(!missing.decoder.candidates.includes(5) && missing.training.rows.every(row => row.bin !== 5), 'Missing candidates and recordings are excluded explicitly.');
yes(missing.metrics.allTotal === 60 && missing.metrics.supportedTotal === 55 && missing.metrics.unsupportedTotal === 5 && missing.metrics.decodedTotal === 60, 'Unsupported true held-out positions remain in the all-window denominator.');
for (const row of missing.decodedRows.filter(q => q.trueBin === 5)) yes(!row.supportedTrueBin && !row.evaluable && row.posterior[5] === 0 && row.logScores[5] === null && row.predictedBin !== 5, 'Unsupported truth is flagged without silently creating a candidate.');
close(missing.metrics.accuracyAll, missing.metrics.correctAll / 60); close(missing.metrics.accuracyEvaluable, missing.metrics.correctEvaluable / 55);

const oneBinDwell = Array(12).fill(0); oneBinDwell[0] = 1;
const oneBin = M.run({trainDwell: oneBinDwell});
yes(oneBin.metrics.correctAll === 5 && oneBin.metrics.evaluableTotal === 5 && oneBin.metrics.unsupportedTotal === 55, 'Single-bin training cannot masquerade as high full-track decoding accuracy.');
close(oneBin.metrics.accuracyAll, 1 / 12); close(oneBin.metrics.accuracyEvaluable, 1); close(oneBin.metrics.maeAll, 55); close(oneBin.metrics.maeEvaluable, 0);
const empty = M.run({trainDwell: Array(12).fill(0)});
yes(empty.training.rows.length === 0 && empty.decoder.candidates.length === 0 && empty.metrics.noDecodeTotal === 60 && empty.metrics.accuracyAll === 0 && empty.metrics.accuracyEvaluable === null && empty.metrics.maeAll === null, 'No training yields no decoder, zero all-window correctness, and unavailable conditional/error metrics.');
yes(empty.decodedRows.every(q => q.status === 'no-training-support' && q.predictedBin === null && q.posterior.every(v => v === null)), 'No support is not a fabricated posterior or prediction.');
equal(empty.test, ordinary.test);

// Hand-computed conditional-independent Poisson likelihood and log-sum-exp.
const simple = {candidates: [1, 0], rates: Array.from({length: 8}, () => [2, 2, ...Array(10).fill(null)]), logPrior: [Math.log(0.5), Math.log(0.5), ...Array(10).fill(null)]};
const ties = M.decode(Array(8).fill(0), 0.1, simple);
yes(ties.predictedBin === 0 && JSON.stringify(ties.tieBins) === '[0,1]', 'Exact ties choose the lowest index, independent of candidate-list order.');
close(ties.posterior[0], 0.5); close(ties.posterior[1], 0.5); close(ties.logScores[0], Math.log(0.5) - 8 * 0.2);
yes(ties.status === 'decoded', 'A zero-spike window is valid evidence, not automatically a missing decode.');
const biased = {...simple, logPrior: [Math.log(0.25), Math.log(0.75), ...Array(10).fill(null)]}, withPrior = M.decode(Array(8).fill(0), 0.1, biased);
yes(withPrior.predictedBin === 1, 'The stated position prior can affect MAP.'); close(withPrior.posterior[0], 0.25); close(withPrior.posterior[1], 0.75);
const asymmetric = {...simple, rates: simple.rates.map(row => [...row])}; asymmetric.rates[0][0] = 10;
const counts = [3, 0, 0, 0, 0, 0, 0, 0], scored = M.decode(counts, 0.1, asymmetric);
const score0 = Math.log(0.5) + 3 * Math.log(1) - 1 - Math.log(6) - 7 * 0.2;
const score1 = Math.log(0.5) + 3 * Math.log(0.2) - 0.2 - Math.log(6) - 7 * 0.2;
close(scored.logScores[0], score0); close(scored.logScores[1], score1); close(scored.posterior[0], 1 / (1 + Math.exp(score1 - score0)));
close(scored.logEvidence, Math.log(Math.exp(score0) + Math.exp(score1)));
const extreme = M.decode(Array(8).fill(256), 10, simple);
yes(Number.isFinite(extreme.logEvidence) && extreme.logEvidence < -1000, 'Stable log-space normalization survives probabilities that underflow in direct products.'); close(extreme.posterior[0] + extreme.posterior[1], 1);

for (const result of [ordinary, missing, oneBin, empty, shifted, M.run({trainDwell: Array(12).fill(1), trainLaps: 50, testLaps: 20, testWindowMs: 500, seed: 4294967295})]) {
  const m = result.metrics;
  yes(m.allTotal === result.params.testLaps * 12 && m.decodedTotal + m.noDecodeTotal === m.allTotal && m.supportedTotal + m.unsupportedTotal === m.allTotal, 'Every held-out window is accounted for.');
  close(m.accuracyAll, m.correctAll / m.allTotal); close(m.coverage, m.supportedTotal / m.allTotal);
  const sum = matrix => matrix.flat().reduce((a, b) => a + b, 0);
  close(sum(result.confusion), m.decodedTotal); close(sum(result.confusionSupported), m.evaluableTotal);
  close(result.confusion.reduce((s, row, i) => s + row[i], 0), m.correctAll);
  for (const row of result.decodedRows) if (row.predictedBin !== null) {
    close(row.posterior.reduce((a, b) => a + b, 0), 1, 2e-13, 2e-13);
    yes(result.decoder.candidates.includes(row.predictedBin) && Number.isFinite(row.logEvidence), 'Every prediction is supported and has finite evidence.');
  }
}

const frozen = Object.freeze({...M.defaults, trainDwell: Object.freeze([...M.defaults.trainDwell])}), before = JSON.stringify(frozen), pure = M.run(frozen);
yes(JSON.stringify(frozen) === before, 'Input parameters and dwell arrays are not mutated.');
const originalTestCount = pure.test.rows[0].counts[0]; pure.decodedRows[0].counts[0] = 999;
close(pure.test.rows[0].counts[0], originalTestCount, 0, 0);
pure.params.trainDwell[0] = 0; close(M.defaults.trainDwell[0], 0.1, 0, 0);
yes(M.comparison === M.run, 'The documented comparison alias agrees.');
for (const patch of [{trainDwell: []}, {trainDwell: Array(12).fill(-1)}, {trainDwell: Array(12).fill(Infinity)}, {trainLaps: 0}, {trainLaps: 1.5}, {testLaps: 21}, {testWindowMs: 0}, {seed: -1}, {seed: 4294967296}, {shiftBins: 0.5}, {prior: 'test-true-position'}, {alpha: 1}]) throws(() => M.run(patch));
for (const value of [null, [], 0, 'bad']) throws(() => M.validateParams(value));
for (const args of [[-1, 0.5], [15.1, 0.5], [1, 0], [1, 1], [NaN, 0.5]]) throws(() => M.poissonFromUniform(...args));
throws(() => M.createRNG(-1)); throws(() => M.createRNG(0, 'unknown')); throws(() => M.decode(Array(8).fill(-1), 0.1, simple)); throws(() => M.decode(Array(8).fill(0), 0, simple));
const impossible = {exposureSeconds: Array(12).fill(0), counts: Array.from({length: 8}, () => Array(12).fill(0))}; impossible.counts[0][0] = 1; throws(() => M.fit(impossible));
console.log(JSON.stringify({checks, passed: true, defaultCorrect: ordinary.metrics.correctAll, allTestWindows: ordinary.metrics.allTotal, shiftedCorrect: shifted.metrics.correctAll, noTrainingNoDecodes: empty.metrics.noDecodeTotal, poissonMethod: 'bounded inverse CDF; no clipped or Gaussian samples'}));
