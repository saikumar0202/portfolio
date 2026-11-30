// Decides whether the build replay starts on its own. Kept tiny and separate
// so the replay code itself is only downloaded when it is actually shown.

const SEEN_KEY = 'bi-seen'

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

export function isPhone() {
  const mq = (q: string) => window.matchMedia?.(q).matches ?? false
  return mq('(max-width: 767px)') || mq('(pointer: coarse) and (max-height: 500px)')
}

export function shouldAutoPlay() {
  if (typeof window === 'undefined') return false
  // The preview iframe loads /?intro=off; never nest the replay in itself.
  if (window.self !== window.top) return false
  const param = new URLSearchParams(window.location.search).get('intro')
  if (param === 'off') return false
  if (param === 'on') return true
  // Deep links (/#projects) go straight to the content.
  if (window.location.hash) return false
  // Reduced motion: show the finished page, no autoplay.
  if (prefersReducedMotion()) return false
  // Phones (portrait, or landscape with a short coarse-pointer screen) get the finished page at
  // once; "Replay the build" in the footer and ?intro=on still open the intro there.
  if (isPhone()) return false
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return false
    sessionStorage.setItem(SEEN_KEY, '1')
  } catch {
    // Storage blocked: still play once per load.
  }
  return true
}
