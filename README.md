# read-from-top

When Claude Code finishes a long reply, you are left at its end. This mod takes you to the start of the reply in one step: click `↑ top` under the reply, or press **Option+↑** (Alt+↑ on Windows and Linux) at the prompt.

![A click on ↑ top and Option/Alt+↑ / ↓ in a Claude Code session: the view jumps to the start of the reply, to the bottom, and back](docs/demo.gif)

| Control | Effect |
|---|---|
| **Option+↑** / **Alt+↑** at the prompt | Start of the last reply. Each further press goes one section further back (intermediate text, your prompt, earlier turns), then to the very top. |
| **Option+↓** / **Alt+↓** at the prompt | Next section below the view, then the very bottom. |
| **`↑ top`** under long replies | Jumps to the start of that reply. |
| **`/read-from-top`** | Checks what the mod needs in the running session and names the fix for what is missing. |

## Requirements

- **Claude Code in the fullscreen view:** `"tui": "fullscreen"` in `~/.claude/settings.json`. In the classic view the terminal owns the scrollback and no mod can scroll it. Inside tmux, Claude Code starts in the classic view by default.
- **For the shortcuts, a terminal that sends Option/Alt as Meta.** Linux and Windows terminals do by default; on a Mac most don't (see [Troubleshooting](#troubleshooting)). The button works without it.
- Tested with Claude Code 2.1.347.

In the desktop app, VS Code and the mobile app the mod shows only the button (keys reach a mod only in a terminal). If the app refuses the jump, the button hides there.

## Installation

Clone or unpack the repository, for example to `~/claude-mods/read-from-top`, and keep the folder there. Then run, outside a Claude Code session:

```sh
~/claude-mods/read-from-top/install.sh          # macOS, Linux, WSL
```

```powershell
powershell -ExecutionPolicy Bypass -File $HOME\claude-mods\read-from-top\install.ps1   # Windows
```

The installer checks the Claude Code version, the fullscreen setting, whether Option/Alt+↑ arrives as Meta, and whether the mod is installed. It asks before each change and backs up each file it edits. `--check` (`-Check` on Windows) only checks. Then start a new session and run `/read-from-top`.

Without the installer:

- One session: `claude --plugin-dir ~/claude-mods/read-from-top`
- Permanently: `claude plugin install read-from-top --marketplace ~/claude-mods/read-from-top`
- From GitHub: `/plugin install read-from-top --marketplace ingo-eichhorst/read-from-top`
- Remove: `claude plugin uninstall read-from-top@read-from-top`, then `claude plugin marketplace remove read-from-top`

## Shortcuts

Set `backKey` (default `meta+up`) and `forwardKey` (default `meta+down`) in `/config`, with the installer, or in `~/.claude/settings.json`:

```json
{
  "pluginConfigs": {
    "read-from-top@read-from-top": {
      "options": { "backKey": "ctrl+shift+up", "forwardKey": "ctrl+shift+down" }
    }
  }
}
```

The format is modifiers joined by `+`, then one key. The modifiers are `ctrl`, `shift` and `meta`, and `alt` or `option` also mean `meta`. Each shortcut needs at least one modifier. The keys are a letter, digit or punctuation mark, or one of `up`, `down`, `left`, `right`, `pageup`, `pagedown`, `home`, `end`, `return`, `tab`, `escape`, `backspace`, `delete` and `space`.

These don't work as shortcuts:
- The Cmd and Windows keys: terminals don't pass them on.
- `ctrl+c`, `ctrl+d` and `ctrl+z`: Claude Code keeps them for itself.
- Keys your terminal or desktop takes for itself, such as Ctrl+↑ on a Mac.

An invalid shortcut falls back to its default, and the mod shows a message when the session starts.

In the terminal of VS Code and its forks (such as Cursor), Option/Alt+↑ and +↓ arrive as Ctrl+↑ and Ctrl+↓: VS Code's own key bindings send them so, on every platform. For `meta+up` and `meta+down` the mod takes those Ctrl keys too, so the defaults work there without a setting.

## Troubleshooting

Run `/read-from-top` first.

| Symptom | Cause | Fix |
|---|---|---|
| No `↑ top` button, or the hint "Jumps work in the fullscreen view only" | Classic view | Set `"tui": "fullscreen"` and restart. To try it once: `claude --plugin-dir ~/claude-mods/read-from-top --settings '{"tui":"fullscreen"}'` |
| Option+↑ does nothing on a Mac, not even a hint | The terminal doesn't send Option as Meta | Turn it on (below), or choose other shortcuts |
| Alt+↑ does nothing on Windows/Linux | Something takes Alt+↑ first (terminal, IDE, tmux, desktop) | Free the key there, or choose other shortcuts |

**Option as Meta on a Mac:**

| Terminal | Setting |
|---|---|
| macOS Terminal | Settings › Profiles › Keyboard › "Use Option as Meta key" |
| iTerm2 | Settings › Profiles › Keys › "Left/Right Option key": `Esc+` |
| Zed | `~/.config/zed/settings.json`: `"terminal": { "option_as_meta": true }` (off by default) |
| VS Code, Cursor | None for Option+↑/↓ (see [Shortcuts](#shortcuts)). Other Option shortcuts: `"terminal.integrated.macOptionIsMeta": true` |
| Ghostty | `~/.config/ghostty/config`: `macos-option-as-alt = true` |

With Option as Meta on, Option no longer types special characters (on a German layout `@ ~ [ ] { } |`). If you need them, change the shortcuts instead.

## Limits

- **Rows from before the mod loaded** are not jump targets. Past the first row the mod knows, jumping back pages up instead of jumping to the very top.
- **Pasted keys and keys sent in one write** (`tmux send-keys`) don't reach the mod. Keys you press do.
- **After scrolling by hand,** the first press can miss; the second one lands.
- **The button appears from an estimated height.** Code blocks and tables can take more rows than estimated.
- **At most 400 jump targets** are kept per conversation. They come back after a reload of the mod, `--continue`, `/resume`, `/branch`, `/rewind` and `/compact`.

## Development

```sh
claude plugin validate .
claude plugin test .
```

The jump logic is in `hooks/anchors.ts`, the hooks in `hooks/register.tsx` and the hint texts in `hooks/hints.ts`. A folder loaded with `--plugin-dir` reloads by itself when you edit it. An installed mod needs `/reload-plugins`. `docs/demo/record.sh` records the demo GIF.
