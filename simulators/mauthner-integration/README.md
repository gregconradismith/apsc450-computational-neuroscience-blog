# Sensory integration and shunting

A standalone Computational Neuroscience workbench for the optional Connections lesson, [Mauthner cells: from sensory evidence to escape](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/connections/mauthner-cells-from-sensory-evidence-to-escape/).

Intended app route: `/apsc450-computational-neuroscience-blog/simulators/mauthner-integration/`. Open `index.html` directly, or serve this folder locally:

```sh
python3 -m http.server 8879 --bind 127.0.0.1
```

The app uses only local HTML/CSS/JavaScript. There are no external runtime assets, dependencies, installation or build steps. `model.js` owns the numerical model and `app.js` owns controls, plotting, viewing and downloads. Relative course links resolve in the published CN directory structure.

## Comparisons and interpretation

A is an auditory input stream. T is an abstract **tectal-pathway proxy**, not a simulation of vision. The same stimulus protocol and measurement window are compared in three conditions: A alone, T alone, and combined M. Each isolated condition retains only its own excitation and input-associated inhibition. Excitatory and inhibitory strengths are independent: setting an excitatory amplitude to zero does not remove its separately specified inhibitory pathway.

The top ratios compare signed **window-mean depolarizations from rest**, not peak voltages or spike counts:

- `M/max(A,T)` compares the combined mean with the stronger isolated mean.
- `M/(A+T)` compares the combined mean with the sum of the isolated means.

An enhanced response relative to either input can still be sublinear relative to their sum. Zero-denominator ratios are explicitly unavailable. Hyperpolarizing responses can give negative means; these are not rectified. Nonpositive reference means require inspection of the signed responses before interpreting a ratio as enhancement.

A separate table column reports **first V >= criterion over the full trial**. This is an instantaneous operational criterion, independent of the response window. It is not a fitted spike latency or escape-onset prediction. The membrane never generates an action potential or resets. The lighter trace beyond a crossing is a counterfactual passive continuation. A mean whose window includes that continuation remains a summary of the passive model, not a predicted post-spike voltage.

## Conductances, parameters and units

The one-compartment equation is:

```text
C dV/dt = -gL(V-EL) + [gA(t)+gT(t)](EE-V) + gI(t)(EI-V).
```

Time is in ms, potential in mV, conductance in µS and capacitance in nF; the resulting current unit is nA. Fixed UI values are `C=1`, `gL=0.1`, `EL=-70`, `EE=0`, and the initial voltage is `EL`. The resting membrane time constant is `C/gL=10 ms`.

Each excitation is a rectangular pulse. The signed delay is `tT-tA`; the earlier input always starts at 20 ms:

```text
tA = 20 + max(0,-delay)
tT = 20 + max(0, delay).
```

Each associated inhibition jumps to its independently selected peak at `input onset + delayI`, then decays exponentially with the common `tauI`. There is no artificial inhibitory off-time. The combined condition adds both inhibitory conductances. Disabling inhibition removes both without changing excitation. The conductance graph shows the combined condition's two excitatory conductances and summed inhibition; the fixed leak is omitted.

The model is conductance based. For momentarily fixed conductances, `G=gL+gE+gI`, `tau_eff=C/G` and `V_inf=(gL EL+gE EE+gI EI)/G`. At `EI=EL`, inhibition has no driving force at rest, yet changes the response to excitation by increasing conductance. At reversal potentials above rest, the pathway can be depolarizing; it should not automatically be interpreted as subtracting a fixed hyperpolarizing current.

Both mean responses use the same explicit `[windowStart,windowEnd]` with end strictly greater than start. The table's peaks and first crossings use the full trial. Parameters are illustrative and unfitted.

## Numerical and viewing conventions

Excitatory on/off and inhibitory onset times are event boundaries. Between them, exponential inhibitory conductances drive an event-aligned adaptive RK4 solver with step-doubling error control; voltage and the signed response integral are propagated together. With inhibition disabled, held excitatory conductances permit exact constant-conductance propagation. Numerical model checks validate convergence, event timing and crossing/peak calculations. Playback never supplies a numerical integration step.

Full predictions are visible initially. Replay reveals the fixed traces from zero; restart pauses at zero, and Show full trial reveals the complete result. Playback is model milliseconds per wall-clock millisecond: 0.1× reveals 100 model ms in one wall-clock second. A delayed animation frame is capped at 250 wall-clock ms, and a hidden tab pauses playback. Parameter changes stop playback, recompute all three conditions and show a fresh full trial. Viewing changes preserve trial data and the full-trial result table.

One-sided event rows share a timestamp so conductance jumps are vertical; voltage is continuous. Curves use distinct line styles as well as colors. The same time axis and shaded measurement window appear on both graphs. A keyboard-focusable table region permits horizontal scrolling without forcing page overflow on phones.

## Presets and student experiments

Every preset resets the complete default parameter setup:

- Overlapping inputs: A at 20 ms, T at 25 ms.
- Simultaneous: both inputs at 20 ms.
- Separated: A at 20 ms, T at 50 ms.
- Remove inhibition: retain the default excitations with both inhibitory pathways disabled.
- Hyperpolarizing reversal: use `EI=-85 mV` without rectifying resulting means.
- Lower threshold: criterion `-60 mV`, illustrating passive continuation after crossing.

The three page experiments compare enhancement with summation, test shunting and its timing/decay, and separate a shared-window average from first crossing.

## Exports and checks

Full-trial CSV includes all three conditions, their sampled voltages and conductances, event-side labels, first-crossing flags, means/peaks/crossings, every model parameter, input delay and current viewing context. Comparison CSV includes the three conditions' summaries and both ratios with defined flags and denominators, plus the same setup/context. Empty crossing fields mean the criterion was not reached; unavailable ratios are accompanied by a false defined flag. No data are clipped to the current reveal time.

PNG captures both current graphs, all parameter settings, window means/ratios, crossings and reveal time. Downloads preserve parameter values, playback and reveal time.

```sh
node --check app.js
node verify.cjs
node verify-interaction.cjs
```

Interaction tests cover the actual model/controller, CSV and minimal DOM bindings. They do not claim to render a real browser. Separate browser verification should cover desktop and 390-pixel layouts, keyboard/native edits, play/pause, downloads and course navigation.

This app cannot reproduce the action-potential amplitude assay in Figure 3 of Otero-Coronel, Preuss and Medan (2024), infer measured conductances from that assay, or predict fish escape choice, direction or trajectory. It has no active spike mechanism, dendritic compartments, bilateral inhibition, relay delays, spinal gating or motor output. The lesson supplies the biological evidence and optional readings; this app does not change required readings, Blackboard, announcements or other courses.
