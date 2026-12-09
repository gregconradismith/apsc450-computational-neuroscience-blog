# ITD and coincidence

Standalone teaching app for APSC 450 Computational Neuroscience. [Public simulator](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/simulators/itd-coincidence/) · [Course lesson](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/iteraural-time-difference-coding-and-sound-localization/#additional-resources).

No runtime dependencies, external assets, build step or PWA installation are needed. For a local preview, serve the folder containing `index.html`:

```sh
python3 -m http.server 8878 --bind 127.0.0.1
```

Open <http://127.0.0.1:8878/>. The app's course-navigation links are relative to its final CN location; use the public course links above when previewing this folder alone.

## Student comparisons

The complete default trial is visible immediately. External ITD is Δt=tR−tL, so a positive value means the left ear receives input first. Separate internal delays give detector arrivals aL=tL+dL and aR=tR+dR. Compensation occurs when Δt=dL−dR.

- **Matched:** ITD=+200 µs, internal delays 300/100 µs, membrane τM=200 µs. Both detector arrivals are 800 µs; normalized peak response is 2.
- **Uncompensated:** ITD=+200 µs, delays 0/0. The mismatch is 200 µs and the response is smaller. It still reaches the 1.5 criterion with these parameters; criterion crossing does not mean perfectly equal arrivals.
- **Reversed:** ITD=−200 µs, retaining delays 300/100. The mismatch is −400 µs. **Swap internal delays** restores alignment without changing the external sound timing.
- **Narrow / broad:** τM=50 µs or 1,000 µs. Compare their tuning curves, or keep a nonzero mismatch while changing τM. The 50-µs preset exercises the equal-time-constant case exactly.

Parameter changes recompute a new trial, stop playback and show its full response. They do not append data from incompatible parameter settings to an old history. Time-window and playback changes leave the trial unchanged.

**Replay** reveals this fixed trial from t=0; **Pause**, **Restart at t=0**, **Show full trial** and the position slider control the reveal. Full-trial peak predictions and the tuning curve stay visible during replay. At 0.001×, one wall-clock millisecond advances the model by one microsecond. Playback pauses when the tab is backgrounded; a delayed frame is capped at 250 wall-clock milliseconds to avoid a large jump after device suspension. None of this changes the exact response or peak calculation.

## Model and normalization

All times are microseconds (µs). A common 500-µs offset places acoustic arrivals within the trial:

tL=500+max(0,−ITD), tR=500+max(0,ITD).

At each detector arrival an effective current jumps to C and decays exponentially with τS=50 µs. A linear membrane obeys τM vi′=−vi+Ii, and v=vL+vR. C is adjusted for each membrane time constant so an isolated input's EPSP peak is 1. Aligned inputs therefore peak at 2; this normalization isolates temporal overlap rather than comparing fixed physical current amplitudes. Currents and responses use arbitrary units.

For s≥0 after arrival and τM≠τS:

vi(s)=C τS/(τM−τS) [exp(−s/τM)−exp(−s/τS)].

For τM=τS=τ, use the continuous limit vi(s)=C(s/τ)exp(−s/τ). Current/response evaluation, peaks and first crossings are independent of animation frames. `model.js` treats the near-equal time-constant case stably and finds the combined peak using the exact derivative. The plotted points include arrival limits, exact peak and crossing times. The tuning curve evaluates ITDs from −600 to +600 µs every 10 µs; the selected marker uses the exact selected ITD even when it lies between grid values.

The fixed criterion v≥1.5 is an operational coincidence score. There is no spike generation/reset, noise, inhibition, explicit dendritic compartment, frequency/phase coding or fitted MSO physiology. A broad integration window can meet the criterion despite unequal arrival times. The current lesson supplies the biological context and readings.

## Figures and exports

The arrival diagram separates ear circles from detector diamonds. Left/right currents and membrane contributions differ by both color and line style; the total and criterion have their own styles. The membrane response uses a consistent 0–2.2 range. **Near input arrivals** zooms both time traces while preserving the full-trial result and tuning curve. The diagram has its own arrival-time scale, labeled in µs.

**Export full trial CSV** includes exact trial samples, current/response contributions, parameters, normalization, full-trial peak, criterion crossing, and event labels. **Export tuning CSV** includes each tested ITD and its exact peak, with parameters and criterion status. These exports always contain the complete trial or tuning curve, even during partial replay. **Download PNG** captures the current displayed plots, including replay time and settings. Exports preserve parameters and playback.

## Verification

```sh
node --check app.js
node verify.cjs
node verify-interaction.cjs
```

The numerical verifier covers alignment/signs, normalized responses, equal and near-equal time constants, peak/crossing accuracy, parameter bounds and limiting comparisons. Interaction checks exercise the actual model and controller, including atomic recomputation, presets, reversal/swap, animation units, pause/seek/window controls, export contents/preservation and HTML bindings. Real desktop/phone rendering and browser download behavior require separate browser inspection; these Node checks do not claim to perform it.

Plotting, playback and export conventions follow Greg's existing course simulators. The app and publication live entirely in the CN course repository; no other course or academic-site source is required to run it.
