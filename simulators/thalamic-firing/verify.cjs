'use strict';
const assert = require('node:assert/strict'), M = require('./model.js'), C = M.constants;
let checks = 0;
function yes(value, message) { assert.ok(value, message); checks++; }
function close(actual, expected, relative = 1e-9, absolute = 1e-9) { yes(Number.isFinite(actual) && Math.abs(actual - expected) <= absolute + relative * Math.abs(expected), `${actual} != ${expected}`); }
function throws(fn) { assert.throws(fn); checks++; }

close(C.C, 2); close(C.gL, 0.035); close(C.gT, 0.07); close(C.VL, -65); close(C.Vh, -60);
close(C.Vthreshold, -35); close(C.Vreset, -50); close(C.VT, 120);
close(C.C / C.gL, 57.14285714285714); close(C.gL * (C.initialV - C.VL), C.referenceCurrent);
// Density dimensions: mS/cm² * mV = microA/cm²; divided by microF/cm²
// gives mV/ms. No whole-cell area conversion is hidden in the solver.
close(C.gL * (C.Vthreshold - C.VL), 1.05);
close(M.hRelax(0, 100, 0), 1 - Math.exp(-1)); close(M.hRelax(1, 20, 1), Math.exp(-1));
// Production equality guard: a tuned zero-slope active state must switch to
// the stated inactive convention, rather than taking an active step below Vh.
const boundaryLeak = C.gL * (C.Vh - C.VL);
yes(M.boundaryBranch(C.Vh, 0, boundaryLeak, 1, true) === 0, 'Stationary equality deactivates even when the active-branch derivative is exactly zero.');
yes(M.boundaryBranch(C.Vh, 0, boundaryLeak, 0, true) === 0, 'The inactive branch retains stationary equality.');
const available = 0.01, balancingCurrent = boundaryLeak + C.gT * available * (C.Vh - C.VT);
close(balancingCurrent - boundaryLeak - C.gT * available * (C.Vh - C.VT), 0, 0, 0);
yes(M.boundaryBranch(C.Vh, available, balancingCurrent, 1, true) === 0, 'A zero-slope active point with decaying inward drive also takes the downward outgoing branch.');
yes(balancingCurrent < boundaryLeak, 'After deactivation that tuned point has negative voltage slope.');
yes(M.hRelax(available, 1, 0) > available, 'The selected below branch recovers availability rather than falsely inactivating it.');
yes(M.boundaryBranch(C.Vh, 1, boundaryLeak, 1, false) === 0, 'The equality rule also applies with T current removed.');
yes(M.boundaryBranch(C.Vh, 0, boundaryLeak + 1e-10, 0) === 1, 'A positive outgoing slope activates without epsilon hysteresis.');
for (const h of [0, 0.2, 1]) for (const m of [0, 1]) for (const [a, b] of [[0, 0], [1e-10, 1e-10], [5, 11], [100, 1000]]) {
  close(M.hRelax(M.hRelax(h, a, m), b, m), M.hRelax(h, a + b, m), 2e-13, 2e-13);
}

const ordinary = M.run();
yes(ordinary.testWindow.start === 170 && ordinary.testWindow.end === 270 && ordinary.testWindow.convention === '[start,end)', 'Shared phases and half-open measurement window are explicit.');
yes(ordinary.trials.conditioned.metrics.testSpikeCount === 5 && ordinary.trials.reference.metrics.testSpikeCount === 0, 'Default published-parameter protocol makes history-dependent responses visible.');
close(ordinary.trials.conditioned.metrics.testState.V, -71.24732211794392); close(ordinary.trials.conditioned.metrics.testState.h, 0.7814558246191717);
close(ordinary.trials.reference.metrics.testState.V, -56.60542979230792); close(ordinary.trials.reference.metrics.testState.h, 0, 0, 0);
yes(ordinary.trials.conditioned.metrics.firstTestSpike > ordinary.testWindow.start && ordinary.trials.reference.metrics.firstTestSpike === null, 'No missing first spike is replaced by zero latency.');
for (const mode of M.modes) {
  const t = ordinary.trials[mode], first = M.sampleAt(0, t);
  close(first.V, -55); close(first.h, 0);
  close(first.Iapp, mode === 'conditioned' ? -0.3 : 0.35);
  close(M.sampleAt(160, t, 'before').Iapp, mode === 'conditioned' ? -0.3 : 0.35);
  close(M.sampleAt(160, t, 'after').Iapp, 0);
  close(M.sampleAt(170, t, 'after').Iapp, 0.7);
  close(M.sampleAt(270, t, 'before').Iapp, 0.7); close(M.sampleAt(270, t, 'after').Iapp, 0);
}

// Without conditioning duration the protocols coincide; zero-current ordinary
// rest is NOT assumed to keep the initial depolarized holding state.
const noCondition = M.run({conditioningDuration: 0});
for (const time of [0, 5, 10, 30, 100, noCondition.horizon]) {
  close(M.sampleAt(time, noCondition.trials.conditioned).V, M.sampleAt(time, noCondition.trials.reference).V, 0, 0);
  close(M.sampleAt(time, noCondition.trials.conditioned).h, M.sampleAt(time, noCondition.trials.reference).h, 0, 0);
}
const ordinaryRest = M.run({conditioningCurrent: 0, conditioningDuration: 300});
yes(ordinaryRest.trials.conditioned.metrics.testState.h > 0.9 && ordinaryRest.trials.reference.metrics.testState.h === 0, 'Dropping the holding current to zero restores h as the membrane falls below Vh.');
const shortDelay = M.run({delayCurrent: 0, delayDuration: 0}), longDelay = M.run({delayCurrent: 0, delayDuration: 300});
yes(longDelay.trials.reference.metrics.testState.h > shortDelay.trials.reference.metrics.testState.h, 'A resting delay can recover, rather than erase, availability.');
const depolDelay = M.run({delayCurrent: 0.8, delayDuration: 300});
yes(depolDelay.trials.conditioned.metrics.testState.h < ordinary.trials.conditioned.metrics.testState.h, 'A sufficiently depolarized delay removes availability.');

// Independent leak-only analytic trajectories and repetitive spike times.
const strong = M.run({testCurrent: 2, testDuration: 200, tCurrent: false}), tau = C.C / C.gL;
for (const mode of M.modes) {
  const t = strong.trials[mode], pc = mode === 'conditioned' ? -0.3 : 0.35;
  const vCondInf = C.VL + pc / C.gL, vCond = vCondInf + (C.initialV - vCondInf) * Math.exp(-160 / tau);
  const vTest = C.VL + (vCond - C.VL) * Math.exp(-10 / tau), vInf = C.VL + 2 / C.gL;
  close(t.metrics.testState.V, vTest, 2e-13, 2e-12);
  const first = 170 + tau * Math.log((vTest - vInf) / (C.Vthreshold - vInf));
  const interval = tau * Math.log((C.Vreset - vInf) / (C.Vthreshold - vInf));
  yes(t.metrics.testSpikeCount === 7, 'Strong input still produces repeated ordinary IF spikes without T current.');
  for (let i = 0; i < t.spikeTimes.length; i++) close(t.spikeTimes[i], first + i * interval, 0, 2e-8);
  yes(t.points.every(p => p.IT === 0 && p.inwardT === 0), 'T-current removal is a real current intervention, not relabeling spike clusters.');
}
const noT = M.run({tCurrent: false});
yes(noT.trials.conditioned.metrics.testSpikeCount === 0 && noT.trials.reference.metrics.testSpikeCount === 0, 'The default low-threshold response disappears without T current.');

for (const p of [{}, {initialH: 1}, {conditioningDuration: 0, delayDuration: 0}, {conditioningDuration: 600, delayDuration: 300, delayCurrent: 1, testCurrent: 2, testDuration: 300}, {conditioningCurrent: -1, testCurrent: 0, tCurrent: false}]) {
  const result = M.run(p);
  for (const mode of M.modes) {
    const t = result.trials[mode];
    yes(t.solver.acceptedSteps + t.solver.rejectedSteps + t.events.length < t.solver.stepLimit && t.solver.maxErrorNorm <= 1, 'All accepted adaptive steps pass their estimate under bounded work.');
    let previous = -1;
    for (const q of t.points) {
      yes(q.t >= previous && Number.isFinite(q.V) && q.h >= 0 && q.h <= 1 && (q.m === 0 || q.m === 1), 'All points are ordered, finite, with bounded availability.'); previous = q.t;
      close(q.IT, result.params.tCurrent ? C.gT * q.m * q.h * (q.V - C.VT) : 0, 2e-13, 2e-13); close(q.inwardT, -q.IT, 0, 0);
    }
    for (const s of t.segments) {
      close(s.hEnd, M.hRelax(s.hStart, s.end - s.start, s.m), 2e-13, 2e-13);
      yes(s.end > s.start, 'Accepted propagation segments have positive duration.');
      if (s.m === 0) yes(s.Vend <= C.Vh + 1e-7, 'A below-threshold segment never silently crosses the activation boundary.');
      else yes(s.Vend >= C.Vh - 1e-7 && s.Vend <= C.Vthreshold + 1e-7, 'Above-branch propagation stops at the next hybrid event.');
    }
    for (const e of t.events) {
      close(e.hBefore, e.hAfter, 0, 0);
      if (e.type === 'spike') { close(e.Vbefore, -35, 0, 0); close(e.Vafter, -50, 0, 0); yes(e.mBefore === 1 && e.mAfter === 1, 'Published reset remains above Vh and does not recover h.'); }
      else if (e.type === 'activation' || e.type === 'deactivation') { close(e.Vbefore, -60, 0, 0); close(e.Vafter, -60, 0, 0); yes(e.mBefore !== e.mAfter, 'Gate event changes the branch without changing V or h.'); }
      else close(e.Vbefore, e.Vafter, 0, 0);
    }
    for (const e of t.spikes) {
      const before = M.sampleAt(e.t, t, 'before'), after = M.sampleAt(e.t, t, 'after');
      close(before.V, C.Vthreshold); close(after.V, C.Vreset); close(before.h, after.h, 0, 0);
    }
  }
}

// Measurement semantics, including a spike at onset and one exactly at end.
// A synthetic tied-event fixture tests the readout contract without relying on
// floating rounding to make a continuous first passage equal an input edge.
const base = ordinary.trials.reference, start = ordinary.testWindow.start, end = ordinary.testWindow.end;
const template = M.sampleAt(start, base, 'before'), fixture = {...base,
  spikes: [{t: start - 1}, {t: start}, {t: start + 1}, {t: end}],
  points: [...base.points.filter(p => p.t < start), {...template, V: C.Vthreshold, h: 0.4, side: 'before', event: 'spike'},
    {...template, V: C.Vreset, h: 0.4, side: 'after', event: 'spike'}, {...template, V: C.Vreset, h: 0.4, side: 'after', event: 'input'}, ...base.points.filter(p => p.t > start)]};
const metric = M.testMetrics(fixture, {start, end});
yes(metric.testSpikeCount === 2 && metric.firstTestSpike === start && metric.firstTestLatency === 0, 'Half-open test counts include onset but exclude end.');
close(metric.testState.V, C.Vthreshold, 0, 0); close(metric.testState.h, 0.4, 0, 0);
yes(metric.testState.side === 'before', 'The test-onset readout precedes any coincident reset/input change.');

for (const params of [{}, {initialH: 1, conditioningDuration: 0, delayDuration: 0, testCurrent: 2}, {conditioningCurrent: -1, conditioningDuration: 600, delayCurrent: 0.175, delayDuration: 300, testCurrent: 1.2, testDuration: 300}]) {
  const ordinary = M.run(params), refined = M.run(params, {maxStep: 0.1, toleranceScale: 0.01});
  for (const mode of M.modes) {
    const a = ordinary.trials[mode], b = refined.trials[mode];
    yes(a.spikes.length === b.spikes.length && a.metrics.testSpikeCount === b.metrics.testSpikeCount, 'Spike counts agree under independent step/tolerance refinement.');
    for (let i = 0; i < a.spikes.length; i++) { close(a.spikes[i].t, b.spikes[i].t, 0, 2e-7); close(a.spikes[i].hBefore, b.spikes[i].hBefore, 0, 1e-8); }
    close(a.metrics.testState.V, b.metrics.testState.V, 0, 2e-7); close(a.metrics.testState.h, b.metrics.testState.h, 0, 1e-8);
    for (let i = 0; i <= 25; i++) {
      const time = ordinary.horizon * i / 25, x = M.sampleAt(time, a), y = M.sampleAt(time, b);
      close(x.V, y.V, 0, 2e-6); close(x.h, y.h, 0, 1e-8);
    }
  }
}

const frozen = Object.freeze({...M.defaults}), before = JSON.stringify(frozen), pure = M.run(frozen);
M.sampleAt(25, pure.trials.conditioned); yes(JSON.stringify(frozen) === before, 'Inputs are not mutated.');
const saved = {...pure.trials.conditioned.points[1]}; pure.trials.conditioned.points[0].V = 0;
yes(JSON.stringify(saved) === JSON.stringify(pure.trials.conditioned.points[1]), 'History entries are independent snapshots.');
yes(M.comparison === M.run && M.sampleAt === M.stateAt, 'Documented aliases agree.');
for (const [key, b] of Object.entries(M.bounds)) for (const edge of ['min', 'max']) close(M.validateParams({[key]: b[edge]})[key], b[edge], 0, 0);
for (const patch of [{conditioningCurrent: 1}, {conditioningCurrent: -2}, {conditioningDuration: -1}, {delayDuration: 301}, {delayCurrent: NaN}, {testCurrent: 2.1}, {testDuration: 0}, {initialH: 1.1}, {initialH: '0'}, {tCurrent: 0}, {gT: 0.8}]) throws(() => M.run(patch));
for (const value of [null, [], 0, 'bad']) throws(() => M.validateParams(value));
for (const args of [[-1, 1, 0], [0, -1, 0], [0, Infinity, 0], [0, 1, 2]]) throws(() => M.hRelax(...args));
for (const time of [-1, ordinary.horizon + 1, NaN]) throws(() => M.sampleAt(time, ordinary.trials.conditioned));
throws(() => M.sampleAt(5, ordinary.trials.conditioned, 'middle')); throws(() => M.run({}, {maxStep: 0}));
throws(() => M.run({conditioningDuration: 0, delayDuration: 0, testDuration: 1}, {maxStep: 0.001}));
console.log(JSON.stringify({checks, passed: true, baseline: 'Smith et al. 2000 Table 1', defaultTestCounts: Object.fromEntries(M.modes.map(mode => [mode, ordinary.trials[mode].metrics.testSpikeCount])), ordinaryNoTCounts: Object.fromEntries(M.modes.map(mode => [mode, strong.trials[mode].metrics.testSpikeCount]))}));
