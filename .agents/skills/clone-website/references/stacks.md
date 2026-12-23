# Stacks — idioms and how to add one

`clone-kit stacks` lists the profiles in `stacks/*.json`. Each profile fixes: scaffold command, install/dev/check commands, dev URL, and folder layout. `init` copies it to `app/.clone-kit.json`; every other command reads that file, so the build/compare loop is identical for every stack.

## Idioms: where one source "section" goes

| Stack | A section becomes | Global styles | Routes | Static assets |
|---|---|---|---|---|
| `html` | `<section data-section="N">` in `index.html` (partials by copy) | `css/styles.css` | `<route>/index.html` | `assets/` |
| `vite-react` | `src/components/<Name>.tsx` | `src/index.css` | add `react-router-dom` | `public/assets` |
| `vite-vue` | `src/components/<Name>.vue` (`<script setup>`) | `src/style.css` | add `vue-router` | `public/assets` |
| `vite-svelte` | `src/lib/<Name>.svelte` | `src/app.css` | add a router, or use SvelteKit | `public/assets` |
| `next` | `src/components/<Name>.tsx` (server component by default) | `src/app/globals.css` | `src/app/<route>/page.tsx` | `public/assets` |
| `astro` | `src/components/<Name>.astro` | `src/styles/global.css` via a Layout | `src/pages/<route>.astro` | `public/assets` |
| `nuxt` | component in the generated components dir | `assets/css/main.css` (register in config) | generated `pages/` | `public/assets` |
| `laravel` | `<x-name />` Blade component | `public/assets/css/site.css` or `resources/css/app.css` | `routes/web.php` + view | `public/assets` |
| `custom` | whatever the framework's reusable template unit is | its main stylesheet | its router | its static folder |

## Desktop (Rust)

| Stack | A view becomes | Styles | OS / Rust code | Assets |
|---|---|---|---|---|
| `tauri-react`, `tauri-vanilla` | component in `src/` | `src/*.css` | `src-tauri/src/lib.rs` commands | `public/assets` |
| `tauri-leptos` | Leptos component | `styles.css` | `src-tauri/src/lib.rs` | `public/` (check Trunk) |
| `dioxus` | RSX component | `assets/main.css` | same crate | `assets/` |
| `slint` | `.slint` component | global `.slint` | `src/main.rs` | `assets/` |
| `egui` | ui function | `Visuals`/`Style` | `src/` | `assets/` |

Extra profile fields: `ui` (`web`/`native`), `web` (frontend-only command), `requires` (`[{ "bin", "hint" }]`, checked before `run dev|check`), and `scaffold.type: "git"` with `repo` for official template repositories.

Rules that hold for all of them:

- Tokens as CSS custom properties; no hard-coded duplicates of the same color/size.
- Fonts from the generated `fonts.css` using the exact source files, not a lookalike from a font CDN.
- Assets by public URL from `asset-map.json`; keep real `alt`, dimensions (`width`/`height` from the manifest) to avoid layout shift.
- Semantic HTML: one `h1`, landmarks, real `<a>`/`<button>`.
- No tracking scripts, analytics IDs or third-party embeds from the source unless asked.

## Add a stack

Create `stacks/<id>.json`:

```json
{
  "id": "rails",
  "name": "Ruby on Rails",
  "summary": "one line shown by `clone-kit stacks`",
  "scaffold": { "type": "command", "cmd": ["rails", "new", "{dir}", "--skip-git"] },
  "install": [],
  "dev": ["bin/rails", "server", "-p", "3000"],
  "devUrl": "http://localhost:3000",
  "check": [["bin/rails", "assets:precompile"]],
  "layout": { "components": "app/views/shared", "assets": "public/assets", "assetsUrl": "/assets", "styles": "app/assets/stylesheets/site.css", "entry": "app/views/home/index.html.erb", "pages": "app/views/<route>" },
  "notes": ["Conventions the builder must follow."]
}
```

`scaffold.type` is `command` (`{dir}` = app folder), `files` (copy a template folder from this repo, like `stacks/html/template`) or `none`. Commands are argv arrays (no shell). Use the framework's own non-interactive flags; test with `clone-kit init <url> --stack <id> --name try`.
