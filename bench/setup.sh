#!/bin/sh
# Everything the benchmarks need that has a fixed version, into bench/.data. Safe to run again.
# Needs curl, xz, shasum, git, Node.js and Blood. It installs nothing outside this folder.
set -eu
cd "$(dirname "$0")"
mkdir -p .data
cd .data

get() { # NAME SHA256 ADDRESS
  [ -f "$1" ] || curl -fsSL -o "$1" "$3"
  echo "$2  $1" | shasum -a 256 -c - || { echo "$1 is not the file these results were made with" >&2; exit 1; }
}
KERNEL=https://cdn.kernel.org/pub/linux/kernel/v6.x
get linux-6.1.1.xz 8946cdb814a7876a37378129942531594ce5d656909a29585b10a35f2979b562 $KERNEL/patch-6.1.1.xz
get linux-6.1.50.xz 4004dd4d25e950f5e68fd58120a19d85c97e0196463d03a432d0f3bc1394c32b $KERNEL/patch-6.1.50.xz
get linux-6.1.xz 7f3f6b9a6a7c27a37dc0f7e3d9ed140e61687d604b54ab2915611a9d8ccfdf44 $KERNEL/patch-6.1.xz
for v in 6.1.1 6.1.50 6.1; do
  [ -f linux-$v.patch ] || xz -dc linux-$v.xz > linux-$v.patch
done
DENO=https://raw.githubusercontent.com/denoland/deno
TS=https://raw.githubusercontent.com/microsoft/TypeScript
get flags-old.rs 8fa28580ce701608d5fe8e99eff9e68d57e3f96d58f2dccc7b1f5e17185ff5f3 $DENO/v2.0.0/cli/args/flags.rs
get flags-new.rs b3019863fafcb6c1e009e1b406cde6669490a7bb778f80ac5d544483dde1073b $DENO/v2.1.0/cli/args/flags.rs
get checker-old.ts 4677ef5a09d7ba76e7718f2da3546b72f8182ae08e39b26b9fc96b9ba227cbcc $TS/v5.0.4/src/compiler/checker.ts
get checker-new.ts fdeda65b6c3d63289c79d76c9844c4d6223b9c0b9f0e02cbd89ad8a391e0eda9 $TS/v5.5.4/src/compiler/checker.ts

# hunk and difit, at the versions in tools/package-lock.json.
mkdir -p tools
cp ../tools/package.json ../tools/package-lock.json tools/
npm ci --prefix tools --no-audit --no-fund --loglevel=error

# bdiff, the diff tool in Blood's own repository.
BLOOD=f3fc22cb0beab5bef698feaf274a7d472deb61af
if [ ! -x bdiff ] || [ "$(cat bdiff.rev 2>/dev/null)" != "$BLOOD" ]; then
  if [ ! -d blood ]; then
    git init -q blood
    git -C blood remote add origin https://github.com/anomalyco/blood.git
    git -C blood sparse-checkout set --no-cone /apps/bdiff/ /pkg/diff/
  fi
  git -C blood fetch -q --depth 1 --filter=blob:none origin $BLOOD
  git -C blood checkout -q FETCH_HEAD
  cp ../tools/bdiff-workspace.blood blood/workspace.blood
  (cd blood && blood build bdiff.main --release -o ../bdiff)
  echo "$BLOOD" > bdiff.rev
fi

for t in delta difft code; do
  command -v $t > /dev/null || echo "$t is not installed and will be left out"
done
[ -x ../../npm/bin/diffglass ] || echo "Diffglass is not built: run npm/build.sh"
echo ready
