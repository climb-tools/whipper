# Whipper: handover

Whipper simulates a climbing lead fall: a Rust engine, compiled to WebAssembly, inside
one offline HTML page. The owner climbs and judges results against experience. Physics,
sources and measurements: `docs/model.md`. History: the git log.

## Layout and commands

`src/`, `examples/` the engine · `web/src/` the page · `tests/web/` the checks ·
`tools/` build helpers · `out/` everything built (ignored).

```
make build      # out/whipper.wasm, out/whipper.html
make new        # the same page as out/whipper-new.html, to open beside another build
make test       # the quick gate, about half a minute once built: cargo test, wasm against
                # native, the measured falls, 180 random falls
make deep       # the slow gate, about two minutes, before a merge: lint, 300 random
                # falls, corner cases (out/sweep.txt, to read), the UI test, bench
make lint       # cargo fmt --check, clippy -D warnings, the JavaScript parses
make serve      # out/ on port 8081: http://localhost:8081/whipper.html
make uitest     # headless Chromium, desk and phone (~1 min; WHIPPER_URL, WHIPPER_PORT)
make validate   # the model against measured falls (data/cases), and against its own last numbers
make bench      # engine speed
make fuzz       # 300 random setups through the page's code: out/fuzz.jsonl
```

Keep `make test` under a minute: it is run after every change. What takes longer goes
into `make deep`. The fuzz fails on any class of finding that is not in the Makefile's
`KNOWN` and on any step the rope solver does not settle (`--known`); it shares its
cases out among processes (`--jobs`).

## How it fits

- `rope.rs` Leuthäusser's rope law. `chain.rs` the rope's step: how much rope slides
  past every contact, as one convex minimisation (Newton with a line search, sweeps
  behind it; it has an answer for any geometry). `taut.rs` the wall's outline and a taut
  string past it. `path.rs` the rope's way: every carabiner where the pulls on it
  balance, on a sling that only pulls and bends over rock; carabiners that meet push
  each other along the rope; the rope is laid over the rock's edges and lifted off them
  as everyone moves. `lead.rs`/`wall.rs` the fall: belayer and climber against the
  outline, friction at every contact (`Grip`: the capstan law for carabiners and rock,
  and `Brake`, a quickdraw that holds the rope back by a factor, such as an Ohm; the
  page does not offer brakes yet), rope on rock (`ROCK_ROUNDING`).
  Why it is built this way: `docs/plan/engine-plan.md`.
- `wasm.rs` ↔ `web/src/0_model.js`: `rf_*` exports, layouts documented in `wasm.rs`;
  changing one means changing both and the test vector together. Falls run in a Web
  Worker.
- Page: `0_wall.js` the wall; `1_core.js` state, settings sets, `modelRun`, `measure()`
  (everything read off the drawing, cached by `derive`; `rockPlaces` gathers the engine's
  rope on rock into the places shown); `2_scene.js` drawing; `3_interact.js` drags;
  `4_ui.js` controls; `5_results.js` results (each number's words once, in `NUM`);
  `6_player.js` playback and URL options. A fall is simulated exactly the Simulation
  time. `window.whipper` is for the UI test only.
- Checks: `tests/web/pagecore.js` loads the page's code into node (test-model, sweep,
  fuzz, friction-study); `cdp.mjs` drives Chromium (uitest, `tools/demo.mjs`).
- Traps: the UI test presses real coordinates (scroll clear of the sticky bar first);
  `patch()` keeps focus by `data-act` plus `data-k/v/d/i`, so a new control must be
  unique by those.

## The owner's rules

**Work.** Commit only when the owner says so. A new physical mechanism is planned with
the owner first; prefer coefficients on what exists over new code. Keep the model very
fast: `make bench` before and after engine changes. Small things are done at once.

**UI.** Simple and consistent: few controls, short texts, climbing words. Redesigns
come as HTML drafts first. Nothing appears, moves, zooms or is simulated by itself; a
changed setting goes back to the wall. No popups for limits: drags and steppers stop
silently, a button that cannot act is greyed.

**Words.** "Simulate", never "run". "Guess", not "placeholder". "Last quickdraw".
"Static catch". "The rope comes tight". km/h for speeds; kN, m and g to one decimal. A
warning says what happens, why it matters and what to change.

## Known limits

- Not modelled: rope weight, a climber with legs or sideways swing, tumbling or knocks
  on a slab (the climber slides as a point, friction 0.4, a guess), regaining footing,
  failed gear.
- Rope on rock: the engine finds it at every step, from the belayer to the climber. The
  coefficient grows with the length of rope on rock (edges of 5 cm radius at least, up
  to 1 m per place, ×2.7 at most). Guesses, listed in the page's Assumptions. The
  Overview's table shows the rock under the rope as it comes tight; the film and the
  results those of the fall.
- A quickdraw's carabiner can jump 25–45 cm as its bolt is moved past a lip.
- The rope's way is laid with the same pull in every piece, so friction does not lean
  the quickdraws, and slack rope does not droop. Points of the way closer than 6 cm
  (carabiners pushed together, one lying on the rock at an edge) turn the rope once
  between them (`BEND_SPAN`).
- Of quickdraws on bolts close together the last one need not hold the fall: one on a
  long sling hangs slack under a shorter one below it, and the page's "last quickdraw"
  then shows next to nothing.
- A long fall can still be going when the Simulation time ends (26 of 300 fuzz
  setups):
  the fuzz's known class `ends-while-falling`. Its other two: `jump` (one setup with
  88 m of rope where a kilogram more on the climber changes the fall by 0.75 m) and
  `belayer-above-climber` (one rescue catch).
- Against measurements (`make validate`; `docs/model.md`, "Against measured falls"):
  the rope's pulse is too slow (the force peaks 10 to 40 % earlier in six measured
  drops), and with rigid masses in ordinary falls the force is between right and a
  quarter low, by the source. Carabiner friction (0.17 with the load exponent) is
  one of several choices the falls fit as well, a plain 0.20 among them; the body's
  spring is 8 give or take 3 kN/m. `tests/e2e/calibrate.py` scans both. The rope's
  law and the paper's numbers stay, by the owner's word.
- Reviewed in December 2026 by two readers (mechanics; calibration). Corrected
  after it: a belayer in the air meets a tilted face square to it; the rope's pull
  on the belayer counts its sideways angle. Left and listed under Limits: the
  carabiners' place by equal pulls, the jump in tension when the rope comes tight
  again, no permanent set.
- The page's time step is 0.5 ms (`MODEL_DT`): the climber's peak force is within 0.2 %
  of a 0.01 ms step's in 99 falls of 100. The command line's is 0.1 ms.
- Long routes are slow: 30 quickdraws take 0.1 to 0.3 s a fall. To see where the time
  goes: `tests/web/dump-input.js`, then `examples/replay.rs` under `perf`.
- A ledge's result card says "hits the ground". Not tried on real phones, Firefox,
  Safari.

## Open

The work queue is `docs/todo.md`, in the owner's order.
