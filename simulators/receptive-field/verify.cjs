'use strict';
const assert = require('node:assert/strict');
const M = require('./model.js');
let checks = 0;
function close(actual, expected, relative = 1e-10, absolute = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= absolute + relative * Math.abs(expected), `${actual} != ${expected}`); checks++;
}
function yes(value, message) { assert.ok(value, message); checks++; }
function throws(fn) { assert.throws(fn); checks++; }
// Independent adaptive Simpson quadrature; no error function or CDF formula.
function integrate(f, a, b, tolerance = 1e-12) {
  const simpson = (a, b, fa, fm, fb) => (b - a) * (fa + 4 * fm + fb) / 6;
  function recur(a, b, fa, fm, fb, whole, tolerance, depth) {
    const m = (a + b) / 2, leftM = (a + m) / 2, rightM = (m + b) / 2;
    const fl = f(leftM), fr = f(rightM), left = simpson(a, m, fa, fl, fm), right = simpson(m, b, fm, fr, fb), change = left + right - whole;
    if (depth === 0 || Math.abs(change) <= 15 * tolerance) return left + right + change / 15;
    return recur(a, m, fa, fl, fm, left, tolerance / 2, depth - 1) + recur(m, b, fm, fr, fb, right, tolerance / 2, depth - 1);
  }
  const m = (a + b) / 2, fa = f(a), fm = f(m), fb = f(b);
  return recur(a, b, fa, fm, fb, simpson(a, b, fa, fm, fb), tolerance, 22);
}
for (const sigma of [0.3, 1]) {
  const gaussian = x => Math.exp(-x * x / (2 * sigma * sigma)) / (sigma * Math.sqrt(2 * Math.PI));
  close(M.gaussianIntegral(-Infinity, Infinity, sigma), 1);
  close(M.gaussianIntegral(0, Infinity, sigma), 0.5);
  for (const [a, b] of [[-6, -5], [-3, -2.9], [-1.5, -0.01], [-0.2, 0.9], [0, 0.05], [0.3, 0.7], [1.2, 2], [2.9, 3], [5, 6]]) {
    close(M.gaussianIntegral(a, b, sigma), integrate(gaussian, a, b, 1e-14), 1e-9, 2e-13);
    close(M.gaussianIntegral(a, b, sigma), M.gaussianIntegral(-b, -a, sigma));
  }
}
close(M.gaussianIntegral(-Infinity, Infinity, 0.3) - M.gaussianIntegral(-Infinity, Infinity, 1), 0);
for (const x of [0, 0.01, 0.3, 1, 3, 6]) {
  const left = M.kernel(x), right = M.kernel(-x);
  close(left.center, right.center); close(left.surround, right.surround); close(left.total, left.center + left.surround);
}
for (const position of [-3, -0.7, 0, 0.7, 3]) for (const width of [0.1, 1, 6]) {
  const bright = M.generator(position, width, 0.5), dark = M.generator(position, width, -0.5), mirror = M.generator(-position, width, 0.5);
  close(bright.total, bright.center + bright.surround); close(bright.total, mirror.total);
  close(dark.center, -bright.center); close(dark.surround, -bright.surround); close(dark.total, -bright.total);
}
const bright = M.equilibriumAt(0), dark = M.equilibriumAt(0, {contrast: -0.5});
yes(bright.center > 0 && bright.surround < 0 && bright.total > 0, 'Signed ON-center generator.');
yes(bright.rate > 20, 'Bright central bar raises the chosen mean rate.');
close(dark.rate, 0);
yes(M.equilibriumAt(0, {width: 6}).rate < bright.rate, 'Broad bar recruits more surround cancellation.');
for (const u of [-100, -0.21, -0.2, 0, 0.5]) yes(M.rate(u) >= 0, 'Rectified rate stays nonnegative.');

for (const tau of [5, 50, 500]) {
  const p = {...M.defaults, tau}, result = M.trial(p), q = M.generator(0, 1, 0.5);
  for (const t of [0, 499, 500, 501, 750, 1000, 1499, 1500, 1510, result.horizon]) {
    const elapsed = Math.max(0, Math.min(t - 500, 1000));
    const multiplier = (1 - Math.exp(-elapsed / tau)) * Math.exp(-Math.max(0, t - 1500) / tau);
    const sample = M.sampleAt(t, result);
    close(sample.uCenter, q.center * multiplier); close(sample.uSurround, q.surround * multiplier);
    close(sample.u, sample.uCenter + sample.uSurround); close(sample.rate, M.rate(sample.u));
  }
  close(result.initialState[0], 0); close(result.initialState[1], 0);
  yes(M.sampleAt(1400, result).rate > 20, 'Held bright bar is sustained, not intrinsically motion-only.');
  yes(result.peak.value <= bright.rate + 1e-10, 'Finite-duration peak cannot exceed equilibrium.');
  const darkTrial = M.trial({...p, contrast: -0.5});
  close(darkTrial.trough.value, 0);
  yes(darkTrial.points.every(point => point.rate <= 20 + 1e-10), 'Passive offset recovery does not create an excitatory rebound.');
}

// Matched mirrored stimuli include the entire trajectory and blank initial state.
for (const position of [0, 0.8]) {
  const a = M.trial({mode: 'sweep', position, direction: 1}), b = M.trial({mode: 'sweep', position: -position, direction: -1});
  assert.equal(a.points.length, b.points.length); checks++;
  for (let i = 0; i < a.points.length; i += Math.max(1, Math.floor(a.points.length / 50))) {
    close(a.points[i].t, b.points[i].t); close(a.points[i].position, -b.points[i].position);
    close(a.points[i].total, b.points[i].total); close(a.points[i].u, b.points[i].u); close(a.points[i].rate, b.points[i].rate);
  }
}
const unmirroredA = M.trial({mode: 'sweep', position: 0.8, direction: 1});
const unmirroredB = M.trial({mode: 'sweep', position: 0.8, direction: -1});
yes(Math.abs(M.sampleAt(1000, unmirroredA).total - M.sampleAt(1000, unmirroredB).total) > 1e-3, 'Reversing direction alone off-center is not a matched mirror test.');

// Compare sweep RK4 to the independent temporal convolution integral.
const p = {...M.defaults, mode: 'sweep', speed: 6, tau: 20};
const probe = 1028;
const schedule = M.protocol(p);
const convolution = key => integrate(s => {
  const position = p.position + p.direction * (-3 + p.speed * (s - schedule.onset) / 1000);
  return M.generator(position, p.width, p.contrast)[key] * Math.exp(-(probe - s) / p.tau) / p.tau;
}, Math.max(schedule.onset, probe - 40 * p.tau), probe, 1e-12);
const reference = {uCenter: convolution('center'), uSurround: convolution('surround')};
const coarse = M.sampleAt(probe, M.trial(p, {dt: 8})), fine = M.sampleAt(probe, M.trial(p, {dt: 4})), standard = M.sampleAt(probe, M.trial(p));
for (const key of ['uCenter', 'uSurround']) {
  yes(Math.abs(fine[key] - reference[key]) < Math.abs(coarse[key] - reference[key]) / 5, 'Halving RK4 step improves the smooth moving-input solution.');
  close(standard[key], reference[key], 1e-6, 2e-8);
}
yes(M.trial(p).method.includes('RK4') && M.trial().method.includes('Exact held-step'), 'Methods distinguish moving approximation from held exact evolution.');

// Boundary events preserve continuous states and right-continuous stimulus changes.
for (const result of [M.trial(), M.trial({mode: 'sweep'}), M.trial({mode: 'sweep', speed: 0.5, tau: 5})]) {
  close(result.points[0].t, 0); close(result.points.at(-1).t, result.horizon);
  for (const [time, before, after] of [[result.protocol.onset, false, true], [result.protocol.offset, true, false]]) {
    const rows = result.points.filter(point => point.t === time);
    yes(rows.length >= 2, 'Both event limits retained.');
    assert.equal(rows[0].active, before); assert.equal(rows.at(-1).active, after); checks += 2;
    close(rows[0].uCenter, rows.at(-1).uCenter); close(rows[0].uSurround, rows.at(-1).uSurround);
    close(M.sampleAt(time, result).total, rows.at(-1).total);
  }
  yes(result.points.every((point, i) => i === 0 || point.t >= result.points[i - 1].t), 'Ordered timestamps.');
  yes(result.points.every(point => Object.values(point).filter(value => typeof value === 'number').every(Number.isFinite)), 'All samples finite.');
  close(result.peak.value, Math.max(...result.points.map(point => point.rate)));
  close(result.trough.value, Math.min(...result.points.map(point => point.rate)));
  assert.equal(result.peak.kind, 'sampled'); checks++;
  yes(result.points.length < 20000, 'Bounded full-trial sample count.');
}
const scheduleSlow = M.protocol({mode: 'sweep', speed: 0.5, tau: 500, position: 1, direction: -1});
close(scheduleSlow.duration, 12000); close(scheduleSlow.startPosition, 4); close(scheduleSlow.endPosition, -2);
close(scheduleSlow.horizon, 15500);
const scan = M.scan({position: 0.123});
yes(scan.some(point => point.position === 0.123), 'Reference marker position retained in the equilibrium scan.');
close(scan[0].position, -6); close(scan.at(-1).position, 6);
yes(scan.every(point => point.rate >= 0), 'Equilibrium rates nonnegative.');

// Check each displayed numeric boundary with both protocol types.
for (const mode of M.modes) for (const [key, limit] of Object.entries(M.bounds)) for (const value of [limit.min, limit.max]) {
  const result = M.trial({mode, [key]: value});
  yes(result.points.every(point => Number.isFinite(point.rate)), `${mode} ${key}=${value} finite.`);
}
for (const patch of [{mode: 'other'}, {position: 4}, {width: 0}, {contrast: 2}, {tau: 0}, {speed: -1}, {direction: 0}, {position: NaN}, {tau: Infinity}, {toString: 1}]) throws(() => M.validateParams(patch));
throws(() => M.trial({}, {dt: 0})); throws(() => M.sampleAt(-1, M.trial()));
throws(() => M.gaussianIntegral(1, 0, 1));
console.log(JSON.stringify({result: 'passed', checks, defaultGenerator: M.generator(0, 1, 0.5),
  defaultSteadyRate: bright.rate, darkSteadyRate: dark.rate, defaultTrialSamples: M.trial().points.length,
  longestFastTrialSamples: M.trial({mode: 'sweep', speed: 0.5, tau: 5}).points.length,
  convergence: {probeMs: probe, reference, coarse: {uCenter: coarse.uCenter, uSurround: coarse.uSurround}, fine: {uCenter: fine.uCenter, uSurround: fine.uSurround}}}, null, 2));
