'use strict';
const assert = require('node:assert/strict');
const M = require('./model.js');
let checks = 0;
function yes(value, message) { assert.ok(value, message); checks++; }
function close(actual, expected, relative = 2e-8, absolute = 2e-8) {
  yes(Number.isFinite(actual) && Math.abs(actual - expected) <= absolute + relative * Math.abs(expected), `${actual} != ${expected}`);
}
function throws(fn) { assert.throws(fn); checks++; }
const ordinary = M.run();
for (const mode of M.modes) {
  yes(ordinary.trials[mode].crossing === null, 'The default traces remain subthreshold.');
  yes(ordinary.trials[mode].window.start === 20 && ordinary.trials[mode].window.end === 80, 'Every comparison uses the same imposed measurement window.');
}
close(ordinary.ratios.overMax.value, ordinary.means.M / Math.max(ordinary.means.A, ordinary.means.T), 1e-14, 1e-14);
close(ordinary.ratios.overSum.value, ordinary.means.M / (ordinary.means.A + ordinary.means.T), 1e-14, 1e-14);
yes(ordinary.ratios.overMax.value > 1 && ordinary.ratios.overSum.value < 1, 'Enhancement over either input is distinct from supralinear summation.');

// Exact constant-conductance solution, including its signed integral and an
// analytic first passage. All conductances/currents use the stated units.
const p = {inhibition: false, gA: 0.1, gT: 0, gIA: 0, gIT: 0, tA: 20, durationE: 10,
  windowStart: 20, windowEnd: 30, threshold: -55};
const exact = M.run(p), trial = exact.trials.A, tau = 5, Vinf = -35;
for (const s of [0, 0.001, 1, 3, 10]) {
  const expected = Vinf + (-70 - Vinf) * Math.exp(-s / tau);
  close(M.sampleAt(20 + s, trial).V, expected, 2e-13, 2e-12);
  const g = M.conductancesAt(20 + Math.min(s, 9), exact.params, 'A');
  close(g.tau, 5, 0, 1e-14); close(g.Vinf, -35, 0, 1e-14);
}
const expectedIntegral = 35 * 10 - 35 * tau * (1 - Math.exp(-10 / tau));
close(trial.integralAbove, expectedIntegral, 2e-13, 2e-11);
close(trial.meanDepolarization, expectedIntegral / 10, 2e-13, 2e-12);
const expectedCrossing = 20 - tau * Math.log((-55 - Vinf) / (-70 - Vinf));
close(trial.crossing, expectedCrossing, 0, 1e-9);
// Integrated membrane charge: C*DeltaV equals integral of every current.
const integralV = expectedIntegral - 70 * 10, vend = M.sampleAt(30, trial).V;
const charge = -0.1 * (integralV + 70 * 10) + 0.1 * (0 * 10 - integralV);
close(exact.params.C * (vend + 70), charge, 2e-13, 2e-11);
const small = 1e-6;
close((M.sampleAt(20 + small, trial).V + 70) / small, 0.1 * 70 / 1, 2e-6, 1e-7);
const lateWindow = M.run({...p, windowStart: 50, windowEnd: 80});
close(lateWindow.trials.A.crossing, expectedCrossing, 0, 1e-9);
yes(lateWindow.trials.A.crossing < lateWindow.window.start, 'First crossing is a full-trial readout, not optimized or restricted to the mean window.');
yes(M.sampleAt(30, trial).V > p.threshold && M.sampleAt(31, trial).V > -70, 'Passive voltage continues after a crossing without reset or spike waveform.');

for (const input of [{gA: 0, gT: 0, gIA: 0, gIT: 0}, {gA: 0, gT: 0, EI: -70}, {gA: 0, gT: 0, gIA: 0, gIT: 0, EL: -60, threshold: -65}]) {
  const result = M.run(input);
  for (const t of Object.values(result.trials)) {
    close(t.mean, 0, 0, 0); yes(t.points.every(point => point.V === result.params.EL), 'No-input and pure shunt-at-rest cases preserve baseline exactly.');
  }
  yes(!result.ratios.overMax.defined && !result.ratios.overSum.defined && result.ratios.overMax.reason === 'zero denominator', 'A mathematically zero denominator is explicitly unavailable.');
  if (result.params.threshold <= result.params.EL) yes(result.trials.M.crossing === 0, 'An initially satisfied threshold condition is reported at time zero.');
}
const signed = M.run({gA: 0, gT: 0, gIA: 0.1, gIT: 0.05, EI: -80});
yes(signed.means.A < 0 && signed.means.T < 0 && signed.means.M < 0, 'Mean responses remain signed; hyperpolarization is not rectified.');
yes(signed.ratios.overMax.defined && signed.ratios.overMax.denominator < 0 && !signed.ratios.overMax.interpretationAvailable && signed.ratios.overMax.interpretationReason, 'A negative arithmetic denominator is distinct from a zero denominator and loses positive-reference interpretation.');
const oneReference = M.run({gA: 0, gIA: 0, inhibition: false});
yes(oneReference.means.A === 0 && oneReference.ratios.overMax.defined && !oneReference.ratios.positiveReference, 'One absent component does not erase a mathematically defined ratio or invent an enhancement interpretation.');

const coincident = M.run({tA: 20, tT: 20, delayI: 10});
for (const mode of M.modes) {
  const t = coincident.trials[mode];
  for (const time of [20, 30]) {
    const before = M.sampleAt(time, t, 'before'), after = M.sampleAt(time, t, 'after');
    close(before.V, after.V, 0, 0);
    yes(t.points.some(q => q.t === time && q.side === 'before') && t.points.some(q => q.t === time && q.side === 'after'), 'Coincident events retain both conductance sides without an instantaneous voltage jump.');
  }
}
const before = M.sampleAt(30, coincident.trials.M, 'before'), after = M.sampleAt(30, coincident.trials.M, 'after');
close(before.gE, 0.07); close(after.gE, 0); close(before.gI, 0); close(after.gI, 0.03);
close(M.conductancesAt(40, coincident.params, 'M').gI, 0.03 * Math.exp(-10 / 15), 2e-13, 1e-14);
for (const mode of ['A', 'T']) {
  const other = mode === 'A' ? 'T' : 'A';
  for (const point of coincident.trials[mode].points) yes(point['g' + other] === 0 && point['gI' + other] === 0, 'Isolated trials omit only the other stream and its associated inhibition.');
}
const independentFFI = M.run({gA: 0, gIA: 0.1});
yes(M.sampleAt(23, independentFFI.trials.A).gIA === 0.1 && M.sampleAt(23, independentFFI.trials.A).gA === 0, 'Zero excitation does not silently remove independently specified associated inhibition.');

const simultaneous = M.run({tA: 20, tT: 20});
const merged = M.run({gA: 0.07, gIA: 0.03, gT: 0, gIT: 0, tA: 20, tT: 20});
close(simultaneous.means.M, merged.means.A, 1e-10, 1e-10);
for (const time of [0, 20, 23, 25, 30, 45, 100]) close(M.sampleAt(time, simultaneous.trials.M).V, M.sampleAt(time, merged.trials.A).V, 1e-10, 1e-10);
const swapped = M.run({gA: 0.04, gT: 0.03, gIA: 0.015, gIT: 0.015, tA: 25, tT: 20});
close(ordinary.means.A, swapped.means.T); close(ordinary.means.T, swapped.means.A); close(ordinary.means.M, swapped.means.M);

// Adjacent signed area windows add; changing window endpoints does not select
// a different peak/threshold rule. Boundaries are inserted into the solver.
const left = M.run({windowStart: 20, windowEnd: 40}), right = M.run({windowStart: 40, windowEnd: 80});
for (const mode of M.modes) close(left.trials[mode].integralAbove + right.trials[mode].integralAbove, ordinary.trials[mode].integralAbove, 1e-8, 1e-7);

// An interior maximum can cross threshold even if BOTH accepted-step endpoints
// remain below it. This glancing case uses a depolarizing reversal deliberately.
const smoothParams = {gA: 0, gT: 0, gIA: 0.1, gIT: 0, EI: -50, tA: 20, delayI: 0};
const smooth = M.run(smoothParams), atPeak = smooth.trials.A.peak;
yes(!smooth.trials.A.points.some(q => q.t === atPeak.t), 'The continuous numerical peak is resolved within a step, rather than selected from display points.');
const grazing = M.run({...smoothParams, threshold: atPeak.value - 1e-7}), grazingTrial = grazing.trials.A;
yes(grazingTrial.crossing !== null && grazingTrial.crossing < grazingTrial.peak.t, 'An arbitrarily short near-peak excursion is detected without requiring a displayed point above threshold.');
close(M.sampleAt(grazingTrial.crossing, grazingTrial).V, atPeak.value - 1e-7, 0, 2e-8);
const misses = M.run({...smoothParams, threshold: atPeak.value + 1e-6});
yes(misses.trials.A.crossing === null, 'A threshold above the resolved peak is not crossed.');

for (const params of [{}, {C: 0.5, gL: 0.2, gA: 0.2, gT: 0.2, gIA: 0.2, gIT: 0.2, tauI: 1}, {C: 2, gL: 0.05, tauI: 100, EI: -90, tA: 0, tT: 100, windowStart: 0, windowEnd: 200}]) {
  const coarse = M.run(params), refined = M.run(params, {maxStep: 0.1, toleranceScale: 0.01});
  for (const mode of M.modes) {
    const a = coarse.trials[mode], b = refined.trials[mode];
    close(a.mean, b.mean, 2e-7, 2e-7); close(a.peak.value, b.peak.value, 2e-8, 2e-7);
    if (a.crossing === null) yes(b.crossing === null, 'Crossing classification agrees under refinement.');
    else close(a.crossing, b.crossing, 2e-8, 2e-7);
    for (let i = 0; i <= 30; i++) {
      const time = coarse.horizon * i / 30;
      close(M.sampleAt(time, a).V, M.sampleAt(time, b).V, 2e-8, 2e-7);
    }
    yes(a.solver.maxErrorNorm <= 1 && a.solver.acceptedSteps + a.solver.rejectedSteps < a.solver.stepLimit, 'Every adaptive step satisfies the local error estimate and bounded work guard.');
    yes(a.points.every(q => Object.values(q).every(value => typeof value !== 'number' || Number.isFinite(value))), 'All exposed numeric trace values remain finite.');
    yes(a.points.every(q => q.V >= Math.min(coarse.params.EL, coarse.params.EE, coarse.params.EI) - 1e-6 && q.V <= Math.max(coarse.params.EL, coarse.params.EE, coarse.params.EI) + 1e-6), 'Passive voltage stays within the reversal-potential hull.');
  }
}

const frozen = Object.freeze({...M.defaults}), saved = JSON.stringify(frozen), pure = M.run(frozen);
M.conductancesAt(25, frozen); M.sampleAt(25, pure.trials.M);
yes(JSON.stringify(frozen) === saved, 'Inputs are not mutated.');
const snapshot = {...pure.trials.A.points[1]}; pure.trials.A.points[0].V = 0;
yes(JSON.stringify(pure.trials.A.points[1]) === JSON.stringify(snapshot), 'Trace points own their snapshots.');
yes(M.run === M.comparison && M.stateAt === M.sampleAt, 'Documented aliases agree.');
for (const [key, b] of Object.entries(M.bounds)) for (const end of ['min', 'max']) {
  const context = key === 'windowStart' ? {windowEnd: 200} : key === 'windowEnd' ? {windowStart: 0} : {};
  close(M.validateParams({...context, [key]: b[end]})[key], b[end], 0, 0);
}
for (const patch of [{C: 0}, {gL: -1}, {gA: -1}, {gIA: Infinity}, {tauI: 0}, {tA: -1}, {windowStart: 80, windowEnd: 80}, {windowStart: 81, windowEnd: 80}, {inhibition: 0}, {gT: '0.1'}, {threshold: NaN}, {durationI: 20}]) throws(() => M.run(patch));
for (const value of [null, [], 0, 'bad']) throws(() => M.validateParams(value));
for (const time of [-1, ordinary.horizon + 1, NaN, Infinity]) throws(() => M.sampleAt(time, ordinary.trials.M));
throws(() => M.sampleAt(1, ordinary.trials.M, 'middle')); throws(() => M.conductancesAt(0, {}, 'both'));
throws(() => M.run({}, {maxStep: 0})); throws(() => M.run({}, {maxStep: 0.001}));
console.log(JSON.stringify({checks, passed: true, defaultMeans: ordinary.means, algorithm: 'event-aligned adaptive RK4 and exact constant segments', defaultSteps: Object.fromEntries(M.modes.map(mode => [mode, ordinary.trials[mode].solver.acceptedSteps]))}));
