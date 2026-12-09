# Center, surround and motion

Standalone teaching app for APSC 450 Computational Neuroscience. [Public simulator](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/simulators/receptive-field/) · [Feature-detectors lesson](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/feature-detectors-what-the-frogs-eye-tells-the-frogs-brain/#additional-resources).

No external runtime assets, dependencies or build step are required. Serve this folder for local preview:

```sh
python3 -m http.server 8879 --bind 127.0.0.1
```

Open <http://127.0.0.1:8879/>. The app's relative navigation targets its final CN location; use the full course links above when previewing this folder alone. This app is published only in the CN repository.

## Starting comparisons

The complete trial is visible initially. Parameter changes compute a new trial from zero filtered state, stop playback and show its complete time course.

- **Held bright:** position 0, width 1, contrast +0.5, τ = 50 ms. The steady generator is about 0.260747, giving an illustrative mean rate of 46.0747 Hz. During the held interval the filter approaches that sustained response.
- **Held dark:** the same central bar with contrast −0.5. The generator reverses sign and the rectified steady rate reaches 0 Hz.
- **Broad bright:** width 6. Center and surround nearly cancel, leaving a small tail-dependent response above 20 Hz. This finite bar is not perfectly uniform full-field illumination.
- **Right/left sweeps:** midpoint 0, width 1, contrast +0.5, speed 3 model units/s, τ = 50 ms, with opposite directions. Their spatial positions reverse while their generator and rate time courses match, starting from identical zero states.

At an off-center midpoint, reversing direction alone changes the stimulus history and need not preserve the time course. **Mirror stimulus about RF center** reverses both midpoint and direction; that is a true spatial reflection of the entire trial and preserves this symmetric model's response. It does not create a direction-selective mechanism.

## Figures and playback

The spatial panel separates bar contrast from kernel density using different vertical axes. In the full-trial view it shows the bar at its reference position; sweeps also show a path arrow. During partial replay it shows the stimulus at that time. An outline indicates that the input is off. The numerical playback summary always reports the actual selected time and filtered state.

The steady position scan computes signed center, signed surround and total generator, then applies the rectified mean-rate readout. It assumes a long-lasting bar at each position; changing the filter time constant leaves this scan unchanged. Its marker uses the reference position in full view and the current spatial position during replay. That steady marker is not the transient filtered rate.

Time plots separate the dimensionless filtered generator/components from the illustrative rate in Hz. A grey dotted line can show the unfiltered input q(t), and the pale band marks the stimulus-on interval. **Focus on response** zooms near held-bar onset or the sweep's crossing of the RF center; **Full trial** shows the complete pre/stimulus/post protocol.

**Replay**, **Pause**, **Restart at t=0**, **Show full trial** and the position slider reveal an already-computed trial. At 1×, one viewing millisecond advances one model millisecond. Playback is independent of model integration. Backgrounding pauses replay, and a delayed animation frame advances at most 250 viewing milliseconds before the speed multiplier is applied.

## Model, units and limitations

The ON-center spatial kernel is K(x)=G₀.₃(x)−G₁(x), a difference of two normalized Gaussians. Each integrates to 1, so the total spatial integral is 0. For bar midpoint p, width w and contrast c, q is c times the integral of K across the bar. Center and surround contributions retain their signed weights. Space is in abstract model units, with no conversion to retinal degrees; contrast, q and filtered state u are dimensionless. Kernel density has units of inverse model length.

The filter obeys τ du/dt=q−u. The center and surround states obey this equation separately and sum to u. The readout is r=max(0,20+100u), an illustrative mean rate in Hz; no individual spikes are generated. Baseline 20 Hz, gain 100 Hz/unit and all spatial/temporal parameters are teaching choices rather than fitted frog-retina values.

Every trial has 500 ms of blank input first. A held bar is on for 1,000 ms. A sweep travels from midpoint−3×direction to midpoint+3×direction; its duration is 6,000/speed milliseconds. Thus the default sweep begins at 500 ms, crosses the RF center at 1,500 ms and ends at 2,500 ms. Post-stimulus time is max(500 ms, 6τ).

Held input and blank intervals use exact exponential updates. Moving input uses event-split classical RK4 with default stimulus step min(2 ms, τ/4); pre/post sampling can use different steps. Trial extrema are sampled mean-rate values. Replay uses exact held-state evaluation or interpolation of dense sweep states, together with the exact current spatial generator. The numerical verifier checks convergence against smaller steps and integral references.

The model sustains a held central response and lacks adaptation. Perfectly uniform illumination cancels, including uniform flicker. A width-6 bar leaves small finite-edge/tail effects. This one-dimensional symmetric filter does not implement biological direction selectivity, two-dimensional convexity detection, a frog bug detector or predictive timing for an omitted-stimulus response. Transients in these plots do not establish those richer functions.

## Exports and checks

**Full trial CSV** contains all sampled points, actual bar position/input state, signed generator components, filtered states/rate, parameters, baseline/gain and events. Its `stimulus_step_ms` column records the stimulus integration/sampling step; row times preserve the actual nonuniform spacing, including pre/post samples and duplicate input-event limits. **Steady scan CSV** contains the spatial generator/rate curve, width and contrast; τ is included only as context and does not alter that equilibrium. Both exports contain the complete data during partial replay. **Download PNG** captures the current displayed plots with parameters, replay time, units and model limitations. Exports preserve parameters and playback state.

```sh
node --check app.js
node verify.cjs
node verify-interaction.cjs
```

The model verifier checks integrals, balance, signs, filtering, sampled extrema, convergence, symmetry, bounds and event limits. Interaction checks cover presets, true reflection versus direction-only reversal, equilibrium invariance under τ changes, atomic recomputation, playback units, view controls, CSV contents/preservation, axis-tick formatting and HTML bindings. Real desktop/phone rendering and browser download behavior require separate browser inspection.
