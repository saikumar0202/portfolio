import { useEffect, useState } from 'react'
import { profile, nav } from '../data/profile'
import './nav.css'

export default function Nav() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const close = () => setOpen(false)

  return (
    <header className="header">
      <div className="container header__inner">
        <a className="header__logo" href="#top" onClick={close} aria-label={`${profile.name}, back to top`}>
          {profile.shortName}
          <span className="header__dot">.</span>
        </a>
        <button
          type="button"
          className="header__toggle"
          aria-expanded={open}
          aria-controls="site-nav"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="header__bars" aria-hidden="true" />
        </button>
        <nav id="site-nav" className={`header__nav${open ? ' is-open' : ''}`} aria-label="Primary">
          <ul className="header__list">
            {nav.map((n) => (
              <li key={n.id}>
                <a className="header__link" href={`#${n.id}`} onClick={close}>
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
          <a className="btn header__resume" href={profile.resume} target="_blank" rel="noopener noreferrer" onClick={close}>
            Résumé
          </a>
        </nav>
      </div>
    </header>
  )
}
