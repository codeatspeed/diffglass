**Linux 6.1.1: a patch of 1,127 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 236 ms | 207 ms | 289 ms | 99 MB |
| hunk | 311 ms | 272 ms | 357 ms | 332 MB |
| delta (prints all) | 60 ms | 54 ms | 67 ms | 19 MB |

**Linux 6.1.50: a patch of 619,179 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 211 ms | 196 ms | 250 ms | 167 MB |
| hunk | 2,961 ms | 2,919 ms | 3,048 ms | 3,357 MB |
| delta (prints all) | 12,457 ms | 12,436 ms | 12,462 ms | 25 MB |

**Linux 6.1: a patch of 1,466,983 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 239 ms | 212 ms | 293 ms | 243 MB |
| hunk | 6,731 ms | 6,641 ms | 7,022 ms | 5,344 MB |
| delta (prints all) | 31,313 ms | 31,273 ms | 31,477 ms | 59 MB |

**flags.rs: two versions of a file of 11,698 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 243 ms | 204 ms | 253 ms | 99 MB |
| hunk, comparing them itself | 443 ms | 403 ms | 479 ms | 268 MB |
| hunk, with the patch from git | 296 ms | 292 ms | 330 ms | 298 MB |
| delta (prints all) | 99 ms | 97 ms | 101 ms | 20 MB |
| difftastic (prints all) | 2,064 ms | 2,052 ms | 2,116 ms | 467 MB |
| bdiff (prints all) | 4 ms | 3 ms | 4 ms | 4 MB |
| git diff (prints all) | 17 ms | 16 ms | 18 ms | 7 MB |

**checker.ts: two versions of a file of 52,220 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 251 ms | 240 ms | 285 ms | 104 MB |
| hunk, comparing them itself | 31,085 ms | 31,036 ms | 31,417 ms | 603 MB |
| hunk, with the patch from git | 561 ms | 504 ms | 596 ms | 430 MB |
| delta (prints all) | 2,547 ms | 2,530 ms | 2,588 ms | 25 MB |
| difftastic (prints all) | 310 ms | 306 ms | 320 ms | 206 MB |
| bdiff (prints all) | 8 ms | 8 ms | 8 ms | 13 MB |
| git diff (prints all) | 61 ms | 60 ms | 63 ms | 22 MB |
