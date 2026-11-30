// Who this is and what is playing, plus Résumé and Skip: the same markup in the first-frame
// shell (main bundle, App.tsx) and in the intro's top bar, so it is on screen from frame one
// and does not move when the intro chunk takes over. Styles live in styles.css (main bundle).
import type { ReactNode, Ref } from 'react'
import { profile } from '../data/profile'

export function IntroWho() {
  return (
    <div className="bi-who">
      <p className="bi-who__id">
        <span className="bi-who__name">{profile.name}</span>
        <span className="bi-who__sep" aria-hidden="true"> · </span>
        <span className="bi-who__role">Senior Frontend Engineer (React, TypeScript)</span>
      </p>
      <p className="bi-who__sub">Watch the AI agents I direct build this page</p>
    </div>
  )
}

type ActionsProps = { onSkip: () => void; skipRef?: Ref<HTMLButtonElement>; done?: boolean; autoFocus?: boolean }

export function IntroActions({ onSkip, skipRef, done = false, autoFocus }: ActionsProps) {
  return (
    <div className="bi-actions">
      <a className="bi-resume" href={profile.resume} target="_blank" rel="noreferrer" aria-label="Résumé (opens in a new tab)">
        Résumé
      </a>
      <button ref={skipRef} type="button" className="bi-skip" onClick={onSkip} autoFocus={autoFocus}>
        {done ? 'Enter site' : 'Skip intro'} <span aria-hidden="true">→</span>
      </button>
    </div>
  )
}

/** The intro's top bar; `middle` is the brief toggle (absent in the first-frame shell). */
export function IntroTop({ middle, ...actions }: ActionsProps & { middle?: ReactNode }) {
  return (
    <div className="bi-top">
      <IntroWho />
      {middle}
      <IntroActions {...actions} />
    </div>
  )
}
