import { experience } from '../data/profile'
import './experience.css'

export default function Experience() {
  return (
    <section id="experience" className="section" aria-labelledby="experience-title">
      <div className="container">
        <div className="sec-head">
          <span className="sec-head__index">02</span>
          <h2 className="sec-head__title" id="experience-title">Experience</h2>
        </div>
        <ol className="exp__list">
          {experience.map((job) => (
            <li className="exp__item" key={job.company + job.dates}>
              <p className="exp__dates">{job.dates}</p>
              <div className="exp__body">
                <h3 className="exp__role">
                  {job.role} <span className="exp__company">· {job.company}</span>
                </h3>
                <p className="exp__summary">{job.summary}</p>
                <ul className="exp__points">
                  {job.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
                <ul className="tags">
                  {job.tags.map((t) => (
                    <li className="tag" key={t}>{t}</li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
