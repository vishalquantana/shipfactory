---
description: Open a live-reloading local preview of the current site in the browser (starts or reuses a local server)
argument-hint: "[folder, default: public/ or dist/ or .] [--stop]"
---

Start (or reuse) a live-reload preview of the site, so the user sees every change in the browser as you make it.

1. Decide the folder.
   - If $ARGUMENTS names one, use it.
   - If the project has its own dev server (e.g. a `package.json` with a `dev` script for Vite, Astro or Next), prefer that: run it in the background (`npm run dev`, or `pnpm dev` if there's a pnpm lockfile) and open the URL it prints. Skip the rest of these steps.
   - Otherwise leave the folder empty; the script picks `public/`, `dist/`, `site/`, `docs/` or `build/` if one has an `index.html`, else the current folder.
2. Run, **in the background** (it keeps serving after this turn):
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/preview.mjs" <folder> `
   It needs Node 18+. If a preview for that folder is already running, the script just reopens it and exits.
3. Tell the user the URL (it starts at http://localhost:4500/ and takes the next free port). Say that the page reloads by itself whenever a file in the folder changes, so they can keep asking for changes and watch.
4. If $ARGUMENTS contains `--stop`, run `node "${CLAUDE_PLUGIN_ROOT}/scripts/preview.mjs" <folder> --stop` instead.

In a cloud session (claude.ai/code) there is no local browser: say so and suggest a deploy preview instead.
