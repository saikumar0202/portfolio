import { featured, work, type Project } from '../data/profile'
import './projects.css'

function Visual({ kind }: { kind?: Project['visual'] }) {
  if (kind === 'jarvis') {
    return (
      <svg viewBox="0 0 320 180" role="img" aria-label="Abstract command-center HUD" className="projects__svg">
        <rect width="320" height="180" fill="none" />
        {[70, 50, 30].map((r) => (
          <circle key={r} cx="160" cy="90" r={r} fill="none" stroke="var(--accent)" strokeOpacity={r / 100} strokeWidth="1.5" />
        ))}
        <circle cx="160" cy="90" r="8" fill="var(--accent)" />
        <path d="M20 150h70M230 30h70M20 30h40M260 150h40" stroke="var(--border-strong)" strokeWidth="2" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 320 180" role="img" aria-label="Abstract music player" className="projects__svg">
      <rect x="40" y="30" width="80" height="80" rx="10" fill="var(--accent-soft)" stroke="var(--accent)" />
      <path d="M130 50h150M130 70h110M130 90h130" stroke="var(--border-strong)" strokeWidth="4" strokeLinecap="round" />
      <rect x="40" y="130" width="240" height="4" rx="2" fill="var(--border-strong)" />
      <rect x="40" y="130" width="90" height="4" rx="2" fill="var(--accent)" />
    </svg>
  )
}

export default function Projects() {
  return (
    <section id="projects" className="section" aria-labelledby="projects-title">
      <div className="container">
        <div className="sec-head">
          <span className="sec-head__index">03</span>
          <h2 className="sec-head__title" id="projects-title">Projects</h2>
        </div>

        <div className="projects__featured">
          {featured.map((p) => (
            <article className="projects__card projects__card--featured" key={p.name}>
              <div className="projects__visual">
                <Visual kind={p.visual} />
              </div>
              <div className="projects__body">
                <p className="projects__kind">{p.kind}</p>
                <h3 className="projects__name">{p.name}</h3>
                <p className="projects__desc">{p.description}</p>
                <ul className="tags">
                  {p.tags.map((t) => (
                    <li className="tag" key={t}>{t}</li>
                  ))}
                </ul>
                {p.links && (
                  <div className="projects__links">
                    {p.links.map((l, i) => (
                      <a
                        key={l.href}
                        className={`btn${i === 0 ? ' btn--primary' : ''}`}
                        href={l.href}
                        {...(l.internal ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
                      >
                        {l.label}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>

        <h3 className="projects__subhead">Selected work</h3>
        <ul className="projects__work">
          {work.map((p) => (
            <li className="projects__card projects__work-item" key={p.name}>
              <p className="projects__kind">{p.kind}</p>
              <h4 className="projects__name projects__name--sm">{p.name}</h4>
              <p className="projects__desc">{p.description}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
