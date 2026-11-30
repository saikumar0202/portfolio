import { about } from '../data/profile'
import './about.css'

export default function About() {
  return (
    <section id="about" className="section" aria-labelledby="about-title">
      <div className="container">
        <div className="sec-head">
          <span className="sec-head__index">01</span>
          <h2 className="sec-head__title" id="about-title">About</h2>
        </div>
        <div className="about__body">
          {about.map((p, i) => (
            <p key={i} className={i === 0 ? 'about__lead' : 'about__text'}>{p}</p>
          ))}
        </div>
      </div>
    </section>
  )
}
