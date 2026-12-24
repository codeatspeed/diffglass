# Toolchain bugs met while building `diffglass`

Seen with Blood 0.0.19.

## 1. No package that depends on `ui` can run native tests on Linux

```blood
// package.blood
Package {
    name: "repro"
    src: "src"
    deps: [Dep { name: "ui", source: .Blood, allow_ffi: true, allow_callbacks: ["blood_ui_live_relayout_cb"] }]
}
// src/repro_tests.blood
namespace repro
test "one plus one" { assert "a".len() == 1 }
```

`blood test` refuses with `GNU-style inline assembly is disabled` in `pkg/ui/linux/shell_linux.c`.
The compiler passes `-fno-gnu-inline-asm -fno-asm-blocks` to the C of every dependency, and
`UI_LINUX_DEP_LIB` in `pkg/ui/linux/ui_linux.h` is `__asm__(".section .deplibs…")` whenever the
Wayland, xkb or xcb headers are installed.

**Workaround:** the parser, highlighter and input reader live in `src/core`, a package without `ui`,
and test natively. State and view tests run with `--engine vm`. The host glue is tested through the
built `.wasm` (`web/test.mjs`).

## 2. A wasm32 `cdylib` that uses `f16` does not link *(fixed in Blood 0.0.20)*

```blood
// package.blood
Package { name: "f16link", version: "0.1.0", entry: "f16link.lib", ffi: Ffi { symbols: ["half"] } }
// lib.blood
namespace f16link.lib
@export("half")
pub fn half(x: f32) -> f32 {
    let h: f16 = x.to_f16()
    h.to_f32()
}
```

`blood build f16link.lib --target wasm32-unknown-unknown --emit cdylib --release -o out.wasm` fails:
`wasm-ld: undefined symbol: __truncsfhf2, __extendhfsf2`. WebAssembly has no half floats, so LLVM
calls compiler-rt, which the link line does not include. `pkg/ui`'s vertex formats use `f16`, so this
stops every `ui.web` app.

**Workaround:** `web/wasm-ld.sh`, set as `BLOOD_WASM_LD` by `web/build.sh`, appends
`libclang_rt.builtins-wasm32.a` and names the symbols with `-u`, because LTO asks for them only after
archives are resolved.
