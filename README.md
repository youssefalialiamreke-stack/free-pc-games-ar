# ألعاب مجانية الآن — free-pc-games-ar

Arabic (RTL) static site that lists PC games you can get for free right now, built only from official store sources. No ads, no affiliate links, no hosted files, no piracy links.

## Sources (all official)

| Store | What we read | Link |
|---|---|---|
| Epic Games Store | public promotions endpoint (`freeGamesPromotions`) | https://store.epicgames.com/free-games |
| Steam | free specials search, keeps only "Free to Keep" | https://store.steampowered.com/search/?maxprice=free&specials=1 |
| GOG | catalog API, keeps items whose base price > 0 and final price = 0 (giveaways), plus permanently free titles | https://www.gog.com/en/games?priceRange=0,0 |
| itch.io | `/games/free` grid | https://itch.io/games/free |
| Prime Gaming | not machine-readable without an Amazon login, so the site links to the official page instead of listing games | https://gaming.amazon.com/ |

## Build

```bash
npm run build      # node scripts/build.mjs -> docs/
npm run serve      # preview at http://localhost:8000
```

`scripts/sources.mjs` fetches and normalizes. `scripts/build.mjs` renders the pages. `scripts/render.mjs` holds the Arabic HTML components. No dependencies.

If a source fails, the build keeps that store's last known good entries from `docs/data/games.json` instead of publishing an empty section, and expired offers are dropped by date.

## Output

- `docs/index.html` — the list
- `docs/game/<slug>/index.html` — one indexable page per game
- `docs/guides/`, `docs/about/`, `docs/404.html`
- `docs/sitemap.xml`, `docs/robots.txt`, `docs/data/games.json`

## Deploy

The site is hosted on **Cloudflare Pages**, project `tahmil-al3ab`, at <https://tahmil-al3ab.pages.dev>. Pages serves the contents of `docs/` directly, so a deploy is just an upload of that folder:

```bash
SITE_ORIGIN=https://tahmil-al3ab.pages.dev SITE_BASE=/ npm run build
npx wrangler pages deploy docs --project-name=tahmil-al3ab --branch=main
```

`SITE_ORIGIN` and `SITE_BASE` matter: they decide the absolute URLs in canonicals, Open Graph tags and `sitemap.xml`, and whether asset paths start at `/` or at a sub-folder. For Pages they must be the domain above and `/`.

The deploy needs a Cloudflare API token with **Cloudflare Pages: Edit** on the account; the CI workflow reads it from the repository secret `CLOUDFLARE_API_TOKEN` (plus `CLOUDFLARE_ACCOUNT_ID`).

## Auto refresh (one extra step on GitHub)

`scripts/deploy/refresh-workflow.yml` is a ready GitHub Action that rebuilds and commits the site every 6 hours. GitHub only lets a token with the `workflow` scope create files under `.github/workflows/`, so it ships here instead. To activate it:

1. On GitHub, open **Add file → Create new file**.
2. Name it `.github/workflows/refresh.yml`.
3. Paste the contents of `scripts/deploy/refresh-workflow.yml` and commit.
4. Make sure the repository secrets `CLOUDFLARE_API_TOKEN` (Cloudflare Pages: Edit) and `CLOUDFLARE_ACCOUNT_ID` exist under **Settings → Secrets and variables → Actions**. The workflow deploys `docs/` to Cloudflare Pages after each rebuild, so the live site changes without any GitHub Pages step.

Without those secrets the workflow still rebuilds and commits, but the deploy step fails and the live site stays on the last upload.

After that the list rebuilds itself four times a day. Until then the site keeps serving the last build.
