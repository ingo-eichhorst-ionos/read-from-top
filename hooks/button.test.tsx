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
