# Claude Code in a terminal emulator, for recording docs/demo.gif.
FROM node:22-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends python3-pyte && rm -rf /var/lib/apt/lists/*
RUN npm install -g @anthropic-ai/claude-code
RUN useradd -m tester
USER tester
WORKDIR /home/tester
