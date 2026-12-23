# Diffglass

A fast diff reviewer for git changes, patches and GitHub pull requests: a native window on macOS, and a page in any
browser. Written in [Blood](https://github.com/anomalyco/blood), drawn on the GPU.

![Opening a comparison from GitHub, scrolling through it and jumping to a file](docs/review.gif)

## Install

```sh
npx diffglass
```

Run it in a git repository and it shows what you have not committed. You do not need Blood for this. `npm install -g diffglass` keeps it as `diffglass`.

| You have | You get | You need |
|---|---|---|
| a Mac with Apple silicon, macOS 15 or newer | the native window | [Node.js](https://nodejs.org) 20 or newer, `git` |
| anything else, or `--web` | the page, in your browser | the same |

[`gh`](https://cli.github.com), signed in, opens private pull requests in the native window and sends your reviews. To build it
yourself, see [Building from source](#building-from-source).

## What it does

**Compares code, not lines.** A call that was spread over five lines is still the same call, and only what is new in it is marked.

![The same change compared line by line and then as code](docs/syntax.gif)

**Follows code that moved**, within a file or to another one.

![Jumping from the old place of a function to its new one](docs/moved.gif)

**Shows a diff while it arrives.** This one is 404 MB: most of Linux v6.0 to v7.0.

![Scrolling through a 404 MB diff while it loads](docs/large.gif)

**Takes notes for your coding agent.** Copy them all as one prompt, or send them to GitHub as a review.

![Writing a note on a line and copying all notes](docs/notes.gif)

**Previews images, Markdown and tables** instead of their source.

![Swiping between the old and the new version of an image](docs/preview.gif)

## Speed

Medians on an Apple M2 with a 60 Hz display. The inputs are real and public: patches from kernel.org, files from Deno and TypeScript.
**[Run them yourself](bench)**: three commands fetch the same inputs and tools, checked by hash and version. That page also says how it is measured
and what it does not show, and has [every single sample](bench/results).

**Opening a patch**, from the command to the first screen of changes:

| | 1,127 lines | 619,179 lines | 1,466,983 lines | Memory for the last |
|---|---|---|---|---|
| **Diffglass** | **278 ms** | **332 ms** | **457 ms** | **314 MB** |
| hunk | 326 ms | 2,980 ms | 6,742 ms | 4,013 MB |
| delta, which prints all of it | 62 ms | 12,669 ms | 32,548 ms | 58 MB |

**Comparing two versions of a file.** The lower ones print everything and end, so a small diff is done before any window can open:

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

¹ It compares files of this size by lines. Below that it compares syntax trees, which is more work than anyone else here does.

**As a page on your own computer**, from the command to the first changes in Chrome, and the longest frame while scrolling fast:

| | 1,127 lines | 619,179 lines | 1,466,983 lines | Longest frame for the last |
|---|---|---|---|---|
| **Diffglass --web** | **157 ms** | **177 ms** | **191 ms** | **17 ms** |
| difit | 242 ms | 1,948 ms | 3,992 ms | 317 ms |

**A public pull request**, from opening its address to the first changes, as the median and range of five loads:

| | [vite #15000](https://github.com/vitejs/vite/pull/15000)<br>+61 −3 | [vite #3588](https://github.com/vitejs/vite/pull/3588)<br>+2,993 −2,114 | [deno #12369](https://github.com/denoland/deno/pull/12369)<br>+2,972 −5,118 |
|---|---|---|---|
| **Diffglass** | **573 ms (558–1,260)** | **569 ms (563–1,129)** | **577 ms (575–999)** |
| GitHub | 825 ms (526–1,628) | 900 ms (491–1,601) | 904 ms (539–3,126) |
| DiffsHub | 1,590 ms (1,289–2,013) | 2,326 ms (1,867–2,544) | 2,003 ms (1,424–2,602) |

Diffglass has no public address yet, so here its page came from the same computer with 40 ms of delay and 50 Mbit/s added. The diff
itself came from GitHub every time. All three scroll about equally smoothly at this size.

**Installed with npm:**

| | On disk | Packages |
|---|---|---|
| **Diffglass** | **6 MB** | **1** |
| hunk | 231 MB | 35 |
| difit | 237 MB | 324 |

## Using it

Without arguments it shows the changes since the last commit, new files included. It also takes:

| | |
|---|---|
| `diffglass --staged` | staged changes |
| `diffglass HEAD~1` | one commit |
| `diffglass main...HEAD` | a range |
| `diffglass old.txt new.txt` | two files, or two commits |
| `diffglass change.patch` | a patch |
| `diffglass https://github.com/OWNER/REPO/pull/N` | a pull request, or a `/commit/` or `/compare/` link |
| <code>git diff &#124; diffglass</code> | anything that prints a unified diff |

The first files show while the rest is still arriving, from a link, a pipe or `git`. You can read, search and mark files
in the meantime; the top bar says how much is here, and why if something stops half way.

Links open anything public, and whatever else your [`gh`](https://cli.github.com) can read. GitHub makes no diff of a very
large comparison, such as `torvalds/linux/compare/v6.0...v7.0`. For those the window asks GitHub for the two versions with
`git`, without the history, and makes the diff itself, part by part. It needs disk space for the changed files until you close
it. A file that was both renamed and edited can show as one deleted and one added when the two names are far apart in the list. With
`--watch` the window follows the changes as you or an agent make them.

| Key | |
|---|---|
| `J` `K` | next and previous file |
| `N` `P` | next and previous change |
| `V` | mark the file as viewed, close it and go on to the next |
| `C` `Shift+C` | close or open the file, or all files |
| `E` | show the whole file, or only its changes again |
| `D` | show a Markdown, CSV or TSV file as it reads, or its source again |
| `Cmd+F` or `/` | search the diff; `Enter` and `Shift+Enter` step through it |
| `Cmd+K` | jump to a file by name |
| `F` | filter the file tree by words of the path, or by added, modified and deleted |
| `T` | light or dark, following the system until you switch |
| `S` | one column, or side by side as at the start |
| `W` | wrap long lines, or let them run on |
| `I` | ignore changes that are only white space |
| `X` | compare code, as at the start, or line by line |
| `M` | write a note on the selected lines, or on the change `N` went to |
| `Y` | copy all notes as one prompt for a coding agent |
| `.` `,` | next and previous comment of a pull request |
| `O` | go to the next code that moved, then to where it came from or went to |
| `R` | read the diff again; your place, viewed files and notes stay |
| `Cmd+C` | copy the selection, without the diff markers |
| `?` | list the keys |

Drag over code to select it, or over the line numbers to select whole lines.

The sidebar shows the changed files as a folder tree, in the order of the diff. Click a folder to fold it. The totals are
at the bottom. The buttons at the top right search the diff, switch the layout, close or open all files, and open the settings.

A notched mouse wheel glides from step to step, unless the system asked for reduced motion when it opened. A trackpad
moves the diff directly.

The heading of the file you are in stays at the top. Click a file's heading to close or open it, or its "Viewed" box when you are done with it. Lock files,
minified code and other generated files start closed; a search opens them when it finds something inside.

Changes are looked for in the code, whatever its line breaks: a call that was spread over five lines is still the same call, and
only what is new in it is marked. Lines that were only wrapped or indented differently are paler. Side by side, a changed line stands
next to the line it was. Where indentation has a meaning, as in Python or YAML, a change of it counts. This works on
tokens and not on a full syntax tree, since a diff shows only fragments; edits of more than 256 lines are compared line by line.

Code that moved, within a file or to another one, has a color of its own and says where it came from or went to; click that to go
there. It has to be three lines or more, and may be indented differently. The settings turn this off.

Click "84 unmodified lines" between two changes to open some of them, or `Shift`-click to open them all. They come from
the same places as images do (below), and only when they fit the diff. Search looks through the diff itself, not through opened lines.

Markdown, CSV and TSV files have a "Preview" in their heading: the same changed lines with their headings, lists, emphasis,
links and lined-up tables instead of the marks. Notes and search work there too, and notes quote the source.

Click a note to change or delete it. The prompt names the file and lines of every note and quotes the code.

### Pull requests

The comments on the lines of a pull request stand under those lines, and the file tree counts them. Click "Reply" to
answer one. "Review" at the top sends your notes as comments on their lines, with a summary, as a comment, an approval or a
request for changes. Nothing is sent before you press "Submit review" or "Send". Notes on lines that the diff does not
have become part of the summary.

The native window posts as whoever `gh` is signed in as; the page needs a token that can write pull requests. Comments
on lines that have changed since are only counted, and the general conversation and whether a thread is resolved are not shown.

### What is remembered

Your choices of layout, wrapping, white space and theme are remembered, and so are viewed files and
notes until the file's changes are different ones. Both stay on your computer: in `~/Library/Application Support/Diffglass`
(or the folder in `DIFFGLASS_DATA`), or in the browser's storage for the page.

### Images

Changed PNG, JPEG, GIF, WebP, BMP and SVG images are shown old and new: side by side, with a swipe, or
as an onion skin. They come from the pull request, from the git repository you run `diffglass`
in, or from the patch itself when it was made with `git diff --binary`. The native window draws SVG
without text, style sheets, masks, filters or radial gradients, and says "simplified" when an image has
any; the browser draws those too. Animations show their first frame in the native window.

### In the browser

Drop a `.patch` file on the page, or paste a link to a public pull request, commit or comparison (`?pr=<link>` works too).
The first files show while the rest arrives. Comparisons that GitHub makes no diff of only open in the native window.

For a private repository the page asks for a GitHub token; a fine-grained one that can read contents and pull requests is
enough, or write pull requests if you want to comment. It is sent to `api.github.com` only, and it is gone when you close the tab unless you tick "Remember".

`npx diffglass --web` serves the page and your diff to your own computer only, under an address that is new each time. `R` reads the
changes again.

## Building from source

**1. A C compiler.** On a Mac, the Command Line Tools: `xcode-select --install`. Blood needs a `clang` based on LLVM 19 or
newer. On Linux, install `clang` from your distribution.

**2. Blood**, the language this is written in:

```sh
curl -fsSLO https://github.com/anomalyco/blood/raw/HEAD/tools/install/install.sh
sh install.sh
export PATH="$HOME/.blood/bin:$PATH"
```

The version this project needs (0.0.19) is written in `workspace.blood`, and Blood downloads it when you have another one.

**3. The native window** (macOS on Apple silicon):

```sh
git clone https://github.com/codeatspeed/diffglass
cd diffglass
blood build diffglass.main --release -o diffglass
./diffglass
```

**4. The page** (macOS or Linux) also needs `wasm-ld` 19 or newer (`brew install lld`, or your distribution's `lld`) and
compiler-rt's wasm32 builtins (see [REPRO.md](REPRO.md), 2). If your `clang` ships without the builtins, take
`libclang_rt.builtins.a` for `wasm32-unknown-wasi` from the `libclang_rt` archive of a
[wasi-sdk release](https://github.com/WebAssembly/wasi-sdk/releases) and set `DIFFGLASS_WASM_RT` to its path.

```sh
web/build.sh
python3 -m http.server 8000 --bind 127.0.0.1 -d dist    # then open http://localhost:8000
```

`npm/build.sh` builds both and puts them into the npm package.

### Tests

```sh
blood check
blood test src/core
blood test src/state_tests.blood   # on Linux, add --engine vm (REPRO.md, 1)
blood test src/view_tests.blood    # on Linux, add --engine vm
node --test web/test.mjs   # after web/build.sh
node --test npm/test.mjs
```

## License

[MIT](LICENSE)

The file icons are from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme),
under the [same license](web/icons-license.txt).
