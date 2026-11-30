# v1-minimal — shipped

Reviewed at 1280 / 768 / 375 by perf, a11y and security agents.

| Reviewer | Round 1 | Re-check |
|---|---|---|
| perf | Lighthouse 99 mobile / 99 desktop; perf-1 (medium) render-blocking Google Fonts, perf-2 (low) oversized hero photo, perf-3 (low) 7 font faces | all resolved; Lighthouse 97 mobile / 100 desktop (mobile FCP 1.7 → 2.0 s: follow-up) |
| a11y | axe 0 violations at 3 widths | axe 0 violations at 3 widths |
| sec | sec-1 (low) third-party font origins | resolved; same-origin only, npm audit 0 |

Fixes: 9e9ea32 (style, self-hosted fonts), 7059ba9 (hero, WebP srcset).
