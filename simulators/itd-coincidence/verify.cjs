'use strict';
const assert = require('node:assert/strict');
const M = require('./model.js');
let checks = 0;
function close(a, b, relative = 1e-10, absolute = 1e-10) {
  assert.ok(Math.abs(a - b) <= absolute + relative * Math.abs(b), `${a} != ${b}`); checks++;
}
function yes(value, message) { assert.ok(value, message); checks++; }
function throws(fn) { assert.throws(fn); checks++; }
const p = {...M.defaults};

// Acoustic convention and compensation have independent, explicit signs.
const a = M.arrivalTimes(p);
assert.deepEqual(a, {tL: 500, tR: 700, aL: 800, aR: 800, mismatch: 0, compensation: 200}); checks++;
const negative = M.arrivalTimes({...p, itd: -200});
assert.equal(negative.tL, 700); assert.equal(negative.tR, 500); checks += 2;
close(negative.aR - negative.aL, negative.mismatch);
close(M.kernel(-1), 0); close(M.kernel(0), 0);
close(M.current(-1), 0); yes(M.current(0) > 0, 'Current has a right-continuous jump.');

// Every displayed membrane setting has the same isolated-ear peak, by design.
for (const tauM of [20, 49.9999999999, 50, 50.0000000001, 200, 2000]) {
  const q = {...p, tauM};
  const n = M.normalization(q);
  close(M.kernel(n.peakLatency, tauM, 50), 1, 1e-12);
  const aligned = M.peakResponse(q);
  close(aligned.value, 2);
  close(aligned.t, 800 + n.peakLatency);
  yes(M.kernel(n.peakLatency - 0.01, tauM, 50) < 1, 'Strictly before the isolated peak.');
  yes(M.kernel(n.peakLatency + 0.01, tauM, 50) < 1, 'Strictly after the isolated peak.');
}
// Equal time constants use the analytic alpha-function limit.
for (const s of [0, 0.1, 10, 50, 100, 500]) {
  const expected = Math.E * s / 50 * Math.exp(-s / 50);
  close(M.kernel(s, 50, 50), expected, 1e-12);
  close(M.kernel(s, 50 - 1e-10, 50), expected, 1e-10);
  close(M.kernel(s, 50 + 1e-10, 50), expected, 1e-10);
}

// Original ODE integrated independently with RK4, splitting at arrival events.
function rk4(y, tauM, h) {
  const f = q => [-q[0] / 50, -q[1] / 50, (-q[2] + q[0] + q[1]) / tauM];
  const add = (a, b, scale) => a.map((v, i) => v + scale * b[i]);
  const A = f(y), B = f(add(y, A, h / 2)), C = f(add(y, B, h / 2)), D = f(add(y, C, h));
  return y.map((v, i) => v + h * (A[i] + 2 * B[i] + 2 * C[i] + D[i]) / 6);
}
function integrate(q, until, dt) {
  const arrival = M.arrivalTimes(q), gain = M.normalization(q).currentAmplitude;
  const events = [...new Set([arrival.aL, arrival.aR])].sort((x, y) => x - y);
  let y = [0, 0, 0], t = 0, index = 0;
  while (t < until) {
    if (index < events.length && t === events[index]) {
      if (t === arrival.aL) y[0] += gain;
      if (t === arrival.aR) y[1] += gain;
      index++;
    }
    const boundary = index < events.length ? Math.min(until, events[index]) : until;
    const h = Math.min(dt, boundary - t);
    y = rk4(y, q.tauM, h);
    t = h === boundary - t ? boundary : t + h;
  }
  if (index < events.length && t === events[index]) {
    if (t === arrival.aL) y[0] += gain;
    if (t === arrival.aR) y[1] += gain;
  }
  return y;
}
for (const tauM of [20, 50, 200, 2000]) {
  const q = {...p, tauM, itd: 275};
  const end = Math.max(M.arrivalTimes(q).aL, M.arrivalTimes(q).aR) + 211;
  const exact = M.responseAt(end, q), coarse = integrate(q, end, 2), fine = integrate(q, end, 1);
  close(fine[0], exact.iL, 1e-7); close(fine[1], exact.iR, 1e-7); close(fine[2], exact.v, 1e-7);
  yes(Math.abs(fine[2] - exact.v) < Math.abs(coarse[2] - exact.v), 'Halving RK4 step reduces error.');
}

// Mirror ears, translate both internal delays, and shift relative delay symmetrically.
const q = {...p, itd: 137, dL: 281, dR: 82, tauM: 77};
const mirror = {...q, itd: -q.itd, dL: q.dR, dR: q.dL};
for (const t of [0, 500, 700, 800, 1000, 1600]) {
  const left = M.responseAt(t, q), right = M.responseAt(t, mirror);
  close(left.vL, right.vR); close(left.iL, right.iR); close(left.v, right.v);
}
const shifted = {...q, dL: q.dL + 100, dR: q.dR + 100};
close(M.peakResponse(shifted).value, M.peakResponse(q).value);
close(M.peakResponse(shifted).t, M.peakResponse(q).t + 100);
for (const t of [700, 900, 1200]) close(M.responseAt(t + 100, shifted).v, M.responseAt(t, q).v);
close(M.peakResponse({...p, itd: 100}).value, M.peakResponse({...p, itd: 300}).value);

// Peaks are continuous-time extrema, not maxima selected from the drawing grid.
for (const itd of [-600, -251.7, 0, 199.99, 200, 200.01, 361.5, 600]) {
  const q = {...p, itd}; const peak = M.peakResponse(q);
  const point = M.responseAt(peak.t, q);
  close(point.v, peak.value, 1e-12);
  close(point.iL + point.iR, point.v, 1e-9);
  yes(M.responseAt(peak.t - 0.1, q).v <= peak.value + 1e-12, 'Before maximum.');
  yes(M.responseAt(peak.t + 0.1, q).v <= peak.value + 1e-12, 'After maximum.');
}
const broad = M.peakResponse({...p, itd: 300, tauM: 2000}).value;
const narrow = M.peakResponse({...p, itd: 300, tauM: 20}).value;
yes(broad > narrow, 'A broader normalized EPSP tolerates larger mismatch.');

// Operational threshold crossing has the correct amplitude and earliest time.
for (const itd of [-600, 0, 137, 200, 400, 600]) {
  const q = {...p, itd}; const crossing = M.thresholdCrossing(q), peak = M.peakResponse(q);
  assert.equal(crossing !== null, peak.value >= 1.5); checks++;
  if (crossing !== null) {
    close(M.responseAt(crossing, q).v, 1.5, 1e-10);
    yes(M.responseAt(crossing - 0.01, q).v < 1.5, 'This is the rising crossing.');
  }
}
const lowCrossing = M.thresholdCrossing({...p, itd: 600}, 0.5);
yes(lowCrossing < Math.max(M.arrivalTimes({...p, itd: 600}).aL, M.arrivalTimes({...p, itd: 600}).aR), 'Low diagnostic threshold detects an earlier single-ear event.');

// Drawing samples preserve event limits, peak/crossing times and the complete horizon.
for (const tauM of [20, 50, 2000]) for (const itd of [-600, 0, 200, 600]) {
  const result = M.trial({...p, tauM, itd});
  close(result.points[0].t, 0);
  close(result.points.at(-1).t, result.horizon);
  close(result.horizon, Math.max(result.arrivals.aL, result.arrivals.aR) + 8 * Math.max(tauM, 50));
  yes(result.points.every(point => Object.values(point).filter(v => typeof v === 'number').every(Number.isFinite)), 'Finite trial samples.');
  yes(result.points.every((point, i) => i === 0 || point.t >= result.points[i - 1].t), 'Ordered timestamps.');
  yes(result.points.some(point => point.t === result.peak.t), 'Exact peak retained.');
  if (result.crossing !== null) yes(result.points.some(point => point.t === result.crossing), 'Exact crossing retained.');
  for (const [time, key] of [[result.arrivals.aL, 'iL'], [result.arrivals.aR, 'iR']]) {
    const rows = result.points.filter(point => point.t === time);
    yes(rows.length >= 2, 'Arrival has explicit left/right limits.');
    close(rows[0][key], 0); close(rows.at(-1)[key], result.normalization.currentAmplitude);
    close(rows[0].v, rows.at(-1).v);
  }
  yes(result.points.length < 2000, `Bounded adaptive sample count (${result.points.length}).`);
}

// Tuning curve truthfully shows a maximum at compensation, or outside its plotted range.
const curve = M.tuningCurve(p);
assert.equal(curve.length, 121); checks++;
close(curve[0].itd, -600); close(curve.at(-1).itd, 600);
const best = curve.reduce((a, b) => a.peak > b.peak ? a : b);
close(best.itd, 200); close(best.peak, 2);
const outside = M.tuningCurve({...p, dL: 1000, dR: 0});
close(outside.reduce((a, b) => a.peak > b.peak ? a : b).itd, 600);
yes(Math.max(...outside.map(point => point.peak)) < 2, 'Do not invent an aligned peak inside the plotted range.');
close(M.arrivalTimes({...p, dL: 1000, dR: 0}).compensation, 1000);

// Every corner of the actual controls remains finite and causal.
for (const itd of [-600, 600]) for (const dL of [0, 1000]) for (const dR of [0, 1000]) for (const tauM of [20, 2000]) {
  const q = {...p, itd, dL, dR, tauM};
  const peak = M.peakResponse(q);
  yes(Number.isFinite(peak.value) && peak.value >= 1 && peak.value <= 2, 'Bounded peak at control corner.');
  yes(peak.t >= Math.max(M.arrivalTimes(q).aL, M.arrivalTimes(q).aR), 'Peak follows later arrival.');
}
for (const patch of [{itd: 601}, {dL: -1}, {dR: 1001}, {tauM: 0}, {tauM: 2001}, {tauS: 51}, {itd: NaN}, {dL: Infinity}, {typo: 1}]) throws(() => M.validateParams(patch));
throws(() => M.validateParams({toString: 3}));
throws(() => M.kernel(NaN)); throws(() => M.thresholdCrossing(p, 0));

console.log(JSON.stringify({result: 'passed', checks, defaultArrival: a,
  defaultPeak: M.peakResponse(p), defaultThresholdCrossing: M.thresholdCrossing(p),
  broadMismatchPeak: broad, narrowMismatchPeak: narrow,
  longestTrialSamples: M.trial({...p, tauM: 2000}).points.length}, null, 2));
