/* CN synaptic filtering: three independent phenomenological event models.
   q is a discrete response amplitude in arbitrary units, not a voltage trace.
   The states R and u are abstract model variables, not literal vesicles/Ca. */
(function(root) {
  'use strict';
  const defaults = Object.freeze({protocol: 'regular', count: 10, isi: 100, burstSize: 3,
    gap: 1000, w: 1, U: 0.2, tauD: 800, tauF: 200});
  const protocols = Object.freeze(['regular', 'burst', 'pause']);
  const bounds = Object.freeze({
    count: Object.freeze({min: 1, max: 40}), isi: Object.freeze({min: 5, max: 1000}),
    burstSize: Object.freeze({min: 2, max: 10}), gap: Object.freeze({min: 0, max: 5000}),
    w: Object.freeze({min: 0, max: 3}), U: Object.freeze({min: 0, max: 1}),
    tauD: Object.freeze({min: 1, max: 5000}), tauF: Object.freeze({min: 1, max: 5000})
  });
  const initialState = Object.freeze({R: 1, u: 0});
  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(name + ' must be a finite number.');
    return value;
  }
  function validateParams(values = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Parameters must be an object.');
    for (const key of Object.keys(values)) if (!Object.hasOwn(defaults, key)) throw new TypeError('Unknown parameter: ' + key + '.');
    const p = {...defaults, ...values};
    if (!protocols.includes(p.protocol)) throw new RangeError('Choose regular, burst, or pause protocol.');
    for (const [key, b] of Object.entries(bounds)) {
      finite(p[key], key);
      if (p[key] < b.min || p[key] > b.max) throw new RangeError(key + ' must lie between ' + b.min + ' and ' + b.max + '.');
    }
    if (!Number.isInteger(p.count) || !Number.isInteger(p.burstSize)) throw new RangeError('count and burstSize must be integers.');
    return p;
  }
  function validateState(state) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new TypeError('State must contain R and u.');
    const R = finite(state.R, 'R'), u = finite(state.u, 'u');
    if (R < 0 || R > 1 || u < 0 || u > 1) throw new RangeError('R and u must lie between 0 and 1.');
    return {R, u};
  }
  function relaxValidated(state, dt, p) {
    // expm1 avoids cancellation for a very short interval near recovery.
    return {R: state.R + (1 - state.R) * (-Math.expm1(-dt / p.tauD)),
      u: state.u * Math.exp(-dt / p.tauF)};
  }
  function relax(state, durationMs, values = {}) {
    const s = validateState(state), p = validateParams(values);
    finite(durationMs, 'Recovery duration');
    if (durationMs < 0) throw new RangeError('Recovery duration must be nonnegative.');
    return relaxValidated(s, durationMs, p);
  }
  function jumpValidated(state, p) {
    // Depression releases using R BEFORE depletion. Pure facilitation releases
    // using u AFTER facilitation. These are separate models, not a mixed one.
    const qStatic = p.w * p.U, qDepression = p.w * p.U * state.R;
    const after = {R: (1 - p.U) * state.R, u: state.u + p.U * (1 - state.u)};
    return {before: {...state}, after, state: {...after}, qStatic, qDepression, qFacilitation: p.w * after.u};
  }
  function jump(state, values = {}) { return jumpValidated(validateState(state), validateParams(values)); }
  function eventTimesValidated(p) {
    const times = [], pauseAfter = Math.floor(p.count / 2);
    for (let index = 0; index < p.count; index++) {
      const extraGaps = p.protocol === 'burst' ? Math.floor(index / p.burstSize)
        : p.protocol === 'pause' && p.count > 1 && index >= pauseAfter ? 1 : 0;
      times.push(100 + index * p.isi + extraGaps * p.gap);
    }
    return times;
  }
  function eventTimes(values = {}) { return eventTimesValidated(validateParams(values)); }
  function protocolDescription(p) {
    if (p.protocol === 'regular') return 'First spike at 100 ms; every later spike is separated by isi ms.';
    if (p.protocol === 'burst') return 'First spike at 100 ms; groups contain up to burstSize spikes. Within groups the interval is isi ms; between groups it is isi + gap ms. gap is extra silent time.';
    return p.count === 1 ? 'One spike at 100 ms; no pause boundary is needed.'
      : 'First spike at 100 ms; the interval after spike ' + Math.floor(p.count / 2) + ' is isi + gap ms. All other intervals are isi ms. gap is extra silent time.';
  }
  function stateAtValidated(t, trial, side) {
    const events = trial.events;
    // Number of events already applied. Before/after differ only AT an event.
    let low = 0, high = events.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2), event = events[middle];
      if (event.t < t || (side === 'after' && event.t === t)) low = middle + 1;
      else high = middle;
    }
    const last = low ? events[low - 1] : null;
    const state = last ? {R: last.Rafter, u: last.uAfter} : initialState;
    const relaxed = relaxValidated(state, t - (last ? last.t : 0), trial.params);
    return {t, ...relaxed, eventIndex: low, side};
  }
  function stateAt(t, trial, side = 'after') {
    finite(t, 'Time');
    if (!trial || !Array.isArray(trial.events) || !trial.params || !Number.isFinite(trial.horizon)) throw new TypeError('Supply a computed trial.');
    if (side !== 'before' && side !== 'after') throw new RangeError('Choose before or after event side.');
    if (t < 0 || t > trial.horizon) throw new RangeError('Time must lie within the trial.');
    return stateAtValidated(t, trial, side);
  }
  function displayPoints(trial) {
    const {params: p} = trial, points = [stateAtValidated(0, trial, 'after')];
    const ends = [...trial.eventTimes, trial.horizon];
    let start = 0;
    for (let segment = 0; segment < ends.length; segment++) {
      const end = ends[segment], times = new Set([end]);
      for (let i = 1; i < 8; i++) times.add(start + (end - start) * i / 8);
      // Both fast and slow tails receive analytic samples even when a long
      // pause, brief recovery, and disparate time constants share one trial.
      for (const tau of [p.tauD, p.tauF]) for (const multiple of [0.05, 0.1, 0.2, 0.4, 0.7, 1, 1.5, 2, 3, 4, 6]) {
        const t = start + multiple * tau;
        if (t > start && t < end) times.add(t);
      }
      for (const t of [...times].sort((a, b) => a - b)) points.push(stateAtValidated(t, trial, segment < trial.events.length && t === end ? 'before' : 'after'));
      if (segment < trial.events.length) points.push(stateAtValidated(end, trial, 'after'));
      start = end;
    }
    return points;
  }
  function run(values = {}) {
    const params = validateParams(values), times = eventTimesValidated(params), events = [];
    let state = {...initialState}, previousTime = 0;
    for (let i = 0; i < times.length; i++) {
      const before = relaxValidated(state, times[i] - previousTime, params), event = jumpValidated(before, params);
      events.push({index: i + 1, t: times[i], qStatic: event.qStatic, qDepression: event.qDepression,
        qFacilitation: event.qFacilitation, Rbefore: before.R, Rafter: event.after.R,
        uBefore: before.u, uAfter: event.after.u});
      state = event.state; previousTime = times[i];
    }
    const padding = Math.max(500, 6 * Math.max(params.tauD, params.tauF));
    const trial = {params: {...params}, eventTimes: times, events, initialState: {...initialState},
      horizon: times[times.length - 1] + padding, padding, protocolDescription: protocolDescription(params),
      method: 'Exact exponential recovery between events and exact algebraic event jumps; adaptive analytic display samples retain both sides of every jump.'};
    trial.points = displayPoints(trial);
    return trial;
  }
  const api = {defaults, bounds, protocols, initialState, validateParams, relax, jump, eventTimes, stateAt, run, trial: run};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SynapticModel = api;
})(typeof window === 'undefined' ? globalThis : window);
