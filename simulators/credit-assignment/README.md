# Two-weight credit assignment

Standalone app for APSC 450 Computational Neuroscience. [Public simulator](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/simulators/credit-assignment/) · [Neural-networks lesson](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/therecentexcitmentaboutneuralnetworks/#additional-resources).

The app needs no external runtime assets, dependencies or build step. Serve this folder for local preview:

```sh
python3 -m http.server 8880 --bind 127.0.0.1
```

Open <http://127.0.0.1:8880/>. Relative navigation targets the final CN location; use the full lesson URL above when previewing this folder alone. Publication belongs entirely to the CN repository.

## Initial setup and current trained state

The controls specify one fixed example and **initial** weights. Current trained weights are separate readouts and do not overwrite the initial controls. Defaults are x=1, target=5, initial w1=2, w2=3, learning rate 0.01 and 100 requested updates.

At iteration 0, h=2, prediction y=6, loss=0.5, and derivatives are g1=3 and g2=2. **Step** reveals exactly one simultaneous update: w1=1.97 and w2=2.98, giving prediction 5.8706 and loss 0.37897218. Both derivatives came from the same old pair; recomputing the second derivative after changing the first weight would be a different algorithm.

Every setup edit computes a fresh trace, pauses playback and returns the display to iteration 0. No history from an earlier setup is retained in the new graphs.

## Presets

- **Small learning rate:** the default update sequence approaches a low training loss on this example.
- **Overshoot, η=0.2:** the first loss rises from 0.5 to 0.9248. Finite gradient steps are not guaranteed to decrease loss for every learning rate.
- **Guarded runaway, η=1:** only three updates are accepted. The last accepted state is w1=−145, w2=145; the proposed fourth update is rejected. These values exceed the initial slider range and remain faithfully displayed.
- **Zero-weight stall:** both weights are 0 with x=1 and target 5. Loss is 12.5 and both derivatives vanish. This particular origin is a saddle; first-order gradient descent cannot leave it without a changed initial state.
- **Same output, different scale:** initial weights 1.5 and 4 still predict 6, but their derivatives are 4 and 1.5. The objective depends on the product, while the parameter-space gradients depend on its factorization.

## Discrete playback and plots

**Step** pauses playback and advances exactly one accepted state. **Play/Pause** reveals accepted updates at the selected updates-per-second rate. Fractional frame time accumulates, so slow playback does not lose updates. Backgrounding pauses playback; a delayed frame contributes at most 250 ms of viewing time. **Reset to iteration 0** and the integer scrubber select already-computed states. **Show full training** reveals the last accepted state, including a guard stop if present.

Loss and weight charts reveal states only through the displayed iteration; the horizontal axis covers the computed accepted trace. Axes rescale to include the revealed data. Weight-space shading is log(1+loss), rescaled to the current view, rather than an additional objective. Paler regions have smaller values. The trajectory, initial/current markers and next **accepted** update are shown. Its domain includes that next point, so the arrow is not silently clipped. A rejected candidate is never plotted as an accepted state.

The gradient table compares analytic chain-rule derivatives with centered finite differences at the current trained state. Each numerical check perturbs one weight while holding the other fixed. Its step size and scaled error definition are displayed. Small nonzero losses and derivatives remain scientific-notation values rather than being rounded to zero in readouts.

## Model and numerical guards

The model is h=w1x, y=w2h, L=0.5(y−target)². Its derivatives are (y−target)w2x and (y−target)h. Both weights update simultaneously by subtracting η times these old-state derivatives. This is discrete optimization, without an ODE or interpolation between optimization states.

One example, one scalar linear hidden unit, no bias and no nonlinear activation are modeled. The app makes no test-set generalization claim and is not a fitted biological credit-signal mechanism. Zero local gradients have different causes: x=0 makes the output independent of both weights, while a zero-loss state also has a zero gradient. The “saddle” description applies to the specified zero-weight preset with nonzero input and target.

Initial controls allow x in [−3,3], target in [−10,10], initial weights in [−5,5], η in [0,1] and 1–500 requested updates. Trained weights are not clipped to those initial ranges. The model rejects a proposed update before accepting it if arithmetic is nonfinite, an absolute weight exceeds 10⁶, an absolute hidden activation or output exceeds 10⁹, or loss exceeds 10¹⁸. It retains the entire last accepted state. These are numerical/display guards, not constraints in the mathematical objective or biological limits.

The guard note distinguishes a computed future stopping point from the currently displayed iteration. A precomputed trace that will stop after three updates can still initially display iteration 0.

## Exports and verification

**Full training CSV** exports all accepted points, predictions/losses, analytic and numerical derivatives, scaled gradient-check errors, initial parameters, displayed-iteration context and guard metadata. It exports the full trace during partial playback. **Download PNG** captures the currently displayed state, gradient check, setup and plots. Neither export changes weights, playback, parameters or selected iteration.

```sh
node --check app.js
node verify.cjs
node verify-interaction.cjs
```

The numerical verifier checks exact update identities, finite differences, bounds, invariances, guard rejection and retained states. Interaction checks exercise the real controller/model: one-step advancement, fractional playback, reset/recomputation, presets, unclipped trained values, accepted-state seeking, CSV preservation/contents, scientific tick/readout formatting, next-point plot bounds and HTML bindings. Real desktop/390px browser rendering and download handling require separate browser verification.
