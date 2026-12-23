# clone-kit — agent instructions

This repo is a **stack-agnostic website cloner**. A deterministic CLI (`clone-kit`) captures evidence from a live page and compares the rebuilt result; the agent builds the clone in whatever stack the user chooses.

Entry point: the skill at `.agents/skills/clone-website/SKILL.md` (Claude Code: `/clone-website <url> [--stack <id>]`). Read it before cloning anything.

## Commands

```bash
node bin/clone-kit.mjs stacks                       # list stack profiles
node bin/clone-kit.mjs init <url> --stack <id>      # clones/<name>/{research,app} + scaffold + app/.clone-kit.json
node bin/clone-kit.mjs init --name <n> --stack <id> # new project without a reference site: projects/<name>/
node bin/clone-kit.mjs scan <url> --out <dir>       # screenshots, tokens, fonts, assets, content, motion hints
node bin/clone-kit.mjs sync-assets <research> <app> # assets + fonts.css + asset-map.json into the app
node bin/clone-kit.mjs run <install|dev|web|check> --app <dir>
node bin/clone-kit.mjs compare <url> --app <dir>    # same-viewport screenshots, pixel diff, report.html
npm test                                            # unit tests for the toolkit itself
```

Needs Node ≥ 20 and an installed Chrome/Edge (or `CLONE_KIT_BROWSER=/path/to/chrome`).

## Layout

```
bin/ src/        the CLI (ESM, deps: playwright-core, pixelmatch, pngjs)
stacks/*.json    one profile per stack (scaffold, dev/check commands, folder layout, notes)
stacks/html/     zero-dependency HTML template + serve.mjs
clones/<name>/   research/ (scan + compare output)  app/ (the clone, in the chosen stack)
.agents/skills/clone-website/   the portable skill + references/
```

## Rules

- A clone lives in `clones/<name>/app` and follows **that app's** `.clone-kit.json` (`layout`, `notes`), not this repo's conventions.
- Real content and real files only: use the scanned text, fonts and assets; never substitute lookalikes; never paste source bundles/`rendered.html` into the app.
- Done = `run check` passes **and** `compare` was reviewed. Report remaining gaps precisely.
- Only clone sites the user owns or may reproduce; no phishing/impersonation; don't pass off others' brand assets as original.
- Desktop (Rust) stacks have `ui: web` (Tauri, Dioxus) or `ui: native` (Slint, egui) in `.clone-kit.json`. Native ones have no `devUrl`: use the scan as design reference and compare screenshots by eye.
- Adding a stack: drop a JSON file in `stacks/` (see `references/stacks.md`) and test it with `init`.
- Keep the CLI dependency-light and stack-neutral: nothing in `src/` may assume a particular framework.
