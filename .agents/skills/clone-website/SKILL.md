---
name: clone-website
description: Rebuild an existing web page as working, editable code in ANY stack (plain HTML, React, Vue, Svelte, Next, Astro, Nuxt, Laravel Blade, or a custom one), matching its real content, assets, responsive layout and interactions. Uses the clone-kit CLI to capture evidence and to compare the result. Use for website cloning, replication, migration or reverse engineering, including Framer/animated sites.
---

# Clone a website (any stack)

Recreate the supplied page(s) in the stack the user chose. Match the source before adding any design opinion. Deliver working, editable code: screenshots, iframes and downloaded production bundles are *references*, never the implementation.

`clone-kit` (this repo) does the deterministic work — capture and compare. You do the judgement work — choosing structure, building, and repairing differences. Run it as `node bin/clone-kit.mjs <command>` (or `npm run clone-kit -- <command>`).

Only clone sites the user owns or has the right to reproduce. Do not build phishing/impersonation pages, and do not claim someone else's logos, brand assets or copy as original.

## 0. Pick the stack

Parse the user's arguments: `<url> [--stack <id>] [--name <name>]`. If no stack was given, ask once (list `clone-kit stacks`; recommend `html` for a static marketing page, `vite-react`/`next` for a React team, `laravel` for a Laravel app). Unknown framework → `custom`.

```bash
node bin/clone-kit.mjs init <url> --stack <id> [--name <name>]
```

This creates `clones/<name>/{research,app}`, scaffolds the app, and writes `app/.clone-kit.json`, the contract that holds the stack's dev/check commands and folder layout. **Read it. Follow its `layout` and `notes`** instead of imposing another stack's conventions. For `custom`, scaffold the app yourself, then fill in `.clone-kit.json`.

**Desktop apps (Rust).** `tauri-react`, `tauri-vanilla`, `tauri-leptos`, `dioxus` (web UI in a webview) and `slint`, `egui` (native). Recommend `tauri-react` unless the user wants all-Rust or no webview. A website layout is not a desktop layout: agree on window size and which parts of the site belong in the app. `run web` serves a web UI without the native shell, for `compare`; native stacks cannot be compared, so say that fidelity is by eye. For a new app with no reference site use `init --name <n> --stack <id>` and skip the scan.

## 1. Map the work

Read project instructions and existing `clones/`. Record a source-to-local route map in `clones/<name>/CLONE.md`.

- Preserve source pathnames for several pages of one origin. Query/fragment variants are usually *states* of one route.
- Preserve existing authored work; resolve unrequested collisions before replacing anything.
- Different origins → different `clones/<name>` folders unless the user wants one combined app.
- Escape literal URL segments that clash with framework routing syntax and verify the real URL.

## 2. Observe

```bash
node bin/clone-kit.mjs scan <url> --out clones/<name>/research/<page>
```

Then read, in this order: `brief.md` → `content.md` → screenshots (`screenshots/<w>/`) → `tokens.json`, `fonts.json`, `responsive.json`, `hover.json`, `scroll-effects.json`, `motion.json`, `assets/manifest.json`. Details of every file: [inspection guide](references/inspection-guide.md).

`scan` cannot know everything. With a real browser, still:

- scroll the page top to bottom; exercise menus, tabs, accordions, carousels, forms, modals, primary links;
- decide whether each change is driven by **scroll, click, hover or time** (a click imitation of a scroll-driven section is a different product);
- treat every observation as one sample of a *rule*: read declared values (CSS variables, computed styles, a library's live options) and vary viewport width/height/input until you know what drives it;
- use real input (wheel, touch, keyboard, pointer); scripted `scrollTo` bypasses smooth-scroll libraries.

For sticky scenes, reveal animations, Framer pages or animated media read [motion and animation](references/motion.md).

Use the source's real text and the files it actually loads — fonts, images, SVGs, video. A same-named substitute from another font/icon provider has different metrics and shapes. Never hand-trace something that exists as an asset.

Finish when every section and meaningful state has enough evidence to build, with unknowns listed. A huge DOM dump is not evidence; looking at the page is.

## 3. Build

```bash
node bin/clone-kit.mjs sync-assets clones/<name>/research/<page> clones/<name>/app
```

Copies verified assets into the stack's static folder, generates `fonts.css` (import it from the global stylesheet) and `asset-map.json` (source URL → public URL).

Order: fonts → design tokens (CSS custom properties from `tokens.json`) → page width/background → shared primitives (button, container, heading, nav) with *every observed state* (hover, focus, breakpoints) → sections in source order with real content → page-wide behaviour (smooth scroll, menus) → other routes.

- One component/partial/template per section in the stack's idiom (see [stacks](references/stacks.md)).
- Prefer CSS for layout and simple motion; add an animation library only when the source's behaviour needs it (the scan's `tech` list tells you which).
- Recreate the in-scope interactions. Keep real outbound links; rewrite links to local routes only for routes you cloned, and disclose the rest.
- Every visible control must do what it promises.
- Independent sections may be delegated to subagents *after* shared files have an owner. Give each: screenshots, measurements, asset paths, destination file, a concrete finish line.

Run `node bin/clone-kit.mjs run check --app clones/<name>/app` after each integrated slice.

## 4. Compare, repair, repeat

Start the dev server (`clone-kit run dev --app …`, keep it running), then:

```bash
node bin/clone-kit.mjs compare <url> --app clones/<name>/app
```

Open `compare/report.html` and the diff images. The mismatch % locates drift; it is not a score. Fix the largest visible differences first: geometry → missing sections/layers → typography/wrapping → asset crop → spacing → motion. Re-run for affected viewports. Also check at a viewport wider than the design, and judge scroll/pointer behaviour with real input, in initial, active and settled states.

Exercise the real workflow locally: navigation between cloned routes, mobile menu, tab/accordion states, carousel boundaries, primary actions, media controls, scroll-linked transitions. Check console errors, failed requests and horizontal overflow (compare reports all three).

Completion requires a passing `run check` **and** a rendered comparison. State the remaining differences precisely; never call an unchecked result pixel-perfect.

## Deliver

Return: how to run it (`clone-kit run dev --app …`), the source→local route map, representative desktop/mobile comparisons, the checks actually run, and remaining visual/functional gaps (e.g. WebGL canvases, third-party widgets, auth-gated pages).
