# Thalamic firing and voltage history

Standalone Computational Neuroscience workbench: `/apsc450-computational-neuroscience-blog/simulators/thalamic-firing/`. The [course lesson](https://gregconradismith.github.io/apsc450-computational-neuroscience-blog/thalamus-firing-mode-and-synaptic-interactions/) supplies the reading/evidence context.

Open `index.html` directly, or serve this directory:

```sh
python3 -m http.server 8880 --bind 127.0.0.1
```

There are no remote runtime assets, dependencies, installation or build steps. `model.js` owns physiology/numerics; `app.js` owns controls, plotting, viewing and native downloads. Relative course links resolve in the published directory structure.

## Protocol and reference

Both trials begin at `V=-55 mV`, default `h=0`. This specifies a preceding depolarized history; it does not simulate an earlier voltage clamp. Higher `initialH` is a different initial-state experiment and can produce early T-current transients and fast spikes in either trial.

The overlaid trials are **Selected conditioning** (solid blue) and **Depolarized-hold reference** (dashed orange):

1. Conditioning: the selected trial receives the chosen negative/zero current; the reference receives fixed `+0.35 µA/cm²`. With `h=0`, this balances leak at `V=-55 mV`. It is a current, not a voltage clamp; nonzero availability can change the reference trajectory.
2. Delay: both receive the same selected delay current.
3. Test: both receive the identical absolute test current for the same duration.
4. Post-test: both receive zero current for 100 ms.

The default uses conditioning `-0.3 µA/cm²` for 160 ms, delay zero for 10 ms and test `+0.7 µA/cm²` for 100 ms. Thus the shared test window is **[170,270) ms**. The default selected trial has five fast-spike events during that interval, first at approximately `207.800966 ms`; the reference has none. Immediately before test, selected `V≈-71.247322 mV`, `h≈0.781456`; reference `V≈-56.605430 mV`, `h=0`. This is an identical-input comparison, not a matched-voltage or isolated-gating intervention.

Currents are absolute applied-current densities, not increments above a holding current. Zero-current conditioning/rest can itself restore availability because `VL<Vh`; a long delay can therefore give the reference substantial availability. Ending a negative current does not guarantee that voltage subsequently crosses the T-activation boundary.

## Published baseline and units

The workbench uses the Table 1 baseline of Smith, Cox, Sherman and Rinzel (2000), [DOI 10.1152/jn.2000.83.1.588](https://doi.org/10.1152/jn.2000.83.1.588):

```text
C = 2 µF/cm²             gL = 0.035 mS/cm²     gT = 0.07 mS/cm²
VL = -65 mV             Vh = -60 mV          VT = 120 mV
fast threshold = -35 mV  Vreset = -50 mV
tauRecovery = 100 ms     tauInactivation = 20 ms
```

These are density units: conductance times mV gives µA/cm², and current density divided by µF/cm² gives mV/ms. They are not the alternative parameter set shown in the source's Figure 1.

```text
C dV/dt = Iapp - gL(V-VL) - IT
IT = gT m h (V-VT)         [outward positive; inward current is negative]
inwardT = -IT             [plotted positive inward]
m = hard activation gate at Vh

dh/dt = (1-h)/(100 ms)       [inactive branch, below Vh]
dh/dt = -h/(20 ms)           [active branch, above Vh]
```

High `h` means **available**, not inactivated. The intervention sets effective T conductance to zero in both trials while retaining `h` as a tracked state. A strong applied current can still produce ordinary repeated integrate-and-fire events with T current disabled.

## Hybrid and numerical conventions

At upward/downward crossings of `Vh`, use the outgoing active/inactive branch respectively. Stationary equality retains the inactive branch. Fast-spike threshold events reset **only V**, preserving `h`. There is no absolute refractory period, active fast-spike waveform, explicit calcium concentration or `Ih` current.

The solver uses exact `h` relaxation within each gate branch, exact leak-only voltage propagation where applicable, and adaptive RK4 step-doubling with Richardson correction otherwise. Protocol edges, activation/deactivation crossings and fast threshold/reset events are separate events. Numerical convergence/event checks are independent of animation.

A threshold event reached exactly at an input boundary is processed before the applied current changes. The table's `testState` is **immediately before test onset, before any coincident reset**. Spike metrics count timestamps in **[test onset,test end)**: include the onset and exclude the end. First-test-spike time is an absolute time; CSV also retains latency relative to test onset. These are events *during* a test interval, not proof they were caused by that test.

Reset points have identical timestamps and different voltages. The voltage renderer splits its path there and draws threshold/reset markers without a connecting line. It neither draws a vertical continuous fall nor invents an upstroke. Availability remains continuous, while modeled currents can jump when gate/voltage changes. Input edges are drawn as true discontinuities; all graphs share the time axis and shaded test interval.

## Viewing and experiments

Complete trials and metrics are visible initially. Replay reveals the fixed trajectories; restart pauses at zero; Show full trials reveals the result. Playback rate is model ms per wall-clock ms, capped at 250 wall-clock ms per delayed frame, and pauses in a background tab. Plot zoom switches between the whole protocol and the test neighborhood independently of playback. Parameter changes recompute both trials, stop replay and show a fresh full result.

Presets reset the complete setup:

- Default negative conditioning.
- Zero-current conditioning: ordinary rest can restore availability.
- Short conditioning: 20 ms, rather than 160 ms.
- Long delay: 250 ms at zero current; the reference can recover availability too.
- Default protocol with T current off.
- Strong test with T current off: `2 µA/cm²` for 200 ms, giving repeated ordinary events without T current.

The page's experiments explore duration/history, rest/delay and a T-current-removal intervention. The comparison table is keyboard-focusable for horizontal scrolling on narrow displays. Curves differ by line style as well as color; reset and input/activation events are not conflated.

## Exports and validation

**Full traces CSV** includes both entire trajectories, voltage, available `h`, signed outward T current and positive inward T current, applied current, activation gate, phase/event side, and test/all-phase metrics. **Hybrid events CSV** includes pre/post voltage, availability, gate, applied current and phase for each event, plus the full raw event JSON. Both exports include every protocol parameter, fixed Table 1 constants with unit-bearing headers, the test interval, horizon and current reveal/rate/zoom/playback context. A missing first spike is an empty numeric field, not zero. Complete data are exported even during partial replay.

**PNG** includes all four current graphs, complete protocol/baseline settings, pre-test V/h, test counts/first times and viewing context. Exports preserve settings, data, reveal time and playback.

```sh
node --check app.js
node verify.cjs
node verify-interaction.cjs
```

Interaction checks exercise the actual controller/model, reset-path splitting, protocol/metric semantics, atomic parameter edits, exports, minimal DOM handlers and markup contracts. They do not render a real browser. Separate desktop/390-pixel browser verification should cover native keyboard edits, replay/zoom, downloads, reset markers and navigation.

This isolated hybrid model has no reticular network, synaptic circuit, population synchrony, EEG or behavioral state. Counts are descriptive and do not implement an extracellular burst classifier. Publication adds a separate teaching resource; it does not change original lesson text, assigned readings, Blackboard or announcements.
