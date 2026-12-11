# TreeFlow

A hierarchical task planner in a single HTML file. No build step and no server: open `public/index.html` in a browser. Data is saved in the browser's `localStorage` (key `treeflow_state_v1`).

## Features
- Deep task trees with drill-down, breadcrumbs, expand/collapse
- **Plan / Execute / Recent** views; Execute has Timeline, By Time, Deadlines and saved views
- Priority lane with "Do it now", press-and-hold reorder (Priority lane and Plan)
- Start and due dates, time estimates with roll-ups ("5 pending · 4h left · Total 5h")
- Swipe left to delete, right to copy (with undo)
- Search and filters, tag groups
- Export/import JSON backups, ClickUp CSV import
- Mobile-first bottom-sheet editor, built-in inspector for change requests

## Install as an app (PWA)
On the deployed site: **iPhone/iPad** Safari → Share → *Add to Home Screen*; **Android/desktop Chrome** → *Install app* (menu or address bar). It opens full-screen and works offline. `public/sw.js` loads the page fresh when online and falls back to the cached copy offline; bump `CACHE` in it if you add files to its list.

## Deploy (Cloudflare Workers)
`wrangler.jsonc` serves the `public/` folder as a static site. With Workers Builds connected to this repo, every push to `main` deploys automatically (deploy command: `npx wrangler deploy`). To deploy by hand: `npx wrangler deploy`.

## Tests
Headless browser tests using [Playwright](https://playwright.dev), emulating an iPhone 13.

```sh
npm install playwright
npx playwright install chromium
# t66 (PWA/offline) needs a local server: python3 -m http.server 8765 --directory public &
for t in tests/*.js; do echo "== $t"; node "$t"; done
```

Each test prints its checks and ends with `errors: none` when the page threw no errors. Screenshots go to `screenshots/`.
