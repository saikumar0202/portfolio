# Run v1-minimal — plan (written by the orchestrator)

Brief: **Minimal** — content first, quiet motion, fast first paint.

Rebuild Sai Kumar Anapuram's portfolio page as a standalone sandbox app (this folder's `sandbox/`).
It is NOT wired into the real site; Sai's hand-written components stay the real page.

## Sections → builders (parallel)
| task id | agent | file(s) | root element |
|---|---|---|---|
| build-nav | nav | src/sections/Nav.tsx + nav.css | `<header className="header">` (sticky, name/logo, links to #about #experience #projects #contact from `nav`, Résumé button, mobile menu) |
| build-hero | hero | src/sections/Hero.tsx + hero.css | `<section id="top" className="hero">` (eyebrow, name, role, tagline, intro, CTAs, photo, facts card) |
| build-about | about | src/sections/About.tsx + about.css | `<section id="about" className="section">` index 01 |
| build-experience | experience | src/sections/Experience.tsx + experience.css | `<section id="experience" className="section">` index 02, timeline of 4 jobs |
| build-projects | projects | src/sections/Projects.tsx + projects.css | `<section id="projects" className="section">` index 03, 2 featured + 4 work cards |
| build-skills | skills | src/sections/Skills.tsx + skills.css | `<section id="skills" className="section">` index 04, 4 groups |
| build-contact | contact | src/sections/Contact.tsx + contact.css | `<section id="contact" className="section">` index 05 + `<footer className="footer">` (render both in a fragment) |
| style-tokens | style | src/styles/tokens.css, src/styles/base.css, index.html font links | tokens + shared primitives |

Content comes ONLY from `src/data/profile.ts` (import it; don't retype text).
Reference screenshots of the live page: `../ref/<section>-1280.png` and `-375.png`.

## Shared contract (so everyone can work at once)
Tokens (style agent defines the values; builders only use the names):
`--bg --surface --surface-solid --border --border-strong --divider --text --text-2 --muted --subtle --accent --accent-soft --live --font-sans --font-mono --radius --radius-sm --max --ease`

Shared primitives (style agent styles them in base.css; builders use the class names, never restyle them):
- `.container` — centred, max-width var(--max), 24px side padding
- `.section` — vertical rhythm for a content section
- section heading markup, exactly:
  `<div className="sec-head"><span className="sec-head__index">01</span><h2 className="sec-head__title">About</h2></div>`
- `.tags` (ul) / `.tag` (li) — small mono chips
- `.btn` and `.btn--primary` — buttons/links that look like buttons
- `.skip-link` — already in App.tsx
Builders: section-specific CSS goes in your own css file with classes prefixed by your section (e.g. `.hero__name`, `.exp__item`). No global selectors.

## Minimal-brief rules
- No animation libraries, no JS-driven motion. At most a subtle CSS transition on hover/focus; respect prefers-reduced-motion.
- Semantic HTML, one h1 (hero), h2 per section, visible focus, alt text, external links `target="_blank" rel="noopener noreferrer"`.
- No new dependencies. Images: width/height set, `loading="lazy"` below the fold (hero photo eager).
- Must work at 1280, 768 and 375 px.

## Review
perf → a11y → security, each at 1280 · 768 · 375, on the assembled page.
