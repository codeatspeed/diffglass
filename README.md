# bdiff

A GPU unified-diff reviewer written in [Blood](https://github.com/anomalyco/blood). One codebase
builds a native macOS window and a zero-import WebAssembly page. Needs Blood 0.0.19.

## macOS

```sh
blood build bdiff.main --release -o bdiff
git diff | ./bdiff
```

`./bdiff change.patch` opens a file instead. Building needs a `clang` based on LLVM 19 or newer.
The native window is untested so far.

## Browser

```sh
web/build.sh
python3 -m http.server 8000 --bind 127.0.0.1 -d dist
```

Open `http://localhost:8000` and drop a `.patch` file on the page. Building needs `clang` and
`wasm-ld` 19 or newer, and compiler-rt's wasm32 builtins (see [REPRO.md](REPRO.md), 2).

## Tests

```sh
blood check
blood test src/core
blood test src/state_tests.blood --engine vm
blood test src/view_tests.blood --engine vm
node --test web/test.mjs   # after web/build.sh
```
