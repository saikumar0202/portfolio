import { skills } from '../data/profile'
import './skills.css'

export default function Skills() {
  return (
    <section id="skills" className="section" aria-labelledby="skills-title">
      <div className="container">
        <div className="sec-head">
          <span className="sec-head__index">04</span>
          <h2 className="sec-head__title" id="skills-title">Skills</h2>
        </div>
        <div className="skills__grid">
          {skills.map((g) => (
            <div className="skills__group" key={g.group}>
              <h3 className="skills__name">{g.group}</h3>
              <ul className="tags">
                {g.items.map((item) => (
                  <li className="tag" key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
