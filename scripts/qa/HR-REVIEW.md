# HR / recruiter review — `feature/agent-build-intro` @ e2d6afb

Reviewed as a recruiter / hiring manager skimming for 30–60 s, not as an engineer.
Method: `node scripts/qa/hr-review-capture.cjs <outDir>` against `vite preview`, fresh
browser context at 1440×900 and 390×844 (touch), a screenshot every ~2 s through the
intro, then the page; "How I built this" and "Details" opened; Skip timed.

## Timings (measured)

| | Desktop 1440×900 | Phone 390×844 |
|---|---|---|
| Skip button on screen | 0.12 s | 0.32 s |
| Skip → overlay gone | 0.04 s | 0.04 s |
| Name + "Senior Frontend Engineer…React" readable **if they wait** | ~5 s (in fallback serif; styled from ~10 s) | ~4.4 s (serif), then camera moves off it to About at ~6.5 s |
| Résumé link readable during intro | ~5 s (header "Résumé" in preview), "View résumé" from ~10 s | only inside the shrunken preview at ~13 s (tiny); not tappable |
| Contact readable during intro | "Say hello" only once styled (~10 s) | same, tiny |
| Intro ends on its own | ~21.5 s | ~21.5 s |
| **After Skip**: name, role, email CTA in first viewport | yes | yes (name, role, "Say hello") |
| **After Skip**: résumé in first viewport | yes (header + facts card) | **no** — header Résumé is behind the hamburger; "View résumé" is at y≈1252 px (1.5 screens down) |

What is on screen at 0–4 s: desktop shows an empty wireframe with design-tool rulers
(including negative values "-600 -400 -200"), "Plan", "Simulated build · placeholder data",
"Minimal | Bold", "0 / 0 layers", "1440px". Phone shows a black screen with only
"Skip intro →" for the first ~1–2 s, then the same wireframe. **No name, no role, and no
sentence explaining what is happening appears in the first 4 s.**

## Findings, prioritised

### 1. BLOCKER · OWNER DECISION — Simulated numbers shipped to recruiters
Evidence: badge "Simulated build · placeholder data"; end scores "99 Performance 100
Accessibility 100 Security [Simulated]"; Details says "Placeholder data. Tokens, cost, time,
commits and scores are made up until a real agent run replaces this file."
Why: the honesty labelling is correct, but a hiring manager reads "scores are made up" on a
candidate's site as padding. Perfect scores next to "Simulated" undercut the credibility of
every quality claim. Do not promote this to production until the real recorded run replaces
the data (already in progress per the brief). If it must ship before then, the owner should
choose to hide scores/cost/tokens rather than show labelled fake ones.

### 2. BLOCKER-ish · CLEAR WIN — Nothing says what the visitor is watching
Evidence: the only title is the dialog's `aria-label` ("Intro: watch agents build this
page"). Visible chrome is "Plan/Build/Review/Ship" (hidden entirely on phone), the badge,
"Minimal | Bold". First chat line: "/brief minimal — content first, quiet motion, fast first
paint · /split 7 sections → 7 builders in parallel · order hero, about, …".
Why: a non-engineer sees rulers and slash-commands and can't tell if the site is broken,
loading, or a demo. They also don't learn whose site it is.
Fix spec (`src/intro/BuildIntro.tsx`, `.bi-top__title`; style in `intro.css`): add a
persistent one-line caption, visible from frame 1 on all widths (phone included), placed
before the phase label:
> **Sai Kumar Anapuram · Senior Frontend Engineer (React, TypeScript)**
> Watch AI agents I direct build this page — or skip to it.

On phone (≤ 480 px) keep the name line and shorten the second line to "AI agents I direct
are building this page." Keep the phase label next to it on desktop; on phone it may stay
hidden. The same caption should also appear in `IntroShell` (`src/App.tsx`) so the
phone's first black frame isn't empty.

### 3. SHOULD-FIX · CLEAR WIN — Résumé / contact not reachable from inside the intro
Evidence: during the intro the page is `inert`; the only action is Skip. On phone the
résumé is not in the first viewport after Skip either (header link behind hamburger; card
button at y≈1252).
Why: "where's the CV?" is the recruiter's first action. Today they must skip, then (phone)
scroll 1.5 screens or open the menu.
Fix spec: in the intro top bar, next to Skip, add a secondary ghost button
"Résumé" → `profile.resume`, `target="_blank" rel="noreferrer"`,
`aria-label="Résumé (opens in a new tab)"`, min 44×44 px. On phone, if space is tight, put
it in the footer strip in place of one of the Details / How I built this buttons' width
(three equal buttons: Résumé · Details · How I built this). Changing the portfolio's own
mobile hero to show the résumé above the fold is an OWNER DECISION (see 10).

### 4. SHOULD-FIX · CLEAR WIN — Touch targets in the intro below 44 px
Measured on phone: "Details" 180×36, "How I built this" 180×36. Desktop: "Minimal" 76×36,
"Bold" 57×36, "Details" 68×36, "How I built this" 113×36. (Phone brief toggles are 44,
Skip is 46–48.) The Details panel's phase buttons look ~36 px too.
Why: an accessibility reviewer is one of the "agents" in the story; failing WCAG 2.5.5/
2.5.8-style target size in the very UI that claims an a11y review is an easy own-goal.
Fix spec: `.bi-tools button`, `.bi-brief button`, `.bi-phases button`, `.bi-scrub button`
→ `min-height: 44px` (at least at `(pointer: coarse)`; simplest is everywhere).

### 5. SHOULD-FIX · CLEAR WIN — Jargon in chat lines and chrome
Exact strings a recruiter sees (minimal run):
- "/brief minimal — content first, quiet motion, fast first paint · /split 7 sections → 7 builders in parallel · order hero, about, experience, projects, skills, contact, nav"
- "/review perf → a11y → security @ 1280 · 768 · 375"
- "Sharing the .tags chip with Projects, not restyling it."
- "Eyebrow back on --accent (#F5B544), 10.4:1."
- "Plus Jakarta Sans + DM Mono, then --accent #F5B544. Existing tokens only."
- Chrome: "0 / 0 layers", "1440px", ruler numbers, "A11y reviewer", "Perf reviewer".
Why: engineers enjoy it; HR can't parse it. Fine as flavour, but each line should carry
one plain-English phrase.
Fix spec (`scripts/make-placeholder-log.mjs` → regenerate `build-log.json`; and the
real-run converter later): keep the technical line but lead with plain words, e.g.
- "Plan: 7 sections, one builder each, working in parallel." (then the /split command in Details only)
- "Next: performance, accessibility and security checks on desktop, tablet and phone."
- "Fixed: greeting text was too faint to read — now high contrast (10.4:1)."
- "Fixed: removed an effect that slowed scrolling."
Agent display names: "Perf reviewer" → "Performance reviewer", "A11y reviewer" →
"Accessibility reviewer" (the chip row has room on desktop; on phone the chat line already
truncates with "…", so plain words matter more there). Hide "N / N layers" and the
px readout below 480 px (they cost space and mean nothing to non-engineers).

### 6. SHOULD-FIX · CLEAR WIN — "Minimal | Bold" toggle is unexplained
Evidence: top-centre segmented control, labels only; the summary is in a `title` tooltip
(invisible on touch).
Why: a recruiter clicks it and the build restarts with no explanation, or ignores it.
Fix spec: prefix with a visible label "Design brief:" (desktop), and show the brief's
`summary` as the first chat line after switching. On phone, either hide the toggle (it's
reachable inside Details) or keep it with the label — builder's choice; hiding is lower risk.

### 7. SHOULD-FIX · OWNER DECISION (copy) — "How I built this" reads slightly as "AI built it"
Evidence (current intro): "I build with an orchestrator and a set of specialised agents,
and I keep a human (me) at the merge button." Steps then describe only agents; Sai appears
once, in a parenthesis.
Why: a non-engineer won't know "orchestrator", "merge button", "design tokens". A sceptical
hiring manager will ask "what did *he* do?". The story is good — it shows modern, reviewed,
parallel AI-assisted work — but Sai needs to be the subject.
Suggested wording:
> **How I built this**
> I designed this page and wrote its content, then used AI coding agents as my team. I
> split the work, set the rules each agent had to follow, and reviewed and approved every
> change before it went live.
> 1. **I plan.** A coordinating agent turns my brief into tasks — one per section.
> 2. **Agents build in parallel.** Each section has its own builder working only from my content and my design system, so nothing is invented.
> 3. **Agents check each other.** Separate reviewers test performance, accessibility and security on desktop, tablet and phone, and send problems back.
> 4. **I decide.** Nothing ships until the checks pass and I've reviewed it. The commits are mine to approve.
>
> It's the same way I'd lead a frontend team: clear briefs, small reviewable changes, and quality gates.

(Only claim "I designed this page / wrote its content / reviewed every change" if true —
owner to confirm.) If the owner prefers to keep the current text, minimum CLEAR WIN edits:
"a human (me) at the merge button" → "and I review and approve every change myself";
"design tokens (colours, fonts)" → "the site's existing colours and fonts".

### 8. SHOULD-FIX · CLEAR WIN — Details panel confusing for non-engineers
Evidence: "Tokens in 132.0k / Tokens out 18.0k / Cost $0.67 / Real time 2m 53s" then
"13m 37s of agent work replayed in 19s." (the live "Real time" counter disagrees with the
"13m 37s" sentence until the end). Early on: "Commits · Nothing shipped yet." Legend glyphs
"◐ Building" render as a thin half-moon on phone.
Why: two different durations look like an error; "Cost $0.67" invites "is this a toy?".
Fix spec: rename "Real time" → "Agent time so far"; add a one-line plain explainer at the
top: "What it took: AI usage (tokens), cost and time for this build." Rename
"Nothing shipped yet." → "No changes approved yet." Showing cost at all is an OWNER DECISION.

### 9. SHOULD-FIX · OWNER DECISION — Real quality evidence exists but isn't visible
Evidence in the repo: `vercel.json` sets nosniff, X-Frame-Options SAMEORIGIN,
CSP `frame-ancestors 'self'`, Referrer-Policy, Permissions-Policy; external links use
`rel="noreferrer"` and accessible labels ("opens in a new tab"); "Skip to content" link;
reduced-motion respected; no horizontal scroll at 390 px; nav links 44 px. None of this is
visible to a hiring manager except through the simulated scores.
Suggestion: once the real run lands, show real measured numbers (e.g. Lighthouse run in
CI) with a date and a link to the GitHub repo / commit history as proof, e.g. a footer line
"Lighthouse (measured 2026-12-xx): Performance 9x · Accessibility 100 · Best practices 100
· Source on GitHub". Linking the repo is the single most credible signal for a hiring manager.

### 10. SHOULD-FIX · OWNER DECISION — Intro length / autoplay
~21.5 s autoplay before the page, on every first visit per browser session, including
recruiters who arrive from a LinkedIn/Naukri link on a phone. Skip is obvious (big amber
button, focused, top-right, Esc works) so it's not a blocker — but most recruiters will
either skip immediately or wait impatiently. Options for the owner: (a) keep, with fix 2
and 3 so the intro itself carries name/role/résumé; (b) shorten to ~10 s; (c) don't
autoplay on phones / show the finished page with a "Watch how it was built" button in the
hero or footer (footer already has "Replay the build"). My recommendation: (c) on phone,
(a) on desktop.

### 11. NIT · OWNER DECISION — Title mismatch
Hero says "Senior Frontend Engineer"; latest job is "Full-Stack Developer (MTS4)" at
ThoughtSpot; contact text says "open to frontend and full-stack roles". Consistent enough,
but a recruiter keyword-matching "Senior Frontend" may pause. Consider
"Full-Stack Developer (MTS4) — frontend lead for SpotBuild" if accurate.

### 12. NIT · CLEAR WIN — Intro shows Sai's page "broken" for ~5 s
Evidence: hero renders in fallback serif (Times) from ~4 s until the style agent at ~9 s;
during review the greeting is deliberately shown as low contrast / outlined. Intended as
storytelling, but a screenshot taken at that moment (and recruiters do screenshot) shows a
poorly styled page. Fix: keep the "flaw" frames but ensure the name/role lines are not the
ones degraded; consider applying the base font before the hero is typed (style agent only
adds colour/accent). Low priority.

### 13. NIT — Negative ruler numbers at frame 1
Desktop ruler shows "-600 -400 -200 0 …" in the Plan frame. Looks like a glitch to a
non-engineer. Fix: clamp the ruler to ≥ 0 (`Preview.tsx` ruler rendering).

### Checked, OK
- Résumé PDF present (`public/Sai_Kumar_Anapuram_Resume.pdf`, 73 KB); all résumé links point to it; "Download" uses the `download` attribute.
- Email shown as plain text in Contact (`contact__email`), plus mailto in hero, contact and footer.
- GitHub / LinkedIn links present with labels. EchoWave live link present.
- Profile facts (Open to roles · Immediate joiner · Hyderabad · Open to remote · MTS4, ThoughtSpot) visible in the first desktop viewport after Skip.
- No typos found in `profile.ts`; no horizontal scroll at 390 px.
- Closing "How I built this"/"Details" is not needed to read them: auto-close is suppressed while a panel is open.

## Overall verdict

Net effect today: **slightly hurts with recruiters, helps with engineering hiring managers.**
The underlying portfolio is strong and recruiter-friendly (name, role, React/TS, immediate
joiner, location, résumé all above the fold on desktop). The intro is polished and Skip is
excellent, but for the first ~5 s it shows a wireframe with no name and no explanation,
the vocabulary is engineer-only, and the "made up" scores undercut credibility.

Top 3 changes:
1. Don't ship simulated numbers to production — wait for the real run (or hide scores/cost).
2. Add a persistent caption in the intro: "Sai Kumar Anapuram · Senior Frontend Engineer (React, TypeScript) — Watch AI agents I direct build this page", plus a Résumé button next to Skip.
3. Rewrite "How I built this" (and the chat lines) in plain English with Sai as the decision-maker who reviews and approves every change; fix the 36 px buttons.
