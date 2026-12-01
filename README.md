# Sai Kumar Anapuram — Portfolio

Personal portfolio site. React 19 + TypeScript + Vite, plain CSS, no UI framework. On a first desktop
visit an intro replays a real recorded run in which AI agents rebuilt a sandbox copy of this page
(the copy was not merged; the construction is drawn over the real site).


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
| Your photo | Put `photo.jpg` in `public/` (4:5), set `photo` in `profile.ts`, and regenerate the WebP sizes the hero uses: `public/photo-400.webp` (1×) and `photo-560.webp` (2×) (same name + `-<width>.webp`) |
| Fonts | Self-hosted in `public/fonts/` (latin subset, OFL licences alongside), declared at the top of `src/styles.css`, the two critical files preloaded in `index.html` |
| Résumé PDF | Replace `public/Sai_Kumar_Anapuram_Resume.pdf` (keep the name, or update `resume` in `profile.ts`) |
| Page title / SEO / social preview | `index.html` |

## Structure

```
src/
  data/profile.ts        content (single source of truth)
  components/            Header, Hero, Section, Experience, Projects, Contact, Tags, Icons
  hooks/                 useSpotlight (cursor glow), useActiveSection (nav), useReveal (scroll fade-in)
  styles.css             tokens + all styles
public/                  favicon, résumé PDF, photo (+ WebP sizes), fonts/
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

On the first visit in a browser session (not on phones), a full-screen intro plays a ~20 s replay
of a real recorded run (7 min 42 s of work) in which agents rebuilt a **sandbox copy** of this
page: an orchestrator plans, 7 section builders work in parallel, a style agent applies the
tokens, and performance / accessibility / security reviewers check 1280, 768 and 375 px widths,
leave comments and send work back. The copy was not merged: the construction is drawn over the
real site (a same-origin copy of it), and at the end the preview grows to fill the screen and
hands off to the real page with no jump, then the overlay is removed. The strip always shows
"Real run, sandbox copy" and how much the run is sped up; the end scores are labelled as a
measurement of the real site at a given commit, not as the reviewers' result.

- From the first frame (main bundle, before the intro code loads) the top bar says who this is and
  what is playing ("Sai Kumar Anapuram · Senior Frontend Engineer (React, TypeScript)" / "Watch the
  AI agents I direct build this page"), with a **Résumé** button (the same PDF as the page, new tab)
  next to **Skip intro**, pinned top-right. **Esc** also skips. The page behind is `inert` while covered.
  Every intro control is at least 44 px tall.
- Each run carries plain-English **captions** ("7 builder agents build the sections in parallel",
  "Reviewers check speed, accessibility and security on desktop, tablet and phone", ...) shown in the
  strip; the agents' own (real, recorded) messages stay underneath, unchanged.
- The intro shows only the real recorded run; there is no simulated run and no brief toggle.
- No autoplay with `?intro=off`, a deep link (`/#projects`), `prefers-reduced-motion`, on a phone
  (`(max-width: 767px)`, or a landscape phone: `(pointer: coarse) and (max-height: 500px)`; phones
  get the finished page at once), or a second visit in the same session. `?intro=on` forces it. **Replay the build** in the footer replays it.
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
| First-frame shell and top bar (who + caption, Résumé, Skip) | `IntroShell` in `src/App.tsx`, `src/intro/IntroHeader.tsx` (shared with the intro), `.bi-top` / `.bi-who` / `.bi-skip` in `src/styles.css` |
| Real-run converter (capture → replay data) | `scripts/capture-to-build-log.mjs`, capture in `recordings/v1-minimal/` |
| Dev-only simulated log generator, shared choreography + motion rules | `scripts/make-placeholder-log.mjs`, `scripts/lib/placeholder.mjs` |

`build-log.json` is a list of **chapters** (`v1-build` today). A later run, such as
"v2: Ask about Sai", is appended as a new chapter without touching v1. Each chapter has
its agents, sections, its brief (`minimal`), one **run** per brief (today the one recorded run), and the
"How I built this" text. Each run is a timed list of events: `cursor`, `say`, `task`,
`section`, `style`, `viewport`, `camera`, `comment`, `resolve`, `flaw`, `commit`,
`meter` and `scores`, plus its plain-English `captions` (`{ t, text }`, one per phase plus
"fixing" once fixes start). Both generators write the captions with `captionsFor()` in
`scripts/lib/placeholder.mjs`; `checkMotion` requires them and keeps them >= 1 s apart.

### Re-recording the build

The intro is a replay of a **real recorded agent run** with the Minimal brief (badge: "Replay of a
real agent run rebuilding this page"). Nothing simulated is shipped. The agents rebuild the page in a sandbox; the live
site stays Sai's hand-written code in `src/components`.

What a run captures lives in `recordings/<run>/` (today `recordings/v1-minimal/`):

| File | What |
| --- | --- |
| `plan.md` | The orchestrator's plan and shared contract (token names, shared classes, section owners) |
| `events.jsonl` | Wall-clock event log written as the run happens: plan commands, task status changes, agent messages, review comments (severity / viewport / target), fixes, resolves, commits, decisions |
| `sandbox/` + `sandbox.bundle`, `sandbox-git-log.txt` | The agents' rebuild (Vite + React + TS) and its git history with the real SHAs (`git clone sandbox.bundle` to inspect) |
| `reviews/` | Each reviewer's findings per round (`*-r1.json`, `*-r2.json`) and raw tool output (Lighthouse, axe-core, Playwright, npm audit) |
| `usage/` | Per-agent API usage, one row per API response, copied unchanged from the Claude Code transcripts, and `summary.json` with totals, cost and the price table |
| `audits/` | The final quality bar, measured on the **real** page (not the sandbox): Lighthouse mobile/desktop, axe-core at 1280/768/375, security-header checklist, `scores.json` |
| `replay-map.json`, `how-built.json` | Where each finding is pinned on the real page in the replay; the "How I built this" text |
| `session-before.json`, `session-after.json` | Orchestrator session snapshots (`get_session`; it reports no `cost_usd`) |
| `tools/` | `log.mjs` (append an event), `commit.sh` (commit in the sandbox and log it), `usage.mjs`, `audit-shipped.mjs` |

**Recording a run.** From an orchestrator Claude Code session:

1. Scaffold `sandbox/` (stub sections, copy `src/data/profile.ts` and the public assets), `git init` it,
   screenshot the live sections into `ref/`, write `plan.md`, then
   `node recordings/v1-minimal/tools/log.mjs '{"type":"run","agent":"orch","status":"start","brief":"minimal"}'`
   and log the plan commands and task assignments.
2. Start the builders and the style agent in parallel (subagents), then the three reviewers. Every
   agent logs its own events with `tools/log.mjs` and commits with `tools/commit.sh` (which logs the
   commit with its real SHA). Route findings back to their owners, let reviewers re-check, then log
   `{"type":"run","agent":"orch","status":"end"}`.
3. Usage and cost: `node recordings/v1-minimal/tools/usage.mjs <session.jsonl> <subagents-dir> <agent-map.json>`
   (the transcripts are under `~/.claude/projects/<project>/`; the map names each subagent id's role).
4. Quality bar on the real site: commit the site, then `node recordings/v1-minimal/tools/audit-shipped.mjs`
   (it refuses uncommitted site files, builds HEAD, serves it with `scripts/qa/serve-vercel.cjs`, i.e. the
   `vercel.json` headers and Vercel-style compression, and runs Lighthouse, axe-core and a header check).
   It stamps `audits/scores.json` with the commit, the time and a fingerprint of the site files
   (`scripts/lib/site-hash.mjs`: `src/` except `build-log.json`, `public/`, `index.html`, `vercel.json`,
   build config). **Any later change to the site needs a re-audit**: the converter refuses to write the
   replay when the fingerprint does not match the tree it builds (`--draft` writes a local preview with
   the scores labelled "NOT VERIFIED").

**Converting.** `node scripts/capture-to-build-log.mjs` reads the capture and rewrites
`src/intro/build-log.json` with the recorded run only. Real timings are mapped piecewise-linearly
onto a fixed calm choreography (camera stops, ~19.2 s, shared with the dev generator); build
windows are choreography. Task statuses are the recorded ones (no synthetic "done"). Each builder's
chat line is shown just before its own commit; lines that do not fit the one-line chatter (>= 900 ms
apart) are dropped and listed in the provenance note. The converter compares the replay order with
the real timestamps and lists every pair it had to swap (events logged < 1 s apart count as
simultaneous), plus the review comments, which are shown at their screen width rather than in posting
order. The scaffold commit (before the run's start) is setup and not replayed. The cost is shown as
the sub-agents' measured cost plus the orchestrator's estimated share, with cache reads separate.
`recordings/v1-minimal/how-built.json` ("How I built this") may use `{{cost}}`, `{{cachePct}}`,
`{{scoresSource}}` and `{{realTime}}`; its `_needsSaiConfirmation` list names
sentences Sai still has to confirm, and the converter refuses to write while it is not empty. Cost
figures appear only in the Details panel (sub-agents measured + orchestrator estimate). The script runs
`checkMotion` on the run and refuses to write a log that breaks the motion rules. The roster,
choreography and motion rules shared with `scripts/make-placeholder-log.mjs` live in
`scripts/lib/placeholder.mjs`.

**How cost is computed.** For every API response of every agent in the run (orchestrator included,
from the run's start to end event): `input × input price + output × output price + cache writes ×
(1.25× input for the 5-minute TTL, 2× for the 1-hour TTL) + cache reads × cache-read price`, using
Anthropic's list prices recorded with their source in `usage/summary.json`. The replay's meter shows
the cumulative real tokens (input incl. cache reads and writes, and output) and dollars at the real
moment each replay frame stands for. The orchestrator's in-run share also includes work done while
waiting on agents (preparing the converter); the cost of writing the converter after the run is not
included in the run cost (it is in `orchestratorSessionTotal`).

`node scripts/make-placeholder-log.mjs` is dev tooling: it writes a fully **simulated** log (two
placeholder briefs, labelled simulated) to `scripts/.out/build-log.placeholder.json` (git-ignored), or
to `--out <file>`. It refuses to write over `src/intro/build-log.json` unless `--overwrite-real-log`
is also given; `node scripts/capture-to-build-log.mjs` restores the real log.
