// The check command (/read-from-top): what the running session says about
// each requirement of the mod, and what to change where one is missing.

/** The command's name, without its slash. */
export const COMMAND = 'read-from-top'

/** Refusals that say nothing about the row itself: it may still be drawn. */
export const PASSING_DENIALS = /not person-initiated|moved meanwhile|no-surface/

/**
 * Whether a refused jump of the button says the app does not let mods scroll
 * at all, so the button is hidden there. Not a refusal for the moment (the app
 * detached, the view moved meanwhile), nor one on an app that took a jump
 * before: that one is about the row (no longer drawn), not the app.
 */
export function refusesScrolling(deny: string, hasAccepted: boolean): boolean {
  return !hasAccepted && !PASSING_DENIALS.test(deny)
}

const PLATFORM_NAMES: Record<string, string> = {
  macos: 'macOS',
  windows: 'Windows',
  wsl: 'Linux (WSL)',
  linux: 'Linux',
}

/** How to make the terminal send the meta key, per platform. */
function metaHint(platform: string | undefined): string {
  if (platform === 'macos') {
    return 'Turn on "Option as Meta" in your terminal: Terminal › Settings › Profiles › Keyboard › "Use Option as Meta key"; iTerm2 › Profiles › Keys › Option key: Esc+; Zed: "terminal": { "option_as_meta": true }. VS Code and Cursor need no setting for Option+↑/↓ (they send them as Ctrl+↑/↓, which the mod takes too); other Option shortcuts need "terminal.integrated.macOptionIsMeta": true.'
  }
  return 'Most terminals send Alt as Meta already. If yours does not, or an app takes Alt+arrows for itself (an IDE, a window manager), choose other shortcuts: backKey and forwardKey in /config.'
}

/** The text of the check command: one line per requirement. */
export function checkReport(state: {
  platform: string | undefined
  isFullscreen: boolean
  surfaces: readonly string[]
  labels: { back: string; forward: string }
  hasSeenKey: boolean
  refusedOn: readonly string[]
  acceptedOn?: readonly string[]
}): string {
  const lines: string[] = []
  const name = state.platform === undefined ? 'unknown' : (PLATFORM_NAMES[state.platform] ?? state.platform)
  lines.push(`Platform: ${name}`)
  if (state.surfaces.length === 0) {
    lines.push('No surface draws this session (claude -p, an SDK host): there is nothing to jump in. Run the check in a terminal or an app.')
    return lines.join('\n')
  }
  const inTerminal = state.surfaces.includes('terminal')
  if (inTerminal) {
    if (state.isFullscreen) {
      lines.push('✔ Fullscreen view: on')
    } else {
      lines.push(
        '✘ Fullscreen view: off. Without it there is no button and the shortcuts do nothing.',
        '  Set "tui": "fullscreen" in ~/.claude/settings.json and start a new session. Inside tmux Claude Code starts in the classic view by default.',
      )
    }
    if (state.hasSeenKey) {
      lines.push(`✔ Shortcuts: ${state.labels.back} / ${state.labels.forward} reach the mod`)
    } else {
      lines.push(
        `? Shortcuts: ${state.labels.back} / ${state.labels.forward} not pressed yet in this session.`,
        `  Press ${state.labels.back} at the prompt, then run /${COMMAND} again. If it still says so, the key does not reach Claude Code.`,
        `  ${metaHint(state.platform)}`,
      )
    }
  }
  const others = state.surfaces.filter(s => s !== 'terminal')
  for (const surface of others) {
    if (state.refusedOn.includes(surface)) {
      lines.push(`✘ ${surface}: it refused a jump, so the ↑ top button is hidden there until the mod reloads.`)
    } else if (state.acceptedOn?.includes(surface)) {
      lines.push(`✔ ${surface}: the ↑ top button shows under long replies, and the app accepted a jump. Shortcuts work in a terminal only.`)
    } else {
      lines.push(
        `? ${surface}: the ↑ top button shows under long replies. Press it once: whether this app lets a mod scroll is not known yet. Shortcuts work in a terminal only.`,
      )
    }
  }
  return lines.join('\n')
}
