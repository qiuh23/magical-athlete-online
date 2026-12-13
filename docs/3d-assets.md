# 3D assets and runtime budgets

The shipping inventory under `public/models/` contains 364 GLBs totaling 20,112,916 bytes. All use Meshopt and 319 require mesh quantization. The inventory includes alternate forms, both quality levels and venue pieces used only on specific courses.

## Character contract

- Character roots use `toy_${characterId}`, with explicit root names for alternate forms and the Hog Knight mount. The authored convention is metres, +Y up, +Z forward, with the pivot at ground level. `ToyCharacter` offsets the standing sculpture .164 units above the ownership base.
- Each shipped rig has one skinned mesh. The five skeletal clips (`idle`, `move`, `skill`, `fall` and `recover`) deform the sculpture through its bones. Animated instances share the GLTF cache’s geometry and source materials and own their skeletons. Static instances preserve the authored bind pose without running skinning.
- `ToyCharacter` handles model routing, recovery and playback for the board and homepage. Confirmed mechanism events supply a presentation timeline to the same component. An absent root renders the failed sculpture fallback with `fallbackReason: 'missing-root'` and `expectedRoot`, and logs one warning per URL and root name. On cleanup `disposeToyModel` releases private skeletons and their bone textures.
- Full and Economy select different Original and Banana GLBs. Expansion characters use their per-character GLBs at both quality levels. `HomeStage3D` follows the scene quality setting. Sculptures cast shadows by default in Full, and callers may override that behavior.
- The sculptures are visual assets. The rules engine supplies the race state and legal moves.

| Character asset | Bytes | Triangles | Skinning and clips |
| --- | ---: | ---: | --- |
| [Original Full](../public/models/original/manifest.json) | 1,692,400 | 137,878 total, 2,024–3,948 per racer | 36 files, 185 bones, 180 clips |
| [Original Economy](../public/models/original/manifest.json) | 1,211,244 | 70,901 total, 1,044–2,040 per racer | 36 files, 185 bones, 180 clips |
| [Banana Full](../public/models/banana/manifest.json) | 41,952 | 3,744 | 1 skin, 5 bones, 5 clips |
| [Banana Economy](../public/models/banana/manifest.json) | 32,116 | 1,930 | 1 skin, 5 bones, 5 clips |

Original files use bare clip names. Banana retains its separate runtime override and prefixed clips. Room preparation queues each visible racer as a single Drei cache key, including applicable alternate forms. It ignores draft markets, previous rounds and hidden selections. Save-Data and 2G connections disable preparation.

| Expansion | Forms | Full bytes | Economy bytes | Full triangles | Economy triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Wurstii](../public/models/wurstii/manifest.json) | 30 | 1,658,968 | 1,238,040 | 143,728 | 74,004 |
| [Extra Mile](../public/models/extra-mile/manifest.json) | 31 | 1,716,912 | 1,244,868 | 169,914 | 87,202 |
| [Leaf](../public/models/leaf/manifest.json) | 18 | 1,014,300 | 732,652 | 98,392 | 50,592 |
| [Second Wind](../public/models/second-wind/manifest.json) | 38 | 2,242,516 | 1,625,104 | 207,344 | 106,701 |

Second Wind includes the were form and hog mount. Across all character variants, 308 GLBs contain 308 skins, 1,606 bones and 1,540 clips.

## Venue and mechanism assets

The 56 Phase 2A GLBs went from 11,058,964 to **5,661,844 bytes** (48.8% smaller). The 43 lossless conversions use the original accessors without quantization or vertex reordering. Ten stadium GLBs and Whirly World use quantized Meshopt. The two soft track tiles were decimated before Meshopt encoding. Triangle counts sum stored mesh primitives once per GLB.

| Asset family | GLBs | Before bytes | Shipping bytes | Triangles | Lossless | Quantized | Decimated |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Stadium v7](../public/models/stadium-v7/manifest.json) | 19 | 2,322,148 | 1,181,492 | 48,260 | 9 | 10 | 0 |
| [Rebuilt environment v2](../public/models/environment-rebuilt-v2/asset-manifest.json) | 22 | 4,380,220 | 2,630,056 | 93,971 | 22 | 0 | 0 |
| [Rebuilt floodlights v3](../public/models/floodlights-rebuilt-v3/asset-manifest.json) | 5 | 57,888 | 43,120 | 992 | 5 | 0 | 0 |
| Mechanisms and soft track tiles | 9 | 2,327,736 | 1,167,744 | 34,622 | 7 | 0 | 2 |
| [Whirly World](../public/models/tracks/whirly-world.glb) | 1 | 1,970,972 | 639,432 | 44,260 | 0 | 1 | 0 |
| **Phase 2A total** | **56** | **11,058,964** | **5,661,844** | **222,105** | **43** | **11** | **2** |

The Full soft track tile went from 6,812 to **1,096 triangles** (43,240 bytes). Economy went from 4,712 to **700 triangles** (29,488 bytes). Both retain five material batches, a 4 m² cap at `y = 0`, a 2 mm inset grip and zero degenerate fastener UV triangles.

All 22 environment GLBs pass the Three.js parse validation with maximum bounds error of **0 m**. The published byte counts, SHA-256 and Git blob SHA-1 values match the shipping files, and each node transform is exactly identity. All seven mechanism rigs and five floodlight parts retain the original decoded geometry and joint transforms. The five authored mechanism clips retain their exact track data. Both punch rigs have **0.000000000 m** outlet displacement at `t = .22` compared with their original decoded release poses.

## Runtime tile labels and lights

The raised deck, classic diorama and topology fallback use 256 px square label cells on Full desktop and 128 px in Economy or compact mode. Label overlays keep the existing board positions and leave pointer hits to the interactive scene objects.

| Label path | Textures before → now | Prior RGBA8 | Full desktop | Economy or compact |
| --- | ---: | ---: | ---: | ---: |
| Mild classic, 31 tiles | 31 → 2 | 8.5 MiB | 9 MiB | 2.25 MiB |
| Boardwalks topology, 59 tiles | 59 → 1 | 29 MiB | 16 MiB | 4 MiB |
| Mild raised deck, 31 tiles | 1 → 1 | 8 MiB | 8 MiB | 2 MiB |
| Boardwalks raised deck, 59 tiles | 1 → 1 | 16 MiB | 16 MiB | 4 MiB |

The classic path uses one merged overlay for tiles 1–30 and a separate wider start texture. On a compact homepage these measure 1024 × 512 and 512 × 128, totaling 2.25 MiB at RGBA8 while the board stays horizontal. Atlases use linear filtering, no mipmaps, two-pixel gutters and half-texel UV insets. The topology path merges all labels into one overlay and reuses rounded tile base geometries by size.

The venue light budget is eight fixtures, eight local spotlights and two shadow slots in Full. Economy keeps eight fixtures, four symmetrically selected spotlights and zero local shadow slots.

## Source and validation

The 36 Original sculpts share the editable source `assets/blender/toy-racers.blend`. The Blender 5.3 pipeline in `scripts/sculpt/rebuild.sh` validates staged files and runs `node --import tsx scripts/sculpt/publish-originals.mjs` to publish both tiers. To migrate a Phase 6 archive, add `--from-bundles DIR` with both GLBs and their matching manifests. This path uses Meshopt from the sculpt dependencies or the pnpm workspace. The older Blender 5.2 prototype tools write scratch originals under `tmp/legacy-originals/`.

Three.js loads the GLBs through Drei’s `useGLTF` with its bundled Meshopt decoder. The site CSP allows `'wasm-unsafe-eval'` in `script-src` for decoder initialization. The asset tests decode the shipping GLBs and check character pivots, rig playback, static bind-pose geometry and Phase 2A asset equivalence.
