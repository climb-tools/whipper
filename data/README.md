# Measured falls

What people have measured, written down so that the model can be simulated
against it: `python3 tests/e2e/validate.py`, or `make validate`.

## What is here

| File in `cases/` | What was measured | Numbers | Raw curves |
|---|---|---|---|
| `leuthaeusser-uiaa-drops.json` | Two ropes in the UIAA drop test (80 kg, fall factor 1.77): the tests the model's two ropes were fitted to | 5 | no |
| `ift-en892-drops.json` | Four ropes in the EN 892 drop test, force and position every 0.5 ms; each simulated as the paper's law built from its data sheet | 12 | fetched, not stored |
| `petzl-real-fall.json` | Three lead falls with people: climber, belayer, top quickdraw | 9 | no |
| `petzl-rigid-mass.json` | Two of those falls again with a rigid mass and the device fixed to the anchor: mass and top quickdraw | 4 | no |
| `schad-sport-falls.json` | Eight real lead falls, belayers from 60 to 98 kg, falls from 1.3 to 3.2 m: forces, fall and lift at rest | 32 | no |
| `dav-2011-fixed-belay.json` | A rigid 82 kg dropped 4.3 m onto a fixed belay over one anchor point: both strands' peaks and when they come, read off a figure | 4 | no |
| `dav-brake-assistants.json` | A drop rig with block weights and twelve brake assistants: lift and three forces each | 46 | no |
| `debruin-fixed-point.json` | A factor 2 fall of a soft mass onto a tied-off Munter hitch; not simulated, the model has no setup for it | 1 | no |
| `edelrid-tower-catches.json` | A 65 kg weight bag dropped onto the belay of a 65 kg person who does nothing, with and without an Ohm: the force at the anchor | 2 | no |

Each file names its source, says what the source leaves open and what was
assumed to fill it, and gives every measured number a tolerance: how
uncertain the measurement itself is, not how close the model ought to be.
In December 2026 every setup was read against its source again by someone
who had not written it; what that changed is in each file's notes.

A set's rope is one of the paper's two (`cobra`, `joker`) where the fall was
on one of them, and otherwise the paper's law built from the rope's data sheet:
impact force, dynamic and static elongation (`"rope": "8.6kN,33%,7.5%"`). `python3 tests/e2e/calibrate.py`
simulates all sets for other friction and body coefficients and says how far
the model is from each; the engine's coefficients were chosen with it.

Two things to get right in a setup: `above_m` counts from the bolt, so the
free fall is twice `above_m` plus twice the quickdraw's length; and a force
is only the rope's pull if a load cell in the rope measured it.

## What may be in this folder

Only what this repository may hold a copy of:

- **Numbers taken from a publication**, with the citation: a peak force, a
  fall length, a rope's ratings. A measured value is a fact; the article's
  text, tables as laid out and figures are the publisher's and are not copied.
- **Whole data files only under a licence that allows it** (CC0, CC BY, MIT
  and the like), with the licence beside them. There are none yet.
- **Everything else is fetched, not stored.** `data/fetch.sh` downloads it to
  `data/external/`, which git ignores. Today that is the four IFT Stuttgart
  drop tests: they are public in
  [M-FF-M/climbing-fall-simulation](https://github.com/M-FF-M/climbing-fall-simulation),
  whose MIT licence covers its code and which says of the CSV files only that
  IFT Stuttgart provided them. With a word from IFT or from that repository's
  author they could move in here.

This is a careful reading by someone who is not a lawyer.

## A case file

```json
{
  "id": "petzl-real-fall",
  "source": { "citation": "...", "url": "...", "what_is_stored": "..." },
  "notes": ["what the source leaves open, what stands in for what"],
  "tolerance_basis": "where the tolerances come from",
  "defaults": { "model": "lead", "rope": "joker", "climber_kg": 80, "belay": [0, 21] },
  "cases": [
    { "id": "factor-0.3",
      "setup": { "draws": [[0, 26.9]], "above_m": 1.0 },
      "measured": [ { "quantity": "peak_climber_force_kN", "value": 2.5, "tolerance": 0.3 } ] }
  ]
}
```

A setup says what was there (masses, positions in metres out from the wall and
up, the rope, what the belay end is), not how a program is called:
`command()` in `tests/e2e/validate.py` turns it into the model's command line,
and is the one place to change for another engine. `"status": "pending"` on a
file keeps its cases out of the simulation and in the count, with the reason.

Setup: `model` (`lead` or `drop`), `rope`, `duration_s`, `dt_s`; for a drop
`mass_kg`, `rope_length_m`, `fall_height_m`; for a lead fall `climber_kg`,
`belayer_kg` (or `"fixed"`), `belay`, `draws`, `draw_length_m`,
`draw_lengths_m`, `above_m`, `slack_m`, `friction`, `friction_exponent`,
`device_slip_kN`, `tether_m`, `ground_friction`, `catch`, `rigid`, `rock`
(points that are not quickdraws: `{ "point": 2, "friction": 0.3, "out": [-1, 0] }`)
and `brakes` (quickdraws that brake the rope by a factor:
`{ "point": 2, "factors": [1.72] }`, or two factors, up and back down).

`rope` is `cobra` or `joker`, the two ropes fitted to their own drop tests.

Quantities: `peak_force_kN`, `t_peak_ms`, `max_stretch_m`, `static_stretch_m`,
`dynamic_elongation_percent` (drop); `peak_climber_force_kN`,
`peak_belayer_force_kN`, `peak_draw_load_kN` with `index`, `fall_distance_m`,
`fall_at_end_m`, `belayer_lift_at_end_m`, `belayer_lift_max_m`,
`device_slip_m` (lead).

## What the check does

It simulates every case and prints the model's number beside the measured one.
It fails when a number moves away from `tests/e2e/baseline.json` (nothing
changes unnoticed), or when a number that was within the measurement's
tolerance no longer is. A number outside the tolerance that was outside before
is shown as `off` and does not fail: that is the model's known distance from
the measurement. After a change that is meant to move the numbers, look at the
table and accept it with `python3 tests/e2e/validate.py --update`.

In December 2026 the model has 46 of 114 numbers within the measurement's
tolerance. `docs/model.md`, "Against measured falls", says set by set where it
stands and why.

## Not here yet

- DeBruin's two other cases (redirected belay with a hanging belay mass; a
  Munter that slips): their positions have to be worked out from the report.
- The DAV's lead-fall tests of 2011 (82 kg, a top runner, rope slip of 0.44 to
  0.91 m), which U. Leuthäusser's "Seilphysik 3" gives as curves: the numbers
  would have to be read off a figure.
- Force curves of real lead falls. None were found that are public.
