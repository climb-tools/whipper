# Ropefall: handover for whoever continues

Ropefall simulates a climbing lead fall. A Rust crate holds the physics; the same crate
compiles to WebAssembly and runs inside a single offline HTML page. This file says how
the pieces connect and what each one assumes. `README.md` has the longer model
description; the doc comments at the top of each `src/*.rs` file are the reference.

State: 62 tests pass, clippy is clean with `-D warnings` (Rust 1.100), the WebAssembly
build gives the same numbers as the native program. The page is driven by
`web/uitest.mjs`: real pointer presses and drags of every handle in headless Chromium,
at a desk and a phone size. No human hand has used it on a touch screen yet.

## Build, run, test

```
cargo test --release                      # 72 tests
cargo clippy --release --all-targets -- -D warnings
cargo run --release -- lead --help        # CLI: paper | drop | lead
cargo run --release --example petzl       # comparison with Petzl's measured falls
cargo run --release --example schad       # falls measured with belayers of 60 to 98 kg
cargo run --release --example dav         # the DAV's drop rig with brake assistants
cargo run --release --example stress      # 2000 random falls, counts solver fallbacks
./build-wasm.sh                           # -> web/ropefall.wasm (about 80 KB)
python3 web/build.py                      # -> web/whipper.html (one file, about 345 KB)
node web/test-model.js                    # runs the wasm, prints it beside the native CLI
node web/sweep.js                         # about 180 corner cases through the wasm, one line each
web/serve.sh                              # serves web/ on 0.0.0.0:8081
node web/uitest.mjs [out-dir]             # clicks and drags the served page, desk and phone
web/shots.sh [out-dir] ['#hash-options']  # screenshots at desk, tablet and phone width
```

Tools this needs: Rust with `clippy`, `rustfmt` and the `wasm32-unknown-unknown` target
(rustup), Node 22+, Python 3, Chromium. In the sandbox: rustup's installer, then
`sudo apt-get install -y build-essential chromium nodejs-24 binaryen`. To open the page
from the host: `sbx port publish <sandbox-name> 8081:8081`, then
`http://localhost:8081/whipper.html`.

`build-wasm.sh` uses the installed `wasm32-unknown-unknown` target; without it, it
compiles the standard library from source (`-Zbuild-std`, needs
`rustup component add rust-src`). There are no dependencies and no bindings generator.

## Layers and the interface between each pair

Units are SI throughout the crate (m, s, kg, N). The page converts N to kN.
Coordinates: `x` out from the foot of the wall toward the belayer, `y` up, `z` sideways
along the wall (to the right, facing it).

| Layer | File | Takes | Gives |
|---|---|---|---|
| 1. Rope material | `src/rope.rs` | strain, strain rate | tension |
| 2. Drop test | `src/drop.rs` | mass, rope length, fall height | force over time |
| 3. Rope chain solver | `src/spans.rs` | span lengths, friction ratio per quickdraw | tension per span |
| 4. Lead fall | `src/lead.rs` | `LeadFall` (points in space, people, gear) | `Outcome` |
| 5. Wasm boundary | `src/wasm.rs` | flat `f64` input buffer | flat `f64` output buffer |
| 6. Page | `web/src/*.js` | user's drawing and settings sets | pictures, plots, tables |

### 1. Rope material (`rope.rs`)

`T = EA1·ε + EA3·ε³ + η·ε'·Φ`, Leuthäusser's model (Proc. IMechE P 231(2), 2017,
doi:10.1177/1754337116651184) rewritten per unit strain. `Φ` is the paper's `Φ(−y')`
of equation 6.5: 1 while the rope contracts, 0 while it stretches. The author's own copy
of the paper is at www.sigmadewe.com (fileadmin/user_upload/pdf-Dateien/SEILPHYSIK.pdf);
until December 2026 the code had it as a switch in time, on from the first rebound in
both directions, which only differs once a rope is loaded a second time. Built from the paper's fit with
`EA1 = m·ω1²·L`, `EA3 = m·ω3²·L³`, `η = 2·m·δ·L`, m = 80 kg, L = 2.6 m.

- Two ropes only: Edelrid Cobra 10.3 (ω1 8.6, ω3 4.5, δ 8.6), Beal Joker 9.1 (7.1, 3.7, 7.4).
- Each was fitted to one drop test (fall factor 1.77 on 2.6 m). Every other length is an
  extrapolation; the `1/L³` scaling of the cubic term is the paper's own (eq. 6.11,
  `qE3 = m·L³·ω3²`), as the December 2026 audit pointed out.

### 2. Drop test (`drop.rs`)

One mass on a rope tied to a fixed anchor, RK4. Reproduces the paper: Cobra 9.11 kN
(measured 9.2), Joker 8.25 kN (8.1). Phase `Loading` is taut and stretching (no
friction), `Taut` is taut and contracting (friction); they alternate as the mass bounces. Used as the reference the lead model must collapse
to with no quickdraws and a fixed belay.

### 3. Rope chain solver (`spans.rs`), crate-private

Interface used by layer 4:

```
Spans::new(&rope, &span_lengths, &ratios, device_slip_force)
set_length(i, metres)      // a quickdraw swung
set_ratio(k, ratio)        // quickdraw k (from 1) can hold this tension ratio
set_bodies(belayer, climber)         // Option<(stiffness, damping)>: a body that gives
advance(first_span, last_span, dt)   // then read:
tensions() -> &[f64]   strains() -> &[f64]   paid_out() -> f64   stats() -> SolverStats
```

- The rope is **weightless**: tension is uniform within a span, there are no stretch waves.
- Each quickdraw is a contact that sticks until one side exceeds `ratio ×` the other,
  then slips. Unknowns are the rope lengths passing each contact per step; Newton with
  a tridiagonal solve.
- `DRAG_FLOOR` (1 N) and `SLIP_DRAG` are tiny artificial drags that keep the system
  solvable when everything slips at once. They are not physics.
- Friction per span, direction dependent: `T = elastic + (η/dt)·min(Δε, turn)`, with
  `turn = TURN_RATE·dt` a hair above zero. Read the comment on `TURN_RATE` before
  touching this: with the corner exactly at zero (the paper's step), or with a flag per
  span switched between solves, or with a smoothed corner, the solver failed on
  thousands of steps. All three were tried.
- A contracting span is about 2600 times stiffer over one step than a stretching one.
  A Newton step that carries a span across that corner looks like a step for the worse
  and is let through unchecked (`TURNS_PER_SOLVE`); every other step that raises the
  misfit is halved as before.
- A body that gives (spring and damper between mass and rope end) shortens its end
  span by `tension/(k + c/dt) + carried`; `span_tension` solves that one equation by
  Newton inside each evaluation. Skipped entirely when no body is set.
- If a solve does not converge the step is tried again from the solution for a rope
  that could push (`second_attempts`), then with friction both ways for that step
  (`third_attempts`), and only then taken with the rope held still and counted in
  `unsettled_steps`. Layer 4 keeps such steps out of the peak forces. In the stress run:
  486, 10 and 0 of 120 million steps.

### 4. Lead fall (`lead.rs`)

`LeadFall` is the full description; `simulate(&fall, dt, t_end, sample_every)` returns
`Outcome`; `survey(&fall)` returns the geometry without simulating.

**Space to chain (`Route`).** This is where 3D becomes 1D. Input is the belay point,
the bolts and one quickdraw length. Every quickdraw swings to the bisector of the
rope's bend (`Route::settle`), then `Route::measure` reads off one span length and one
turn angle per quickdraw. That is all the rope solver ever sees. While the belayer
moves, settle and measure run again every step.

**Friction.** Ratio a quickdraw can hold: `(1 + q·μ·θ / (T/T0)^q)^(1/q)`, T the slacker
strand, T0 = 2 kN, q = 0.22. With q = 0 it is the capstan equation `e^(μθ)`. Evaluated
from tables every step (`Friction`), exact form in `LeadFall::capstan_ratio`.

**Climber.** A point mass that falls straight down under the last carabiner. The
simulation starts when the rope comes taut; the free fall before is analytic.

**Belayer (`BelayerBody`).** A point mass in the vertical plane through the belay and
the first quickdraw, with two coordinates: `along` the ground toward the wall, and `up`.
On the ground the upward part of the pull unloads the feet; the horizontal part is
resisted by `ground_friction ×` the remaining weight, and by half of that once moving.
Stopped without bounce at: the ground, 0.3 m short of the first quickdraw, the point
under the first quickdraw, and the end of a tether.

**Catch** (`with_catch`, `with_rescue`):

| Catch | What it sets |
|---|---|
| Braced | nothing; passive mass |
| Soft | legs push straight up for 0.25 s to the take-off speed of a `jump_height` jump, starting `jump_delay` after taut |
| Hard | harness may drop `sit_depth` (0.5 m) from the moment the rope comes taut |
| Rescue | belayer reacts after `reaction` s, then runs (3 m/s² up to 3 m/s) or, with a `ledge_height`, steps off and falls; the taut moment is solved for and the belayer starts there, moving |

**Events reported in `Outcome`:** `ground_hit` (climber's harness within 1 m of the
ground; simulation ends there), `belayer_hit_draw` (speed into the first quickdraw),
`belayer_ran_in` (speed arriving under the first quickdraw).

### 5. Wasm boundary (`wasm.rs` and `web/src/0_model.js`)

Exports: `rf_input(n) -> ptr`, `rf_lead() -> 0|1`, `rf_route() -> 0|1`, `rf_output()`,
`rf_output_len()`, `rf_message()`, `rf_message_len()`. Write `n` f64 at the input
pointer, call, read the output. On 1, the message is a UTF-8 sentence fragment.
**Call `rf_input` before taking `memory.buffer`**: it can grow the memory.

Input, in order (both calls):

| # | Value | # | Value |
|---|---|---|---|
| 0 | rope: 0 Cobra, 1 Joker | 9 | ground friction |
| 1 | climber kg | 10 | quickdraw length m |
| 2 | belayer kg, 0 = fixed | 11 | jump height m |
| 3 | catch: 0 braced, 1 soft, 2 hard, 3 rescue | 12 | jump delay s |
| 4 | device slip N, 0 = locks | 13 | rescue reaction s |
| 5 | climber above last **bolt** m | 14 | rescue ledge m |
| 6 | slack m | 15 | dt s |
| 7 | carabiner friction μ at 2 kN | 16 | duration s |
| 8 | friction load exponent q | 17 | steps per sample |

then 18 the wall's overhang in degrees past vertical (90 or more: no wall), 19 and 20
the stiffness (N/m) and damping (N·s/m) of both bodies (stiffness 0: rigid masses),
21 how far out from the rock the climber's harness starts in m (negative: no swing,
they fall straight down; on a slab `wasm.rs` drops the swing whatever is sent) and 22
how fast they leave the wall in m/s, then belay x y z, then **eight numbers for every point of the route**, bottom to top:
x y z, the length of the quickdraw there (negative: no quickdraw, the rope lies on
rock at this point), the rock's friction coefficient, and x y z of the direction out
of the rock (all four zero at a quickdraw). Input 10 is only the fallback length.
`rf_lead` and `rf_route` count every point, rock included; `derive()` in `1_core.js`
keeps `qIdx` (which points are quickdraws) and `rocks` to tell them apart again.

`rf_lead` output: 27 header numbers, then the peak load on each quickdraw, then for
every sample 10 numbers followed by the tension in each piece of rope, belayer to
climber (quickdraws + 1 of them).

- Header: 0 samples, 1 quickdraws, 2 free fall, 3 impact speed, 4 peak climber N,
  5 time of peak, 6 peak belayer N, 7 fall distance, 8 lowest height, 9 belayer travel,
  10 belayer lift, 11 reached limit, 12 device slip, 13 time slack, 14 unsettled steps,
  15 rope out, 16 ground hit flag, 17 its time, 18 its speed, 19 hit-quickdraw flag,
  20 its speed, 21 belayer dragged, 22 speed arriving under first quickdraw,
  23 belayer's speed into the wall (0: not reached), 24 whether the climber swings,
  25 and 26 when and how fast they met the wall hardest (0 and 0: never).
- Sample: t, climber height, climber speed (downward), climber force, belayer force,
  top quickdraw load, belayer along, belayer up, device slip, climber's distance out
  from the foot of the wall.

`rf_route` output: rope out, free fall, start height, n, leader's rope drag, then per
quickdraw: carabiner x y z, turn angle (rad), hold ratio at 2 kN.

Changing either layout means changing `HEADER`/`SAMPLE`/`FIXED_INPUTS` in `wasm.rs`,
`OUT_HEADER`/`OUT_SAMPLE` and `writeInput` in `0_model.js`, and the test vector in
`wasm.rs`.

### 6. Page (`web/src`, concatenated in file-name order by `build.py`)

| File | Role |
|---|---|
| `0_model.js` | loads the wasm, `runLead(q)`, `runRoute(q)` |
| `1_core.js` | state `S` with the settings sets, every setting in `FIELDS`, `derive()`, `modelRun()`, caches, `computeRuns()` |
| `2_scene.js` | camera, side and front scenery, figures, rope, build and watch drawing |
| `3_interact.js` | icons, drag handles, add/remove quickdraws |
| `4_ui.js` | top bar and its settings row, set-up panel, stage controls, click and key handlers |
| `5_results.js` | the grid of sets against catches, one card per fall of the shown set, under a fold the charts and the downloads |
| `6_player.js` | playback and its speed slider, boot, URL-hash options |

- **Read "Settings sets" near the end of this file first**: since December 2026 the
  page has one wall and up to six sets of settings, and the paragraphs on the results
  panel and on ticking options further down describe what was there before.
- One sticky top bar on every screen size (`body.html`, `renderBar()`): brand, Run, a
  Settings button that folds the row of sets away, and the two tabs ("Wall" and
  "Results"). Under it the row of sets (`#fbar`): one chip per set and "+ Copy".
  Pressing a chip shows that set on the wall and unfolds its settings in a panel
  below the bar (`#fpanel`, `S.facet`), which closes on Escape or a press elsewhere.
  The picture fills what is left under the bar (`--barh`, set by a `ResizeObserver`).
- `derive(geo, set)` turns the drawing into points in space and asks the model
  (`runRoute`) for carabiner positions, angles and lengths. The page computes no
  geometry of its own beyond the bolt positions.
- A fall is `{ id, set, si, kind, sc, color, full, ... }` (`kind` is the catch).
  `sc.summary` and `sc.series` are built in `modelRun(set, kind)`; everything
  downstream reads only those. `ALL` is every fall, `RUNS` the shown set's. The
  model runs only while the Results tab is shown; results are cached in `MEMO`.
- URL hash options exist for testing without a pointer, e.g.
  `#tab=results&detailed&s=1.2&sets=3&set=B&catches=soft,rescue&view=front&draws=3,5&above=7&belayx=4&wall=40&zoom=wall&open=catch&bar=0`.
  See `boot()`.
- Screenshot check used here: `google-chrome --headless=new --screenshot=out.png
  --window-size=1440,1000 --virtual-time-budget=4000 --enable-logging=stderr file:///…`
  and grep stderr for `CONSOLE`.

## Assumptions, by how well founded they are

| Assumption | Value | Basis |
|---|---|---|
| Rope law and its parameters | two ropes | Fitted by the paper to one drop test each |
| Carabiner friction at 2 kN | μ = 0.17 | Tension ratio of about 1.7 across a top anchor in Petzl's fall tests |
| Friction rises on a slack rope | q = 0.22, 0.25 at 350 N, capped at 0.33 below 100 N | Joins the above to ring tests on tree-climbing ropes (Arboriculture & Urban Forestry 33(1):31, 2007); different ropes and hardware |
| A person gives in the harness | spring 10 kN/m, damper 800 N·s/m, both people | Fitted to Petzl's three falls with people (nine forces, all within 0.3 kN with the Joker). 8–10 kN/m with 400–1000 N·s/m fits about as well. One value for everybody |
| Belayer's harness stops short of the wall | 0.25 m | **Placeholder** |
| Rope friction changes over at a strain rate of | 1e-6 /s, not 0 | Numerical: see `TURN_RATE` in `spans.rs`. Costs 0.01 N |
| Soft-catch jump | 0.3 m | Set by the user on 17 December 2026 (0.5 m before, from their own experience). Unanswered: is that the flight alone (as coded: 0.30 m of push plus 0.3 m of flight) or the whole rise |
| Soft-catch push | legs carry the weight the rope does not; push on top | Reviewer's variant, a lower bound on how much the rope helps. Full leg force regardless of the rope (the old rule) is the upper bound and not human |
| Rope on rock | μ 0.30 limestone, 0.38 gneiss, 0.45 granite at 2 kN | Steps through Manning's measured static range (0.5–0.9 at light load for limestone and granite alike); gneiss not measured. Attaway assumes 0.4–0.45 |
| Jump timing | push-off starts at taut | The user: a soft catch is timed exactly then. Also the best timing found by scanning |
| Rescue catch | belayer drops off their stance 0.5 s after the climber lets go and falls, up to 3 m | The user's own figures; the 3 m is only how far the ground is below |
| Quickdraw length | 0.25 m sport, 0.75 m extended | Typical gear |
| Quickdraw points along the bisector | n/a | Equal tension both sides assumed; friction would tilt it a few degrees |
| Shoe grip, running grip | 0.6, half of it | **Placeholder** |
| Climber's harness off the rock | 0.34 m on the page (`HX`), 0.3 m in the CLI | **Placeholder**: hips over the feet on steep rock. Start of the swing and how close they come again |
| How the climber leaves the wall | 0, 0.5 (default) or 1.5 m/s outward | **Placeholder**, three settings. The wall-hit speed follows it almost one to one |
| The wall stops a swinging climber dead | no rebound, no legs | Simplest thing; real legs take up part, so the speeds are an upper bound on the blow |
| Warning for a hard meeting with the wall | from 3.5 m/s | **Placeholder**: like a jump down from 0.6 m |
| Hard-catch sit depth and lead | 0.5 m, begun 0.1 s before taut | **Placeholder**; 0.1 s is about the hardest timing for 60–120 kg |
| Rescue with no drop: run acceleration, top speed | 3 m/s², 3 m/s | **Placeholder** |
| Tube device slip force | 1.5 kN | **Placeholder** |
| Ground fall when harness is at | 1.0 m | **Placeholder** |
| Climber under twice the belayer's weight | hard limit | User's bound; heavier is refused |

## What the checks show

- Petzl "Forces at work in a real fall": with rigid masses the model reads 25–55% high
  on all three forces; with bodies that give it is within 0.3 kN on all nine. Not
  independent: the body and μ were both fitted to these tests.
- Stress run: 2000 random falls, 0 unsettled steps of 120 million (486 needed the
  second attempt, 10 the third).
- Speed on the December 2026 sandbox: 6.5 ms native per 6 s fall (6.1 before the wall,
  the bodies and the paper's friction rule), 757 ns per step on the example route
  (740 before), 28 ms in wasm per 2.5 s fall at 0.1 ms steps (unchanged). The user
  wants the model kept very fast: run `examples/stress` and `examples/bench` before
  and after any change to `spans.rs` or the time loop in `lead.rs`.

## Found in review (December 2026)

Acted on:

- **Rope damping on a second loading.** The code left a span's friction on from its
  first contraction. The paper's equation has it only while the rope contracts. Now it
  does; first peaks are unchanged, second peaks (belayer stopped at the first quickdraw)
  come out up to a third lower. Tests: `friction_resists_a_contraction_and_not_a_second_stretch`,
  and in `drop.rs` the energy test.
- **The wall for the belayer** (`LeadFall::wall_overhang`, `--wall`, always on in the
  page). On a slab the belayer used to be dragged through the rock to the point under
  the first quickdraw. Test: `the_wall_stops_a_belayer_who_is_dragged_into_it`.
- **Body compliance** (`LeadFall::climber_body` / `belayer_body`, `Body::person()`;
  on by default in the CLI and the page, `--rigid` / "Rigid weights" turns it off).
  Tests: `a_body_that_gives_softens_the_catch_and_delays_it`, and in `spans.rs`.
- **The rope piece by piece in the page.** The tension of every piece at every sample
  comes through the wasm boundary (`series.piece_kN`); the caught rope is drawn in the
  colour of each piece's tension, with a scale, and with the film stopped the tension
  is written on every piece.

Not yet acted on:

2. **Overhangs.** The climber falls straight down under the last carabiner. On a steep
   wall they start well out from it, the rope comes tight at an angle and much of the
   speed goes into a swing. At 45° with 1.5 m above the bolt the rope has to stop about
   three quarters of the speed, a little over half the energy; the model stops all of it.
4. **Friction calibration.** 0.17 is ln(1.7)/π, the plain capstan value. With the load
   exponent on, a 180° turn at 2 kN holds 1.66, not 1.70; 0.178 would restore it.
5. One coefficient serves both ropes, sticking and sliding. Real ropes differ by
   diameter and hold about a tenth more before they start to slide.

Fixed in the same review: a belayer standing just beyond the point under the first bolt
(any overhang where the bolt is further out than they are) was moved back under the
swung carabiner on every step, which left the solver unsettled for thousands of steps or
reported zero forces. `BelayerBody::constrain` now only stops a belayer who runs into
that point. Test: `a_belayer_right_under_the_first_bolt_is_caught_like_their_neighbours`.

## Not modelled

Rope weight and stretch waves. A climber with legs, a swing sideways, sliding down a
slab, and the wall's bulges for the climber (they meet the flat face).
Rope touching rock anywhere but at the bulges and dimples of the quickdraws (see
"Rope on rock and quickdraw lengths" below): no edges, roofs or ledges. Bodies that differ between
people. Jumping outward off a ledge. A skipped or failed
quickdraw. Falling while clipping. A quickdraw lying on the rock (in a deep dimple
the carabiner is drawn inside it).

## Open with the user

The user climbs and judges results against experience. Two results they find too small:

1. **Hard catch against static** differed by 4% and now differs by 11% (see "The
   catches, reviewed" below). The user expects "much greater, especially when the
   belayer is heavier"; the review found the direction right and the size bounded.
   The same for weights ("surprised about the little difference the weight of belayer
   and climber is supposed to make"): measurements agree that the force moves by a
   fifth or so, see "Weights against measurements" below. What tells catches and
   weights apart is the swing into the wall, now modelled ("The climber swings").
   Not yet seen by the user. Asked, not yet answered: what a normal catch looks like
   for them, and whether the harm is the jolt or the wall.
2. **Zigzag quickdraws** change the belayer's load a lot (−22% for two quickdraws 1 m
   out) and the climber's peak little (+7%). Petzl's rope-drag tests describe the same
   pattern in words. The user still expects more; rope-on-rock contact is the main
   missing mechanism.

Also unanswered: realistic values for every placeholder above.

Standing wishes: keep it a local app; settings must be easy to reach (folding groups); a quick Run button at the top left; long runouts allowed;
slack is drawn at the belayer; design drafts are delivered as plain HTML files; the
settings sit in one folding row at the top and the page looks the same on every device. Results
should be concise: few fields, little text, overviews and graphics.

## The results panel (chosen by the user, December 2026; the chips and Compare are gone, see "Settings sets")

The user asked for results that are concise: fewer fields, less text, overviews and
graphics. Of three drafts they picked "one card per fall", which is now `5_results.js`:

- The falls as chips; the ones that could be added sit behind one "Compare" button.
- One line per warning, for the selected fall only (the user's wish); other falls carry
  a red mark on their card.
- One card per fall (`cardsHTML`): a bar to scale (`fallBar`: light is free fall, solid
  is on the rope, white dot is where the climber rests, small dot is the belayer's
  lift), four numbers with the difference from the baseline, and the pull on the
  climber over the first 2 s. Pressing a card selects that fall.
- One fold, "Charts and every number" (`S.depth`), with the charts, the load on
  each quickdraw, both tables, the warnings written out and the small print.
- The footer is one line; the full caveat is its tooltip and is in the fold.

Also asked for and done: the catch the engine calls `braced` is "Static" in the page
("Static belayer"); pressing Run folds the settings row away (`barAuto`; going back to
Set up brings it back, and folding by hand is what is remembered); the film plays in
real time by default and a slider in the dock slows it down to a tenth (`S.speed`).
The "slow the catch" automatic speed is gone.

## Bulges and dimples at the quickdraws (December 2026)

The user wanted the wall less flat: in the side view a quickdraw can be nudged a little
out of the wall or into it. `S.geo.out[i]` is that distance in metres along the wall's
normal (`OUT_MAX` 0.3 either way; `derive()` puts the bolt there, so the model gets the
real point and the rope's angles and lengths follow). `bulge(geo, d)` is the surface
through the bolts, a cosine bell `BUMP` 0.55 m to either side of each; `renderStatic`
draws the face through it. In the front view each bulge is a patch of light and each
dimple a patch of shade at its bolt (`.bump`), so it goes sideways with the quickdraw,
as the user asked. Dragging: the first 12 cm across the face do nothing and after that
the bolt follows at half the pointer's pace (`outFor` in `3_interact.js`); beyond 1.5 m
the quickdraw still comes off the wall. Arrow left/right on a quickdraw in the side
view does the same in 5 cm steps. Hash option `out=0.3,-0.2,...`. Only the bolts move:
the belayer's wall is still one flat plane. Since then the rope does touch the rock:
see the next section.

## Rope on rock and quickdraw lengths (December 2026)

Both asked for by the user, both carried by one engine change: every point of the
route has its own length and its own friction.

- **Engine.** `LeadFall::draw_lengths` (one per quickdraw, or empty for `draw_length`
  everywhere; CLI `--draw-lengths 0.25,0.6,...`) and `LeadFall::rock` (per point,
  `Some(Rock { friction, out })` where the rope bends over rock). A rock point has no
  sling, so `Route::settle` leaves it where it is; `Route::measure` sets its turn to
  zero while the two strands would pull it out of the rock (`out` is the direction
  out), so a rope that lifts off costs nothing. The first and last point must be
  quickdraws. `Friction::ratio` takes the coefficient per point; the tables reach as
  far as the roughest one.
- **Page: where the rope touches.** `rockContacts()` in `1_core.js` lays the straight
  rope between two loaded carabiners over the surface (`surface(geo, d, z)`: the plane
  plus a round cosine bell per bolt) like a taut string: an upper convex hull over
  samples every 5 cm; each run of hull points becomes one contact where the two
  straight strands would meet. `measure()` surveys the route, finds contacts, surveys
  again with them in, and repeats up to three times, since the quickdraws swing
  differently once the rock holds the rope; contacts with under half a degree of bend
  are dropped. `derive()` is memoised now (it runs the survey several times).
- **What it does.** A quickdraw 0.3 m out on a bulge, or 0.3 m in, gives one contact
  with about 5° of bend: 3 % of the pull held back on limestone, a few percent on the
  forces. A 60 cm quickdraw hanging under a 0.3 m bulge bends the rope 14° over the
  crown: 10 % on granite. A 0.1 m dimple gives none, because a 25 cm quickdraw reaches
  out of it. The effect is modest because the bends are; the coefficient is about
  twice the carabiner's.
- **Page: lengths.** Above the quickdraw table a stepper sets the length of all
  quickdraws (it moves the baseline of the "Quickdraws" row, 5 cm steps, 10 cm to
  1.2 m); every row has its own stepper (`S.geo.len[i]`, `null` = follows the rest),
  marked yellow when set, and one press makes them all the same again. Hash options
  `len=,,0.6,,` and `rock=granite`.
- **Sources** for the rock values: Manning, "Rescue System Mechanics, Interim Report"
  (2000), mra.org/wp-content/uploads/2016/05/ManningPaper.pdf, Table 1; Attaway, "The
  Mechanics of Friction in Rope Rescue", web.mit.edu/sp255/www/reference_vault/.

## The catches, reviewed (December 2026)

The user found static against hard too close and the soft catch unrealistic, and had
both checked by an independent reviewer (numbers: the 16 m example wall of the time, 75 kg on 85 kg, peak
on the climber).

- **Static is already the hard end**: 3.07 kN against 3.36 kN for a belayer who
  cannot be lifted. At the peak the belayer has risen 0.15 m; the 1.3 m of lift comes
  after it.
- **The old hard catch was the weakest possible one**: sitting down from rest as the
  rope comes taut, the belayer drops 10 cm before the rope carries them (+4.5 %).
  Now they let go `SIT_LEAD` = 0.1 s earlier (`with_catch(Catch::Hard)` sets
  `belayer_drop` and `belayer_fall_speed`): 3.43 kN, +11 %; +10 % at 60 and at
  120 kg. Much earlier and they land before the rope pulls, which is softer than
  static. With room to keep falling at 3 m/s the reviewer got +24 %; nothing a
  free-standing belayer does got further.
- **The soft catch was overdone**: gravity was off during the push and the rope's
  whole pull came on top (−31 %, take-off at 4.5 m/s, a 1 mm hop worth −13 %). Now
  `(pull·up − g).max(0) + push` in `BelayerBody::acceleration`: 2.40 kN, −22 %, and
  a hop that shrinks to nothing shrinks to static.
- **A jump begun before taut returned garbage** (rope left slack at the start).
  `LeadFall::early_jump` now puts the belayer where the push has got them and
  `Route::new` frees that rope, so the climber falls further. Clean down to −0.15 s,
  which is where the page's slider now stops; at −0.2 s the belayer outruns the rope
  and steps go unsettled.
- **Masses** enter correctly everywhere the reviewer checked.

## The whole-model audit (December 2026): found, not yet acted on

No bugs in rope law, chain solver, friction, geometry or energy bookkeeping; energy
closes, results are converged in step size. The model is stiff against change: no
plausible parameter moved the climber's peak by more than 15 %. Proposals, by effect:

1. **Bound the body spring.** It gives 0.25–0.31 m in the fitted range but 0.5 m in a
   hard fall (the paper's drop: 9.11 → 6.20 kN). Stiffen it beyond about 0.3 m.
2. **Friction as a range**, 0.13–0.22: ±5 % on the climber, ±0.4–0.5 m of belayer
   lift. The 0.178 recalibration is cosmetic.
3. **Unloading loss fades with rope length** (η as a material constant: critical at
   2.6 m, 0.29 at 30 m), where real rope hysteresis is largely rate-independent. Too
   much bounce and lift on long pitches; peaks unaffected. Touches `spans.rs`.
4. *(Done with the swing, December 2026.)* **Overhangs**: the climber falls straight down, but the strand from the last
   carabiner is longer than the height difference. Lowest point is 0.1 m (20°) to
   1.0 m (45°) too high, so ground-fall checks are optimistic on steep walls; force
   off by 5 % or less.
5. Petzl's rigid-mass test apparently had the device fixed to the anchor (from a
   search summary, unverified), so "rigid reads 25–55 % high" is not like for like.

## Weights against measurements (December 2026)

The user's question: why does the belayer's weight change the force so little?
`allow-research-domains.sh` in the repo root (run on the host) opens the sites the
sources came from; the two that vary how hard the belay end is held are now
examples.

- **Schad et al.** (pages.physics.ua.edu/faculty/schad/research, manuscript B; real
  falls, 73.7 kg climber, belayer 60/67/87/98 kg, Grigri, passive). Read off figures
  5 and 6. Climber force 60 → 98 kg: +20 % measured, +11 % model. Lift 1.5 → 0.55 m
  measured, 2.3 → 0.57 m model. Model forces 16–33 % above theirs (hip accelerometer
  × mass, not a load cell). `examples/schad.rs`.
- **DAV, bergundsteigen 132** (rigid weights 90 on 80 kg, a brake assistant at the
  first bolt with a measured brake factor). Near-free device: catch force within
  0.2 kN. Free → hardest brake: +26 % measured, +18 % model. `examples/dav.rs` (the
  device is a rock point with μ = ln(factor)/bend).
- The model's +11 % does not depend on rope or body (tried rigid and 3–10 kN/m): it
  is two-mass mechanics, √(reduced mass) gives 13 %. Leuthäusser's closed form gives
  4 % for Schad's set-up. So: right direction, half to two thirds of the measured
  size, and the measured size is itself modest. Nothing in the engine was changed
  for this.
- Lift is the sensitive one, and friction is the only lever on it: 0.20 instead of
  0.17 fits Schad's lifts and fall lengths (rope damping ×0.5 to ×4 and body damping
  ×4 do nothing). The DAV rig's redirect suggests 0.08–0.14 at 3.5 kN instead. Both
  inside the audit's 0.13–0.22; the default stays.
- Not useful for weights: Petzl (80/80 only), Leuthäusser's "belayer who can be
  lifted" (theory, compared to Petzl only), Weber State (fixed-point belays, factor
  1+), DAV Panorama 6/2016 (what could be held, no forces).

## The climber swings (December 2026)

`LeadFall::climber_swing: Option<Swing>` (`standoff`, `push_off`). `None` is the old
fall down the plumb line and is bit-for-bit what it was (all 62 earlier tests pass
untouched; `LeadFall::example()` has `None`). With it:

- Start: `standoff` out from the face at the climber's height (no wall given: out
  from the last bolt's plumb line). The rope beyond the last carabiner is the slanted
  distance plus slack, so `rope_out` grows and the audit's overhang finding (item 4
  below) is gone.
- `Route::new` flies the climber (out at `push_off`, down under g) until they are the
  rope's length from the carabiner, searching from the moment they pass its height;
  `route.taut` holds where they are and how fast. `free_fall` is the drop to there.
- In `simulate` the climber is a point `(out_there, height)`; the rope pulls along the
  line to the last carabiner, `below` is that slant length, and
  `route.turn_to_climber` keeps the last turn angle (friction, quickdraw load) in
  step. The last quickdraw itself stays where it settled for a climber straight
  below.
- The wall (only with `wall_overhang`, vertical or steeper; a slab is refused, and
  `wasm.rs` silently drops the swing there): when the harness comes within `standoff`
  of the plane, the speed into it is removed and recorded; `Outcome::climber_hit_wall`
  keeps the hardest (`WallHit { t, speed }`). No friction along the wall.
- Page: `HX` (0.34 m) is the standoff, `S.push` the push-off (`PUSHES`, in the
  Weights group, hash `push=1.5`), `summary.climber_swings`, `climber_wall_hit`
  (null under 0.3 m/s or after a ground fall), `climber_wall_km_h`,
  `series.climber_out_m`; the scene draws the climber there in the side view; each
  card has an "Into the wall" bar on a shared scale; a warning from `WALL_HARD`
  (3.5 m/s). The survey (`runRoute`) gets wall angle, standoff and push too, so the
  set-up view's free fall is the run's.
- Numbers (the 16 m example wall of the time, 75 kg on 85 kg, off at 0.5 m/s): soft 8.5, static 10.6, hard
  11.9 km/h; static with 60 / 120 kg belayer 8.4 / 11.5. Feet slipping: 4.4 / 6.2 /
  7.2. Forces move by under 3 % against the plumb fall at 0.5 m/s.
- Cost: none measurable (stress 6.5 ms, bench 770 ns/step, wasm 29 ms).
- Tests: nine in `lead.rs` from `a_climber_right_under_the_carabiner_swings_nowhere`
  on, one in `wasm.rs`, seven checks in `uitest.mjs`, a block in `sweep.js`.
- Weak points: push-off and standoff are guesses and the result follows them; a
  point has no legs; with a push and no slack the rope would tug in the first
  instants, which is ignored (taut is searched for only after the climber passes the
  carabiner's height); the pendulum has no damping except the wall.

## Settings sets (December 2026, chosen by the user)

How it came about: three drafts of the results (tabs, grid, side by side) that ran
every combination of the ticked options; the user liked the grid, found that
"complexity blows up quickly", and proposed "only one scenario and allow up to
settings configarions … a table of drafted settings that can be changed and cloned".
Of two drafts of that they chose "sets as list", with: "the catch should be part of
these setting but it should allow as the only setting to select multiple." All
drafts and the drafts folder are deleted. `HANDOFF-settings-sets.md` in the repo
root is the builder's own account, with the full lists of what was added and
removed, the audit of texts, and the traps.

- **One wall**, shared. **Up to six sets** (`MAX_SETS`, letters A–F). A set is one
  value for every setting (`FIELDS` in `1_core.js`: rope, device, slack, quickdraw
  length, climber and belayer weight, how the climber leaves the wall, bodies, jump
  height and timing, reaction, drop, rock, carabiner friction, grip) plus its
  **catches**, the one multi-select (`braced`, `soft`, `hard`, `rescue`; at least
  one; default the first three). `S.sets`, `S.cur` (the set on the wall), `S.focus`
  (`'r' + uid + '_' + catch`), `S.metric` (the number the grid shows). What used to
  be global in `S` (climber weight, friction, push …) is in the set; `BASE` is the
  default set.
- **Changing sets:** `newSet`, `cloneSet`, `removeSet` (never the last),
  `setValue`, `toggleCatch`. A set is named by what differs from A (`setName`);
  in files `B: Joker + 60 kg belayer - Soft catch` (ASCII, no commas).
- **Runs:** `computeRuns()` builds `ALL`, solves the shown set at once and leaves
  the rest to `pump()` between frames. At most 6 × 4 = 24 falls. From pressing Run
  to the first numbers / to all falls: 86 / 446 ms for 6 sets × 3 catches on the
  default wall, 194 / 1082 ms on a 100 m wall, 344 / 2028 ms with four catches
  there (the builder's measurements, median of five).
- **Results:** at first a grid of sets against catches with one number at a time;
  replaced the same month by groups drawn as cards, bars or a table (see "Defaults
  and the picture"). Pressing a set shows it on the wall and in the charts;
  pressing a fall selects it. The downloads hold every fall of every set.
- **Changed on the way, not asked for by name:** the tab "Set up" is "Wall"; the
  view switch reads "Side" / "Front"; help texts are one sentence each; an open
  panel closes on pointer-down outside the bar; `ropefall-falls.csv` has eight more
  columns (`set`, bodies, friction, grip, the catch parameters) and its
  `provisional` column is now right.
- **Waiting for the user's yes or no** (each removes or hides something; the dock's
  Slack stepper and the "Length of all quickdraws" stepper have since been removed,
  see "Defaults and the picture"): the "Side by side" table under the fold; warning marks in
  grid cells; a byte-order mark in the CSV; 32 px legend and view-switch buttons;
  renaming "Settings" to "Sets".
- **Not verified:** tablet width, a real touch screen, keyboard-only use, the front
  view with several sets, a refused fall among several sets, a fall-by-fall
  comparison of numbers with the page before (the default wall's peaks are the
  same).

## Wall height, tall routes, downloads (December 2026)

The user: "The wall height should also be selectable. (upper limit 100m) upper limit
quickdraws 30."; "Make the every number table not a table in the frontend but a link to
download the data as csv"; "let the user download a table for each graph for all
scenarios".

- **Wall height.** `S.geo.wall` in metres, in steps of five from `WALLS` (10 … 100; the default
  `WALL_M` = 16 is off that grid and stays until the stepper is used), a stepper
  "Wall" in the dock beside the angle. `WALL_LEN` is now a
  `let` that `fixGeo` keeps at `geo.wall + 0.1`. `setWall(m)` (`3_interact.js`)
  re-bolts the route: first quickdraw stays, the last keeps its distance to the top,
  the rest evenly at about the spacing they had, `MAX_DRAWS` = 30 at most; each new
  quickdraw takes sideways/bulge/length from the old one at the same place in the
  row. So a height change throws away hand-placed heights. Hash: `wall=40`.
- **The picture.** `viewWindow()` in `2_scene.js` decides what is shown and
  `camLayout` turns it into `cam.k` and `cam.gy` (the ground's pixel row, which may
  lie below the picture: nothing else had to change for panning). Up to 20 m
  (`TALL`) the whole wall, exactly as before. Taller (superseded, see "Defaults and
  the picture": the page no longer closes in by itself): whole wall while setting up,
  close in on the fall (from above the climber to 3 m below the lowest point of the
  falls shown, 16.6 m at least) once there are results; one magnifier button in the
  stage's tools flips it (`S.zoom`: null = the page chooses, `wall`, `near`; hash
  `zoom=`). `refreshAll` re-lays the camera whenever `camKey()` changes. Seen whole,
  quickdraw handles shrink (`placeHandles`), gap labels drop out, the scale goes to
  5 or 10 m steps (`scaleSVG`). On a narrow screen the four steppers stand in two
  rows and the ground sits 52 px higher on the set-up tab.
- **Not solved for tall walls:** close in, the belayer is out of the picture (their
  numbers are on the cards); seen whole at 100 m everything is 8 px per metre, so
  fine dragging needs the close view, which only frames the top of the route; a
  quickdraw in the middle of a 100 m wall cannot be dragged precisely.
- **The model on a long route** (`pace(q)` in `0_model.js`): more than ten points
  use a 0.25 ms step (peaks equal to the 0.1 ms step in the third decimal; samples
  stay 10 ms apart), and routes above 20 m run longer than 2.5 s after the rope
  comes tight (up to 4 s at 100 m), because a long rope is a soft spring: at 100 m
  the peak comes 1.1 s after tight and the swing meets the wall after 2 to 2.8 s.
  Up to ten points and 20 m nothing changed. Cost in the browser: 25 to 30 ms for the
  default fall, about 65 ms for 30 quickdraws on 100 m. Charts take their time axis
  (`SMAX`) and, above 16 m, their height axis from the falls shown.
- **What comes out on a long route:** softer and longer. Default settings, 10°:
  16 m wall 2.98 kN and 6.8 m of fall; 40 m 2.41 kN, 8.8 m; 100 m 2.00 kN, 12.5 m.
  The belayer is lifted into the first quickdraw in nearly every fall above 40 m
  (a soft pull that lasts long). The rope's parameters were fitted on 2.6 m of
  rope, so this is far extrapolation.
- **Downloads.** The "Every number" table is gone; the fold ("Charts and every
  number") ends in a card with two files: `ropefall-falls.csv` (one line per fall,
  about 42 columns) and `ropefall-over-time.csv` (one line per fall and 10 ms).
  Every chart has a small "table" button: time since letting go down the side, one
  column per fall (`chartCSV`), and the quickdraw chart one line per quickdraw
  (`drawsCSV`). All of them export `dataList()`, which is the falls on the page and
  which a results view with more falls than it shows should redefine (the grid
  draft does). Columns are named `r.full || r.name`.
- `#all` in the address now needs to be its own word (`wall=` contains "all").
- Checks: `uitest.mjs` reads the files the page hands over and walks the wall from
  16 to 100 to 10 m; `sweep.js` has a block of tall routes.

## Defaults and the picture, as the user set them (16 December 2026)

Each of these was asked for by the user in so many words; do not change them back.

- **The example:** wall 25 m, ten quickdraws 2 m apart, climber and belayer 70 kg
  each, and only the static belayer and the soft catch are simulated unless a set
  selects more. `EXAMPLE`, `EXAMPLE_DRAWS`, `BASE` in `1_core.js`. The first bolt is
  3.3 m along the wall: the user first said "the first one in 3m height", then, with
  the bolt at 3.0 m, "make the first draw a bit higher (3m)", which was read as the
  carabiner (25 cm below the bolt, where the rope runs) being 3 m above the ground.
  This reading is a guess and was told to the user. With the bolt at 3.0 m the static
  70-on-70 belayer was pulled into the first quickdraw at 5 km/h, which surprised the
  user; at 3.3 m they are lifted 1.9 m, all the room there is, without the warning
  (the soft catch still has it). The belay device is 1.0 m above the ground
  (`HARNESS_HEIGHT`, `BELAY_Y`) and stops 0.3 m short of the carabiner. Carabiner
  friction 0.20 in place of 0.17 gives 1.5 m of lift: the open question of raising
  the default is still with the user.
- **Words:** the button is "Simulate" (no count), the downloads card is "Download
  simulation results", the fold "Charts and simulation results".
- **The picture never zooms by itself** ("ruins the animation"): the whole wall, on
  the Wall tab and after Simulate. Above 25 m (`TALL`) the magnifier button closes
  in and back (`S.zoom === 'near'`); what the paragraph on tall walls below says
  about closing in once there are results no longer holds.
- **The height scale is on the left**, written on the wall (`scaleSVG(col)`; without
  a colour it gives the faint lines across, drawn behind the wall). It ends at the
  wall's rim. `SCALE_W` is the strip it takes: the legend, the set stepper
  (`.stagetop{left}`), the angle and the rope-tension scale start right of it. On a
  narrow picture the angle is written higher up (side view) or smaller (front view).
- **The "Shape the wall" hint is gone** (`#hintb`, both views).
- **The fall keeps its place across the tabs.** `refreshAll` used to clamp `S.s` to the
  Wall tab's short preview timeline, so coming back to Results showed the fall at the
  moment the rope comes tight with a play button instead of where it was left.
- A warning line had no gap to the cards below it with one set (`.rhead ~ .als`).
- **Found on the way:** how far a quickdraw must be pulled to nudge it or to take it
  off was measured in metres, so on a phone the 25 m wall lost a quickdraw to a
  30 px drag. The finger's way now counts as on a wall drawn at 40 px a metre
  (`reach()` in `3_interact.js`). On the tall default the slack's knob lies on the
  belayer's figure; the belayer is moved by the knob under the floor.
- **Tidied on the user's "You can first tidy up the UI":** the dock holds the wall only
  (angle, height, quickdraws); its Slack stepper is gone (slack is the handle on the
  picture and a setting of the set) and with it the two rows of steppers on a phone,
  so the wall is the same size on both tabs. The "Length of all quickdraws" stepper
  above the quickdraw table is gone (the set's Quickdraws slider does that; "Make all
  25 cm again" still appears when one has its own length). Two tile texts shortened.
  Still the user's to decide: the "Side by side" table under the fold, warning marks
  in grid cells, renaming "Settings" to "Sets", a byte-order mark in the CSV.
- **The results panel is the former draft D** (the user: "make the style d the new UI
  and remove all draft leftovers"). The user found that comparing sets (a grid of
  single numbers) "differs from how a single setting with multiple belay behaviours
  is displayed" (cards); of four drafts they took the one with two controls. The
  falls are sorted into groups once (`groupsNow()` in `5_results.js`; `S.group`: by
  set, by catch, or by any setting the sets differ in) and drawn as cards, bars or a
  table (`S.look`; `cardsHTML`, `barsHTML`, `tableHTML`). One set and six look the
  same; the one-number grid, its switch and `S.metric` are gone. Hash `group=`,
  `look=`. The fold with the charts is unchanged and stays with the set on the wall
  (the user: "the detail view can stay as is and should be scenario specific").
  No draft files are left; `build.py [source folder] [output name]` remains for the
  next time a draft is wanted (a draft is a copy of `src/` in its own folder).
- **Load, in body weights** (the user: "the force normalized on the leaders
  bodyweight … will probably describe well how hard the fall feels"):
  `peak_climber_g` = peak force ÷ (climber's kg × 9.81), in `MEAS` as "Load,
  × weight" and so in the cards, the bars, the table, the side-by-side table and
  the CSV. Told to the user: it is the right number to compare climbers of
  different weight; with one weight it is the kN on another scale; and how a fall
  feels also depends on how fast the force comes on and on the wall.
- **The page footer** (`<footer class="pfoot">` in `body.html`, below both columns):
  three centred links, "How it works", "Concepts", "Assumptions", each showing its
  section below the links, one at a time (action `about`). How it works says what
  is simulated and carries the note the user asked for ("Not the ground truth …
  Do not rely on it"); Concepts is a list of terms; Assumptions a three-column
  table (what, assumed, based on). All of it is static text: when a default or an
  assumption in the model changes, the table has to be changed by hand. There was
  an i button with a dialog for a few hours; the user had it removed, together
  with the line "For comparing setups …" (`#foot`, `paintFoot`).
- **The app is called Whipper** (the user, 16 December 2026: 'Please rename the app
  to "Whipper"'). Renamed: the name in the top bar, the page title, the texts, the
  built page (`web/whipper.html`, so the address ends in `/whipper.html`) and the
  downloads (`whipper-….csv`). Not renamed, as nobody sees them: the crate and its
  folder `ropefall/`, `ropefall.wasm`, the test hook `window.ropefall`, the
  `localStorage` key `ropefall.bar` and `ROPEFALL_URL`. The logo is the falling
  climber the user chose from ten ideas ("make the logo the second one"): the first
  `<svg>` in `body.html`, from which `build.py` also makes the browser tab's icon. Older parts of this file
  still say Ropefall.
- **Git and publishing** (16 December 2026). The folder is a git repository now
  (`main`); build output is ignored (`target/`, `web/ropefall.wasm`,
  `web/whipper.html`, `site/`), as are the two old exports that lie beside the
  project (`Ropefall.html`, `ropefall.zip`). `.github/workflows/pages.yml` tests and,
  on `main`, publishes to GitHub Pages; `web/site.mjs` makes the published folder
  with the icon files. The test job was run with `act` as the user asked; the
  publishing job cannot be run outside GitHub. See "Publishing" in the README.
- **One warning, no notes under the downloads** (17 December 2026; the user: "there
  are double warnings above the results and below downloads. and the harness
  comments should be in assumptions or concepts"). The selected fall's warnings are
  written once and in full above the results (`alertsHTML`); `notesHTML` and
  `caveat()` are gone. What those notes said is in the footer's Assumptions table
  (rows Bodies, Heights, Hard catch, Rescue catch).
- **Warnings in two kinds, opened at the mark** (17 December 2026; the user chose
  this from a page of five options and agreed to the limits). A fall's mark is
  amber or red after its worst warning (`summary.alerts`, `warning_level`); pointing
  at it, or pressing it (tap, Enter), opens the warnings beside it without selecting
  the fall (`warnTip` in `4_ui.js`, `markHTML` in `5_results.js`), the same in cards,
  bars and table. A warning is written nowhere else: the user had the line above
  the results removed, also for red ones. The limits are constants in `1_core.js` and a judgement, not a
  measurement: climber into the wall amber from 13 km/h (`WALL_HARD`), red from 20
  (`WALL_RED`); belayer into the wall or to below the first quickdraw amber from
  9 km/h (`BEL_WARN`), red from 15 (`BEL_RED`); belayer into the first quickdraw
  amber at any speed, red from 15; a fall that reaches the ground always red; the
  rope going slack again always amber. The number a warning is about has the same
  colour (`wallCls`). The Assumptions table has a row for it.
- **Names of the results** (17 December 2026, at the user's wish: "Climber" and
  "Belayer" alone do not say what is measured). Full names, used in bars, the
  side-by-side table, tooltips and Concepts: Fall distance, Ground clearance, Peak
  force on the climber / on the belayer / on the last quickdraw, Peak g-force on the
  climber, Impact speed into the wall, Belayer lift. Curves over time are "Force
  on ...", without "peak". Cards show the long form ("Peak force, climber", "Wall
  impact speed") and fall back to one word when the card is narrow (`two()`); the
  table's column heads stay one word with "peak kN" under them. Sentences, such as
  the warnings, still say "pull".
- **One main button instead of tabs** (17 December 2026; the user chose it from a
  page of three options). The Wall / Results tabs and the "Edit the wall" button in
  the picture are gone. `#barRun`, at the right end of the top bar, holds the one
  button: "Simulate" on the wall, "Edit the wall" on the results. R and Esc still
  do the same. `S.tab` is still `'setup'` or `'results'`, and `data-act="tab"` is
  what "Edit the wall" sends. Older notes in this file that speak of "the Wall
  tab" and "the Results tab" mean these two views.
- **Soft catch jumps 0.3 m by default** (was 0.5 m; the user's figure), in the page
  and in `DEFAULT_JUMP_HEIGHT`. Three Rust tests were tied to half a metre and now
  follow the constant.
- **Styling pass** (17 December 2026): two Opus reviewers listed about fifty
  inconsistencies; the plain ones are fixed. Kept as rules: labels in the picture
  come in two sizes only (24 px with 12.5 px text, and the 20 px kN chips on the
  rope); a label about a warning has the warning's colour (`lvl()` in
  `2_scene.js`); tinted boxes use `--crit-bg` and `--warn-bg`; numbers in results
  are weight 800, column heads 600, units 500; one decimal for kN, m and g in
  charts and tooltips too. The user was asked about four more and said to leave
  them as they are for now: the static belayer's red (close to the warning red),
  the dark Settings button while the sets are open, two looks of segmented
  controls (ink-filled Side/Front, white raised elsewhere), labels in the picture
  that can end up under Side/Front on a tall wall.
- **The results wait for the fall** (17 December 2026; the user chose it from four
  drafts). After Simulate the results panel stands there in its real layout, every
  box under its name, but with shimmering lines in place of what it says; when the
  fall has played to its end (or the time line is dragged there) the numbers come
  in. `S.shown` holds it; `renderResults` draws both states and `stripResults`
  takes numbers, marks and drawings out of the page while waiting; `reveal()` in
  `6_player.js` ends the wait. Pausing keeps the results hidden. A setting changed
  while the results are shown updates them at once. With reduced motion, and with
  `#tab=results` in the address, the results are shown at once. Decided by the
  user the same day: the kN labels in the picture stay visible during the fall;
  a phone should scroll down to the results when the fall ends (not built yet,
  see "Next").
- **A rope of the user's own: looked into, not built** (16 December 2026; the user:
  "leave it with these two ropes for now"). `examples/rope_fit.rs` shows what was
  found. A rope can be rebuilt from its data-sheet impact force alone, holding the
  proportions both ropes of the paper share (w3 = 0.522 w1, damping = 1.02 w1): both
  come out within 2.5 % of the calibrated ropes in an ordinary fall. The data
  sheet's dynamic and static elongation cannot be used: the calibrated model gives
  44 % and 5 % for the Cobra where the sheet says about 32.5 % and 7.8 %, and no
  rope of this model has all three sheet numbers. The check is on the same two
  ropes the proportions come from, so a third rope is untested.
- **The words on the page were gone through once** (16 December 2026): two readers
  listed about sixty fixes and they were applied. Rules that came out of it, to keep
  to when writing new text: the user's rule "use simulation not run" (a fall is
  simulated, "could not be simulated", "Simulating"); "pull" for the force on a
  person in a sentence, "Peak force on ..." as the name of the result (see "Names
  of the results" above), "impact force" only for the rope's rating;
  "G-force", in g, for the pull divided by the climber's weight (first "Load", then
  "× weight", which the user called "slop and incomprehensible"; g-force is the
  proper name: the force that is not gravity, per unit of weight); "last quickdraw", not "top"; "the rope comes tight"; "comes off" for the
  start of any fall ("lets go" is one of the three ways); "their stance"; km/h for
  every speed; kN, m and × weight to one decimal; curly apostrophes; "guess", not
  "placeholder" or "assumed"; and no feature is called "provisional" (the user:
  "you are still calling some texts provisional … texts of features"): the hard and
  the rescue catch carry no tag or asterisk any more, and what they rest on is said
  once under the charts, in Concepts and in the Assumptions table. The model's refusals in `lead.rs` were reworded too
  (they are shown after "could not be simulated:"). A result card shows "Above
  ground" and "Into wall" where it is wide enough and "Ground" and "Wall" where not
  (`two()` in `5_results.js`, a container query on `.fc`); `pill()` in `2_scene.js`
  keeps every label inside the picture. Left as they were on purpose: "Not the
  ground truth" (the user's own words), the heading "Build the fall", "Make all
  25 cm again", and the column names inside the time-series CSV.
- Hash options `climber=` and `belayer=` set set A's weights (the UI test uses them
  with `wall=16&draws=…` for the old example, where only the soft catch warns).
  `window.ropefall.state()` gives tests the state.

## Next, as the user asked on 17 December 2026

These two come first, in a fresh session.

1. **Friction looks too weak.** The user's words: "I believe the model is
   underestimating the impact of friction. If I build the draws to zig zag a lot
   they have hardly any effect on the actual fall depth, that is not my
   experience." Nothing has been looked at yet. Where to start: a zigzag of
   quickdraws on the wall, then compare fall distance, peak forces and the
   belayer's lift against the same route in a straight line, with the "Friction
   loss" column of the quickdraw table beside it. Things to check before
   believing either side: the carabiner friction falls as the load rises
   (`EXPONENT` 0.22, 0.17 at 2 kN), so in a hard catch it is at its lowest; a
   quickdraw swings to where the loaded rope holds it, which straightens a
   zigzag by the quickdraw's length; rope held back by friction stretches less
   between belayer and last quickdraw, which should shorten the fall and raise
   the force on the climber, and the user sees too little of that. Earlier
   question still open: raise the default carabiner friction to 0.20?
2. **A wall with more shape.** The user's words: "we want to make the wall even
   more configurable. We want to be able to shape the side view even more. Start
   from what we have now but be able to shape overhangs and roofs etc. We need
   some drafts for that." Today the side view is one straight wall at one angle,
   with a bulge or dimple of up to 0.3 m at each quickdraw. Show drafts first
   (the user's standing rule), as separate HTML files. The engine side matters
   as much as the drawing: the swing into the wall, the ground and rope on rock
   all assume one plane today, and item 4 below (rock the rope can touch away
   from the quickdraws: edges, roofs) becomes part of this.

3. **On a phone, scroll to the results when the fall ends.** The user said yes
   to this on 17 December 2026. The results are below the picture there, so the
   numbers coming in are not seen. In `reveal()` (`6_player.js`): when the top of
   `#results` is below the screen, scroll it into view, softly unless motion is
   reduced. Not on desk, where both are side by side.

## Suggested next steps

1. Try the page by hand on a phone and a tablet (touch drags, the settings row).
2. Have the user judge the wall-hit speeds against experience, and settle how a
   climber really comes off (the three push-off settings).
3. The audit's proposals above, the body spring first (the overhang distance is done).
4. Rock the rope can touch away from the quickdraws: edges, roofs, ledges.
5. Ask the user whether the body should scale with the person's weight, and whether
   their half-metre jump is the flight or the whole rise.
