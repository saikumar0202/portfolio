import type { SectionDef } from './types'

// Injected into the preview iframe (which loads /?intro=off). It never touches
// the real page — only this copy — and only targets existing selectors, so
// the portfolio components need no build-mode code.
//
// Section states (data-b-<key> on <html>):
//   empty — dashed placeholder;  type — under construction: every element is
//   hidden until the renderer reveals it as a layer (data-bi);  done — normal.
// Style sweep: data-uf-<key> / data-uc-<key> keep a section unstyled (fonts /
// colours) until the style agent's sweep reaches it.
// The nav items fade in one by one when a width change crosses the 720 px
// breakpoint (hamburger → full nav), instead of all appearing in one frame.

export function previewCss(sections: SectionDef[]) {
  // The iframe's viewport is the whole page, so its scroll-spy marks a section
  // active; the real page at the top has none. Neutralise it so the handoff matches.
  const base = `
html{overflow:hidden!important;scroll-behavior:auto!important}
.page{min-height:0!important}
.reveal.is-pending{opacity:1!important;transform:none!important}
.rise{animation:none!important}
.bi-replay-link{display:none!important}
.nav__link.is-active{color:var(--muted)!important}
.nav__link.is-active::after{display:none!important}
html:not([data-b-colors]){--glow:transparent}
[data-bi]{visibility:visible!important}
.nav>*{transition:opacity .25s ease}
.nav>:nth-child(2){transition-delay:45ms}.nav>:nth-child(3){transition-delay:90ms}.nav>:nth-child(4){transition-delay:135ms}
.nav>:nth-child(5){transition-delay:180ms}.nav>:nth-child(6){transition-delay:225ms}.nav>:nth-child(7){transition-delay:270ms}
@starting-style{.nav>*{opacity:0}}
[data-bi="sub"] *{visibility:visible!important}
`
  const perSection = sections
    .map(({ key, sel }) => {
      const s = `:is(${sel})`
      const a = `html[data-b-${key}]`
      return `
${a}[data-b-${key}="empty"] ${s}{outline:2px dashed rgba(148,163,184,.7);outline-offset:-6px;border-radius:14px;background:rgba(148,163,184,.05)}
${a}[data-b-${key}="empty"] ${s} *{visibility:hidden!important}
${a}[data-b-${key}="type"] ${s},${a}[data-b-${key}="type"] ${s} *{visibility:hidden}
html[data-uf-${key}] ${s}{--font-sans:'Times New Roman',Times,serif;--font-mono:'Courier New',monospace;font-family:var(--font-sans)}
html[data-uc-${key}] ${s}{--accent:#8b919e;--live:#8b919e}
html[data-uc-${key}] ${s} .facts__photo img{filter:grayscale(1)}
`
    })
    .join('')
  return base + perSection
}
