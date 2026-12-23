#!/bin/sh
# What `npm install` puts on the disk for each tool that is an npm package, with all it depends on.
set -eu
cd "$(dirname "$0")"
dir=$(mktemp -d)
npm pack --silent --pack-destination "$dir" ../npm > "$dir/name"
{
  echo '| | On disk | Packages |'
  echo '|---|---|---|'
  for tool in "Diffglass=$dir/$(cat "$dir/name")" "hunk=hunkdiff@0.26.0" "difit=difit@5.0.12"; do
    into="$dir/${tool%%=*}"
    mkdir "$into"
    npm install --prefix "$into" --no-audit --no-fund --loglevel=error --ignore-scripts "${tool#*=}" > /dev/null 2>&1
    kb=$(du -sk "$into/node_modules" | cut -f1)
    # The lock file names each package that was installed, and the folder itself.
    count=$(node -p "Object.keys(require('$into/node_modules/.package-lock.json').packages).length")
    echo "| ${tool%%=*} | $((kb / 1024)) MB | $count |"
  done
} > results/size.md
cat results/size.md
