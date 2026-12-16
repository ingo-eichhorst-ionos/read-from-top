#!/bin/bash
# Records docs/demo.gif: a real Claude Code session in Docker with the mod
# installed, driven by keys and a mouse click. The session is resumed from a
# demo transcript (fixture.py), as the container is not logged in. overlay.py
# then draws the mouse pointer, a ring around the click and the pressed keys.
# Needs Docker, agg (asciinema's GIF renderer), ffmpeg and Python with Pillow on the host.
set -euo pipefail
cd "$(dirname "$0")"
MOD="$(cd ../.. && pwd)"
docker build -q -t read-from-top-demo . >/dev/null
OUT="$(mktemp -d)"
SID=11111111-2222-4333-8444-555555555555
docker run --rm -v "$MOD:/mod-ro:ro" -v "$PWD:/demo:ro" -v "$OUT:/out" \
  -e COLS=80 -e ROWS=24 -e CAST=/out/demo.cast -e CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
  read-from-top-demo bash -c '
    mkdir -p ~/read-from-top && cd /mod-ro && tar --exclude=.git -cf - . | tar -xf - -C ~/read-from-top
    . /demo/setup.sh
    python3 /demo/fixture.py /tmp/w '"$SID"' >/dev/null
    python3 /demo/screen.py "claude --resume '"$SID"'" 7 show \
      0.1 "label:" \
      2.2 "label:start of the reply" 0 "click:↑ top" 0.6 show \
      2.0 "label:to the bottom" 0 "key:down" 0.6 show \
      1.8 "label:start of the reply" 0 "key:up" \
      2.6 show' >"$OUT/screens.txt"
(cd "$OUT" && python3 "$OLDPWD/overlay.py")
cp "$OUT/demo.gif" ../demo.gif
echo "Wrote docs/demo.gif (stills of each step in $OUT)"
