#!/bin/sh
# Puts the native app and the page into the npm package: npm/build.sh && npm pack ./npm
set -eu
cd "$(dirname "$0")/.."
web/build.sh
mkdir -p npm/bin npm/web/js
blood build diffglass.main --release -o npm/bin/diffglass
for f in dist/*.*; do install -m 644 "$f" npm/web/; done
for f in dist/js/*; do install -m 644 "$f" npm/web/js/; done
install -m 644 README.md LICENSE npm/
# Nothing that is published may name the computer it was built on.
if grep -rlaE '/Users/|/home/' npm/bin npm/web; then echo "these files name a home folder" >&2; exit 1; fi
