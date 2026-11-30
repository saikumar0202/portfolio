# Intro QA scripts

Run against a production preview: `npm run build && npx vite preview --port 4173`, then:

- `node scripts/qa/behaviour.cjs` — Skip/Esc/inert/once-per-session/?intro=off/deep link/reduced motion/phone checks and total length.
- `node scripts/qa/frames.cjs <outDir> [width height brief times]` — deterministic screenshots at replay times (ms) with Playwright's paused clock, plus a pixel diff of the last overlay frame against the real page after handoff.

Set `BASE_URL` to test another server (default `http://localhost:4173/`).
