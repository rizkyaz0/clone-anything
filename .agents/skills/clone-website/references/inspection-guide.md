# Inspection guide — reading a `clone-kit scan`

Output folder: `clones/<name>/research/<page>/`.

| File | What it gives you | Trust level |
|---|---|---|
| `brief.md` | One-page summary: sections, tokens, fonts, assets, motion hints, route candidates, what is *not* captured. Read first. | Heuristic summary |
| `content.md` / `content.json` | Real text in reading order per section, with link targets and image alt text. Use verbatim. | Measured |
| `screenshots/<w>/full.png`, `scroll-<y>.png` | Full page and viewport shots at scroll positions, one folder per width. Sticky/pinned content only shows in `scroll-*`. | Ground truth for appearance |
| `sections.json` | Top-level sections: selector, rect (x/y/w/h), layout props (display, flex/grid, gap, padding, max-width…), visual props. | Measured at the first (widest) viewport |
| `responsive.json` | Same sections at the other widths: heights and layout props. Diff against `sections.json` to find breakpoints and what changes (columns → stack, font size, padding). | Measured |
| `tokens.json` | Page background/text, most frequent colors/backgrounds/radii/shadows/font sizes, typography per element, `:root` CSS variables. | Measured, frequency-ranked |
| `fonts.json` | Every `@font-face` found with local files. `loaded: true` = the page actually fetched it. | Measured |
| `assets/manifest.json` | Every asset the page used: source URL, saved file, **sniffed** type, bytes, pixel size, `usedBy` selectors, `extMismatch` when the URL extension lies. `_next/image` URLs are resolved back to the original. | Verified by bytes |
| `assets/svg/` | Inline SVGs (symbol sprites inlined). | Verbatim |
| `images.json` | `<img>` rendered vs natural size, `object-fit/position`, `srcset`, `<picture>` sources, CSS backgrounds (size/position/repeat), videos (autoplay/loop/muted), canvases, iframes. Use for crops and aspect ratios. | Measured |
| `hover.json` | For ≤30 distinct controls: which properties changed on hover (from → to) and the element's declared `transition`. | Measured |
| `scroll-effects.json` | Elements whose transform/opacity/clip/filter changed while wheel-scrolling, or that stayed pinned. Lists start/end values. | Sampled — a hint of *rules*, not the rule itself |
| `motion.json` | Fixed/sticky elements, running animations, `@keyframes` source, common transitions, CSS `animation-timeline`, carousel-like elements. | Measured |
| `interactive.json` | Tabs, accordions, dialogs, menus, forms to exercise by hand. | Hint list |
| `scan.json` | Everything above merged, plus `tech` detection and `consoleErrors`. | — |
| `source.html` / `rendered.html` | Raw response vs DOM after JS. **Reference only — do not paste into the app.** | — |

## Reading tips

- **Selectors** are short paths (`header > nav > a:nth-of-type(1)`): good for finding the element in a browser, not for reuse as CSS.
- **Section index** is shared across files (`content.json[i]`, `sections.json[i]`, `usedBy.section`).
- A section heights table row like `h@other: 510/1193` means 510 px at 768 and 1193 px at 390 — a breakpoint rule worth reproducing.
- `tech` tells you which libraries drive behaviour (GSAP, Lenis, Swiper, Framer…). Reproduce the *behaviour*; use the library only if needed.
- Fonts: if `fonts.json` is empty but the page clearly uses a custom font, the stylesheet was blocked by CORS — open the stylesheet URLs in `scan.json.stylesheets`.
- `extMismatch: "png -> avif"`: serve the file with its real extension; do not rename it back.

## What to verify manually

1. Menus, modals, tabs, accordions, tooltips, form validation (click/keyboard/touch).
2. Carousels: autoplay, drag, loop boundaries.
3. Scroll-pinned scenes and time-driven loops: capture several scroll positions and several time offsets.
4. Dark mode / reduced motion if the page honours them (`color-scheme` in `tokens.json.page`).
5. Anything canvas/WebGL, video behaviour, or third-party embeds.

## Re-scanning

Scans are cheap. Re-run with different widths (`--viewports 1920,1440,1024,768,390`) when a layout rule is unclear, and scan each additional route into its own folder (`--out clones/<name>/research/<route>`).
