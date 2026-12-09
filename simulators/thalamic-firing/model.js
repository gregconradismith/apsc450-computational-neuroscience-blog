/* Smith, Cox, Sherman & Rinzel (2000), IFB Table 1 baseline.
   Density units: ms, mV, microF/cm^2, mS/cm^2, microA/cm^2.
   IT is outward-positive (inward T current is negative). No AP waveform or
   absolute refractory period. Fast-spike resets change V only, preserving h. */
(function(root) {
  'use strict';
  const constants = Object.freeze({C: 2, gL: 0.035, gT: 0.07, VL: -65, Vh: -60,
    Vthreshold: -35, Vreset: -50, VT: 120, tauRecovery: 100, tauInactivation: 20,
    initialV: -55, referenceCurrent: 0.35, postCurrent: 0, postDuration: 100});
  const defaults = Object.freeze({conditioningCurrent: -0.3, conditioningDuration: 160,
    delayCurrent: 0, delayDuration: 10, testCurrent: 0.7, testDuration: 100, initialH: 0, tCurrent: true});
  const bounds = Object.freeze(Object.fromEntries(Object.entries({conditioningCurrent: [-1, 0],
    conditioningDuration: [0, 600], delayCurrent: [-1, 1], delayDuration: [0, 300],
    testCurrent: [0, 2], testDuration: [1, 300], initialH: [0, 1]}).map(([key, pair]) => [key, Object.freeze({min: pair[0], max: pair[1]})])));
  const solverDefaults = Object.freeze({maxStep: 1, toleranceScale: 1}), stepLimit = 30000;
  const modes = Object.freeze(['conditioned', 'reference']);
  function finite(value, name) { if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(name + ' must be a finite number.'); return value; }
  function validateParams(values = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Parameters must be an object.');
    for (const key of Object.keys(values)) if (!Object.hasOwn(defaults, key)) throw new TypeError('Unknown parameter: ' + key + '.');
    const p = {...defaults, ...values};
    for (const [key, b] of Object.entries(bounds)) { finite(p[key], key); if (p[key] < b.min || p[key] > b.max) throw new RangeError(key + ' must be between ' + b.min + ' and ' + b.max + '.'); }
    if (typeof p.tCurrent !== 'boolean') throw new TypeError('tCurrent must be true or false.');
    return p;
  }
  function options(values = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Solver options must be an object.');
    for (const key of Object.keys(values)) if (!Object.hasOwn(solverDefaults, key)) throw new TypeError('Unknown solver option: ' + key + '.');
    const o = {...solverDefaults, ...values}; finite(o.maxStep, 'Maximum step'); finite(o.toleranceScale, 'Tolerance scale');
    if (o.maxStep < 0.001 || o.maxStep > 1 || o.toleranceScale < 0.01 || o.toleranceScale > 10) throw new RangeError('maxStep must be 0.001–1 ms; toleranceScale must be 0.01–10.');
    return o;
  }
  function makePhases(p) {
    const c = p.conditioningDuration, d = c + p.delayDuration, e = d + p.testDuration;
    return [{name: 'conditioning', start: 0, end: c}, {name: 'delay', start: c, end: d},
      {name: 'test', start: d, end: e}, {name: 'post', start: e, end: e + constants.postDuration}];
  }
  function phaseAt(t, phases, side) {
    for (const phase of phases) if (phase.end > phase.start && (side === 'before' ? t > phase.start && t <= phase.end : t >= phase.start && t < phase.end)) return phase.name;
    return t === 0 && side === 'before' ? 'initial' : 'post';
  }
  function applied(phase, p, mode) {
    if (phase === 'conditioning') return mode === 'conditioned' ? p.conditioningCurrent : constants.referenceCurrent;
    if (phase === 'delay') return p.delayCurrent;
    if (phase === 'test') return p.testCurrent;
    return phase === 'initial' ? constants.referenceCurrent : constants.postCurrent;
  }
  function hRelax(h, duration, m) {
    finite(h, 'Availability'); finite(duration, 'Duration');
    if (h < 0 || h > 1 || duration < 0 || (m !== 0 && m !== 1)) throw new RangeError('Availability must be 0–1, duration nonnegative, and branch m zero or one.');
    return m ? h * Math.exp(-duration / constants.tauInactivation)
      : h + (1 - h) * (-Math.expm1(-duration / constants.tauRecovery));
  }
  function derivative(V, h, I, p, m) {
    const IT = p.tCurrent ? constants.gT * m * h * (V - constants.VT) : 0;
    return (I - constants.gL * (V - constants.VL) - IT) / constants.C;
  }
  function boundaryBranch(V, h, I, m, tCurrent = true) {
    finite(V, 'Voltage'); finite(h, 'Availability'); finite(I, 'Applied current');
    if (h < 0 || h > 1 || (m !== 0 && m !== 1) || typeof tCurrent !== 'boolean') throw new RangeError('Choose bounded availability, branch zero/one, and a boolean T-current intervention.');
    if (V !== constants.Vh) return m;
    const slope = derivative(V, h, I, {tCurrent}, m);
    // At zero slope, h can only stay constant (h=0) or lose inward drive
    // (h>0) on the active branch. Neither licenses remaining active below Vh.
    if (m === 1 && slope <= 0) return 0;
    if (m === 0 && slope > 0) return 1;
    return m;
  }
  function exactVoltage(V, I, dt) {
    const equilibrium = constants.VL + I / constants.gL, tau = constants.C / constants.gL;
    return V + (equilibrium - V) * (-Math.expm1(-dt / tau));
  }
  function rk4(V, h, I, dt, p) {
    const a = derivative(V, h, I, p, 1), hHalf = hRelax(h, dt / 2, 1), hEnd = hRelax(h, dt, 1),
      b = derivative(V + dt * a / 2, hHalf, I, p, 1),
      c = derivative(V + dt * b / 2, hHalf, I, p, 1), d = derivative(V + dt * c, hEnd, I, p, 1);
    return V + dt * (a + 2 * b + 2 * c + d) / 6;
  }
  function doubled(V, h, I, dt, p) {
    const full = rk4(V, h, I, dt, p), half = rk4(rk4(V, h, I, dt / 2, p), hRelax(h, dt / 2, 1), I, dt / 2, p);
    return {V: half + (half - full) / 15, error: Math.abs(half - full) / 15};
  }
  function flow(segment, t, p) {
    if (t === segment.start) return {V: segment.Vstart, h: segment.hStart};
    if (t === segment.end) return {V: segment.Vend, h: segment.hEnd};
    const dt = t - segment.start;
    return {V: segment.kind === 'exact' ? exactVoltage(segment.Vstart, segment.Iapp, dt)
      : doubled(segment.Vstart, segment.hStart, segment.Iapp, dt, p).V,
      h: hRelax(segment.hStart, dt, segment.m)};
  }
  function bisect(a, b, fn) {
    for (let i = 0; i < 55 && b - a > 1e-10; i++) { const middle = (a + b) / 2; if (fn(middle) >= 0) b = middle; else a = middle; }
    return b;
  }
  function point(t, V, h, m, Iapp, phase, side = 'after', event = '') {
    return {t, V, h, m, Iapp, IT: 0, inwardT: 0, phase, side, event};
  }
  function withCurrent(q, p) {
    const IT = p.tCurrent ? constants.gT * q.m * q.h * (q.V - constants.VT) : 0;
    return {...q, IT, inwardT: -IT};
  }
  function trial(p, mode, phases, o) {
    const horizon = phases.at(-1).end, boundaries = [...new Set(phases.map(q => q.end).filter(t => t > 0))].sort((a, b) => a - b);
    const segments = [], events = [], points = [], spikes = [];
    const solver = {acceptedSteps: 0, rejectedSteps: 0, exactSteps: 0, maxErrorNorm: 0, stepLimit, options: {...o}};
    let V = constants.initialV, h = p.initialH, m = 1, t = 0, proposed = o.maxStep;
    const addPoint = (side, event, phase = phaseAt(t, phases, side), I = applied(phase, p, mode)) => points.push(withCurrent(point(t, V, h, m, I, phase, side, event), p));
    function event(type, nextV, nextM, phase = phaseAt(t, phases, 'after'), I = applied(phase, p, mode)) {
      addPoint('before', type, phase, I);
      const record = {t, type, Vbefore: V, Vafter: nextV, hBefore: h, hAfter: h, mBefore: m, mAfter: nextM, Ibefore: I, Iafter: I, phaseBefore: phase, phaseAfter: phase};
      V = nextV; m = nextM; events.push(record); if (type === 'spike') spikes.push(record);
      addPoint('after', type, phase, I);
    }
    addPoint('before', 'initial'); addPoint('after', 'input');
    events.push({t: 0, type: 'input', Vbefore: V, Vafter: V, hBefore: h, hAfter: h, mBefore: m, mAfter: m,
      Ibefore: constants.referenceCurrent, Iafter: applied(phaseAt(0, phases, 'after'), p, mode),
      phaseBefore: 'initial', phaseAfter: phaseAt(0, phases, 'after')});
    for (const end of boundaries) {
      const phase = phaseAt(t, phases, 'after'), I = applied(phase, p, mode);
      while (t < end) {
        if (solver.acceptedSteps + solver.rejectedSteps + events.length >= stepLimit) throw new Error('The bounded IFB integration/event limit was reached.');
        // Equality uses the outgoing branch of a crossing. At stationary
        // equality, the below branch is retained. No epsilon hysteresis/reset.
        const outgoing = boundaryBranch(V, h, I, m, p.tCurrent);
        if (outgoing !== m) {
          event(m ? 'deactivation' : 'activation', V, outgoing, phase, I); continue;
        }
        const kind = m === 0 || !p.tCurrent || h === 0 ? 'exact' : 'rk4';
        const tau = constants.C / (constants.gL + (p.tCurrent ? constants.gT * m * h : 0));
        const dt = Math.min(proposed, o.maxStep, tau / 4, constants.tauInactivation / 4, end - t), finish = dt === end - t ? end : t + dt, actualDt = finish - t;
        if (!(actualDt > 0)) throw new Error('A positive IFB integration step could not be represented.');
        const result = kind === 'exact' ? {V: exactVoltage(V, I, actualDt), error: 0} : doubled(V, h, I, actualDt, p);
        const norm = result.error / (o.toleranceScale * (1e-9 + 1e-10 * Math.max(Math.abs(V), Math.abs(result.V))));
        if (!Number.isFinite(result.V) || !Number.isFinite(norm)) throw new Error('A nonfinite IFB candidate was rejected.');
        if (norm > 1) { solver.rejectedSteps++; proposed = actualDt * Math.max(0.1, 0.9 * norm ** -0.2); if (proposed < 1e-8) throw new Error('Required IFB step became too small.'); continue; }
        const segment = {start: t, end: finish, Vstart: V, Vend: result.V, hStart: h, hEnd: hRelax(h, actualDt, m), m, Iapp: I, phase, kind};
        let eventType = null, eventTime = finish;
        if (m === 0 && result.V >= constants.Vh && V < constants.Vh) {
          eventTime = bisect(t, finish, time => flow(segment, time, p).V - constants.Vh); eventType = 'activation';
        } else if (m === 1) {
          let peakTime = finish, peakV = result.V;
          if (derivative(V, h, I, p, 1) > 0 && derivative(result.V, segment.hEnd, I, p, 1) < 0) {
            peakTime = bisect(t, finish, time => { const q = flow(segment, time, p); return -derivative(q.V, q.h, I, p, 1); });
            peakV = flow(segment, peakTime, p).V;
          }
          if (V < constants.Vthreshold && peakV >= constants.Vthreshold) {
            eventTime = bisect(t, peakTime, time => flow(segment, time, p).V - constants.Vthreshold); eventType = 'spike';
          } else if (result.V <= constants.Vh && V > constants.Vh) {
            eventTime = bisect(t, finish, time => constants.Vh - flow(segment, time, p).V); eventType = 'deactivation';
          }
        }
        const accepted = flow(segment, eventTime, p);
        segment.end = eventTime; segment.Vend = eventType === 'spike' ? constants.Vthreshold : eventType ? constants.Vh : accepted.V; segment.hEnd = accepted.h;
        if (!(segment.end > segment.start)) throw new Error('A zero-duration IFB propagation was rejected.');
        segments.push(segment); solver.acceptedSteps++; if (kind === 'exact') solver.exactSteps++;
        solver.maxErrorNorm = Math.max(solver.maxErrorNorm, norm);
        t = eventTime; V = segment.Vend; h = segment.hEnd;
        if (eventType) event(eventType, eventType === 'spike' ? constants.Vreset : V, eventType === 'deactivation' ? 0 : 1, phase, I);
        else addPoint(t === end ? 'before' : 'after', t === end ? 'input' : '', phase, I);
        proposed = Math.min(o.maxStep, actualDt * (norm === 0 ? 2 : Math.min(2, Math.max(0.2, 0.9 * norm ** -0.2))));
      }
      const nextPhase = phaseAt(t, phases, 'after'), nextI = applied(nextPhase, p, mode);
      events.push({t, type: 'input', Vbefore: V, Vafter: V, hBefore: h, hAfter: h, mBefore: m, mAfter: m,
        Ibefore: I, Iafter: nextI, phaseBefore: phase, phaseAfter: nextPhase});
      addPoint('after', 'input', nextPhase, nextI);
    }
    const result = {mode, params: {...p}, constants, phases: phases.map(q => ({...q})), horizon, points, segments, events, spikes, spikeTimes: spikes.map(q => q.t), solver};
    const test = phases.find(q => q.name === 'test');
    result.metrics = testMetrics(result, test);
    return result;
  }
  function sampleAt(t, trial, side = 'after') {
    finite(t, 'Time'); if (side !== 'before' && side !== 'after') throw new RangeError('Choose before or after event side.');
    if (!trial || !Array.isArray(trial.points) || !Array.isArray(trial.segments)) throw new TypeError('Supply a computed trial.');
    if (t < 0 || t > trial.horizon) throw new RangeError('Time must lie within the trial.');
    let low = 0, high = trial.points.length;
    while (low < high) { const middle = Math.floor((low + high) / 2); if (trial.points[middle].t < t) low = middle + 1; else high = middle; }
    if (low < trial.points.length && trial.points[low].t === t) {
      let last = low; while (last + 1 < trial.points.length && trial.points[last + 1].t === t) last++;
      return {...trial.points[side === 'before' ? low : last], side};
    }
    low = 0; high = trial.segments.length - 1;
    while (low < high) { const middle = Math.floor((low + high) / 2); if (trial.segments[middle].end < t) low = middle + 1; else high = middle; }
    const s = trial.segments[low], q = flow(s, t, trial.params);
    return withCurrent(point(t, q.V, q.h, s.m, s.Iapp, s.phase, side), trial.params);
  }
  function testMetrics(trial, window) {
    if (!trial || !Array.isArray(trial.spikes) || !window) throw new TypeError('Supply a trial and measurement window.');
    finite(window.start, 'Window start'); finite(window.end, 'Window end');
    if (window.start < 0 || window.end <= window.start || window.end > trial.horizon) throw new RangeError('Choose a positive-duration window within the trial.');
    const spikes = trial.spikes.filter(q => q.t >= window.start && q.t < window.end);
    return {testSpikeCount: spikes.length, firstTestSpike: spikes.length ? spikes[0].t : null,
      firstTestLatency: spikes.length ? spikes[0].t - window.start : null,
      testState: sampleAt(window.start, trial, 'before'), totalSpikes: trial.spikes.length};
  }
  function comparison(values = {}, solverOptions = {}) {
    const params = validateParams(values), o = options(solverOptions), phases = makePhases(params), test = phases.find(q => q.name === 'test');
    return {params: {...params}, constants, phases, testWindow: {start: test.start, end: test.end, convention: '[start,end)'},
      horizon: phases.at(-1).end, trials: Object.fromEntries(modes.map(mode => [mode, trial(params, mode, phases, o)])),
      method: 'Published IFB Table 1 baseline; exact h relaxation on each voltage branch; exact leak-only voltage and adaptive RK4 step-doubling otherwise. Input edges, activation/deactivation and fast-spike resets are separate events. A reset preserves h. Dynamics reaching a threshold at an input edge are processed before the input changes; test counts use timestamps in [start,end), and testState is before any coincident reset.'};
  }
  const api = {constants, defaults, bounds, modes, solverDefaults, validateParams, hRelax, boundaryBranch, comparison, run: comparison, sampleAt, stateAt: sampleAt, testMetrics};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ThalamicModel = api;
})(typeof window === 'undefined' ? globalThis : window);
