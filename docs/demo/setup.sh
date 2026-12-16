# Sets up a demo home: fullscreen view, onboarding done, /tmp/w trusted, the mod installed.
mkdir -p ~/.claude /tmp/w; echo '{"tui":"fullscreen"}' > ~/.claude/settings.json
echo '{"hasCompletedOnboarding":true,"theme":"dark","projects":{"/tmp/w":{"hasTrustDialogAccepted":true}}}' > ~/.claude.json
claude plugin install read-from-top --marketplace ~/read-from-top >/dev/null 2>&1; cd /tmp/w
