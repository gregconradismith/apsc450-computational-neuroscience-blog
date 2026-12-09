/* Prescribed 1D tuning + occupancy sampling + held-out Poisson decoding.
   This is a statistical teaching model, not an LFP, theta or navigation model. */
(function(root) {
  'use strict';
  const constants = Object.freeze({bins: 12, cells: 8, trackLength: 120, binWidth: 10,
    binCenters: Object.freeze(Array.from({length: 12}, (_, i) => 5 + i * 10)),
    cellCenters: Object.freeze(Array.from({length: 8}, (_, i) => 7.5 + i * 15)),
    sigma: 12, baselineRate: 0.5, fieldAmplitude: 14.5,
    alpha: 0.5, betaSeconds: 0.1, maxPoissonMean: 15, maxPoissonIterations: 256});
  const defaults = Object.freeze({trainDwell: Object.freeze([0.1, 0.1, 0.1, 0.1, 0.4, 0.4, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1]),
    trainLaps: 10, testLaps: 5, testWindowMs: 100, seed: 12345, shiftBins: 0, prior: 'uniform'});
  const bounds = Object.freeze(Object.fromEntries(Object.entries({trainDwell: [0, 1], trainLaps: [1, 50],
    testLaps: [1, 20], testWindowMs: [20, 500], seed: [0, 4294967295], shiftBins: [-3, 3]}).map(([key, pair]) => [key, Object.freeze({min: pair[0], max: pair[1]})])));
  const tags = Object.freeze({train: 0x54524149, test: 0x54455354, verification: 0x56455249});
  const logFactorials = Array.from({length: 257}, () => 0);
  for (let k = 2; k < logFactorials.length; k++) logFactorials[k] = logFactorials[k - 1] + Math.log(k);
  function finite(value, name) { if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(name + ' must be finite.'); return value; }
  function integer(value, min, max, name) { finite(value, name); if (!Number.isInteger(value) || value < min || value > max) throw new RangeError(name + ' is outside its integer range.'); return value; }
  function validateParams(values = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Parameters must be an object.');
    for (const key of Object.keys(values)) if (!Object.hasOwn(defaults, key)) throw new TypeError('Unknown parameter: ' + key + '.');
    const p = {...defaults, ...values};
    if (!Array.isArray(p.trainDwell) || p.trainDwell.length !== constants.bins) throw new RangeError('Supply twelve per-bin training dwell times.');
    p.trainDwell = p.trainDwell.map(value => { finite(value, 'Training dwell'); if (value < 0 || value > 1) throw new RangeError('Training dwell must be 0–1 seconds per bin per lap.'); return value; });
    for (const key of ['trainLaps', 'testLaps', 'seed', 'shiftBins']) integer(p[key], bounds[key].min, bounds[key].max, key);
    finite(p.testWindowMs, 'Test window'); if (p.testWindowMs < 20 || p.testWindowMs > 500) throw new RangeError('Test windows must be 20–500 ms.');
    if (p.prior !== 'uniform' && p.prior !== 'occupancy') throw new RangeError('Choose uniform or occupancy position prior.');
    return p;
  }
  // Mulberry32, with separately mixed uint32 stream seeds and open-grid output.
  // Exactly one uniform is consumed for each cell/window, including zero mean.
  function streamSeed(seed, stream = 'train') {
    integer(seed, 0, 4294967295, 'Seed');
    if (!Object.hasOwn(tags, stream)) throw new RangeError('Unknown random stream.');
    let z = (seed ^ tags[stream]) >>> 0;
    z = Math.imul(z ^ (z >>> 16), 0x7feb352d); z = Math.imul(z ^ (z >>> 15), 0x846ca68b);
    return (z ^ (z >>> 16)) >>> 0;
  }
  function createRNG(seed, stream = 'train') {
    let state = streamSeed(seed, stream);
    return function() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      const u = (t ^ (t >>> 14)) >>> 0;
      return (u + 0.5) / 4294967296;
    };
  }
  function poissonFromUniform(mu, u) {
    finite(mu, 'Poisson mean'); finite(u, 'Uniform variate');
    if (mu < 0 || mu > constants.maxPoissonMean || u <= 0 || u >= 1) throw new RangeError('Poisson mean must be 0–15 and uniform variate strictly between zero and one.');
    if (mu === 0) return 0;
    let probability = Math.exp(-mu), cumulative = probability;
    for (let k = 0; k < constants.maxPoissonIterations; k++) {
      if (u <= cumulative) return k;
      probability *= mu / (k + 1);
      const next = cumulative + probability;
      if (!(next > cumulative)) throw new Error('Poisson CDF precision exhausted; no clipped sample was returned.');
      cumulative = next;
    }
    throw new Error('Bounded Poisson inversion limit reached; no clipped sample was returned.');
  }
  function poisson(mu, rng) { if (typeof rng !== 'function') throw new TypeError('Supply a seeded uniform generator.'); return poissonFromUniform(mu, rng()); }
  function rateAt(cell, positionCm, shiftBins = 0) {
    integer(cell, 0, constants.cells - 1, 'Cell'); finite(positionCm, 'Position'); finite(shiftBins, 'Shift');
    if (shiftBins < -3 || shiftBins > 3) throw new RangeError('Shift must be between -3 and 3 bins.');
    const center = constants.cellCenters[cell] + shiftBins * constants.binWidth;
    return constants.baselineRate + constants.fieldAmplitude * Math.exp(-0.5 * ((positionCm - center) / constants.sigma) ** 2);
  }
  function generatingRates(shiftBins = 0) { return Array.from({length: constants.cells}, (_, cell) => constants.binCenters.map(x => rateAt(cell, x, shiftBins))); }
  function matrix(value = 0) { return Array.from({length: constants.cells}, () => Array(constants.bins).fill(value)); }
  function generateTraining(p) {
    const rng = createRNG(p.seed, 'train'), rates = generatingRates(0), counts = matrix(), rows = [];
    // Dwell-zero rows are protocol opportunities without a recording, not
    // fabricated observations. They consume RNG draws to preserve alignment.
    for (let lap = 0; lap < p.trainLaps; lap++) for (let bin = 0; bin < constants.bins; bin++) {
      const exposureSeconds = p.trainDwell[bin], sample = rates.map((r, cell) => {
        const n = poisson(r[bin] * exposureSeconds, rng); counts[cell][bin] += n; return n;
      });
      if (exposureSeconds > 0) rows.push({lap, bin, exposureSeconds, counts: sample});
    }
    const exposureSeconds = p.trainDwell.map(dt => dt * p.trainLaps), support = exposureSeconds.map(dt => dt > 0);
    return {rows, exposureSeconds, counts, rawRates: counts.map(row => row.map((n, bin) => support[bin] ? n / exposureSeconds[bin] : null)),
      support, visitedBins: support.flatMap((yes, bin) => yes ? [bin] : []), totalExposureSeconds: exposureSeconds.reduce((a, b) => a + b, 0)};
  }
  function generateTest(p) {
    const rng = createRNG(p.seed, 'test'), rates = generatingRates(p.shiftBins), rows = [], windowSeconds = p.testWindowMs / 1000;
    for (let lap = 0; lap < p.testLaps; lap++) for (let trueBin = 0; trueBin < constants.bins; trueBin++) rows.push({
      index: rows.length, lap, trueBin, positionCm: constants.binCenters[trueBin], exposureSeconds: windowSeconds,
      counts: rates.map(row => poisson(row[trueBin] * windowSeconds, rng))});
    return {rows, windowSeconds, shiftBins: p.shiftBins, totalWindows: rows.length};
  }
  function fit(training, positionPrior = 'uniform') {
    if (!training || !Array.isArray(training.exposureSeconds) || training.exposureSeconds.length !== 12 || !Array.isArray(training.counts) || training.counts.length !== 8) throw new TypeError('Supply a training count/exposure map.');
    if (positionPrior !== 'uniform' && positionPrior !== 'occupancy') throw new RangeError('Choose uniform or occupancy position prior.');
    const exposure = training.exposureSeconds.map(t => { finite(t, 'Training exposure'); if (t < 0 || t > 50) throw new RangeError('Training exposure must be 0–50 seconds.'); return t; });
    const candidates = exposure.flatMap((t, bin) => t > 0 ? [bin] : []), total = exposure.reduce((a, b) => a + b, 0);
    const rates = training.counts.map(row => {
      if (!Array.isArray(row) || row.length !== 12) throw new RangeError('Training count maps must have twelve bins.');
      return row.map((n, bin) => { integer(n, 0, 12800, 'Training count'); if (exposure[bin] === 0 && n !== 0) throw new RangeError('An unvisited bin cannot have an observed count.'); return exposure[bin] > 0 ? (n + constants.alpha) / (exposure[bin] + constants.betaSeconds) : null; });
    });
    const logPrior = exposure.map(t => t <= 0 ? null : positionPrior === 'uniform' ? -Math.log(candidates.length) : Math.log(t) - Math.log(total));
    return {candidates, rates, prior: logPrior.map(x => x === null ? 0 : Math.exp(x)), logPrior, positionPrior,
      trainingExposureSeconds: [...exposure], support: exposure.map(t => t > 0),
      regularization: {shape: constants.alpha, rateSeconds: constants.betaSeconds, priorMeanHz: constants.alpha / constants.betaSeconds,
        rule: '(N + 0.5)/(T + 0.1 seconds), decoder only; unvisited bins excluded'}};
  }
  function decode(counts, exposureSeconds, decoder) {
    if (!Array.isArray(counts) || counts.length !== 8) throw new RangeError('Supply eight cell counts.');
    counts.forEach(n => integer(n, 0, 256, 'Test count')); finite(exposureSeconds, 'Test exposure');
    if (exposureSeconds < 1e-6 || exposureSeconds > 10) throw new RangeError('Test exposure must be 0.000001–10 seconds.');
    if (!decoder || !Array.isArray(decoder.candidates) || !Array.isArray(decoder.rates) || !Array.isArray(decoder.logPrior)) throw new TypeError('Supply a fitted decoder.');
    const candidates = [...decoder.candidates].sort((a, b) => a - b), logScores = Array(12).fill(null), posterior = Array(12).fill(0);
    if (new Set(candidates).size !== candidates.length) throw new RangeError('Decoder candidates must be unique.');
    if (!candidates.length) return {predictedBin: null, predictedPositionCm: null, posterior: Array(12).fill(null), logScores, logEvidence: null, tieBins: [], status: 'no-training-support'};
    let maximum = -Infinity, predictedBin = null, tieBins = [];
    for (const bin of candidates) {
      integer(bin, 0, 11, 'Candidate bin'); finite(decoder.logPrior[bin], 'Log position prior');
      let score = decoder.logPrior[bin];
      for (let cell = 0; cell < 8; cell++) {
        const rate = decoder.rates[cell]?.[bin]; finite(rate, 'Decoder rate'); if (!(rate > 0)) throw new RangeError('Supported decoder rates must be positive.');
        const mu = rate * exposureSeconds;
        score += counts[cell] * Math.log(mu) - mu - logFactorials[counts[cell]];
      }
      finite(score, 'Log likelihood'); logScores[bin] = score;
      if (score > maximum) { maximum = score; predictedBin = bin; tieBins = [bin]; }
      else if (score === maximum) tieBins.push(bin);
    }
    const sum = candidates.reduce((s, bin) => s + Math.exp(logScores[bin] - maximum), 0);
    for (const bin of candidates) posterior[bin] = Math.exp(logScores[bin] - maximum) / sum;
    return {predictedBin, predictedPositionCm: constants.binCenters[predictedBin], posterior, logScores,
      logEvidence: maximum + Math.log(sum), tieBins, status: 'decoded'};
  }
  function run(values = {}) {
    const params = validateParams(values), training = generateTraining(params), test = generateTest(params), decoder = fit(training, params.prior);
    const decodedRows = test.rows.map(row => { const result = decode(row.counts, row.exposureSeconds, decoder), supportedTrueBin = training.support[row.trueBin];
      return {...row, counts: [...row.counts], ...result, supportedTrueBin, evaluable: supportedTrueBin && result.predictedBin !== null,
        correct: result.predictedBin === row.trueBin, absoluteErrorCm: result.predictedBin === null ? null : Math.abs(result.predictedPositionCm - row.positionCm)}; });
    const allTotal = decodedRows.length, decoded = decodedRows.filter(q => q.predictedBin !== null), evaluable = decodedRows.filter(q => q.evaluable), supportedTotal = decodedRows.filter(q => q.supportedTrueBin).length;
    const correctAll = decodedRows.filter(q => q.correct).length, correctEvaluable = evaluable.filter(q => q.correct).length;
    const metrics = {allTotal, decodedTotal: decoded.length, noDecodeTotal: allTotal - decoded.length, supportedTotal,
      unsupportedTotal: allTotal - supportedTotal, evaluableTotal: evaluable.length, correctAll, correctEvaluable,
      accuracyAll: correctAll / allTotal, accuracyEvaluable: evaluable.length ? correctEvaluable / evaluable.length : null,
      maeAll: decoded.length ? decoded.reduce((s, q) => s + q.absoluteErrorCm, 0) / decoded.length : null,
      maeEvaluable: evaluable.length ? evaluable.reduce((s, q) => s + q.absoluteErrorCm, 0) / evaluable.length : null,
      coverage: supportedTotal / allTotal, decodedFraction: decoded.length / allTotal};
    const confusion = Array.from({length: 12}, () => Array(12).fill(0)), confusionSupported = confusion.map(row => [...row]);
    for (const row of decodedRows) if (row.predictedBin !== null) { confusion[row.trueBin][row.predictedBin]++; if (row.evaluable) confusionSupported[row.trueBin][row.predictedBin]++; }
    return {params, constants, truth: {trainingRates: generatingRates(0), testRates: generatingRates(params.shiftBins), shiftCm: params.shiftBins * constants.binWidth},
      training, test, decoder, decodedRows, metrics, confusion, confusionSupported,
      rng: {algorithm: 'Mulberry32 with separately mixed uint32 train/test stream seeds; open uniform (uint32+0.5)/2^32; one inverse-CDF draw per cell/window, including zero mean',
        seed: params.seed, trainSeed: streamSeed(params.seed, 'train'), testSeed: streamSeed(params.seed, 'test'), poisson: 'Inverse CDF for mean <=15; bounded 256-iteration guard throws instead of clipping'},
      assumptions: ['Prescribed Gaussian rates on a linear track; test-only field translation has no wrapping.',
        'Conditionally independent Poisson counts across cells, windows and laps; no correlated trajectory or timing mechanism.',
        'Training and held-out test records use separately seeded random streams; no test counts fit the decoder.',
        'Every test lap samples all twelve bins equally, so uniform position prior matches this design; training-occupancy prior can be mismatched.',
        'Raw maps are N/T with unvisited bins missing; Gamma rate regularization is for visited decoder candidates only.',
        'Exact-score ties choose the lowest bin index; all-window accuracy counts unsupported and undecoded windows as not correct.',
        'Decoding accuracy does not establish a causal navigation or cognitive-map mechanism.']};
  }
  const api = {constants, defaults, bounds, validateParams, streamSeed, createRNG, poissonFromUniform, poisson,
    rateAt, generatingRates, fit, decode, run, comparison: run};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PlaceFieldModel = api;
})(typeof window === 'undefined' ? globalThis : window);
