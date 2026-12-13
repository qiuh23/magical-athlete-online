# Phase 3 carnival venue verification

2026-12-13 · Node and Three.js, without a browser or WebGL context

## Checks

- Client and worker TypeScript checks passed. All 57 tests in the nine requested suites passed, including 13 new venue tests. Another 32 checks passed across home showcase, assembly, event cues, seating clearance, turf, stadium assets and shadow slots.
- For the 54 default display mounts, the test compared local kit bounds against visible mechanism part bounds at 17 points per display cycle. It allowed 2 mm at shared soles. The check covers the sampled display motions. It does not certify continuous contact or every racer-dependent sweep.
- The mechanism budget audit completed. Its existing scope excludes these enhancements. The tables below count actual Three.js instance batches and indexed triangles from the new builders, before shadow passes. These are static counts. FPS, visual framing and device rendering remain unverified.

## Counting method

A prop means one placement of a named kit root. Each gate set consists of two start lights, two cannons and one trophy. Edge markers and individual mechanism accents count toward the total. The separate Whirly rings, pearls, rail segments and procedural footings contribute to batch and triangle counts only. The home view uses the original unrotated Mild board. Compact reduces density while keeping this orientation.

Whirly uses two rings on each of 12 portals. High and compact add 72 and 36 pearls respectively. Low and reduced motion omit the pearls. The six pair colours come from the unchanged tile themes. All standing surfaces remain level. Only the rails rise and fall.

## Default forward race and home

| Course | Tier | Gates | Bumpers | Parasols | Speakers | Bunting | Shrubs | Markers | Accents | Total props | Rails | Batches | Triangles |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| mild | High | 5 | 4 | 4 | 4 | 4 | 14 | 0 | 0 | 35 | 0 | 60 | 75744 |
| mild | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 0 | 0 | 24 | 0 | 60 | 51246 |
| mild | Low | 5 | 2 | 2 | 2 | 0 | 3 | 0 | 0 | 14 | 0 | 52 | 31158 |
| wild | High | 5 | 4 | 4 | 4 | 4 | 14 | 10 | 38 | 83 | 0 | 85 | 139584 |
| wild | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 10 | 38 | 72 | 0 | 85 | 115086 |
| wild | Low | 5 | 2 | 2 | 2 | 0 | 3 | 10 | 38 | 62 | 0 | 77 | 94998 |
| twisty-twirl | High | 5 | 4 | 4 | 4 | 4 | 14 | 0 | 0 | 35 | 0 | 60 | 75744 |
| twisty-twirl | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 0 | 0 | 24 | 0 | 60 | 51246 |
| twisty-twirl | Low | 5 | 2 | 2 | 2 | 0 | 3 | 0 | 0 | 14 | 0 | 52 | 31158 |
| whirly-world | High | 5 | 4 | 4 | 4 | 4 | 14 | 12 | 36 | 83 | 13 | 82 | 152448 |
| whirly-world | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 12 | 36 | 72 | 13 | 82 | 123054 |
| whirly-world | Low | 5 | 2 | 2 | 2 | 0 | 3 | 12 | 36 | 62 | 13 | 73 | 107286 |
| squiggle | High | 5 | 6 | 4 | 4 | 4 | 13 | 13 | 43 | 92 | 0 | 85 | 147632 |
| squiggle | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 13 | 43 | 80 | 0 | 85 | 122796 |
| squiggle | Low | 5 | 2 | 2 | 2 | 0 | 3 | 13 | 43 | 70 | 0 | 77 | 102708 |
| boardwalks | High | 5 | 6 | 4 | 4 | 4 | 14 | 19 | 72 | 128 | 0 | 85 | 199688 |
| boardwalks | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 19 | 72 | 115 | 0 | 85 | 172678 |
| boardwalks | Low | 5 | 2 | 2 | 2 | 0 | 3 | 19 | 72 | 105 | 0 | 77 | 152590 |
| bridges | High | 5 | 6 | 4 | 4 | 4 | 14 | 0 | 0 | 37 | 0 | 60 | 78256 |
| bridges | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 0 | 0 | 24 | 0 | 60 | 51246 |
| bridges | Low | 5 | 2 | 2 | 2 | 0 | 3 | 0 | 0 | 14 | 0 | 52 | 31158 |
| home | High | 5 | 2 | 2 | 2 | 2 | 9 | 0 | 0 | 22 | 0 | 60 | 48914 |
| home | Compact | 5 | 2 | 2 | 1 | 1 | 7 | 0 | 0 | 18 | 0 | 60 | 39926 |
| home | Low | 5 | 2 | 1 | 1 | 0 | 3 | 0 | 0 | 12 | 0 | 52 | 26790 |

## Reversed race

| Course | Tier | Gates | Bumpers | Parasols | Speakers | Bunting | Shrubs | Markers | Accents | Total props | Rails | Batches | Triangles |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| mild | High | 5 | 4 | 4 | 4 | 4 | 14 | 0 | 0 | 35 | 0 | 60 | 75744 |
| mild | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 0 | 0 | 24 | 0 | 60 | 51246 |
| mild | Low | 5 | 2 | 2 | 2 | 0 | 3 | 0 | 0 | 14 | 0 | 52 | 31158 |
| wild | High | 5 | 4 | 4 | 4 | 4 | 14 | 10 | 38 | 83 | 0 | 85 | 139584 |
| wild | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 10 | 38 | 72 | 0 | 85 | 115086 |
| wild | Low | 5 | 2 | 2 | 2 | 0 | 3 | 10 | 38 | 62 | 0 | 77 | 94998 |
| twisty-twirl | High | 5 | 4 | 4 | 4 | 4 | 14 | 0 | 0 | 35 | 0 | 60 | 75744 |
| twisty-twirl | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 0 | 0 | 24 | 0 | 60 | 51246 |
| twisty-twirl | Low | 5 | 2 | 2 | 2 | 0 | 3 | 0 | 0 | 14 | 0 | 52 | 31158 |
| whirly-world | High | 5 | 4 | 4 | 4 | 4 | 14 | 12 | 36 | 83 | 13 | 82 | 152448 |
| whirly-world | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 12 | 36 | 72 | 13 | 82 | 123054 |
| whirly-world | Low | 5 | 2 | 2 | 2 | 0 | 3 | 12 | 36 | 62 | 13 | 73 | 107286 |
| squiggle | High | 5 | 6 | 4 | 4 | 4 | 13 | 13 | 43 | 92 | 0 | 85 | 147632 |
| squiggle | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 13 | 43 | 80 | 0 | 85 | 122796 |
| squiggle | Low | 5 | 2 | 2 | 2 | 0 | 3 | 13 | 43 | 70 | 0 | 77 | 102708 |
| boardwalks | High | 5 | 6 | 4 | 4 | 4 | 14 | 19 | 72 | 128 | 0 | 85 | 199688 |
| boardwalks | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 19 | 72 | 115 | 0 | 85 | 172678 |
| boardwalks | Low | 5 | 2 | 2 | 2 | 0 | 3 | 19 | 72 | 105 | 0 | 77 | 152590 |
| bridges | High | 5 | 6 | 4 | 4 | 4 | 14 | 0 | 0 | 37 | 0 | 60 | 78256 |
| bridges | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 0 | 0 | 24 | 0 | 60 | 51246 |
| bridges | Low | 5 | 2 | 2 | 2 | 0 | 3 | 0 | 0 | 14 | 0 | 52 | 31158 |

## Original stadium fallback with mechanisms disabled

| Course | Tier | Gates | Bumpers | Parasols | Speakers | Bunting | Shrubs | Markers | Accents | Total props | Rails | Batches | Triangles |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| mild | High | 5 | 2 | 2 | 2 | 2 | 9 | 0 | 0 | 22 | 0 | 60 | 48914 |
| mild | Compact | 5 | 2 | 2 | 1 | 1 | 7 | 0 | 0 | 18 | 0 | 60 | 39926 |
| mild | Low | 5 | 2 | 1 | 1 | 0 | 3 | 0 | 0 | 12 | 0 | 52 | 26790 |
| wild | High | 5 | 4 | 2 | 2 | 2 | 10 | 10 | 0 | 35 | 0 | 71 | 57308 |
| wild | Compact | 5 | 4 | 2 | 1 | 1 | 7 | 10 | 0 | 30 | 0 | 71 | 46146 |
| wild | Low | 5 | 2 | 1 | 1 | 0 | 3 | 10 | 0 | 22 | 0 | 63 | 30498 |
| twisty-twirl | High | 5 | 2 | 2 | 2 | 2 | 9 | 0 | 0 | 22 | 0 | 60 | 48914 |
| twisty-twirl | Compact | 5 | 2 | 2 | 1 | 1 | 7 | 0 | 0 | 18 | 0 | 60 | 39926 |
| twisty-twirl | Low | 5 | 2 | 1 | 1 | 0 | 3 | 0 | 0 | 12 | 0 | 52 | 26790 |
| whirly-world | High | 5 | 4 | 2 | 2 | 1 | 14 | 12 | 0 | 40 | 16 | 70 | 82500 |
| whirly-world | Compact | 5 | 4 | 2 | 1 | 0 | 7 | 12 | 0 | 31 | 16 | 62 | 57746 |
| whirly-world | Low | 5 | 2 | 1 | 1 | 0 | 3 | 12 | 0 | 24 | 16 | 61 | 48774 |
| squiggle | High | 5 | 6 | 4 | 4 | 4 | 12 | 13 | 0 | 48 | 0 | 71 | 79272 |
| squiggle | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 13 | 0 | 37 | 0 | 71 | 56610 |
| squiggle | Low | 5 | 2 | 2 | 2 | 0 | 3 | 13 | 0 | 27 | 0 | 63 | 36522 |
| boardwalks | High | 5 | 6 | 4 | 4 | 4 | 10 | 19 | 0 | 52 | 0 | 71 | 77340 |
| boardwalks | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 19 | 0 | 43 | 0 | 71 | 59026 |
| boardwalks | Low | 5 | 2 | 2 | 2 | 0 | 3 | 19 | 0 | 33 | 0 | 63 | 38938 |
| bridges | High | 5 | 6 | 4 | 4 | 4 | 14 | 0 | 0 | 37 | 0 | 60 | 78256 |
| bridges | Compact | 5 | 4 | 4 | 2 | 2 | 7 | 0 | 0 | 24 | 0 | 60 | 51246 |
| bridges | Low | 5 | 2 | 2 | 2 | 0 | 3 | 0 | 0 | 14 | 0 | 52 | 31158 |
