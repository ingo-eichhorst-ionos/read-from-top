// The jump targets: the rows a reply or a prompt starts at, in transcript
// order, with what the terminal last reported of each one's place in view.
// Pure, so the walk can be tested without a terminal.

import type { SavedAnchors } from '../types'

/** What the transcript's viewport shows of a row (AssistantMessage `onScreen`). */
export type Seen = { first: number; last: number; of: number }

export type Anchor = {
  id: string
  kind: 'reply' | 'prompt'
  /** Last report: rows in view, `null` out of view, `undefined` never said. */
  seen: Seen | null | undefined
}

/** The two ends of the transcript. */
export type Edge = 'top' | 'bottom'

/**
 * Where a key press should go: an anchor's index, an end of the transcript,
 * a page up into history the mod has not seen, or nowhere, saying why (no
 * rows yet, or already at that end).
 */
export type Target =
  | { to: 'anchor'; index: number }
  | { to: Edge }
  | { to: 'pageUp' }
  | { to: 'none'; why: 'empty' | Edge }

const MAX_ANCHORS = 400

/**
 * Ids a row is drawn under for a moment only: a prompt just sent shows as
 * `placeholder` until it is stored, then under its own id. Never a target.
 */
const PROVISIONAL_IDS = new Set(['placeholder'])

export function isProvisional(id: string): boolean {
  return PROVISIONAL_IDS.has(id)
}

/**
 * Roughly how many terminal rows a reply's markdown takes at a width: each
 * line wrapped at the width less the bullet's indent. An estimate fixed by the
 * text alone, so a drawing that depends on it keeps its height as it scrolls.
 */
export function estimateRows(text: string, columns: number): number {
  const width = Math.max(20, columns - 4)
  return text
    .split('\n')
    .reduce((rows, line) => rows + Math.max(1, Math.ceil(line.length / width)), 0)
}

export class Anchors {
  readonly list: Anchor[] = []
  private readonly byId = new Map<string, Anchor>()
  private starts = new ReplyStarts()
  /**
   * Rows found to be history the mod missed (drawn before it loaded): never
   * added later either, as their place among the known rows is not known.
   */
  private readonly missed = new Set<string>()
  /** The anchor the last jump landed on; undefined while at the foot. */
  cursor: number | undefined
  /** A jump was sent and the terminal has not yet re-reported its target. */
  private isPending = false
  /** Whether the transcript is scrolled back from its foot, where told. */
  private isScrolledBack: boolean | undefined
  /** The last move was to the top, and the view has not left it since. */
  private isAtTop = false
  /** The last move was to the foot (for a surface that does not say). */
  private isAtBottom = false
  /** An end the view was just sent to, until the terminal reports a row. */
  private edgePending: Edge | undefined
  /**
   * Whether the mod has seen the session from its first row. Not when it
   * loaded into a running session: the rows before that are unknown to it.
   */
  private knowsBeginning = true
  /** The view was paged up above every row the mod knows. */
  private isAboveKnown = false
  /**
   * A jump left the foot and the terminal has not said so yet: until it does,
   * `isScrolledBack` still tells where the view was before the jump.
   */
  private isMoveUnreported = false

  /**
   * Records a row as it is drawn, or its new place in view as it scrolls.
   *
   * A row the mod has not seen is new output, or history it missed (drawn
   * before it loaded) drawn again: coming into view while the transcript is
   * scrolled back, or out of view at its foot while every row is drawn again
   * (`isRedraw`: a resize). Such a row is not added, as its place among the
   * known rows is not known.
   *
   * @returns whether the row was added
   */
  note(id: string, kind: Anchor['kind'], seen: Seen | null | undefined, isRedraw = false): boolean {
    if (isProvisional(id)) return false
    const known = this.byId.get(id)
    if (known) {
      if (seen === undefined) return false
      known.seen = seen
      this.edgePending = undefined
      if (seen !== null) this.isAboveKnown = false
      if (this.cursor !== undefined && this.list[this.cursor] === known) {
        this.isPending = false
      }
      // The first row's start left the view: the top is no longer in sight.
      if (known === this.list[0] && (seen === null || seen.first > 0)) {
        this.isAtTop = false
      }
      return false
    }
    if (this.missed.has(id)) return false
    const isAtFoot = this.isScrolledBack === false && !this.isMoveUnreported
    const isHistory =
      (seen && this.isScrolledBack === true) || (seen === null && isAtFoot && isRedraw)
    if (isHistory) {
      if (this.missed.size >= MAX_ANCHORS * 4) this.missed.clear()
      this.missed.add(id)
      return false
    }

    this.push({ id, kind, seen })
    // New output: the next jump starts from the newest row again.
    this.reset()
    return true
  }

  /** The rows to keep across a reload of the mod. */
  snapshot(): SavedAnchors {
    return {
      anchors: this.list.map(({ id, kind }) => ({ id, kind })),
      knowsBeginning: this.knowsBeginning,
    }
  }

  /**
   * Takes back the rows kept before a reload, ahead of any drawn since; a row
   * drawn since keeps what it reported of its place in view.
   */
  restore(saved: SavedAnchors): void {
    const since = this.list.splice(0)
    this.byId.clear()
    // Before the rows: one trimmed off below says the beginning is not known.
    this.knowsBeginning = saved.knowsBeginning
    for (const { id, kind } of saved.anchors) {
      if (!isProvisional(id) && !this.byId.has(id)) this.push({ id, kind, seen: undefined })
    }
    for (const anchor of since) {
      const known = this.byId.get(anchor.id)
      if (known) known.seen = anchor.seen
      else this.push(anchor)
    }
    this.reset()
  }

  /** A new, empty conversation (/clear): every row of it will be seen. */
  clear(): void {
    this.list.splice(0)
    this.byId.clear()
    this.starts = new ReplyStarts()
    this.missed.clear()
    this.knowsBeginning = true
    this.reset()
  }

  /** Whether the mod saw the session from its first row. */
  sawBeginning(knowsBeginning: boolean): void {
    this.knowsBeginning = knowsBeginning
  }

  private push(anchor: Anchor): void {
    this.list.push(anchor)
    this.byId.set(anchor.id, anchor)
    if (this.list.length > MAX_ANCHORS) {
      for (const old of this.list.splice(0, this.list.length - MAX_ANCHORS)) {
        this.byId.delete(old.id)
      }
      // The first rows are gone: what lies above the rest is not known.
      this.knowsBeginning = false
    }
  }

  /** What the terminal says of the view: scrolled back, or at its foot. */
  scrolledBack(isScrolledBack: boolean | undefined): void {
    this.isScrolledBack = isScrolledBack
    this.isMoveUnreported = false
    if (isScrolledBack === true) this.isAtBottom = false
    // Back at the foot: the next jump starts from the newest row again.
    if (isScrolledBack === false) this.reset()
  }

  /**
   * The first block of the reply a block belongs to, fixed when first seen:
   * a block without the bullet belongs to the reply whose first block was
   * drawn last before it (not the newest target: after a restore, that is the
   * conversation's last reply).
   */
  startOf(id: string, isFirstOfReply: boolean): string {
    return this.starts.startOf(id, isFirstOfReply)
  }

  indexOf(id: string): number {
    const anchor = this.byId.get(id)
    return anchor === undefined ? -1 : this.list.indexOf(anchor)
  }

  /** Drops a row the terminal would not scroll to: it is no longer drawn. */
  drop(id: string): void {
    const anchor = this.byId.get(id)
    if (anchor === undefined) return
    this.list.splice(this.list.indexOf(anchor), 1)
    this.byId.delete(id)
    this.reset()
  }

  /**
   * Drops a row a jump found gone (no longer drawn) and gives the next target
   * past it, the way the walk was going, so one press still moves the view.
   */
  skipGone(id: string, way: 'back' | 'forward'): Target {
    const index = this.indexOf(id)
    if (index < 0) return way === 'back' ? this.back() : this.forward()
    this.list.splice(index, 1)
    this.byId.delete(id)
    if (way === 'forward') {
      return index < this.list.length ? { to: 'anchor', index } : { to: 'bottom' }
    }
    if (index > 0) return { to: 'anchor', index: index - 1 }
    return this.knowsBeginning ? { to: 'top' } : { to: 'pageUp' }
  }

  landed(index: number): void {
    this.cursor = index
    this.isPending = true
    this.isAtTop = false
    this.isAtBottom = false
    this.edgePending = undefined
    this.isMoveUnreported = true
  }

  /** The view was paged up above the rows the mod knows. */
  pagedUp(): void {
    this.reset()
    this.isAboveKnown = true
    this.isMoveUnreported = true
  }

  /** The view was sent to an end of the transcript. */
  wentTo(edge: Edge): void {
    this.reset()
    this.isAtTop = edge === 'top'
    this.isAtBottom = edge === 'bottom'
    this.edgePending = edge
    this.isMoveUnreported = edge === 'top'
  }

  /** Forgets the walk: the next jump starts from the newest row. */
  reset(): void {
    this.cursor = undefined
    this.isPending = false
    this.isAtTop = false
    this.isAtBottom = false
    this.edgePending = undefined
    this.isAboveKnown = false
    this.isMoveUnreported = false
  }

  /**
   * The nearest anchor whose start lies above the top of the view; past the
   * first, the top of the transcript; at the top, nowhere. Where the mod has
   * not seen the first rows, a page up instead: the top would skip them.
   */
  back(): Target {
    if (this.list.length === 0) {
      // A conversation with rows the mod never saw (resumed, or loaded into)
      // is not empty: page up into it.
      return this.knowsBeginning ? { to: 'none', why: 'empty' } : { to: 'pageUp' }
    }

    const index = this.indexAbove()
    if (index >= 0) return { to: 'anchor', index }
    if (!this.knowsBeginning) return { to: 'pageUp' }
    return this.isAtTop ? { to: 'none', why: 'top' } : { to: 'top' }
  }

  /**
   * The first anchor below the view; past the last, the foot of the
   * transcript; at the foot, nowhere.
   */
  forward(): Target {
    // Just sent up, the view has left the foot, whatever was last said.
    const isAtFoot =
      !this.isMoveUnreported &&
      (this.isScrolledBack === false || (this.isScrolledBack === undefined && this.isAtBottom))
    if (isAtFoot) return { to: 'none', why: 'bottom' }

    const index = this.indexBelow()
    return index < this.list.length ? { to: 'anchor', index } : { to: 'bottom' }
  }

  private indexAbove(): number {
    // Sent to the top a moment ago: what was reported in view is stale.
    if (this.edgePending === 'top' || this.isAboveKnown) return -1
    if (this.edgePending === 'bottom') return this.list.length - 1
    if (this.isPending && this.cursor !== undefined) return this.cursor - 1

    const top = this.shown('first')
    if (top !== undefined) return top.seen.first > 0 ? top.index : top.index - 1

    // Nothing reported in view: either the surface says nothing, or the view
    // sits inside a long run of tool rows. Walk on from the last jump.
    if (this.cursor !== undefined) {
      return this.list.every(a => a.seen === undefined) ? this.cursor - 1 : this.cursor
    }
    return this.list.length - 1
  }

  /**
   * Only a row wholly below the view: one already in it cannot be scrolled to
   * the top near the foot, where the view has no room left to move.
   */
  private indexBelow(): number {
    if (this.edgePending === 'bottom') return this.list.length
    if (this.edgePending === 'top' || this.isAboveKnown) return 0
    // Pressed again before the terminal re-reported: walk on from the jump.
    if (this.isPending && this.cursor !== undefined) return this.cursor + 1
    const bottom = this.shown('last')
    if (bottom !== undefined) return bottom.index + 1
    // Nothing reported in view: walk on from the last jump, or go to the foot.
    return this.cursor === undefined ? this.list.length : this.cursor + 1
  }

  /** The first or last row in view, by transcript order. */
  private shown(which: 'first' | 'last'): { index: number; seen: Seen } | undefined {
    const indices = [...this.list.keys()]
    if (which === 'last') indices.reverse()
    for (const index of indices) {
      const seen = this.list[index]?.seen
      if (seen) return { index, seen }
    }
    return undefined
  }
}

/**
 * Where each reply starts: a block without the bullet belongs to the reply
 * whose first block was drawn last before it, fixed when first seen. The
 * terminal's jump targets keep one; so does each other surface (the desktop
 * app, VS Code, the mobile app) and each agent's transcript, whose rows are
 * no jump targets.
 */
export class ReplyStarts {
  private readonly starts = new Map<string, string>()
  private newest: string | undefined

  startOf(id: string, isFirstOfReply: boolean): string {
    const known = this.starts.get(id)
    if (known !== undefined) return known
    // First sight only: a scroll draws older first blocks again.
    if (isFirstOfReply) this.newest = id
    const start = isFirstOfReply || this.newest === undefined ? id : this.newest
    if (this.starts.size >= MAX_ANCHORS * 4) this.starts.clear()
    this.starts.set(id, start)
    return start
  }
}
