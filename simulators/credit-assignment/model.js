/* A two-weight, single-example credit-assignment calculation.
   This is exact discrete gradient descent, not an ODE or a neural-circuit fit. */
(function(root) {
  'use strict';
  const defaults = Object.freeze({x: 1, target: 5, w1: 2, w2: 3, eta: 0.01, steps: 100});
  const bounds = Object.freeze({
    x: Object.freeze({min: -3, max: 3}), target: Object.freeze({min: -10, max: 10}),
    w1: Object.freeze({min: -5, max: 5}), w2: Object.freeze({min: -5, max: 5}),
    eta: Object.freeze({min: 0, max: 1}), steps: Object.freeze({min: 1, max: 500})
  });
  // These are transparent computation/display guards, not constraints in L.
  // Trained weights may leave the *initial-control* range of [-5, 5].
  // Reject the entire proposed update if either weight, either activation
  // (hidden h or output y), or the loss crosses a limit. Never clip a weight.
  const limits = Object.freeze({maxAbsWeight: 1e6, maxAbsActivation: 1e9, maxLoss: 1e18});

  function finite(value, name) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(name + ' must be a finite number.');
    return value;
  }
  function object(value, name) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(name + ' must be an object.');
  }
  function validateParams(values = {}) {
    object(values, 'Parameters');
    for (const key of Object.keys(values)) if (!Object.hasOwn(defaults, key)) throw new TypeError('Unknown parameter: ' + key + '.');
    const p = {...defaults, ...values};
    for (const key of Object.keys(bounds)) {
      finite(p[key], key);
      if (p[key] < bounds[key].min || p[key] > bounds[key].max) throw new RangeError(key + ' must lie between ' + bounds[key].min + ' and ' + bounds[key].max + '.');
    }
    if (!Number.isInteger(p.steps)) throw new RangeError('steps must be an integer.');
    return p;
  }
  function weights(state) {
    object(state, 'Weight state');
    return {w1: finite(state.w1, 'w1'), w2: finite(state.w2, 'w2')};
  }
  function compute(state, p) {
    const {w1, w2} = weights(state), h = w1 * p.x, y = w2 * h, error = y - p.target;
    const loss = 0.5 * error * error, grad1 = error * w2 * p.x, grad2 = error * h;
    const point = {w1, w2, x: p.x, target: p.target, h, y, error, loss, grad1, grad2,
      gradientNorm: Math.hypot(grad1, grad2), product: w1 * w2};
    for (const [key, value] of Object.entries(point)) finite(value, 'Computed ' + key);
    return point;
  }
  // evaluate(params) uses its initial weights; evaluate(state, params) also
  // supports trained weights outside the initial sliders' range.
  function evaluate(stateOrParams = {}, params) {
    const p = validateParams(params === undefined ? stateOrParams : params);
    return compute(params === undefined ? p : stateOrParams, p);
  }
  function guardWeights(state) {
    if (!Number.isFinite(state.w1) || !Number.isFinite(state.w2)) return 'The proposed update produced a nonfinite weight.';
    if (Math.abs(state.w1) > limits.maxAbsWeight || Math.abs(state.w2) > limits.maxAbsWeight)
      return 'The proposed update exceeded the absolute-weight guard (' + limits.maxAbsWeight + ').';
    return null;
  }
  function guardPoint(point) {
    if (Math.abs(point.h) > limits.maxAbsActivation || Math.abs(point.y) > limits.maxAbsActivation)
      return 'The proposed update exceeded the absolute-activation guard (' + limits.maxAbsActivation + ') for h or y.';
    if (point.loss > limits.maxLoss) return 'The proposed update exceeded the loss guard (' + limits.maxLoss + ').';
    return null;
  }
  function safePoint(state, p) {
    const badWeights = guardWeights(state);
    if (badWeights) return {point: null, reason: badWeights};
    try {
      const point = compute(state, p);
      return {point, reason: guardPoint(point)};
    } catch (error) {
      return {point: null, reason: 'The proposed update produced a nonfinite activation, loss, or gradient.'};
    }
  }
  function stepValidated(state, p) {
    const beforeState = weights(state), beforeCheck = safePoint(beforeState, p);
    if (beforeCheck.reason) throw new RangeError('Current state is outside the computation guards: ' + beforeCheck.reason);
    const before = beforeCheck.point;
    // BOTH derivatives are evaluated above at the SAME old pair of weights.
    const candidate = {w1: before.w1 - p.eta * before.grad1, w2: before.w2 - p.eta * before.grad2};
    const checked = safePoint(candidate, p);
    if (checked.reason) return {accepted: false, state: {...beforeState}, before, point: {...before}, stopped: true, stoppedReason: checked.reason};
    return {accepted: true, state: {...candidate}, before, point: checked.point, stopped: false, stoppedReason: null};
  }
  function step(state, params = {}) { return stepValidated(state, validateParams(params)); }
  function run(values = {}) {
    const params = validateParams(values), first = compute(params, params);
    const points = [{step: 0, ...first}];
    let state = {w1: params.w1, w2: params.w2}, stoppedReason = null;
    for (let index = 1; index <= params.steps; index++) {
      const update = stepValidated(state, params);
      if (!update.accepted) { stoppedReason = update.stoppedReason; break; }
      state = update.state;
      points.push({step: index, ...update.point});
    }
    return {params: {...params}, points, requestedSteps: params.steps, completedSteps: points.length - 1,
      stopped: stoppedReason !== null, stoppedReason, limits};
  }
  // A centered *numerical* check. Each weight is perturbed separately and the
  // other is fixed. The cube-root-epsilon step balances rounding and central-
  // difference truncation in general; here L is quadratic in each one weight.
  // Account for actual representable endpoints in the denominator.
  function finiteDifference(state, params = {}) {
    const p = validateParams(params), s = weights(state), analytic = compute(s, p), numeric = {}, increments = {};
    for (const key of ['w1', 'w2']) {
      const h = Math.cbrt(Number.EPSILON) * Math.max(1, Math.abs(s[key]));
      const plus = {...s, [key]: s[key] + h}, minus = {...s, [key]: s[key] - h};
      const denominator = plus[key] - minus[key];
      if (!(denominator > 0)) throw new RangeError('Finite-difference perturbation is not representable.');
      numeric[key] = (compute(plus, p).loss - compute(minus, p).loss) / denominator;
      finite(numeric[key], 'Finite-difference derivative'); increments[key] = denominator / 2;
    }
    const absoluteError1 = Math.abs(numeric.w1 - analytic.grad1), absoluteError2 = Math.abs(numeric.w2 - analytic.grad2);
    return {grad1: numeric.w1, grad2: numeric.w2, h1: increments.w1, h2: increments.w2,
      analytic1: analytic.grad1, analytic2: analytic.grad2, absoluteError1, absoluteError2,
      relativeError1: absoluteError1 / Math.max(1, Math.abs(analytic.grad1), Math.abs(numeric.w1)),
      relativeError2: absoluteError2 / Math.max(1, Math.abs(analytic.grad2), Math.abs(numeric.w2)),
      errorScale: 'max(1, |analytic derivative|, |finite-difference derivative|)'};
  }
  const api = {defaults, bounds, limits, validateParams, evaluate, step, run, finiteDifference};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CreditModel = api;
})(typeof window === 'undefined' ? globalThis : window);
