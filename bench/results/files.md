**Linux 6.1.1: a patch of 1,127 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 217 ms | 210 ms | 229 ms | 99 MB |
| hunk | 310 ms | 270 ms | 325 ms | 332 MB |
| delta (prints all) | 65 ms | 63 ms | 68 ms | 21 MB |

**Linux 6.1.50: a patch of 619,179 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 199 ms | 179 ms | 240 ms | 163 MB |
| hunk | 2,954 ms | 2,909 ms | 3,081 ms | 2,409 MB |
| delta (prints all) | 12,447 ms | 12,422 ms | 12,569 ms | 27 MB |

**Linux 6.1: a patch of 1,466,983 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 197 ms | 169 ms | 309 ms | 251 MB |
| hunk | 6,915 ms | 6,788 ms | 6,993 ms | 3,602 MB |
| delta (prints all) | 31,358 ms | 31,230 ms | 31,806 ms | 60 MB |

**flags.rs: two versions of a file of 11,698 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 188 ms | 185 ms | 196 ms | 99 MB |
| hunk, comparing them itself | 444 ms | 402 ms | 455 ms | 269 MB |
| hunk, with the patch from git | 298 ms | 293 ms | 325 ms | 297 MB |
| delta (prints all) | 101 ms | 96 ms | 105 ms | 22 MB |
| difftastic (prints all) | 2,109 ms | 2,101 ms | 2,153 ms | 466 MB |
| bdiff (prints all) | 4 ms | 3 ms | 4 ms | 4 MB |
| git diff (prints all) | 17 ms | 16 ms | 18 ms | 7 MB |

**checker.ts: two versions of a file of 52,220 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 229 ms | 222 ms | 238 ms | 104 MB |
| hunk, comparing them itself | 31,362 ms | 31,252 ms | 31,774 ms | 573 MB |
| hunk, with the patch from git | 552 ms | 507 ms | 560 ms | 430 MB |
| delta (prints all) | 2,548 ms | 2,542 ms | 2,623 ms | 27 MB |
| difftastic (prints all) | 312 ms | 309 ms | 319 ms | 206 MB |
| bdiff (prints all) | 8 ms | 8 ms | 8 ms | 13 MB |
| git diff (prints all) | 61 ms | 60 ms | 62 ms | 22 MB |
