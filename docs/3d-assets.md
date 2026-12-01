# 3D assets and runtime budgets

The shipping inventory under `public/models/` contains **177 glTF 2.0 GLBs totaling 15,182,784 bytes (14.48 MiB)**, down from 20,579,904 bytes before Phase 2A. All 177 declare `EXT_meshopt_compression`. Of these, 132 declare `KHR_mesh_quantization`, including all 121 pre-existing character GLBs. Character GLBs contain skinned meshes and bone clips, with no embedded or external images. Whirly World contains one embedded track atlas. The inventory includes alternate forms, quality variants and venue pieces that load only on the relevant courses.

## Character contract

- Character roots use `toy_${characterId}`, with explicit root names for alternate forms and the Hog Knight mount. The authored convention is metres, +Y up, +Z forward, with the pivot at ground level. `ToyCharacter` offsets the standing sculpture .164 units above the ownership base.
- Each shipped rig has one skinned mesh. The five skeletal clips (`idle`, `move`, `skill`, `fall` and `recover`) deform the sculpture through its bones. Animated instances share the GLTF cache’s geometry and source materials and own their skeletons. Static instances preserve the authored bind pose without running skinning.
- `ToyCharacter` handles model routing, recovery and playback for the board and homepage. Confirmed mechanism events supply a presentation timeline to the same component. An absent root renders the failed sculpture fallback with `fallbackReason: 'missing-root'` and `expectedRoot`, and logs one warning per URL and root name. On cleanup `disposeToyModel` releases private skeletons and their bone textures.
- Full and Economy select different Original and Banana GLBs. Expansion characters use their per-character GLBs at both quality levels. `HomeStage3D` follows the scene quality setting. Sculptures cast shadows by default in Full, and callers may override that behavior.
- The sculptures are visual assets. The rules engine supplies the race state and legal moves.

| Character asset | Bytes | Triangles | Skinning and clips |
| --- | ---: | ---: | --- |
| [Original Full](../public/models/toy-racers.manifest.json) | 1,962,520 (1.87 MiB) | 202,868 total, 2,024–9,296 per racer | 36 roots and skins, 185 bones, 180 clips, 1 material |
| [Original Economy](../public/models/toy-racers-economy.manifest.json) | 1,082,256 (1.03 MiB) | 76,200 total, 2,024–2,120 per racer | 36 roots and skins, 185 bones, 180 clips, 2 materials |
| [Banana Full](../public/models/banana/manifest.json) | 44,512 | 3,400 | 1 skin, 5 bones, 5 clips |
| [Banana Economy](../public/models/banana/manifest.json) | 38,272 | 2,120 | 1 skin, 5 bones, 5 clips |

The Original variants have one mesh primitive per racer and 5–7 bones per skin. Economy preserves the same 36 roots and clips. The table uses GLB file sizes and counts from the embedded glTF JSON.

| Expansion | GLBs | Total bytes | Total triangles | Per GLB |
| --- | ---: | ---: | ---: | --- |
| [Wurstii](../public/models/wurstii/manifest.json) | 30 | 1,669,556 | 140,190 | 1,942–7,560 triangles, 5 bones |
| [Extra Mile](../public/models/extra-mile/manifest.json) | 31 | 1,587,884 | 155,324 | 2,668–7,514 triangles, 5 bones |
| [Leaf](../public/models/leaf/manifest.json) | 18 | 908,024 | 83,434 | 2,600–6,898 triangles, 5–9 bones |
| [Second Wind](../public/models/second-wind/manifest.json) | 38 | 2,227,916 | 206,844 | 1,974–7,794 triangles, 5–13 bones |

Second Wind’s count includes `bite-mark-were.glb` and `hog-knight-hog.glb`. Across all character variants, 121 GLBs contain 191 skins, 993 bones and 955 clips.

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

The 36 Original sculpts are authored in `assets/blender/toy-racers.blend`. The Blender workflow uses `scripts/generate-3d-assets.mjs --blender-source`, `scripts/refine-blender-models.py` and `scripts/export-blender-economy.py`. See [Blender refinement and review](./blender-models.md). The legacy primitive generator produces a separate comparison export.

Three.js loads the GLBs through Drei’s `useGLTF` with its bundled Meshopt decoder. The site CSP allows `'wasm-unsafe-eval'` in `script-src` for decoder initialization. The asset tests decode the shipping GLBs and check character pivots, rig playback, static bind-pose geometry and Phase 2A asset equivalence.
