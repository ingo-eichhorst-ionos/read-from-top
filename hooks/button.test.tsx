import { expect, test } from 'claude-code/testing'

import { Anchors, estimateRows } from './anchors'

const LONG = Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of a long answer.`).join('\n')
const SHORT = 'A one-line answer.'

const reply = (text: string) => ({
  plugin: 'read-from-top',
  surface: 'terminal',
  component: 'AssistantMessage',
  props: { text, isFirstOfReply: true },
  viewport: { columns: 100, rows: 40, isFullscreen: true },
}) as const

test('a long reply ends in a button, under the reply as drawn', async $ => {
  const ui = await $.ui.mount(reply(LONG))

  expect(await ui.find({ key: 'jump-to-start' })).toBeDefined()
  expect(await ui.keepsBeneath()).toBe(true)
  await ui.unmount()
})

test('a short reply gets none', async $ => {
  const ui = await $.ui.mount(reply(SHORT))

  expect(await ui.find({ key: 'jump-to-start' })).toBeUndefined()
  await ui.unmount()
})

test('off the fullscreen layout, where the transcript cannot be scrolled, none', async $ => {
  const ui = await $.ui.mount({
    ...reply(LONG),
    viewport: { columns: 100, rows: 40, isFullscreen: false },
  })

  expect(await ui.find({ key: 'jump-to-start' })).toBeUndefined()
  await ui.unmount()
})

test('rows are estimated from lines and wrapping', async () => {
  expect(estimateRows('a\nb\nc', 80)).toBe(3)
  expect(estimateRows('x'.repeat(150), 80)).toBe(2)
})

test('a block without the bullet jumps to its reply’s first block', async () => {
  const a = new Anchors()
  a.note('r1', 'reply', undefined)
  expect(a.startOf('r1', true)).toBe('r1')
  expect(a.startOf('r1-part2', false)).toBe('r1')
  a.note('r2', 'reply', undefined)
  // fixed when first seen, not moved by a later reply
  expect(a.startOf('r1-part2', false)).toBe('r1')
})

// Off the terminal (desktop app, VS Code, mobile app) no key reaches a mod, so
// the button is the way to jump. `isFullscreen` there says whether panes dock
// (the mobile app reports false), not whether the conversation scrolls.
for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
  test(`on ${surface}, a long reply ends in a button, with or without docked panes`, async $ => {
    for (const viewport of [undefined, { columns: 60, rows: 30, isFullscreen: false }]) {
      const ui = await $.ui.mount({ ...reply(LONG), surface, ...(viewport ? { viewport } : {}) })
      expect(await ui.find({ key: 'jump-to-start' })).toBeDefined()
      await ui.unmount()
    }
    const short = await $.ui.mount({ ...reply(SHORT), surface })
    expect(await short.find({ key: 'jump-to-start' })).toBeUndefined()
    await short.unmount()
  })
}

test('where an app refuses the jump, the button says so once and is gone there', async ($, on) => {
  const toasts: string[] = []
  on('ui.toast', ($, e, next) => {
    toasts.push(e.text)
    return next(e)
  })
  // The test kit scrolls no conversation: every jump is refused, as an app
  // that does not let mods scroll would.
  const ui = await $.ui.mount({ ...reply(LONG), surface: 'vscode' })
  await ui.press({ key: 'jump-to-start' })
  await ui.unmount()
  expect(toasts).toHaveLength(1)
  expect(toasts[0]).toContain('hidden here')

  const again = await $.ui.mount({ ...reply(LONG), surface: 'vscode' })
  expect(await again.find({ key: 'jump-to-start' })).toBeUndefined()
  await again.unmount()
  // Another surface keeps its button.
  const other = await $.ui.mount({ ...reply(LONG), surface: 'desktop' })
  expect(await other.find({ key: 'jump-to-start' })).toBeDefined()
  await other.unmount()
})
