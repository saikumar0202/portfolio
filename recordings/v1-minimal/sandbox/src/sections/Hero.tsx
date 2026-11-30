import { profile } from '../data/profile'
import './hero.css'

const base = import.meta.env.BASE_URL
const asset = (p: string) => `${base}${p.replace(/^\//, '')}`

const GithubIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
    <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
  </svg>
)
const LinkedinIcon = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
    <path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2ZM8.34 18.34H5.67V9.75h2.67v8.59ZM7 8.58a1.55 1.55 0 1 1 0-3.1 1.55 1.55 0 0 1 0 3.1Zm11.34 9.76h-2.67v-4.18c0-1-.02-2.28-1.39-2.28s-1.6 1.09-1.6 2.21v4.25H10V9.75h2.56v1.17h.04a2.8 2.8 0 0 1 2.52-1.38c2.7 0 3.2 1.78 3.2 4.1v4.7Z" />
  </svg>
)

export default function Hero() {
  const initials = profile.name.split(' ').map((w) => w[0]).join('').slice(0, 2)
  return (
    <section id="top" className="hero" aria-labelledby="hero-title">
      <div className="container hero__inner">
        <div className="hero__copy">
          <p className="hero__eyebrow">Hi, my name is</p>
          <h1 className="hero__name" id="hero-title">
            {profile.name}
            <span className="hero__dot">.</span>
          </h1>
          <p className="hero__tagline">
            <span className="hero__sr">{profile.role}. </span>
            {profile.tagline}
          </p>
          <p className="hero__intro">{profile.intro}</p>
          <div className="hero__ctas">
            <a className="btn btn--primary" href="#projects">See my work</a>
            <a className="btn" href="#contact">Say hello</a>
            <a className="hero__icon" href={profile.github} target="_blank" rel="noopener noreferrer" aria-label="GitHub">
              <GithubIcon />
            </a>
            <a className="hero__icon" href={profile.linkedin} target="_blank" rel="noopener noreferrer" aria-label="LinkedIn">
              <LinkedinIcon />
            </a>
          </div>
        </div>

        <aside className="hero__card" aria-label="Quick facts">
          <div className="hero__photo">
            {profile.photo ? (
              <picture>
                <source
                  type="image/webp"
                  srcSet={`${asset('photo-320.webp')} 320w, ${asset('photo-560.webp')} 560w`}
                  sizes="(min-width: 900px) 292px, (min-width: 520px) 412px, calc(100vw - 98px)"
                />
                <img src={asset(profile.photo)} alt={`Portrait of ${profile.name}`} width={560} height={699} loading="eager" fetchPriority="high" decoding="async" />
              </picture>
            ) : (
              <span className="hero__initials" aria-hidden="true">{initials}</span>
            )}
          </div>
          <dl className="hero__facts">
            {profile.facts.map((f) => (
              <div className="hero__fact" key={f.label}>
                <dt>{f.label}</dt>
                <dd>
                  {'live' in f && f.live && <span className="hero__live" aria-hidden="true" />}
                  {f.value}
                </dd>
              </div>
            ))}
          </dl>
          <div className="hero__card-ctas">
            <a className="btn btn--primary" href={asset(profile.resume)} target="_blank" rel="noopener noreferrer">View résumé</a>
            <a className="btn" href={asset(profile.resume)} download>Download</a>
          </div>
        </aside>
      </div>
    </section>
  )
}
