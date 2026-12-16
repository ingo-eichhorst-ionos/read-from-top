#!/bin/bash
# Records docs/demo.gif: a real Claude Code session in Docker with the mod
# installed, driven by keys and a mouse click. The session is resumed from a
# demo transcript (fixture.py), as the container is not logged in.
# Needs Docker, agg (asciinema's GIF renderer) and ffmpeg on the host.
set -euo pipefail
cd "$(dirname "$0")"
MOD="$(cd ../.. && pwd)"
docker build -q -t read-from-top-demo . >/dev/null
OUT="$(mktemp -d)"
SID=11111111-2222-4333-8444-555555555555
docker run --rm -v "$MOD:/mod-ro:ro" -v "$PWD:/demo:ro" -v "$OUT:/out" \
  -e COLS=100 -e ROWS=30 -e CAST=/out/demo.cast -e CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
  read-from-top-demo bash -c '
    mkdir -p ~/read-from-top && cd /mod-ro && tar --exclude=.git -cf - . | tar -xf - -C ~/read-from-top
    . /demo/setup.sh
    python3 /demo/fixture.py /tmp/w '"$SID"' >/dev/null
    python3 /demo/screen.py "claude --resume '"$SID"'" 7 show \
      0.1 "mark:A long reply. The view sits at its end." 2.5 "mark:Click ↑ top" 0.6 "click:↑ top" \
      2.8 "mark:Alt+↓  back to the bottom" 0.6 "\x1b[1;3B" \
      2.2 "mark:Alt+↑  start of the reply" 0.6 "\x1b[1;3A" \
      2.4 "mark:Alt+↑  the turn before" 0.6 "\x1b[1;3A" \
      2.4 "mark:Alt+↑  the very top" 0.6 "\x1b[1;3A" \
      2.4 "mark:Alt+↓  down again, here to the end" 0.6 "\x1b[1;3B" 2.5 show' >/dev/null
(cd "$OUT" && python3 "$OLDPWD/caption.py")
cp "$OUT/demo.gif" ../demo.gif
echo "Wrote docs/demo.gif"
