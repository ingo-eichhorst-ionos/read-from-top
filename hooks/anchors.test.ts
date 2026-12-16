import { describe, expect, test } from 'claude-code/testing'

import { Anchors } from './anchors'
import { HINTS, pickHint } from './hints'

const LABELS = { back: 'Option+↑', forward: 'Option+↓' }

const rows = (first: number, of: number) => ({ first, last: of - 1, of })

// prompt p1, intermediate text r1, prompt p2, a long final reply r2
function session(): Anchors {
  const a = new Anchors()
  a.note('p1', 'prompt', null)
  a.note('r1', 'reply', null)
  a.note('p2', 'prompt', null)
  a.note('r2', 'reply', rows(30, 80)) // its top 30 rows are scrolled away
  return a
}

describe('back', () => {
  test('at the foot under a long reply, goes to that reply first', async () => {
    expect(session().back()).toEqual({ to: 'anchor', index: 3 })
  })

  test('pressed again before the terminal re-reports, walks on', async () => {
    const a = session()
    a.landed(3)
    expect(a.back()).toEqual({ to: 'anchor', index: 2 })
  })

  test('after the jump has landed, goes to the row above', async () => {
    const a = session()
    a.landed(3)
    a.note('r2', 'reply', rows(0, 80))
    expect(a.back()).toEqual({ to: 'anchor', index: 2 })
  })

  test('when the last reply starts in view, skips it: jumping there would not move', async () => {
    const a = new Anchors()
    a.note('r1', 'reply', rows(5, 20))
    a.note('r2', 'reply', rows(0, 4))
    expect(a.back()).toEqual({ to: 'anchor', index: 0 })
  })

  test('past the first row goes to the top, and only there says so', async () => {
    const a = session()
    a.landed(0)
    expect(a.back()).toEqual({ to: 'top' })
    a.wentTo('top')
    // Pressed again at once, before the terminal re-reports the rows...
    expect(a.back()).toEqual({ to: 'none', why: 'top' })
    // ...and after it has: the first row in view, its start showing.
    a.note('r2', 'reply', null)
    a.note('p1', 'prompt', rows(0, 3))
    expect(a.back()).toEqual({ to: 'none', why: 'top' })
  })

  test('the top is forgotten once the first row scrolls out of view', async () => {
    const a = session()
    a.wentTo('top')
    a.note('p1', 'prompt', rows(0, 3))
    a.note('p1', 'prompt', null)
    a.landed(0)
    expect(a.back()).toEqual({ to: 'top' })
  })

  test('with no rows says so', async () => {
    expect(new Anchors().back()).toEqual({ to: 'none', why: 'empty' })
  })
})

describe('forward', () => {
  test('inside the last reply goes to the foot, not to a row already in view', async () => {
    // Jumped up to r1; the prompt and the short reply below it are in view.
    const a = new Anchors()
    a.note('r1', 'reply', null)
    a.note('p2', 'prompt', null)
    a.note('r2', 'reply', null)
    a.landed(0)
    a.note('r1', 'reply', rows(0, 30))
    a.note('p2', 'prompt', rows(0, 2))
    a.note('r2', 'reply', rows(0, 5))
    expect(a.forward()).toEqual({ to: 'bottom' })
  })

  test('goes to the first row wholly below the view', async () => {
    const a = new Anchors()
    a.note('r1', 'reply', rows(0, 80))
    a.note('p2', 'prompt', null)
    a.note('r2', 'reply', null)
    expect(a.forward()).toEqual({ to: 'anchor', index: 1 })
  })

  test('at the foot says so', async () => {
    const a = session()
    a.scrolledBack(false)
    expect(a.forward()).toEqual({ to: 'none', why: 'bottom' })
  })

  test('where the view is not told, the foot is known from the last move', async () => {
    const a = session()
    a.wentTo('bottom')
    expect(a.forward()).toEqual({ to: 'none', why: 'bottom' })
  })

  test('scrolled back after going to the foot, moves again', async () => {
    const a = session()
    a.wentTo('bottom')
    a.scrolledBack(true)
    expect(a.forward()).toEqual({ to: 'bottom' })
  })

  test('pressed right after jumps up, before the terminal re-reports, walks on from the last', async () => {
    const a = session()
    a.scrolledBack(false)
    a.landed(3)
    a.landed(2)
    expect(a.forward()).toEqual({ to: 'anchor', index: 3 })
  })

  test('right after going to the top, goes to the first row', async () => {
    const a = session()
    a.scrolledBack(false)
    a.wentTo('top')
    expect(a.forward()).toEqual({ to: 'anchor', index: 0 })
  })

  test('right after a page up above the known rows, goes to the first row', async () => {
    const a = session()
    a.sawBeginning(false)
    a.scrolledBack(false)
    a.pagedUp()
    expect(a.forward()).toEqual({ to: 'anchor', index: 0 })
  })
})

test('back right after going to the foot starts from the newest row, not from what was in view', async () => {
  const a = new Anchors()
  a.note('r1', 'reply', rows(0, 30))
  a.note('p2', 'prompt', null)
  a.note('r2', 'reply', null)
  a.wentTo('bottom')
  expect(a.back()).toEqual({ to: 'anchor', index: 2 })
})

test('new output starts the walk over from the newest row', async () => {
  const a = session()
  a.landed(1)
  a.note('r2', 'reply', null) // the new reply pushed it out of view
  a.note('r3', 'reply', rows(10, 40))
  expect(a.cursor).toBeUndefined()
  expect(a.back()).toEqual({ to: 'anchor', index: 4 })
})

test('a row the terminal will not scroll to is dropped', async () => {
  const a = session()
  a.drop('p2')
  expect(a.list.map(anchor => anchor.id)).toEqual(['p1', 'r1', 'r2'])
  expect(a.indexOf('r2')).toBe(2)
})

describe('hints', () => {
  test('each kind has several', async () => {
    expect(HINTS.top.length).toBeGreaterThan(4)
    expect(HINTS.bottom.length).toBeGreaterThan(4)
  })

  test('never the same twice in a row', async () => {
    const first = pickHint('bottom', LABELS, () => 0)
    const second = pickHint('bottom', LABELS, () => 0)
    expect(second).not.toBe(first)
    expect(HINTS.bottom).toContain(second)
  })

  test('a random draw picks from the list', async () => {
    expect(HINTS.top).toContain(pickHint('top', LABELS, () => 0.999))
  })
})

test('a hint names the shortcuts as set', async () => {
  const labels = { back: 'Ctrl+K', forward: 'Ctrl+J' }
  const all = Array.from({ length: 20 }, (_, i) => pickHint('top', labels, () => i / 20))
  expect(all).toContain('All the way up. Ctrl+J takes you back down.')
  expect(all.some(hint => hint.includes('{'))).toBe(false)
})

describe('a reload of the mod', () => {
  test('keeps the rows: restored ahead of any drawn since', async () => {
    const saved = session().snapshot()
    const a = new Anchors()
    a.note('r2', 'reply', rows(30, 80)) // redrawn after the reload
    a.note('r3', 'reply', null)
    a.restore(saved)
    expect(a.list.map(anchor => anchor.id)).toEqual(['p1', 'r1', 'p2', 'r2', 'r3'])
    // The row drawn since keeps its place in view: the walk goes on from it.
    expect(a.back()).toEqual({ to: 'anchor', index: 3 })
  })

  test('without the first rows, pages up instead of skipping them for the top', async () => {
    const a = new Anchors()
    a.sawBeginning(false)
    a.note('p9', 'prompt', rows(0, 2))
    a.note('r9', 'reply', rows(0, 6))
    expect(a.back()).toEqual({ to: 'pageUp' })
    a.pagedUp()
    // Above every known row: up pages on, down comes back to the first.
    expect(a.back()).toEqual({ to: 'pageUp' })
    expect(a.forward()).toEqual({ to: 'anchor', index: 0 })
  })

  test('a missed row coming into view while scrolled back is not added', async () => {
    const a = session()
    a.scrolledBack(true)
    expect(a.note('old', 'reply', rows(0, 10))).toBe(false)
    // A new reply drawn below the view while scrolled back still is.
    expect(a.note('new', 'reply', null)).toBe(true)
    expect(a.list.map(anchor => anchor.id)).toEqual(['p1', 'r1', 'p2', 'r2', 'new'])
  })

  test('history the mod missed, drawn again off view at the foot (a resize), is not added', async () => {
    const a = new Anchors()
    a.sawBeginning(false)
    a.scrolledBack(false)
    a.note('p7', 'prompt', rows(0, 2))
    a.note('r7', 'reply', rows(0, 20))
    expect(a.note('r6', 'reply', null, true)).toBe(false)
    expect(a.note('p6', 'prompt', null, true)).toBe(false)
    expect(a.list.map(anchor => anchor.id)).toEqual(['p7', 'r7'])
  })

  test('new output drawn off view at the foot, outside a redraw, is added', async () => {
    const a = session()
    a.scrolledBack(false)
    expect(a.note('r3', 'reply', null)).toBe(true)
  })

  test('a missed row that came into view is not added when it leaves it either', async () => {
    const a = session()
    a.scrolledBack(true)
    expect(a.note('old', 'reply', rows(0, 10))).toBe(false)
    expect(a.note('old', 'reply', null)).toBe(false)
    expect(a.indexOf('old')).toBe(-1)
  })

  test('new output below the view right after a jump up is added', async () => {
    const a = session()
    a.scrolledBack(false)
    a.landed(1)
    expect(a.note('r3', 'reply', null)).toBe(true)
  })

  test('new output at the foot is added', async () => {
    const a = session()
    a.scrolledBack(false)
    expect(a.note('p3', 'prompt', rows(0, 2))).toBe(true)
    expect(a.note('r3', 'reply', undefined)).toBe(true)
  })

  test('restored past the most it keeps, does not claim the beginning it trimmed', async () => {
    const anchors = Array.from({ length: 398 }, (_, i) => ({ id: `r${i}`, kind: 'reply' as const }))
    const a = new Anchors()
    for (let i = 0; i < 5; i++) a.note(`new${i}`, 'reply', undefined)
    a.restore({ anchors, knowsBeginning: true })
    expect(a.list).toHaveLength(400)
    expect(a.list[0]?.id).toBe('r3')
    a.landed(0)
    expect(a.back()).toEqual({ to: 'pageUp' })
  })

  test('after a restore, a block without the bullet jumps to its own reply, not the last', async () => {
    const a = new Anchors()
    a.restore({
      anchors: ['r1', 'r2', 'r3', 'r4', 'r5'].map(id => ({ id, kind: 'reply' as const })),
      knowsBeginning: true,
    })
    expect(a.startOf('r1', true)).toBe('r1')
    expect(a.startOf('r1-part2', false)).toBe('r1')
  })

  test('an older reply drawn again by a scroll does not take the next block of the newest', async () => {
    const a = new Anchors()
    expect(a.startOf('r1', true)).toBe('r1')
    expect(a.startOf('r5', true)).toBe('r5')
    expect(a.startOf('r1', true)).toBe('r1') // scrolled up while r5 streams
    expect(a.startOf('r5-part2', false)).toBe('r5')
  })

  test('a jump that does not move the view leaves the foot as last told', async () => {
    const a = session()
    a.scrolledBack(false)
    a.landed(3)
    a.reset() // the jump was refused for the moment
    expect(a.forward()).toEqual({ to: 'none', why: 'bottom' })
  })

  test('a /clear starts over, from a beginning the mod sees', async () => {
    const a = session()
    a.sawBeginning(false)
    a.clear()
    expect(a.list).toEqual([])
    a.note('p1', 'prompt', rows(0, 2))
    expect(a.back()).toEqual({ to: 'top' })
  })
})

describe('rows that are not there for long', () => {
  test("a prompt's first drawing, under the placeholder id, is no target", async () => {
    const a = new Anchors()
    expect(a.note('placeholder', 'prompt', rows(0, 2))).toBe(false)
    a.note('p1', 'prompt', rows(0, 2))
    a.note('r1', 'reply', rows(0, 70))
    expect(a.list.map(anchor => anchor.id)).toEqual(['p1', 'r1'])
  })

  test('a placeholder kept by an earlier version is not taken back', async () => {
    const a = new Anchors()
    a.restore({
      anchors: [
        { id: 'placeholder', kind: 'prompt' },
        { id: 'p1', kind: 'prompt' },
        { id: 'p1', kind: 'prompt' },
      ],
      knowsBeginning: true,
    })
    expect(a.list.map(anchor => anchor.id)).toEqual(['p1'])
  })

  test('walking back past a gone row goes on to the row above it', async () => {
    const a = session()
    a.landed(2)
    expect(a.skipGone('p2', 'back')).toEqual({ to: 'anchor', index: 1 })
    expect(a.list.map(anchor => anchor.id)).toEqual(['p1', 'r1', 'r2'])
  })

  test('past the first row, a gone row leads to the top, or a page up', async () => {
    const a = session()
    expect(a.skipGone('p1', 'back')).toEqual({ to: 'top' })
    const b = session()
    b.sawBeginning(false)
    expect(b.skipGone('p1', 'back')).toEqual({ to: 'pageUp' })
  })

  test('walking forward past a gone row goes on to the row below it, or the foot', async () => {
    const a = session()
    expect(a.skipGone('r1', 'forward')).toEqual({ to: 'anchor', index: 1 })
    expect(a.list[1]?.id).toBe('p2')
    expect(a.skipGone('r2', 'forward')).toEqual({ to: 'bottom' })
  })
})

describe('a conversation the mod has not seen', () => {
  test('with no rows known yet, pages up into it rather than saying it is empty', async () => {
    const a = new Anchors()
    a.sawBeginning(false)
    expect(a.back()).toEqual({ to: 'pageUp' })
    a.sawBeginning(true)
    expect(a.back()).toEqual({ to: 'none', why: 'empty' })
  })
})
