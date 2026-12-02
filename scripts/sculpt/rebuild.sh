#!/usr/bin/env bash
# Rebuild the Phase 6 assets with the Blender 5.3 pipeline. No network or deployment.
set -euo pipefail
cd "$(dirname "$0")/../.."

BLENDER=${BLENDER:-blender}
SCULPT_NODE=${SCULPT_NODE:-node}
export SCULPT_NODE_MODULES=${SCULPT_NODE_MODULES:-.tools/sculpt/node_modules}
[[ $("$BLENDER" --version | sed -n '1p') == 'Blender 5.3.'* ]] || {
  echo 'Set BLENDER to Blender 5.3.x.' >&2
  exit 1
}
[[ -d "$SCULPT_NODE_MODULES/@gltf-transform" ]] || {
  echo 'Set SCULPT_NODE_MODULES to the installed sculpt build dependencies.' >&2
  exit 1
}

stage=tmp/sculpt-stage
mkdir -p "$stage"

ids_for_pack() {
  python3 - "$1" <<'PY'
import json, sys
pack = sys.argv[1]
with open('scripts/sculpt/character-registry.json') as source:
    rows = json.load(source)
print(' '.join(row['id'] for row in rows if pack in ('all', row['edition'])))
PY
}

blend() {
  "$BLENDER" -b -t "${SCULPT_BLENDER_THREADS:-2}" --python-exit-code 1 --python "scripts/sculpt/$1.py" -- "${@:2}"
}

build_pack() {
  local pack="$1"
  local -a ids
  read -r -a ids <<< "$(ids_for_pack "$pack")"
  blend build-samples "--pack=$pack"
  blend stabilize-motion "--pack=$pack"
  blend build-economy "--pack=$pack"
  "$SCULPT_NODE" scripts/sculpt/finalize-stage.mjs "${ids[@]}"
  "$SCULPT_NODE" scripts/sculpt/finalize-stage.mjs --economy "${ids[@]}"
}

pids=()
packs=(original second-wind extra-mile leaf wurstii)
for pack in "${packs[@]}"; do
  build_pack "$pack" > "$stage/build-$pack.log" 2>&1 &
  pids+=("$!")
done
failed=0
for index in "${!pids[@]}"; do
  if ! wait "${pids[$index]}"; then
    echo "Build failed. See $stage/build-${packs[$index]}.log." >&2
    failed=1
  fi
done
(( failed == 0 ))

read -r -a all <<< "$(ids_for_pack all)"
read -r -a original <<< "$(ids_for_pack original)"
"$SCULPT_NODE" scripts/sculpt/verify-samples.mjs --visible-motion --report="$stage/phase6-verification.json" "${all[@]}"
"$SCULPT_NODE" --import tsx scripts/sculpt/validate-stage.ts "${all[@]}"
"$SCULPT_NODE" scripts/sculpt/assemble-originals.mjs --finalized "${original[@]}"
blend assemble-sources --original
blend assemble-sources
"$SCULPT_NODE" --import tsx scripts/sculpt/measure-shipping.ts
cp "$stage/banana.blend" assets/blender/banana.blend
cp "$stage/banana.glb" "$stage/banana-economy.glb" public/models/banana/
"$SCULPT_NODE" --import tsx scripts/sculpt/update-banana.ts
python3 scripts/sculpt/install-all.py "$stage/phase6-verification.json" docs/sculpt-20261024/stage-validation.json
"$SCULPT_NODE" --import tsx scripts/export-avatars.ts
blend audit-sources --installed
python3 scripts/sculpt/update-source-evidence.py
blend audit-sources --original-catalog
blend audit-catalogs
