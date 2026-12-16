#!/bin/sh
# Serve web/ on port 8081, on every interface so a published sandbox port reaches it.
cd "$(dirname "$0")" && exec python3 -m http.server "${1:-8081}" --bind 0.0.0.0
