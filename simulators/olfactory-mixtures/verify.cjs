'use strict';
const assert = require('node:assert/strict'), M = require('./model.js');
let checks = 0;
function yes(value, message) { assert.ok(value, message); checks++; }
function close(actual, expected, relative = 2e-10, absolute = 2e-12) { yes(Number.isFinite(actual) && Math.abs(actual - expected) <= absolute + relative * Math.abs(expected), `${actual} != ${expected}`); }
function equal(a, b) { assert.deepEqual(a, b); checks++; }
function throws(fn) { assert.throws(fn); checks++; }
const sum = a => a.reduce((s, x) => s + x, 0), unbound = [1, 0, 0, 0, 0];
const first = M.defaults.receptors[0], eq = M.equilibrium();
close(eq.rows[0].A, 0.45); close(eq.rows[0].B, 1 / 11); close(eq.rows[0].mix, 19 / 120);
close(eq.rows[0].kdA, 10); close(eq.rows[0].kdB, 10 / 9);
M.equilibriumState(first, 1, 10).forEach((x, i) => close(x, [10, 1, 9, 90, 10][i] / 120));
const finiteRates = M.rates(first);
for (const [key, A, B] of [['kon', 1, 1], ['koff', 10, 10 / 9], ['alpha', 9, 1], ['beta', 1, 9]]) { close(finiteRates.A[key], A); close(finiteRates.B[key], B); }

yes(M.normalize([0, 0, 0, 0]) === null && M.normalize([]) === null, 'An absent response has no fabricated population pattern.');
equal(M.normalize([1, 1, 1, 1]), [0.25, 0.25, 0.25, 0.25]);
for (const gain of [1e-200, 0.3, 10, 1e200]) M.normalize([1, 2, 3, 4].map(x => x * gain)).forEach((x, i) => close(x, [0.1, 0.2, 0.3, 0.4][i]));
close(sum(M.normalize([Number.MAX_VALUE, Number.MAX_VALUE])), 1);

// Independent algebraic limits and the precise matched-concentration bounds.
let seed = 345667;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
for (let k = 0; k < 250; k++) {
  const r = {name: 'test', EA: 0.1 + 19.9 * random(), EB: 0.1 + 19.9 * random(), eA: 0.95 * random(), eB: 0.95 * random()};
  const cA = 20 * random(), cB = 20 * random(), p = {cA, cB, receptors: Array.from({length: 4}, () => ({...r}))};
  const row = M.equilibrium(p).rows[0], u = cA / r.EA, v = cB / r.EB;
  close(row.mix - row.A, v * (r.eB - row.A) / (1 + u + v));
  yes(row.mix >= Math.min(row.A, row.B) - 1e-14 && row.mix <= row.A + row.B + 1e-14 && row.mix <= Math.max(r.eA, r.eB) + 1e-14, 'Steady matched-concentration bounds hold without claiming a transient bound.');
  const rates = M.rates(r, 0.1 + 9.9 * random());
  for (const [name, E, e] of [['A', r.EA, r.eA], ['B', r.EB, r.eB]]) {
    const a = rates[name], q = a.alpha / a.beta;
    close(a.koff / a.kon, E / (1 - e)); close(q / (1 + q), e); close((a.koff / a.kon) / (1 + q), E);
  }
}
const equalEff = M.equilibrium(M.preset('equal-efficacy')).rows[0];
close(equalEff.A, 0.45); close(equalEff.B, 0.45); close(equalEff.mix, 0.6);
yes(equalEff.mix > equalEff.A && equalEff.mix > equalEff.B && equalEff.mix < equalEff.A + equalEff.B, 'Above both singles does not mean above their sum.');
for (const p of [{cA: 0, cB: 0}, {cA: 2, cB: 0}, {cA: 0, cB: 2}]) {
  const e = M.equilibrium(p);
  for (const row of e.rows) { if (p.cB === 0) close(row.mix, row.A); if (p.cA === 0) close(row.mix, row.B); }
  if (p.cA === 0 && p.cB === 0) yes(e.patterns.A === null && e.patterns.B === null && e.patterns.mix === null, 'No ligand yields no equilibrium response pattern.');
}

// Independent differential equations for a numerical cross-check; this verifier
// does not use the model generator or uniformization to compute the reference.
function rhs(p, r, cA, cB, scale) {
  const konA = 1 / (r.EA * scale), konB = 1 / (r.EB * scale), offA = 1 / ((1 - r.eA) * scale), offB = 1 / ((1 - r.eB) * scale);
  const aA = 10 * r.eA / scale, aB = 10 * r.eB / scale, bA = 10 * (1 - r.eA) / scale, bB = 10 * (1 - r.eB) / scale;
  return [offA * p[1] + offB * p[3] - (konA * cA + konB * cB) * p[0],
    konA * cA * p[0] - (offA + aA) * p[1] + bA * p[2], aA * p[1] - bA * p[2],
    konB * cB * p[0] - (offB + aB) * p[3] + bB * p[4], aB * p[3] - bB * p[4]];
}
function integrate(initial, r, cA, cB, duration, step) {
  const n = Math.ceil(duration / step), h = duration / n; let p = [...initial];
  for (let k = 0; k < n; k++) {
    const a = rhs(p, r, cA, cB, 1), b = rhs(p.map((x, i) => x + h * a[i] / 2), r, cA, cB, 1),
      c = rhs(p.map((x, i) => x + h * b[i] / 2), r, cA, cB, 1), d = rhs(p.map((x, i) => x + h * c[i]), r, cA, cB, 1);
    p = p.map((x, i) => x + h * (a[i] + 2 * b[i] + 2 * c[i] + d[i]) / 6);
  }
  return p;
}
const mild = {name: 'independent', EA: 1, EB: 2, eA: 0.3, eB: 0.7};
const matrixReference = M.propagate(unbound, mild, 1, 0.5, 0.5);
const coarse = integrate(unbound, mild, 1, 0.5, 0.5, 0.02), fine = integrate(unbound, mild, 1, 0.5, 0.5, 0.01), veryFine = integrate(unbound, mild, 1, 0.5, 0.5, 0.001);
const err = p => Math.max(...p.map((x, i) => Math.abs(x - matrixReference[i])));
yes(err(fine) < err(coarse) / 12, 'Independent RK4 converges with the expected fourth-order trend toward the matrix propagator.');
veryFine.forEach((x, i) => close(x, matrixReference[i], 2e-10, 2e-11));

const boundaryReceptors = [first, {name: 'fast', EA: 0.1, EB: 0.1, eA: 0.95, eB: 0.95},
  {name: 'slow', EA: 20, EB: 20, eA: 0.95, eB: 0,}, {name: 'antagonists', EA: 1, EB: 2, eA: 0, eB: 0}];
for (const r of boundaryReceptors) for (const scale of [0.1, 1, 10]) for (const [cA, cB] of [[0, 0], [20, 0], [0, 20], [1, 10], [20, 20]]) {
  const Q = M.generator(r, cA, cB, scale), stationary = M.equilibriumState(r, cA, cB);
  for (let i = 0; i < 5; i++) { close(sum(Q[i]), 0, 0, 1e-10); yes(Q[i].every((x, j) => i === j ? x <= 0 : x >= 0), 'Generator has nonnegative transitions and zero row sum.'); }
  for (let j = 0; j < 5; j++) close(stationary.reduce((s, x, i) => s + x * Q[i][j], 0), 0, 0, 2e-10);
  const P = M.transition(r, cA, cB, 8, scale);
  for (const row of P) { yes(row.every(x => x >= 0 && x <= 1), 'Transition probabilities are nonnegative without state clipping.'); close(sum(row), 1, 0, 2e-15); }
  const a = M.propagate(unbound, r, cA, cB, 0.7, scale), split = M.propagate(a, r, cA, cB, 1.3, scale), together = M.propagate(unbound, r, cA, cB, 2, scale);
  split.forEach((x, i) => close(x, together[i], 2e-10, 2e-12)); close(sum(together), 1, 0, 2e-15);
  M.propagate(stationary, r, cA, cB, 1000, scale).forEach((x, i) => close(x, stationary[i], 2e-10, 2e-12));
  M.propagate(unbound, r, cA, cB, 1000, scale).forEach((x, i) => close(x, stationary[i], 2e-9, 2e-11));
}

const state = [0.1, 0.2, 0.3, 0.15, 0.25], swappedR = {...first, EA: first.EB, EB: first.EA, eA: first.eB, eB: first.eA}, permute = p => [p[0], p[3], p[4], p[1], p[2]];
const original = M.propagate(state, first, 1, 10, 0.4), swapped = M.propagate(permute(state), swappedR, 10, 1, 0.4);
swapped.forEach((x, i) => close(x, permute(original)[i], 2e-12, 2e-13));
for (const scale of [0.1, 2, 10]) {
  M.propagate(state, first, 1, 10, 0.4 * scale, scale).forEach((x, i) => close(x, original[i], 2e-12, 2e-13));
  equal(M.equilibrium({...M.preset('competition'), kineticScale: scale}), eq);
}

const run = M.run();
yes(run.points.length === 164 && JSON.stringify(run.edges) === '[1,3,5]' && run.horizon === 8, 'Protocol and duplicate edge records are explicit.');
for (const t of run.edges) {
  const before = M.sampleAt(t, run, 'before'), after = M.sampleAt(t, run, 'after');
  equal(before.states, after.states); equal(before.activation, after.activation);
  yes(run.points.some(p => p.t === t && p.side === 'before') && run.points.some(p => p.t === t && p.side === 'after'), 'Both input sides appear in exports.');
}
close(M.sampleAt(1, run, 'before').cA, 0); close(M.sampleAt(1, run, 'after').cA, 1);
close(M.sampleAt(3, run, 'before').cB, 0); close(M.sampleAt(3, run, 'after').cB, 10);
yes(M.sampleAt(5, run, 'after').reference.every(x => x === 0) && M.sampleAt(5, run, 'after').activation.some(x => x > 0), 'Washout changes inputs/reference without resetting occupancy.');
for (const p of run.points) for (let i = 0; i < 4; i++) {
  close(sum(p.states[i]), 1, 0, 2e-15); yes(p.states[i].every(x => x >= 0), 'All exported occupancies remain nonnegative.');
  close(p.activation[i], p.states[i][2] + p.states[i][4], 0, 0); yes(p.activation[i] >= 0 && p.activation[i] <= 1, 'Activation is a fraction, not a firing rate.');
}
const zeroE = M.run({receptors: M.defaults.receptors.map(r => ({...r, eA: 0, eB: 0}))});
yes(zeroE.patterns.A === null && zeroE.patterns.B === null && zeroE.patterns.mix === null && zeroE.points.every(p => p.activation.every(x => x === 0)), 'Zero-efficacy ligands can occupy receptors without a fabricated activation pattern.');
yes(M.sampleAt(4, zeroE).states.some(p => p[1] + p[3] > 0), 'Zero efficacy is not zero binding.');
const fast = M.run({kineticScale: 0.1}), slow = M.run({kineticScale: 10});
equal(fast.rows, slow.rows); equal(fast.patterns, slow.patterns);
yes(Math.abs(M.sampleAt(2, fast).activation[0] - M.sampleAt(2, slow).activation[0]) > 0.05, 'Global kinetic scaling changes transients, not equilibrium.');
const worst = M.run({cA: 20, cB: 20, kineticScale: 0.1, receptors: Array.from({length: 4}, (_, i) => ({name: 'R' + i, EA: 0.1, EB: 0.1, eA: 0.95, eB: 0.95}))});
for (const p of worst.points) for (const state of p.states) { close(sum(state), 1, 0, 2e-15); yes(state.every(x => x >= 0), 'Fast boundary controls stay positive and conservative.'); }

const frozen = Object.freeze({...M.defaults, receptors: Object.freeze(M.defaults.receptors.map(r => Object.freeze({...r})))}), saved = JSON.stringify(frozen);
M.equilibrium(frozen); M.run(frozen); yes(JSON.stringify(frozen) === saved, 'Inputs and receptor objects are not mutated.');
const preset = M.preset('competition'); preset.receptors[0].EA = 20; close(M.defaults.receptors[0].EA, 1, 0, 0);
const originalFirst = [...run.points[1].states[0]]; run.points[0].states[0][0] = 0; equal(run.points[1].states[0], originalFirst);
for (const key of Object.keys(M.bounds)) for (const edge of ['min', 'max']) {
  const value = M.bounds[key][edge], params = ['EA', 'EB', 'eA', 'eB'].includes(key) ? {receptors: M.defaults.receptors.map(r => ({...r, [key]: value}))} : {[key]: value};
  M.validateParams(params); checks++;
}
for (const p of [{cA: -1}, {cB: 21}, {kineticScale: 0}, {cA: '1'}, {cB: Infinity}, {receptors: []}, {receptors: M.defaults.receptors.map(r => ({...r, eA: 1}))}, {unknown: 1}]) throws(() => M.run(p));
for (const p of [null, [], 0, 'bad']) throws(() => M.validateParams(p));
for (const vector of [[-1, 2], [NaN, 1], [Infinity], null]) throws(() => M.normalize(vector));
throws(() => M.propagate([0, 0, 0, 0, 0], first, 1, 1, 1)); throws(() => M.propagate([-1, 1, 1, 0, 0], first, 1, 1, 1));
throws(() => M.transition(first, 1, 1, -1)); throws(() => M.sampleAt(-1, run)); throws(() => M.sampleAt(9, run)); throws(() => M.sampleAt(2, run, 'middle')); throws(() => M.preset('synergy'));
console.log(JSON.stringify({checks, passed: true, defaultR1: eq.rows[0], points: 164, method: 'positive CTMC uniformization scaling/squaring'}));
