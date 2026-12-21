# Whipper

With Whipper you can see how a lead fall plays out: how far the climber falls,
how the rope catches them, and what happens to the belayer.

You start by setting up the climb. You shape the wall, place the quickdraws, and
put the climber and the belayer where you want them.

Then you choose the details: the rope, the belay device, the weights of the
climber and the belayer, the amount of slack, and how the belayer catches the
fall. You can save several versions of these settings and look at them side by
side.

Each fall is shown as a short film, with numbers below it. If you change
something, you can simulate again and see what is different.

This is a simplified model. It is meant for comparing situations, not for
deciding what is safe.

![Whipper: building a wall and simulating a fall](docs/demo.gif)

## Build

You need Rust with the `wasm32-unknown-unknown` target, Python 3, and for the
tests Node 22+ and Chromium.

    make build      # out/whipper.html: one file that works offline

Open `out/whipper.html` in a browser, or serve it:

    make serve      # out/ on port 8081: http://localhost:8081/whipper.html

## Test

    make test       # the quick gate, under a minute: the model's tests, the wasm against the native program, measured falls, 180 random falls
    make deep       # the slow gate, a few minutes: lint, 300 random falls, corner cases, the UI test, speed
    make lint       # cargo fmt --check, cargo clippy -D warnings, the JavaScript parses
    make uitest     # drives the served page in headless Chromium, desk and phone at once (run make serve first)
    make validate   # the model against measured falls (data/cases), and against its own last numbers
    make bench      # engine speed

## Publish

Every push and pull request is tested on GitHub (`.github/workflows/pages.yml`). When the tests
pass on `main`, `make site` builds `out/site` and it is published to GitHub
Pages (Settings > Pages > Source: "GitHub Actions").

## What is where

- `src/` the model in Rust, compiled natively and to WebAssembly; `examples/` studies.
- `web/` the page; `tests/web/` its checks; `tools/` build helpers; `out/` all output.
- `docs/model.md` the model: the rope, friction, the catches, comparison with
  measured falls. `docs/handover.md` the current state and working rules.

The rope follows Ulrich Leuthäusser's model from "The physics of a climbing
rope under a heavy dynamic load" (2017).
