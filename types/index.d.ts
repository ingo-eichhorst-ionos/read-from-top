/** One jump target, as kept across a reload of the mod. */
export type SavedAnchor = { id: string; kind: 'reply' | 'prompt' }

/**
 * The jump targets in transcript order, kept in the session's state so a
 * reload of the mod (an edit, a changed shortcut) does not forget them.
 */
export type SavedAnchors = {
  anchors: SavedAnchor[]
  /** Whether the mod has seen the session from its first row. */
  knowsBeginning: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'read-from-top': { saved: SavedAnchors | null }
  }
}
