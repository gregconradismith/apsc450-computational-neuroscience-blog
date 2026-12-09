/* CN pair-based STDP illustration: algebraic timing window, not an ODE.
   Update amplitudes are arbitrary units, not a physiological synaptic weight. */
(function(root) {
  'use strict';
  const defaults = Object.freeze({deltaT: 20, Aplus: 1, Aminus: 1, tauPlus: 20, tauMinus: 20, repeats: 10});
  const bounds = Object.freeze({
    deltaT: Object.freeze({min: -100, max: 100}),
    Aplus: Object.freeze({min: 0.05, max: 3}), Aminus: Object.freeze({min: 0.05, max: 3}),
    tauPlus: Object.freeze({min: 1, max: 100}), tauMinus: Object.freeze({min: 1, max: 100}),
    repeats: Object.freeze({min: 1, max: 100})
  });
  const zeroConvention = 'At deltaT = t_post - t_pre = 0, this illustration defines the pair update as 0. This is a model convention, not a universal empirical rule.';
  const additivityNote = 'Each repetition contributes the same isolated pair update independently. This is not all-pairs spike-train pairing or a bounded synaptic-weight model.';
  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(name + ' must be a finite number.');
    return value;
  }
  function validateParams(values = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Parameters must be an object.');
    for (const key of Object.keys(values)) if (!Object.hasOwn(defaults, key)) throw new TypeError('Unknown parameter: ' + key + '.');
    const p = {...defaults, ...values};
    for (const key of Object.keys(bounds)) {
      finite(p[key], key);
      if (p[key] < bounds[key].min || p[key] > bounds[key].max)
        throw new RangeError(key + ' must lie between ' + bounds[key].min + ' and ' + bounds[key].max + '.');
    }
    if (!Number.isInteger(p.repeats)) throw new RangeError('repeats must be an integer.');
    if (p.deltaT === 0) p.deltaT = 0; // Canonicalize negative zero.
    return p;
  }
  function branch(deltaT) { return deltaT > 0 ? 'potentiation' : deltaT < 0 ? 'depression' : 'zero'; }
  function updateValidated(deltaT, p) {
    if (deltaT > 0) return p.Aplus * Math.exp(-deltaT / p.tauPlus);
    if (deltaT < 0) return -p.Aminus * Math.exp(deltaT / p.tauMinus);
    return 0;
  }
  // An explicit scalar timing argument obeys the same UI domain as params.
  // Absolute pre/post times belong to the UI; only their difference matters.
  function pairUpdate(deltaT, values = {}) {
    const p = validateParams({...validateParams(values), deltaT});
    return updateValidated(p.deltaT, p);
  }
  function evaluate(values = {}) {
    const params = validateParams(values), update = updateValidated(params.deltaT, params);
    return {params, deltaT: params.deltaT, update, branch: branch(params.deltaT),
      repeats: params.repeats, total: params.repeats * update, zeroConvention};
  }
  function curve(values = {}) {
    const params = validateParams(values), step = 0.5, range = {min: bounds.deltaT.min, max: bounds.deltaT.max};
    // Sample strictly on each side of zero and include a selected nongrid lag.
    // One-sided endpoints are separately labeled LIMITS, never actual samples.
    const lags = new Set([params.deltaT]);
    for (let i = 0; i <= (range.max - range.min) / step; i++) lags.add(range.min + i * step);
    const negative = [], positive = [];
    for (const deltaT of [...lags].sort((a, b) => a - b)) {
      if (deltaT === 0) continue;
      const point = {deltaT, update: updateValidated(deltaT, params), branch: branch(deltaT)};
      (deltaT < 0 ? negative : positive).push(point);
    }
    return {negative, positive, zero: {deltaT: 0, update: 0, branch: 'zero'},
      selected: {deltaT: params.deltaT, update: updateValidated(params.deltaT, params), branch: branch(params.deltaT)},
      limits: {
        negative: {deltaT: 0, update: -params.Aminus, kind: 'one-sided limit'},
        positive: {deltaT: 0, update: params.Aplus, kind: 'one-sided limit'}
      }, range, step};
  }
  function run(values = {}) {
    const result = evaluate(values), {params, update, branch: selectedBranch} = result;
    const points = [{pair: 0, count: 0, contribution: 0, cumulative: 0, total: 0}];
    for (let count = 1; count <= params.repeats; count++) {
      // k*update is the algebraic sum of k identical independent contributions.
      // No clipping, weight bounds, normalization or extra cross-pairs are added.
      const total = count * update;
      points.push({pair: count, count, contribution: update, cumulative: total, total});
    }
    return {params: {...params}, pair: {deltaT: params.deltaT, update, branch: selectedBranch},
      points, repeats: params.repeats, total: result.total, pairUpdate: update,
      zeroConvention, additivityNote};
  }
  const api = {defaults, bounds, zeroConvention, additivityNote, validateParams, pairUpdate, evaluate,
    curve, timingCurve: curve, run, repeat: run};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.STDPModel = api;
})(typeof window === 'undefined' ? globalThis : window);
