# Synaptic filtering: one train, three synapses

A dependency-free teaching app for the Computational Neuroscience lesson on synaptic scaling and redistribution. Open `index.html` directly or serve this directory as static files. `model.js` contains the numerical model; `app.js` contains the controller, rendering and native downloads. There are no remote runtime assets, build step or account requirements.

## Model and units

Every model receives the same event times and starts fully recovered. Time and recovery constants are in milliseconds, `R` and `u` are dimensionless phenomenological states, and response amplitudes `q` are in arbitrary units. These are three **separate pure models**, rather than one synapse with combined depression and facilitation:

- Nonplastic: `q = w U` at every event.
- Depression only: start `R=1`; release `q=w U R_before`, then deplete to `R_after=(1-U)R_before`. After a silent interval `Δ`, `R_before,next = 1-(1-R_after)exp(-Δ/tauD)`.
- Facilitation only: start `u=0`; first jump to `u_after=u_before+U(1-u_before)`, then release `q=w u_after`. During silence, `u_before,next=u_after exp(-Δ/tauF)`, relaxing toward **zero**.

All three first isolated responses are exactly `w U`. At the defaults, the second responses are `0.2`, `0.1647001238966162` and `0.29704490555402135`. The paired-pulse ratio is `q2/q1`; it is explicitly unavailable with one spike or a zero first response (`U=0` or `w=0`). A zero response does not imply a zero ratio.

The fixed scale `w` does not change within a trial. This is a comparison of reversible transmission dynamics, without a weight-learning rule, homeostatic feedback, a postsynaptic waveform or a fitted biological synapse. The states are not counts of vesicles or measured calcium concentrations.

## Exact timing and state conventions

The first spike occurs at `100 ms`. Subsequent times are:

- Regular: base interval `isi` at every step.
- Burst: groups of up to `burstSize` spikes, adding `gap` before each new group.
- Pause: add `gap` once after `floor(count/2)` spikes; no pause boundary for one spike.

The gap is **extra silence**: the interval across a boundary is `isi + gap`. For example, burst count 8, size 3, `isi=100`, `gap=1000` gives `100,200,300,1400,1500,1600,2700,2800 ms`. All actual spike times appear in an expandable list.

Recovery uses exact exponentials and exact event jumps. Adaptive display samples do not determine response amplitudes. Both sides of each jump share the same timestamp, so the state graph draws a vertical transition. In state CSV, `events_already_applied` is `k-1` immediately before spike `k` and `k` immediately after it. Selected-event readouts explicitly show both sides. The post-train horizon adds `max(500, 6 max(tauD,tauF)) ms`.

## Viewing and interaction

All predictions are visible initially; spike 1 is selected. Next/first/last controls, a slider and play/pause change only the event being inspected. Viewing rate is **selections per wall-clock second**, independent of the biological event intervals. Parameter changes stop selection playback, recompute a fresh full trial and select spike 1. Display-window and viewing-rate changes preserve trial data.

The input graph uses actual train time. Responses are stems by **spike index**, keeping bursts and long pauses legible without implying a continuous waveform. The state graph uses actual time and offers full-recovery or train-span views. Distinct response marker shapes and state line styles accompany color; hollow/filled selected-state markers indicate before/after. The selected-event table is a keyboard-focusable scroll region on narrow displays.

## Exports and validation

- Event CSV includes every event, three amplitudes, both state sides, every model/protocol parameter and selected-spike index/time.
- State CSV includes every exact sampled state, before/after labels and the same parameter and selection context. Repeated timestamps at jumps are intentional.
- PNG includes the current three graphs, complete parameter setup and selected event. The state window shown is the selected display window. Native downloads do not reset parameters, selection or playback.

Run `node verify.cjs` for numerical checks and `node verify-interaction.cjs` for controller/CSV/markup checks. The latter are Node tests, not a substitute for browser testing. Browser verification should cover keyboard/native input edits, downloads, play/pause and a 390-pixel viewport.

Intended course route: `/apsc450-computational-neuroscience-blog/simulators/synaptic-filtering/`. Relative links return to the lesson's Additional resources and CN course home. The app does not alter the original lesson, course calendar, Blackboard readings or other course sites.
