// The two shortcuts, as the person spells them in the mod's settings
// ("meta+up", "ctrl+shift+k"), read into what a `ui.key` event carries.

export type KeySpec = {
  /** The key as `ui.key` names it: `up`, `pageup`, `k`, ... */
  key: string
  ctrl: boolean
  shift: boolean
  meta: boolean
  /** How a hint names it on a Mac: `Option+↑` (labelOf names it elsewhere). */
  label: string
}

export const DEFAULT_BACK = 'meta+up'
export const DEFAULT_FORWARD = 'meta+down'

const MODIFIERS: Record<string, 'ctrl' | 'shift' | 'meta'> = {
  ctrl: 'ctrl',
  control: 'ctrl',
  shift: 'shift',
  meta: 'meta',
  alt: 'meta',
  option: 'meta',
  opt: 'meta',
}

const ALIASES: Record<string, string> = {
  pgup: 'pageup',
  pgdn: 'pagedown',
  pgdown: 'pagedown',
  enter: 'return',
  esc: 'escape',
  del: 'delete',
}

const SPECIAL = new Set([
  'up', 'down', 'left', 'right', 'pageup', 'pagedown', 'home', 'end',
  'return', 'tab', 'escape', 'backspace', 'delete', 'space',
])

const GLYPHS: Record<string, string> = {
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  space: 'Space',
}

/**
 * Reads a shortcut such as `meta+up` or `ctrl+shift+k`: modifiers (`ctrl`,
 * `shift`, and `meta`, also written `alt` or `option`) joined by `+`, then
 * one key. At least one modifier, so the prompt keeps its own keys.
 *
 * @returns the shortcut, or why it cannot be one
 */
export function parseKey(text: string): KeySpec | { error: string } {
  const parts = text.trim().toLowerCase().split('+').map(part => part.trim())
  const name = parts.pop() ?? ''
  const key = ALIASES[name] ?? name
  const spec: KeySpec = { key, ctrl: false, shift: false, meta: false, label: '' }

  for (const part of parts) {
    const modifier = MODIFIERS[part]
    if (modifier === undefined) return { error: `"${part}" is not a modifier` }
    spec[modifier] = true
  }
  if (key === '' || (key.length > 1 && !SPECIAL.has(key))) {
    return { error: `"${name}" is not a key` }
  }
  if (!spec.ctrl && !spec.shift && !spec.meta) {
    return { error: 'it needs a modifier (ctrl, shift or meta)' }
  }
  if (spec.ctrl && !spec.shift && !spec.meta && ['c', 'd', 'z'].includes(key)) {
    return { error: 'Claude Code keeps ctrl+c, ctrl+d and ctrl+z for itself' }
  }

  spec.label = labelOf(spec, 'macos')
  return spec
}

/**
 * How a hint names a shortcut on the platform Claude Code runs on: the meta
 * key is Option on a Mac and Alt elsewhere (`Option+↑`, `Alt+↑`).
 */
export function labelOf(
  spec: Pick<KeySpec, 'key' | 'ctrl' | 'shift' | 'meta'>,
  platform: string | undefined,
): string {
  const { key } = spec
  return [
    spec.ctrl && 'Ctrl',
    spec.meta && (platform === 'macos' ? 'Option' : 'Alt'),
    spec.shift && 'Shift',
    GLYPHS[key] ?? (key.length === 1 ? key.toUpperCase() : key[0]?.toUpperCase() + key.slice(1)),
  ]
    .filter(Boolean)
    .join('+')
}

/**
 * Whether a terminal may send this shortcut as Ctrl and the same key: the
 * meta key alone and ↑ or ↓. VS Code's terminal (and its forks, such as
 * Cursor) has built-in key bindings that send Option/Alt+↑ and +↓ as Ctrl+↑
 * and Ctrl+↓, on every platform, before the key reaches the program.
 */
export function hasStandIn(spec: KeySpec): boolean {
  return spec.meta && !spec.ctrl && !spec.shift && (spec.key === 'up' || spec.key === 'down')
}

/**
 * Whether a key event is the Ctrl key a terminal sends in place of this
 * shortcut (see hasStandIn): Ctrl and the same arrow, no other modifier.
 */
export function matchesStandIn(
  spec: KeySpec,
  e: { key: string; ctrl?: true; shift?: true; meta?: true },
): boolean {
  return (
    hasStandIn(spec) &&
    e.key.toLowerCase() === spec.key &&
    e.ctrl === true &&
    e.shift !== true &&
    e.meta !== true
  )
}

/** Whether a key event is this shortcut, modifiers exactly. */
export function matches(
  spec: KeySpec,
  e: { key: string; ctrl?: true; shift?: true; meta?: true },
): boolean {
  return (
    e.key.toLowerCase() === spec.key &&
    (e.ctrl === true) === spec.ctrl &&
    (e.shift === true) === spec.shift &&
    (e.meta === true) === spec.meta
  )
}
