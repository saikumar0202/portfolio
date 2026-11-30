import type { SectionDef } from './types'

// Injected into the preview iframe (which loads /?intro=off). It never touches
// the real page — only this copy — and only targets existing selectors, so
// the portfolio components need no build-mode code.

const BLOCKS =
  'h1,h2,h3,h4,p,dt,dd,.timeline__points li,.tag,.btn,.social,.logo,.nav__link,.facts__photo,.visual,.subhead,.menu-btn'

export function previewCss(sections: SectionDef[]) {
  // The iframe's viewport is the whole page, so its scroll-spy marks a section
  // active; the real page at the top has none. Neutralise it so the handoff matches.
  const base = `
html{overflow:hidden!important;scroll-behavior:auto!important}
body{transition:color .5s}
.page{min-height:0!important}
.reveal.is-pending{opacity:1!important;transform:none!important}
.rise{animation:none!important}
.bi-replay-link{display:none!important}
.nav__link.is-active{color:var(--muted)!important}
.nav__link.is-active::after{display:none!important}
html:not([data-b-fonts]){--font-sans:'Times New Roman',Times,serif;--font-mono:'Courier New',monospace}
html:not([data-b-colors]){--accent:#8b919e;--live:#8b919e;--glow:transparent}
html:not([data-b-colors]) .facts__photo img{filter:grayscale(1)}
`
  const perSection = sections
    .map(({ key, sel }) => {
      const s = `:is(${sel})`
      const a = `html[data-b-${key}]`
      return `
${a}[data-b-${key}="empty"] ${s}{outline:2px dashed rgba(148,163,184,.7);outline-offset:-6px;border-radius:14px;background:rgba(148,163,184,.05)}
${a}[data-b-${key}="empty"] ${s} *{visibility:hidden!important}
${a}[data-b-${key}="wire"] ${s}{outline:1px solid rgba(148,163,184,.25);outline-offset:-4px;border-radius:14px}
${a}[data-b-${key}="wire"] ${s} *{color:transparent!important;transition:none!important}
${a}[data-b-${key}="wire"] ${s} :is(${BLOCKS}){background:rgba(148,163,184,.16)!important;border-color:transparent!important;border-radius:6px;box-shadow:none!important}
${a}[data-b-${key}="wire"] ${s} :is(img,svg,.visual>*,.facts__photo>*,.live-dot){visibility:hidden!important}
${a}[data-b-${key}="type"] ${s} :is(${BLOCKS}){clip-path:inset(0 calc(100% - var(--tp-${key},0%)) 0 0)}
`
    })
    .join('')
  return base + perSection
}
