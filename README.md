# Diffglass

A fast viewer for code changes. It opens git changes, patches and GitHub pull requests.
On a Mac it is a native window. Everywhere else it runs in your browser.

[Website](https://codeatspeed.github.io/diffglass/) · [Try it in your browser](https://codeatspeed.github.io/diffglass/playground/)

![Opening a comparison from GitHub, scrolling through it and jumping to a file](docs/review.gif)

> [!WARNING]
> **Do not rely on Diffglass for critical work.** It is written in [Blood](https://github.com/anomalyco/blood), a new language.
> Blood's authors call it early pre-alpha and say not to use it in production. Expect bugs.

## Install

You need [Node.js](https://nodejs.org) 20 or newer, and `git`. You do not need Blood.

```sh
npm install -g diffglass
```

Then run it in any git repository:

```sh
diffglass
```

To try it without installing, open the [playground](https://codeatspeed.github.io/diffglass/playground/).

| Your computer | What opens |
|---|---|
| Mac with Apple silicon, macOS 15 or newer | a native window |
| Any other | a page in your browser |

Add `--web` to use the browser on a Mac too. Your code stays on your computer.

## What it does

**Compares code, not lines.** Reformatted code stays pale, so the real change stands out.

![The same change compared line by line and then as code](docs/syntax.gif)

**Follows moved code**, even to another file.

![Jumping from the old place of a function to its new one](docs/moved.gif)

**Opens huge diffs.** You can read while the rest loads. This one is 404 MB.

![Scrolling through a 404 MB diff while it loads](docs/large.gif)

**Takes notes.** Copy them as a prompt for your coding agent, or send them to GitHub as a review.

![Writing a note on a line and copying all notes](docs/notes.gif)

**Previews images, Markdown and tables.**

![Swiping between the old and the new version of an image](docs/preview.gif)

## Use it

| Command | Shows |
|---|---|
| `diffglass` | changes since the last commit |
| `diffglass --staged` | staged changes |
| `diffglass HEAD~1` | one commit |
| `diffglass main...HEAD` | a range |
| `diffglass old.txt new.txt` | two files |
| `diffglass change.patch` | a patch |
| `diffglass https://github.com/OWNER/REPO/pull/N` | a pull request |
| <code>git diff &#124; diffglass</code> | any diff from a pipe |

The keys you need most:

| Key | |
|---|---|
| `J` `K` | next and previous file |
| `N` `P` | next and previous change |
| `Cmd+K` | go to a file |
| `/` | search |
| `V` | mark a file as viewed |
| `M` | write a note |
| `?` | show all keys |

The [guide](docs/guide.md) explains the rest: all keys, reviews on GitHub, private repositories and settings.

## Speed

Median times on an Apple M2. The inputs are real and public. [Run the benchmarks yourself](bench).

**Opening a patch**, from the command to the first screen of changes:

| | 1,127 lines | 619,179 lines | 1,466,983 lines | Memory for the last |
|---|---|---|---|---|
| **Diffglass** | **217 ms** | **199 ms** | **197 ms** | **251 MB** |
| hunk | 310 ms | 2,954 ms | 6,915 ms | 3,602 MB |
| delta, which prints all of it | 65 ms | 12,447 ms | 31,358 ms | 60 MB |

Diffglass shows the first screen while it reads the rest. All of the largest patch is loaded after about a second, and then it
uses 267 MB.

**Comparing two versions of a file.** The last four print text and open no viewer, so they are faster on small files:

| | 11,698 lines | 52,220 lines |
|---|---|---|
| **Diffglass** | **188 ms** | **229 ms** |
| hunk, with a patch from git | 298 ms | 552 ms |
| hunk, comparing them itself | 444 ms | 31,362 ms |
| Visual Studio Code | 1,994 ms | 4,266 ms |
| delta | 101 ms | 2,548 ms |
| difftastic | 2,109 ms | 312 ms¹ |
| bdiff | 4 ms | 8 ms |
| git diff | 17 ms | 61 ms |

¹ difftastic compares files this large by lines. It compares smaller ones by syntax, which takes longer.

**In the browser, on your own computer**, from the command to the first changes:

| | 1,127 lines | 619,179 lines | 1,466,983 lines | Longest frame while scrolling the last |
|---|---|---|---|---|
| **Diffglass `--web`** | **161 ms** | **163 ms** | **166 ms** | **17 ms** |
| difit | 245 ms | 1,977 ms | 3,974 ms | 317 ms |

**A public pull request**, from opening the link to the first changes. Median and range of five loads:

| | [vite #15000](https://github.com/vitejs/vite/pull/15000)<br>+61 −3 | [vite #3588](https://github.com/vitejs/vite/pull/3588)<br>+2,993 −2,114 | [deno #12369](https://github.com/denoland/deno/pull/12369)<br>+2,972 −5,118 |
|---|---|---|---|
| **Diffglass** | **309 ms (290–960)** | **305 ms (300–1,180)** | **308 ms (299–922)** |
| GitHub | 980 ms (372–1,678) | 869 ms (350–2,245) | 976 ms (419–2,845) |
| DiffsHub | 1,394 ms (1,243–2,624) | 2,147 ms (1,608–2,511) | 2,036 ms (1,513–2,250) |

This is the installed Diffglass, whose page comes from your own computer. The first visit to our website is slower: [1.6 to 2.4 s](bench/results/hosted.md).
All three scroll about equally smoothly.

**Size after `npm install`:**

| | On disk | Packages |
|---|---|---|
| **Diffglass** | **6 MB** | **1** |
| hunk | 231 MB | 35 |
| difit | 237 MB | 324 |

## Build it yourself

You only need this to change Diffglass.

**1. Install a C compiler.** On a Mac, run `xcode-select --install`. On Linux, install `clang`. It must be based on LLVM 19 or newer.

**2. Install Blood 0.0.23:**

```sh
curl -fsSLO https://raw.githubusercontent.com/anomalyco/blood/v0.0.23/tools/install/install.sh
sh install.sh --version 0.0.23
export PATH="$HOME/.blood/bin:$PATH"
```

Use the version pinned in `workspace.blood` so the compiler matches the locked packages.

**3. Build the native window** (Mac with Apple silicon):

```sh
git clone https://github.com/codeatspeed/diffglass
cd diffglass
blood pkg fetch
blood build diffglass.main --release -o diffglass
./diffglass
```

**4. Build the browser version** (Mac or Linux). It needs `wasm-ld` 19 or newer (`brew install lld` on Mac, or install `lld` on Linux). On LLVM 19, if linking asks for `__truncsfhf2`, download `libclang_rt` from a [wasi-sdk release](https://github.com/WebAssembly/wasi-sdk/releases) and set `DIFFGLASS_WASM_RT` to `libclang_rt.builtins.a`:

```sh
web/build.sh
python3 -m http.server 8000 --bind 127.0.0.1 -d dist    # then open http://localhost:8000
```

`npm/build.sh` builds both for the npm package.

### Tests

```sh
blood pkg fetch
blood check
blood test src/core --release      # goes through every small diff, which is slow without --release
blood test src/state_tests.blood   # on Linux, add --engine vm (REPRO.md, 1)
blood test src/view_tests.blood    # on Linux, add --engine vm
node --test web/test.mjs   # after web/build.sh
node --test npm/test.mjs
```

## License

[MIT](LICENSE)

The file icons are from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme),
under the [same license](web/icons-license.txt).
