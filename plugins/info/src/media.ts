interface MediaHost {
  __HINANO_MEDIA__?: { matchMedia?: Window['matchMedia'] }
}

/** Whether a media query really matches, also while the Rendering plugin emulates it. */
export function matches(win: Window, query: string): boolean {
  try {
    // The Rendering plugin keeps the page's own matchMedia here while it emulates media features.
    const real = (win as MediaHost).__HINANO_MEDIA__?.matchMedia ?? win.matchMedia
    return !!real?.call(win, query).matches
  } catch {
    return false
  }
}
