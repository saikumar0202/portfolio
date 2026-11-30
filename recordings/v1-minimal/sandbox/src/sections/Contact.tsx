import { profile } from '../data/profile'
import './contact.css'

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const

export default function Contact() {
  return (
    <>
      <section id="contact" className="section contact" aria-labelledby="contact-title">
        <div className="container contact__inner">
          <div className="sec-head">
            <span className="sec-head__index">05</span>
            <h2 className="sec-head__title" id="contact-title">Contact</h2>
          </div>
          <p className="contact__lead">Let’s build something great together.</p>
          <p className="contact__text">
            I’m open to frontend and full-stack roles in Hyderabad or remote, and can start right away. My inbox is always open.
          </p>
          <div className="contact__actions">
            <a className="btn btn--primary" href={`mailto:${profile.email}`}>Get in touch</a>
            <a className="btn" href={profile.linkedin} {...ext}>LinkedIn</a>
            <a className="btn" href={profile.github} {...ext}>GitHub</a>
            <a className="btn" href={profile.resume} download>Résumé (PDF)</a>
          </div>
          <a className="contact__email" href={`mailto:${profile.email}`}>{profile.email}</a>
        </div>
      </section>
      <footer className="footer">
        <div className="container footer__inner">
          <ul className="footer__links">
            <li><a href={profile.github} aria-label="GitHub" {...ext}>GitHub</a></li>
            <li><a href={profile.linkedin} aria-label="LinkedIn" {...ext}>LinkedIn</a></li>
            <li><a href={`mailto:${profile.email}`} aria-label="Email">Email</a></li>
          </ul>
          <p className="footer__note">Designed &amp; built by {profile.name} · 2026</p>
        </div>
      </footer>
    </>
  )
}
