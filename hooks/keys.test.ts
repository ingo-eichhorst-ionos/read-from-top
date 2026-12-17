import { describe, expect, test } from 'claude-code/testing'

import { hasStandIn, type KeySpec, labelOf, matches, matchesStandIn, parseKey } from './keys'

const spec = (text: string) => parseKey(text) as KeySpec

describe('parseKey', () => {
  test('reads the defaults', async () => {
    expect(parseKey('meta+up')).toEqual({
      key: 'up', ctrl: false, shift: false, meta: true, label: 'Option+↑',
    })
    expect(spec('meta+down').label).toBe('Option+↓')
  })

  test('takes alt and option for meta, any case and spaces', async () => {
    expect(spec(' Alt + Up ')).toEqual(spec('meta+up'))
    expect(spec('option+up')).toEqual(spec('meta+up'))
  })

  test('reads several modifiers, letters and aliases', async () => {
    expect(spec('ctrl+shift+k')).toMatchObject({ key: 'k', ctrl: true, shift: true, label: 'Ctrl+Shift+K' })
    expect(spec('meta+pgup')).toMatchObject({ key: 'pageup', label: 'Option+PageUp' })
  })

  test('names the meta key Option on a Mac and Alt on Windows and Linux', async () => {
    expect(labelOf(spec('meta+up'), 'macos')).toBe('Option+↑')
    expect(labelOf(spec('meta+up'), 'windows')).toBe('Alt+↑')
    expect(labelOf(spec('meta+down'), 'linux')).toBe('Alt+↓')
    expect(labelOf(spec('meta+down'), 'wsl')).toBe('Alt+↓')
    expect(labelOf(spec('ctrl+shift+k'), 'windows')).toBe('Ctrl+Shift+K')
  })

  test('refuses a shortcut without a modifier, so the prompt keeps its keys', async () => {
    expect(parseKey('up')).toHaveProperty('error')
  })

  test('refuses what is no key or no modifier', async () => {
    expect(parseKey('meta+uparrow')).toHaveProperty('error')
    expect(parseKey('hyper+up')).toHaveProperty('error')
    expect(parseKey('meta+')).toHaveProperty('error')
  })

  test('reads space as ui.key spells it', async () => {
    expect(spec('ctrl+space')).toMatchObject({ key: 'space', ctrl: true, label: 'Ctrl+Space' })
    expect(matches(spec('ctrl+space'), { key: 'space', ctrl: true })).toBe(true)
  })

  test('refuses the keys Claude Code keeps', async () => {
    expect(parseKey('ctrl+c')).toHaveProperty('error')
  })
})

describe('stand-ins: Ctrl+↑/↓, as VS Code sends Option/Alt+↑/↓', () => {
  test('only a shortcut of the meta key alone and ↑ or ↓ has one', async () => {
    expect(hasStandIn(spec('meta+up'))).toBe(true)
    expect(hasStandIn(spec('alt+down'))).toBe(true)
    expect(hasStandIn(spec('meta+shift+up'))).toBe(false)
    expect(hasStandIn(spec('meta+pageup'))).toBe(false)
    expect(hasStandIn(spec('meta+k'))).toBe(false)
    expect(hasStandIn(spec('ctrl+up'))).toBe(false)
  })

  test('Ctrl and the same arrow, no other modifier', async () => {
    expect(matchesStandIn(spec('meta+up'), { key: 'up', ctrl: true })).toBe(true)
    expect(matchesStandIn(spec('meta+down'), { key: 'down', ctrl: true })).toBe(true)
    expect(matchesStandIn(spec('meta+up'), { key: 'down', ctrl: true })).toBe(false)
    expect(matchesStandIn(spec('meta+up'), { key: 'up', ctrl: true, shift: true })).toBe(false)
    expect(matchesStandIn(spec('meta+up'), { key: 'up', ctrl: true, meta: true })).toBe(false)
    expect(matchesStandIn(spec('meta+up'), { key: 'up', meta: true })).toBe(false)
    expect(matchesStandIn(spec('ctrl+shift+up'), { key: 'up', ctrl: true })).toBe(false)
  })
})

describe('matches', () => {
  test('needs the modifiers exactly', async () => {
    expect(matches(spec('meta+up'), { key: 'up', meta: true })).toBe(true)
    expect(matches(spec('meta+up'), { key: 'up' })).toBe(false)
    expect(matches(spec('meta+up'), { key: 'up', meta: true, shift: true })).toBe(false)
  })

  test('a shifted letter matches whatever case the terminal reports', async () => {
    expect(matches(spec('ctrl+shift+k'), { key: 'K', ctrl: true, shift: true })).toBe(true)
  })
})
