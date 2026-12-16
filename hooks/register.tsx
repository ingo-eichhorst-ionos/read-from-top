import type { EngineInterface, Register, Timer } from 'claude-code'

import { Anchors, estimateRows } from './anchors'
import { pickHint } from './hints'
import { DEFAULT_BACK, DEFAULT_FORWARD, type KeySpec, matches, parseKey } from './keys'

/** A reply at least this many rows tall (or half the screen) gets the button. */
const MIN_ROWS_FOR_BUTTON = 15

/** Refusals that say nothing about the row itself: it may still be drawn. */
const PASSING_DENIALS = /not person-initiated|moved meanwhile|no-surface/

/** How long a key press waits to hear whether its jump moved the view. */
const JUMP_WAIT_MS = 25

/** A key is answered within 50 ms, or it goes on: the press's own limit. */
const KEY_BUDGET_MS = 35

/** Gone rows one press skips over, at most, before it gives up. */
const MAX_SKIPS = 3

/** Where the jump targets are kept across a reload of the mod. */
const SAVED = { plugin: 'read-from-top', key: 'saved' } as const

const anchors = new Anchors()

let saving: Timer | undefined

/**
 * Keeps the jump targets with the conversation soon after a row is added: a
 * reload of the mod, a resume, a fork, a rewind and a compaction bring them
 * back; /clear starts without them. A drawing may not write state, so a timer
 * writes it, at most twice a second.
 */
function scheduleSave($: EngineInterface): void {
  if (saving !== undefined) return
  try {
    saving = $.clock.after(500, () => {
      saving = undefined
      void $.state.set(SAVED, anchors.snapshot(), { lasts: 'transcript' })
    })
  } catch {
    saving = undefined
  }
}

/**
 * After the conversation was swapped (/resume, /branch, /rewind, /clear): the
 * terminal draws the rows of the one now shown from its cache, without a
 * drawing the mod sees. So the targets are the ones kept with it, if any.
 */
async function takeBack($: EngineInterface, isNew: boolean): Promise<void> {
  anchors.clear()
  // A new conversation is seen from its start; another one may not be.
  anchors.sawBeginning(isNew)
  const { value: saved } = await $.state.get(SAVED)
  if (saved) anchors.restore(saved)
}

/**
 * Scrolls a transcript row to the top of the view and waits a moment for the
 * answer: `gone` when the row is no longer drawn, so a key press can go on to
 * the next one. An answer later than that is handled where it lands.
 */
async function jumpTo(
  $: EngineInterface,
  id: string,
  waitMs = JUMP_WAIT_MS,
): Promise<'moved' | 'gone' | 'failed'> {
  const index = anchors.indexOf(id)
  if (index >= 0) anchors.landed(index)
  // Made before the key is answered, the scroll counts as the person's own
  // input, as a press does.
  let isWaiting = true
  const outcome = $.ui.scroll({ to: { requestId: id }, block: 'start' }).then(moved => {
    const deny = moved.deny
    if (deny === undefined) return 'moved' as const
    if (PASSING_DENIALS.test(deny)) {
      anchors.reset()
    } else if (isWaiting) {
      return 'gone' as const
    } else {
      // A row the terminal will not scroll to is gone: never aim at it again.
      anchors.drop(id)
    }
    $.ui.toast(`Jump failed: ${deny}`)
    return 'failed' as const
  })
  // A key must be answered within 50 ms: wait for the scroll's answer briefly.
  const late = $.clock.sleep(Math.max(1, waitMs)).then(() => 'moved' as const)
  try {
    return await Promise.race([outcome, late])
  } finally {
    isWaiting = false
  }
}

/** Reads a shortcut from the mod's settings; a bad one falls back to the default. */
function readShortcut(value: unknown, fallback: string, problems: string[]): KeySpec {
  const text = typeof value === 'string' && value.trim() !== '' ? value : fallback
  const parsed = parseKey(text)
  if (!('error' in parsed)) return parsed
  problems.push(`Shortcut "${text}" does not work: ${parsed.error}. Using ${fallback}.`)
  return shortcut(fallback)
}

/** A default shortcut, which always reads. */
function shortcut(text: string): KeySpec {
  return parseKey(text) as KeySpec
}

export const register: Register = (on, options) => {
  const problems: string[] = []
  const back = readShortcut(options.backKey, DEFAULT_BACK, problems)
  let forward = readShortcut(options.forwardKey, DEFAULT_FORWARD, problems)
  if (forward.key === back.key && forward.label === back.label) {
    const fallback = back.label === shortcut(DEFAULT_FORWARD).label ? DEFAULT_BACK : DEFAULT_FORWARD
    problems.push(`Both shortcuts are ${back.label}. Using ${fallback} to jump forward.`)
    forward = shortcut(fallback)
  }
  const labels = { back: back.label, forward: forward.label }

  // Whether the transcript is drawn in the fullscreen view, the one the mod
  // can scroll; said by each drawing. Elsewhere the keys go on as they would.
  let isFullscreen: boolean | undefined
  let hasSaidFullscreen = false

  // At the start, and again after each reload: take back the rows kept
  // before it. With none kept and a conversation already running, the mod
  // loaded into it and has not seen its first rows.
  on('session.start', async ($, e, next) => {
    const { value: saved } = await $.state.get(SAVED)
    if (saved) {
      anchors.restore(saved)
    } else {
      const rows = await $.session.messages({ last: 1 })
      anchors.sawBeginning(Array.isArray(rows) && rows.length === 0)
    }
    for (const problem of problems) $.ui.toast(problem)
    return next(e)
  })

  // A /clear starts an empty conversation, which the mod sees from its start.
  // Nothing is written: the targets kept with the old one stay with it.
  on('session.end', ($, e, next) => {
    if (e.reason === 'clear') anchors.clear()
    return next(e)
  })

  // Another conversation is shown now, or this one rewound.
  // A failure here must not hold up the swap: it then passes as it would.
  on('session.load', async ($, e, next) => {
    const loaded = await next(e)
    if (loaded.id !== undefined) {
      await takeBack($, e.id === undefined && e.messages === undefined)
    }
    return loaded
  }).catch(($, e, next) => next(e))

  // The targets kept with a conversation come back with it (a resume inside
  // the process does so after the swap): take them in.
  on('state.set', { plugin: 'read-from-top', key: 'saved' }, async ($, e, next) => {
    const result = await next(e)
    if (next.origin.plugin === 'engine' && e.value) anchors.restore(e.value)
    return result
  }).catch(($, e, next) => next(e))

  // Every reply's first block (the one with the bullet) is a jump target.
  // Redrawn on a scroll, it reports where it sits in view. A long reply ends
  // in a button that scrolls back to where it starts.
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    if (e.props.isFirstOfReply && anchors.note(e.requestId, 'reply', e.props.onScreen)) {
      scheduleSave($)
    }
    const start = anchors.startOf(e.requestId, e.props.isFirstOfReply)

    const view = e.viewport
    const isLong =
      view?.isFullscreen === true &&
      e.props.isSummary !== true &&
      estimateRows(e.props.text, view.columns) >=
        Math.max(MIN_ROWS_FOR_BUTTON, Math.floor(view.rows / 2))
    if (!isLong) return next(e)

    // A small, dim control in the bottom right corner, out of the text's way.
    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="column">
        {await next(e)}
        <Box justifyContent="flex-end" paddingRight={1}>
          <Button
            key="jump-to-start"
            label="Jump to the start of this reply"
            plain
            onPress={() => {
              void jumpTo($, start).then(outcome => {
                if (outcome !== 'gone') return
                anchors.drop(start)
                $.ui.toast('The start of this reply is no longer drawn.')
              })
            }}
          >
            <Text dimColor>↑ top</Text>
          </Button>
        </Box>
      </Box>
    )
  })

  // So is each prompt the person sent, so walking back reaches the question.
  on('ui.render', { component: 'UserMessage' }, ($, e, next) => {
    const kind = e.props.origin.kind
    const isPrompt = kind === 'composer' || kind === 'bridge'
    if (e.surface === 'terminal' && isPrompt && anchors.note(e.requestId, 'prompt', e.props.onScreen)) {
      scheduleSave($)
    }
    return next(e)
  })

  // The band above the prompt is told whether the transcript is scrolled back
  // from its foot, and asked again as that flips. Read it; draw no row.
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (e.surface === 'terminal') {
      anchors.scrolledBack(e.props.view.isScrolledBack)
      if (e.viewport !== undefined) isFullscreen = e.viewport.isFullscreen
    }
    return next(e)
  })

  // The two shortcuts at the prompt (Option+Up / Option+Down by default; the
  // terminal reports Option as meta). The matcher names their keys, so other
  // keys never wait on this hook; the hook checks the modifiers exactly.
  const keys = [back, forward].flatMap(spec =>
    spec.key.length === 1 ? [spec.key, spec.key.toUpperCase()] : [spec.key],
  )
  const matcher = {
    component: 'Prompt' as const,
    key: [...new Set(keys)],
    ...(back.meta && forward.meta ? { meta: true as const } : {}),
    ...(back.ctrl && forward.ctrl ? { ctrl: true as const } : {}),
  }
  on(
    'ui.key',
    matcher,
    async ($, e, next) => {
      const isBack = matches(back, e)
      if (!isBack && !matches(forward, e)) return next(e)
      if (isFullscreen === false) {
        // Outside the fullscreen view the terminal scrolls, not Claude Code.
        if (!hasSaidFullscreen) {
          hasSaidFullscreen = true
          $.ui.toast('Jumps work in the fullscreen view only ("tui": "fullscreen" in your settings).')
        }
        return next(e)
      }
      const way = isBack ? 'back' : 'forward'
      let target = isBack ? anchors.back() : anchors.forward()
      const until = Date.now() + KEY_BUDGET_MS

      for (let skips = 0; ; skips++) {
        switch (target.to) {
          case 'top':
          case 'bottom':
            anchors.wentTo(target.to)
            return next({ ...e, action: `scroll:${target.to}` })
          case 'pageUp':
            anchors.pagedUp()
            return next({ ...e, action: 'scroll:pageUp' })
          case 'none':
            $.ui.toast(pickHint(target.why, labels))
            return {}
          case 'anchor': {
            const anchor = anchors.list[target.index]
            if (anchor === undefined) return next(e)
            const outcome = await jumpTo($, anchor.id, Math.min(JUMP_WAIT_MS, until - Date.now()))
            if (outcome !== 'gone') return {}
            // The row is no longer drawn (a prompt's first drawing, a rewound
            // or compacted turn): go on to the next one, in the same press.
            target = anchors.skipGone(anchor.id, way)
            if (skips >= MAX_SKIPS || Date.now() >= until) {
              anchors.reset()
              $.ui.toast('Those messages are no longer drawn. Press again to go on.')
              return {}
            }
          }
        }
      }
    },
  )
}
