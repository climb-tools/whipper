#!/bin/sh
# Build the model as WebAssembly: out/ropefall.wasm.
#
# Uses the installed wasm target (rustup target add wasm32-unknown-unknown).
# Without it, falls back to compiling the standard library from source,
# which needs the rust-src component.
set -e
cd "$(dirname "$0")/.."
if rustup target list --installed 2>/dev/null | grep -q '^wasm32-unknown-unknown$'; then
    cargo build --release --lib --target wasm32-unknown-unknown
else
    RUSTC_BOOTSTRAP=1 cargo build --release --lib --target wasm32-unknown-unknown \
        -Zbuild-std=std,panic_abort
fi
mkdir -p out
cp target/wasm32-unknown-unknown/release/ropefall.wasm out/ropefall.wasm
ls -l out/ropefall.wasm
