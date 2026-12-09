/* Invented reversible receptor occupancy kinetics, not fitted olfactory data.
   State order: [unbound, bound-inactive A, active A, bound-inactive B, active B]. */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else if (typeof define === 'function' && define.amd) define([], factory);
  else root.OlfactoryModel = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  'use strict';
  const receptor = (name, EA, EB, eA, eB) => ({name, EA, EB, eA, eB});
  const freeze = value => { Object.freeze(value); for (const item of Object.values(value)) if (item && typeof item === 'object' && !Object.isFrozen(item)) freeze(item); return value; };
  const presets = freeze({
    competition: {cA: 1, cB: 10, kineticScale: 1, receptors: [receptor('R1', 1, 1, 0.9, 0.1), receptor('R2', 2, 0.5, 0.3, 0.85), receptor('R3', 0.3, 8, 0.75, 0.4), receptor('R4', 10, 2, 0.15, 0.65)]},
    concentration: {cA: 0.2, cB: 0.2, kineticScale: 1, receptors: [receptor('R1', 0.2, 8, 0.8, 0.1), receptor('R2', 1, 1, 0.6, 0.7), receptor('R3', 10, 0.3, 0.3, 0.85), receptor('R4', 2, 12, 0.95, 0.4)]},
    'equal-efficacy': {cA: 1, cB: 1, kineticScale: 1, receptors: [1, 2, 0.5, 5].map((E, i) => receptor('R' + (i + 1), E, E, 0.9, 0.9))}
  });
  const defaults = presets.competition;
  const bounds = freeze({cA: {min: 0, max: 20}, cB: {min: 0, max: 20}, kineticScale: {min: 0.1, max: 10},
    EA: {min: 0.1, max: 20}, EB: {min: 0.1, max: 20}, eA: {min: 0, max: 0.95}, eB: {min: 0, max: 0.95}});
  const edges = Object.freeze([1, 3, 5]), horizon = 8, dimension = 5, terms = 32, stochasticTolerance = 1e-11;
  function finite(value, name) { if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(name + ' must be finite.'); return value; }
  function inRange(value, key) { finite(value, key); const b = bounds[key]; if (value < b.min || value > b.max) throw new RangeError(key + ' must be between ' + b.min + ' and ' + b.max + '.'); return value; }
  function validateReceptor(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Supply a receptor parameter object.');
    for (const key of Object.keys(value)) if (!['name', 'EA', 'EB', 'eA', 'eB'].includes(key)) throw new TypeError('Unknown receptor parameter: ' + key + '.');
    if (typeof value.name !== 'string' || !value.name.trim() || value.name.length > 40) throw new RangeError('Receptor name must contain 1–40 characters.');
    return {name: value.name.trim(), EA: inRange(value.EA, 'EA'), EB: inRange(value.EB, 'EB'), eA: inRange(value.eA, 'eA'), eB: inRange(value.eB, 'eB')};
  }
  function validateParams(values = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Parameters must be an object.');
    for (const key of Object.keys(values)) if (!Object.hasOwn(defaults, key)) throw new TypeError('Unknown parameter: ' + key + '.');
    const p = {...defaults, ...values};
    if (!Array.isArray(p.receptors) || p.receptors.length !== 4) throw new RangeError('Supply exactly four receptor types.');
    return {cA: inRange(p.cA, 'cA'), cB: inRange(p.cB, 'cB'), kineticScale: inRange(p.kineticScale, 'kineticScale'), receptors: p.receptors.map(validateReceptor)};
  }
  function preset(name) { if (!Object.hasOwn(presets, name)) throw new RangeError('Choose competition, concentration, or equal-efficacy preset.'); return validateParams(presets[name]); }
  function normalize(values) {
    if (!Array.isArray(values)) throw new TypeError('Supply a nonnegative vector.');
    let maximum = 0;
    for (const value of values) { finite(value, 'Activation'); if (value < 0) throw new RangeError('Activation must be nonnegative.'); maximum = Math.max(maximum, value); }
    if (maximum === 0) return null;
    const scaled = values.map(value => value / maximum), sum = scaled.reduce((a, b) => a + b, 0);
    return scaled.map(value => value / sum);
  }
  function rates(value, kineticScale = 1) {
    const r = validateReceptor(value), scale = inRange(kineticScale, 'kineticScale');
    const ligand = (E, e) => ({kon: 1 / (E * scale), koff: 1 / ((1 - e) * scale),
      alpha: 10 * e / scale, beta: 10 * (1 - e) / scale, kd: E / (1 - e), E, e});
    return {A: ligand(r.EA, r.eA), B: ligand(r.EB, r.eB),
      units: {concentration: 'micromolar', kon: 'micromolar^-1 second^-1', koff: 'second^-1', alpha: 'second^-1', beta: 'second^-1', kd: 'micromolar', activation: 'dimensionless active receptor fraction'}};
  }
  function equilibriumState(value, cA, cB) {
    const r = validateReceptor(value); inRange(cA, 'cA'); inRange(cB, 'cB');
    const u = cA / r.EA, v = cB / r.EB, p0 = 1 / (1 + u + v);
    return [p0, (1 - r.eA) * u * p0, r.eA * u * p0, (1 - r.eB) * v * p0, r.eB * v * p0];
  }
  function equilibrium(values = {}) {
    const p = validateParams(values), rows = p.receptors.map(r => {
      const u = p.cA / r.EA, v = p.cB / r.EB;
      return {name: r.name, A: r.eA * u / (1 + u), B: r.eB * v / (1 + v),
        mix: (r.eA * u + r.eB * v) / (1 + u + v), kdA: r.EA / (1 - r.eA), kdB: r.EB / (1 - r.eB)};
    });
    return {rows, patterns: {A: normalize(rows.map(r => r.A)), B: normalize(rows.map(r => r.B)), mix: normalize(rows.map(r => r.mix))}};
  }
  function identity() { return Array.from({length: dimension}, (_, i) => Array.from({length: dimension}, (_, j) => Number(i === j))); }
  function multiply(a, b) {
    const out = Array.from({length: dimension}, () => Array(dimension).fill(0));
    for (let i = 0; i < dimension; i++) for (let k = 0; k < dimension; k++) for (let j = 0; j < dimension; j++) out[i][j] += a[i][k] * b[k][j];
    return out;
  }
  function stochasticize(matrix) {
    return matrix.map(row => {
      if (row.some(value => !Number.isFinite(value) || value < 0)) throw new Error('A negative or nonfinite Markov transition was rejected.');
      const sum = row.reduce((a, b) => a + b, 0);
      if (!(sum > 0) || Math.abs(sum - 1) > stochasticTolerance) throw new Error('Transition conservation tolerance was exceeded.');
      // Correct bounded floating-point/truncation roundoff only. No state is
      // clipped and no kinetic parameter is altered by this numerical step.
      return row.map(value => value / sum);
    });
  }
  function generator(value, cA, cB, kineticScale = 1) {
    const r = rates(value, kineticScale); inRange(cA, 'cA'); inRange(cB, 'cB');
    const Q = Array.from({length: dimension}, () => Array(dimension).fill(0));
    Q[0][1] = r.A.kon * cA; Q[1][0] = r.A.koff; Q[1][2] = r.A.alpha; Q[2][1] = r.A.beta;
    Q[0][3] = r.B.kon * cB; Q[3][0] = r.B.koff; Q[3][4] = r.B.alpha; Q[4][3] = r.B.beta;
    for (let i = 0; i < dimension; i++) Q[i][i] = -Q[i].reduce((a, b) => a + b, 0);
    return Q;
  }
  function transition(value, cA, cB, duration, kineticScale = 1) {
    finite(duration, 'Duration'); if (duration < 0 || duration > 1e6) throw new RangeError('Duration must be 0–1000000 seconds.');
    const Q = generator(value, cA, cB, kineticScale);
    if (duration === 0) return identity();
    const lambda = Math.max(...Q.map((row, i) => -row[i]));
    if (lambda === 0) return identity();
    const squarings = Math.max(0, Math.ceil(Math.log2(lambda * duration))), mu = lambda * duration / 2 ** squarings;
    const P = Q.map((row, i) => row.map((q, j) => Number(i === j) + q / lambda));
    let power = identity(), weight = Math.exp(-mu), result = identity().map(row => row.map(value => value * weight));
    // For mu<=1 the omitted Poisson tail after k=32 is below 2e-37.
    // Every retained term is nonnegative; this is not an Euler integrator.
    for (let k = 1; k <= terms; k++) {
      power = multiply(power, P); weight *= mu / k;
      for (let i = 0; i < dimension; i++) for (let j = 0; j < dimension; j++) result[i][j] += weight * power[i][j];
    }
    result = stochasticize(result);
    for (let k = 0; k < squarings; k++) result = stochasticize(multiply(result, result));
    return result;
  }
  function probabilityState(state) {
    if (!Array.isArray(state) || state.length !== dimension || state.some(value => typeof value !== 'number' || !Number.isFinite(value) || value < 0)) throw new TypeError('Supply five finite nonnegative occupancy fractions.');
    const sum = state.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - 1) > stochasticTolerance || !(sum > 0)) throw new RangeError('Occupancy must sum to one.');
    return state.map(value => value / sum);
  }
  function propagate(state, value, cA, cB, duration, kineticScale = 1) {
    const p = probabilityState(state), P = transition(value, cA, cB, duration, kineticScale), out = Array(dimension).fill(0);
    for (let i = 0; i < dimension; i++) for (let j = 0; j < dimension; j++) out[j] += p[i] * P[i][j];
    return probabilityState(out);
  }
  function phaseAt(t, phases, side) {
    return phases.find(phase => side === 'before' ? t > phase.start && t <= phase.end : t >= phase.start && t < phase.end) || (t === 0 ? phases[0] : phases.at(-1));
  }
  function pointAt(t, result, side) {
    const phase = phaseAt(t, result.phases, side), p = result.params;
    const states = t === phase.start ? phase.initialStates.map(state => [...state])
      : p.receptors.map((r, i) => propagate(phase.initialStates[i], r, phase.cA, phase.cB, t - phase.start, p.kineticScale));
    const reference = p.receptors.map(r => { const s = equilibriumState(r, phase.cA, phase.cB); return s[2] + s[4]; });
    return {t, side, phase: phase.name, cA: phase.cA, cB: phase.cB,
      activation: states.map(state => state[2] + state[4]), states, reference};
  }
  function sampleAt(t, result, side = 'after') {
    finite(t, 'Time'); if (side !== 'before' && side !== 'after') throw new RangeError('Choose before or after input side.');
    if (!result || !Array.isArray(result.phases) || !result.params || t < 0 || t > result.horizon) throw new RangeError('Supply a computed run and a time within it.');
    return pointAt(t, result, side);
  }
  function run(values = {}) {
    const params = validateParams(values), eq = equilibrium(params), phases = [
      {name: 'baseline', start: 0, end: 1, cA: 0, cB: 0},
      {name: 'A', start: 1, end: 3, cA: params.cA, cB: 0},
      {name: 'mixture', start: 3, end: 5, cA: params.cA, cB: params.cB},
      {name: 'washout', start: 5, end: 8, cA: 0, cB: 0}];
    let states = params.receptors.map(() => [1, 0, 0, 0, 0]);
    for (const phase of phases) {
      phase.initialStates = states.map(state => [...state]);
      states = params.receptors.map((r, i) => propagate(states[i], r, phase.cA, phase.cB, phase.end - phase.start, params.kineticScale));
    }
    const result = {params, rows: eq.rows, patterns: eq.patterns, points: [], edges: [...edges], horizon, phases,
      method: 'Five-state receptor occupancy CTMC; matrix exponential by positive uniformization with 33 Poisson terms at lambda*dt<=1 and scaling/squaring. Row/state mass rescaling corrects bounded floating-point roundoff only; negative entries or conservation errors above 1e-11 throw. Display samples use exact phase-aligned matrix flow, not Euler steps or interpolation. Kinetic rates and times are invented teaching choices, not fitted assay/sniff data.'};
    for (let k = 0; k <= 160; k++) {
      const t = k / 20;
      if (edges.includes(t)) result.points.push(pointAt(t, result, 'before'));
      result.points.push(pointAt(t, result, 'after'));
    }
    return result;
  }
  return {defaults, bounds, presets, preset, validateParams, normalize, rates, equilibrium, equilibriumState,
    generator, transition, propagate, run, sampleAt, stateAt: sampleAt};
});
