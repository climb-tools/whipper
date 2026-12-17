# Whipper: handover

Whipper simulates a climbing lead fall. A Rust crate holds the physics; the same crate
compiles to WebAssembly and runs inside one self-contained, offline HTML page. The
owner climbs and judges the results against experience.

This file is the current state and the owner's rules. History is in the git log; the
model's physics, sources and checks against measurements are in `docs/model.md`; the
doc comment at the top of each `src/*.rs` file is the reference for the code.

## Layout

| Path | What |
|---|---|
| `Cargo.toml`, `src/` | the engine (no dependencies); `src/main.rs` is the CLI (`paper`, `drop`, `lead`) |
| `examples/` | studies: `petzl`, `schad`, `dav` (measured falls), `stress`, `bench`, `zigzag`, `far_belayer`, `rope_fit` |
| `web/` | the page: `src/` (concatenated in file-name order), `fonts/`, `build.py`, `serve.sh` |
| `tests/web/` | checks: `uitest.mjs`, `test-model.js`, `sweep.js`, `fuzz.js`, `friction-study.js`, `pagecore.js` |
| `tools/` | `build-wasm.sh`, `site.mjs` (the published site), `shots.sh` (screenshots) |
| `out/` | everything made (ignored): `whipper.wasm`, `whipper.html`, `site/`, test output, CSVs |
| `.github/workflows/pages.yml` | CI: lint, build, tests, UI test; on `main` publishes `out/site` to GitHub Pages |

## Commands

```
make build                 # native CLI, out/whipper.wasm, out/whipper.html
make test                  # cargo test --release, wasm vs native, about 180 corner cases
make lint                  # cargo fmt --check, cargo clippy --all-targets -D warnings
make serve [PORT=8081]     # serves out/ on every interface
make uitest                # clicks and drags the served page, desk and phone (about 4 min)
make site                  # out/site: index.html and its icons
make bench                 # examples bench and stress: engine speed
make fuzz                  # random valid setups through the page's own code -> out/fuzz.jsonl
make clean
```

`node tests/web/uitest.mjs [out-dir]` takes `WHIPPER_URL` (default
`http://localhost:8081/whipper.html`), `WHIPPER_PORT` (Chromium's debugging port, default
9333; use another for a second run at the same time) and `CHROME`. Run it alone: two
heavy browser jobs at once skew its speed checks. `tools/shots.sh [out-dir] ['#hash']`
takes screenshots at three widths. `python3 web/build.py [source folder] [name]` builds a
draft (a copy of `web/src` in its own folder) to `out/<name>`.

Tools: Rust with `rustfmt`, `clippy` and the `wasm32-unknown-unknown` target, Node 22+,
Python 3, Chromium. `tools/build-wasm.sh` falls back to `-Zbuild-std` (needs `rust-src`)
without the wasm target. In the sandbox the owner opens the page at
`http://localhost:8081/whipper.html` after `sbx port publish <sandbox> 8081:8081`.

## How the pieces fit

Units are SI in the crate (m, s, kg, N); the page converts N to kN. `x` points out from
the foot of the wall toward the belayer, `y` up, `z` sideways along the wall.

1. **Rope** (`rope.rs`): Leuthäusser's law per unit strain, two ropes (Cobra, Joker),
   each fitted by the paper to one drop test. **Drop test** (`drop.rs`) reproduces the
   paper and is what the lead model reduces to.
2. **Rope chain** (`spans.rs`, crate-private): weightless rope, one span per quickdraw,
   each contact sticks until one side exceeds `ratio ×` the other; Newton with a
   tridiagonal solve. Read the comment on `TURN_RATE` before touching it. Unsettled
   steps are counted in `unsettled_steps` and count in the peaks.
3. **Lead fall** (`lead.rs`, `wall.rs`): `LeadFall` in, `Outcome` out. `Route` turns 3D
   into 1D: each quickdraw swings to the bisector of its rope's bend, stopped at the rock;
   points closer than 1 cm become one point. Belayer and climber are point masses with
   bodies that give; catches: braced (Static catch), soft, hard, rescue. A wall outline
   (`wall_profile`) gives the swing into the wall, ledges as ground, and the belayer's
   clearance; `follow_slide` goes on while the belayer still slides.
4. **Wasm boundary** (`wasm.rs` and `web/src/0_model.js`): exports `rf_*`. Write f64s at
   `rf_input(n)`, call `rf_lead` or `rf_route`, read `rf_output`; on 1 `rf_message` is the
   reason. Call `rf_input` before taking `memory.buffer` (it can grow memory). `rf_wall`,
   `rf_follow`, `rf_extra` carry the outline, following the slide, and extra results. The
   layouts are documented in `wasm.rs`; changing one means changing `wasm.rs`, `OUT_*` and
   `writeInput` in `0_model.js`, and the test vector in `wasm.rs` together.
5. **Page** (`web/src`): `0_model.js` loads the wasm and runs falls in a Web Worker;
   `0_wall.js` the wall (`W`, also `S.geo`: outline `ctrl`, `draws` along it);
   `1_core.js` state `S`, up to six settings sets, `FIELDS`, `derive()`/`measure()`
   (rope on rock: `rockContacts()`, `contactRuns()`, `ROCK_CONTACT`), `modelRun()`,
   warnings; `2_scene.js` drawing; `3_interact.js` drags; `4_ui.js` bar, panels,
   handlers; `5_results.js` results, charts, CSV; `6_player.js` playback, URL hash
   options, boot. `window.whipper` and `STAT` exist only for the UI test.
6. **Tests**: `cargo test` (92 tests); `test-model.js` runs the wasm under Node beside the
   native CLI; `sweep.js` corner cases and rope-on-rock checks; `uitest.mjs` real
   pointer presses in headless Chromium; `fuzz.js` finds faults, does not fix them;
   `friction-study.js` old against new rope-on-rock friction.

Traps: the UI test presses real coordinates, so scroll an element clear of the sticky
bar first (`mid(sel)`); on a phone a press on the picture never becomes a click, so
"pressed elsewhere" listens to `pointerdown`; `patch(el, html)` keeps focus by a selector
from `data-act` plus `data-k/v/d/i`, so a new control must be unique by those; download
file names are ASCII without commas (no byte-order mark in the CSV).

## The owner's working rules

**Work.** Commit only when the owner says so. A new physical mechanism is planned with
the owner before it is built: "sections where under rope tensions the rope touches the
rock must be found and friction coefficients must be applied" — prefer coefficients on
what exists over new code; plumbing, refactors and bugs with a clear cause need no plan.
Keep the model very fast ("make sure the model stays very performant"): run
`make bench` and `node tests/web/test-model.js` before and after any change to
`spans.rs` or the time loop in `lead.rs`, report the numbers, no allocation in the time
loop. Small things are done at once ("everything takes really long"); a list of faults
"for a new session" is written down, not passed on.

**UI.** "Keep it simple and consistent!": few buttons and options, short texts, climbing
words rather than media words. A redesign comes as two or three openable HTML drafts
first, and is built into `web/src` only after the owner has chosen; small additions
asked for by name go straight in. Nothing appears by itself and pushes the page around:
a control that comes and goes has a fixed place in its row or head, keeps its space
when hidden, and looks like its neighbours. No note for something the user just did.
Nothing is calculated or shown on its own: a fall is simulated only when Simulate (or
replay) is pressed; a changed setting goes back to the wall. The picture never zooms or
rescales by itself ("only if the wall requires it"); scroll-to-zoom is a toggle, off by
default. No message popups for limits: "remove the unsupported setup popups … yet still
enforce it" — a drag, key or stepper stops at the limit silently, a button that cannot
act is greyed. A message for something not allowed has the title "Unsupported setup"
and one plain sentence ("The wall may only …", "The wall may not …").

**Words.** "Simulate", never "run" (a fall is simulated, "could not be simulated",
"Simulating"). "Guess", not "placeholder" or "assumed"; no feature is called
"provisional". "Last quickdraw", not "top". "Static catch", one name everywhere. "The
rope comes tight"; "comes off" for the start of any fall; "their stance"; "pull" for the
force on a person in a sentence, "Peak force on …" as a result's name, "impact force"
only for the rope's rating; "G-force", in g, for the pull per body weight. Units: km/h
for every speed; kN, m and g to one decimal; curly apostrophes. A warning says what it
is about: what happens, why it matters, what to change, and it does not fire for what a
climber thinks normal.

## Known limits

- Not modelled: rope weight and stretch waves; a climber with legs, a sideways swing,
  sliding down a slab; regaining footing; jumping outward off a ledge; a skipped or
  failed quickdraw; falling while clipping; bodies that differ between people.
- Rope on rock: contact length gives the coefficient, rock's × (radius ÷ 5 cm)^0.22,
  radius capped at 1 m per contact; a contact over several corners goes to the engine as
  one bend, its rope a little long. All guesses, listed in the page's Assumptions.
- A rigid quickdraw cannot bend over a corner: near a corner the carabiner can jump
  25–40 cm and the bend move at once from carabiner to rock (`sweep.js` prints `note`
  lines). A quickdraw that drapes over the corner would remove it: new mechanism, needs
  the owner's yes.
- The belayer, once sliding, brakes with half their grip and slides to the point under
  the first quickdraw (`examples/far_belayer.rs`). Belayer 1 m out on a 30–45° overhang
  with the rescue catch as a run: about 0 kN and many unsettled steps (not fixed).
- A ledge's result card still says "hits the ground". Not tried on a real touch screen,
  Firefox or Safari.

## Open with the owner

1. **The belayer pulled forward** needs a better model. The owner: "how many G and what
   direction they come from. falling and being dragged can be a real problem". Ask what
   they see at the crag before proposing a rule.
2. **Planned, not built** (the owner: "that would be cool yes"; plan each first): the
   climber sliding down a slab; a quickdraw draping over a lip.
3. **Rope on rock, decided**: 1 m counted per contact (the owner: "1m per spot yes");
   a contact over several corners stays one bend (each corner as its own point was
   tried: rope at most 5 cm shorter on the study's bulges, but unsettled steps came back
   and a soft-catch spike 2.54 → 2.77 kN; the owner: "drop"). **Unsettled steps** are
   being diagnosed (tall wall soft catch ~497 per fall; share across the fuzzer): a
   sturdier solver only if not complicated and with `stress` unchanged.
4. **Friction**: raise the default carabiner friction from 0.17 to 0.20? Build the slack
   correction (the slack the climber pulls through the quickdraws, about −0.15 to −0.2 m)?
5. **Results the owner finds too small**: hard catch against static, the weights, zigzag
   quickdraws. Asked, not answered: what a normal catch looks like for them; whether the
   harm is the jolt or the wall; is the 0.3 m soft-catch jump the flight or the whole
   rise; should the body scale with the person's weight; realistic values for every guess.
6. **Wording**: the warning "the belayer is pulled … to below the first quickdraw" (the
   owner: "not clear what the warning is actually about"; four wordings proposed, none
   chosen). Whether the page's own stops ("No room for another quickdraw", "Six sets at
   most", "Keep one catch") take the title "Unsupported setup". The texts on the wall
   configuration page: ask which and how.
7. **Still the owner's to decide**: the "Side by side" table under the fold, warning
   marks in grid cells, renaming "Settings" to "Sets", a byte-order mark in the CSV.
   Wall height scales heights only (angles change): the owner, "todays approach is okay".
8. **Code clean-up** from the frontend review's "Slop and consistency": one belayer figure
   (`standRig` in `0_wall.js` and `belayerRig` in `2_scene.js` can drift), shared
   rounding and face-height helpers, the action dispatcher (about 30 `else if` arms), one
   hash parser, colours as custom properties, CSS by component.
9. **Names**: the repository and folder stay `fall-simulator`; the owner renames them.
