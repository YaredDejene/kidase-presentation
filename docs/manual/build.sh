#!/bin/sh
# Builds both manuals and their PDFs into site/. Upload the contents of site/ to kidase.org/manual/.
set -e
cd "$(dirname "$0")"
ROOT=$PWD
ZENSICAL="${ZENSICAL:-$ROOT/.venv/bin/zensical}"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

rm -rf site && mkdir site
for lang in en am; do
  pdf="$ROOT/$lang/docs/kidase-manual-$lang.pdf"
  if [ -x "$CHROME" ]; then
    # Join every page except Home into one print page, in nav order, and print it.
    cp -R "$lang" "$TMP/$lang"
    title=$(sed -n 's/^site_name = "\(.*\)"$/\1/p' "$lang/zensical.toml")
    { printf '<div class="title-page" markdown>\n\n# %s\n\nkidase.org · %s\n\n</div>\n\n' "$title" "$(date +%Y-%m-%d)"
    for page in $(grep -o '[a-z-]*\.md' "$lang/zensical.toml" | grep -v '^index.md$'); do
      awk 'NR==1 && /^---$/ {fm=1; next} fm && /^---$/ {fm=0; next} !fm' "$lang/docs/$page" \
        | sed -E 's/\[([^]]*)\]\([a-z-]+\.md(#[a-z0-9-]+)?\)/\1/g'
      printf '\n\n'
    done; } > "$TMP/$lang/docs/print.md"
    (cd "$TMP/$lang" && "$ZENSICAL" build --clean >/dev/null)
    "$CHROME" --headless --disable-gpu --no-pdf-header-footer \
      --print-to-pdf="$pdf" "file://$TMP/$lang/site/print/index.html" 2>/dev/null
  else
    echo "Chrome not found; keeping the existing $lang PDF" >&2
  fi
  (cd "$lang" && "$ZENSICAL" build --clean)
  cp -R "$lang/site" "site/$lang"
done
printf '<!doctype html><meta http-equiv="refresh" content="0; url=en/"><link rel="canonical" href="en/">\n' > site/index.html
