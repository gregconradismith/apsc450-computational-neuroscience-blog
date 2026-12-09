'use strict';
const assert = require('node:assert/strict');
const M = require('./model.js');
let checks = 0;
function yes(value, message) { assert.ok(value, message); checks++; }
function close(actual, expected, relative = 1e-10, absolute = 1e-12) {
  yes(Number.isFinite(actual) && Math.abs(actual - expected) <= absolute + relative * Math.abs(expected), `${actual} != ${expected}`);
}
function throws(fn) { assert.throws(fn); checks++; }
// Independent scalar objective, used only for numerical derivative probes.
const loss = (a, b, x, target) => 0.5 * (a * b * x - target) ** 2;

const initial = M.evaluate(), update = M.step({w1: 2, w2: 3});
close(initial.h, 2); close(initial.y, 6); close(initial.error, 1); close(initial.loss, 0.5);
close(initial.grad1, 3); close(initial.grad2, 2); close(initial.gradientNorm, Math.sqrt(13));
yes(update.accepted && !update.stopped && update.stoppedReason === null, 'The ordinary step is accepted.');
close(update.state.w1, 1.97); close(update.state.w2, 2.98); close(update.point.y, 5.8706); close(update.point.loss, 0.37897218);
// This intentionally wrong comparator changes w1 before taking dL/dw2.
const wrongSequentialW2 = 3 - 0.01 * ((1.97 * 3 - 5) * 1.97);
yes(Math.abs(update.state.w2 - wrongSequentialW2) > 0.001, 'The two updates must use the same old weights.');
close(update.before.w1, 2); close(update.before.w2, 3);

// Seeded probes cover signs, near-zero states and the entire initial range.
let seed = 0x234ca7;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const examples = [
  {x: 1, target: 5, w1: 2, w2: 3}, {x: -2, target: 6, w1: -1, w2: 1},
  {x: 0, target: 10, w1: 5, w2: -5}, {x: 1, target: 5, w1: 0, w2: 0},
  {x: 3, target: -10, w1: 5, w2: -5}, {x: 1e-5, target: 1e-4, w1: 1e-4, w2: -1e-3}
];
for (let i = 0; i < 60; i++) examples.push({x: 6 * random() - 3, target: 20 * random() - 10, w1: 10 * random() - 5, w2: 10 * random() - 5});
for (const p of examples) {
  const result = M.evaluate(p), fd = M.finiteDifference(p, p), h = 1e-4;
  // A separately evaluated fourth-order stencil checks the chain rule.
  const d1 = (-loss(p.w1 + 2 * h, p.w2, p.x, p.target) + 8 * loss(p.w1 + h, p.w2, p.x, p.target)
    - 8 * loss(p.w1 - h, p.w2, p.x, p.target) + loss(p.w1 - 2 * h, p.w2, p.x, p.target)) / (12 * h);
  const d2 = (-loss(p.w1, p.w2 + 2 * h, p.x, p.target) + 8 * loss(p.w1, p.w2 + h, p.x, p.target)
    - 8 * loss(p.w1, p.w2 - h, p.x, p.target) + loss(p.w1, p.w2 - 2 * h, p.x, p.target)) / (12 * h);
  close(result.grad1, d1, 2e-8, 2e-8); close(result.grad2, d2, 2e-8, 2e-8);
  close(fd.grad1, result.grad1, 2e-8, 2e-9); close(fd.grad2, result.grad2, 2e-8, 2e-9);
  yes(fd.h1 > 0 && fd.h2 > 0 && fd.relativeError1 < 2e-8 && fd.relativeError2 < 2e-8, 'Centered numerical checks use representable scaled increments.');
  close(result.loss, loss(p.w1, p.w2, p.x, p.target));
  // Infinitesimal rescaling (w1,-w2) is tangent to a fixed-product curve.
  close(result.grad1 * p.w1 - result.grad2 * p.w2, 0, 0, 2e-11);
}

// Product degeneracy, sign symmetry and a nonconvex saddle are distinct facts.
for (const c of [-3, -0.5, 0.25, 2]) {
  const a = M.evaluate({w1: 0.7, w2: -1.1}, {x: -2, target: 3});
  const b = M.evaluate({w1: c * 0.7, w2: -1.1 / c}, {x: -2, target: 3});
  close(a.y, b.y); close(a.loss, b.loss);
}
for (const a of [0.2, 1, 2, 10, 100]) {
  const point = M.evaluate({w1: a, w2: 5 / a}, M.defaults);
  close(point.loss, 0); close(point.grad1, 0); close(point.grad2, 0);
}
const origin = M.evaluate({w1: 0, w2: 0});
const along = M.evaluate({w1: 0.05, w2: 0.05}), across = M.evaluate({w1: 0.05, w2: -0.05});
yes(along.loss < origin.loss && across.loss > origin.loss, 'The zero-gradient origin is a saddle for this nonzero target, not a global minimum.');
// The Hessian at the origin has eigenvalues +/- |x*target|; a convex
// objective would also obey the midpoint inequality along the decreasing axis.
close(along.loss, M.evaluate({w1: -0.05, w2: -0.05}).loss);
yes(origin.loss > along.loss, 'The objective is not jointly convex in its two weights.');

for (const params of [{x: 0, target: 7}, {eta: 0}, {w1: 0, w2: 0}]) {
  const trace = M.run({...params, steps: 20}), first = trace.points[0];
  yes(!trace.stopped && trace.completedSteps === 20, 'A stationary iterate is not a safety failure.');
  for (const point of trace.points) {
    close(point.w1, first.w1); close(point.w2, first.w2); close(point.loss, first.loss);
  }
}
const oneZero = M.run({w1: 0, w2: 1, steps: 3});
yes(oneZero.points[1].w1 !== 0 && oneZero.points[1].w2 === 1, 'One zero weight alone need not stall both derivatives.');
yes(oneZero.points[2].w2 !== 1, 'Once hidden activity is nonzero, the other weight can learn.');
const signed = M.step({w1: -1, w2: 1}, {x: -2, target: 6});
close(signed.before.grad1, 8); close(signed.before.grad2, -8); close(signed.state.w1, -1.08); close(signed.state.w2, 1.08);

for (const p of [{steps: 500}, {w1: 0.1, w2: 0.1, target: 10, steps: 500}, {x: -2, target: 6, w1: -1, w2: 1, steps: 500}, {x: 1, target: -5, w1: -2, w2: 3, steps: 500}]) {
  const result = M.run(p);
  yes(!result.stopped && result.completedSteps === p.steps, 'Representative small-rate runs finish.');
  yes(result.points.at(-1).loss < 1e-20, 'Representative runs converge; this is not a universal rate guarantee.');
}
const overshoot = M.run({eta: 0.2, steps: 3});
close(overshoot.points[1].loss, 0.9248);
yes(overshoot.points[1].loss > overshoot.points[0].loss, 'A finite, accepted large step can raise loss.');

const runaway = M.run({eta: 1});
yes(runaway.stopped && runaway.completedSteps === 3 && runaway.points.length === 4, 'A rejected candidate is absent from history.');
yes(/guard/.test(runaway.stoppedReason), 'The reason for stopping is surfaced.');
const last = runaway.points.at(-1), failed = M.step(last, runaway.params);
yes(!failed.accepted && failed.stopped && failed.stoppedReason === runaway.stoppedReason, 'The same proposed update is rejected deterministically.');
close(last.w1, -145); close(last.w2, 145); close(failed.state.w1, last.w1); close(failed.state.w2, last.w2);
close(failed.point.loss, last.loss);
const candidate1 = last.w1 - runaway.params.eta * last.grad1;
yes(Math.abs(candidate1) > M.limits.maxAbsWeight, 'Guard rejection occurs before the invalid candidate is committed; no clipping.');
const activationStop = M.step({w1: 2000, w2: 2000}, {eta: 0.00001});
yes(!activationStop.accepted && /activation/.test(activationStop.stoppedReason), 'The activation guard is independent of the weight guard.');
close(activationStop.state.w1, 2000); close(activationStop.state.w2, 2000);
// Accepted trained states may leave the controls' initial-weight range.
const outsideControls = M.run({x: 3, target: -10, w1: 5, w2: 5, eta: 1});
yes(Math.abs(outsideControls.points[1].w1) > M.bounds.w1.max, 'Training weights are not clipped to initial controls.');
for (const r of [runaway, outsideControls, M.run({x: 3, target: 10, w1: -5, w2: 5, eta: 0, steps: 500})]) {
  yes(r.points.length === r.completedSteps + 1, 'Trace indexing counts accepted discrete iterations.');
  for (const [index, point] of r.points.entries()) {
    yes(point.step === index && Object.values(point).every(Number.isFinite), 'Every committed numerical point is finite.');
    yes(Math.abs(point.w1) <= M.limits.maxAbsWeight && Math.abs(point.w2) <= M.limits.maxAbsWeight, 'Committed weights respect guards.');
    yes(Math.abs(point.h) <= M.limits.maxAbsActivation && Math.abs(point.y) <= M.limits.maxAbsActivation && point.loss <= M.limits.maxLoss, 'Committed output/loss respect guards.');
  }
}

const frozenParams = Object.freeze({...M.defaults}), frozenState = Object.freeze({w1: 2, w2: 3});
const beforeParams = JSON.stringify(frozenParams), beforeState = JSON.stringify(frozenState);
M.evaluate(frozenState, frozenParams); M.step(frozenState, frozenParams); M.finiteDifference(frozenState, frozenParams);
const pure = M.run(frozenParams);
yes(JSON.stringify(frozenParams) === beforeParams && JSON.stringify(frozenState) === beforeState, 'Evaluation, differentiation and training do not mutate inputs.');
const savedSecond = {...pure.points[1]}; pure.points[0].w1 = 123;
yes(JSON.stringify(pure.points[1]) === JSON.stringify(savedSecond), 'History entries own their snapshots.');
close(M.run().points[0].w1, 2);

for (const patch of [{x: NaN}, {x: Infinity}, {target: '5'}, {w1: 6}, {w2: -6}, {eta: -0.1}, {eta: 1.01}, {steps: 0}, {steps: 501}, {steps: 1.5}, {other: 1}]) throws(() => M.run(patch));
for (const value of [null, [], 'bad', 2]) throws(() => M.validateParams(value));
throws(() => M.evaluate({w1: Infinity, w2: 1}, {}));
throws(() => M.step({w1: 1e7, w2: 1}, {}));
throws(() => M.finiteDifference({w1: 1e308, w2: 1e308}, {}));
// Every endpoint is accepted as a parameter; numerical safety remains separate.
for (const key of Object.keys(M.bounds)) for (const endpoint of ['min', 'max']) close(M.validateParams({[key]: M.bounds[key][endpoint]})[key], M.bounds[key][endpoint]);
console.log(JSON.stringify({checks, passed: true, algorithm: 'simultaneous discrete gradient descent', guardedRunSteps: runaway.completedSteps}));
