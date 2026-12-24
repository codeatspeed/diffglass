#!/bin/sh
# Builds the browser app into dist/: static files, servable by anything.
set -eu
cd "$(dirname "$0")/.."

# The directory a locked Blood dependency was unpacked into.
pkg_dir() {
  hash=$(blood pkg info "$1" | sed -n 's/.*cached: .*pkgs\/\([0-9a-f]*\).*/\1/p')
  for root in .blood/pkgs "${XDG_CACHE_HOME:-$HOME/.cache}/blood/pkgs"; do
    if [ -n "$hash" ] && [ -d "$root/$hash" ]; then echo "$root/$hash"; return; fi
  done
  echo "cannot find package $1; run: blood pkg fetch" >&2
  return 1
}

# On a fresh clone they are not there yet.
pkg_dir ui > /dev/null 2>&1 || blood pkg fetch
ui=$(pkg_dir ui)
host=$(pkg_dir ui.web)
mkdir -p dist/js
BLOOD_WASM_LD="$PWD/web/wasm-ld.sh" blood build diffglass.web \
  --target wasm32-unknown-unknown --emit cdylib --release -o dist/surface.wasm
for f in abi editor host render trap window; do install -m 644 "$host/js/$f.js" dist/js/; done
install -m 644 "$ui/linux/shaders.wgsl.inc" dist/js/ui.wgsl
install -m 644 web/index.html web/boot.js web/lines.js web/pr.js web/pictures.js web/icons.js web/store.js web/token.js web/icons-license.txt dist/
echo "surface.wasm: $(wc -c < dist/surface.wasm) bytes, $(gzip -9 -n -c dist/surface.wasm | wc -c) gzipped"
