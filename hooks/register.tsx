import type { EngineInterface, Register, Timer } from 'claude-code'

import { Anchors, estimateRows, ReplyStarts } from './anchors'
import { COMMAND, checkReport } from './check'
import { pickHint } from './hints'
import { DEFAULT_BACK, DEFAULT_FORWARD, type KeySpec, labelOf, matches, parseKey } from './keys'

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


/**
 * The surfaces other than the terminal (desktop app, VS Code, mobile app)
 * where a jump of the button was refused: the button is not drawn there again
 * until the mod reloads. Keys never reach a mod there, so the button is all.
 */
const refusedOn = new Set<string>()

/** The surfaces other than the terminal that accepted a jump of the button. */
const acceptedOn = new Set<string>()

/** Where each reply starts, per surface other than the terminal. */
const remoteStarts = new Map<string, ReplyStarts>()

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
    problems.push(`Both shortcuts are the same. Using ${fallback} to jump forward.`)
    forward = shortcut(fallback)
  }
  // How the hints name the shortcuts: Option on a Mac, Alt elsewhere. Known
  // once the session says which platform it runs on.
  const labels = { back: back.label, forward: forward.label }
  let platform: string | undefined
  // Whether a shortcut reached the mod in this session: the terminal sends
  // Option/Alt as Meta. The check command reports it.
  let hasSeenKey = false

  // Whether the transcript is drawn in the fullscreen view, the one the mod
  // can scroll; said by each drawing. Elsewhere the keys go on as they would.
  let isFullscreen: boolean | undefined
  let hasSaidFullscreen = false

  // At the start, and again after each reload: take back the rows kept
  // before it. With none kept and a conversation already running, the mod
  // loaded into it and has not seen its first rows.
  on('session.start', async ($, e, next) => {
    try {
      platform = (await $.session.info()).platform
    } catch {
      platform = undefined
    }
    labels.back = labelOf(back, platform)
    labels.forward = labelOf(forward, platform)
    try {
      await $.command.register({
        name: COMMAND,
        description: 'Check what read-from-top needs: fullscreen view, shortcuts, surfaces',
      })
    } catch {
      // An older build without commands: the mod works without the check.
    }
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
    const surface: string = e.surface
    const isTerminal = surface === 'terminal'
    let start: string
    if (isTerminal) {
      if (e.props.isFirstOfReply && anchors.note(e.requestId, 'reply', e.props.onScreen)) {
        scheduleSave($)
      }
      start = anchors.startOf(e.requestId, e.props.isFirstOfReply)
    } else {
      // Another surface counts what is in view in its own units, and may draw
      // the session at the same time as the terminal: it keeps its own starts
      // and never touches the terminal's jump targets.
      let starts = remoteStarts.get(surface)
      if (starts === undefined) remoteStarts.set(surface, (starts = new ReplyStarts()))
      start = starts.startOf(e.requestId, e.props.isFirstOfReply)
    }

    // The terminal scrolls its transcript only in the fullscreen view. Off the
    // terminal, `isFullscreen` says whether panes dock, not whether the
    // conversation scrolls: there the button shows until a jump is refused.
    const view = e.viewport
    const canScroll = isTerminal ? view?.isFullscreen === true : !refusedOn.has(surface)
    const columns = view?.columns ?? 80
    const rows = view?.rows ?? 40
    const isLong =
      canScroll &&
      e.props.isSummary !== true &&
      estimateRows(e.props.text, columns) >= Math.max(MIN_ROWS_FOR_BUTTON, Math.floor(rows / 2))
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
              if (!isTerminal) {
                void jumpOff($, start, surface)
                return
              }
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
      hasSeenKey = true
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

  // The check: what the running session tells about each requirement, and
  // what to change where one is missing. It changes nothing itself.
  on('command.run', { command: COMMAND }, async ($, e) => {
    let surfaces: readonly string[] = []
    try {
      surfaces = await $.session.surfaces()
    } catch {
      surfaces = []
    }
    return {
      text: checkReport({
        platform,
        isFullscreen: e.presentation.isFullscreen,
        surfaces,
        labels,
        hasSeenKey,
        refusedOn: [...refusedOn],
        acceptedOn: [...acceptedOn],
      }),
    }
  })
}

/**
 * A press of the button on a surface other than the terminal: scrolls the
 * reply's start into view. Where the surface refuses, the button is hidden
 * there from now on, so it does not stay as a control that does nothing.
 */
async function jumpOff($: EngineInterface, id: string, surface: string): Promise<void> {
  let deny: string | undefined
  try {
    deny = (await $.ui.scroll({ to: { requestId: id }, block: 'start' })).deny
  } catch (error) {
    deny = error instanceof Error ? error.message : String(error)
  }
  if (deny === undefined) {
    acceptedOn.add(surface)
    return
  }
  if (/moved meanwhile/.test(deny)) return
  refusedOn.add(surface)
  $.ui.toast(`This app did not let the mod scroll (${deny}). The ↑ top button is hidden here.`)
}
