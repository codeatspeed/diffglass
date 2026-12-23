#!/bin/sh
# Every benchmark, one after another, into bench/results. Close other programs and leave the computer alone:
# windows open and close by themselves. Takes about a quarter of an hour.
set -eu
cd "$(dirname "$0")/.."
bench/setup.sh
python3 bench/files.py
node bench/local.mjs
node bench/web.mjs
bench/size.sh
