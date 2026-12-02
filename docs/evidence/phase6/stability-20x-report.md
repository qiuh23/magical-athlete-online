# Phase 6 — 20x Continuous Quality & Map Switch Stability Report

- **Recorded**: 2026-12-02T08:05:13.256Z
- **Single WebGL Context**: `canvasCount = 1` across all 20 switches (`data-dice-renderer = shared-board-context`)
- **Scene Failures / Console Errors**: `sceneFailed = false`, `consoleErrors = 0`, `pageErrors = 0`
- **Return-to-Baseline Resource Stability**:
  - Geometries: baseline `189` -> after 20 switches `336` (peak `336`)
  - Textures: baseline `29` -> after 20 switches `32` (peak `37`)

| Step | Action | Track | Low Quality | Canvas | Geometries | Textures | Programs | Draw Calls | Triangles | Loaded | Fallbacks |
|---:|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | baseline | boardwalks | false | 1 | 189 | 29 | 30 | 394 | 491009 | 8 | 0 |
| 1 | quality->economy | boardwalks | true | 1 | 187 | 29 | 35 | 202 | 182603 | 8 | 0 |
| 2 | track->mild | mild | true | 1 | 147 | 36 | 35 | 117 | 45565 | 8 | 0 |
| 3 | quality->full | mild | false | 1 | 169 | 36 | 45 | 325 | 263129 | 8 | 0 |
| 4 | track->wild | wild | false | 1 | 251 | 37 | 44 | 359 | 384933 | 8 | 0 |
| 5 | quality->economy | wild | true | 1 | 244 | 36 | 44 | 190 | 138652 | 8 | 0 |
| 6 | track->twisty-twirl | twisty-twirl | true | 1 | 226 | 32 | 42 | 98 | 54066 | 8 | 0 |
| 7 | quality->full | twisty-twirl | false | 1 | 232 | 36 | 45 | 178 | 195697 | 8 | 0 |
| 8 | track->whirly-world | whirly-world | false | 1 | 252 | 35 | 44 | 225 | 376313 | 8 | 0 |
| 9 | quality->economy | whirly-world | true | 1 | 248 | 34 | 44 | 126 | 147338 | 8 | 0 |
| 10 | track->squiggle | squiggle | true | 1 | 264 | 32 | 42 | 136 | 99069 | 8 | 0 |
| 11 | quality->full | squiggle | false | 1 | 282 | 32 | 46 | 311 | 343473 | 8 | 0 |
| 12 | track->boardwalks | boardwalks | false | 1 | 318 | 32 | 45 | 401 | 495875 | 8 | 0 |
| 13 | quality->economy | boardwalks | true | 1 | 301 | 31 | 47 | 208 | 185087 | 8 | 0 |
| 14 | track->bridges | bridges | true | 1 | 254 | 28 | 47 | 86 | 68250 | 8 | 0 |
| 15 | quality->full | bridges | false | 1 | 269 | 32 | 47 | 184 | 219257 | 8 | 0 |
| 16 | track->mild | mild | false | 1 | 269 | 37 | 47 | 309 | 247521 | 8 | 0 |
| 17 | quality->economy | mild | true | 1 | 270 | 34 | 47 | 104 | 61346 | 8 | 0 |
| 18 | track->boardwalks | boardwalks | true | 1 | 319 | 29 | 48 | 208 | 185087 | 8 | 0 |
| 19 | quality->full | boardwalks | false | 1 | 331 | 32 | 46 | 401 | 495875 | 8 | 0 |
| 20 | track->wild | wild | false | 1 | 299 | 37 | 47 | 359 | 384933 | 8 | 0 |
| 21 | return-baseline | boardwalks | false | 1 | 336 | 32 | 45 | 401 | 495875 | 8 | 0 |
