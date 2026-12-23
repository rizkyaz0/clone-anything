# Motion and animation

Goal: reproduce the **rule** (what drives the change, between which values, with which easing) — not one frame of it.

## 1. Classify each moving thing

| Driver | How to tell | Typical build |
|---|---|---|
| **Time** (autoplay, loops, intro) | `motion.json.animations` / `@keyframes`; changes with no input | CSS `@keyframes` / WAAPI |
| **Hover/focus** | `hover.json` | CSS `transition` on the declared properties, using the *declared* duration + easing |
| **Click/tap** | `interactive.json`; state changes only after input | Small state toggle (class/attribute) + CSS transition |
| **Scroll — reveal** | `scroll-effects.json`: opacity 0→1, translateY n→0, fires once as it enters | `IntersectionObserver` toggling a class; copy the observed from/to values and the element's `transition` |
| **Scroll — scrubbed** (value follows scroll position) | values vary continuously across samples; reverses when scrolling up | CSS `animation-timeline: scroll()/view()` where supported, else a rAF scroll handler or GSAP ScrollTrigger (`scrub`) |
| **Scroll — pinned scene** | `pinnedWhileScrolling: true`; section taller than viewport with sticky/fixed child | `position: sticky` inside a tall wrapper (height = scroll distance); inner progress from scroll fraction |
| **Smooth scrolling** | `tech` has Lenis/Locomotive, or wheel scroll lags | Same library, same lerp/duration — it changes how *every* scroll-linked effect feels |

## 2. Measure, don't eyeball

- Read declared values: `getComputedStyle`, CSS variables, `document.getAnimations()`, the library's live options (`gsap.globalTimeline`, `ScrollTrigger.getAll()`, `lenis.options`).
- Vary what might drive it: viewport width (including wider than the design), viewport height, scroll speed/direction, pointer vs touch.
- Capture initial, active and settled states; and the reverse direction when scroll-linked.

## 3. Framer-generated pages

- `tech` includes `Framer`. Layout is absolutely/flex-positioned with `data-framer-*` attributes; breakpoints are separate DOM variants (check `responsive.json`, and hidden duplicates in `rendered.html`).
- Appear effects use `data-framer-appear-id` and inline `opacity/transform` initial states (the scan picks these up as scroll effects).
- Media: images come through `framerusercontent.com`; verify real type/dimensions in `manifest.json`.
- Section structure: every Framer node carries `data-framer-name` (Hero, Benefits, Pricing, FAq…). The page nests all sections in `display: contents` wrappers; `clone-kit scan` flattens them, so `sections.json` lists the real sections.
- Breakpoints are 1200 / 810 (desktop ≥ 1200, tablet 810–1199, phone ≤ 809). Scan at 1440, 1024 and 390 to see all three variants.
- Appear effects are `opacity 0 → 1` with `translateY(25px) → 0`; hover on pill buttons grows a filler circle to the pill width.
- Rebuild with semantic HTML + CSS; do not port Framer's runtime.

## 4. Don't

- Replace a scroll-driven section with click handlers.
- Replace video/canvas with a screenshot (unless canvas content cannot be recovered — say so).
- Copy minified bundles from the source to get the effect.
- Add motion the source doesn't have.
