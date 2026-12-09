'use strict';
const assert = require('node:assert/strict');
const M = require('./model.js');
let checks = 0;
function yes(value, message) { assert.ok(value, message); checks++; }
function close(actual, expected, relative = 2e-11, absolute = 2e-13) {
  yes(Number.isFinite(actual) && Math.abs(actual - expected) <= absolute + relative * Math.abs(expected), `${actual} != ${expected}`);
}
function throws(fn) { assert.throws(fn); checks++; }

const ordinary = M.run(), [first, second] = ordinary.events;
close(first.t, 100); close(first.qStatic, 0.2); close(first.qDepression, 0.2); close(first.qFacilitation, 0.2);
close(first.Rbefore, 1); close(first.Rafter, 0.8); close(first.uBefore, 0); close(first.uAfter, 0.2);
close(second.qDepression, 0.1647001238966162); close(second.qFacilitation, 0.2970449055540214);
// Independent closed paired-pulse expressions expose the two event orders.
for (const U of [0, 0.2, 0.7, 1]) for (const isi of [5, 100, 1000]) {
  const p = {U, isi, count: 2, w: 2, tauD: 800, tauF: 200}, trial = M.run(p), e = trial.events[1];
  close(e.qDepression, 2 * U * (1 - U * Math.exp(-isi / 800)));
  close(e.qFacilitation, 2 * (U + U * (1 - U) * Math.exp(-isi / 200)));
}
const event = M.jump({R: 0.4, u: 0.3}, {U: 0.2, w: 2});
close(event.qStatic, 0.4); close(event.qDepression, 0.16); close(event.after.R, 0.32);
close(event.after.u, 0.44); close(event.qFacilitation, 0.88);
yes(Math.abs(event.qDepression - 2 * 0.2 * event.after.R) > 0.01, 'Depression uses R before its depletion jump.');
yes(Math.abs(event.qFacilitation - 2 * event.before.u) > 0.1, 'Facilitation uses u after its facilitation jump.');

// Exact autonomous relaxation is a semigroup, including zero and disparate
// recovery times. The derivative check independently tests the stated ODEs.
for (const p of [{tauD: 800, tauF: 200}, {tauD: 1, tauF: 5000}, {tauD: 5000, tauF: 1}]) {
  for (const state of [{R: 0, u: 1}, {R: 0.3, u: 0.6}, {R: 1, u: 0}]) {
    const same = M.relax(state, 0, p); close(same.R, state.R); close(same.u, state.u);
    for (const [a, b] of [[1e-9, 1e-9], [0.1, 1.3], [10, 100], [5000, 100000]]) {
      const together = M.relax(state, a + b, p), split = M.relax(M.relax(state, a, p), b, p);
      close(split.R, together.R); close(split.u, together.u);
      yes(together.R >= state.R && together.R <= 1 && together.u <= state.u && together.u >= 0, 'Relaxation returns toward R=1,u=0 within the state domain.');
    }
    const h = 1e-4 * Math.min(p.tauD, p.tauF), a = M.relax(state, h, p), b = M.relax(state, 2 * h, p);
    close((-3 * state.R + 4 * a.R - b.R) / (2 * h), (1 - state.R) / p.tauD, 2e-7, 2e-12);
    close((-3 * state.u + 4 * a.u - b.u) / (2 * h), -state.u / p.tauF, 2e-7, 2e-12);
  }
}

assert.deepEqual(M.eventTimes({count: 4}), [100, 200, 300, 400]); checks++;
assert.deepEqual(M.eventTimes({protocol: 'burst', count: 8, burstSize: 3}), [100, 200, 300, 1400, 1500, 1600, 2700, 2800]); checks++;
assert.deepEqual(M.eventTimes({protocol: 'pause', count: 5}), [100, 200, 1300, 1400, 1500]); checks++;
assert.deepEqual(M.eventTimes({protocol: 'pause', count: 6}), [100, 200, 300, 1400, 1500, 1600]); checks++;
for (const protocol of M.protocols) {
  assert.deepEqual(M.eventTimes({protocol, count: 1}), [100]); checks++;
  assert.deepEqual(M.eventTimes({protocol, gap: 0}), M.eventTimes()); checks++;
}
for (const protocol of M.protocols) for (const count of [1, 2, 7, 40]) {
  const p = {protocol, count, isi: 5, gap: 5000, burstSize: 2}, trial = M.run(p);
  yes(trial.events.length === count && trial.eventTimes.length === count, 'All three models receive exactly the same common spike count.');
  for (let i = 0; i < count; i++) {
    close(trial.events[i].t, trial.eventTimes[i]);
    if (i) yes(trial.eventTimes[i] - trial.eventTimes[i - 1] >= 5, 'Events are strictly ordered; extra gaps add time without replacing isi.');
  }
  close(trial.horizon - trial.eventTimes.at(-1), trial.padding);
  yes(trial.padding >= 500 && trial.padding >= 6 * Math.max(trial.params.tauD, trial.params.tauF), 'The final relaxation interval is explicit.');
}

const fast = M.run({count: 40, isi: 5, tauD: 5000, tauF: 5000}), slow = M.run({count: 40, isi: 1000, tauD: 1, tauF: 1});
yes(fast.events.at(-1).qDepression < fast.events[1].qDepression && fast.events.at(-1).qFacilitation > fast.events[1].qFacilitation, 'Fast repetitive input depresses one model and facilitates the other.');
for (const e of slow.events) { close(e.qStatic, 0.2); close(e.qDepression, 0.2); close(e.qFacilitation, 0.2); }
// Fixed points of the two independent regularly driven affine recurrences.
const steadyParams = {count: 40, U: 0.4}, steady = M.run(steadyParams), last = steady.events.at(-1);
const a = Math.exp(-100 / 800), b = Math.exp(-100 / 200);
close(last.Rbefore, (1 - a) / (1 - 0.6 * a), 2e-10);
close(last.uAfter, 0.4 / (1 - 0.6 * b), 2e-10);
const noPause = M.run({count: 6}), pause = M.run({count: 6, protocol: 'pause', gap: 5000});
for (let i = 0; i < 3; i++) {
  close(pause.events[i].qDepression, noPause.events[i].qDepression);
  close(pause.events[i].qFacilitation, noPause.events[i].qFacilitation);
}
yes(pause.events[3].qDepression > noPause.events[3].qDepression && pause.events[3].qFacilitation < noPause.events[3].qFacilitation, 'A pause reverses the transient changes toward their matched first responses.');
close(pause.events[3].qDepression, 0.2, 0, 0.001); close(pause.events[3].qFacilitation, 0.2, 0, 0.001);

for (const params of [{}, {U: 0}, {U: 1}, {w: 0}, {w: 3, U: 0.9}, {protocol: 'burst', count: 40, isi: 5, gap: 5000, tauD: 1, tauF: 5000}, {protocol: 'pause', tauD: 5000, tauF: 1}]) {
  const trial = M.run(params), p = trial.params;
  close(trial.events[0].qStatic, p.w * p.U); close(trial.events[0].qDepression, p.w * p.U); close(trial.events[0].qFacilitation, p.w * p.U);
  for (const e of trial.events) {
    yes(e.Rbefore >= 0 && e.Rbefore <= 1 && e.Rafter >= 0 && e.Rafter <= 1 && e.uBefore >= 0 && e.uBefore <= 1 && e.uAfter >= 0 && e.uAfter <= 1, 'Bounded state domains are invariant without clipping.');
    yes(e.qDepression >= 0 && e.qDepression <= e.qStatic + 1e-14 && e.qFacilitation >= e.qStatic - 1e-14 && e.qFacilitation <= p.w + 1e-14, 'The pure-model response bounds hold.');
    const before = M.stateAt(e.t, trial, 'before'), after = M.stateAt(e.t, trial, 'after');
    close(before.R, e.Rbefore); close(before.u, e.uBefore); close(after.R, e.Rafter); close(after.u, e.uAfter);
    yes(before.eventIndex === e.index - 1 && after.eventIndex === e.index, 'The side convention records the number of events already applied.');
    yes(trial.points.some(point => point.t === e.t && point.side === 'before') && trial.points.some(point => point.t === e.t && point.side === 'after'), 'Display samples preserve both sides of every event jump.');
    if (p.U === 0 || p.w === 0) yes(e.qStatic === 0 && e.qDepression === 0 && e.qFacilitation === 0, 'Zero first amplitude yields zero responses; a paired-pulse ratio would be undefined.');
    if (p.U === 0) { close(e.Rbefore, 1); close(e.Rafter, 1); close(e.uBefore, 0); close(e.uAfter, 0); }
    if (p.U === 1) { close(e.Rafter, 0); close(e.uAfter, 1); close(e.qFacilitation, p.w); }
  }
  close(trial.points[0].t, 0); close(trial.points.at(-1).t, trial.horizon);
  let previousTime = -1;
  for (const point of trial.points) {
    yes(point.t >= previousTime && point.R >= 0 && point.R <= 1 && point.u >= 0 && point.u <= 1, 'All analytic plot samples are ordered and bounded.');
    const actual = M.stateAt(point.t, trial, point.side);
    close(point.R, actual.R); close(point.u, actual.u); previousTime = point.t;
  }
  const recovered = M.stateAt(trial.horizon, trial), tailBound = Math.exp(-6);
  yes(1 - recovered.R <= tailBound + 1e-14 && recovered.u <= tailBound + 1e-14, 'Six slow time constants bound the remaining end-state displacement.');
}
const gain1 = M.run(), gain3 = M.run({w: 3});
for (let i = 0; i < gain1.events.length; i++) {
  for (const key of ['qStatic', 'qDepression', 'qFacilitation']) close(gain3.events[i][key], 3 * gain1.events[i][key]);
  for (const key of ['Rbefore', 'Rafter', 'uBefore', 'uAfter']) close(gain3.events[i][key], gain1.events[i][key]);
}

const frozen = Object.freeze({...M.defaults}), beforeParams = JSON.stringify(frozen), state = Object.freeze({R: 0.3, u: 0.4}), beforeState = JSON.stringify(state);
M.relax(state, 100, frozen); M.jump(state, frozen); M.eventTimes(frozen); const pure = M.run(frozen);
yes(JSON.stringify(frozen) === beforeParams && JSON.stringify(state) === beforeState, 'Model functions preserve caller parameters and states.');
const secondSnapshot = {...pure.events[1]}; pure.events[0].Rafter = 0;
yes(JSON.stringify(pure.events[1]) === JSON.stringify(secondSnapshot), 'Event records own their history snapshots.');
pure.params.U = 0.9; close(M.defaults.U, 0.2); close(M.run().events[0].qStatic, 0.2);
yes(M.trial === M.run, 'The documented trial alias is identical.');

for (const [key, b] of Object.entries(M.bounds)) for (const endpoint of ['min', 'max']) close(M.validateParams({[key]: b[endpoint]})[key], b[endpoint]);
for (const patch of [{protocol: 'mixed'}, {count: 0}, {count: 41}, {count: 1.5}, {isi: 0}, {gap: -1}, {burstSize: 1}, {burstSize: 2.5}, {w: -1}, {w: 4}, {U: -0.1}, {U: 1.1}, {tauD: 0}, {tauF: Infinity}, {U: '0.2'}, {isi: NaN}, {unknown: 1}]) throws(() => M.run(patch));
for (const value of [null, [], 0, 'bad']) throws(() => M.validateParams(value));
for (const s of [null, [], {R: -0.1, u: 0}, {R: 1, u: 1.1}, {R: NaN, u: 0}, {R: 0.2}]) throws(() => M.jump(s));
for (const dt of [-1, NaN, Infinity, '10']) throws(() => M.relax({R: 0.5, u: 0.5}, dt));
for (const t of [-1, ordinary.horizon + 1, NaN, Infinity]) throws(() => M.stateAt(t, ordinary));
throws(() => M.stateAt(100, ordinary, 'middle')); throws(() => M.stateAt(100, {}));
console.log(JSON.stringify({checks, passed: true, method: 'exact recovery plus algebraic event jumps', defaultSecondDepression: second.qDepression, defaultSecondFacilitation: second.qFacilitation}));
