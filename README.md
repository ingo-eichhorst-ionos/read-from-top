# read-from-top

A mod for Claude Code: read long replies from the top. It jumps to the start of a reply, so you do not have to scroll up after a long answer.

## Features

| Control | Effect |
|---|---|
| **Option+↑** at the prompt (configurable) | Brings the start of the last reply to the top of the screen. Each further press goes one section further back: intermediate text, your prompt, earlier turns. Past the first section it goes to the very top. |
| **Option+↓** at the prompt (configurable) | Jumps to the next section below the view. When there is none, it goes to the very bottom. |
| **`↑ top`** in the bottom right corner of long replies | A click jumps to the start of that reply. |

When new output arrives, Option+↑ starts again from the newest reply.

At the very top or the very bottom, the mod shows a hint. It picks one at random from eight lines per direction, never the same one twice in a row. The lines are in `hooks/hints.ts`.

## Shortcuts

Both shortcuts are settings of the mod:

| Setting | Default | Does |
|---|---|---|
| `backKey` (Jump back shortcut) | `meta+up` | Start of the last reply, then further back |
| `forwardKey` (Jump forward shortcut) | `meta+down` | Next reply below the view, then the bottom |

Change them in `/config`, where each one is a row. Or set them in `~/.claude/settings.json`:

```json
{
  "pluginConfigs": {
    "read-from-top": {
      "options": { "backKey": "ctrl+up", "forwardKey": "ctrl+down" }
    }
  }
}
```

A plugin loaded with `--plugin-dir` may be keyed `read-from-top@inline` instead. A change reloads the mod with the new shortcuts.

**Format:** modifiers joined by `+`, then one key, in any case.

- Modifiers: `ctrl`, `shift`, `meta`. `alt` and `option` mean `meta`. At least one is needed, so the prompt keeps its own keys.
- Keys: a letter, digit or punctuation mark, or `up`, `down`, `left`, `right`, `pageup` (`pgup`), `pagedown` (`pgdn`), `home`, `end`, `return` (`enter`), `tab`, `escape` (`esc`), `backspace`, `delete`, `space`.
- Examples: `meta+up`, `ctrl+shift+k`, `meta+pageup`.
- Not possible: the Cmd key (the terminal does not pass it on), and `ctrl+c`, `ctrl+d`, `ctrl+z`, which Claude Code keeps for itself.

A shortcut that does not read, or two that are the same, fall back to the defaults, and a message at the start of the session says so. The hints name the shortcuts as you set them.

## Requirements

- **Claude Code in fullscreen mode.** Set `"tui": "fullscreen"` in `~/.claude/settings.json`. In the classic mode the transcript lives in the terminal's scrollback, and no mod can scroll there. Without fullscreen the mod shows no button, and its shortcuts do what they would do without the mod. The first press says so once.
- **A terminal that reports Option+arrow as Meta.** If Option+↑ does nothing, make the terminal send Option as Meta. In the macOS Terminal the setting is "Use Option as Meta key" (Settings › Profiles › Keyboard). The button works without this setting.
- Built and tested with Claude Code 2.1.347.

## Installation

1. Unpack the archive, for example to `~/claude-mods/read-from-top`.
2. Load the mod in one of these ways:
   - **For one session:** `claude --plugin-dir ~/claude-mods/read-from-top`
   - **Permanently:** Add the folder to `~/.claude/settings.json`. Separate several folders with `:`.

     ```json
     {
       "env": {
         "CLAUDE_CODE_PLUGIN_DIRS": "~/claude-mods/read-from-top"
       }
     }
     ```

3. Restart Claude Code. Then check with `/plugin` that `read-from-top` is active.

Claude Code watches a folder loaded this way. When you change a file, the mod reloads by itself.

## How it works

The mod changes no reply and sends nothing anywhere. It hooks into these places in Claude Code:

- **`ui.render` for `AssistantMessage`:** The mod records each block that starts a reply (`isFirstOfReply`, the block with the ⏺). Under long replies it draws the button.
- **`ui.render` for `UserMessage`:** The mod records your prompts, so walking back also reaches your question.
- **`ui.render` for `AbovePrompt`:** The mod reads whether the transcript is scrolled back (`view.isScrolledBack`). That tells it whether you are already at the bottom. It draws no row there.
- **`session.start`, `session.load`, `session.end` and `state.set`:** The mod takes back the jump targets kept with the conversation after a reload, a restart, `/resume`, `/branch` or `/rewind`, and starts over after `/clear`.
- **`ui.key` at the prompt:** The mod takes its two shortcuts. Its matcher names only their keys, so no other key waits on the mod.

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
| `hooks/hooks.json` | Names the hooks module |
| `hooks/register.tsx` | The hooks: record messages, draw the button, take the keys, keep the targets across reloads |
| `types/index.d.ts` | The type of the jump targets kept in the session's state |
| `hooks/anchors.ts` | Jump logic and height estimate, testable without a terminal |
| `hooks/hints.ts` | The hints for the very top and the very bottom, picked at random |
| `hooks/keys.ts` | Reads the shortcuts from the settings |
| `hooks/keys.test.ts` | Tests of reading and matching the shortcuts |
| `hooks/anchors.test.ts` | Tests of the jump logic and the hints |
| `hooks/button.test.tsx` | Tests of the button: long reply, short reply, no fullscreen |

## Check and test

```sh
claude plugin validate ~/claude-mods/read-from-top
claude plugin test ~/claude-mods/read-from-top
```

## Customize

- **Button threshold:** `MIN_ROWS_FOR_BUTTON` in `hooks/register.tsx`
- **Hints:** the lists `top`, `bottom` and `empty` in `hooks/hints.ts`
- **Button text:** `<Text dimColor>↑ top</Text>` in `hooks/register.tsx`
- **Shortcuts:** the settings `backKey` and `forwardKey` (see [Shortcuts](#shortcuts))
