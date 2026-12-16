# read-from-top

**The problem:** when Claude Code finishes a long reply, you are left at its end. To read it from the beginning, you scroll back up by hand and hunt for the line where it started.

**The fix:** this mod for Claude Code takes you to the start of the reply in one step. Click `↑ top` under the reply, or press **Option+↑** (Alt+↑ on Windows and Linux) at the prompt. Press again to go further back, and **Option+↓** to go down again.

![A click on ↑ top and Option/Alt+↑ / ↓ in a Claude Code session: the view jumps to the start of the reply, to the bottom, and back](docs/demo.gif)

## Features

| Control | Effect |
|---|---|
| **Option+↑** (Mac) / **Alt+↑** (Windows, Linux) at the prompt, configurable | Brings the start of the last reply to the top of the screen. Each further press goes one section further back: intermediate text, your prompt, earlier turns. Past the first section it goes to the very top. |
| **Option+↓** / **Alt+↓** at the prompt, configurable | Jumps to the next section below the view. When there is none, it goes to the very bottom. |
| **`↑ top`** in the bottom right corner of long replies | A click jumps to the start of that reply. |
| **`/read-from-top`** | Checks in the running session what the mod needs, and names the fix for what is missing. |

When new output arrives, the jump back starts again from the newest reply.

At the very top or the very bottom, the mod shows a hint. It picks one at random from eight lines per direction, never the same one twice in a row. The lines are in `hooks/hints.ts`.

## Where it works

| Where Claude Code runs | `↑ top` button | Shortcuts | Tested |
|---|---|---|---|
| Terminal on macOS (Terminal, iTerm2, Ghostty, WezTerm, the terminal of Zed, VS Code, Cursor or a JetBrains IDE) | yes, in the fullscreen view | yes, with Option as Meta | Zed |
| Terminal on Linux, and WSL | yes, in the fullscreen view | yes | installer and mod tests on Debian 12 (Docker); not yet in a real Linux terminal |
| Terminal on Windows (Windows Terminal, PowerShell, the terminal of an IDE) | yes, in the fullscreen view | yes | installer in PowerShell 7 on Linux (Docker); not yet on Windows |
| VS Code extension (the Claude Code panel) | shows; whether the jump works is not tested | no: keys reach a mod only in a terminal | no |
| Desktop app | shows; jump not tested | no | no |
| Mobile app, Remote Control | shows; jump not tested | no | no |
| Web (claude.ai/code) | only if the mod is installed in the cloud session (see [Installation](#installation)) | no | no |

In the apps (desktop, VS Code, mobile) the mod cannot ask in advance whether the app lets a mod scroll its conversation. So the button shows there, and the first refused jump hides it on that surface, with a short message. An app could also accept the jump and not move; the mod cannot see that. `/read-from-top` says per app whether a jump was accepted, refused, or not tried yet.

## Shortcuts

Both shortcuts are settings of the mod:

| Setting | Default | Does |
|---|---|---|
| `backKey` (Jump back shortcut) | `meta+up` | Start of the last reply, then further back |
| `forwardKey` (Jump forward shortcut) | `meta+down` | Next reply below the view, then the bottom |

`meta` is the Option key on a Mac and the Alt key on Windows and Linux. Change the shortcuts in `/config`, where each one is a row, or with the installer. Or set them in `~/.claude/settings.json`:

```json
{
  "pluginConfigs": {
    "read-from-top@read-from-top": {
      "options": { "backKey": "ctrl+shift+up", "forwardKey": "ctrl+shift+down" }
    }
  }
}
```

That key is for the installed mod. Loaded with `--plugin-dir`, it is `read-from-top` or `read-from-top@inline`. A change reloads the mod with the new shortcuts.

**Format:** modifiers joined by `+`, then one key, in any case.

- Modifiers: `ctrl`, `shift`, `meta`. `alt` and `option` mean `meta`. At least one is needed, so the prompt keeps its own keys.
- Keys: a letter, digit or punctuation mark, or `up`, `down`, `left`, `right`, `pageup` (`pgup`), `pagedown` (`pgdn`), `home`, `end`, `return` (`enter`), `tab`, `escape` (`esc`), `backspace`, `delete`, `space`.
- Examples: `meta+up`, `ctrl+shift+k`, `meta+pageup`.
- Not possible: the Cmd and Windows keys (the terminal does not pass them on), and `ctrl+c`, `ctrl+d`, `ctrl+z`, which Claude Code keeps for itself. A key your terminal, IDE or desktop takes for itself never arrives either, such as Ctrl+↑ on a Mac (Mission Control).

A shortcut that does not read, or two that are the same, fall back to the defaults, and a message at the start of the session says so. The hints name the shortcuts as you set them, with Option on a Mac and Alt elsewhere.

## Requirements

- **In a terminal: Claude Code in the fullscreen view.** Set `"tui": "fullscreen"` in `~/.claude/settings.json` (on Windows `%USERPROFILE%\.claude\settings.json`). In the classic view the transcript lives in the terminal's scrollback, and no mod can scroll there. Without the fullscreen view the mod shows no button, and its shortcuts do what they would do without the mod. The first press says so once. Inside tmux, Claude Code starts in the classic view by default.
- **For the shortcuts: a terminal that sends Option or Alt as Meta.** Terminals on Linux and Windows do so by default. On a Mac most do not: see [Troubleshooting](#troubleshooting). The button works without it.
- Built and tested with Claude Code 2.1.347.

## Installation

Unpack the archive or clone the repository, for example to `~/claude-mods/read-from-top`. Keep the folder there: Claude Code reads the mod from it.

**macOS, Linux and WSL:** in the terminal you use Claude Code in (not inside a Claude Code session), run:

```sh
~/claude-mods/read-from-top/install.sh
```

**Windows** (the installer is tested in PowerShell 7 on Linux, not yet on Windows or in Windows PowerShell 5.1): in PowerShell or Windows Terminal, run:

```powershell
powershell -ExecutionPolicy Bypass -File $HOME\claude-mods\read-from-top\install.ps1
```

The installer checks each requirement and asks before it changes anything:

| Check | When it fails, the installer offers to |
|---|---|
| Claude Code is installed, and its version | (warns when older than the tested version) |
| `"tui": "fullscreen"` in the settings | set it (inside tmux it also warns that tmux starts the classic view) |
| The shortcuts: it shows them, Enter keeps them, or you type others (`ctrl+shift+up`). With Option or Alt in them, it asks you to press Option+↑ or Alt+↑ once, to see that it arrives as Meta+↑ (Enter skips the test) | in Zed on a Mac: set `option_as_meta`; elsewhere it names what to change, or lets you choose shortcuts without Option or Alt |
| The mod starts with Claude Code | install it: `claude plugin install read-from-top --marketplace <folder>` |

Each file it changes is backed up first (`*.bak-read-from-top-<time>`). Run it again at any time: when all is in place, it changes nothing. `install.sh --check` and `install.ps1 -Check` only check.

Then start a new Claude Code session and run `/read-from-top`. It checks the same from inside, in the session as it runs.

The desktop app and the VS Code extension on the same computer read the same user settings, so the installed mod should load there too. That is not tested yet.

**Without the installer:**

- **For one session:** `claude --plugin-dir ~/claude-mods/read-from-top`
- **Permanently:** `claude plugin install read-from-top --marketplace ~/claude-mods/read-from-top`. This adds the folder as a marketplace in your user settings and installs the mod from it.
- **From GitHub**, also in an app or a cloud session, at the Claude Code prompt: `/plugin install read-from-top --marketplace ingo-eichhorst/read-from-top`. This needs `.claude-plugin/marketplace.json` on the repository's main branch.

**Changing the mod:** An installed mod is read from its folder, but not watched: after an edit, run `/reload-plugins`. A folder loaded with `--plugin-dir` is watched, and the mod reloads by itself.

**Removing it:** `claude plugin uninstall read-from-top@read-from-top`, then `claude plugin marketplace remove read-from-top`.

## Troubleshooting

First run `/read-from-top` in a Claude Code session. It says whether the fullscreen view is on, whether a shortcut has reached the mod, and on which surfaces the button shows. Outside a session, `install.sh --check` or `install.ps1 -Check` checks the settings, and `/plugin` shows whether `read-from-top` is active.

| What you see | Cause | Fix |
|---|---|---|
| No `↑ top` button under long replies in a terminal | Claude Code runs in the classic view, not in fullscreen. | Set `"tui": "fullscreen"` in the settings and restart. To try it without changing your settings: `claude --plugin-dir ~/claude-mods/read-from-top --settings '{"tui":"fullscreen"}'` |
| The same, inside tmux | tmux starts the classic view by default. | As above; `/read-from-top` shows whether it took. |
| The shortcut shows the hint "Jumps work in the fullscreen view only" | The keys arrive, but there is no fullscreen view to scroll. | As above. |
| Option+↑ does nothing at all on a Mac, not even a hint | The terminal does not send Option as Meta, so the key never reaches the mod. | Turn on Option as Meta in your terminal (see below), or set other shortcuts (see [Shortcuts](#shortcuts)). |
| Alt+↑ does nothing on Windows or Linux | Something before Claude Code takes Alt+↑: the terminal, the IDE, tmux or the desktop. | Free the key there, or set other shortcuts. |
| In an app: "This app did not let the mod scroll" | The app does not let mods scroll its conversation. | Nothing to fix in the mod: the button stays hidden there until the mod reloads. |

**Option as Meta on a Mac, by terminal:**

| Terminal | Setting |
|---|---|
| macOS Terminal | Settings › Profiles › Keyboard › "Use Option as Meta key" |
| iTerm2 | Settings › Profiles › Keys › "Left/Right Option key": `Esc+` |
| Zed (built-in terminal) | In `~/.config/zed/settings.json`: `"terminal": { "option_as_meta": true }`. It is off by default. |
| VS Code, Cursor (built-in terminal) | Setting `"terminal.integrated.macOptionIsMeta": true` |
| Ghostty | In `~/.config/ghostty/config`: `macos-option-as-alt = true` |

With Option as Meta on, Option no longer types special characters in that terminal (on a German layout for example `@`, `~`, `[`, `]`, `{`, `}`, `\|`). If you need them, keep the setting off and change `backKey` and `forwardKey` instead.

## How it works

The mod changes no reply and sends nothing anywhere. It hooks into these places in Claude Code:

- **`ui.render` for `AssistantMessage`:** The mod records each block that starts a reply (`isFirstOfReply`, the block with the ⏺). Under long replies it draws the button.
- **`ui.render` for `UserMessage`:** The mod records your prompts, so walking back also reaches your question.
- **`ui.render` for `AbovePrompt`:** The mod reads whether the transcript is scrolled back (`view.isScrolledBack`). That tells it whether you are already at the bottom. It draws no row there.
- **`session.start`, `session.load`, `session.end` and `state.set`:** The mod takes back the jump targets kept with the conversation after a reload, a restart, `/resume`, `/branch` or `/rewind`, and starts over after `/clear`.
- **`ui.key` at the prompt:** The mod takes its two shortcuts. Its matcher names only their keys, so no other key waits on the mod.
- **`command.run` for `/read-from-top`:** The check. It reads the fullscreen state the command is run in (`presentation.isFullscreen`), the platform (`$.session.info()`), the surfaces the session draws on (`$.session.surfaces()`), and whether a shortcut has reached the mod. It changes nothing.
- **Off the terminal** (desktop app, VS Code, mobile app) the mod draws only the button. Those surfaces count what is in view in their own units and may draw the session at the same time as the terminal, so they keep their own reply starts and never change the terminal's jump targets.

### What is in view

For each message, Claude Code reports which part is in view (`onScreen` with `first`, `last` and `of`):

- `first = 0`: The start of the message is visible.
- `first > 0`: The start has scrolled out of view at the top.
- `null`: The message is not in view.

### The jump rules

- **Jump back** (Option+↑) jumps to the nearest start above the view. When the last reply is already fully visible, the mod skips to the section before it, because a jump to it would not move anything. When no section is left above, it goes to the very top (`scroll:top`). Only there does the hint show.
- **Jump forward** (Option+↓) jumps only to a section that lies wholly below the view. At the end of the transcript, a section already in view cannot be moved to the top. When no such section is left, it goes to the very bottom (`scroll:bottom`). Only there does the hint show.
- When you press quickly several times, the mod counts on from the last jump target. The terminal does not have to report the new position first.

### Reloads, resumes and rows the mod has not seen

- The mod keeps its jump targets with the conversation (`$.state` with `lasts: "transcript"`). A reload of the mod (after an edit or a changed shortcut), a restart with `--continue` or `--resume`, `/resume`, `/branch` and `/compact` bring them back. `/rewind` brings back the targets of that point. `/clear` starts without them.
- After a swap of the conversation, the terminal draws the rows from its cache, without a drawing the mod sees. So the kept targets are the only source then.
- When the mod meets a conversation it has not seen from the start (it loaded into a running session, or a resumed conversation from before the mod), it does not know the older rows. Past the first row it knows, jump back then pages up (`scroll:pageUp`) instead of jumping to the very top, so it does not skip those rows. Jump forward from up there comes back to the first known row.
- A row the mod has not seen that comes into view while you scroll back is not added: its place among the known rows is not known.
- A prompt you just sent is drawn for a moment under the id `placeholder`, then under its own id. The mod never takes the first one as a target.
- When a target is no longer drawn, the same key press goes on to the next one without a message. After three such rows in one press, the mod asks you to press again.

### When the button shows

- The mod estimates the height of a reply from its text: its lines plus the wraps at the current terminal width.
- The button shows from half the terminal height, but at least from 15 rows.
- The estimate does not depend on the scroll position, so the button does not come and go as you scroll.

### How long a key press waits

Claude Code gives a key hook only 50 ms to answer. The mod starts the scroll call (`$.ui.scroll`) before it answers, so the call counts as your own input. Only then may a mod scroll the transcript. The terminal answers the call in about a millisecond, so the mod waits for that answer for at most 25 ms, and for all skipped rows of one press together for at most 35 ms. A later answer is handled when it comes. When a jump fails for another reason, the mod shows the reason in a short message.

## Limits

- **Rows from before the mod loaded** are not jump targets, and older replies get the button only when Claude Code draws them again, for example when you change the window width. In a session the mod sees from its start, this does not happen. This also applies to conversations from before version 0.5, which kept no targets with the conversation.
- **Keys that arrive together** (pasted, or sent in one write by a tool such as `tmux send-keys`) do not reach the mod: Claude Code passes no such keys to key hooks. Keys you press, even quickly, arrive one by one.
- **When you scroll by hand,** the mod learns the new position only from the `onScreen` reports. After a long scroll by hand, the first key press can miss. The second one lands.
- **The height estimate is rough.** Code blocks and tables sometimes take more rows in the terminal than estimated.
- The mod keeps at most 400 jump targets. Older ones drop out.

## Files

| File | Content |
|---|---|
| `.claude-plugin/plugin.json` | Name, version and description of the mod |
| `.claude-plugin/marketplace.json` | Makes the folder a marketplace, so `claude plugin install` can install the mod from it |
| `install.sh` | Installer for macOS, Linux and WSL: checks the requirements and installs the mod, asking before each change |
| `install.ps1` | The same for Windows (PowerShell 5.1 and 7) |
| `hooks/hooks.json` | Names the hooks module |
| `hooks/register.tsx` | The hooks: record messages, draw the button, take the keys, keep the targets across reloads |
| `types/index.d.ts` | The type of the jump targets kept in the session's state |
| `hooks/anchors.ts` | Jump logic and height estimate, testable without a terminal |
| `hooks/check.ts` | The text of `/read-from-top` |
| `hooks/check.test.ts` | Tests of the check, per platform and surface |
| `hooks/hints.ts` | The hints for the very top and the very bottom, picked at random |
| `hooks/keys.ts` | Reads the shortcuts from the settings |
| `hooks/keys.test.ts` | Tests of reading and matching the shortcuts |
| `hooks/anchors.test.ts` | Tests of the jump logic and the hints |
| `hooks/button.test.tsx` | Tests of the button: long reply, short reply, no fullscreen, the apps' surfaces, a refused jump |

## Check and test

```sh
claude plugin validate ~/claude-mods/read-from-top
claude plugin test ~/claude-mods/read-from-top
```

The installers were tested in Docker against a real Claude Code (2.1.348): `install.sh` under bash 5 on Debian 12, once each with jq, with only python3 and with only node as the JSON tool; `install.ps1` in PowerShell 7 on Linux. The runs covered a fresh install, a rerun, a disabled mod, a mod installed for one project, other shortcuts, a key that does not arrive, and a `settings.json` that is not valid JSON. After the install, `claude -p "/read-from-top"` without `--plugin-dir` loaded the mod. The key test ran on a pseudo terminal, not in a real terminal. On macOS, `install.sh` ran under bash 3.2 against a stand-in for `claude`. Not tested: Windows itself, Windows PowerShell 5.1.

The mod itself was also run in a real Claude Code session (2.1.348, fullscreen view) on a terminal emulator in Docker, driven by keys and a mouse click: the button shows under a long reply, a click on it and Alt+↑ / Alt+↓ jump as described above, and `/read-from-top` sees the shortcuts arrive. `docs/demo/record.sh` repeats that run and records `docs/demo.gif`; the long reply in it comes from a demo transcript, as the container is not logged in. `docs/demo/overlay.py` then draws the mouse pointer, a ring around the click and the pressed keys onto the frames (it needs agg, ffmpeg and Pillow).

## Customize

- **Button threshold:** `MIN_ROWS_FOR_BUTTON` in `hooks/register.tsx`
- **Hints:** the lists `top`, `bottom` and `empty` in `hooks/hints.ts`
- **Button text:** `<Text dimColor>↑ top</Text>` in `hooks/register.tsx`
- **Shortcuts:** the settings `backKey` and `forwardKey` (see [Shortcuts](#shortcuts))
