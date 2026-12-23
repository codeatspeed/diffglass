#!/bin/sh
# blood 0.0.19 links wasm32 without compiler-rt, which `pkg/ui`'s half floats need (REPRO.md, 2).
# LTO asks for them only after archives are resolved, so `-u` pulls them in up front.
set -eu
ld=$(command -v wasm-ld || command -v wasm-ld-20 || command -v wasm-ld-19)
clang=$(command -v clang)
rt=${DIFFGLASS_WASM_RT:-$("$clang" -print-resource-dir)/lib/wasi/libclang_rt.builtins-wasm32.a}
[ -f "$rt" ] || { echo "missing $rt: set DIFFGLASS_WASM_RT to the wasm32 builtins archive (README.md, Browser)" >&2; exit 1; }
exec "$ld" "$@" -u __extendhfsf2 -u __truncsfhf2 -u __truncdfhf2 "$rt"
