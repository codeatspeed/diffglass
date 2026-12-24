#!/bin/sh
# Links wasm32 with compiler-rt when available, which `pkg/ui`'s half floats need on LLVM 19 (REPRO.md, 2).
# LTO asks for them only after archives are resolved, so `-u` pulls them in up front.
set -eu
ld=$(command -v wasm-ld || command -v wasm-ld-20 || command -v wasm-ld-19)
clang=$(command -v clang)
rt=${DIFFGLASS_WASM_RT:-$("$clang" -print-resource-dir)/lib/wasi/libclang_rt.builtins-wasm32.a}
if [ -f "$rt" ]; then
  exec "$ld" "$@" -u __extendhfsf2 -u __truncsfhf2 -u __truncdfhf2 "$rt"
fi
exec "$ld" "$@"
