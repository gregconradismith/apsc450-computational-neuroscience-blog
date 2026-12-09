# Olfactory mixtures: four invented receptor types

Standalone CN app at `/apsc450-computational-neuroscience-blog/simulators/olfactory-mixtures/`, linked to [Olfactory Coding](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/olfactory-coding/#additional-resources).

The app has local `index.html`, `styles.css`, `app.js` and `model.js`; there are no dependencies, remote runtime assets or build steps. From this directory, preview it with `python3 -m http.server 8882 --bind 127.0.0.1` and open `http://127.0.0.1:8882/`. The lesson-return link works when previewing the complete built course site.

The typewriter font follows the course's intentional `"Courier 10 Pitch", Courier, monospace` convention. No global course stylesheet is changed.

## Static comparison

The main interface has two concentrations, each 0–20 µM, and three presets loaded directly from `OlfactoryModel.preset(name)`:

- `competition`: strongly binding, weakly activating B can suppress A's stronger response at a receptor.
- `concentration`: receptor-specific sensitivities/saturation can change population pattern with concentration.
- `equal-efficacy`: an example with matched efficacies for the two components.

A-alone uses the exact same `cA` as the mixture; B-alone uses the exact same `cB`. Neither concentration is halved to keep a total dose constant. All parameters are invented. Output is a **dimensionless active receptor fraction**, not neuronal firing, a measured glomerular pattern, a percept or an odor-discrimination count.

For each receptor, with `u=cA/EA` and `v=cB/EB`, equilibrium activation is

```text
A alone = eA*u/(1+u)
B alone = eB*v/(1+v)
mixture = (eA*u+eB*v)/(1+u+v).
```

Raw active fractions and their population totals are shown separately from the **L1-normalized** vectors. Each nonzero vector is divided by its own sum. An all-zero vector has no normalized pattern: `null` in the model/CSV flags and “undefined” in the table; no invented zero curve is drawn. Normalization removes a common multiplicative gain, but not all receptor-specific concentration effects.

At the competition defaults, R1 has A-alone 0.45, B-alone 0.09090909 and mixture 0.15833333. Simple competition can suppress the stronger single response but cannot place the equilibrium mixture below both matched components. A mixture above both can still be below their sum; those are different interaction nulls.

## Advanced parameters and kinetics

The advanced section exposes four receptors' `EA,EB` in 0.1–20 µM and efficacies `eA,eB` in 0–0.95. Read-only **inactive binding-step** dissociation constants are `Kd=E/(1-e)`. This is not the dissociation constant of the full inactive/active bound ensemble. At positive efficacy, E is an effective half-response concentration. At zero efficacy, the response is flat and activation EC50 cannot be identified; E remains a binding/competition parameter and is labeled accordingly.

A reversible five-state teaching realization uses

```text
R + L_A <-> RL_A <-> RL_A*
R + L_B <-> RL_B <-> RL_B*
state order = [unbound, bound-inactive A, active A, bound-inactive B, active B].
```

For each ligand with E and e, the global kinetic scale s sets

```text
kon = 1/(E*s)              µM^-1 s^-1
koff = 1/[(1-e)*s]         s^-1
alpha = 10*e/s            s^-1
beta = 10*(1-e)/s         s^-1.
```

The kinetic-scale control is 0.1–10 s; larger values slow all microscopic rates without changing equilibrium. The equilibrium assay does not identify these rates. This time course is not fitted sniff timing, transduction latency, adaptation, neuronal spiking or a bulb-network response.

All receptors start unbound. The fixed input protocol is 0–1 s no input, 1–3 s A only, 3–5 s A+B, and 5–8 s washout. The selected receptor's dynamic active fraction is compared with **instantaneous equilibrium for the current phase**. Input/reference steps are immediate; receptor occupancy stays continuous. Both sides of the edges at 1,3,5 s are retained.

The numerical model uses a positivity-preserving CTMC matrix exponential via uniformization and scaling/squaring, with bounded roundoff correction and explicit conservation checks. It does not clip a negative Euler result. Numerical model verification is independent of controller/display sampling. `sampleAt` uses phase-aligned propagation rather than interpolation.

## Viewing, editing and accessibility

The full time course is visible initially. Replay, pause, restart-view, advance-view by 0.25 s and the scrubber only reveal a precomputed result. Playback is model seconds per wall-clock second; a delayed frame is capped at 250 wall-clock ms, and a hidden tab pauses playback. Receptor selection and playback rate do not recompute the model. A committed parameter change recomputes the whole result, stops replay and reveals the full new trial.

Number fields support temporary blanks without coercing them to zero or clobbering partially typed text. Numeric input creates a **pending transaction** and pauses replay. Change, blur or Enter validates and commits all pending fields together; an invalid field leaves the previous parameters/result coherent. While edits remain pending, replay/reset/step/scrub/export actions are disabled and a live message says the plots use the last committed settings. Escape or **Restore last valid values** discards pending edits. A preset intentionally replaces pending edits. Range changes commit their paired value through the same validator. Blank/range/receptor-bound errors have `aria-invalid` and an alert, and exports also enforce the pending guard programmatically.

Plots distinguish conditions by markers, dash and line weight as well as color. Tables are keyboard-focusable horizontal-scroll regions. Main concentration controls remain separate from the collapsed molecular parameter/time-course section. There is no page-wide fixed table width or global font change.

For verification, `window.OlfactoryApp.getState()` exposes the actual current `{params,trial,selectedReceptor,selectedIndex,time,phase,error,pending,pendingFields}`. `selectedIndex` is the zero-based receptor index and `pending` is boolean. `window.OlfactoryApp.toCSV()` returns the actual complete committed CSV and throws during pending edits. These are observations/builders for the real app, not a duplicated test model.

## Downloads

A single CSV has typed equilibrium and kinetic rows for each receptor. It includes all matched single/mixed activations, L1 values/defined flags, every five-state occupancy, current phase/reference/input, all committed receptor/concentration/kinetic settings, microscopic rates with unit-bearing headers, all-receptor/units JSON, selected time/phase/receptor, playback state, source and numerical method. Null normalized values are empty numeric fields with false defined flags. All 164 time samples are exported for all receptors regardless of the current reveal time; duplicate pre/post input-edge timestamps are intentional.

PNG includes raw and L1 plots, the selected receptor's currently revealed time course, receptor/concentration/scale settings, source/method and selection/phase context. Its plots are rendered independently on 1140-pixel-wide offscreen canvases at pixel ratio 1 (300 pixels high for population plots, 330 for kinetics), then composed one-to-one. It does not stretch the phone/desktop screen raster or resize any visible canvas. Both downloads use native Blobs, preserve settings/time/selection/playback and are blocked while an edit is uncommitted.

```sh
node --check app.js
node verify.cjs
node verify-interaction.cjs
```

The controller verifier uses the real model plus minimal DOM/canvas stubs. It does not claim actual browser layout or download testing. `verify.cjs` covers numerical invariants. Publication additionally requires actual desktop/390-pixel browser and Pages verification.

Equilibrium source: Singh, Murphy, Balasubramanian and Mainland (2019), *Competitive binding predicts nonlinear responses of olfactory receptors to complex mixtures*, PNAS 116:9598–9603, [doi:10.1073/pnas.1813230116](https://doi.org/10.1073/pnas.1813230116), Equation 1. The source uses heterologous receptor assays, not neuronal spikes. The workbench does not fit those data or reuse the historical course response-matrix illustration as fitted parameters. Required readings, Blackboard, announcements and original lesson content remain under the parent publication workflow.
