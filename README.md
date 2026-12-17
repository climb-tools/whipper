# Whipper

Whipper shows what happens when a lead climber falls.

You draw a wall, place the quickdraws, the climber and the belayer, and press
Simulate. The page plays the fall and tells you how far the climber drops, how
hard the rope pulls on climber and belayer, and how fast the climber swings into
the wall. You can compare up to six sets of settings side by side.

**It is only a model.** It is simplified and has been checked against just a
few measured falls. Use it to compare setups. Do not rely on it for real
climbing, for gear or for safety.

## Build

You need Rust with the `wasm32-unknown-unknown` target, Python 3, and for the
tests Node 22+ and Chromium.

    make build      # out/whipper.html: one file that works offline

Open `out/whipper.html` in a browser, or serve it:

    make serve      # out/ on port 8081: http://localhost:8081/whipper.html

## Test

    make test       # the model's tests, the wasm against the native program, corner cases
    make lint       # cargo fmt --check, cargo clippy -D warnings
    make uitest     # drives the served page in headless Chromium (run make serve first)
    make bench      # engine speed

## Publish

Every push is tested on GitHub (`.github/workflows/pages.yml`). When the tests
pass on `main`, `make site` builds `out/site` and it is published to GitHub
Pages (Settings > Pages > Source: "GitHub Actions").

## What is where

- `src/` the model in Rust, compiled natively and to WebAssembly; `examples/` studies.
- `web/` the page; `tests/web/` its checks; `tools/` build helpers; `out/` all output.
- `docs/model.md` the model: the rope, friction, the catches, comparison with
  measured falls. `docs/handover.md` the current state and working rules.

The rope follows Ulrich Leuthäusser's model from "The physics of a climbing
rope under a heavy dynamic load" (2017).
