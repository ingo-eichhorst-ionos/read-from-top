// What a toast says when a jump has nowhere to go: one line, drawn at random,
// never the same one twice in a row. `{back}` and `{forward}` stand for the
// shortcuts as the person set them.

type Hints = readonly [string, ...string[]]

export type HintKind = 'top' | 'bottom' | 'empty'

export const HINTS: Record<HintKind, Hints> = {
  top: [
    'Top of the session. Going further back takes /resume.',
    'Summit reached. The air up here is thin.',
    'This is where it all began. Before this: an empty prompt.',
    'The Big Bang of this session. Nothing before it.',
    'Top floor. Please stop pressing, the roof is thin.',
    'Once upon a time … right here.',
    'All the way up. {forward} takes you back down.',
    'Any higher and you hit the welcome banner.',
  ],
  bottom: [
    'Rock bottom. Next up: your next prompt.',
    "Can't go any lower. This is where the cursor lives.",
    'End of the line. New answers come with new questions.',
    "You've hit the bottom. In a good way.",
    'This is the latest message. The future is yours to type.',
    'The story ends here. For now.',
    'All the way down. {back} takes you back up.',
    'Further down is only the basement. It is empty.',
  ],
  empty: [
    'No reply yet. Ask me something, then there is somewhere to jump.',
    'Nothing here yet. Talk first, jump later.',
  ],
}

const lastPicked = new Map<HintKind, number>()

/** How the hints name the two shortcuts. */
export type KeyLabels = { back: string; forward: string }

/** A hint of the kind, at random, unlike the one this kind last gave. */
export function pickHint(
  kind: HintKind,
  labels: KeyLabels,
  random: () => number = Math.random,
): string {
  const hints = HINTS[kind]
  let index = Math.floor(random() * hints.length) % hints.length
  if (hints.length > 1 && index === lastPicked.get(kind)) {
    index = (index + 1) % hints.length
  }
  lastPicked.set(kind, index)
  return (hints[index] ?? hints[0])
    .replaceAll('{back}', labels.back)
    .replaceAll('{forward}', labels.forward)
}
