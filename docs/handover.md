# Whipper: handover

Whipper simulates a climbing lead fall: a Rust engine, compiled to WebAssembly, inside
one offline HTML page. The owner climbs and judges results against experience. Physics,
sources and measurements: `docs/model.md`. History: the git log.

## Layout and commands

`src/`, `examples/` the engine · `web/src/` the page · `tests/web/` the checks ·
`tools/` build helpers · `out/` everything built (ignored).

```
make build      # out/whipper.wasm, out/whipper.html
make test       # cargo test, wasm against native (fails on a disagreement), corner cases
make lint       # cargo fmt --check, clippy -D warnings, the JavaScript parses
make serve      # out/ on port 8081: http://localhost:8081/whipper.html
make uitest     # headless Chromium, desk and phone (~4 min; WHIPPER_URL, WHIPPER_PORT)
make bench      # engine speed
make fuzz       # random setups through the page's code
```

## How it fits

- `rope.rs` Leuthäusser's rope law; `spans.rs` the rope chain (friction at each contact,
  Newton solve; unsettled steps are counted and count in the peaks); `lead.rs`/`wall.rs`
  the fall, quickdraws that stop at the rock, points under 1 cm merged, the wall outline.
- `wasm.rs` ↔ `web/src/0_model.js`: `rf_*` exports, layouts documented in `wasm.rs`;
  changing one means changing both and the test vector together. Falls run in a Web
  Worker.
- Page: `0_wall.js` the wall; `1_core.js` state, settings sets, rope on rock
  (`rockContacts`, `contactRuns`, `ROCK_CONTACT`, `rockMean`), `modelRun`, `measure()` (everything
  read off the drawing, cached by `derive`); `2_scene.js` drawing; `3_interact.js` drags;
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
- Rope on rock: coefficient grows with contact length (edges ≥ 5 cm radius, up to 1 m
  per contact, ×1.9 at most); a contact over several corners is one bend, its rope a
  little long. Guesses, listed in the page's Assumptions.
- A rigid quickdraw cannot bend over a corner: its carabiner can jump 25–40 cm as the
  bolt passes a lip.
- Rope on rock during the catch (`rockMean`): a time average over the first simulation,
  from the rope coming tight to the climber's peak force, then a second simulation with
  the averaged contacts as fixed points. Where the rope lifts off one between two
  quickdraws, it has no friction there, but the rope is still taken through it; below
  the first quickdraw and beyond the last it runs straight past. The Overview's table
  shows the contacts as everyone starts; the film shows the fall's.
- Every quickdraw but the first is held at full sling length, like a rod, so a sling can
  push the rope. Wrong in about 1 in 7 fuzz setups with quickdraws close together on
  different sling lengths. Carabiners that come together during the fall are not grouped.
  Both are in `docs/todo.md`.
- Unsettled solver steps remain in some falls, and case 188 (Hard catch, zigzag wall)
  blows up: the belayer's rock contact, in `docs/todo.md`.
- A ledge's result card says "hits the ground". Not tried on real phones, Firefox,
  Safari.

## Open

The work queue is `docs/todo.md`, in the owner's order.
