# Self-hosted display font subset

`ZCOOL QingKe HuangYou` (站酷庆科黄油体, SIL Open Font License 1.1) is used for carnival display titles, countdowns, seat badges, scores, dice values and rankings (`--font-display`), replacing bare `Arial Black`. Body text continues to use the system `--ui-font` stack with `tabular-nums`.

The WOFF2 (176 KB) and WOFF (229 KB) subsets are generated locally from the official Google Fonts TTF using FontTools `pyftsubset`. See `source.json` for source URL, SHA-256 checksums, included character count and byte sizes. `OFL.txt` retains the upstream SIL Open Font License 1.1. Runtime pages load only these same-origin files with `font-display: swap`.
