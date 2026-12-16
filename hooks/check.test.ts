import { describe, expect, test } from 'claude-code/testing'

import { checkReport, refusesScrolling } from './check'

const base = {
  platform: 'macos',
  isFullscreen: true,
  surfaces: ['terminal'],
  labels: { back: 'Option+↑', forward: 'Option+↓' },
  hasSeenKey: true,
  refusedOn: [],
} as const

describe('the check command', () => {
  test('all in place in a terminal', async () => {
    const text = checkReport(base)
    expect(text).toContain('Platform: macOS')
    expect(text).toContain('✔ Fullscreen view: on')
    expect(text).toContain('✔ Shortcuts: Option+↑ / Option+↓ reach the mod')
    expect(text).not.toContain('✘')
  })

  test('names the fix for the classic view, tmux included', async () => {
    const text = checkReport({ ...base, isFullscreen: false })
    expect(text).toContain('✘ Fullscreen view: off')
    expect(text).toContain('"tui": "fullscreen"')
    expect(text).toContain('tmux')
  })

  test('a key not seen yet: on a Mac, Option as Meta', async () => {
    const text = checkReport({ ...base, hasSeenKey: false })
    expect(text).toContain('? Shortcuts')
    expect(text).toContain('Option as Meta')
  })

  test('a key not seen yet: on Windows and Linux, Alt and other shortcuts', async () => {
    for (const platform of ['windows', 'linux', 'wsl']) {
      const text = checkReport({
        ...base,
        platform,
        hasSeenKey: false,
        labels: { back: 'Alt+↑', forward: 'Alt+↓' },
      })
      expect(text).toContain('Press Alt+↑ at the prompt')
      expect(text).toContain('backKey and forwardKey')
      expect(text).not.toContain('Option')
    }
  })

  test('in an app, only the button counts; a refused one is reported', async () => {
    const text = checkReport({
      ...base,
      surfaces: ['desktop', 'vscode', 'mobile'],
      refusedOn: ['vscode'],
      acceptedOn: ['desktop'],
    })
    expect(text).not.toContain('Fullscreen')
    expect(text).toContain('✔ desktop: the ↑ top button shows under long replies, and the app accepted a jump')
    expect(text).toContain('✘ vscode: it refused a jump')
    expect(text).toContain('? mobile: the ↑ top button shows')
  })

  test('a headless session has nothing to check', async () => {
    const text = checkReport({ ...base, surfaces: [], isFullscreen: false })
    expect(text).toContain('No surface draws this session')
    expect(text).not.toContain('✘')
  })
})

test('a refused jump hides the button only where the app never let the mod scroll', async () => {
  expect(refusesScrolling('no implementation for ui.scroll', false)).toBe(true)
  // For the moment: the app detached, or the press was not taken as the person's.
  expect(refusesScrolling('no-surface', false)).toBe(false)
  expect(refusesScrolling('not person-initiated', false)).toBe(false)
  // About the row: the app took a jump before.
  expect(refusesScrolling('that row is not drawn', true)).toBe(false)
})
