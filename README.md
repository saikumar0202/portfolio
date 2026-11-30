# Sai Kumar Anapuram — Portfolio

Personal portfolio site. React 19 + TypeScript + Vite, plain CSS, no UI framework.

## Run it

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in dist/
npm run preview   # serve the production build
```

## Where to change things

| What | Where |
| --- | --- |
| All text — intro, experience, projects, skills, links | `src/data/profile.ts` |
| Accent colour (re-themes the whole site) | `--accent` in `src/styles.css` |
| Your photo | Put `photo.jpg` in `public/`, then set `photo: '/photo.jpg'` in `profile.ts` |
| Résumé PDF | Replace `public/Sai_Kumar_Anapuram_Resume.pdf` (keep the name, or update `resume` in `profile.ts`) |
| Page title / SEO / social preview | `index.html` |

## Structure

```
src/
  data/profile.ts        content (single source of truth)
  components/            Header, Hero, Section, Experience, Projects, Contact, Tags, Icons
  hooks/                 useSpotlight (cursor glow), useActiveSection (nav), useReveal (scroll fade-in)
  styles.css             tokens + all styles
public/                  favicon, résumé PDF
```

## Notes

- The cursor glow updates CSS variables inside `requestAnimationFrame`, so it never re-renders React.
- Respects `prefers-reduced-motion`; all motion turns off for users who ask for it.
- Keyboard accessible: skip link, visible focus rings, mobile menu with `aria-expanded`.

## Deploy (Vercel)

`vercel.json` already sets the framework (Vite), build command, output folder,
long-term caching for hashed assets, and basic security headers.

- **From the CLI:** `npx vercel` for a preview, `npx vercel --prod` for production.
- **From GitHub:** push this folder to a repo, then *Add New → Project* on vercel.com and import it; every push redeploys.

The site is set up for **https://saikumar-anapuram.vercel.app**. If you deploy under a
different address or add a custom domain, update that URL in `index.html`
(canonical, Open Graph, Twitter, JSON-LD), `public/robots.txt` and `public/sitemap.xml`.

`public/og.jpg` is the 1200×630 preview image shown when the link is shared on
LinkedIn, WhatsApp, Slack or X.

## Build replay intro

On the first visit in a browser session, a full-screen intro plays a ~20 s replay of
agents building this page: an orchestrator plans, 7 section builders work in parallel,
a style agent applies the tokens, and performance / accessibility / security reviewers
check 1280, 768 and 375 px widths, leave comments and send work back. At the end the
preview grows to fill the screen and hands off to the real page with no jump, then the
overlay is removed.

- **Skip intro** is pinned top-right from the first frame (it is in the main bundle, so it
  shows before the intro code loads). **Esc** also skips. The page behind is `inert` while covered.
- No autoplay with `?intro=off`, a deep link (`/#projects`), `prefers-reduced-motion`, or a
  second visit in the same session. `?intro=on` forces it. **Replay the build** in the footer replays it.
- The preview is a same-origin iframe of `/?intro=off` (so `vercel.json` allows `SAMEORIGIN` framing only).
  Build effects are CSS injected into that copy; the portfolio components have no build-mode code.
- Motion is deliberately calm: the camera only moves between phases or section stops (800 ms
  ease-in-out, then a 1.5 s+ hold). Sections on camera are built element by element: each
  builder glides in once (at least 1 s before its build window), then the renderer drives
  its cursor and constructs the section's layers for the whole window; off-camera sections
  simply appear done. A builder at work counts as moving, at most 3 agents move at once,
  cursors glide at a steady speed and at most once a second, and chat lines are at least
  0.9 s apart. The data generator refuses to write a log that breaks these rules.

### Files

| What | Where |
| --- | --- |
| Replay data (the only input to the animation) | `src/intro/build-log.json` |
| Its schema | `src/intro/types.ts` |
| Pure replay engine, `stateAt(run, t)` | `src/intro/replay.ts` |
| Overlay, preview, cursors, handoff | `src/intro/BuildIntro.tsx`, `src/intro/Preview.tsx`, `src/intro/intro.css` |
| Element-by-element construction (layers, plan, typing) and the design-tool overlay model | `src/intro/construct.ts`, `src/intro/layers.ts` |
| Autoplay rules | `src/intro/shouldPlay.ts` |
| First-frame Skip shell | `IntroShell` in `src/App.tsx`, `.bi-skip` in `src/styles.css` |
| Placeholder data generator | `scripts/make-placeholder-log.mjs` |

`build-log.json` is a list of **chapters** (`v1-build` today). A later run, such as
"v2: Ask about Sai", is appended as a new chapter without touching v1. Each chapter has
its agents, sections, briefs (Minimal / Bold), one **run** per brief, and the
"How I built this" text. Each run is a timed list of events: `cursor`, `say`, `task`,
`section`, `style`, `viewport`, `camera`, `comment`, `resolve`, `flaw`, `commit`,
`meter` and `scores`.

### Re-recording the build

The current data is **simulated placeholder data** (labelled "Simulated" in the UI).
To regenerate it (this also checks the motion rules):

```bash
node scripts/make-placeholder-log.mjs
```

The real-run recording (capturing agent logs and converting them with a script) is
documented here once Phase 2 lands.
