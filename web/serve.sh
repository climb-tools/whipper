#!/bin/sh
# Serve out/ (the built page, the site, test output) on port 8081, on every interface so a published sandbox port reaches it.
mkdir -p "$(dirname "$0")/../out" && cd "$(dirname "$0")/../out" && exec python3 -m http.server "${1:-8081}" --bind 0.0.0.0
