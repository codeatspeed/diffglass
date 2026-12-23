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
| **Diffglass** | **278 ms** | **332 ms** | **457 ms** | **314 MB** |
| hunk | 326 ms | 2,980 ms | 6,742 ms | 4,013 MB |
| delta, which prints all of it | 62 ms | 12,669 ms | 32,547 ms | 58 MB |

**Comparing two versions of a file.** The last four print text and open no viewer, so they are faster on small files:

| | 11,698 lines | 52,220 lines |
|---|---|---|
| **Diffglass** | **283 ms** | **335 ms** |
| hunk, with a patch from git | 305 ms | 553 ms |
| hunk, comparing them itself | 430 ms | 31,403 ms |
| Visual Studio Code | 1,995 ms | 4,224 ms |
| delta | 103 ms | 2,541 ms |
| difftastic | 2,247 ms | 309 ms¹ |
| bdiff | 4 ms | 8 ms |
| git diff | 17 ms | 61 ms |

¹ difftastic compares files this large by lines. It compares smaller ones by syntax, which takes longer.

**In the browser, on your own computer**, from the command to the first changes:

| | 1,127 lines | 619,179 lines | 1,466,983 lines | Longest frame while scrolling the last |
|---|---|---|---|---|
| **Diffglass --web** | **157 ms** | **177 ms** | **191 ms** | **17 ms** |
| difit | 242 ms | 1,948 ms | 3,992 ms | 317 ms |

**A public pull request**, from opening the link to the first changes. Median and range of five loads:

| | [vite #15000](https://github.com/vitejs/vite/pull/15000)<br>+61 −3 | [vite #3588](https://github.com/vitejs/vite/pull/3588)<br>+2,993 −2,114 | [deno #12369](https://github.com/denoland/deno/pull/12369)<br>+2,972 −5,118 |
|---|---|---|---|
| **Diffglass** | **573 ms (558–1,260)** | **569 ms (563–1,129)** | **577 ms (575–999)** |
| GitHub | 825 ms (526–1,628) | 900 ms (491–1,601) | 904 ms (539–3,126) |
| DiffsHub | 1,590 ms (1,289–2,013) | 2,326 ms (1,867–2,544) | 2,003 ms (1,424–2,602) |

Diffglass's page came from the same computer for this test, with a simulated network delay.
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

**2. Install Blood:**

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh
sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
```

The project needs Blood 0.0.19. Blood downloads that version by itself.

**3. Build the native window** (Mac with Apple silicon):

```sh
git clone https://github.com/codeatspeed/diffglass
cd diffglass
blood build diffglass.main --release -o diffglass
./diffglass
```

**4. Build the browser version** (Mac or Linux). It needs two more things:

- `wasm-ld` 19 or newer. Run `brew install lld`, or install `lld` on Linux.
- A file named `libclang_rt.builtins.a` for `wasm32-unknown-wasi`. If your `clang` has none, download the `libclang_rt` archive of a
  [wasi-sdk release](https://github.com/WebAssembly/wasi-sdk/releases) and set `DIFFGLASS_WASM_RT` to the path of the file.

```sh
web/build.sh
python3 -m http.server 8000 --bind 127.0.0.1 -d dist    # then open http://localhost:8000
```

`npm/build.sh` builds both for the npm package.

### Tests

```sh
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
