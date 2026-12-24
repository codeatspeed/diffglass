# Diffglass guide

## Commands

Run `diffglass` in a terminal to open local changes, patches, files or GitHub links:

```sh
diffglass                                      # changes since the last commit
diffglass --staged                             # staged changes
diffglass main...HEAD                          # a commit or range
diffglass old.txt new.txt                      # two files or two commits
diffglass change.patch                         # a patch file
diffglass https://github.com/OWNER/REPO/pull/N # a GitHub pull request
git diff | diffglass                           # any unified diff from a pipe
```

| Option | |
|---|---|
| `--watch` | reload automatically when files change (native Mac window) |
| `--web` | open in your browser even on a Mac |
| `--no-open` | print the local address without opening a browser tab |
| `--version` | print the installed version |
| `--help` | show all command forms |

## All keys

| Key | |
|---|---|
| `J` `K` | next and previous file |
| `N` `P` | next and previous change |
| `V` | mark the file as viewed and go to the next |
| `C` `Shift+C` | close or open the file, or all files |
| `E` | show the whole file, or only its changes |
| `D` | preview a Markdown, CSV or TSV file, or show its source |
| `Cmd+F` or `/` | search; `Enter` and `Shift+Enter` go through the results |
| `Cmd+K` | go to a file by name |
| `F` | filter the files by name, or by added, modified and deleted |
| `T` | switch between light and dark |
| `S` | switch between side by side and one column |
| `W` | wrap long lines or not |
| `I` | ignore white space changes |
| `X` | switch between comparing code and comparing lines |
| `M` | write a note on the selected lines, or on the current change |
| `Y` | copy all notes as a prompt for a coding agent |
| `.` `,` | next and previous comment of a pull request |
| `O` | go to the next moved code, then to its other place |
| `R` | read the diff again; your notes stay |
| `Cmd+C` | copy the selected code |
| `?` | show all keys |

On Windows and Linux, use `Ctrl` instead of `Cmd`.

## Reading a diff

- Drag over code to select it. Drag over line numbers to select whole lines.
- Click a file's heading to close or open it. Tick "Viewed" when you are done with it.
- Click a folder in the sidebar to fold it.
- Click "84 unmodified lines" to show some of them. Hold `Shift` and click to show all.
- Lock files, minified code and other generated files start closed. Search opens them when it finds something inside.
- Search looks through the diff. It does not search the unmodified lines you opened.

## Comparing code

Diffglass looks for changes in the code, not in its line breaks. If a call is split over five lines, it is still the same call.

- A pale line has nothing new in it. The other side has the same code, maybe on another line.
- A bright line with marks changed only where the marks are.
- A bright line without marks is new or gone as a whole.

In Python and YAML, indentation counts as a change.

It compares words and symbols, not full syntax trees. Edits of more than 256 lines are compared line by line. Press `X` to compare
line by line everywhere.

## Moved code

Moved code has its own color. A label says where it came from or went to. Click the label to go there. Diffglass
finds moves of three lines or more. You can turn this off in the settings.

Press `O` to go to moved code, again to see its other place, and again for the next move. If the same code was removed or added in
many places, the longest blocks are matched first. Each block has one other place. Further copies show as new code. Code that
was only indented where it was did not move.

## Notes

Press `M` to write a note. Click a note to change or delete it. Press `Y` to copy all notes as one prompt. The prompt contains the
file, the lines and the code of every note:

```text
Review notes:

src/loader.blood:45-48
> if from is .Nowhere {
>     let here = work_tree()
Avoid spawning git on the main thread when opening a patch.
```

## Pull requests

- Comments show under their lines. The file list shows how many there are.
- Click "Reply" to answer a comment.
- Click "Review" to send your notes to GitHub. You can comment, approve or request changes.
- Nothing is sent until you press "Submit review" or "Send".
- Notes on lines outside the diff become part of the summary.
- Outdated comments are only counted. The general conversation is not shown.

## Private repositories

**Native window:** install [`gh`](https://cli.github.com) and sign in. Diffglass uses it to read pull requests and to send reviews.

**Browser:** the page asks for a GitHub token. It needs to read contents and pull requests, and to write pull requests if you want
to comment. The token is only sent to `api.github.com`. It is gone when you close the tab, unless you tick "Remember".

## Very large comparisons

GitHub does not make a diff for very large comparisons, such as `torvalds/linux/compare/v6.0...v7.0`. The native window downloads
the changed files with `git` and makes the diff itself. This needs free disk space until you close the window. If a file was both renamed and
edited, it can show as one deleted and one added file. The browser cannot open these comparisons.

## Watching for changes

Run `diffglass --watch`. The window updates when files change. This helps when an agent is writing code. It needs the native window.

## Images

PNG, JPEG, GIF, WebP, BMP and SVG images show side by side, with a swipe, or on top of each other. They come from the pull request, from
your git repository, or from a patch made with `git diff --binary`. The native window shows some SVG files in a simplified form and
says so. It shows only the first frame of an animation.

## What is saved

Diffglass saves your settings, notes and viewed files on your computer. The native window uses `~/Library/Application Support/Diffglass`,
or the folder in `DIFFGLASS_DATA`. The browser uses its own storage for the page. A file is no longer "viewed" when its changes are
different.

## How it is built

Diffglass is written in [Blood](https://github.com/anomalyco/blood). One codebase compiles to both the native macOS Metal window and the 691 KB (gzipped) WebAssembly build that runs in your browser. Large patches stream in chunks so the first screen draws in about a fifth of a second while the rest loads in the background.
