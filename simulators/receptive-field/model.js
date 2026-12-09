/* CN teaching model: balanced one-dimensional ON-center DoG and a causal
 * first-order temporal filter. Spatial units are arbitrary model units;
 * time is milliseconds and the chosen mean-rate units are spikes/second.
 * This is illustrative filtering, not a fit to frog retinal response classes.
 */
(function (root) {
  'use strict';
  const constants = Object.freeze({sigmaCenter: 0.3, sigmaSurround: 1, baseline: 20, gain: 100});
  const defaults = Object.freeze({mode: 'held', position: 0, width: 1, contrast: 0.5, tau: 50, speed: 3, direction: 1});
  const modes = Object.freeze(['held', 'sweep']);
  const bounds = Object.freeze({
    position: Object.freeze({min: -3, max: 3}), width: Object.freeze({min: 0.1, max: 6}),
    contrast: Object.freeze({min: -1, max: 1}), tau: Object.freeze({min: 5, max: 500}),
    speed: Object.freeze({min: 0.5, max: 6}), direction: Object.freeze({min: -1, max: 1})
  });
  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${name} must be finite.`);
    return value;
  }
  function validateParams(values = {}) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Parameters must be an object.');
    for (const key of Object.keys(values)) {
      if (!Object.prototype.hasOwnProperty.call(defaults, key)) throw new TypeError(`Unknown parameter: ${key}`);
    }
    const p = {...defaults, ...values};
    if (!modes.includes(p.mode)) throw new RangeError('Mode must be held or sweep.');
    for (const key of Object.keys(bounds)) {
      finite(p[key], key);
      if (p[key] < bounds[key].min || p[key] > bounds[key].max) throw new RangeError(`${key} is outside its displayed range.`);
    }
    if (p.direction !== 1 && p.direction !== -1) throw new RangeError('Direction must be +1 or -1.');
    return p;
  }

  // erf/erfc from P(1/2,x^2) and Q(1/2,x^2): a positive gamma series near
  // zero and a convergent continued fraction in the tail. No spatial grid or
  // numerical bar-area quadrature is used by the simulator.
  const SQRT_PI = Math.sqrt(Math.PI);
  function gammaHalfP(x) {
    if (x === 0) return 0;
    let term = 2, sum = term, denominator = 0.5;
    for (let n = 1; n <= 250; n++) {
      denominator += 1; term *= x / denominator; sum += term;
      if (Math.abs(term) <= Math.abs(sum) * 3e-16) return Math.exp(-x) * Math.sqrt(x) / SQRT_PI * sum;
    }
    throw new Error('Gaussian series did not converge.');
  }
  function gammaHalfQ(x) {
    if (x === Infinity) return 0;
    let b = x + 0.5, c = 1e300, d = 1 / b, fraction = d;
    for (let n = 1; n <= 250; n++) {
      const numerator = -n * (n - 0.5);
      b += 2;
      d = b + numerator * d;
      if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + numerator / c;
      if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d;
      const change = d * c;
      fraction *= change;
      if (Math.abs(change - 1) <= 3e-16) return Math.exp(-x) * Math.sqrt(x) / SQRT_PI * fraction;
    }
    throw new Error('Gaussian tail fraction did not converge.');
  }
  function erf(x) {
    if (Number.isNaN(x)) throw new TypeError('Gaussian argument must not be NaN.');
    if (x === Infinity) return 1;
    if (x === -Infinity) return -1;
    if (Math.abs(x) < 1e-8) return 2 * x / SQRT_PI * (1 - x * x / 3);
    const square = x * x;
    const value = square < 1.5 ? gammaHalfP(square) : 1 - gammaHalfQ(square);
    return x < 0 ? -value : value;
  }
  function erfcPositive(x) {
    if (x === Infinity) return 0;
    const square = x * x;
    return square < 1.5 ? 1 - gammaHalfP(square) : gammaHalfQ(square);
  }
  function gaussianIntegral(lo, hi, sigma = 1) {
    if (typeof lo !== 'number' || typeof hi !== 'number' || Number.isNaN(lo) || Number.isNaN(hi)) throw new TypeError('Gaussian limits must be numbers.');
    finite(sigma, 'Gaussian width');
    if (sigma <= 0 || hi < lo) throw new RangeError('Gaussian width must be positive and limits ordered.');
    if (hi === lo) return 0;
    const scale = Math.SQRT2 * sigma;
    if (lo >= 0) return Math.max(0, 0.5 * (erfcPositive(lo / scale) - erfcPositive(hi / scale)));
    if (hi <= 0) return gaussianIntegral(-hi, -lo, sigma);
    return 0.5 * (erf(hi / scale) - erf(lo / scale));
  }
  function gaussian(x, sigma) { return Math.exp(-0.5 * (x / sigma) ** 2) / (Math.sqrt(2 * Math.PI) * sigma); }
  function kernel(x) {
    finite(x, 'Spatial coordinate');
    const center = gaussian(x, constants.sigmaCenter), surround = -gaussian(x, constants.sigmaSurround);
    return {center, surround, total: center + surround};
  }
  function generatorFast(position, width, contrast) {
    const lo = position - width / 2, hi = position + width / 2;
    const center = contrast * gaussianIntegral(lo, hi, constants.sigmaCenter);
    const surround = -contrast * gaussianIntegral(lo, hi, constants.sigmaSurround);
    return {center, surround, total: center + surround};
  }
  function generator(position, width = defaults.width, contrast = defaults.contrast) {
    finite(position, 'Bar position'); finite(width, 'Bar width'); finite(contrast, 'Bar contrast');
    if (width <= 0) throw new RangeError('Bar width must be positive.');
    return generatorFast(position, width, contrast);
  }
  const rate = u => Math.max(0, constants.baseline + constants.gain * u);
  function equilibriumAt(position, values = {}) {
    finite(position, 'Bar position');
    const p = validateParams(values), q = generatorFast(position, p.width, p.contrast);
    return {position, ...q, rate: rate(q.total)};
  }
  function kernelProfile() {
    return Array.from({length: 481}, (_, i) => {const x = -6 + i * 0.025; return {x, ...kernel(x)};});
  }
  function scan(values = {}) {
    const p = validateParams(values);
    const positions = Array.from({length: 481}, (_, i) => -6 + i * 0.025);
    if (!positions.some(x => Math.abs(x - p.position) < 1e-12)) positions.push(p.position);
    return positions.sort((a, b) => a - b).map(position => equilibriumAt(position, p));
  }
  function protocol(values = {}) {
    const p = validateParams(values), duration = p.mode === 'held' ? 1000 : 6000 / p.speed;
    const onset = 500, offset = onset + duration, post = Math.max(500, 6 * p.tau);
    return {mode: p.mode, direction: p.direction, midpoint: p.position, onset, offset, duration,
      pre: onset, post, horizon: offset + post,
      startPosition: p.mode === 'held' ? p.position : p.position - 3 * p.direction,
      endPosition: p.mode === 'held' ? p.position : p.position + 3 * p.direction};
  }
  function positionAt(t, p, schedule) {
    if (p.mode === 'held') return p.position;
    if (t <= schedule.onset) return schedule.startPosition;
    if (t >= schedule.offset) return schedule.endPosition;
    return p.position + p.direction * (-3 + p.speed * (t - schedule.onset) / 1000);
  }
  function stimulusFast(t, p, schedule, side = 'right') {
    const active = side === 'left' ? t > schedule.onset && t <= schedule.offset : t >= schedule.onset && t < schedule.offset;
    const position = positionAt(t, p, schedule);
    const q = active ? generatorFast(position, p.width, p.contrast) : {center: 0, surround: 0, total: 0};
    return {active, position, ...q};
  }
  function stimulusAt(t, values = {}) {
    finite(t, 'Time');
    const p = validateParams(values);
    return stimulusFast(t, p, protocol(p));
  }
  function exactHeldState(t, p, schedule) {
    if (t <= schedule.onset) return [0, 0];
    const q = generatorFast(p.position, p.width, p.contrast);
    const elapsed = Math.min(t - schedule.onset, schedule.duration);
    let fraction = -Math.expm1(-elapsed / p.tau);
    if (t > schedule.offset) fraction *= Math.exp(-(t - schedule.offset) / p.tau);
    return [q.center * fraction, q.surround * fraction];
  }
  function exactConstantStep(state, q, h, tau) {
    const fraction = -Math.expm1(-h / tau);
    return [state[0] + (q.center - state[0]) * fraction, state[1] + (q.surround - state[1]) * fraction];
  }
  function movingStep(state, t, h, p, schedule) {
    const forcing = time => generatorFast(positionAt(time, p, schedule), p.width, p.contrast);
    const f = (value, q) => [(q.center - value[0]) / p.tau, (q.surround - value[1]) / p.tau];
    const add = (a, b, scale) => a.map((value, i) => value + scale * b[i]);
    const q0 = forcing(t), qm = forcing(t + h / 2), q1 = forcing(t + h);
    const A = f(state, q0), B = f(add(state, A, h / 2), qm), C = f(add(state, B, h / 2), qm), D = f(add(state, C, h), q1);
    return state.map((value, i) => value + h * (A[i] + 2 * B[i] + 2 * C[i] + D[i]) / 6);
  }
  function point(t, state, p, schedule, event = '', side = 'right') {
    const stimulus = stimulusFast(t, p, schedule, side), u = state[0] + state[1];
    return {t, ...stimulus, uCenter: state[0], uSurround: state[1], u, rate: rate(u), event};
  }
  function trial(values = {}, options = {}) {
    const p = validateParams(values), schedule = protocol(p);
    const dt = options.dt === undefined ? p.mode === 'held' ? Math.min(10, p.tau / 10) : Math.min(2, p.tau / 4) : options.dt;
    finite(dt, 'Time step');
    if (dt <= 0 || dt > Math.min(10, p.tau)) throw new RangeError('Time step must be positive and no larger than min(10 ms, tau).');
    const points = [];
    let state = [0, 0], t = 0;
    points.push(point(t, state, p, schedule, 'initial blank'));
    function segment(end, hMax, active) {
      while (t < end) {
        const remaining = end - t, h = Math.min(hMax, remaining);
        if (!active) state = exactConstantStep(state, {center: 0, surround: 0}, h, p.tau);
        else if (p.mode === 'held') state = exactConstantStep(state, generatorFast(p.position, p.width, p.contrast), h, p.tau);
        else state = movingStep(state, t, h, p, schedule);
        t = h === remaining ? end : t + h;
        points.push(point(t, state, p, schedule, '', t === schedule.onset || t === schedule.offset ? 'left' : 'right'));
      }
    }
    segment(schedule.onset, 20, false);
    points[points.length - 1].event = 'before stimulus onset';
    points.push(point(t, state, p, schedule, 'stimulus onset'));
    segment(schedule.offset, dt, true);
    points[points.length - 1].event = 'before stimulus offset';
    points.push(point(t, state, p, schedule, 'stimulus offset'));
    segment(schedule.horizon, Math.min(10, p.tau / 10), false);
    const extreme = maximum => {
      const row = points.reduce((best, value) => maximum ? value.rate > best.rate ? value : best : value.rate < best.rate ? value : best);
      return {t: row.t, value: row.rate, rate: row.rate, u: row.u, kind: 'sampled'};
    };
    return {params: p, points, horizon: schedule.horizon, protocol: schedule, dt,
      peak: extreme(true), trough: extreme(false), initialState: [0, 0],
      method: p.mode === 'held' ? 'Exact held-step evolution; sampled finite-trial rate extrema.' : 'Event-split classical RK4 during the sweep; exact blank tails; sampled finite-trial rate extrema.',
      sampling: {movingMaxStep: p.mode === 'sweep' ? dt : null, preStep: 20, postStep: Math.min(10, p.tau / 10)}};
  }
  function sampleAt(t, result) {
    finite(t, 'Replay time');
    if (!result || !result.params || !Array.isArray(result.points)) throw new TypeError('Supply a computed trial.');
    if (t < 0 || t > result.horizon) throw new RangeError('Replay time lies outside the trial.');
    const p = result.params, schedule = result.protocol;
    if (p.mode === 'held') return point(t, exactHeldState(t, p, schedule), p, schedule);
    let low = 0, high = result.points.length - 1;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (result.points[middle].t <= t) low = middle; else high = middle - 1;
    }
    const before = result.points[low], after = result.points[Math.min(low + 1, result.points.length - 1)];
    const fraction = after.t === before.t ? 0 : (t - before.t) / (after.t - before.t);
    const state = ['uCenter', 'uSurround'].map(key => before[key] + fraction * (after[key] - before[key]));
    return point(t, state, p, schedule);
  }
  const api = {constants, defaults, bounds, modes, validateParams, gaussianIntegral, kernel, kernelProfile,
    generator, rate, equilibriumAt, scan, protocol, stimulusAt, trial, sampleAt,
    pointAt: sampleAt, interpolateTrial: (result, t) => sampleAt(t, result)};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RFModel = api;
})(typeof window === 'undefined' ? globalThis : window);
