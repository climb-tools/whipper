# One entry point for building, testing and serving Whipper.
# Everything made goes to out/ (and Cargo's target/). Needs Rust with the
# wasm32-unknown-unknown target, Python 3, Node 22+; the UI test and the site need Chromium.

PORT ?= 8081

.PHONY: help build new test deep lint validate uitest serve site bench fuzz demo clean

help:
	@echo "make build    the model (native and wasm) and the page: out/whipper.html"
	@echo "make new      the same page as out/whipper-new.html, to open beside another build's whipper.html"
	@echo "make test     the quick gate, about a minute: Rust tests, the wasm against the native program, the measured falls, 180 random falls"
	@echo "make deep     the slow gate, before a merge: lint, 300 random falls, corner cases, the UI test, speed"
	@echo "make validate the model against the measured falls in data/cases, and against its own last numbers"
	@echo "make lint     cargo fmt --check, cargo clippy -D warnings, and the page's and the tests' JavaScript parse"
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

new: build
	python3 web/build.py web/src whipper-new.html

# What the fuzz finds on every run and is known: see docs/handover.md, known limits.
KNOWN = ends-while-falling,jump,belayer-above-climber

test: build
	cargo test --release
	node tests/web/test-model.js
	python3 tests/e2e/validate.py
	node tests/web/fuzz.js --cases 180 --jobs 4 --known $(KNOWN)

# The UI test serves out/ itself on a port of its own when nothing answers on 8081.
deep: build lint
	cargo test --release
	node tests/web/test-model.js
	python3 tests/e2e/validate.py
	node tests/web/fuzz.js --cases 300 --jobs 8 --known $(KNOWN)
	node tests/web/sweep.js > out/sweep.txt
	curl -sf -o /dev/null http://127.0.0.1:$(PORT)/whipper.html || { python3 -m http.server $(PORT) --bind 127.0.0.1 --directory out >/dev/null 2>&1 & echo $$! > out/serve.pid; sleep 1; }; \
	node tests/web/uitest.mjs; s=$$?; [ -f out/serve.pid ] && kill `cat out/serve.pid` && rm -f out/serve.pid; exit $$s
	cargo run --release --example bench

validate:
	cargo build --release
	python3 tests/e2e/validate.py

lint:
	cargo fmt --check
	cargo clippy --all-targets -- -D warnings
	mkdir -p out && cat web/src/*.js > out/page-check.js && node --check out/page-check.js
	for f in tests/web/*.js tests/web/*.mjs tools/*.mjs; do node --check $$f || exit 1; done
	python3 -m py_compile tests/e2e/validate.py
	for f in data/cases/*.json tests/e2e/baseline.json; do python3 -m json.tool $$f >/dev/null || exit 1; done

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
	node tests/web/fuzz.js --jobs 8 --out out/fuzz.jsonl

demo: build
	python3 -m http.server 8088 --bind 127.0.0.1 --directory out >/dev/null 2>&1 & pid=$$!; \
	for i in $$(seq 1 50); do curl -sf -o /dev/null http://127.0.0.1:8088/whipper.html && break; sleep 0.2; done; \
	node tools/demo.mjs; s=$$?; kill $$pid; exit $$s

clean:
	cargo clean
	rm -rf out
