# Intro QA scripts

Run against a production preview: `npm run build && npx vite preview --port 4173`, then:

- `node scripts/qa/behaviour.cjs` — Skip/Esc/inert/once-per-session/?intro=off/deep link/reduced motion/phone checks and total length.
- `node scripts/qa/frames.cjs <outDir> [width height brief times]` — deterministic screenshots at replay times (ms) with Playwright's paused clock, plus a pixel diff of the last overlay frame against the real page after handoff. The handoff is stepped one rAF (16 ms) at a time and the last frame painted before the overlay is removed is compared (`handoffDiffPixels`, with a bounding box); `handoffDiffStaticPixels` repeats the diff with infinite CSS animations reset (the hero's pulsing live dot runs on separate clocks in the iframe and the page). The brief is switched through the DOM so the mouse never hovers the real page.

Set `BASE_URL` to test another server (default `http://localhost:4173/`).
- `node scripts/qa/motion.cjs [width height brief step]` — samples the rendered overlay every 48 ms (3 fake rAF frames, so sample time = replay time) and reports cursor speeds with camera motion removed, teleports (> 2000 px/s), direction reversals, how many cursors move at once, camera moves and holds (any change of the preview transform, including the ruler inset), elements popping in together, elements visible inside a still-hidden box, and overlay-to-element alignment.
- `node scripts/qa/perf.cjs [width height cpuThrottle]` — real-time run: frame times (p50/p95/max) and layout reads (getBoundingClientRect / getClientRects in both documents) per frame by phase, plus iframe / listener / heap state after the overlay is removed.
