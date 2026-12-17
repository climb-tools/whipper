# One entry point for building, testing and serving Whipper.
# Everything made goes to out/ (and Cargo's target/). Needs Rust with the
# wasm32-unknown-unknown target, Python 3, Node 22+; the UI test and the site need Chromium.

PORT ?= 8081

.PHONY: help build test lint uitest serve site bench fuzz demo clean

help:
	@echo "make build    the model (native and wasm) and the page: out/whipper.html"
	@echo "make test     Rust tests, the wasm against the native program, corner cases"
	@echo "make lint     cargo fmt --check and cargo clippy -D warnings"
	@echo "make uitest   drive the served page in headless Chromium (serve it first)"
	@echo "make serve    serve out/ on port \$$PORT (default 8081)"
	@echo "make site     what is published to GitHub Pages: out/site"
	@echo "make bench    engine speed: examples bench and stress"
	@echo "make fuzz     random falls through the page's own code: out/fuzz.jsonl"
	@echo "make demo     record docs/demo.gif (needs ffmpeg and gifsicle; the page on port 8088)"
	@echo "make clean    remove out/ and target/"

build:
	cargo build --release
	tools/build-wasm.sh
	python3 web/build.py

test: build
	cargo test --release
	node tests/web/test-model.js
	node tests/web/sweep.js

lint:
	cargo fmt --check
	cargo clippy --all-targets -- -D warnings

uitest:
	node tests/web/uitest.mjs

serve:
	web/serve.sh $(PORT)

site:
	node tools/site.mjs

bench:
	cargo run --release --example bench
	cargo run --release --example stress

fuzz: build
	rm -f out/fuzz.jsonl
	node tests/web/fuzz.js --out out/fuzz.jsonl

demo:
	python3 web/build.py
	python3 -m http.server 8088 --bind 127.0.0.1 --directory out >/dev/null 2>&1 & pid=$$!; sleep 1; node tools/demo.mjs; s=$$?; kill $$pid; exit $$s

clean:
	cargo clean
	rm -rf out
