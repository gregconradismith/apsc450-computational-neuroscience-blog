/* One passive compartment with two explicitly imposed input streams.
   T is a tectal-input proxy, not a model of vision. No spike waveform/reset.
   Units: V mV, t ms, C nF, conductance microSiemens, current nA. */
(function(root) {
  'use strict';
  const defaults = Object.freeze({C: 1, gL: 0.1, EL: -70, EE: 0, EI: -70, threshold: -50,
    gA: 0.03, gT: 0.04, tA: 20, tT: 25, durationE: 10,
    gIA: 0.015, gIT: 0.015, delayI: 3, tauI: 15, inhibition: true, windowStart: 20, windowEnd: 80});
  const bounds = Object.freeze(Object.fromEntries(Object.entries({C: [0.5, 2], gL: [0.05, 0.2],
    EL: [-80, -55], EE: [-10, 20], EI: [-90, -50], threshold: [-65, -35],
    gA: [0, 0.2], gT: [0, 0.2], tA: [0, 100], tT: [0, 100], durationE: [1, 30],
    gIA: [0, 0.2], gIT: [0, 0.2], delayI: [0, 30], tauI: [1, 100],
    windowStart: [0, 150], windowEnd: [1, 200]}).map(([key, pair]) => [key, Object.freeze({min: pair[0], max: pair[1]})])));
  const modes = Object.freeze(['A', 'T', 'M']);
  const solverDefaults = Object.freeze({maxStep: 2, toleranceScale: 1});
  const maxSteps = 20000;
  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(name + ' must be finite.');
    return value;
  }
  function validateParams(values = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Parameters must be an object.');
    for (const key of Object.keys(values)) if (!Object.hasOwn(defaults, key)) throw new TypeError('Unknown parameter: ' + key + '.');
    const p = {...defaults, ...values};
    for (const [key, b] of Object.entries(bounds)) {
      finite(p[key], key);
      if (p[key] < b.min || p[key] > b.max) throw new RangeError(key + ' must be between ' + b.min + ' and ' + b.max + '.');
    }
    if (typeof p.inhibition !== 'boolean') throw new TypeError('inhibition must be true or false.');
    if (p.windowEnd <= p.windowStart) throw new RangeError('The shared window must end after it starts.');
    return p;
  }
  function validateOptions(values = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Solver options must be an object.');
    for (const key of Object.keys(values)) if (!Object.hasOwn(solverDefaults, key)) throw new TypeError('Unknown solver option: ' + key + '.');
    const o = {...solverDefaults, ...values};
    finite(o.maxStep, 'Maximum step'); finite(o.toleranceScale, 'Tolerance scale');
    if (o.maxStep < 0.001 || o.maxStep > 2 || o.toleranceScale < 0.01 || o.toleranceScale > 10) throw new RangeError('maxStep must be 0.001–2 ms; toleranceScale must be 0.01–10.');
    return o;
  }
  function checkMode(mode) { if (!modes.includes(mode)) throw new RangeError('Choose trial A, T, or M.'); }
  function checkSide(side) { if (side !== 'before' && side !== 'after') throw new RangeError('Choose before or after side.'); }
  function active(t, start, end, side) { return side === 'after' ? t >= start && t < end : t > start && t <= end; }
  function conductances(t, p, mode, side = 'after') {
    const includeA = mode !== 'T', includeT = mode !== 'A';
    const exponential = (onset, amplitude) => !p.inhibition || (side === 'after' ? t < onset : t <= onset) ? 0 : amplitude * Math.exp(-(t - onset) / p.tauI);
    const gA = includeA && active(t, p.tA, p.tA + p.durationE, side) ? p.gA : 0;
    const gT = includeT && active(t, p.tT, p.tT + p.durationE, side) ? p.gT : 0;
    const gIA = includeA ? exponential(p.tA + p.delayI, p.gIA) : 0;
    const gIT = includeT ? exponential(p.tT + p.delayI, p.gIT) : 0;
    const gE = gA + gT, gI = gIA + gIT, G = p.gL + gE + gI;
    return {gA, gT, gIA, gIT, gE, gI, G, tau: p.C / G,
      Vinf: p.EL + (gE * (p.EE - p.EL) + gI * (p.EI - p.EL)) / G};
  }
  function conductancesAt(t, values = {}, mode = 'M', side = 'after') {
    finite(t, 'Time'); checkMode(mode); checkSide(side);
    return conductances(t, validateParams(values), mode, side);
  }
  function rhs(t, V, p, mode, side = 'after') {
    const g = conductances(t, p, mode, side);
    return [(-p.gL * (V - p.EL) + g.gE * (p.EE - V) + g.gI * (p.EI - V)) / p.C, V - p.EL];
  }
  function constantStep(V, area, h, g, p) {
    const fraction = -Math.expm1(-h / g.tau), change = g.Vinf - V;
    return {V: V + change * fraction,
      area: area + (g.Vinf - p.EL) * h + (V - g.Vinf) * g.tau * fraction};
  }
  function rk4(V, area, t, h, p, mode) {
    const a = rhs(t, V, p, mode), b = rhs(t + h / 2, V + h * a[0] / 2, p, mode),
      c = rhs(t + h / 2, V + h * b[0] / 2, p, mode), d = rhs(t + h, V + h * c[0], p, mode, 'before');
    return {V: V + h * (a[0] + 2 * b[0] + 2 * c[0] + d[0]) / 6,
      area: area + h * (a[1] + 2 * b[1] + 2 * c[1] + d[1]) / 6};
  }
  function doubled(V, area, t, h, p, mode) {
    const full = rk4(V, area, t, h, p, mode), first = rk4(V, area, t, h / 2, p, mode),
      half = rk4(first.V, first.area, t + h / 2, h / 2, p, mode);
    return {V: half.V + (half.V - full.V) / 15, area: half.area + (half.area - full.area) / 15,
      errorV: Math.abs(half.V - full.V) / 15, errorArea: Math.abs(half.area - full.area) / 15};
  }
  function flow(segment, time, p, mode) {
    if (time === segment.start) return {V: segment.Vstart, area: segment.areaStart};
    if (time === segment.end) return {V: segment.Vend, area: segment.areaEnd};
    const h = time - segment.start;
    return segment.kind === 'constant' ? constantStep(segment.Vstart, segment.areaStart, h, segment.g, p)
      : doubled(segment.Vstart, segment.areaStart, segment.start, h, p, mode);
  }
  function bisect(a, b, f) {
    for (let i = 0; i < 50 && b - a > 1e-10; i++) {
      const middle = (a + b) / 2;
      if (f(middle) >= 0) b = middle; else a = middle;
    }
    return b;
  }
  function point(t, V, p, mode, side) {
    const g = conductances(t, p, mode, side);
    return {t, V, ...g, side};
  }
  function trialValidated(p, mode, options, horizon, window) {
    const enabled = mode === 'A' ? ['A'] : mode === 'T' ? ['T'] : ['A', 'T'];
    const times = new Set([0, horizon, window.start, window.end]);
    for (const stream of enabled) {
      times.add(p['t' + stream]); times.add(p['t' + stream] + p.durationE);
      if (p.inhibition && p['gI' + stream] > 0) times.add(p['t' + stream] + p.delayI);
    }
    const boundaries = [...times].sort((a, b) => a - b), segments = [], points = [point(0, p.EL, p, mode, 'before'), point(0, p.EL, p, mode, 'after')];
    const areas = new Map([[0, 0]]), solver = {acceptedSteps: 0, rejectedSteps: 0, constantSteps: 0, maxErrorNorm: 0, options: {...options}, stepLimit: maxSteps};
    let V = p.EL, area = 0, peak = {t: 0, value: V}, crossing = V >= p.threshold ? 0 : null, proposed = 0.5;
    for (let index = 1; index < boundaries.length; index++) {
      const end = boundaries[index]; let t = boundaries[index - 1];
      while (t < end) {
        if (solver.acceptedSteps + solver.rejectedSteps >= maxSteps) throw new Error('The bounded integration step limit was reached.');
        const g = conductances(t, p, mode), kind = g.gI === 0 ? 'constant' : 'rk4';
        const cap = Math.min(options.maxStep, 0.25 * g.tau, kind === 'rk4' ? 0.25 * p.tauI : Infinity);
        let h = Math.min(proposed, cap, end - t), nextTime = h === end - t ? end : t + h;
        h = nextTime - t;
        if (!(h > 0)) throw new Error('A positive integration step could not be represented.');
        const result = kind === 'constant' ? constantStep(V, area, h, g, p) : doubled(V, area, t, h, p, mode);
        const toleranceV = options.toleranceScale * (1e-9 + 1e-10 * Math.max(Math.abs(V), Math.abs(result.V)));
        const toleranceArea = options.toleranceScale * (1e-8 + 1e-10 * Math.max(Math.abs(area), Math.abs(result.area)));
        const norm = kind === 'constant' ? 0 : Math.max(result.errorV / toleranceV, result.errorArea / toleranceArea);
        if (!Number.isFinite(result.V) || !Number.isFinite(result.area) || !Number.isFinite(norm)) throw new Error('A nonfinite integration result was rejected.');
        if (norm > 1) {
          solver.rejectedSteps++; proposed = h * Math.max(0.1, 0.9 * norm ** -0.2);
          if (proposed < 1e-8) throw new Error('Required integration step became too small.');
          continue;
        }
        const segment = {start: t, end: nextTime, Vstart: V, Vend: result.V, areaStart: area, areaEnd: result.area, kind, g};
        let localPeak = {t: nextTime, value: result.V};
        const startSlope = rhs(t, V, p, mode)[0], endSlope = rhs(nextTime, result.V, p, mode, 'before')[0];
        // On an event-free interval, the constant excitation and monotonically
        // decaying inhibition yield a monotone instantaneous equilibrium.
        // A rising-then-falling step can contain a peak above BOTH endpoints.
        if (startSlope > 0 && endSlope < 0) {
          const at = bisect(t, nextTime, time => -rhs(time, flow(segment, time, p, mode).V, p, mode)[0]);
          localPeak = {t: at, value: flow(segment, at, p, mode).V};
        }
        if (V > peak.value) peak = {t, value: V};
        if (localPeak.value > peak.value) peak = localPeak;
        if (result.V > peak.value) peak = {t: nextTime, value: result.V};
        if (crossing === null) {
          if (V >= p.threshold) crossing = t;
          else if (localPeak.value >= p.threshold) crossing = bisect(t, localPeak.t, time => flow(segment, time, p, mode).V - p.threshold);
        }
        segments.push(segment); solver.acceptedSteps++; if (kind === 'constant') solver.constantSteps++;
        solver.maxErrorNorm = Math.max(solver.maxErrorNorm, norm);
        V = result.V; area = result.area; t = nextTime;
        points.push(point(t, V, p, mode, t === end ? 'before' : 'after'));
        proposed = Math.min(options.maxStep, h * (norm === 0 ? 2 : Math.min(2, Math.max(0.2, 0.9 * norm ** -0.2))));
      }
      areas.set(end, area); points.push(point(end, V, p, mode, 'after'));
    }
    const integralAbove = areas.get(window.end) - areas.get(window.start), mean = integralAbove / window.duration;
    return {mode, params: {...p}, points, segments, horizon, window: {...window}, mean, meanDepolarization: mean,
      integralAbove, peak, crossing, firstCrossing: crossing, solver};
  }
  function sampleAt(t, trial, side = 'after') {
    finite(t, 'Time'); checkSide(side);
    if (!trial || !Array.isArray(trial.segments) || !trial.params) throw new TypeError('Supply a computed trial.');
    if (t < 0 || t > trial.horizon) throw new RangeError('Time must lie in the trial.');
    if (t === 0) return point(t, trial.params.EL, trial.params, trial.mode, side);
    let low = 0, high = trial.segments.length - 1;
    while (low < high) { const middle = Math.floor((low + high) / 2); if (trial.segments[middle].end < t) low = middle + 1; else high = middle; }
    return point(t, flow(trial.segments[low], t, trial.params, trial.mode).V, trial.params, trial.mode, side);
  }
  function ratio(M, denominator, positiveReference) {
    const defined = denominator !== 0;
    return {defined, value: defined ? M / denominator : null, numerator: M, denominator,
      reason: defined ? null : 'zero denominator', positiveReference,
      interpretationAvailable: defined && positiveReference,
      interpretationReason: positiveReference ? null : 'A and T are not both positive; these signed arithmetic ratios do not by themselves establish positive-response enhancement.'};
  }
  function comparison(values = {}, solverOptions = {}) {
    const params = validateParams(values), options = validateOptions(solverOptions);
    const window = {start: params.windowStart, end: params.windowEnd, duration: params.windowEnd - params.windowStart};
    const lastInput = Math.max(params.tA + params.durationE, params.tT + params.durationE, params.tA + params.delayI, params.tT + params.delayI);
    const horizon = Math.max(window.end, lastInput) + Math.max(100, 8 * Math.max(params.C / params.gL, params.tauI));
    const trials = Object.fromEntries(modes.map(mode => [mode, trialValidated(params, mode, options, horizon, window)]));
    const means = Object.fromEntries(modes.map(mode => [mode, trials[mode].mean])), positiveReference = means.A > 0 && means.T > 0;
    return {params: {...params}, trials, window, means, horizon,
      ratios: {overMax: ratio(means.M, Math.max(means.A, means.T), positiveReference),
        overSum: ratio(means.M, means.A + means.T, positiveReference), positiveReference},
      method: 'Exact constant-conductance propagation; event-aligned adaptive RK4 step-doubling with Richardson correction for decaying inhibition and signed area. Peaks and first crossings are numerically resolved within accepted steps. Passive voltage continues without a spike waveform or reset.'};
  }
  const api = {defaults, bounds, modes, solverDefaults, validateParams, conductancesAt, comparison, run: comparison, sampleAt, stateAt: sampleAt};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MauthnerModel = api;
})(typeof window === 'undefined' ? globalThis : window);
