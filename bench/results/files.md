**Linux 6.1.1: a patch of 1,127 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 278 ms | 256 ms | 324 ms | 156 MB |
| hunk | 326 ms | 270 ms | 364 ms | 333 MB |
| delta (prints all) | 62 ms | 52 ms | 67 ms | 19 MB |

**Linux 6.1.50: a patch of 619,179 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 332 ms | 311 ms | 401 ms | 215 MB |
| hunk | 2,980 ms | 2,874 ms | 3,054 ms | 3,170 MB |
| delta (prints all) | 12,669 ms | 12,459 ms | 12,745 ms | 26 MB |

**Linux 6.1: a patch of 1,466,983 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 457 ms | 445 ms | 690 ms | 314 MB |
| hunk | 6,742 ms | 6,650 ms | 7,382 ms | 4,013 MB |
| delta (prints all) | 32,547 ms | 31,640 ms | 33,019 ms | 58 MB |

**flags.rs: two versions of a file of 11,698 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 283 ms | 268 ms | 322 ms | 156 MB |
| hunk, comparing them itself | 430 ms | 397 ms | 515 ms | 269 MB |
| hunk, with the patch from git | 305 ms | 294 ms | 384 ms | 298 MB |
| delta (prints all) | 103 ms | 100 ms | 113 ms | 20 MB |
| difftastic (prints all) | 2,247 ms | 2,093 ms | 2,313 ms | 466 MB |
| bdiff (prints all) | 4 ms | 3 ms | 4 ms | 4 MB |
| git diff (prints all) | 17 ms | 16 ms | 20 ms | 7 MB |

**checker.ts: two versions of a file of 52,220 lines**

| | Median | Fastest | Slowest | Memory |
|---|---|---|---|---|
| Diffglass | 335 ms | 315 ms | 375 ms | 161 MB |
| hunk, comparing them itself | 31,403 ms | 31,400 ms | 32,365 ms | 583 MB |
| hunk, with the patch from git | 553 ms | 507 ms | 572 ms | 430 MB |
| delta (prints all) | 2,541 ms | 2,532 ms | 2,585 ms | 25 MB |
| difftastic (prints all) | 309 ms | 306 ms | 322 ms | 206 MB |
| bdiff (prints all) | 8 ms | 8 ms | 9 ms | 13 MB |
| git diff (prints all) | 61 ms | 60 ms | 66 ms | 22 MB |
