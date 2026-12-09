# Place-field sampling and held-out decoding

Standalone CN statistical workbench at `/apsc450-computational-neuroscience-blog/simulators/place-field-sampling/`; [course lesson](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/hippocampal-place-cells-2/).

Open `index.html` directly or serve this directory:

```sh
python3 -m http.server 8881 --bind 127.0.0.1
```

There are no dependencies, remote runtime assets or build steps. `model.js` owns the sampling/decoder; `app.js` owns the controller, plots and downloads. Relative course links resolve in the published directory structure. All displayed recordings are simulated, not scientific data.

## Generating model and sampling

The linear track is 120 cm, with 12 ten-centimeter bins centered at 5,15,…,115 cm. Eight cells have Gaussian rate profiles

```text
r_c(x) = 0.5 + 14.5 exp[-(x-center_c)^2/(2*12^2)] Hz,
centers = 7.5,22.5,…,112.5 cm.
```

Within each window, cells are conditionally independent Poisson counts with mean `rate * exposureSeconds`. Records are also independent given position. There is no continuous movement, temporal correlation, LFP/theta, calcium signal, spike waveform, reward or direction/speed dependence.

Each training lap visits positive-dwell bins in bin order. Default dwell per bin/lap is 0.1 s except bins 5 and 6, which receive 0.4 s; ten laps give 18 s total exposure and 120 training records. Dwell is editable down to **zero**. The selected cell's counts, exposure, raw rates and generating curves remain distinct.

Held-out recordings use a separate stream. Every test lap samples **all 12 bins once**, including bins unvisited in training, with the same selected positive window duration. Defaults are five test laps and 100-ms windows, giving 60 held-out records. A lap is a collection of independent observations, not a temporally correlated simulated trajectory. This app does not numerically compare random-neighbor versus lap-based data splits.

Raw rate is `N/T` for `T>0`. A visited bin with zero counts has a valid raw estimate of zero. An unvisited bin has **null/missing**, not zero, and appears as a gap/× in the rate plot and “unvisited” in the table. Neither a prescribed rate nor regularization supplies a missing raw estimate.

## Decoder and held-out challenge

The decoder uses all eight cells and only **visited training bins** as candidates. For visited bins, fixed Gamma(shape=0.5, rate=0.1 s) regularization gives

```text
regularized rate = (N+0.5)/(T+0.1) Hz.
```

This shrinks toward a prior mean of **5 Hz**. It is a decoding assumption, not a raw rate, a spatial smoother, truth-derived tuning or a Jeffreys prior. The raw map remains unchanged. These posterior-mean rates are plugged into the Poisson likelihood; the decoder does not integrate Gamma rate uncertainty into a Gamma–Poisson predictive likelihood. Its position posterior is conditional on the fitted map and chosen position prior. The position prior is uniform or proportional to training exposure, normalized over eligible bins. Test visits are uniform by design, so the uniform prior matches that design; training-occupancy weighting can be deliberately mismatched without being universally inferior.

Poisson log scores use the held-out window's counts and duration. The count-factorial term is constant across candidate positions and can be omitted for prediction/posterior normalization. Stable log normalization produces a posterior; ties choose the lowest candidate bin. Zero-spike windows can still yield valid predictions. No training support means no decoder output, rather than a filled-in guess from the prescribed curves.

A test-only shift moves cell-field centers by 10 cm per selected bin, **without wrapping**. Edge fields can leave the track. Training records, raw/regularized maps and fitted decoder stay fixed; only generating test rates and associated sampled test counts change. This is a deliberate generalization failure test, not an assertion that real remapping is always a rigid translation.

## Denominators and inspection

Primary accuracy is `correctAll/allTotal`: **every held-out window** remains in the denominator, including unsupported true bins and no-decode outcomes. Mean absolute position error uses decoded windows and explicitly displays `n=decodedTotal`; it is unavailable when there are no predictions. Conditional/evaluable metrics are retained in exports but do not replace the primary denominator.

Default seed 12345 gives 23/60 correct (38.3333%) and 15.1667-cm mean absolute error over 60 decoded records. Removing training visits to bin 6 leaves five unsupported true examples; they remain among the 60 scored records. With no training coverage, correct/all is 0/60, all 60 outcomes are no-decode, and error has zero observations. A two-bin test-only shift gives 7/60 correct with the default old decoder. These are toy realizations, not inferential estimates from experimental data.

The confusion matrix includes all true-bin rows and a thirteenth **∅ no-output column**. Excluded candidate columns are hatched, and unsupported true-bin rows have orange × markers. Selecting a held-out record highlights its matrix cell and shows true/predicted positions and all eight observed counts. Record/cell/bin selection is display-only and does not resample or refit. The exact table is keyboard-focusable for horizontal scrolling on phones.

## Reproducibility and controls

The generator is Mulberry32 with separately mixed unsigned-32-bit training/test seeds, open-grid uniforms `(uint32+0.5)/2^32`, and one inverse-CDF Poisson draw per cell/window, including zero mean. Poisson means are bounded by 15; a 256-iteration guard throws rather than clipping. `result.rng` retains algorithm, recording seed, stream seeds and sampler specification.

Prior changes preserve raw recordings. Test-only shifts preserve training/decoder. Training amount/dwell changes do not alter the held-out random stream. Uniform draws are consumed even for zero-dwell training cells so removing one bin does not shift the other bins' random draws. The Resample button explicitly increments the recording seed, wrapping 4294967295 to 0. Reusing a seed/settings reproduces records.

Presets reset the complete setup: default unequal visits, equal visits, one training lap, bin 6 unvisited, a two-bin test-only shift, and no training coverage. Manual edits reset held-out selection to the first record. The regularization is fixed and visible, keeping the workbench focused on coverage, noise, priors and generalization.

## Exports

**Training CSV** includes two explicitly labeled row types:

- `bin_summary`: 12 aggregate rows with total exposure/counts, raw rates (empty when unvisited), decoder rates, prescribed train/test rates and support.
- `training_record`: every actual positive-exposure lap/bin record with raw counts and exposure; aggregate-rate columns are empty so these rows cannot be mistaken for additional rate estimates.

Summaries are not additional observations and must not be summed with raw records. This format retains missing bins and setup even when there are no training observations.

**Held-out CSV** includes every raw count window with true/predicted bin/position, support/evaluable/correct flags, error, full posterior and log scores. Null predictions and unavailable metrics are empty numeric fields. The raw model's record/lap/bin indices are explicitly zero-based; separate human bin labels are one-based.

Both CSVs retain full dwell/settings, seed/generator/stream specification, generating constants, regularization, decoder prior/candidates, display selections and **all** support/score/error denominators. A valid recorded zero is distinct from an empty missing value. PNG captures the four current plots and setup/denominator context. Downloads preserve settings and selection.

```sh
node --check app.js
node verify.cjs
node verify-interaction.cjs
```

Node interaction checks use the real controller/model and minimal DOM stubs; they do not claim a real browser rendering. Separate desktop/390-pixel browser verification covers native inputs, chart/table visibility, zero-support feedback, downloads and navigation.

Statistical selectivity, held-out decodability and causal/navigation evidence are different claims. This toy establishes none of the latter, and does not change original lecture content, readings, Blackboard, announcements or other courses.
