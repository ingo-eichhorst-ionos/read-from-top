# Claude Code in a terminal emulator, for recording docs/demo.gif.
FROM node:22-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends python3-pyte && rm -rf /var/lib/apt/lists/*
# Install scripts are off; only Claude Code's own one runs, to fetch its binary.
ARG CLAUDE_CODE_VERSION=2.1.348
RUN npm install -g --ignore-scripts @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} \
 && node "$(npm root -g)/@anthropic-ai/claude-code/install.cjs"
RUN useradd -m tester
USER tester
WORKDIR /home/tester
