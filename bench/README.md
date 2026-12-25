# Benchmarks

How the numbers in the [README](../README.md#speed) were made, and how to make them yourself. The full tables are in
[`results/`](results), with every single measurement in the `.json` files next to them.

## Run them

You need macOS on Apple silicon for all of it, since the native window is measured too, and what
[Build it yourself](../README.md#build-it-yourself) lists, the page included. Then:

```sh
brew install git-delta difftastic   # compared with when they are there
npm/build.sh                        # Diffglass, as npm installs it
bench/all.sh
```

Google Chrome has to be installed, or `CHROME` set to a Chromium. Visual Studio Code is measured when `code` is on the path.
`bench/setup.sh`, which `all.sh` starts with, downloads the inputs and the other tools into `bench/.data` and installs nothing
outside it. Delete that folder when you are done.

Close other programs and leave the computer alone while it runs: windows open and close by themselves. One part at a time:

| | |
|---|---|
| `python3 bench/files.py` | patches and pairs of files: Diffglass, hunk, delta, difftastic, bdiff, git |
| `node bench/local.mjs` | tools that show a page of their own: `diffglass --web`, difit, Visual Studio Code |
| `node bench/web.mjs` | public pull requests: Diffglass, GitHub, DiffsHub. Works on any system |
| `bench/size.sh` | what `npm install` puts on the disk |

The first two take `ONLY=hunk` for one tool and `CASE=6.1.1` for one input. All but the last take a number of rounds. The two
that use Chrome save pictures of what they measured with `SHOTS=folder`: the frame that counted as "first changes", and the page after
it was scrolled. Look at them before you trust a number.

## Environment for the published results

- **Machine:** Apple M2, 16 GB RAM, 60 Hz display, macOS 27.0.1
- **Diffglass:** 0.1.0, compiled with Blood 0.0.20 (`#9858feae`)
- **Runtime & browser:** Node.js v24.24.0, Google Chrome 159.0.8154.113

New runs use Blood 0.0.23 for Diffglass and the matching bdiff revision (`f3fc22c`).

## What is compared

The inputs are real, public and never change. `setup.sh` checks each against a SHA-256.

| Input | |
|---|---|
| `patch-6.1.1` from kernel.org | 1,127 lines, 27 files |
| `patch-6.1.50` | 619,179 lines, 6,659 files |
| `patch-6.1` | 1,466,983 lines, 13,168 files |
| `cli/args/flags.rs` of Deno, v2.0.0 and v2.1.0 | 11,698 lines |
| `src/compiler/checker.ts` of TypeScript, v5.0.4 and v5.5.4 | 52,220 lines |

| Tool | Version | What it is |
|---|---|---|
| [hunk](https://www.npmjs.com/package/hunkdiff) | 0.26.0, from the lock file | a viewer in the terminal |
| [difit](https://www.npmjs.com/package/difit) | 5.0.12, from the lock file | a viewer in the browser |
| [delta](https://github.com/dandavison/delta) | 0.19.2 | prints a diff in color |
| [difftastic](https://github.com/Wilfred/difftastic) | 0.72.0 | compares syntax trees and prints the result |
| [bdiff](https://github.com/anomalyco/blood/tree/dev/apps/bdiff) | commit `9656bf0` | a plain diff tool, in the same language as Diffglass |
| Visual Studio Code | 1.151.1 | an editor with a diff view |
| GitHub, [DiffsHub](https://diffshub.com) | as they were on 24 December 2026 | websites |

delta, difftastic and Visual Studio Code are the versions you have installed.

## How it is measured

- **Diffglass is what people install**, started through the same Node.js script as the `diffglass` command, whose own start counts.
  It is not a special build: with `DIFFGLASS_TIMING=1` the program says when its window has drawn the diff.
- **Viewers and printers are different things.** A viewer's time ends when its first screen of changes is there. A printer writes
  the whole diff and ends, so its time is for all of it. For a small diff a printer is done before any window can open.
- **In a terminal**, the first screen is there when the text of the first change was written to it. The time the
  terminal itself takes to draw is not included, which favors hunk a little.
- **In a browser**, it is read from the screen: the first frame with 2% of its pixels tinted like added or removed lines. Chrome is
  already open, and its cache is emptied before each page.
- **hunk is there twice for pairs of files**: comparing them itself, and with a patch that `git diff` makes first, which is included
  in the time. Diffglass always lets git compare them.
- **Rounds rotate**: each runs every tool once, starting with another one, so that a slow moment does not hit one tool only.
  For the local tools a first round warms up and is not counted. The tables show the median, the fastest and the slowest.
- **Late frames** are those over 25 ms while a wheel turns for two seconds, 120 pixels every 8 ms. This is with a 60 Hz display.
- **Memory** is the resident memory of the program and all it started, 0.7 seconds after its first screen; for printers the most they held.
- **Diffglass shows the first changes while it reads the rest.** The largest patch is loaded after about a second. Its memory is
  then 267 MB, a little more than the table says.

## What it does not say

- The pull requests were opened with Diffglass on the same computer, as when you install it. We still added 40 ms of delay and
  50 Mbit/s to each file of the page. The diff came from GitHub. The first visit to the website is slower than GitHub's own page:
  see [`hosted.md`](results/hosted.md), from `node bench/web.mjs 5 https://codeatspeed.github.io/diffglass/playground/app/`.
- The websites do more than show a diff, and are measured signed out. Their times depend on your network, on where you are and on
  the hour: an earlier run saw GitHub take twice as long. The first sample of each site in `web.json` is
  the only one with new connections; the later ones reuse them.
- difftastic does more work than anyone else here: it parses both files. Diffglass compares tokens, which is less exact.
  For files over 1 MB, such as `checker.ts`, difftastic compares lines instead unless told otherwise.
- Visual Studio Code is an editor with a lot more to start. It is here because many people read their diffs in it.
- All of it comes from one computer. If yours says something else, please open an issue with your `results/`.
