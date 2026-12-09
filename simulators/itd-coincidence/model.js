/* Deterministic teaching model: exponentially decaying EPSCs drive one linear
 * membrane. All times are microseconds; voltages and currents are arbitrary.
 * This is not a fitted MSO model or an integrate-and-fire neuron.
 */
(function (root) {
  'use strict';
  const defaults = Object.freeze({itd: 200, dL: 300, dR: 100, tauM: 200, tauS: 50});
  const bounds = Object.freeze({
    itd: Object.freeze({min: -600, max: 600}),
    dL: Object.freeze({min: 0, max: 1000}),
    dR: Object.freeze({min: 0, max: 1000}),
    tauM: Object.freeze({min: 20, max: 2000}),
    tauS: Object.freeze({min: 50, max: 50})
  });
  const THRESHOLD = 1.5;
  const BASE_ARRIVAL = 500;
  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${name} must be finite.`);
    return value;
  }
  function validateParams(values = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Parameters must be an object.');
    for (const name of Object.keys(values)) {
      if (!Object.prototype.hasOwnProperty.call(defaults, name)) throw new TypeError(`Unknown parameter: ${name}`);
    }
    const p = {...defaults, ...values};
    for (const name of Object.keys(defaults)) {
      finite(p[name], name);
      if (p[name] < bounds[name].min || p[name] > bounds[name].max) {
        throw new RangeError(`${name} must be between ${bounds[name].min} and ${bounds[name].max}.`);
      }
    }
    return p;
  }
  function arrivalTimes(values = {}) {
    const p = validateParams(values);
    const tL = BASE_ARRIVAL + Math.max(0, -p.itd);
    const tR = BASE_ARRIVAL + Math.max(0, p.itd);
    return {tL, tR, aL: tL + p.dL, aR: tR + p.dR,
      mismatch: p.itd + p.dR - p.dL, compensation: p.dL - p.dR};
  }
  function constants(tauM, tauS) {
    finite(tauM, 'tauM'); finite(tauS, 'tauS');
    if (tauM <= 0 || tauS <= 0) throw new RangeError('Time constants must be positive.');
    const delta = (tauM - tauS) / tauS;
    const ratio = tauM / tauS;
    if (!Number.isFinite(delta) || !Number.isFinite(ratio) || ratio === 0) {
      throw new RangeError('The time-constant ratio exceeds the numerical range.');
    }
    // log1p is important when tauM and tauS are almost equal.
    const q = delta === 0 ? 1 : Math.log1p(delta) / delta;
    const peakLatency = tauM * q;
    const currentAmplitude = ratio * Math.exp(q);
    return {tauM, tauS, peakLatency, currentAmplitude, slow: Math.max(tauM, tauS)};
  }
  function helperConstants(tauM, tauS) {
    if (tauM && typeof tauM === 'object') {
      const p = validateParams(tauM);
      return constants(p.tauM, p.tauS);
    }
    return constants(tauM === undefined ? defaults.tauM : tauM,
      tauS === undefined ? defaults.tauS : tauS);
  }
  function normalization(values = {}) {
    const p = validateParams(values);
    const c = constants(p.tauM, p.tauS);
    return {currentAmplitude: c.currentAmplitude, singleEarPeak: 1, peakLatency: c.peakLatency,
      assumption: 'Current amplitude is rescaled with the membrane time constant so each isolated ear produces a peak EPSP of 1.'};
  }
  function kernelWith(s, c) {
    if (s <= 0) return 0;
    const z = -s * Math.abs(c.tauM - c.tauS) / (c.tauM * c.tauS);
    // Factoring out the slower exponential keeps the exponent in expm1
    // nonpositive on either side of tauM=tauS; the equal-tau limit is exact.
    const exprel = z === 0 ? 1 : Math.expm1(z) / z;
    const value = c.currentAmplitude * (s / c.tauM) * Math.exp(-s / c.slow) * exprel;
    if (!Number.isFinite(value)) throw new RangeError('Kernel evaluation exceeds the numerical range.');
    return value;
  }
  function currentWith(s, c) { return s < 0 ? 0 : c.currentAmplitude * Math.exp(-s / c.tauS); }
  function kernel(s, tauM, tauS) { finite(s, 'Elapsed time'); return kernelWith(s, helperConstants(tauM, tauS)); }
  function current(s, tauM, tauS) { finite(s, 'Elapsed time'); return currentWith(s, helperConstants(tauM, tauS)); }
  function evaluator(values = {}) {
    const p = validateParams(values), a = arrivalTimes(p), c = constants(p.tauM, p.tauS);
    const at = t => {
      const vL = kernelWith(t - a.aL, c), vR = kernelWith(t - a.aR, c);
      return {t, iL: currentWith(t - a.aL, c), iR: currentWith(t - a.aR, c), vL, vR, v: vL + vR};
    };
    return {p, a, c, at};
  }
  function responseAt(t, values = {}) { finite(t, 'Time'); return evaluator(values).at(t); }
  function bisectIncreasing(fn, low, high, target) {
    for (let i = 0; i < 70 && high - low > 1e-9; i++) {
      const middle = low + (high - low) / 2;
      if (fn(middle) < target) low = middle; else high = middle;
    }
    return (low + high) / 2;
  }
  function peakFor(e) {
    const later = Math.max(e.a.aL, e.a.aR);
    if (e.a.aL === e.a.aR) return {t: later + e.c.peakLatency, value: 2};
    // After the second arrival, dV/dt=(iL+iR-V)/tauM has one zero.
    // It lies before the isolated second EPSP peak; any earlier single-ear
    // peak is <=1, whereas the combined post-arrival maximum is >=1.
    let low = later, high = later + e.c.peakLatency;
    for (let i = 0; i < 70 && high - low > 1e-9; i++) {
      const middle = low + (high - low) / 2;
      const point = e.at(middle);
      if (point.iL + point.iR - point.v > 0) low = middle; else high = middle;
    }
    const t = (low + high) / 2;
    return {t, value: Math.min(2, e.at(t).v)};
  }
  function peakResponse(values = {}) { return peakFor(evaluator(values)); }
  function crossingFor(e, threshold, peak) {
    finite(threshold, 'Threshold');
    if (threshold <= 0) throw new RangeError('Threshold must be positive.');
    if (peak.value < threshold) return null;
    const earlier = Math.min(e.a.aL, e.a.aR), later = Math.max(e.a.aL, e.a.aR);
    // This also supports diagnostic thresholds below 1 without missing an
    // earlier single-ear crossing. The teaching interface fixes threshold=1.5.
    if (threshold <= 1 && earlier < later) {
      const firstHigh = Math.min(later, earlier + e.c.peakLatency);
      if (e.at(firstHigh).v >= threshold) return bisectIncreasing(t => e.at(t).v, earlier, firstHigh, threshold);
    }
    if (e.at(later).v >= threshold) return later;
    return bisectIncreasing(t => e.at(t).v, later, peak.t, threshold);
  }
  function thresholdCrossing(values = {}, threshold = THRESHOLD) {
    const e = evaluator(values);
    return crossingFor(e, threshold, peakFor(e));
  }
  function trial(values = {}) {
    const e = evaluator(values), {p, a, c} = e;
    const peak = peakFor(e), crossing = crossingFor(e, THRESHOLD, peak);
    const horizon = Math.max(a.aL, a.aR) + 8 * c.slow;
    const times = new Set([0, a.tL, a.tR, a.aL, a.aR, peak.t, horizon]);
    if (crossing !== null) times.add(crossing);
    // Dense samples resolve EPSC onset/peak; progressively wider samples
    // represent the long exponential tail. Values use the exact solution.
    const small = Math.min(p.tauM, p.tauS);
    for (const arrival of [a.aL, a.aR]) {
      let age = 0;
      while (arrival + age < horizon) {
        times.add(arrival + age);
        const step = age < 6 * small ? small / 12 : Math.max(small / 12, age / 80);
        age += step;
      }
    }
    const points = [];
    for (const t of [...times].sort((x, y) => x - y)) {
      const point = e.at(t);
      const events = [];
      if (t === a.aL || t === a.aR) {
        const left = {...point};
        if (t === a.aL) left.iL = 0;
        if (t === a.aR) left.iR = 0;
        left.event = 'before synaptic arrival';
        points.push(left);
        events.push('synaptic arrival');
      }
      if (t === a.tL || t === a.tR) events.push('acoustic arrival');
      point.event = events.join('; ');
      points.push(point);
    }
    return {params: p, arrivals: a, points, horizon, peak, crossing, threshold: THRESHOLD,
      normalization: normalization(p)};
  }
  function tuningCurve(values = {}) {
    const p = validateParams(values);
    const curve = [];
    for (let itd = -600; itd <= 600; itd += 10) {
      const peak = peakResponse({...p, itd});
      curve.push({itd, peak: peak.value, tPeak: peak.t, detected: peak.value >= THRESHOLD});
    }
    return curve;
  }
  const api = {defaults, bounds, threshold: THRESHOLD, baseArrival: BASE_ARRIVAL,
    validateParams, arrivalTimes, normalization, kernel, current, responseAt,
    peakResponse, thresholdCrossing, trial, tuningCurve};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ITDModel = api;
})(typeof window === 'undefined' ? globalThis : window);
