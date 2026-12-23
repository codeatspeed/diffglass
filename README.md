# Diffglass

A GPU unified-diff reviewer written in [Blood](https://github.com/anomalyco/blood). One codebase
builds a native macOS window and a zero-import WebAssembly page. Needs Blood 0.0.19.

## macOS

```sh
blood build diffglass.main --release -o diffglass
./diffglass
```

In a git repository that shows the changes since the last commit, new files included. It also takes:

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

### Building

Building needs a `clang` based on LLVM 19 or newer.
File, pipe and empty input, the keyboard, the palette, scrolling, the scrollbar, the sidebar and
resizing all work in the native window.

## Browser

```sh
web/build.sh
python3 -m http.server 8000 --bind 127.0.0.1 -d dist
```

Open `http://localhost:8000` and drop a `.patch` file on the page, or paste a link to a public pull
request, commit or comparison (`?pr=<link>` works too). The first files show while the rest arrives. Comparisons that
GitHub makes no diff of only open in the native window.

For a private repository the page asks for a GitHub token; a fine-grained one that can read contents and pull requests is
enough, or write pull requests if you want to comment. It is sent to `api.github.com` only, and it is gone when you close the tab unless you tick "Remember".

Building needs `clang` and `wasm-ld` 19 or newer, and compiler-rt's wasm32 builtins (see [REPRO.md](REPRO.md), 2). If your `clang`
ships without the builtins, take `libclang_rt.builtins.a` for `wasm32-unknown-wasi` from the
`libclang_rt` archive of a [wasi-sdk release](https://github.com/WebAssembly/wasi-sdk/releases) and set
`DIFFGLASS_WASM_RT` to its path.

## Tests

```sh
blood check
blood test src/core
blood test src/state_tests.blood   # on Linux, add --engine vm (REPRO.md, 1)
blood test src/view_tests.blood    # on Linux, add --engine vm
node --test web/test.mjs   # after web/build.sh
```

## License

[MIT](LICENSE)

The file icons are from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme),
under the [same license](web/icons-license.txt).
