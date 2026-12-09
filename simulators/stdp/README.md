# Isolated-pair STDP illustration

Standalone APSC 450 Computational Neuroscience app. [Public simulator](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/simulators/stdp/) · [STDP lesson](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/_-spike-timing-dependent-plasticity/#additional-resources).

No external assets, dependencies or build step are required. Serve the folder for a local preview:

```sh
python3 -m http.server 8881 --bind 127.0.0.1
```

Open <http://127.0.0.1:8881/>. Relative course links target the final CN location; use the full links above in an isolated local preview. No other course or academic-site source is required.

## Pair timing and zero convention

The selected lag is Δt=t_post−t_pre, in milliseconds. Separate pre/post controls range from 0 to 100 ms; the default times 40/60 ms give +20 ms. Changing the lag slider recenters the two times around 50 ms. Editing a single spike time keeps the other unchanged. A common translation of both times leaves the update unchanged.

The rule is A+ exp(−Δt/τ+) for positive lag, −A− exp(Δt/τ−) for negative lag, and exactly 0 at zero lag. Amplitude magnitudes are positive; amplitudes and updates use arbitrary units. The zero value is an explicit teaching convention, not a universal experimental result.

The timing plot draws separate positive and negative branches, each ending at its own open one-sided limit. A separate filled point gives the defined zero value. No line joins the two branches across zero. Window CSV contains actual rule samples, including one zero value; the open limit endpoints are not exported as alternative actual values at zero.

## Comparisons and repetitions

- **Positive:** times 40/60 ms, A+=A−=1, τ+=τ−=20 ms. The per-pair update is exp(−1)≈0.367879.
- **Negative:** times 60/40 ms with the same window, giving −0.367879.
- **Zero:** both times 50 ms, giving exactly 0 on every repetition.
- **Asymmetric:** times 60/40 ms, A−=1.2 and otherwise default window. The update is −1.2 exp(−1)≈−0.441455. Swap the times to inspect the positive branch without resetting the amplitudes. Opposite 20-ms gaps then sum to approximately −0.0735759 rather than cancelling.

Each repetition contributes the same isolated-pair update independently: C_N=NΔw and C_0=0. This is not an all-pairs calculation on a continuous spike train. There is no specified biological inter-pair interval, no spike triplet interaction, and no initial/absolute synaptic weight. Raw additive sums are not clipped, normalized or saturated.

The displayed count starts at 0. **Step** reveals one additional contribution. **Play/Pause**, **Reset**, **Show all** and the integer scrubber reveal precomputed counts. The dashed staircase is the complete algebraic prediction; the solid staircase shows displayed repetitions. Its horizontal axis is a repetition index, not elapsed biological time.

Viewing rate is repetitions revealed per second of viewing. It is not a physiological pairing frequency. Fractional frame time accumulates. Backgrounding pauses the reveal; a delayed frame contributes at most 250 ms before the viewing-rate multiplier. Parameter changes recompute the pair/window and reset the displayed count to 0.

## Exports and numerical scope

Repetition CSV exports the complete isolated-pair sum, individual contributions, selected pre/post times, window parameters, requested/displayed counts and the explicit zero convention. Timing-window CSV exports actual branch samples plus the defined zero sample, marks the selected lag, and retains the same setup/count context. Both exports preserve current parameters, playback and count. PNG captures the current plots and setup.

Very small nonzero updates remain scientific-notation values, such as exp(−100)≈3.72×10⁻⁴⁴ for a 100-ms lag and 1-ms decay. Only a mathematically zero value is formatted as 0. The algebraic app has no ODE, biological weight dynamics, weight bounds or parameter fit.

```sh
node --check app.js
node verify.cjs
node verify-interaction.cjs
```

The numerical verifier checks sign, bounds, amplitudes/decays, zero convention, window samples and additive sums. Interaction checks cover timing translation, order reversal, lag-slider recentering, atomic setup changes, isolated repetition counting, fractional playback, no clipping/normalization, tiny updates, export parsing/context/preservation and disconnected zero-limit plot paths. Real desktop/phone rendering and browser download handling require separate verification.
