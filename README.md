# Whipper

Whipper shows what happens when a lead climber falls.

You draw a wall, place the quickdraws, the climber and the belayer, and press
Simulate. The page plays the fall and tells you how far the climber drops, how
hard the rope pulls on climber and belayer, and how fast the climber swings into
the wall.

You can compare up to six sets of settings side by side: another rope, a
lighter belayer, more slack, a soft catch instead of a static belayer.

**It is only a model.** It is simplified and has been checked against just a
few measured falls. Use it to compare setups. Do not rely on it for real
climbing, for gear or for safety.

## Try it

The page is one file that works offline. Build it, then open
`ropefall/web/whipper.html` in a browser.

    cd ropefall
    ./build-wasm.sh
    python3 web/build.py

You need Rust with the `wasm32-unknown-unknown` target, and Python 3.

## Tests

    cd ropefall
    cargo test                 # the model
    web/serve.sh &             # serves the page on port 8081
    node web/uitest.mjs        # drives the page in a headless Chromium

The page tests need Node 22 or newer and Chromium.

Every push is tested on GitHub. When the tests pass on `main`, the page is
published to GitHub Pages.

## What is where

- `ropefall/src/` is the model, written in Rust and compiled to WebAssembly.
- `ropefall/web/src/` is the page.
- `ropefall/README.md` explains the model: the rope, friction at the
  quickdraws, the catches, and how it compares with measured falls.
- `HANDOVER.md` is the project's working log.

## Where the physics comes from

The rope follows Ulrich Leuthäusser's model from "The physics of a climbing
rope under a heavy dynamic load" (2017). The rest is described in
`ropefall/README.md`, with its sources.
