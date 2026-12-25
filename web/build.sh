#!/bin/sh
# Builds the browser app into dist/: static files, servable by anything.
set -eu
cd "$(dirname "$0")/.."

# Use Blood's resolved path, including custom package caches.
pkg_dir() {
  dir=$(blood pkg info "$1" | sed -n 's/^  cached: //p')
  if [ -d "$dir" ]; then
    printf '%s\n' "$dir"
    return
  fi
  echo "cannot find package $1; run: blood pkg fetch" >&2
  return 1
}

# Fetch only missing assets. A populated package cache can be read-only.
if ! ui=$(pkg_dir ui 2>/dev/null) || ! host=$(pkg_dir ui.web 2>/dev/null); then
  blood pkg fetch
  ui=$(pkg_dir ui)
  host=$(pkg_dir ui.web)
fi
mkdir -p dist/js
BLOOD_WASM_LD="$PWD/web/wasm-ld.sh" blood build diffglass.web \
  --target wasm32-unknown-unknown --emit cdylib --release -o dist/surface.wasm
for f in abi editor host render trap window; do install -m 644 "$host/js/$f.js" dist/js/; done
install -m 644 "$ui/linux/shaders.wgsl.inc" dist/js/ui.wgsl
install -m 644 web/index.html web/boot.js web/lines.js web/pr.js web/pictures.js web/icons.js web/store.js web/token.js web/icons-license.txt dist/
echo "surface.wasm: $(wc -c < dist/surface.wasm) bytes, $(gzip -9 -n -c dist/surface.wasm | wc -c) gzipped"
