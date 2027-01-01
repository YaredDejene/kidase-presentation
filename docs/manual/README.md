# kidase.org user manual

Served at https://kidase.org/manual/ ([English](https://kidase.org/manual/en/), [Amharic](https://kidase.org/manual/am/)).

Two [Zensical](https://zensical.org) projects, one per language, because Zensical allows one language per project:

- `en/` English
- `am/` Amharic. `am/overrides/partials/languages/am.html` translates the theme's buttons and search; Zensical ships no Amharic.

Keep page file names the same in both folders.

## Edit and preview

    python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # once, Python 3.10+
    cd en && ../.venv/bin/zensical serve                                 # http://localhost:8000

## Build

`./build.sh` writes `site/en`, `site/am` and a redirect at `site/index.html`. With Google Chrome installed it also prints each manual to `*/docs/kidase-manual-<lang>.pdf`; the Home page links to that PDF. Run it after changing the text and commit the new PDFs.

## Deploy

Nothing extra. The web image (`apps/web/Dockerfile`) runs `build.sh` in a Python stage and copies `site/` to `/manual/` next to the app; `apps/web/nginx.conf` serves it without the SPA fallback. A release deploys it with the app.

To host it elsewhere, change `site_url` and the two `alternate` links in both `zensical.toml` files.

## Notes

- Write `1&#47;2` instead of `1/2`; Zensical turns `1/2` into ½.
- Screenshots in `*/docs/img/` were taken on 2026-12-29 with the service date 2026-11-29; `export.jpg` on 2026-12-31, `mahlet.jpg` on 2027-01-02 with the service date 2027-01-07.
- The Home page video lives in the public repo YaredDejene/kidase-media (GitHub Pages), not here. To replace it, push a file with a new name there and update the `src` in both `index.md` files.
