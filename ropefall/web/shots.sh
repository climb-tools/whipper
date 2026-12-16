#!/bin/sh
# Headless screenshots of the page at three widths, plus any console output.
# Usage: web/shots.sh [out-dir] ['#hash-options']   (serve web/ on port 8081 first, see serve.sh)
out="${1:-/tmp/ropefall-shots}"; hash="$2"; mkdir -p "$out"
url="${ROPEFALL_URL:-http://localhost:8081/whipper.html}"
for size in desk:1440,1000 tablet:820,1100 phone:390,844; do
  name="${size%%:*}"; wh="${size#*:}"
  for tab in setup results; do
    h="#x"; [ "$tab" = results ] && h="#tab=results&s=1.2"
    chromium --headless=new --no-sandbox --disable-gpu --hide-scrollbars \
      --screenshot="$out/$name-$tab.png" --window-size="$wh" --virtual-time-budget=5000 \
      --enable-logging=stderr "$url$h${hash:+&${hash#\#}}" 2>&1 | grep 'CONSOLE' | sed "s/^/$name-$tab: /"
  done
done
ls "$out"
